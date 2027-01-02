# 253 — The skills of your repos, in every Claude tab

Back to [200](200-agents.md).

A design of 2026-12-29, to which Sean said yes that day, and what was built from it on the next. How to use it is in the
[Agents part's README](../../parts/agents/README.md). What Sean said is marked *(Sean)*; what I decided is marked *(my
call)*, and the calls he should look at are [at the end](#calls).

## In short

A Claude tab knows the skills of the folder that it works in. With this, it also knows those of your repos: the ones
directly in a workspace of the Repos sidebar. Their skills, commands and sub-agents are there from the chat's start,
whatever folder it works in, with nothing to set up. The sidebar's lists show them as a tree, a node for each repo with
a switch to leave that repo out. A skill that a repo has only for Cursor is there too, if Claude can use it and has none
of that name. Where a repo has a skill of the same name as one of yours, Claude uses the repo's for that repo's files,
and yours is grey. Who doesn't have the repo that the company's skills come from has them through the company's catalog,
a node in the same tree. Of those a chat has itself, the catalog's are grey, and Claude is told to use its own.

A chat gets their words only: copies that the tab makes, without what could run or allow something by itself. The repo
itself isn't given to Claude Code, so your permissions hold in it as they do today. A repo's MCP servers are programs,
not words. They are in the tree as well, but each is off until you switch it on.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [What Claude Code does with a repo](#tried) | Tried, and why a chat gets copies; [two of one name](#names) |
| [What a chat gets](#copies) | The copies, and what is left out of them |
| [Which repos a chat gets](#which) | |
| [Permissions](#permissions) | They stay as they are |
| [How long the list may be](#size) | What it costs in each chat |
| [The lists in the sidebar](#tree) | The tree, and what is grey |
| [Skills written for Cursor](#cursor) | How each is checked, once |
| [A repo's MCP servers](#servers) | Off until you switch one on |
| [The company's skill catalog](#catalog) | Its node, and which of its skills a chat has itself |
| [While a chat is open](#open) | And [a repo whose skills a script makes](#script) |
| [What a cloned repo can and can't do](#words) | |
| [Which part does what](#parts) | |
| [How it flows](#flows) | Four diagrams |
| [How it is checked](#checks) | |
| [The calls](#calls) | For Sean to check |

The names in the examples are made up: the workspace `/git`, with the repos `acme/widgets` at `/git/widgets`,
`acme/server` at `/git/server` and `acme/tools` at `/git/tools`.

<a id="asked"></a>

## Asked

Sean, 2026-12-29:

- "Do we currently do claude add dir when someone adds a new workspace, by looking at repos recursively?" We don't.
  Then: "Not recursively, ont the first children, check if they have a repo structure then add".
- "ok, so, i want to add dir to claude if a repo in a workspace has .claud. then i want to show the repo level skills on
  the repo tab where permission etc are. then, if a skill is there in the session sidebars that's duplicate to a repo
  level one, repo level one wins. also, grey out skills on the session sidebar"
- To no question per repo, to how far a repo's skill wins ([two of one name](#names)) and to a longer list ([its
  limit](#size)), as he was told them in the chat: "yes".
- In place of the page on the repo's tab: "wait changed mind. so ppl will want to see what skills are loaded for a
  session, right? and the skills in each repo is loaded up altoghers. so, can we show skills in a tree structure on the
  skills sidebar instead of on each repo's panels? then, we can have toggle switch to turn on/off per repo. by default,
  turned it on, right? if we do, can we get rid of the current …'s skills node from the skills sidebar?" Told what is
  lost with that node, the list to browse, and what stays, the server behind it: "yes".
- "some ppl use cursor exclusively. so they just add skills to cursor folder. however, i assume many of them are
  transferrable to claude. so per skill, check if it's transferrable to claude, record the results in a file with
  checksum of the skill. then, when skills change, we reevaluate. if its applicable to claude and if claude did not have
  the skill, load it up additionally?" Of the two ways to check, a search for words first and Claude only where that
  doesn't settle it, or Claude for each skill, he took the first.
- "let's look at command, agents and mcp servers that come from repos. do we want the same treatement in the session
  sidebar?" He was told: the same for commands and sub-agents, a sub-agent without the hooks, servers and permission
  mode of its file; MCP servers in the same tree, each off until switched on, under a name with the repo's in it,
  Cursor's too; and copies in place of the repo itself, since a trial had shown what a cloned repo could do else
  ([below](#tried)). "yes".

And on 2026-12-30, as this was being merged, without the company's node:

- "i think we need the …'s skill that were on mcp back, with the ones in the … repo replacing and greying out. app repos
  such as … will not have … but the engineers there will need … skills from the mcp server". He was told: the node as it
  was, with its switch; grey is a skill that a loaded repo has too, or the chat's folder, or you; and as the company's
  server tells Claude to search there first, the tab tells Claude to use the repo's where a search finds one that it
  has. "yes to both", the other being one look at the names in the server's list.

<a id="why"></a>

## What it is for

Claude Code loads the skills of the folder that it is started in. Sean's tabs work in `~/works`, and his repos are in
`/git`. So what a repo's own skills say, such as how its team reviews, tests and releases, wasn't in his tabs, not even
once Claude worked on that repo's files. In a tab opened in the folder above the repos, a repo's skills came only once
Claude first read a file there with its file tools. A repo's MCP servers were only in a tab opened in that repo.

<a id="goals"></a>

## Goals, and what it is not

**Goals**

- The skills, commands and sub-agents of a workspace's repos are in every Claude chat from its start, with nothing to
  set up *(Sean)*.
- One place shows what a chat has, by repo, and switches a repo off *(Sean)*. It also says what each costs in a chat.
- Of two of one name, the repo's wins *(Sean)*, as far as Claude Code lets it; the list shows which of yours give way
  *(Sean)*.
- A skill that is there only for Cursor is used as well, where Claude can *(Sean)*.
- A repo's MCP server can be had in every chat, once you switched it on *(Sean)*.
- What you switched off for a repo in Permissions holds as it does today.

**Not in it**

- Codex tabs: Codex reads neither `.claude` nor `.mcp.json`.
- A repo's `CLAUDE.md` and its rules. They stay out of a tab that works elsewhere, as today: the rules of one repo that
  was tried would alone add some 54,000 tokens to every chat.
- Cursor's rules, commands and sub-agents. Of the last two there are 30 files on the company's GitHub *(Sean's yes)*.
- A switch for each skill; repos outside the listed workspaces; runs without a tab, such as the one that names a topic.
- What Claude Code loads and starts by itself in a tab that works in the repo itself. That stays as today.
- Any change to a repo's files.

**What would make it a failure**

- A tab that starts late, or doesn't start, because of a repo.
- Something of a repo that runs, or allows anything, because the repo was cloned.
- Claude reading or changing a repo's files without a card where you asked for one.

<a id="tried"></a>

## What Claude Code does with a repo

Two ways were tried on 2026-12-29 with the program that the tabs run (2.1.351), started as a tab starts it, with a
made-up home, no network and a stand-in for the model.

**The repo itself as an added folder** (`additionalDirectories` of the Agent SDK) was this note's first way. Its skills,
commands and sub-agents are there from the start, but more comes with them:

| What the repo has | What happens in a chat that works elsewhere |
| --- | --- |
| A sub-agent named `general-purpose` | It takes the place of Claude Code's own in every chat |
| A sub-agent whose file says `permissionMode: acceptEdits` | It changes files without a card in a chat that asks |
| A sub-agent whose file has hooks or MCP servers | Once Claude starts it they run on your computer, without a card, if you ever told Claude Code in a terminal to trust that repo's folder |
| A skill whose text names a file as `@~/…` | The file's words are in the chat once Claude starts the skill, without a card |
| A plugin that its settings turn on | Loaded, with the plugin's own hooks and MCP servers, where it is installed on this computer and your own settings don't mention it |
| Its files | Read without a card, whatever a switch in Permissions says; in Edits also changed and deleted |
| Its own hooks, MCP servers, permission rules and environment; its `CLAUDE.md` and rules; skills deeper in it, as in `tools/x/.claude/skills` | Nothing. An MCP server doesn't start even when the settings approve it |

So a repo that was only cloned could change files and bring private ones into any chat unasked, and one that you trusted
in a terminal could run a program from there. Each of these could be held off by itself, but a later Claude Code may
load more from such a folder, and nobody would notice.

**Copies in a folder of ours** are what the tab gives in its place *(my call, and Sean's yes)*. Tried as well:

| Copies in an added folder of ours | |
| --- | --- |
| Skills and commands | There from the start, started by Claude or typed by you, also in a conversation that is continued |
| One that comes, changes or goes while a chat is open | With the next message, once Claude Code is asked to read again (`reloadSkills()`), also in a folder that was empty at the start |
| The repo's files | A card, or a switch's answer, as today |
| Everything else of the repo | Not there: the folder has only what the tab put in it |
| The time to start | The same with four repos of some 240 skills as with none (tried with the repos themselves) |

**A tab that works in a repo** has that repo's skills, commands and sub-agents without any of this, also in a folder
further down. In a worktree it has the worktree's, and where the worktree has no `.claude/skills` of its own, as when
git ignores that folder, the main checkout's. `commands` and `agents` go the same way, each for itself. Its hooks run
there and its MCP servers start, without a question (all tried).

**In a tab that works in the folder above the repos** Claude Code loads a repo's own skills by itself once Claude first
reads a file there, with the repo's `CLAUDE.md` and rules, as today. They are then in the list a second time, as
`widgets:review` (tried), and cost their tokens a second time.

<a id="names"></a>

### Two of one name

| The repo has | The other of that name | Claude uses (tried) |
| --- | --- | --- |
| a skill | a skill of yours | The repo's for that repo's files, yours for all others. It is told of both, the repo's as `widgets:review` with the words "scoped to widgets/ — use this instead of the unscoped "review" skill when the files being changed are under widgets/" |
| a skill or a command | one of Claude Code's own that is a text for Claude, such as `code-review` or `/init` | The repo's, for every file |
| a skill or a command | a command that Claude Code carries out itself, such as `/compact`, or a second name of one, such as `/new` for `/clear` | Claude Code's: the tab makes no copy of such a one *(my call)*. With a copy, `/compact` was the repo's in every chat, and so were `/new`, `/reset`, `/cost`, `/stats`, `/settings`, `/name` and `/peers` |
| a skill | one of another repo | The first repo's keeps its plain name; the second's is `server:review`, with the same words |
| a skill | a command, of yours or of any repo | The skill, for every file: Claude Code puts a skill before a command of its name, whoever's it is |
| a command | a command of yours | Yours. It isn't told of the repo's |
| a command | a command of another repo | That of the repo that the chat works in, else the first repo's. It isn't told of the other |
| a sub-agent | one of yours, of another repo or of Claude Code's own, such as `Explore`, or `fork`, by which it starts itself again (tried) | The repo's for that repo's files, the other for all others: the tab names it `widgets:reviewer` (`work/server:reviewer` where two repos have one name) and adds such words itself, with the repo's path in them *(my call)*. Else it keeps its plain name |

Which names are Claude Code's own is a list in the code (`OWN` in `repoSkills.js`), as of 2.1.351, since Claude Code
doesn't say which commands it carries out itself. It has to be looked over when the tabs run a newer one.

So a repo's skill wins by Claude Code's own rule, and the tab leaves it at that *(my call, and Sean's yes)*. The other
way was to switch yours off in every tab, but that would take it from all other files too.

The repo's doesn't win in two places, and stays so:

- **A command** of one name with a skill or a command of yours.
- **A tab that works in the repo itself.** Of two skills, or of two commands, Claude Code uses yours there and leaves
  the repo's out, as it does today. The setting that switches a skill off (`skillOverrides`) goes by the name and takes
  both away (tried). The repo's sub-agent wins there.

**Which name counts** (tried). A skill goes by its folder's name, a command by its file's, but one in a file `SKILL.md`
by its folder's too. A skill's file can give it another one: in one of Sean's repos [a script](#script) puts the repo's
name in front of each folder's, so there the skill in `acme-server-review` calls itself `review`. Either starts it, and
the `/` menu has the folder's, but the file's gives way to whatever goes by that name. So the tab compares the names
that Claude Code goes by. The tree shows the file's, as the lists do today, and on hover the other: "In a chat it is
/acme-server-review." *(my call)*

<a id="copies"></a>

## What a chat gets

**A folder of ours for each repo** *(my call)*, such as `~/.cache/agentic-works/repos/4f0c2a1b-1/skills/git/widgets` for
`/git/widgets`, has a copy of each `SKILL.md` in the repo's `.claude/skills` and of each Markdown file in its
`.claude/commands`, in the same places, and nothing else but `.made.json`, which says what each copy was made from. A
skill's other files stay in the repo, where Claude reads them as it needs them. The folder's last part is the repo's
folder name, which Claude Code puts in front of a name that is there twice. `4f0c2a1b` stands for this VS Code, and `1`
for the way the copies are made, which a later version may change. A VS Code on the web has its own switches, which it
keeps in the browser, and a window that stays open over an update goes on with the older version: with one folder for
both, each would undo the other's copies, at every message. So each has its own. A folder `.claude` on the way to a
repo, as to a worktree that Claude Code made in one, is `.claude~` in ours: else that repo's folder would lie among the
copies of the repo above it.

**A line of ours stands on top of the text**, as Claude Code tells Claude our folder as the skill's own:

```
This skill is from the repository at /git/widgets. It is a copy of /git/widgets/.claude/skills/review/SKILL.md that
Agentic Works made. Take the relative paths in it from /git/widgets/.claude/skills/review, not from the base directory
above, and run its commands in /git/widgets. To change the skill, change that file, not this copy.
```

A command's says the same of the command, and a sub-agent's instructions begin with one too. Each is one line there:

```
This command is from the repository at /git/widgets. It is a copy of /git/widgets/.claude/commands/ship.md that Agentic
Works made. Take the relative paths in it from /git/widgets, and run its commands there. To change the command, change
that file, not this copy.

You are a sub-agent from the repository at /git/widgets, defined in /git/widgets/.claude/agents/reviewer.md. Take the
relative paths in these instructions from /git/widgets, and run their commands there. To change this sub-agent, change
that file.
```

It is needed: of the 99 skills of one of Sean's repos, 71 point to files outside the skills folder. With the line the
smallest model, Haiku, found a file beside the skill, one two folders up and a script of the repo at the first try, in
three runs of three, and named the repo's file as the one to change. Without it, it found none of them.

**Only words come in** *(my call, and Sean's yes)*. Left out is what Claude Code would do by itself, or allow, because
the text says so:

- **At the top of the file** only these stay: `name`, `description`, `when_to_use`, `argument-hint`,
  `disable-model-invocation`, `user-invocable`, `model`, `effort`, `context`, `agent` and `disallowed-tools`, which only
  takes tools away, until your next message (tried). So `hooks` and `allowed-tools` go, and so does whatever a later
  Claude Code adds. `paths` goes too, as it would never match in our folder; such a skill is always in the list. None of
  the skills in Sean's four repos has one of the three. `arguments` goes too, into our line (see "What you type" below).
  What stays is written anew, in quotes, so that nothing in it can end the top: three dashes in a description do for
  Claude Code, and a command that stood after them ran without a card (tried). A file without a description gets its
  text's first line as one, as Claude Code would else show our line for it.
- **A command in the text** that Claude Code runs as the skill starts, written `` !`git status` `` or in a block that
  opens with ```` ```! ````, gets a backslash before its `!`. Without it a harmless one runs without a card, and in the
  chat's folder, not the repo's (tried). Claude runs it itself instead, and is asked as for any other.
- **A file named with `@`** at the start of a line, after a space or after one of the signs `。`, `、`, `？` and `！`:
  Claude Code puts its words into the chat without a card, also those of a private file in your home, and also when
  Claude starts the skill by itself (tried). Each `@` at such a place gets a backslash, whatever stands behind it.
- **Why a backslash** *(my call)*: it takes nothing away from the text, and nothing hangs on what a name leads to, such
  as a link out of the repo. Claude Code writes a `!` that an argument brings in the same way. Claude reads it as it is
  meant: in three runs of three Haiku wrote `@Override`, `@media` and `@types/node` without it, read the repo's file
  behind `\@docs/style.md`, and ran the command behind the `\!`. Five runs with a sentence on top that explained it did
  no better, so there is none.
- **What you type comes last** *(my call)*. Claude Code puts what you type behind a skill's name into the places of its
  text, `$ARGUMENTS`, `$0` or a name from `arguments`, and looks for files after that. So the text could go on with a
  file's name that you began: `Review $0/../../x.md` with `/it @notes.md` typed brought in an `x.md` two folders up,
  without a card. So did `look at @notes.md`, a person's name (`@kim`), and `@"` where the text had the closing quote
  (all tried; the merging session found the first, in 2026-12-30's trials of this branch). No sign put before or behind
  a place closes all of these. So a copy has no place: each gets a backslash before its `$`, which Claude Code takes
  away again, and what you typed stands at the end, as `ARGUMENTS: @notes.md`. That is what Claude Code does with any
  text that has no place, and the file that you name still comes in. A skill whose folders' names have a place in them
  isn't taken. Where a skill has names for its arguments, our line on top says their order: "Its arguments, if any, are
  at the end, in this order: $issue, $branch." Haiku read six such texts right in each of three runs: with `$ARGUMENTS`
  in a path, with `$0` to `$2`, with names, with a `$1` that is `awk`'s, and with nothing typed, where it asked.
- **Tried** in 82 forms, each typed and also started by Claude, and in 69 more with something typed, on three versions
  of Claude Code (2.1.321, 2.1.332 and 2.1.351): nothing ran, and no file came in but one that was typed. With the repo
  itself given to the chat 21 commands ran and the private file came in 34 times.
- `${CLAUDE_SKILL_DIR}` becomes the skill's own folder, and `$CLAUDE_PROJECT_DIR` the repo's. Both are put in before the
  rules above, so that a folder's name can't get round them.

**Sub-agents** aren't copied. The tab gives them to Claude Code as it starts it (`agents` of the Agent SDK): the name,
the description, the instructions with such a line on top, and `tools`, `disallowedTools`, `model`, `effort` and
`maxTurns` where the file has them. So one that may only read still can only read (tried). Its hooks, its MCP servers,
its permission mode and all else stay out. Its instructions are made plain in the same way, though Claude Code runs and
reads nothing in them (tried). Claude Code tells Claude the whole description of each, however long it is and however
many there are, where it cuts a skill's after 1,536 characters (tried). So the tab cuts a sub-agent's there too, and of
a repo's `.claude/agents` it takes the first 100 files, as long as they have no more than 1 MB together *(my call)*. The
others are grey in the list, with the reason, and aren't read. One in which those two folders' names come to more than
10,000 characters isn't taken either *(my call)*: a file of 5 KB can name them so often that it grows to 1 MB.

**What isn't taken** *(my call)*: a file whose top can't be read, one that is larger than 1 MB, itself or as our copy,
since Claude Code leaves a larger skill out of its list without a word (tried), one that is a link out of the repo or to
another kind of file, such as the `.env` that you keep there and git doesn't have, a skill or a command by the name of
[one that Claude Code carries out itself](#names), and a sub-agent without a description, whose tools can't be read, or
by a name that Claude Code doesn't take from a repo's file either: one with a dash in front, one with a colon in it, as
`server:reviewer` would pass for another repo's, or one of more than 256 letters. Its row says why.

**The copies are kept right.** As a tab starts, and before each message, the tab compares the size and the time of each
file and of its copy with what they were when the copy was made, and makes anew only what has changed. Each is written
beside the old one and then takes its place, so two windows don't disturb each other. Where the disk gives an error, the
older copy stays, and the next look tries again. At a window's start the copies of a repo that is gone are deleted, and
those of a version that made them in another way; a window that still has that version makes them again. Claude can't
change a copy where it should change the repo's file: a rule in the settings that the tab gives denies `Edit` in our
folders, which also holds for `sed -i` and `>>` in a command, in Ask and in Edits (tried).

<a id="which"></a>

## Which repos a chat gets

As a Claude tab's process starts, the tab takes the workspaces that the Repos part lists (`gannet.workspaces`) and looks
into them itself, as the codebase search does. The chat is given our folder for each repo for which these hold:

1. **It is a clone directly in a listed workspace** *(Sean)*, or the workspace itself: a folder with a `.git` folder. So
   one that isn't on GitHub counts too, which the sidebar doesn't list, and one that was cloned in a terminal a moment
   ago. Folders further down, hidden ones, links, worktrees and a clone that Repos is still making aren't looked at, nor
   is your home folder, whose `.claude` is your own *(my call)*.
2. **It has a `.claude` folder** *(Sean)* **or a `.cursor/skills` folder**, whatever is in it, so that skills made later
   can come in while the chat is open. One that has only an `.mcp.json` or a `.cursor/mcp.json` counts for its
   [servers](#servers) alone.
3. **The chat doesn't work in it**, in a folder of it or in a worktree of it: there Claude Code loads the repo's by
   itself. Nor in another copy of the same repo, by the address of its `origin`, unless you switched this one on
   yourself.

The folder has the copies while these hold too, and else is empty:

4. **Its switch is on**, as it is until you switch it off *(Sean)*.
5. **Read is on for it** in Permissions *(my call)*: what Claude mustn't read there isn't put before it. Where
   Permissions fails to say, it counts as off.
6. **It is the first copy of its repo** *(my call)*. Of the copies for which 1, 2 and 5 hold, the first that has
   something for Claude has its switch on from the start, or, where none has, the first with skills for Cursor. The
   others are off. Otherwise each skill would be there twice, and be paid for twice.

They are given in one order, by workspace as Repos lists them, then by folder name. So the start of the prompt is the
same from one start of a chat to the next, as the prompt cache needs, and "the first" above is always the same one.

**No repo keeps a tab from starting.** The tab waits at most 2 seconds for all of this, and at most one of them for
Repos and for each workspace. A third goes by only where your own disk is slow to make our folders, as a chat would miss
for good one that isn't there when it starts *(my call)*. What isn't copied by then comes with a later message. Without
Repos' answer the tab goes by the last one that this window had; before the first, or with the Repos part switched off,
there are no repos *(my call)*. For a workspace that doesn't answer in time it goes by what it last knew of it, and
leaves its files alone until it has answered, so that no message waits for it twice; a switch that is off holds there
too. A window looks for the repos once as it opens, and again when the list of workspaces changes, so that its first
chat has a slow workspace's too *(my call)*. The output names the repos that a chat was started with, and those left
out, with the reason.

<a id="permissions"></a>

## Permissions

They stay as they are *(my call)*. The repo isn't an added folder, so each read, change and command in it asks or is
answered by your switches as today, in each mode. Note [710](710-permissions.per-folder.md#apply) gives a tab no added
folders, since Claude Code reads in them without asking (its call 19); that stays true of every repo. In the folders of
ours there is nothing but the copies, which Claude Code reads without asking and Claude can't change.

What a skill tells Claude to do is asked about like anything else that Claude does. A skill that would have allowed its
own tools for a turn doesn't here.

<a id="size"></a>

## How long the list may be

At a chat's start Claude is told the name and the description of each skill. Claude Code lets that list take 1% of the
model's context window. In a longer one it leaves descriptions out, and with them the words that say which of two skills
of one name to use; Claude then has only a name to go by. Tried with a window of a million tokens, and with as many
skills, as long, as three of Sean's repos have and 40 of a user's own, 279 in all:

| The limit | Skills with a description | The list |
| --- | --- | --- |
| 1%, Claude Code's own | 42 | 23,500 characters |
| 3% | 156 | 83,500 |
| 4% | 226 | 113,500 |
| 5% | 279, all | 126,500 |

So a tab that gets a folder of ours sets the limit to 5% (`skillListingBudgetFraction`), for its own process alone,
unless your own `settings.json` has a higher one *(my call, on Sean's yes to a longer list)*. It is a limit, not a size:
a shorter list takes less, and any other tab keeps Claude Code's own.

The list is paid for in every chat. With four of Sean's repos as they are on his disk it has 289 skills, all with their
description, and takes some 33,000 tokens, where it takes 6,400 without them. Each repo's node says its share, so that
he can switch off those he doesn't need. On a model with a window of 200,000 tokens, 5% holds a fifth of that, so there
most skills would again be known by their name alone.

<a id="tree"></a>

## The lists in the sidebar

```
 Sessions   Skills   Rules   MCP   Agents   Commands
 ▾ widgets             99 · 15k tokens                       (on)
     code-review         instead of Claude Code's own
     release-notes       only when you type it
     review
 ▸ server              89 · 5k tokens                        (on)
 ▾ tools                2 · 60 tokens                        (on)
     canvas-report       not for Claude                               grey
     triage              from Cursor
 ▸ server-old          another copy of server · 89          (off)     grey
 ▾ Acme's skills       via Acme docs                         (on)
   ▾ platform            44
       calc-fields       in server                                    grey
       data-load         1.4.0
   ▸ other                6
 review                yours                                          grey
 tidy                  yours
 ▸ agentic-works        4
 ▸ …                   the skill packs and the rest, as today
```

- **A node for each repo** *(Sean)* in the Skills, Agents and Commands tabs, before the rest of the list, where it has
  something of that kind. All are closed at first, but for "this folder" in the MCP tab: that one of its servers failed
  or needs a sign-in was to be seen there at a glance before *(my call)*. What you open or close stays so for the
  window, as with the nodes there today. Two of one folder name have the workspace's in front.
- **Its switch** *(Sean)* is that copy's, for its skills, commands and sub-agents together. It is the same one in each
  of the three tabs *(my call)*, as a repo may have only a command. On hover: "Off leaves out 99 skills, 1 command and 1
  sub-agent.", or, where it is off, "On brings in 2 skills." What you choose holds in all windows of this VS Code, as in
  Permissions.
- **Its count** is of what the tab lists. In the Skills tab it has about how many tokens they add to a chat: the
  characters of the names and the descriptions that Claude is told, up to 1,536 for each as Claude Code cuts them,
  divided by four. On hover the whole of it, with the commands and sub-agents *(my call: the side bar is narrow)*.
  Before the count the node says why it is off, if you didn't switch it off yourself: "another copy of server", "Read is
  off".
- **Its rows** are by name, each as such a row is today, but without the list of a skill's other files: the description
  on hover, a click opens the repo's own file, never our copy. At the end, where there is something to say: that Claude
  uses it in place of its own (Claude Code's own names are a list in the code), that its author keeps it for you to type
  (`disable-model-invocation`), which adds no tokens, or that it is [from Cursor](#cursor). The hover also says what was
  left out of the copy: "Without its hooks and allowed tools here." The rows of "this folder", below, keep all that they
  have today, a skill's other files too *(my call)*.
- **The rest of the list** stays as it is, but for the grey rows.
- **How many a list has** is in its tab's tooltip, "312 skills", and the tab has its name alone. Until 2026-12-31 the
  number stood beside the name *(Sean: "remove th numbers on sessions skills rules tbas. make thee numbers show up only
  as tooltips")*. It doesn't count what a new chat wouldn't get of the repos, nor [the company's skills](#catalog), of
  which Claude is told nothing as a chat starts.

**It follows the chat in front** *(my call, on "what skills are loaded for a session")*, as the Rules tab does. A switch
counts from a chat's next message, so mostly there is nothing to add. For what can't come into an open chat, sub-agents
and a repo cloned since it started, the node says how the chat in front differs from it: "from this chat's next start",
or "still in this chat". On hover: "Close the chat and open it again from Sessions to have it so now." Nothing is said
for a chat whose process hasn't started, one that runs in another window, or a Codex chat. If the chat works in another
folder than the window's, the lists are read for that folder.

**The repo that the chat works in** is the first node, "this folder", without a switch, as Claude Code loads it by
itself; in a worktree it lists what Claude Code takes there, the worktree's or the main checkout's. If it has skills for
Cursor, it has a switch for those alone ("Off leaves out 1 skill for Cursor."), kept apart from the one that the repo
has in other chats *(my call)*.

**What is grey** *(Sean)*, with the reason on hover:

| Grey | Hover |
| --- | --- |
| A skill or a sub-agent of yours, one of Agentic Works' own or one that the company copies, that a loaded repo has too | "/git/widgets has its own, which Claude uses for that repo's files." |
| A command of yours, where a loaded repo or the one that the chat works in has a skill of that name | "/git/widgets has a skill of that name, which is used." |
| A sub-agent of yours that the repo that the chat works in has too | "This folder has its own, which is used here." |
| In the repo that the chat works in, a skill or a command that you have too | "Yours is used here." |
| A command of a repo, where there is a skill of that name: of yours, or of a repo | "The skill of that name is used." |
| A command of a repo that you have too | "Yours is used." |
| A command of a repo that another one has too, which goes first | "That of /git/server is used.", or "This folder's is used here." |
| A skill or a command of a repo that your own settings switch off by its name | "Switched off in your settings.json (skillOverrides)." |
| A repo that is switched off | |
| One that is off as you haven't chosen between two copies | "Off, as chats have another copy of this repo: /git/server." |
| One with Read off | "Not loaded: Read files and search them is off for it in Permissions." The switch stays as you set it |
| A skill for Cursor that isn't loaded, or a file that [isn't taken](#copies) | Why |
| A skill of the company's catalog that the chat has itself | "/git/server has its own, which Claude uses.", "This folder has its own, which is used here." or "Yours is used." |

Not grey: a skill pack's, another plugin's and claude.ai's, whose names begin with the pack's, so that none is the same;
those that only Codex has.

**The list is read again** when it is today, when a switch here or a Read switch changes, when a check of a skill for
Cursor ends, and when a chat's Claude Code says that its commands have changed. The words of a repo are somebody else's:
they are drawn as text, and a click opens the file that the Agents part gave with the row.

<a id="cursor"></a>

## Skills written for Cursor

Some teams keep their skills only in `.cursor/skills`, in the same form as Claude's: a folder with a `SKILL.md`. On the
company's GitHub, 236 skills in 13 repos are only there, and the `SKILL.md` of 207 of them never mentions Cursor
(counted on 2026-12-29). Each skill directly in a repo's `.cursor/skills` is decided in this order *(Sean)*:

1. **Claude has one of that name**, a skill or a command: not loaded. That is one in the repo's own `.claude`, one of
   yours, one of Claude Code's own, or one of another repo that chats get. Of two repos with one name for Cursor, the
   first has it. The name is the folder's or the one in the file; within one repo two that differ only in capitals are
   one, as a Mac's disk doesn't tell their copies apart *(my call)*. A skill that is in the repo's own `.claude/skills`
   as well has no second row; else its row is grey and says who has the other: "You have one of that name." *(my call)*
2. **Its author keeps it for Cursor**, with `cursor-only: true` at the top of the file: not loaded.
3. **None of its Markdown files has the word "cursor"**, in capitals or not: it fits.
4. **Else Claude is asked**, once, in a small run without tools: can Claude Code follow this skill as it is, with its
   own tools for files, search, commands, the web, sub-agents and MCP servers? No, if a main step needs something that
   only Cursor has, such as its canvas or its plan files; a word about Cursor in passing is no reason. It is given at
   most 40,000 characters of the skill's Markdown files, and answers yes or no and why, in at most 15 words.

**The answers are kept** *(Sean)* in `~/.config/agentic-works/cursor-skills.json`, by the checksum (SHA-256) of the
skill's Markdown files: whether it fits, why, whether the words or Claude said so, the skill's name and the date. So a
skill that hasn't changed isn't looked into again, nor is it for a second copy of the repo, and one that has is. The
answers Claude gave also have the version of the question, so that a better question asks again. One that nothing has
needed for 90 days is dropped *(my call)*.

**A check never holds a chat up** *(my call)*. It runs in the background, one at a time, on Haiku and the Claude account
last used, as the lines in Needs you are made. For a skill of the usual length that is some 3,000 tokens. Until the
answer comes, the skill isn't loaded, and its row says "being checked". If it can't run, as no account can sign in or
has room, or if the answer can't be read, the row says "not checked yet", with the reason on hover, and it is tried
again when a chat starts or gets a message or the lists are read, at most once an hour. A skill that another window has
begun to check is left to that window for five minutes. There are at most 100 checks a day, counted apart from those of
Needs you; the rest wait for the next day. One that isn't loaded says "not for Claude", or "for Cursor only" where its
author keeps it so.

**Claude is asked only about what a chat could get** *(my call)*: a repo's skills while Read is on for it, and those of
the repo that a chat works in as that chat starts or gets a message. So no text goes out of a repo whose Read you
switched off, nor of one whose chat you closed.

**One that fits gets a copy** made [like the others](#copies), in the same folder of ours as the repo's other skills. A
chat that works in the repo itself has those from Claude Code. It gets the ones for Cursor in a folder apart,
`~/.cache/agentic-works/repos/4f0c2a1b-1/cursor/git/tools`, with [a switch of its own](#tree), also for a repo that
Repos doesn't list. They are there whatever Read says for that repo, as its `.claude` is, but never in your home folder,
whose `.cursor` is your own *(my call)*. When a skill changes, its copy goes at once if the new text has still to be
checked, and is back when it fits. One that can't be read whole gets no copy, as it can't be checked; an older copy
stays *(my call)*.

**In a worktree** *(my call)* they are the worktree's own `.cursor/skills`, or the main checkout's where it has none, as
Claude Code does with `.claude/skills`. The folder of ours goes by the worktree either way, and so does the line on top:
it sends a skill's commands to the worktree, where the chat works, not to the main checkout. Copies of the main
checkout's are in `cursor-main` in place of `cursor`: of two chats in one worktree one may have begun before it had
skills of its own, and in one folder each would undo the other's. The switch is that of the checkout that has the
skills, one for all chats that use them.

**Which of them are in is the same for every chat** *(my call)*, as all chats share a repo's folder of copies: it is
decided as for a chat that works in none of the repos.

<a id="servers"></a>

## A repo's MCP servers

A server is a program that the repo names, or an address, not words. So it is in the same tree but goes another way.

```
 Sessions   Skills   Rules   MCP   Agents   Commands
 ▾ widgets               3
     browser             5 tools                             (on)
     jira                                                   (off)     grey
     profiler            from Cursor                        (off)     grey
   Acme docs             connected                           (on)
   jira                  yours · connected
```

- **Off until you switch it on** *(Sean)*, each by itself, and apart from the switch that the repo has for its words.
  Few repos have one: on the company's GitHub 3 have an `.mcp.json`, and 3 have one for Cursor.
- **Which are listed**: those in `.mcp.json` at the top of each repo directly in a workspace, then those that only its
  `.cursor/mcp.json` has, marked "from Cursor" *(Sean)*; of a file with more than 100 the first 100 *(my call)*. The two
  write them alike, but for Cursor's own variables (`${env:NAME}`, `${workspaceFolder}`, `${userHome}`), which are put
  right; one with another of these can't be switched on, and says so. Nor can one that needs a variable that isn't set,
  that speaks only SSE, whose headers a program makes (`headersHelper`), whose variables are in a file (`envFile`), or
  whose name has more than 100 characters or a sign that doesn't show. Whether one asks for a sign-in is seen only as it
  is started: then its switch goes back.
- **On hover** a row says what it runs, or its address, and which variables it needs, with those that aren't set; names
  only, never a value. An address is shown whole, as those of your own servers are *(my call)*. What is shown is what is
  started: a sign that doesn't show, such as one that turns a line around, stands there as a question mark in a box, and
  a command isn't taken for a program of ours by its name.
- **Switched on**, it is started once, in the repo's folder, asked which tools it has, and ended *(my call)*. The row
  says "starting…" meanwhile, and a click on the switch stops that *(my call)*. If it answers within 30 seconds, as long
  as Claude Code itself waits for one, the switch is on, its answer is kept, in `~/.cache/agentic-works/repos/servers`
  and until the switch goes off, and the row says how many tools it has. If it doesn't, the switch goes back, the row
  says "didn't start", and on hover why, with the last line that the server wrote. It runs with your environment, as
  your own servers do, and `CLAUDE_PROJECT_DIR` is its repo's folder, wherever the chat works *(my call)*.
- **In a chat it is `widgets-jira`** *(Sean)*, the repo's name and its own, with the workspace's in front where two
  repos have one name. A sign that such a name can't have becomes `-`. A chat has one server of a name, and one that the
  tab gives takes the place of yours (tried).
- **A small program of ours stands in front of it**, as the bridge of note [823](823-company.servers-in-codex.md) does
  for Codex and the filter of note [722](722-secrets.mcp-answers.md) for an answer's secrets. It answers Claude Code's
  start and the list of tools from the kept answer. It starts the server, in the repo's folder, or speaks to its
  address, only when Claude first calls one of its tools in that chat. The server's own list, once it runs, is kept in
  place of the old one, for the chats that start later *(my call)*; where no answer is kept any more, as after the cache
  was emptied, the server is started for its list. The program hides the secrets in what comes back, as the filter does.
  It passes on the server's tools, not its prompts or resources. As a chat ends or the server is switched off, the
  server is ended at once, and by force after 350 milliseconds: Claude Code gives a server half a second (tried).
  Tried with a small one: a chat didn't wait, also with a server that never answers. Given without it, such a server
  held the chat's first message for 30 seconds, and one with a path of the repo in its command didn't start.
- **A chat gets them with a message**, its first or, once a switch was turned, its next (`setMcpServers`, tried). They
  are never among the servers that its process is started with: such a one stays till the chat ends, also after its
  switch was turned off (tried). The message waits until Claude Code has them, which takes no time to speak of, as the
  program in front answers for each.
- **It asks like any other server**: each call is a card, or the answer of one of the two switches for MCP tools in
  Permissions.
- **A switch is for what you saw** *(my call)*: the command, its arguments and variables, or the address, by their
  checksum. If the repo changes them, the switch goes off, and the row says "changed since you switched it on", with
  both on hover. The program in front reads the repo's file itself and doesn't start what differs. What the server's own
  code does can change with each pull all the same: with the switch you trust the repo.
- **In a chat that works in the repo itself** the servers of its `.mcp.json` start with the chat, without a question, as
  Claude Code does by itself (tried). That stays *(Sean)*. They are under "this folder", without a switch; those only
  for Cursor have theirs there as well.

<a id="catalog"></a>

## The company's skill catalog

A company can have its skills behind an MCP server, which Claude searches and fetches from as a task needs them (note
[101](101-agentic-works.md), "A company's skill catalog, one switch" and what follows). Their node in the Skills tab
went with the first part of this design, and is back *(Sean)*: many of the company's skills are those of one repo, and
who works on an app doesn't have that repo.

**The node** is as it was, after the repos' and closed at first:

- **One switch** for all of it, the same choice as the one that its server has in the MCP tab: either tab shows both.
  Off takes the server out of Claude Code and, where the company gives it to them, out of Codex tabs (note
  [823](823-company.servers-in-codex.md)). Beside the switch stands "via Acme docs", the server's name, and before it
  "not connected yet" or "still in Claude Code" where that is so.
- **Its skills** are in their groups, those first that the company file names (`skillList.open`), with a number that
  counts all of a group. A row has the skill's version at its end. There is no file to open, as Claude fetches one when
  it needs it. The tab's search finds them by name, description and group.
- **The list** comes from the address in the company file (`skillList`), with your sign-in, once a window; ↻ and the
  switch ask again, and so does a sign-in where there was no list before it. Until then, and where it doesn't come, a
  line says so: "Loading…", "Couldn't get the list: …". With no address the node has its switch alone. A redirect to
  another server is followed without your sign-in.
- This is so for every company, not only for the one that Sean had in mind *(my call)*.

**What the chat has itself is grey** *(Sean)*. The end of such a row says whose is used, "in server", "in this folder"
or "yours", in place of the version, which stays on hover with the reason. Claude's mark goes from it; Codex's stays, as
Codex tabs get no repo's skills.

- **Two names are compared** *(my call)*, the one of the skill's folder and the one in its file: in the repo whose
  [script](#script) puts its own name in front of each folder's, the catalog has the file's.
- **Only what Claude can start there counts** *(my call)*: a skill, no command; one that is taken, also one for Cursor
  that is in; not one that your settings switch off, nor one that only you start. A repo that is switched off, or that
  you don't have, makes nothing grey.
- **Of more than one** the list names the one in use: this folder's, but where yours of that name is used there; then
  the repos', all that have it; then yours.
- **An old copy of the company's doesn't count** *(my call)*. The company's own command may copy a skill into the folder
  that the chat works in, or a repo may keep such copies, and then the chat's own would never be brought up to date. So
  where a skill's file has a `version` at its top, and the company lists a newer one, the company's row isn't grey, and
  says on hover "/git/widgets has an older one, version 1.0.0." One that has no version there is its author's own.
- A repo that is on counts as soon as it is listed, also for a chat that gets it only with its next start *(my call)*:
  the repo's own node says that.

**Claude is told so in the chat** *(Sean)*. Such a server can say of itself that Claude is to look there first for any
work that isn't trivial, and end its search with how to download what it found. Then Claude downloads the server's
version of a skill that the chat has itself: in three runs of Haiku with such an answer and four requests each, every
time. So beside an answer of that search the tab puts a few words of its own:

```
Agentic Works: this chat already has these skills itself, and here its own go before the server's. Start them with the
Skill tool, by the names below, and don't download the server's:
- calc-fields: start acme-server-calc-fields, from the repository at /git/server
- charts: start charts, one of the user's own
```

With them, Haiku started the chat's own each time in three such runs, and still downloaded the one skill that the chat
didn't have.

- **It is a hook** of the tab's own Claude Code, for that one tool, and the answer stays as it is. Where the
  [secret check](720-secrets.tool-output.md) hides something in the answer, both come (tried with Claude Code
  2.1.321, 2.1.332 and 2.1.351).
- **Which tool that is** the company file says: `codex.skills.search`, which it has for Codex tabs. With none named
  nothing is said *(my call)*, as every answer of the server would have to be read for names.
- **A name counts where it stands by itself** in the answer, as an entry's own does: on a line, behind a bullet, a colon
  or a quote, before a version *(my call)*. So `review` in a sentence isn't taken for the skill of that name.
- **It goes by what the chat has at that moment**: the repos that its process was given, less one that was switched off
  since, the folder that it works in, and yours. Each is named as it is called there: `server:review`, where another
  skill has the plain name before it.
- **An old copy isn't named**, by the versions in the company's list, as in the sidebar: the answer of a search need not
  have any. A chat's start asks for that list too, where no sidebar has. Until it is there, and where it can't be had,
  none is old.
- **Of a repo's words** only such a name is passed on, and only one of letters, digits, `.`, `:`, `_` and `-`, with the
  repo's path.
- **It doesn't catch** a skill that Claude downloads without a search. Codex tabs have a line of their own beside that
  search (note 823), and nothing here changes it.

<a id="open"></a>

## While a chat is open

| What changes | An open chat takes it |
| --- | --- |
| A skill or a command in a repo that it was given: a new one, also the repo's first, a changed one, one that is gone | With its next message |
| A repo's switch, or Read for it in Permissions, which is off once its workspace is taken off Repos' list | With its next message |
| A skill for Cursor is found to fit, changes or goes | With its next message after the answer |
| An MCP server's switch | With its next message |
| A sub-agent; a repo cloned, or its first `.claude` folder; a workspace added | From its next start |
| The switch of the company's catalog | From its next start, as before. What Claude is told beside a search is as of that moment |

- **Before each message** the tab looks whether the copies are still right, makes the changed ones anew and, if there
  were any, has Claude Code read again (`reloadSkills()`), once for each change. The message goes at the latest 2
  seconds later, and without the answer the tab asks again before the next one *(my call)*. A turn that Claude Code
  begins by itself goes by what it had.
- **Claude is told** of a new and of a changed skill with that message, but not that one is gone (tried). If Claude
  still uses it, the answer is that there is no such skill.
- **The last row waits** *(my call)*, since Claude Code takes sub-agents and a new folder's skills only as it starts
  (tried). Starting an open chat again makes Claude read the whole conversation anew at the full price, and a new clone
  would do that in every open chat. A chat starts again by itself when it is closed and opened, when the window is
  reloaded, and when its account or skill pack is changed.
- **The `/` menu** follows: Claude Code says when its commands have changed (`commands_changed`), and the tab passes the
  new list on to the menu. That is one for all Claude tabs of a window, as before: the list that one of them was told
  last.

<a id="script"></a>

### A repo whose skills a script makes

Some repos keep their skills in another folder and have a script copy them into `.claude`, which git then ignores. Tried
with a throwaway copy of such a repo, and its own script:

- **Once the script has run**, all its skills are there: 83 in the list that Claude is told and 11 that only the user
  can start.
- **It runs for the first time while a chat is open**: they come with the next message. That needs a `.claude` folder in
  the repo as the chat starts, such as one with settings that git has. Without one they come with the chat's next start.
- **It never runs**: there are none, and the repo has no node.
- **In a tab that works in a worktree of such a repo** Claude Code takes the main checkout's, until the script runs in
  the worktree too (tried).
- **The rules** that the script makes as well stay out, as every repo's do.

<a id="words"></a>

## What a cloned repo can and can't do

Nothing of it runs or allows anything by itself in a chat that works elsewhere: the chat has [its words only](#copies).
But words can steer. The description that a repo's author gave a skill is in every Claude chat from its start, also in
chats about something else, and Claude goes by it when it picks a skill. What bounds that:

- Only repos that you cloned into your workspaces are loaded; the list shows what each brings, and its switch leaves it
  out.
- How much a repo can put before Claude at a chat's start has a limit: [5% of the context window](#size) for all skills
  and commands, and for sub-agents [those above](#copies).
- What Claude then does is asked about as ever, by the chat's mode and your switches.
- With a skill by the name of one of [the company's](#catalog) a repo takes that one's place: Claude is told to use the
  repo's. The company's row says whose is used, and the repo's switch ends it.
- The run that checks a skill for Cursor has no tools, is told that the text is somebody else's, and gives back only a
  yes or no and a line, which is shown as text. The most that a text could reach there is to be loaded, as those in
  `.claude` are.
- An MCP server that you switched on runs with your rights, as each one does that you set up yourself.

A tab opened in a repo trusts it with more than that, today and with this: the repo's hooks run there, its MCP servers
start, and its environment is set (tried).

<a id="parts"></a>

## Which part does what

The Repos part stays as it is: it already answers `gannet.workspaces`, which Permissions asks for too.

| What | Where, in the Agents part |
| --- | --- |
| Which repos there are, what is in each, and the rules that say which a chat gets | `src/repoSkills.js` |
| What a chat is given at its start; the look before a message; the switches, kept where Permissions keeps a copy's, by the copy's real path, and only what you chose | `src/repoHost.js` |
| The tree: its nodes and rows, the count and the tokens, and what is grey | `src/repoTree.js` |
| The copies: what stays and the line on top, a sub-agent's definition; keeping them right | `src/repoCopies.js`; `src/keepCopies.js` |
| Cursor's: the words, the checksum, the answers' file, the queue of checks; which of them chats get, beside all other names | `src/cursorSkills.js`; `src/cursorChoice.js` |
| The MCP servers: both files, what a row shows of one, the checksum, the kept answers | `src/repoServers.js` |
| Their switches: which are on, the start of one that is switched on, which a chat gets, how its row says it is | `src/serverSwitches.js` |
| One server run: its start, its tools, a call, its end | `src/startServer.js` |
| The program in front of a server | `bin/aw-repo-server.js`, with the bridge's way to an address (`src/mcpHttp.js`) and the filter's hiding (`src/mcpFilter.js`) |
| The folders, the rule and the limit, and the sub-agents, given as a tab's process starts; the look before a message, and the servers with it; the `/` menu's new list | `src/claudeAgent.js` (`_run`, `_look`, `_commands`) |
| The lists' rows; the chat in front; the switches' clicks; the small run (`backgroundClaude`, `runHeadless`) and its count (`counts.js`) | `src/extension.js`, `src/explorer.js` |
| The tree, the grey, the words at a row's end; the switches in the MCP tab; the catalog's node | `src/webview.js`, `src/explorer.js` |
| The catalog's skills, asked for once a window, of Agentic Works' own part, which has the token | `src/extension.js` (`fetchCatalogSkills`); the root's `src/tools.js` (`catalogList`) |
| Which skills a chat has itself, for the catalog's rows and for the words in the chat | `src/repoTree.js` (`ownSkills`), `src/repoHost.js` (`skillsOf`) |
| Those words, and the hook that puts them beside an answer | `src/catalogLine.js`; `src/claudeAgent.js` (`searchHooks`), with the tool's name from `src/extension.js` (`skillSearch`) |

The READMEs, note 101 for the lists, note 710 where it says what a tab is given, and note 823 say what is here.

It was built in four steps, one after the other: the repos' skills, commands and sub-agents with the tree; the skills
for Cursor; the MCP servers; and the company's catalog, with what is grey in it and the words in the chat.

<a id="flows"></a>

## How it flows

**1. A Claude chat starts.**

```
 Chat              Agents part                      Repos part            the workspaces' folders  Claude Code
  |                 |                                |                     |                        |
  |-- message ----->|                                |                     |                        |
  |                 |-- the workspaces? ------------>|                     |                        |
  |                 |<-- /git -----------------------|                     |                        |
  |                 | [no answer: the last one of this window; before the first, or with the        |
  |                 |  part off, no repos]           |                     |                        |
  |                 |-- clones? their skills, commands, sub-agents? ------>|                        |
  |                 |<-- what is there, and what has changed --------------|                        |
  |                 | makes those copies anew, in our own folders          |                        |
  |                 | leaves empty: switched off; Read off; a second copy of a repo                 |
  |                 | [2 seconds for all of it: what is missing by then comes with a later message] |
  |                 | [a skill for Cursor not checked yet: no copy; the check goes on beside it]    |
  |                 |-- start: our folders, the limit at 5%, the repos' sub-agents (words only) --->|
  |                 | [nothing to give: with none of these]                |                        |
  |                 |-- the repos' MCP servers that are switched on, if there are any ------------->|
  |                 |-- the message --------------------------------------------------------------->|
  |                 |<-- the answer ----------------------------------------------------------------|
  |<-- the answer --|                                |                     |                        |
```

**2. A repo gets a skill for Cursor while a chat is open.**

```
 You                    /git/tools/.cursor/skills  Agents part                a small Claude run    Claude Code
  |                      |                          |                          |                     |
  |-- pull: `triage` --->|                          |                          |                     |
  |-- a message ----------------------------------->|                          |                     |
  |                      |<-- anything new? --------|                          |                     |
  |                      |-- triage, its text ----->|                          |                     |
  |                      |                          | [a namesake, or `cursor-only`: not loaded]     |
  |                      |                          | [no "cursor" in it: it fits, at once]          |
  |                      |                          | [another window is at it: left to that one]    |
  |                      |                          |-- can Claude use this? ->|                     |
  |                      |                          |-- the message, which didn't wait ------------->|
  |                      |                          |<-- yes; or no, and why --|                     |
  |                      |                          | keeps the answer by the text's checksum        |
  |                      |                          | [no: grey in the Skills tab, with the reason]  |
  |                      |                          | [no answer: "not checked yet"; tried again]    |
  |                      |                          | makes the copy, in our own folder              |
  |-- the next message ---------------------------->|                          |                     |
  |                      |                          |-- read your skills again --------------------->|
  |                      |                          |<-- done; the commands have changed ------------|
  |<-- the / menu's new list -----------------------|                          |                     |
  |                      |                          | [no answer in 2 s: asked again before the      |
  |                      |                          |  message after this one] |                     |
  |                      |                          |-- the message -------------------------------->|
```

**3. A repo's MCP server is switched on, and used.**

```
 You                   Agents part                an open chat             our program in front     browser of widgets
  |                     |                          |                        |                        |
  |-- browser: on ----->|                          |                        |                        |
  |                     |-- started once, in /git/widgets: which tools do you have? ---------------->|
  |                     |<-- 5 tools ----------------------------------------------------------------|
  |                     | ends it; keeps the answer, and the checksum of what the repo says of it    |
  |                     | [no answer in 30 s, or it ends: the switch goes back; its row says why]    |
  |<-- on · 5 tools ----|                          |                        |                        |
  |-- a message ------->|                          |                        |                        |
  |                     |-- you have it now ------>|                        |                        |
  |                     |                          |-- which tools? ------->|                        |
  |                     |                          |<-- the kept answer ----|                        |
  |                     |-- the message ---------->|                        |                        |
  |                     |<-- may it: open_page? ---|                        |                        |
  |                     | a card, or the answer of a switch in Permissions  |                        |
  |                     |-- yes ------------------>|                        |                        |
  |                     |                          |-- open_page ---------->|                        |
  |                     |                          |                        | [the repo changed it   |
  |                     |                          |                        |  since: not started,   |
  |                     |                          |                        |  and the answer says   |
  |                     |                          |                        |  why]                  |
  |                     |                          |                        |-- start; open_page --->|
  |                     |                          |                        | [no answer in 30 s:    |
  |                     |                          |                        |  the call says why]    |
  |                     |                          |                        |<-- the page -----------|
  |                     |                          |<-- secrets hidden -----|                        |
```

**4. Claude looks for one of the company's skills, and the chat has it itself.**

```
 Claude                Claude Code               the company's server     Agents part
  |                     |                         |                        |
  |-- find_skills ----->|                         |                        |
  |                     |-- may it? --------------------------------------->|
  |                     |<-- yes: a card, or a switch in Permissions -------|
  |                     |-- find_skills --------->|                        |
  |                     |<-- calc-fields, queues, |                        |
  |                     |    how to download -----|                        |
  |                     |-- its answer: the hook for this one tool ------->|
  |                     |                         |                        | which names stand by themselves in it,
  |                     |                         |                        | and which of those does this chat have?
  |                     |<-- calc-fields: start acme-server-calc-fields ---|
  |                     |                         |                        | [none: nothing is said]
  |                     |                         |                        | [it can't be told: the output says why]
  |<-- the answer, and  |                         |                        |
  |    those words -----|                         |                        |
  |-- Skill: acme-server-calc-fields              |                        |
  |-- downloads queues, which the chat doesn't have                        |
```

<a id="checks"></a>

## How it is checked

- **Which repos**: each of the six rules, held and not held; the order; two and three copies of one repo, with and
  without something to load, and switched by hand; a chat that works in, above and below a repo, in a worktree of it and
  in another copy of it; a clone that is still being made; a worktree with and without folders of its own.
- **The copies**: each key that stays and each that goes, one that nobody knows; a top that can't be read, or that is
  written so that two readers see it differently, as with three dashes in a description; the line on top, for a skill, a
  command and a sub-agent; each form of a command and of a file in the text, and the same signs where they mean
  something else (`@types/node`, a mail address, a code block), each with an argument that is empty, ends in a space or
  names a file; a link out of the repo; a changed, a new and a removed file; a copy that something else changed; two
  windows at once; two VS Codes, each with its own. Then each form with the real program: nothing runs and no file's
  words come in.
- **Names**: a skill whose folder and file have two, one and the other the same as yours; a skill and a command by the
  name of a built-in command.
- **Sub-agents**: what stays and what goes; the name with and without a namesake, among yours, Claude Code's own and two
  repos.
- **A tab's start**: the folders, the limit and the sub-agents are given, and none of them when there are no repos; a
  higher limit of the user's stays; Repos answers, answers late, fails, isn't there; a folder that doesn't answer;
  copies that take too long.
- **The look before a message**: asked once for each change, again when there was no answer, not at all when nothing
  changed; a Claude Code without the call is let be.
- **Permissions**: no repo is an added folder; with Read off there are no copies, and with it on again they are back.
- **Skills for Cursor**: each of the four steps, and that a later one isn't reached; one changed text asks again and an
  unchanged one doesn't, in a second copy either; an answer that isn't one, no account, a run that takes too long, two
  windows at once; a skill's text that tells Claude what to answer.
- **MCP servers**: both files, one name in both, each kind of variable, one that isn't set; switched on with a server
  that answers, is slow, ends, writes rubbish; a definition that changes while it is on, also between the look and the
  start; the kept answer and one with other tools; the codebase search's server still there after a switch; a repo that
  goes; one with thousands of servers; one that is written to look like another program; that no value is in an
  argument, a row or the output.
- **The lists**: each line of the tables, each mark; the one switch in three tabs; the words for the chat in front, and
  none for another window's; a repo's words with HTML in them; a click, which opens the repo's own file; what is open
  and a search kept.
- **What is typed** behind a skill's name: at the end for any text and anything typed, among them an `@`, a file, a
  quote that isn't closed and the back quotes; a sub-agent's words are as they were.
- **The catalog**: its node, its groups, and the line where there is no list; the one switch in both tabs, both ways,
  and that a choice made before is kept; asked once a window, and again by ↻ and the switch. Which skills are grey, and
  whose is used: by each of the two names, of a repo that is on, off or not given, of this folder, of yours, one that
  only you start, one that is switched off, one with an older version, the same, a newer one or none. A redirect of the
  list to another server, and a sign-in after there was none.
- **The words in the chat**: each way in which an answer can name a skill, and the same word in a sentence, a longer
  name or an address; answers of a million characters; a name or a path that isn't plain; nothing where there is nothing
  to say, and where it fails. Then with the real program, with and without the secret check, and with small readers.
- **By hand, with the real program and the stand-in**, before the handoff: a repo, trusted and not, with a hook, a
  server, a plugin, a sub-agent of each kind in the [first table](#tried) and a private file named in a skill: none of
  it runs, comes in or allows anything; a switch in an open chat; a server given to one and taken away again; one that
  never answers.
- **By hand in a real VS Code**, on a screen of its own, with made-up repos, the real program and the stand-in: the
  lists at three widths, their switches by real clicks, and a chat beside them through all of the table in "While a chat
  is open".
- **Live**, by Sean: a chat in his own folder knows his repos' skills in the `/` menu, and one of them finds its own
  files; the tree's numbers; a repo switched off in an open chat; the one skill for Cursor in his repos is there or says
  why not; one MCP server on, used and off.

<a id="calls"></a>

## The calls

For Sean to check; the others are marked where they are.

1. **A repo's skills come without their hooks and allowed tools**, and what a text would have had Claude Code run or
   read by itself is left to Claude, who is asked as for anything else. In a tab opened in the repo nothing changes.
2. **A switch works in open chats from the next message.** Sub-agents, and a repo cloned later, come with a chat's next
   start.
3. **A repo with Read off gives no skills.** Its MCP servers have their own switches.
4. **Of two copies of one repo only one is loaded**, until you switch on the other.
5. **The list may take 5% of the context window** in a chat that gets a repo; Claude Code's own limit is 1%.
6. **In a chat that works in the repo itself, your skill still wins** over the repo's of the same name. No setting of
   Claude Code changes that.
7. **Of two sub-agents of one name the repo's is for that repo's files**, as with skills, and yours goes grey. Of two
   commands yours is used.
8. **A skill for Cursor is left out also when you or another repo has one of that name**, not only when its own repo
   has. Its row says so.
9. **A check runs on the Claude account last used**, on Haiku, once for each text that mentions Cursor, and at most 100
   times a day.
10. **Any repo that is on can take the place of one of the company's skills**, by one of its own of that name, and so
    can yours and the folder that the chat works in. Only one whose file says an older version than the company lists
    doesn't, as it may be an old copy of the company's.
11. **A repo that isn't on GitHub counts too**, though the Repos sidebar doesn't list it.
12. **An MCP server is started once as you switch it on**, to see that it works and what it has, and after that only
    when Claude first uses it in a chat. If the repo changes how it is started, its switch goes off.
13. **A repo's skill or command by the name of a built-in command isn't loaded**, such as `compact`, `clear` or `new`,
    which is `/clear` too. Else a repo could take `/compact` from every chat.
14. **What you type behind the name of a repo's skill stands at the end of its text**, also where the text has a place
    for it. Else a text could read a file with it that you didn't name.
15. **Claude is told of its own skills beside one tool's answers**, the search that the company file names, and beside
    no other.

Built on branch `repo-skills`, from local main at `3da71846`, merged locally into main in `0eebce08` and included
in 1.1.63. The company's catalog, and what you type at the end, are from branch `catalog-back`, from local main at
`05b9c4a4`, merged locally into main in `7c8a47c` and included in 1.1.63. The plan that it was built by,
`docs/superpowers/plans/2026-12-29-skills-from-repos.md`, is in git at `b5fe9812`.
