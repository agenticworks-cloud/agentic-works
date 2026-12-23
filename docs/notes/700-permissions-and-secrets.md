# 700 — Permissions and secrets

What an agent may do without asking, and what it may see.

## Permissions

- [710](710-permissions.per-folder.md) — the design: what a Claude tab may do without asking, with switches per folder
  and per copy of a repo, and five for every tab; and what a card says when Claude Code's safety check is what asked

## Secrets

The design is 720 to 723, each adding to the one before. 724 walks through all of it. The check (720) is off by default
since 1.1.52; the copies (721) and the filter (722) hide a secret whatever its switch says.

- [720](720-secrets.tool-output.md) — the secret check on what tools return: an ask before a secret store is read, keys
  kept from the agent, and an ask before a tool sends one
- [721](721-secrets.copies.md) — the copies agents read (a chat, a ticket, an email): a secret is hidden when one is
  written, and used by its handle, with `aw-secret`
- [722](722-secrets.mcp-answers.md) — an MCP server's answers: `aw-mcp-filter`, which stands in front of the server
- [723](723-secrets.one-way-to-hide.md) — one way to hide an MCP answer: the check hides it as the filter does
- [724](724-secrets.key-from-a-chat.md) — a walkthrough, with diagrams: an agent uses a key someone sent in a chat
