# 270 — A third agent: Freehand first, then one of our own

Idea, 2026-12-07 (Sean). Status: not designed, nothing built. Written against Agentic Works 1.1.37.

## Why

Today a tab runs one of two agents, Claude's or Codex's, each the vendor's own
([note 210](210-agents.purpose.md#why-a-shell-and-not-an-agent)). Sean wants a third, not for anything those two can't
do ("it's not what they can't give me today") but as a door: "i just want to open the door to my own agent in the future
by starting with one and providing that as an option".

- **The end:** an agent of our own: our own loop, prompt and tools, calling a model through its API (Sean: "yes").
- **The first step:** an existing agent of that shape, offered beside Claude and Codex, never instead of them. It
  proves the door works before anything of ours goes through it.

## The first one: Freehand rather than OpenHands

Both were looked at on 2026-12-07. The lean is Freehand; it is not decided.

- **[Freehand](https://github.com/microsoft/freehand)** (Microsoft Research; MIT; alpha; paper
  [arXiv 2612.02442](https://arxiv.org/abs/2612.02442), 2026-12-01) has the shape our own agent would have:
  - a loop, a prompt of about 200 words, and one tool, `bash(command, timeout_s?)`;
  - its context is an editable `transcript.json` in the provider's own message format, with a one-line status of
    turns, tokens and cost each turn;
  - a Python package (`freehand-ai`, Python 3.10+).

  A door that fits it should fit ours, and it is small enough to fork as the start of our own.
- **[OpenHands](https://arxiv.org/abs/2407.16741)** (All Hands AI, formerly OpenDevin) is a platform: its own
  runtime and sandbox, many tools, an SDK, a CLI and a cloud. The door it needs is not the one our agent needs.
  Freehand's paper cites it only as related work.
- **The catch:** Freehand has no sandbox and no approval prompts. Its README says "the model's commands run with your
  permissions and nothing asks first"; its authors mean it to run in a container or virtual machine with scoped
  credentials.
- **Its claims, not checked here:**
  - Across 11 settings (Terminal-Bench, OSWorld and three others; not SWE-bench), it beats the first-party harnesses
    of Codex, Claude Code and Gemini CLI by 5.1 points on average, at 49% lower cost.
  - With a smaller model, that model's own harness may do better.

## What it changes in note 210

[Note 210](210-agents.purpose.md#why-a-shell-and-not-an-agent) keeps perch out of the loop, and the reason is cost:
- caching is the agent's;
- a subscription covers only the vendor's own agent.

A third agent gives that up for its tabs alone:
- it runs on an API key, billed per token;
- its caching is whatever its loop does;
- our own agent would own the loop, the tools, the permissions and the cost, which note 210 leaves to the vendors.

Claude and Codex tabs stay as they are.

## Where it would plug in

[Note 211](211-agents.architecture.md#the-agents) says: "Both agent modules take an `emit` callback and know nothing of
VS Code. They translate the vendor's events into the kinds above." A third agent is a third such module. How its events
reach the module is for the design to find out: Freehand is a Python program, not an SDK in the extension's process.

## Left for the design

- Which model and key a third-agent tab uses, and where the key lives ([note 230](230-profiles.how-a-tab-connects.md)'s
  profiles, or its own).
- How Freehand is installed and found: pip, or a copy of our own.
- Its commands' safety: a container, or no sandbox with the risk said plainly where the agent is picked.
- Which of a tab's features apply to it:
  - the composer's queue and stop;
  - permissions, which it never asks;
  - the usage meters;
  - handoff ([note 222](222-tab.switching-vendors.md));
  - MCP servers, skills and instructions files.
- What a tab of our own agent would need that Freehand's didn't.
