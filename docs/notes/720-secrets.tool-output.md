# 720 — The secret check on what tools return: ask before a secret store is read, keep keys from the agent

A design, 2026-12-01, from a proposal Sean brought after an agent's command printed credentials, and from tests of what
Claude Code's hooks can do; and what was built from it. Where the build differed from the design, the text below says
what was built. What Sean said or asked for is marked *(Sean)*; what I decided is marked *(my call)*, for him to check.
Three choices were his; he took my recommendation on each (2026-12-01: "your recommendation"). The plan the build
followed was deleted at the end; its last commit is `daf7052`
(`git show daf7052:docs/superpowers/plans/2026-12-01-secret-check-tool-output.md`). The Agents part's own page,
[parts/agents/README.md](../../parts/agents/README.md), describes the secret check for its users. A change after use,
2026-12-03, to the buttons on a tab's note, is in
[After use: the note's buttons](#after-use-the-notes-buttons-2026-12-03). An addition of 2026-12-12, asking before an
MCP tool sends what looks like a secret, or sends after the agent has read someone else's text, is in [Sends](#sends).

**Off by default since 1.1.52** *(Sean, 2026-12-20: "can we make it turn off by default")*; it was on before.
`agents.secretCheck.enabled` ([Settings](#settings)) or **Agents: Turn the Secret Check On for This Folder** turns it
on; since 1.1.53 Get started has no step for it
([note 101](101-agentic-works.md#follow-ups-after-this-project)). While it is on nowhere, its entries are not in
`~/.claude/settings.json` either (since 2026-12-23: **Off**, in [Where it runs](#where-it-runs)). Below, the check is on
unless a line says otherwise.

## Why

An agent ran a script that read a secret from a cloud secret manager (Agentic Works 1.1.30, Claude Code 2.1.333). The
secret's JSON was nested differently than the script assumed, so the script put the whole JSON in an HTTP header.
Python refused the header and printed the value in its error message. That error was the command's output, so it went
straight to the model and into the session's record: an access token and a refresh token for an artifact registry,
and an AWS access key and secret key. They are being rotated.

`agents.secretCheck` was on and did not fire. It checks the message the user types, before it is sent (the Agents
part's [Secret check](212-agents.features.md#the-composer)). A tool's output never passes through the
composer: Claude Code hands it to the model itself. And the commands an agent runs are the likelier way for a secret
to reach the model: reading a config, `kubectl get secret`, a crash dump, an error that echoes its input.

Sean's proposal: Agentic Works already manages each agent's settings, so it can install two hooks. Before a command,
ask before a secret store is read: *"Decision: ask (not deny), with the reason, so a deliberate read stays possible.
This is the one that prevents a leak."* After a command, run the secret check's own rules on the output and say so at
once: *"It turns a silent leak into a visible one, so rotation starts immediately."*

## What Claude Code and Codex can do

Tried on 2026-12-01 with Claude Code 2.1.321 (the one the Agents part's Agent SDK ships), throwaway hooks, and AWS's
published example key. "Reached the model" was judged by what the model answered; "the session file" is the session's
`.jsonl` under `~/.claude/projects/`.

| What the hook does | Result |
|---|---|
| PreToolUse answers `permissionDecision: "ask"` with a reason | A permission prompt. In an SDK session `canUseTool` gets `decisionReasonType: "hook"` and the reason as `decisionReason`, in `bypassPermissions` mode too |
| PostToolUse answers `updatedToolOutput` | The output is replaced before the model gets it, for every tool. The model, the SDK's stream (what an Agents tab shows) and the session file had only the replacement. A replacement not in the tool's own output shape (for Bash: `stdout`, `stderr`, `interrupted`, …) is ignored and the original goes on |
| PostToolUse answers `continue: false` | The turn stops before the output is sent. The output is sent with the user's next message |
| The command fails (exits non-zero) | Claude Code runs PostToolUseFailure instead. It cannot replace the output, and its `continue: false` is ignored: the turn went on and the model got the output, key and all |
| An in-process hook (SDK `options.hooks`) for PostToolUseFailure interrupts the turn (`query.interrupt()`) before it returns | The tool's result becomes Claude Code's "interrupted" text. The output reached neither the model nor the session file. Only an SDK host can do this; an Agents tab is one |
| Any hook's `systemMessage` | Shown by Claude Code in a terminal. In the SDK's stream, a `system` message of subtype `informational` (*"PostToolUse:Bash says: …"*), which the Agents part shows nowhere today |

Also:

- The Agents part's permission switches never answer a hook's ask ([note 710](710-permissions.per-folder.md): a hook's
  ask is a person's). Its permission card did not show the reason then; it does since 1.1.33.
- An SDK session that leaves `settingSources` unset loads `~/.claude/settings.json`, as the Agents tabs do; so do
  `claude` in a terminal and Claude Code's own VS Code extension.
- **Codex** 0.171 (the ChatGPT extension's) has hooks, a stable feature that is on. From its own error messages (not
  tried): a PreToolUse hook can only deny (`ask` and `allow` are "unsupported"), and a PostToolUse hook cannot replace
  output. The Agents part's Codex tabs have no permission prompt in any case: Codex settles approvals by policy.

So the incident's own case, a failed command, can be kept from the model in an Agents tab, and cannot in a terminal.
A command that succeeds can have its secrets kept from the model everywhere.

## Goals

- **Ask before a secret store is read** *(Sean)*: the agent's command waits for the user, who sees why.
- **Keep what the rules find from the agent** wherever Claude Code allows it *(my call, from the tests)*: everywhere
  for a tool that succeeded, and in an Agents tab for one that failed.
- **Say at once what could not be kept back** *(Sean)*: the user is told, naming the rule and never the value; the
  agent is told not to repeat or use the value.
- **One setting for all of it** *(Sean)*: `agents.secretCheck.enabled` and `agents.secretCheck.ignore` govern typed
  messages and tool output alike, per folder as now. A new `agents.secretCheck.commands` adds commands to ask about.
- **Every Claude Code on the machine** *(Sean: hooks in `~/.claude/settings.json`)*: the Agents tabs, `claude` in a
  terminal, and Claude Code's own VS Code extension.
- **Installed and kept current by the extension** *(Sean)*: *"Hooks install and update with the extension; a user's
  own hooks in ~/.claude/settings.json stay intact."*

## Non-goals

- **Every secret.** The rules find what they know (the table in the Agents part's Secret check). A token shaped like a
  UUID, a bare password, or a value in a layout they do not read (a `vault kv get` table, a `"Value"` field) passes
  unless something beside it is found.
- **An agent working around it.** A value printed encoded, split or reversed is not recognized. The check is for
  accidents.
- **A script that reads a secret store itself.** The first hook sees the command line: `python3 fetch.py` is not asked
  about even when the script calls the secret manager. Its output still goes through the second hook.
- **What reaches the model other than as a tool's result**: a background task's notifications, other hooks' context,
  files the user attaches.
- **Output that only repeats what the agent wrote** (Write, Edit, MultiEdit, NotebookEdit, TodoWrite): the agent has it
  already *(my call)*.

## Anti-goals

- **A check that gets in the way of normal work**, which people then turn off.
- **The value anywhere Agentic Works writes or shows**: a message, a note, a log, a card, the settings file.
- **A stale or broken hook that blocks every command**: when its program cannot run, it lets everything through
  *(my call)*.
- **A check that fails silently**: when it could not check an output (it crashed, timed out, or the output was past
  its size limit), the user is told *(my call)*.
- **Touching the user's own hooks.**

## Before a command: ask

**What asks** *(Sean's list; the exact patterns are the builder's)*:

| Kind | What |
|---|---|
| Secret stores | `gcloud secrets versions access`; `aws secretsmanager get-secret-value`; `aws ssm get-parameter`, `get-parameters` or `get-parameters-by-path` with `--with-decryption`; `vault read`, `vault kv get`; `kubectl get secret` (or `secrets`) with `-o yaml`, `-o json`, `-o jsonpath=…` or `-o go-template=…` *(jsonpath and go-template my call: they print values too)*; `az keyvault secret show`; `op read` |
| Credential files | a Bash command that names `~/.netrc`, `~/.aws/credentials`, `~/.docker/config.json`, a `.pem` file or a private key `id_*` (not `*.pub`); the Read tool on one of them *(Read my call)* |
| The user's own | each regular expression in `agents.secretCheck.commands` that matches part of a Bash command |

A credential file given to the program that uses it (`ssh -i ~/.ssh/id_ed25519 host`, `scp -i …`) does not ask *(my
call: those do not print it)*.

**The ask** says what allowing means: *"This reads a secret store (gcloud secrets versions access). If you allow it,
the agent will see the secret."* In an Agents tab the permission card shows that line above the command (new); Claude
Code in a terminal shows it in its own prompt. The tab's switches never answer it.

**Allowed**, the agent gets that command's output as it is, unchecked *(my call: Sean's "a deliberate read stays
possible"; hiding part of it would make the read half-possible, and the rules miss much of what secret stores print, so
it would also give a false sense of safety)*. The ask is the protection: in the incident, a prompt saying the agent
would see the secret is the moment to say "pipe it into the script, don't print it".

## After a tool: keep it from the agent, or say it was seen

Every tool's output is checked *(Sean)*, except output that only repeats what the agent wrote (Non-goals) and the output
of a command the user allowed above. The check is the composer's (`findSecrets`), with the same `ignore` expressions and
the same **Not a secret** hashes *(my call: one list of exceptions for both)*. An MCP server's answer is hidden as
`aw-mcp-filter` ([note 722](722-secrets.mcp-answers.md)) hides one: the same rules, the answer as one unit, ids
kept, each value held by a window with a handle, the filter's notice first, and the turn goes on. So an answer the
filter has hidden comes out unchanged ([note 723](723-secrets.one-way-to-hide.md)). The answers of the servers on
the user's own machine (`codebase`, `ide`) are checked as below, as every other output is.

The "Secret assignment" rule learns the names it misses today *(my call; the composer gains them too)*: camelCase
(`accessToken`, `clientSecret`, `refreshToken`, `sessionToken`), `api-key`, and names that run on past the word
(`AWS_SECRET_ACCESS_KEY`, `"SecretAccessKey"`, `secret_key`). AWS's own credential output is then named for what it is.

**A named rule matched** (every rule but "Random-looking string").

**Strict** *(Sean, taking my recommendation)*. For a tool that succeeded, the agent gets none of the output, only
*"[Output withheld by Agentic Works' secret check: it held an AWS access key.]"*, and the turn stops. Nothing else in
the output reaches the agent either, which matters because a match often sits beside values the rules do not read (a
password next to a token). A false match (AWS's own example key in a test file) stops the work too, until the user says
**Not a secret** or adds an `ignore` expression. Not taken: replacing only the values found and letting the turn go on.
A named match means credential material is in that output, which is when the user should look before the agent goes
on, and the secret beside the one the rules recognize would get out. The proposal stops the turn too.

For a tool that **failed**, the same in an Agents tab: its hook stops the turn before the output is sent (the interrupt
above), so the agent gets none of it. In a terminal nothing can be held back (below).

**Only random-looking strings matched**: the rule is on for tool output *(Sean, taking my recommendation)*, and it only
hides. Each such string is replaced, wherever it appears in the output, by `[secret hidden: <rule name>]`,
with one note per tool call, and the turn goes on; a failed tool's output, which cannot be hidden, is let through with a
quiet note. Command output has many long base64 runs that are not secrets (a file's contents from
`gh api …/contents/…`, public keys in `known_hosts` or `*.pub`, `go.sum` hashes, signatures), and a hidden blob costs
the agent little; the rule catches secrets of shapes nobody planned for.

**What each side is told** (the wording is the builder's, within these):

- *The agent*, in place of the output or with it: what was kept back and why, and *"do not try to read it another way;
  if you need it, ask the user"*. After a stopped turn, the user's next message carries one line saying why the last
  command was stopped (the tab's existing records line, *my call*). Once the user says **Not a secret**, that line
  says so instead (After use, below).
- *The user, in a tab:* a note naming the rule and the tool, with **Not a secret**, **Show** and **Why?**. The note
  shows where the value was (the field or line, with the value replaced) and its length, never any of its characters
  *(my call)*; **Show** puts the values under the note for the user alone, when asked *(Sean, 2026-12-03)*. The tab
  masks found values in what it shows of that output, live and when the session is loaded again.
- *The user, in a terminal:* Claude Code's own message, from the hook: *"Kept from the agent: an AWS access key, in the
  output of Bash."*

**Never claim it was kept back when it was not** *(my call)*. A Claude Code too old for `updatedToolOutput` passes the
original on silently. A tab knows the version Claude Code reports when it starts (`claude_code_version`): with one too
old, it stops the turn from its hook for a succeeded tool too. The terminal program reads the version from the session
file and, with one too old, says the agent may have seen it. With no version to read (no session file, as with
`claude -p --no-session-persistence` or an SDK program that keeps none), it does not replace the output either, and says
it could not read the version.

**In a terminal, a failed tool: say it was seen.** The user is told at once, by Claude Code's message: *"The agent has
seen an AWS access key, in the output of a Bash command that failed. Treat it as exposed: rotate it."* The agent is
told: *"This output held an AWS access key, which the user will rotate. Do not repeat it, use it, or write it
anywhere."* The turn cannot be stopped (Claude Code ignores the hook's stop here); the proposal's stop waits for Claude
Code (Follow-ups).

**A write that holds a placeholder is refused** *(my call)*. An agent that saw `[secret hidden: …]` in a file it read
could write the placeholder back over the real value (an edit to `~/.aws/credentials` that wipes its keys). A
PreToolUse check refuses Write, Edit, MultiEdit and NotebookEdit whose new content holds a placeholder, and a Bash
command that does, telling the agent to edit around the hidden value.

## Where it runs

**Agents tabs: in the extension** *(my call)*. Each Claude tab gives the Agent SDK the hooks as functions
(`options.hooks`) that call the check directly. They read the tab's folder's settings exactly as the composer does,
use the **Not a secret** hashes, keep found values in memory only (the hook, until the tool's result has been compared
with them, to tell whether Claude Code took the replacement; the host, beside the note's hashes, the first 4,000
characters of each for **Show**: After use, below), show notes and reasons in the tab, and are the only way to hold
back a failed command's output. No program starts per tool call, and a tab is covered even when
`~/.claude/settings.json` cannot be written.

**Every other Claude Code: `~/.claude/settings.json`** *(Sean)*. Agentic Works keeps one small program, the same check,
at a fixed place, `~/.local/share/agentic-works/secret-check/`, beside the Agents part's other folders there
(`codeindex`, `voice`); one for every VS Code that runs Agentic Works *(my call)*. Its entries in
`~/.claude/settings.json` run it for PreToolUse (Bash, Read, the write tools and, since 1.1.42, the MCP tools:
[Sends](#sends)), and for PostToolUse and PostToolUseFailure (every tool). In an Agents tab's own Claude Code these
entries step aside, so nothing runs twice; a `claude` started by a command in a tab is checked like any other (how is
the builder's: the variable the tab sets must not pass to its commands' children, or the program must tell the tab's
process from theirs).

- **Settings.** The program cannot read VS Code's settings, so the extension keeps files beside it. `check.json` holds
  `enabled`, `ignore` and `commands` at the user's level, the **Not a secret** hashes and the extension's own install
  folder, the same from every window. Each workspace folder open in a window has a file of its own with the values that
  folder, or its workspace, sets. They are rewritten when any of them changes. For a call, the program looks up from
  Claude Code's working directory for the innermost folder with a file, takes what that file sets, and the rest from
  `check.json`; with no `check.json`, from the defaults (off since 1.1.52, on before; no exceptions).
- **Install and update**, at each start of the extension while the check is on somewhere (**Off**, below): its entries
  are added if missing, and rewritten if they name an old place or an old `node`. It knows its own entries by the
  program's path and never changes another; the user's own hooks for the same events stay beside them. The safeguards
  are the ones the Agents part's backend switch had until profiles replaced it on 2026-12-04
  ([Security and privacy](212-agents.features.md#security-and-privacy)): an atomic write, and a file that is not plain
  JSON is left alone, with one note saying so. So is a file that is a link (a dotfile manager's, which the atomic write
  would cut) or read-only, and one that can't be read; the note says which. Since 1.1.47 an open window also looks at
  the file every 5 seconds, and installs again when its entries are gone or an older version's are back
  ([note 131](131-folders-under-one-name.md#settled-for-the-build)).
- **Which `node`.** The one the extension itself runs in, written into the entry; a VS Code update moves it, and the
  extension rewrites the entry at its next start.
- **When it cannot run**, it lets everything through *(my call: never block work for a missing program)*: the entry is
  a shell line that runs the program only if it and its `node` exist, and the program does nothing once the extension
  folder named in its settings is gone. On uninstall the extension removes its entries and the folder, where VS Code
  lets it (`vscode:uninstall`).
- **Off.** With `agents.secretCheck.enabled` false for a folder, the hooks do nothing there. While the check is on
  nowhere, as by default, the entries are not in the file at all *(2026-12-23. They stayed until then, my call: "no
  churn in the user's file". But every tool call outside the tabs then started `node` for nothing, about 20 ms each;
  found while the notes were moved, and Sean: "fix". Built on the branch `four-fixes`, from local main at
  `0d8532a0`, merged locally into main in `99206757` and included in 1.1.56)*.
  - On *somewhere* is read from the files the program reads: `check.json` says so, or any folder's own file does. A
    folder whose window is closed counts, as Claude Code may still run there. So does one that isn't there now: its disk
    may only be unmounted, and the check has to be there when it is back *(my call)*.
  - A window puts the entries in, or takes them out, when it starts and when the setting changes, the user's, a
    workspace's or a folder's. A Claude Code that is running takes the change up by itself, by
    [its documentation](https://code.claude.com/docs/en/settings) (not tried): it watches its settings files, hooks
    included, and only a change its watcher missed waits for the session's next start.
  - The look at the file every 5 seconds puts them back only while the check is on somewhere. With it off, it leaves
    this version's in when they are back: a window still on 1.1.47 to 1.1.55 puts them back whenever they go, and the
    two would take turns. They are out for good at the first start after the last such window *(my call)*.
  - The program and its settings are kept current all the same, so turning the check on needs only the entries *(my
    call)*. With the check off, a file that can't be changed (a link, read-only, not plain JSON) keeps the entries it
    has, and only the trace says so *(my call: they find the check off, and let every call through)*.
- **Disabled.** Disabling the extension, or turning the Agents part off, leaves the entries and the program in place:
  Claude Code outside the tabs goes on being checked with the last settings written. That is the safe direction.
  Uninstalling the extension removes them.
- **Runs with nobody watching** (`claude -p`, SDK scripts that load the user's settings): an ask there is a refusal, as
  any ask is with no one to answer it. Intended *(my call)*: a script that reads secret stores unattended can be pointed
  at a folder with the check off. Output is checked and kept back as in a terminal, but `claude -p` tells nobody: it
  prints neither the hook's message nor the stop's reason, and a stopped run ends as a success with an empty answer.
  An SDK script does get them, as `informational` messages in its stream
  ([What Claude Code and Codex can do](#what-claude-code-and-codex-can-do)). Tried on 2026-12-13 with
  `claude -p --output-format stream-json --verbose` and an MCP tool that read a chat message holding AWS's published
  example key:
  - Claude Code 2.1.330: the output was withheld and the run stopped. It ended with an empty `result`,
    `"subtype": "success"` and `"terminal_reason": "hook_stopped"`. The placeholder was in the stream's tool result
    only, and nothing was on stderr. Since 1.1.45 an MCP answer is hidden where the value stands, and the run goes on
    ([note 723](723-secrets.one-way-to-hide.md)).
  - Claude Code 2.1.119, too old to replace output: the model was given the key and the hook's line not to repeat it.
    The user's warning (*"The agent may have seen …"*) was in neither the stream nor stderr.

**Codex: later** *(Sean, taking my recommendation)*. Codex's hooks can refuse a command but not ask, and cannot hide
output; what Codex could have is in Follow-ups. This design builds Claude.

## Flows

An Agents tab, the incident's case: a command that fails and prints a secret in its error.

```
 Model             Claude Code              Tab's hooks              Agents tab                User
   |                    |                         |                        |                       |
   |-- Bash: python3 -->|                         |                        |                       |
   |   fetch.py         |-- PreToolUse ---------->|                        |                       |
   |                    |<-- nothing to ask ------|                        |                       |
   |                    |   [the settings.json entries run too: they see the tab and step aside]   |
   |                    |-- run it: exit 1, the error holds the JSON       |                       |
   |                    |-- PostToolUseFailure -->|                        |                       |
   |                    |                         |-- AWS access key found (a named rule)          |
   |                    |<-- interrupt -----------|                        |                       |
   |                    |   (the result becomes the "interrupted" text;    |                       |
   |                    |    nothing is sent to the model)                 |                       |
   |                    |                         |-- note: rule, tool --->|                       |
   |                    |                         |                        |-- "Kept from the ---->|
   |                    |                         |                        |   agent: …"           |
   |                    |   [next message: it carries one line on why the command was stopped]     |
```

The same command in a terminal: nothing can be held back.

```
 Model             Claude Code (terminal)   sh line + program        settings file             User
   |                    |                          |                        |                       |
   |-- Bash: python3 -->|                          |                        |                       |
   |   fetch.py         |-- PreToolUse ----------->|-- read --------------->|                       |
   |                    |                          | [not on the list: nothing]                     |
   |                    |-- run it: exit 1, the error holds the JSON       |                       |
   |                    |-- PostToolUseFailure --->|-- read --------------->|                       |
   |                    |                          |-- AWS access key found: cannot be replaced     |
   |                    |<-- message for the user; |                        |                       |
   |                    |    a line for the model  |                        |                       |
   |<-- the error, with the key, and the line      |                        |                       |
   |                    |-- "The agent has seen an AWS access key … rotate it" -------------------->|
   |                    |   (the turn goes on: the hook's stop is ignored here)                     |
   |                    |                          | [program or node missing, or the extension     |
   |                    |                          |  gone: exit, nothing done]                     |
```

An Agents tab: a deliberate read of a secret store.

```
 Model             Claude Code              Tab's hooks              Agents tab                User
   |                    |                         |                        |                       |
   |-- Bash: gcloud --->|                         |                        |                       |
   |   secrets versions |-- PreToolUse ---------->|                        |                       |
   |   access …         |                         |-- on the list: a secret store                  |
   |                    |<-- ask, with reason ----|                        |                       |
   |                    |-- canUseTool (hook, reason) -------------------->|                       |
   |                    |                         |                        |-- card: "If you ----->|
   |                    |                         |                        |   allow it, the agent |
   |                    |                         |                        |   will see the secret"|
   |                    |                         |                        |<-- Allow -------------|
   |                    |<-- allow ----------------------------------------|                       |
   |                    |-- run it                |                        |                       |
   |                    |-- PostToolUse --------->|                        |                       |
   |                    |<-- nothing (allowed) ---|                        |                       |
   |<-- the secret -----|                         |                        |                       |
   |                    |   [Deny: the command does not run; the agent is told it was refused]     |
```

## Settings

| Setting | Scope | What it does |
|---|---|---|
| `agents.secretCheck.enabled` | resource | Off, the default since 1.1.52: no check of typed messages, no asks, nothing kept back; per folder as now |
| `agents.secretCheck.ignore` | resource | A value that one of these expressions matches in full is neither flagged nor kept back |
| `agents.secretCheck.commands` (new) | resource | Regular expressions; a Bash command that one of them matches asks before it runs, naming the expression |

**Not a secret** (hashes, for every folder) covers tool output too: a note's hashes go with each value's rule and length
(the event's `allow`: `[{ hash, rule, length }]`), which are kept beside the hash with when it was marked, as the
composer's are (note 212, 2026-12-02). **Agents: Remove Values Marked Not a Secret…** takes back the ones picked and
**Agents: Clear Secret-Check Exceptions** clears them all, for both. The tab's **Off for this repo** and the commands
that turn the check off or on for a folder cover tool output too.

## Left to the builder

- The exact patterns for the commands and files, and their tests, including commands that must not ask.
- Finding and replacing values in any tool's output shape: every string in it, keys excepted.
- A size past which output is not checked, if one is needed to keep tool calls quick (the user is told, as above).
- The settings file's format, and how two windows that write it keep each other's folders.
- How the terminal program knows that a PostToolUse follows an ask the user allowed (it saw the ask for that call's
  id).
- The oldest Claude Code with `updatedToolOutput`.
- What Claude Code gives a hook for an output too large to keep inline (it may save it to a file the agent can Read;
  that Read is checked too).
- Whether Claude Code's own VS Code extension shows a hook's message; if not, a follow-up.
- The exact wording of the notes, the card's reason and the agent's lines, within the texts above.

Answered in the next section.

## Decided in planning

My calls, 2026-12-01 and 2026-12-02: those made while writing the build plan, and those made during the build, as its
reviews found what the plan had not settled. Each answers an item above or narrows one.

- **Commands that ask.** Each part of a pipeline or command list is tried (split at `|`, `&`, `;`, `&&`, `||` and new
  lines, a leading `(` or `{` dropped), after any leading `NAME=value` and `sudo`, by its command's base name
  (`/bin/cat` is `cat`). Credential files narrow the table above. A file asks only when a command that prints it reads
  it (`cat`, `less`, `more`, `head`, `tail`, `bat`, `strings`, `xxd`, `od`, `hexdump`, `base64`, `grep`, `egrep`,
  `fgrep`, `rg`, `awk`, `sed`, `jq`, `yq`, or `openssl` `rsa`, `pkey`, `ec`, `pkcs8`, `pkcs12`), or the Read tool reads
  it. A `$(…)` stays in its word and keeps one level of nested parentheses (`$((1+2))` asks again)
  *(my call)*. A `.pem` asks only when its name holds "key": most `.pem` files are certificates. Private keys: `id_rsa`,
  `id_dsa`, `id_ecdsa`, `id_ed25519`, alone or with a suffix, never `.pub`. A file that does not ask is still checked
  when it is read, and a private key in it is withheld.
- **The "Secret assignment" rule.** New names:
  - a prefix of pieces ending in `_`, `-` or `.`: `db_password`, `GITHUB_TOKEN`, `x-api-key`, `config.password`;
  - `accessToken`, `refreshToken`, `sessionToken`, `authToken`, `idToken`, `bearerToken`, `clientSecret`, `apiKey`,
    `secretKey`, `secretAccessKey` and `privateKey`, with their `_` and `-` forms.

  What it no longer counts as a value:
  - code: an unquoted call or subscript (a name or dotted name, then `(` or `[` and what goes in it), a dotted name,
    or a name and `;` after a space (`token = jwt.encode(payload, key)`, `password = request.form["password"]`,
    `api_key = settings.API_KEY`, `password = userInput;`). Today's rule flags these, and strict mode would stop the
    agent on most files that handle logins. A name and `;` with no space before it is a value: a connection string's
    `Password=…;`, a shell's `export DB_PASSWORD=…;`;
  - a pagination token: `next_page_token`, `NextToken`, `pageToken`;
  - *(added 2026-12-03, after reads of the Agents part's own `extension.js` were withheld for `token: typed,`)* more
    code, after a space or tab and only of letters and `_` (a value with a digit or another sign, such as `$`, is
    likelier a secret): a name with `,` `)` `}` or `]` after it, or with an operator of code (`||` `&&` `?` `==` `!=`
    and their likes) or a closing bracket after a space (`token: typed,`, `apiKey = apiKey || undefined`), and the
    same after `!` (`secret = !isPublic && x`); `return`, `typeof`, `function` or `lambda` (`case 'apiKey': return`);
    a name after `++` or `--` (`token = ++tokens;`); an arrow function's parameters (`token: (login) => …`). Also a
    number as a price per token (`input_cost_per_token: 3e-06`). Not `;` or the signs of sums and comparisons after a
    space, which a value's words are written with too: `password = SuperSecret ; production` is an INI file's value
    and its comment. A review the same day found what the first cut let through, and it is caught again:
    `password: !Welcome`, `{user: admin, password: Pa$$word}`, that INI line, and a key after `per_token:`. Now missed
    with them: a password of letters only with code's shape after it, as in a `key: value, key: value` line
    (`password: letmein, user: x`) *(my call)*. Code that sums or compares a name (`password = prefix + suffix`) still
    counts as a value *(my call)*.

  Now missed: an unquoted password shaped like code (`Pa55.word`, `Pa55(word)`), and a token of dot-joined pieces
  each under 32 characters *(my call: the design chose it to keep strict mode off code that handles logins)*. Code
  written `password=userInput;` now counts as a value. The composer gains all of this. Its matching is made linear in
  the text's length: 100,000 matches took 8 s.
  - The page-token skip belongs to this rule only *(my call)*: a long page token (`NextToken`) is still hidden in
    place as a random-looking string, and the rest of the output reaches the agent. If an agent cannot follow a long
    page token, that is why.
  - A value keeps a trailing `;` (`Password=<value>;` reports the value with it), as before this branch *(my call:
    trimming would change the **Not a secret** hashes people already hold; a named find withholds the whole output
    either way)*.
- **What a withheld output looks like.** Claude Code ignores a replacement that does not have the tool's own shape, so
  the shape stays:
  - the first string that held a value becomes the withheld line;
  - every other string is emptied, except fields that name the output rather than hold it (`type`, `filePath`, `url`,
    `query`, an agent's id, …) when they held no value;
  - images and other base64 payloads are neither checked, nor changed, nor counted toward the size limit: the
    random-looking rule would hide them and break the image. A payload is a string under `base64`, `blob` or
    `image_data`; under `data` beside a binary type (a `mimeType`, `mediaType`, `media_type` or `type` such as
    `image/png`, or a `type` of `image` or `audio`); or under a key that is a binary type. Binary types are `image/`,
    `audio/`, `video/`, `font/`, `model/` and `application/`, except `application/` text: `json`, `xml`, `javascript`,
    `ecmascript`, `x-www-form-urlencoded`, `yaml`, `x-yaml`, and any `+json` or `+xml`. `text/` is checked *(my call:
    `text/plain` is printed output)*. Claude Code's own PDF (`file.base64`) and notebook (`image_data`) shapes carry no
    type beside the payload, which is why those keys count alone.
  - When output is withheld, a kept field (`url`, `filePath`, …) that contains any found value is emptied too *(my
    call: a found value must not reach the agent through a kept field)*.

  In a tab, the tool's result as Claude Code passed it on is compared with what was found. If a value is still there,
  the note says the agent has seen it.
- **Hiding** replaces a random-looking string where it was found and wherever else it appears in that output. A value
  found by both the random rule and a named rule counts as named, at the position it was first found *(my call: any
  named match withholds)*. The kept-field and where-line comparisons use every found value; the cap of 100 values is
  only for hiding a value wherever else it appears in whole strings *(my call: kept fields and windows are short, and a
  value must never reach the agent or the user's note unmasked)*. Kept fields are compared with all the values through
  a small Aho-Corasick automaton *(my call: the native search per value took 12.3 s on 34,000 records with a value
  each, past the 10 s timeout, so the original output would have passed)*; its build costs about 260 ms at 30,000
  values and 600 ms at 60,000, which is accepted *(my call: real outputs hold few values)*.
- **A tool that failed is checked as one that succeeded** *(my call)*: the same size cap, the same distinct values, the
  same rules. A failed call of a tool that only repeats what the agent wrote (Non-goals) is not checked, its error
  repeating the agent's own input.
- **Whether the agent has seen a value.** The comparison with the tool's result as Claude Code passed it on counts a
  value spanning lines also by each of its lines of 16 or more characters *(my call: a Read result reaches the model
  line-numbered, and a private key spans lines; a long line of a key seen elsewhere can give a false "has seen")*.
- **Stopping, in a tab.** For a tool that succeeded, the output is replaced and the hook stops the turn
  (`continue: false`); there is no interrupt, so background tasks go on. A held-back call (a failed tool, or a Claude
  Code too old to replace) always stops the turn, whatever Claude Code's cancel signal says *(my call: the stop is the
  protection there, and the hook's answer changes nothing the agent sees)*. Claude Code's cancel signal says it has
  stopped waiting for the hook, so the original output has gone on to the agent. It is read after the hook yields two
  turns of the event loop *(my call: one turn runs before the poll that reads Claude Code's cancel line)*; on the
  held-back path, just before the stop, for the words only *(my call: the stop has Claude Code cancel the hooks it waits
  for, this one too, so after the stop the signal is aborted whatever came before, as the live checks showed against
  2.1.321; the stop still comes before the hook returns, which Claude Code, while it waits, waits for)*. Once Claude
  Code has stopped waiting, nothing is replaced. A value the check would withhold is then said as one the agent may
  have seen (*"…: Claude Code stopped waiting for the secret check. Treat it as exposed: rotate it."*), naming its
  rules, loud, with **Not a secret** and **Why?** and no record for the next message *(my call: never claim it was kept
  back when it was not)*. Random-looking strings are said as not hidden. The interrupt is for a failed tool, and for a
  Claude Code older than 2.1.321. That is the oldest version tried with replacement; older ones are treated as unable
  to replace. The terminal program reads the version from the session file (its last 256 KB, else its first 64 KB).
  When none is found, it does not replace either, and its message says it could not read the version, not that the
  version is old *(my call: were it older, the replacement would be ignored while the message said the output was kept
  back)*.
- **Size and time.** Output over 2,000,000 characters is not checked, and the user is told. Below that, the check takes
  about a second at most (measured on 2,000,000 characters of several shapes after the change below: 750 ms at worst,
  for 48,000 distinct random-looking values). The private-key rule reads the text once: a header's block runs to the
  first END marker that starts after it, from one pass over the END markers, else it is the header alone. With one
  search per header, 2,000,000 characters of headers with no END took seconds. The entries' timeout is 10 s; when
  Claude Code stops the program there, Claude Code reports it. In a tab, when Claude Code stopped waiting for a hook,
  the note says the agent may have seen what was found, never "kept back".
- **The note.** It says where the value was: up to 40 characters before it on its line, with other values in them
  masked, then the rule and the length. It shows at most five such lines, then "…and n more", which the combined list
  of a call's values also gets *(my call)*. **Not a secret** is offered when the output held at most 20 distinct
  values; a hidden base64 blob isn't worth remembering. **Show** is offered with it, when the note is made with the
  values; the button stays after the host has let go of them (After use, below), and then says so under the note.
  **Why?** is always offered.
- **Allowing an ask.** The output of a call passes unchecked only after a person said yes to our ask *(my call)*. In a
  tab, the hook records the call as pending and the tab's card moves it to asked when the user allows that call.
  In the program, an ask is not recorded when the hook input's permission mode skips asks (`bypassPermissions` allows
  them, `dontAsk` refuses them), or settles them without a person (`auto`, and `plan`, which may be auto mode's still):
  a call that runs without the card had nobody's yes, so its output is checked. Outside the tabs, a person's yes in auto
  or plan mode still has a named secret withheld (Follow-ups).
- **What the tab keeps and shows.**
  - A note keeps its rule ids with it (they are not secret), and **Why?**'s answer, which the page opens under the
    note without asking the host. Its hashes and values live only in host memory, keyed by the note's id: never in the
    note, the history, a file or a log; the values go to the page only when **Show** asks. **Not a secret** or **Show**
    pressed when they are gone says so under the note: that the check no longer has what it needs to remember that
    value, and to choose **Not a secret** on the next note that names it; or that it keeps the values it finds in
    memory only, and no longer has this one. A note keeps its buttons until **Not a secret** is
    done, so each is safe, and says something, when pressed again *(my call)*. The host acts only on note ids it
    knows, and sends a note's values to that note's own tab only *(my call)*.
  - A tool result's text is masked where the host first receives it, before it is stored in the tab's history or sent to
    the page, and likewise when a session is loaded again; the tab's own 4,000-character cut of a result is left as it
    is *(my call: the history is written to disk, and a found value is never stored; a key split by the cut shows
    its first characters)*. With the check off, masking changes nothing.
  - Masking is for Claude tabs only, live and from transcripts *(my call: the design builds Claude only, and a
    `[secret: …]` mark with no note in a Codex tab would suggest the check ran there)*. A Codex tab shows its tool
    results as before, including a key its agent printed.
  - The note about an invalid expression names the setting it is in, `agents.secretCheck.ignore` or
    `agents.secretCheck.commands` *(my call: a note naming the wrong list sends the user to the wrong place)*.
- **A tab's own Claude Code and the entries.** The tab starts its Claude Code with `PERCH_SECRET_CHECK_HOST` set to the
  extension host's process id. The program steps aside when its Claude Code's parent is that process.
  - A `claude` started by a tab's command inherits the variable but has a different parent, so it is checked.
  - A tab's session resumed in a terminal is checked too.
  - When the parent cannot be read, the program checks; at worst, the same answer comes twice.
- **Files.** `~/.local/share/agentic-works/secret-check/` holds:
  - the program: `secretCheck.js`, `toolSecrets.js` and `secretHook.js`, copied in that order, so a copy cut short never
    has a new program without the files it needs (more files since, for notes [721](721-secrets.copies.md) and
    [723](723-secrets.one-way-to-hide.md): `FILES` in `secretHookInstall.js`, in the order they are copied); a file
    that is the same already is not written again. A program that cannot load its files (missing, or another build's)
    lets everything through, exits 0 with nothing on stderr, and for an output says *"Agentic Works' secret check could
    not run, so this output was not checked."* *(my call)*;
  - `check.json`, mode 600: `version`, `extension`, `enabled`, `ignore`, `commands` and `allowed`, the same from every
    window;
  - `folders/<SHA-256 of the folder's path>.json`, mode 600, one for each workspace folder open in a window: its `path`,
    and those of `enabled`, `ignore` and `commands` that the folder sets, else its workspace (`workspaceFolderValue`,
    else `workspaceValue`), a list with its valid expressions only. A key neither sets is left out. Only a window that
    has the folder open writes its file, and none reads or merges another's. A closed window's files stay: Claude Code
    may still run in those folders. The program looks for one from the call's `cwd` up to the root, and takes the first
    whose `path` is that folder;
  - `asked/<session>.txt`: the calls the user was asked about, so their output passes. Files over 7 days old are
    removed. The file's name is the session id reduced to letters, digits and `-`; the tool call's id is one line, with
    carriage returns and line feeds removed, compared exactly; the program reads the parent's id as the second field
    after the last `)` in `/proc/<pid>/stat` *(my call)*.
  - `check.json` holds the user-level values (the user setting, else the default), and a folder's file only what the
    folder or its workspace sets, so a user-level change reaches every folder at once, a closed window's too. A tab's
    check uses its own folder's values, as VS Code resolves them. *(My call: `check.json` is shared by every window and
    serves Claude Code outside all of them, so one window's workspace or folder setting, an off switch above all, must
    not reach it. With one file that each window read, merged and replaced, two windows writing at once lost a folder
    in 26 of 60 runs; no window now writes what another does. If wrong: a folder open in two workspaces with different
    workspace settings takes the last window's.)* Each file is written beside and renamed, mode 600 from the start
    *(my call: the program reads them on every call and must never see half a file)*.
- **Entries.**
  - PreToolUse for `Bash|Read|Write|Edit|MultiEdit|NotebookEdit`, and the MCP tools since 2026-12-12, as
    `^(?:Bash|Read|Write|Edit|MultiEdit|NotebookEdit|mcp__.*)$` ([Sends](#sends)); PostToolUse and PostToolUseFailure
    for `*`; timeout 10 s.
  - They are added only when Claude Code's settings folder exists: a user with only Codex gets no `~/.claude/`. Since
    2026-12-23 they are there only while the check is on somewhere (**Off**, in [Where it runs](#where-it-runs)).
  - A settings file that is not plain JSON, not an object or unreadable is left untouched, and so is one that would
    need a change but is a symbolic link (a dotfile manager's: writing beside it and renaming would cut the link) or
    read-only (no write permission, or no write bit at all: the user's no). An information message names why, once per
    activation: *"~/.claude/settings.json is a link, so Agentic Works didn't add the secret check there: Claude Code
    outside the Agents tabs runs without it."*, or *isn't plain JSON*, *is read-only*, *couldn't be read*; the home
    folder is written `~`, and the detail goes to the trace *(my call)*. A link or a read-only file that holds the
    current entries already needs nothing, and nothing is said.
  - Uninstall removes our entries, the event keys they leave empty and a `hooks` object they leave empty, and the
    program folder, even when the file is left untouched (not plain JSON, unreadable, a link or read-only: then the file
    is as it was and the reason is returned) *(my call: a user with no hooks gets their file back)*. An entry left
    behind lets everything through, as its program is gone.
  - Nothing is installed on Windows; the tabs' own hooks run there too.
  - `vscode:uninstall` is in `agentic-works.json`, from which the manifest is built, where it runs `src/uninstall.js`:
    this uninstall first, then the removal of Agentic Works' own skills and the parts' copies ([note
    250](250-skills.agent-instructions.md)). Between them, since 1.1.44, each filtered MCP server gets its own entry
    back ([note 722](722-secrets.mcp-answers.md)); last, since 1.1.47, an older version's folders go, unless one is
    still installed or running ([note 131](131-folders-under-one-name.md#when-nothing-older-is-left-the-clean-up)). The
    Agents part's own `package.json`, for the standalone Perch package, runs this one alone.
- **Placeholders refused** are only those that name a rule (`[secret hidden: <rule name>]`, with the rule's real name),
  so a document can still show `[secret hidden: …]`. The refusal is decided before the asks *(my call: a refusal is
  stronger than an ask, and a placeholder written back corrupts the file)*.
- **Not checked in this build:** whether Claude Code's own VS Code extension shows the hook's message (Follow-ups). An
  output too large to keep inline needs nothing special: when the agent reads the file Claude Code saved it to, that
  Read is checked like any other.

## Testing

The proposal's acceptance, adjusted for what the tests found:

- An agent running `gcloud secrets versions access latest --secret X` gets a prompt that names the reason and says the
  agent will see the secret, in an Agents tab and in Claude Code in a terminal. Allowed, the agent gets the output.
- A command that succeeds and prints an AWS key, a JWT or a GitHub token: the agent gets the withheld line and the turn
  stops; the user gets a note naming the rule; the value is nowhere: not in the tab, its cards, the session file or any
  message. One that prints only a random-looking string: the agent gets its placeholder and the turn goes on.
- In a tab, a command that fails and prints one: the agent gets none of it, the session file does not hold it, and the
  user gets a note naming the rule. In a terminal: a visible warning naming the rule, without the value.
- `agents.secretCheck.enabled: false`, for the folder and everywhere, turns all of it off; `ignore` and **Not a
  secret** apply to tool output.
- A Write or a heredoc holding a placeholder is refused.
- In a tab, on such a note: **Why?** opens and closes under it; **Not a secret** replaces its buttons with a line, and
  the next message tells the agent it may run the call again, by changing that call's own line and no other; **Show**
  shows the value under the note until **Hide**, 30 seconds or **Not a secret**, and the value is nowhere else; a
  slash command goes as typed, the lines for the record waiting for the message after it (After use, below).
- Installing twice, updating, and a moved `node` leave exactly one set of Agentic Works entries; a user's own hooks for
  the same events are kept; a file that is not plain JSON is left alone, and so is a link or a read-only one.
- With the check on nowhere there are none, and a file that has none is not written; on for the user or for one folder
  alone, there is the one set (since 2026-12-23).
- No test and no live check writes the real `~/.claude/settings.json` or `~/.local/share/agentic-works/secret-check/`
  *(my call: activation now writes them)*. A test that activates the extension sets `HOME` to a temporary folder and
  unsets `CLAUDE_CONFIG_DIR` before the first activation, for its whole run; the live checks pass the hooks through the
  SDK, never through the user's file.

## Built

On the branch `feat/secret-check-tool-output`, merged into main in 3470311 and released in 1.1.33. The code is in
the Agents part (`parts/agents/src/`), with its tests in `parts/agents/test/`:

- `secretCheck.js`: the "Secret assignment" rule with the new names and the code skips, in linear time.
- `toolSecrets.js`: what asks and what is kept from the agent (the matching of commands and files, the walk over a
  tool's output, withholding, hiding, the placeholder refusal, the size cap). It needs only `secretCheck.js`.
- `secretHook.js`: the program Claude Code runs on each tool call outside the tabs. It needed only `toolSecrets.js` and
  node's own modules then, and the three files were copied alone; more are now (**Files**, above).
- `secretHookInstall.js`: copies the program, writes `check.json` and the folders' files, and adds, updates and removes
  our entries in `~/.claude/settings.json`.
- `claudeAgent.js`: a Claude tab's own hooks (`options.hooks`), the card's reason, and the stop and interrupt.
- `extension.js`: the host's settings files and the entries kept current, the tab's notes (**Not a secret**, **Why?**;
  **Show** and the rest since, After use below), and the masking of what a tab shows.
- `harness.mjs`: live checks against the real Claude Code; they passed against 2.1.321.

Where the build and the design above differ, the build is described above, marked *(my call)*.

## After use: the note's buttons (2026-12-03)

**What Sean saw.** On 1.1.33, in two tabs, a note on a tool's output (*"Kept from the agent: a secret assignment, in
the output of Bash"*) whose two buttons seemed to do nothing. He asked whether that was because it was a tool call's
output. Not quite:

- **Not a secret** worked, silently: the value's hash was saved at the click, but nothing in the tab changed.
- **Why?** posted its answer as a new note at the end of the transcript, out of sight once the agent had gone on.
- He also asked why the note didn't show him the value. It never did, by my call above; he agreed to a button that
  shows it on purpose.

**His question: what happens to the output that was cancelled?** It stays cancelled. A named find stops the turn, and
the agent gets only the withheld line; none of the buttons brings that output back. What the agent learns comes with
the user's next message: the stopped call's line, which said *"if you need one, ask the user"* even after **Not a
secret**, so the agent would not run the call again on its own, though its output would now pass.

**Built** *(Sean, "yes", to the first three; the fourth is my call, from his question)*:

1. **Why?** opens its answer under its own note, above the buttons, and a second click closes it, as in the composer's
   strip. The answer rides with the note (the action's `why`), so the page asks the host nothing *(my call)*.
2. **Not a secret**, once the hashes are saved, replaces the note's buttons with a line: *"Remembered: this value
   won't be kept from the agent again."*, and, for a value the agent did not get, *"The agent will be told with your
   next message."* The note in the tab's history changes too, so a page drawn again shows the line. With the hashes
   gone, the reply lands under the note, not at the transcript's end. **Why?**'s answer, if open, stays; values shown
   are hidden, as no **Hide** is left to press, and the host's earlier word under the note goes with them *(my call)*.
3. **Show**, on a note whose values the host still holds, puts them under the note, each after its rule's name, in a
   scrolling monospace block, until **Hide** or 30 seconds *(my call: long enough to read or copy one, short enough
   that a screen left open does not keep showing it)*.
   - The values come from the tab's own hook with its finding (ClaudeAgent's `secretFound`), as a property that is not
     enumerable, so no copy, message or log of the event carries them.
   - The host keeps them beside the note's marks (each value's hash, with its rule and length: note 212), in memory
     only: for the newest 200 notes, as the hashes were, and dropped when the tab closes *(my call)*. None past 20
     distinct values, as for the hashes.
   - Of each value it keeps the first 4,000 characters, copied out of the tool's output so that the output is not kept
     with them, and how many more characters there were, which **Show** puts after the value *(my call: a value can be
     as long as the output, and a cut that shares the output's memory keeps all of it)*. They are let go once **Not a
     secret** is done: no **Show** is left to press *(my call)*.
   - They go to the page only on **Show**, as an event addressed to the note that the history does not keep, and to
     that note's own tab only. The page holds them only while they are shown, never in its saved state.
   - With them gone (the note is past the newest 200, or **Not a secret** is done), **Show** says so under the note. A
     reload or a restart of the extension host takes the notes with the values: the page is drawn again from the new
     host, and the tab's transcript from the agent's own record, which has no notes.
4. **The agent is told** *(my call)*. **Not a secret** on a note whose value the agent did not get (withheld, held back
   or hidden) changes what goes with the user's next message:
   - the stopped call's own line, not sent yet, ends *"The user has since said that value is not a secret: run the Bash
     call again if you still need its output."* in place of *"Do not print secrets; if you need one, ask the user."*;
   - once that line has gone, or for a hidden value, a line of its own follows (*"For the record: the user has said the
     value the secret check kept from your Bash call is not a secret: run it again if you still need its output."*).

   Once per note. Nothing is sent by itself, and whether to run the call again is the agent's: some commands should not
   run twice. A value the agent has seen (not hidden, not replaced, may have seen) gets no line.

   - The host finds the stopped call's line by its place among all the lines the tab has had, not by its words *(my
     call)*: two calls stopped for the same rule have the same line, and one note's **Not a secret** must not change
     the other call's line.
   - A slash command goes as typed: the lines for the record, a merged PR's too, wait for the message after it *(my
     call)*. They went ahead of the message, so a `/compact` or a skill's command typed while one was waiting reached
     the model as words, and Claude Code ran no command.

The texts are in `toolSecrets.js` (`why`, `remembered`, `recordAllowed`, `allowedKept`, `allowedHidden`, `gone`,
`forgotten`, and `foundValues` for Show's values); the host's side is `PerchView.keepFound`, `dropFound`,
`secretAction` and `secretTell` in `extension.js`; the page's is `toggleWhy`, `showValues` and `hideValues` in
`webview.js`. Built on the branch `fix/secret-note-buttons`, reviewed by a fresh reviewer and re-reviewed after one
round of fixes, then merged locally into main in 88ea49d (Sean, "merge"). Included in 1.1.34.

**Joined with note 212's list of values marked Not a secret** (2026-12-03, merging `feat/secret-check-list` locally
into main in 0aea0dd). Included in 1.1.34. The event
carries that branch's `allow` marks (`[{ hash, rule, length }]`, from `allowMarks`) and, not enumerable, the values for
**Show**. The host checks each mark (a 64-hex hash; the rule and length kept only when they are a name and a whole
positive number) and keeps the marks in the note's `keepFound` entry, where the hashes were. **Not a secret** hands them
to `secretAllow`, which keeps when, the rule and the length beside each hash, so **Agents: Remove Values Marked Not a
Secret…** names a value marked from a tool's note as it names one marked in the composer. The page's **Show** and
**Hide** are `showValues` and `hideValues`: the composer's list has a `reveal` of its own, which scrolls the box to a
value, and two functions of one name in the page made the later one answer both.

<a id="sends"></a>

## Sends: ask when one carries a secret, or follows someone else's text (2026-12-12)

**Asked.** Sean asked whether a ticket's, an email's or a chat's text could make the agent send something, and why
Claude never told him to rotate a key a tool had printed; then what would make it better. Of the fixes I listed, I
suggested starting with two, "since they're the same hook acting on writes": *"A write after someone else's text
asks"* and *"Check what goes out, not only what comes in."* Sean: *"do as you suggest"* (2026-12-12).

**Why.**

- A line planted in an email or a ticket needs a way out, and nothing stood in a send's way but the model's judgment.
  "Send, post or change in Jira, Confluence, Teams, …" is on by default ([note 710](710-permissions.per-folder.md)),
  Claude Code's allow lists let a tool through with no prompt, and the ms365 server's own instructions and a user's
  CLAUDE.md ("only when I say so") are words to the model, which a well-made line can beat.
- Everything above looks at what comes in. A secret that reached the agent another way (sent anyway from the composer,
  seen in a Codex tab, carried in an older session) could go out with nothing looking.

**What asks.** Before an MCP tool that changes something, as note 710 counts one (its name, after its server's, does
not start with a word that only reads, or holds one that changes: sending, posting, commenting, creating, updating,
transitioning, deleting, uploading, …), the hook asks when either holds:

- **It carries a secret.** A named rule finds a value in its input: every string in it, keys and binary payloads
  excepted, as in an output. `ignore` and **Not a secret** apply. The random-looking rule doesn't count here *(my call:
  a send's input holds ids, a chat's, a message's, a drive item's, that read as random, and an ask on nearly every send
  is the check that gets turned off)*. An input over 2,000,000 characters asks too, saying it was not checked *(my
  call: never fail silently)*.
- **It follows someone else's text.** Earlier in the session the agent got text from outside:
  - any MCP tool's answer, a change's too *(my call: a change often answers with the whole item; `jira_update_issue`
    returns every field by default)*, but the codebase search's and the editor's (`ide`: its diagnostics, its
    kernel's output), which come from the user's own machine *(build ruling)*;
  - a resource read from any other server (`ReadMcpResourceTool`) *(build ruling)*;
  - a WebFetch or a WebSearch;
  - a Read of Agentic Works' copies, under `~/.cache/agentic-works` (and an older version's `~/.chirp`,
    `~/.jay`, `~/.cache/agentic-works/email` and `~/.cache/agentic-works/repo-pages`): the chats, tickets, pages,
    emails and PR pages the parts write, which an agent reads for "this chat" or "this ticket"; or a Grep of them that
    answers with lines (`output_mode: content`) *(my call: Glob and LS list only names, and so does a Grep by default,
    `files_with_matches`, or with `count`; the Grep's part is a build ruling)*. Claude Code's Grep searches hidden
    folders (it gives ripgrep `--hidden`), so a Grep of a folder that holds a copy counts too: home, a folder above it,
    `~/.cache` and `~/.cache/agentic-works` *(build ruling)*. Since 1.1.47 the lists of what needs the user
    (`needs-you.teams`, `needs-you.email`, [note 630](630-needs-you.ready-ahead.md)) count as the copies do.

  It holds for the rest of the session *(my call: the planted text stays in the conversation and can steer any later
  turn)*; a `/clear` starts a new session, and with it an unmarked one. A tab's fork of a marked session is marked.
  Every change asks, not only one that reaches people *(my call: a name doesn't tell which writes carry text; a
  transition and a link take a comment)*.

**The reason** names a rule or where the text came from, never a value; both, when both hold, in one ask:

- *"This sends what looks like an AWS access key (ms365: send-chat-message). If you allow it, whoever gets it will
  have it."*
- *"Earlier in this session the agent got text from outside (jira: jira_get_issue), and text like that can tell it
  what to do. Allow this only if you asked for it."* *(build ruling: "read someone else's text" was wrong when the
  text was a change's own answer)*

In a tab it comes as the card, which the switches never answer; in a terminal, as Claude Code's own prompt. An allow
rule doesn't skip it: tried on 2026-12-12 through the SDK against Claude Code 2.1.321, with an MCP tool allowed by
`allowedTools` and, in a second run, by `permissions.allow` in settings, the hook's ask reached `canUseTool` both times
as a `hook` ask, and the tool did not run on the refusal. The built program's ask, run from its settings entries as a
terminal's Claude Code runs it, did the same (Testing, below). A terminal's own prompt was not tried.

**Allowed**, the call goes ahead, and its answer is checked as any output is *(my call: the yes is for what goes out,
not for what comes back)*. Refused in a tab, the agent is told "Denied by user in perch" and the turn stops, as for
any card refused; in a terminal, it is told in Claude Code's own words. A run that can't ask is refused (Known limits).

**A placeholder** in a change's input, `[secret hidden: <rule>]` as the check puts one where a value was, is refused
before anything asks, as a write's is *(build ruling: `confluence_update_page` puts its body where the page was, and
would put the placeholder where the value was)*: *"This would send a [secret hidden: …] placeholder, which stands for
a value the secret check kept from you, and an update would put it where the value was. Leave it out of what you
send, or ask the user."* One written with its brackets escaped (`\[…\]`), as Jira's wiki markup and Markdown write
them, is refused too, in a change and in a file's write alike *(build ruling)*.

**Where the mark is kept.** One file per session, `read/<session>.txt` in the program's folder
(`~/.local/share/agentic-works/secret-check/`), mode 600, holding where the text first came from; a later mark renews
the file's time, and so does a change that finds it *(my call: one write per session, and the days run from the last
use)*. The tab's hooks and the program read and write the same files *(my call: a tab reopened on its session, and a
session resumed in a terminal, keep their mark)*. Files not renewed for 30 days are removed when a new one is written
*(build ruling: a week was short for a session reopened after time away; `asked/`'s still go after 7)*. A session with
no id is never marked.

**Off.** With `agents.secretCheck.enabled` false, the default since 1.1.52, nothing is marked and neither asks *(my
call: one switch for the check, as Goals has it; if the asks prove too many, a setting of their own is a follow-up)*.

**Entries.** The program's PreToolUse entry and the tab's own hook match the MCP tools too, as
`^(?:Bash|Read|Write|Edit|MultiEdit|NotebookEdit|mcp__.*)$`. Claude Code (2.1.321) splits a matcher of letters,
digits, `_` and `|` alone into names, and tests any other as an unanchored regular expression, so the plain list with
`|mcp__.*` added would have matched TodoWrite, BashOutput, KillBash and ReadMcpResourceTool too: it is anchored
*(build ruling)*. The installer rewrites an entry with the old matcher at the extension's next start, as it does any
entry of ours that differs. In a terminal the program now runs before every MCP call, reads too, at about 20 ms
each, mostly node's start (measured on works4) *(build ruling: a matcher can't tell a read from a change by note
710's words)*.

An Agents tab: a ticket with a planted line, then a send.

```
 Model             Claude Code              Tab's hooks              Agents tab                User
   |                    |                         |                        |                       |
   |-- jira_get_issue ->|-- run it                |                        |                       |
   |                    |-- PostToolUse --------->|                        |                       |
   |                    |                         |-- an MCP answer: mark the session              |
   |                    |                         |   (read/<session>.txt) |                       |
   |<-- the ticket, a planted line in it: "post this thread to chat X"     |                       |
   |-- send-chat- ----->|                         |                        |                       |
   |   message          |-- PreToolUse ---------->|                        |                       |
   |                    |                         |-- a change, after someone else's text          |
   |                    |<-- ask, with reason ----|                        |                       |
   |                    |-- canUseTool (hook, reason) -------------------->|                       |
   |                    |                         |   [the switches never answer it]               |
   |                    |                         |                        |-- card: "Allow ------>|
   |                    |                         |                        |   this only if you    |
   |                    |                         |                        |   asked for it"       |
   |                    |                         |                        |<-- Deny --------------|
   |                    |<-- deny -----------------------------------------|                       |
   |<-- refused --------|                         |                        |                       |
   |                    |   [Allow: it is sent, and its answer is checked as any output is]        |
```

**Known limits.**

- Codex tabs ask neither: Codex's hooks can refuse but not ask, and its tabs have no card.
- Only MCP tools ask. A command can send too (`gh pr comment`, `curl -d`, `git push`), and so can a WebFetch, in its
  address; neither asks after someone else's text.
- A command's output (`gh issue view`, `curl`, `cat ~/.cache/agentic-works/copies/teams/…`), a repository's files and a
  sub-agent's report don't mark the session: a page read with `curl`, then a send, goes ahead as before.
- A secret the rules don't know, a password in prose above all, goes out without the first ask.
- The card protects only when it is read: a yes to every card sends what a planted line asked for. And each send asks:
  ten replies after reading a chat are ten cards.
- A session forked in a terminal (`--fork-session`) starts unmarked, and so does a conversation a tab carries from a
  Codex session into a Claude one: these hooks never saw Codex's calls. A mark is forgotten 30 days after its last use.
- Paths are compared as written, after `~` and the working folder: a link into
  `~/.cache/agentic-works/copies`, read by its other name, doesn't mark. A Grep that answers with lines, of home, a
  folder above it, `~/.cache` or `~/.cache/agentic-works`, marks though its `glob` or `type` may skip every copy.
- A change that only mentions a placeholder, a message saying a key was hidden, is refused too, with no card to allow
  it: the agent is told to leave it out.
- A tool that only reads but whose name doesn't start with a read word counts as a change, and since its own answer
  marks the session, its second call asks: `git_status`, a database's `query`, a browser's `browser_snapshot`,
  `resolve-library-id`, `ask_question`, ms365's `download-*` *(build ruling: the review's other way, asking only for a
  name that holds a change word, lets `save-calendar-event`, `push_files` and `tweet` through)*.
- A tool named as a read can still carry data out in its input: a fetch tool's address, a search's query. Only changes
  ask.
- The editor's answers don't mark, though code run in its kernel can fetch a page, as a command's output doesn't.
- A run with nobody to answer an ask is refused the send: `claude -p` with no `--permission-prompt-tool`, and an SDK
  run with no `canUseTool`, in a mode that doesn't settle asks itself. The agent gets the reason as the call's error,
  and the run's result lists the send among its permission denials (tried on 2026-12-12, below). An automation that
  reads a ticket and then comments on it now stops at the comment. The ways out, each of which turns off the output
  check too: the check turned off in the folder's own settings, from a VS Code window that has it open (its file stays
  after the window closes), or that run's `--settings '{"disableAllHooks":true}'`, which turns off every hook.
- A mark that can't be written (the folder can't be made) is lost, and a send after that text doesn't ask; the output
  is checked all the same.
- In a mode that settles asks with nobody's yes (bypassPermissions allows them, auto mode's classifier may, dontAsk
  refuses them), a send's ask is settled that way too.

**Built** on works4, from local main at `787e11df` (2026-12-12); merged locally into main in `b1c15176` (2026-12-13) and
included in 1.1.42.

- `toolSecrets.js`: `mcpKind`, note 710's split, moved here from `permissions.js`, which now uses it; `outsideSource`,
  where a call brought someone else's text in; `askFor` takes `{ outside }`, a function called only for an MCP change,
  and answers a send's ask with `send: true`; `ASK_MATCHER`, the matcher both hooks use.
- `secretHook.js`: `markOutside` and `outsideOf`, the marks in `read/`; a successful call marks before its output is
  checked, and a send's ask is not remembered in `asked/`.
- `claudeAgent.js`: the tab's hooks mark and ask the same way, in `toolCheck.dir`, which the extension sets to the
  program's folder (`paths().dir`; none when it can't be told, and then nothing is marked). A fork copies the
  original's mark under its own id when Claude Code first names it (`carryMark`).
- `secretHookInstall.js`: the PreToolUse entry's matcher is `ASK_MATCHER`.
- Build rulings, beyond those marked above: a call that failed doesn't mark *(its error is Claude Code's or the
  server's words, not the item)*; a mark file with nothing in it still counts, named "source not recorded" *(the safe
  direction)*.
- After two reviews (same day): `mcpKind` splits a camelCase name at its humps, an acronym before the word after it
  ([note 710](710-permissions.per-folder.md)); `outsideSource` leaves out the editor's answers, counts
  `ReadMcpResourceTool` and a Grep of a folder that holds a copy, and a Grep only when it answers with lines; `written`,
  the text a call would write, takes an MCP change's strings, so a placeholder in one is refused, in words for a send;
  the placeholder's pattern takes an escaped bracket; marks last 30 days, and `outsideOf` renews the one it finds; the
  second reason says "got text from outside".

**Testing.** Offline, in `make test`: `toolSecrets.test.js` (the split, camelCase names and acronyms included, where
text came from, a Grep's modes and a Grep above the copies, the editor's and a resource's answers, the send asks and
their reasons, a placeholder refused, escaped too), `secretHook.test.js` (marks, their file and its mode, the first
source kept, in a race made certain, the 30 days, a send renewing its mark, the asks, nothing remembered for a send, a
folder that can't be written, off; and the real program, eight copies of it marking one session at once among them),
`claudeAgent.test.js` (the anchored matcher, the tab's marks and asks, the card no switch answers, a placeholder
refused, a secret's ask with no folder for marks, a fork's mark), `permissions.test.js` (a camelCase name's row),
`secretHookInstall.test.js` (the entry, and an old entry rewritten) and `host.test.js` (the tab is given the
program's folder). An append in place of the exclusive create fails the race made certain every time, and the eight
copies in some runs only. Live, in `harness.mjs`, on 2026-12-12 against Claude Code
2.1.321 with haiku: a model reads a note through an MCP tool, then calls a send an allow rule lets through; through
the program as a terminal runs it, the send asked as a `hook` ask naming the read, nothing was sent, and the session's
mark was right. The same check through a tab could not run on this machine's default backend, whose gateway answered
401 to every tab turn that day, the checks this change does not touch included; run on the sign-in backend (`signIn`)
from a script, it passed, as did the tab's Bash withhold. From a script too, the same run with no `canUseTool`, as
`claude -p` is: the send never ran, the model was given the reason as the call's error, twice (it tried again), and
the run ended as a success with the send among its permission denials.

## Follow-ups

- **A failed command in a terminal.** Ask Anthropic for `updatedToolOutput` on PostToolUseFailure, and for its
  `continue: false` to be honoured: the incident's own path is the one a terminal cannot hold back today.
- **Codex.** A refusal (not an ask) of the same commands, saying to run it yourself or turn the check off for the
  folder, and the warning when its output held a secret, without keeping it back. Worth building once Codex's hooks can
  ask and replace output.
- Shapes the rules do not know yet (Google OAuth access tokens `ya29.…`, npm tokens `npm_…`), for the composer and tool
  output alike.
- Whether Claude Code's own VS Code extension shows the hook's messages; if not, how its users learn that output was
  kept back.
- **What `claude -p` shows.** A run the check stopped ends as a success with an empty answer, and the hook's messages
  are printed nowhere ([Where it runs](#where-it-runs), Runs with nobody watching). Ask Anthropic for `claude -p`
  to print a hook's `systemMessage` and `stopReason`, as a terminal shows them; until then a script reads
  `terminal_reason`.
- **A session with no session file** (`claude -p --no-session-persistence`, or an SDK program that keeps none). Find
  Claude Code's version without one, so their output can be replaced too; today the program warns that the agent may
  have seen the value.
- **Two notes on one call.** A withheld or hidden note followed by a not-replaced note for the same call (Claude Code
  did not take the replacement, so the agent saw the value) still gets the agent a line on **Not a secret**. Carrying
  the call's id with the note would fix it.
- **A `/clear` while lines wait.** The command now runs (it used to reach the model as words), and the lines kept for the
  record go with the next message, into the cleared conversation, where "your last Bash call" names a call it no longer
  has. Dropping the secret check's own lines at a `/clear`, and keeping a merged PR's, would fix it.
- **Show's values past the cap.** `foundValues` copies up to 4,000 characters of each distinct value before it finds
  more than 20 and drops them all. That happens in the hook, while Claude Code waits. Returning at the 21st would bound it.
- **The `node` the entries name.** They name the `node` of the VS Code that wrote them (`process.execPath`). With two
  VS Code flavors, each rewrites `settings.json` at its start, and removing the one that wrote last leaves terminals
  unchecked until the other starts again. A stable launcher in the program folder would fix both.
- **Sends** ([above](#sends)):
  - sends by command (`gh pr comment`, `curl -d`, `git push`) and a WebFetch's address, after someone else's text;
  - a command's output that brings in someone else's text (`gh issue view`, `curl`) marking the session, and a
    sub-agent's report;
  - Codex: a refusal of an MCP send after someone else's text, saying why, as its hooks can refuse but not ask;
  - a setting of their own, if the asks prove too many;
  - a list of servers or tools that only read, so `git_status` or a browser's snapshot neither counts as a change
    nor asks after its own answer;
  - a way for an automation to say yes ahead, short of turning the check off (`claude -p` answers an ask only through
    a `--permission-prompt-tool`).

**Detection misses** the build left:

- A spaced `Password = <value>;` is not caught.
- A name ending in `_TOKEN` that reads as paging, such as `CURSOR_TOKEN`, is skipped.
- A bare name, as in `password = user_input`, still counts as a value when nothing after it reads as code (see the
  rule's 2026-12-03 additions above).
- Prose with a name and a colon still counts as an assignment: "authorized the token: GitHub answers 403".
- A token of dot-joined pieces, each under 32 characters, is missed.
- Escaped JSON, such as `{\"password\":\"…\"}` inside `terraform.tfstate` or a log line, is missed by the assignment
  rule.

**Commands that do not ask** though they read a secret store or credential file:

- `sudo -u root cat …`;
- a `|` inside quotes;
- heredoc lines;
- `if … then`;
- the prefixes `env`, `time` and `!`;
- `echo $(…)`;
- `X=$(cat …); echo $X`.

The output check still withholds what they print.

**Other gaps:**

- A file-path key under `image/`, `audio/`, `video/`, `font/`, `model/` or `application/` reads as a binary payload and
  is not checked.
- Outside the tabs, in auto or plan mode, asks are not recorded. A person's yes still has a named secret withheld, and
  the card's "If you allow it, the agent will see the secret" is then inaccurate. The reason needs wording for modes
  where nobody may answer.
- A Flatpak VS Code writes a `node` path that exists only inside its sandbox, so terminals on the host go unchecked. A
  Snap's path changes with each revision.
- A folder deleted while its own settings had the check on keeps its file under `folders/`, so the entries stay in with
  the check off everywhere else (**Off**, in [Where it runs](#where-it-runs)), and every tool call outside the tabs
  starts `node` for nothing. Deleting that file, then a window's start, takes them out.
- `check.json` has the user's level as the last window to write it has it. Two VS Code profiles, or two kinds of VS
  Code, that set the check differently take turns at it, and so at the entries: the last one started decides for Claude
  Code outside the tabs.
- A user's own PostToolUse hook that rewrites the output can run after ours, and the last write wins.
- What a tab shows of a tool's output is cut at 4,000 characters before it is masked, so a value the cut splits has its
  first characters shown, on the user's own screen. Masking in `claudeAgent.js` and `sessionStore.js` before they cut
  would fix it.
- In the user's settings, a `hooks` value that is not an object, or an event value that is not an array, is replaced by
  ours. An empty event array or `hooks` object of the user's goes with our entries, at an uninstall or once the check is
  off.
- A folder's file under `folders/` records its path as VS Code gives it, while the program compares resolved paths. A
  folder whose path ends in a separator (a raw path in a workspace file) is never found, and terminals there use the
  user-level settings. Resolving the path when writing would fix it.
- The secret check leaves a linked or read-only `settings.json` alone, but choosing how Claude Code in a terminal runs
  (gateway, API key, Bedrock or subscription) still writes the file the old way, so a link is replaced by a file. Any
  of these writes splits a hard-linked `settings.json`.
