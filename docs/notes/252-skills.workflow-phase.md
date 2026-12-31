# 252 — The workflow phase pill, and settings an installer can set

Built 2026-11-23, released in 0.7.41 (see [Built](#built) and [Checked live](#checked-live)); the pill moved
right, and reads `no workflow` when there is none, in 0.7.42 ([Changed in 0.7.42](#changed-in-0742)); a phase reads green in 0.7.43; Build counts its plan's tasks in 0.7.48 ([Build's task count](#builds-task-count-sean-2026-11-24)). Written against
Perch 0.7.36. Three small changes, wanted by an installer that sets up a
whole machine (VS Code, Perch, an LLM gateway, MCP servers, a workflow plugin) in one run, so that the first
time the user opens VS Code, Perch is already in place and on the right backend. Each is useful without that
installer too.

**What still holds.** Since 1.1.38 the pill is the skill pack's: [note 251](251-skills.packs.md#card) replaced its hover
card, what it reads with no phase, and Codex tabs having none, each marked below. The phases, what sets one and
[Build's task count](#builds-task-count-sean-2026-11-24) are as here. The settings are `agents.…` since Agentic Works
0.2.0, where the headings say `perch.…`; what each does with [profiles](230-profiles.how-a-tab-connects.md) (1.1.34) is
said in its section.

1. A **phase pill** in a Claude tab's footer: which phase of a skill-driven workflow (Superpowers, or a fork
   of it) the conversation is in.
2. **`agents.claude.defaultBackend`**: where new Claude tabs start before the user has chosen.
3. **`agents.firstStart.openClaudeTab`**: open one Claude tab on the right the next time Perch starts, once.

## 1. The phase pill

Superpowers-style plugins drive a conversation through skills: brainstorm a design, write a plan, build it,
finish the branch. The conversation shows which skill ran only as a tool call scrolled out of sight, so after
an hour it is hard to say where a session stands. The pill says it.

**Phases.** The phase is set by the last workflow skill the agent invoked (a `Skill` tool call), matched on
the name after the `:`, so `superpowers:writing-plans` and `trivialpowers:writing-plans` both count:

| Phase | Skills |
|---|---|
| Design | `brainstorming`, `resuming-design-work` |
| Plan | `writing-plans` |
| Build | `using-git-worktrees`, `executing-plans`, `subagent-driven-development` |
| Finish | `finishing-a-development-branch` |

Any other skill (test-driven development, debugging, verification, reviews) runs inside a phase and leaves it
unchanged. Before any of these has run there is no phase, and the pill reads the pack's name or `no skill pack`, dimmed
(`no workflow` until 1.1.38). In a workflow the phase
reads green (the theme's green, as the IDE-context toggle uses for on).

**Where.** In the footer of a Claude tab, and since 1.1.38 of a Codex tab, on the right, immediately before the session
stats; the pill and the stats sit together, pushed to the right edge as the stats alone were before:

```text
[Codex icon]  [gw] [usage] [index] [sub-agents]  …  [Plan] [13.6h 40%] [fable 91%]
```

**Hover** (until 1.1.38; since then the card is the skill pack's, titled "Agentic Development Skill Pack", with the
phases above the packs to choose from, and it opens on a click too: [note 251](251-skills.packs.md#card)). A tooltip
lists all four phases in order with the current one highlighted:

```text
┌────────────────────────────────┐
│ Workflow phase · trivialpowers │
│   Design                       │
│ ▸ Plan            writing-plans│
│   Build                        │
│   Finish                       │
└────────────────────────────────┘
```

A native `title` cannot highlight one line, so it is a small hover card in the page, styled like the footer's
other panels, opened on hover and on keyboard focus, closed on leave, blur and Escape. It shows the skill that
set the phase beside the current one, without its plugin prefix; the header names the plugin
(`Workflow phase · <plugin>`, the part before the last `:`) and is just `Workflow phase` when the skill has none. The header is shown in capitals, as the footer's other panels' headings are. The pill itself does nothing on click.

**No workflow** (until 1.1.38; since then the card has no such line, and the tab's `workflow` is gone:
[note 251](251-skills.packs.md#card)). With no phase the card lists the four phases with none marked, and a line under
them on how to start one:

```text
┌──────────────────────────────────────┐
│ Workflow phase                       │
│   Design                             │
│   Plan                               │
│   Build                              │
│   Finish                             │
│ Not in a trivialpowers workflow.     │
│ Start one with /brainstorming.       │
└──────────────────────────────────────┘
```

The plugin and the command come from Claude Code's command list (the one behind the `/` menu): the first command
whose name ends in `:brainstorming` (the list is kept sorted by name) gives the plugin, the part before the last
`:`, and the command is the short `/brainstorming` when exactly one plugin offers it, else
`/<plugin>:brainstorming`. With no such command, no workflow plugin is loaded, and the line reads `No workflow
plugin is loaded.`; the pill still reads `no workflow`. The host works this out and sends it with the tab
(`workflow: { plugin, command }` or `null`, next to `phase`), and sends the tabs again when the list changes; the
page only draws it.

**What counts:**
- The main conversation only. Skill calls inside sub-agents (a builder sub-agent running test-driven
  development, say) never move the phase. The live stream carries sub-agent calls too; they are ignored, so the
  pill reads the same live and after a reload (the replayed record already leaves sub-agent turns out).
- A workflow skill the user starts themselves with its slash command (`/brainstorming`, `/writing-plans`, …)
  counts like the agent's call. It is read from what is actually sent to the agent (a message that starts
  with `/name`; `/name/path` is a path), not from what was typed, and a bare name is resolved against Claude
  Code's command list (the one behind the `/` menu): with exactly one command named `<plugin>:<name>` the
  skill is recorded under that full name, so the card can name the plugin; with none or several it stays bare.
- A call that failed (denied, an error result, an unknown skill) does not count: the phase moves when the
  call's result arrives and is not an error.

**Source.** The host already sees every tool call as the agent streams it, and the transcript replayed from the
session's record when a tab is reopened. The phase is derived from both: no new state is stored, so a reloaded
window, a resumed session and a session moved between the sidebar and the editor all show the same pill. On reopening,
the host reads the session's record from the end until it meets the last workflow skill, so a long session's
phase is found even when it lies before the part of the transcript that is shown; the result is kept in memory
for the tab. The phase rides on the tab's existing description sent to the page (one more field), not a message
of its own.

**Across vendors.** The phase belongs to a Claude stretch of the tab. A Codex stretch had no pill, not even
`no workflow` (Codex's skill
calls look different, and a Codex workflow had not been tried); since 1.1.38 it has one, its phase read from the skills
Codex opens ([note 251](251-skills.packs.md#codex)). Coming back to Claude resumes the earlier Claude
session, whose record gives its phase back; a handoff into a new Claude session starts with none.

**Not** a setting: every Claude tab shows the pill (every Codex tab too since 1.1.38), with the pack's name or
`no skill pack` until a workflow skill runs, so the footer says whether a workflow is going.

## 2. `perch.claude.defaultBackend`

`agents.claude.defaultBackend` now. What follows is as built in 0.7.41. Since 1.1.34 a new Claude tab starts on the
Claude profile last used ([note 230](230-profiles.how-a-tab-connects.md#new-tabs)), and the setting counts only until a
message has been sent on a Claude profile or Connect Claude has set one up; what an earlier build remembered still goes
before it, and nothing writes that any more.

Today a new Claude tab starts where the last Claude tab was put: once the user picks the gateway for a tab, new
tabs follow (`perch.claude.newTabsOnGateway`, kept in Perch's own stored state), until the user picks the
subscription or API / Bedrock. An installer cannot write that state, so a fresh machine always starts on the
window's backend, and the first tab has to be moved by hand.

The setting gives that remembered default its **starting value**:

| Value | Meaning |
|---|---|
| `remembered` (default) | as today |
| `gateway` | until the user has chosen a backend for a tab, new Claude tabs start on the gateway |

Once the user chooses a backend in any tab's menu, the remembered choice wins, as today; the setting is only
read while nothing is remembered. A `gateway` default with no usable gateway file behaves as a gateway tab does
today: the first message is held and the tab offers the file, the subscription, or leaving the gateway.

## 3. `perch.firstStart.openClaudeTab`

`agents.firstStart.openClaudeTab` now. A boolean, default `false`. When Perch activates and finds it `true`:

1. Write `false` to the setting first, at the scope it was read from. If that write fails (a scope Perch
   cannot write, such as a policy), do nothing more: never open a tab that would open again on every start.
2. If no Perch tab is open anywhere (in an editor or the sidebar), open a new tab in an editor group
   to the right of the active one, creating that group; Perch locks it as it locks any group holding only its
   tabs (`agents.lockGroup`). The tab is the agent that can answer *(Sean, 2026-11-24)*: a Claude tab on the Claude
   profile last used (else the first listed) when that can start now; else a Codex tab on Codex's, when that can; else
   a Claude tab with no profile, its list open on Add (since 1.1.34, [note
   230](230-profiles.how-a-tab-connects.md#new-tabs); before, the gateway, then a Claude login or key, then a Codex
   one, else a Claude tab offering the sign-in). The choice is `chooseFirstTab` (src/firstTab.js). The setting keeps
   its name.
3. Keep a group on the left: if the window has a single group once the tab is open, make an empty group to its
   left (VS Code's empty-group watermark); only if VS Code keeps no second group, open one empty, unsaved untitled
   editor and move it to a group on the left. The Perch tab has the focus at the end. Since 2026-12-29 it takes none
   beside something that was open already ([note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)).
**Write `false`; never remove the key**, or an installer that rewrites only missing keys would set it back to
`true` on its next run. Writing before opening also keeps two windows that start together from both opening a
tab, short of a near-simultaneous start.

If a Perch tab is already open (the window restored one), only step 1 runs.

Out of scope: Perch does not change the user's activity bar, Welcome page or secondary sidebar settings. An
installer that wants them sets them itself; Perch changing a user's workbench layout on its own first run is
left undecided (it would reach every Marketplace user, not only those who ran an installer).

## Flows

First start after an installer set both settings:

```
 VS Code            Perch (activate)              settings                 editor groups
    |                     |                           |                          |
    |-- activate -------->|                           |                          |
    |                     |-- read firstStart ------->|                          |
    |                     |<-- true ------------------|                          |
    |                     |-- write firstStart=false ->|                          |
    |                     | [write fails: stop, open nothing]                    |
    |                     |-- any Perch tab open (editor or sidebar)? ---------->|
    |                     | [a tab was restored: stop]                           |
    |                     |<-- none ---------------------------------------------|
    |                     |-- read defaultBackend --->| [nothing remembered]     |
    |                     |<-- gateway ---------------|                          |
    |                     |-- new Claude tab, gateway, in a group beside, lock ->|
    |                     |-- keep the left group (watermark, else untitled) --->|
    |                     | [no usable gateway file: first message held, offers]|
```

(As built in 0.7.41. Since 1.1.34 this tab doesn't read `defaultBackend`: its agent and profile are picked as step 2 of
[section 3](#3-perchfirststartopenclaudetab) says.)

The phase, live and on reopening a tab:

```
 Claude Code (SDK)        Perch host                       page (footer)
        |                     |                                  |
        |-- tool_use Skill ---|  (main thread only)              |
        |   "x:writing-plans" |-- phase_of("x:writing-plans")    |
        |-- tool_result ok ---|   = Plan once the result is ok   |
        |                     |-- tabs / phase: Plan ----------->|-- pill "Plan", card ▸ Plan
        |-- tool_use Skill ---|                                  |
        |   "x:test-driven-…" |-- phase_of → none: unchanged     |
 [tab reopened]               |-- replay the session record:     |
                              |   last workflow Skill → Plan --->|-- same pill
```

## Settled while planning (2026-11-23)

- The phase logic is one small module, `src/phase.js`: the skill-to-phase map, a user message's slash command,
  and the last workflow skill in a list of events. The host keeps the result on each Claude session in memory
  only. A past session's phase is read from its raw record, `<id>.jsonl`, across every compaction (the Agent
  SDK returns only what follows the last `compact_boundary`): main-conversation Skill calls with an ok result,
  and slash commands. The host keeps it per session id, so a switch back from Codex reads no record again. Since
  2026-12-27 it is kept past a reload too, and only what was added to the record since is read
  ([note 281](281-sessions.reading-the-end.md)).
- A bare slash command (`/brainstorming`) is recorded under its full name when Claude Code's command list (the one
  behind the `/` menu) has exactly one command named `<plugin>:<name>`; with none or several it stays bare. Claude
  Code records the resolved name itself (`<command-name>/trivialpowers:brainstorming`), so a reload agrees.
- Tool calls carry whether they came from a sub-agent (`sub`), so the live stream can ignore them as the
  replayed record already does.
- The first-start check runs after the restore grace period, so a tab VS Code brings back counts as open. When,
  after the Perch tab opens beside, the window has a single editor group, `workbench.action.newGroupLeft` makes an
  empty group on its left; only if a single group still remains is an empty untitled editor opened (not a preview)
  and moved left with `workbench.action.moveEditorToLeftGroup`. Either way the Perch tab is focused last. If the new
  tab does not show among the groups within a second, this step is skipped and said in Perch's output.
- The setting is written back at the scope that held `true` (user, workspace or folder).

- A tab's phase is read from the raw record across compactions and cached per session id; see the first item.
- The page cannot `require` modules, so its list of phases is a literal; a test compares it with `PHASES` in
  `src/phase.js`.

## Changed in 0.7.42

The pill moved from after the backend pill to the right, immediately before the session stats: it now takes the
space between the footer's groups (`margin-left: auto`), and the stats take it back when the pill is hidden on a
Codex tab. A Claude tab with no phase shows a dimmed `no workflow` pill instead of nothing; its card lists the
phases with none marked and says how to start one, or that no workflow plugin is loaded (see
[No workflow](#1-the-phase-pill)). `workflowOf` in `src/phase.js` reads the plugin and command from Claude Code's
command list; the tab carries the result as `workflow`. (1.1.38 put the skill packs there, on Codex tabs too, and took
`workflowOf` and `workflow` out: [note 251](251-skills.packs.md#card).)


## Changed in 0.7.43

In a workflow the pill's text is green (`--vscode-charts-green`, falling back to the testing pass colour), so a
glance tells a workflow session from one without; `no workflow` keeps the default colour, dimmed. Asked for by the
author after using 0.7.42.
## Build's task count (Sean, 2026-11-24)

In Build the pill counts the plan's tasks: `Build 5/9`, and the card's Build row reads `Build — 5 of 9 tasks done`.
The other phases are unchanged, and Build without a ledger is the plain `Build`.

- **Done** is the number of distinct task numbers on lines of subagent-driven-development's ledger,
  `<repo>/.superpowers/sdd/<plan>/progress.md`, that begin with `Task <N>: complete`, plain or as an item of a list, in
  bold or not (`DONE_RE` in `src/phase.js`).
- **Total** is the number of `### Task <N>:` headings in the plan the ledger's first line names
  (`# SDD ledger — plan: <path>`, relative to the ledger's repo root, or absolute).
- **Which ledger.** A tab's folder is often not where the ledger is (the session works in one repo, the plan is built in
  a worktree), so the ledgers are the ones the session's tool calls named: a path containing `/.superpowers/sdd/` and
  ending `/progress.md`, in a command, a file path or a sub-agent's prompt (`ledgerOfInput` in `src/phase.js`, a regex
  over the input's text). The tab keeps the last eight named, the newest first (`ledgers`), and counts from the first
  that can be read of those for the newest one's plan (its `.superpowers/sdd/<plan>` folder). Else the plan in the Build
  skill's args, when it has that name or no ledger was named: its ledger is at its repo's git root, under the plan's
  basename. A ledger with no first line takes its plan from the args too. Else no count.
- **Freshness.** `taskProgress` reads both files without blocking: as the phase is set, as a tool call names a ledger,
  as the main conversation's tool results come back (at most every two seconds), and as each turn ends. Any read error
  is no count. A reopened tab finds the ledgers in its record: `claudePhase` also parses the lines that name one.
- The count is in memory only, sent with the tab as `phase.progress`; never saved.

**A count that went missing (Sean, 2026-12-19).** "task 7 is being built with trivialpowers, why does it not say the
task number in the tooltip? it was showing task 6 earlier". The tab, in `~/works`, had counted from a worktree's ledger
named by its full path. Then a call named the same ledger by a path relative to the worktree, after a `cd` into it. That
path became the ledger, it was read from the tab's folder, the read failed, and the count went. Asked whether to fix it
so: "yes". Since then:

- A relative ledger in a shell command is joined to the folder the command's `cd`s took it to before it:
  `cd /git/r.wt && tail .superpowers/sdd/p/progress.md` names `/git/r.wt/.superpowers/sdd/p/progress.md`. After a
  `cd -`, a `cd` with an option (`cd -P x`), or a `cd` to a variable, a substitution (`$(…)`, quoted or not) or a
  pattern, it stays as written. A bare `cd` goes home.
- A path whose plan folder holds a pattern or a variable (`*`, `?`, `{p,q}`, `$P`) names no ledger.
- Only an input that holds `.superpowers/sdd/` is searched: on a 100 KB unbroken run (base64, say) the search took
  seconds of the extension host's time.
- A ledger that cannot be read never replaces one of the same plan that can: the newest named is tried first, then the
  same plan's named before it, then the one at the git root of the plan in the args. A newer ledger of another plan that
  cannot be read gives no count, never the old plan's.
- The hint is `ledgers`, where it was `ledger`; `phaseFromEvents` gives it from a record too.
- The count is still the tasks done (`6 of 9`), not the task under way.

**A count that stayed at 0 (Sean, 2026-12-28).** "works5 is building task 7. however on trivialpowers pin, it says build
0/15". Six of its plan's 14 tasks were done, and the pill said `Build 0/14`. The session had written them as items of a
list, `- Task 1: complete (…)`, and only a line that began with `Task` counted. The skill itself shows the line as an
item of a list, and most sessions on Sean's computer have written it both ways, one in bold too. Since then *(my call)*:

- An item of a list counts too, at any depth, in bold or not: `- Task 1: complete`, `- **Task 1: complete** (…)`.
  A plain line counts only from the line's start, since an indented one goes on from the line before.
- `- Task 1: DONE` still doesn't count: it is what the task's agent reported, before its review. Nor does a box to tick,
  `- [ ] Task 1: …`.

Built on `task-count-list`, 2026-12-28, merged locally into main in `a414bbc1` and included in 1.1.61.

## Built

Branch `feat/phase-pill`, [PR #1](https://github.com/seanahn/perch/pull/1), released in 0.7.41 (not yet published). The plan was deleted after commit
`109ca51`. The README lists the two settings and links here: [README](../../parts/agents/README.md).

## Checked live

In a fresh VS Code profile, with both settings set:

- First start opened one Claude tab on the right and kept the left group; in that profile the left group held
  another extension's welcome page, so neither the empty group nor the untitled fallback was exercised there.
  The setting read `false` afterwards.
- The backend pill read the gateway, with the gateway's default model.
- `/brainstorming` showed Design between the backend pill and the usage button (0.7.41; since 0.7.42 the pill
  sits before the session stats); the card showed the skill and resolved the plugin name in its header.

## Verification

As of 0.7.48. Since 1.1.38 a tab with no phase shows its pack's name or `no skill pack`, and a Codex tab has the pill
([note 251](251-skills.packs.md#card)); since 1.1.34 a new tab starts on the profile last used
([section 2](#2-perchclaudedefaultbackend)).

- A Claude tab whose agent invokes `…:brainstorming`, then `…:writing-plans`, then
  `…:test-driven-development` shows Design, then Plan, then still Plan; the card highlights Plan.
- The pill sits on the right, immediately before the session stats; the two stay together at the right edge.
- A window reload shows the same pill on the reopened tab; a tab with no workflow skill shows a dimmed
  `no workflow`, whose card marks no phase and reads `Not in a <plugin> workflow. Start one with /brainstorming.`
  (or `/<plugin>:brainstorming` when several plugins offer it), or `No workflow plugin is loaded.` when none does.
- A Codex tab shows no pill.
- With `agents.claude.defaultBackend` = `gateway` and nothing remembered, **+** opens a gateway tab; after the
  user puts a tab on the subscription, **+** opens a subscription tab.
- With `agents.firstStart.openClaudeTab` = `true` and no tabs, one Claude tab opens on the right and the setting
  reads `false` afterwards (present, not removed); with a tab restored, no tab opens and the setting still
  becomes `false`.
