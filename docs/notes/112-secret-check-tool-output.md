# 112 — The secret check on what tools return: ask before a secret store is read, keep keys from the agent

A design, 2026-12-01, from a proposal Sean brought after an agent's command printed credentials, and from tests of what
Claude Code's hooks can do. What Sean said or asked for is marked *(Sean)*; what I decided is marked *(my call)*, for
him to check. Three choices were his; he took my recommendation on each (2026-12-01: "your recommendation").

## Why

An agent ran a script that read a secret from a cloud secret manager (Agentic Works 1.1.30, Claude Code 2.1.333). The
secret's JSON was nested differently than the script assumed, so the script put the whole JSON in an HTTP header.
Python refused the header and printed the value in its error message. That error was the command's output, so it went
straight to the model and into the session's record: an access token and a refresh token for an artifact registry,
and an AWS access key and secret key. They are being rotated.

`agents.secretCheck` was on and did not fire. It checks the message the user types, before it is sent (the Agents
part's [Secret check](../../parts/agents/docs/notes/110-features.md#n110)). A tool's output never passes through the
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

- The Agents part's permission switches never answer a hook's ask ([note 108](108-permissions.md): a hook's ask is a
  person's). Its permission card does not show the reason today.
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
the agent will see the secret."* In an Agents tab the permission card shows that line under the command (new); Claude
Code in a terminal shows it in its own prompt. The tab's switches never answer it.

**Allowed**, the agent gets that command's output as it is, unchecked *(my call: Sean's "a deliberate read stays
possible"; hiding part of it would make the read half-possible, and the rules miss much of what secret stores print, so
it would also give a false sense of safety)*. The ask is the protection: in the incident, a prompt saying the agent
would see the secret is the moment to say "pipe it into the script, don't print it".

## After a tool: keep it from the agent, or say it was seen

Every tool's output is checked *(Sean)*, except output that only repeats what the agent wrote (Non-goals) and the output
of a command the user allowed above. The check is the composer's (`findSecrets`), with the same `ignore` expressions and
the same **Not a secret** hashes *(my call: one list of exceptions for both)*.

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
hides. Each such string is replaced, wherever it appears in the output, by `[secret hidden: Random-looking string]`,
with one note per tool call, and the turn goes on; a failed tool's output, which cannot be hidden, is let through with a
quiet note. Command output has many long base64 runs that are not secrets (a file's contents from
`gh api …/contents/…`, public keys in `known_hosts` or `*.pub`, `go.sum` hashes, signatures), and a hidden blob costs
the agent little; the rule catches secrets of shapes nobody planned for.

**What each side is told** (the wording is the builder's, within these):

- *The agent*, in place of the output or with it: what was kept back and why, and *"do not try to read it another way;
  if you need it, ask the user"*. After a stopped turn, the user's next message carries one line saying why the last
  command was stopped (the tab's existing records line, *my call*).
- *The user, in a tab:* a note naming the rule and the tool, with **Not a secret** and **Why?**. The note shows where
  the value was (the field or line, with the value replaced) and its length, never any of its characters *(my call)*.
  The tab masks found values in what it shows of that output, live and when the session is loaded again.
- *The user, in a terminal:* Claude Code's own message, from the hook: *"Kept from the agent: an AWS access key, in the
  output of Bash."*

**Never claim it was kept back when it was not** *(my call)*. A Claude Code too old for `updatedToolOutput` passes the
original on silently. A tab knows the version Claude Code reports when it starts (`claude_code_version`): with one too
old, it stops the turn from its hook for a succeeded tool too. The terminal program reads the version from the session
file and, with one too old, says the agent has seen it.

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
use the **Not a secret** hashes, keep found values in memory only long enough to offer **Not a secret**, show notes and
reasons in the tab, and are the only way to hold back a failed command's output. No program starts per tool call, and
a tab is covered even when `~/.claude/settings.json` cannot be written.

**Every other Claude Code: `~/.claude/settings.json`** *(Sean)*. Agentic Works keeps one small program, the same check,
at a fixed place, `~/.local/share/perch/secret-check/`, beside the Agents part's other folders there (`codeindex`,
`voice`); one for every VS Code that runs Agentic Works *(my call)*. Its entries in `~/.claude/settings.json` run it for
PreToolUse (Bash, Read and the write tools), and for PostToolUse and PostToolUseFailure (every tool). In an Agents
tab's own Claude Code these entries step aside, so nothing runs twice; a `claude` started by a command in a tab is
checked like any other (how is the builder's: the variable the tab sets must not pass to its commands' children, or the
program must tell the tab's process from theirs).

- **Settings.** The program cannot read VS Code's settings, so the extension keeps a file beside it: `enabled`,
  `ignore` and `commands` as the window sees them; the same three for each workspace folder open in its windows; the
  **Not a secret** hashes; and the extension's own install folder. It is rewritten when any of them changes. The
  program uses the innermost folder that holds Claude Code's working directory, else the window's values; with no file,
  the defaults (on, no exceptions).
- **Install and update**, at each start of the extension: its entries are added if missing, and rewritten if they name
  an old place or an old `node`. It knows its own entries by the program's path and never changes another; the user's
  own hooks for the same events stay beside them. The safeguards are the backend switch's (the Agents part's
  [Security and privacy](../../parts/agents/docs/notes/110-features.md#n113)): an atomic write, and a file that is not
  plain JSON is left alone, with one note saying so.
- **Which `node`.** The one the extension itself runs in, written into the entry; a VS Code update moves it, and the
  extension rewrites the entry at its next start.
- **When it cannot run**, it lets everything through *(my call: never block work for a missing program)*: the entry is
  a shell line that runs the program only if it and its `node` exist, and the program does nothing once the extension
  folder named in its settings is gone. On uninstall the extension removes its entries and the folder, where VS Code
  lets it (`vscode:uninstall`).
- **Off.** With `agents.secretCheck.enabled` false, for a folder or everywhere, the hooks do nothing; the entries stay
  *(my call: no churn in the user's file)*.
- **Runs with nobody watching** (`claude -p`, SDK scripts that load the user's settings): an ask there is a refusal, as
  any ask is with no one to answer it, and the rest works as in a terminal. Intended *(my call)*: a script that reads
  secret stores unattended can be pointed at a folder with the check off.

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
| `agents.secretCheck.enabled` | resource | Off: no check of typed messages, no asks, nothing kept back; per folder as now |
| `agents.secretCheck.ignore` | resource | A value that one of these expressions matches in full is neither flagged nor kept back |
| `agents.secretCheck.commands` (new) | resource | Regular expressions; a Bash command that one of them matches asks before it runs, naming the expression |

**Not a secret** (hashes, for every folder) covers tool output too, and **Perch: Clear Secret-Check Exceptions** clears
them for both. The tab's **Off for this repo** and the commands that turn the check off or on for a folder cover tool
output too.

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

My calls, 2026-12-01, while writing the build plan; each answers an item above or narrows one.

- **Commands that ask.** Each part of a pipeline or command list is tried (split at `|`, `&`, `;`, `&&`, `||` and new
  lines, a leading `(` or `{` dropped), after any leading `NAME=value` and `sudo`, by its command's base name
  (`/bin/cat` is `cat`). Credential files narrow the table above. A file asks only when a command that prints it reads
  it (`cat`, `less`, `more`, `head`, `tail`, `bat`, `strings`, `xxd`, `od`, `hexdump`, `base64`, `grep`, `egrep`,
  `fgrep`, `rg`, `awk`, `sed`, `jq`, `yq`, or `openssl` `rsa`, `pkey`, `ec`, `pkcs8`, `pkcs12`), or the Read tool reads
  it. A `.pem` asks only when its name holds "key": most `.pem` files are certificates. Private keys: `id_rsa`,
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
  - a pagination token: `next_page_token`, `NextToken`, `pageToken`.

  Now missed: an unquoted password shaped like code (`Pa55.word`, `Pa55(word)`), and a token of dot-joined pieces
  each under 32 characters. Code written `password=userInput;` now counts as a value. The composer gains all of this.
  Its matching is made linear in the text's length: 100,000 matches took 8 s.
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
    `ecmascript`, `x-www-form-urlencoded`, `yaml`, `x-yaml`, and any `+json` or `+xml`.

  In a tab, the tool's result as Claude Code passed it on is compared with what was found. If a value is still there,
  the note says the agent has seen it.
- **Hiding** replaces a random-looking string where it was found and wherever else it appears in that output.
- **Stopping, in a tab.** For a tool that succeeded, the output is replaced and the hook stops the turn
  (`continue: false`); there is no interrupt, so background tasks go on. The interrupt is for a failed tool, and for a
  Claude Code older than 2.1.321. That is the oldest version tried with replacement; older ones are treated as unable
  to replace. The terminal program reads the version from the session file (its last 256 KB, else its first 64 KB).
  When none is found, the version counts as too old.
- **Size and time.** Output over 2,000,000 characters is not checked, and the user is told. Below that, the check takes
  about a second at most. The entries' timeout is 10 s; when Claude Code stops the program there, Claude Code reports
  it. In a tab, when Claude Code stopped waiting for a hook, the note says the output could not be checked, never
  "kept back".
- **The note.** It says where the value was: up to 40 characters before it on its line, with other values in them
  masked, then the rule and the length. It shows at most five such lines. **Not a secret** is offered when the output
  held at most 20 distinct values; a hidden base64 blob isn't worth remembering. **Why?** is always offered.
- **A tab's own Claude Code and the entries.** The tab starts its Claude Code with `PERCH_SECRET_CHECK_HOST` set to the
  extension host's process id. The program steps aside when its Claude Code's parent is that process.
  - A `claude` started by a tab's command inherits the variable but has a different parent, so it is checked.
  - A tab's session resumed in a terminal is checked too.
  - When the parent cannot be read, the program checks; at worst, the same answer comes twice.
- **Files.** `~/.local/share/perch/secret-check/` holds:
  - the program: `secretHook.js`, `toolSecrets.js` and `secretCheck.js`;
  - `check.json`, mode 600: `version`, `extension`, `enabled`, `ignore`, `commands`, `allowed` and `folders`. Each
    window keeps the other windows' folders;
  - `asked/<session>.txt`: the calls the user was asked about, so their output passes. Files over 7 days old are
    removed.
- **Entries.**
  - PreToolUse for `Bash|Read|Write|Edit|MultiEdit|NotebookEdit`; PostToolUse and PostToolUseFailure for `*`; timeout
    10 s.
  - They are added only when Claude Code's settings folder exists: a user with only Codex gets no `~/.claude/`.
  - A settings file that is not plain JSON gets an information message at each start.
  - Nothing is installed on Windows; the tabs' own hooks run there too.
  - `vscode:uninstall` is in `agentic-works.json`, from which the manifest is built.
- **Placeholders refused** are only those that name a rule (`[secret hidden: Random-looking string]`), so a document
  can still show `[secret hidden: …]`.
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
- Installing twice, updating, and a moved `node` leave exactly one set of Agentic Works entries; a user's own hooks for
  the same events are kept; a file that is not plain JSON is left alone.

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
