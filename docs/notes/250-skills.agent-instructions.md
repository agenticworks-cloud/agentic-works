# 250 — Where agents' instructions come from

A survey, 2026-12-02, of the instructions Claude and Codex read on Sean's desktop, with main at 24a2b9e and the
company's build of Agentic Works installed. For each one: where it is, who put it there, and where it should come
from: Agentic Works, the company layer on top of it, or the user. The survey changed no code. The
[recommendation](#recommendation) is my call; its first item is [designed](#design) with Sean, approved by him, and
[built](#built) on branch works2, then merged and released in 1.1.33. Its rule was agreed by Sean on 2026-12-12, with
[where a new skill goes](#new-skill), added on `works3` (2026-12-12), merged locally into main in `f918aec5` and
included in 1.1.41.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, in order |
| [How it was surveyed](#method) | |
| [The layers](#layers) | What Claude and Codex read, and when |
| [What is there now](#now) | Each instruction, who put it there, where it should come from |
| [The memory](#memory) | What earlier sessions saved, by subject |
| [Gaps](#gaps) | |
| [Recommendation](#recommendation) | Who ships what, and in what order |
| [What a new user gets](#new-user) | Before and after the recommendation |
| [Where a new skill goes](#new-skill) | By what it's about: Agentic Works', the company's or one person's; and what isn't a skill |
| [Design](#design) | Recommendation 1, with PRs and commits too: approved |
| [Built](#built) | What was built on works2 and where, the build's calls, what is still open |

<a id="asked"></a>

## Asked

Sean, 2026-12-02, in order:

1. "the ask link on the footer of tabs in the middle window, when it's clicked, it show latest change summary. where
   do we keep the prompt for this?" Answered: in each part's own code ([note 224](224-tab.open-chat.md#the-prompt)).
2. "i see, so the prompts are coming from js files"
3. "so far, we have been adding prompts to layers of memory like ~/.claude.md. check what we have put and where they
   should come from, agentic works or [his company's build]". Answered in chat.
4. "create a new docs/notes with that and what's your recommendation?"
5. "after this, a new [his company's build] or agentic works will work, without a new user adding prompts to memory,
   right?" Answered in chat, then here: [What a new user gets](#new-user).
6. "yes": to adding that answer here, to the Teams line in his `~/.claude/CLAUDE.md` (recommendation 5), and to
   starting recommendation 1, its design first.
7. Asked about the last time he asked an agent about something open in Agentic Works: "on teams, asking about "what
   is his ask?"".
8. To the playback of what it's for, and that "his" must work as well as "the chat": "looks good".
9. Asked whether a PR or commit looked at last should be remembered once he clicks away: "once you click away? what
   do you mean". Told it means another file clicked, or the tab closed or covered, while a chat, ticket or page keeps
   a copy of the last one: "yes".
10. To the playback of what it covers (chat, ticket, page, PR, commit) and how the agent behaves: "looks good".
11. Asked, with two answers to pick from, what happens to a part's copies when the part is switched off: "Switching
    off deletes them", the one recommended ([A part switched off](#design-off)).
12. To the design handed over with the builder's calls, and the point that call 10 (uninstalling leaves the skill and
    the copies) sits awkwardly beside 11, now that main has an uninstall hook: "do as you recommend". The design is
    approved, with call 10 changed: uninstalling removes them.

Sean, 2026-12-12, in a chat in the works folder:

13. Told why another chat's card had asked him ("Dangerous rm operation on working directory or its ancestor": that
    chat's shell was inside the folder it deleted), and offered a line for the works folder's `CLAUDE.md`: "can i do
    it as a skill in works?" Told a skill fits it worst, since its body is read only when a request matches its
    description, and a setting best.
14. "i mentioned of skill as we have no skill around works or [his company's build], and in the future we may want
    to add more skill? what's your opinion?"
15. "so what do you suggest?" Suggested: the setting, no skills folder in the works folder, the
    [rule](#recommendation) marked agreed, and [Where a new skill goes](#new-skill) written down: "ok".

<a id="method"></a>

## How it was surveyed

Read on the desktop, with nothing changed: `~/.claude/` (`CLAUDE.md`, skills, hooks, settings and every project's
memory folder), `~/.codex/` (config, skills and its memory database), `~/.agents/skills/`, `~/.config/agentic-works/`,
the works folder, `/etc` for a managed policy, and the files the parts write for agents (`~/.cache/agentic-works/`; an
older version's `~/.jay/` and `~/.chirp/`). Each one was traced to what wrote it: this repo at 24a2b9e (the parts'
READMEs and notes, `src/skills.js`), or the company's own repo (its installer, company file and skill). Settings,
environment variables and permissions are configuration, not instructions, and are left out.

<a id="layers"></a>

## The layers

| Layer | Claude Code | Codex | Read |
| --- | --- | --- | --- |
| The user's own | `~/.claude/CLAUDE.md` | `~/.codex/AGENTS.md` | in every session |
| A folder's | `CLAUDE.md` in the folder and those above it | `AGENTS.md` | in sessions in that folder |
| Skills | `~/.claude/skills/<id>/` | `~/.agents/skills/<id>/` | the description in every session; the body when a request matches it |
| Memory | `~/.claude/projects/<folder>/memory/` | its own memory | in sessions started in that folder |
| Hooks | `hooks` in `~/.claude/settings.json` | none here | code, run after a tool call |
| MCP servers | each server's own instructions | not checked | in sessions the server is in |
| IDE context | Agentic Works' tabs, with IDE context on, add the file in front; for a ticket, page or Teams tab, that's the part's file for it | the same | with each message |
| In code | the Ask link's sentence naming the item, a prompt until 2026-12-05 ([note 224](224-tab.open-chat.md#the-sentence-naming-the-item)) | the same | with a new Ask chat's first message (until then, on a click) |

Agentic Works writes into one of these: the skills folders, with the company file's skills (`src/skills.js`). It adds
the IDE context and the Ask chats' sentence naming the item. Everything else in a tab is the vendor's own, unchanged
([note 210](210-agents.purpose.md)). Since the survey it also writes its own skills there ([Built](#built)) and, for a
Claude chat handed pstack or tstack, a model sheet, with the line in `~/.claude/CLAUDE.md` that imports it (1.1.38,
[note 251](251-skills.packs.md#models)). It adds hooks too: the secret check's, in `~/.claude/settings.json` (1.1.33,
[note 720](720-secrets.tool-output.md); since 2026-12-23 only while the check is on somewhere), and, for a Claude tab's
process alone, tstack's rules (1.1.38, [note 251](251-skills.packs.md#tstack-rules)) and the company file's own hooks
(1.1.47, [note 820](820-company.hooks.md)). A message can also carry what the chat is told when its skill pack is
switched ([note 251](251-skills.packs.md#switch)), the files a search found for it (1.1.42,
[note 241](241-search.across-repos.md#step-4-the-file-list-with-each-message)) and, in an Ask chat, the item's TL;DR
(1.1.47, [note 630](630-needs-you.ready-ahead.md)).

<a id="now"></a>

## What is there now

| # | What | Where | Put there by | Should come from |
| --- | --- | --- | --- | --- |
| 1 | Jira: "this ticket", "this issue" or "the epic" without a key means `~/.cache/agentic-works/current.jira` (an older version's line named `~/.jay/current.jira`; the items skill lists both) | `~/.claude/CLAUDE.md` | Sean, by hand, as the Jira part asks ([note 410](410-jira.design.md): "Sean adds one line to `~/.claude/CLAUDE.md` himself. jay never writes it.") | Agentic Works |
| 2 | Confluence: "this page" without a link means `~/.cache/agentic-works/current.confluence` (an older version's line named `~/.jay/current.confluence`; the items skill lists both) | `~/.claude/CLAUDE.md` | Sean, by hand ([the Jira part's note 420](420-confluence.design.md)) | Agentic Works |
| 3 | Teams: "the chat", "this conversation" or "the thread" without a name means `~/.cache/agentic-works/current.teams` (an older version's line named `~/.chirp/current.teams`; the items skill lists both) | **nowhere** at the survey; in `~/.claude/CLAUDE.md` since, by hand ([recommendation](#recommendation) 5) | [The Teams part's note 312](312-teams.setup.md), step 3, gives the line; the Teams part still writes the file | Agentic Works |
| 4 | A naming rule for one of the company's repos: call the company's build by its own name there | `~/.claude/CLAUDE.md` | Sean | The company: that repo's own `CLAUDE.md` (and an `AGENTS.md`) |
| 5 | The company's Teams skill, `ms365-teams`: how to send with its Microsoft 365 MCP server, and a bug in that server to work around | `~/.claude/skills/` and `~/.agents/skills/` | Agentic Works' skills pass, from the company file's `skills`, recorded in `~/.config/agentic-works/skills.json`; the same bytes as the company repo's copy | The company ✔ |
| 6 | The works folder's starter `CLAUDE.md`: "This folder is yours to try … in" | `~/works/CLAUDE.md` | The company's installer, once, into an empty folder, never again | The company ✔, with two catches ([gaps](#gaps) 3 and 4) |
| 7 | The PR-origin hook: after `gh pr create`, it adds a hidden record of the session that made the PR (code, not text) | `~/.claude/hooks/pr-origin.js`, and a `PostToolUse` entry in `~/.claude/settings.json` with `KESTREL_MACHINE=desktop` | Sean, by hand, as the [PRs part's README](../../parts/pull-requests/README.md) says; the same bytes as `parts/pull-requests/hooks/pr-origin.js` | Agentic Works |
| 8 | What earlier sessions learned | another project's memory folder | earlier sessions | Split by subject ([The memory](#memory)) |
| 9 | Each MCP server's own instructions, such as the Microsoft 365 server's "never write without explicit user instruction" | the servers | The company file lists the servers; Connect Your Tools adds them to Claude Code | The company ✔ |
| 10 | The Ask link's prompts (since 2026-12-05, a sentence naming the item: [note 224](224-tab.open-chat.md#the-sentence-naming-the-item)) | each part's `src/` | Agentic Works | Agentic Works ✔ |
| 11 | Sean's workflow skills: his fork of Superpowers, with his own rules | a plugin, from a folder of his | Sean | Sean ✔ |

Nothing was found in a managed policy (`/etc/claude-code`), in `~/.codex/AGENTS.md`, in Codex's memory, or in the
memory folders of the works folder, of this repo and of the company's repo.

Since the survey, on 2026-12-18 and at Sean's word: rows 1 to 3 are one line, which names the items skill, and row 7's
copy was made again from the new file ([note 131](131-folders-under-one-name.md#what-waited-on-sean)).

<a id="memory"></a>

## The memory

Claude Code keeps memory per folder a session starts in, and reads it only there. On this desktop all of it is in the
folder of another of Sean's projects, where the sessions that saved it were started. Sessions in the works folder, in
this repo or in the company's repo read none of it: their memory folders are empty.

| Subject | What | Should be in |
| --- | --- | --- |
| Agentic Works | Its public-repo rules: no company names, no old name, "Acme Works" in tests, Sean's quotes trimmed of company words. A long entry (813 lines) of worktrees, releases and decisions. VS Code windows and trust (already in [note 810](810-install.installer.md)). The macOS privacy-prompt freeze (fixed in 1.1.13). The test reset that keeps the GitHub login. A stale entry for perch as an extension of its own | This repo: the rules in its own instructions file ([recommendation](#recommendation) 3), the facts in its notes; the stale entry deleted |
| The company's build | Release, pin and republish steps; building its hub image; its mail rejecting `.html` attachments; the Microsoft 365 server's mention bug (already in its Teams skill) | The company's repo, in its docs |
| Sean's own | His GitHub accounts, his domains, his test Mac's rules, his other projects, a review he did | Memory, as now |

<a id="gaps"></a>

## Gaps

1. **The Teams line is missing.** "The chat" in the Claude Code panel or its CLI doesn't find
   `~/.cache/agentic-works/current.teams`. Agentic Works' tabs still get the conversation in front through their IDE
   context, but not the last one once another file is in front. Added to Sean's file by hand the same day, until
   recommendation 1 ships: released in 1.1.33.
2. **Codex reads none of the lines added by hand.** They are in `~/.claude/CLAUDE.md` only, and there is no
   `~/.codex/AGENTS.md`. The Jira part's note names the Claude Code panel, its CLI and Cursor's own rules, not Codex.
   Codex does get the company's skill: the skills pass copies it to both folders. Since 1.1.33 it gets Agentic Works'
   own the same way, which does what the lines do.
3. **The starter has no `AGENTS.md`,** so a Codex tab in the works folder doesn't read it, though it says "ask in a
   Claude or Codex tab".
4. **Copies made by hand go stale.** The starter here is an older installer's (it names Agentic Works where today's
   names the company's build), and the installer never writes it again. The hook is a copy of this repo's, and a
   release that changes it doesn't reach it. The lines are copies of the parts' READMEs.
5. **The memory is read only where it isn't needed** ([The memory](#memory)).
6. **A rule for one repo is in every session's context** (row 4).

<a id="recommendation"></a>

## Recommendation

*(My call, 2026-12-02. The rule agreed by Sean on 2026-12-12, [Asked](#asked) 15; for skills, see
[Where a new skill goes](#new-skill).)* The rule: **whoever writes what an instruction points at ships the
instruction.** Agentic Works ships the instructions about its own files and features. The company layer ships those
about its servers, its installer's folder and its repos. The user's own files keep only the user's own preferences.

1. **Agentic Works ships the three "in front" lines as a skill of its own** (rows 1 to 3), through the skills pass it
   already has. One skill: when the user says "this ticket" (or "this issue", "the epic"), "this page", or "the chat"
   (or "this conversation", "the thread") without naming one, read the part's file; change Jira or Confluence, or
   send in Teams, only when told. [Designed](#design) below, with PRs and commits added and any way of pointing at an
   item, and [built](#built) on works2 (released in 1.1.33; its acceptance round hasn't run). Where the build
   differs from the first design, the design was changed to the build.
   - *Why a skill.* The pass copies to Claude's skills folder and to Codex's, so Codex gets it too (gap 2). It comes
     with each release, so it doesn't go stale (gap 4), and the pass already tells its own copy from one the user has
     edited. Nothing writes `~/.claude/CLAUDE.md`, as the parts' notes decided (since 1.1.38 pstack's model sheet does
     add its own line there: [note 251](251-skills.packs.md#models)). And its body is read only when it's needed, while
     a line in `CLAUDE.md` is in every session.
   - *What it needs* (done: [Built](#built)). The pass ran then only with a valid company file. It would also run for
     Agentic Works' own skills without one, and a missing company file would still remove none of the company's. A
     company skill must not be able to take the same id (the design drops it, with a note).
   - *The risk.* A skill is used when a request matches its description; a `CLAUDE.md` line is always there. So ship
     it, try it in each place it must work (the design's [acceptance](#design-acceptance) round), and only then take
     the lines out of `~/.claude/CLAUDE.md`. Until then both can stay: they say the same thing.
   - *Notes to change.* The Jira part's notes 410 and 420 and its README, and the Teams part's notes 310 and 312:
     "add this line" becomes "Agentic Works installs a skill; for an agent that doesn't read skills, such as
     Cursor's own, add this line". The company's own Teams setup page also tells users to add the line.
   - *Not chosen.* Writing into `~/.claude/CLAUDE.md`: it's the user's file, and the parts decided against it.
     Adding the lines to the prompt of Agentic Works' tabs: it reaches only those tabs, and a tab's instructions are
     the vendor's own. One `@` import line in `~/.claude/CLAUDE.md`: still a step by hand, and for Claude only.
2. **Agentic Works installs and updates the PR-origin hook** (row 7), instead of a copy made by hand. It keeps its
   own copy of the hook current, as the skills pass does, and asks once before adding it to
   `~/.claude/settings.json`; a setting names the machine. A hook is code that runs after every Bash call in every
   Claude session, so asking first matters more than for a skill. It's less urgent: the copy here is today's.
3. **This repo gets its own instructions file**: an `AGENTS.md` at the root with the public-repo rules (no company
   names, no old name, "Acme Works" in tests and examples; the two guard tests check the names), where worktrees go,
   and `make test`; and a `CLAUDE.md` beside it that imports it (`@AGENTS.md`), so Claude and Codex read the same
   file. Today an agent that starts here learns the rules only when `make test` fails.
4. **The company layer, in its own repo**: keep the Teams skill in the company file; have the installer write the
   starter as an `AGENTS.md` too (gap 3); move the naming rule (row 4) into that repo's `CLAUDE.md` and an
   `AGENTS.md`; move its facts out of memory into its docs.
5. **The user's own files** keep only the user's preferences. Until 1 ships, add the Teams line to
   `~/.claude/CLAUDE.md` (gap 1). After 1 and 4, rows 1 to 4 come out of it. The memory: Agentic Works' and the
   company's subjects move as above, the stale perch entry goes, and the personal ones stay. The starter in the works
   folder: refresh or delete it by hand.

**Order:** the Teams line now, by hand. Then 1: it fixes gaps 1, 2 and 4 for every user, not only on this desktop.
Then 3, with 1 or alone; 4, as one pull request in the company's repo; the memory; and 2 when the PRs part is next
changed.

<a id="new-user"></a>

## What a new user gets

A new user, of Agentic Works alone or of the company's build, needs no instructions added by hand once
recommendations 1 and 4 are built, and 2 for the hook. Not at the survey: the lines came only by pasting them from the
parts' READMEs. Recommendation 1 is built ([Built](#built)) and released in 1.1.33: the skill is what the table's
"After" column gives for Agentic Works' own items, and Sean's lines stay until the [acceptance](#design-acceptance)
round passes. 2 and 4 are not built.

| | At the survey | After 1, 2 and 4 |
| --- | --- | --- |
| "This ticket", "this page", "the chat", with the item in front, in Agentic Works' tabs | The IDE context names the item's file | The same |
| The same words once another file is in front, or in the Claude Code panel or its CLI | Only if the user pastes the lines | The skill (1) |
| The same words in Codex | The IDE context only, in Agentic Works' tabs | The skill (1) |
| The company's skills and MCP servers | From the company file | The same |
| The works folder's starter | Claude only | Claude and Codex (4) |
| The PR-origin hook | By hand; without it, the chat that made a PR is found by its transcripts, on that machine only ([note 224](224-tab.open-chat.md)) | Agentic Works installs it after one yes (2) |
| Sean's memory | Not needed: it's knowledge for building Agentic Works and the company's build, not for using them | The same; what developers need is in the two repos (3, 4) |

What still isn't automatic after them:

- **The skill is read only when a request matches its description.** Sean's lines stay until the design's
  [acceptance](#design-acceptance) round passes. If it doesn't, another route is needed
  ([recommendation](#recommendation) 1, *Not chosen*).
- **Cursor's own agent doesn't read these skills.** A Cursor user still adds the rule in Cursor's settings.
- **Sign-ins** (the gateway key, GitHub, Jira, Teams) are still the user's to do, in Get started: steps, not prompts.
- **Agentic Works alone, with no company file,** gets the skill from 1 (the pass runs without a company file, as 1
  needs), but no company skills or MCP servers.

<a id="new-skill"></a>

## Where a new skill goes *(Sean, 2026-12-12, taking my suggestion)*

The [rule](#recommendation), for skills: whoever owns what a skill is about ships it. The homes are there already, and
Agentic Works' skills passes keep the first two current, in Claude Code's skills folder and in Codex's.

| A skill about | Goes in | Who gets it |
| --- | --- | --- |
| Agentic Works' own parts, files and features | this repo's `skills/`, as `agentic-works-items`, `agentic-works-topic`, `agentic-works-search` (1.1.50, [note 242](242-search.everywhere.md)), `agentic-works-needs-you` ([note 612](612-needs-you.in-your-own-words.md)) and `agentic-works-todo` ([note 290](290-side-bar.to-do-list.md)) are; the pass for Agentic Works' own skills copies it ([Built](#built)) | every user, with each release. No company names: the repo is public |
| The company's servers and repos, and the works folder its installer makes | the company file's `skills`, from the company's repo, as its Teams skill is ([row 5](#now)) | the company build's users; each skill has its switch in the Agents part's Skills tab |
| One person's own way of working | their own skills folders, or a plugin of theirs ([row 11](#now)) | that person |

Not a skills folder of the works folder's own (`~/works/.claude/skills`): it reaches only Claude sessions started in
that folder, on one machine, and it is in no repo, so it has no history and no review, and no one else gets it. A
skill about the works folder is the company's (the second row).

Before a skill is written, check that it should be one:

- **A rule that must always hold** is a line in an instructions file (`CLAUDE.md`, `AGENTS.md`), read in every
  session. A skill's body is read only when a request matches its description ([The layers](#layers)).
- **A mechanical rule** is a setting or a hook, not words. The case that raised this: a chat in the works folder made
  a throwaway copy under `/tmp` and ran a command inside it. Claude Code keeps a chat's shell in the folder a command
  leaves it in, when that is inside the chat's working folders, and `/tmp` was one. A later command deleted the copy,
  and Claude Code's safety check ("Dangerous rm operation on working directory or its ancestor") asked Sean, as a
  safety check does in every mode ([note 710](710-permissions.per-folder.md#safety)). A shell that goes back to the
  folder after each command is never left there: `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1`, in the `env` of the works
  folder's `.claude/settings.local.json`, set on Sean's desktop that day. It's his file, and nothing ships the setting;
  whether the company's installer should write it for every user is open.
- **A procedure needed now and then** is a skill. It's written test-first: an agent doing the task without it gets it
  wrong, and with it gets it right.

<a id="design"></a>

## Design: what's in front, as a skill of Agentic Works' own

Recommendation 1, designed with Sean on 2026-12-02 and approved by him the same day ([Asked](#asked) 12). What it's
for, what it covers, how the agent behaves and what switching a part off does are his, from the conversation
([Asked](#asked) 7 to 11). Everything marked *(my call)* is mine, and listed again in [The builder's
calls](#design-calls); what planning decided is in [Decided in planning](#design-planning).

<a id="design-why"></a>

### What it's for

A new user, of Agentic Works alone or of a company's build, has a Teams chat, a Jira ticket, a Confluence page, a PR
or a commit open, and asks an agent about it in their own words: without naming it, and without adding anything to a
memory file first *(Sean)*. Sean's example: a Teams chat open, and "what is his ask?". He didn't say "the chat": "his"
is someone in it. So any way of pointing at the item must work, not only the phrases in today's lines *(Sean)*.

- **Goals.** It works in Agentic Works' Claude and Codex tabs, in the Claude Code panel, and in `claude` and `codex` in
  a terminal *(Sean)*. It works after the item has left the front: another file clicked, the item's tab closed, or
  another tab put over it *(Sean)*. Nothing is added by hand, and nothing writes `~/.claude/CLAUDE.md`.
- **Non-goals.** Cursor's own agent, which doesn't read these skills: a Cursor user still adds the line in Cursor's
  settings, so the parts' READMEs keep it for that. Acting: the skill finds and reads; it never sends, comments,
  approves or merges by itself.
- **Anti-goals.** An answer about the wrong item that doesn't say which item it read. A pass that touches the real home
  in a test, or that removes a company's skill when the company file is briefly missing or invalid ([note
  101](101-agentic-works.md), *Skills from the company file*, for why both matter).

<a id="design-covers"></a>

### What it covers *(Sean)*

| Item | In front: the IDE context's label | The last one looked at | Kept by |
| --- | --- | --- | --- |
| A Teams chat or channel | Teams conversation | `~/.cache/agentic-works/current.teams` | the Teams part, as today |
| A Jira ticket | Jira ticket | `~/.cache/agentic-works/current.jira` | the Jira part, as today |
| A Confluence page | Confluence page | `~/.cache/agentic-works/current.confluence` | the Jira part, as today |
| A PR, on a repo tab | PR | `~/.cache/agentic-works/current-pr.md` | the Repos part, **new** |
| A commit, on a repo tab | commit | `~/.cache/agentic-works/current-commit.md` | the Repos part, **new** |

A PR opened from the Pull Requests part shows on a repo tab too, so it is covered the same way. The two new files'
names and folder are *(my call)*. An older version keeps the first three in `~/.chirp` and `~/.jay`, and the last two
in `~/.cache/agentic-works/repo-pages/`; the items skill lists those too (note [131](131-folders-under-one-name.md)).

Since 1.1.38 an email thread is covered too, by `~/.cache/agentic-works/current.email` (in `email/` there until
1.1.47), which the Email part keeps ([note 320](320-email.design.md#what-agents-read)). Beside these, since 1.1.47, the
Teams and Email parts write lists of what needs the user, `needs-you.teams` and `needs-you.email`, which the skill
reads for "what needs me?" ([note 630](630-needs-you.ready-ahead.md)).

**New for all five:** each copy's header also carries the time its item was last brought to the front (behaviour 2).
A copy is rewritten whenever its item changes, too (a chat's new message, even behind another tab; a ticket's reload;
a PR page's read each minute), so its file's time says nothing of when it was looked at *(my call, from the builder
check)*. After a restart, a Teams or Jira copy catches up only once its item is brought to the front again
([Built](#built), known limits).

<a id="design-behaves"></a>

### How the agent behaves *(Sean, agreeing to my guesses)*

First, what the conversation is already about wins, when it is of the kind the user's words name (behaviour 1): an
item named earlier in it, or the item an Ask chat was opened for ([note 224](224-tab.open-chat.md): a sentence at its
start names it), so "what is his ask?" in a Teams chat's Ask chat stays on that chat whatever is in front. In a
terminal in a git checkout, "this PR" or "this commit" may mean the branch's own; when that isn't the last one looked
at, it asks which *(both my calls, from the builder check)*. Then:

1. It takes the item in front, if there is one (in Agentic Works' tabs the IDE context names it); otherwise the last
   one looked at. The conversation's item and the item in front count only when they are of the kind the words name,
   so "where does this ticket stand?" with a chat in front reads the last ticket looked at; words that name no kind,
   like "what is his ask?", take any *(my call, from the final review)*.
2. When the words could mean more than one kind ("his ask" could be someone in a chat, a ticket's reporter or a PR's
   author), it takes the one looked at most recently, going by the time in each copy's header *(the time: my call)*.
3. It says in a few words which item it read, "Your chat with Mia and Ben: …", so a wrong pick shows at once; for
   one no longer in front, also when it was looked at, "Your chat with Mia and Ben, looked at 3 h ago: …", so a stale
   one shows too *(that part: my call, from the builder check)*.
4. It changes nothing unless told: no reply, comment, edit, approval or merge.
5. With nothing to read (signed out, nothing opened yet, or the part [switched off](#design-off), which deletes its
   copies *(Sean)*), it says so in one line and names the part to open.

<a id="ask-on-rows"></a>

**The item a chat is about is read where it is now (2027-01-01).** Since that day an Ask chat can be opened from a row
of a side bar, with no page open ([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)). A copy is kept up to date
only while a tab shows its item; what stays after that, the copy of the last item of each kind looked at, is as it was
([note 721](721-secrets.copies.md)). So for an item whose ids the conversation has, step 1 of the skill says now: the
copy, if that item is in front; else the item itself, read at once with the connected server's tools or `gh`; and only
without those the last one's copy, if it is this item's, saying when it was looked at, or else "open it" *(read at
once: Sean's yes; the rest: my call)*. Before, the agent offered to read an item whose copy was gone, and waited; and it
went by the last one's copy, however old. Behaviour 5 is for words that name no item.

Tried on nine made-up chats, acted by fresh agents of three models in a sandbox, with a stand-in for the servers that
kept the calls each made:

| The chat | The old text | The new text |
|---|---|---|
| Opened from a row, its item never looked at: a Teams chat, an email, a ticket | read by its ids, 3 of 3 | 3 of 3 |
| Its page closed since, another item's looked at last | read at once, 1 of 3; two asked first | 3 of 3 |
| Its page closed yesterday, and written in since | the newest message, 1 of 3; two gave yesterday's request | 5 of 5 |
| Its own page in front | the copy, 3 of 3 | 5 of 5 |
| Its own page open, behind a code file | the copy, 3 of 3 | read by its ids, 3 of 3: as right, a little later |
| No server to read it with, another chat's copy there | said what is missing, 3 of 3 | 3 of 3 |
| No server, its own copy of yesterday | that copy, and when it was looked at, 3 of 3 | 5 of 5, and that newer messages can't be seen |

Where the rule stands matters. Two wordings before this one had the agent look for the item's own copy first: with the
first, all three models gave yesterday's request; the second added at the skill's end that such a copy may be old, and
the smallest model, done by step 3, passed it over in one run of two. In step 1, where the agent picks what to read, all
of them kept it.

<a id="design-made"></a>

### How it's made *(my calls)*

- **One skill, `agentic-works-items`,** in this repo at `skills/agentic-works-items/SKILL.md`, shipped in the `.vsix`
  (`.vscodeignore` leaves `skills/` in). One skill rather than one per part, so a request like "what is his ask?",
  which names no kind, has one description to match. Its text is the same whichever parts are on: a part
  [switched off](#design-off) leaves nothing to read.
- **Its description** is what makes it load, so it carries the ways of pointing, Sean's own words first. A draft, to
  be tuned by the [acceptance](#design-acceptance) round (the shipped one names an email thread too since 1.1.38, and
  "what needs me?" since 1.1.47):
  > Find which Teams chat, Jira ticket, Confluence page, pull request or commit the user means when they don't name
  > it ("what is his ask?", "what does she want?", "the chat", "this ticket", "this page", "this PR", "this commit")
  > — the one in front in Agentic Works, else the last one they looked at. Use it before answering about one,
  > replying in one or changing one.
  - *A dash, not a colon, before "the one in front":* YAML doesn't allow `: ` inside an unquoted value, and Codex
    skips a skill whose frontmatter doesn't parse *(my call, from the final review)*.
- **Its body:** the table above (where each item is), behaviours 1 to 5, and how to read more: each file's header
  names its item (ids, key or address), to use with whatever tools are connected (a Microsoft 365 or Jira MCP server,
  `gh`); without one, the agent says which is missing. Added since: how to use a value kept out of a copy, and what to
  do when a copy is gone (1.1.42, [note 721](721-secrets.copies.md#told); since 2027-01-01 [as above](#ask-on-rows)),
  and the lists of what needs the user (1.1.47, [note 630](630-needs-you.ready-ahead.md)).
- **The pass** (`src/skills.js`) copies Agentic Works' own skills, from its own folder (`context.extensionPath`), at
  every start, with a company file or without one; the company's as today, only with a valid company file. Today's
  rules hold for both: a copy the user edited, or one Agentic Works never wrote, is left, with a line in the output;
  and a missing or invalid company file removes none of the company's skills.
  - *Its own record.* Agentic Works' own skills are recorded in a file of their own,
    `~/.config/agentic-works/own-skills-2.json`, beside the company's `skills.json`; it begins as a copy of an older
    version's `own-skills.json`, which is left as it was. So the pass tells the two apart, and an older Agentic Works on
    the same home (another editor, a rollback), which knows only `skills.json` and `own-skills.json`, never removes the
    own skill or drops its record.
  - *An own skill a later release drops or renames* is removed as a dropped company skill is: only while unedited.
  - *A company skill with the id of one of Agentic Works' own* is dropped with a note, as the company file's other
    dropped values are, and the file stays valid: in `src/company.js` and its copy in the Agents part, where today
    any bad `skills` entry makes the whole file invalid.
  - *Uninstalling* Agentic Works removes its own skill, while unedited, and the parts' copies, through VS Code's
    uninstall hook (`vscode:uninstall`), which already removes the secret check's program and entries ([note
    720](720-secrets.tool-output.md)) *(Sean, taking my recommendation: [Asked](#asked) 12)*. An editor where
    Agentic Works is still installed copies the skill again at its next start, and its parts write their copies again
    when an item comes to the front there.
- **The PR and commit copies** (the Repos part; [note 521](521-repo-tab.branch-and-commits.md)): when a repo tab's PR
  or commit page is in front in a focused window, its page file is copied to `current-pr.md` or `current-commit.md`,
  beside the other parts' copies since 1.1.47 ([note 131](131-folders-under-one-name.md)) and beside its page files
  before, written as the page files are (a temporary file renamed over it; the file 0600, the folder
  0700). As for `current.jira`: the window where it is in front writes it, and a page the user picked, or whose tab
  the user made active, is written even when the window reports no focus; it is rewritten when that page's file is,
  while the copy still holds that page (its first line, `# PR #12 in owner/repo: …`, says which); it is kept when the
  tab closes. A read that fails leaves the old copy, whose header names its PR and time, so behaviour 3 shows a stale
  pick.
- **The time brought to the front:** the Teams and Jira parts add it to the headers of `current.teams`, `current.jira`
  and `current.confluence`, and the Repos part to its two copies, written when the item is brought to the front and
  kept as the copy is rewritten. Their checks of which item a copy holds read its first lines, and must keep working.
- **Tests** never run the pass on the real home, as today (the harness gives a fake). The own skill is tested on a
  temporary home: copied without a company file, updated while unedited, left once edited, removed once no longer
  shipped, a company skill with its id dropped with a note, the company's left alone with no valid company file, and
  a `skills.json` written by an older pass leaving the own skill alone. The Repos part's copies are tested as the Jira
  part's `current.jira` is, and each part's time line: written when its item is brought to the front, kept when the
  copy is rewritten. Switching each part off deletes its copies; a window where the part is still on writes its copy
  again when an item comes to the front there.
- **Docs to change:** the Jira part's notes 410 and 420 and its README, and the Teams part's notes 310 and 312: "add
  this line" becomes "Agentic Works installs a skill; for Cursor's own agent, add this line", the copies' headers gain
  their time line, and switching the part off deletes its copies. [Note 521](521-repo-tab.branch-and-commits.md) for the
  copies; [note 101](101-agentic-works.md), *Skills from the company file*, for Agentic Works' own skills; the README;
  and recommendation 1 here, as built. The company's own Teams setup page drops its line too, as the company's change.

<a id="design-acceptance"></a>

### Acceptance

The gate before Sean's own lines (rows 1 to 3) come out of `~/.claude/CLAUDE.md`, on his go. In the test home
(`aw-test-reset`), which has no such lines, with the release installed, each of these in a Claude tab, the Claude Code
panel, `claude` in a terminal, a Codex tab and `codex` in a terminal:

- "what is his ask?": a Teams chat in front, then again after clicking into a code file.
- "where does this ticket stand?": a ticket, the same two ways.
- "what's left on this PR?": a PR on a repo tab, the same two ways.
- "what does this commit change?": a commit's page.
- "what is his ask?" after looking at a chat and then a ticket, the chat getting new messages since: the ticket, as
  the one brought to the front last.
- "what is his ask?" in a Teams chat's Ask chat, with a ticket in front: that chat.
- "what's left on this PR?" in a terminal in a checkout whose branch has a PR other than the last one looked at: it
  asks which.
- "what is his ask?" after looking at a chat, then switching the Teams part off: nothing to read, said in one line
  naming the Teams part ([A part switched off](#design-off)).
- "where does this ticket stand?" with a Teams chat in front: the last ticket looked at, not the chat *(from the final
  review)*.
- Two windows side by side, a chat in front in one and a ticket in front in the other: after using one window and
  then the other, "what is his ask?" in `claude` in a terminal names the item of the window used last *(from the final
  review)*.
- A Codex tab and `codex` in a terminal start with no "Skipped loading … skill(s)" warning, and list the skill *(from
  the final review)*.

Each answer names the item it read. A miss anywhere: the description is reworded and the round run again. A second
miss goes back to Sean, with the routes not chosen in [recommendation](#recommendation) 1.

<a id="design-flows"></a>

### The flows

At each start, Agentic Works' own skill and the company's:

```
 Agentic Works (start)        skills pass (src/skills.js)          ~/.claude/skills, ~/.agents/skills
        |                                |                                         |
        |-- the company file read: a skill with an own id dropped, with a note     |
        |-- its own skills (always) ---->|                                         |
        |-- the company's [valid company file]                                     |
        |                                |-- agentic-works-items [missing, or as last written] -->|
        |                                |   [edited by the user: left; a line in the output]     |
        |                                |-- an own skill no longer shipped: removed [unedited] ->|
        |                                |-- a company skill no longer listed: removed [unedited]>|
        |                                |   [no valid company file: the company's left as they are]
        |                                |-- own-skills-2.json and skills.json saved |
```

A PR looked at, then a code file, then a question in the Claude Code panel:

```
 user              repo tab (Repos part)        agentic-works cache      Claude Code panel          the skill
  |-- open PR #12 ---->|                              |                           |                        |
  |                    |-- pr-12.md ----------------->|                           |                        |
  |                    |-- current-pr.md + the time ->| [in front: focused, made active, or picked]        |
  |                    |   [unfocused, not made active or picked, or the read failed: the old copy stays]  |
  |-- click src/a.js (the PR's tab leaves the front)  |                           |                        |
  |-- "what's left on this PR?" ------------------------------------------------>|                        |
  |                    |                              |                           |-- description matches ->|
  |                    |                              |<-- the copies' times; current-pr.md read ---------|
  |<-- "PR #12 in owner/repo: two checks failing, …" ----------------------------|                        |
```

The failure that matters most, the skill not loading:

```
 user                       Claude or Codex                      the skill          IDE context (Agentic Works' tabs)
  |-- "what is his ask?" ------>|                                     |                           |
  |                             | [the skill loads]                   |                           |
  |                             |-- the conversation's item, else the one in front, else the copy brought to the front last
  |<-- "Your chat with Mia and Ben: he asks for …" -------------------|                           |
  |                             | [it doesn't load; an Agentic Works tab, the chat in front]      |
  |                             |<-- Active file: …teams (Teams conversation) --------------------|
  |<-- answered from the chat in front; after a click away, nothing to go on                      |
  |                             | [it doesn't load; the panel or a terminal]                      |
  |<-- "who do you mean?": caught by the acceptance round, and Sean's lines stay                  |
```

<a id="design-off"></a>

### A part switched off *(Sean, taking my recommendation)*

Off means agents don't read it. Switching a part off deletes its copies, as turning its agent files off does: the
Teams part's `current.teams`, the Jira part's `current.jira` and `current.confluence`, the Repos part's
`current-pr.md` and `current-commit.md`, and since 1.1.38 the Email part's `current.email`. Before, only Sign Out, or
turning the part's agent files off, deleted them, so an agent would have answered from a part that is off. The switch
itself deletes them, not a window closing. A window where the part is still on writes its copy again when an item
comes to the front there.

Not chosen: keeping the copies, with the agent answering from the last one and naming it and when it was looked at
(behaviour 3).

<a id="design-calls"></a>

### The builder's calls

For Sean to check; each is marked where it is made above. 4, 5, 8 and 10, and part of 7, came from the builder check.

1. One skill for all five kinds, not one per part.
2. Its id, `agentic-works-items`, and the draft description.
3. The same text whichever parts are on.
4. What the conversation is already about wins; in a checkout, "this PR" or "this commit" asks when the branch's own
   isn't the last one looked at.
5. "Most recently" goes by the time each copy's header carries, written when its item is brought to the front; an
   answer from a copy no longer in front says when it was looked at.
6. The new files' names and folder, beside the page files (until 1.1.47, [note 131](131-folders-under-one-name.md)).
7. The copies follow `current.jira`'s rules: the window where the page is in front writes it (or where it was picked,
   or its tab made active, without focus), it is rewritten while it still holds that page, and it is kept when the tab
   closes.
8. Agentic Works' own skills in a record of their own, so an older Agentic Works never removes them; an own skill a
   later release drops is removed while unedited.
9. A company skill with the id of one of Agentic Works' own is dropped with a note; the company file stays valid.
10. Uninstalling removes the skill, while unedited, and the last copies *(changed by Sean, [Asked](#asked) 12: it
    left them)*.
11. The acceptance round in the test home, with one reword and a second round before going back to Sean.

Left to the builder: the tests' layout, where in the Repos part the copy is made, and the time line's exact form in
each header, as long as each part's check of which item a copy holds keeps working.

<a id="design-planning"></a>

### Decided in planning *(my calls)*

Made while planning the build; the build follows them. The plan itself is deleted: its last commit is efb3687, and
`git show efb3687:docs/superpowers/plans/2026-12-02-agentic-works-items.md` reads it.

1. **The time line** is `# Brought to the front: 2026-12-02T22:03:05Z`: UTC, to the second. It is the last of a copy's
   leading `#` lines, so each part's check of which item a copy holds, which reads its first three or four lines, is
   unchanged. Only the copies carry it, not the items' own files.
2. **Brought to the front** is each time a part makes the copy for the item in front: a tab made active, an item opened
   or loaded in the active tab of a focused window, or one the user picked. A load brings its item to the front only in
   the active tab, when the window is focused or the user picked the item; an item the user picked is brought to the
   front as it arrives, too (the Atlassian page a click opened, a picked repo page written in the repo tab in front). A
   tab restored in the background or in an unfocused window, or one on screen in another group, isn't brought to the
   front by its load *(my call, from the final review: the Teams part, and the Jira part in the Atlassian extension's
   view, had stamped such loads)*. Each
   part also makes its copy again for the item in front when the window gets its focus back, and the Jira part when its
   ticket or page is loaded again there; these count too: it is in front of the window being used, so no order within a
   window changes, and the window used last wins *(my call, from the build and the final review; planning had said the
   focus coming back didn't count)*. A rewrite of the same item's copy because the item changed or was read again (a
   chat's new message, a ticket's reload behind another tab, a PR page read each minute) keeps its time. A copy written
   by an older Agentic Works has no time and keeps none, and the skill counts a copy with no time as the oldest.
3. **What switching off deletes:** the five copies only. The items' own files
   (`~/.cache/agentic-works/copies/teams/chats/`, `copies/jira/issues/`, `copies/repos/`) stay, as today: an agent is
   pointed at them only by a part's tab in front, which a part switched off doesn't have. Since 1.1.42 they go too:
   an item's copy is deleted with the last tab that shows it ([note 721](721-secrets.copies.md#stays)), and switching
   a part off closes its tabs.
4. **A repo page the user picked:** one reached by a click in the repo tab (its PR or commit links), or opened on a
   PR by a command, is copied even when the window reports no focus, as a ticket the user opened is.
5. **The pass's two records:** `syncSkills` takes its record as an option. Agentic Works' own skills are recorded in
   `own-skills-2.json`, with a lock of its own, and their pass runs before the company's at each start.
6. **The own skills' ids** are listed in `src/company.js` (and its copy in the Agents part), where a company skill with
   one is dropped; a test keeps the list the same as the folders under `skills/`.
7. **The uninstall hook** runs `src/uninstall.js`: the secret check's uninstall, then the own skills' pass with none
   (which removes each copy still as it was written), then the five copies deleted at their usual places. Each step
   runs on its own; it never throws, and exits 0. Added since: after the secret check's, each MCP server's own entry
   put back where the filter was in front of it (1.1.44, [note 722](722-secrets.mcp-answers.md)); with the five copies,
   `current.email` (1.1.38) and the two `needs-you` lists (1.1.47); a Claude process's settings with a key in them,
   left by a window that was killed ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9); and
   last, the clean-up of an older version's folders (1.1.47,
   [note 131](131-folders-under-one-name.md#when-nothing-older-is-left-the-clean-up)).
8. **The time line's code** is one small file, `src/frontTime.js` in each of the Teams, Jira and Repos parts
   (`parts/teams/src/frontTime.js` and the same path under `jira` and `repos`), and since 1.1.38 in the Email part, the
   same in all four, as `company.js` is in two places; a test keeps the copies the same.

<a id="built"></a>

## Built

Recommendation 1 as designed above, built on branch works2 in eight commits for six tasks, then the final
whole-branch review's fixes (c5e8533, 922fccb, 386e70d, 2e768e5, f8b238a, 4c9d650 and a6a3e7c); the plan's last
commit is efb3687, as in [Decided in planning](#design-planning). It landed as
[PR #5](https://github.com/agenticworks-cloud/awp/pull/5) on 2026-12-02: merged into main here as 6001027,
and squash-merged on GitHub as cfc3c66 at 16:13, which main here then merged (8ae67ef). It was released in 1.1.33
on 2026-12-02.
Where the build and the design differed, the design above was changed to the build; the calls the build made are
below. What the docs say is in the notes this build changed, so it is linked here, not repeated.

**What was built, and where**

- **The skill** (410221a): `skills/agentic-works-items/SKILL.md`, shipped in the `.vsix`. Its text is the design's:
  the table of where each item is, behaviours 1 to 5, and how to read more.
- **The pass for Agentic Works' own skills** (410221a, `src/skills.js`): copies each folder of `skills/` named with a
  valid id (call 9) to `~/.claude/skills/` and `~/.agents/skills/` at every start, with a company file or without one,
  recorded in `~/.config/agentic-works/own-skills-2.json`. It runs before the company's pass, in its own `try`, and a
  failure is logged as `Skills: the pass for Agentic Works' own failed: <error>`. Docs: the README, under the company
  file's `skills`, and [note 101](101-agentic-works.md), *Skills from the company file*.
- **The company file** (eace59c, `src/company.js` and its copy in `parts/agents/src/company.js`): `OWN_SKILL_IDS` lists
  the own ids; a company skill with one is dropped with the note `skills[<i>].id: <id> is one of Agentic Works' own
  skills; it is ignored`, and the file stays valid.
- **The time line, Teams, Jira and Repos** (5c0bf0c, a4f6638, 9c9f368, 1cc1450): `parts/teams/src/frontTime.js`,
  `parts/jira/src/frontTime.js` and `parts/repos/src/frontTime.js`, byte for byte the same (`test/frontTime.test.js`
  keeps them so), write the `# Brought to the front:` line.
  - Teams: `parts/teams/src/mirror.js`. The Teams part's notes 310 and 312 and its README.
  - Jira: `parts/jira/src/mirror.js` for `current.jira`, `parts/jira/src/pageMirror.js` for `current.confluence`.
    The Jira part's notes 410 and 420 and its README.
  - Repos: `parts/repos/src/repoPanel.js` and `pageFiles.js` make `current-pr.md` and `current-commit.md`. Docs:
    [note 521](521-repo-tab.branch-and-commits.md), *What the chat is told*.
  - Each part deletes its copies when it is switched off, and writes none after that.
- **Uninstalling** (1c44b40, efb3687): `src/uninstall.js`, run by `vscode:uninstall` in `agentic-works.json` and
  `package.json`: the secret check's uninstall, then the own skill's removal while unedited, then the five copies.
  Docs: [note 720](720-secrets.tool-output.md), the uninstall lines.
- **Tests:** `test/skills.test.js`, `test/company.test.js`, `test/frontTime.test.js` and `test/uninstall.test.js`, and
  each part's `mirror`, `pageMirror`, `pageFiles` and `repoPanel` tests. A test that touches skills or copies uses a
  temporary home. The uninstall test plants the secret check in a temporary home and runs the script with an
  environment built from scratch, so it never reaches the real home's settings *(my call)*.

**Calls the build made** *(my calls)*

1. A part's own `setCurrent` stamps the time. So the Jira part, which makes `current.jira` and `current.confluence`
   again when the window gets its focus back and when the one in front of a focused window is loaded again, stamps it
   then ([Decided in planning](#design-planning) 2, revised). In the Atlassian extension's view, "in front" is the
   ticket in the active editor, or the one just clicked: one on screen in another group is reloaded but keeps its
   time, and a load still running at switch-off writes no copy *(from the final review)*.
2. The Repos part makes its copy when a repo tab is brought to the front with a page file: its page changes while in
   front, the tab is made active (its page possibly still on screen in another group), or the window gets its focus
   back with the tab active; each when the window is focused or the page was picked. A tab made active counts even
   when the window reports no focus, as a Jira tab does, and one made active before its page is there picks that page
   *(from the final review)*. Nothing is written once the part is switched off.
3. The Teams part makes its copy when a conversation is loaded in the active tab with the window focused or the
   conversation picked by the user, when its tab is made active, and when the window gets its focus back with its tab
   active *(from the final review; the build had stamped every load of the last tab opened, and not at the focus
   coming back)*.
4. A Repos page back for the same want after a failed read or write keeps its time.
5. A pick is tied to the page it asked for: when that page's file is written in the front tab it is copied and
   stamped then, even if the path didn't change; the pick is spent once the copy is written, and dropped when the tab
   moves to another page.
6. A Repos copy still holds its page while its first line's item prefix (`# PR #12 in owner/repo:`, `# Commit abc1234
   in owner/repo:`) matches, so a retitled PR is the same page.
7. Uninstalling leaves a folder found where one of the five copies should be (`COPIES` in `src/uninstall.js`, eight
   since 1.1.47; Agentic Works never writes a folder there) and logs it. Run as a program, each failed step is logged
   to stderr. A secret check that couldn't be removed is logged too *(from the final review)*.
8. The skill's description has a dash before "the one in front", not a colon: YAML doesn't allow `: ` inside an
   unquoted value, and Codex skips a skill whose frontmatter doesn't parse. `test/skills.test.js` checks that each
   skill's frontmatter has `name` and `description`, and no value with `: `, ` #` or a colon at its end *(from the
   final review)*.
9. Only the folders of `skills/` named with a valid id are copied: the record drops any other name, so such a copy
   would never be updated or removed *(from the final review)*.
10. The kind rule: the conversation's item and the item in front count only when they are of the kind the user's
    words name; words that name no kind, like "what is his ask?", take any (behaviour 1; the skill's steps 1 and 2)
    *(from the final review)*.

**Known limits** *(accepted, from the final review's re-review)*

- **After a restart, a Teams or Jira copy catches up only once its item is brought to the front again.** Until then,
  a chat's new messages and a ticket's reloads don't reach the copy: it keeps the content and the time it had. A
  window rewrites a copy only for the item it last made the copy of itself, since it started. The Repos copy is
  matched by its first line (call 6), so it has no such gap. A fix, not built: a load that doesn't bring its item to
  the front takes the copy over when the copy holds that item, keeping its time.
- **A tab that VS Code makes active itself counts as made active,** in all three parts. VS Code does this when the
  editor before the tab closes: for example, a part switched off in another window closes its tabs in this one too.
  The copy is stamped then.

**Still open**

- **The acceptance round** ([Acceptance](#design-acceptance)) has not run. It needs 1.1.33 or later installed in the
  test home and runs on Sean's go; until it passes, his own lines stay in his `~/.claude/CLAUDE.md` (one line, which
  names the skill, since 2026-12-18: [What is there now](#now)).
- Recommendations 2, 3, 4 and 5 are not built.

The [README](../../README.md) says what a user sees: the company file's `skills`, and the Design list.
