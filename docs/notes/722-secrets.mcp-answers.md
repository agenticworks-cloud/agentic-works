# 722 — Secrets in an MCP server's answers: hidden by a filter in front of it

Back to [700](700-permissions-and-secrets.md).

A design, 2026-12-14, from a conversation with Sean on works4. A fresh reviewer read it as a builder would, Sean
answered the two questions that left, and he approved it the same day ("go ahead"). Built on works4, on the branch
mcp-filter, on 2026-12-14 and 2026-12-15, from local main at `12137309`: the plan in `02b11d0e`, the code and its
tests from `50b7458c` to `4be8fe92`, then the docs, then the final review's fixes from `803dde50` to `2ea05899` and
their docs. It was run subagent-driven: a fresh implementer and a reviewer for each task. Merged locally into main in
`88c1c754` and included in 1.1.44. The check's proof was tied to the Claude Code process afterwards, on the branch
filter-proof-process: Ruling 41's fix, approved by Sean on 2026-12-15. Merged locally into main in `fd6e6fff` and
included in 1.1.44. What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to
check; what was left to whoever built it is marked *(builder's call)*. Where the build changed the design, the text
says what was built, marked *(build ruling)*. The Agents part's README says what was built, after the copies, under
[The composer](../../parts/agents/README.md#the-composer); the files are in [What was built](#built).

**Built.** The plan was `docs/superpowers/plans/2026-12-14-secrets-in-mcp-answers.md`; the last commit that has it is
`02004c23` (`git show 02004c23:docs/superpowers/plans/2026-12-14-secrets-in-mcp-answers.md`). There is no PR: merges
into main are local, made by Sean, and mcp-filter was merged into main in `88c1c754` and included in 1.1.44.

An agent that reads a chat, an email or a file through the Microsoft 365 MCP server gets the text as it was sent:
[note 721](721-secrets.copies.md) hid secrets in Agentic Works' own copies and left that path as it was. This note
puts a small MCP server of Agentic Works', the filter, in front of that server, under its name. The filter starts the
real server, passes every request to it as it is, and hides what note 721's rules find in each answer before the
agent's client reads it. A hidden value gets a handle, held by a VS Code window, so an agent can still use it in a
command through `aw-secret` once the user allows that command. It works whatever the secret check's switch says, and
in any client that starts the server: a Claude tab, Claude Code in a terminal at any version, Codex when given it.

| Section | What it covers |
|---|---|
| [Why](#why) | What was found, and what Sean asked for |
| [Goals](#goals) | Goals, non-goals, and what would make it a failure |
| [In front of the server](#front) | The filter, how it is put in front, an answer it can't check |
| [What an answer hides](#hides) | Which parts of an answer, the rules, ids, the placeholder, the notice |
| [What a request may not carry](#requests) | A placeholder written back |
| [The window's part](#window) | The `hide` request, the proof, how long values are held, which window, no window |
| [Using a hidden value](#handle) | `aw-secret`, as note 721 has it |
| [Flows](#flows) | Reading through the filter, an answer it can't check, a placeholder refused |
| [Where it runs](#where) | Claude tabs, terminals, Codex, runs with nobody watching |
| [Decisions](#decisions) | Sean's, mine and the builder's |
| [What was built](#built) | The files, by what they do, and the tests |
| [Known limits](#limits) | What this does not do |

<a id="why"></a>

## Why

Note 721 accepted the MCP server's weakness *(Sean, 2026-12-13)*: its answers come as sent, and only note 720's output
check, while it is on and Claude Code can replace output, withholds a value there. On 2026-12-14 Sean asked whether an
agent reading a 1:1 chat through the server still gets the secrets in it. It does: where that chat was read, the
check was off, so nothing stood between the server's answer and the model. The end-to-end test of note 721
(`test/secretsEndToEnd.test.js`) had asserted as much, as if it were meant; its legs with the check off now assert the
value kept from the agent, and are marked as known gaps (`todo`).

A switch that is off protects nothing, and the copies can't help an agent that doesn't read them. Sean asked for an
MCP server in front of the Microsoft 365 one that hides by default *(Sean, 2026-12-14: "is it possible to build
another mcp server that wraps the ms365 mcp server and does the secret splitting out into files by default?")*, and
said yes to writing up my sketch of it, which this note follows: the same name and tools, each value held by a window
with a handle, as the copies' are, and on whatever the switch says. "Splitting out", read as the copies do it: the
value leaves the text, and the window keeps it in memory, not a file, since note 721 never writes a value to disk *(my
call)*.

<a id="goals"></a>

## Goals

- **An agent reading through the filter is sent no value the rules find,** whatever the secret check's switch says
  *(Sean: by default)*. It gets note 721's placeholder.
- **The value never reaches the agent's client:** not the model, not the session's history file, not a hook. The
  filter hides it before the client reads the answer.
- **An agent can still do the work with a hidden value,** by its handle, as with a copy's: the user approves the
  command, and the value goes only into that command.
- **The server works as before:** the same name, tools, arguments and answers, but for what is hidden. The ids, links
  and paths an agent passes back in its next call stay as they are.
- **The Microsoft 365 server first,** and nothing in the filter only for it: the same filter can stand in front of any
  MCP server started as a command (stdio), a Jira one say *(Sean, 2026-12-14: yes to "I'd start with `ms365` only,
  but build it so the same wrapper can go in front of other servers")*.

Not goals:

- **Catching every secret.** The rules are note 721's, with its limits: a random-looking secret is hidden only beside
  a named find in the same answer, or after a secret word on its line; "the password is hunter2" gets through.
- **What the server writes to disk.** A tool that saves a file and answers its path (a download, an attachment, an
  image) is past the filter: the file holds what it holds ([Known limits](#limits)).
- **What goes out through the server.** A send carrying a secret is note 720's Sends, with the check on.
- **Servers reached over the network** (an `http` or `sse` entry): the filter starts a command; it doesn't relay a
  connection.
- **Changing the server.** The filter is outside it; whoever owns the server can do better inside it.

It is a failure, even if it works, when:

- an answer reaches the agent unchecked: the window slow to answer, the hiding failed, a part of an answer the filter
  passed as it was;
- the filter breaks the server: a tool gone, an id hidden so the next call can't be made, a call never answered, the
  server's environment or arguments lost on the way in;
- a value reaches a command without an Allow, or reaches the model on the handle's path (note 721's failures stand).

<a id="front"></a>

## In front of the server

**The filter** is `aw-mcp-filter --name <name> -- <command> [<args>…]`: an MCP server over stdio that starts
`<command>` as its child, with the filter's own environment and working folder, and relays MCP's messages between the
client and the child, one JSON line at a time, both ways *(my call: it changes only answers, so it needs no MCP
library, only to tell which request an answer is for, by its id)*. `<name>` is the server's name in the client's
config, for the ask. The filter answers `initialize` and `tools/list` as the server does, so the tools keep their names
(`mcp__ms365__list-chat-messages`), and the permission rules and skills that name them still apply.

- It runs from a shim the Agents part writes into the extension's global storage, beside `aw-secret`'s, at each start
  of a window: VS Code's own Node running `bin/aw-mcp-filter.js` *(my call, as note 721's shim)*.
- The server's stderr goes to the filter's stderr. When the server exits, the filter exits with its code; when the
  client closes the filter's stdin, the filter closes the server's and exits when it does. Nothing is left running
  *(builder's call how)*.
- **An answer the filter can't check is not passed on** *(my call)*. When its own hiding fails (an error in it, or
  texts given back that aren't one string for each text sent *(build ruling)*), or the answer, written anew, can't be
  made into JSON (one nested too deep) *(build ruling)*, the client gets an error result for that call, saying the
  answer was withheld because it couldn't be checked for secrets. A window that doesn't answer, or answers wrongly,
  is not such a failure: the filter hides by itself ([The window's part](#window)). A line from the server that isn't
  JSON is not passed on either; it goes to stderr. Nor is one that is JSON but no request, notification or answer: it
  is dropped, and a line on stderr says so *(build ruling)*.
- **A message the filter can't check at all** (one nested so deep that its checks fail, a client's call say, or a
  server's batch that has to be written anew) is dropped: nothing of it is sent, a line on stderr says so, and the
  filter goes on *(build ruling: one such line would otherwise end the filter, even while an earlier answer is being
  hidden)*. A call dropped so gets no answer; the client's own timeout ends it.
- A call the client cancels, or one still waiting when the server exits, goes as MCP has it: the filter passes the
  cancel on, and an answer that still comes is hidden before it's passed *(builder's call how)*.
- The Agents part's list of MCP servers shows a filtered server by its own command, marked as filtered *(my call)*.

**How it is put in front.** The server's entry in Claude Code's config (`~/.claude.json`, at user scope) becomes the
filter's, with the server's own command and arguments after `--` and its environment kept as it was:

```
"ms365": { "type": "stdio", "command": "<global storage>/aw-mcp-filter",
           "args": ["--name", "ms365", "--", "<the server's command>", "<its args>…"], "env": { …as it was… } }
```

Who writes it is fixed by what writes the entry today. The company file lists the Microsoft 365 server, beside its
Jira one, as a server Agentic Works registers: its `register` is the entry, and Connect your tools writes it
(`src/tools.js`, through `src/claudeMcp.js`), finds a different entry of that name a conflict, and writes its own over
it on the row's Replace. The company's installer writes the same entry, only when the name is missing. So a second
writer would fight Connect your tools, and a default naming the server can't ship in Agentic Works, which keeps the
company's tool names out of what it ships (the Teams part's manifest test).

**A flag on a server in the company file puts the filter in front of it** *(Sean, 2026-12-14, taking my
recommendation)*: `"secretFilter": true`, allowed only on a server started as a command *(my call: the name, in the
build plan)*. For a flagged server, Connect your tools writes the filtered entry and counts it as its own: a filter
entry counts as the entry it wraps, whatever its shim's path *(build ruling: each VS Code kind has a shim of its own,
and all of them share `~/.claude.json`)*. An entry of the server's own that it wrote, with the token saved now, moves
to the filtered one at each window start, by a pass over the company file's servers that runs, fetches and starts
nothing, and when its row's check passes; it moves back the same way when the flag is dropped *(build ruling: a flag
turned on would otherwise wait for someone to open Connect your tools)*. Replace writes the filtered one too. Agentic
Works' uninstall puts the server's own entry back. The company file then flags the Microsoft 365 server: that change
is the company's, in its own repo. Someone with no company file puts the filter in front by hand, with a command the
Agents part's README gives *(my call)*, under [The composer](../../parts/agents/README.md#the-composer).

<a id="hides"></a>

## What an answer hides

**Which parts** *(my call)*:

- the answer to `tools/call`: each `text` block of its content, the text of each embedded `resource`, and each string
  in its `structuredContent`; an `image`, `audio` or a resource's `blob` passes as it is;
- the answer to `resources/read` (each content's `text`) and to `prompts/get` (each message's text);
- an error's `message`, in any answer.

Built, it reads more *(build ruling: that list let through a link's name, an error's `data`, and the answer to a
method it doesn't name)*: every string of an answer's result, but a binary payload (a `blob`, or the `data` of an
`image` or `audio` block), and every string of an error, its `data` too. A result that is a string is one text. An
answer to a method whose answers pass as they are (`initialize`, `ping`, `tools/list`, `prompts/list`,
`completion/complete`, `logging/setLevel`, `resources/subscribe` and `resources/unsubscribe`) has only its error read.
`resources/list` and `resources/templates/list` are read in full: Claude Code hands the model each resource listed,
and a resource's name can be a mail's subject *(build ruling)*. The cost: more strings in the unit, so a
random-looking one in a link's name, beside a named find, is hidden.

**Member names** are read too *(build ruling: a value in a key's name reached the agent)*, by the filter itself with
the rules alone, before any window is asked. A name can't be hidden in place, so an answer in which one holds a named
find is withheld, as one the filter can't check ([In front of the server](#front)). A name that is only
random-looking passes, as an id does.

Whatever the server sends that carries a result or an error is an answer, a method beside them or not
*(build ruling)*. It reaches the client with only the members JSON-RPC gives an answer (`jsonrpc`, `id`, `result`,
`error`): one with any other member, or another `jsonrpc`, is written anew with those alone *(build ruling: a value in
an extra member, a top-level `_meta` say, would otherwise pass)*. Everything else passes as it is: the results of the
methods above, notifications both ways, the client's requests but one ([What a request may not carry](#requests)),
and the server's own requests to the client (sampling, elicitation; [Known limits](#limits)).

**The rules are note 721's,** as the copies use them ([What a copy hides](721-secrets.copies.md#hides)): a named
rule's find is hidden; a random-looking string is hidden when the same unit holds a named find, or when a secret word
stands before it on its line; the user's exceptions count. No rule matches a placeholder, so an answer that holds one
(a copy's text, read back) keeps it as it is.

**The unit is the whole answer,** all its texts together *(my call)*. The server lists a chat's messages, an email
list or search hits in one answer, and a key's id and its secret are often sent as two messages: with the answer as
the unit, the id's named find hides the secret too. The cost: one key in a long list hides every other random-looking
string in that list, each with a handle of its own.

**Ids stay** *(my call)*. The server's answers carry Microsoft Graph's ids (an email's, a file's, a drive's: long and
random-looking), and the agent passes them back to read that email or file. A random-looking find is kept when it is
the value of an id field: a field named `id`, or a name ending in `Id`, `_id` or `ID`, then `:` or `=`, as in
`| id: AAMk…`, `"driveId": "b!…"` or `item_id=…`. The rule reads `item_id=…` as one find, as `=` and `_` are
among its characters, so a find that starts with an id field's name and `=` is kept whole *(build ruling)*. Not when the
field's name holds a secret word (`key_id`, `secret_id`) or, since [note 723](723-secrets.one-way-to-hide.md),
`session`, `sessid` or `cookie`, and never for a named find: an AWS key id after `id:` is hidden. Links, paths, UUIDs
and hashes are kept already, by the rule itself. Ids in the shapes Graph gives (a message's, an event's, an
attachment's, a file's, a drive's) are all random-looking to the rule, so this matters for most calls that follow a
list.

The output check, when on, hides random-looking strings in a tool's output wherever they stand, ids too, without a
handle: with it on today, an agent can't open an email it has just listed. With the filter in front, it would hide
again the ids the filter keeps. So **the check leaves a filtered server's answers to the filter**, which has hidden
them already, with handles, and stays as it is for everything else *(Sean, 2026-12-14, taking my recommendation)*.
How it knows a server is filtered, in a tab and in the terminal program, was left to the builder. Built, it is proven
at run time: a window holds that server's filter, running, for the agent's session and started by the agent's own
Claude Code, and the config files don't name the server unfiltered *(build ruling; the agent's own Claude Code since
Ruling 41's fix)* ([Settled for the build](#settled)).

*Gone with [note 723](723-secrets.one-way-to-hide.md) (2026-12-15), with the proof: with the check on, an MCP
server's answer is hidden as the filter hides one, ids kept, so an answer the filter hid passes the check unchanged,
and nothing is left to the filter.*

**The placeholder** is note 721's: `[secret hidden: <rule>, handle <h>]`, or `[secret hidden: <rule>]` when no window
holds the value ([The window's part](#window)). Every other whole occurrence of a hidden value in the answer is hidden
too, as in a copy, and so is a value the window holds already (from a copy, or an earlier answer), wherever it stands
in the answer *(my call: note 721's look, which runs on tool output only while the check is on, here run on every
answer)*. A find whose value the window holds already takes that value's handle, with the find's own rule
*(build ruling)*.

**The notice:** an answer that hid something gets one more `text` block, first, telling the agent what the
placeholders are, how to fetch a value in its own command by `aw-secret`'s full path, and not to read the item again
through another tool to see a value: the copies' notice, worded for an answer *(my call; wording the builder's)*. With
no handles, it says the values can't be used, and why.

<a id="requests"></a>

## What a request may not carry

Requests pass as they are, but one: **a call that would write a placeholder is refused**, whatever the check's switch
says *(my call: as note 720's check refuses it while on, with its words)*. The filter answers it with an error result
and doesn't send it to the server: the placeholder stands for a value kept from the agent, and written back it would
land in a real email, chat or invite in place of that value. Such a call with no id, or a null one, has nothing to
answer: it is dropped, never sent, and a line on stderr says so *(build ruling)*. Which calls write, and which of
their fields, is note 720's (`placeholderRefusal` in `toolSecrets.js`, which `askFor` uses too). A meeting's join link
counts: its `pwd=` is a secret assignment to the rules, so an agent that moves a meeting changes only its times, which
the server's tool takes alone.

The filter never puts a held value back into a request: a value goes out only into a command the user allowed
(note 721).

<a id="window"></a>

## The window's part

**A new request on the window's socket, `hide`** *(my call)*. The filter sends the answer's texts, itself as the
holder (its process id and start time), and where they came from (the server's and the tool's names). The window hides
them with the rules, the user's exceptions and its handles, looks for the values it holds already, holds what it hid
under that holder, and sends back the texts hidden and the notice. So one place applies the rules, the exceptions and
the handles, for the copies and the answers alike; the filter sends text, gets text back, and has no key. It is the
only request that adds values to a window; `any`, `holds`, `look` and `value` stay as they are.

*Gone with [note 723](723-secrets.one-way-to-hide.md) (2026-12-15), with the proof: the four members the next two
paragraphs add to a `hide` (`name`, `session`, `parent`, `tab`) and the `filteredFor` request. A `hide` names the texts,
their fields, the holder, where they came from and, from a terminal's hook program, the look's finds; any other member
isn't read, and the window answers `filteredFor` `{}`, as any request it doesn't know. It holds under
`process:<pid>:<start>`, a terminal's Claude Code's as a filter's, and reads that process at the key's first `hide`
only, so a gone holder's values wait for the sweep (How long, below). The two paragraphs are kept as they were built.*

Built, a `hide` carries two members more *(build ruling)*: `name`, the server's name as the filter was given it
(`--name`), and `session`, the Claude Code session that started the filter (`CLAUDE_CODE_SESSION_ID`, which Claude
Code puts in each stdio server's environment; null when there is none). The window keeps both with the holder. A new
request, `filteredFor` (a server's name and a session), answers true only for a holder whose process runs now, that
hid under that name (made as Claude Code's tool prefix makes a name) and for that exact session: the check's proof
([Settled for the build](#settled)).

Then two more, for the proof to be the asking Claude Code's *(build ruling, approved by Sean: Ruling 41's fix)*:
`parent`, the Claude Code that started the filter, as the filter reads its own parent process (its process id, start
time and own parent's id; null when it can't be read), and `tab`, the id a Claude tab gives each Claude Code it starts
(`AW_SECRET_TAB`, 32 lowercase hex characters; null in a terminal). The window keeps each with the holder when it is
well formed, else null, and neither ever refuses the hide. A `filteredFor` request also names the Claude Code that
asks, in one of two forms, and is true only for a filter that Claude Code started. A terminal's hook program gives its
own parent's process id (`agent`): it must be the filter's parent, running now with the start the filter read. A tab
gives the id it gave its Claude Code and its window's process id (`tab`, `window`): the filter's hide must have given
that id, and the filter's parent must be a child of that window's process. A request in neither form or in both, or
in one that isn't well formed, is false, as is one about a filter whose hide gave no parent (or no id, for a tab). The
request was named `filtered` until this fix, and was renamed with it *(build ruling)*: a window or a hook program from
a build before the fix asks or answers nothing that counts. An older window answers `{}` to `filteredFor`, and a newer
window `{}` to `filtered`, which an older hook program asks. A tab gives an id, not its Claude Code's process id
*(build ruling)*: the SDK starts that process without saying which it is, and starting it the tab's own way would
change how every tab starts. A Claude Code started in the tab's own Bash tool inherits the id, but its parent is a
shell, not the window.

- **How long:** a window holds an answer's values while the filter that sent them runs, which is as long as the
  agent's session *(my call: as a copy's values live with its tab)*. Once that process is gone, the window drops them,
  and the filter's name, session, parent and tab's id with them. A request reads only the holder it names (a `hide`
  its own, a `filteredFor` request those it matches and, asked by a terminal, their parents), and every minute a sweep
  reads all the holders' starts at once, with one `ps` on macOS *(build ruling: reading every holder at each request
  ran three `ps` a holder on the extension host)*. *Since [note 723](723-secrets.one-way-to-hide.md), it keeps nothing
  of a filter but its values, reads the filter at its first `hide` only, and the sweep drops a gone one.* A later
  answer through the same filter adds to what it holds. A value read again in a new session gets the same handle, since
  a handle comes from the value.
- **Which window:** the one named by `AW_SECRET_WINDOW`, which each window puts in the environment of the agents its
  tabs start and of its terminals, when it answers; else the first window to answer, as when the one named has closed
  or reloaded under a terminal that kept running *(my call)*. That window shows the ask when an agent's command asks
  for one of those values.
- **A reply that isn't one** counts as no answer: an older window answers a request it doesn't know with `{}`, and
  the filter goes on to the next window *(my call: right after an update, a window not yet reloaded mustn't stop
  every answer)*.
- **No window, or none answers within 5 s:** the filter hides by itself, with the rules alone: no handles, nothing
  held, and the user's exceptions unknown, so it may hide more. The notice says so: with VS Code running, read the
  item again through the tool *(my call: never the answer unhidden)*. Only the filter's own hiding failing withholds
  the answer, as an error result ([In front of the server](#front)).
- **What the ask shows** of where a value was: the server's name, the tool's, and when the answer came *(my call;
  wording the builder's)*, as in `AWS access key, 10:42, in ms365's list-chat-messages`.
- **Bounds** on what one filter may hold, and on the size of a `hide` request, are the builder's; an answer over the
  bound is hidden by the filter itself, as with no window *(builder's call)*.

<a id="handle"></a>

## Using a hidden value

As [note 721](721-secrets.copies.md#handle) has it, unchanged: the command names `aw-secret` and the handle, the
window that holds it asks, and only Allow gives the value to that command. One line changes *(my call; wording the
builder's)*: `aw-secret: no open tab holds <h>; …` becomes `aw-secret: no window holds <h>; open the chat (or email,
ticket, page, PR) in VS Code, or read it again through the tool that showed it`. The items skill's section on
placeholders ([What the agent is told](721-secrets.copies.md#told)) gains a sentence for an answer's
*(builder's call)*.

<a id="flows"></a>

## Flows

**Reading a chat that holds a key,** through the filter (a tab or a terminal; the window is the one the agent runs
in):

```
 model        Claude Code           filter               Microsoft 365 server       window (socket)
   |               |                   |                           |                          |
   |               |-- starts it ----->|                           |                          |
   |               |                   |-- starts <command> ------>|                          |
   |               |-- initialize, tools/list, as they are ------->|                          |
   |               |<-- their answers, as they are ----------------|                          |
   |-- tool call ->|                   |                           |                          |
   |               |-- tools/call ---->|                           |                          |
   |               |                   |-- tools/call, as it is -->|                          |
   |               |                   |<-- the chat, as sent -----|                          |
   |               |                   |-- hide: texts, holder, where, name, session, ------->|
   |               |                   |   parent, tab                                        |
   |               |                   |   [the window hides: rules, exceptions, held values; holds what it hid]
   |               |                   |<-- the texts hidden, the notice ---------------------|
   |               |<-- answer: the notice, then "[secret hidden: AWS access key, handle k7q2xm]" …
   |               |   [the check, when on, asks the windows: one holds this filter, for this session and
   |               |    started by this Claude Code, so the answer is left to it]
   |<-- tool result|                   |                           |                          |
   [later, a command naming k7q2xm: aw-secret, the ask in this window, Allow; as in note 721]
   [the session ends: the filter exits, and the window drops its values within the minute]
```

*Since [note 723](723-secrets.one-way-to-hide.md), the `hide` carries no `name`, `session`, `parent` or `tab`, and
the check, when on, asks no window about the filter: it hides the answer as the filter did, which takes nothing from
it.*

**An answer it can't check** (the failure that matters most: an answer must never pass unhidden):

```
 model        Claude Code           filter               Microsoft 365 server       window (socket)
   |               |                   |<-- the chat, as sent -----|                          |
   |               |                   |-- hide --------------------------------------------->|
   |               |                   |   [no window, no reply within 5 s, or a reply that isn't one (an older
   |               |                   |    window's {}): the next window; with none left, the filter alone]
   |               |                   |-- hides by itself: the rules alone, no handles
   |               |<-- answer: the notice (no handles, and why), then "[secret hidden: AWS access key]"
   |               |                   |   [the filter's own hiding fails: an error in it]
   |               |<-- error result: withheld, it couldn't be checked for secrets
   |<-- tool result|                   |                           |                          |
```

**A call that would write a placeholder** (refused, whatever the check's switch says):

```
 model        Claude Code           filter               Microsoft 365 server       window (socket)
   |-- tool call ->|   [save-calendar-event, its body holding "[secret hidden: …]"]
   |               |-- tools/call ---->|                           |                          |
   |               |                   |   [it would write a placeholder: not sent to the server]
   |               |<-- error result --|                           |                          |
   |               |   [refused, in note 720's words: write around the placeholder]
   |<-- tool result|                   |                           |                          |
```

<a id="where"></a>

## Where it runs

- **Claude tabs, and Claude Code in a terminal at any version:** all of it, wherever Claude Code starts the server
  from the user's config. Unlike the output check, nothing depends on Claude Code being able to replace output.
- **Codex:** the same, when Codex is given the server through the filter. The Microsoft 365 server isn't set up for
  Codex today, and this doesn't add it there *(my call)*.
- **Runs with nobody watching** (`claude -p`, SDK scripts): answers are hidden the same; `aw-secret` asks in a window
  as for any command.
- **No window running:** hidden, without handles ([The window's part](#window)).
- **Linux and macOS.** Not on Windows, which has no windows' sockets and no `aw-secret` *(my call, as note 721)*.

<a id="decisions"></a>

## Decisions

Sean's:

- A filter in front of the Microsoft 365 MCP server that hides by default (2026-12-14).
- That server first, the filter built to stand in front of others (2026-12-14).
- My sketch, which he said yes to writing up: the same name and tools, values held by a window with handles, on
  whatever the switch says (2026-12-14).
- A flag on a server in the company file puts the filter in front of it; Connect your tools writes the filtered
  entry (2026-12-14, taking my recommendation, after the builder check: [In front of the server](#front)).
- With the check on, it leaves a filtered server's answers to the filter, so the ids the filter keeps stay kept
  (2026-12-14, taking my recommendation, after the builder check: [What an answer hides](#hides)). *Gone with
  [note 723](723-secrets.one-way-to-hide.md): the check hides an MCP answer as the filter does, ids kept, and
  leaves none to it.*

Mine, marked *(my call)* above:

- "splitting out" read as the copies do it: values in the window's memory, not in files;
- a relay of JSON lines with no MCP library, run from a shim in global storage, as `aw-secret`'s;
- an answer the filter's own hiding fails on is withheld as an error result; a line that isn't JSON is dropped;
- the parts of an answer hidden, and what passes as it is; the answer as the unit; ids kept, but never a named find,
  nor in a field whose name holds a secret word;
- the look for held values on every answer; the notice as a first text block;
- a call that would write a placeholder is refused, as note 720 does with the check on; no value is ever put back;
- the `hide` request, the window doing the hiding; values held while the filter runs; `AW_SECRET_WINDOW`, else the
  first window to answer; a reply that isn't one counts as none;
- with no window, the filter hides by itself, without handles; what the ask shows;
- `aw-secret`'s line for a handle no window holds; the explorer's mark; with no company file, the filter put in front
  by hand;
- not on Windows; Codex not set up.

Settled for the build ([below](#settled)):

- how the filter relays, keeps or doesn't keep the server's messages in order around an answer being hidden, and
  ends with the server; a JSON-RPC batch, if one comes; a cancelled call, or one waiting when the server exits;
- where the hiding code comes from in the Agents part (note 721's `secretHide.js` is the Teams part's, copied into
  the parts that write copies);
- bounds on what a filter holds and on a `hide` request;
- the company file's flag: its name, how Connect your tools makes the filtered entry and finds the shim, and how the
  uninstall puts the server's own back;
- how the check knows a server is filtered, in a tab and in the terminal program *(gone with
  [note 723](723-secrets.one-way-to-hide.md))*;
- the wording of the notice, the error result, the ask and `aw-secret`'s line; the items skill's sentence;
- the tests. At least: a stand-in server sending a key pair, through the filter, with a window and without one, and
  with a window that answers `{}`; an id field kept; an answer the hiding fails on, withheld; a call writing a
  placeholder, refused; and a leg of `test/secretsEndToEnd.test.js`'s third test through the filter with the check
  off, which passes with no `todo`.

<a id="settled"></a>

**Settled for the build** *(my calls, 2026-12-14, in the build plan)*. The plan was deleted at the end of the build
(**Built**, at the top), so its calls are kept here. Where the build changed one, the bullet says what was built,
marked *(build ruling)*:

- **The flag** is `secretFilter`; on a server not started as a command, the company file is invalid.
- **The shim** is `<global storage>/aw-mcp-filter`, written with `aw-secret`'s at each window start, and Connect your
  tools names that path. On Windows there is none, and the server's own entry is written. It names the path whether
  or not the file is there: a flagged server whose shim is missing fails to start, rather than run unfiltered
  *(build ruling)*. Its row then says why *(build ruling)*: "Signed in, but its secret filter needs the Agents part on:
  Claude Code can't start this server until then."
- **Connect your tools** counts an entry as one it wrote when it is the server's own entry with the token saved now,
  or, while a new token is saved, with the one before; a filter entry counts as the entry it wraps, whatever its
  shim's path *(build ruling)*. An entry exactly as it would write it now is left as it is; another of its own is
  written over, so a filter entry naming another VS Code kind's shim gets this window's. Taking the catalog out takes
  out its own entry, in either form. A flag dropped moves the entry back to the server's own.
- **At each window start,** once the parts have started, Connect your tools moves each entry of its own to the form
  due now: the filter's for a flagged server, the server's own otherwise *(build ruling)*. It runs, fetches and starts
  nothing, and adds no entry; a skill catalog turned off is left to its switch, and an error is logged. It knows only
  the token saved now: the one before is known only while a new one is saved, and keeping old tokens on disk would
  keep a secret longer *(build ruling)*.
- **The uninstall** unwraps every filter entry in `<home>/.claude.json`, which Connect your tools writes, and in
  `$CLAUDE_CONFIG_DIR/.claude.json` too when that is set and is another file *(build ruling: Connect your tools writes
  the home's whatever `CLAUDE_CONFIG_DIR` says)*, at user scope and in each project's own. Each file is a step of its
  own, so one that fails doesn't stop the other. A project's `.mcp.json` is left as it is.
- **The hiding code** is `secretHide.js`, copied into the Agents part as a sixth copy, with `hideTexts` for an answer.
- **`structuredContent`:** each string is a text of its own, its field the name of the JSON member it stands under,
  the nearest one above it (an array's strings take the array's). It is kept as an id when that member's name is an
  id's name and the find is the whole string. So is every other string of a result that is read *(build ruling)*.
- **Order:** what the server sends reaches the client in the order it came, an answer waiting for its hiding.
  Answers are hidden one at a time, so an earlier answer's values are held before the next is hidden, and are found
  in it *(build ruling)*.
- **The notice** is the first `text` block of a `tools/call` answer, the first content of a `resources/read` one
  (`agentic-works:notice`), and the first message of a `prompts/get` one; an error gets none, nor does an answer to
  any other method *(build ruling)*. With handles: "Values shown as [secret hidden: <rule>, handle <h>] were kept out
  of this answer by Agentic Works; the user can see them where they were sent.", then how to fetch one, as the copies'
  notice says, and "Do not read the item again through another tool to see a value." Without: "… No VS Code window
  could hold them, so they can't be used; with VS Code running, read the item again through this tool to get
  handles."
- **Withheld:** "Agentic Works withheld this answer: it couldn't be checked for secrets.", as an error result for
  `tools/call` and a JSON-RPC error (-32603) otherwise.
- **An answer to no pending request** is dropped, an error too, but for an error with no id or a null one (an answer
  to a request the server couldn't read), which goes on with id null and its strings hidden *(build ruling)*. A
  request whose id is already pending keeps one entry, the one that hides more: a method off the pass list wins
  *(build ruling: a reused id let a call's answer pass as a `tools/list` one)*. A server's line that isn't JSON goes
  to stderr hidden by the rules alone. A batch is taken element by element; a refused element of a client's batch is
  answered alone.
- **The window** refuses a `hide` over 2,000,000 characters in all (the filter then hides by itself without asking),
  holds at most the newest 1,000 values per filter, knows a filter by its process id and start time, and keeps the
  name and session its `hide` gave *(build ruling)*, and its parent and a tab's id of at most 64 characters *(build
  ruling, approved by Sean: Ruling 41's fix)*. It drops a gone filter's values, and all its `hide` gave, when a
  request names it (a `hide`, its own holder; a `filteredFor` request, the holders it matches) and at a sweep every
  60 s, which reads all the holders' starts at once, one `ps` on macOS *(build ruling)*. Where a value was:
  `<server>'s <tool>` (the prompt's name, or the resource's URI) and the time it was hidden, `HH:MM`. The held values
  looked for in an answer are those the look finds: 12 characters or more, or 8 with a letter and a digit. *Since
  [note 723](723-secrets.one-way-to-hide.md), it keeps nothing of a filter but its values, knows a holder by the
  key `process:<pid>:<start>`, and reads it at that key's first `hide` only; the sweep drops a gone one. Since
  [note 721's bounds](721-secrets.copies.md#memory) (2026-12-17), a filter's 1,000 are within the window's 10,000
  values, of 1 MiB in all, the oldest under any key going first, and a value over 4,096 characters is hidden with no
  handle and not held.*
- **5 s** is the time for all the windows together. A request a window never answers is given up then, whatever it
  does, so an answer never waits longer for the windows *(build ruling: the answers after it would wait too)*.
- **Ending:** when the client closes stdin, the server has 5 s to exit, then gets SIGTERM. SIGTERM, SIGINT and SIGHUP
  are passed to it, and the filter exits with its code (128 + the signal's number for a signal). The server's
  environment is the filter's but for `ELECTRON_RUN_AS_NODE` and `AW_SECRET_SOCKET_DIR`, which the shim sets.
- **The check** *(gone with [note 723](723-secrets.one-way-to-hide.md), all of this bullet: with the check on, an
  MCP answer is hidden as the filter hides one, and none is left to the filter)* leaves a server's answers to the filter
  only on proof at run time *(build ruling: Claude Code keeps the servers it loaded when a session started, and a
  reconnect reuses them, so the config files as they are now can't say what a running session runs)*. With the hook's
  `session_id`, it asks every window at once, within 1.5 s, whether it holds a live filter that hid under the server's
  name for that session, started by the Claude Code that asks (the `filteredFor` request, [The window's part](#window));
  only a window's true counts. The proof is that Claude Code's *(build ruling, approved by Sean: Ruling 41's fix)*: the
  terminal program asks with its own parent, its Claude Code, and a tab with the id it gave its Claude Code and its
  window's process id. Only what a tool returns is left to the filter: what a call sends is checked as before (note
  720's Sends). With no window, no session id, another session (one started before the entry moved, or after a
  `/clear`), another Claude Code, or no `hide` yet from this session's filter, the check runs. A session resumed in
  another process keeps its id, but that process's filter proves nothing for the first one, whose answers the check
  still checks.
  - The config files can only say no *(build ruling)*: an entry of the server's name that isn't the filter's, in any
    of them, makes the answer no, as do none of the filter's and a filter entry whose `--name` isn't its key.
    Names compare as Claude Code's tool prefix makes them. The files are Claude Code's config (`.claude.json` in
    `CLAUDE_CONFIG_DIR` when that is set, else in the home; `.claude-custom-oauth.json` beside it when
    `CLAUDE_CODE_CUSTOM_OAUTH_URL` is set; the legacy `.config.json` in its config folder when that isn't empty), at
    user scope and in the local scope of every project at or above the folder and of the main working tree's root
    when the folder is in a linked git worktree; each `.mcp.json` at or above the folder; and Claude Code's managed
    settings folder (`/etc/claude-code`; on macOS, `/Library/Application Support/ClaudeCode`): `managed-mcp.json`,
    and `managedMcpServers` in `managed-settings.json` and in each file of `managed-settings.d/`. A key Claude Code
    doesn't read only adds a way to say no.
  - Each folder counts as given and, when that is another, by its real path, as Claude Code may key a project by it
    *(build ruling)*.
  - In a tab, the folder is the tab's, and the environment is the one its Claude Code runs with: the window's, with the
    tab's own over it, as a profile can give a tab a `CLAUDE_CONFIG_DIR` of its own *(build ruling)*.
  - In the terminal program, the folders are the call's working folder and the project's (`CLAUDE_PROJECT_DIR`): the
    working folder follows the agent's `cd`, and the servers were loaded for the project *(build ruling)*.
  - A file that can't be read gives no. So do a relative `CLAUDE_CONFIG_DIR`, and a tool's name that could be split at
    a later `__` (`mcp__a__b__c`: server `a`, or `a__b`), which could be another server's *(build ruling: unsure is
    no)*.
- **`AW_SECRET_WINDOW`** is set in a tab's Claude Code and Codex, and in terminals through VS Code's environment
  variable collection, not kept across restarts.
- **`AW_SECRET_TAB`** *(gone with [note 723](723-secrets.one-way-to-hide.md), with the proof)* is set in a Claude
  tab's Claude Code only, whether the check is on or not: an id of 32 lowercase hex characters, new for each Claude Code
  the tab starts (`ClaudeAgent`'s `secretTab`), never one from the window's own environment. Claude Code passes it on to
  the filter with the rest of its environment; the filter reads it there and sends it with each `hide`, and the tab's
  check asks with it *(build ruling, approved by Sean: Ruling 41's fix)*.
- **The refusal's words** are note 720's for a send (`placeholderSendDeny`): every call the filter refuses is a change.
- **The explorer** shows a filtered server's own command, then "(its answers' secrets hidden by Agentic Works)".
- **`aw-secret`'s line:** "aw-secret: no window holds <h>; open the chat (or email, ticket, page, PR) in VS Code, or
  read it again through the tool that showed it".

<a id="built"></a>

## What was built

On works4's branch mcp-filter, from local main at `12137309`: the commits `50b7458c` to `4be8fe92`, then the docs,
then the final review's fixes, `803dde50` to `2ea05899`, and their docs: the proof at run time and the files' layer
under it, resources lists and member names read, an answer that can't be made into JSON withheld, the window's
sweep, and a flagged row's reason with the Agents part off. The calls made while building that change the design are
in the sections above, each marked *(build ruling)*; what they cost a user is in [Known limits](#limits).

*Gone with [note 723](723-secrets.one-way-to-hide.md) (2026-12-15), with the proof: of the bullets below, the
filter's parent and a tab's id, and the server's name and the session each `hide` sent (`aw-mcp-filter.js`,
`windowHider`); the window's keeping of them, and `filteredFor`; `AW_SECRET_TAB`; and all that The check lists but
`placeholderRefusal` and a tab's config, which loses `filtered`: `filterRunning` and `askerOf`, `filteredServer` and
`managedFolder`, `leftToFilter` and `filterServerOf`, the terminal program's folders and proof (`filteringFor`,
`filesAllow`), a tab's proof (`secretTab`), and `mcpFiltered.js` copied with the program. The filter reads its own
process only, and the window hides with note 723's one hide, for the filter, a terminal's hook program and a tab. The
Agents part's README and note 720 say the check hides an MCP answer as the filter does, and the end-to-end leg with the
check on, which no longer gives the program a home or a managed settings folder, gives the agent the filter's answer as
it came, in any session and from any Claude Code. The bullets are kept as they were built.*

- **The filter.** `parts/agents/bin/aw-mcp-filter.js` is the program: its arguments, the server it starts and that
  server's environment, the signals passed on, and the end; its own process and its parent, read once, and a tab's
  id from `AW_SECRET_TAB` (Ruling 41's fix). `parts/agents/src/mcpFilter.js` is the relay (`createRelay`), with the
  member names' check, the lines read from either side (`splitLines`), and the hiding asked of the windows, with the
  server's name, the session, the filter's parent and a tab's id, else done by the filter itself (`windowHider`).
  `parts/agents/src/mcpAnswers.js` takes an answer's texts out and puts them back (`textsOf`), lists its member names
  (`namesOf`), and holds the notice, the withheld and refused answers, and the methods whose answers pass.
- **The hiding.** `parts/agents/src/secretHide.js`, a sixth copy of the Teams part's, with `hideTexts`: an answer's
  texts as one unit, ids kept, held values looked for. The five copies it came from changed with it: the one in
  `parts/teams/src/`, where it is edited, and those in `parts/email/src/`, `parts/jira/src/`, `parts/repos/src/` and
  `parts/pull-requests/src/`.
- **The window.** `parts/agents/src/secretServer.js`: the `hide` request, the values held for each filter, with its
  name, session, parent and tab's id, and dropped once it has gone, the `filteredFor` request in its two forms, the
  sweep, and the filter's shim, written beside `aw-secret`'s. `parts/agents/src/agentCommand.js`: the holders' starts
  read at once (`readStarts`). `parts/agents/bin/aw-secret.js`: its line for a handle no window holds, which note 721
  quotes.
- **`AW_SECRET_WINDOW`:** `parts/agents/src/claudeAgent.js` (a Claude tab), `parts/agents/src/codexAgent.js` (a Codex
  tab) and `parts/agents/src/extension.js` (the terminals).
- **`AW_SECRET_TAB`:** set in `parts/agents/src/claudeAgent.js` (a Claude tab's Claude Code only), read in
  `parts/agents/bin/aw-mcp-filter.js`.
- **The company file, Connect your tools and the uninstall.** `src/company.js`, and its copy
  `parts/agents/src/company.js`: the flag. `parts/agents/src/mcpFiltered.js`: the filter's entry, made, known and
  unwrapped. `src/claudeMcp.js`: the entry Claude Code is given, a filter entry counting as the entry it wraps, the
  uninstall's unwrapping, and the shim's path. `src/tools.js`: the entry due now, the pass at each window start, and
  a flagged row's reason when the shim isn't there. `src/extension.js`: the shim's path given to Connect your tools,
  and that pass run. `src/uninstall.js`. The root `README.md` documents the flag.
- **The check.** `parts/agents/src/secretWindows.js`: the windows asked for the proof (`filterRunning`), with the
  Claude Code that asks in one of two forms, which the window reads the same way (`askerOf`).
  `parts/agents/src/mcpFiltered.js`: `filteredServer`, the files that can only say no, and Claude Code's managed
  settings folder (`managedFolder`). `parts/agents/src/toolSecrets.js`: a filtered server's output left to the filter
  (`leftToFilter`, `filterServerOf`), and `placeholderRefusal`, which the filter asks too.
  `parts/agents/src/secretHook.js`: the terminal program's folders and proof (`filteringFor`, `answer`), asked with
  its own parent. `parts/agents/src/claudeAgent.js`: a tab's proof, asked with the id the tab gives its Claude Code
  (`secretTab`). `parts/agents/src/secretHookInstall.js`: `mcpFiltered.js` copied with the program.
  `parts/agents/src/extension.js`: a tab's config for the check.
- **The explorer's mark:** `parts/agents/src/explorer.js`.
- **The docs.** `parts/agents/README.md`, under The composer: what the filter hides, the flag, the command that puts
  it in front by hand, and the check leaving its answers to it. `skills/agentic-works-items/SKILL.md`: the sentence
  for an answer's placeholders. Note 720's output check names what it leaves to the filter; note 101's entry says
  this was built.
- **The tests.** New in `parts/agents/test/`, and in the part's `test:offline` (`parts/agents/package.json`):
  `mcpAnswers.test.js`, `mcpFilter.test.js`, `awMcpFilter.test.js` and `mcpFiltered.test.js`, with a stand-in MCP
  server, `fixtures/stdioServer.js`. Changed there: `agentCommand.test.js`, `awSecret.test.js`, `claudeAgent.test.js`,
  `codexBedrock.test.js`, `explorer.test.js`, `host.test.js`, `secretHook.test.js`, `secretHookInstall.test.js`,
  `secretServer.test.js`, `secretWindows.test.js`, `toolSecrets.test.js` and `stubs.js`. Changed in `test/`:
  `claudeMcp.test.js`, `company.test.js`, `connections.test.js`, `getStarted.test.js`, `loader.test.js`,
  `secretHide.test.js`, `tools.test.js`, `toolsPage.test.js` and `uninstall.test.js`. The third test of
  `test/secretsEndToEnd.test.js` gains a leg that reads the chat through the filter, run from the window's shim in
  front of the stand-in, with the check off: the agent gets the notice and a handle, not the key, and uses the key by
  its handle once the user allows the command. With the check on, the same answer goes through the terminal program's
  own gate, with a home and a managed settings folder of its own, and through a tab's check: in the filter's session
  it is left to the filter; in another session the check runs and hides the id the filter kept, as it does in the
  terminal when a managed settings file gives the server unfiltered. It passes with no `todo`; the four known-gap
  legs, with the check off and no filter, stay `todo`. Ruling 41's fix changed `awMcpFilter.test.js`,
  `claudeAgent.test.js`, `mcpFilter.test.js`, `mcpFiltered.test.js`, `secretHook.test.js`, `secretServer.test.js` and
  `secretWindows.test.js` in `parts/agents/test/`, and that leg: its filter runs under a stand-in Claude Code, and the
  same session asked by another Claude Code, in a terminal (another parent) and in a tab (another id), is checked
  and its id hidden.

<a id="limits"></a>

## Known limits

Expected from the design:

- **Note 721's rules, with their limits:** a random-looking secret with no named find in the same answer and no
  secret word before it on its line is sent as written, and so is "the password is hunter2".
- **Files the server writes:** a download, an attachment saved to disk, a Teams image. The filter sees the path, not
  the file; an agent reading the file gets what it holds, and only the output check, while on, looks at it.
- **An attachment sent as base64:** the rules read text, so a key inside an attachment isn't found.
- **One key in a long answer hides every random-looking string in it.** Each gets a handle and can be used after an
  Allow, but the agent may have to ask for something that was never a secret.
- **Only while the filter is in front:** a client given the server some other way (a project's `.mcp.json`, its own
  config, the same server under another name) gets the answers as sent.
- **The server's own requests and notifications** pass as they came, unchecked: a sampling or elicitation request, a
  log message, a progress note.
- **The agent can go around:** a command can reach Microsoft Graph with the user's sign-in. The filter hides what the
  server answers, and the notice asks the agent not to.
- **A window may hold a finished session's values** for up to a minute: a request that names the gone filter drops
  them at once, and the sweep every minute drops the rest *(build ruling)*. *Since
  [note 723](723-secrets.one-way-to-hide.md), the sweep alone drops them.*
- **A window that closes or reloads drops what it held for a filter:** the handles the agent was given stop working
  until it reads the item again, which gives the same handles back. The filter's next answer goes to another window.
- **With the check on, other servers' ids are hidden by it** *(gone with [note 723](723-secrets.one-way-to-hide.md):
  with the check on, other servers' answers keep their ids too)*, as today: only the answers of a server whose filter
  is proven to run for the session, started by the agent's own Claude Code, are left to the filter.
- **Between an update and a window's next start,** the filter's shim may name a VS Code or an Agentic Works that is
  gone. The server then fails to start, and Claude Code says so: it fails closed.
- **A program of the user's can hold values of its own in a window** through `hide`. It gains nothing it didn't have;
  note 721's limits on the sockets stand.

Found while building:

- **A member name can't be hidden.** An answer in which a name holds a named find is withheld whole, and a name that
  is only random-looking reaches the agent as written, even beside a named find *(build ruling)*. The rules read
  names alone, without the user's exceptions, even with a window. Of a member given twice, the last is read, as
  `JSON.parse` keeps it: an answer in which nothing was hidden goes on as the server sent it, both copies in it, so a
  client that reads the first copy gets that one unchecked.
- **A listed resource can show placeholders.** `resources/list` and `resources/templates/list` answers are read now,
  so where the rules find a value in a resource's name or description, the agent gets the placeholder in its place
  *(build ruling)*.
- **A message nested thousands of levels deep** can't be checked. An answer so deep is withheld *(build ruling)*. A
  client's call so deep is dropped, and so is a server's batch that has to be written anew around an element so deep:
  a call whose request or answer is dropped so gets no answer until the client's own timeout.
- **A session cookie can pass as an id** *(narrowed by [note 723](723-secrets.one-way-to-hide.md): a name holding
  `session`, `sessid` or `cookie` is no id's, so those below are hidden now; a cookie under another name still passes)*.
  The filter keeps a random-looking value after a name it takes for an id's, as in `JSESSIONID=`, `PHPSESSID=` or
  `sessionId:`, or under a field so named, even when the same answer holds a named find.
- **A server that ignores SIGTERM is waited for.** Once the client closes the filter's input, the server has 5 s and
  then gets SIGTERM, and nothing stronger: one that goes on running keeps the filter running too. A signal the filter
  gets goes to the server the same way, and the filter ends only when the server does.
- **A window that doesn't answer costs up to 5 s an answer.** A window that holds a request without answering (its
  extension host busy, say) holds each answer up to 5 s, and answers are hidden one at a time, so the ones after it
  wait their turn. With the 5 s gone, the filter hides by itself, without handles.
- **With no window, the user's exceptions don't count.** The filter hides by the rules alone, so a value the user
  marked **Not a secret**, or one an `ignore` expression covers, is hidden too, with no handle to use it by. No window
  is asked either when the filter can't read its own process (a window holds values under it), or when an answer's
  texts pass 2,000,000 characters.
- **A flagged server whose shim is missing doesn't start.** Connect your tools names the shim whether or not it is
  there, so with the Agents part off, or before a window with it on has written the shim, Claude Code says the server
  failed to start: it fails closed rather than run unfiltered. The server's row in Connect your tools says its secret
  filter needs the Agents part on *(build ruling)*.
- **An entry with an older token isn't moved.** The pass at each window start knows only the token saved now. An
  entry left with an older one, when a sign-in's write to `~/.claude.json` failed, stays as it was, the server's own
  if the flag came since; its row then says Claude Code has a different server of that name, and Replace writes the
  entry due now.
- **Windows of two VS Code kinds take turns.** VS Code, code-server and Insiders each have their own global storage,
  so a shim of their own, while `~/.claude.json` and the tokens are shared: a window of each kind writes the filtered
  entry again with its own shim, at its start and its rows' checks, so the file is written each time the kind
  changes. Both work.
- **A filter put by hand around a server the company file lists is taken away.** Connect your tools takes it as its
  own entry and puts the company's form back, at each window start and at the row's next check: with no flag, the
  server's own *(build ruling)*. The README says so: wrap by hand only a server no company file lists, and otherwise
  ask the company for the flag.
- **The proof trusts a filter's `--name`** *(gone with [note 723](723-secrets.one-way-to-hide.md), with the proof)*.
  The check can't read every place Claude Code takes a server from (managed settings given by MDM or remote settings,
  `--mcp-config`, an agent's frontmatter, the servers a tab gives its Claude Code through the SDK), and needs no file
  for them: a server given unfiltered there has no live filter in the session, so the check runs *(build ruling)*. But a
  filter entry there whose `--name` isn't its key proves that other name filtered for its session: if Claude Code also
  runs a server of that other name unfiltered from such a place, the check leaves its answers to a filter that isn't in
  front of it. In a file the check reads, such an entry says no.
- **With the check on, a filtered server's answers are checked again where it can't be proven** *(gone with
  [note 723](723-secrets.one-way-to-hide.md): the check takes nothing from an answer the filter hid)*, and its ids
  hidden again; nothing leaks *(build ruling)*. With no window, or none answering within 1.5 s; with no session id; in a
  session whose id changed after the filter started (a `/clear`, say); before the filter has sent a window anything (an
  answer with nothing to hide, or one it hid by itself); where a file the check reads names the server unfiltered, even
  one Claude Code wouldn't use (a project's above the folder, a `.mcp.json`, managed settings); with a relative
  `CLAUDE_CONFIG_DIR`; and for a tool whose name could be split at a later `__`. Since Ruling 41's fix, also in a Claude
  Code that isn't the filter's parent (the same session resumed in another process, say); where a process stands between
  Claude Code and the filter, or between Claude Code and the hook program (a wrapper that doesn't `exec` what it
  starts); and in a tab whose Claude Code isn't the window's own child (an `agents.claude.executable` that is a script
  which doesn't `exec` its program). After an update, also through a filter started before it (it gives no parent) until
  its session starts again, and through a window not reloaded since then (it answers `{}`) until it reloads.
- **On macOS, a terminal's proof costs up to six `ps`** *(build ruling; gone with
  [note 723](723-secrets.one-way-to-hide.md), with the proof)*. For a filter whose name, session and parent match,
  the window reads the filter's process and then its parent, each with three `ps`, on the extension host; one `ps` for
  both would do, and is left for later.
