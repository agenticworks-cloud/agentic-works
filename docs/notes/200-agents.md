# 200 — Agents: the Claude and Codex tabs

The Agents part, `parts/agents`, which was Perch. Its design is 210 to 213. The rest each design one feature, and 215
holds the changes since 2026-11-28 that have no note of their own.

## The part

- [210](210-agents.purpose.md) — what it is for, why it runs the vendors' own agents and is not one, how it reuses
  their tokens, and the decisions taken on the way
- [211](211-agents.architecture.md) — how it is built: sessions and where they show, what survives a reload, the
  messages between the host and the page, the two agents, the lists of models
- [212](212-agents.features.md) — what it does: the message box, the usage meters, dictation, security and privacy
- [213](213-agents.quality-and-open-work.md) — how it is tested, what was checked against the vendors' agents and what
  wasn't, and what is still open
- [214](214-agents.setup.md) — a guide: setting it up, step by step
- [215](215-agents.changes.md) — changes from 2026-11-28: a "no" that stops the work, a prompt docked above the message
  box, sessions that moved into a worktree, a stop for each background task, a Sessions list that keeps up by itself

## A tab

- [220](220-tab.ui.md) — the whole tab, piece by piece, and its footer
- [221](221-tab.new-fork-and-copy.md) — new tabs from the list of profiles, and fork and copy on an answer
- [222](222-tab.switching-vendors.md) — switching a tab between Claude and Codex, the conversation carried over
- [223](223-tab.adding-files.md) — adding files to a chat
- [224](224-tab.open-chat.md) — Open chat, then **Ask**, now an icon, also on the side bars' rows: one Claude chat for
  each Teams chat, email thread, ticket, page, PR and commit
- [225](225-tab.other-windows.md) — remote sessions: a chat of another window, shown and driven in this one, such as the
  office's from VS Code on the web; and an idea, not designed: a colleague in one, from a computer of their own

## How a tab connects

- [230](230-profiles.how-a-tab-connects.md) — the design: profiles, named ways to connect, picked in the footer; where a
  sign-in opens; and the sign-in that ends with a code, with VS Code in a browser
- [231](231-profiles.gateway-budget.md) — the budget of a company's gateway, in the footer
- [232](232-profiles.groups.md) — groups of profiles: Claude accounts with one label, whose tabs go on with the next
  account when one hits its limit

A company's own two Claude profiles are [821](821-company.two-claude-profiles.md).

## Search

- [241](241-search.across-repos.md) — the design of codebase search as it is: one index for the machine, across the
  repos of the Repos sidebar's workspaces, and a list of likely files with each message
- [240](240-search.codebase-indexing.md) — the first codebase search, for the opened workspace, which 241 builds on
- [242](242-search.everywhere.md) — a name asked about, looked up in the mail, chats, files, Jira and Confluence you
  can see

## Instructions and skills

- [250](250-skills.agent-instructions.md) — where the instructions Claude and Codex read come from, which of them
  Agentic Works, a company or the user should ship, where a new skill goes, and the design of the skill that knows what
  "this ticket" or "the chat" means
- [251](251-skills.packs.md) — the skill packs, one chosen for each chat, and the pill in a tab's footer
- [252](252-skills.workflow-phase.md) — the workflow phase that pill names, and the settings an installer can set
- [253](253-skills.from-repos.md) — the skills, commands and sub-agents of your repos in every Claude tab, the skills
  written for Cursor too, as a tree with a switch for each repo; their MCP servers, off until you switch one on; and
  the skills of a company's catalog, grey where a chat has its own

## Dictation

- [260](260-audio.md) — Agentic Works Audio, the extension that records on the machine you sit at, and shows Teams'
  meeting reminders there

## Sessions kept on disk

- [280](280-sessions.trim-transcripts.md) — a big old Claude transcript, trimmed to its last days, and the dated files
  that keep the rest
- [281](281-sessions.reading-the-end.md) — a tab's past read from the end of its file, and its phase kept, so that tabs
  with big sessions open at once

## The side bar

- [290](290-side-bar.to-do-list.md) — its title, AI Agents, and the to-do list at its top: a few words each,
  to copy into a tab once one is free, with an alert for one that says when; the to-do offered under an answer; and
  "remind me", said in a tab

## A third agent

- [270](270-third-agent.md) — an idea, not designed: an agent beside Claude's and Codex's, one day our own
