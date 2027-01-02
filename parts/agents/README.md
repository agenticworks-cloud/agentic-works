# perch

Claude Code and Codex as tabs in VS Code, in the editor area or the sidebar.
Any number of sessions, each on a profile of its own, with usage built in;
a tab can change vendor in the middle of a task.

- **Continue in the other vendor, or another model** — the footer's list hands the conversation to a Codex or Claude profile as text, a model and effort picked from its menu ([switching](#switching-between-claude-and-codex-in-a-tab)).
- **A profile per tab** — named ways to connect, picked in the footer: Claude sign-ins (each with a login of its own), an API key, Bedrock or an LLM gateway for Claude; ChatGPT, an API key or Bedrock for Codex ([profiles](#profiles-in-the-footer)).
- **Codebase search by meaning** — a keyword index per repository, one search service per machine and a `codebase_search` tool for both agents that searches across your repositories, keywords at once and MiniLM once installed, switched per workspace and per repository ([codebase search](#codebase-search)).
- **Usage in the footer** — the plan's windows or the cost, a panel with the detail, the session's threads and sub-agents, and each turn's tokens under its answer ([usage](#usage-in-the-footer)).
- **Permissions as the vendor has them** — Claude's modes and Codex's sandbox and approval policy, per tab, with the prompts answered in the tab ([permissions](#permissions)).

[![The working layout: the Explorer, files in the middle, a locked group of Perch tabs on the right, the terminal below](../../docs/notes/214-window.png)](../../docs/notes/214-agents.setup.md#3b-the-window-annotated)

## Why: the vendors' own agents, so their caching

perch runs the **Claude Code CLI** and the **Codex CLI** themselves, one
process per tab, through the vendors' own SDKs. It is a shell around
them, not an agent of its own. That is the whole design, and the reason
is tokens.

### The principle

An agent's token use is a function of prompt caching, and prompt caching
is a function of a byte-identical prompt prefix.

An agent sends the whole conversation to the model at every step of a
turn: system prompt, tool definitions, every message and tool result so
far, then the new step. What keeps that affordable is prompt caching: the
part of a call's prefix that matches a recent call is billed at a tenth of
the input rate (writing the cache costs a quarter more). On a 100k-token
conversation a cached step bills the equivalent of about 10k input
tokens; a cold one about 125k. A cache hit needs the prefix byte-identical
from step to step, and only the program that lays out the prompt can
guarantee that. Claude Code and Codex do. A harness that replaces them
with its own loop and its own prompt gets its own caching, its own
compaction, and API billing instead of your subscription.

The cache itself is the provider's. On the vendors' own APIs it is the
reference. On Amazon Bedrock, which hosts the models rather than proxying
the vendors, both vendors' caching works as their own does (measured for
Codex on Bedrock: every turn after the first read its whole prefix from
the cache), with a lag on the newest options (the hour-long Claude cache
only on some models, no 5m/1h breakdown). Behind a proxy such as an LLM
gateway, whether the markers survive depends on the route; perch shows
what came back, and [note 210](../../docs/notes/210-agents.purpose.md#token-economy-how-the-reuse-is-achieved) says what
was measured.

```
PERCH TAB   (the vendor's agent lays out the prompt; perch never touches it)

  turn 1   [system · tools · conversation so far] [new message]  → cache written
  turn 2   [same bytes, unchanged ................] [new message]  → cache hit, 0.1×
  turn 3   [same bytes, unchanged ................] [new message]  → cache hit, 0.1×

A WELL-BUILT HARNESS   (Cursor, measured on the same model and provider)

  turn 1   [system · tools · conversation so far] [new message]  → cache written
  turn 2   [same bytes, unchanged ................] [new message]  → cache hit, 0.1×   (~96 % read back)
  turn 3   [same bytes, unchanged ................] [new message]  → cache hit, 0.1×

A HARNESS THAT RE-RENDERS CONTEXT NEAR THE FRONT   (Continue, as its source lays it out)

  turn 1   [system · editor state A · @context · history] [message]  → cache written
  turn 2   [system · editor state B · @context' · history] [message] → prefix changed: cache miss, 1×
```

So the cache is not what separates a shell from a harness: a harness that
keeps its prefix stable caches as well as the terminal does. What perch
guarantees is narrower: it adds nothing that could bust the vendor's
cache, and it keeps the vendor's billing. The rest of the difference is
the billing path (a subscription applies only to the vendor's own agent;
a harness is API billing by construction) and the agent itself (prompt,
tools, compaction, permissions, tool-call style).

### Where the difference comes from

1. **Prompt assembly.** A harness runs its own agent loop over the
   vendor's model and writes the editor's state into the prompt (the open
   file, the selection, @-mentioned files, the workspace tree). Where that
   lands decides the cache: near the front, where it changes between
   turns, it invalidates everything after it (Continue's context
   providers, as its source lays them out); behind a stable prefix, it
   costs nothing (Cursor, measured). perch never builds a request. The
   prompt an agent sends from a perch tab is the one it would send from a
   terminal, so a tab's cache hits are the terminal's cache hits, and a
   tab costs what a terminal session costs. IDE context in perch is
   appended to the message, at the end, where it changes nothing that
   came before.

2. **Compaction and sub-agents.** A harness that keeps one growing chat
   buffer re-sends every raw tool output on every turn until the window
   is full. The vendors' agents compact on their own judgement, keep
   `CLAUDE.md`, memory, skills, hooks, and MCP servers in play, and
   (Claude Code especially) run searches and other side work in
   sub-agents whose transcripts never enter the main conversation. A
   perch tab inherits all of that unchanged, because it is that agent.

3. **Sessions across reloads.** perch keeps no transcript of its own. A
   tab remembers the agent's session id and, after a window reload or a
   move to another profile, resumes that session from the agent's own record
   (`~/.claude/projects/`, `~/.codex/sessions/`), so the prompt prefix is
   the same bytes as before. Within the cache's life (an hour on a
   subscription, five minutes on the API) the earlier turns are still
   cached; beyond it, the next turn re-warms the same prefix once, rather
   than a reconstructed one. The sessions list, names, transcripts, and
   usage gauges are all read from those files and ask nothing of a model.
   A Claude session that has entered a worktree is found where Claude
   Code moved its record: the worktree's own folder under
   `~/.claude/projects/`.

### Side by side

| | perch | Cursor | Continue |
| --- | --- | --- | --- |
| Agent | the vendor's own: Claude Code, Codex, through their SDKs | Cursor's own loop and middleware, in a forked editor | Continue's own harness, in an extension |
| Prompt | laid out by the vendor's agent; perch adds nothing | Cursor's own, closed source; its prefix stays stable in practice | rebuilt each turn from @-context providers |
| Cache behaviour | the terminal's: a stable prefix, hits turn after turn | the same: ~96 % of each turn read back on turns 2+, measured (Claude Code 95 %) | dynamic context in the prefix breaks the match (from its source; not measured) |
| Cost basis | your existing subscriptions and logins; an API key, Bedrock or a gateway on a profile that uses one | Cursor's plans and request credits, or an API key | your own API key |
| Compaction, memory, MCP | the vendor's: `CLAUDE.md`, hooks, skills, MCP, sub-agents | Cursor's own indexing and context filters | Continue's client-side providers |
| Cost of a long session | that of a terminal session | about 10 % more than Claude Code on the same model and provider (twice the tool calls, at cached rates), on Cursor's plans rather than your subscription | not measured; its prefix re-rendering says more than a terminal session |

The Cursor figures are one controlled measurement (Claude Code and Cursor
on Opus 5.5 through Bedrock, the same prompts, one price basis,
2026-10-06); an earlier version of this page said "several times a
terminal session" on no source, and a public 5.5× figure turns out to be
one run on mixed models with no cache analysis. What perch can show is
that a tab's cache reads and costs are a terminal's, turn by turn, in its
own footer. The full reasoning, with what has and has not been verified,
is in the design notes, [210](../../docs/notes/210-agents.purpose.md#why-a-shell-and-not-an-agent) and
[210](../../docs/notes/210-agents.purpose.md#token-economy-how-the-reuse-is-achieved).

| Tab kind | Agent | How it runs | Auth |
| --- | --- | --- | --- |
| Claude | Claude Code | `@anthropic-ai/claude-agent-sdk`, streaming input, `canUseTool` for permission prompts | your existing `claude` login |
| Codex | Codex | `@openai/codex-sdk`, one `codex exec` per turn on one thread | your existing `codex` login |

Installed from the marketplace, perch runs the `claude` and `codex`
programs that come with the **Claude Code** and **ChatGPT** extensions,
so those two must be installed as well.

## Where tabs live

`agents.newTabs` decides where a new tab opens.

**`editor`** (the default): each session is a native editor tab, like a
file. The tab row is the first line: there is no container icon row and no
view title above it, because those belong to VS Code's sidebars and an
extension cannot remove them. Tabs carry their profile's icon, can be
dragged, split, and reordered, and open beside your editor. The **+** in
the editor title bar opens the list of your profiles, to start a new one on
one of them ([Tabs](#tabs)). The icon is a company's mark
(`icons.claude`) on the company's profiles, and on another its way's,
Claude's own, Codex's or the cube, or one picked for it
([profiles](#profiles-in-the-footer)), as is its badge in the sidebar's tab
strip, and a switch in its footer shows at once. A line that only says
Claude, as a past session's or a skill's does, has Claude's own. A
working tab's icon turns into VS Code's spinner until the turn ends and
the tasks Claude Code runs for it in the background, subagents and
commands, are done; a tab showing a company's mark shows that mark being
drawn instead, when the company file has a drawing of it
(`icons.working`). A tab showing Claude's own shows Claude's splash
breathing, each ray pulling in and out at its own time while the whole
splash fades to a quarter and back, made from the installed Claude
Code's icon (`src/splashIcon.js`). A tab showing Codex's shows the Codex
extension's knot drawn: over a faint copy of the knot, one triangle a
side at a time, whole, in two unbroken lines, then the other, each
crossing turning into the knot's as it passes, then a fade, made from
the installed Codex extension's knots (`src/knotIcon.js`). Without the
extension, or when its icon isn't a splash of rays or a knot, the tab
spins. A tab showing the cube shows it turning, its lines pulsing
orange. The working line above the message
box starts with the same moving icon in place of its spinner, or, in the
sidebar, which has no editor tab to keep in step with, the drawing
itself: the company's for a tab showing its mark, the knot's for one
showing Codex's. Between turns, while only those tasks run, the line
says what runs in the background, in grey, with a slower spinner of its
own. Where the line names them (the task, "2 tasks", or in a turn "1 in
the background"), a click opens their list under it, each with how long
it has run and a Stop of its own: that task stops, and the turn and the
other tasks go on. Stop itself is as it was. While Claude Code compacts
a Claude tab's conversation, by /compact or by itself, the line says
Compacting… in place of what the turn does; between turns, where Claude
Code compacts a tab left idle, it says so in that grey. A failed
compaction is said in the transcript with Claude Code's reason. A tab
waiting on a permission prompt or a question while hidden starts with
`●`. A prompt Claude Code takes back, its turn stopped while the prompt
was open, no longer counts as waiting. Closing the editor tab closes the
session.

**`sidebar`**: sessions are tabs inside the AI Agents view,
under its icon in the activity bar.

With no tab of its own, the AI Agents view lists the past sessions of the
workspace folder, Claude's and Codex's together, newest first, under the
two buttons that start a new tab. Type to search: switching to the view
puts the focus in the search box. Click a session to open it, or to go
to the tab already open on it, here or in
[another window](#chats-of-your-other-windows). On hover (always, on a touch screen),
the ✎ on a row renames the session, open or not. The ⑂ on a Claude row forks it: a
copy of the whole conversation opens in a new tab,
named "… (fork)", with the settings of the tab open on the original, and
the original is left as it is. Codex rows have none: Codex forks only in
its own terminal (`codex fork`).

The list keeps up by itself: a new chat is in it as its first answer
begins, a chat you close stays there to go back to, and a new name shows
there wherever you gave it. The ages, and the order, are those of the
last time the list was read; **↻** above it reads it again.

Tabs across the top of the list show the folder's other parts; hover one
for how many it has. The search box searches the tab showing, and picking
a tab puts the focus in it:

- **Skills**: your repositories come first
  ([below](#skills-commands-sub-agents-and-servers-of-your-repositories)),
  each under a node, closed until you click it, with one switch for its
  skills, commands and sub-agents, and what its skills add to each chat,
  such as `99 · 15k tokens`. Before them is `this folder`, the repository
  that the chat in front works in, with its own skills and those of the
  folders above in it. A grey row or node is one that Claude doesn't use,
  or uses only in part; hover to see why. The lists follow the chat in
  front. Then come the other skills Claude Code and Codex load here, each
  once: those of this folder and above that only Codex has
  (`.agents/skills`, `.codex/skills`), yours (`.claude/skills` and Codex's
  two in your home), the computer's (`/etc/codex/skills`), those synced
  from claude.ai, each enabled plugin's, and each installed
  [skill pack](#skill-packs)'s, though a pack is on only in the chats that
  picked it. Not listed, but for other repositories', which are grey: one
  you turned off, in `/skills` for Claude Code or in `config.toml` for
  Codex. Those built into Claude Code aren't listed either. The icons at
  the end of a row say who has it: Claude, Codex or both; there are none
  with no Codex on the computer. Those of claude.ai, of each plugin and
  pack, and Agentic Works' own are under a node of their group's name
  (`anthropic-skills`, `agentic-works`), closed at first; a click on its
  row opens or closes it. Last come `Codex`, the skills built into Codex,
  and `openai-plugins`, those of the ChatGPT account's plugins, on or off:
  which are on is kept with the account, not in a file. A skill whose
  folder holds more than its `SKILL.md` opens, with ▸, onto its files.
  With Agentic Works
  and a company file that lists skills, the company's come next, each
  with a switch: on is copied for Claude Code and Codex at once, off
  removed; a chat sees it from its next start. A company file whose MCP
  server is its skill catalog gets one node before them, right after your
  repositories, "<company>'s skills", with one switch: on, Agentic Works
  registers that server for Claude (Connect your tools opens when it has
  no token yet); off, it takes it out, the token kept. Where the company
  gives that server to Codex tabs too, the one switch is for both, and its
  rows have both icons
  ([below](#a-companys-docs-and-skills-in-codex-tabs)). With a `skillList`
  in the company file, the node, on, holds the catalog's skills by group,
  each with its version and its description on hover; the node and every
  group are closed at first, and turning the switch on opens the node. One
  that the chat in front has itself is grey, and its row says whose is
  used ([below](#skills-commands-sub-agents-and-servers-of-your-repositories)).
  Agentic Works fetches the list once a window, and again on ↻ or the
  switch turned on. The search finds them too.
- **Rules**: a line for each rule that decides what names a tab's work, when
  a to-do alerts and what is in Needs you, under headings that say who goes
  by it, code or the AI: the topic, with the rule of the tab in front (of
  this window's own chats) and the company's; the alerts of your
  [to-dos](#to-dos-at-the-top-of-the-side-bar), and the ones offered under
  an answer; Needs you in Teams, in Email, in Jira, in Confluence and in
  Repos, each while it is on; and what a small model then does in Teams and
  Email, with your own rule and the company's (see below).
  Each has a switch, but for *Emails like
  ones you picked*, which a click lists, to take one off, and your own rule
  while there is none or its file can't be read. Off, a rule of the code's
  puts nothing in Needs you: nothing is marked read or cleared, and what
  still waits for you is back once it is on again. A rule in words keeps its
  text. A line that is off is dim. So is one that needs a line that is off,
  as your own rule needs the TL;DRs, and its switch can't be clicked until
  that one is on. Hover for a rule's name in full, what it lets in and until
  when, or for the whole text of one in words. Click its name to open a
  read-only page of it, what the AI is asked, or the file a rule in words is
  in (yours is made first when there is none). Each switch is also a
  setting, but for your own rule's and the tab's, which are switched in
  their files. The design is
  [note 613](../../docs/notes/613-needs-you.rule-switches.md).
- **MCP**: your repositories' servers come first, under a node for each,
  closed until you click it, but for `this folder`'s, which is open at
  first. Each server has a switch of its own, off until you switch it on.
  Those of `this folder`'s `.mcp.json` have none, as Claude Code starts
  them itself. Next is the server of the company's skill catalog, where
  the company file has one, with the switch that its node has in the
  Skills list. Then the other
  MCP servers, of your `~/.claude.json` (for this folder and everywhere),
  of enabled plugins and skill packs, and of Codex's `config.toml`, each
  with what it runs or where it is, never its environment or headers.
  With a Claude tab running, each of its servers also says how it is:
  connected, failed, needs-auth.
- **Agents** and **Commands**: the same nodes of your repositories with
  the same switch, then the sub-agent definitions (`.claude/agents`) and
  slash commands (`.claude/commands`) of the folder, yours, and those of
  plugins and skill packs. A plugin's agents are under a node of its name,
  closed at first, as its skills are.

Each row but a rule's and a repository's says where it comes from, and a
repository's stands under its node; hover for what it is and
its file; click to open the file, at its entry where the file can say. A
skill that both agents have shows both files on hover, and opens Claude's.
A Markdown file, as a skill's or a rule's is, opens rendered; **Edit** in
its tab row turns it into text. Then they all open as text, in every
window, until you turn one back with **Preview**. The tab you chose is kept.

Both can be used at once. `Agents: Move Tab to the Editor Area` and
`Agents: Move Tab to the Sidebar` move the active tab; the session, its
agent, and its transcript are untouched. There are `Move All` versions of
both. Tabs saved before this setting existed follow it on the next reload.

An editor group that holds only Perch tabs is locked, the way a terminal's
is, so a file opened from the Explorer goes to the group beside it and not
in among the sessions. When the last Perch tab leaves a group that still
has other tabs, Perch takes the lock off again, so files open there as
anywhere else (VS Code 1.92 or later). `agents.lockGroup` turns both off.

After a window reload VS Code brings the editor tabs back where they were,
and each resumes its session.

### To-dos at the top of the side bar

For what comes to mind while every tab is busy: type a few words in the box at the top of the AI Agents side bar and
press Enter. Once a tab is free, **⧉** copies the words, for its message box. The line stays and turns grey, until **×**
takes it off; **Undo** in its place brings it back. Double-click the words to change them. The list is the same in all
of your windows on this computer, in `~/.config/agentic-works/todo/list.json`, and no tab's agent is shown it. The
design is [note 290](../../docs/notes/290-side-bar.to-do-list.md).

**Say when, and it alerts.** *Check PR 12 in 1 day*, *call the bank at 3pm* and *renew the badge on Friday* each get a
bell on their line. At that time the words pulse between their own colour and red, and the side bar's icon has a number.
A click on the words stops it, and so does copying, changing or removing the to-do.

- Hover the bell for the time. A click on it switches that alert off, and another on again. On a touch screen the time
  is under the words.
- *In 1 day* counts from when you pressed Enter. A day with no hour means 9 AM, and *tonight* typed in the evening an
  hour later.
- An alert comes once: *every Monday* is the next one alone.
- **⧉** leaves out the words that say when, as a tab that got them might wait the day itself.
- What came due while VS Code was closed pulses once you open it.

**Under an answer that leaves you something to do later,** such as "check again in a day whether the errors are gone",
the tab offers a to-do for it. **Add to-do** puts it on the list, with its alert; **×** or your next message takes the
offer away.

**Or tell a tab:** *remind me tomorrow to check PR 12*. Its agent puts it on the list with Agentic Works'
`agentic-works-todo` skill, through the folder `~/.config/agentic-works/todo/new/`. A Claude tab in a mode that asks
shows a prompt first. Hover such a to-do, and it says that an agent left it.

A small model reads a to-do's words once, when you add or change them, on the Claude profile used last. It reads the
end of an answer only where that has words of a time to come, on the tab's own profile. Secrets are hidden first, and a
day has at most 200 runs for to-dos and 100 for answers. Two lines in the Rules tab, under *To-dos*, open what the model
is asked, and have a switch:

| Line | Setting | Off |
| --- | --- | --- |
| Alerts for to-dos that say when | `agents.todoAlerts.enabled` | No to-do is read: no bell, no alert, and nothing offered under an answer. On again, the alerts that were set are back |
| Offers a to-do under an answer | `agents.todoOffers.enabled` | No answer is read for one |

### Chats of your other windows

A chat runs in the VS Code window that its tab is in. Another window on the same machine, such as VS Code on the web
opened on your tablet, can show it in a **shared tab** and drive it: you type, answer its prompts, stop it or change its
model from either window, and no second agent starts. Such a tab has a blue title, and a blue band in it says "Remote
session" and where the chat runs.

Every list of sessions begins with the chats of your other windows, a group for each window, such as "works (desktop) ·
4 chats, 1 waits for you": the AI Agents view's, **Go back to** and **All sessions…** in the **+** list, and the box of
`Agents: Sessions…`. Each row says how its chat stands: "waits for you", "working", or "done" and how long ago. A click
opens it in a shared tab.

Where both windows are on the same desktop, the group leaves out each chat at rest that you have here already, in the
list below it or in a tab. So it has the chats of another folder, and those that work or wait for you, and with none of
these there is no group. A chat that began over there is in the list once its turn has ended.

- **A session of this folder that is open in another window** has "open in works (desktop)" on its own row as well. A
  click on it opens it shared, and so does the chat button at the foot of the ticket, the Teams chat or the pull request
  that it is about. ✎ renames it there. To delete it, close it there first.
- **Two agents never run in one conversation unasked.** Where another window runs the conversation of a tab of your own,
  your message is back in the box, and the chat says "This chat is running in works (desktop)." **Show It Here** puts a
  shared tab in its place, with what is in the box. Where that window can't share its chats, as with an older version of
  Agentic Works, the button is **Open Here Too**, and a click on the session in a list asks the same: a second agent
  starts only after your yes.
- **What you click opens where you clicked:** a file, a link, a list to pick from. A message takes along what is in
  front in the window you write it in. The message box is each window's own.
- **Close a shared tab,** or the browser it is in, and its chat goes on in its window.
- **When the chat's window closes or restarts,** the chat stops, as it always does then. The shared tab says so in a
  strip and keeps what you typed, and a message that was still waiting is back in its box. The tab goes on by itself
  once that window is back. After 3 minutes without it the strip offers **Open It Here**, which opens the conversation
  in this window, as a click on a closed session does.
- **Both windows need a version of Agentic Works that can do this.** VS Code on the web has its own copy, which has to
  be updated as well. Where the two versions don't go together, the list and the strip say which window to update.
- **To switch it off,** set `agents.otherWindows.enabled` to false: a window then shows no other's chats and shares none
  of its own.

Only your own windows on one machine are joined, and what they tell each other stays on it
([SECURITY.md](../../SECURITY.md#what-can-connect-to-it)). Not on Windows. The design is
[note 225](../../docs/notes/225-tab.other-windows.md).

## Tabs

Press **+** to open the list of profiles, headed *New tab on*: in the editor
title bar, in the title bar of the AI Agents view (beside Connections), or in
the sidebar view's tab bar. Every profile of both vendors is a row, with its mark
and its way in grey. To name the tab, type a name in the box at the top
first; Enter there opens it on the first row. Click a row to open a tab on it, or **›** to pick one of
its models, and that model's **›** to pick an effort. With no room beside a
list, as in the sidebar, **›** opens the next one in its place, with **‹** at
its top to go back; the footer's list does the same. (From the Command
Palette with no Perch tab in front, it is a quick pick of Claude and Codex.)
To add a profile, use the footer's list or the Connections page (see
[Profiles](#profiles-in-the-footer)).
A new tab opens with the keyboard in its message box, so you can type at once.
So does a chat that you come back to, unless you had clicked in its text: Page
Up and the arrows go on scrolling it then.
Under each answer, the line of time, tokens and cost ends with **⑂** (Claude
tabs), which copies the conversation up to that answer into a new tab, named
*name (fork)*, and **⧉**, which copies the answer in Markdown. The design is
[note 221](../../docs/notes/221-tab.new-fork-and-copy.md).

Each tab is its own session
with its own agent process, context, mode, draft, and transcript. Open as
many as you like of either kind. When a gateway file exists (see
[Logins](#logins)), a Claude tab can be put on an **LLM gateway**: a
tab whose Claude Code reaches an Anthropic-compatible endpoint of your
own, such as a company's LLM proxy, while the other tabs stay on your
login. Paste an image into the message box to
attach it: up to eight to a message, each scaled down to at most 1568 px
on its long side, the most the API keeps as is. A tab is titled from its first message,
or by you (see below).
While a session works, the foot of its transcript says what it is doing
and for how long, with the tab's topic between, in muted yellow: a few words
naming the piece of work the agent is on, which a small model picks, in the
background, from each message of six words or more you send and each shorter
reply (*ok*, *do B*), read with the agent's last answer before it (*Running
Agent… · secret check in tool output · 3m 59s*). Between
turns the topic is at the end of the transcript: first in the turn's summary
line when that is the last thing in it (*secret check in tool output · done ·
72.1s · …*), else on a line of its own under the last thing, right-aligned,
as in a tab brought back after a window reload, which shows no summary
lines. A Claude tab asks Haiku, on the tab's own profile. Where Claude Code
says that profile won't serve Haiku (a gateway without it, or Bedrock with
it not turned on), the tab asks its own model instead, and so does every
tab on that profile until the window reloads; the output channel says so
once. A Codex tab asks a small GPT model, on its own profile too (on
Bedrock, the tab's own model). Neither question is kept as a session, so
Sessions doesn't list it. The topic is kept with the tab. A message about
the same work, or a greeting, leaves it as it is; one about another piece of
work, even one of the same kind or one to do first, gets a new topic, as does
a reply to an answer about other work. A label the model puts before the
topic (*New topic:*, or *NEW:* alone) is left out, and an answer that
explains itself first is read from its last line. Each answer, taken or
not, is a line in the Agents output channel.
Click the topic to change it where it is: Enter saves it, Escape leaves it,
and a click elsewhere saves it; nothing in it clears it, for the next
message to name. The line goes on around the box without drawing it again,
and a turn starting or ending takes it, as typed, where the topic goes.
`Agents: Topic…`, also in the tab's menu, asks in VS Code's input box.
How the topic is picked can be changed. A company file's `topic` adds a
rule and a word limit (see Agentic Works' README). A tab can have its own
too: tell it, as in *when picking the topic, name the session a handoff
note came from* or *topics of up to eight words*. Its agent saves the rule
with Agentic Works' `agentic-works-topic` skill, in
`~/.config/agentic-works/topic-rules/<tab id>.md`, named to the agent's
process as `AGENTIC_WORKS_TOPIC_RULE`. A new rule replaces the old one,
and asking the tab to drop it removes it. Both rules go after Agentic
Works' own question, the tab's last, and where they disagree the later
one wins. A limit is 2 to 12 words; with none, the topic is 2 to 4 words.
Neither rule can change the answer's form: the same topic, or a new one.
A rule applies from the next message the topic is asked about, and closing
the tab removes its rule.
Either rule can be switched off and keeps its text: the company's with
`agents.topic.companyRule` set to false, the tab's own with `off: true` in
its file's front matter, beside `words:`. Its switch in the Rules tab does
it too, and the tab's agent switches its own when told. A rule that is off
isn't asked with, nor is its word limit used.
Topics can be switched off, for someone who names each tab for its subject:
switch *Names each tab's work* off in the Rules tab, or set
`agents.topic.enabled` to false. Then no tab asks for a topic or shows
one, `Agents: Topic…` isn't offered, and a click has no topic to change. It
takes effect at once, in open tabs too. Switched on again, each tab shows
the topic it had, and the next message names one as before.
A dot on a tab means it is working; a red dot means it is waiting on a
permission prompt. Middle-click or × closes a tab and stops its agent.

Claude's and Codex's tab icons are the vendors' own, read at runtime from
the Claude Code and ChatGPT extensions if they are installed. perch ships
no logos: the cube is a drawing of its own. It uses each extension's
glyph, tinted as the vendor tints it on its own tabs: Claude's spark in
orange, the ChatGPT blossom in the theme's text colour.
Without a glyph it uses the marketplace image, and without the extension
a letter, C or X.

Answers are drawn as Markdown: headings, lists, tables, code, links. A
link to a file opens it in the editor, at its line if it names one; an
image or a PDF opens as it does from the Explorer. A file named by its
path, in an answer, in your own message or in a file tool's row, is such
a link too when the file is there: `/tmp/chart.png`, `~/notes/a.md`,
`src/app.js:12` (a relative path is looked for in the tab's folder, then
in the window's). A name with no folder, such as `README.md`, a folder,
and a path inside a code block or a command are left as text. A picture
has **Full Screen** in its tab row; Esc leaves it
([note 115](../../docs/notes/115-full-screen.md)). A click on a link to a
Jira ticket or a Confluence page of the Jira part's site opens it in the
Jira part, or in the browser when the Jira part can't (Ctrl/Cmd-click
still opens the browser), and a ticket key of a project the Jira part
knows, in an answer or in your own message, is a link to the ticket
([note 411](../../docs/notes/411-jira.links.md)). Each
code block, and each tool call's command, shows a copy button when the
pointer is over it. The
transcript keeps to its end as more arrives, until you scroll away to
read; scroll back to the end and it follows again. While it is away
from its end, a round ↓ button shows at its foot, with a dot once
something new has come in below; click it to go back to the end.
Sending a message goes back to the end too. A permission card or a
question that waits for you shows just above the message box, wherever
the transcript is, and leaves the transcript where you were reading.
It stays there until you answer it, however many turns end meanwhile,
as a sub-agent's card does after the turn that started the sub-agent;
once answered, it goes back to its place in the transcript. A long
tool result is clipped and lets the wheel pass, so scrolling the
transcript never catches on one; click it to open it and scroll inside,
click again to close it.

Agents start lazily: an open tab costs nothing until you send a message.

Tabs survive a window reload. perch saves each tab's session id and the
agent resumes its own saved conversation on the next message. The earlier
transcript is read back from the agent's own record of the session: the
last thousand entries of it, with images as a count and Codex's sealed
reasoning left out.

## Names and past sessions

A tab is named from its first message until you name it yourself: run
`Agents: Rename Active Tab…`, choose **Rename…** in an editor tab's
right-click menu, or double-click a tab's name in the sidebar. A name typed in
the **+** list as the tab is opened is your own too. (VS Code has no renaming in
place for editor tabs, so the name is asked for in a box at the top.)

The **+** in an editor tab's title bar also lists, under **Go back to**, the
five most recent sessions that aren't open in this window: a click brings one
back. **All sessions…** there shows, in the same place, the past sessions of the
workspace folder, Claude's and Codex's together, newest first, with a search box
above them; **‹** or Escape goes back. In both,
[the chats of your other windows](#chats-of-your-other-windows) stand above
these. `Agents: Sessions…` (in the title bar's **⋯** menu and the Command
Palette) opens the same, or, with no chat tab in front, a box at the top of the
window. Choose one to open a tab on it, or go to the tab already open on it. It
lists the newest 200 of each agent's; a record with a title and no conversation
is left out and not counted. The pencil on a row (F2) renames that session, open
or not.
The bin deletes it, after asking: the agent's own record of the session is
removed from this machine (Claude Code's by the Agent SDK, Codex's by
`codex delete`), and a tab open on it is closed first; one in another window you
have to close there. A tab you have not named shows the title its agent's record
has, so a tab and its row in the list say the same name.

perch keeps no list or names of its own. It reads each agent's records,
and writes a name where that agent keeps names: for Claude, in the
session's file under `~/.claude/projects/`, through the Agent SDK, which
is where Claude Code's own `/rename` writes; for Codex, as a line added to
`~/.codex/session_index.jsonl`. So a session named in Claude Code has that
name here, and the reverse. A name that is a tab's IDE context, left by a
`/rename` an earlier version sent with it, is not taken for a name: a tab
you have named gives the session its name again. A tab named before its first message has no
record yet; its name is written when its first turn ends.

Claude Code only ever adds to a session's file, so one used for months
grows big. The switch at the bottom of the sidebar's list, **Trim
transcripts**, keeps them short. It is off by default, and one switch for
all your Claude sessions. With it on, a session whose file is over 20 MB
is trimmed with the first message you send after a window reload, or
after opening the session again. Its file keeps the last 7 days, and a
little more: it is cut at a compaction, the newest one over 7 days old,
and one with none that old stays whole. It is trimmed again once there
are 7 more days to move, so in between its file grows to about 14 days.
What is older moves to a file beside it, named for the last day in it and
zipped within a day. The agent is told where it is; a session's usage
table, a move to Codex and finding the session that made a PR read it
too; and a copy of the session gets it as well. It goes when the session
does: at once when you delete it here, or a week after Claude Code
deletes one you haven't used for 30 days. So if you move a session's file
out of `~/.claude/projects` yourself, take the files named
`….jsonl.until-…` beside it along.
Other programs that read Claude Code's files, such as cost trackers, no
longer see what has moved.

Hover over the switch's words to see the days and the size, and click
them to change either (`agents.trimTranscripts.days`,
`agents.trimTranscripts.megabytes`). Hover over a session to see how big
its file is and how many dated files it has. See
[the design](../../docs/notes/280-sessions.trim-transcripts.md).

The switch under it, **Keep sign-ins in VS Code**, is off by default, and
shows only where your company's file names a tool whose sign-in can be
kept: see [the design](../../docs/notes/140-sign-ins.kept-in-vs-code.md).

Tabs do not share history. **Hand off** (`Agents: Hand Off Last Answer to
Another Tab…`, in the `…` menu of the title bar and in the command
palette) pastes the active tab's
last answer into another tab's input box, or into a new tab. That is the
only bridge between tabs, on purpose: shared context would defeat each
agent's caching. One tab can change vendor, though: the next section.

## Switching between Claude and Codex in a tab

A tab can go on with the other vendor: Claude does the work, GPT-6 Astra
reviews it and opens the PR, in the same tab. The footer's list of
profiles, behind its mark and its profile pill
([profiles](#profiles-in-the-footer)), has the other vendor's profiles
too. Each opens **Continue on Codex** or **Continue on Claude**: the
models that profile runs. Clicking the profile's own name goes on with
the model last used there; clicking a model row uses that model's default
effort; its › menu pins one of the effort levels that model accepts.
`Agents: Continue This Tab in Codex…` and `…in Claude…` also switch from
the command palette and the title bar's `…` menu, restoring that vendor's
remembered effort when it is valid for the model chosen there. The switch
is immediate, and nothing is sent until you send. Only an idle tab
switches.

Neither vendor can resume the other's session (the records are each
vendor's own, and the reasoning in them is sealed to the provider that
made it), so the new agent is handed the conversation as text, ahead of
your next message: every message of yours and every reply, in full; each
tool call as one line (`Read src/a.js`, `Bash: make test → failed`),
without its output; no thinking. Tool output is three quarters to nine
tenths of a working session, so this is about a tenth of its tokens. A
task-sized conversation goes whole; a long one sends its latest turns,
and Claude's latest compaction summary, inline, up to about 40K tokens,
and writes the whole of it to a file under `~/.cache/agentic-works/handoff/`,
readable by you alone, which the message names. A divider in the
transcript, with the new vendor's mark, says how much goes and from
where to where, by profile (`sent from Claude on claude (personal) to
Codex on your ChatGPT login`), as a warning when the conversation leaves an
account of your own, Bedrock or a gateway, for a vendor's service; its
**Preview** opens the exact text, until the first message has taken it.

The composer, the footer's mark, profile pill and usage readings, and the
editor tab's icon follow the vendor and the profile the tab is on.
Each vendor keeps its own model, effort, and mode: a vendor
the tab has not used starts on its defaults, one it used before gets back
what it had, and a permission mode is never carried across. Switching
back resumes the vendor's earlier session, on the profile picked now, and
hands it only what the other said since, so Claude's prompt cache is
still warm if the detour was short. After a window reload the tab reads both records back, in the
order it went, dividers included. A tab that has been on both shows the
other vendor's dot beside its mark in the sidebar and the way it went in
its tooltip and in the sessions list (`Claude → Codex → Claude`), where
any of its records opens it; a name you give it goes to every record.
Each switch is logged in the Perch output channel (View › Output ›
Perch). The design and the measurements are in
[note 222](../../docs/notes/222-tab.switching-vendors.md).

## Setup, step by step

1. **VS Code 1.92 or later.** Under Remote-SSH or code-server, connect
   first and do the rest in that window: Perch, the agents and the index
   run where the workspace is.
2. **Install Perch** from the Marketplace; Agentic Works Audio
   (dictation's recorder, on the local machine) and the Claude Code and
   ChatGPT extensions (whose programs Perch runs) come with it. Reload, then
   **Ctrl+Alt+P** (Cmd+Alt+P on a Mac).
3. **The layout in the picture.** Open a file, start a Perch tab, drag
   its tab to the right edge of the editor area: a second group. Perch
   locks a group that holds only its tabs, so files from the Explorer go
   to the middle group — which must stay unlocked: lock it too and
   every file opens a third group. **+** in the Perch group's title bar
   opens the next session there. It all comes back after a reload.
4. **Pick a profile** for each kind of tab. A tab whose vendor has none
   opens the footer's list on **＋ Add a profile…**, where a name and a
   way make one: a Claude sign-in (the login already in `~/.claude`, or
   a new one in the browser), an API key, Bedrock or a gateway for
   Claude; ChatGPT, an OpenAI key or Bedrock for Codex. A company's
   install comes with the company's profiles: its gateway's and, where
   the company file names one (`signIn`), a sign-in of the company's,
   which new tabs on a new machine start on.
   [Profiles](#profiles-in-the-footer) and [Logins](#logins) have each
   one.

In the picture: the Perch group's tabs and title bar (**+** new tab, and
past sessions, which had a clock icon of their own then); the transcript
with a tool card and the turn's result line; the composer with its tools (**+** files, **/** commands,
the context ring, the cache clock, the model pill, IDE context, the
permission bolt, the microphone, send); and the footer: the profile's
icon and the profile pill, **usage**, **index**, **sub-agents**, and the
plan's reading. The picture is from before profiles: its footer shows
the other vendor's mark and the backend pill, `sub`. Since then the
composer's **+** for files is a paperclip, and the footer's **usage**
pill is gone: the reading opens the same panel. Every control is
numbered and named in [note 214](../../docs/notes/214-agents.setup.md), which is the
same guide at full length.

## Install

From the marketplace: install **Perch**; Agentic Works Audio, the
microphone companion, and the Claude Code and ChatGPT extensions come with it. Log
in to each vendor when Perch asks, on the first message to a tab of that
kind (see Logins below).

From a checkout:

```
make install         # in the repository's root: Agentic Works, linked into the extension dirs
make install-audio   # in parts/agents: Agentic Works Audio, linked the same way
```

Step by step, from a bare VS Code to the working layout and a profile
for each vendor: [note 214](../../docs/notes/214-agents.setup.md).

Reload the window, then press **Ctrl+Alt+P** (Cmd+Alt+P on a Mac):
`Agents: Open` brings back the tab you last used, or, with none open, the
sessions list, which starts a new tab of either kind at the top. The same
is behind the Perch icon in the activity bar and `Agents: New Tab…` in the
command palette.

## Profiles, in the footer

A profile is a named way to connect, for the whole machine, and each tab runs on one, picked in its footer. So one
window can have a Claude tab on a company's Claude Enterprise, one on a personal subscription, and one on the
company's gateway, each going on with its own conversation. The design, and the decisions made as it was built, are
in [note 230](../../docs/notes/230-profiles.how-a-tab-connects.md).

| Vendor | Way | What the profile holds |
|---|---|---|
| Claude | Claude sign-in | a Claude Code folder with a login of its own, or `~/.claude` |
| Claude | AI gateway | a gateway file: the company's, or one of its own |
| Claude | Anthropic API key | a key file, readable by you alone |
| Claude | Bedrock | an AWS profile and region |
| Codex | ChatGPT sign-in | Codex's own login, in `~/.codex`; one such profile at most |
| Codex | OpenAI API key | a key file, readable by you alone |
| Codex | Bedrock | Codex's Bedrock settings, as [below](#usage-in-the-footer) |

**The footer** starts with the icon of the tab's profile (below), a picture that opens nothing and moves while the tab
works, then the profile pill, which reads the profile's name, with ⚠ while it can't run and why in its tooltip.
A tab with no profile reads `no profile`. The pill opens the list: every profile of both vendors, in your order, each
with its icon and its way in grey, the tab's ticked, then **＋ Add a profile…**, with a plug at the end of its row that
opens the Connections page at the tab's profile, and, with two Claude sign-ins of your own, **＋ New group…**
([groups](#groups-of-profiles)).

- A profile of the tab's vendor moves the tab there. Its process ends, after the turn if one is running, and the next
  message resumes the same conversation on the new profile; the prompt cache starts over. A Claude tab takes the model
  and effort it last had on that profile, else those last chosen there in any tab, else the profile's default.
- A profile of the other vendor opens **Continue on Codex**, or **Continue on Claude**: the models that profile runs,
  each with its efforts. The conversation goes over as text, as in
  [switching](#switching-between-claude-and-codex-in-a-tab). While a turn runs they are greyed out, marked "Once
  this turn has ended."
- Between two Claude sign-ins the conversation goes on, as their folders share `~/.claude`'s conversations. If the
  new account's org refuses another account's session, the tab says so and goes on in a copy of it, under the new
  account, sending the message again. The original stays as it was.
- A Codex tab moved between OpenAI and Bedrock, whose threads can't cross, hands the whole thread over as text to a
  new one, after the turn.
- **Renaming.** The ✎ right after a profile's name, shown while the pointer is on its row or the row has the focus,
  or F2 on the row, makes the name a field in its row, with the list still open. Enter saves; Escape puts the name
  back; a click outside closes the list and keeps the old name. A name that can't be used (taken, ignoring case;
  empty; over 200 characters) says why under the field. The tabs on the profile stay on it, and nothing restarts,
  even during a turn. Every profile but the company's (its gateway's and its sign-in's), which the company file names,
  can be renamed here or with **Rename** on the Connections page.
- **Moving.** Drag a row up or down, as a tab in VS Code: a line shows where it will land, and the list stays open. A
  press that moves less than 4 pixels is still a click. Alt+↑ and Alt+↓ move the focused row one place; Escape stops a
  drag. Every profile moves, the company's too, and **＋ Add a profile…** stays below them. The order is one for the
  machine, kept in the list's file: every window's list and the Connections page follow it. Nothing restarts, even
  during a turn.

**New tabs** start on their vendor's profile last used: the profile of the last message sent, in any window; with
none yet, the vendor's first in the list. A tab whose vendor has no profile opens its list on **＋ Add a profile…**,
and its messages wait until it has one. So does a tab whose profile was removed in another window. A message on a
profile that can't run (signed out, no key, no AWS credentials) goes back in the box, with that profile's way in:
**Sign In**, its gateway file, or what to set up.

**Adding.** **＋ Add a profile…**, in the list and on the Connections page, opens Connect Claude's panel as **Add a
Profile**: a name (at most 200 characters, as for Rename and Change…), then the way, with its form and its check.

- A Claude sign-in runs from `~/.claude` while no profile does. If `~/.claude` holds a login already, **Use This
  Login** adds it as it is, and **Sign In…** signs in another account in a folder of its own,
  `~/.config/agentic-works/profiles/<id>/claude/`, so that login is never replaced, nor is an Anthropic Console account
  that `claude` in a terminal is signed in to. Sign In… runs `claude auth login` for the folder in a terminal; the
  browser does the rest, a company's SSO included. On Linux and macOS the line it types names the folder itself (through
  `/usr/bin/env`), as the profile's process gets it, so what your shell's startup files export, or a tmux server holds,
  can't sign another folder in. With VS Code in a browser it needs no terminal: see **With VS Code in a browser** below.
- Such a folder shares everything in `~/.claude` through links (`CLAUDE.md`, settings, skills, agents, commands,
  plugins, conversations and history), except what belongs to the account. Its `.claude.json` is its own, with your
  MCP servers and each project's trust copied in at each start; MCP servers that sign in with OAuth sign in again
  under it. On macOS its login has a Keychain item of its own. On Windows, where links need an administrator, a
  sign-in runs on `~/.claude` only.
- A Claude sign-in can be given a **Label**, here or later on **Change…**: accounts with the same label make a
  [group](#groups-of-profiles).
- A key, gateway or Bedrock profile is saved once its check passes. Where a check can't tell, **Save anyway** saves it
  unchecked.
- A profile added from a tab's list moves that tab to it once it is connected; one added from the Connections page
  moves none.

**The account a sign-in lands on.** Claude Code's sign-in approves whichever account claude.ai is signed in as in your
browser, so a Claude sign-in profile names its account: Sign In… asks for an **Account email** (Use This Login takes
the account `~/.claude` holds), kept in `~/.config/agentic-works/profile-accounts.json`. Every sign-in of the profile
runs `claude auth login --email <account>`, Connect Claude's **Log In** included, and the login that lands is checked:
it must be that account, and not another sign-in profile's. One that isn't the profile's account, in a folder of its
own, is signed out at once. One on another profile's account, one in `~/.claude`, or one whose sign-out fails stays
where it is, and the profile reads as on the wrong account. Either way the profile is signed out or on the wrong
account, and doesn't run: its tabs wait with **Sign In**, and the panel, or a warning, says which account landed and to
log out of claude.ai in the browser, or sign in there as the profile's account, then press **Sign In** again, as in
[note 230](../../docs/notes/230-profiles.how-a-tab-connects.md#the-account-a-sign-in-lands-on). One whose account
couldn't be read doesn't run either, until a sign-in passes. Profiles added before this take the account their login is
for, once.

**Where a sign-in opens.** On Linux and macOS, a sign-in for an account opens its page itself: in the browser profile
signed in to that account (Chrome, Chromium, Edge or Brave, matched by the account each browser profile is signed in
to), else in a private window, where no account is signed in to claude.ai (Firefox too, on Linux). A notice says
where it opened and which account to sign in as. Claude Code hands the page over through `BROWSER`, set on the
sign-in's typed line to a script in a folder of its own under the extension's storage, gone with the sign-in. Elsewhere
(Windows, a remote window, Safari and other browsers) the sign-in opens as before, and the notice names the account. A
refused sign-in, where a private window can be opened, offers **Sign In in a Private Window** (**Log In in a Private
Window** in Connect Claude), which runs it again there. See
[note 230](../../docs/notes/230-profiles.how-a-tab-connects.md#where-a-sign-in-opens).

**With VS Code in a browser,** on a server with Linux or macOS, a Claude sign-in needs no terminal. Its page opens in a
new tab, once you let VS Code open the site, and ends with a code. Paste it where Agentic Works asks: in Get started's
sign-in step when you pressed Sign In there, else in a box at the top of the window. **Copy the link** gives the page's
address, to open in a private window when your browser is signed in to claude.ai with another account. Cancel, or
closing the box, ends the sign-in; so does reloading the page. If Claude Code gives no such page, the sign-in opens in
a terminal, as elsewhere. See
[note 230](../../docs/notes/230-profiles.how-a-tab-connects.md#a-sign-in-in-a-browser-window).

**The Connections page** shows the profiles where Claude's row was, in the list's order, each with its state
(`Signed in as <email>`, `Connected with …`) and its controls: **Sign In** for a Claude sign-in, **Log In** and
**Device Code** for ChatGPT, then **Change…**, and **Rename** and **Remove** on those you added. The profile Connect
Claude set up has Connect Claude's control in place of its way's, then **Change…** unless it is the company's gateway
profile. The company's sign-in profile has **Sign In** alone. The **Connections** button of the AI Agents view opens
the page at the profile of the active tab (of this window's own chats), and the list's plug at its own tab's.

- **Change…** opens the profile's name, its icon (below) and its way's form. A Claude sign-in's, ChatGPT's and the
  one Connect Claude set up show a line in place of the form: only their name and icon change there, and a Claude
  sign-in's label. On the company's gateway profile, **Change…** is Connect Claude's, where its key is set. A Save that
  changes only the name or the icon keeps them at once and checks nothing; one that changes a setting, or nothing, is
  checked as before. The Claude tabs on it take up a changed setting, after a turn that runs.
- **Remove** asks first, saying what goes and how many tabs are on it. It deletes only what the profile made for
  itself, in `~/.config/agentic-works/profiles/<id>/`: a sign-in's folder, once what its runs made there has moved
  into `~/.claude` and Claude Code's own sign-out has run there (not when another profile is on the same account, as
  the company's sign-in profile may be: the folder then goes without it); and its own key or gateway file. The
  conversations stay, and so do `~/.claude`, `~/.codex`, a Console account that `claude` in a terminal is signed in to,
  and the files Connect Claude saved.

**A profile's icon** shows on its tabs, in the editor and in the sidebar's tab strip, at the head of the working line,
as the footer's mark, and in the pill's list. There are four: Claude's, Codex's, the cube (a cube in outline, Agentic
Works' own drawing) and the company's mark, where the company file has one. A profile starts on its way's: Claude's for
a Claude sign-in, a gateway or an Anthropic key; Codex's for ChatGPT or an OpenAI key; the cube for Bedrock, Claude's or
Codex's. The company's profiles show the company's mark. Another is picked in the **Icon** row of a profile's
**Change…**, where its way's own reads `default`; picking that one makes it follow its way again. The picks are kept in
`~/.config/agentic-works/profile-icons.json`, by profile id, and every window follows the file, so a pick shows at
once, mid-turn too, and nothing restarts; Remove deletes a profile's entry. While a tab works, its icon moves on the
editor tab, the working line and the footer, as in [Where tabs live](#where-tabs-live): the cube turns, its lines
pulsing orange. An icon that can't be shown here (Claude Code or the Codex extension not installed, or the company file
without its mark) shows as its way's. The design is note 230's
[A profile's icon](../../docs/notes/230-profiles.how-a-tab-connects.md#a-profiles-icon).

**Where things are kept.** The list is `~/.config/agentic-works/profiles.json`, with no secrets in it, shared by
every VS Code on the machine. Keys are in files readable by you alone: Connect Claude's
`~/.config/agentic-works/anthropic-key`, the OpenAI key's `~/.config/agentic-works/openai-key`, and a profile's own
in its folder. Each is flushed to disk before it is put in place. The labels are beside the list, in
`profile-labels.json`, and which account is at its limit is in `limits/`. Two installs that share a HOME but not a
company file share the list, and the one without a company file takes the company's profiles off at each start: give one
of them its own list with `PERCH_PROFILES_FILE`. A profile removed in one window while another window's tab still runs
on it can leave its folder behind, unlisted, to delete by hand.

**From an earlier version.** The first start with profiles makes the profiles your tabs and Connect Claude were on,
and Codex's, if you had chosen its backend: `claude (personal)` on `~/.claude`, `AI gateway`, `Anthropic API key`,
`Bedrock`, `codex`, `OpenAI API key` and `Codex on Bedrock`, or the company's. A login no tab used makes none. The
OpenAI key moves out of VS Code's secret storage into its file. The window's backend goes, and with it Agents: Switch
Claude Backend (Subscription / API), Agents: Switch Codex Backend (ChatGPT / API key), Agents: Set OpenAI API Key for
Codex… and Agents: Forget the OpenAI API Key for Codex. Every tab is on a profile, picked from the profile pill in its
footer, and a key is set with Add, or with a profile's Change… on the Connections page.

### Groups of profiles

Claude accounts with the same **Label** make a group, in the list's order. A tab that follows the group runs on the
first account that has room. Only Claude sign-ins you added can be in one.

- **Making one.** **＋ New group…** in the footer's list: a name, and the accounts, ticked in the order to use them. Or
  type the same Label in **Add a Profile** or **Change…**.
- **Following it.** The tab you made the group in follows it, if it is on one of the accounts. Every other open tab
  stays on its account, also at its limit, until you pick the group's row there. A new tab follows the group when the
  account used last is in it.
- **At a 5-hour or weekly limit** the tab says so in a line and goes on by itself with the next account: the same
  conversation, model and effort. Commands and agents in its background end, and Claude is told. Every tab that follows
  the group, in any window, leaves that account alone until the limit ends; then it goes back with its next message.
- **Waiting.** With every account out, the tab says which is back first and when, and carries on by itself then. What
  you send meanwhile is queued, and **Cancel** puts it back in the box. The Sessions list says "waits until 4:00 PM". If
  the time came while the window was closed, the tab offers **Continue** and sends nothing by itself.
- **Off for one tab:** pick an account's own row in the footer's list. The tab stays on it, also at its limit, until you
  pick the group's row again.
- **Due date.** Each account has this switch, in **＋ New group…**, in the footer's list and on the Connections page,
  beside the time its week resets. Accounts next to each other that have it on are used by whose week resets first, so
  that what is left of a week isn't lost. One with it off keeps its place in the list. It is off to start with.
- **Off for good:** **Remove Group** on the Connections page. The accounts stay. **Rename** is there too.

The design, the lines a tab says and the known limits are in [note 232](../../docs/notes/232-profiles.groups.md).

## Logins

Both agents run on the logins on the machine with the workspace: Claude
Code's (`~/.claude`, and a Claude sign-in profile's own folder) and
Codex's (`~/.codex/auth.json`). Nothing is copied from elsewhere, so a
fresh remote has neither. Each tab runs on its profile
([profiles](#profiles-in-the-footer)); these are the profiles' ways.

- **Claude, on a sign-in**: the first message to a tab on a Claude
  sign-in profile with no login is held back, the text put back in the
  box, and **Sign In** offered: `claude auth login` in a terminal, for
  that profile's folder, run with the `claude` the tabs run
  (`agents.claude.executable` when it is set), and off Bedrock and Vertex
  even when `~/.claude/settings.json` sets `CLAUDE_CODE_USE_BEDROCK=1` or
  `CLAUDE_CODE_USE_VERTEX=1` (for `~/.claude`, the Claude Code panel only
  when no program is found). On Linux and macOS the line typed into the
  terminal carries that environment itself, through `/usr/bin/env`.
  Perch notices when the login lands and says so; send the message
  again. One login runs at a time: pressed again while one waits, Sign
  In brings its terminal back, and closing that terminal ends the wait.
  On Windows the terminal runs `claude` itself, with no shell in between,
  and closes when it ends. The footer's "log in" does the same at any
  time, for the tab's profile. With VS Code in a browser there is no
  terminal: the page ends with a code, and a box asks for it
  ([profiles](#profiles-in-the-footer), "With VS Code in a browser").
- **Claude, on Bedrock or an API key**: a Bedrock profile runs on the
  AWS credentials or a profile on the workspace machine (`~/.aws`, or
  `AWS_*` variables), with the AWS profile and region it was added with.
  To run other models than Claude Code's defaults, name them in the
  `env` block of `~/.claude/settings.json`, as for `claude` in a
  terminal: `ANTHROPIC_MODEL` is the default,
  `ANTHROPIC_DEFAULT_OPUS_MODEL` and the like are what "Opus" and the
  others mean (`ANTHROPIC_DEFAULT_HAIKU_MODEL` does small work too), and
  `CLAUDE_CODE_SUBAGENT_MODEL` is the sub-agents'. They go before the
  machine's exports, and a model picked in the tab before the default.
  They are for every Bedrock profile: a name without a region's prefix
  (`claude-opus-4-8`) works in each region.
  An open tab restarts for a change with its next message, and its model
  menu follows. Where that file sets up a gateway (`ANTHROPIC_BASE_URL`
  or an `apiKeyHelper`) or another cloud, the names are for that, and a
  Bedrock tab takes none. So are names exported beside a gateway's
  address or another cloud's switch: no tab off it takes them, on a
  sign-in or an API key either. With Bedrock's switch on beside that
  address or that cloud's, though, `claude` goes to Bedrock, and the
  names are Bedrock's. An exported `ANTHROPIC_API_KEY` is no
  AWS credential: without one, a Bedrock profile, Claude's or Codex's,
  can't run. An Anthropic API key profile runs on its key file only: its
  process has no other token, no `ANTHROPIC_BASE_URL` and no
  `apiKeyHelper`, so the key goes only to Anthropic's API. With nothing
  to run on, the first message is held back, and the note opens
  `settings.json`, or Connect Claude for a key.
- **Other clouds**: Claude Code can also run on Microsoft Foundry, Google
  Vertex AI, and the Claude Platform on AWS or on Google Cloud. One of
  them switched on in `~/.claude/settings.json`, in a folder's own
  settings or by an export (`CLAUDE_CODE_USE_FOUNDRY=1`, say) is for
  `claude` in a terminal: a tab goes where its profile says. Only a
  gateway's own file can send its tabs to one.
- **Whose key a tab uses**: a tab on a sign-in, an Anthropic API key or a
  gateway runs on its own login or key, whatever key, token,
  `apiKeyHelper` or Console account (`ANTHROPIC_PROFILE`) is named in
  `~/.claude/settings.json`, in a folder's own settings or by an export,
  and whatever key `/login` saved: those are for `claude` in a terminal.
  A process gets its key in its environment and in its settings. Any user
  of the machine can read a process's arguments, so settings with a key
  are a file, in `~/.cache/agentic-works/launches`, that only you can
  read and that goes as the process ends. A new API key, saved in Connect
  Claude, in **Change…**, in another window or by hand, reaches each tab
  on that profile with the first message sent after its current turn
  ends: the tab says so and restarts, and the conversation goes on. A
  message sent during the turn still goes on the old key. The request
  headers set for `claude` in a terminal (`ANTHROPIC_CUSTOM_HEADERS`, in
  `~/.claude/settings.json` or exported), one of which can be a key, go
  with a tab's requests only where that `claude` sends them too: to
  Anthropic, to Amazon Bedrock or to the same gateway. Bedrock's own, a
  guardrail's say (`X-Amzn-Bedrock-GuardrailIdentifier`), always go with
  a Bedrock tab's. The Perch output channel (View › Output › Perch) says
  so when a tab starts without the others, and why. A header a gateway
  needs goes in the gateway's own file. One thing a tab can't change:
  with `~/.claude` signed in to a company's gateway by Claude Code's own
  `/login`, every tab goes there, but one on a sign-in with a folder of
  its own.
- **LLM gateway**: a Claude tab can be put on a gateway, an
  Anthropic-compatible endpoint reached with `ANTHROPIC_BASE_URL` and a
  token, as a company's LLM proxy is. The variables live in a file of
  yours, `~/.config/gateway-claude/env` by default
  (`agents.claude.gatewayEnv`), written as a shell reads it: `export
  ANTHROPIC_BASE_URL=…`, `export ANTHROPIC_AUTH_TOKEN=…` (or
  `ANTHROPIC_API_KEY`), any model names (`ANTHROPIC_MODEL`,
  `ANTHROPIC_DEFAULT_OPUS_MODEL`, …) and any request headers the gateway
  needs (`ANTHROPIC_CUSTOM_HEADERS`, one a line, all in one pair of
  quotes). The same file can drive a terminal launcher.
  **Agents: Set Up a Gateway…** fills it in from a form in an
  editor tab: the base URL, the token (shown only as set, with Replace;
  it is never sent back to the page) and, folded away, the model names.
  Saving makes the file from the template when there is none, else
  changes only those lines and keeps the rest (comments, your own lines,
  `ENABLE_PROMPT_CACHING_1H`); the file is left readable by you alone
  (0600), and a folder made for it by you alone (0700). The form then
  offers **New Claude Tab on the Gateway**. A tab on the gateway runs its
  Claude Code process with those variables, in its environment and as
  settings of its own (Bedrock and every other cloud off unless the file
  sets one; and no key or token but the file's, so none of your own goes
  to the gateway), and that is all: nothing is written to
  `~/.claude/settings.json`, and the session, its record, your
  `CLAUDE.md`, memory, and MCP servers are the same as any other tab's.
  The gateway is sent a token both ways, as a bearer token and as the key
  (`x-api-key`). For one that refuses the second, put `export
  ANTHROPIC_CUSTOM_HEADERS="x-api-key:"` in the file, which leaves that
  key blank. A `claude` that a command starts in the tab reads your
  `~/.claude/settings.json` for itself: a key named there, or saved by
  `/login`, it sends the gateway too. A gateway is a profile: the
  company's, on this file, or one added with **AI gateway** in Add a
  Profile, with a file of its own. Put a tab on it from the footer's list
  under any Claude tab (or with `Agents: New Claude Tab on the Gateway`);
  new Claude tabs start on the profile last used. The template also sets
  `ENABLE_PROMPT_CACHING_1H=1`: on a token Claude Code would keep the
  prompt cache for five minutes, after which a turn re-sends the whole
  conversation at the cache-write rate; the hour costs more per write and
  less by the first pause over five minutes. Remove the line if the gateway
  rejects the request. The first message to a tab whose file is
  missing or incomplete is held back, and the note's **Open the File**
  opens that profile's file (made from a template, readable by you
  alone); the button stays under the note. A key, address or model name
  you change later, in the form or in the file, reaches each tab on that
  gateway with its next message, after a turn that runs: the tab says so
  and restarts, and the conversation goes on. When the gateway refuses
  the key, the turn stops, what you sent goes back in the box with any
  messages queued behind it, and a note has the gateway's reason, **Get a
  Key** and **Leave the Gateway**. What `~/.claude/settings.json`
  says does not matter: with Claude set to Bedrock there, or a key or an
  `apiKeyHelper` named, a tab on the gateway still goes to the gateway,
  on the gateway's token alone, because Claude Code applies the process's
  own settings over the user's.
  A tab on the gateway runs its process through a small relay of
  Perch's on the loopback interface, which forwards each request to the
  gateway unchanged and reads the header in which a LiteLLM gateway
  names the model that answered (`x-litellm-model-name`); a routed name
  such as `auto` may send each request anywhere. The line under
  each answer then says what answered the turn's requests, `via
  gpt-6-luna ×3, grok-4.6`, and what the gateway charged for them,
  `$0.0021 this turn`, its own figure (`x-litellm-response-cost`,
  summed) in place of Claude Code's estimate at Anthropic list prices,
  which does not apply to a gateway's names; the tooltip has the
  session's total by the same reckoning. A streamed response carries no price from the gateway, so a
  turn is priced at list rates for the model that answered each request
  (LiteLLM's public price table, fetched weekly) and shown with `≈`; the
  tooltip says so, and gives the token's running total as the gateway
  counts it. The model button's tooltip
  names the last model. The agent is still Claude Code; the model is
  whatever the gateway chose.
- **Codex, on ChatGPT**: the first message to a tab on Codex's ChatGPT
  profile, on a machine with no login, is held back, the text put back in
  the box, and the login offered two ways.
  **Log In** runs `codex login` on the workspace machine and opens
  ChatGPT's sign-in page in your browser; the page returns to a local port,
  which VS Code forwards to the workspace machine when it is remote, so
  this works for anyone with a browser. **Device Code** runs
  `codex login --device-auth` in a terminal instead: a link and a one-time
  code, for a machine with no forwarding, which ChatGPT has to allow first
  (Settings → Security and login → App security → "Enable device code
  sign-in"). On Windows that terminal runs `codex` itself, with no shell
  in between, and closes when it ends; closing it ends the wait. Either
  way Perch notices when the login lands and says so; send the message
  again.
  A login can also end later: ChatGPT ends the session on a logout, a
  password change, a revoked session, or when the same login is refreshed
  on another machine. **Give each machine its own login: never copy
  `~/.codex/auth.json` from one machine to another**, since the two copies
  share one session and the first to refresh it ends the other's. When
  Codex reports its login refused (`token_revoked`,
  `refresh_token_invalidated`, "Your session has ended"), the tab puts the
  message, and any queued behind it, back in the box, says why under the
  error with **Log In** and **Device Code**, and holds further messages on
  that machine until there is a new login (or until another Codex there
  refreshes the file), across window reloads. The login waits for a new
  `auth.json`, so signing in again works though the old file is still
  there. One login runs at a time (it listens on a fixed port): pressed
  again while one waits, from the note, the notification, or another tab,
  a button opens the same sign-in page again, or brings back the Device
  Code terminal; once the login lands, every
  login note in every Codex tab says so in place of its buttons.
  On the gateway the model menu is the gateway's own list
  (`GET /v1/models`), one entry per model, grouped Claude, OpenAI and
  routers; the effort menu offers the levels the gateway names
  (`opus-high`), and the choice is sent as that name. The default is
  `ANTHROPIC_MODEL`. When the gateway does not answer, the menu is the
  file's names: opus, sonnet and haiku as `ANTHROPIC_DEFAULT_*_MODEL`
  map them. Each Claude profile keeps its own model and effort: a tab
  moved to a profile takes what it last had there; on one it was never
  on, what was last chosen there in any tab; else that profile's default.

## Permissions

Claude: the SDK calls back on every tool use and perch shows Allow /
Always / Deny. The request reads as what it is: for an edit, the file
and the change as a diff, removed lines then added; for a new file, the
file and what goes in it; for a command, the command and what it is for.
A prompt that waits for you stays above the message box, whatever the
transcript goes on to show.
Deny, like Skip on a question Claude asks, stops what the session is
doing, sub-agents working in the background included, and hands the turn
back to you, as Stop does; answering a question,
with No or anything else, lets Claude carry on.
The default mode for new tabs is a setting
(`agents.claude.permissionMode`) and each tab can switch live.

Each workspace of the Repos sidebar has five switches for what a Claude tab may do without asking in its folders
(read, edit, delete, git commit, git push), and each local copy of a repo can override them for itself. They are set
from the gear on a workspace line in the Repos sidebar, and a copy's in its repo's tab (its Permissions page, opened
from the copy's row or the repo's). Five more are not about a folder and are set
once for every tab: run shell commands, fetch from the web, read from Jira, Confluence, Teams, …, send, post or change
there, and start sub-agents. They live in the central **Permissions** tab, opened from the **Permissions** entry in the
AI Agents side bar (or the shield in the Repos sidebar's title bar), and all start on, in a fresh install and in one
updated from an earlier version. The tab's **This tab** section shows, for one Claude tab, each of the ten rows, whether
it is on or asks, and where that comes from; it follows the Claude tab used last. **Permissions…**, the last row of a
Claude tab's permission mode menu, opens it for that tab. It opens where a file would, as a repo's tab does, and
splits the window only when every group holds chats. In a [shared tab](#chats-of-your-other-windows) it opens the
switches of the window that has the chat, as those are the ones the chat runs by, in a tab named for that window. See
[note 710](../../docs/notes/710-permissions.per-folder.md#split).
A workspace's dot folders, such as a repository's `.git`, `.vscode` and `.claude`, follow them as its other folders
do, and so does Claude Code's own check on writing a file of its lists (one there, a `lefthook.yml`, an `.npmrc`);
home's own dot folders (`~/.ssh`, `~/.claude`) and `~/Library` always ask, also where a link among them leads (a
dotfiles repository's), and so does Claude Code's folder where the tab's `CLAUDE_CONFIG_DIR` puts it.
Rules of yours in Claude Code's own settings win over the switches: with one to ask before `git push`
(`permissions.ask`: `Bash(git push:*)`), you are asked about `npm test && git push` too, and the card names the rule
([note 710](../../docs/notes/710-permissions.per-folder.md#ask-rules)).
The folders in `/tmp` are covered too, for reading and editing only, while `agents.permissions.tmp` is on, as it is
by default: files directly in `/tmp` still ask, and so do commands in a tab working there
([note 710](../../docs/notes/710-permissions.per-folder.md#tmp)).
Of home's own, only Agentic Works' copies are read without asking: the chats and channels, the tickets and pages, the
PR and commit pages, and the email threads its parts write under `~/.cache/agentic-works/copies`, and each part's
current item at the top of `~/.cache/agentic-works` (`current.teams`, `current.jira`, `current.confluence`,
`current.email`, `current-pr.md`, `current-commit.md`), and beside them the lists of what needs you (`needs-you.teams`,
`needs-you.email`) and the names of your Teams chats (`chat-names.teams`).
An older version's places (`~/.chirp`, `~/.jay`, `~/.cache/agentic-works/repo-pages` and
`~/.cache/agentic-works/email`) count too, while they are there, until a later release drops them. They follow
"Read from Jira, Confluence, Teams, …" of the workspace the tab works in, wherever in it, and a tab in no workspace
reads them without asking. Only reading, only those files by name, and never through a link
([note 710](../../docs/notes/710-permissions.per-folder.md#copies)). Needs you's counts, in each part's
`~/.config/agentic-works/<part>/counts/`, aren't among them: a tab asks before it reads one, as for the rest of home's
own ([note 610](../../docs/notes/610-needs-you.rules.md)). Where these and the agents part's other folders are, and
what becomes of an older version's: [note 131](../../docs/notes/131-folders-under-one-name.md).

Codex: the SDK runs `codex exec`, which is non-interactive. Approvals
resolve by policy (`agents.codex.approvalPolicy`) and the sandbox
(`agents.codex.sandboxMode`). There is no per-command prompt.

Codex's sandbox on Linux is bubblewrap, which needs unprivileged user
namespaces; a container that forbids them (a JupyterHub pod, say) fails
every command with `bwrap: No permissions to create a new namespace`, and
Codex has no other sandbox there. When that happens Perch asks whether to
run Codex without a sandbox, for that tab or for every tab on that
machine from then on; the choice is remembered by hostname, and such tabs
say so when they open.

## The composer

Each kind of tab takes its own vendor's look, so a Claude tab feels like
Claude Code and a Codex tab like Codex.

**Claude tab**, left to right:

| Tool | What it does |
| --- | --- |
| paperclip | Add files or folders to the message, from anywhere on the machine: each becomes a chip above the message box (see below). |
| **/** | Slash commands, read from Claude Code. Typing `/` opens the same list, filtered as you type; Enter completes. |
| ring | How full the context window is. Amber at 80%, red at 95%. |
| clock | Minutes until the prompt cache goes cold. A message sent before then is billed at the cached rate. One hour on a subscription, five minutes on API or Bedrock, unless you set `promptCacheTtl`. |
| pill | Model and effort. Opens the tab's models; a model's **›** opens its efforts ([model and effort](#model-and-effort)). |
| `↯` | Fast mode on or off, on a model that has it ([fast mode](#fast-mode)). |
| bolt | Permission mode: Ask, Edits, Plan, Auto, Bypass. Bypass picked in a chat that is in another mode may start only with your next message, which then ends work running in the background, and a wake-up that Claude has set itself. Until then, while Claude works, the button shows the mode it works in, and a line in the chat says so. |
| square | Send. While Claude is working it becomes Stop. |

**Codex tab**: the paperclip, then the sandbox behind a shield (Read only,
Workspace, Full access, the last in amber), the model with its effort,
**IDE context**, and a round send button.

**Adding files** ([note 223](../../docs/notes/223-tab.adding-files.md)). A file or folder added
to a message shows as a chip above the message box (its name, the full path on hover, an × to take
it off) and goes with the next message only; a message queued while a turn runs takes its chips with
it. Four ways in: the paperclip; typing `@` at the start of the box
or after a space, which lists the files and folders under the tab's folder that match what follows
(`@/…` or `@~/…` lists that folder instead; arrows, Enter or a click to pick, Tab to go into a folder,
Escape to close); dropping files from VS Code's Explorer on the composer (hold Shift, as VS Code asks
for a drop into a page; the system's file manager gives a page no path, so use the paperclip for those);
and **Add to Chat** on a file or folder in the Repos sidebar. On Linux and Windows the paperclip first asks
**Files…** or **Folders…**, as VS Code's dialog there takes one or the other. Claude gets each as an
`@`-mention, which Claude Code expands itself (quoted when the path has a space); Codex gets the paths
in a short block and reads them. A file gone by the time the message is sent is left out, and the
message's tag says so. The transcript shows the files' names as the message's tag. Codex runs on this machine through the SDK;
Codex Cloud tasks are not offered (the SDK has no way to run a thread
there), so there is no "Work locally" chooser as in the Codex extension.

**ChatGPT apps and plugins in a Codex tab** (Gmail, SharePoint, and the
rest of ChatGPT's plugin directory) are Codex's own: perch runs `codex
exec`, which takes the plugins installed in the ChatGPT account it is
logged in with and the apps connected there. Two things happen outside
perch, once, on the machine where the tab's Codex runs (over Remote-SSH,
the remote host, as the remote user):

1. Install the plugin with the same `codex` perch runs there (the one in
   the ChatGPT extension when perch's own is not packaged):
   `codex plugin list`, then `codex plugin add sharepoint@openai-curated-remote`.
   It is recorded in the ChatGPT account and cached under `~/.codex/plugins/`.
2. Connect the app on chatgpt.com, in your browser, signed in to the same
   ChatGPT account and workspace as that machine's `~/.codex/auth.json`.
   The first call to an app that is not connected shows a note with a
   **Connect on ChatGPT** button: the link Codex gives, which its own reply
   does not show. Microsoft's sign-in happens there; nothing of it passes
   through perch or the host.

To keep an app read-only, block its tools that say they write, in
`~/.codex/config.toml` on that machine:
`[apps.<connector_id>]` `destructive_enabled = false` (SharePoint's id is
`connector_1e4f6a44acf14e3ca1d96672f8c945bc`).

When a Codex turn starts **sub-agents**, each shows as a line in the
transcript when it starts, reports, takes a follow-up task, and finishes
(`⤷ desktop_audio_transport started`), and the line at the foot says how
many are working (`sub-agents: 2 working, 1 done`, each by name in its
tooltip). Click that count for a table of them: each one's model and
reasoning effort, turns, and tokens, read from the sub-agent's own thread
file as it grows; a sub-agent's end line says the same, as does a past
turn's when a session is read back, and the line that ends the turn opens
to the same table. What they report is encrypted, so only that they
reported can be shown. A **question Codex asks without waiting** shows as a card that
says so: the turn carries on, and your answers go to it as your next
message, queued behind the turn if it is still working. The SDK streams
neither, so perch reads them from the thread's own record in
`~/.codex/sessions/` as the turn runs.

For the **whole session's usage**, click **sub-agents** in the footer of
a tab. It opens a table with one row per thread: the main thread, each
sub-agent it started, and the totals. Codex's threads are read from their
rollout files, Claude's from the session's file (its dated files too,
once trimmed) and the sub-agent files Claude Code keeps beside it. Each
row has the model and effort, turns, input (the cached part shown too),
output, and what those tokens would cost at OpenAI's list prices
(LiteLLM's public price table), with each one's share of the session.
Click a column to sort the sub-agents by it. The table is read from the
session's files when you open it, and again at the end of each turn while
it is open. On a ChatGPT plan nothing is billed per token, so the cost
says where the work went, not what you pay.

A **web search** shows what it searched for, or the page it opened or
looked in, once it completes, with the pages it found under it. Codex says
what a search was only when it ends, so until then the card reads
`web search …` and the foot of the transcript *Searching the web*.

**IDE context**, on both kinds of tab, is on by default for new tabs
(`agents.ideContext`) and remembered per tab. The toggle is green when on
and grey when off. When on, each message carries
the active file and, if there is one, the selection with its line numbers,
as the vendors' own panels do. The transcript shows your message with a
small tag, the file's name and the lines if any, not the attachment itself. The context is read when you
write the message, so a queued message keeps the file that was open then.
A message that starts with one of Claude Code's own commands, such as
`/rename` or `/compact`, goes as you typed it, without the context: those
commands take what follows them as their argument. A skill you start with
its slash command gets the context, as a message does.
A Perch tab in the editor area takes the focus while you type, so the
file attached is the one last focused, as long as it is still open on
screen; the tag on your message says which. A file shown some other way
than as text (a Markdown file opened rendered, an image) is attached by
its path alone while its tab is the one its group shows: it has no
cursor or selection to send. A repo's tab from the Repos part, while it shows a PR's page or a commit's page, is
named the same way, by a file with what the page shows, labelled `(PR)` or `(commit)`
([note 521](../../docs/notes/521-repo-tab.branch-and-commits.md)).

**Open chat.** The button at the foot of the other parts' tabs (a Teams chat, an email thread, a Jira ticket, a
Confluence page, a PR, a commit), and on these items' rows in the side bars, has the icon a new chat would open with
now, which this part offers the others (`src/newChatIcon.js`): that of the profile you last used for a Claude tab. It
calls the hidden command `perch.openItemChat`, which opens the item's one Claude chat, sending nothing, or makes it
with its box empty for your question, nothing sent. A sentence naming the item goes ahead of the new chat's first
message, unseen in its bubble. A chat open in another window is shown here in a
[shared tab](#chats-of-your-other-windows), and
only named where that window can't share it ([note 224](../../docs/notes/224-tab.open-chat.md)). A
PR's chat is the one that made it on this machine, if one did; one that only mentioned it doesn't count, and for a PR
said to be another person's (`pr.mine` false) none is looked for. The chat shown has the keyboard in its box, a draft
there left as it is. `inFront` in the result names the chat's tab when it was in front before the click, which then
changes little on screen. A
Teams message's own **Ask** passes `fill`, a line naming the message: it goes in the chat's box, on a line of its own
after a draft, and `filled` in the result says it went in. A new Claude tab whose
first turn read an item's copy (a Teams chat's, a ticket's, a page's, a PR's or a commit's) takes the item's name when
that turn ends, and becomes its chat if the item has none here or in a window whose chats show here (`itemFromReads`;
the parts' `itemChatOfFile` commands say what a file is; note 224, *A tab that read an item*).

**A TL;DR made ahead.** For each chat, channel and email thread in Teams' and Email's Needs you, a small model writes
one or two short lines ahead of time, what waits on you first
([note 630](../../docs/notes/630-needs-you.ready-ahead.md)). Those parts ask the hidden command
`perch.itemLinesReady` whether a run could go now (the switch, the day's runs, the program and its sign-in; it
prepares nothing), then call `perch.makeItemLines` with the newest messages, their secrets hidden. Teams hands over your
own last message before them too (`last`), for the model to understand them by.
A run goes as a topic is named: on Haiku, or the profile's own model where it has no Haiku; one turn, no tools, no MCP
servers, hooks off and no session kept; on the Claude profile last used, in `~/.cache/agentic-works/tldr`, and stopped
after 60 seconds. Unlike a topic's, its prompt goes on stdin, not as an argument, so another user of the machine can't
read the messages in the process list. A machine with no Claude (no Claude profile; Claude Code not signed in: no login
in `~/.claude`, no Anthropic key, no `ANTHROPIC_API_KEY`, `CLAUDE_CODE_USE_BEDROCK` or gateway; AWS credentials alone
don't count) runs it on Codex instead ([note 631](../../docs/notes/631-needs-you.on-codex.md)): `codex exec -`, the
prompt on stdin, on the Codex profile last used, else Codex's own login, on its catalog's small model at low effort
(on Bedrock, its default model), falling back to Codex's default where that model isn't served. Every tool is off
(`src/quietCodex.js`: no shell, no MCP servers, no web search, no plugins or skills, not the user's `config.toml`),
not only writes: the messages may ask the model to do things, and a read-only sandbox could still read any of your
files. Before its first run, each `codex` program the machine has, for each model, is run once against a stand-in
server on 127.0.0.1, with a fake key, an empty temp home and its proxies pointed at a local listener
(`src/codexCheck.js`), and is used only if what it sends carries no tool and nothing tried another host; it is checked
again after a Codex update. A machine with Claude never runs Codex, even when its Claude can't. The answer says which
ran it (`by`), and its output line says "on Codex (the model)". The conversation's name and its messages sit in a fenced
block, as data, each name and sender on one line. Of its answer, two lines of at most 200 characters are kept, hidden
again. Each run is a
line in the Agents output: how many lines came from how many messages, or why none, never their text. Open chat, given
the lines, draws them at the end of the chat it shows, in a Claude tab not in a turn: your message "TL;DR", tagged with
what was read ("12 messages read, to 14:01"), and the lines as its answer; a new chat's box is then empty, but for a
message's line. Nothing is sent: they go with your next message, in a `<tldr_ahead>` block after the sentence naming
the item, and a chat read back later draws that block as the TL;DR it was. `agents.needsYouTldr.enabled` (on by
default) turns it off: nothing is read or run, and a chat opens as above.

**What asks nothing.** While `agents.needsYouFilter.enabled` is on too (on by default), Teams and Email ask each run to
judge (`judge` in the request) and mark the message that put the row there (`reason`); Email's emails also say whom
each went to (`to`: "to you alone", "to you and 12 others", "you on CC"). A run that reads that message whole is asked,
after its lines, for a verdict line: `VERDICT: yes`, `VERDICT: unsure`, or `VERDICT: no, ` and the kind that fits
best, of ten, from "a file-share notice" to "nothing asked of you"; no only when it is sure. Every verdict line is
taken out before the lines are kept, and the answer adds `verdict`, `{ asks, kind }`: `asks` true, false or null
(unsure), `kind` the kind's id or null. With no verdict that can be read, or verdict lines that don't all say the
same, it adds `unjudged: 'no verdict'`. An email thread whose later emails leave the marked one out of the 8,000
characters is read only as far as that one. Any other run that cuts or leaves out the marked message is asked as above
and adds `unjudged: 'not read'`; one not asked to judge, or with this switch off, is asked as above, byte for byte. The
output's line for a run ends with its verdict (`yes`, `unsure`, or `no` and the kind's id), or why it is unjudged; never
the kind's words.
Teams and Email keep the verdict, and what it is sure asks nothing leaves Needs you (their READMEs); in Teams a row you
have read also leaves, unless its verdict is yes. Every Needs you run, this
switch on or off, is one of the day's 100: each start of `claude`, Haiku's fallback included, is counted just before
it in `~/.config/agentic-works/agents/counts/` as `runs.<teams|email|other>.<reason|talk>` (a start of `codex` as
`runs.<teams|email|other>.<reason|talk>.codex`, against the same 100), every window and editor
together, from local midnight. Past 100, `perch.itemLinesReady` answers
`{ ok: false, why: "the day's 100 runs are used", cap: true }` and a run gives none; a window's first refusal of the
day says so in the Agents output, and `capped.<HH>` keeps the hour, once across windows. A run for talk, such as a
group chat's messages after the @mention that keeps its row, waits 15 minutes from the conversation's last run, and
one for a message that puts the row there 2, as Teams' and Email's claims decide
([note 610](../../docs/notes/610-needs-you.rules.md)).

**Rules in words.** A run also goes by your own rule for Needs you, and by the company's (`needsYou` in the company
file, see Agentic Works' README): what matters to you in Teams and Email, and what doesn't
([note 612](../../docs/notes/612-needs-you.in-your-own-words.md)). Tell any tab, as in *file shares from Kim matter to
me* or *lunch invites never need me*, and its agent saves it with Agentic Works' `agentic-works-needs-you` skill; or
click your row in the Rules tab and write it. It is one file for every tab, `~/.config/agentic-works/needs-you/rule.md`,
read anew at each run: the lines that fit in 1,000 characters count, each whole, and a `<!-- comment -->` doesn't. Both
rules go into what the run is asked, yours last, and where they disagree yours wins; with neither, it is asked as above,
byte for byte. A no by your own rule has a kind of its own, "by your rule" (`yourRule`), offered and read only while you
have one. A rule goes for messages from then on: no run is made again for it. In Teams, a message that was never judged,
under one that your rule lets go, gets a run of its own.

Either rule can be switched off and keeps its text: yours with a line `<!-- off -->` above its first rule, the company's
with `agents.needsYouTldr.companyRule` set to false. Its switch in the Rules tab does it too, and a tab's agent switches
yours when told. A run isn't given a rule that is off.

When your rule changed while a tab worked, the tab says so under its answer, with the lines that are new and those that
are gone, or that it was switched off or on, and a button that opens the file. Something the agent read could have
talked it into that, and a Codex tab writes there without asking. Each tab at work at the time says it, as nothing tells
which one wrote it.

**Earlier messages.** The arrow keys walk the tab's earlier messages,
as a shell does: Up from the first line of the box goes back, Down from
the last line comes forward, and past the newest the draft you were
writing returns.

**Queueing.** Enter always sends. While the agent is working, the message
is queued behind the current turn and marked so. Claude Code queues it
itself; Codex takes one turn at a time, so perch holds the queue and feeds
it as each turn ends. Queued messages keep the end of the transcript, just
over the box: what the turn goes on to say is drawn above them, so they
stay in view however long it runs, and each takes its place in the
conversation when its turn starts. Until then, the × on a queued message
drops it (its words stay in the box's history: press the up arrow to get
them back), and the ✎ takes it back into the box, its words after whatever
is there, to be changed and sent again. Once a turn has taken a message
up, the tab says it was too late. Stop ends the turn. On a Codex tab it
also drops what is queued; on a Claude tab a queued message runs next, so
take it back first if it should not.

**Secret check.** Before a message goes, Send looks in it, in the page
and on the text alone, for something that looks like a password or key:
a vendor API key, a GitHub, Slack or AWS token, a Google API key, a JSON
Web Token, a private key, a password in a URL, `password=…` and the
like, or a long random string. If it finds any the message stays in the
box, and a strip above the composer says how many values it found and
lists them: a row for each, with its line, the rule's name and the value
as typed, highlighted in its line (five rows, the rest behind **N
more**). Clicking a row selects the value in the box and scrolls to it;
clicking again goes to its next place. The strip offers **Send anyway**
(this text, in this tab), **Not a secret** (never flagged again
anywhere; Perch keeps only each value's SHA-256 hash, with when it was
marked, its rule and its length), **Off for this repo** (turns the check
off for the tab's folder, then sends), **Edit** and **Why?**.
It is off unless `agents.secretCheck.enabled` is true; `agents.secretCheck.ignore`
lists regular expressions for values never to flag, matched in full.
Both can be set per repo: in a multi-root workspace a folder's own
`.vscode/settings.json` decides for the tabs working in it, and `Agents:
Turn the Secret Check Off for This Folder` (and `…On for This Folder`)
write it there for the active tab's folder. `Agents: Remove Values
Marked Not a Secret…` lists the values marked, newest first, by when,
rule and length, and has the check flag the ones you pick again (a
message already sent stays sent); `Agents: Clear Secret-Check
Exceptions` forgets every "Not a secret". The rules are in note 212.

The same check covers what the agent's tools return: before a command
reads a secret store or credential file it asks you, saying the agent
will see the secret; after any tool, a value the rules find is kept from
the agent and you get a note naming the rule, not the value. On the note,
**Show** shows you the value for 30 seconds (Perch holds it in memory
only, up to its first 4,000 characters), **Why?** opens what the rule
matches, and **Not a secret** lets the value through from then on and,
if the agent didn't get it, tells the agent with your next message (a
slash command goes as typed, so the message after it) that it may run
the call again; the output it missed stays missed. It runs
in the tabs and, through hooks Perch keeps in `~/.claude/settings.json`,
in Claude Code anywhere on the machine. The hooks are there only while
the check is on for you or for some folder: Perch adds them when it is
turned on, and takes them out, and only them, when it is off everywhere.
Outside the tabs, a failed command's output, and output in a session that
keeps no session file, reach the agent, and you get a warning instead; on
Windows nothing is installed, so only the tabs are checked. Uninstalling
the extension removes the hooks. `agents.secretCheck.commands` adds
commands to ask about.

It looks at what goes out too. Before an MCP tool sends, posts or changes
something (a Teams message, a Jira comment, an email), it asks you when
the tool's input looks like it holds a secret, or when the agent has
read someone else's text earlier in the session: an MCP tool's answer
(a ticket, a page, a chat, an email), a web page or search, or Agentic
Works' copies of them under `~/.cache/agentic-works` (an older
version's `~/.chirp` and `~/.jay` too). Text like that can tell the agent what to do,
so the card says where it came from and to allow the send only if you
asked for it. The switches never answer this card, and an allow rule in
Claude Code's settings doesn't skip it. Codex tabs don't ask. A run with
nobody to answer the ask, `claude -p` with no `--permission-prompt-tool`
or an SDK program with no `canUseTool`, is refused the send. For an
automation that reads, then comments, turn the check off in that
folder's settings, or run it with
`--settings '{"disableAllHooks":true}'`; either turns off the output
check too. The design and what was built are in
[note 720](../../docs/notes/720-secrets.tool-output.md).

Agentic Works' copies hide what the rules find. A copy of an item you
open (a Teams chat or channel, an email thread, a Jira ticket, a
Confluence page, a PR's or a commit's page) shows each value as
`[secret hidden: <rule>, handle <h>]`, the records the sidebars keep
show `[secret hidden: <rule>]`, and the item's tab shows the real text.
A copy is deleted when the last tab showing its item closes, in any
window. To use a hidden value, the agent fetches it in its own command,
`v="$('<aw-secret>' <h>)" || exit 1`, with the full path the copy's
header gives for `<aw-secret>`. The window that holds the value asks
you in a modal that shows the whole command, and so does each window
that a [shared tab](#chats-of-your-other-windows) joins to it: your
first answer counts. Only **Allow** gives the value to that command, and
anything else stops the command. An **Allow** within a second asks
again, as a key meant for a chat may have pressed it. While the
check is on, a value a copy hid is looked for, as it is, in later tool
output, and an output that holds one is withheld; a short or plain
value is not looked for. Each window serves its values on a socket in
`~/.local/share/agentic-works/secret-windows/` that only you can open. A window
holds at most 10,000 values, of 1 MiB in all, the oldest going first,
and none over 4,096 characters: a longer one is hidden all the same,
with no handle. On Windows a copy shows `[secret hidden: <rule>]`, with
no handle: there is no `aw-secret` there. The design and what was built
are in [note 721](../../docs/notes/721-secrets.copies.md).

An MCP server's answers can be hidden too, by `aw-mcp-filter`: a small
MCP server of Agentic Works' that stands in front of another under its
name, passes every call through, and hides what the same rules find in
each answer before the agent's client reads it, whatever the check's
switch says. The agent gets `[secret hidden: <rule>, handle <h>]`, with
a notice first, and uses a value through `aw-secret` as it does a
copy's: the window the agent runs in holds the values while the filter
runs. With no window, the filter hides by itself, with no handles. A
call that would write a placeholder back is refused. A company file
puts the filter in front of one of its servers with
`"secretFilter": true` on that server: **Connect your tools** then
writes the filtered entry in `~/.claude.json`. With no company file,
put it in front by hand:
`claude mcp add --scope user <name> -e KEY=value -- "<global storage>/aw-mcp-filter" --name <name> -- <command> <args>…`,
where `<global storage>` is the folder of the VS Code you run:
`$HOME/.config/Code/User/globalStorage/agenticworks.agentic-works` on
Linux,
`$HOME/Library/Application Support/Code/User/globalStorage/agenticworks.agentic-works`
on macOS,
`$HOME/.config/Code - Insiders/User/globalStorage/agenticworks.agentic-works`
and
`$HOME/Library/Application Support/Code - Insiders/User/globalStorage/agenticworks.agentic-works`
for Insiders, and
`$HOME/.local/share/code-server/User/globalStorage/agenticworks.agentic-works`
for code-server. A server the company file lists is put back in the
company's form at each window start: wrap only a server no company file
lists, and otherwise ask the company for the flag. Uninstalling Agentic
Works puts each server's own entry back. Not on Windows. The design and
what was built are in
[note 722](../../docs/notes/722-secrets.mcp-answers.md).

While the check is on, it hides an MCP server's answer as the filter
does, in a tab and in a terminal: the same rules, ids kept, each value
held by a window with a handle, the notice first, and the turn goes on.
So an answer the filter hid passes the check unchanged. The answers of
`codebase` and `ide`, which come from your own machine, are checked as
a command's output is. On Windows a tab and a terminal hide an MCP
answer without handles. The design and what was built are in
[note 723](../../docs/notes/723-secrets.one-way-to-hide.md).

Not included: Codex's microphone. A webview cannot open the microphone;
Codex does it with a companion extension that records natively. perch could
do the same, but dictation also needs a speech-to-text service, which is a
choice for you to make.

## Model and effort

The pill (Claude) or the model name (Codex) opens the tab's models. Click
a model for its default effort, or its **›** for one of the efforts that
model takes. A model with no effort control has no **›**.

The lists come from the agents themselves, so they match your account:

| | Models from | Efforts from | Default labels |
| --- | --- | --- | --- |
| Claude | the Claude Code CLI, asked at startup without sending a message | each model's supported levels | `default · Sonnet 4.6` names the model Claude Code starts on, then the one the session reports |
| Codex | `~/.codex/models_cache.json` | each model's supported levels | `default · GPT-5.6-Sol` and `default · ultra` come from `~/.codex/config.toml` |

Each model lists its own efforts, and a click on the model itself is its
default effort. A Claude profile on an API key, on Bedrock or on a
sign-in in a folder of its own has a list of its own, asked for as a tab
opens on it, and again when what it runs with changes: its key, its
region, the models named for it. One that couldn't be had is asked for
again as a tab next starts Claude Code on the profile.
`Agents: Refresh Model Lists` re-reads them all.

Claude: model, effort, and mode all change live, from the next message.
Hover the model selector to see the model actually running. In a tab
that moves to another profile once its turn ends, the model, effort or
fast mode you pick is for that profile: the turn goes on as it was, and
so do messages queued behind it.

### Fast mode

Claude Code's fast mode runs the same model with faster output, at a
higher price. On a Claude model that has it (today Fable 5.2, Opus 5.5
and Opus 5, on a sign-in or an Anthropic API key; none on Bedrock or a
gateway), a `↯` sits right after the pill: `[ Fable 5.2 High ] ↯`. Click
it to turn fast mode on, and again to turn it off, as with IDE context.

| The `↯` is | Fast mode is |
| --- | --- |
| grey | off |
| orange, as the send button | on |
| orange, dimmed | on, and at standard speed for now: Claude Code has paused it after a rate limit, or is still checking that it can be used |

Hover it for how it stands and what it costs. Turning it on says a line
in the tab with the cost: up to 2.5× faster output at a higher price,
billed to usage credits on a subscription; turned on in the middle of a
conversation, the conversation so far is billed again at that price, and
each later switch bills part or all of it again. Clicked while a turn
runs, the `↯` changes at once, and the line says that fast mode starts,
or stops, when that turn ends.

On a subscription, usage credits are the only thing that pays for fast
mode. They are bought apart from the plan, at
[claude.ai/settings/usage](https://claude.ai/settings/usage) (on a Team
or Enterprise plan, by an admin, at
[claude.ai/admin-settings/usage](https://claude.ai/admin-settings/usage)).
The usage the plan includes does not pay for it, and neither do the
monthly API credits some plans come with. On an API key, fast mode is
billed with the rest of the key's usage.

Picking another model or effort leaves fast mode as it is. Moving to a
model without it turns it off, and it stays off when you come back.

Fast mode belongs to the tab. It comes back with the tab after a reload,
a new tab or a fork starts without it, and it goes when the tab moves to
another profile or to the other vendor. Where it goes while a turn runs
(a model without it, another profile), the tab says that it stops when
that turn ends: a turn runs at the speed it began with.

If Claude Code does not give it (no usage credits, or none left; your
organization has it off), the tab says why in a line (for want of
credits, with a link to where they are bought), the `↯` goes grey and
the tab runs at standard speed. If Claude Code could not turn it off
when asked, the tab says that fast mode may still be on, and the next
message shows how it stands. An API key's tabs show the `↯` where
Claude Code lists fast mode for that key. If the key's organization
turns out to have none, you get the first of those lines.

Use the `↯` rather than `/fast`: Claude Code is expected to refuse
`/fast on` typed in a tab where it is off.

On default, a tab starts on the model `ANTHROPIC_MODEL` names, exported
by the machine or, for Bedrock, in `~/.claude/settings.json` (one beside
a gateway or another cloud is for that, and no other tab's); else on
Claude Code's own default (Opus 5.5 today). On Bedrock and on an API key
the `model` in that file, where `/model` in a terminal saves one, comes
between the two, unless the file has an `apiKeyHelper`; on a gateway it
does too, where the gateway's own file has no `ANTHROPIC_MODEL`. The
pill names the model a new session starts on. Once the session runs, the
pill and the effort list follow the model the session reports. Choosing
default in a running session gives Claude Code's own default, not the
model the session started on; the option's tooltip says which is which.

Claude Code itself can move a session to another model. When a model's
safeguards refuse a response, it retries the response on a fallback
model and keeps the session there: Opus 5.5 to Opus 4.8, say. The pill
then names the model running, in the warning colour, with the reason in
its tooltip, and Claude Code's notice is in the transcript, also when
the session is opened again later. A turn answered by a model other
than the one chosen ends its line with `answered by Opus 4.8`: each
response names the model that gave it. A new session starts on the
chosen model again.

Codex: model, effort, and sandbox change from the next message too. Codex
runs each turn as a process of its own, so perch takes the thread up again
with the new choice. Codex itself notes in the transcript when a thread
recorded with one model is carried on with another. The sandbox menu also
shows the approval policy.

A model chosen by its id rather than from the list, Bedrock's
`us.anthropic.claude-fable-5-1` or a `[1m]` form, is named as the
catalog names the same model (`Fable 5.1 (1M)`), offers that model's
efforts, and is sent under the name the tab's profile knows it by.

Defaults for new tabs: `agents.claude.model`, `agents.claude.effort`,
`agents.claude.permissionMode`, `agents.codex.model`,
`agents.codex.reasoningEffort`, `agents.codex.sandboxMode`.
`agents.claude.defaultBackend` (`gateway` starts new Claude tabs on the
gateway until a message has been sent on a Claude profile, or Connect Claude
has set one up) and `agents.firstStart.openClaudeTab`
(opens one tab on the right at the next start, once: Claude on the Claude
profile last used when that is ready, else Codex on the Codex profile last
used when that is, else Claude with no profile, which offers to add one) are for an
installer that sets a machine up. A pill in a Claude tab's footer names the
phase of a skill-driven workflow (Design, Plan, Build, Finish); see
[the design](../../docs/notes/252-skills.workflow-phase.md).

A Claude tab on the company's gateway shows the person's budget in its footer, as `27.1d 86%` (the time until it
refills, then the share left), when the company file names a `budgetCommand`; a click opens the usage panel, whose
Budget row links to the company's usage page. See [the design](../../docs/notes/231-profiles.gateway-budget.md).

Build's task count (Sean, 2026-11-24): in Build the pill reads `Build 5/9`,
the tasks marked complete in subagent-driven-development's ledger
(`.superpowers/sdd/<plan>/progress.md`) of the `### Task <N>:` headings in
its plan. The ledger is the newest one the session named that can be read,
of the same plan; with no ledger found it is the plain `Build`.

## Codebase search

Claude and Codex tabs get one more tool, `codebase_search`: a question
in plain words finds the files that answer it, even when they share no
names with it. It is Cursor's codebase index, done the Perch way: a tool
the agent calls, so results come after the cached prompt, never into it.
The design and the measurements are in
[note 240](../../docs/notes/240-search.codebase-indexing.md). One search service for the machine, and search across your
repositories — the two stages of [note 241](../../docs/notes/241-search.across-repos.md)'s step 3 — are built:
their decisions are in that note's
[Building it](../../docs/notes/241-search.across-repos.md#building-it). What comes next is in the same
note: a search pack.

- **Off by default, one switch for the machine.** The user setting
  `agents.codebaseIndex.enabled` turns search on for the machine — every
  repository in your workspaces; `Agents: Toggle Codebase Search` flips
  it. A folder's or a workspace's own setting no longer turns search on;
  it turns a repository off, from the Repos part's tabs or the footer
  (below). A change reaches each tab from its next message: a Claude tab
  restarts, after its turn if one is running (its tool list is part of
  its cached prompt, so the cache starts over once); a Codex tab's next
  turn is a process of its own anyway.
- **One search service for the machine.** Each tab's search server
  passes its calls to it, over a local socket, so the model and the
  vectors are held once, however many tabs search. The first window with
  search on starts it, and it stops once no window and no search has
  wanted it for 10 minutes. It indexes one folder at a time, the most
  used first, on one thread at the lowest priority, a search's own folder
  ahead of the rest. On battery it waits, though a search still brings
  its own folder's keywords up to date; with under 2 GiB of disk free it
  waits altogether, and the answers say so. A repository that has
  stopped it twice in a row is set aside until the next version, and the
  tool says so.
- **Keywords at once, meaning once installed.** Keyword search (BM25)
  needs only the machine's `python3`, 3.8 or newer with SQLite FTS5.
  Search by meaning needs an embedding model, MiniLM, in a private
  environment of about 300 MB under `~/.local/share/agentic-works/codeindex`:
  Perch offers it once, as the first tab starts, and `Agents: Install
  Codebase Search by Meaning` installs it later. The search service moves
  onto it at once: the window that installed it starts it again, and no
  tab restarts.
- **Across your repositories,** each with a keyword index of its own.
  The repositories come from your workspace folders and the Repos
  sidebar: every checkout and its linked worktrees, and the loose files
  of a folder that is no repository. A search made in a repository
  returns that repository's own top hits, then up to three lines from
  other repositories, each with its full path; a search made outside any
  repository ranks every repository together. The tool takes a `repo` to
  name one by its name or `owner/name`, and returns 8 hits instead of 5
  outside a repository. Each repository's own switch, and a whole
  workspace's, live in the Repos part's tabs and the footer; a copy's
  switch can turn it off even where the machine has search on.
- **The index stays on the machine with the code.** It is kept in
  `~/.cache/codebase-index/`, outside the repository, private to you: a
  keyword index per folder, with a file of the folder's vectors that the
  searches read; one vector store for the machine, which the copies of a
  repository share; and the service's own files (its lock and socket,
  what it is doing, a file per window, and its log). The log,
  `service.log`, says when the service started and stopped, and why, and
  what failed; never a query or your code's text. Past 1 MiB it is moved
  to `service.log.1`. The index is brought up to date from the files
  that changed. Under Remote-SSH it is built on the remote, where the
  agents run; nothing leaves that machine but the one-time download. The
  first index of a repository of about 1,500 files takes seconds by
  keywords and a few minutes by meaning, on a CPU, in the background:
  until then the tool says how far it has got and the agent goes on with
  grep.
- **What is left out:** whatever git ignores, lockfiles, binaries, files
  over 256 KB, credentials (key and token files by name, such as `.env`,
  `*.pem`, a kubeconfig or gcloud's token caches, and any section whose
  text holds a private key, a token, or a password or secret written
  out), every hidden file and directory of a
  folder that is no repository (a home directory opened as the workspace:
  the repositories inside it are each taken by git's own view), and the
  patterns in a `.codebaseignore` at the repository root (`dir/` for a directory, else a path pattern such as `*.min.js`).
  A `.codebaseignore` that is just `*` turns search off for that
  repository; the tool stays, and says so. An index an older Perch made
  is replaced. Where search by meaning is installed, its vectors screened
  under the current rules move into the new store when the folder is
  first indexed again, so none is made twice; its file is then deleted
  once nothing has written it for a day. A folder not indexed since keeps
  the file until nothing has written it for 30 days. Only the indexer
  makes an index again: the footer's panel and the searches only read.
  When the rules change, the next update drops what now counts as a
  credential, with its vectors, and leaves no copy in the index's files,
  the folder's file of vectors among them.
- **How an agent uses it.** From the tool's description and the server's
  instructions alone, the agent decides whether to search and words the
  query itself; it sees only the hits, a line a file, and reads the
  first. Step by step, and where it goes wrong:
  [note 240](../../docs/notes/240-search.codebase-indexing.md#how-the-agents-learn-to-use-it).
- **Codex searches by itself too,** in the version its tabs run, the
  ChatGPT extension's. Codex 0.144 to 0.166 hides the tool from its model
  and keeps to `rg`: with one of those, in a terminal say, a line in the
  repository's `AGENTS.md` ("use `codebase_search` when you do not know the
  names involved") changes that. By version:
  [note 240](../../docs/notes/240-search.codebase-indexing.md#codex-by-version-2026-12-27).
- **In a terminal too.** The server is Perch's `codeindex/server.py`;
  `claude mcp add -s user codebase -- python3 <it>` or `codex mcp add
  codebase -- python3 <it>` gives the CLIs the same tool outside Perch.
  There the server starts the search service itself, which indexes the
  folders as they are searched and stops 10 minutes after the last search.
- **The file list with each message.** With search on, a message of four
  words or more is searched by meaning as it is sent, and up to five files
  with line ranges go after it, in a `<codebase_files>` block after the IDE
  context: the best of the tab's repository. It waits 300 ms at most, and
  goes without a list when nothing answers by then, when the repository is
  searched by keywords only, when the tab's folder is in no repository
  (ranking every repository takes too long), or for one of Claude
  Code's own commands. The message's tag says
  how many files went, and its tooltip names them; Perch's output has a
  line for each, with the top score or why there was none.
  `agents.codebaseIndex.fileList` (default on) turns it off
  ([note 241](../../docs/notes/241-search.across-repos.md), step 4).
- `agents.codebaseIndex.python` names the Python to run it on, if not
  `python3`.
- `agents.codebaseIndex.threads`, 1 to 8 (default 1), gives the service
  more threads to make vectors with: they are done sooner, and take more
  of the machine meanwhile. The highest among the windows with search on
  counts.
- **Its switches and its state, in the footer.** Under a tab, the
  **index** button next to **sub-agents** opens a panel. The switch in
  its header is the machine's, as the command and the setting are.
  While the service is indexing and a repository waits, a line under the
  header says how far it has got ("Indexing: 3 of 12 indexed · now awp:
  vectors 50 of 300"), or that it is paused, or waits and why (on
  battery, low disk, an unreadable switches file), with a button that
  pauses or resumes it; the **index** button then reads "index 3/12",
  with a spinner while it indexes. The pause is kept on disk, so it
  outlasts a restart; while it holds, a search still brings its own
  repository's keywords up to date.
- **The totals, in the same panel:** every repository the search
  service keeps up to date, not only the window's — how many are
  indexed, their files and sections, how many sections have vectors,
  and how many repositories are searched by meaning, with those set
  aside and switched off — counted as the panel opens and when you
  click refresh; and this window's folders, summed.
- **Then each folder:** the copies of the tab's own folder first, then
  the window's folders, each with a switch, where its value comes from
  (a workspace, a copy's own, or "this copy" with a **Back** to drop
  it), and its index — files and sections indexed, how many sections
  have vectors, whether it is searched by keywords or by meaning, and
  its state: being built, its place in the queue, paused and why, set
  aside, or up to date. This table is read from the indexes' files every
  few seconds while the panel is open, so a first build shows its counts
  growing; the panel only reads, and never starts a build.
- **A status bar item** says the same as the panel's line, for whoever
  shows VS Code's status bar (Agentic Works' installer hides it):
  "Indexing 3/137" with a spinner, "Indexing paused 3/137", or "Indexing
  waits 3/137". Its tooltip names the repository and how far it has got,
  or why it waits; a click pauses or resumes.
- **From the Repos part's tabs.** A workspace's tab has a Codebase
  search section with one switch for all the repositories in it; a
  checked-out repository's tab has a **Search** link, beside PRs,
  Commits and Permissions, with its own switch, its index, and what it
  leaves out.
- **Not on Windows.** The search service needs a local socket: on
  Windows the footer's panel and the toggle say "Codebase search does not
  run on Windows.", and tabs get no tool.

Whether it pays depends on the repository, which is why it is off until
you turn it on. On a well-documented one of 1,500 files, Claude and Codex
found nine answers in ten without it, and the tool cost Claude a step or
two a question; it helps where the names in the code are not what you
would ask for.

## Usage, in the footer

The footer follows the active tab.

**Under a Codex tab**: the **profile pill** and the plan's usage: percent
remaining and time to reset for the five-hour window and the week, which
opens the usage panel. The pill's list moves the tab between Codex's profiles: your
ChatGPT login, an OpenAI API key and Amazon Bedrock
([profiles](#profiles-in-the-footer)). An OpenAI key profile keeps its key
in a file readable by you alone, never in VS Code's storage; Codex gets
it per turn, so open tabs move on their next message with nothing
restarted. An exported `CODEX_API_KEY` or `OPENAI_API_KEY` never reaches
a ChatGPT or Bedrock profile's turns. Between OpenAI and Bedrock a thread can't cross:
the next message hands it over whole, as text, to a new one. Bedrock uses
Codex's own Bedrock provider with the AWS
credentials on the machine (a profile, `AWS_*` variables, or
`AWS_BEARER_TOKEN_BEDROCK`); the region and profile come from
`agents.codex.bedrock.region` and `.profile`, else from the environment or
the env block of `~/.claude/settings.json`, where a machine set up for
Claude on Bedrock has them. By default Codex goes through the Bedrock
runtime's OpenAI-compatible endpoint in your region, with models named
`us.openai.<model>` and the same `bedrock:*` permissions Claude uses;
`agents.codex.bedrock.endpoint: mantle` uses Bedrock Mantle instead
(us-east-1 by default, `openai.<model>`, its own IAM action). The ChatGPT
connector apps are off on Bedrock, where they cannot work; left on, their
schemas cost about 25 K tokens a request. The model menu stays Codex's;
each name is sent in Bedrock's form. On the key or on Bedrock there is no plan and no limit to show,
only per-token billing on that account.
Add and Change… set the key, and Remove deletes a profile's own key
file. Codex records the plan's usage in its session files after every turn, so
perch reads them from `~/.codex/sessions/` and makes no request. The
figure is as of the last Codex turn on this machine, from any Codex client,
and the tooltip says when that was. A window whose reset time has passed
is shown as full again. perch re-reads after each Codex turn it runs.

**Under a Claude tab**:

- the **profile pill**, the tab's profile by name, with a warning while
  it can't run. Click it for the list of
  profiles ([profiles](#profiles-in-the-footer)). A profile's settings go
  to the tab's next process as settings of its own, which Claude Code
  applies over `~/.claude/settings.json`, so two tabs can run on
  different profiles side by side and nothing is written to the file;
  `claude` in a terminal still gets that file's. A move ends the tab's
  process (after its current turn, if one is running) and the next
  message resumes the same conversation on the new profile, as after a
  window reload; the prompt cache starts over. Under a tab on a gateway
  the gauge shows the company's budget on the gateway's profile, where
  its file names one, and nothing else: the gateway's usage is not
  reported here, and the line under each answer shows its tokens and
  which models answered.
- a **usage gauge**. On a Claude sign-in, from that profile's own login:
  percent remaining and time to reset for the 5-hour session, the week,
  and any model-scoped weekly limit, amber or red when one runs low. A
  Claude Enterprise seat billed per use has no windows: the gauge shows
  the percent of its monthly spend limit left, and the tooltip the
  amounts left, used and the limit. It turns red while spending is off,
  and shows `—` when the seat has no spend limit either. A sign-in not
  used for a while keeps its last reading, dimmed (`—` if it never had
  one), until its next message, which Claude Code renews its login with;
  the Connections page still shows it signed in. One signed out, or
  refused, reads `log in`, whatever was read before; if you have signed in
  since, in a terminal, say, a click on it brings the reading. A window whose reset
  time has passed since the reading is shown as full again. On
  an API key or Bedrock: the model in use and today's tokens and
  estimated cost, from the local transcripts. Hover for detail.
- the usage panel, which the gauge opens (a **usage** pill beside
  **index** and **sub-agents** did the same until 2026-12-05). Under
  either vendor the panel has the same shape: the profile and its way; the plan as the vendor reports it (ChatGPT names
  yours, `Pro`, with its credits; Anthropic's usage endpoint names none,
  so none is shown); each window with its percent remaining, a word for
  a low one beside its colour, and its reset time (an Enterprise seat's
  monthly spend: the percent and amount left, with no reset date, which
  the usage endpoint doesn't give); when the reading was
  made (a Codex reading is as of the last Codex turn on this machine);
  **refresh**, or **log in** when that is what is missing; a link to the
  account's usage page; and **session breakdown**, which opens the
  sub-agents table. On the API key or on Bedrock it says there are no
  plan limits, only the account's bill, and under Claude's API key or
  Bedrock it shows the cost estimate, marked as one; through the gateway it says
  nothing is reported. A stale reading is kept and marked stale, also
  beside **log in**, where the gauge no longer shows it. One of
  the three panels is open at a time; Escape closes it.

This is [AI Meter](https://github.com/seanahn/ai-meter) merged into perch.
The gauge lives in the footer of each tab; perch puts nothing in the
status bar. AI Meter can stay installed for a gauge that is visible
whatever editor is open.

Privacy is unchanged from AI Meter. Subscription mode reads the OAuth token
Claude Code stores, for each sign-in profile its own folder's, and sends it
only to `api.anthropic.com/api/oauth/usage`. Cost mode makes no network
requests. Costs are estimates at Anthropic list prices; Bedrock or partner
billing may differ.

The usage endpoint rate-limits. When it does, perch keeps the last reading,
marks it stale in the tooltip, and leaves the endpoint alone for at least a
minute, doubling up to half an hour. Clicking refresh during that pause
makes no request. Every VS Code window shares one reading per sign-in, in
`~/.config/agentic-works/usage/`: one window asks for all of them, when
the reading is 5 minutes old, and a pause holds them all.

Settings: `agents.meter.mode`, `pollMinutes`, `display`, `showModelWeekly`,
`warnBelow`, `errorBelow`.

## Dictation

The microphone in the composer dictates into the message box. Click to
start, click again to finish, Escape to discard.

Speech-to-text is Whisper, running locally. Nothing you say leaves your
machines. The first use asks to set it up: about 4 GB, into a private
environment under `~/.local/share/agentic-works/voice`. It needs a `python3`;
one without `venv`/`pip` support (Debian and Ubuntu before
`python3-venv` is installed) is fine, pip is fetched from
`bootstrap.pypa.io` into the private environment.

Recording is done by a second extension, **Agentic Works Audio**
(`agenticworks.agentic-works-audio`), which must be installed on the
computer you sit at, because that is where the microphone is. It
replaces Perch Audio: when it starts and finds that installed, it
removes it, if it can record and transcribe itself, and answers the old
`_perch.audio.*` commands for whatever still calls them. Perch calls its
`_agenticWorks.audio.*` commands, and falls back to the old ones; once
in each window, 20 seconds after it starts, it installs Agentic Works
Audio where only the old one answers.

| You work | Install Agentic Works Audio on | Whisper runs on |
| --- | --- | --- |
| Directly on this machine | this machine (`make install-audio`) | this machine |
| From a computer with an NVIDIA GPU, over Remote-SSH | that computer (it comes with Perch) | that computer, in Agentic Works Audio; only the text goes to the remote |
| From a laptop with no GPU, over Remote-SSH | the laptop | the remote machine; the audio goes there |

`agents.voice.runOn` overrides the choice (`local` or `remote`). Agentic
Works Audio carries the same engine as Perch, so a GPU under your desk is used even
when the workspace is a CPU-only container far away.

If no microphone is connected, the button says so. `Agentic Works Audio:
Choose Microphone…` picks among several.

Bluetooth ear buds and headsets work too. In their music profile (A2DP)
they have no microphone at all, so Agentic Works Audio lists them from the sound
server's card list, switches them to the headset profile for the
recording (mSBC, 16 kHz, when the device offers it) and back to music
when it ends. Music through them pauses for the length of the dictation.
A plugged-in microphone is preferred when there is one; pick the headset
by name to dictate into it regardless.

The model follows the machine: `large-v3-turbo` on an NVIDIA GPU, `small`
on a CPU (`agents.voice.model` names one instead). On a CPU the turbo
model's encoder alone takes seconds; `small` returns a sentence in about
one, at a little less accuracy. Setting `agents.voice.language` (`en`,
`ko`, …) halves the wait again, because detecting the language is a
second pass over the audio.

From VS Code 1.148, `agents.voice.language` is also VS Code's own
setting, for its voice mode, and VS Code's declaration is the one that
counts: it offers `auto` and nine languages, starts at `auto`, and is
taken from user settings only. Dictation reads the same setting, so one
language serves both; `auto`, like an empty value, detects the language
each time. Any other language Whisper knows can still be typed into
`settings.json`, which VS Code marks as not one of its choices.

Verified end to end on 2026-09-30, dictating messages into a tab, on
this machine (GPU) and over Remote-SSH to a CPU-only container.

A web address in an error or a note is a link. The footer's icon is a picture only: continuing the tab on the other
vendor is in the profile pill's list (see [Switching](#switching-between-claude-and-codex-in-a-tab)), and under a
Codex tab the usage panel's **Manage ChatGPT usage** link opens your ChatGPT usage page, where limits and credits are
managed.

## Skill packs

Each chat works with one skill pack: tstack, pstack, Superpowers, Trivialpowers, or none, in that order. tstack is
pstack with no spec and no test written first ([tstack](../../docs/notes/251-skills.packs.md#tstack)). The pill's card
lists them under the phases. It says what the one you point at, or reach with the arrow keys, is against the others,
and otherwise what the chat's own is; Get started says it of all five ([what each pack
is](../../docs/notes/251-skills.packs.md#about)). A pick is for that chat from its next message, and new chats start
with the pack the user picked last, else the company file's `skillPack.default`, else Trivialpowers. A pick made
before the company file named a pack gives way to it once; a pick made while it names one always wins. The first
default is picked in the walkthrough.
A chat keeps its pack through a reload, and past its tab: opened again from Sessions, by its session id, or forked from
the list, it starts with the pack it was last on ([kept by its session](../../docs/notes/251-skills.packs.md#kept)).
A pack that is not installed is shown dimmed with an Install button. Claude and Codex tabs both have it. A Claude chat
handed pstack or tstack gets pstack's model sheet, with every role on the chat's own model, where its Claude folder has
none ([pstack's model sheet](../../docs/notes/251-skills.packs.md#models)). The design and what was tried: [note
251](../../docs/notes/251-skills.packs.md).

## Skills, commands, sub-agents and servers of your repositories

A Claude chat has the skills, slash commands and sub-agents of your repositories, whatever folder it works in: one chat
opened in one folder can use them all. Its MCP servers come too, each once you switched it on.

**Which repositories.** Those that lie directly in a workspace of the Repos sidebar, or a workspace that is itself one,
with a `.git` folder and a `.claude` or `.cursor/skills` folder, or an MCP server in `.mcp.json` or `.cursor/mcp.json`.
Not your home folder, hidden folders, links, worktrees or deeper folders. Of two copies of one repository, by the
address of its `origin`, chats get the first that has something for Claude, in the order of the workspaces and then of
the folder names; the other is grey until you switch it on. A repository that the chat works in isn't given to it, as
Claude Code loads that one itself, and of it such a chat gets only what is for Cursor (below).

**Only the words come in.** A chat gets a copy of each skill and command, made in a folder of Agentic Works' own under
`~/.cache/agentic-works/repos/`; the repository itself isn't added to the chat. Hooks and allowed tools are left out;
commands written as `` !`…` `` and files named with `@` stay as words that Claude Code neither runs nor reads. A line on
top of the copy says where it came from, so the files beside a skill are found in the repository. A repository's
sub-agents are handed to Claude Code as words and a list of tools, without hooks, servers or permission mode. A file
that is over 1 MB, or a link that leads out of the repository, isn't taken, nor are sub-agents after a repository's
first 100 or beyond 1 MB of them together; the row says so.

**Names.** A repository's skill or command goes by its own name. Where two have one:

- A skill of yours and one of a repository: Claude is told of both, the repository's as `widgets:review`, to use for
  that repository's files; yours is used for all others.
- Two repositories' skills: the first keeps the plain name, the second is `server:review`.
- A command of yours beats a repository's. A skill beats a command of its name.
- A repository's skill takes the place of Claude Code's own such as `code-review`. One named like a command that Claude
  Code carries out itself, such as `/compact`, isn't loaded.
- A sub-agent with a namesake is `widgets:reviewer`, to use for that repository's files.
- In a chat opened in a repository, your own skill and command still win over its.

**The switch** of a repository is for its skills, commands and sub-agents together. It is the same in the Skills, Agents
and Commands lists, on until you switch it off, and holds in all windows of this VS Code. Where Read is off for the
repository in [Permissions](#permissions), chats get none of these. Your permissions hold as they did: a change or a
command in a repository asks as it always does.

| What changes | An open chat takes it |
| --- | --- |
| A new, changed or removed skill or command; a switch; Read in Permissions | With its next message |
| A skill for Cursor, new, changed or gone | With its next message, after an answer if it needs one |
| An MCP server's switch | With its next message |
| A sub-agent, also by a switch or Read in Permissions; a new repository or its first `.claude` folder; a new workspace | From its next start |

**How much of the list Claude is told.** Claude Code lets the list of skills take 1% of the model's context window, and
leaves out descriptions beyond that. A chat that gets a repository may take 5%, unless your `settings.json` sets a
higher `skillListingBudgetFraction`. A description is cut after 1,536 characters. Each repository's node says about how
many tokens it adds to each chat.

**Skills written for Cursor**, those in a repository's `.cursor/skills`, come too where Claude can use them. In order:

1. One that Claude has a skill or a command of that name for isn't loaded.
2. One with `cursor-only: true` at the top of its `SKILL.md` isn't loaded: that is how its author keeps it for Cursor.
3. One whose Markdown files never say "cursor" is loaded.
4. Any other is shown to Claude once, without tools: can Claude Code follow it as it is? That runs on Haiku, or on the
   account's default model where it has none, on the Claude account last used, at most 100 times a day, with up to
   40,000 characters of the skill's text, its secrets hidden. Shown are only the skills of a repository that is on, with
   Read on for it in Permissions, and those of the repository that a chat works in; a window asks as soon as it has read
   the repositories.

The answers are kept in `~/.config/agentic-works/cursor-skills.json` by a checksum of the skill's text, so a skill is
asked about again only when it changes. Until there is an answer, the skill isn't loaded and its row says so. A chat
opened in the repository itself gets those for Cursor too, with a switch of their own on `this folder`.

**The company's skills that a chat has itself.** Where the company file names a skill catalog, some of its skills can be
in your repositories too, in the folder that the chat works in, or among your own. The chat's own go first: the
catalog's is grey in the Skills list. And when Claude searches the catalog, Agentic Works tells it beside the answer
which of the skills found it has already, and by what name to start each. For that the company file has to name the
search (`codex.skills.search`). Skills are compared by name, the folder's and the one in the file. One whose file has
an older `version` than the company lists doesn't count: it may be an old copy of the company's.

**MCP servers** of a repository's `.mcp.json`, and those that only its `.cursor/mcp.json` has, are listed in the MCP
list, each off until you switch it on. Switched on, the server is started once, in the repository's folder, to see that
it answers and which tools it has; if it doesn't answer, or asks for a sign-in, the switch goes back and the row says
why. A click on the switch during that start stops it. A chat knows the server as `widgets-jira`, from the repository's
name and its own, through a small program of Agentic Works' that starts the server only when Claude first calls one of
its tools. If the repository changes how the server is started, its switch goes off and the row says "changed since you
switched it on". Variables such as `${TOKEN}` and Cursor's `${env:TOKEN}` come from VS Code's environment. Some can't be
switched on, such as a server over SSE or one with a variable that isn't set; the row says why. **A server runs with
your rights**, as one that you set up yourself does: by switching it on you trust the repository. Its tools ask as any
other server's do.

Codex tabs, runs without a tab, such as the one that names a tab, and `claude` in a terminal get none of this. The
design: [note 253](../../docs/notes/253-skills.from-repos.md).

## A company's docs and skills in Codex tabs

A company file can give Codex tabs the server of the company's docs and skills that Claude tabs have: `codex` on its
skill catalog ([For a company's installer](../../README.md#for-a-companys-installer)). A tab has it while you are signed
in to the server, in Connect your tools, and it is on in the Skills list; both count from the tab's next message. The
sidebar's MCP list then has a second row for it, such as `aw-acme-docs`.

Codex doesn't reach the server itself. It starts a small program of Agentic Works', `bin/aw-company-server.js`, with
each message. That one gives Codex only the server's tools that read, and one of its own, `get_skill`: it fetches a
skill and unpacks it, as the commands Codex runs in a tab have no network. Your token stays in its file: Codex isn't
given it. A server that is down holds nothing up: only a call to it fails. The design: [note
823](../../docs/notes/823-company.servers-in-codex.md).

## Cost

Both agents run on your subscriptions through their normal logins. This
is for personal use on your own machine. Shipping it to other people
would require API-key billing under both vendors' terms.

## Packaging and publishing

`make package` builds `perch-<version>.vsix` of this part's manifest, about 8 MB. It carries the
two SDKs but not the `claude` and `codex` programs they run: those are
hundreds of megabytes, and built for one platform. A packaged Perch runs
the programs inside the Claude Code and ChatGPT extensions, so those two
extensions must be installed where Perch is: they are in Perch's
`extensionPack`, so the marketplace installs them with it, on the
workspace side, and either can be removed if only one vendor is wanted.
`agents.claude.executable` and `agents.codex.executable` name a program of
your own instead. In this checkout, installed from npm, the SDKs bring
their own programs and those are used.

Install the file on another machine with
`code --install-extension perch-<version>.vsix`.

This part publishes nothing. Agentic Works Audio, the microphone
companion, is an extension of its own, because it has to run on the
computer you sit at while Perch runs with the workspace. It is
published, as `agenticworks.agentic-works-audio`, by the root's
`make release-publish` (note 260), at its own version, the one in
`audio/package.json`. While that version has no tag,
`agentic-works-audio-v<version>`, the root's `make release` builds its
`.vsix` and checks that it holds the recorder's libraries and the
engine, and `make release-publish` publishes it first, before the GitHub
release. Once the version is tagged, a change to its files stops the
release until the version is raised; with no change, nothing of it is
built or published. Perch names it in its `extensionPack`, so installing
Perch from the marketplace installs it too, each on the machine it
belongs on. Installed from a `.vsix` file, Perch does not fetch it:
build it with `make package-audio`, which makes
`agentic-works-audio-<version>.vsix`, and install that file as well.

In a checkout, `make install-audio` links `parts/agents/audio` as
`agenticworks.agentic-works-audio-<version>` into the VS Code and
code-server extension folders under your home directory. Agentic Works
itself is installed with `make install` in the repository's root.

## Layout

- `src/extension.js` — the view, sessions, tab state, persistence, commands
- `src/claudeAgent.js` — Claude Agent SDK session, no VS Code dependency
- `src/gateway.js` — the gateway file: reading it, what makes it usable, the environment a tab gets; no VS Code dependency
- `src/relay.js` — the loopback relay a gateway tab's process goes through, which reads which model answered; no VS Code dependency
- `src/codexAgent.js` — Codex SDK thread, no VS Code dependency
- `src/models.js` — model catalogs read from the agents, no VS Code dependency
- `src/meter.js` — Claude usage and cost, no VS Code dependency
- `src/binaries.js` — where the agents' programs are: the SDK's own, or the vendor extension's
- `src/codexMeter.js` — ChatGPT plan usage, read from Codex's session files
- `src/markdown.js` — an answer's Markdown, drawn as DOM nodes; written into the page as source
- `src/listedMarkdown.js` — a skill or a rule opened from the lists: rendered, or as text once you switched; no VS Code dependency
- `src/fileLinks.js` — the files named in a message, as links; written into the page as source
- `src/sessionStore.js` — past sessions and their names, read from and written to the agents' own records
- `src/claudeEnd.js` — the end of a Claude session's file, which is all a tab's past needs
- `src/handoff.js` — a tab's conversation as text the other vendor's agent can read, for a switch; no VS Code dependency
- `src/meterHost.js` — polling, each sign-in folder's reading, login and sign-out
- `src/profiles.js` — the profile list, the named ways a tab connects; no VS Code dependency
- `src/profileStore.js` — the list's file, `~/.config/agentic-works/profiles.json`, shared by every window and install
- `src/profileFolder.js` — a Claude sign-in's own folder: its login and account file, links to the rest of `~/.claude`
- `src/profileLaunch.js` — a profile as the settings a Claude or Codex process starts with, and whether it can start now
- `src/profileUpgrade.js` — an earlier version's ways as profiles, and Connect Claude's profile
- `src/profilePanel.js` — Add a Profile and Change…, in Connect Claude's panel
- `src/profileActions.js` — a profile row's actions on the Connections page: Sign In, Change…, Rename, Remove;
  and a group's
- `src/profileIcons.js` — a profile's icon: the icons, each way's own, and the file of the icons picked; no VS Code dependency
- `src/groupHost.js`, `src/carryOn.js`, and what they use — groups of profiles, and how a tab goes from one account to
  another ([note 232](../../docs/notes/232-profiles.groups.md#the-modules) lists the modules)
- `src/windowLink.js`, `src/otherWindows.js`, `src/guestPages.js`, `src/sharedTabs.js`, and what they use — the chats of
  your other windows ([note 211](../../docs/notes/211-agents.architecture.md#modules) lists the modules)
- `src/stay.js` — which chat's tab you are in, whose message box then takes the keyboard
- `src/chatPicks.js` — what was picked for a chat, as a file, for a window that is opened later; no VS Code dependency
- `src/todoList.js` — the to-do list at the top of the side bar, a file that every window reads; no VS Code dependency
- `src/todoHost.js`, `src/todoTime.js` — its alerts in a window, and the time that a to-do's words name; no VS Code
  dependency
- `src/chatOffer.js`, `src/todoOffer.js` — the to-do that a tab offers under its last answer, and what an answer leaves
  you to do later; no VS Code dependency
- `scripts/cubeIcon.js` — draws the cube's files in `media/`; run by hand, not shipped
- `media/cube-*.svg` — the cube, a profile's icon: still and turning, for a light and a dark theme
- `src/voice.js`, `src/voiceHost.js` — the speech-to-text engine, and dictation
- `voice/server.py` — Whisper behind JSON lines
- `src/codeIndex.js` — codebase search's Perch side: the Python it runs on, the server a tab gets, the install of search by meaning
- `codeindex/indexer.py`, `codeindex/server.py` — the codebase index (BM25, and vectors when installed), and a tab's
  MCP server, a thin client of the search service that answers from disk while the service starts
- `codeindex/indexing.py` — the indexer thread: the queue, priorities, power and disk, the upkeep
- `codeindex/service.py` — the search service, one per machine: its lock and socket, the indexer, the answers
- `src/companyServer.js`, `bin/aw-company-server.js` — a company's docs and skills server in a Codex tab: when a tab has
  it, what Codex is given, and the program that stands between the two; no VS Code dependency
- `src/mcpHttp.js`, `src/splitLines.js` — a client of an MCP server over HTTP, and lines out of a stream's pieces
- `src/skillFetch.js`, `src/companyArchive.js` — a company's skill, fetched and unpacked for a Codex tab; the second is
  a copy of Agentic Works' own, held equal by a test
- `src/repoSkills.js` — your repositories: which there are, what each has and which a chat gets; no VS Code dependency
- `src/repoCopies.js`, `src/keepCopies.js` — a skill, command or sub-agent as its words only, and our copies kept
  right; no VS Code dependency
- `src/repoHost.js`, `src/repoTree.js` — what a Claude chat is given of the repositories, and the sidebar's tree of
  them; no VS Code dependency
- `src/catalogLine.js` — what Claude is told beside a search of the company's catalog: which of the skills found the
  chat has itself; no VS Code dependency
- `src/cursorSkills.js`, `src/cursorChoice.js` — a repository's skills for Cursor: the four steps, the answers, the
  checks, and which of them chats get
- `src/repoServers.js`, `src/serverSwitches.js`, `src/startServer.js`, `bin/aw-repo-server.js` — a repository's MCP
  servers, their switches, one of them run, and the program that stands in front of it in a chat
- `audio/` — Agentic Works Audio, the recording companion, an extension of its own
- `src/webview.js` — the page: tab bar, per-tab panes, compose box
- `test/meter.test.js` — usage and cost, against throwaway home directories
- `test/profiles.test.js`, `test/profileStore.test.js`, `test/profileFolder.test.js`, `test/profileLaunch.test.js`,
  `test/profileUpgrade.test.js` — profiles, against a temporary home, never the real `~/.claude` or `~/.config`
- `test/codexMeter.test.js` — Codex usage, against throwaway session directories
- `test/markdown.test.js` — what each construct becomes, and that nothing written becomes markup
- `test/sessionStore.test.js` — listing and naming, against throwaway directories and a fake Agent SDK
- `test/handoff.test.js` — the handoff text, against made-up transcripts and a throwaway Claude config directory
- `test/models.test.js` — catalog parsing, no model calls
- `test/voice.test.js` — the engine, against a stand-in server
- `test/todoList.test.js`, `test/todoPage.test.js` — the to-do list: its file, in a throwaway folder, and its lines in
  the page
- `test/todoHost.test.js`, `test/todoTime.test.js` — its alerts, with a clock and a small model of the tests' own
- `test/chatOffer.test.js`, `test/todoOffer.test.js`, `test/chatOfferHost.test.js`, `test/offerPage.test.js` — the to-do
  offered under an answer: when and what, in a window with a made-up agent, and in the page
- `test/codeIndex.test.js` — codebase search's install and server choice, against a stand-in Python
- `test/codeindex_test.py` — the index, against throwaway git repositories, no model
- `test/codeservice_test.py` — the service, the indexer and the tabs' servers, against throwaway git repositories and
  a temporary cache, no model
- `test/companyServer.test.js`, `test/mcpHttp.test.js`, `test/skillFetch.test.js` — a company's server in Codex tabs,
  against made-up servers on this computer
- `test/repoSkills.test.js`, `test/repoCopies.test.js`, `test/keepCopies.test.js`, `test/repoHost.test.js`,
  `test/repoTree.test.js`, `test/cursorSkills.test.js`, `test/cursorChoice.test.js` — your repositories' skills, against
  made-up repositories
- `test/catalogLine.test.js` — which of the company's skills an answer names, and what Claude is told of them
- `test/repoServers.test.js`, `test/serverSwitches.test.js`, `test/startServer.test.js`, `test/awRepoServer.test.js` —
  their MCP servers
- `audio/test/recorder.test.js` — the recorder, with a library that plays back frames
- `test/host.test.js` — host logic against a stubbed VS Code API, no model calls
- `test/page.test.js` — the real page script in a DOM, no model calls
- `test/harness.mjs` — one live turn through each agent, uses your logins

`make test-offline` runs everything except the live harness, several files at a time (`JOBS=<n>` says how many).
`make test` runs all of it.
