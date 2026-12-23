# 723 — One way to hide an MCP answer: the check hides it as the filter does, and the filter's proof goes

Back to [700](700-permissions-and-secrets.md).

A design, 2026-12-15, from a conversation with Sean on works4; approved by Sean the same day ("yes"). A fresh
reviewer read it as a builder would. I settled what it raised but three questions, which Sean answered the same day
by taking my recommendations ("as you suggest"): the check hides an MCP answer as the filter does, a random-looking
string on its own passes, and a key is hidden with a handle while the turn goes on. Built on works4, on the branch
check-hides-like-filter, on 2026-12-15, from local main at `001c4bf2`: the design and its plan from `802e0b25` to
`156844eb`, the code and its tests from `6f9ed31d` to `98be2389`, then the docs, then the final review's fixes from
`b0e5ee11`. It was run subagent-driven: a fresh implementer and a reviewer for each task. Merged locally into main in
`5cf65adc` and included in 1.1.45.

**Built.** The plan was `docs/superpowers/plans/2026-12-15-one-way-to-hide-mcp-answers.md`; the last commit that has it
is `42a96167` (`git show 42a96167:docs/superpowers/plans/2026-12-15-one-way-to-hide-mcp-answers.md`). There is no PR:
merges into main are local, made by Sean.

What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check; what was left to
whoever built it is marked *(builder's call)*, and settled while writing the build plan
([Settled for the build](#settled)). It changes how
[note 720](720-secrets.tool-output.md)'s secret check treats an MCP tool's output, and takes out what
[note 722](722-secrets.mcp-answers.md) and its Ruling 41 fix added to the check for the filter. The Agents part's
README says what was built, under [The composer](../../parts/agents/README.md#the-composer); the files are in
[What was built](#built).

## Why

Once note 722's proof was merged, Sean asked whether the filter and Agentic Works itself now do the same work twice
*(Sean, 2026-12-15: "do we now have duplicate logic between the aw wrapper mcp service and aw itself, on writing into
secrets, etc?")*. Most of it is shared: the rules (`secretCheck.js`), the hiding (`secretHide.js`), the window's held
values, the handles and `aw-secret`, and the refusal of a call that would write a placeholder. One thing is not: **an
MCP answer is hidden two ways.**

| In an MCP answer | The filter (note 722) | The check, when on (note 720) |
|---|---|---|
| A named find: an AWS key, a token | hidden, with a handle; the turn goes on | all of the output withheld; turn stops |
| A random-looking string | hidden beside a named find, or after a secret word | hidden, wherever it stands |
| An id's value (`id:`, `"driveId":`) | kept, so the next call can use it | hidden |
| A value it hid | held by a window, usable by its handle | of no use to the agent |

Both can stand before the same answer, and the check would hide again the ids the filter kept: the agent could not
open an email it had just listed. So the check leaves a filtered server's answers to the filter, but only on proof at
run time: a window holds a live filter of that server's name, for the call's session, started by the asking Claude
Code, and no config file names the server unfiltered. That proof is most of what note 722 and its Ruling 41 fix added
to the check: a request to every window (`filteredFor`); what each filter tells the window about itself, for it alone
(its server's name, the session, its parent, a tab's id); an id each tab gives its Claude Code (`AW_SECRET_TAB`); and
a reader of Claude Code's config files, a dozen places of them. It has costs of its own: where it can't be proven, the
check hides the ids again (note 722 lists the cases); on macOS, a terminal's proof reads processes with up to six
`ps`; and the merge's own checks found that a gone filter listed ahead of a live one hides the proof until the next
sweep, which no test catches.

If the check hid an MCP answer as the filter does, checking an answer the filter has hidden would take nothing from
it, and the check would no longer need to know a filter is there: the proof could go, all of it. Sean said yes to
writing that up *(Sean, 2026-12-15: "yes")*. It needs no new store for values: they stay in a window's memory, as in
notes 721 and 722, and none is written to disk, so nothing here needs a key to encrypt them *(Sean, 2026-12-15: "if
secrets are only in memory, then, we dont need this, right?")*.

## Goals

- **One way to hide an MCP answer.** With the check on, an MCP tool's output is hidden as the filter hides an answer:
  the same rules, the answer as one unit, ids kept, each value held by a window with a handle, the same notice.
- **The proof goes,** all of it ([What goes](#goes)), with nothing in its place: no request about filters, no process
  read for it, no config file read.
- **What the filter kept, the check keeps.** An answer the filter has hidden loses no id and no handle in the check, in
  a tab or a terminal, in any session. The check hides in it only what the filter couldn't know of: a value a window
  has held since, or one only another window holds.
- **With the check on, an agent can use a value hidden in an MCP answer,** by its handle, once the user allows the
  command (note 721), and goes on working.

Not goals:

- **Other tools' output.** Bash, Read, WebFetch and the rest stay as note 720 has them: a named find withholds the
  output and stops the turn, every random-looking string is hidden, no handles.
- **The filter.** It stays in front of a flagged server, whatever the check's switch says; with the check off, it is
  all that hides an MCP answer.
- **The smaller cleanup** Sean said yes to with this (one walk of a tool's strings with one rule for binary payloads,
  one placeholder module, one notice, and the three records note 721 left unhidden): a follow-up, once this is
  decided.
- **Codex,** whose hooks can't replace output (note 720).

It is a failure, even if it works, when:

- an MCP answer reaches the agent with a value the check keeps back today, beyond what [What it costs](#costs) names;
- an id the filter kept is hidden again by the check, or a value the user marked **Not a secret** is;
- the check can't hide an answer and nobody is told (note 720: never claim it was kept back when it was not).

<a id="check"></a>

## What the check does with an MCP answer

**Which outputs** *(my call)*: those of a tool named `mcp__<server>__<tool>`, and of `ReadMcpResourceTool` and
`ListMcpResourcesTool`, which read a server's resources (the filter hides those answers too). Not those of the
servers note 720 counts as the user's own machine (`codebase` and `ide`, `OWN_SERVERS` in `toolSecrets.js`): they
return the user's files and the editor's findings, and are checked as Read's and Grep's are. What a call sends is
checked as before (note 720's Sends), and so is every other tool's output. All of it applies only where the check is
on for the call's folder, as now.

**The hiding is the filter's** *(Sean, 2026-12-15, taking my recommendation: "as you suggest")*: `secretHide.js`'s
`hideTexts`, which the window's `hide` request runs, over every string of the output but its binary payloads, all of
them one unit, with the user's exceptions as the window has them (its `ignore` expressions and **Not a secret**
hashes). A named find is hidden; so is a random-looking string when the output holds a named find, or when a secret
word stands before it on its line, and only then *(Sean, the same)*; an id's value is kept; a value a window holds
already is hidden wherever it stands, with its handle. The output keeps its shape. The notice comes first, in the
filter's words (`answerNotice`), and the agent is told what it says, not note 720's "if you need it, ask the user".
The user is told as for random-looking strings hidden today: in a tab, the note *"Hidden from the agent: an AWS access
key, in the output of mcp__jira__get_issue."*, with **Not a secret**, **Show** and **Why?**; in a terminal, Claude
Code's message. The turn goes on *(Sean, the same)*. In a tab, a result Claude Code passes on that still holds a value
is said seen, as today (`notReplaced`).

A folder's own `ignore` expressions, which the check reads today, don't count for an MCP answer *(my call: one set of
exceptions for one way of hiding; a value only a folder excuses is hidden, with a handle)*.

**Who holds the values** *(my call)*:

- **In a tab,** its window, in its own process, under the tab: while the tab is open, as a copy's values are held, and
  the newest 1,000 at most, as for a filter. Since [note 721's bounds](721-secrets.copies.md#memory) (2026-12-17),
  within the window's 10,000 values, of 1 MiB in all, the oldest under any key going first; a value over 4,096
  characters is hidden with no handle and not held.
- **In a terminal,** the Claude Code that runs the hook program: its parent, by process id and start, read as the
  window reads a process (`agentCommand.js`'s `readProc`, copied beside the program *(builder's call)*), and only when
  that process is Claude Code (`isClaudeCode`). Ruling 43 found it is: Claude Code runs the program through a shell
  that `exec`s it. A parent that is anything else, a shell that didn't `exec` it say, would exit at once and take the
  handles with it, so the program hides by itself then, without handles. It asks the windows' `hide` request as the
  filter does, the window named by `AW_SECRET_WINDOW` first, then the others, with the texts, each one's field, the
  holder, and where they came from (`<server>'s <tool>`, which the ask shows). The window holds the values while that
  Claude Code runs, and drops them within the minute after it exits, as a filter's.
- **The window reads a holder's process at its first `hide` only,** and leaves the rest to its sweep *(my call: on
  macOS a read is three `ps` on the extension host, at every answer before this; it lowers the filter's cost too)*.

**The look** for values the other windows hold (note 721) stays: every window is asked, and a value one of them finds
is hidden with its handle *(builder's call how it joins the hiding)*. In a terminal, the look and the hide have 6 s in
all, the hide what the look leaves *(my call: Claude Code gives the hook 10 s, and after that passes the output as it
came; the program's start and its process read need the rest)*.

**No window answers** (none, none within the time, a reply that isn't one, or no holder): the hook program hides by
itself, by the rules and the user's exceptions as `check.json` has them (its `ignore` expressions and **Not a secret**
hashes), with no handles and nothing held, and the notice says the values can't be used and why. Never the output as
it came. *(My call: the filter, which has no settings to read, hides by the rules alone; the program has the user's,
and a value the user marked Not a secret, which the filter let through, would otherwise be hidden here, and every
random-looking string beside it.)*

**Where nothing can be replaced:** a failed call's error, and any output of a Claude Code too old to take a
replacement (note 720's `canHide`). The program knows both before it asks a window, from the event and from the
version in the session file, and asks none: nothing is held, since no handle would reach the agent. As today, a named
find stops the turn in a tab and is said seen in a terminal, and random-looking strings pass, said so; which of them
count is the filter's rule, judged where the check runs, so an id is never reported.

**When the check fails,** as note 720 has it: an output it can't check (its own error, or over 2,000,000 characters)
passes, and the user is told it wasn't checked *(my call: the check never blocks work for its own failure; the
filter, all that hides with the check off, withholds instead)*.

**Ids,** as note 722 has them, but for one change *(my call)*: a name holding `session`, `sessid` or `cookie` is not
an id's, for the filter too. `JSESSIONID=`, `PHPSESSID=` and `sessionId:` are then hidden as any random-looking string
is ([What it costs](#costs)).

**The values held join the look,** as the copies' and the filter's do: with the check on, a later output of another
tool that holds one is withheld there (note 721) *(my call)*.

**What stays as it is:** the filter; the refusal of a call or a write that would put a placeholder back (the check's
while it is on, the filter's always); Sends; the check on every other tool; `aw-secret`.

## Why the proof can go

The check needs to know a filter is in front only if checking a filtered answer would take from it. It can't:

- every named find in that answer is a placeholder already, and no rule matches a placeholder;
- a random-looking string the filter kept, the check keeps, for the same reason: it is an id's value, or the answer
  holds no named find and no secret word stands before it;
- the exceptions are the user's in both, so a value the user marked **Not a secret** passes both;
- what the check hides there that the filter didn't is a value the filter couldn't know of: one a window has held
  since, or one only another window holds. It is hidden with its handle: more hidden, nothing the agent could use
  lost.

<a id="goes"></a>

## What goes

- **The `filteredFor` request,** and what a filter's `hide` gives only for it: the server's name, the session, the
  filter's parent and a tab's id, and the window's keeping them (`secretServer.js`); `askerOf` and `filterRunning`
  (`secretWindows.js`). A `hide` still names its holder and where its texts came from.
- **In the filter:** reading its parent and `AW_SECRET_TAB` (`bin/aw-mcp-filter.js`), and sending them, with
  `CLAUDE_CODE_SESSION_ID` (`windowHider`, `mcpFilter.js`).
- **`AW_SECRET_TAB`** and the tab's id (`secretTab`, `claudeAgent.js`).
- **The proof in the check:** `proven` and `toolCheck.running` (`claudeAgent.js`); `filteringFor` and `filesAllow`
  (`secretHook.js`); `leftToFilter` and `filterServerOf` (`toolSecrets.js`); `cfg.filtered`, where `toolCheckConfig`
  (`extension.js`) and `gate` (`secretHook.js`) make it.
- **The config files' layer:** `filteredServer`, `managedFolder` and the readers under them (`mcpFiltered.js`),
  `PERCH_CLAUDE_MANAGED_DIR`, and `mcpFiltered.js` copied beside the hook program (`secretHookInstall.js`). What Connect
  your tools, the explorer and the uninstall use stays: `FILTER_NAME`, `filterEntry`, `isFilterEntry`, `unwrapEntry`.
- **Their tests,** and the legs of `test/secretsEndToEnd.test.js` that prove a filter in one session and not in
  another: through the filter with the check on, every session gets the filter's answer.
- **In the docs:** the proof in note 722 (in The window's part, Settled for the build's "The check", and the Known
  limits it gave) and note 720's line on what it leaves to the filter, each pointing here; the Agents part's README,
  under The composer.

The test the merge's checks asked for (S7: a gone filter listed ahead of a live one) isn't written: what it would test
goes.

<a id="costs"></a>

## What it costs

- **Ids are kept in every MCP server's answers with the check on.** Before this, the check hid them there, with every
  random-looking string. Note 722's limit, a session cookie passing as an id, then holds for every server; the change
  to ids above narrows it without closing it (a cookie under another name).
- **A random-looking string on its own passes** in an MCP answer with the check on *(Sean, 2026-12-15)*: no named
  find in the answer, no secret word before it on its line. Before this, the check hid it, without a handle. It is the
  copies' rule (note 721: ids, commit SHAs and the tokens in long links are random-looking, and hiding them would
  mangle the text) and the filter's.
- **A named find no longer stops the turn** for an MCP answer *(Sean, 2026-12-15)*. Note 720 stops it so that the
  user looks before the agent goes on, and so that a secret beside the one found doesn't get out. The second still
  holds: every random-looking string in that answer is hidden then. The first doesn't: the agent goes on with
  placeholders, and the user's note says what was hidden.
- **More values join the look:** with the check on, every MCP answer's, not only a filtered server's. A string hidden
  only because a key stood beside it (an etag, a token in a link's query) has a later Bash or Read output that prints
  it withheld, and that turn stopped, while the tab is open or the terminal's Claude Code runs.
- **The check asks a window for each MCP answer** in a terminal: the hide, within what the 6 s leave, in place of the
  proof's request, within 1.5 s. A filtered answer is hidden twice, the second time taking nothing from it.
- **On macOS,** each MCP answer in a terminal costs the hook program three `ps`, to read its parent, and the extension
  host three more at a Claude Code's first answer; an unfiltered server's answer cost none before this. A filtered one
  costs less than it did: the proof's go.
- **More values held:** in a tab's window while the tab is open, and for a terminal while its Claude Code runs.

What it takes away: note 722's Known limits on the proof: "With the check on, other servers' ids are hidden by it",
"The proof trusts a filter's `--name`", "With the check on, a filtered server's answers are checked again where it
can't be proven", and "On macOS, a terminal's proof costs up to six `ps`".

## The other way: the check only keeps ids

The smallest change that lets the proof go: the check keeps its own way for MCP answers, but an id's value is not
hidden. A filtered answer holds no named find, so it is never withheld, and its ids stay; the check still hides,
without a handle, a random-looking string the filter left. It needs no window, no holder and no notice, and changes no
policy but ids. Not taken *(Sean, 2026-12-15, taking my recommendation)*: an MCP answer would still be hidden two
ways, which is what Sean asked about, and with the check on, an agent still couldn't use a value hidden there, and a
key would still stop its turn.

## Flows

[Note 724](724-secrets.key-from-a-chat.md) walks through one case from end to end: a key pair sent in a chat,
read through the ms365 server or from the chat's copy, and used to configure a cluster.

**A terminal, the check on, a server without the filter** (a Jira server, say):

```
 model        Claude Code          MCP server          hook program            window (socket)
   |-- tool call ->|                    |                    |                        |
   |               |-- tools/call ----->|                    |                        |
   |               |<-- the ticket -----|                    |                        |
   |               |-- PostToolUse: the output ------------->|                        |
   |               |                    |   [the call succeeded, and this Claude Code takes a replacement;
   |               |                    |    the program's parent is Claude Code: the holder]
   |               |                    |                    |-- look (every window) ->|
   |               |                    |                    |<-- held values found ---|
   |               |                    |                    |-- hide: texts, fields, holder, where ->|
   |               |                    |    [the window hides: the rules, the user's exceptions, ids kept,
   |               |                    |     the values held; it holds what it hid, under that holder]
   |               |                    |                    |<-- texts hidden, notice|
   |               |<-- updatedToolOutput: the notice, then "[secret hidden: AWS access key, handle k7q2xm]";
   |               |    the user's line: "Hidden from the agent: an AWS access key, in the output of …"
   |<-- tool result|   [the turn goes on]
   [later, a command naming k7q2xm: aw-secret, the ask in that window, Allow (note 721)]
   [Claude Code exits: the window drops what it held for it within the minute]
```

**A tab, an answer the filter has hidden** (in a terminal, the same through the hook program and a window's `hide`):

```
 model        Claude Code          filter              tab's hook, in the window's own process
   |-- tool call ->|                    |                    |
   |               |-- tools/call ----->|                    |
   |               |                    |  [the server's answer, hidden through a window (note 722)]
   |               |<-- placeholders, --|                    |
   |               |    ids kept        |                    |
   |               |-- PostToolUse: that answer ------------>|
   |               |                    |                    |-- the look, then the hiding: nothing to hide,
   |               |                    |                    |   as no rule matches a placeholder and the ids
   |               |                    |                    |   are kept again [a value a window has held
   |               |                    |                    |   since: hidden, with its handle]
   |               |<-- nothing to replace ------------------|
   |<-- the filter's answer, as it came, in any session, from any Claude Code
   [no filter in front: the hook hides the answer itself, holds its values under the tab, and shows the note,
    with Not a secret, Show and Why?; a result passed on still holding a value is said seen (notReplaced)]
```

**No window answers** (the failure that matters most: an answer must never pass as it came):

```
 model        Claude Code          MCP server          hook program            window (socket)
   |               |<-- the ticket -----|                    |                        |
   |               |-- PostToolUse: the output ------------->|                        |
   |               |                    |  [no holder: its parent unread, or not Claude Code: no window asked]
   |               |                    |                    |-- look, hide --------->|
   |               |                    |                    |   [no window, none within the 6 s, or a
   |               |                    |                    |    reply that isn't one]
   |               |                    |                    |-- hides by itself: the rules, check.json's
   |               |                    |                    |   exceptions, no handles, nothing held
   |               |<-- updatedToolOutput: the notice (no handles, and why), "[secret hidden: AWS access key]"
   |<-- tool result|                    |                    |                        |
   [a failed call, or a Claude Code too old: no window asked, nothing held; a named find is said seen and the
    user told to rotate it, random-looking strings said not hidden, ids never]
   [the program fails or can't run: the output passes, and Claude Code says it wasn't checked (note 720)]
```

## Where it runs

- **Claude tabs:** in the window's own process.
- **Claude Code in a terminal, and Claude Code's own VS Code extension:** the hook program, through the windows'
  sockets.
- **Runs with nobody watching** (`claude -p`, SDK scripts): as in a terminal; a key in an MCP answer no longer ends
  the run.
- **On Windows,** where no window holds values: in a tab, hidden without handles, as the copies are there. In a
  terminal nothing is hidden, as the hook program isn't installed there (note 720).

## Decisions

Sean's:

- Write up how to take out the second way of hiding an MCP answer (2026-12-15).
- No encryption: values stay in a window's memory (2026-12-15).
- After the builder check, taking my recommendations (2026-12-15: "as you suggest"): the check hides an MCP answer as
  the filter does, rather than only keeping ids; a random-looking string on its own passes in an MCP answer, as in the
  filter's and the copies'; and a named find there is hidden with a handle while the turn goes on.

Mine, marked *(my call)* above:

- which outputs count: MCP tools and the two resource tools, but not `codebase`'s and `ide`'s;
- the user's exceptions as the window has them, not a folder's own; `check.json`'s when no window answers;
- who holds the values: a tab's window while the tab is open, a terminal's Claude Code while it runs, and no handles
  when the program's parent isn't Claude Code; a holder's process read at its first `hide` only;
- 6 s for the windows in a terminal; nothing held where nothing can be replaced; note 720's way when the check fails;
- a name holding `session`, `sessid` or `cookie` is not an id's;
- the values held join the look, as the filter's do.

<a id="settled"></a>

Left to the builder, and settled while writing the build plan *(my calls, 2026-12-15)*:

- **The notice** goes at the start of the first string whose own key is `text`, else of the first string the hiding
  changed, then a blank line. No block is added, so the output keeps the tool's shape, which Claude Code needs to take
  a replacement (note 720); a live run is to show it does.
- **The look's finds join the hiding** as values known to be held. The window asked gives each its own handle for it
  (every window uses the one key), never the handle a find came with; a value it holds itself keeps its held handle.
  Where no window answers, they are hidden without handles. A find that doesn't fit the texts it names is left out.
- **The holder's key** in the window: `process:<pid>:<start>`, for a filter and a terminal's Claude Code alike (it was
  `filter:…`), and `claude-tab:<the tab's id>` for a tab, let go when the tab closes.
- **The order:** this first; the smaller cleanup after it, on a branch of its own.
- **In a terminal,** each look request has at most 1.5 s of the 6 s, and the hide what the look leaves.
- **A tab's hide that fails** (it throws, gives nothing, or gives a reply that isn't one): the tab hides by itself,
  without handles, as the program does with no window.
- **The terminal's line** names what was hidden by the placeholders new in the window's reply: no value comes back
  on a socket.
- **No look** where nothing can be replaced, nor when the program has no holder.
- **A tab's backstop** (`notReplaced`) leaves out a value the replacement still holds, inside a longer word say: it
  can't tell then whether Claude Code took the replacement.
- **A copy of the program without `mcpOutput.js`** (one cut short) says an MCP answer wasn't checked, as note 720
  does for a check that can't run.
- **The program's `respond`,** given an MCP answer, only marks the session: `answer` sends MCP answers their own way.
- **A tab's exceptions** are the user's level, as the window has them.
- **Every hiding without handles** gives the filter's notice for no window (`answerNotice` without a shim).
- **An older install's `mcpFiltered.js`** left beside the program isn't removed: nothing loads it.
- **Where a resource list came from** reads `<server>'s resources`, or `MCP resources` with no server.
- **The tests,** at least: an MCP answer holding a key pair through a tab's hooks and through the terminal program,
  with a window, with none and with one that answers `{}`: placeholders with handles or without, ids kept, the turn
  going on; an answer the filter hid, through the check, in another session and from another Claude Code: unchanged;
  a value marked Not a secret, through the filter and then the program with no window: still not hidden; a hook
  program whose parent isn't Claude Code: no handles; a failed MCP call, and a Claude Code too old: as today, no id
  reported, no window asked; `JSESSIONID=` beside a named find, hidden; and `test/secretsEndToEnd.test.js`'s third
  test, whose proof legs become one: with the check on, the agent gets the filter's answer, ids and handles as the
  filter gave them.

<a id="built"></a>

## What was built

On works4's branch check-hides-like-filter, from local main at `001c4bf2`: the commits `6f9ed31d` to `98be2389`,
then the docs, then the final review's fixes from `b0e5ee11`. No call made while building changes what this note
designed, so none is copied into the sections above. The files and what they do now are below; what the build found a
user may meet is in [Known limits](#limits).

- **Ids.** `parts/teams/src/secretHide.js`, where it is edited, and its copies in `parts/email/src/`,
  `parts/jira/src/`, `parts/repos/src/`, `parts/pull-requests/src/` and `parts/agents/src/`: a name holding
  `session`, `sessid` or `cookie` is no id's (`isIdName`), for the filter and the check alike.
- **The user's exceptions.** `hideTexts`, in the same six copies, never hides a value the user's exceptions cover (its
  hash marked **Not a secret**, or an `ignore` expression matching it whole), whether the rules found it or it came
  known to be held: one a window holds, or one the look found. So a value hidden in an MCP answer, and so held, is
  kept in the next answer once the user marks it Not a secret, whether a window hides it (for a tab, a terminal or a
  filter) or the tab or the program hides it itself (`hideHere`). The final review found the exceptions excused the
  rules' finds alone, so that a value a window held was hidden again whatever the user said.
- **An MCP output as the filter's texts.** `parts/agents/src/toolSecrets.js`: which outputs are an MCP answer
  (`mcpAnswer`: an MCP tool's but `codebase`'s and `ide`'s, and a resource read or listed from another server), and
  `walk`, which gives each string the field it stands under. `parts/agents/src/mcpOutput.js`, new: an output's
  strings, binary payloads aside, as texts and fields, and back in the output's own shape, the notice at the start
  of its first `text` (`answerParts`); the look's finds as values known to be held, a find that doesn't fit its text
  left out (`knownOf`); the hiding with no window, ids kept and no handles (`hideHere`); and what was hidden, for the
  user's line (`foundOf`, `hiddenRules`, `answerWhere`, `itemOf`).
- **The window's one hide.** `parts/agents/src/secretServer.js`: `answerHider`, for the socket's `hide` (a filter's, or
  a terminal's hook program's) and for a tab's (`hideAnswer`, in the window's own process). It hides the texts as one
  unit, ids kept, by the user's exceptions and with the handles. It also hides, wherever they stand whole, the look's
  finds, each with this window's handle, and the values it holds that the look looks for and the answer may hold: one
  some text holds as it is, or one with a character HTML writes as an entity (`&`, `<`, `>`, `"`, `'`), which the
  hiding also finds so written. The hiding's cost is the values it is given times the strings, and it runs on the
  window's extension host: given every value the window held, as first built, 1,000 of them and 2,000 strings that
  held none took 5.3 s in a measured run, and take 44 ms now. What it hid is held under the key given, the newest 1,000.
  A value the window holds keeps its held handle: the look's finds of such a value are left to the window's own held
  entry, since `hideTexts`, for a value the rules don't find, takes the first entry of it in `known`. The socket's
  `hide` holds under `process:<pid>:<start>`, reads that process at the key's first hide only, and leaves one gone
  since to the sweep; of a request's look's finds it reads the first 100, as many as a look gives. The window's look
  gives one find per value, where it first stands, 100 at most: as first built it gave one per place, so an answer
  repeating a value 100 times left the next value no find. `parts/agents/src/secretWindows.js`: `hideInWindows`,
  which asks that hide of the window `AW_SECRET_WINDOW` names first, then of the others, one at a time, all within the
  time given, and takes the first reply that is one; and `lookForHeld`, which keeps one find per value across the
  windows before its cut to 100, and leaves out a find that doesn't fit its text.
- **The filter.** `parts/agents/bin/aw-mcp-filter.js` reads only its own process, the holder of what a window hides
  for it. `windowHider` (`parts/agents/src/mcpFilter.js`) is built on `hideInWindows`, and hides by itself with
  `hideHere` when no window answers.
- **A tab.** `parts/agents/src/claudeAgent.js`: the tab's hooks send an MCP answer to the look, then to the window's
  hide (`toolCheck.hide`), and put the reply back in the output's shape; the turn goes on. With no reply that is one,
  the tab hides it itself (`hideHere`), by the user's exceptions (`toolCheck.exceptions`) and the look's finds. A
  failed call's error, and an answer to a Claude Code too old to take a replacement, ask neither the look nor the
  window: what the tab would hide decides, a named value interrupting the turn. `parts/agents/src/extension.js`: a
  Claude tab's `hide` is the window's `hideAnswer` under `claude-tab:<the tab's id>` (`claudeTabKey`), let go when
  the tab closes, and its `exceptions` are the user's, as the window has them. Once the tab has closed, its `hide`
  gives none, so a hook still awaiting the look then holds nothing under the key let go.
- **A terminal.** `parts/agents/src/secretHook.js`: an MCP answer goes to `mcpRespond`. Its holder is the program's
  parent when that is Claude Code (`holderOf`, with `agentCommand.js`'s `readProc` and `isClaudeCode`); the look and
  the window's hide have 6 s in all (`WINDOWS_MS`), each look request 1.5 s at most (`LOOK_MS`). With no holder, or
  no reply that is one, the program hides the answer itself, by `check.json`'s exceptions, without handles. A reply
  that still holds a value the look found is no reply: one that holds it whole, the exceptions not covering it
  (`stillHolds`, `mcpOutput.js`; inside a longer word it doesn't count, as the hiding leaves it there). A window still
  on an older extension hides the rules' finds alone, and the review found such a reply passed a value only another
  window held. Its `respond` only marks the session for an MCP answer. `parts/agents/src/secretHookInstall.js`: the
  eight files copied beside the program (`FILES`), `mcpOutput.js`, `secretWindows.js` and `agentCommand.js` among
  them, and `mcpFiltered.js` no longer.
- **What went:** all that [What goes](#goes) lists. The `filteredFor` request, what a filter's `hide` gave only for it
  (the server's name, the session, its parent, a tab's id) and the window's record of them (`secretServer.js`,
  `bin/aw-mcp-filter.js`, `windowHider`); `askerOf` and `filterRunning` (`secretWindows.js`); `AW_SECRET_TAB`,
  `secretTab`, `proven` and `toolCheck.running` (`claudeAgent.js`); `filteringFor`, `filesAllow` and
  `PERCH_CLAUDE_MANAGED_DIR` (`secretHook.js`); `leftToFilter`, `filterServerOf` and `cfg.filtered` (`toolSecrets.js`,
  `extension.js`); and the config files' layer: `mcpFiltered.js` keeps only the filter's entry (`FILTER_NAME`,
  `filterEntry`, `isFilterEntry`, `unwrapEntry`). The window answers a `filteredFor` request `{}`, as any request it
  doesn't know.
- **The docs.** `parts/agents/README.md`, under The composer: the check on hides an MCP answer as the filter does.
  Note 722's proof and the four Known limits this note takes away, each said gone with it; note 720's line on MCP
  answers; note 101's entry; the root `README.md`'s list of notes.
- **The tests.** New in `parts/agents/test/`, and in the part's `test:offline` (`parts/agents/package.json`):
  `mcpOutput.test.js`. Changed there: `awMcpFilter.test.js`, `claudeAgent.test.js`, `host.test.js`,
  `mcpFilter.test.js`, `mcpFiltered.test.js`, `secretHook.test.js`, `secretHookInstall.test.js`,
  `secretServer.test.js`, `secretWindows.test.js` and `toolSecrets.test.js`; in `test/`, `secretHide.test.js` and
  `secretsEndToEnd.test.js`. The third test of `test/secretsEndToEnd.test.js` reads the chat with the check on,
  through a tab's hooks and through the terminal program: the key pair hidden with the window's handles, the notice
  first, the turn going on; the secret alone hidden with its handle while a window holds it, and passing once it is
  let go; with a Claude Code too old, the tab stops the turn and asks no window. Its leg through the filter, with the
  check on, gives the agent the filter's answer as it came, ids and handles as the filter gave them, in the filter's
  session and in another, and from the filter's Claude Code and from another. The other tests add: a window that
  answers `{}`, refuses, or never answers (the program hides by itself within its time); a parent that isn't Claude
  Code (no window asked); a value marked **Not a secret**, kept; a folder's own `ignore`, not counted for an MCP
  answer; a structured output, its keys kept; a value also inside a longer word; the user's own servers, checked as
  Read is; `JSESSIONID=` beside a named find, hidden; a tab's values held until it closes; a copy of the program
  without `mcpOutput.js`, saying the answer wasn't checked; each file beside the program needing only Node's own
  modules and the files before it; and in the window, a holder read at its key's first hide only, swept once gone,
  and read again after. The final review's fixes add: a value a window holds, then marked Not a secret, kept by
  `hideTexts`, by the window's hide (the socket's and the tab's), by `hideHere`, and by the terminal program through a
  window and by itself with the look's find; a reply from a window that hides the rules' finds alone, not taken, and
  this build's window's reply taken, the value also inside a longer word; a value repeated 101 times and then another,
  a find for each, in the look and across the windows; a held value with `&` hidden where the answer writes `&amp;`;
  the first 100 of a hide's finds read; and a tab's hide once the tab has closed.

<a id="limits"></a>

## Known limits

The costs above, and:

- **An answer the filter hid with no window, checked with one:** the check hides a held value the filter couldn't
  look for, and the answer then has two notices.
- **A value hidden in a terminal's answer** can be used while its Claude Code runs; after a `--resume`, the agent
  reads the item again for handles, as through the filter.
- **A replacement Claude Code doesn't take** (one out of the tool's shape, or another PostToolUse hook's over ours)
  leaves the output as it came, unseen in a terminal, as today; the window holds its values all the same, under
  handles the agent never got.
- **An answer too large for Claude Code to keep inline** is saved to a file, and the agent's Read of that file is
  checked as a Read: its ids hidden, a key withheld, as today.
- **A folder's own `ignore` expressions** don't count for an MCP answer (above).

Found while building:

- **An answer with very many random-looking values is slow to hide, and past a point passes.** The hiding builds one
  pattern with an alternative for each value hidden (`secretHide.js`). On an answer of about 2,000,000 characters
  holding one named secret and N distinct random-looking values of 40 characters, it took 0.74 s at N 1,000, 2.95 s
  at 4,000 and 16 s at 16,000. At about 44,000 the pattern can't be built: the check says the output wasn't checked,
  and it passes. Before this build, a tab and a terminal withheld such an answer whole, cheaply. In a terminal, a
  window slower than its 6 s, and then the program's own hiding, can take more than the 10 s Claude Code gives the
  hook, which then passes the output as it came. The window's hide runs on its extension host, which a slow hide
  holds for as long as it takes, as the filter's hide already did. Claude Code caps what an MCP tool returns at
  25,000 tokens by default (`MAX_MCP_OUTPUT_TOKENS`), far below these sizes, so only a user who raises that cap meets
  this. A follow-up could find the candidates with one pattern and look each up in a map.
- **The look gives 100 values at most,** across the windows, and a value only another window holds reaches the hiding
  window through the look alone. In an answer holding more held values than that, one past the first 100 that only
  another window holds passes unhidden; so an answer holding more than 100 that only other windows hold passes those
  past 100. The values the hiding window holds itself, and what the rules find, are hidden all the same. When the
  terminal program takes a window's reply as no reply (one that still holds a found value), its own hiding knows only
  those 100 hits, so a value past them that the window itself held passes too unless a rule finds it.
- **A window that closes or reloads drops what it held for a terminal's Claude Code,** as note 722 says for a
  filter: the handles the agent was given stop working until it reads the item again, which gives the same handles
  back. The program's next answer goes to another window.
