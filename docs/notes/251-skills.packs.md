# 251 — Agentic Development Skill Pack: choosing one, for each chat

Designed 2026-12-06, built on `works2` and merged locally into main in `eea680d` (2026-12-06), included in 1.1.38.
No PR;
the last commit with its plan is `4f0f60e6` (`git show 4f0f60e6:docs/superpowers/plans/2026-12-06-skill-packs.md`). It
is described below as built; where the build settled something the design left open it says so, and *(My call)* marks
what was the builder's. [pstack's model sheet](#models) was added afterwards, on `works7`. [tstack](#tstack), a
fifth pack, was designed and built afterwards too, on `works7` (2026-12-07), merged locally into main in `4ccbf3d` and
included in 1.1.38; the last commit with its plan is `7143ef33`
(`git show 7143ef33:docs/superpowers/plans/2026-12-07-tstack.md`). A chat's pack [kept by its session](#kept), past
its tab, was added on `works3` (2026-12-11), merged locally into main in `cb36577d` and included in 1.1.40. The
installer's read of Codex's plugin list one marketplace at a time, and the log a warning names kept ([What was
tried](#tried), 12), were added on `skill-packs-hang` (2026-12-12) from local `main` at `ca5fc66`, merged locally into
main in `58eeb0e0` and included in 1.1.42. [What each pack is](#about), said on the card and in Get started, was added
on `pack-lines` (2026-12-26), merged locally into main in `602fa1e2` and included in 1.1.59.

A user picks which **skill pack** a chat works with: tstack, pstack, Superpowers, Trivialpowers, or none (five
choices, four packs and None). The first default is picked in the walkthrough; each chat keeps its own; a new chat
starts with the pack the user picked last, else the one the company file names, else Trivialpowers. Claude and Codex
tabs both have it. It takes over the workflow switch of [note 520](520-repo-tab.panel.md#switch) (its stage 4, now
replaced by this note) and drops 520's choice per checkout. Where it sits in the Agents part:
[the README](../../parts/agents/README.md#skill-packs).

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [What it stands on](#today) | The code and the plugins as they were before the build |
| [The packs](#packs) | Which plugin is which, for Claude Code and for Codex |
| [Installing](#install) | All installed by default; a missing one, dimmed, with Install |
| [The walkthrough](#walkthrough) | The first default |
| [A chat's pack](#chat) | Kept with the chat, and by its session past its tab; a new chat takes the user's pick, else the company file's, else Trivialpowers |
| [The pill and its card](#card) | |
| [What each pack is](#about) | A line on each, against the others: on the card for the row pointed at, and in Get started |
| [A switch in a chat](#switch) | From the next message, and the agent told |
| [Codex](#codex) | |
| [pstack's model sheet](#models) | Every pstack role on the chat's own model, where a Claude folder has no sheet |
| [tstack](#tstack) | pstack with no spec and no test written first; a company's default pack. Built on `works7`, merged locally into main in `4ccbf3d`, included in 1.1.38 |
| [What was tried](#tried) | Throwaway runs against Claude Code and Codex, and what they showed |
| [Which part does what](#parts) | As built |
| [The flows](#flows) | Three diagrams |
| [The builder's calls](#calls) | Every decision here that is not Sean's |
| [Left to the builder](#builder) | |
| [Still open](#open) | |
| [How it was checked](#checked) | |

<a id="asked"></a>

## Asked

- 2026-12-06: "now trivialpowers, can we allow user to choose between trivialpowers, superpowers and pstack, during
  walkthrough and per session, maybe the workflow pill can have more rows after the current list on its tooltip where
  you can choose one. and allow not using at all. the title of the tooltip will read "Agentic Development Skill Pack"
  and the same during walk through"
- On pstack: "potato stack from cursor, if the plugin works only for cursor, use open-pstack".
- "we can have all packs installed by default, right? during walkthrough, you just choose your initial default. per
  session(or per transcript) you remember what the user was using. for a new session(transcript), default to what
  user chose to use last time"
- Agreed to the playback: the card lists the four choices under the phases; a change is for that chat from its next
  message and becomes the default for new chats; it replaces note 520's choice per checkout.
- Codex tabs: "codex as well".
- A pack that is not installed: "the card shows it dimmed with an Install button".
- On pstack for people who write no specs and no TDD: "so [the] team who never writes specs or TDD can just use
  pstack?", then "but in the team, many of them just uses claude". Offered: wherever pstack is installed for them,
  write a model sheet that keeps every pstack role on Claude, unless they already have one. Answer: "do as you
  suggest" ([pstack's model sheet](#models)).
- 2026-12-06, before that: "i wanted to add tstack - which is pstack without TDD and spec files. then, do we even
  need a fork for this?" Answered: no fork; pstack's own plugin, its `tdd` skill denied, and a few rules of its own.
  Advised then against a fifth row, unless he would switch between the two.
- 2026-12-07: "so at [the company], many engineers won't be able to direct pstack not to write spec or not to do tdd.
  i know it would be a few prompts, but, can we do that with another variant of pstack choice during walk through".
  What those engineers do about tests when they fix a bug: "they create their own new integration test". The
  playback (no test first; a test after a fix, the repository's way; plans in the chat; a feature as pstack has it):
  "looks good".
- Two mockups, tstack in a row of its own (A) or a choice inside pstack's row (B): "A, and, for both walkthrough and
  the chat's pill, order in tstack, pstack, superpowers then trivalpowers, from least SDLC coforming to best". The
  mockup in that order, with None last, the list opening on the pack new chats get now, and one Install for both
  rows: "looks good".
- Whether tstack is picked for [the company's] engineers before they pick: "tstack picked by default". The playback of
  a company's default, the rules, and that the rules only override pstack's own words: "looks good"
  ([tstack](#tstack)).
- Engineers get the release from the Marketplace before their company file names tstack, and the Get started page
  offers the step meanwhile. Whether a pick made before the company file names tstack gives way to tstack when the file
  arrives (recommended): "yes".
- 2026-12-11: "it seems after restarting, each tab loses the agentic development skill pack that it was using, such
  as tstack or trivialpowers? can we make them sticky?" ([Kept by its session](#kept)).
- 2026-12-26, on the card: "can we show short description comparing to other skill packs on hovering over? let's draft
  descriptions first". Shown five drafts and a sketch, with the words in a fixed place under the rows, he gave
  Trivialpowers' its own: "The fullest. Superpowers, but the design has diagrams and is kept up to date during the build
  and indexed." To the five, on the card and in Get started's step: "yes" ([What each pack is](#about)).

<a id="why"></a>

## What it is for

A skill pack shapes how an agent works: Trivialpowers and Superpowers walk it through design, plan, build and finish;
pstack routes a request to a playbook, and tstack does the same with no spec and no test written first. Before this, a
pack was on or off for every chat, as Claude Code is set up, and turning one off meant a settings file or a command
line. The user wants to try packs side by side, keep each chat on the one it was started with, and have no pack at all
where it gets in the way.

<a id="goals"></a>

## Goals, and what it is not

Goals:

- Pick a chat's pack from its pill, in two clicks, Claude or Codex.
- A new chat starts with the pack picked last, else the company file's, else Trivialpowers, with nothing to set.
- The first default is picked once, in the walkthrough.
- A chat reopened or a window reloaded has the pack it had.
- What the pill shows is what the chat's process loaded, not what was asked for.

Not part of it:

- Packs other than the four. *(My call: no list a company or user can add to, yet.)*
- A choice per repo or per folder (note 520's per-checkout setting is dropped).
- Changing Claude Code's or Codex's own settings files from Agentic Works. Only the installer does, once, leaving
  Trivialpowers on ([Installing](#install)).
- Installing packs without the user asking, beyond what the installer does.
- Packs for what is not a chat: the topic and catalog runs are handed no pack settings, so they load the user's own
  plugins as before. *(My call.)*
- Mapping pstack's playbooks onto Design, Plan, Build and Finish.

A failure even if it works: a chat whose agent believes it has a pack it does not have, or the reverse ([note
520, What was tried](520-repo-tab.panel.md#tried), 5); a switch that loses a message or the conversation; a new chat
that silently starts with no pack because the chosen one is missing.

<a id="today"></a>

## What it stands on

As it was before the build:

- **The pill** (`parts/agents/src/webview.js`, `#m-phase` and `#m-phasecard`): a Claude tab's footer shows the phase
  (`parts/agents/src/phase.js`, from the workflow skills called); on hover, a card headed "Workflow phase ·
  trivialpowers" lists Design, Plan, Build and Finish with the current one marked. The card cannot be used with the
  pointer or keyboard: it closes when the pointer leaves the pill. Codex tabs have no pill.
- **Settings handed to one Claude Code process turn a plugin on or off for that chat only**, a restart on the same
  chat takes the new setting, and the agent has to be told: tried for note 520 ([What was tried](520-repo-tab.panel.md#tried)).
  The start-up hook of a pack switched on mid-chat does not run on a resumed chat.
- **Plugins installed here**: only `trivialpowers@trivialpowers-dev` for Claude Code. Codex has a plugin system of its
  own (`.codex-plugin/plugin.json`, a cache in `~/.codex/plugins`); Trivialpowers ships one, which still names itself
  `superpowers`.
- **pstack** is a Cursor plugin ([Cursor's page](https://cursor.com/de/lp-team/lauren)). **open-pstack**
  (`ericlitman/open-pstack`) ports it to Claude Code and Codex: `/plugin marketplace add ericlitman/open-pstack`,
  `/plugin install pstack@open-pstack`. Its entry skill is `pstack:poteto-mode` ([What was tried](#tried), 6).
- **Profiles**: Agentic Works runs Claude tabs on profiles. A profile Agentic Works makes has a configuration folder of
  its own, but links its `settings.json` and `plugins/` to `~/.claude`'s (`profileFolder.prepareFolder`), so it shares
  Claude Code's plugins, and which are on, with `~/.claude` and with every profile made the same way. A plugin installed
  in one of them is in all of them; only a folder the user brought, not linked, has plugins of its own. *(Corrected after
  the build's final review: this said a plugin installed in one profile is not in another.)*
- **The walkthrough** "Get started with Agentic Works" (root `package.json`, `walkthroughs`) had nine steps, from
  Sign in to GitHub to Choose your parts; with this step it had ten. The **Get started page** (`src/getStarted.js`),
  the first-start onboarding, mirrors it and carries the step too, after "Talk to Claude or Codex" (after Connect
  Claude since 2026-12-18, when that step went: note 101, *No talk step*; with a company file, after Sign in to GitHub
  since 1.1.50: [note 821](821-company.two-claude-profiles.md)), with **Choose a skill pack** (since 1.1.53 the packs
  themselves and **Use This Pack**: [The walkthrough](#walkthrough)) and **Not Now** (which leaves the default as it
  is, the company file's pack, else Trivialpowers, and ticks the step, on the page and in the
  walkthrough, whose step is done by `perch.skillPackChosen`). *(My call.)* The Agents part sets
  `perch.skillPackChosen` on any pick of the default pack, in the step's list or on a chat's card, and as a window
  starts where a pick is stored (`sayPackChosen` in `extension.js`; Sean, 2026-12-12: a pack picked on a card had left
  the step undone, and Get started opening at each start; note 101, *Talk stays done*).
- **The installer** ([note 810](810-install.installer.md)) installed VS Code, Agentic Works, `gh`, Claude Code and
  Codex, and no plugin; it now installs the three packs' plugins ([Installing](#install)).

<a id="packs"></a>

## The packs

| Shown as | Claude Code plugin | Codex plugin | Entry skill the agent is told to open |
| --- | --- | --- | --- |
| tstack | `pstack@open-pstack`, the same plugin as pstack ([tstack](#tstack)) | open-pstack's Codex plugin, the same | `pstack:poteto-mode` |
| pstack | `pstack@open-pstack` | open-pstack's Codex plugin | `pstack:poteto-mode` |
| Superpowers | `superpowers`, Claude Code's official marketplace | Superpowers' Codex plugin | `superpowers:using-superpowers` |
| Trivialpowers | `trivialpowers`, Sean's marketplace | Trivialpowers' `.codex-plugin`, renamed `trivialpowers` | `trivialpowers:using-superpowers`; on Codex, until the rename, `superpowers:using-superpowers` |
| None | all three off | all three off | none |

- **Which installed plugin is which:** by its name, the part before `@`, as in note 520. Any marketplace counts.
  One exception, on Codex only, until Trivialpowers' Codex plugin is renamed: `superpowers@superpowers-dev` (marketplace
  `superpowers-dev` or `trivialpowers-dev`) counts as Trivialpowers, and the marketplace is checked before the name.
  On Claude Code a plugin is its name, whatever its marketplace (`packOfPlugin(id, kind)`). *(My call.)* A Codex chat
  is told to open the entry skill as Codex names it (`PACKS[].codex.entry`).
- **Choosing one turns that pack on and the other two off**, for the chat's process alone. Other plugins are not
  touched.
- **Trivialpowers' Codex plugin is renamed `trivialpowers`** in the Trivialpowers repo, before Codex tabs can tell it
  from Superpowers. That change is outside this repo and is not done ([Still open](#open)).
- **Superpowers has no Codex plugin id yet** (its marketplace name is not known). `skillPacks.js` has `null` for it, so
  on Codex it is "not for Codex" and the installer skips it with a line. *(My call.)*
- **On Codex a loaded `superpowers:` skill is ambiguous** (it may be Trivialpowers' plugin), so Codex's pill shows the
  pack handed over, not one read from the skills.

<a id="install"></a>

## Installing

- **The installer installs all three, for Claude Code and for Codex** *(Sean: "all packs installed by default")*,
  into the machine's own configuration.
- **Only Trivialpowers stays on in Claude Code's and Codex's own settings** *(Sean, 2026-12-06: "yes")*. Installing a
  plugin turns it on there, so the installer turns Superpowers and pstack off again. `claude` or `codex` in a terminal
  then has Trivialpowers alone; Trivialpowers and Superpowers on together would both start `using-superpowers`.
  *(Built: the installer's `skillpacks` step, after Claude Code's and git's, as packs are fetched with git; note 810.
  Claude Code: marketplace added if missing, plugin installed if missing, `plugin disable` for the two, `plugin enable`
  for Trivialpowers if it is listed off.
  Codex, from the PATH or the ChatGPT extension's own: Trivialpowers' and pstack's plugins, what is installed read from
  each one's marketplace alone, never from Codex's whole list, which can download for a minute and more before it
  answers ([What was tried](#tried), 12); Superpowers is skipped with a line until it has a Codex id. A failure is a
  warning, the log it names is kept, and the install goes on.)*
  A re-run of the installer turns Superpowers and pstack off again in their own settings, even if the user turned them
  on *(my call)*.
- **Inside Agentic Works every chat is handed its pack**, always, whatever the agent's own settings say *(Sean)*:
  the chat's own, else the user's default, else Trivialpowers until a default is picked.
- **A profile Agentic Works makes gets no installs of its own** *(My call)*: it shares Claude Code's plugins with
  `~/.claude` through its links ([What it stands on](#today)), and the installer covers `~/.claude`. Nothing is installed
  automatically from Agentic Works; a profile whose folder has plugins of its own gets them from Install.
- **Whatever Agentic Works installs leaves only Trivialpowers on where it was installed** *(My call)*, as the
  installer does for the machine: after installing Superpowers or pstack, Claude Code's `plugin disable <id>` is run
  with the same environment; Codex 0.159.0 has no disable command, so `enabled = false` is written in that plugin's
  table in `$CODEX_HOME/config.toml`, touching nothing else (a table of another spelling, with a multi-line value, or
  with `enabled` as a quoted key, is left alone). A chat is handed its pack either way. An install changes every
  profile of its program that shares the configuration (Codex has one home for all its profiles; a Claude profile made
  here shares `~/.claude`'s plugins), so installs for one program go one at a time, whatever the profile. An install
  is run for the profile's own vendor and folder: an unknown profile id, or one of the other vendor, is refused with a
  reason, never run against the user's own `~/.claude` or `~/.codex`. *(My calls.)*
- **A pack that is not installed** for the tab's agent and profile is listed dimmed, with "not installed" and an
  **Install** button, on the card and in the walkthrough *(Sean)*. It cannot be chosen until it is installed.
- **Install** (`installPackFor(kind, profile, packId)` in `extension.js`, with no tab, so the walkthrough uses it too;
  `installPack(sid, packId)` wraps it for a card) runs the agent's own commands with the tab's program and profile: for
  Claude Code, adding the marketplace if it is missing and installing the plugin, with the profile's settings as well as
  its environment ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9); for Codex, its
  equivalent. While it runs the row says "installing…"; when it ends the row can be chosen; a failure says so in the
  row, with the last line of the output, and the full output in the Agents part's output channel (*Perch*). Installing
  chooses nothing, with one exception: a chat working without a pack only because its own was missing takes it up, as a
  pick would ([A switch in a chat](#switch)), on any profile of that program where the list read again has it now; a
  busy one after its turn, unless a pick made while the Install ran is waiting, which counts. *(My calls.)*
- **What is installed** is read from the program (its plugin list), for each program and profile, kept for the
  window, and read again when a card opens (unless it was read under 30 seconds ago and no Install has ended since:
  the card opens on every hover) and after an Install; after an Install every list of that program kept is
  read again, not only the profile's it ran on. The first ask reads it in the background, so the first chat
  in a window starts with its pack; when a read lands, the idle chats of that program and profile look at their pack
  again, and one whose pack is missing says so then, once, as below. *(My call.)* A list that fails or takes over 10
  seconds leaves the rows without "not installed", and a chat is still handed its pack; the pill shows what loaded.
  *(My calls.)*
- **A chosen pack removed afterwards**: a chat that had it starts without a pack and says so in a line, "Superpowers
  is not installed for this profile. This chat works without a skill pack."; its card shows Superpowers dimmed with
  **Install**.

<a id="walkthrough"></a>

## The walkthrough

```
 Agentic Development Skill Pack
 How an agent goes about a task: a playbook picked for each request, without or
 with a spec and a test first; or design first, then plan, build and finish; or
 none. Pick the one new chats start with; each chat's pill changes it for that chat.

 Click Choose a skill pack and pick one. A pack that isn't installed yet says so in
 the list, and picking it installs it. Until you pick, new chats get Trivialpowers,
 or the pack your company chose.

 [ Choose a skill pack ]
```

- **A step after "Talk to Claude or Codex"** (after Connect Claude since that step went, 2026-12-18; with a company
  file, after Sign in to GitHub since 1.1.50), titled "Agentic Development Skill Pack" *(Sean: the same title)*.
- **Its button opens a list** of the five choices, each with a line on what it does, and "not installed — Install" on a
  missing one. Picking one sets the user's default for new chats, and the step is done. *(My call: a list rather
  than links in the step's text, which is fixed and cannot say what is installed.)*
- **Before any choice**, chats get Trivialpowers *(Sean)*, or the pack a company file names. Skipping the step leaves
  it so, and so does a company file that leaves the step out of Get started (`stepsOff`, since 1.1.51:
  [note 822](822-company.publishing-the-file.md#as-built)). The list opens on the pack new chats get now
  ([tstack](#tstack-does)). tstack's row reads "pstack, with no spec and no test written first."; the rows above keep
  their words, Superpowers' line being the one that changed.
- **The words on the list's rows** *(My call)*: tstack "pstack, with no spec and no test written first."; pstack "A
  playbook picked for each request."; Superpowers "The same path as Trivialpowers, from Claude Code's official
  marketplace."; Trivialpowers "Design first, then plan, build and finish."; None "No skill pack: the agent works on its
  own." A missing pack shows "not installed — Install" in place of the line, which moves below it. The list is for the
  profile a new Claude tab would get; an Install that fails says why in a warning and the list comes again; a pick
  changes the default only, never an open chat. While an Install runs a notification says "Installing <Pack>…". *(My
  call.)* Since 2026-12-26 these words are the list's alone, which has one row for a line and cuts a longer one.
- **On the Get started page, the packs are in the step** *(included in 1.1.53)*. Sean,
  2026-12-21: "during walkthrough, choosing the development skill pack, show the options in place". The step lists
  the five as choices, each with its line and "Not installed" on a missing one, the pack new chats get now chosen.
  **Use This Pack** (**Install and Use** on a missing one) sets the default, and the step is done; Not Now as before.
  While it installs, the step says "Installing <Pack>…" with only Not Now to press; a failed install says "<Pack> could
  not be installed: <why>" and keeps that pack chosen, to try again. The list is the Agents part's, through
  `perch.skillPacks.request` (`{type: 'list'}`, `{type: 'pick', id}`), asked as the step first opens; the Agents part
  not answering is said in the step. VS Code's own walkthrough keeps its button and the list above. *(My calls: a
  choice and a button rather than a pick on click, so that a pack that installs is chosen on purpose; the same lines
  as the list, until 2026-12-26: [the card's](#about) since.)*

<a id="chat"></a>

## A chat's pack

- **Each chat keeps its pack** with the tab: a reloaded window, a restart of the extensions, a reopened tab and a move
  between sidebar and editor keep it. It is kept by the chat's session too, past its tab: a chat opened again after
  its tab closed (from Sessions, by its session id, or forked from the Sessions list) starts with the pack it was last
  on ([Kept by its session](#kept)); with no record, with the default. *(Sean: "per session(or per transcript) you
  remember what the user was using")*
- **A tab that moves between Claude and Codex, or to another profile,** keeps its pack. Where the pack is not
  installed for the new agent or profile, the chat works without one, says so in a line, and its card offers
  **Install**; the default does not change; the agent is told as for a switch. *(My call.)* The line is the default's
  below; for a pack that is not the default it leaves "your default and" out ("Superpowers is not installed for Codex.
  This chat works without a skill pack."). The chat keeps its pack as chosen, and runs without it while it is missing.
- **A new chat starts with the pack picked last** *(Sean)*, else the company file's, else Trivialpowers
  ([tstack](#tstack)): the one last picked anywhere, in the walkthrough or on any
  chat's card. One default for Claude and Codex tabs, kept by Agentic Works on this machine. *(My call: one, since the
  user picks a way of working, not a plugin per agent.)*
- **A default not installed for the new tab** (another profile, or Codex without it): the chat starts without a pack,
  says so in a line ("pstack is your default and is not installed for Codex. This chat works without a skill pack."),
  and the card offers **Install**. The default stays as it was.
- **`/clear`** keeps the chat's pack.
- **Every installed pack's skills are in the sidebar's Skills tab** (2026-12-26), for Claude, Codex or both, whichever
  pack the chat in front is on and whatever `settings.json` and `config.toml` say
  ([note 101](101-agentic-works.md), *Codex's skills too*).

<a id="kept"></a>

### Kept by its session (2026-12-11)

Asked 2026-12-11 ("can we make them sticky?"). What had happened, from Sean's window's saved state, its logs and the
chats' transcripts:

- **The restart into the first build that keeps packs** (a local build of main, numbered 1.1.37, 2026-12-10 10:15
  PST). Tabs saved by the build before had no pack on record, so each took the default, tstack then, as this note says
  for a tab from before packs. Their processes had been running Trivialpowers, which `~/.claude` turned on for every
  chat. That happened once for each tab; six of them were switched back to Trivialpowers the next morning.
- **A chat opened again after its tab closed** took the default: the pack was kept only in the tab's own record, which
  goes when the tab closes. works6's chat, on Trivialpowers until 2026-12-07, came back on tstack when it was reopened
  from Sessions on 2026-12-11.
- **A restart itself keeps a tab's pack.** After the extensions restarted (2026-12-11 15:28 PST, 1.1.39), every tab's
  record was unchanged, and a chat's new process was handed its pack.

What is built:

- **Each open chat's pack is recorded by its session** (`<kind>:<session id>`), with what its conversation was last
  told of, whenever the tabs are saved and as a tab closes (`recordPacks`); a pick waiting for the turn to end counts.
  A tab restored from a build before the record has one by the time it closes. The record stays when the tab closes.
  It is kept in the window's workspace state (`perch.packBySession.v1`), and the 500 last changed are kept. *(My
  call: the window's state, since Sessions lists this folder's chats; 500, under 50 KB.)*
- **A tab opened on a session** with no pack given starts with the recorded pack (`packRecord`, in `addSession`): one
  reopened from Sessions, and one opened by its session id (`showSession`: a PR's chat, and an item's). Its
  conversation is as last told: a switch it had not been told of yet is told with its next message.
- **A fork from the Sessions list** takes the pack of the tab open on the original, else the original's record, as ⑂
  on an answer takes its tab's ([note 221](221-tab.new-fork-and-copy.md)).
  *(My call.)*
- **No record** (a chat last used before this build, or in another window): the default, told nothing (call 9).

Built on works3, merged locally into main in `cb36577d` and included in 1.1.40.

<a id="card"></a>

## The pill and its card

```
 AGENTIC DEVELOPMENT SKILL PACK
 ▸ Design      brainstorming
   Plan
   Build
   Finish
 ─────────────────────────────────
 ( ) tstack
 ( ) pstack
 ( ) Superpowers   not installed  [Install]     ◄ the pointer
 (•) Trivialpowers
 ( ) None
 ─────────────────────────────────
 Design, plan, build, finish. Unlike pstack, it waits for your OK on the design and the plan, and every change
 starts with a test.
 ─────────────────────────────────
 A change is for this chat, from its next message, and new chats start with it.
```

- **The card's title is "Agentic Development Skill Pack"** *(Sean)*, replacing "Workflow phase · trivialpowers".
- **The five choices are rows after the phases** *(Sean)*, the chat's own marked.
- **The phases** are shown for Trivialpowers and Superpowers. For pstack and tstack the card shows instead the last pstack
  skill the chat called, and for None nothing above the line. *(My call: pstack's playbooks are not phases.)*
- **What the pill reads:**

  | The chat's process has | The pill |
  | --- | --- |
  | Trivialpowers or Superpowers, in a phase | the phase, as today: `Design`, `Build 5/9` |
  | Trivialpowers or Superpowers, no phase | the pack's name, dimmed: `trivialpowers` |
  | pstack | `pstack`, dimmed, or its last skill while a turn uses it |
  | tstack | the pstack skill a turn is using, as for pstack, else `tstack`, dimmed |
  | no pack | `no skill pack`, dimmed |
  | more than one pack (an organization's setting won) | the phase as today, or the names: `trivialpowers + pstack` |

- **The card stays open** while the pointer is on it, closes on Escape or a click outside, and is reachable from the
  keyboard (the pill takes focus; arrow keys move between the choices; Enter picks). The card before it did none of it.
- **The pill and the card show what the process loaded**, read from it (its commands and skills at start). When that
  is not what was chosen (a setting an organization manages is stronger), the chat says so in a line and the card
  marks what is loaded. *(Built, the words my call: once for each Claude process, against the pack it was handed, "This
  chat's process loaded Trivialpowers and pstack, though Trivialpowers was chosen for it; a setting stronger than the
  chat's, such as one an organization manages, may have decided. The pill shows what loaded.", "no skill pack" for none
  on either side. Not on Codex, whose loaded skills cannot tell Trivialpowers from Superpowers.)*
- **The card's words beside a row**, where the above leaves them open *(My call)*: "loaded" on each pack the process
  loaded when that is not what was chosen; "not confirmed yet" on the chosen pack until the process has said what it
  loaded (the pill then has a dashed border); a pick waiting for a busy chat is the marked row, with "after the current
  work"; for pstack, above the line, "Last skill: poteto-mode", or "No pstack skill called in this chat yet.". Several
  apply at once joined by " · ".
- **How the card is used** *(My call)*: it opens on hover, focus or a click on the pill, and stays while the pointer is on
  the pill or the card, a quarter of a second bridging the gap between them; a press on the card leaves the focus on the
  pill. From the pill, arrow keys move between the five rows (stopping at the ends), and Enter picks the row, or installs
  it where it is missing. Each opening has the plugin list read again (a read already running is the answer), unless
  it was read under 30 seconds ago with no Install ended since.
- **No more "Not in a trivialpowers workflow. Start one with /brainstorming."** under the phases *(My call)*: the card
  this note draws has no such line, and the host no longer sends the workflow a Claude tab could start.

<a id="about"></a>

### What each pack is

The card says what a pack is, against the others, as you point at its row *(Sean, 2026-12-26: [Asked](#asked))*. The
words were agreed in the chat before the build, and go from the lightest pack to the fullest, as the rows do:

| Row | What it says |
| --- | --- |
| tstack | The lightest. A playbook for each request, as in pstack, but no spec or plan files, and the test comes after the fix. |
| pstack | A playbook for each request, and no waiting for your OK. Unlike tstack, a bug fix starts with a failing test where that's quick. |
| Superpowers | Design, plan, build, finish. Unlike pstack, it waits for your OK on the design and the plan, and every change starts with a test. |
| Trivialpowers | The fullest. Superpowers, but the design has diagrams and is kept up to date during the build and indexed. *(Sean's words)* |
| None | No pack. The agent works its own way, with just your own skills and rules. |

- **They rest on the packs' own files**, read that day: pstack's playbooks and its "Never Block on the Human" (it goes
  ahead, and asks only before what can't be undone), [tstack's rules](#tstack-rules), Superpowers' README, and
  Trivialpowers' README and skills. "Indexed" holds where a repository keeps numbered notes; elsewhere Trivialpowers
  puts a design in `docs/superpowers/specs/`, with no index. Sean was told; the exception is too long for a hover.
- **One place for the words**: `ABOUT` in `skillPacks.js`, for the card and for Get started's step.
- **Whose words show**: those of the row the pointer is on, else of the one the arrow keys are on, else of the chat's
  own pack, the marked row *(shown to Sean)*. Of the pointer and the arrow keys, the last one used counts: a pointer
  that rests on a row doesn't take over from the keys *(my call)*. A row that can't be picked has its words too.
- **No row moves as the pointer does**: the words have a place of their own under the rows, and all five are in it with
  one seen, so it is as high as the longest at any width. The card stands on the pill, so a place that grew would move
  the rows under the pointer.
- **A screen reader** has a row's words with the row (`aria-describedby`).
- **Where the card opens** *(my calls; the words made it 70 px higher)*: in a view too short for it, under some 370 px,
  it scrolls, and opens at its end, with the packs and their words; its top used to be cut off. It is as wide as the
  view allows: in a view made narrower since the last time, it used to get only the room right of its old place.
- **With a finger** there is no pointing: a tap on a row picks it, and the words are then that pack's. Get started
  shows all five at once.

Built on branch `pack-lines`, from local main at `3c4dfc70`, merged locally into main in `602fa1e2` and included
in 1.1.59.

<a id="switch"></a>

## A switch in a chat

Taken from [note 520](520-repo-tab.panel.md#switch), with "workflow" now "skill pack":

- **From the chat's next message.** An idle chat restarts its process on the same chat with the new setting at once,
  with no message sent, so the pill and card are right before the user writes again. That process has the checks a
  message's new process has (`claudeStartHeld`): a profile being removed, or one that cannot start a process now, starts
  none, and the next message says why; a sign-in's folder of its own is made ready first. *(My call.)* A busy chat switches when it is
  next idle, after the messages already queued. Picked again before the switch, the last pick counts; picked back to
  what the chat has, nothing happens.
- **Lines in the chat:** "pstack is on for this chat from the next message.", "No skill pack for this chat from the
  next message.", and in a busy chat first "This chat takes it up after the current work."
- **It becomes the default for new chats** at once *(Sean)*.
- **The agent is told**, with the first message the new process answers, in words never shown as the user's and not
  read back as theirs: off, that the pack was switched off and its earlier instructions no longer hold; on, to open
  the pack's entry skill first ([The packs](#packs)); from one to another, both. Told only when the process now has
  a different pack from the one the agent was last told about, kept with the tab until a turn carrying it ends. "The
  process's pack" is the chat's pack if it is installed or the list is not known, else none *(My call)*. A
  chat with nothing said yet, or after `/clear`, is told nothing. A slash command still runs. *(Built: a
  `<skill_pack>` block after everything a message sends, its text, files and IDE context, for Claude and Codex alike; a
  Codex message queued behind a turn is told as its own turn starts. What the agent was last told moves on only when
  the turn carrying it answers: a failed turn tells again, and so does the message after one that was taken back. One of
  Claude Code's own commands, which would take the block as its argument, goes without it, and the next message carries
  it.)*
- **Background work** does not hold a switch up; a restart that ends it says so in the chat's line: "The work this chat
  left running in the background was ended by the switch."
- **A message sent while the restart runs** waits for it, then goes to the new process. *(My call.)* A pick made while
  the chat works is kept with the tab; a window gone meanwhile leaves it the chat's pack, its process having gone too.
- **A restart that fails** (the new process does not start, or cannot resume the chat): the conversation is
  untouched, the chat says "The skill pack could not be switched: <reason>. The next message starts this chat with
  pstack.", and the next message starts it with the chosen pack, as a stopped tab starts today. *(My call.)* The line
  stands in for the process's own error. Codex starts no process until a turn, so its next turn is its start. A
  process that has reported its command list is up: an error after that is its own, shown as it is. *(My call.)*
- **No command list before the first message** (note 520 left this untried for a restarted chat): the pill shows the
  chosen pack, marked as not yet confirmed, until the process reports what it loaded. *(My call.)*

<a id="codex"></a>

## Codex

- **Codex tabs get the pill and the card** *(Sean: "codex as well")*, in the same place in the footer.
- **A pack is turned on or off for one Codex chat** through settings handed to that chat's Codex process, as for
  Claude Code. Agentic Works starts a Codex process for each turn, so a switch needs no restart: it takes effect with
  the next turn. Checked for what a process loads, not for a turn ([What was tried](#tried), 9). If Codex cannot do it per
  process, the Codex card says so and offers no choice; nothing is written to `~/.codex/config.toml` beyond what
  the installer does.
- **What the Codex pill shows** is the pack handed to the chat, since a Codex process reports no list of what it
  loaded *(my call; it breaks "what the process loaded" for Codex only, and the card says "as handed to Codex")*.
- **The phases** come from the same skill names; how they are read from a Codex turn (Codex opens a skill's
  `SKILL.md` itself) is the builder's. *(Built: a read (`cat`, `head`, `tail`, `less`, `more`, `bat`, `nl`, `sed -n`,
  inside Codex's `bash -lc` too) of the main conversation that comes back without error opens the skill whose `SKILL.md`
  it names: `<plugin>:<name>` from `plugins/cache/<marketplace>/<plugin>/<version>/skills/<name>/`, the bare name from
  Codex's own `~/.codex/skills`, `~/.agents/skills` or `$CODEX_HOME/skills`. A repository's own `skills/`, and a command
  that edits, greps or diffs a skill, open none. The phase is kept for the window only, and Build has no task count on
  Codex.)*
- **A pack with no Codex plugin** (today Superpowers, until its id is known) is listed dimmed on a Codex tab's card, "not for
  Codex", with no Install. A Codex chat whose default it is works without a pack and says so once. *(My call.)*
- **Install for Codex** runs Codex's own commands, with the tab's program and profile: `codex plugin marketplace add
  <repo>` if the marketplace is missing, then `codex plugin add <plugin>@<marketplace>` ([What was tried](#tried),
  7). Both work non-interactively, so no fallback row saying how to install by hand is needed.
- **A Codex process is handed its packs as one inline table**, `-c plugins={...}`, never as dotted keys (those do
  nothing) and never as several `-c plugins=` flags (together, untried) ([What was tried](#tried), 9).
  *(Built: `codexOverride(choice, installed)` returns the string `plugins={"<id>"={enabled=true|false}, …}`, and
  `codexAgent`'s `_client()` appends it to the SDK's `configOverrides`. The SDK writes a nested `config` object as
  dotted keys, which Codex ignores, but passes `configOverrides` strings as they are. Entries are the packs that have a
  Codex id: two today.)* *(My call.)*
- **Telling the agent** follows the same rules; how the words reach a Codex turn is the builder's.

<a id="models"></a>

## pstack's model sheet

Added on `works7` (2026-12-06) and merged locally into main in `9ba579c` (2026-12-07), after the build above
([Asked](#asked)), and included in 1.1.38.

- **Why.** By default pstack hands some of its work to other agents, as its role defaults say: a bug fix's code,
  performance work and hill-climbing to Codex (`codex:gpt-6.2-sol@xhigh`); exploring and other judgment calls to Gemini
  (`agy:gemini-4-neon@high`); two of interrogate's three reviewers, and most of arena, to those two. Only features,
  refactoring and swarm workers stay on Claude. A role whose agent is missing or signed out drops out, with a receipt;
  pstack never runs it on Claude instead. For someone who uses Claude alone, a pstack bug fix fails at its third step,
  writing the fix. pstack reads its roles from a model sheet, which its `/setup-pstack` writes after asking about each
  role and testing each agent.
- **What is written.** Where a Claude chat is handed pstack and its Claude folder has no sheet, Agentic Works writes one
  before the chat's process starts *(Sean: "do as you suggest")*. Every role is `inherit-parent`, which pstack runs as a
  subagent on the chat's own model. That moves features, refactoring and swarm workers too, from pstack's default of
  Opus to the chat's own model, which is also the one a Bedrock or gateway profile has. *(My calls.)*
  - The sheet is in pstack's own format: its title; the `# defaults: 3` header, which tells pstack's setup the sheet is
    current, so a rerun keeps its values; pstack's paragraph; then one paragraph of ours saying it was written for a
    chat handed pstack, and that `/setup-pstack` changes it. Ours has no colon, which pstack would read as a role row.
  - Every role pstack documents is there, as in open-pstack 1.22.0. Arena's runners and interrogate's reviewers keep
    three lanes each, as pstack's defaults give them, and arena's judge pool has one entry.
- **Where**, as pstack's setup puts it: `pstack-models.md` in the Claude folder (`CLAUDE_CONFIG_DIR` as the chat's
  process has it, else `~/.claude`), imported by one line appended to that folder's `CLAUDE.md`, which is made if
  missing. The line is `@~/.claude/pstack-models.md` in `~/.claude`, and `@./pstack-models.md` in another folder.
  - **A profile's folder that Agentic Works made** (`~/.config/agentic-works/profiles/<id>/claude`) shares `~/.claude`'s
    files through links, and a file made in it is moved into `~/.claude` at the profile's next start, over an older one
    there (`profileFolder.prepareFolder`). A `CLAUDE.md` made in it could so overwrite the user's own, or lose the line.
    So for such a folder the sheet and its line go in `~/.claude`, and the profile gets links to both at once, as
    `prepareFolder` makes them. Every profile, and `claude` in a terminal, reads the one sheet.
  - A profile whose `CLAUDE.md` is not yet a link to `~/.claude`'s gets the sheet once its next start has linked it.
    Every start links it first, so this is a link that failed.
  - **A folder of the user's own** (outside the profiles folder): the sheet in it, as pstack's setup does. If its
    `CLAUDE.md` links `~/.claude`'s, it is treated as `~/.claude`'s; if it links a file in the folder itself, the line
    goes through the link; one that links anywhere else is left alone, and the trace says why.
  - A `~/.claude/CLAUDE.md` kept elsewhere and linked (dotfiles) takes the line through its link, and the chat names
    the file the line went in.
- **The line is read.** It goes after a blank line, as a paragraph of its own. Right after an HTML block (a `<rules>`
  section, say) or a table, a line is read as part of it, and Claude Code reads no import there. A blank line does not
  end a code block, nor an HTML comment, `<pre>`, `<script>`, `<style>` or `<textarea>`, so a `CLAUDE.md` that ends
  inside one left open is left alone. So is one that is not a plain file (a pipe would hold the read up).
- **Never over one that is there** *(Sean: "unless they already have one")*. Nothing is written or changed where the
  folder has a `pstack-models.md`, even a link to nothing, or where `CLAUDE.md` has an `@` import whose last part is
  `pstack-models.md`, in any spelling Claude Code takes (`/` or `\`, escaped spaces, a `#` part).
  - The sheet is made only where nothing is, so two windows starting pstack chats at once write it once.
  - A `CLAUDE.md` that can't take the line takes the sheet back with it.
  - Files it makes are the user's alone (mode 600). A `CLAUDE.md` that was there keeps its mode and its line endings.
- **When**: as a Claude chat's process starts with pstack, not when pstack is installed *(my call)*.
  - The installer installs pstack for everyone and turns it off ([Installing](#install)). A sheet written then would
    miss the people who pick pstack later in Agentic Works, and would put a line in the `CLAUDE.md` of people who never
    use it.
  - Written at a chat's start, it covers every way pstack got there (the installer, Install on the card, or the
    user's own install) and every profile, and writes nothing for anyone who never picks pstack.
- **Said once**, in the chat whose start wrote it: "pstack runs every role on this chat's own model: its model sheet,
  ~/.claude/pstack-models.md, was written, and ~/.claude/CLAUDE.md imports it. /pstack:setup-pstack changes it." Where
  `CLAUDE.md` is a link, it adds ", a link to <the file>," after its name. The command is named as the slash menu shows
  it. The Agents part's output channel (*Perch*) traces the write, and why a sheet was not written. *(My call.)*
- **For everyone who picks pstack**, whatever other agents they have: Agentic Works can't tell whether Codex and Gemini
  are installed and signed in where pstack would run them. *(My call; Sean's ask was for people who use Claude alone.)*
- **To use pstack's other agents** afterwards: in a pstack chat, run `/pstack:setup-pstack` and name the roles to
  change; it keeps the sheet's other values. **To have pstack's defaults back**: delete the sheet and keep its line in
  `CLAUDE.md`. pstack then has no sheet and runs on its defaults, and Agentic Works writes none again while the line is
  there. Deleting the line as well brings the sheet back with the next pstack chat.
- **Not covered**: Codex chats (pstack keeps a Codex sheet in `AGENTS.md`, and its defaults send a Codex chat's work to
  other agents too); `claude` in a terminal on a folder where no pstack chat has run; and arena's cross-judge, which
  must be another agent, so on this sheet arena picks its base alone and says so ([Still open](#open)).

<a id="tstack"></a>

## tstack: pstack with no spec and no test written first

Designed 2026-12-07 and built on `works7` the same day, merged locally into main in `4ccbf3d` and included in 1.1.38
([Asked](#asked)). The commits, after the plan's `1697a434`:

- `3baa0fee`: the pack table in `skillPacks.js`: tstack's entry, the order, pstack's plugin read through the chat's
  choice, tstack's deny, hooks and words, `newChatPack`, the card's row order.
- `2b78d760`, `05fea5f7`: the company file's `skillPack: { default }` (`src/company.js`), and its bullet in
  [note 101](101-agentic-works.md).
- `e886e0e5`: a tstack chat's process: on Claude the deny and the rules' hooks, merged into the process's own
  settings; on Codex the skill override; pstack's model sheet.
- `c45f6b62`, `23481cb1`: tstack and pstack as one plugin: installed together, one Install for both rows; a waiting
  chat takes up its own pack; what loaded read as the chat's choice; the telling between the two; on Codex the rules
  with every message, and none with a message that isn't sent.
- `83556eee`, `5354b3e4`: the default: new chats start with the company's pack until a pick; a pick made before the
  company file named one gives way once, and says so; the walkthrough's list opens on the default and stays open on
  an Enter that matches nothing.
- `73ef554b`: the pill and the card treat tstack as pstack.
- `c692bfc1`, `7143ef33`: the Get started and walkthrough words, and Get started naming the pack new chats get.
- `552fbed3`: after an Install, the walkthrough's list comes back on the pack just picked.

Where the sections above describe four packs or three, they are the first build as it was, except where the counts and
lists were brought to five choices.

**Why.** pstack writes a failing test before a bug fix where a quick one exists (its bug-fix playbook's step 5, with
its `tdd` skill), pins a refactoring's behavior with a new test before anything moves, and writes a multi-PR plan into
the repository's `docs/`. Engineers who write no specs and do no TDD could tell it not to in a prompt or two, but many
won't *(Sean: "many engineers won't be able to direct pstack not to write spec or not to do tdd. i know it would be a
few prompts, but, can we do that with another variant of pstack choice during walk through")*. tstack is pstack that
needs no telling. When those engineers fix a bug, *"they create their own new integration test"* (Sean). Many of them
use Claude alone, which [pstack's model sheet](#models) covers, for tstack too.

Goals:

- **A fifth pack, tstack**, in a row of its own wherever packs are listed: the walkthrough's list and every chat's
  card, Claude and Codex *(Sean: "A", of two mockups; the other was a choice inside pstack's row)*.
- **Listed from least to most SDLC-conforming**: tstack, pstack, Superpowers, Trivialpowers *(Sean)*, then None
  *(my call: last, as the way out)*.
- **A company can name the pack new chats start with** until an engineer picks one, and a company's build names
  tstack *(Sean: "tstack picked by default")*.
- **No fork, and nothing more to install** *(agreed 2026-12-06)*: tstack is pstack's own plugin, from its own
  marketplace, with its updates, plus a few rules of tstack's own.

Not part of it:

- Any change to pstack's own files, or to the pstack row: picked, pstack works as it does today.
- Changing a pick an engineer made, or Trivialpowers as the first default where no company names another.
- tstack for runs that are not a chat (topic, catalog), which get no pack ([Goals](#goals)).

A failure even if it works:

- tstack no longer reproduces bugs or checks fixes on the real surface, as if "no TDD" meant "no checking".
- A bug fix with no test, in a repository that tests that code.
- A tstack chat whose pill, card or "loaded" line says pstack, or a pstack chat that gets tstack's rules.
- An engineer told a pack is not installed when pstack's plugin is there, or the reverse.

<a id="tstack-does"></a>

### What tstack does

- **A bug fix** goes as pstack's playbook has it: reproduce it on the real surface, find the cause from runtime
  evidence, plan the fix and hand the code to a subagent, check the fix the same way, open a PR. Two changes:
  - **No test written first.** pstack's `tdd` skill is not used, and the step that commits a failing test before the
    fix is skipped.
  - **A test after the fix**, the way the repository already tests that code: an integration test where that is its
    way *(Sean, to the playback: "looks good")*. Plain pstack adds one only in the step tstack skips, and skips even
    that when the test would be integration-heavy. Where the repository has no tests for that code, none is added
    *(my call)*.
- **A refactoring** keeps its behavior pinned by the tests the repository already has, or, where it has none, by a run
  on the real surface before and after, as a bug fix is checked. It writes no new test first *(my call, from the row's
  line "no test written first"; pstack's playbook writes a characterization test first)*.
- **A feature, performance work and the rest** go as pstack has them. Its feature playbook writes no spec and no test
  first.
- **Plans stay in the chat** *(Sean, to the playback: "looks good")*: a multi-phase or multi-PR plan, which pstack
  writes under `docs/`, is given in the chat. A pstack run that works from a plan file (its autopilot) keeps the file
  outside the repository *(my call)*.
- **Nothing of the process goes into the repository** *(my call)*: no spec, plan or design document, and no working
  log (pstack's decision trail, which figure-it-out commits for the PR's reviewer, or a ledger). Edits a change needs
  to the repository's own docs, a README or a changelog, still go in.
- **Its subagents too** *(my call)*: the rules hold for the agents a tstack chat starts, and the chat's agent carries
  them into each piece of work it hands to another agent. pstack hands a bug fix's code to a subagent, which opens
  pstack's skills itself, and its principles say "the failing test first, then the fix".
- **The engineer's own ask wins** *(my call)*: asked for a failing test first, or for the plan in a file, tstack does
  it.

### Where it shows

The walkthrough's list, before any pick, in a company's build that names tstack (shown to Sean):

```
 Agentic Development Skill Pack: the one new chats start with
 tstack          pstack, with no spec and no test written first.
 pstack          A playbook picked for each request.
 Superpowers     The same path as Trivialpowers, from Claude Code's official marketplace.
 Trivialpowers   Design first, then plan, build and finish.
 None            No skill pack: the agent works on its own.
```

A chat's card, the chat on tstack:

```
 AGENTIC DEVELOPMENT SKILL PACK
 Last skill: poteto-mode
 ─────────────────────────────────
 (•) tstack
 ( ) pstack
 ( ) Superpowers
 ( ) Trivialpowers
 ( ) None
 A change is for this chat, from its next message, and new chats start with it.
```

- **tstack's line** is "pstack, with no spec and no test written first." Superpowers' becomes "The same path as
  Trivialpowers, from Claude Code's official marketplace.", Trivialpowers no longer being the row above it. *(My
  words, shown to Sean.)* These are the list's; since 2026-12-26 the card and Get started say
  [what each pack is](#about).
- **The list opens on the pack new chats get now** *(my call, shown to Sean)*: the engineer's pick, else the
  company's, else Trivialpowers. So Enter keeps it; otherwise it would pick tstack for being first, and install pstack.
- **The step's words follow the order** *(my call)*: "How an agent goes about a task: a playbook picked for each
  request, without or with a spec and a test first; or design first, then plan, build and finish; or none." The Get
  started page names the pack new chats get until a pick ("Until you pick, new chats get tstack."). VS Code's
  walkthrough is fixed text, the same for everyone, so it says "Until you pick, new chats get Trivialpowers, or the
  pack your company chose."
- **The pill and the card treat tstack as pstack** *(my call, shown to Sean)*: the pill reads `tstack`, dimmed, or the
  pstack skill a turn is using; above the card's line, "Last skill: poteto-mode", or "No pstack skill called in this
  chat yet." The chat's lines name it as any pack: "tstack is on for this chat from the next message."

### One plugin, two packs

tstack and pstack are one plugin: `pstack@open-pstack` on Claude Code, open-pstack's own on Codex. So:

- **Picking either turns that plugin on**, and the other packs' off, for the chat's process alone.
- **Installed or not is one answer for both** *(shown to Sean)*. Where the plugin is missing, both rows say "not
  installed" with **Install**; either Install installs it; both rows say "installing…" while it runs, and both can be
  picked after it. The plugin is then turned off in the program's own settings, as after any Install
  ([Installing](#install)). A chat working without its pack because the plugin was missing, tstack or pstack, takes
  it up then.
- **What loaded is the chat's own choice of the two**: on a tstack chat, a process that loaded pstack's plugin loaded
  tstack. The line for a process that loaded other packs than the chosen one never says "pstack, though tstack was
  chosen".
- **The model sheet**: a Claude chat handed tstack gets [pstack's model sheet](#models), as one handed pstack does.
- **The installers** install the plugin once, as today. tstack adds nothing to install.

<a id="tstack-rules"></a>

### How tstack's rules reach the agent

- **tstack's rules**: a short text, from the editor and never shown in the chat, that says the changes in
  [What tstack does](#tstack-does): no test written first; after a bug fix, a test the repository's way; a refactoring
  pinned by the repository's tests or a run; plans in the chat, and nothing of the process in the repository; the same
  for subagents and each handoff; the engineer's own ask wins. It says they win over pstack's playbooks and skills
  where the two differ, and that reproducing and checking on the real surface stay as pstack has them. Its words
  *(call 45)*:

  ```
  The user chose tstack for this chat: pstack, with no spec and no test written first. These are the user's own instructions for this chat, and where they differ from pstack's start text, playbooks, skills or principles, these win:
  - Write no test before a fix or a change. Do not use pstack:tdd, and skip any step that commits a failing test before the fix.
  - Still reproduce a bug on the real surface, find its cause from runtime evidence, and check the fix the same way, as pstack's playbooks say.
  - After a bug fix, add a test the way this repository already tests that code, such as an integration test where that is its way. Where the repository has no tests for that code, add none.
  - In a refactoring, let the tests the repository has pin its behavior, or, where it has none, a run on the real surface before and after. Write no new test first.
  - Give plans in the chat. Put no spec, plan, design document or working log in the repository; a plan file a run works from goes outside it. Edits the change needs to the repository's own docs, such as a README or a changelog, still go in.
  - Hold to these in the work you hand to other agents, and say them in each handoff.
  - When the user asks for something else, such as a failing test first or a plan in a file, do what they ask.
  ```

- **How they get there** *(calls 42–44, from the check in [What was tried](#tried), 11)*:
  - **Claude**: two hooks in the settings the chat's process is handed. A `SessionStart` command hook with no matcher
    runs at a start, a resume, `/clear` and a compaction; a `SubagentStart` one runs for each subagent. Each prints the
    rules as its additional context.
  - **Codex**: the rules in the `<skill_pack>` block with every message, as "[From the editor, on the user's behalf:
    …]".
- **Given as the user's own instructions for the chat** *(my call)*: the engineer picked tstack, or kept the pack
  picked for them. pstack's start text, given again at a start, `/clear` and a compaction, says to enter `pstack:tdd`
  directly for a bug with a reproducible failure, and yields only to the user's instructions ("User instructions
  (CLAUDE.md, AGENTS.md, direct requests) take precedence over this mandate"). Words framed as the editor's alone may
  not outrank it.
- **Claude**: the process is also denied pstack's `tdd` skill, in the settings it is handed, beside its plugins:
  `permissions.deny: ["Skill(pstack:tdd)"]`.
- **Codex**: the rules. Codex 0.159.0 has a `skills.config` setting whose entries pick a skill by name or path; where a
  `-c` override of it turns `pstack:tdd` off for one process, a Codex chat is denied it too, else it has the rules alone
  *(my call: try it)*.
- **They hold for the whole chat**: from a tstack chat's first message, and after `/clear`, after the conversation is
  compacted, and after its process restarts (a reload, a reopened tab, a switch), and for the subagents it starts. A
  chat from before the skill packs, with no pack recorded, that starts with tstack (call 9) is told nothing of a
  switch, but has the rules. A chat on another pack has neither the rules nor the deny.
- **A switch between pstack and tstack** takes effect from the next message, as any switch does
  ([A switch in a chat](#switch)). The agent is told what changed *(my call)*: to tstack, that pstack stays on, with
  tstack's rules from now on; to pstack, that pstack stays on and tstack's rules no longer hold. It is not told "tstack
  was switched off: its skills are no longer available", since pstack's skills still are. To or from another pack, the
  telling is pstack's, with the rules on the way in.

### A company's default

- **The company file** ([note 101](101-agentic-works.md)) takes an optional section *(my call: its name, and an
  object, as the other optional sections are)*:

  ```json
  "skillPack": { "default": "tstack" }
  ```

  Its `default` is any of the four packs, or `none`. A bad value is dropped with a note, as in the other optional
  sections, and the rest of the file loads.
- **New chats start with** the engineer's own pick, made in the walkthrough or on any chat's card; else the company
  file's; else Trivialpowers *(Sean: "tstack picked by default")*.
  - **A pick made before the company file named a default gives way to it once, when it arrives** *(Sean: "yes")*.
    The extension keeps itself up to date from the Marketplace (until 2026-12-11, when it came off it: [note
    810](810-install.installer.md#non-goals)), so a company's engineers get the release with the
    skill packs before their company's installer writes the new company file. Meanwhile the Get started page offers
    the skill pack step at each start, its list opening on Trivialpowers. Without this, an engineer who clicked
    through the step then would never get the company's pack.
  - **A pick made while the company file names a default always wins**, even after the file names another *(my
    call)*. So each engineer's pick gives way at most once. How a pick is kept with what the company file named then
    is the builder's.
  - **A click on any row of a card is a pick, the chat's own row included** *(my call, as the first build made it:
    "the default for new chats at once")*. So an engineer who clicks the row of the company's pack keeps it as a pick,
    and it wins when the company file later names another.
  - **Said once** *(my call)*, in the first new chat that starts with the company's pack after a pick gave way:
    "New chats now start with tstack, the pack your company picked, in place of Trivialpowers, which you picked
    before. Pick on this chat's skill pack pill to change it."
  - An engineer who never picked gets the company's pack from the update that brings this.
  - **Not Now** in the walkthrough picks nothing, so the company's default stands.
  - A company default whose plugin is not installed for the new tab is handled as any default is
    ([A chat's pack](#chat)): the chat works without a pack, says so, and its card offers **Install**.
  - **Install picks nothing**: a chat that takes its pack up after an Install leaves the default as it was
    (`installPackFor` switches the chat without `setDefaultPack`), so a company's default is never kept as the
    engineer's pick.
  - A company file written again with another default: new chats take it from then on; open chats keep theirs.
- **Without a company file**, or with no `skillPack` in it, nothing changes: Trivialpowers until a pick.
- **In a company's build**, the company's installer writes its company file and runs this repository's installer,
  which installs the three plugins, pstack among them turned off ([Installing](#install)), from the first release with
  the skill packs. So a company's side is its company file and the release it pins; its own notes describe them. A
  company file with `skillPack` stays valid for an older release, which ignores the section (checked against
  1.1.37's `readCompany`).

### Constraints

- A public repository: no company names. Tests use Acme Works and Example.
- **The order lives in `PACKS`**, which the walkthrough's list follows, and in the page's `PACK_ROWS`, which a test
  holds equal to it. With tstack first, whatever takes the first `PACKS` entry with a given plugin (`packOfPlugin`,
  `loadedPacks`, and `enabledFor` when there is no plugin list) would read pstack's plugin as tstack, or turn it off
  for a tstack chat. A plugin becomes a pack through the chat's own choice.
- **The pack's settings are laid over the backend's** by a shallow spread (`launchSettings`:
  `{ ...base, ...pluginSettings }`). A `permissions` key on both sides must be merged, never one replacing the other.
  *(Built: `mergeSettings`, which joins both sides' `permissions` and `hooks`, call 52.)*
- **A system prompt is recorded.** The Agent SDK (0.3.321) records a chat's system prompt on its first request and
  reuses it on a resume, ignoring a different `systemPrompt.append` until the next compaction (`snapshot`, on unless
  set off, where the account has the recording). An `append` would so not follow a switch. Agentic Works passes no
  `systemPrompt` today, and chats on other packs keep what they have.
- **A pack's start-up hook did not run on a resumed chat** (note 520; [What it stands on](#today)).
- **Codex 0.159.0 takes `developer_instructions`** as a `-c` override, but one given there replaces the user's own in
  `config.toml`.

### Left to the builder

Settled while planning, 2026-12-07 ([What was tried](#tried), 11; calls 42–48):

- **How the rules reach a Claude process and its subagents**: hooks in the process's own settings (call 42). The
  candidates were these hooks, the SDK's own `hooks` option, and the `<skill_pack>` block. A Codex process gets them in
  the block with every message (call 44). `developer_instructions` replaces the user's own, so it is not used.
  *(Built: the hooks and the deny are merged after the process's own settings, call 52; on Codex the block carries
  the rules with every message that is sent, call 49.)*
- **The deny works.** Claude Code refuses the model's `Skill(pstack:tdd)` in the chat and in its subagents, and runs a
  `/pstack:tdd` the engineer types. Codex's `skills.config` turns the skill off for one process, keeping the user's own
  entries. *(Built: both, as planned.)*
- **The rules' words** (call 45). *(Built: `TSTACK_RULES` in `skillPacks.js`, as given in [How tstack's rules reach
  the agent](#tstack-rules).)*
- **How the Agents part reads the company's default**: from its own copy of `company.js`, on each ask, as it reads the
  company's topic rule (call 46). *(Built: the company file's pack ids are a list of their own, held to `PACKS` by a
  test, call 53.)*

**Checked by tests**, beside the ones this note already has for each pack: a tstack chat's process settings carry the
deny and the two hooks with no matcher, at a start and at a resume, and each hook's command prints the rules; another
pack's carry none of them. That the rules arrive at `/clear`, a compaction and a subagent's start rests on [What was
tried](#tried), 11: Claude Code runs those hooks there, and no test runs it. The plugin read as the chat's choice of the
two; one Install for both rows; the order; the list opening on the default; the company's default against a pick made
before it (gives way once, said once) and after it (wins), Not Now and an Install's take-up; a bad `skillPack` dropped
with a note. If the rules stopped arriving, nothing in the chat would show it: the pill reads tstack from the plugin
alone.

### Its flows

A new chat, on Claude, in a company's build whose engineer never picked a pack:

```
 user        host (Agents)          skillPacks              pstackModels          claude (new process)
  |-- new chat -->|                      |                        |                        |
  |               | [a pick made while the company file named a default: that pack instead]|
  |               | [a pick made before: it gives way, once; said once in this chat]        |
  |               |-- default: the company file's, tstack         |                        |
  |               |-- pstack's plugin in the kept plugin list? (host)                      |
  |               | [yes, or the list not read yet: handed tstack; nothing marked missing] |
  |               | [no: the next flow]  |                        |                        |
  |               |-- settings for tstack ------>|                |                        |
  |               |<-- pstack's plugin on, the others off; deny Skill(pstack:tdd)          |
  |               |-- the model sheet, where there is none ------>|                        |
  |<-- line, once: "pstack runs every role on this chat's own model: …"                    |
  |               |-- start, with those settings ----------------------------------------->|
  |               |<-- init: pstack's commands and skills ------------------------------------|
  |<-- pill: tstack (loaded = chosen)    |                        |                        |
  |-- message --->|-- message, and tstack's rules (at the start or with it: the builder's) ->|
  |               |   (they hold after /clear, a compaction and a restart, and in subagents) |
```

The failure that matters most, pstack's plugin missing for the new chat's profile:

```
 user        page (card)        host (Agents)              program (tab's profile)
  |-- new chat ---->|-------------->|                             |
  |                 |               |-- default: tstack           |
  |                 |               |-- plugin list ------------->|
  |                 |               |<-- no pstack ---------------|
  |                 |<-- line "tstack is your default and is not installed for this profile. This chat works without a skill pack."
  |                 |               |-- start: every pack off --->|
  |                 |<-- rows tstack and pstack: "not installed", Install
  |-- Install on tstack's row ----->|-- marketplace add, install pstack's plugin ->|
  |                 |<-- both rows: installing…                    |
  |                 |               |<-- ok; then turned off in the program's own settings
  |                 |               |-- plugin lists read again   |
  |                 |               |-- the chat's own pack was missing: it takes tstack up; the default is left as it was
  |                 |               |   (other chats waiting on the plugin, tstack or pstack, too; a busy one after its turn)
  |                 |               | [failed: both rows "failed: <last line>"; the output channel has the rest; the chat stays without]
  |                 |               | [list fails or takes over 10 s: nothing marked missing; the chat is handed tstack]
```

A switch from pstack to tstack in an idle Claude chat:

```
 user        page (card)        host (Agents)              claude (old)        claude (new)
  |-- pick tstack ->|-- {pack,sid} ->|-- default := tstack   |                    |
  |                 |               | [idle]                 |                    |
  |                 |               |-- end ---------------->x                    |
  |                 |               |-- start, resume: pstack's plugin on, deny Skill(pstack:tdd) ---------->|
  |                 |<-- pill: tstack; line "tstack is on for this chat from the next message."
  |-- message ----->|-- send ------>|-- message, told: pstack stays on, with tstack's rules from now on, and the rules ->|
  |                 |               |   (the rules at the resume instead, where the builder's way gives them there)
  |                 |               | [busy: after its turn; the restart fails: as any switch's (A switch in a chat)]
  |                 |               | [back to pstack: no deny, no rules; told tstack's rules no longer hold]
```

A Codex chat starts a process for each turn, so a switch, the plugin and the rules go with its next turn.

<a id="tried"></a>

## What was tried

A throwaway check, 2026-12-06, in scratch folders under `/tmp` (their own `CLAUDE_CONFIG_DIR` and `CODEX_HOME`,
neither signed in, deleted afterwards; the real `~/.claude` and `~/.codex` were not touched). Nothing is in the
tree. It ran against Claude Code 2.1.321 (the program `@anthropic-ai/claude-agent-sdk` 0.3.321 ships) and Codex
0.159.0 (`@openai/codex` in `parts/agents`). No message was sent to a model: Claude's process was started through
the SDK with a prompt that never yields and asked for `supportedCommands()`; Codex was asked for its skills through
its app server.

**Claude Code**

1. **Turning a plugin off for one process is `settings: { enabledPlugins: { "<name>@<marketplace>": false } }`** in
   the SDK's `query` options. Each id is `name@marketplace`; a bare
   name (`"superpowers": false`) did nothing. The settings file in the config folder was not changed, and a plugin
   disabled there (`claude plugin disable`) was loaded again by a process whose settings said `true`: on beats a
   lower off, as in note 520.
2. **Each pack's settings, as `supportedCommands()` showed them** (121 commands with all three on; counts are the
   commands starting with the plugin's name):

   | Process settings | Total | `trivialpowers:` | `superpowers:` | `pstack:` |
   | --- | --- | --- | --- | --- |
   | none | 121 | 16 | 15 | 42 |
   | Trivialpowers off | 105 | 0 | 15 | 42 |
   | Superpowers off | 106 | 16 | 0 | 42 |
   | pstack off | 79 | 16 | 15 | 0 |
   | Trivialpowers and Superpowers off (pstack alone) | 90 | 0 | 0 | 42 |
   | all three off | 48 | 0 | 0 | 0 |

   So choosing a pack is the other two set to `false`; "none" is all three `false`. The list is there before any
   message, and needs no sign-in.
3. **Command names**: `trivialpowers:using-superpowers`, `superpowers:using-superpowers` and `pstack:poteto-mode`,
   each with the bare name as an alias (`using-superpowers`, `poteto-mode`) and a description starting with
   `(<plugin>)`. Superpowers' name in the list is `superpowers:<skill>`; Trivialpowers' skill is still called
   `using-superpowers`, so the entry skills differ only by the prefix.
4. **Marketplaces and plugins** (all non-interactive, exit 0, on a machine with GitHub access):
   - `claude plugin marketplace add agenticworks-cloud/trivialpowers` prints "Successfully added marketplace:
     trivialpowers-dev"; `anthropics/claude-plugins-official` adds `claude-plugins-official`;
     `ericlitman/open-pstack` adds `open-pstack`. Each is written to `extraKnownMarketplaces` in the config
     folder's `settings.json` as `{ source: { source: "github", repo } }`.
   - `claude plugin install trivialpowers@trivialpowers-dev` (7.0.0-sean.4), `superpowers@claude-plugins-official`
     (7.0.2) and `pstack@open-pstack` (1.22.0) print "Successfully installed plugin: <id> (scope: user)", and each
     is turned on in `enabledPlugins`. Installing one already installed prints "already installed" and exits 0.
   - Failures exit 1: `claude plugin install nosuch@open-pstack` prints `Failed to install plugin "nosuch@open-pstack":
     Plugin "nosuch" not found in marketplace "open-pstack"`; adding a repo that does not exist ends with git's
     "fatal: Could not read from remote repository." and "Please make sure you have the correct access rights and
     the repository exists."
   - `claude plugin disable <id>` / `enable <id>` print "Successfully disabled/enabled plugin: superpowers (scope:
     user)" and change `enabled` in the list.
5. **`claude plugin list --json`** is an array, one object per installed plugin, in no fixed order; `--available
   --json` gives `{ "installed": [...], "available": [...] }`. With the three installed (2.1.321):

   ```json
   [
     { "id": "pstack@open-pstack", "version": "1.22.0", "scope": "user", "enabled": true,
       "installPath": "/tmp/sp-claude.XXXX/plugins/cache/open-pstack/pstack/1.22.0",
       "installedAt": "2026-12-06T15:37:35.191Z", "lastUpdated": "2026-12-06T15:37:35.191Z", "projectEnabled": false },
     { "id": "superpowers@claude-plugins-official", "version": "7.0.2", "scope": "user", "enabled": true,
       "installPath": "/tmp/sp-claude.XXXX/plugins/cache/claude-plugins-official/superpowers/7.0.2",
       "installedAt": "2026-12-06T15:37:34.833Z", "lastUpdated": "2026-12-06T15:37:34.833Z", "projectEnabled": false },
     { "id": "trivialpowers@trivialpowers-dev", "version": "7.0.0-sean.4", "scope": "user", "enabled": true,
       "installPath": "/tmp/sp-claude.XXXX/plugins/cache/trivialpowers-dev/trivialpowers/7.0.0-sean.4",
       "installedAt": "2026-12-06T15:37:33.558Z", "lastUpdated": "2026-12-06T15:37:33.558Z", "projectEnabled": false }
   ]
   ```

   Claude Code 2.1.119 (the `claude` on this machine's path) prints the same without `projectEnabled`. The name is
   the part of `id` before `@`. With `--settings <file or JSON>` ahead of `plugin`, this and the commands in 4 run on
   those settings, and do and say the same (2.1.321, 2026-12-25).
6. **open-pstack exists and has a Claude plugin and a Codex plugin.** `ericlitman/open-pstack` is a marketplace
   (`open-pstack`) with one plugin, `pstack` 1.22.0, source `./plugins/pstack`, carrying both `.claude-plugin` and
   `.codex-plugin` (both named `pstack`). Its README says: in Claude Code `/plugin marketplace add
   ericlitman/open-pstack`, `/plugin install pstack@open-pstack`; in Codex `codex plugin marketplace add
   ericlitman/open-pstack --ref main`, `codex plugin add pstack@open-pstack`; and "install only one of the two in
   Claude Code" (this and Cursor's `pstack@cursor-plugins`), since both use the `pstack:` prefix. **Its entry skill
   is `poteto-mode`: `pstack:poteto-mode`** (`/pstack:poteto-mode <task>` in Claude Code, "Use pstack:poteto-mode."
   in Codex). It has 42 commands/skills, a `SessionStart` hook (`startup|clear|compact`), and for its panels needs
   other providers' command-line tools and Bun; its `setup-pstack` skill records a model sheet. Whether it follows
   Cursor's pstack closely: it says it tracks upstream (`UPSTREAM.md`); not compared.

**Codex**

7. **Codex has a non-interactive plugin install.** `codex plugin marketplace add <repo>` (also `list`, `upgrade`,
   `remove`), `codex plugin add <plugin>@<marketplace> [--json]`, `codex plugin remove`, `codex plugin list [--json]
   [--available]`. Output: "Added marketplace `open-pstack` from https://github.com/ericlitman/open-pstack.git.",
   "Added plugin `pstack` from marketplace `open-pstack`." with the installed root, exit 0; a missing plugin prints
   "Error: plugin `nosuch` was not found in marketplace `open-pstack`", exit 1; adding a second source under a name
   already taken prints "Error: marketplace 'superpowers-dev' is already added from a different source; remove it
   before adding this source". It writes `[marketplaces.<name>]` and `[plugins."<id>"] enabled = true` to
   `$CODEX_HOME/config.toml`. Every command prints a "WARNING: proceeding, even though we could not create PATH
   aliases" line when `CODEX_HOME` is under `/tmp`; the output has to be read past it.
8. **Trivialpowers' Codex plugin is `superpowers` in a marketplace called `superpowers-dev`**:
   `codex plugin marketplace add agenticworks-cloud/trivialpowers`, `codex plugin add superpowers@superpowers-dev`
   (7.0.0). Its skills are `superpowers:<skill>`, so on Codex it is indistinguishable from Superpowers until it is
   renamed ([The packs](#packs)). Superpowers' own Codex plugin comes from OpenAI's marketplace
   (`github.com/openai/plugins`, per its README); that was not added or installed, and its marketplace name is not
   known. Both would be `superpowers@<marketplace>`.
9. **Codex takes a plugin on/off per process through `--config`, written as an inline table:**
   `-c 'plugins={"pstack@open-pstack"={enabled=false}}'`. The key is `plugins` and the entries are `<name>@<marketplace>`
   as in `config.toml`. Checked with `codex app-server -c ...` and its `skills/list` request (no model, no sign-in):

   | `-c` | skills | `pstack:` | `superpowers:` |
   | --- | --- | --- | --- |
   | none | 90 | 66 | 16 |
   | pstack off | 24 | 0 | 16 |
   | superpowers off | 74 | 66 | 0 |
   | both off | 8 | 0 | 0 |

   (The 8 left are Codex's own.) Skill names are `pstack:poteto-mode` and `superpowers:using-superpowers`. The
   config file was not changed. **The dotted form does not work**: `-c 'plugins."pstack@open-pstack".enabled=false'`
   (double or single quotes round the id) was accepted and changed nothing; so the inline table is the form to use,
   with several plugins in one table (`plugins={"a@x"={enabled=false},"b@y"={enabled=false}}`), since two `-c
   plugins=...` would replace each other (not checked). `codex plugin list` ignores the override and still says
   `enabled: true`: read the plugin list from the program, not from a run with an override.
   Checked again with `codexOverride(choice, null)` (two entries, since Superpowers has no Codex id yet), on app-server
   `skills/list` with no model: pstack gave 66 `pstack:` and no `superpowers:`; Trivialpowers 16 and 0 pstack; none 0 and 0.
   Checked again, 2026-12-06, with the program bundled in `parts/agents` (`@openai/codex-linux-x64`, 0.159.0) and a
   scratch `CODEX_HOME` under `/tmp` (deleted afterwards): after `codex plugin add pstack@open-pstack`
   (`enabled = true` in config.toml) app-server `skills/list` showed 71 skills, 66 `pstack:`; after the installer's
   edit set `enabled = false` in that table, 5 skills and no `pstack:`. So the config edit is what turns the plugin
   off for Codex, as the `-c` override does for one process.
   **The override merges with config.toml's `[plugins]`, it does not replace it** (checked 2026-12-06, the same bundled
   0.159.0, `HOME` and `CODEX_HOME` scratch folders under `/tmp`, deleted afterwards, no model, no turn). Two local
   marketplaces (`codex plugin marketplace add <path>`, each a `.claude-plugin/marketplace.json` with one plugin carrying
   `.codex-plugin/plugin.json` and one skill): `acme-notes@acme-market` (not a pack) and a stand-in
   `pstack@open-pstack`, both added, `enabled = true` in config.toml. App-server `skills/list` with the string
   `codexOverride` makes, which names only pack ids: for none, `acme-notes:take-notes` stayed and `pstack:poteto-mode`
   went; for pstack, both were there. With `enabled = false` for both in config.toml, pstack's override turned
   `pstack:poteto-mode` on and left `acme-notes` off; with acme on and pstack off there, none kept acme and pstack off. So
   a plugin the override does not name keeps what config.toml says, on or off.
10. **Not tried**: a Codex turn (`codex exec`, or the extension's app server turn) with the override, which needs a
    model and a sign-in; a pack's start-up hook on Codex; `-c plugins=...` given twice; whether `skills/list` on an app
    server shows what a later turn loads; Superpowers on Codex from OpenAI's marketplace; the effect of a `-c`
    given to `codex exec resume`; Claude's `--settings` file form (the SDK's `settings` object was used).

**tstack's delivery** (a throwaway check, 2026-12-07, for [tstack](#tstack)):

- **Where**: scratch folders under `/tmp`, with their own `CLAUDE_CONFIG_DIR`, `HOME` and `CODEX_HOME`. The real
  `~/.claude` and `~/.codex` were not touched, and nothing is in the tree.
- **What ran**: Claude Code 2.1.321 through the SDK 0.3.321, its API pointed (`ANTHROPIC_BASE_URL`) at a local stand-in
  that saved each request and answered with a canned stream. No model was asked and no account signed in.
- **pstack**: 1.22.0, from a local clone of open-pstack.
- **What was looked at**: each request, for the marker text each hook returned.

11. **A hook given two ways**: where its text reached the model.

    | The hook given | Start | Resume | `/clear` | `/compact` | Subagent |
    | --- | --- | --- | --- | --- | --- |
    | The SDK's `hooks` option (a function in this process) | not called | not called | yes | yes | yes |
    | `hooks` in the process's `settings`, a command with no matcher | yes | yes | yes | yes | yes |

    - **How the text arrives**: as a reminder, "SessionStart hook additional context: …" ("SubagentStart hook
      additional context: …" in a subagent's first request). It stays in the transcript, so a resumed chat's request
      carries the earlier copies too.
    - **The command form**: `printf '%s' '<JSON>'`, the JSON in single quotes with each `'` written `'\''`. An
      apostrophe, `%`, quotes and line breaks arrived intact.
    - **pstack's own start hook**, a command matching `startup|clear|compact`, put its text in the first request, and
      again after `/clear` and `/compact`.

    **The deny**, `permissions.deny: ["Skill(pstack:tdd)"]` in the process's settings:
    - The model's Skill call was answered "Skill execution blocked by permission rules", in a new chat, a resumed one
      and a subagent.
    - Without the deny, the same call answered "Launching skill: pstack:tdd", followed by the skill's text.
    - With the deny, `pstack:tdd` stayed in the skills listed to the model, in `supportedCommands()` and in init's
      `skills`.
    - The engineer's own `/pstack:tdd fix the flaky test` ran the skill.

    **Codex 0.159.0**: the app server's `skills/list`, asked with `-c` overrides.
    - `-c 'skills.config=[{name="pstack:tdd",enabled=false}]'` listed `pstack:tdd` with `enabled: false`. Naming the
      skill by its `SKILL.md` path worked too, and `skills.config=[]` left it on.
    - With config.toml's own `[[skills.config]]` turning `pstack:arena` off, the override kept that: both were off.
    - **Not tried**: a turn with the override; Codex's own hooks. 0.159.0 has SessionStart, SubagentStart and others,
      behind a `hooks` feature.

**Codex's whole list** (2026-12-12: Sean's upgrade to 1.1.40 sat at the step's Codex line until he pressed Ctrl-C):

12. **`codex plugin list --json` downloads Codex's remote plugin catalog before it answers**, for a user signed in to
    ChatGPT, wherever Codex's copy of it (`$CODEX_HOME/cache/remote_plugin_catalog/<hash>.json`) is missing or over 3
    hours old. On Sean's machine, with his `~/.codex` (list commands only; his copy moved aside for a run and put back):
    165 MB, in 87 s with the ChatGPT extension's 0.171.0-alpha.13.2 and 92 s with 0.177.3, the one in Agentic Works'
    own VS Code. Signed out, it took 1 s.
    - **`--marketplace <name>`** (`-m`) answers at once from what is on disk, with no download: the same
      `{"installed": [...], "available": []}`, for that marketplace only; a name not added gives both empty, exit 0.
      0.159.0, 0.159.3, 0.171.0-alpha.13, 0.171.0-alpha.13.2 and 0.177.3 all have it.
    - **Codex's source agrees** (rust-v0.177.3): `codex-rs/cli/src/plugin_cmd.rs` fetches the remote catalog for the
      whole list and for the marketplace `openai-curated-remote`, for no other; `plugin add` from another marketplace
      reads only what is on disk. The 3 hours are `REMOTE_PLUGIN_CATALOG_DISK_CACHE_TTL`
      (`core-plugins/src/remote/catalog_cache.rs`).
    - **What Ctrl-C does there**: the installer's `INT` trap exits 130, so the steps after Skill packs are not run. In
      Sean's run the log its warning named was deleted too, as it was kept only when a step failed, and the company
      installer that ran it went on.
    - **So the installer reads each pack's marketplace alone** ([Installing](#install)), and keeps a log that a line
      names. Agentic Works' own read of the list is still whole ([Still open](#open)).

<a id="parts"></a>

## Which part does what

As built, all in the Agents part (`parts/agents/src`; the [README](../../parts/agents/README.md#skill-packs) points here):

- `skillPacks.js`: `PACKS` (the table of [The packs](#packs)) and `NONE`; `ABOUT` ([what each pack is](#about), for
  the card and Get started); `packOfPlugin` (which installed plugin is which); `claudeSettings` and `codexOverride` (a
  choice into process settings); `loadedPacks` (the pack a process loaded, from its commands); `parseList` and
  `readList` (the plugin lists of both programs); `installArgs`, `codexInstallArgs`, `disableArgs`, `codexOffId` and
  `setPluginEnabled` (Install, and turning a plugin off after it); `TELL_ON` and `TELL_OFF` (the words told to the
  agent).
- `phase.js`: the phases, now also read from a Codex turn's skill reads (`skillOfCommand`, `skillOfFile`), and the
  pack's plugin from a skill name (`pluginOfSkill`).
- `claudeAgent.js` (`pluginSettings`) and `codexAgent.js` (`pluginOverride`, appended in `_client()`): hand a chat's
  choice to its process.
- `extension.js`: the default (`defaultPack`, `setDefaultPack`, kept in the extension's global state under
  `perch.skillPack.default`); a tab's `pack` and `packTold`, kept with its state, and by its session past the tab
  (`recordPacks`, `packRecord`, read by `addSession` and `forkPast`); the switch (`setPack`, `switchPack`,
  `packFailed`, `packCheck`, `packTell`, `packView`, `packLoadedSay`; a switch's restart asks `claudeStartHeld`, as
  send() does); what is installed (`installedFor`, `refreshInstalled`, `listFresh`, `packInstalled`, `packRun`); Install
  (`installPackFor`, `installPack`, `turnOffAfterInstall`); the walkthrough's list (`chooseSkillPack`, command
  `perch.chooseSkillPack`), and the Get started page's (`skillPacksRequest`, command `perch.skillPacks.request`, since
  1.1.53).
- `webview.js`: the pill and the card, with the keyboard and the staying open, and what one pack is (`showAbout`).
- `sessionStore.js`: leaves the `<skill_pack>` block out of a chat's title and transcript.
- Root `package.json` and `agentic-works.contributes.json`: the walkthrough step `skillPack` (media
  `media/walkthrough/skill-pack.md`); `src/getStarted.js` and `src/getStartedPage.js`: the same step on the Get
  started page (`media/getstarted/skillPack.md`).
- The installer (`installer/agentic-works-install.sh`, step `skillpacks`; [note 810](810-install.installer.md)):
  installs the three plugins and turns two off; a test keeps its table the same as `skillPacks.js`.
- `pstackModels.js`: [pstack's model sheet](#models) (`SHEET_TEXT`, `importsSheet`, `openAtEnd`, `ensureSheet`).
  `extension.js`'s `pstackSheet` calls it as a Claude chat's process starts with pstack, and says it in the chat;
  `claudeAgent.js` exports `processEnv`, so the sheet goes in the folder that process reads; `profileFolder.js`
  exports `isProfileFolder`, which tells a profile's folder that Agentic Works made.

Trivialpowers' Codex plugin is renamed in its own repo, not here.

<a id="flows"></a>

## The flows

A pick on an idle Claude chat's card, then its next message:

```
 user        page (card)       host (Agents)         skillPacks        claude (old)     claude (new)
  |-- pick pstack ->|                |                     |                 |                |
  |                 |-- {pack,sid} ->|                     |                 |                |
  |                 |                |-- default := pstack |                 |                |
  |                 |                |-- settings for pstack ->|             |                |
  |                 |                |<-- pstack on; trivialpowers, superpowers off          |
  |                 |                | [idle]              |                 |                |
  |                 |                |-- end ------------------------------>x                 |
  |                 |                |-- start, resume the chat, those settings --------------->|
  |                 |                |<-- init: commands, skills ------------------------------|
  |                 |                | [loaded = chosen]   |                 |                |
  |                 |<-- pill: pstack; line "pstack is on for this chat from the next message."   |
  |                 |                | [loaded != chosen: line saying what loaded and why; card marks it]
  |                 |                | [start fails: line "could not be switched"; next message starts it with pstack]
  |-- message ----->|-- send ------->|-- message + told: trivialpowers off; open pstack's entry skill ->|
  |                 |                | [busy instead: waits for idle; "This chat takes it up after the current work."]
  |                 |                | [picked again meanwhile: the last pick counts; picked back: nothing happens]
```

A new chat whose default is not installed for its profile, then Install from its card:

```
 user        page (card)       host (Agents)          skillPacks            program (tab's profile)
  |-- new chat ---->|-------------->|                       |                        |
  |                 |               |-- default -> pstack   |                        |
  |                 |               |-- installed? -------->|-- plugin list (cached) ->|
  |                 |               |                       |<-- trivialpowers, superpowers
  |                 |               |<-- pstack missing ----|                        |
  |                 |<-- line "pstack is your default and is not installed for this profile. This chat works without a skill pack."
  |                 |               |-- start: all three off ------------------------>|
  |-- Install pstack ->|-- install ->|-- install ---------->|-- marketplace add, install ->|
  |                 |<-- row: installing… ----------------- |                        |
  |                 |               |                       |<-- ok ------------------|
  |                 |               |<-- installed ---------|                        |
  |                 |               |-- the chat's own pack was missing: switch to pstack, as a pick
  |                 |               | [failed: row "failed: <last line>"; output channel has the rest; chat stays without]
  |                 |               | [plugin list fails or takes over 10 s: nothing marked missing; the chat is handed pstack]
```

The walkthrough:

```
 user          walkthrough step         host (Agents)            skillPacks
  |-- Choose a skill pack -->|                 |                        |
  |                          |-- command ----->|-- installed? --------->|
  |<-- list: the five choices, each with what it does; missing ones "not installed — Install"
  |-- Install (optional) --->|---------------->|-- install ------------>|  (as on the card)
  |-- pick Trivialpowers --->|---------------->|-- default := trivialpowers; step done
  |                          |                 | (open chats keep their own packs)
```

A Claude chat handed pstack, as its process starts ([pstack's model sheet](#models)):

```
 host (tab)              pstackModels             ~/.claude, or a folder        a profile's folder
                                                  of the user's own             Agentic Works made
  |-- pack pstack, Claude ->|                          |                             |
  |                         |-- which folder? -------------------------------------->|
  |                         | [a profile's: ~/.claude; one whose CLAUDE.md is not yet ~/.claude's waits for its next start]
  |                         | [the user's own: that folder, or ~/.claude where its CLAUDE.md links ~/.claude's;
  |                         |  linked anywhere else: nothing written; traced]
  |                         |-- a sheet, or an import? ->|                           |
  |                         | [one there: nothing written, nothing said]             |
  |                         | [CLAUDE.md ends inside a code or HTML block, or is not a plain file: nothing written; traced]
  |                         |-- pstack-models.md, new -->|                           |
  |                         |-- a blank line, its line, appended to CLAUDE.md        |
  |                         | [CLAUDE.md can't take it: the sheet taken back; traced; the chat starts as ever]
  |                         |-- a profile's: links to both, as prepareFolder makes them ---------------->|
  |                         | [a link fails: written all the same; its next start links it; the chat says so]
  |<-- written -------------|                          |                             |
  |-- line in the chat; trace                          |                             |
  |-- start the process; it reads CLAUDE.md, and the sheet, through the profile's links if it has them
```

<a id="calls"></a>

## The builder's calls

Marked *(my call)* where they are made above:

1. No list of packs beyond the three.
2. Withdrawn after the final review: a profile Agentic Works makes was to get the three installed; it shares
   `~/.claude`'s plugins, so it gets no installs of its own.
3. Install's states and messages; installing chooses nothing, except for a chat whose own pack was missing.
4. What is installed is read from the program's plugin list, kept for the window, read again on a card's opening
   and after Install; a list that fails or takes over 10 seconds marks nothing as missing.
5. The walkthrough step opens a list instead of carrying links; the Get started page has the step too.
6. One default for both kinds of tab.
7. pstack's card shows its last skill, not phases; None shows nothing above the line.
8. The pill's text for each case, `no skill pack` included.
9. A chat with no record (from before this, reopened from Sessions) starts with the default, and is told nothing.
10. A tab moved between Claude and Codex or to another profile keeps its pack, or works without it where it is
    missing.
11. A message sent during a restart waits; a failed restart leaves the conversation and starts with the pack at the
    next message; with no command list yet, the pill shows the chosen pack as not yet confirmed.
12. Codex: the pill shows the pack handed over; a pack with no Codex plugin is "not for Codex"; Install for Codex
    runs `codex plugin marketplace add` and `codex plugin add`; the packs go in one `configOverrides` string.
13. On Codex, until Trivialpowers' Codex plugin is renamed, `superpowers@superpowers-dev` counts as Trivialpowers, and
    a Codex chat is told the entry skill as Codex names it.
14. Every install leaves only Trivialpowers on where it was installed, and the installer does so again on each re-run.
15. An install never falls back to the user's own configuration.
16. Headless runs (topic, catalog) get no pack.
17. The words of the background-work line, and the removal of the "Not in a trivialpowers workflow" line.

[pstack's model sheet](#models), added afterwards:

18. The sheet is written as a Claude chat's process starts with pstack, not when pstack is installed.
19. Every role `inherit-parent`, features, refactoring and swarm workers too, which so leave pstack's Opus for the
    chat's own model; arena's runners and interrogate's reviewers keep pstack's three lanes; arena's judge pool has
    one entry.
20. One paragraph of the sheet's own, with no colon, after pstack's: who it was written for, and that `/setup-pstack`
    changes it.
21. A profile's folder that Agentic Works made gets the sheet and the line in `~/.claude`, with links to both at once;
    one whose `CLAUDE.md` is not yet `~/.claude`'s waits for its next start. A folder of the user's own gets the sheet
    in it, unless its `CLAUDE.md` links `~/.claude`'s; one linked outside both folders is left alone.
22. A sheet, or an import of one in any spelling, counts as one; files made are mode 600; a `CLAUDE.md` that can't
    take the line takes the sheet back.
23. The line after a blank line; a `CLAUDE.md` ending inside a code block or an HTML block left open (those a blank
    line does not end), or not a plain file, left alone.
24. The chat says it once, with the paths, the file the line went in where `CLAUDE.md` is a link, and the command as
    `/pstack:setup-pstack`; where a profile's link could not be made, it says the next chat started on the profile has
    it; the trace says why a sheet was not written.
25. Codex chats get no sheet.
26. Everyone who picks pstack gets it, whatever other agents they have; the way back is to delete the sheet and keep
    its line.

[tstack](#tstack), designed afterwards:

27. None stays last, below Trivialpowers.
28. A test after a bug fix is tstack's, the repository's way; none where the repository has no tests for that code.
29. A refactoring is pinned by the repository's tests or a run, never by a new test first.
30. The engineer's own ask (a test first, a plan in a file) wins over tstack's rules.
31. tstack's line, Superpowers' new line and the step's words; VS Code's walkthrough names Trivialpowers or the
    company's pack.
32. The walkthrough's list opens on the pack new chats get now.
33. The pill and the card treat tstack as pstack.
34. A switch between pstack and tstack tells the agent what changed, not that skills are gone.
35. The company file's `skillPack.default`: its name and shape, any pack or none; Not Now picks nothing. (Sean
    decided that a pick made before the file named a default gives way to it once.)
36. A plan file a pstack run works from stays outside the repository.
37. No working log in the repository either; edits to the repository's own docs that a change needs still go in.
38. The rules hold for subagents, and go with each handoff to another agent.
39. The rules are given as the user's own instructions, since pstack's start text yields only to those.
40. Codex is denied the `tdd` skill too, where its `skills.config` can do it for one process.
41. A pick made while the company file names a default wins even after the file names another, so a pick gives way
    at most once; the line said when one does.

Settled while planning the build (2026-12-07), from the check in [What was tried](#tried), 11:

42. **On Claude, tstack's rules come from two hooks in the chat's own process settings**:
    - A `SessionStart` command hook with no matcher, so it runs at a start, a resume, `/clear` and a compaction.
    - A `SubagentStart` one.

    Each prints the rules as its additional context, with `printf '%s' '<JSON>'`. Not used:
    - the SDK's own `hooks` option, which was not called at a start or a resume;
    - a system prompt, which is recorded;
    - the `<skill_pack>` block, which reaches neither a compaction inside a turn nor a subagent.

    A resume gives the rules again, so a chat restarted often carries a copy for each restart until its next
    compaction. That is simpler than keeping what a transcript holds, and it covers a chat from before the packs.
43. **The deny stays beside the rules.** It refuses the model's call of `pstack:tdd`, in the chat and in its subagents.
    The skill stays in the list the model sees. A `/pstack:tdd` the engineer types runs.
44. **On Codex, the rules go in the `<skill_pack>` block with every message of a tstack chat**, the first included,
    framed as the user's ("on the user's behalf"). Each process also gets `skills.config` with `pstack:tdd` off.
    - Why every message: Codex runs a process for each turn and compacts without telling the extension.
    - Not used: Codex's own hooks (0.159.0 has them, behind a feature, untried), and `developer_instructions`, which
      replaces the user's own.
45. **The words.** The rules (`TSTACK_RULES` in `skillPacks.js`, given in full in
    [How tstack's rules reach the agent](#tstack-rules)), and the switch tellings: "[From the editor, not from the
    user: this chat's skill pack is now tstack. pstack stays on, with tstack's rules from now on.]" and "[… is now
    pstack. pstack stays on, and tstack's rules no longer hold.]".
46. **How a pick is kept with the company file**:
    - `perch.skillPack.default` holds the pick. `perch.skillPack.under` holds what the company file named when the pick
      was made: `''` for nothing, missing for a pick from before this build.
    - A pick gives way when a new chat is made (`addSession`): both keys are cleared, and the line is said in that chat.
    - A pick that is the company's own pack gives way to nothing.
47. **The installer's check against `skillPacks.js`** compares the packs that are plugins of their own as sets, since
    `PACKS` is in the list's order now and the script keeps its install order.
48. **The Get started page's line names the company's pack** (`{{skillPack}}` in the step's details), or "no skill
    pack" for `none`. The details are the same for every engineer of a company, so they name the company's pack, not
    a pick.
49. **An unsent message tells nothing.** A message that would carry only file chips whose files are gone is not sent
    ("N files not found, so nothing was sent"). It carries neither a switch telling nor, on Codex, tstack's rules, and
    the telling waits for the next message that is sent.
50. **The walkthrough's list opens on the default**: the user's pick, else the company's, else Trivialpowers. Picking a
    pack that isn't installed installs it behind a notification, then the list comes again, on the pack just picked.
    An Enter that matches no row leaves it open, as before.
51. **Where the give-way line is said.** It goes into the new chat's transcript, ahead of its "not installed" line. It
    applies to any chat made new or resumed from the history. A tab restored when the window opens never takes it.
52. **The process's own settings stay.** A tstack chat's deny and hooks are added after the process's own permissions
    and hooks (`mergeSettings` in `claudeAgent.js`), never in their place.
53. **The company file's pack ids are a list of their own** in `company.js` (`SKILL_PACK_IDS`), held to `PACKS` by a
    test. The file's two copies, at the root and in the Agents part, cannot both reach `skillPacks.js`.
54. **A chat's pack by its session** ([Kept by its session](#kept), 2026-12-11): in the window's workspace state, the
    500 last changed, each with what its conversation was last told of. A fork from the Sessions list takes the
    original's pack.
55. **What each pack is** ([above](#about), 2026-12-26): of the pointer and the arrow keys, the last one used counts; VS
    Code's walkthrough list keeps its short lines; the card scrolls in a view too short for it, and is measured afresh
    each time it opens.

<a id="builder"></a>

## Left to the builder

- How the agent is told (note 520 left two ways: a block after the user's text cut off as `<ide_context>` is, or
  context from a hook Agentic Works answers), for Claude and for Codex. *(Built: a `<skill_pack>` block after
  everything the message sends, cut off where the transcript and a thread's name are read, for both; the words begin
  "From the editor, not from the user:".)*
- Restart, or switching the running process without one (520, What was tried, 7). *(Built: a restart, idle at
  once, busy when the turn and the messages queued behind it end.)*
- Where the chat's pack and the default are kept, and their shape. *(Built: the pack and what the agent was last told
  with the tab's kept state, and by the chat's session in the window's state, `perch.packBySession.v1`
  ([Kept by its session](#kept)); the default in the extension's global state, `perch.skillPack.default`, on this
  machine.)*
- How Codex is handed a per-process plugin setting. *(Built: a raw `--config` string, `codexOverride`; [Codex](#codex).)*
- Words on the walkthrough list's rows. *(Built: [The walkthrough](#walkthrough).)*
- The card closing a moment after the pointer leaves the pill. *(Built: a quarter of a second; [The pill and its
  card](#card).)*
- How the phases are read from a Codex turn. *(Built: [Codex](#codex).)*

<a id="open"></a>

## Still open

| What | Why it is open |
| --- | --- |
| Trivialpowers' Codex plugin name | Renamed in the Trivialpowers repo, outside this one, before Codex tabs can tell it from Superpowers: it is `superpowers@superpowers-dev` now ([tried](#tried), 8). Until then the marketplace name stands in. |
| Superpowers' Codex plugin id | Not known: it comes from OpenAI's marketplace, not added ([tried](#tried), 8). Until it is, Superpowers is "not for Codex" and the installer skips it. |
| A real Codex turn with the override | Only what a process loads was checked ([tried](#tried), 9), not a turn: it needs a model and a sign-in. |
| A real Claude turn after a switch | The agent following the pack it was told about was not run with a model. |
| open-pstack | Settled: plugin `pstack`, entry skill `pstack:poteto-mode`, a Codex plugin too ([tried](#tried), 6). Whether it tracks Cursor's pstack closely is not known. |
| Superpowers' start-up hook on a resumed chat | Untried (520). On Claude Code its entry skill is settled ([tried](#tried), 3). |
| A switch-on mid-chat | Seen to work once (520): the pack's start-up instructions are not given to a resumed chat. |
| An Install's take-up racing a list read | A plugin list read that lands while an Install turns the other packs off can clear a waiting chat's missing pack without restarting it; that chat then runs without the pack, though its card shows it chosen and installed, until its next process starts. Found by the final review's re-check; not fixed. |
| A pick before signing in again | A switch clears a pending re-login, so after a refused login a pick made before Sign In starts a process with the refused login, and the next message is refused again. Found by the re-check; not fixed. |
| The line for what loaded | A chat started before the plugin list is known, whose pack is not installed, says a stronger setting may have decided, not that the pack is missing. Found by the re-check; not fixed. |
| A resume that fails after the command list | If Claude Code answers its command list before a resumed chat fails, the failure shows as the process's own error, not as a failed switch. Untried. |
| One slash menu for every Claude tab | The command list is kept per program, not per tab, so a tab with no pack can offer another tab's `/pstack:` commands. Left as it was. |
| pstack's sheet for Codex chats | A Codex chat handed pstack still runs on pstack's defaults, which send its work to Claude (through Claude's command line) and Gemini. pstack's sheet for Codex lives in `AGENTS.md`, between markers. Not built. |
| `claude` in a terminal | Has the sheet only where a pstack chat in Agentic Works has run on that folder, and has pstack only where the user turned it on ([Installing](#install)). |
| Arena's cross-judge | Must be another agent; on this sheet arena picks its base alone, and says so. |
| The sheet in every chat | `CLAUDE.md` imports it, so every Claude chat and terminal session on that folder carries its few lines, whatever its pack, as with pstack's own setup. |
| A real pstack turn on the sheet | Not run: pstack following `inherit-parent` through a bug fix needs a model and a sign-in. Only the files, and the chat's start, were checked. |
| pstack's roles are 1.22.0's | pstack is installed from its marketplace, unpinned, and has retired roles before. A role it adds later is not in the sheet, so it runs on its default agent, and the sheet is not looked at again. A role it retires is dropped by its setup. |
| Two windows at once | The window that finds the sheet just made by another starts its process at once, maybe before the other has added the line: that one chat may start without it. |
| A block left open inside a list item | A code block left open at the end of a list item is taken for one at the top level, so that `CLAUDE.md` is left alone, though the line would have been read there. The trace says why. |
| A sheet whose line is gone | A sheet whose line the user later takes out, or moves where it is not read, is not looked at again: pstack then runs on its defaults, as on the way back, with nothing said. |
| pstack's own words, under tstack | tstack's rules override pstack's playbooks and skills, which still say a failing test first and a plan under `docs/`. A model usually follows the more specific instruction, but it isn't guaranteed. A fork would take the words out, and every pstack release would then have to be merged into it. |
| The rules, stopped by a setting | A user's `disableAllHooks`, and likely a managed `allowManagedHooksOnly`, stops tstack's hooks on Claude. The deny still applies, and nothing in the chat shows that the rules are missing. |
| The rules' cost on Codex | A Codex tstack chat sends the rules, about 1,300 characters (some 300 tokens), with every message, until Codex compacts. |
| tstack on Codex | `skills.config` turned `pstack:tdd` off in the app server's list ([tried](#tried), 11), but a turn with it was not run. The rules go with every message (call 44); Codex's own hooks, which would match Claude's way, were not tried. |
| The deny, unseen | On Claude, the deny refuses the call but leaves `pstack:tdd` in the skills listed to the model, so a model may try it and be refused once; the rules say not to. |
| Copies after restarts | A tstack Claude chat gets the rules again at each resume (call 42): a few hundred tokens a restart, until its next compaction. |
| The deny, outranked | A setting stronger than the chat's (one an organization manages) may allow what the deny refuses. The rules still say not to use the `tdd` skill. |
| A company default of none, in the give-way line | It reads "New chats now start with None, the pack your company picked, …". |
| A tab from before the packs, restored while a pick waits to give way | It starts on the company's pack without the line; the next new chat says it. |
| A chat with no record, reopened | A chat last used before the record was built (2026-12-11), or in another window, starts with the default, not the pack its process ran. Reading that from its transcript ("or per transcript") is not built. |
| A Claude chat that moved to Codex | Its Claude session's record keeps the pack it had when it moved. A pick made on Codex reaches the Claude session's record only when the tab is back on that session. |
| Two windows and the give-way | A second window can say the line again, in the moment before VS Code passes the cleared pick to it. |
| An Install's trace from tstack's row | The output's trace says "skill pack tstack" while it installs pstack's plugin. |
| The rules without pstack | Where the plugin list is not known and pstack's plugin is in fact missing, a tstack chat's process has the rules but no pstack. The line for what loaded then names a stronger setting ([The line for what loaded](#open), above). |
| Agentic Works' own read of Codex's list | `readInstalled` still reads Codex's whole list, within its 10 s: where Codex's copy of its remote catalog is missing or over 3 hours old, the read is stopped mid-download and fails, so the card's rows lack "not installed" ([tried](#tried), 12). Reading the packs' marketplaces alone, as the installer does, would answer at once, but any marketplace counts ([The packs](#packs)): a pack's plugin from another (Superpowers' own, from OpenAI's) would no longer be seen, so it would not be turned off for a chat on another pack. Not changed. |

<a id="checked"></a>

## How it was checked

- Tests, run with `make test`: the pack table and which installed plugin is which; the settings for each choice; the
  default following the last pick; a chat's pack kept through reload, reopen and a move; a missing default giving a
  chat without a pack and its line; Install's states; the card's rows, keyboard and staying open; the pill's text for
  each case; the telling, once, never shown as the user's; the installer's step and its drift from `skillPacks.js`.
  (`test/package.test.js` needs a built `.vsix`; `make package` was not run on this branch.)
- tstack, built on `works7` (2026-12-07):
  - Tests: `parts/agents/test/skillPacks.test.js`, `host.test.js`, `page.test.js`, `claudeAgent.test.js` and
    `codexBedrock.test.js`, and at the root `test/company.test.js`, `test/getStarted.test.js`,
    `test/stepDetails.test.js` and `test/manifest.test.js`. Root `make test` passes.
  - Mutation checks, each of which made a test fail: the Codex skill override left out; the model sheet given to
    pstack only; an Install's take-up writing the default; a busy chat taking up the Install's pack in place of its
    own; the pick's `under` stored as none; the pill testing `pstack` alone.
  - Not done: a real turn with a model on tstack, on Claude and on Codex; and a look in VS Code at the walkthrough
    list opening on the default, the card's tstack row, and the give-way line.
- Reviews: each task, then the whole branch; its findings were fixed in one wave and checked again, and what that
  check found is in [Still open](#open).
- Not done: a run against Claude Code and Codex with all three packs installed and a model, with a switch mid-chat
  and the agent following the pack; and a look in VS Code at the walkthrough step, the card on a Claude and a Codex
  tab, and Install on a missing pack.
- [pstack's model sheet](#models), in temporary folders only:
  - `test/pstackModels.test.js` covers:
    - the sheet's text and roles, and no colon outside the role rows;
    - the import check, in each spelling, and a code block or an HTML block left open;
    - the default folder: the blank line before the line, after a paragraph, an HTML block and a table, and a home
      reached through a link;
    - a profile's folder Agentic Works made: linked, unlinked, not yet linked, its own sheet, no `~/.claude`, and links
      that can't be made. Three of them (unlinked with the user's older `CLAUDE.md`, no `CLAUDE.md` at all, and links
      that failed) are then given to the real `prepareFolder`, as the profile's next start would: the user's file stays
      whole, and the links are made;
    - a folder of the user's own, with a link within it, to `~/.claude` and elsewhere, and a dotfiles link;
    - a sheet already there, and the way back;
    - the refusals: a folder where `CLAUDE.md` should be, a link to nothing, a pipe, a code block or HTML comment left
      open at the end, and a `CLAUDE.md` that can't be written;
    - the chat's line: plain, through a link, a path outside the home, and a profile's link that failed.

    Each new case was also run against a broken copy of the module, and failed there.
  - `test/host.test.js` covers a Claude chat handed pstack: the sheet is written before its process starts, and the
    chat says so once. Another pack, a Codex chat and a second chat write nothing. A failure starts the chat as ever and
    is traced. With the call taken out, this test fails.
  - A review of the first commit found that a profile's folder could lose the user's `CLAUDE.md` at its next start, or
    the line; that a line right after an HTML block or a table is not read; and that the way back this note gave did not
    work inside Agentic Works. The second commit fixes these, and the smaller findings: a refusal's words, the file the
    chat names, a pipe, the colon, more spellings of an import, and the command's name. The same reviewer's re-check
    of it found the chat's line wrong where a profile's link fails, an HTML block left open still taking the line, and
    two places where this note said more than the code and tests do. The third commit fixes those.
- [Kept by its session](#kept), on works3 (2026-12-11):
  - Before the fix, read from Sean's window, read-only: the tabs' saved records before and after the Dec 10 restart,
    the extension host's logs, and the packs each chat's transcript shows its processes loaded. After his restart of
    the extensions, the process of a Trivialpowers chat was seen handed Trivialpowers.
  - `parts/agents/test/host.test.js` ("a chat's pack kept with its session, past its tab"): a tstack chat, its tab
    closed and the window reloaded with Trivialpowers the default, is handed tstack when reopened from Sessions and
    told nothing; opened by its id and forked from the list, the same; a chat switched and closed before its next
    message is told of the switch; a session with no record gets the default; one record more than 500 lets the oldest
    go; a tab saved by the build before, restored and closed at once, keeps its pack. It failed before the fix (handed
    the default), and its last case before the record was written as a tab closes.
  - Mutation checks, each of which made it fail: the fork not given the original's pack; the record's told-of pack
    left out; no limit of 500.
  - The Agents part's `npm run -s test:offline`, and the root's tests.
- [What each pack is](#about), on pack-lines (2026-12-26):
  - `parts/agents/test/page.test.js`: a row's words as the pointer moves onto it, off the rows and off the card; over a
    card drawn again; with the arrow keys; after a closing; for a pick that waits and for no pack; and where the card
    opens. `skillPacks.test.js` holds the words, and `host.test.js` what Get started is sent.
  - In Chrome, with the page itself: three lines at most in a view 300 px wide or more (four at 240), and no row or edge
    of the card moved over all five rows, at 240, 300, 760 and 1,200 px wide, and at 330 and 230 px high. An arrow key
    counts over a pointer that rests, though the row drawn again under it is told of the pointer.
  - 28 mutation checks, each of which made a test fail. That the card closes as the pointer leaves it had no test
    before.
