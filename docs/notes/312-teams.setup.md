# 312 — Teams: setup

How to set chirp up on a machine. The design is in [310](310-teams.design.md)
and sign-in in [311](311-teams.sign-in.md).

## 1. Install chirp

chirp is the Teams part of Agentic Works, and comes with it
([how to install it](../../README.md#install)). From source, in a
checkout of Agentic Works:

```
make install
```

Then reload the window (Ctrl+Shift+P → "Developer: Reload Window").
chirp's icon appears in the Activity Bar.

## 2. Sign in

Open chirp's sidebar and click **Sign in to Microsoft**. With the
default setting, `teams.signIn.method: auto`, chirp signs in in one of
these ways:

- **The editor's Microsoft sign-in:** VS Code or Cursor shows its
  account prompt, and the browser opens.
- **A sign-in code,** if the editor's sign-in isn't available, or first
  with your company's own app ([311](311-teams.sign-in.md#choosing-a-way)):
  copy the code, open microsoft.com/devicelogin, and enter it.
- **An existing token file:** set `teams.signIn.tokenFile` to a token
  file another tool keeps, and chirp reuses that login. Nothing to click.

Then, to see teams and channels, click **Enable channels** in the Teams
section. If your company needs an admin to approve that, chirp shows a
link to send them.

## 3. Tell your agent where the open conversation is

chirp keeps `~/.cache/agentic-works/current.teams` as a copy of the conversation most
recently in front. Agentic Works installs a skill that tells its agents to
read it; for Cursor's own agent, add a line like this to its rules (or, for
Claude Code without Agentic Works, to `~/.claude/CLAUDE.md`). chirp never
edits those files.

```
- Teams: when I ask about "the chat", "this conversation" or "the thread" without naming one, read ~/.cache/agentic-works/current.teams (written by chirp); reply only when I say so, with a Microsoft Graph tool and the ids in its header.
```

## 4. What chirp writes to disk

- **`~/.cache/agentic-works/copies/teams/chats/<chat> <id>.teams` and
  `~/.cache/agentic-works/copies/teams/channels/<team> › <channel> <id>.teams`:** each open conversation, at most its last 300
  messages, rewritten after each poll that brings anything new, with
  secrets hidden, and deleted when the last tab showing it closes
  ([721](721-secrets.copies.md#stays)).
- **`~/.cache/agentic-works/current.teams`:** the conversation most recently in front,
  with a line `# Brought to the front: <UTC time>` after its header lines, so
  an agent with several "current" copies can tell which is newest. Switching
  Teams off in Agentic Works deletes it.
- **`~/.cache/agentic-works/needs-you.teams`:** the rows in Needs you now,
  each with its TL;DR ([630](630-needs-you.ready-ahead.md)).
- **`~/.cache/agentic-works/chat-names.teams`:** the names of his chats,
  for the search skill ([242](242-search.everywhere.md#chat-names)).
- **Permissions:** the directory is mode 700, and the files are mode 600.
- **`teams.agentFiles: false`** stops chirp writing them. Signing out
  deletes them.
- **chirp's own records,** which that setting leaves as they are:
  `~/.config/agentic-works/teams/` holds Needs you's
  ([620](620-needs-you.teams.md)), its counts
  ([610](610-needs-you.rules.md)) and the meeting reminders'
  ([313](313-teams.calendar.md)). People's photos are in the extension's
  own storage ([330](330-people.photos.md)).
