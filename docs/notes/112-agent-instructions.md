# 112 — Where agents' instructions come from

A survey, 2026-12-02, of the instructions Claude and Codex read on Sean's desktop, with main at 24a2b9e and the
company's build of Agentic Works installed. For each one: where it is, who put it there, and where it should come
from: Agentic Works, the company layer on top of it, or the user. Nothing has been changed for it. The
[recommendation](#recommendation) at the end is my call, not yet agreed.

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

<a id="asked"></a>

## Asked

Sean, 2026-12-02, in order:

1. "the ask link on the footer of tabs in the middle window, when it's clicked, it show latest change summary. where
   do we keep the prompt for this?" Answered: in each part's own code ([note 111](111-open-chat.md#the-prompt)).
2. "i see, so the prompts are coming from js files"
3. "so far, we have been adding prompts to layers of memory like ~/.claude.md. check what we have put and where they
   should come from, agentic works or [his company's build]". Answered in chat.
4. "create a new docs/notes with that and what's your recommendation?"
5. "after this, a new [his company's build] or agentic works will work, without a new user adding prompts to memory,
   right?" Answered in chat, then here: [What a new user gets](#new-user).
6. "yes": to adding that answer here, to the Teams line in his `~/.claude/CLAUDE.md` (recommendation 5), and to
   starting recommendation 1, its design first.

<a id="method"></a>

## How it was surveyed

Read on the desktop, with nothing changed: `~/.claude/` (`CLAUDE.md`, skills, hooks, settings and every project's
memory folder), `~/.codex/` (config, skills and its memory database), `~/.agents/skills/`, `~/.config/agentic-works/`,
the works folder, `/etc` for a managed policy, and the files the parts write for agents (`~/.jay/`, `~/.chirp/`). Each
one was traced to what wrote it: this repo at 24a2b9e (the parts' READMEs and notes, `src/skills.js`), or the company's
own repo (its installer, company file and skill). Settings, environment variables and permissions are configuration,
not instructions, and are left out.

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
| In code | the Ask link's prompts ([note 111](111-open-chat.md#the-prompt)) | the same | on a click |

Agentic Works writes into one of these: the skills folders, with the company file's skills (`src/skills.js`). It adds
the IDE context and the Ask prompts. Everything else in a tab is the vendor's own, unchanged
([parts/agents note 101](../../parts/agents/docs/notes/101-purpose-and-rationale.md)).

<a id="now"></a>

## What is there now

| # | What | Where | Put there by | Should come from |
| --- | --- | --- | --- | --- |
| 1 | Jira: "this ticket", "this issue" or "the epic" without a key means `~/.jay/current.jira` | `~/.claude/CLAUDE.md` | Sean, by hand, as the Jira part asks ([its note 101](../../parts/jira/docs/notes/101-design.md): "Sean adds one line to `~/.claude/CLAUDE.md` himself. jay never writes it.") | Agentic Works |
| 2 | Confluence: "this page" without a link means `~/.jay/current.confluence` | `~/.claude/CLAUDE.md` | Sean, by hand ([the Jira part's note 102](../../parts/jira/docs/notes/102-confluence.md)) | Agentic Works |
| 3 | Teams: "the chat", "this conversation" or "the thread" without a name means `~/.chirp/current.teams` | **nowhere** at the survey; in `~/.claude/CLAUDE.md` since, by hand ([recommendation](#recommendation) 5) | [The Teams part's note 901](../../parts/teams/docs/notes/901-setup.md), step 3, gives the line; the Teams part still writes the file | Agentic Works |
| 4 | A naming rule for one of the company's repos: call the company's build by its own name there | `~/.claude/CLAUDE.md` | Sean | The company: that repo's own `CLAUDE.md` (and an `AGENTS.md`) |
| 5 | The company's Teams skill, `ms365-teams`: how to send with its Microsoft 365 MCP server, and a bug in that server to work around | `~/.claude/skills/` and `~/.agents/skills/` | Agentic Works' skills pass, from the company file's `skills`, recorded in `~/.config/agentic-works/skills.json`; the same bytes as the company repo's copy | The company ✔ |
| 6 | The works folder's starter `CLAUDE.md`: "This folder is yours to try … in" | `~/works/CLAUDE.md` | The company's installer, once, into an empty folder, never again | The company ✔, with two catches ([gaps](#gaps) 3 and 4) |
| 7 | The PR-origin hook: after `gh pr create`, it adds a hidden record of the session that made the PR (code, not text) | `~/.claude/hooks/pr-origin.js`, and a `PostToolUse` entry in `~/.claude/settings.json` with `KESTREL_MACHINE=desktop` | Sean, by hand, as the [PRs part's README](../../parts/pull-requests/README.md) says; the same bytes as `parts/pull-requests/hooks/pr-origin.js` | Agentic Works |
| 8 | What earlier sessions learned | another project's memory folder | earlier sessions | Split by subject ([The memory](#memory)) |
| 9 | Each MCP server's own instructions, such as the Microsoft 365 server's "never write without explicit user instruction" | the servers | The company file lists the servers; Connect Your Tools adds them to Claude Code | The company ✔ |
| 10 | The Ask link's prompts | each part's `src/` | Agentic Works | Agentic Works ✔ |
| 11 | Sean's workflow skills: his fork of Superpowers, with his own rules | a plugin, from a folder of his | Sean | Sean ✔ |

Nothing was found in a managed policy (`/etc/claude-code`), in `~/.codex/AGENTS.md`, in Codex's memory, or in the
memory folders of the works folder, of this repo and of the company's repo.

<a id="memory"></a>

## The memory

Claude Code keeps memory per folder a session starts in, and reads it only there. On this desktop all of it is in the
folder of another of Sean's projects, where the sessions that saved it were started. Sessions in the works folder, in
this repo or in the company's repo read none of it: their memory folders are empty.

| Subject | What | Should be in |
| --- | --- | --- |
| Agentic Works | Its public-repo rules: no company names, no old name, "Acme Works" in tests, Sean's quotes trimmed of company words. A long entry (813 lines) of worktrees, releases and decisions. VS Code windows and trust (already in [note 102](102-agentic-works-installer.md)). The macOS privacy-prompt freeze (fixed in 1.1.13). The test reset that keeps the GitHub login. A stale entry for perch as an extension of its own | This repo: the rules in its own instructions file ([recommendation](#recommendation) 3), the facts in its notes; the stale entry deleted |
| The company's build | Release, pin and republish steps; building its hub image; its mail rejecting `.html` attachments; the Microsoft 365 server's mention bug (already in its Teams skill) | The company's repo, in its docs |
| Sean's own | His GitHub accounts, his domains, his test Mac's rules, his other projects, a review he did | Memory, as now |

<a id="gaps"></a>

## Gaps

1. **The Teams line is missing.** "The chat" in the Claude Code panel or its CLI doesn't find `~/.chirp/current.teams`.
   Agentic Works' tabs still get the conversation in front through their IDE context, but not the last one once
   another file is in front. Added to Sean's file by hand the same day, until recommendation 1 ships.
2. **Codex reads none of the lines added by hand.** They are in `~/.claude/CLAUDE.md` only, and there is no
   `~/.codex/AGENTS.md`. The Jira part's note names the Claude Code panel, its CLI and Cursor's own rules, not Codex.
   Codex does get the company's skill: the skills pass copies it to both folders.
3. **The starter has no `AGENTS.md`,** so a Codex tab in the works folder doesn't read it, though it says "ask in a
   Claude or Codex tab".
4. **Copies made by hand go stale.** The starter here is an older installer's (it names Agentic Works where today's
   names the company's build), and the installer never writes it again. The hook is a copy of this repo's, and a
   release that changes it doesn't reach it. The lines are copies of the parts' READMEs.
5. **The memory is read only where it isn't needed** ([The memory](#memory)).
6. **A rule for one repo is in every session's context** (row 4).

<a id="recommendation"></a>

## Recommendation

*(My call, 2026-12-02; not yet agreed.)* The rule: **whoever writes what an instruction points at ships the
instruction.** Agentic Works ships the instructions about its own files and features. The company layer ships those
about its servers, its installer's folder and its repos. The user's own files keep only the user's own preferences.

1. **Agentic Works ships the three "in front" lines as a skill of its own** (rows 1 to 3), through the skills pass it
   already has. One skill: when the user says "this ticket" (or "this issue", "the epic"), "this page", or "the chat"
   (or "this conversation", "the thread") without naming one, read the part's file; change Jira or Confluence, or
   send in Teams, only when told. Only for the parts that are on.
   - *Why a skill.* The pass copies to Claude's skills folder and to Codex's, so Codex gets it too (gap 2). It comes
     with each release, so it doesn't go stale (gap 4), and the pass already tells its own copy from one the user has
     edited. Nothing writes `~/.claude/CLAUDE.md`, as the parts' notes decided. And its body is read only when it's
     needed, while a line in `CLAUDE.md` is in every session.
   - *What it needs.* The pass runs today only with a valid company file. It would also run for Agentic Works' own
     skills without one, and a missing company file would still remove none of the company's. A company skill must
     not be able to take the same id (the builder decides how).
   - *The risk.* A skill is used when a request matches its description; a `CLAUDE.md` line is always there. So ship
     it, try "where does this ticket stand?" in a Claude tab, the Claude Code panel and a Codex tab, and only then
     take the lines out of `~/.claude/CLAUDE.md`. Until then both can stay: they say the same thing.
   - *Notes to change.* The Jira part's notes 101 and 102 and its README, and the Teams part's notes 101 and 901:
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
   `~/.claude/CLAUDE.md` (gap 1). After 1 and 4, rows 1, 2 and 4 come out of it. The memory: Agentic Works' and the
   company's subjects move as above, the stale perch entry goes, and the personal ones stay. The starter in the works
   folder: refresh or delete it by hand.

**Order:** the Teams line now, by hand. Then 1: it fixes gaps 1, 2 and 4 for every user, not only on this desktop.
Then 3, with 1 or alone; 4, as one pull request in the company's repo; the memory; and 2 when the PRs part is next
changed.

<a id="new-user"></a>

## What a new user gets

A new user, of Agentic Works alone or of the company's build, needs no instructions added by hand once
recommendations 1 and 4 are built, and 2 for the hook. Not today: today the lines come only by pasting them from the
parts' READMEs.

| | Today | After 1, 2 and 4 |
| --- | --- | --- |
| "This ticket", "this page", "the chat", with the item in front, in Agentic Works' tabs | The IDE context names the item's file | The same |
| The same words once another file is in front, or in the Claude Code panel or its CLI | Only if the user pastes the lines | The skill (1) |
| The same words in Codex | The IDE context only, in Agentic Works' tabs | The skill (1) |
| The company's skills and MCP servers | From the company file | The same |
| The works folder's starter | Claude only | Claude and Codex (4) |
| The PR-origin hook | By hand; without it, the chat that made a PR is found by its transcripts, on that machine only ([note 111](111-open-chat.md)) | Agentic Works installs it after one yes (2) |
| Sean's memory | Not needed: it's knowledge for building Agentic Works and the company's build, not for using them | The same; what developers need is in the two repos (3, 4) |

What still isn't automatic after them:

- **The skill is read only when a request matches its description.** Sean's lines stay until "where does this ticket
  stand?" works through the skill in a Claude tab, the Claude Code panel and a Codex tab. If it doesn't, another
  route is needed ([recommendation](#recommendation) 1, *Not chosen*).
- **Cursor's own agent doesn't read these skills.** A Cursor user still adds the rule in Cursor's settings.
- **Sign-ins** (the gateway key, GitHub, Jira, Teams) are still the user's to do, in Get started: steps, not prompts.
- **Agentic Works alone, with no company file,** gets the skill from 1 (the pass runs without a company file, as 1
  needs), but no company skills or MCP servers.
