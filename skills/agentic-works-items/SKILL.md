---
name: agentic-works-items
description: Find which Teams chat, Jira ticket, Confluence page, pull request or commit the user means when they don't name it ("what is his ask?", "what does she want?", "the chat", "this ticket", "this page", "this PR", "this commit"): the one in front in Agentic Works, else the last one they looked at. Use it before answering about one, replying in one or changing one.
---

# Which item the user means

The user often points at a chat, ticket, page, pull request or commit without naming it. Work out which one before you
answer. Follow these steps in order.

## 1. What the conversation is already about

If the conversation already names an item, stay on it. That includes an Ask chat that was opened for an item: its first
prompt names the item, so "what is his ask?" in the Ask chat for a Teams chat stays on that chat, whatever is in front.

In a terminal in a git checkout, "this PR" or "this commit" may mean the branch's own. If that is not the last one the
user looked at, ask which one they mean.

## 2. The item in front

If the IDE context names an item in front (a Teams conversation, Jira ticket, Confluence page, PR or commit), take it.

## 3. The last one looked at

Otherwise read the copy of the last item the user looked at. Each kind has one file:

| Kind | File |
| --- | --- |
| Teams chat or channel | `~/.chirp/current.teams` |
| Jira ticket | `~/.jay/current.jira` |
| Confluence page | `~/.jay/current.confluence` |
| Pull request | `~/.cache/agentic-works/repo-pages/current-pr.md` |
| Commit | `~/.cache/agentic-works/repo-pages/current-commit.md` |

When the words could mean more than one kind ("his ask" could be someone in a chat, a ticket's reporter or a PR's
author), read the copies and take the one with the latest `# Brought to the front:` line. A copy with no such line
counts as the oldest.

## How to answer

- Say in a few words which item you read, so a wrong pick shows at once: "Your chat with Mia and Ben: ...".
- If the item is no longer in front, say when it was looked at too: "Your chat with Mia and Ben, looked at 3 h ago: ...".
- Change nothing unless the user tells you to. No reply, comment, edit, approval or merge on your own.
- If there is no copy to read (signed out, nothing opened yet, or the part is switched off), say so in one line and name
  the part to open: Teams, Jira & Confluence, or Repos.

## Reading more

Each copy's header names its item: the ids, key or address. To read more than the copy holds, use them with the tools
that are connected: a Microsoft 365 or Jira MCP server, or `gh`. If the one you need is not connected, say which is
missing.
