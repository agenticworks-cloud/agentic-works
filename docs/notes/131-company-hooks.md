# 131 — The company's own hooks: `hooks` in company.json

*(Sean, 2026-12-18. A mail tool's reply text was read as HTML by the service behind it, so a reply's line breaks
collapsed and its paragraphs ran together. The tool's server isn't his ("i don't own" it), and a prompt asking each
agent to write HTML is a wish, not a fix: the fix had to be mechanical, a hook in front of the tool. Of where such a
hook comes from, "company.json hooks"; of the company's existing hooks (the secret check, installed into
`~/.claude/settings.json` by Agentic Works itself), "additive for now"; and to the plan below, "as described".)*
Built on works8, from local main at `75090ec0`; merged locally into main in `cd43f0ec` and included in 1.1.47. A
mutation check at the merge found six of its rules untested, and their tests were added on main the same day: the
command run with VS Code's own binary as Node, from a path with spaces and brackets, and the bounds of an id and a
timeout.

## What it is

The company file (README, "For a company's installer") gets a `hooks` list. Each entry:

| key | | |
|---|---|---|
| `id` | required | named as a skill's id is (lowercase letters, digits, single hyphens, at most 64); appears once |
| `event` | required | a Claude Code hook event, one of the Agent SDK's `HOOK_EVENTS` (`PreToolUse`, `PostToolUse`, `SessionStart`, …) |
| `matcher` | optional | the pattern Claude Code matches the tool's name against, such as `mcp__mail__respond` |
| `source` | required | a `.js` file; `~` expands, and a relative path is from the company file's folder, as a skill's `source` is |
| `timeout` | optional | seconds, an integer from 1 to 600; 10 by default |

An invalid entry rejects the file as a whole, as any invalid field does, the output channel naming it
(`hooks[1].id: … appears twice`). `src/company.js` checks it; `HOOK_EVENTS` there is the SDK's list, and a test reads
the SDK's `sdk.d.ts` so the two can't drift apart unseen.

## How a tab gets them

A Claude tab's process is started through the Agent SDK with launch settings (`claudeAgent.js` `launchSettings`):
the backend's, then the skill pack's (note 116), then, new, the company's (`opts.companySettings`). The SDK passes
these as the flag settings, above the user's own `~/.claude/settings.json` and below a managed policy; hooks from
every level run, so the company's run beside the user's and the pack's, and replace none.

`companyHooks.js` `companyHookSettings(hooks, node)` makes the settings: for each entry, a group under its event, with
its matcher if it has one, holding one command hook:

```
[ -x '<node>' ] && [ -f '<source>' ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 '<node>' '<source>'
```

`<node>` is `process.execPath`, the window's own Electron run as Node, so a machine needs no Node of its own; the same
form as the secret check's hook (note 112, `secretHookInstall.js`). Both paths are single-quoted (`shq`). When the
file or the Node isn't there, the hook exits 0 with nothing printed, and the call goes on as if there were no hook:
a company file that names a hook its installer hasn't put down yet blocks nothing.

The hook's stdin is Claude Code's hook JSON, and what it prints, its exit code and its stderr go back as they are. So
a `PreToolUse` hook can rewrite the call's input (`hookSpecificOutput.updatedInput`), refuse the call
(`permissionDecision: "deny"` with a reason, or exit 2 with the reason on stderr), or say nothing. Agentic Works reads
none of it.

The company file is read when a tab's process starts, as the rest of it is: a changed `hooks` reaches a tab at its
next start.

## Calls made in the build

- **Node scripts only** (`source` must end `.js`): run with the window's Node, nothing else is needed on the machine,
  and the command is the same on every platform the window runs on. A shell script would need a shell the company
  can't count on. *(builder's call)*
- **Additive.** The secret check keeps its own install into the user's settings; nothing is moved into `hooks`, and
  no `allowManagedHooksOnly` is set. *(Sean: "additive for now")*
- **Claude tabs only.** The terminal `claude` reads the user's settings, not a tab's launch settings, and Codex has no
  such hooks; neither is given them. *(Sean, to the plan: "as described")*
- **After the skill pack's.** Within an event, the pack's groups come first; Claude Code runs matching hooks in
  parallel, so the order only shows in the settings. *(builder's call)*
- **A quiet pass when the file is missing**, not a refusal: the hook is the company's, and its file not being there
  yet is the installer's state, not the call's. A company that wants a missing guard to block writes its check into
  the hook it does install. *(builder's call)*

## Known limits

- The terminal `claude` and Codex tabs don't run the company's hooks.
- A hook that hangs holds the call until its `timeout`.
- Nothing shows, in a tab, that a hook changed or refused a call, beyond what Claude Code itself says.

## Tests

- `test/company.test.js`: a valid `hooks` read (a relative and a `~/` source, the default timeout), each invalid case
  with its message, and `HOOK_EVENTS` against the SDK's.
- `parts/agents/test/companyHooks.test.js`: the settings' shape; each command run with `sh -c` and a hook's JSON on
  stdin, showing a rewrite, a refusal and an exit 2 pass through, and a quiet pass with the file or the Node missing;
  `launchSettings` with a pack and a company, the pack's hooks first.
- `parts/agents/test/host.test.js` ("the company's own hooks"): a Claude tab on an Acme Works company file with two
  hooks is handed them, each source beside the company file and run with this Node; none with no `hooks`, or no
  company file.
