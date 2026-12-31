# 823 — A company's docs and skills server, in Codex tabs

Back to [800](800-installing-and-company.md).

Designed and built on 2026-12-27 and 28, from a conversation with Sean on works4, who said "yes" to the design on the
first day. What Sean said is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. A fresh reader
went through the design as a builder would, and what it asked is settled in place. Built on branch
`codex-company-servers`, from local main at `8e427413`, merged locally into main in `1007e048` and included in 1.1.61
(its commits made anew, as `codex-company-servers-2`). That Codex shows its model only 250 characters of a server's
words came out in the check against the real server, on 2026-12-28: built on branch `codex-server-words`, from local
main at `be6f552e`, merged locally into main in `095e3b54` and included in 1.1.61.

## In short

A company can name a server of its docs and skills in its company file. Claude tabs use it. A Codex tab didn't have
it, so there Codex answered about the company's platform from what it already knew.

Now a Codex tab has that server too, once the company file says so. Between the two stands a small program of Agentic
Works', **the bridge**. It is needed because the commands Codex runs in a tab have no network: Codex could find a
skill's name, but never get the skill. The bridge gets it.

The user does nothing new. Signed in to the server once, they have it in Claude tabs and Codex tabs, with one switch
for both. Codex gets only the tools that read. Servers that can change things, such as Jira or mail, are left for
later, since a Codex tab can't ask first.

| Section | What it covers |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [What the checks showed](#checks-before) | The facts this stands on |
| [Goals](#goals) | And what this is not for |
| [The company file](#company-file) | One new key, `codex` |
| [How it works](#how) | The saved list, the bridge, its tools, getting a skill, when a tab has it, what shows |
| [Flows](#flows) | Two diagrams |
| [What can go wrong](#wrong) | And what the user sees |
| [What goes where](#where) | The questions, the answers and the token |
| [Ways considered](#ways) | And why not |
| [Where it is in the code](#changes) | |
| [How it was checked](#checks) | And what is left to check |
| [Known limits](#limits), [Not now](#not-now) | |

<a id="asked"></a>

## Asked

Sean, 2026-12-27:

1. "so [the company's] skills are not used for codex?" Told that they aren't, and why.
2. "yes" to a try with a stand-in for the server. [Note 242](242-search.everywhere.md#codex-company-server) has what
   it showed: Codex uses such a server by its name alone.
3. "yes" to this design, for the docs and skills server first, with Jira and Teams later.

<a id="checks-before"></a>

## What the checks showed

On 2026-12-27, with the Codex of his windows (the ChatGPT extension 26.1218, Codex 0.180.0-alpha.5.1), a stand-in for
the model, a scratch home and a made-up key, so none of his plan was used:

| What was seen | What it means here |
| --- | --- |
| In a tab's default sandbox a command has no network, and can't write the project's `.agents/skills` | A company's download command can't work in a Codex tab |
| A server that Codex starts itself is outside that sandbox | The bridge can fetch a skill |
| Codex starts its servers again with every message, waits about 1 s for them, then goes on without a word | A server must be ready well within a second |
| Reached over HTTP, a server that takes 0.4 s or more for each answer missed that second | A company's server can't be counted on to make it |
| A stand-in for the bridge, run by VS Code's own Node, gave its list of tools 30 ms after its start, with 15 MB of memory of its own | It is ready, in every message |
| Codex named that stand-in, with its instructions, in the first request of all eleven runs, and ran its tools: with approval at never, on-request and on-failure, and in all three sandboxes. Codex 0.171 and 0.178 did the same | No setting of the tab stands in its way, nor an older Codex |
| A tool not marked read-only is refused, as a tab can't ask | The bridge marks the search for skills |
| Of an answer of 100 KB the model got 39 KB, the middle cut out | A long skill is given in part, with the place of the rest |
| With a server of the same name in the user's own `config.toml`, Codex didn't start at all; under another name the two ran side by side | The bridge has a name of its own |
| Of what a server says of itself, Codex 0.171 to 0.180 show the model the first 250 characters, and nothing of the rest (2026-12-28) | All that the bridge says fits in that, how to use a skill last and whole |
| Codex 0.180 can't read a message with half a character in it, such as a cut through an emoji leaves (`\ud83d`). With one in the answer to `initialize` or in the list, the turn went on without the server. With one in a call's answer, the call was still waiting after 30 s (2026-12-28) | In all that the bridge writes, its own cuts and the server's words, `�` stands in for the half |

<a id="goals"></a>

## Goals

1. In a Codex tab, a question about the company's platform is looked up in its docs, as in a Claude tab.
2. Codex can find one of the company's skills, get it and work by it.
3. Nothing new for the user to do, and one switch for both agents.
4. A message that doesn't need the server is no slower, and sends the server nothing.

**Not goals:** servers that change things; `codex` in a terminal; the company's skills in Codex's own list, called with
`$name`.

**What would make it a failure even if it works:** a tab that waits or doesn't start because the company's server is
down; a token on a command line or in a variable; a change made somewhere without the user's yes.

<a id="company-file"></a>

## The company file

One new key, `codex`, on the server marked `skillCatalog`. With it, Codex tabs are given that server:

```json
{ "id": "acme-docs", "name": "Acme Docs", "skillCatalog": true,
  "codex": {
    "instructions": "Acme's docs and skills. Before you answer on Acme or write code for it, search with search_docs.",
    "skills": { "search": "find_skills", "from": "https://tools.acme.example/skills/download/${name}" }
  } }
```

- `instructions` (optional): what Codex is told the server is for, 1 to 160 characters on one line. The model reads
  nothing else of the server until it looks at the tools, so this should name the one to look things up with. Without
  it, the server's own, if it gives any. The server this was thought out for gives none.
- `skills` (optional): without it there is no `get_skill` ([below](#get-skill)).
  - `search`: the tool of the server that finds skills. It counts as one that only reads, though the server doesn't
    mark it so.
  - `from`: an https address with `${name}` in it, where a GET with the register's headers answers with the skill's
    zip, or with the address of one. It may not hold `${token}`.
- Only on the company's skill catalog, reached over HTTP, with a token from a page (`skillCatalog`, a `register` of type
  `http`, a `connect` of kind `tokenPage`) *(my call: it was then the one server with a switch in the lists, and the
  servers that can change things are none of these)*. Since 2026-12-30 that switch is in the MCP list too, where a
  repository's servers have theirs ([note 253](253-skills.from-repos.md#catalog)).
- A wrong value, or `codex` on any other server, is dropped with a note, and the server stays as it was for Claude
  *(my call)*. An older Agentic Works doesn't know the key and passes over it.

<a id="how"></a>

## How it works

### The saved list

The window asks the server what it is for and which tools it has, and keeps the answer in
`~/.cache/agentic-works/company-servers/<id>.json`: the server's instructions, its tools (names, descriptions, inputs,
marks), the address they came from, and when. It holds no secret.

It does so in the background, and nothing waits for it *(my call)*:

- each time the server passes its check in Connect your tools, as after a sign-in. So a new sign-in, or a look at
  that page, brings what the server gives the user now;
- as a Codex tab opens, comes back with its window, or sends a message, if there is no list, it came from another
  address than the company file has by now, or it is over a day old. After a failure, not again for a minute.

A list that can't be got anew stays in use, and so it does after an answer without a single tool. **With none, a Codex
tab goes without the server**, as before, until there is one. So a server that is down never holds up a message.

### The bridge

`parts/agents/bin/aw-company-server.js`: to Codex, an MCP server over stdio. To the company's server, a client over
HTTP. It is run by VS Code's own Node, and uses only what Node has and the part's own files. Codex knows it as
`aw-<id>`, such as `aw-acme-docs`: a name of its own, so it can't clash with a server that the user has set up in Codex
themselves. That one stays as it is, and the tab has both *(my call)*.

Codex starts one for each message, one more for each sub-agent, and ends each when it is done. A tab gives it to Codex
as it gives codebase search (`mcp_servers` in `CodexAgent._client`): the program, the script, and variables in its
`env`. One makes VS Code's program run as Node (`ELECTRON_RUN_AS_NODE`), and two have Node use the computer's proxy
variables and certificates. The last has what the bridge needs to know: the server's name, address and headers as the
company file has them (`${token}` not filled in), the path of the token's file, the path of the saved list, and
`codex`. **Never the token:** all this is on Codex's command line, which other programs can see. So the proxy's own
variables go by name alone (`env_vars`), as a proxy's address may hold a password. Nothing is written in the user's own
Codex settings.

What it answers:

- `initialize` and `tools/list`: at once, from the saved list. The company's server isn't asked. To `initialize` it
  says what it is for, and how to use a skill: 250 characters in all, as Codex shows its model no more. Longer words,
  as a server's own may be, are cut to leave room for the skills.
- A call of `get_skill`: by itself ([below](#get-skill)).
- A call of any other tool: it reads the token's file, opens a connection to the company's server if it has none, and
  passes the call on. The answer comes back as it is, but for one line under a search for skills
  ([below](#get-skill)), and `�` for half a character, which Codex couldn't read. The token is read anew for each call,
  so a new sign-in counts from the next one.
- A call that Codex gives up is stopped. Anything else: "no such method", as an MCP server says it.

The company's server may answer as JSON or as an event stream, and may give a session id to send along. When it says
that the session is gone (a 404, or a 400 whose words speak of a session), the bridge opens a new one and sends the
call once more. It may do that because every tool it passes on only reads. It follows no redirect: a server whose
sign-in has run out may send one to a sign-in page, and the user is told to sign in again, as after a 401.

A connection may take 10 s and a call 300 s (`tool_timeout_sec`) *(my call: some of these tools have a model write the
answer)*.

At the end of a message, and when Stop is pressed, Codex closes the bridge's input, sends it SIGTERM at once, and kills
it after 2 s. The bridge ends with whatever is under way. If it was given a session, it first tells the company's
server that it is done with it, which takes one request, a second at most *(my call: there is one session for each
message that uses the server, and a server may keep them all until it is told; but the tab's turn ends only when the
bridge is gone)*.

### The tools Codex is given

- The server's tools that are marked as only reading (`readOnlyHint`).
- The one named in `skills.search`, marked or not.
- `get_skill`, the bridge's own, in place of one the server may have.

Any other tool is left out of the list, since Codex would refuse to call it *(my call)*.

A server may mark as reading a tool that only hands back a script, to set up some other agent. The one this was thought
out for has four of them. Codex is given those too; the company's `instructions` can say not to use them.

Codex is strict about such a list. For one odd value in one tool, such as a title that isn't text, or for no
`inputSchema`, it takes none of the server's tools, and says nothing (tried with 0.180 and 0.178). So a field goes along
only when it is of its kind, a tool with no `inputSchema` is left out, and each has the bridge's own mark.

<a id="get-skill"></a>

### Getting a skill

`get_skill` takes the `name` that the search gave, with `@` and a version if one is wanted. Then the bridge:

1. asks the address in `skills.from`, with the register's headers;
2. takes the answer as the zip, or as the https address of one (plain, or as a JSON string), and fetches that. It
   follows a redirect itself, five at most. The headers go along only to the host of `skills.from`, so the token never
   reaches another *(my call: Node, left to follow by itself, takes a header of the company's own along)*;
3. unpacks it with the reader that Agentic Works has for a company's archive (`src/companyArchive.js`). That one
   refuses a name that leads outside the folder and more than 50 MiB, and writes a link as a plain file. For a skill it
   first takes one `/` off the front of a name, which it refuses in an archive. The zip may be 20 MiB *(my call)*;
4. puts it in `~/.cache/agentic-works/codex-skills/<server's id>/<name>/<the first 12 of the zip's SHA-256>/`, first
   beside it and then moved into place, so two tabs can get one skill at once. Codex's commands can read there. A copy
   not used for 30 days is removed when the window next gets the saved list *(my call)*;
5. answers with the skill's folder, the names of its files and its whole `SKILL.md`; of one over 30 KB, the start, and
   where to read the rest *(my call: Codex gives the model about 40 KB of one answer, and cuts the middle out of a
   longer one)*.

The server's own search may tell Codex to run a download command, which can't work there. So Codex is told to use
`get_skill` in three places: the bridge's instructions, the tool's description, and one line that the bridge adds under
each answer of `skills.search`: "In this tab, get a skill with get_skill and its name: a download command has no
network here." *(my call)*

### When a tab has it

When all of these are true, looked at as the tab starts and before each message:

- the company file has `codex` on the server;
- the user is signed in to it: its token's file is there and isn't empty;
- it is on in the Skills list or, which is the same switch, in the MCP list. That is the one for both agents *(my
  call)*;
- there is a saved list.

So a sign-in or the switch counts from the tab's next message.

### What shows

- **The Skills list:** the row of the company's skills, and each skill under it, have Claude's and Codex's icons, where
  they had Claude's alone. The row's words say "for Claude and Codex". Since 2026-12-30 a skill that the chat has itself
  is grey, with Codex's icon alone ([note 253](253-skills.from-repos.md#catalog)).
- **The MCP list:** the company's server has its row there, under its name, with its switch, the company's name, and
  "not connected yet" or "still in Claude Code" where the switch and Claude Code's settings differ. The same list has a
  second row for it after Codex's own, such as
  `aw-acme-docs`, from "Codex tabs", while a tab would have it. On hover: its address, and "in Codex tabs, through
  Agentic Works" *(my call: the words are too long for the row)*.
- **Connect your tools:** "Signed in. Off in the MCP list, so no agent is given it.", where without `codex` it says "so
  Claude isn't given it."
- **The tab:** its calls show as any server's, such as `aw-acme-docs.find_skills`. One that the server answers with an
  error now shows as failed, whichever server it is: Codex says so in the call's status, which the tab didn't read.

A company whose file has no `codex` sees none of this.

<a id="flows"></a>

## Flows

### 1. A question that one of the company's skills answers

```
 User             The window             Codex, one message      The bridge                 Company's server     Zips
  | signs in to the server, once          |                       |                          |                    |
  |                |-- initialize, tools/list ---------------------------------------------->|                    |
  |                |<- what it is for, its tools --------------------------------------------|                    |
  |                | saves them; gets them anew when a day old    |                          |                    |
  |                |                      |                       |                          |                    |
  |-- a question ->|                      |                       |                          |                    |
  |                | [signed in, on, a list saved: the bridge is in what Codex is given]     |                    |
  |                |-- starts it -------->|                       |                          |                    |
  |                |                      |-- starts it --------->|                          |                    |
  |                |                      |-- initialize -------->|                          |                    |
  |                |                      |<- what it is for -----|                          |                    |
  |                |                      |-- tools/list -------->|                          |                    |
  |                |                      |<- the saved ones -----|                          |                    |
  |                |                      | [the model wants a skill]                        |                    |
  |                |                      |-- find_skills ------->|                          |                    |
  |                |                      |                       | reads the token's file   |                    |
  |                |                      |                       |-- initialize, the call ->|                    |
  |                |                      |                       |<- names, descriptions ---|                    |
  |                |                      |<- those, and a hint --|                          |                    |
  |                |                      |-- get_skill, a name ->|                          |                    |
  |                |                      |                       | reads the token's file   |                    |
  |                |                      |                       |-- GET skills.from ------>|                    |
  |                |                      |                       |<- the zip, or its place -|                    |
  |                |                      |                       | [its place: without the token]                |
  |                |                      |                       |-- GET the zip ------------------------------->|
  |                |                      |                       |<- the zip ------------------------------------|
  |                |                      |                       | unpacks it in ~/.cache   |                    |
  |                |                      |<- folder, SKILL.md ---|                          |                    |
  |<- the answer, by the skill -----------|                       |                          |                    |
  |                |                      |-- ends it ----------->|                          |                    |
  |                |                      |                       |-- ends the session ----->|                    |
```

### 2. The sign-in has run out, or the server can't be reached

```
 User                  The window             Codex, one message          The bridge                  Company's server
  |-- a question ------>|                      |                           |                           |
  |                     |-- starts it -------->|                           |                           |
  |                     |                      |-- starts it, its tools? ->|                           |
  |                     |                      |<- the saved ones ---------|                           |
  |                     |                      |-- search_docs ----------->|                           |
  |                     |                      |                           | reads the token's file    |
  |                     |                      |                           |-- initialize, the call -->|
  |                     |                      |                           | [either one refused]      |
  |                     |                      |                           |<- 401 or 403 -------------|
  |                     |                      |<- error: sign in again ---|                           |
  |                     |                      |                           | [no connection in 10 s]   |
  |                     |                      |<- error: not reached -----|                           |
  |<- says so, and answers without it ---------|                           |                           |
  |                     |                      |-- ends it --------------->|                           |
  |                     |                      |                           |                           |
  | signs in again, in Connect your tools      |                           |                           |
  |                     | puts the new token in its file                   |                           |
  |-- asks again ------>|                      |                           |                           |
  |                     |-- starts another --->|                           |                           |
  |                     |                      |-- starts it, its tools? ->|                           |
  |                     |                      |<- the saved ones ---------|                           |
  |                     |                      |-- search_docs ----------->|                           |
  |                     |                      |                           | reads the token's file    |
  |                     |                      |                           |-- initialize, the call -->|
  |                     |                      |                           |<- the answer -------------|
  |                     |                      |<- the answer -------------|                           |
  |<- the answer ------------------------------|                           |                           |
  |                     |                      |-- ends it --------------->|                           |
```

<a id="wrong"></a>

## What can go wrong

| What | What the user sees |
| --- | --- |
| The sign-in has run out: the server says 401 or 403, or sends one to a sign-in page, for `initialize` or for the call; or `skills.from` says 401, or gives such a page | The call fails with words that say to sign in again, and where. Codex passes them on. The tab's own note with a link comes with [note 110's stage 2](110-connections.md#design-tab) |
| The server is down or slow | The call fails with "couldn't be reached". The tab starts and answers as ever |
| The server has never been reached, so there is no saved list | The tab is as before, without the server |
| `skills.from` says 403 | "Acme Docs didn't give the skill seed-data (403)". Not "sign in again", which wouldn't help |
| No skill of that name | The server's own words, up to 500 characters |
| A zip that can't be used | "The skill couldn't be unpacked", and why. Nothing of it is left on the disk |
| The bridge itself stops | That call fails. The next message starts a new one |
| A Codex that hides servers' tools (0.144 to 0.166) | Codex doesn't look there, as with codebase search ([note 240](240-search.codebase-indexing.md)) |

<a id="where"></a>

## What goes where

- **To the company's server:** what Codex puts in a call, with the user's own sign-in, and a look at its tools once a
  day and after each check in Connect your tools. Nothing for a message that doesn't use it.
- **To the model's provider:** the answers, as with any tool. So the company's docs and skills that Codex reads go to
  OpenAI, or to Bedrock, as those that Claude reads go to Anthropic or to the company's gateway. A company says yes to
  that by putting `codex` in its file.
- **The token:** only in its file and, while a call runs, in the bridge's memory. It is in no variable that a command
  would print by accident. A command that goes looking can still read the file, as it can today in any tab.

<a id="ways"></a>

## Ways considered

| Way | Why not |
| --- | --- |
| Codex reaches the server itself (`url`, `env_http_headers`) | No new program, but no way to get a skill. Three requests to the server with every message, and a slow answer leaves it out. The token would be in a variable that every command sees unless it is blanked |
| The bridge asks the window, and the window makes the calls | The window knows the user's proxy and certificates. But it needs a way between the two that no other program can use, and a call would end with the window |
| The company's own download command, with the network opened | It opens the network to every command that Codex runs, and needs that command installed and signed in apart |
| All the company's skills copied into Codex's folder at each start | Every skill's name and description in every conversation, and files in the user's own folders |
| The server written in the user's `config.toml` | `codex` in a terminal would have it too, but it is the user's file, and it would need the token beside it |

<a id="changes"></a>

## Where it is in the code

| Where | What |
| --- | --- |
| `src/company.js`, copied to `parts/agents/src/company.js` | The `codex` key |
| `src/tools.js`, `refreshCodexList` | The saved list, got where the sign-in is. The Agents part asks for it with the command `agenticWorks.refreshCodexList` |
| `parts/agents/src/companyServer.js` | When a tab has the server (`serverNow`), what Codex is given (`entryFor`), the list's file, and the bridge (`Bridge`) |
| `parts/agents/bin/aw-company-server.js` | The program that Codex starts |
| `parts/agents/src/mcpHttp.js` | The client of a server over HTTP, for the bridge and for the saved list |
| `parts/agents/src/skillFetch.js`, `companyArchive.js` | A skill's zip fetched and unpacked, and old copies removed. The zip's reader is a copy of the root's, held equal by a test |
| `parts/agents/src/codexAgent.js`, `extension.js` | The tab: looked at as its process starts (`ensureAgent`) and before each turn, a queued one too (`codexTurn`) |
| `parts/agents/src/explorer.js` | The lists |
| `src/uninstall.js` | The saved lists and the skills go with Agentic Works |

Apart, in the company's own file: the `codex` key. Until then nothing changes for anyone.

The build's plan was deleted at its end:
`git show 3973b62e:docs/superpowers/plans/2026-12-27-company-server-in-codex.md`.

<a id="checks"></a>

## How it was checked

- **One real skill, with Sean's yes and his own sign-in,** from the server that this was thought out for. Before the
  build: `skills.from` takes the register's headers and a name alone, and answers with the zip's address, as plain
  text, on the same host. The zip needs the headers too. Two things were not as expected: the names in the zip begin
  with `/`, and without a sign-in the server doesn't say 401 but sends one to a sign-in page. Both are in the design.
  All of its 295 skills have plain names, the longest of 32 characters. After the build: the built code got the same
  skill and unpacked it in 0.4 s, by its name and with its version. Its `SKILL.md` is over 30 KB, so it came cut, with
  the line to go on from.
- **The docs side of the same server** (2026-12-28, with Sean's yes): the built code got its 16 tools in 0.4 s, all of
  them well formed. 13 are marked as only reading. The other three search for skills, search for plugins and send
  feedback, so Codex is given 15, `get_skill` among them. The real Codex, with a stand-in for the model, then made one
  search of the docs through the bridge and got the right page. That took 20 s; with a stand-in for the server the same
  way takes under half a second, so the time is the server's. It gives no session, so there was none to end.
- **Tests**, against a made-up server over HTTP: JSON and event-stream answers, a session that is gone or done with,
  401, 403, 500, no answer, a redirect, a token that changes between two calls, tools left out, the line under a
  search, no saved list, the input closed during a call, and that the token is in no argument, variable, saved list or
  error. For skills: a zip at once, at another address and after a redirect (neither of which may get the token),
  names that lead outside, links, one too big, two fetched at once.
- **A fresh review of the whole branch**, with servers of the reviewer's own. It found no way for the token to get out.
  Two faults mattered: a company file changed while a window was open counted only after a reload, and a new sign-in
  brought no new list for up to a day. Both are fixed, and so are ten small ones but for two, which are among the
  [known limits](#limits): the proxy, and the copies of a zip that is never the same.
- **Small breaks of the new code**, some 320, one at a time: a condition dropped, a list cut to its first item. Each is
  caught by a test. Where dropping something changed nothing, it was code of no use, and is gone.
- **The real Codex with a stand-in model**, free: the built tab, bridge and list, run by VS Code's own Node, with a
  stand-in for the company's server over https. A skill was found, got, and its script run inside the sandbox; a
  refused sign-in was said in words; taken away, the tool was gone from the next turn on. Codex's home had the token
  nowhere.

| Codex | Sandbox, approval | Besides |
| --- | --- | --- |
| 0.180.0-alpha.5.1 | workspace-write, on-failure | Beside a server of the user's own, and through a proxy, too |
| 0.180.0-alpha.5.1 | read-only, never; full access, on-request | |
| 0.178.0-alpha.5, 0.171.0-alpha.13.2 | workspace-write, on-failure | |
| 0.159.0 | workspace-write, on-failure | The calls work, but it doesn't name the server to its model ([below](#limits)) |

**Left to check, with Sean's yes:** two questions in a Codex tab, which use his plan, once the company's file has the
key.

<a id="limits"></a>

## Known limits

- **The first message** of a tab opened before there ever was a list may go without the server.
- **A proxy set in VS Code's own settings** (`http.proxy`) is used for the saved list, but not by the bridge, which
  knows only the computer's proxy variables and certificates. Its calls then say that the server couldn't be reached.
- **A Codex of 0.144 to 0.166** doesn't tell its model of a server's tools, as with codebase search ([note
  240](240-search.codebase-indexing.md)).
- **A server that makes a skill's zip anew for each request,** so that no two are the same, has a copy kept for each,
  for 30 days. The one that this was thought out for sends the same one each time.
- **In the tab, an answer shows as JSON,** as any server's does in a Codex tab.
- **Windows** isn't tried. The bridge needs no shell script, so it may work there.

<a id="not-now"></a>

## Not now

- **Jira, mail and chat in Codex tabs.** They can change things, and a Codex tab can't ask before a call. Their tools
  that only read could go the same way as here.
- **`codex` in a terminal.**
- **Hiding secrets in the server's answers** ([note 722](722-secrets.mcp-answers.md)): Claude's connection to this
  server has no filter either.
