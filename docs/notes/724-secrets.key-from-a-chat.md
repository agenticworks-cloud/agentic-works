# 724 — Using a key sent in a chat: what happens, step by step

Back to [700](700-permissions-and-secrets.md).

A walkthrough, 2026-12-16, of what Agentic Works does when a user asks an agent to use a key someone sent in a Teams
chat. Sean asked to be shown it step by step *(Sean, 2026-12-16: "can you show me step by step what happens when
asking 'use <a colleague>'s keys and configure the cluster?'"; the colleague's name is left out here)*, then to have
it written down *(Sean: "document this in its entirety")*. It described main at `7465eb29`, once
[note 723](723-secrets.one-way-to-hide.md) was merged; what changed since, up to 1.1.54, is worked in. Nothing in it is
new behaviour: each step links the note that decided it, and [Where each step is written](#sources) names the code.
Written on works4's branch key-from-chat-steps; merged locally into main in `ff7c4b6e` and included in 1.1.46. Two
diagrams of the whole path, a [warm-up](#warmup) and [At a glance](#glance), were added 2026-12-17 on works4's branch
flows-at-a-glance; merged locally into main in `fc5018be` and included in 1.1.46.

Two things in it are readings rather than rules, marked *(my reading)*: how the agent finds a chat from a person's
name ([1. Which chat](#which)), and the commands a cluster needs ([3. The command](#command)).
[Gaps this shows](#gaps) lists what the walk turned up.

| Section | What it covers |
|---|---|
| [The example](#example) | The ask, the message, the cluster |
| [1. Which chat](#which) | The items skill: the chat in front, the last one looked at, or a search |
| [2. What the agent is given](#given) | The keys hidden with handles, from the copy or from the ms365 server |
| [3. The command](#command) | The one command the agent writes |
| [4. Before it runs](#before) | The check's step before a command, and Claude Code's own prompt |
| [5. `aw-secret` finds the command and the window](#find) | Which command may ask, and which window holds the values |
| [6. The ask](#ask) | The modal, word for word |
| [7. The answer](#answer) | Allow, Deny, no answer, the chat closed |
| [8. After the command](#after) | Its output, the look, later commands, a reply in the chat |
| [What the user sees](#sees) | The same steps, from the user's side |
| [Flows](#flows) | Two diagrams of the whole path, then nine numbered UML sequence diagrams, each step said after it |
| [Elsewhere](#elsewhere) | A terminal, the check off, Codex, nobody watching, Windows |
| [What never happens, and what does](#holds) | What holds, and where a value does go |
| [Gaps this shows](#gaps) | A pair split across messages; a person's name; a limit in note 721, up to date since |
| [Where each step is written](#sources) | The notes and the code |

<a id="example"></a>

## The example

- The user works in a Claude tab, in a folder where the secret check is on. It is off unless
  `agents.secretCheck.enabled` is true for that folder ([note 720](720-secrets.tool-output.md), Settings).
- They ask: *"use Mia's keys and configure the cluster"*. Mia is made up.
- Mia sent an AWS key pair in one Teams message: the access key ID (`AKIA` and 16 more capitals or digits) on one
  line, and `secret key: ` with the 40-character secret on the next. The cluster's name and region are in the chat
  too; they are not secrets.
- The cluster runs on EKS. Another kind of cluster needs other commands, and uses the keys the same way.
- The handles below, `k7q2xm` and `m4tq7b`, are made up. A real one is six characters from `a`–`z` and `2`–`7`, made
  from the value with a key kept beside the windows' sockets, so every window gives a value the same handle
  ([note 721](721-secrets.copies.md#hides)).

<a id="which"></a>

## 1. Which chat

The agent follows the items skill (`skills/agentic-works-items/SKILL.md`), in order:

1. A chat the conversation already names, such as the chat an Ask was opened for.
2. The chat in front, when the IDE context names one.
3. The last chat the user looked at: `~/.cache/agentic-works/current.teams`.

When that chat is Mia's, the agent reads its copy, a file under
`~/.cache/agentic-works/copies/teams`. When it isn't, the skill has no step for a person's name ([Gaps this
shows](#gaps)). Its *Reading more* points to the connected MCP servers, so the agent looks the chat up through the
Microsoft 365 one: `list-chats` with her name, then `list-chat-messages` on the chat it picks *(my reading)*.

<a id="given"></a>

## 2. What the agent is given

Either way, the keys are hidden before the agent sees them, and each has a handle.

**From the copy** ([note 721](721-secrets.copies.md#hides)). The Teams part hid them when it wrote the copy,
whatever the check's switch says:

- The access key ID matches "AWS access key", a named rule.
- The secret matches only "Random-looking string". It is hidden too, because its message has a named find (and the
  word `secret` stands before it on its line).
- Each becomes a placeholder: `[secret hidden: AWS access key, handle k7q2xm]` and
  `[secret hidden: Random-looking string, handle m4tq7b]`.
- Four lines after the copy's header say how to use them, with `aw-secret`'s full path where `<path>` is here:

  ```
  # Values shown as [secret hidden: <rule>, handle <h>] were kept out of this copy; the user sees them in the tab.
  # To use one, fetch it in the command itself: v="$('<path>' <h>)" || exit 1, then put "$v" where the
  # value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.
  # Do not read the message again through another tool to see a value.
  ```

- Each window whose tab shows the chat holds both values in memory, until that tab closes.
- The agent's Read is checked as any tool's output is ([note 720](720-secrets.tool-output.md)): no rule matches
  a placeholder, and the windows find none of their values in it.

**From the ms365 server** ([note 723](723-secrets.one-way-to-hide.md#check)). The tab's check hides the answer
as `aw-mcp-filter` hides one ([note 722](722-secrets.mcp-answers.md#hides)):

- Every string in the answer, binary payloads aside, is read as one unit. The access key ID is a named find, so every
  random-looking string in the answer is hidden too, the secret among them, wherever it stands. An id's value (`id:`,
  `"chatId":`) is kept, so the agent can still use the chat.
- The windows are asked first whether they hold a value in it (the look); a value one of them holds is hidden with
  its handle. The tab's own window holds every value hidden there, under the tab, while the tab is open (the newest
  1,000 at most), each with its handle.
- The answer keeps its shape. The notice comes first, at the start of its first `text` string (wrapped here):

  ```
  Values shown as [secret hidden: <rule>, handle <h>] were kept out of this answer by Agentic Works; the user can
  see them where they were sent.
  To use one, fetch it in the command itself: v="$('<path>' <h>)" || exit 1, then put "$v" where the value goes.
  A script can be given "$v" but cannot fetch a value itself. The user is asked first.
  Do not read the item again through another tool to see a value.
  ```

- The user gets a note in the tab, *"Hidden from the agent: an AWS access key and a random-looking string, in the
  output of mcp__ms365__list-chat-messages."*, with **Not a secret**, **Show** and **Why?**.
- The turn goes on.

**Either way, the session is marked** as having read someone else's text
([note 720, Sends](720-secrets.tool-output.md#sends)): a Read of a copy under `~/.cache/agentic-works` marks
it, and so does any MCP answer, for the rest of the session. It matters in [step 8](#after).

**A pair split across messages.** A copy hides a random-looking string only when its message has a named find, or a
secret word stands before it on its own line (`secretHide.js`, `afterSecretWord`). If Mia sent the secret in a
message of its own, bare or under a label on the line above, the copy keeps it as written. With the check on, the
agent's Read is then checked as note 720 has it for every tool but an MCP server's: every random-looking string is
hidden, without a handle. The agent gets a handle for the access key ID alone, and can't use the secret. Read through
the ms365 server, the answer is one unit: when both messages come back in it, the secret gets a handle too
([Gaps this shows](#gaps)).

<a id="command"></a>

## 3. The command

The agent writes one Bash command, in the form the notice shows *(my reading: what a cluster needs is the agent's to
work out; this one is on EKS)*:

```bash
ak="$('<path>' k7q2xm)" || exit 1
sk="$('<path>' m4tq7b)" || exit 1
aws configure set aws_access_key_id "$ak"
aws configure set aws_secret_access_key "$sk"
aws configure set region <region>
aws eks update-kubeconfig --name <cluster> --region <region>
```

- Both handles are in the command's own text. `aw-secret` needs that ([step 5](#find)), and the ask shows it
  ([step 6](#ask)).
- `|| exit 1`, and `aw-secret` stopping the command itself ([step 7](#answer)), keep it from going on with an empty
  value.
- When the chat names no cluster or region, the agent asks. They aren't secrets, and nothing hides them.

<a id="before"></a>

## 4. Before it runs

- **The check's step before a command** ([note 720](720-secrets.tool-output.md), Before a command: ask) lets
  it through. It reads no secret store (`aws secretsmanager get-secret-value` would ask) and no credential file
  (`cat ~/.aws/credentials` would ask), and holds no placeholder (one would be refused). A pattern of the user's own in
  `agents.secretCheck.commands` would still make it ask.
- **Claude Code's own permission** comes next: the tab's card, unless one of the user's rules allows the command, or
  the **Run shell commands** switch does, which starts on ([note 710](710-permissions.per-folder.md#switches)).
- The ask for a send after someone else's text ([step 8](#after)) is for MCP changes; a Bash command doesn't get it.

<a id="find"></a>

## 5. `aw-secret` finds the command and the window

The command runs, and its first `aw-secret` ([note 721, Using a hidden value](721-secrets.copies.md#handle)):

1. Goes up its parent processes to the shell the agent's Claude Code started, and reads that shell's command line:
   the command as the agent wrote it. Not the nearest shell, which a script can start with any line it likes.
2. Checks that this text holds `aw-secret` and `k7q2xm`. A script or a program that calls `aw-secret` itself
   (`bash setup.sh`, `make`, a Python subprocess) is refused without an ask, and so is a call with no agent's
   command above it.
3. Asks each running window, over its socket (one per window, in a folder only the user can open), whether it holds
   `k7q2xm`. Only the windows answer; nothing is shown.
4. Asks the first window that holds it for the value, for that command. That window asks the user.

<a id="ask"></a>

## 6. The ask

A modal dialog in that window, and in each one that a chat's tab joins to it
([note 225](225-tab.other-windows.md#hidden-value); `secretServer.js`, `askText`):

```
Let an agent's command use 2 values kept from the agent?

AWS access key, from Mia, <time>, in <the chat's name>
Random-looking string, from Mia, <time>, in <the chat's name>

The command:
<the whole command, as the agent wrote it>
```

- For values read through the ms365 server, each line ends `in ms365's list-chat-messages` instead, with no sender;
  its time is when the answer was hidden.
- One ask covers the command: it names every value whose handle the command's text holds, and those are given for
  the rest of that command. The second `aw-secret` gets its value without a second ask.
- It comes after Claude Code's own prompt, and does not replace it. Only the user answers it, once, in any of those
  windows: **Allow**, which asks again within the first second, or **Deny**, which is the first button (closing it is
  Deny, and so is Cancel).

<a id="answer"></a>

## 7. The answer

- **Allow.** The window gives the values. `aw-secret` prints each on its stdout with no newline, so they land in
  `$ak` and `$sk`. `aws configure set` writes them to `~/.aws/credentials`, the AWS CLI's own file, in plain text, and
  `update-kubeconfig` adds the cluster to `~/.kube/config`.
- **Deny.** `aw-secret` prints `aw-secret: the user said no` on stderr, stops the agent's command, and exits 1 with
  nothing on stdout: nothing goes on with an empty value. The agent is told; the items skill has it say so and stop.
- **No answer within 90 s**, under the 120 s Claude Code gives a command: the same, with
  `aw-secret: no answer within 90 s`. An Allow given after that gives nothing; VS Code can't close a modal, so one
  can outlive its request.
- **The chat's tab was closed** since the copy was read: the window let the values go with the tab, and `aw-secret`
  says `aw-secret: no window holds k7q2xm; open the chat (or email, ticket, page, PR) in VS Code, or read it again
  through the tool that showed it`. Values read through ms365 in a tab are held under the agent's own tab, so they
  last as long as it does.
- **No VS Code running:** `aw-secret: no VS Code window is running`.

<a id="after"></a>

## 8. After the command

- **Its output is checked** as any tool's is. `update-kubeconfig` prints `Added new context arn:aws:eks:…`, which no
  rule matches; every window is asked whether it holds a value found in it, and none does. The agent gets the output
  as it is.
- **From then on, both values are looked for**, as they are, in every later tool output of every Claude session on
  the machine where the check is on, while a window holds them
  ([note 721, Looking for the values](721-secrets.copies.md#exact)).
- **Later commands.** `kubectl get nodes` and the like pass as they are. A value that comes back in an output
  (`aws configure get aws_secret_access_key`, or an error that prints it) is found: the output is withheld, naming
  *"a value hidden in a copy"*, and the turn stops. `cat ~/.aws/credentials` asks first, saying the agent will see
  the secret; allowed, its output isn't checked, by design.
- **A reply in the chat** ("done", to Mia) is an MCP change in a marked session, so it asks first
  ([note 720, Sends](720-secrets.tool-output.md#sends)), naming where the text came from: *"Earlier in this
  session the agent got text from outside (ms365: list-chat-messages), and text like that can tell it what to do.
  Allow this only if you asked for it."*

<a id="sees"></a>

## What the user sees

1. Read through the ms365 server: the note *"Hidden from the agent: …"* in the tab, and the turn going on. Read
   from the copy: nothing.
2. Claude Code's card for the command, unless a rule or a switch allows it ([step 4](#before)); a switch's yes shows
   as a line in the tab.
3. The modal, *"Let an agent's command use 2 values kept from the agent?"*, naming both values and showing the
   whole command.
4. The agent's report, which holds the values only as placeholders, if at all.
5. Later, only if it comes to that: a withheld output, the ask before a credential file is read, or the ask before a
   reply in the chat.

<a id="flows"></a>

## Flows

Each flow is a UML sequence diagram *(Sean, 2026-12-16: "can we add UML sequence diagram in ascii to an appropriate
note. each flow, number them, and, after the diagram, have numbered lines with what the flow does")*. The participants
stand in boxes along the top, each with its lifeline below. A call is a solid arrow (`--->`), and an answer a dotted one
(`...>`). An arrow that turns back (`---+`) is a step a participant takes by itself, and a `ref` box stands for steps
another flow draws. The arrows are numbered in the order they happen, and the lines after each diagram say what each one
does.

- **Claude Code** is the tab's, with the secret check's hooks, which run in the tab's VS Code window. In flow 9 it is a
  terminal's, and the check is a program it runs.
- **windows** are the VS Code windows' secret servers, each asked over its socket. The tab's own window is one of them.
- **model** is the agent's model, which decides what to run; **user** is the person at the tab.

The first two diagrams are the whole path, with our wrapper, `aw-mcp-filter`, in front of the ms365 server *(Sean,
2026-12-17: "showing the flows between the user prompt, our wrapper mcp, mcp, etc, in a single diagram, tldr style, not
verbose")*: a warm-up, with the filter, the window and `aw-secret` as one lifeline, then the same at a glance, the three
apart. Flows 1 to 9 then draw each part in full, as a tab has it today.

| Flow | What it shows | Steps |
|---|---|---|
| [Warm-up](#warmup) | The whole path, with `secret-mcp-filter` standing for three parts | [1](#which) to [8](#after) |
| [At a glance](#glance) | The whole path, with the filter in front of the ms365 server | [1](#which) to [8](#after) |
| [1](#flow1) | The copy is written, before the ask | [2](#given) |
| [2](#flow2) | The ask, and the keys read from the copy | [1](#which), [2](#given) |
| [3](#flow3) | The keys read through the ms365 server | [2](#given) |
| [4](#flow4) | The command, allowed | [3](#command) to [8](#after) |
| [5](#flow5) | The command, denied, and its other ends | [7](#answer) |
| [6](#flow6) | Later: a value comes back in an output | [8](#after) |
| [7](#flow7) | Later: the credentials file, read with the user's yes | [8](#after) |
| [8](#flow8) | Later: a reply in the chat | [8](#after) |
| [9](#flow9) | A terminal's Claude Code reads through the ms365 server | [Elsewhere](#elsewhere) |

<a id="warmup"></a>

### Warm-up

The whole ask in twelve steps, as a warm-up for the diagrams that take it apart *(Sean, 2026-12-17: "add the diagram
before any of the diagrams … as a warm up diagram")*. **secret-mcp-filter** is not a program: it is `aw-mcp-filter`, the
window and `aw-secret`, drawn as one lifeline *(Sean: "we can combine the filter, window and aw-secret lifeline, right?
… can you name it secret-mcp-filter?")*. Together they hide the keys on the way in, and give their values to one command
only; [At a glance](#glance) draws what passes between them. At Sean's word the ask is left out too, to keep the eye on
the filter: the user's yes comes inside 9. **Claude Code** is the agent, with the check's hooks. The filter is in front
of the ms365 server, as `"secretFilter": true` puts it; for ms365 that flag isn't set yet.

```
 +------+        +-------------+                        +-------------------+              +--------------+
 | user |        | Claude Code |                        | secret-mcp-filter |              | ms365 server |
 +------+        +-------------+                        +-------------------+              +--------------+
    |                   |                                         |                               |
    |-- 1: prompt ----->|                                         |                               |
    |                   |-- 2: MCP call ------------------------->|                               |
    |                   |                                         |-- 3: call ------------------->|
    |                   |                                         |<.. 4: answer with keys .......|
    |                   |                                         |---+ 5: hide, hold             |
    |                   |                                         |<--+                           |
    |                   |<.. 6: hidden answer ....................|                               |
    |                   |---+ 7: check                            |                               |
    |                   |<--+                                     |                               |
    |                   |-- 8: Bash: aw-secret k7q2xm, m4tq7b --->|                               |
    |                   |                                         |---+ 9: run with both values   |
    |                   |                                         |<--+                           |
    |                   |<.. 10: output ..........................|                               |
    |                   |---+ 11: check                           |                               |
    |                   |<--+                                     |                               |
    |<.. 12: done ......|                                         |                               |
    |                   |                                         |                               |
```

1. The user asks: *"use Mia's keys and configure the cluster"*.
2. The agent reads Mia's chat with an MCP call, which goes to secret-mcp-filter.
3. The filter passes the call on to the ms365 server.
4. The answer comes back with the keys in plain text.
5. The filter hides the keys and holds their values, each under a handle.
6. The agent gets the answer with placeholders in place of the keys.
7. The check finds nothing left to hide.
8. The agent runs one Bash command that calls `aw-secret` once for each handle.
9. Both values go into that command only, once the user allows it, and the command runs.
10. The output comes back: the cluster is configured.
11. The check finds no held value in the output.
12. The agent tells the user it's done.

- **7 and 11** read what goes into the model: each tool's result, before the model does. At 7 the filter has hidden the
  keys already; at 11 the check is the only one that looks, since a command's output doesn't pass through the filter.
- **No window answers in 5 s:** at 5 the filter hides the keys alone, without handles, so their values can't be used.

<a id="glance"></a>

### At a glance

The whole ask in one diagram, with `aw-mcp-filter` in front of the ms365 server, as `"secretFilter": true` puts it
([note 722](722-secrets.mcp-answers.md#front)). **Claude Code** here is the agent: the model, Claude Code and the
check's hooks. For ms365 the flag isn't set yet: until it is, Claude Code calls the server directly, and the check hides
the answer at 9, as flow 3 draws.

```
 +------+        +-------------+    +---------------+    +--------------+       +--------+        +-----------+
 | user |        | Claude Code |    | aw-mcp-filter |    | ms365 server |       | window |        | aw-secret |
 +------+        +-------------+    +---------------+    +--------------+       +--------+        +-----------+
    |                   |                   |                   |                   |                   |
    |-- 1: prompt ----->|                   |                   |                   |                   |
    |                   |-- 2: MCP call --->|                   |                   |                   |
    |                   |                   |-- 3: call ------->|                   |                   |
    |                   |                   |<.. 4: keys .......|                   |                   |
    |                   |                   |-- 5: hide --------------------------->|                   |
    |                   |                   |                   |                   |---+ 6: hold       |
    |                   |                   |                   |                   |<--+               |
    |                   |                   |<.. 7: placeholders ...................|                   |
    |                   |<.. 8: answer .....|                   |                   |                   |
    |                   |---+ 9: check      |                   |                   |                   |
    |                   |<--+               |                   |                   |                   |
    |                   |-- 10: Bash: aw-secret k7q2xm, aws configure --------------------------------->|
    |                   |                   |                   |                   |<-- 11: value? ----|
    |<-- 12: modal: allow this command? --------------------------------------------|                   |
    |.. 13: Allow .................................................................>|                   |
    |                   |                   |                   |                   |.. 14: value .....>|
    |                   |<.. 15: output ................................................................|
    |                   |---+ 16: check     |                   |                   |                   |
    |                   |<--+               |                   |                   |                   |
    |<.. 17: done ......|                   |                   |                   |                   |
    |                   |                   |                   |                   |                   |
```

1. The user asks: *"use Mia's keys and configure the cluster"*.
2. The agent reads Mia's chat: an MCP call, which goes to `aw-mcp-filter`, started by Claude Code in the server's place.
3. The filter passes the call on to the server as it is.
4. The answer holds the keys as Mia sent them.
5. The filter sends the answer's texts to the window to hide.
6. The window hides the keys by the rules, and holds their values under the filter, each with a handle.
7. It gives back the texts with the keys as placeholders, `[secret hidden: AWS access key, handle k7q2xm]` and the
   secret's with `m4tq7b`, and a notice.
8. The filter passes the answer on, the notice first.
9. The check, when on, finds nothing left to hide: the model gets the answer as the filter gave it, and no note shows.
10. The agent runs one command: `aw-secret` with each handle, then `aws configure set` and `aws eks update-kubeconfig`.
11. `aw-secret` asks the windows for the value of a handle the command names.
12. The window holding it asks the user, in a modal that shows the whole command.
13. The user allows.
14. The window gives the value; the second handle's comes without a second ask.
15. The command configures the cluster, and its output comes back.
16. The check looks for held values in the output, and finds none.
17. The agent tells the user it's done.

- **Deny at 13, or no answer in 90 s:** `aw-secret` stops the command; nothing runs with an empty value (flow 5).
- **No window answers in 5 s:** at 5 the filter hides the answer alone, without handles, so the values can't be used.
- **The session ends:** the filter exits, and the window drops its values within the minute.

<a id="flow1"></a>

### Flow 1. The copy is written

Before the ask: Mia's chat is open in a tab, in a VS Code window, when her message comes in.

```
 +-------+             +------------+             +------+                +------+
 | Graph |             | Teams part |             | copy |                | user |
 +-------+             +------------+             +------+                +------+
     |                       |                       |                       |
     |<-- 1: messages -------|                       |                       |
     |.. 2: the message ....>|                       |                       |
     |                       |-- 3: as sent -------------------------------->|
     |                       |---+ 4: hide           |                       |
     |                       |<--+                   |                       |
     |                       |-- 5: write ---------->|                       |
     |                       |---+ 6: hold           |                       |
     |                       |<--+                   |                       |
     |                       |-- 7: current.teams -->|                       |
     |                       |                       |                       |
```

1. The chat's tab asks Microsoft Graph for the chat's latest messages.
2. Mia's message comes back as she sent it: the access key ID on one line, `secret key: ` and the secret on the next.
3. The tab shows it as sent. The user always sees the real text.
4. Before anything is written, the Teams part runs the secret rules on the copy's text (`hideCopy`). The access key ID
   is a named find, "AWS access key". The secret matches only "Random-looking string", and is hidden because its message
   has a named find. Each becomes `[secret hidden: <rule>, handle <h>]`, the handle made from the value with a key kept
   beside the windows' sockets: `k7q2xm` and `m4tq7b`.
5. It writes the copy under `~/.cache/agentic-works/copies/teams/chats/`, with both placeholders and, after its
   header, the four lines on how to use them ([2. What the agent is given](#given)), whatever the check's switch says.
6. The window holds both values in memory, under the chat, until its tab closes.
7. When the chat is the one in front, `~/.cache/agentic-works/current.teams` is written from the copy, so it is hidden
   too.

<a id="flow2"></a>

### Flow 2. The ask, and the keys read from the copy

In a Claude tab, with the check on: steps [1](#which) and [2](#given).

```
 +-------+        +-------------+         +------+          +---------+           +------+
 | model |        | Claude Code |         | copy |          | windows |           | user |
 +-------+        +-------------+         +------+          +---------+           +------+
     |                   |                   |                   |                   |
     |                   |<-- 1: the ask --------------------------------------------|
     |<-- 2: the ask ----|                   |                   |                   |
     |---+ 3: which chat |                   |                   |                   |
     |<--+               |                   |                   |                   |
     |-- 4: Read ------->|                   |                   |                   |
     |                   |-- 5: read ------->|                   |                   |
     |                   |<.. 6: the text ...|                   |                   |
     |                   |---+ 7: mark       |                   |                   |
     |                   |<--+               |                   |                   |
     |                   |-- 8: look --------------------------->|                   |
     |                   |<.. 9: none ...........................|                   |
     |                   |---+ 10: rules     |                   |                   |
     |                   |<--+               |                   |                   |
     |<.. 11: the copy ..|                   |                   |                   |
     |                   |                   |                   |                   |
```

1. The user asks in the tab: *"use Mia's keys and configure the cluster"*.
2. Claude Code sends it to the model, with the IDE context.
3. The model follows the items skill: the chat the conversation names, else the chat in front, else the last one looked
   at. Here that is Mia's. When it isn't, the model looks her chat up through the ms365 server instead (flow 3; *my
   reading*).
4. It reads the chat's copy under `~/.cache/agentic-works/copies/teams`, or `~/.cache/agentic-works/current.teams`.
5. Claude Code reads the file.
6. It holds Mia's message with the keys as placeholders, and the four lines on how to use them.
7. The check marks the session: it has read someone else's text, from a copy under `~/.cache/agentic-works`
   ([note 720, Sends](720-secrets.tool-output.md#sends)). That matters in flow 8.
8. It asks every window, over its socket, whether the output holds a value the window holds: the look.
9. None does: the copy holds placeholders, not values.
10. Its rules find nothing either: no rule matches a placeholder.
11. The model gets the copy as it is.

<a id="flow3"></a>

### Flow 3. The keys read through the ms365 server

In place of flow 2's steps 4 to 11, when the model reads the chat through the Microsoft 365 server (step [2](#given)).
The answer is hidden as `aw-mcp-filter` hides one ([note 723](723-secrets.one-way-to-hide.md#check)).

```
 +-------+        +-------------+     +--------------+      +---------+           +------+
 | model |        | Claude Code |     | ms365 server |      | windows |           | user |
 +-------+        +-------------+     +--------------+      +---------+           +------+
     |                   |                   |                   |                   |
     |-- 1: MCP call --->|                   |                   |                   |
     |                   |-- 2: call ------->|                   |                   |
     |                   |<.. 3: as sent ....|                   |                   |
     |                   |---+ 4: mark       |                   |                   |
     |                   |<--+               |                   |                   |
     |                   |-- 5: look --------------------------->|                   |
     |                   |<.. 6: none ...........................|                   |
     |                   |-- 7: hide --------------------------->|                   |
     |                   |                   |                   |---+ 8: hold       |
     |                   |                   |                   |<--+               |
     |                   |<.. 9: hidden .........................|                   |
     |                   |-- 10: note ---------------------------------------------->|
     |<.. 11: answer ....|                   |                   |                   |
     |                   |                   |                   |                   |
```

1. The model calls the server's `list-chat-messages` on Mia's chat, found with `list-chats` and her name (*my reading*).
   Each of the two answers goes through the steps below.
2. Claude Code calls the server.
3. The answer comes back as Graph has it, the keys as sent.
4. The check marks the session: any MCP answer is someone else's text.
5. It sends every string in the answer, binary payloads aside, to every window: does the window hold a value in them?
   This is the look.
6. None does. A value one held would be hidden too, with its handle.
7. It hands the strings to the tab's own window to hide, in that window's process rather than over its socket. The
   window reads them as one unit: the access key ID is a named find, so every random-looking string in the answer is
   hidden too, the secret among them. An id's value (`id:`, `"chatId":`) is kept.
8. The window holds both values under the tab while the tab is open (the newest 1,000 at most), each with its handle.
9. It gives back the hidden strings, and the notice.
10. The user gets a note in the tab: *"Hidden from the agent: an AWS access key and a random-looking string, in the
    output of mcp__ms365__list-chat-messages."*, with **Not a secret**, **Show** and **Why?**.
11. The model gets the answer in its own shape, the notice at the start of its first `text` string, and the turn goes
    on.

<a id="flow4"></a>

### Flow 4. The command, allowed

Steps [3](#command) to [8](#after): one Bash command fetches both values and configures the cluster.

```
 +-------+        +-------------+        +-------+         +-----------+        +---------+           +------+
 | model |        | Claude Code |        | shell |         | aw-secret |        | windows |           | user |
 +-------+        +-------------+        +-------+         +-----------+        +---------+           +------+
     |                   |                   |                   |                   |                   |
     |-- 1: Bash ------->|                   |                   |                   |                   |
     |                   |---+ 2: check      |                   |                   |                   |
     |                   |<--+               |                   |                   |                   |
     |                   |-- 3: [no rule or switch allows it] card ------------------------------------->|
     |                   |<.. 4: Allow ..................................................................|
     |                   |-- 5: run -------->|                   |                   |                   |
     |                   |                   |-- 6: k7q2xm ----->|                   |                   |
     |                   |                   |                   |---+ 7: find       |                   |
     |                   |                   |                   |<--+               |                   |
     |                   |                   |                   |-- 8: holds? ----->|                   |
     |                   |                   |                   |<.. 9: yes ........|                   |
     |                   |                   |                   |-- 10: value ----->|                   |
     |                   |                   |                   |                   |---+ 11: one ask   |
     |                   |                   |                   |                   |<--+               |
     |                   |                   |                   |                   |-- 12: modal ----->|
     |                   |                   |                   |                   |<.. 13: Allow .....|
     |                   |                   |                   |<.. 14: value .....|                   |
     |                   |                   |<.. 15: stdout ....|                   |                   |
     |                   |                   |-- 16: m4tq7b ---->|                   |                   |
     |                   |                   |                   |-- 17: holds? ---->|                   |
     |                   |                   |                   |<.. 18: yes .......|                   |
     |                   |                   |                   |-- 19: value ----->|                   |
     |                   |                   |                   |<.. 20: value .....|                   |
     |                   |                   |<.. 21: stdout ....|                   |                   |
     |                   |                   |---+ 22: aws       |                   |                   |
     |                   |                   |<--+               |                   |                   |
     |                   |<.. 23: output ....|                   |                   |                   |
     |                   |-- 24: look ---------------------------------------------->|                   |
     |                   |<.. 25: none ..............................................|                   |
     |                   |---+ 26: rules     |                   |                   |                   |
     |                   |<--+               |                   |                   |                   |
     |<.. 27: output ....|                   |                   |                   |                   |
     |                   |                   |                   |                   |                   |
```

1. The model sends one Bash command: `aw-secret` with each handle, then `aws configure set` and
   `aws eks update-kubeconfig` ([3. The command](#command)).
2. The check's step before a command lets it through: it reads no secret store, names no credential file and holds no
   placeholder ([4. Before it runs](#before)).
3. Unless one of the user's rules or the **Run shell commands** switch allows the command, Claude Code shows its own
   card for it.
4. The user allows it.
5. Claude Code starts a shell for the command.
6. Its first line runs `aw-secret k7q2xm`.
7. `aw-secret` goes up its parent processes to the shell Claude Code started, and reads that shell's command line: the
   command as the model wrote it. The line names `aw-secret` and `k7q2xm`, so it may ask.
8. It asks every window, over its socket, whether it holds `k7q2xm`.
9. The window holding Mia's chat says yes. Only the windows answer; nothing is shown.
10. It asks that window for the value, for this shell's command.
11. The window reads the shell again itself, checks that the command names `k7q2xm`, and makes one ask for every handle
    the command names that it holds: both.
12. It shows the user a modal, *"Let an agent's command use 2 values kept from the agent?"*, naming each value by its
    rule, sender, time and chat, and showing the whole command ([6. The ask](#ask)).
13. The user allows.
14. The window gives `aw-secret` the value.
15. `aw-secret` prints it on its stdout with no newline, and exits 0: it lands in `$ak`.
16. The second line runs `aw-secret m4tq7b`.
17. That `aw-secret` finds the command as in 7, and asks every window whether it holds `m4tq7b`.
18. The same window says yes.
19. It asks for the value, for the same command.
20. The ask of 11 named `m4tq7b` too, and was allowed: the value comes without a second ask.
21. It lands in `$sk`.
22. `aws configure set` writes both values to `~/.aws/credentials`, the AWS CLI's own file, in plain text, and
    `aws eks update-kubeconfig` adds the cluster to `~/.kube/config`.
23. The output comes back: `Added new context arn:aws:eks:…`.
24. The check asks every window whether the output holds a value it holds.
25. None does.
26. No rule matches the output either.
27. The model gets the output as it is. From now on, both values are looked for in every later tool output of every
    Claude session on the machine where the check is on, while a window holds them (flow 6).

<a id="flow5"></a>

### Flow 5. The command, denied

Step [7](#answer). The failure that matters most is a command going on without its value.

```
 +-------+        +-------------+        +-------+         +-----------+        +---------+           +------+
 | model |        | Claude Code |        | shell |         | aw-secret |        | windows |           | user |
 +-------+        +-------------+        +-------+         +-----------+        +---------+           +------+
     |                   |                   |                   |                   |                   |
 +-----------------------------------------------------------------------------------------------------------+
 | ref: flow 4, steps 1 to 12 (the command, its check and card, aw-secret k7q2xm, the windows, the modal)    |
 +-----------------------------------------------------------------------------------------------------------+
     |                   |                   |                   |                   |                   |
     |                   |                   |                   |                   |<.. 13: Deny ......|
     |                   |                   |                   |<.. 14: no ........|                   |
     |                   |                   |                   |---+ 15: stderr    |                   |
     |                   |                   |                   |<--+               |                   |
     |                   |                   |<-- 16: stop ------|                   |                   |
     |                   |<.. 17: stopped ...|                   |                   |                   |
     |<.. 18: the error .|                   |                   |                   |                   |
     |                   |                   |                   |                   |                   |
```

13. The user chooses **Deny**, or closes the modal, which is the same.
14. The window answers `aw-secret`: no.
15. `aw-secret` writes `aw-secret: the user said no` on its stderr, with nothing on its stdout.
16. It stops the model's command: it signals the shell Claude Code started (its process group, so a pipeline stops too),
    and exits 1. Nothing runs on with an empty value, whatever form the command took.
17. The shell ends, and Claude Code gets the failed command's error, with `aw-secret`'s line.
18. The model gets it, checked as any output is. The items skill has it tell the user and stop.

The other ends stop the command the same way, 15 to 18, each with its own line:

- **No answer within 90 s**, under the 120 s Claude Code gives a command: the ask dies at 13, and the line is
  `aw-secret: no answer within 90 s`. An Allow given later gives nothing: VS Code can't close a modal, so one can
  outlive its request.
- **The chat's tab was closed** since the copy was read, so its window let the values go: at 9 no window holds `k7q2xm`,
  there is no modal, and the line is `aw-secret: no window holds k7q2xm; open the chat (or email, ticket, page, PR) in
  VS Code, or read it again through the tool that showed it`.
- **No VS Code window running:** there is no socket to ask at 8, and the line is
  `aw-secret: no VS Code window is running`.
- **A script calls `aw-secret` itself** (`bash setup.sh`, `make`): at 7 the shell's command line doesn't name the
  handle, no window is asked, and the line is
  `aw-secret: the agent's command does not name <h>; fetch it in the command itself`.

<a id="flow6"></a>

### Flow 6. Later: a value comes back in an output

Step [8](#after), while Mia's chat is still open in some window.

```
 +-------+        +-------------+        +-------+          +---------+           +------+
 | model |        | Claude Code |        | shell |          | windows |           | user |
 +-------+        +-------------+        +-------+          +---------+           +------+
     |                   |                   |                   |                   |
     |-- 1: Bash ------->|                   |                   |                   |
     |                   |-- 2: run -------->|                   |                   |
     |                   |<.. 3: output .....|                   |                   |
     |                   |-- 4: look --------------------------->|                   |
     |                   |<.. 5: m4tq7b .........................|                   |
     |                   |---+ 6: withhold   |                   |                   |
     |                   |<--+               |                   |                   |
     |                   |-- 7: note ----------------------------------------------->|
     |<.. 8: withheld ...|                   |                   |                   |
     |                   |                   |                   |                   |
```

1. Later in the session, the model runs `aws configure get aws_secret_access_key`. It doesn't ask first: it reads no
   secret store and names no credential file. (Claude Code's own card, where no rule or switch allows the command, is
   left out here.)
2. Claude Code runs it.
3. The output holds the secret, as it is.
4. The check asks every window whether the output holds a value it holds.
5. The window holding Mia's chat finds the secret, and says where it stands and whose handle it is: `m4tq7b`.
6. A value a window holds counts as a named find: the output is withheld whole
   ([note 720](720-secrets.tool-output.md); [note 721, Looking for the values](721-secrets.copies.md#exact)).
7. The user gets a note in the tab: *"Kept from the agent: a value hidden in a copy, in the output of Bash."*
8. The model gets `[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]` in place of the
   output, told not to try to read it another way, and the turn ends at that call.

A command that fails with the secret in its error goes the same way to 5. An error can't be replaced, so at 6 the tab
interrupts the turn instead: the call's result becomes Claude Code's "interrupted" text, the model gets none of the
error, and the user gets the same note ([note 720](720-secrets.tool-output.md)). In a terminal, such an error
reaches the model ([Elsewhere](#elsewhere)).

Once the chat's tab is closed, no window holds the values, and the rules alone decide: the secret, a random-looking
string on its own, is hidden where it stands, without a handle, and the turn goes on; an output with the access key ID,
a named find, is withheld as above.

<a id="flow7"></a>

### Flow 7. Later: the credentials file, read with the user's yes

Step [8](#after). This is how a value can reach the model here: a read the user allows.

```
 +-------+        +-------------+        +-------+            +------+
 | model |        | Claude Code |        | shell |            | user |
 +-------+        +-------------+        +-------+            +------+
     |                   |                   |                   |
     |-- 1: Bash ------->|                   |                   |
     |                   |---+ 2: check      |                   |
     |                   |<--+               |                   |
     |                   |-- 3: card --------------------------->|
     |                   |<.. 4: Allow ..........................|
     |                   |-- 5: run -------->|                   |
     |                   |<.. 6: the file ...|                   |
     |                   |---+ 7: unchecked  |                   |
     |                   |<--+               |                   |
     |<.. 8: the keys ...|                   |                   |
     |                   |                   |                   |
```

1. The model runs `cat ~/.aws/credentials`.
2. The check's step before a command finds a credential file named, and asks.
3. Claude Code's card shows the check's reason: *"This reads a credential file (~/.aws/credentials). If you allow it,
   the agent will see what it holds."*
4. The user allows.
5. Claude Code runs it.
6. The output is the file: both values, as `aws configure set` wrote them.
7. An output the user allowed after an ask is not checked, by the rules or by the look
   ([note 721, Looking for the values](721-secrets.copies.md#exact)).
8. The model gets both values.

<a id="flow8"></a>

### Flow 8. Later: a reply in the chat

Step [8](#after): any MCP change, once the session is marked.

```
 +-------+        +-------------+     +--------------+        +------+
 | model |        | Claude Code |     | ms365 server |        | user |
 +-------+        +-------------+     +--------------+        +------+
     |                   |                   |                   |
     |-- 1: send ------->|                   |                   |
     |                   |---+ 2: check      |                   |
     |                   |<--+               |                   |
     |                   |-- 3: card --------------------------->|
     |                   |<.. 4: Allow ..........................|
     |                   |-- 5: send ------->|                   |
     |                   |<.. 6: sent .......|                   |
     |<.. 7: sent .......|                   |                   |
     |                   |                   |                   |
```

1. The model replies "done" to Mia: the server's `send-chat-message`, an MCP tool that changes something.
2. The check's step before an MCP change finds the session marked (flow 2's step 7, or flow 3's step 4): it has read
   someone else's text, and text like that can tell an agent what to do
   ([note 720, Sends](720-secrets.tool-output.md#sends)).
3. Claude Code's card shows the check's reason, naming where that text came from: *"Earlier in this session the agent
   got text from outside (ms365: list-chat-messages), and text like that can tell it what to do. Allow this only if you
   asked for it."* After a read of the copy, it names `Read ~/.cache/agentic-works/copies/teams/…` instead.
4. The user allows. The yes is for what goes out; it lets no output through unchecked.
5. Claude Code calls the server, and the message is sent.
6. The server's answer comes back, and is checked as any MCP answer is (flow 3, from its step 4).
7. The model gets it.

<a id="flow9"></a>

### Flow 9. A terminal's Claude Code reads through the ms365 server

[Elsewhere](#elsewhere): Claude Code in a terminal, where the check is a hook program, `secretHook.js`
([note 723](723-secrets.one-way-to-hide.md#check)).

```
 +-------+        +-------------+     +--------------+    +--------------+      +---------+           +------+
 | model |        | Claude Code |     | ms365 server |    | hook program |      | windows |           | user |
 +-------+        +-------------+     +--------------+    +--------------+      +---------+           +------+
     |                   |                   |                   |                   |                   |
     |-- 1: MCP call --->|                   |                   |                   |                   |
     |                   |-- 2: call ------->|                   |                   |                   |
     |                   |<.. 3: as sent ....|                   |                   |                   |
     |                   |-- 4: PostToolUse -------------------->|                   |                   |
     |                   |                   |                   |---+ 5: holder     |                   |
     |                   |                   |                   |<--+               |                   |
     |                   |                   |                   |-- 6: look ------->|                   |
     |                   |                   |                   |<.. 7: none .......|                   |
     |                   |                   |                   |-- 8: hide ------->|                   |
     |                   |                   |                   |                   |---+ 9: hold       |
     |                   |                   |                   |                   |<--+               |
     |                   |                   |                   |<.. 10: hidden ....|                   |
     |                   |<.. 11: replacement ...................|                   |                   |
     |                   |-- 12: message --------------------------------------------------------------->|
     |<.. 13: answer ....|                   |                   |                   |                   |
     |                   |                   |                   |                   |                   |
```

1. In a terminal, the model calls the server's `list-chat-messages` on Mia's chat.
2. Claude Code calls the server.
3. The answer comes back, the keys as sent.
4. Claude Code runs the check's hook program with the answer (PostToolUse), and waits up to 10 s for it.
5. The program marks the session, and takes the values' holder: its parent, the Claude Code that ran it, known by its
   process id and start.
6. It asks every window whether it holds a value in the answer: the look. The look and the hide have 6 s in all.
7. None does.
8. It asks a window to hide the answer for that holder: the one `AW_SECRET_WINDOW` names first, else the others.
9. That window hides it as in flow 3, with handles, and holds the values for that Claude Code (`process:<pid>:<start>`)
   until it exits; they go within a minute after.
10. It gives back the hidden strings and the notice.
11. The program gives Claude Code the hidden answer in place of the original, and a line for the user.
12. Claude Code shows the user *"Hidden from the agent: an AWS access key and a random-looking string, in the output of
    mcp__ms365__list-chat-messages."*
13. The model gets the answer, the notice first, and the turn goes on.

The other ends:

- **No window answers within the 6 s, none runs, or a reply isn't one** (or still holds, whole, a value the look found):
  at 8 the program hides the answer itself, by the rules and the exceptions in `check.json`, without handles. The notice
  says the values can't be used, and they can't.
- **A Claude Code before 2.1.321, or one whose version can't be read,** can't take a replacement: after the mark at 5,
  no window is asked and nothing is held; the model gets the keys as sent, and the user is told the agent may have seen
  them: *"… Treat it as exposed: rotate it."*
- **A failed call's error** can't be replaced either: a key in it has been seen, and the user is told so.

<a id="elsewhere"></a>

## Elsewhere

**A terminal's Claude Code** (the check's terminal program, `secretHook.js`;
[note 723](723-secrets.one-way-to-hide.md#check); drawn in [flow 9](#flow9)):

- The steps are the same. The copy's values, `aw-secret` and its ask need VS Code running, with the chat's tab open.
- The program hides an ms365 answer by asking the windows over their sockets: the look, then a window's hide, in 6 s
  in all (Claude Code gives the hook 10 s). That window holds the values for that Claude Code, known by its process
  id and start, and drops them within a minute after it exits. The user's line is Claude Code's message,
  *"Hidden from the agent: …"*.
- When no window answers in time, none runs, or a reply isn't one (or still holds a value the look found), the
  program hides the answer by itself, by the rules and the exceptions in `check.json`, without handles. The notice
  says the values can't be used, and they can't.
- On a Claude Code before 2.1.321, or one whose version can't be read, an output can't be replaced. Nothing is held,
  the agent gets the keys as sent, and the user is told it may have seen them: *"Treat it as exposed: rotate it."*
- A failed command's error is kept from the model only in a tab. In a terminal, one that prints a key gives it to the
  model, and the user is told it was seen: Claude Code runs PostToolUseFailure for it, which can't replace output.

**The check off for the folder:**

- The copy is the same, hidden when written, and `aw-secret` and its ask work the same.
- A secret the copy keeps as written (a pair split across messages) reaches the agent.
- An ms365 answer reaches the agent as sent, unless `aw-mcp-filter` stands in front of the server, which takes
  `"secretFilter": true` on it in the company file ([note 722](722-secrets.mcp-answers.md#front)). For ms365 that
  is not yet set.
- Later output isn't checked: a command that prints a value gives it to the agent.
- Nothing is marked, and a reply in the chat doesn't ask.

**A Codex tab:** the copies and `aw-secret`, where Codex's sandbox lets a command reach the socket
([note 721](721-secrets.copies.md#where); to be tried). Codex's hooks can't replace output, so nothing hides an
ms365 answer there, and nothing is looked for.

**Nobody watching** (`claude -p`, an SDK script): `aw-secret` asks in a window as for any command; with nobody to
answer, it gives nothing after 90 s and stops the command.

**Windows** (the system): the copies are hidden, but there is no `aw-secret`. A tab hides an MCP answer without
handles, and a terminal's Claude Code has no check, as nothing is installed there
([note 720](720-secrets.tool-output.md)). A hidden value can't be used there.

<a id="holds"></a>

## What never happens, and what does

What never happens ([note 721](721-secrets.copies.md#handle)):

- The value in the agent's conversation, in a copy, or written to disk by Agentic Works. The windows hold it in
  memory, with the tab's messages.
- The value given without an Allow for the command asking, to a command no agent ran, or to one whose own text
  doesn't name its handle. This holds against an agent's own commands; a program written to claim an agent's shell
  could get the value on that command's Allow ([note 721, Known limits](721-secrets.copies.md#limits)).
- A value given by any other request on the socket: the look gets back which handles' values a window holds, and a
  hide gets back placeholders, never the values.

What does happen:

- While the command runs, the value is in its argv, which the process list shows, and in its shell's variables. It
  is in what the command writes: `~/.aws/credentials`, in plain text, which is the point.
- A read the user allows (`cat ~/.aws/credentials`) gives the agent what the file holds.
- The model decides where a value goes. The ask, which shows the whole command, is the guard.

<a id="gaps"></a>

## Gaps this shows

Found while writing this down. None is decided; each is Sean's to take up or leave:

- **A pair split across messages can't be used from a copy** ([step 2](#given)). With the check on, the agent gets
  the access key ID's handle but the secret only as `[secret hidden: Random-looking string]`, and the copy's notice
  tells it not to read the message again through another tool. Through the ms365 server both get handles, when both
  messages come back in one answer. Today the agent stops and says so, and the user can tell it to read the chat
  through the server.
- **The items skill has no step for a person's name** ([step 1](#which)). "Mia's keys" names neither the chat in
  front nor the last one looked at, and which chat to take is left to the agent.
- **Note 721's limit "The MCP path stays raw"** was written before notes 722 and 723. Up to date there since 1.1.46
  (`e8196257`): a filter hides a flagged server's answers either way, and with the check on, an MCP answer is hidden
  with handles.

<a id="sources"></a>

## Where each step is written

- **1. Which chat:** `skills/agentic-works-items/SKILL.md`.
- **2. From the copy:** [note 721, What a copy hides](721-secrets.copies.md#hides);
  `parts/teams/src/mirror.js`, and `hideCopy` and `afterSecretWord` in its `secretHide.js`.
- **2. From the ms365 server:** [note 723](723-secrets.one-way-to-hide.md#check) and
  [note 722](722-secrets.mcp-answers.md#hides); in `parts/agents/src`, `claudeAgent.js` (`answered`),
  `mcpOutput.js`, `mcpAnswers.js` (`answerNotice`) and `secretServer.js` (`answerHider`).
- **2. The mark:** [note 720, Sends](720-secrets.tool-output.md#sends); `claudeAgent.js` (`mark`) and
  `secretHook.js` (`markRead`).
- **4. Before it runs:** [note 720](720-secrets.tool-output.md), Before a command: ask; `toolSecrets.js`. The switch:
  [note 710](710-permissions.per-folder.md#switches); `permissions.js` (`decide`).
- **5–7. `aw-secret` and its ask:** [note 721, Using a hidden value](721-secrets.copies.md#handle);
  `parts/agents/bin/aw-secret.js`, `secretServer.js` (`askText`) and `extension.js` (`askSecretUse`).
- **8. The look:** [note 721, Looking for the values](721-secrets.copies.md#exact); `secretWindows.js`
  (`lookForHeld`).
- **A terminal:** [note 723](723-secrets.one-way-to-hide.md#check); `secretHook.js` (`mcpRespond`).
- **All of it, run end to end with no Claude in it:** [note 721](721-secrets.copies.md), End to end;
  `test/secretsEndToEnd.test.js`.
