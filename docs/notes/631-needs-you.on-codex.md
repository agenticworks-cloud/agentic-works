# 631 — Needs you on Codex: TL;DRs and verdicts on a machine with no Claude

Back to [600](600-needs-you.md).

**Built on works6b**, from local main at `3e467a91`, merged locally into main in `66db606b` and included in 1.1.50. The
commits: `0373d353` the design, `fe754607` the plan, `8e56b301` Codex with no tools proven, `afacc783` its outside
connection closed, `58f2b15d` the run on Codex, `aed9973c` a test variable renamed, `e773d31b` Teams and Email keep
which model judged, `e30f0c28` this note says what was built, `f14ff189` the final review's five fixes, `f0921c2a`
Sean's "check each binary", `c02ad21f` the check, `b1ed413b` its review's two fixes. What was built, and where it
differs from the design below, is in [Settled while building](#settled-while-building). The plan's last commit is
`b1ed413b` (`git show b1ed413b:docs/superpowers/plans/2026-12-19-needs-you-on-codex.md`); it was deleted after. Not yet
tried live on a machine with only Codex (below). The Agents, Teams and Email READMEs say how it works now:
[Agents](../../parts/agents/README.md), [Teams](../../parts/teams/README.md), [Email](../../parts/email/README.md).

A design, 2026-12-19, from a conversation with Sean on works6b, from local main at `3e467a91`. Approved by Sean the same
day ("approve"). A fresh reviewer read it as a builder would; what that changed is in
[The builder check](#the-builder-check-2026-12-19).
What Sean said or agreed is marked *(Sean)*; what I proposed and he agreed to is marked *(Sean, to my proposal)*; what
I decided is marked *(my call)*, for him to check; what is left to whoever builds it is marked *(builder's call)*. It
changes the Agents part, whose run makes the TL;DRs of [note 630](630-needs-you.ready-ahead.md) and the verdicts of
[note 610](610-needs-you.rules.md); and, a little, Teams and Email, which keep which model judged a row so that their
counts can tell the models apart.

A sure no took a row out of Needs you to a folded list, *Not for you*, whose rows had **Needs me**. That list went on
2026-12-31 ([note 610](610-needs-you.rules.md#no-folded-list-any-more-2026-12-31)); *Why*, *What Sean decided* and *The
builder check* still speak of it.

## Why

Sean asked what model writes the TL;DRs and judges Not for you, then "what if a company uses only codex?" Today the
run is Claude's only. It runs on the Claude profile used last, on Haiku (`backgroundClaude`, `makeItemLines`). With no
`claude` program, no Claude profile and no Claude sign-in, it makes nothing. Note 630 left Codex out on purpose: "Ask
makes Claude chats (note 224), so the lines need a Claude sign-in; without one nothing is made". So a machine with
only Codex gets Needs you on its code rules alone: no TL;DR on a row's hover, and no Not for you, so the badge counts
every row. Tab topics already run on Codex (`headlessCodex`: the smallest model in the Codex catalog, low reasoning
effort), so the way to run a small GPT model headless is there. The case is hypothetical: no company Sean knows of
runs Agentic Works on Codex alone *(Sean: "this is hypotethical")*.

## What Sean decided

- **Codex only where no Claude can run; nothing changes where Claude can** *(Sean, to my proposal: "yes")*. A machine
  with Claude, his own, runs on Claude exactly as today. Codex is not chosen ahead of Claude, and the run doesn't
  follow whichever of the two he used last.
- **Both the TL;DR and the verdict, on the same rules as Haiku** *(Sean, to my proposal)*. Unsure, an answer that
  can't be read, or lines that disagree: the row stays in Needs you, unjudged, as now. The fold never hides a row, and
  Needs me brings one back for good. There's no second switch, and no second set of rules.
- **The counts say which model ran and judged** *(Sean, to my proposal)*, so a model that moves rows wrongly shows up
  as a high Needs me rate.
- **One cap, 100 runs a day, shared** *(Sean, to my proposal)*. The cap is about how many conversations go out to a
  model each day and what they cost, whoever runs them. Each model counting its own 100 would only double it.
- He said "looks good" to the whole, played back (2026-12-19).
- **Each Codex binary is checked before it's used** *(Sean, 2026-12-19, "Check each binary", after the final review
  found that a packaged Agentic Works carries no Codex of its own)*. See *Settled while building*.

## Goals

- A machine with no Claude, but with Codex, gets TL;DRs and verdicts in Email and Teams, as a Claude machine does.
- The run is as safe as Claude's: no tool can run, nothing is kept, the messages never sit in a command line.
- Nothing changes on a machine where Claude can run, its runs, cost and traces included.

## Non-goals

- **Codex ahead of Claude,** or a setting to choose between them.
- **Jira and Confluence,** which still have no runs of their own (note 610's round two).
- **Ask on Codex.** Ask makes Claude chats (note 224). On a Codex-only machine the TL;DR shows on the row's hover only.
- **Codex on a machine with Claude,** when its Claude can't start or a Claude run fails. The choice is the machine's
  (below).
- **Its own cap, switch or pace.** The TL;DR's and the filter's switches, the 2-minute pace per conversation and talk's
  15 minutes are as they are.

## Anti-goals

- **A Codex run that can run a command or read a file.** The prompt holds other people's messages, which may ask the
  model to do things. Claude's run has no tools (`--tools ''`, no MCP servers, no hooks). A Codex run in a read-only
  sandbox can still read any file the user can, so read-only isn't enough: the Codex run has no tool at all, or there is
  no Codex run *(my call)*.
- **The messages in a process's arguments,** where any user of the machine can read them (`ps`). Today's Codex topic
  run passes its question as an argument; this run passes the prompt on stdin, as Claude's does *(my call)*.
- **A bigger bill than a Claude machine's.** One cap, the smallest model, low effort.

## How it works

### Which runs

The choice is by **machine**, not by run *(my call, after the builder check, from his "nothing changes where Claude
can run")*:

- **A machine with Claude** runs every TL;DR on Claude, exactly as today, through `backgroundClaude()`, Haiku and its
  fallback included. When that can't start (its profile signed out, not ready, being removed), the run is a none, as
  today, and never goes to Codex. A lapsed Claude sign-in on Sean's machine doesn't quietly start Codex runs.
- **A machine with no Claude** runs them on Codex. The machine has no Claude when all of these hold *(my call, after
  the builder check)*:
  - no Claude profile in the profiles list;
  - Claude Code isn't signed in on the machine: no login of its own in `~/.claude`, and no `ANTHROPIC_API_KEY`,
    `CLAUDE_CODE_USE_BEDROCK` or gateway in its environment or its user settings.

  AWS credentials alone don't count as Claude: a company running Codex on Bedrock has them. The `claude` program
  bundled with the extension doesn't count either: it's always there. *(builder's call: the exact reads, beside
  `this.meter.canRun()`, which today says yes to AWS credentials alone.)*
- **The Codex runner** is the **Codex profile used last** (`P.lastUsed(list, 'codex')`), else **Codex's own login** on
  the machine, as a plain Codex tab would use. Its own checks apply as for a tab: the profile ready (`profileReady`),
  or the machine logged in and that login not refused. When they fail, a none, whose why says so, for example "no
  Claude on <host>; Codex is not logged in". Rows stay in Needs you, as now.

A run that starts and fails, on either, is a none, as today, and isn't retried on the other *(my call: one row, one of
the day's runs)*.

### The Codex run

`codex exec`, built as the topic run builds it (`headlessCodex`), but with no tab behind it *(builder's call how: a
function from a profile, or none, to a runner, shared with the topic run, is the obvious shape)*:

- **The program and backend** of the profile: its environment (`codexEnv()`, no OpenAI key from the shell), its API
  key, its login, or its Bedrock settings (`codexLaunch` for that profile).
- **The model:** the smallest the profile's catalog offers (`Topic.smallModel`), with `model_reasoning_effort="low"`
  where the model takes it. On Bedrock, the profile's own default model in Bedrock's form, since a small one may not
  be enabled there. If the catalog isn't known yet, no `-m`: Codex's default, and the trace line says so
  *(builder's call whether to read the catalog first instead)*.
- **A model refused:** when Codex says the small model isn't served for this account or profile, the run goes once
  more with no `-m`, the profile's default, counted as another of the day's runs, and that profile's later runs go on
  its default until the window reloads, as Claude's missing Haiku does (`topicNoHaiku`) *(my call, after the builder
  check)*. On Bedrock with no default model, a none that says so.
- **A run that fails** (a timeout, a non-zero exit, an empty answer) is a none, counted, as a Claude run that fails
  is today.
- **No tools:** the shell and every other tool off, no MCP servers, no web search; `approval_policy="never"`;
  `--ephemeral`; `--skip-git-repo-check`; `-s read-only` as well. In the run's own empty folder (`tldrDir`), as
  Claude's run is. Which settings turn every tool off in the Codex version shipped is the builder's to find and to
  test. If none can, there is no Codex run, and the builder says so before going on (anti-goal above).
- **The prompt on stdin** (`codex exec -`), never as an argument.
- **The answer:** what `codex exec` prints on stdout is its last message, as for topics. It is read as Claude's answer
  is: `ItemLines.withoutVerdict`, `tldrLines`, `ItemLines.verdictOf`. The same timeout (`LINES_TIMEOUT_MS`).

### The same question, the same answer

The prompt is `ItemLines.prompt`, unchanged, with the same markers made anew for each call, and the verdict asked only
when the message that put the row there was read whole, as now. The answer is taken, or not, on the same rules: no
lines is a none; no readable verdict, or lines that disagree, is `unjudged: 'no verdict'`, and the row stays up. Teams
and Email get the same `{ lines, count, unit, to, at, verdict?, unjudged? }`, with one more field, `by`: `claude` or
`codex`.

### The counts and the trace

- **Each run is one of the day's 100,** counted just before it starts, as now, and the cap is checked before either
  runner is tried.
- **Which model ran:** the Agents part's run counts carry it (`claude` or `codex`). Teams and Email keep `by` on the
  row's record with its verdict, and count what was judged by model: rows kept up, rows taken out and, until 2026-12-31,
  those moved back with Needs me, a click that came later, from the record *(Sean, to my proposal; how, after the
  builder check: the counts live in those parts, note 610)*. A record from before this change has no `by`, and counts as
  `claude` *(my call)*.
- **The trace line** names the runner and the model, for example "TL;DR of <key>: 2 lines from 5 messages; on Codex
  (gpt-…-mini); verdict: no (share)". Never a message's text or a line's, as now.

### What else changes

- **`perch.itemLinesReady`** checks, in order: the switch, the day's runs, then the machine's runner (Claude's, or on a
  machine with no Claude, Codex's), writing nothing, as now, but, once a day, the hour the day's runs were used up
  ([note 610](610-needs-you.rules.md)).
- **The settings' descriptions** already say "a small model". They stay *(my call)*. The Agents README's paragraph on
  the run, and note 630's *Non-goals* line on Codex, say that a machine with only Codex runs on it.

## Flows

**1. A row lands on a machine with only Codex**

```
 Teams / Email          Agents part                              codex exec            model
      |                          |                                     |                  |
      |-- itemLinesReady ------->| switch on; runs under 100           |                  |
      |                          | machine has Claude? no profile, no sign-in: no         |
      |                          | Codex runner: last Codex profile (else the machine's   |
      |                          |   login), ready? yes (checked here, nothing started)   |
      |<-- ok -------------------|                                     |                  |
      |-- makeItemLines {messages, judge} -->|                         |                  |
      |                          | count runs.<part>.<trigger>, by codex                  |
      |                          |-- exec -, no tools, small model, low effort ---------->|
      |                          |-- prompt on stdin ----------------->|-- ask ---------->|
      |                          |<-- last message (lines + verdict) --|<-- answer -------|
      |                          | lines and verdict read as Claude's  |                  |
      |<-- {lines, verdict: no (share), by: codex} --|                 |                  |
      | record keeps by; row out of Needs you; counted by model        |                  |
```

**2. The failures that matter**

```
 Teams / Email          Agents part                        claude            codex exec
      |                          |                              |                 |
      | [no Claude; Codex not logged in]                        |                 |
      |-- itemLinesReady ------->| Codex runner: not logged in (checked here)     |
      |<-- not ok: "no Claude on <host>; Codex is not logged in"|                 |
      | row stays in Needs you, no TL;DR (as today)              |                 |
      |                          |                              |                 |
      | [no Claude; the small model refused]                     |                 |
      |-- makeItemLines -------->|-- exec -m <small> ------------------------------->|
      |                          |<-- model not served ------------------------------|
      |                          | one more run counted; this profile on its default |
      |                          |-- exec (no -m) ---------------------------------->|
      |<-- {lines, verdict, by: codex}                          |                 |
      |                          |                              |                 |
      | [machine with Claude; its profile signed out]            |                 |
      |-- itemLinesReady ------->|-- backgroundClaude --------->|                 |
      |                          |<-- why: signed out ----------|                 |
      |<-- not ok (as today) ----|   Codex never tried          |                 |
```

## Constraints

- Node, as the Agents part is; no new dependency. The Codex program as the Agents part already finds it
  (`program('codex')`, else the SDK's).
- Tests never run a real `claude` or `codex`, never touch the real `~/.claude`, `~/.codex` or `~/.config/agentic-works`,
  and use made-up names. One exception *(my call, at planning)*: the no-tools proof runs the bundled `codex` program
  against a stand-in server on 127.0.0.1, with a fake key and a temp home, no login, and checks that the request it
  sends carries no tool and that the prompt came on stdin. Without it, "no tools" would rest on reading Codex's help.
  Never `npm test` in `parts/agents` (it runs real logins); its offline tests, and the root `make test`.
- Public repo: no company names, and none of the old product names the repo's name test scans for.

## Settled while building

Where the build chose or found something the design left open, or changed it.

- **One more argument turns the tools off** *(builder's call)*. The `--disable` list was not enough: Codex sent
  `request_user_input` as a tool, and it is not a feature, so no `--disable` removes it. The run adds
  `-c tools.experimental_request_user_input={ enabled=false }`. With it, the recorded request carries no tool at all.
  The key is named `experimental_`, so a later Codex may rename it; the live test then fails and names the tool.
- **Codex sent usage metrics to the vendor after each turn** *(builder's call)*, whatever the model provider. So the
  run adds `-c otel.metrics_exporter="none"` and `-c analytics.enabled=false`. Either stopped what was seen; the
  second stays as well, since a ChatGPT login also sends analytics, which a stand-in run can't show.
- **The quiet arguments, as shipped** (`quietCodexArgs`): `exec --ephemeral --skip-git-repo-check
  --ignore-user-config --ignore-rules --color never -s read-only`, `approval_policy="never"`, `web_search="disabled"`,
  `mcp_servers={}`, the `request_user_input`, metrics and analytics settings above, then `--disable` for each of
  `QUIET_OFF` (`shell_tool`, `unified_exec`, `view_image`, `multi_agent`, `goals`, `apps`, `plugins`, `remote_plugin`,
  `skill_search`, `tool_suggest`, `hooks`, `browser_use`, `browser_use_external`, `in_app_browser`, `computer_use`,
  `image_generation`, `sleep_tool`, `code_mode_host`, `worktrees`), then `-m <model>` and
  `model_reasoning_effort="low"` when given, and last `-` for the prompt on stdin. This is the list of Codex 0.159.0;
  the live test is what says a newer Codex needs more.
- **The no-tools proof also proves nothing leaves the machine** *(my call, after a review)*. The live test runs the
  bundled `codex` against a stand-in server in a network namespace of its own, with only loopback (`unshare -rn`), and
  fails on any name lookup or connection to port 80 or 443. It skips, with its reason, where the bundled Codex is not
  there, where `unshare -rn` can't make a namespace, or where there is no `ip` program. So on macOS or a locked-down
  machine it proves nothing, and the plain tests of the arguments still run. It can't see a connection to a bare IP
  address on another port, which still can't leave the namespace.
- **What counts as having Claude, as built** (`machineHasClaude`). Any of: a Claude profile in the list;
  `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` or a `CLAUDE_CODE_USE_BEDROCK` that isn't `0` or
  `false` in the environment; Connect Claude's key file; the same variables in the env block of
  `~/.claude/settings.json` or `settings.local.json`; Claude Code on Bedrock as the meter reads it; a login in
  `~/.claude` as the meter reads it;
  an `apiKeyHelper` in the settings. AWS credentials alone never count. It reuses the meter's readers and writes no
  new parser. It reads them at each check, which on macOS is the Keychain, cached a few seconds by the meter.
- **The Codex runner is `backgroundCodex()`**, returning `{ exe, env, args(model), model, small, profile, name }` or
  `{ why }`. The program is the machine's, checked (below); the profile is the last Codex profile, checked with
  `profileReady`, else the machine's login (`codexAuth.loggedIn()`, and not refused). `small` is true when the model is
  the catalog's small one: only that one gets the refusal fallback. With no `-m`, low effort as below.
- **The catalog is read before the first run** *(builder's call)*. The window's list is only filled once the Agents
  view opens, so without a read a Teams or Email window would always run on Codex's default. When the window's list is
  empty, `loadCodexModels()` reads it from the file.
- **A refused small model is recognised by the server's words** *(builder's call)*. Codex has no wording of its own
  for it (searched in the bundled binary). `Topic.codexModelMissing` matches the ChatGPT backend's "model is not
  supported when using Codex", the API's "model ... does not exist or you do not have access", and `model_not_found`.
  Another wording gives a plain none, with no retry on the default. Then the run goes once more with no `-m`, counted,
  and that profile's (or the machine login's) later runs skip the small model until the window reloads. On Bedrock the
  default model is used in Bedrock's form and a refusal isn't retried; with no default, a none that says so.
- **The topic run doesn't share the runner yet** *(builder's call)*. `headlessCodex` is as it was, and `backgroundCodex`
  repeats about a dozen lines of its launch setup. Sharing would touch the topic run's arguments, which this change
  leaves alone. It can be folded later.
- **A user's own `config.toml` isn't read** by this run (`--ignore-user-config`), so a custom provider or default
  model of theirs is not used; with no `-m`, Codex's built-in default is. Agentic Works keeps nothing there that the
  run needs: Bedrock goes in as `-c` arguments. One that picks its own provider stops the run (below).
- **The order of the checks:** the switch, the day's runs (the 101st is refused before any runner is looked at), then
  `machineHasClaude()`, which picks Claude's path, unchanged, or Codex's. Every answer carries `by`.
- **The counts' names, as built** *(builder's call, as planned)*. The runs: `runs.<teams|email|other>.<reason|talk>`
  for Claude, as before, and the same with `.codex` at the end for Codex. In Teams and Email, only the rows a model
  judged get `.codex`: `teams.<rule>.codex.down.<kind>`, `teams.<rule>.codex.up`, `teams.<rule>.codex.back`,
  `email.toYou.codex.down.<kind>`, `email.toYou.codex.up`, `email.toYou.codex.back`. `in`, `cleared`, `answered` and
  `unjudged` keep today's names, since they aren't a model's judgment *(my call)*; the cost is that the cleared and
  answered rates can't be split by model. A stored verdict whose `by` is neither `claude` nor `codex` fails its shape
  and is dropped, as any bad shape.
- **The trace wording, as built.** A good run: `TL;DR of <key>: 1 line from 2 messages; on Codex (<model>); verdict:
  no (<kind>)`. With no `-m`: `on Codex (Codex's default model)`. A refused model: `TL;DR of <key>: Codex won't serve
  <model> on <profile name | the machine's login>: <line>; its TL;DRs go on Codex's default model until the window
  reloads`. A why of a machine with no Claude starts `no Claude on <host>; `. Claude's line is as before. Never a
  message's text or a line's.
- **Only Codex's own lines of a failed run are read or said** *(my call, after the final review)*. `codex exec` echoes
  the whole prompt and its answer on stderr, so the trace and the refusal check take only lines that start `ERROR:`,
  `error:` or `warning:`, and never one of the prompt's or the answer's (`codexDiagnostics`); cutting the echo out
  by its `user` and `codex` lines was not enough, as a message can hold those lines too.
- **Each `codex` is checked before its first TL;DR** *(Sean, 2026-12-19, to my proposal: "Check each binary")*. My
  first fix ran only the `codex` in `node_modules`, the one the live test proves; but a packaged Agentic Works doesn't
  ship it (`.vscodeignore`), so a Codex-only machine would never have had a TL;DR outside a dev checkout. Now the run
  uses the `codex` the machine has, as the topic run finds it, and before that binary's first TL;DR it runs it once
  against a stand-in server on 127.0.0.1, with the run's own arguments and model, a fake key, an empty temp home and
  its proxies pointed at a local listener, and nothing real in the prompt. It passes when the request it sends carries
  no tool and nothing tried to reach another host. The result is kept per binary (its path, size, time and version)
  and model, so a Codex update is checked again. A binary that fails, or can't be checked, gets no TL;DR, with a why
  that says so, for example "no Claude on <host>; this Codex (0.160.0) sends a tool, so it isn't used". The live test
  in the repo still proves the arguments on a dev checkout, with the network namespace.
  As built *(builder's call where the bullet above left it open)*:
  - **Where:** `checkCodex({ exe, args, timeoutMs })` in `src/codexCheck.js`, pure of VS Code; the live test's stand-in
    server moved there, and the test uses it. The program is `codexProgram()`, found as `headlessCodex` finds it
    (`agents.codex.executable`, the SDK's, the ChatGPT extension's); none is "the codex program isn't found".
  - **What passes:** it exits 0 within 30 s, at least one request reaches the stand-in, no request's `tools` names one,
    and the proxy listener saw nothing. Its env is only `PATH`, `HOME` and `CODEX_HOME` (the temp home, under
    `~/.cache/agentic-works`), the fake key, the proxy variables and `NO_PROXY=127.0.0.1,localhost`; its prompt is
    "say ok". A run past 30 s is killed with its process group. The bundled 0.159.0 passes; with the
    `request_user_input` setting or `--disable shell_tool` taken out, it fails, naming the tool.
  - **The why's wording:** the tools by name, so "this Codex (0.160.0) sends a tool: exec_command, so it isn't used";
    else "tried to reach another host", "didn't answer the check" (it ended without a request), "didn't end the check
    in 30 s; stopped", "couldn't be checked: …" (it couldn't start, exited non-zero, or sent what couldn't be read).
  - **The cache:** each result keyed `{ path, size, mtimeMs, version, model }`, in globalState `agents.codexChecks`,
    the last 20. `version` is what `codex --version` says, asked before each run (bounded at 10 s), so a launcher whose
    own file doesn't change is still checked again after an update. A pass or a misbehaving binary is kept for good; a
    timeout or "couldn't be checked" only for the window, so a reload, or a slow moment gone, tries again.
  - **`perch.itemLinesReady`** runs nothing: it finds the result for the program's path, size, time and the model the
    run would take, at the version this window last heard it say, if that was in the last 10 minutes; a fail is not
    ok, with the none's why. None yet, or no version heard that lately, is ok, and `makeItemLines` asks the version
    and checks first: the same version gives the kept none without a check; another, a new check. So a fail kept for
    a launcher whose own file stays the same through an update doesn't shut it out for good, since Teams and Email
    don't claim a row while `itemLinesReady` isn't ok *(after the task's review)*. Rows at once share one check. The
    refused-model fallback, on Codex's default, is another model, so another check.
  - **Not one of the day's runs;** one output line when a check runs: `Codex check of <program> (<version>) on
    <model>: passed`, or `failed: <why>`.
- **A `config.toml` that picks another provider stops the run** *(my call, after the final review; narrowed after its
  re-review)*: `--ignore-user-config` would send the messages elsewhere. A provider that is the one the run uses is
  fine: `amazon-bedrock` on a Bedrock profile (its settings go in as `-c`, which win anyway), and `openai` with no base
  URL of its own on a ChatGPT or API run. Anything else, or a base URL for the run's own provider, is a none: "Codex's
  config.toml picks its own provider, which this run doesn't follow". As built (`codexOwnProvider(home, { provider })`):
  on a Bedrock profile both of Codex's Bedrock ids, `amazon-bedrock` (Mantle) and `amazon-bedrock-runtime`, are the
  run's own, whichever endpoint the profile takes: Agentic Works' default is the runtime one, and a Codex user on
  Bedrock usually picks `amazon-bedrock`, which the run's `-c` overrides *(after the task's review)*. A base URL, or
  one inline table, under either id's `model_providers` stops a Bedrock run. On an `openai` run a top-level
  `openai_base_url`, `chatgpt_base_url` or other `*base_url` stops it; `model_providers` as one inline table stops any
  run, its URLs can't be told apart; another provider set out but not picked doesn't. The run is on Bedrock only on an
  Agentic Works Bedrock profile: a machine whose Codex is on Bedrock through its config.toml alone, with no such
  profile, falls to the machine's Codex login, an `openai` run, which its `model_provider = "amazon-bedrock"` stops.
  It needs a Bedrock profile.
- **No meter counts as having Claude** *(my call, after the final review)*: with nothing to tell by, it fails safe,
  and never runs Codex.
- **With no `-m`, low effort where the catalog's default model takes it** *(my call, after the final review)*;
  otherwise none.

## Left to the builder

Each is settled; see [Settled while building](#settled-while-building).

- How the topic run and this run share the Codex runner: they don't yet. `backgroundCodex()` stands beside
  `headlessCodex`.
- The settings that turn every Codex tool off: found and tested, `quietCodexArgs` with `QUIET_OFF` and the
  `request_user_input`, metrics and analytics settings. The planned list held, with those added.
- Whether to read the Codex catalog before the first run: it is read when the window's list is empty.
- The exact reads that say whether the machine has Claude: listed above.
- The counts' key names by model, and the trace line's exact words: as planned (`.codex` after the rule; only
  `down.<kind>`, `up` and `back`), and the trace as above.

## How it was checked

- **Tests,** all passing on works6b, with stand-ins for `claude` and `codex`, and a temp home (plus the bundled `codex`
  against a stand-in server, in the live test and the check's own test):
  - with no Claude: the run goes to Codex, on the small model, low effort, the prompt on stdin (not in its
    arguments), every tool off; the lines and verdict are read as Claude's, with `by: 'codex'`;
  - the cap counts it, and the 101st run is refused before either runner is looked at;
  - a refused small model gives one more run, counted, on the default, and that profile's later runs skip the small
    one;
  - a machine with Claude never starts `codex`: not when its profile is signed out, and not when a Claude run fails;
  - AWS credentials alone, with no Claude profile or sign-in, count as no Claude;
  - no Claude and no Codex: one none that says both;
  - Teams and Email keep `by` on the record, count what was judged by model, and read a record with no `by` as `claude`.
- **Live, on Sean's word, not done yet:** a VS Code profile with only Codex signed in, a test email and a test chat; the
  rows get TL;DRs, and a notice leaves Needs you; the Agents output names Codex and its model.

## The builder check (2026-12-19)

A fresh reviewer read the first draft as a builder would, with the code. What it asked, and what changed:

- **Teams and Email do change.** The draft said they don't, yet asked for moved-down and Needs me counts by model,
  which those parts keep, and a Needs me click comes later, from the record. Now they keep `by` on the record
  (*The counts and the trace*).
- **The choice is the machine's, not the run's** *(my call)*. The draft sent a run to Codex whenever
  `backgroundClaude()` couldn't start, so a lapsed Claude sign-in on Sean's machine would have started Codex runs,
  against his "nothing changes where Claude can run". Now a machine with Claude never runs Codex.
- **What counts as having Claude** *(my call)*. "No claude program" never happens, since the extension carries one,
  and with no profile `this.meter.canRun()` says yes to AWS credentials alone, which a company on Codex's Bedrock has.
  So the draft's target machine would have tried Claude, failed and made nothing. Now: a Claude profile, or Claude
  Code's own sign-in, and AWS credentials alone don't count.
- **A small model Codex won't serve** *(my call)*: one more run, counted, on the default, remembered per profile, as
  Haiku's is.
- **The diagrams:** the ready check's switch and cap, the machine's own Codex login, the checks made without starting
  `codex`, and the failures (a refused model, a Codex run that fails) were added.
