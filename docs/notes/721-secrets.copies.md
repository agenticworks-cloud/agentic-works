# 721 — Secrets in the copies: hidden when written, used by handle

Back to [700](700-permissions-and-secrets.md).

A design, 2026-12-13, from a conversation with Sean on works4; he approved it the same day ("looks good"). Built on
works4 the same day, from `bcb00e2a` to the commit "Note 721: built; the notes say so, and the plan goes", run
subagent-driven: a fresh implementer and a reviewer for each task, then a review of the whole branch and one wave of
its fixes. Merged locally into main in `49d0731e` and included in 1.1.42. What Sean said or agreed is marked *(Sean)*;
what I decided is marked *(my call)*, for him to check; what was left to whoever built it is marked *(builder's call)*.
The Agents part's README says what was built, after its secret check, under
[The composer](../../parts/agents/README.md#the-composer). The calls made while planning the build are in
[Settled while planning](#planning), and those made while building it in [Settled while building](#building).

**Built.** The plan was `docs/superpowers/plans/2026-12-13-secrets-in-copies.md`; the last commit that has it is
`d058f936`. There is no PR: merges into main are local, made by Sean, and works4 was merged in `49d0731e` and
included in 1.1.42.

**After the merge.** The works session's checks of the merge (2026-12-14) led to follow-ups, on `secrets-followups`,
merged locally into main in `bd6e117e` and included in 1.1.42:
- The secret windows' tests made their sockets under TMPDIR, and failed where it is long, as on macOS (about 50
  characters): a home's socket folder passed 100 characters and moved to the temp folder. They make them in a short
  folder now (`parts/agents/test/shortTmp.js`), and the move is pinned at its edge, a socket path of 100 characters.
  - *Its room* (2026-12-18): the folder was made in the temp folder when that was 20 characters or fewer, which
    assumed the deepest socket sat about 70 characters below. Note 131's longer folder
    (`.local/share/agentic-works/secret-windows`) and a test's `file/` home put it at about 89, so with a temp folder
    of 12-20 characters `secretWindows.test.js` failed (found on works7, whose suite runs under `/tmp/aw7h.XXXXXX`).
    `shortTmp` now measures the deepest socket's path from the temp folder and uses `/tmp` when it doesn't fit; a check
    in that test runs it under temp folders of 6-32 characters. Tests only; built on works7. Merged locally into main in
    `64f6340d` and included in 1.1.48. Its temp folders were fixed names in `/tmp` (`/tmp/q`, `/tmp/qqqqqqqqq`…), so
    runs at the same moment could take one's from under another, and a `/tmp/q` that was a file failed it *(works'
    pre-check, which runs four jobs at once)*: they are new names now (`mkdtemp`) of 11, 14, 19, 24 and 32 characters,
    each removed whole when done. Built on works7. Merged locally into main in `33eba368` and included in 1.1.49.
- A test in each part checks that a hidden copy's head still gives note 224's spec, with the notice at its longest. The
  margin is thin: a Confluence page's `Space:` and a commit's `- Hash:` come 9th of the 12 lines read, so a notice four
  lines longer fails those tests.
- An answer from the ask other than `true` is tested as a Deny.

**End to end** (on `secrets-e2e`, merged locally into main in `8e6eea7f` and included in 1.1.43).
`test/secretsEndToEnd.test.js` runs the chain with no Claude in it: a message sending a key pair, the Teams part's
mirror writing its copy, a real window (`startSecretValues`), the agent's command in a real bash under a stand-in Claude
Code (`test/fixtures/claude-code/cli.js`) with aw-secret asking the window, a stand-in `aws` recording what it got, and
the tab's check on what the agent is given back, on and off.
- Neither the copy nor aw-secret reads the check's switch, so with it off they work as tested; the test runs them with
  it on. With it off, a value a command prints, and the two shapes a copy keeps as written (a secret alone in its
  message, or under its label), reach the agent.
- The same message read through the Microsoft 365 MCP server is withheld with the check on, in a tab, and in a
  terminal from Claude Code 2.1.321; the secret alone in an answer too, while the chat's tab is open. With the check
  off, or in a terminal on an older Claude Code, the agent gets it; in the terminal the user is told it may have. Since
  1.1.45 the check hides each value where it stands, with a handle, and the turn goes on, instead of withholding the
  answer ([note 723](723-secrets.one-way-to-hide.md)); a filter in front of the server hides it with the check off too
  ([note 722](722-secrets.mcp-answers.md)).
- What reaches the agent with the check off is a known gap, and the test says so: those legs assert the value kept
  from the agent, and are marked `todo`. node:test runs them and reports them failing, without failing `make test`;
  when one passes, its gap is closed: take its `todo` off. A terminal on a Claude Code before 2.1.321 is not one of
  them: that Claude Code can't take a replacement, and its leg asserts the user is told.
- AWS's published example secret, with EXAMPLEKEY in it, is not random-looking to the rule, so a copy keeps it beside
  its id; the test uses a made-up secret in its shape, as a real one is.
- The stand-in runs nothing unless `agentCommand.js` knows it as Claude Code: otherwise aw-secret would go on up to the
  agent running the tests and stop that agent's command.
- The helper's path in a copy's notice is read by the check like any other text: a run of 32 characters or more in it,
  random-looking (a temp folder's made-up name), is hidden with the check on, and the agent then can't use the handles.
  The usual places for an extension's data are words, and the tests' folders under /tmp are too short; the works
  session found it under a TMPDIR of 17 characters. No guard for it *(Sean)* (on `secrets-e2e-fixes`, merged locally
  into main in `4ae85b2d` and included in 1.1.43).

**Bounded for a window left open** (2026-12-17, on `held-values-bounded`, merged locally into main in `816f720b` and
included in 1.1.46): a held value is a copy of its own, so it keeps none of the answer it was found in; a window holds
at most 10,000 values, of 1 MiB in all, the oldest going first; and no value over 4,096 characters is held. See
[How much a window holds](#memory).

Agentic Works' parts write copies of what the user opens, for agents to read: Teams chats and channels, email
threads, Jira tickets, Confluence pages, PR and commit pages
([note 710, Agentic Works' copies](710-permissions.per-folder.md#copies)). Before this was built, a copy held the text
as it was sent and every item opened kept its copy until sign-out; a chat opened by an item's Ask reads its copy first
([note 224](224-tab.open-chat.md)). A credential someone sent in a chat was then on disk in plain text, and went to the
model whenever an agent read that copy.

This note makes the copies, and the records the sidebars keep on disk, hide what the secret check's rules find, and
lets an agent still use a hidden value in a command, through a handle, without the value ever reaching the model.

| Section | What it covers |
|---|---|
| [Why](#why) | What was found, and what Sean decided |
| [Goals](#goals) | Goals, non-goals, and what would make it a failure |
| [What a copy hides](#hides) | The rules, the placeholder, the header |
| [How long a copy stays](#stays) | Deleted with its last tab; earlier copies cleared once |
| [The sidebars' records](#records) | Needs you, the email list, the saved chat list |
| [Using a hidden value](#handle) | `aw-secret`, which commands may ask, the ask, what never happens |
| [Looking for the values](#exact) | Hidden values looked for, as they are, in later output |
| [What the agent is told](#told) | The copy's header and the items skill |
| [Flows](#flows) | Reading, using, and refusing, as sequence diagrams |
| [Where it runs](#where) | Claude tabs, Codex tabs, terminals |
| [Decisions](#decisions) | Sean's, mine and the builder's |
| [Settled while planning](#planning) | The builder's calls, made while writing the build plan |
| [Settled while building](#building) | The calls made while building, and in the review of the whole branch |
| [How much a window holds](#memory) | Values as copies, 10,000 and 1 MiB at most, none over 4,096 characters |
| [Known limits](#limits) | What this does not do |

<a id="why"></a>

## Why

A test on 2026-12-13 read a Teams message holding AWS's published example key pair through a Microsoft 365 MCP
server, in new `claude -p` sessions ([note 720, Where it runs](720-secrets.tool-output.md#where-it-runs), Runs
with nobody watching). The server returned the message as it was sent: it fences a body as someone else's text and
cuts it at 8,000 characters, but hides nothing. With no output check, the model was sent both keys, repeated them, and
the session's history file kept them. The copies do the same, and more: a copy holds up to 300 messages of its chat,
stays on disk after its tab closes, and can be read by any program the user runs, with no Microsoft 365 access at all.
On the machine where this was found there were 55 chat copies, 5 channel copies and 15 email threads, going back
almost four weeks, one of them holding a real AWS key someone had sent in a chat.

What Sean decided:

- **The MCP server's weakness is accepted as it is** *(Sean, 2026-12-13)*. An agent that reads through it gets
  everything as sent; this note does not change that. The copies must not make it worse.
- **The copies stay, and become the safer path** *(Sean, taking my recommendation)*. They are text Agentic Works
  writes, the one place it can clean what an agent reads, and any agent can read them: Claude and Codex tabs, and
  terminal sessions, with or without a Microsoft 365 MCP server. Dropping them would leave only the server's path.
- **The tabs keep showing the real text** *(Sean asked; this note keeps it)*. A chat or email tab gets its messages
  from Microsoft Graph and shows them from memory; nothing reads a copy back for display (`conversation.js`,
  `mirror.js`, `copies.js`). Hiding happens where a copy's text, or a sidebar's record, is made.
- **A hidden value can still be used by Claude** *(Sean: "there's no point of doing all these, if we cannot use
  claude to do the work")*. Without that, hiding pushes the user to paste the key into the prompt or to let the agent
  fetch it through the MCP server, and the key reaches the model anyway.

Two more came from the builder's questions ([Decisions](#decisions)): only a command that names a handle may use its
value, and the sidebars' records are hidden too.

<a id="goals"></a>

## Goals

- **An agent reading a copy is sent no value the rules find,** nor in anything else Agentic Works hands it about an
  item. It gets a placeholder naming what was there.
- **The user sees everything in the tabs**, and in Teams and Outlook, as now. A sidebar's preview or tooltip shows a
  placeholder where a value was hidden; the item's tab shows the value *(Sean, 2026-12-13, taking my
  recommendation)*.
- **An agent can do the work with a hidden value.** It names the value by its handle in a command; the user approves
  that command; the value goes only into that command's process.
- **Fewer copies on disk.** An item's copy lives while a tab shows it.
- **Nothing kept on disk for the sidebars holds a value the rules find** ([The sidebars' records](#records)).

Not goals:

- Making the MCP server safer. An agent that reads through it gets the raw text. [Looking for the values](#exact)
  narrows that only where the output check is on and can replace output. Notes [722](722-secrets.mcp-answers.md) and
  [723](723-secrets.one-way-to-hide.md) hide its answers since ([Known limits](#limits)).
- Catching every secret. The rules are pattern rules: "the password is hunter2" gets through.

It is a failure, even if it works, when:

- a value reaches the model on the handle's path: in the command's text, the history file, or an output that echoes
  it unnoticed;
- a command gets a value without the user having seen that command;
- a command goes on with an empty value after the user said no;
- a tab shows a placeholder instead of the real text;
- the copies hide so much that they stop being useful: commit SHAs, ids and long links mangled.

<a id="hides"></a>

## What a copy hides

Each copy writer runs the secret rules ([note 720](720-secrets.tool-output.md); `secretCheck.js`) on the text it
writes, before writing: the Teams part's `mirror.js`, the Email part's `copies.js`, the Jira part's `mirror.js` and
`pageMirror.js`, and the Repos part's `pageFiles.js`. Everything in a copy that people wrote is checked, not only the
bodies: subjects, quoted replies, a ticket's fields and comments, a PR's description and comments, a commit's message.
The `current.*` copies are made from the hidden copy, so they are hidden too.

**What an agent is handed about an item** is hidden the same way *(my call)*: a copy's file name, which is made from
a thread's subject or a chat's name (`copies.js`, `mirror.js`), and the first sentence of an Ask chat, which names the
item by its subject or title (`ask.js`; [note 224](224-tab.open-chat.md)).

- **Hidden:** every match of a named rule, which is every rule but "Random-looking string": Anthropic / OpenAI key,
  GitHub token, AWS access key, Slack token, Google API key, JSON Web Token, Private key, Password in a URL, Secret
  assignment.
- **Hidden too, a "Random-looking string" match when** the same message (or field, or page) has a named match, or a
  word before it on its line is one of `secret`, `password`, `passwd`, `pwd`, `token`, `key`, `credential`,
  `credentials`, `apikey` (any case) *(my call)*. In the message that started this, the named rules found only the
  access key ID; the secret key, the part that matters, matched only "Random-looking string", on a line that began
  "secret key:". Named matches alone would hide the harmless half and keep the secret one.
- **Not hidden:** a random-looking string on its own *(my call)*. Commit SHAs, ids and the tokens in long links are
  random-looking, and hiding them would mangle the copies.
- **The user's exceptions count:** the check's `ignore` expressions, and the values the user called **Not a secret**
  (check.json's `allowed`), are not hidden *(my call)*.
- **Whatever the check's switch says** *(my call)*. The switch is about stopping an agent's tool output; a copy is
  Agentic Works' own text, and hiding in it takes nothing from the user, who sees the real text in the tab. There is
  no new setting; `teams.agentFiles`, `email.agentFiles` and `jira.agentFiles` still turn those parts' copies off
  altogether.

**The placeholder** is `[secret hidden: <rule name>, handle <h>]`, for example
`[secret hidden: AWS access key, handle k7q2xm]`. `<h>` is six characters from `a`–`z` and `2`–`7`, derived from the
value with a key kept for the user beside the windows' sockets (a keyed hash; [Settled while planning](#planning)), so
every window gives the same value the same handle, and a handle in a copy one window wrote works in any window that
shows the item *(my call)*.
A handle is not a secret: anyone who can read the copy can read it, and the ask ([Using a hidden value](#handle)) is
the control.

**No rule matches a placeholder.** Before this was built, "Secret assignment" did: `password: [secret hidden: …]` and
`db_password=[secret hidden: …]` matched it, so reading a copy that hid an assignment would be withheld whole. The
rules learn to pass over a placeholder, in both of its forms (note 720's short one, and this one with a handle); the
composer page, which shares them, passes over them too. `PLACEHOLDER_RE` learns the handle form, so a write or a send
holding one is refused while the check is on, as one holding the short placeholder is
([note 720, Sends](720-secrets.tool-output.md#sends)).

**The header.** A copy that hides at least one value gains four lines after its own header *(my call: none when
nothing is hidden)*:

```
# Values shown as [secret hidden: <rule>, handle <h>] were kept out of this copy; the user sees them in the tab.
# To use one, fetch it in the command itself: v="$(<aw-secret's full path> <h>)" || exit 1, then put "$v" where the
# value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.
# Do not read the message again through another tool to see a value.
```

<a id="stays"></a>

## How long a copy stays

- **An item's copy is deleted when the last tab showing it closes, in any window** *(my call)*. Signing out, and
  turning the part's `agentFiles` off, still delete them all.
- **`current.*` stays until another item of its kind comes to the front**, or sign-out *(my call)*. It is one copy per
  kind, hidden, and it is how "what did she want?" works after the tab is closed (the items skill's step 3). Switching
  its part off deletes it too ([note 250](250-skills.agent-instructions.md#design-off)).
- **A window that starts deletes the copies no live window shows.** Without that, a window that died leaves its copies
  behind *(builder's call how: a window's copies can be marked with its process id, as the Repos part's sockets are)*.
- **Copies written before this change are deleted once**, at the first start of the version that hides, and the open
  tabs' copies are written again *(my call)*. They hold unhidden text.

An Ask chat whose item's tab has closed has no copy to read, or only that of the last item looked at, as it was then. So
it reads the item itself, through a connected MCP server or `gh`, with the ids its first sentence names; without one it
goes by that last copy, if it is its item's, and says when it was looked at, or asks the user to open the item
([note 250](250-skills.agent-instructions.md#ask-on-rows)). Until 2027-01-01 it offered to read the item, and waited.

<a id="records"></a>

## The sidebars' records

Four records the parts keep on disk for their sidebars hold text people wrote, as it was sent. They are not written
for agents, but any program the user runs can read them, and two of them keep a week of messages. They are hidden as
the copies are *(Sean, 2026-12-13, taking my recommendation)*:

- **Teams' Needs you:** up to 1,000 characters of a message, for its row's tooltip (`needsYou.js`, kept by
  `needsStore.js`).
- **Teams' chat list**, saved in VS Code's state: each chat's name and last message, for its row's preview and
  tooltip (`extension.js`'s `slim`; shown by `model.js`).
- **The email list:** each mail's subject and preview (`checker.js`, kept by `store.js`; shown by `list.js`).
- **Jira's Needs you:** up to 200 characters of a comment or a mention (`needsYou.js`, kept by `needsStore.js`).

Since 2026-12-15 a record of the same kind is hidden the same way: the PR lists the Repos part keeps for its repo
tabs, each PR's title (`repoPanel.js`, kept by `pullLists.js`; note 520, [The PR list](520-repo-tab.panel.md#list)).

How:

- **Hidden before it is kept**, by the same rules and exceptions as a copy, with note 720's short placeholder,
  `[secret hidden: <rule>]`, and no handle *(my call: they are for the sidebars, not for agents, and a preview has
  little room)*.
- **A sidebar shows the hidden form**, whether a row came from its record or from Microsoft Graph a moment ago, so a
  preview does not change on a restart *(my call)*. The item's tab shows the real text.
- **What a part decides from the text** (who spoke last, a mention, unread) it decides on the text as fetched, in
  memory; hiding is for what is kept and shown *(builder's call how)*.
- **Records written before this change are rewritten once, hidden**, at the first start of the version that hides, so
  Needs you keeps what it holds; the saved chat list is dropped once and fetched again *(my call)*.
- **Any other place a part keeps text people wrote** was to be treated the same way. These four are the ones found on
  2026-12-13; those the builder found since are left as they are, a follow-up ([Known limits](#limits)).

<a id="handle"></a>

## Using a hidden value

`aw-secret <h>` is a small command. A shim for it is written into the extension's global storage, a path that
survives updates, as the Repos part writes its credential helper's (`tokenServer.js`, `bin/gannet-credential.js`); the
copy's header names it by its full path.

1. **It finds the agent's command:** the shell the agent's own process (Claude Code, or Codex) started, found by going
   up `aw-secret`'s parent processes, and that shell's command line, which is the command as the agent wrote it. Not
   the nearest shell: a script can start a shell of its own with any line it likes *(my call; how is the builder's)*.
   **Only a command whose own text holds `aw-secret` and `<h>` may ask** *(Sean, 2026-12-13, taking my
   recommendation)*, so the ask can show where the value goes. A script or a program that calls `aw-secret` itself
   (`bash setup.sh`, `make`, a Python subprocess, a background job whose shell has gone) is refused without an ask. A
   script still gets a value the way any program does: the command fetches it and passes it in, as in
   `AWS_SECRET_ACCESS_KEY="$(aw-secret <h>)" ./setup.sh`, and the ask shows that line. With no agent's command among
   its parents, `aw-secret` refuses too *(my call: the user has the item's tab)*.
2. It asks each running window, over a socket only the user can open (one per window, in a 0700 folder, as
   `tokenServer.js`; none on Windows), whether it holds `<h>`. Only the windows answer; nothing is shown.
3. It asks the first window that holds `<h>` for the value, for that command. That window asks the user.
4. **The ask** is a modal dialog in that window *(my call; a card in one of its tabs can come later)*. Since 2026-12-29
   it shows in the same words in each window that a chat's tab joins to that one as well, as the user may be at any of
   them; the first answer counts ([note 225](225-tab.other-windows.md#hidden-value)). It names the value (its rule; the
   sender and time of the message, or the ticket, page or PR; the chat's name) and shows the agent's whole command. The
   answers are **Deny** and **Allow**; closing it is Deny, and so is the Cancel that VS Code adds. One ask covers a
   command: it names every value whose handle the command's text holds, those are given for the rest of that command
   without asking again, and a handle it did not name asks again; an access key and its secret ask once *(my call)*. It
   comes after Claude Code's own permission prompt for the command, a tab's card or a terminal's prompt, where no rule
   allows the command; it does not replace it.

   A key typed for a chat as the dialog opens is never an Allow *(my call)*. Deny is the first button, which has the
   keyboard then, so a Space or an Enter is a no. A Tab or an arrow leads from there to Allow, though, and ⌘D presses
   that on a Mac: so an Allow within a second of the dialog's opening, when nobody has read the words yet, asks again,
   in the same words and as often as it takes. A no counts at once: Deny, Cancel, Escape, or closing the dialog.
5. **Allow:** the window answers the value. `aw-secret` prints it on stdout, with no newline, and exits 0.
6. **Anything else:** `aw-secret` prints one line on stderr, stops the agent's command (signals it) when there is one,
   and exits 1, with nothing on stdout *(my call: so no form of command goes on with an empty value, whatever the
   model wrote)*. The lines *(wording the builder's)*:
   - `aw-secret: the user said no`, also where no window could show the ask, which the Perch output has a line for;
   - `aw-secret: the agent's command does not name <h>; fetch it in the command itself`;
   - `aw-secret: not run by an agent's command`;
   - `aw-secret: no window holds <h>; open the chat (or email, ticket, page, PR) in VS Code, or read it again
     through the tool that showed it`;
   - `aw-secret: no answer within 90 s` *(my call: under the 120 s Claude Code gives a command by default)*;
   - `aw-secret: no VS Code window is running`.
7. **A late answer gives nothing.** VS Code cannot close a modal from code, so a modal can outlive its request; an
   Allow after `aw-secret` has gone gives no value and allows nothing *(my call)*. Nor does one after another window's
   answer: in the window that holds the value a message says so then, "Already allowed in works (browser).", or "Already
   denied" there *(my call)*.

What never happens:

- The value is never written to disk by Agentic Works, never put in a copy, and never in the agent's conversation.
  The window has it in memory already, with the tab's messages.
- The value is never given without an Allow for the command asking. This holds against an agent's own commands, not
  against a program written to claim an agent's shell, which can get the value on that command's Allow
  ([Known limits](#limits), *A program can claim an agent's shell*), nor against one written to speak to the windows as
  another window does, which can say that Allow itself ([note 225](225-tab.other-windows.md#who)).
- No value is given to a command no agent ran, or to one whose own text does not name its handle. This too holds
  against an agent's own commands and what they run through `aw-secret`, not against such a program, which the window
  takes for the command whose shell it names.
- No other request on the socket returns a value: the output check sends a window an output and gets back which
  handles' values it holds ([Looking for the values](#exact)), never the values.

The agent writes the value into a variable and stops when there is none, as the header says:

```
key="$(<aw-secret's full path> k7q2xm)" || exit 1
aws configure set aws_secret_access_key "$key"
```

That is the form the agent is taught. Step 6 is what keeps a command in another form (a bare `"$(aw-secret …)"`
inside an argument) from running with an empty value.

<a id="exact"></a>

## Looking for the values

While the secret check is on, each value a copy hid, and each value `aw-secret` gave out, is looked for, as it is, in
every later tool output of every Claude session on the machine, for as long as a window holds it: while its item's
tab is open in some window *(my call)*. A match is handled as a named rule's match: withheld, strictly (note 720),
naming "a value hidden in a copy". This catches what a rule would miss: the secret key above, printed back by a
command (`env`, a script's error), or read raw through the MCP server. Two things have changed since: the check is off
by default, since 1.1.52 (note 720), and in an MCP server's answer a match is hidden where it stands, with its handle,
since 1.1.45 ([note 723](723-secrets.one-way-to-hide.md)).

- **Every check asks every window**, a tab's in-process check too, since the value may be held in another window. The
  terminal program and the tabs send the output to each window's socket and get back which handles' values it holds
  *(builder's call how; a window holding no values can say so cheaply)*.
- **An output the user allowed after an ask is not checked, as note 720 has it** *(my call: note 720's contract
  stands)*. Its ask says the agent will see what the file or command holds. So a hidden value the user lets an agent
  read (`cat ~/.aws/credentials`, which asks) goes to the model.
- When no window is running, nothing is looked for, and the rules alone decide, as before.
- It needs a Claude Code that can replace output (note 720, `canHide`). An older one warns, as before.
- A command that fails is covered only in a tab, whose own hook stops the turn before the output is returned (note
  720). Elsewhere Claude Code runs PostToolUseFailure for it, which cannot replace output: a command that was given a
  value, failed, and printed it sends the value to the model.

<a id="told"></a>

## What the agent is told

- **In the copy:** the header above.
- **In the items skill** (`skills/agentic-works-items/SKILL.md`), a short section: a value shown as
  `[secret hidden: …, handle <h>]` was kept out on purpose. Do not read the item again through another tool to see it.
  To use it, fetch it into a variable with `aw-secret` in the command itself, as the copy's header shows, and pass the
  variable to whatever needs it, a script included; a script cannot fetch it on its own. The user is asked first. If
  they say no, say so and stop.

Both are requests to the model, not controls. The controls are the ask, steps 1 and 6 of
[Using a hidden value](#handle), and [Looking for the values](#exact).

<a id="flows"></a>

## Flows

[Note 724](724-secrets.key-from-a-chat.md) walks through one case from end to end: a key pair sent in a chat,
read from the chat's copy or through the ms365 server, and used to configure a cluster.

**Reading a chat that holds a key** (an Ask chat, or "what does the chat say?"):

```
 Teams part (window)         copy on disk          Claude Code (tab)         windows (sockets)      model
       |                           |                       |                          |                 |
       |-- messages from Graph; the tab shows them as sent |                          |                 |
       |-- write copy, values hidden ->|                   |                          |                 |
       |   [secret hidden: AWS access key, handle k7q2xm]  |                          |                 |
       |                           |<-- Read --------------|                          |                 |
       |                           |--- copy text -------->|                          |                 |
       |                           |                       |-- output: any value? --->|                 |
       |                           |                       |<-- none -----------------|                 |
       |                           |                       |-- tool result ----------------------------->|
```

**Using the value** ("set this key up"; `aw-secret` is called by its full path):

```
 model          Claude Code         shell            aw-secret          windows (sockets)         user
   |                  |                 |                  |                     |                    |
   |-- Bash: key="$(aw-secret k7q2xm)" || exit 1; aws configure set … "$key"   |                    |
   |                  |-- [no rule allows it] its own prompt: a tab's card, a terminal's prompt ------->|
   |                  |<-- yes -------------------------------------------------------------------------|
   |                  |-- run --------->|                  |                     |                    |
   |                  |                 |-- k7q2xm ------->|                     |                    |
   |                  |                 |                  |-- [the agent's command names k7q2xm: it may ask]
   |                  |                 |                  |-- who holds k7q2xm? ->|                  |
   |                  |                 |                  |<-- this window -----|                    |
   |                  |                 |                  |-- value, for <the agent's command> ->|   |
   |                  |                 |                  |                     |-- modal ---------->|
   |                  |                 |                  |                     |<-- Allow ----------|
   |                  |                 |                  |<-- value -----------|                    |
   |                  |                 |<-- value (stdout)|                     |                    |
   |                  |                 |   [a second handle, same command: given, no modal]          |
   |                  |                 |-- aws configure set … (the value in its argv)               |
   |                  |<-- output ------|                  |                     |                    |
   |                  |-- output: any value? ---------------------------------->|                    |
   |                  |<-- none ------------------------------------------------|                    |
   |<-- tool result --|                 |                  |                     |                    |
```

**Refused** (the failure that matters most: the command must not run on with an empty value):

```
 model          Claude Code         shell            aw-secret          windows (sockets)         user
   |                  |                 |                  |                     |-- modal ---------->|
   |                  |                 |                  |                     |<-- Deny -----------|
   |                  |                 |                  |<-- no --------------|                    |
   |                  |                 |<-- stops the agent's command; stderr "aw-secret: the user said no"
   |                  |<-- stopped; the stderr line         |                     |                    |
   |<-- tool result: the user said no   |                  |                     |                    |
   [a script asked, so the agent's command does not name k7q2xm; or no agent ran it]: no modal, no window asked;
   refused the same way, with its own line
   [no window holds k7q2xm, or no window runs]: no modal; aw-secret ends at "who holds?", stops the command
   the same way, and prints its own line
   [no answer within 90 s]: the same; an Allow given later gives nothing
```

<a id="where"></a>

## Where it runs

- **Claude tabs:** all of it.
- **Terminal sessions on the same machine,** while VS Code runs with the item's tab open: the copies, `aw-secret`
  and its ask. Looking for the values needs the terminal program, which is installed with the check (note 720).
- **Codex tabs:** the copies and `aw-secret`, where Codex's sandbox lets a command reach the socket; to be tried.
  Where it doesn't, `aw-secret` fails with its line and the agent says so. Codex's hooks cannot replace output (note
  720), so nothing is looked for there.
- **Claude Code's own Bash sandbox,** when a user turns it on, may refuse the socket the same way; to be tried.
- **Runs with nobody watching** (`claude -p`, SDK scripts): `aw-secret` asks in a window like any other command; with
  nobody to answer, it gives nothing after 90 s and stops the command.

<a id="decisions"></a>

## Decisions

Sean's:

- Accept the MCP server's weakness; don't make it worse with Agentic Works' copies (2026-12-13).
- Keep the copies and make them safer than the server (2026-12-13, taking my recommendation).
- The tabs keep the real text (2026-12-13).
- The design includes the handle (2026-12-13).
- Only a command whose own text names a handle may use its value; a script is given the value by the command, and
  cannot fetch it (2026-12-13, taking my recommendation).
- The sidebars' records are hidden too; their previews and tooltips show the placeholder, the tabs the real text
  (2026-12-13, taking my recommendation).

Mine, marked *(my call)* above:

- what is hidden beyond named matches, and what is not; the user's exceptions count; hiding whatever the switch says;
- what an agent is handed about an item is hidden too: a copy's file name, an Ask chat's first sentence;
- the placeholder, the handle derived from the value, and the header's four lines; no rule matches a placeholder;
- an item's copy goes with its last tab, `current.*` stays, earlier copies are cleared once;
- the records' short placeholder with no handle; a sidebar shows the hidden form, wherever its row came from; the
  records rewritten once, and the saved chat list dropped once;
- the command checked is the shell the agent's own process started, not the nearest one; with no agent's command,
  `aw-secret` refuses;
- the ask as a modal in the holding window, after Claude Code's own prompt; one ask per command; 90 s; a late answer
  gives nothing; `aw-secret` stops the agent's command when it gives no value;
- looking for the values while a window holds them, every check asking every window; an output the user allowed
  after an ask stays unchecked, as note 720 has it.

The builder's, each settled while planning ([below](#planning)):

- how the copy writers and the records reach the rules: the parts do not require each other's modules today (a
  shared module, or a command the Agents part offers);
- how a part decides from a record's text in memory while keeping and showing the hidden form; and any other place a
  part keeps text people wrote;
- the sockets' protocol, and how a window knows which copies other windows show;
- how `aw-secret` finds the agent's command (the shell the agent's own process started) on Linux, macOS and Windows,
  and how it stops it;
- the modal's and the lines' wording, and how a long command is shown whole;
- where the shim and the handles' key live in global storage.

Those made while building, each *(my call)*, are in [Settled while building](#building).

<a id="planning"></a>

## Settled while planning

Settled on 2026-12-13 while writing the build plan, each *(my call)*. The plan was deleted when the build was done, so
its rulings are kept here; one that building changed says so.

- **Hiding is each part's own.** The Teams, Email, Jira, Repos and Pull requests parts each hold byte-for-byte copies
  of the Agents part's `secretCheck.js` and of a new `secretHide.js`, pinned by a root test, as `frontTime.js` is. The
  Agents part offers the rest as one service, `secretValues`: the `aw-secret` shim's path, the handle function, the
  user's exceptions, and holding the values in memory. With the Agents part off, copies and records are still hidden,
  with the short placeholder; nothing is held, and a copy's notice is its first and last lines.
- **A handle only where `aw-secret` can run:** a copy uses the handle form when the shim exists. On Windows, or with
  the Agents part off, it uses `[secret hidden: <rule>]`.
- **The handles' key** is `~/.local/share/agentic-works/secret-windows/handles.key` (32 random bytes, 0600, in a 0700
  folder), beside the sockets rather than in global storage, so every window and every install the user runs gives a
  value the same handle. It stays there when the sockets fall back to a temporary folder. A handle is the first 30 bits
  of the value's HMAC-SHA256 under the key, in base32.
- **A unit** is what one person wrote at once: a message's body, its subject, its quoted text; a ticket's summary,
  description, each field and each comment; a page's title, body and each comment; a PR's title, description and each
  comment or review; a commit's message. **A value hidden once is hidden wherever else it appears in the copy**, as a
  whole (no letter or digit right before or after it), so a quoted reply or a later message does not repeat it.
- **A copy's file name and an Ask chat's first sentence** use the short placeholder.
- **Which copies a window shows:** each window lists them in
  `~/.local/share/agentic-works/copies-open/<part>-<pid>.json`; a list whose process is gone is ignored and removed. A
  tab that closes deletes its copy when no live window's list holds it; a starting window deletes the copies no live
  window lists. The clearing done once is marked by a file, `.hidden-1`, in each copy folder and each records folder.
  The lists are kept by `copiesOpen.js`, edited in the Teams part and copied byte for byte into Email, Jira and Repos,
  pinned by a root test as `secretHide.js` is.
- **Looked for in output:** a held value of 8 or more characters with a letter and a digit, or of 12 or more
  characters, as a whole; at most 100 matches in one output. Shorter or plainer values (`secret1`, `password`) are
  still hidden in the copies, but not looked for: they would withhold every output that holds the word. A match the
  user's exceptions cover is dropped. A tab's note names it under Why? as "Value hidden in a copy".
- **The sockets** are
  `~/.local/share/agentic-works/secret-windows/window-<pid>.sock` (a temporary folder when that path would pass 100
  characters), one JSON line each way. A window answers `any`, `holds` (a handle), `look` (an output's
  strings: where held values are in them, with their handles, never the values) and `value`. `look` goes only to a
  window that answered `any` with yes; each waits 1.5 s. The `value` request names the agent's shell (its process id
  and start time), and the window reads that shell itself before it asks. The sockets trust the user's own programs,
  as the Repos part's do. Since 1.1.44 a window also answers `hide`: an MCP answer's texts, given back with their
  values hidden and held ([note 722](722-secrets.mcp-answers.md#window)).
- **The agent's command:** going up at most 32 parents, the first process whose parent is the agent's (`claude` or
  `codex`, or Node or Bun running Claude Code, the Agent SDK or Codex). Its text is the command Claude Code wraps in
  `eval '…'`, else the argument after `-c` or `-lc`, else its whole command line (on macOS, as `ps` gives it). It
  names a handle when it holds `aw-secret` as a word, and the handle not inside a longer run of handle characters.
- **Two more lines:** a command over 2,000 characters is refused without an ask, `aw-secret: the agent's command is
  too long to show (over 2,000 characters); use the value in a shorter command`; no argument,
  `aw-secret: usage: aw-secret <handle>`.
- **Stopping the command** is SIGTERM to the agent's shell, not to its process group, which may hold Claude Code.
  Changed while building: to the shell's process group when the shell leads one, a group that never holds Claude Code
  ([Settled while building](#building)).
- **The ask:** "Let an agent's command use a value kept from the agent?" ("2 values", and so on), one line per value
  (its rule, from whom, when, in which item, leaving out what an item lacks), then "The command:" and the command;
  the buttons Allow and Deny (since 2026-12-29 Deny is the first).
- **Windows:** no sockets, shim, `aw-secret` or looking for values, as for the Repos part's credential helper; the
  copies and records are hidden all the same.
- **The notice** puts the shim's path in single quotes (a `'` in it written `'\''`), so a path with a space works.
- **Repos pages** are Markdown: the notice is `> ` lines after the page's title.
- **The Teams chat list** is saved marked `hidden: 1`; a list saved without the mark is dropped once. A restored Teams
  tab's header may show the hidden form of a chat's name until the lists load (its title is `Teams`, since 1.1.40).
- **Other places a part keeps text people wrote,** looked for while planning: the Email part's pending replies, the
  user's own reply kept to compare with the mail sent. Left as they are; a follow-up.
- **The items skill** also says what to do when a copy is gone: read the item at once through a connected MCP server or
  `gh`. Until 2027-01-01 it had the agent say so and offer that, or ask the user to open the item again.
- **The windows' servers run whatever the check's switch says;** only looking for the values depends on it.
- **In the Agents part,** `agentCommand.js` finds the agent's shell and its command; `secretWindows.js` finds the
  sockets and asks the windows, and is copied beside the terminal program; `secretServer.js` keeps the key and the
  values held, runs the window's server, words the ask, writes the shim and makes the `secretValues` service that
  `extension.js` offers; `bin/aw-secret.js` is the command. The look is in `claudeAgent.js` for a tab, and in
  `secretHook.js` for the terminal program.
- **Tests build sample keys and whole placeholders from pieces,** joined as they run, so a source holds no whole key
  a scanner would stop and no whole placeholder the check would refuse to write.

<a id="building"></a>

## Settled while building

Settled on 2026-12-13 while building, each *(my call)*: first those made in the tasks, then those made in the review
of the whole branch and its one wave of fixes (`c1f6febc` to `d058f936`). What was found that this does not do is in
[Known limits](#limits).

- **The agent's command.** Claude Code's `eval '…'` wrapper is taken off only when the agent is Claude Code; a Codex
  command is shown whole. An `aw-secret` whose own parent is the agent, with no shell between (as in an exec'd
  `bash -lc 'aw-secret <h> > f'`), is refused as "not run by an agent's command": its command text is gone. On macOS
  an agent is known by its executable's name and the first word of its command line *(my call)*.
- **Every end but a value stops the command,** the usage line included, as for a mistyped handle in
  `"$(aw-secret …)"` *(my call)*.
- **One ask, several requests.** Requests from the same command while its ask is open share it. The ask's 90 s start
  when it is shown; it ends when its time is up, or when the last request waiting on it has gone. A request that went
  gets nothing; those still waiting get the answer *(my call)*.
- **A no stands for the values it named.** Later requests from the same shell for those values get no without
  another ask (`aw-secret` stops that shell anyway); a value that ask did not name is asked about. A second ask for
  the same command names only the values the first did not *(my call)*.
- **Which window answers.** All windows are asked at once whether they hold the handle, and the first in the sockets'
  order that does is asked for the value. A reply `aw-secret` does not know (from a window on an older version) gives
  the "no window holds" line, and so does a window that goes away before it answers *(my call)*.
- **Where the servers run.** A window runs its server, loads the key and writes the shim only where the Agents part
  runs inside Agentic Works, whose parts can reach its service; Perch on its own does none of it, having no parts that
  hide. A server that cannot start is traced; that window's copies still show handles, which `aw-secret` then cannot
  get from it *(my call)*.
- **A shell that has gone:** its open ask and its allowed values are dropped at the next request for a value
  *(my call)*.
- **Old records, cleared once:** a Teams Needs-you record is rebuilt from its hidden tooltip text (1,000 characters),
  so a key the old 80-character line had cut is found whole there *(my call)*.
- **Not hidden in Teams:** a copy's `# members:` line, and the names on the sidebar's live rows (people's names, in
  the user's own view). The saved chat list's topic and last message are hidden *(my call)*.
- **Jira's once-clear** deletes the copies only (tickets and pages): not which tickets the user has seen, nor the view
  cache, which keeps no descriptions or comments and refills as tickets load *(my call)*.
- **The copies-open lists** are one per part and window: `teams`, `email`, `jira` (tickets and pages in one list)
  and `repos`. A once-clear that fails is traced and tried again at the next start *(my call)*.
- **A value first seen in a header** (a chat's name, a subject) is held with no sender or time; its ask names its
  rule and the item *(my call)*.
- **A Repos panel holds every page it wrote until it closes,** also after it moves to another view: the page's file
  stays on disk until then, as before *(my call)*.

In the review of the whole branch, and its fixes:

- **Claude Code's wrapper is read with or without its ` < /dev/null`,** which it leaves off when the command has its
  own `<` or a heredoc *(my call)*.
- **The sockets live only in a folder that is the user's alone:** not a link, owned by the user, closed to others. A
  folder that fails the check gets no server (traced), and the clients find no windows there. The temporary folder
  used when the home's path is too long is held to the same check *(my call)*.
- **A PR or commit page's bodies are hidden as the page reads them,** with the tags set aside and the entities
  decoded, and the values are held decoded. Where the rules find a value in a body, it is hidden there even when an
  inline tag (b, code, span) splits it, and the tags are kept *(my call)*.
- **Teams' saved chat list keeps the last message as text,** as its row reads it, hidden over that text, so a value
  in a code span is hidden too *(my call)*.
- **The ask shows as escapes what could hide the command:** control characters (not line ends or tabs), invisible
  format characters, and line and paragraph separators, in the command and in the values' lines; and it shows a run
  of blank lines in the command as one *(my call)*.
- **`aw-secret` stops the command's whole process group when its shell leads one,** as Claude Code's shells do;
  otherwise the shell alone. Before signalling, it reads the shell again, and signals nothing if the shell's start
  has changed. This replaces the plan's SIGTERM to the shell alone (*Stopping the command*, above) *(my call)*.
- **A tab whose look for held values fails to load** says so when its agent starts, and checks by its rules alone
  *(my call)*.
- **With no global storage** (never the case in a running editor), a window holds nothing and writes no shim
  *(my call)*.

<a id="memory"></a>

## How much a window holds

Sean asked on 2026-12-17, "let's discuss on secrets in memory. do we do upper cap?", then "how many pile up, oom, as
we now would support always-on", and said "yes" to the three bounds below and to building them *(Sean, 2026-12-17,
taking my recommendation)*. Built on works4's branch `held-values-bounded`, from local main at `f560b0b4`, merged
locally into main in `816f720b` and included in 1.1.46. A mutation check at the merge found three of its rules
untested (a key held again counting its characters once, a key let go no longer looked for, and a long value in an
MCP answer taking none of a key's 1,000 places); their tests were added on main the same day.

What was found, in the code and in a measured run:

- **One bound only:** the newest 1,000 values per holder, in an MCP answer's hide
  ([note 722](722-secrets.mcp-answers.md), [note 723](723-secrets.one-way-to-hide.md)). Nothing bounded a
  window as a whole: each tab, filter and terminal held its own 1,000, a copy held what its item had until its tab
  closed, and nothing went with time.
- **A held value kept its whole answer.** V8 keeps a string cut from a longer one as a pointer into that one, so a key
  found in an answer of 2,000,000 characters kept all of them in memory. With the real hiding and holding, 50 answers
  of about 2 MB, each with one key, left 101 MB of heap after full collections; holding nothing left 6 MB. A window
  left open all day grew with every answer that had a secret, up to 1,000 answers per tab, filter and terminal.

What a window keeps now (`createHeldValues` in `secretServer.js`; a part's `holderFor`, in `secretHide.js`):

- **Each string a copy of its own:** a value, and its handle, its rule and where it was. The same 50 answers leave
  5.8 MB. The copy keeps every code unit as it is, a lone surrogate too *(my call: through UTF-16 and back)*, and a
  value its key held already keeps the copy it has *(my call)*.
- **At most 10,000 values, of 1 MiB in all,** under all the keys: tabs, filters, terminals and copies together. Past
  either, the oldest go first, whatever their key. A value's age is when its key first held it; held again under that
  key, as a tab's values are at each hide and a copy's at each refresh, it keeps that age *(my call: a busy tab holds
  its 1,000 again at every answer, and would otherwise never age)*. The 1 MiB is 524,288 characters, two bytes each
  at most, of the values alone: the look's search is built from them, and a value's handle, its rule and where it was
  are short. The budget first built was 16 MB, counting those too; at that many characters the search took 11 s and
  145 MB to build, far past the 1.5 s the look gives a window, where at 1 MiB it takes 0.35 s and 11 MB *(Sean,
  2026-12-17, "1 MiB of values", taking my recommendation)*. A value that goes is no longer given or looked for:
  `aw-secret` says no window holds it, and reading its item again holds it again. Within this, the newest 1,000 per
  tab, filter or terminal still holds.
- **No value over 4,096 characters held,** by the window or by a part. A longer find is hidden all the same, wherever
  it stands whole, with the short placeholder, `[secret hidden: <rule>]`, since no handle could fetch it. The answer
  still gets the notice, and a tab's note still names the value among those hidden *(my call)*. Keys and tokens fit;
  what it keeps out is a run of base64 data, such as an attachment's bytes, and a private key's block over 4,096
  characters, such as an RSA key of 8,192 bits.

The cost: a tab's hide holds its 1,000 values again, which took 0.09 ms and takes about 0.75 ms now; a window at its
10,000 drops its oldest in under 1 ms (measured on Node 23). Each value held takes some 300 bytes beyond its
characters, so 3 MB more at 10,000; the look's search takes about 11 MB more at the budget, and is built again at the
first look after a change.

The tests: `parts/agents/test/secretServer.test.js` holds values, and where they were, cut from texts of 2,000,000
characters, in a child Node run with `--expose-gc` whose heap must grow by less than 8 MB (38 MB before); the budget,
made small and as it is; and 4,096 and 4,097 characters, through the socket's hide and a tab's.
`test/secretHide.test.js` hides a long find with no handle in an answer, a copy and HTML, and has a part keep and send
none.

<a id="limits"></a>

## Known limits

Expected from the design:

- **Best effort.** A secret the rules don't see is in the copy as written.
- **The MCP path stayed raw** when this was built: an agent that read through the server got everything as sent, and
  [Looking for the values](#exact) withheld a hidden value there only while the check was on and Claude Code could
  replace output. Since then, a filter in front of a flagged server hides its answers whatever the check's switch says
  ([note 722](722-secrets.mcp-answers.md)), and with the check on, an MCP answer is hidden that way, each value
  with a handle ([note 723](723-secrets.one-way-to-hide.md)). With the check off, the default since 1.1.52, a server
  without the filter still answers the agent as sent.
- **The model decides where a value goes.** A message in some chat could talk the agent into a command that sends
  the value somewhere. The ask, which shows the command, is the guard; an agent's own command cannot skip it.
- **The value is visible while the command runs:** in the command's argv (the process list), in its shell's
  variables, and in what the command writes (`~/.aws/credentials`, which is the point).
- **A failed command's output is kept from the model only in a tab,** which stops the turn. A terminal checks it for
  the values too, but PostToolUseFailure cannot replace output: the user and the agent are told what was seen.
- **With the check off, nothing refuses writing a placeholder back** over a real value; the copy's header asks the
  agent to use the handle instead. Off is the default since 1.1.52. Only a filtered MCP server is guarded whatever the
  switch says: a change that holds a placeholder isn't sent on to it, since 1.1.44
  ([note 722](722-secrets.mcp-answers.md#requests)).
- **An allowed read is not checked**, as note 720 has it: a file the user lets the agent read holds what it holds.
- **A closed tab ends its handles.** The user opens the item again to use one.
- **A short or plain hidden value is not looked for** in later output ([Settled while planning](#planning)).
- **No `aw-secret` on Windows:** the copies are hidden there, but a hidden value cannot be used.
- **A window still on the version before** writes copies and records as before until it reloads.
- **Asks can be pestered.** A command an agent runs can ask for a value it names; the user gets an ask, and the
  command gets nothing without an Allow.

Found while building:

- **Agents are known by name.** A process called `claude` or `codex`, or Node or Bun running Claude Code, the Agent
  SDK or Codex, is taken for an agent. The ask guards against an agent's commands, not against a program the user let
  run that names itself so.
- **The windows answer any of the user's programs, and the handles' key is open to them,** as the Repos part's
  sockets are. A command written to do so can test guesses against what a window holds: a request may carry some 33
  million characters to look in, and a handle can be worked out with the key. A weak value, a word and a few digits,
  can be found that way; a random key cannot. The guard is against an agent's mistakes, not against an agent turned
  against the user, who can already reach the raw item through the MCP server.
- **An ask queued behind another modal** uses up its 90 s while it waits; its late answer allows nothing. Each window
  has its own queue, and the dialog of an ask that was answered in another window is such a modal.
- **Its first second counts from the ask, not from when it is seen,** so one that waited behind another modal has had it
  by then: an Allow there counts at once, whatever pressed it.
- **macOS is untested in a live run:** the process walk (`ps`) and the names it reads are covered by tests only.
- **A cut the part did not make.** An email record's preview is the one Microsoft Graph sends (`bodyPreview`, cut by
  Graph), so a key at its edge comes cut and may not be found. A key cut at an old record's own edge (a Teams
  tooltip's 1,000 characters, a Jira record's 200) stays cut too.
- **Other places a part keeps text people wrote** are left as they are, a follow-up: the Email part's pending
  replies ([Settled while planning](#planning)); Jira's view cache, which keeps ticket summaries as written; and
  Teams' saved tabs, which keep the chats' and channels' names in the workspace's state. Jira's saved tabs, once in
  this list for their titles, keep only a ticket's key or a page's id since 1.1.42.
- **A shim that cannot start its program stops nothing.** The shim runs `aw-secret` on the executable of the VS Code
  that wrote it, as Node. When that executable has moved, as a snap refresh does, or its version folder is gone, sh
  or node prints its own error, and only the `|| exit 1` that the copy's notice asks for ends the command.
- **An uninstall leaves the handles' key and the lists of open copies** (found while closing the build). It removes
  the secret check, the skills and the copies of the item in front (`src/uninstall.js`), and since 1.1.47 the lists of
  what needs the user ([note 630](630-needs-you.ready-ahead.md)), but not `handles.key` in the sockets' folder,
  `~/.local/share/agentic-works/secret-windows/`, nor the lists in `~/.local/share/agentic-works/copies-open/`.

Found in the review of the whole branch:

- **A program can claim an agent's shell.** `aw-secret`'s request names the shell it runs in by its process id and
  start time, and the window checks that shell's command. The window cannot see which program sent the request: a
  socket gives Node no peer credentials.
  - A program of the user's can read another agent command's process id and start from `/proc`. With them, it can
    join that command's ask and get the value when the user allows it; after an Allow, it can get the value with no
    ask while that command runs.
  - Since 2026-12-29 such a program can say that Allow itself, by speaking to the windows as another window does
    ([note 225](225-tab.other-windows.md#who)). With `agents.otherWindows.enabled` off it can't.
  - Unlike guessing, this works for strong values too. It needs a program written to do it, as guessing does.
  - The look still withholds the value if it comes back unchanged.
  - So two lines of [What never happens](#handle) hold against an agent's own commands, not against such a program.
- **PR and commit pages.** A value written across a line-ending tag (p, br, li) is two pieces, and neither may be
  found. Elsewhere in the page, a held value is found only as one unbroken run of text: another place where a tag
  splits it stays as written.
- **Passwords in a link's address** are held as the page writes the address after URL normalization: `&` stays, but
  `"`, `<`, `>`, a space and the like are percent-encoded, so the value is held and hidden in that form, not as typed.
- **The last pass** rewrites a held value wherever it stands as a word, so a value that is also a tag or attribute
  name in a PR body is rewritten inside the tags too.
- **The ask** shows look-alike or blank letters (U+3164 and the like) as they are, and one very long line as it is.
- **Stopping a pipeline.** A shell that does not lead its own process group (another agent's, or one in a shared
  group) is stopped alone, so the rest of its pipeline may go on; `|| exit 1` is then the guard.
- **A tab whose look failed to load** finds no held values in its outputs until the window reloads. It says so.

From bounding what a window holds ([How much a window holds](#memory), 2026-12-17):

- **A window past 10,000 values or 1 MiB of them lets its oldest go,** a copy's too while its tab is open: their
  handles then get "no window holds" until the item is read again.
- **A value over 4,096 characters can't be used through `aw-secret`,** a long private key's block among them. It is
  hidden all the same.
- **The 1 MiB counts the values' characters only.** Their handles, rules and where they were, and the objects around
  them, some 300 bytes a value, come on top: 3 MB at 10,000. So does the look's search, about 11 MB at the budget.
- **The look's search is built again** at the first look after a value is held or let go: about 0.35 s at the
  budget, within the look's 1.5 s, and more on a slow machine.
