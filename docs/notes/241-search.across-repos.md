# 241 — Codebase search across your repos, set up by itself

Proposal, 2026-12-06. Status: design approved by the owner the same day; step 1, the test, done 2026-12-07, its results
under [Step 1](#step-1-the-test). It decided: MiniLM 8-bit by meaning alone, with 8-bit stored vectors; the tool goes
on, so steps 2 and 3 follow; and step 4's file list is built, on by default. Step 1's plan is deleted; the last commit
holding it is 028e03af (`git show 028e03af:docs/superpowers/plans/2026-12-06-codebase-search-test.md`; no PR: built on
`works4` from `main` at `ecd40af5`, merged locally into main in `b30d30bf`, included in 1.1.38).
Written against Agentic Works 1.1.37:
"today" below is that code. Follows [note 240](240-search.codebase-indexing.md), which built codebase search (the
README's [Codebase search](../../parts/agents/README.md#codebase-search) describes it), and changes six of its rules
([What changes in note 240](#what-changes-in-note-240)). Decisions are marked *(owner)*, the owner's in the conversation
of 2026-12-05 and 06, or *(my call)*, mine, for the owner to check. A builder read an earlier draft and asked seven
questions; the answers are in place. Step 3's rules for branch switches and worktrees were added 2026-12-07, after the
owner asked about them; all are my calls (built on `works4` from `main` at `41e27b4b`, merged locally into main in
`7f50b74b`, included in 1.1.38). On 2026-12-08 the
owner asked for search to be turned on and off per workspace and per repository, from the repo's tab: Switches, in
step 3, replaces the skip list and note [520](520-repo-tab.panel.md)'s stage 2. The same day the
owner chose to build step 3 before step 2, on the search the machine already has; it is built in two stages
([Building it](#building-it)), both now built on `works4` from `main` at `cb5c9773`, merged locally into main in
`cdf0183` and included in 1.1.38. Step 4 (the file list) merged locally into main in `3616dc60` and included in 1.1.42.
On 2026-12-18 a search across repositories was found to read the whole vector store for each copy, and fixed ("Found on
2026-12-18", under [Building it](#building-it)), built on `works2` from `main` at `24642c20`, merged locally into main
in `c480e993` and included in 1.1.49. On 2026-12-19 a search across every repository was made to take about a second,
each copy's vectors kept in a file the search maps ("Made fast on 2026-12-19", under [Building it](#building-it)),
built on `works2` from `main` at `15247dbd`, merged locally into main in `9a36af2c` and included in 1.1.50. Step 2, the
search pack, is not built as of 1.1.54: search by meaning is still note 240's pip install.

## Why

Codebase search gives Claude and Codex tabs a `codebase_search` tool ([note 240](240-search.codebase-indexing.md)). On
the machine this was written on it is on, and the tabs barely use it. The last 30 days of Claude tabs there:

| | |
| --- | --- |
| Sessions | 1,044 |
| Shell commands starting with `grep` or `rg` | about 13,000 |
| `codebase_search` calls | 20, in 3 sessions (2 of them tests while writing this) |

Two reasons:

- **It searches the wrong place.** The index covers the window's workspace folders. 464 of those sessions ran in a
  window whose folder is not a repository, while the work happened in repositories elsewhere (under `/git`). The tool
  could not have found their code.
- **The agents don't reach for it.** In a repository opened as the window's own folder, where the index did cover the
  code, the tool was offered in 384 sessions and called in 2. Note 240 found the same on its first test repository:
  the tool cost Claude steps and tokens for no change in the answers, and a stricter description did not help ("the
  description is a weak lever").

And search by meaning is a second step today: a command that builds a Python environment with pip from PyPI and
downloads the model from Hugging Face, about 300 MB, on a machine that must have Python 3.8 or newer. Behind a
company's proxy any of that can fail.

The owner wants indexing used as much as possible, by people coming from Cursor in particular, without giving someone
with several huge repositories a bad first impression: a machine busy indexing right after they turn search on.
*(owner)*

## Goals

1. Search covers the repositories the user works in: the checkouts in the workspaces the Repos sidebar lists.
   *(owner)*
2. Turning search on, in the walkthrough, is the only step. The runtime and the model arrive, and indexing starts and
   finishes, by themselves. *(owner)*
3. Nothing comes from PyPI or Hugging Face, and search by meaning needs no Python of the user's: Agentic Works
   publishes its own pack. *(owner)*
4. Whether search helps the agents is measured, on the owner's own most-used repositories, before most of this is
   built; the file list with each message (step 4) is adopted only if it helps. *(owner)*

## Non-goals

- Windows: the installer does not support it.
- Remote-SSH servers, the installer's next iteration
  ([note 810](810-install.installer.md)). Nothing here should block them: the pack is
  fetched per platform, and the indexer runs where the extension runs. *(my call)*
- A search for people in the editor; replacing grep; any cloud embedding. Note 240's rules stand.

## Anti-goals

- A machine that turns slow or noisy after search is turned on: a CPU spike at first run, or after branch switches in
  several repositories. Indexing everything may take hours; that is fine. *(owner)*
- Updates that grow: the .vsix stays one file of about 11 MB. *(owner: first "inside every .vsix", changed once the
  measured size was about 150 MB per .vsix, downloaded again with every update)*
- Anything added to a message that the user cannot see, or that holds a message up.
- Search hits in the prompt's prefix (system prompt, tools): note 240's rule stands.

## The order of the work *(owner)*

1. **The test.** It decides the model and whether step 4 is built. If neither the tool nor the file list beats grep
   alone, stop and take the numbers to the owner before steps 2–4.
2. **The search pack**, replacing the pip install.
3. **One indexer for the machine, and search across repositories.**
4. **The file list with each message**, if step 1 showed it helps.

Each step ships on its own.

On 2026-12-08 the owner moved step 3 ahead of step 2. Until the pack lands, step 3 runs on the search the machine
already has: keywords on the machine's own Python, and meaning where today's install is there. *(owner)* Since then
step 3 came in 1.1.38, and step 4, but for its counts, in 1.1.42; step 2 is not built yet.

## Step 1: the test

Throwaway scripts outside the repository. The results, and what they decided, are written into this note.

**Repositories.** Agentic Works and two others of the owner's most-used repositories (by step 3's reflog count), each
at one pinned commit.

**Questions.** About ten per repository, by note 240's Phase 0 rules: identifier-known and meaning-only, the
meaning-only ones worded without the code's own terms, three or four without any of its distinctive words, each with
the files that answer it. Plus a few real ones from the owner's own past tab messages, with the files the agent ended
up reading as the answer. *(my call: real wording is the better test)*

**Where the tabs run.** *(my call)* Two places:

- **Inside the repository**, searching its index alone: today's case.
- **From a folder that is not a repository**, searching an index of the owner's 10 to 15 most-used repositories the
  way step 3 will (every repository ranked together, copies counted once), with the meaning-only questions only. This
  is the case of the 464 sessions above, and it can go either way: grep is weaker from outside a repository, but in
  note 240's twelve-folder test other folders' documents pushed answers out. The test's scripts simulate step 3's
  scope; nothing of step 3 is built for it.

**A. Retrieval alone, no agent, no tokens.** Recall at 5 and at 10 of the answering files, in both places, for:

- keywords alone (BM25);
- today's MiniLM, through fastembed, by meaning alone. That is what a search does today once nine sections in ten have
  vectors: the code (`Index.search`) picks one ranking or the other. Note 240 proposed fusing them; that was not built.
- an 8-bit copy of MiniLM, quantized here from the same model and run by our own code through ONNX Runtime, the way
  step 2's pack would run it. The same code on the full-size model must match fastembed first (a cosine of 0.999 or
  more on every text tried);
- two static embedding models, `minishlab/potion-base-8M` and `minishlab/potion-retrieval-32M` (a looked-up vector
  per token, averaged: no network to run, roughly a hundred times less CPU than MiniLM);
- each model also fused with keywords: reciprocal rank fusion (k = 60) of the two rankings. *(my call: cheap to try,
  and step 3 would adopt it if it wins)*

For each, also: sections a second on one core at the lowest priority, the pack's size, and the index's size with
full-size and with smaller stored vectors. *(my call: the candidates)*

**B. The agents.** For the model A picks, three arms:

- search off: grep alone;
- the tool;
- the tool plus the file list: step 4's list, made by a script and added the way step 4 would add it.

Claude tabs run every question three times per arm and place; Codex tabs once per question and arm, inside the
repository only. That is about 450 Claude sessions and 90 Codex ones, each a short task. *(my call)* **Account and
spend:** the Claude runs use the owner's own Claude subscription, the account the design session ran on, with no cap
set: the owner says when it is too much. *(owner)* The Codex runs use the Codex login already on the machine. *(my
call)* Count turns until the right file, files read, input tokens, the share read from the cache, and whether the
answer is right, and report the spread between runs.

**What counts as a win.** *(my call)* One arm beats another when:

- on meaning-only questions, it gets the right answer more often, or as often with fewer turns or fewer tokens by more
  than the spread between runs;
- and on identifier-known questions it is no worse: no fewer right answers, and no more turns or tokens beyond the
  spread. That is where note 240 saw the tool cost steps.

**What decides.** *(my calls: the thresholds)*

- **The model:** the cheapest to run, by meaning alone or fused, whose recall at 5 on meaning-only questions is within
  5 points of today's MiniLM by meaning alone, in both places; else today's, fused if that is better. The cheapest is
  the one with the most sections a second, then the smaller pack; of its two ways, by meaning alone or fused, the one
  with the higher recall at 5 over all questions, both places together.
- **Smaller stored vectors:** the smallest that loses no more than 1 point of recall at 5 on meaning-only questions, in
  both places.
- **The tool:** if neither the tool nor the tool plus the list beats grep alone, in either place, stop here and take
  the numbers to the owner.
- **The file list:** built (step 4), and on by default, if the tool plus the list beats the tool alone in either place.
  Else step 4 is not built, and the rule against adding to messages stands.

**How step 1 runs.** *(decided in planning, 2026-12-06: my calls)*

- **Scratch:** `/tmp/n206` holds the scripts, the questions, the test's indexes (in a cache of their own), copies of
  the models, the runs and the results, so nothing the machine's own search uses is written. `/tmp/n206-work` holds
  the clones and the empty folder the outside place's tabs start in, and nothing else. Results go into this note at
  two checkpoints, after A and after B. This machine empties `/tmp` at boot, and of what has gone 30 days unused, so
  `~/n206-step1` keeps a copy of `/tmp/n206`: all of it but the Python environment, the indexes and the downloaded
  models. The clones and the indexes are made again from it, as its README says.
- **Repositories:** ranked by step 3's reflog rule, a repository's copies counted together. Agentic Works and the
  next two by that count are the inside place's; they and the next twelve make the outside place's index. Each is
  cloned with `git clone --shared` from its main checkout, at its HEAD when the test starts, so the source checkouts
  are not touched. A clone that fails, or whose keyword index cannot be built, is skipped for the next in line.
- **The search the test uses:** today's indexer, with each candidate model as its embedder: by meaning as
  `Index.meaning` searches, by keywords as `Index.keywords`, fused by reciprocal rank fusion of each one's top 50
  files. From outside, hits from several repositories are merged as today's server merges folders: by meaning, by
  score; by keywords, a repository at a time, the most-used first. How step 3 merges them stays its builder's. The
  query, in A and for the file list, is the question as asked in that place, without the answer instruction.
- **The agents' search server:** today's, its search swapped for the test's, with the model and way A chose, at
  full-size vectors (the stored-vector rule keeps any loss within a point). It neither updates nor embeds: the indexes
  are built before the runs. Its status text leaves out where the indexes are: they are in the test's scratch folder,
  which holds the answers.
- **Claude:** `claude -p`, the Claude Code the owner's tabs run (2.1.337), not an older one on the PATH that cannot run
  the model, on this session's model (Opus 5.5) at effort max, with the project's own settings and CLAUDE.md files, the
  same in every arm. It starts without the owner's user settings and without the inherited gateway variables, so it
  signs in with the profile's own login (the owner's subscription) and skips the gateway, the owner's hooks and the
  plugins the owner enabled (the owner's call, 2026-12-06). Claude Code's built-in plugins and skills load in every arm.
  A run's tool is proven by the test server's own log, since Codex leaves no trace of a server that failed. MCP servers
  come only from the test's own configuration (`--strict-mcp-config`). Allowed (`--permission-mode dontAsk` denies what
  it does not treat as read-only): Read, Grep, Glob, read-only shell commands (grep, rg, git grep, git log, git show,
  ls, cat, head, tail, sed -n, wc, nl), and the two codebase tools in the arms that have them; from outside, the clones'
  folder is added to the folders it may read. Claude Code also ran, without a denial, some commands it treats as
  read-only that are not on the list (git ls-files, git rev-parse, git status, find, echo), and had compound commands (a
  `cd` first, say) denied; each such run still answered. The rule is the same in every arm, and a denied call is a turn.
  Its Agent tool is not on the list, so a sub-agent it tries to start is a denied call. No session is saved; 15 minutes
  at most a run; four at a time.
- **Codex:** the Codex bundled with Agentic Works (0.159), on the machine's login, settings and plugins, at the
  machine's effort (ultra), in a read-only sandbox, no session saved (`--ephemeral`), 15 minutes at most a run, two at
  a time. It reads its plugins' skills first, in every arm. Its sub-agents cannot start without a saved session: a try
  leaves a line in its stderr, and the run goes on alone.
- **Order and spend:** the runs go in a shuffled order. The owner is told the number of runs and their summed cost, as
  Claude reports it, after a smoke run of one question in every arm, after the first 100 Claude runs, and whenever a
  usage limit is hit. Afterwards every clone is checked unchanged.
- **The prompt:** the question, then "Answer with the file that does this, as a path relative to its repository, and
  its line range. Do not change any file." From the outside place it starts "In the <name> repository:" and says where
  the repositories are.
- **The file list** (the third arm): the tool's own search, five hits, as `path:start-end` lines in a
  `<codebase_hits>` block after the prompt, under the line "Files codebase search matched to this message (they may be
  wrong):". Paths as the tool writes them: relative inside, absolute from outside. The lists are made once, before the
  runs.
- **What is counted.** Claude's turns are its replies; Codex's, its tool calls. Turns to the right file: up to the first
  that opens an answer file (Read, or a shell command that prints it); a call that was denied or failed is a turn, not
  an opening, and the results give the denials per arm. *(my call)* A shell command's relative paths are read from the
  folder Claude Code's shell is in, which carries from one call to the next as Claude Code carries it: after a command
  that exited 0, it is where the command ended if that is inside the run's folders, and the start if not; after a
  command that failed, or exited 1 as grep does when it finds nothing, it stays where it was. Files read:
  distinct files so opened, in the 15 repositories only, so Codex's reads of its skills are left out, and only files
  that are there: a command that silenced a printer's error on a missing file opened nothing. Turns and tokens count
  every call. Tokens: input with cache reads and writes, and output; the cache share is cache reads over input. Right:
  the last message names an answer file by its path in the repository, written relative, absolute, or after the
  repository's name, even one it names in passing; whether the first file it names is an answer ("right first") is
  reported beside it. A run that times out, lacks the tool in an arm that has it, ends without an answer, or leaks (its
  file tools reached `/tmp/n206`, where the answers are) is run again, twice at most, and otherwise reported as failed,
  never counted. A usage limit pauses the runs instead: they wait 10 minutes at a time until it lifts, and it costs no
  attempt.
- **More than the spread:** a difference counts when its 95% bootstrap interval over questions, and the runs within
  them (2,000 resamples), leaves out zero. In the win rules, turns are a run's turns in all (turns to the right file
  are reported beside them) and tokens are input plus output. "As often": the interval of the difference in right
  answers does not lie wholly below zero. "No worse": no interval shows fewer right answers, more turns or more
  tokens. The outside place has meaning-only questions only, so its wins rest on those. Each agent is judged on its
  own runs, and a win for either counts.
- **Questions:** per repository, four identifier-known and six meaning-only, three of those with no terms. A
  meaning-only question shares no word with its answers' paths; a no-terms one shares no word of four letters or more
  (stop words aside) with its answer files' text; every answer is a file the index holds at the pinned commit. A script
  checks all three, comparing stems, as the keyword index matches them, so "shares no word" means what a keyword search
  could match. *(my call)* An identifier-known question puts the name it asks about in backticks, and the script checks
  that an answer holds it. The answers are the file a reader would want first, and at most two more that answer it as
  well. *(my call)* A question is used only if every file that does what it asks, at the pinned commit, can be listed:
  at most three, all indexed. Grep finds files the index does not hold, so an answer left off the list would be scored
  wrong and would favor the tool; a question an unindexed file also answers is reworded until only listed files do.
  Plus up to three real questions per repository from the owner's past messages to tabs, found in the transcripts on
  the machine, the answer being the files the agent then read and used, checked by hand. *(my call)* They may come
  from any session whose agent read the repository's files, not only those started in its folder: the owner starts
  tabs elsewhere. A repository gets only the real questions its transcripts hold under these rules, however few, and
  none is invented. A real question counts as meaning-only if it passes the meaning-only check, else as
  identifier-known. The questions stay in the scratch folder; this note gets counts and scores.
- **Speed:** 2,000 sections from the three repositories, one thread, the lowest priority, with nothing else of the test
  running, after a warm-up. MiniLM run by our own code is timed as well: it is what step 2's pack would run.
- **Sizes:** stored vectors at 32-bit, 16-bit, and 8-bit with a scale per vector, their size worked out from the
  counts. A pack's size: 17 MB of Python, the libraries it needs zipped (ONNX Runtime, NumPy and tokenizers for
  MiniLM; NumPy and tokenizers alone for a static model), and the model zipped.

**Results: retrieval.** *(2026-12-06; scored again 2026-12-07 on the questions the agents were asked: four had been
reworded after the first scoring, until only listed files answer them)*

- **The questions:** 31, over the three inside repositories (Agentic Works, a security tooling repository and a Teams
  chat extension): 13 identifier-known, one of them real, and 18 meaning-only, 9 of those with no terms. One real
  question in all: the transcripts held few where or how questions whose right files could all be listed (at most
  three, all indexed).
- **The places:** inside, each question searched its own repository's index; outside, the 18 meaning-only ones,
  each starting "In the <name> repository:", searched all 15 repositories' indexes, merged as today's server merges
  folders.
- **Recall** is in points: the share of a question's answer files among the first 5 or 10 files, averaged over the
  questions. One meaning-only question is 5.6 points.

| Search | Inside, meaning-only @5 | @10 | Inside, identifier-known @5 | @10 | Outside, meaning-only @5 | @10 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Keywords (BM25) | 22.2 | 22.2 | 69.2 | 91.0 | 11.1 | 11.1 |
| Today's MiniLM, by meaning | 27.8 | 38.9 | 67.9 | 80.8 | 5.6 | 11.1 |
| Today's MiniLM, fused | 22.2 | 22.2 | 75.6 | 96.2 | 16.7 | 16.7 |
| MiniLM 8-bit, by meaning | 27.8 | 44.4 | 52.6 | 78.2 | 5.6 | 11.1 |
| MiniLM 8-bit, fused | 22.2 | 22.2 | 75.6 | 96.2 | 16.7 | 16.7 |
| potion-base-8M, by meaning | 22.2 | 44.4 | 61.5 | 80.8 | 11.1 | 11.1 |
| potion-base-8M, fused | 22.2 | 33.3 | 69.2 | 87.2 | 5.6 | 16.7 |
| potion-retrieval-32M, by meaning | 27.8 | 27.8 | 57.7 | 76.9 | 0.0 | 5.6 |
| potion-retrieval-32M, fused | 22.2 | 27.8 | 79.5 | 91.0 | 11.1 | 16.7 |

- Few meaning-only questions find their answer in the first five: inside, today's MiniLM scores 27.8 at 5, five
  questions' worth, and keywords 22.2; outside, 5.6 and 11.1.
- Fusing with keywords helps identifier-known questions: at 5, 75.6 for both MiniLMs and 79.5 for
  potion-retrieval-32M, against 69.2 for keywords alone; at 10, 96.2 for both MiniLMs, against 91.0. On meaning-only
  questions inside it costs the MiniLMs 5.6 points at 5, down to keywords' own 22.2, and 16.7 or 22.2 at 10. From
  outside, fused, they score 16.7 at 5, more than either way alone.
- The two MiniLMs fused score alike in every column: their rankings differ, their recall does not.

Two things change from inside to outside: the question is asked from outside, starting "In the <name> repository:",
not bare, and all 15 repositories are ranked together. Each alone, on the meaning-only questions, at 5 / 10:

| Search | Own index, bare (inside) | Own index, from outside | All 15, bare | All 15, from outside (outside) |
| --- | ---: | ---: | ---: | ---: |
| Keywords (BM25) | 22.2 / 22.2 | 16.7 / 22.2 | 11.1 / 11.1 | 11.1 / 11.1 |
| Today's MiniLM, by meaning | 27.8 / 38.9 | 11.1 / 27.8 | 5.6 / 16.7 | 5.6 / 11.1 |
| MiniLM 8-bit, by meaning | 27.8 / 44.4 | 11.1 / 27.8 | 5.6 / 16.7 | 5.6 / 11.1 |

- **The wording** alone, in each repository's own index, costs both MiniLMs 16.7 points at 5 (27.8 to 11.1) and
  keywords 5.6 (22.2 to 16.7). Ranking the other repositories in after it costs one question's worth more at 5 (5.6
  points), for keywords and both MiniLMs, so the whole outside drop at 5 is 22.2 points for the MiniLMs and 11.1 for
  keywords. Taken the other way round, the other repositories alone already cost that much at 5 (below), and the
  wording then costs nothing more. At 10, after the wording, the others cost the MiniLMs 16.7 points more (27.8 to
  11.1).
- **The other repositories:** the bare question, ranked with all 15, loses 22.2 points at 5 by meaning (27.8 to 5.6),
  as much or more at 10 (38.9 to 16.7; MiniLM 8-bit 44.4 to 16.7), and 11.1 by keywords, at 5 and at 10 (22.2 to
  11.1). Ranking repositories together does push answers out, as in note 240's twelve-folder test. That is what the
  outside place is for ("Where the tabs run"), and step 3 builds on that answer.

| Model | Sections a second | Pack, MB | Stored vectors inside, 32 / 16 / 8-bit, MB | Outside, MB |
| --- | ---: | ---: | ---: | ---: |
| Today's MiniLM (fastembed) | 17.8 | 141.3 | 30.1 / 15.0 / 7.6 | 104.5 / 52.2 / 26.4 |
| MiniLM, our own code | 15.6 | 141.3 | as today's | as today's |
| MiniLM 8-bit | 40.6 | 79.2 | 30.1 / 15.0 / 7.6 | 104.5 / 52.2 / 26.4 |
| potion-base-8M | 58,402 | 62.3 | 20.1 / 10.0 / 5.1 | 69.7 / 34.8 / 17.7 |
| potion-retrieval-32M | 47,618 | 150.2 | 40.1 / 20.1 / 10.1 | 139.3 / 69.7 / 35.1 |

- Speed: 2,000 sections from the inside repositories, one thread, the lowest CPU and I/O priority, after a warm-up.
  The static models took 0.03 and 0.04 seconds for all of them.
- A pack: 17 MB of Python, the libraries zipped (ONNX Runtime, NumPy and tokenizers 45.2 MB; NumPy and tokenizers
  alone 18.2 MB), and the model zipped. The libraries leave out the bytecode (`__pycache__`) Python wrote as it
  installed and imported them: the wheels a pack is built from hold none. The keyword indexes take 83.6 MB inside and
  369.0 MB outside. Stored vectors are worked out from their counts, the 8-bit ones with a 4-byte scale each. MB of
  2^20 bytes.
- MiniLM 8-bit is quantized per channel, here, from the same model, and run by our own code through ONNX Runtime: a
  cosine of 0.989 or more with today's vectors on every text tried. Quantized per tensor, as the plan first had it, it
  fell under the plan's own check of 0.95 (0.877 at worst), so step 2's pack must quantize per channel too. Our own
  code on the full-size model gives fastembed's vectors (a cosine of 0.99999994 or more), so it was timed, not scored
  again.

**What A decided,** by the rules in "What decides": **MiniLM 8-bit, by meaning alone, with 8-bit stored vectors.**

- **The model.** A candidate's meaning-only recall at 5 is at least today's MiniLM by meaning less 5 points, in both
  places: 22.8 inside and 0.6 outside. Two pass, both by meaning: today's MiniLM and MiniLM 8-bit. Every fused way
  falls under inside (22.2 each), and each static model by meaning misses by one question: potion-base-8M inside
  (22.2), potion-retrieval-32M outside (0.0). Of the two, MiniLM 8-bit is the cheaper: 40.6 sections a second against
  17.8, and a pack of 79.2 MB against 141.3. A 5-point margin under a 5.6-point question means a candidate may lose
  no question at all: the static models missed by one question each, at 58,402 and 47,618 sections a second, over
  1,000 times MiniLM 8-bit's 40.6, and potion-base-8M's pack is smaller (62.3 MB against 79.2). The owner may overrule
  the margin when step 2 is planned.
- **Its way:** by meaning alone, the only one of its two that passed. Fused, it scores more over all questions, both
  places together (34.4 at 5, against 26.2), but 22.2 on meaning-only questions inside.
- **Stored vectors:** 8-bit. At 16 and at 8 bits its scores are the same as at 32, in every column. For the 15
  repositories that is 26.4 MB, against 104.5.
- **What it costs:** on identifier-known questions inside, MiniLM 8-bit by meaning scores 52.6 at 5, against today's
  67.9. Over all questions, both places together, 26.2, against 30.3 for today's MiniLM by meaning and 30.6 for
  keywords alone. The rules weigh only meaning-only questions here; B's "no worse" rule covers identifier-known ones.
  And its vectors are not today's (a cosine of 0.989 or more, not float tolerance): every existing index is embedded
  once more, under the new model's name.

**Found on the way:** files with Windows line endings never get vectors today. The indexer hashes a section's text from
the file's bytes, which keep the carriage returns, then reads the file again in text mode to embed it, which drops
them: the hashes never match, and the section is skipped without a word. A one-line fix in the indexer, outside step 1;
the test kept the indexer as built. Here it touched 64 of 71,396 sections, in 28 files, none an answer. Fixed on
2026-12-19, when it had left 4,155 sections in 59 copies without vectors ("Made fast on 2026-12-19", under step 3's
[Building it](#building-it)).

**Results: the agents.** *(2026-12-07)*

- **The runs:** 534, each ok at its first attempt: Claude's 441 (every question inside its repository, and the 18
  meaning-only ones from outside, three runs an arm) and Codex's 93 (every question inside, one run an arm). No run
  timed out, lacked its tool, leaked or ended without an answer, so none is left out. A usage limit paused Claude's
  runs once, for 10 minutes, and Codex's three times, about 12 hours in all; no run was lost to it. Every clone was
  unchanged afterwards.
- **Spend:** Claude's runs cost $142.92 as Claude reports it: $142.27 for the goes kept and $0.65 for goes a usage
  limit cut short. The smoke run before them cost $3.32, $1.88 of it for four runs a bug in the harness lost. Codex
  reports no cost.
- **Right:** every run's last message named an answer file, in every arm and place, for both agents. No arm was right
  more often than another, so the wins below rest on turns and tokens. The first file named was an answer in 93.5% to
  100% of an arm's runs.

Means a run. To the right file: the median turn that first opened an answer file; every run opened one but one of
Codex's with the list. Tokens: input, cache reads and writes included, plus output; 89.7% to 91.8% of the input was
read from the cache, in every arm. Searches: `codebase_search` calls. Listed opened: files of the list opened. Denied:
calls Claude's permission mode denied, all of them shell commands. Cost: a run's kept go's, as Claude reports it.

| Agent, place | Arm | Turns | To the right file | Files read | Tokens | Searches | Listed opened | Denied | Cost |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude, inside | off | 7.4 | 2 | 3.4 | 231,283 | 0 | | 0.8 | $0.34 |
| | tool | 6.6 | 2 | 3.2 | 195,793 | 0.6 | | 0.8 | $0.29 |
| | tool + list | 6.0 | 2 | 3.0 | 173,761 | 0.3 | 1.2 | 0.5 | $0.25 |
| Claude, outside | off | 9.1 | 4 | 4.8 | 323,275 | 0 | | 1.1 | $0.43 |
| | tool | 8.5 | 3 | 5.1 | 299,712 | 1.1 | | 0.9 | $0.40 |
| | tool + list | 6.6 | 2 | 4.0 | 213,126 | 0.4 | 0.6 | 0.7 | $0.30 |
| Codex, inside | off | 8.5 | 6 | 3.0 | 238,048 | 0 | | | |
| | tool | 9.1 | 6 | 3.2 | 248,139 | 0 | | | |
| | tool + list | 9.8 | 6 | 4.0 | 225,117 | 0 | 2.0 | | |

Arm against arm, as "More than the spread" says: the mean over questions of one arm's mean less the other's, and its
95% interval. Right differs by 0 [0, 0] in every comparison.

| Agent, place | Comparison | Kind | Turns | Tokens |
| --- | --- | --- | ---: | ---: |
| Claude, inside | tool against off | meaning-only | -1.0 [-1.7, -0.4] | -47,485 [-79,912, -16,157] |
| | | identifier-known | -0.6 [-1.1, -0.1] | -18,884 [-37,033, -1,432] |
| | tool + list against off | meaning-only | -1.8 [-2.6, -1.0] | -75,157 [-109,876, -40,333] |
| | | identifier-known | -0.9 [-1.5, -0.3] | -33,105 [-57,301, -10,696] |
| | tool + list against tool | meaning-only | -0.8 [-1.5, -0.1] | -27,672 [-54,352, +1,548] |
| | | identifier-known | -0.3 [-0.9, +0.4] | -14,221 [-36,227, +7,448] |
| Claude, outside | tool against off | meaning-only | -0.6 [-1.3, +0.1] | -23,563 [-64,437, +20,861] |
| | tool + list against off | meaning-only | -2.4 [-3.1, -1.8] | -110,149 [-150,234, -71,551] |
| | tool + list against tool | meaning-only | -1.9 [-2.9, -1.2] | -86,586 [-145,926, -50,244] |
| Codex, inside | tool against off | meaning-only | +0.8 [-1.2, +2.8] | +4,552 [-50,039, +53,393] |
| | | identifier-known | +0.5 [-1.5, +2.4] | +17,761 [-15,614, +50,117] |
| | tool + list against off | meaning-only | +1.9 [-0.8, +4.7] | -25,591 [-78,632, +33,989] |
| | | identifier-known | +0.6 [-1.4, +2.3] | +4,597 [-38,704, +41,025] |
| | tool + list against tool | meaning-only | +1.1 [-1.3, +3.8] | -30,143 [-85,557, +24,508] |
| | | identifier-known | +0.1 [-1.3, +1.5] | -13,164 [-51,325, +20,261] |

- **Claude** took fewer turns and tokens with the tool inside: 1.0 turn and 47,485 tokens fewer a run on meaning-only
  questions, and fewer on identifier-known ones too. With the list, fewer still. From outside, the tool alone saved
  0.6 turns and 23,563 tokens, within the spread; the tool and the list saved 2.4 turns and 110,149 tokens. A run's
  cost fell with them: inside from $0.34 to $0.29 with the tool and $0.25 with the list; from outside from $0.43 to
  $0.40 and $0.30.
- **Claude searched** in 57 of its 93 tool runs inside and 47 of its 54 from outside (0.6 and 1.1 searches a run).
  With the list it searched in 24 and 23 runs (0.3 and 0.4 a run), and opened 1.2 and 0.6 of the listed files a run.
- **Codex** called neither codebase tool in any run, with the tool or with the list: no search, no status call. With
  the list it opened 2.0 of the listed files a run. Its turns and tokens moved within the spread in every comparison.
  *(Explained 2026-12-27: this Codex, 0.159, hides the tool from its model. The tabs run another, which searches by
  itself: [note 240](240-search.codebase-indexing.md#codex-by-version-2026-12-27). So these runs say nothing of how
  Codex does with the tool. What step 1 decided rests on Claude's runs, and stands.)*
- **Sub-agents:** no Claude run tried its Agent tool. One Codex run tried to start a sub-agent, and its stderr holds
  the failure. 15 Codex runs called its sub-agent wait 18 times, naming no sub-agent; each call is a turn.

The verdicts, by "What counts as a win":

| | Tool against off | Tool + list against off | Tool + list against tool |
| --- | --- | --- | --- |
| Claude, inside | a win | a win | a win |
| Claude, outside | no win | a win | a win |
| Codex, inside | no win | no win | no win |

**What step 1 decided,** by the rules in "What decides":

- **The model:** MiniLM 8-bit, by meaning alone, with 8-bit stored vectors (A, above).
- **The tool: go on.** The tool beats grep alone for Claude inside, and the tool with the list beats it for Claude in
  both places: as often right, in fewer turns and tokens, and no worse on identifier-known questions. Steps 2 and 3
  follow.
- **The file list: built.** The tool with the list beats the tool alone for Claude, inside and from outside. Step 4 is
  built, on by default.
- **What it rests on:** every answer was right in every arm, so the tool and the list won on cost, not on answers grep
  missed. They won for Claude alone: Codex never called the tool. From outside, the case of the 464 sessions in "Why",
  the tool alone did not win; with the list it did. The list's win over the tool alone inside rests on turns alone
  (-0.8 [-1.5, -0.1] on meaning-only questions; its tokens' interval, -27,672 [-54,352, +1,548], crosses zero), and the
  list arm there also had fewer denied calls a run (0.5 against 0.8), which count as turns. The list's win from
  outside stands on its own, and is enough for the decision ("some agent and place"): -1.9 turns [-2.9, -1.2] and
  -86,586 tokens [-145,926, -50,244] against the tool alone. For meaning-only questions the lists seldom held an
  answer: 5 of 18 inside, 1 of 18 from outside; for identifier-known ones, inside, 8 of 13 did. Yet from outside the
  list beat the tool alone even on the 17 questions whose list held none (-1.9 turns [-2.8, -1.1], -86,136 tokens
  [-147,616, -46,637]). From outside, most of the turns saved are codebase calls not made: 0.46 turns a run called a
  codebase tool with the list, against 1.85 with the tool alone (the other turns, 6.17 against 6.65), and
  `codebase_status` was called in 2 of the 54 list runs, against 43 of the 54 tool runs. These are diagnostics; no
  decision uses them.

Steps 2 to 4 get plans of their own.

## Step 2: the search pack

Not built yet, as of 1.1.54: this section is the design, and what it takes away (**What goes**, below) is still there.

**What's in it.** A Python of its own (a relocatable CPython build), ONNX Runtime, NumPy, the tokenizers library, and
the model step 1 picked. Not fastembed: it pulls in Pillow, huggingface_hub and hf_xet, which search does not use. The
embedder runs the model through ONNX Runtime and the tokenizer itself (for MiniLM: tokenize, run, mean-pool,
normalize), and must give the vectors step 1 measured for its model. *(my call)* Step 1 picked MiniLM 8-bit, quantized
per channel: its vectors are not fastembed's (a cosine of 0.989 or more against fastembed's MiniLM, not float
tolerance), so existing indexes do not stay valid: every one is embedded once more, under the new model's name.

**Platforms.** The installer's four: macOS arm64 and x86-64, Linux arm64 and x86-64. The Linux builds run on every
distribution the installer supports, RHEL 8 (glibc 2.28) included.

**Size.** Measured zipped, as a .vsix or an archive holds them, on Linux x86-64, in step 1: Python 17 MB (the system's
3.12 standard library and binary stood in for it), ONNX Runtime with NumPy and tokenizers 45.2 MB, MiniLM 8-bit 17.0
MB: 79.2 MB in all, where today's model (79.1 MB) would make it 141.3 MB. Today's pip environment takes 223 MB on
disk, plus 87 MB of model.

**Versions.** The pack has a version of its own, N, raised only when its contents change: Agentic Works releases come
several a day (nine on 2026-12-01), and an update must not fetch the pack again. Each pack is published as a GitHub
release of its own in the repository Agentic Works' releases come from, one archive per platform. The .vsix records N
and, per platform, the archive's URL and SHA-256. Building a pack is a make target of its own; publishing it is the
owner's action, as `release-publish` is; `make release` refuses a .vsix whose pack is not published with those
checksums. *(my calls)* The .vsix stays one file for every platform, under the package test's 20 MB.

**One rule fetches it.** Whenever codebase search is on and pack N is not on disk, the extension downloads this
platform's archive, checks its SHA-256, unpacks it into a temporary folder, tries it (its Python loads the libraries
and embeds one string), and only then moves it into place, at `~/.local/share/agentic-works/search-pack/N/`: outside
the extension's folder, so an update leaves it alone. *(my calls)*

- That one rule covers the walkthrough's click, the installer's `--codebase-search`, and machines that had search on
  before this version.
- One download per machine: a lock, which other windows wait on. A download or unpack cut short, by a window closing,
  is thrown away and started again later.
- The download goes through VS Code's proxy settings, and starts only with twice the archive's size free on disk.
- A failed download, or one whose checksum differs, is deleted and tried again later, with growing waits.
- A pack that fails its trial (a missing system library, a home folder mounted without exec, a binary macOS refuses)
  is not downloaded again for that pack version: another download cannot fix it.
- Either way, the footer's search status says what failed.
- A pack that no installed Agentic Works names any more is deleted.

**Until it lands.** Where the machine's own Python can run search (3.8 or newer, SQLite with FTS5), keyword search runs
on it, as today, and moves onto the pack's Python once the pack is in place, without the tabs' tool list changing.
Where no Python here can, the tabs get no tool until the pack lands, and then each takes it up from its next process,
as when the setting changes today. *(my call: a tool that cannot run is worse than none, as note 240 has it)*

**What goes.** The "Install Codebase Search by Meaning" command and the offer to install, the get-pip fallback, the pip
install and its marker. The old environment and model (`~/.local/share/agentic-works/codeindex` now; an older
version's was `~/.local/share/perch/codeindex`, 310 MB on this machine) are deleted once the pack is in place. *(my
call)*

## Step 3: one indexer for the machine, search across repositories

**What is indexed.** *(owner: the Repos sidebar's workspaces; the rules below my calls)*

- The git checkouts directly inside each workspace the Repos sidebar lists, the depth the sidebar scans, whatever their
  origin, or none.
- Not hidden folders (a name starting with a dot, such as `~/.nvm`), nor checkouts deeper down, mostly tools' own
  clones.
- The linked worktrees of those checkouts (`git worktree list`), wherever they are. One under the system's temporary
  folder only once a tab searches in it (Worktrees, below).
- The window's own workspace folders, as today, so nothing covered today stops being covered. One that is a checkout,
  or inside one, counts as that checkout. One that is not (a scratch folder, a pod's home folder) is walked for its
  loose files only: those in no git checkout, the checkouts inside it being indexed as their own. Today's 50,000-file
  cap stays for such a walk, and the home folder itself is never walked.
- The Agents part finds these itself, from the workspaces `gannet.workspaces` returns. The sidebar does not change: it
  lists only checkouts with a GitHub origin, and no worktrees.
- On this machine: 105 checkouts directly in the three workspaces (a few hidden), and 29 linked worktrees, 2 of them
  under `/tmp`.

Also:

- `.codebaseignore` works as today.
- A workspace, or one copy of a repository, can be turned off without writing into it, and only what is on is indexed
  (Switches, below). *(owner, 2026-12-08)*
- A checkout or worktree that is gone has its keyword index deleted at once; its vectors go by the rule in Old
  vectors, below. *(my call)*
- The 50,000-file cap goes for checkouts: size changes how long a repository takes, not how hard the machine works.
  Binary files, lockfiles, `node_modules`, virtual environments, files over 256 KB and what git ignores stay out, as
  today; any other generated or vendored tree only by `.codebaseignore`. *(my call)*

**Switches.** *(owner, 2026-12-08: per workspace and per repository, from the repo's tab; taking my suggestion for the
rest)* The machine's switch turns search on or off for everything ([Turning it on](#turning-it-on)). Under it, a
switch per workspace and one per copy decide what is indexed, the way Permissions' switches decide what a tab may do
(note [710](710-permissions.per-folder.md)): a workspace's value, which a copy can override.

- **A workspace** gets a **Search** switch on its tab, the one the shield on its line in the Repos sidebar opens (a
  gear, **Settings**, since 2026-12-13: note [710](710-permissions.per-folder.md#ui)). It is on by
  default, so turning search on still starts everything by itself. Off, no copy in it is indexed but one turned on
  itself.
- **A copy** gets a fourth link in its repo's tab, **Search**, after PRs, Commits and Permissions (note
  [520](520-repo-tab.panel.md)), for the copy the tab's chooser shows:

  ```
   PRs · Commits · Permissions · Search
   Search this copy   (on) from /git                          [Back to /git], once changed here
   Index: 12,430 files · keywords ready · meaning 64% · 3rd in the queue   [Build again]
   Left out by .codebaseignore: 3 patterns                                 [Open]
  ```

  - The switch borrowed from the workspace says `from /git`; changed here, `this copy`, with **Back to /git**, which
    drops the copy's own value, as in Permissions.
  - The index line gives the copy's state as `codebase_status` does: keywords ready, meaning a percentage, its place
    in the queue, off or failed.
    Changed on 2026-12-11: the line is a table with the footer panel's columns, files, sections, with vectors, search
    (meaning or keywords) and state (up to date, vectors made so far, its place in the queue, paused and why, being
    built, off, set aside), **Build again** beside it *(Sean: "can we have sections and vectors, etc, on the main window
    tab?")*. The Agents part sends the row (`searchViews.indexRow`) beside the line; a page given only the line, by an
    older Agents part, draws the line. Built on `works6`, merged locally into main in `a4f80969` and included in 1.1.40.
  - **Build again** checks the copy now, ahead of the queue, as a search does.
  - **Left out** names the copy's `.codebaseignore` and how many patterns it has. **Open** opens it; with none, the
    button reads **Create** and makes an empty one, as note 520 designed it.
  - A repo that is not checked out has no Search link, as it has no Permissions.
- **Kept on the machine** by the Agents part, as Permissions' switches are, by workspace and copy path. Nothing is
  written into a repository.
- **A worktree** follows its main checkout's switch unless it is changed on its own; so does one outside every
  workspace, as under `/tmp`.
- **Off** deletes the copy's keyword index at once. Its vectors go by the rule in Old vectors, below, so turning it on
  again within 30 days costs only the keyword index: minutes, not hours.
- **The footer's index panel** shows the same switches for the tab's folders; a change there is the same change.
- **Every switch here looks** like every other in Agentic Works, the panel's and the Repos tabs' alike (note
  [101](101-agentic-works.md), *One switch for every tab*, 2026-12-20).
- **A window's folder outside every workspace** has only the footer's switch, having no Repos tab. *(my call)*
- **With the Repos part off** there are no workspaces: search covers the window's folders, each switched from the
  footer. *(my call)*

**One indexer.** One background process per machine builds and updates every index; nothing else writes them. It runs
while a window that wants it is open: the first window starts it, a lock keeps it single, and it stops once nothing
has needed it for a while. *(my calls)*

- If it dies, a window starts it again, with growing waits. A repository that has stopped it twice in a row is set
  aside, shown as failed, and the queue goes on.
- The lock names the indexer's version. A newer Agentic Works stops an older indexer and starts its own, so newer rules
  (the credential rules among them) win; an older one leaves a newer indexer running.
- Indexing pauses while free disk space is under a reserve, and says so.

**The queue.** One repository at a time. *(owner: work is serialized or queued)*

- **Order:** the most used first, by the number of entries in the checkout's HEAD reflog over the last 30 days (18 ms
  for 136 checkouts on this machine; the top one had 336). Ties, and checkouts without a reflog, alphabetically.
  *(owner: most used first if that is cheap, else alphabetical)*
- **Keywords first:** keyword indexes for every repository, in that order, then meaning, in the same order. Keyword
  search is ready everywhere within minutes, hours before meaning is. *(my call)*
- **Changes:** a branch switch, a pull or an edit re-reads only the files whose content changed, as today: git rewrites
  only the files that differ, a file whose size and time are unchanged is skipped, and one whose content hash is
  unchanged is not cut into sections again. A repository is checked when a tab searches it and when its HEAD or its
  git index changes. A linked worktree's HEAD, index and reflog are in its own git folder (`git rev-parse --git-dir`),
  not in the worktree. Several requests for one repository merge into one job; a repository already queued is not
  queued twice.

**Ahead of the queue**, only for a repository a tab is searching: the job running yields at its next file, or its next
batch of vectors. *(my calls)*

- **The searched repository stays as fresh as today.** Today a search re-reads the files changed since its last look,
  at most every 30 seconds, so a changed file is in that very answer, by keywords, and its vectors follow in moments.
  Now a search asks the indexer for the same check of the tab's repository and waits for it up to 2 seconds. The
  changed sections' vectors are made next, ahead of the queue too, on the same thread at the same low priority: a
  branch switch's few hundred sections take seconds (the size a guess).
- **Until a section has its vector, search by meaning cannot see it.** It ranks only sections that have vectors, and a
  repository stays on meaning while nine in ten of its sections have them. So after a branch switch the files that
  differ, the branch's own work and the likeliest to be asked about, would drop out of its answers unseen. Meanwhile
  an answer by meaning also gives up to two keyword hits from the sections still without vectors, marked as such. A
  switch that leaves more than one section in ten without a vector puts the repository on keywords until they are
  made, as today, and the answer says so.
- **A repository a tab searches that is not indexed yet** gets its keyword index built ahead of the queue, then joins
  the queue for meaning.
- **A new worktree of an indexed repository** likewise. It shares its sibling's vectors, so only sections no copy has
  need new ones. Until its own keyword index is ready, searches use its sibling's (the most recently used copy), and
  say so (Worktrees, below).

**The pace.** One thread, at the lowest CPU and I/O priority, paused on battery. A setting lets it use more cores.
*(my calls)* On this machine, at MiniLM 8-bit's 40.6 sections a second (step 1), that is about 45 minutes for the
repositories used in the last 30 days and about 7 hours for everything. Everything is about 980,000 sections, 17 hours
at today's MiniLM's 16 a second; the last 30 days' repositories hold 232 MB of its 2.17 GB of text
([Measurements](#measurements-this-rests-on)).

**Copies.** Worktrees and clones of one repository share their vectors: a vector is stored once per section text and
model, whichever copy computed it. Vectors are keyed today by a hash of the section's text, which includes its path in
the repository, so the same file in two copies already has the same key.

**Old vectors.** *(my call)* A vector whose section has gone, from a branch switched away from or a file edited, is
kept, as today: switching back, or to a branch another worktree has out, then needs no new vectors. One that no copy's
section has used for 30 days is deleted, a few at a time while the indexer is idle, never by rewriting the whole
store. A section dropped as a credential takes its vector with it at once (Credentials, below).

**Worktrees.** *(my calls)* Agents make and remove them often: Agentic Works has 22 on this machine.

- The indexer reads a repository's worktree list again whenever it changes, not only when it starts: git keeps a
  folder for each worktree in the repository's git folder. A new one is indexed as above; one that is gone, as a
  checkout that is gone.
- An answer taken from a sibling's index, while a new worktree's own is being built, gives its paths in the tab's own
  worktree, leaves out files that are not there, and names the branch its lines come from. Today's answers across
  several folders give full paths, and a sibling's would send the agent to read, or edit, another worktree's files.
- One under the system's temporary folder, often a tool's throwaway, is indexed only once a tab searches in it, as a
  new worktree. Until then it costs nothing.
- One inside its own checkout, as Agentic Works' `.worktrees/`, stays out of that checkout's index, as today: git lists
  it as one folder, not its files.

**Size on disk.** Today's format took 1.7 times the text for keywords alone on a code repository (248 MB for 144 MB),
and five times the text with vectors on this one, whose sections are short and many (42.6 MB for 532 files): between
about 5 and 12 GB for everything on this machine. Storing the text only once, in the files themselves (a result reads
its lines from the file), and storing smaller vectors should take that to under half, an estimate. *(my call)*

**Credentials.** Everything note 240 requires still holds: secret-named files and sections holding a credential stay
out, and one that is dropped leaves no copy in the index's files. Without stored text, a rescreen after the rules
change reads the file again. Dropping one must not mean rewriting a store of several gigabytes each time.

**One search service.** *(my call)* One search service per machine holds the model and the vectors once, and answers
at normal priority, while the indexer works at the lowest.

- The tabs' search servers, which the CLIs need as stdio processes, are thin: they pass each call to the service over
  a local socket. The extension asks the same service for step 4's list.
- If the service is not up, a tab's server starts it (a lock keeps it single), and answers by keywords from the
  indexes on disk meanwhile.
- Why: today eight tabs are eight servers of about 250 MB each, and across every repository the vectors alone would
  be gigabytes in each. Step 4 also needs a search the extension can call, with the model already loaded.

Whether the service and the indexer are one process, with two threads at their own priorities, or two processes is the
builder's choice.

**What a search returns.** *(owner, taking my suggestion; the bullets marked are my calls)*

- A tab in a repository (its folder is a checkout, or inside one) gets its own repository's hits first, then the best
  two or three from other repositories, each labeled with its repository's name. Other repositories never push its own
  hits out.
- Copies of a repository count once: the copy the tab works in, or for another repository its most recently used copy.
- A tab not in a repository searches every repository, ranked together, copies counted once.
- The agent can narrow a search to one repository by name: the tool's `folder` parameter becomes `repo`. *(name: my
  call)*
- A tab whose folder is in no checkout the indexer knows (a folder outside the workspaces) searches as a tab not in a
  repository, and is told that its own folder is not indexed. A worktree under `/tmp` is not such a folder: its first
  search starts its index (Worktrees, above). *(my call)*
- A tab whose own copy is off (Switches, above), or has a `.codebaseignore` of `*`, gets no hits from it and is told
  so. It still gets the other repositories' best. *(my call)*
- `codebase_status` lists the repositories with their state: keywords ready, meaning a percentage, queued, off,
  failed. *(my call)*
- *Observed in step 1, for the owner to weigh; no design call:* from outside, Claude called `codebase_status` in 43 of
  its 54 runs with the tool alone (0.80 calls a run), and in 2 of the 54 with the list ("What it rests on", under
  [Step 1](#step-1-the-test)).

**How tabs get it.** As today: the SDKs' MCP options, `alwaysLoad`, the two tools allowed. Now whenever search is on,
whatever the window's folders.

### Building it

*(2026-12-08: step 3 before step 2 is the owner's call; the rest are my calls, made in planning, or while building where
marked)*

**In two stages,** a plan each, each leaving search working:

1. **One search service for the machine,** over what search covers today: the window's folders where the setting is on.
   Built on `works4` from `main` at `cb5c9773`, with no PR, merged locally into main in `cdf0183` and included in
   1.1.38. Its plan is
   deleted; the last commit holding it is b6344255
   (`git show b6344255:docs/superpowers/plans/2026-12-08-codebase-search-service.md`). This note keeps its decisions,
   below; what a user sees of it is in the README's [Codebase search](../../parts/agents/README.md#codebase-search).
2. **Across repositories:** what is indexed, the switches, what a search returns, and turning it on (the notice, the
   status bar item, the walkthrough). Built on `works4`, on top of the first stage, with no PR, merged locally into
   main in `cdf0183` and included in 1.1.38. Its plan is deleted; the last commit holding it is 73efbe3e
   (`git show 73efbe3e:docs/superpowers/plans/2026-12-09-codebase-search-across-repos.md`). Its decisions are below the
   first stage's; what a user sees of it is in the README's [Codebase
   search](../../parts/agents/README.md#codebase-search).

**The first stage's decisions:**

- **One process.** The search service holds the indexer as one of its threads, at the lowest CPU and I/O priority:
  per thread on Linux, the background band on macOS. Searches are answered on other threads at normal priority, with
  an embedder of their own, so a search never waits on the indexer's model. The searches' model, and a copy's vectors
  held in memory, are let go after 10 minutes unused, as a tab's server lets go of its model today. The command
  line's `server.py --index` still builds an index in its own process, under the same locks. Every start of the
  service, a window's or a tab's server's, runs it in `/`, so that it never holds a project folder, or a removable
  volume, open.
- **The store.** Per copy, a keyword index (`keywords.db`). Where SQLite is 3.43 or newer, it does not keep the
  sections' text (FTS5 without content, its rows still deletable); older SQLite keeps it, as today. Per machine, one
  vector store (`vectors.db`): a vector per section text and model, 8-bit with a scale per vector, with when it was
  last used and the credential rules its text was screened under. Since 2026-12-19, beside each keyword index, a file
  of the copy's vectors (`vectors.bin`), which the searches read ("Made fast on 2026-12-19", below).
- **Until the pack,** the vectors are today's MiniLM's. Stored at 8 bits they lose nothing on step 1's questions:
  today's MiniLM by meaning scored the same at 8 bits as at full size in every column (inside, meaning-only, 27.8 at 5
  and 38.9 at 10; identifier-known 67.9 and 80.8; outside 5.6 and 11.1).
- **Today's indexes** (`index.db`). The keyword index is built anew, which takes seconds to minutes; the old index's
  vectors move into the store, and its file goes, as Old vectors, below, says. A copy counts as indexed once a keyword
  pass of it has finished without giving way, and not before: until then a search is told that its index is being
  built, and how far the indexer has got, rather than answered from part of a first index. The tabs' servers hold to
  this when they answer from disk, and the footer's panel when it says a copy is built. The index records the time of
  its last whole pass, and one made again for a newer version starts without it. Only an update makes an index again,
  the indexer's or `server.py --index`'s, under the copy's lock: the footer's panel (`server.py --status`) and the
  searches only read, and the daily mark writes only its marks, and only to an index of this version, so none of them
  empties an index that another version made. *(my call)*
- **Its files,** beside the indexes in `~/.cache/codebase-index/`:
  - `service.lock`, held by the service and naming its process and version;
  - `service.sock`, the local socket, the user's alone;
  - `state.json`, the job running and the copies set aside;
  - `progress.json`, what the footer shows;
  - `windows/`, one file per window;
  - `service.log`, the service's log, the user's alone: each start and stop, with the version and why it stopped,
    and what failed, with the error's type and its message cut short. Never a query, nor a file's or a section's
    text. Past 1 MiB it is moved to `service.log.1`, replacing the one before.
- **Each window** with search on writes the folders it covers into a file of its own, rewritten every minute. A file not
  rewritten for 3 minutes, or whose window's process has gone, no longer counts. A window that finds no service, or an
  older one, starts its own. After a start that did not come up, it waits 30 seconds before the next, then twice as long
  each time, up to 30 minutes. The service stops 10 minutes after the last window's file and the last search. Once no
  window names a copy, and no search has for 10 minutes, the queue's jobs for it are dropped and the one running gives
  way; a search still checks any copy it names. *(my call)*
- **Versions** are Agentic Works', read from the extension's own manifest: the nearest `package.json` above the code
  whose `name` is `agentic-works` (a build of the part alone goes by the part's own). So the windows, the tabs'
  servers, the service and a search set up outside Agentic Works agree. A newer one stops an older service, and ends
  one that has not stopped 10 seconds after it was asked; the same or an older one leaves it. A tab's server starts a
  new service when it finds an older one running, as each window does once a minute, and the new one stops the older:
  outside Agentic Works nothing else would, and a service that keeps being searched never goes idle. *(my call)*
- **Set aside.** The service writes down each job before it starts it. A copy whose job was running when the service
  died, twice in a row, is set aside and shown as failed, until a new version. A stop that was asked for, by a newer
  version, a window, or the system shutting down, is not a death.
  - Deaths count as in a row until the copy finishes a whole pass: its keywords, then its vectors when it has any to
    make. A keyword pass that ends between two deaths in its vector job does not break the row. Otherwise a copy whose
    vectors kill the service would never be set aside, as its keyword pass comes first after each restart. *(my call)*
  - A copy set aside before any pass of it finished is answered "Search is set aside for this repository: it stopped the
    indexer twice. Use grep.", never that its index is being built. The tabs' servers read which copies are set aside
    from `progress.json` when they answer from disk. *(my call)*
  - A search of a copy set aside is answered from what its index holds, without a check of the copy first. *(my call)*
- **Changes.** Each copy's HEAD, HEAD's log and git index are looked at every 5 seconds: a commit moves the branch HEAD
  names, not HEAD's file, but it adds to HEAD's log. A search's check is skipped for a copy checked in the last 30
  seconds whose three are unchanged; any keyword pass of a copy that finishes counts as its check, not only a search's.
  *(my call)* Vectors are made 32 sections at a time, so a check waits at most one batch. The changed sections' vectors
  go ahead of the queue only for a copy that is at most one section in ten short of vectors; any other copy waits its
  turn. A copy's vectors, in memory or in its file, are read again when the copy changes; when only another copy has
  added vectors (a section the two share), at most once a minute, and only for a copy short of some ("Made fast on
  2026-12-19", below).
- **A tab's server** waits 20 seconds for the service's answer, then answers by keywords from disk, as it does while the
  service starts. It looks for the service as it starts, and starts it when none is there, or an older one is (Versions,
  above), at most once every 30 seconds. An error inside the service reaches the agent as an error (MCP's `isError`),
  as the server's own errors do. *(my calls)*
- **Search by meaning installed** while the service runs: the window that installed it restarts the service. A service
  started on the machine's Python moves onto the private environment's as it starts.
- **Keyword hits without vectors:** up to two, each marked as such, after the k hits by meaning rather than among them,
  so an answer can hold k + 2 lines. *(my call)*
- **On battery** the queue pauses, but a search's check of its own copy still runs, by keywords. On battery means a
  system battery discharging. A wireless keyboard's or mouse's battery does not count: on the machine this was planned
  on, a keyboard's is the only battery, and it always reads as discharging.
- **The disk.** With under 2 GiB free, everything pauses. Searches answer from what is there, and say so. A pause, on
  battery or for the disk, is said in an answer's header, in the status line, and in the answer that an index is being
  built. *(my call)*
- **Credentials.** A section dropped as a credential has its vector deleted at once. The deleted content is
  overwritten in place in the store's file (SQLite's secure delete), so the store is never rewritten for it. The
  copy's keyword index is rewritten, as today. When the rules change:
  - a section screened under older rules is screened again: from its file, if the file is as it was indexed; else
    from the text its keyword index keeps, where SQLite is older than 3.43 and keeps it (The store, above); and
    otherwise it counts as having held a credential;
  - once every copy has been checked under the new rules, every vector not confirmed under them is deleted. The
    indexer checks, while idle, the copies no window has open as well, so that this comes.
- **Old vectors.** While the indexer is idle it runs an upkeep once an hour. It deletes the indexes of gone copies
  (Gone copies, below) and today's index files, by the rule below, then has each copy mark its sections' vectors as
  used, once a day: every keyword index on disk whose folder is still there, not only the copies a window has open.
  The marks come before any sweep, since after a month or more without the service a sweep made first would delete
  every vector. *(my call)* While the indexer is idle, up to 500 vectors unused for 30 days are deleted at a time.
  Vectors of a model no longer used age out the same way.
  - Today's indexes' vectors move into the store once, when an update first makes the copy's keyword index, and only
    where search by meaning is installed (they are read with numpy). Elsewhere none move, and the vectors are
    made again once it is installed. Only those of sections screened under the current rules move, so nothing is
    embedded again.
  - Today's index file is deleted once nothing has written it for a day, where a keyword index carrying a version
    stands beside it: its making has taken in what it could. Otherwise it is deleted once nothing has written it for
    30 days, so a copy not indexed since the update keeps its vectors for a month. The day is for an older version's
    tabs, which may still have it open: a window not yet reloaded after the update. *(my call)*
- **Gone copies.** A keyword index whose folder is gone is deleted by the hourly upkeep: within the hour, once the
  indexer is idle.
- **More cores** come from the setting `agents.codebaseIndex.threads`, 1 to 8, default 1. The highest value among the
  windows' files wins. A new value takes effect at the running vector job's next batch: the job gives way there, then
  takes its turn by the queue's own order, so a keyword job queued meanwhile runs first. Otherwise a running job gives
  way to no other job but a search's check (Ahead of the queue, in step 3). *(my call)*
- **The footer's panel** also shows a copy set aside, the queue paused and why, and a copy's place in the queue. The
  place and the pause show only while a service runs, since `progress.json` stays on disk after it stops; a copy set
  aside always shows. While the queue is paused, a folder with nothing outstanding reads "up to date": "paused" shows
  only on one with work waiting (not built, queued, or short of vectors). *(my calls)*
- **Microsoft Windows** gets no codebase search from the first stage on: the service needs a local socket, and the
  installer does not support Windows ([Non-goals](#non-goals)). Search counts as unsupported wherever Python has no
  local socket, and on Windows whatever its Python offers. The footer's panel, the search toggle and a tab's server say
  so in one sentence: "Codebase search does not run on Windows." *(my call)*
- **Outside Agentic Works** (the README's `claude mcp add`), a tab's server starts the service itself. The folders it
  searches are indexed as they are searched, and the service stops 10 minutes after the last search.
- **Not checked in this build:** macOS was not run, so the background priority band, the battery read, and the check
  that every start runs the service in `/` are untested there. Windows was not run end to end. The offline test
  suites assume a Python without fastembed: with it, the services they start would load the model.
- **Known limits** of the first stage:
  - The indexer is a thread of the service's process. On a machine whose every core is busy, the indexer, holding
    Python's interpreter lock at the lowest priority, holds up searches: a stall of about a quarter of a second,
    measured. On an idle core it does not.
  - A window's ping waits 1 second. A slow service can draw a second start, which spends a second or so of CPU
    loading the model's libraries before it gives way; the window's growing waits bound how often.
  - After a sleep of more than 10 minutes the service finds every window's file stale and stops. The window's next
    tick, within a minute, or the next search starts it again; that search is answered by keywords meanwhile.
  - After search by meaning is installed, the restart can take up to a minute. The window's stop returns once the
    socket stops answering, but the old service holds the lock while its indexer and requests finish, up to 15
    seconds, and a start in that time gives way; the window's next tick starts it.
  - A cache folder whose path is longer than about 94 characters cannot hold the socket (the system's limit): the
    service logs it and stops.
  - A keyword index made without its text (SQLite 3.43 or newer) cannot be opened by a Python whose SQLite is older,
    which happens only when `agents.codebaseIndex.python` names one.
  - Against a hung service, the tabs' parallel calls wait 20 seconds each, in turn, before each answers from disk.
- **Before the second stage** (all settled: *Before the second stage, settled*, below):
  - decide whether the indexer moves into a process of its own (the first limit above);
  - keep each copy's git folder, rather than asking git for it at every look;
  - have the daily mark pass over vectors already marked that day;
  - keep the protocol between the tabs' servers and the service additive: older windows' tabs will talk to a newer
    service.

**The second stage's decisions** *(2026-12-09, built on `works4`; (built) = settled or refined while building)*:

- **The switches' file.** The switches per workspace and per copy are kept in one file,
  `~/.config/agentic-works/codebase-search.json`, the user's alone, written whole each time (a new file moved into
  place). The Agents part writes it and the search service reads it: a file rather than the extension's own storage,
  since the service needs it, and VS Code and code-server on one machine share one service. A workspace's value is kept
  only when off, on being its default; a copy's own value is kept on or off, and Back drops it.
- **A switches' file that cannot be read** (edited by hand into something else) pauses indexing: no copy is checked,
  not even for a search, since whether it is off is not known, and nothing is deleted. Searches answer from what is on
  disk and say why, as the footer and the status bar do. The next change from a tab writes the file anew, with that
  change alone.
- **How a switch resolves,** alike in the Agents part and the service, one set of cases testing both:
  1. a checkout's or worktree's own value;
  2. for a linked worktree, its main checkout's, by these same rules;
  3. the deepest workspace or loose window folder holding it: that one's own value, else the next one out's, else on;
  4. on.

  A loose window folder's own value is kept as a workspace's is. Holding goes by whole path segments: `/git/a` holds
  `/git/a/b`, not `/git/ab`.
- **Finding the copies.** Each window's file names its folders and the Repos sidebar's workspaces; an older window's
  file names its folders only. A checkout is a folder holding a `.git` (links followed, not hidden) directly in a
  workspace, or directly in a window folder that is in no checkout. A window folder inside a checkout counts as that
  checkout; one in none is a loose folder, indexed for its loose files only, the home folder never, though the checkouts
  directly in it are found. Each checkout's linked worktrees are read from its git folder (`worktrees/*/gitdir`),
  without running git. A linked worktree under a temporary folder (the system's, or `/tmp`) is indexed only once a tab
  searches in it; a checkout never counts as temporary.
- **A loose folder's walk** leaves out every folder holding a `.git`, at any depth: their files are their own
  checkouts', or nobody's. The walk keeps the 50,000-file cap; a checkout, read through git, has none.
- **What the indexer is given:** the copies that are on and not temporary, and those a tab has searched in the last 10
  minutes that are not off. The service works this out again every 5 seconds, so a worktree made or removed shows
  within that. A copy turned off, or gone (out of every window's scope, its folder gone), has its keyword index deleted
  at the indexer's next look, under the copy's lock; one that only left every window's scope keeps it. The delete on
  the 5-second look never waits on the copy's lock: it tries once and lets a next look retry, so a lock held by a
  search or a pass never stalls indexing. A delete asked for on demand waits up to 2 seconds. *(built)*
- **A repository's identity** is its origin, read from its git folder's config and made plain (`github.com/owner/repo`:
  no scheme, user, port or `.git`, in lower case), its name the last part. Without an origin it is its common git
  folder, named after its main checkout. A loose folder is a repository of its own. Two repositories of one name are
  labeled `owner/name`, or by their paths when they have no origin.
- **The copy that answers** for another repository: of its copies that are on and indexed, the one whose HEAD moved
  last (the newest entry in its HEAD's log), then by path. The tab's own repository answers with the tab's own copy,
  the deepest copy holding the tab's folder; a folder in a worktree made since the service last looked counts as that
  worktree at once.
- **What a search returns.** In a repository: its own top k (5 by default, plus up to two keyword hits without vectors),
  then "From other repositories:" and up to three lines, each `{name}: {full path}:{lines}`, never in place of its own.
  Outside one: every repository ranked together, 8 by default; a tab whose folder is in no copy is first told "Your
  folder, {here}, is not indexed: it is in no workspace the Repos sidebar lists, nor a window's folder."
- **Ranked together:** by score when every repository is searched by meaning; otherwise a rank at a time, the
  repositories by meaning first, then those by keywords, each group ordered by its best hit. That compares keyword
  scores across indexes, which do not truly compare (Left to the builder), but only to say whose hit comes first within
  a rank.
- **How the hits were found** is said in the header, over the copies actually shown (the own copy and the others in
  the answer): "by meaning" when every shown copy had vectors, "by keywords" when none did, and "by meaning where the
  vectors are made, else by keywords" when they were mixed. *(built)*
- **Only the tab's own copy,** and the one `repo` names, is checked before a search and counted as searched; the other
  repositories answer from what their indexes hold. A copy's counts are read once per change to its index, not once per
  search, for the machines with a hundred copies.
- **When the tab's own copy cannot answer,** the agent is told why, then given the other repositories' best: off by its
  switch ("Search is off for this copy ({name}): it was turned off in its repo's tab or a tab's footer."), off by its
  `.codebaseignore`, its index being built ("Use grep meanwhile."), or set aside, as in the first stage.
- **`repo`** matches a name or a label, in any case. Matching none, the answer names up to 20 repositories; matching
  several, it names them and asks for one, never picking. Matching a repository whose every copy is off or not yet
  indexed, the answer is "No copy of {name} can be searched: each is off or not indexed yet. Use grep meanwhile."
  *(built)*
- **A new worktree** whose own index is not ready is answered from its repository's answering copy (above): each path
  taken in the tab's own worktree, files not there left out, the header naming the copy and its branch, and that line
  numbers may differ.
- **`codebase_status`** gives the tab's own line, then every repository with its state, the tab's own first: off, off by
  `.codebaseignore`, set aside, a temporary worktree waiting for a search, being built, not built yet, or keywords ready
  with meaning's percentage and the place in the queue.
- **The protocol** only grows. A request gains the tab's folder and `repo`; one without is answered as in the first
  stage, over the folders it names, so an older window's tabs keep working. A new request checks given copies now, for
  Build again. A new tab's server still names its folder the old way too, for an older service.
- **The tools' texts** say "your repositories", the one the agent is in first, then the best of the others by name.
  `folder` gives way to `repo`; `top_k`'s default is 5 in a repository, 8 outside one.
- **From disk,** while the service starts or does not answer, a tab's server answers from the tab's own copy only, by
  keywords, and says that the other repositories come once the service answers.
- **The machine's switch** is the value in the user's settings, and only that: a folder's or a workspace's value no
  longer turns search on. The toggle, the footer's head switch and the walkthrough write the user's settings.
- **The update,** once per window folder: a folder's or workspace's value of off turns that copy's switch off, unless
  the copy has its own; a value of on, with the user's settings not on, brings a notice, once per machine: "Perch:
  codebase search now covers every repository in your workspaces, not one folder, and is off until you turn it on for
  this machine.", with Turn On and Not Now.
- **Tabs** get the tool whenever search is on and can run, wherever they work, and each tab's server is told the tab's
  folder. A change in the window's folders no longer restarts a tab.
- **The status bar item,** which reads the indexer's progress every 3 seconds, shows while the service runs and a
  repository waits: "Indexing 3/137", with a spinner; paused from the status bar, "Indexing paused 3/137"; waiting on
  the battery, the disk or the switches' file, "Indexing waits 3/137". Its tooltip names the repository being indexed
  and how far it has got, or why it waits. A click pauses or resumes. The pause is a file beside the indexes, so it
  outlasts a restart; while it holds, as on battery, a search still checks its own copy. Since 2026-12-19 the status
  bar is hidden by default, and the footer's panel and pill say the same (below).
- **The footer's panel** lists the copies of the tab's folder, then the window's folders, each with its switch and where
  its value comes from, or "this copy" and Back. Its head switch is the machine's, and its title says so.
  Changed on 2026-12-11: where the value comes from says what that place is, "from workspace ~" or "from main checkout
  ~/git/x", with the home folder as `~` *(Sean asked whether the tab's folder "from /home/sahn" was right: it was, the
  value of the `~` workspace that holds the folder, but it read as if the home folder were indexed, which it never is)*.
  Built on `works6`, merged locally into main in `a4f80969` and included in 1.1.40.
  Changed on 2026-12-19: the panel shows the totals and what the indexer is doing *(Sean, once the status bar was
  hidden by default (note 810): "we need to show that somewhere, right? … can we there show up the total
  stats(doesnot have to be realitime updated), and what we were showing on the status bar?"; then "yes" to this)*:

  ```
   Codebase search [on] on this machine · as of 9:20:12 AM                              refresh  ×
   Indexing: 3 of 12 indexed · now awp: vectors 50 of 300                                 pause
                   indexed      files    sections   with vectors   search
   repositories    158 of 161   48,210   402,113    97%            by meaning in 150 of 159
   this window     1 of 1       14       94         100%           by meaning
   repositories counted at 9:20:12 AM · 1 set aside: it stopped the indexer twice · 3 switched off

   folder   setting   files   sections   with vectors   search    state
   works    on        14      94         94             meaning   up to date
  ```

  - **The line** under the head says what the status bar item says, from the same state (`indexing()` in
    `searchStatusBar.js`): "Indexing: 3 of 12 indexed · now awp: vectors 50 of 300", "Indexing paused: 3 of 12
    indexed" with resume, or "Indexing waits, on battery: 3 of 12 indexed" (or under 2 GiB free, or the switches'
    file) with pause. Its button is the status bar's click. It is gone while nothing waits. The extension tells every
    page the state as it changes, read every 3 seconds as the item reads it, so the line moves while the panel is open.
  - **The pill.** While a repository waits, the footer's "index" reads "index 3/12", with a spinner while the indexer
    indexes; its tooltip says how far it has got, or why it waits. *(my call)*
  - **The totals** are the service's (`totals`): over every copy it keeps up to date, not only the window's. Indexed,
    a copy with an index that waits for nothing and is not set aside, of the copies kept up to date; their files and
    sections and the share with a vector; searched by meaning, of those with sections (the 90% rule). Under the table,
    the time of the count, and the copies set aside and switched off. They are counted as the panel opens and at its
    refresh, never at its 5-second polls, since a count reads every copy's index. With no service running, the row
    says so in place of the counts; also when it does not answer, or has not read the switches yet. *(my calls: the
    service counts, as it already walks every copy for `codebase_status`; "indexed" as the status bar counts it)*
  - **This window** is the window's folders that are searched (on, and not left out whole by `.codebaseignore`),
    summed from the rows below; indexed, those up to date. It takes the place of the head's summary ("6 of 7 folders
    on · by keywords, vectors being made · 2,243 files · 96% with vectors"). The head keeps the machine's switch and
    the time the panel was read. *(my call)*
  - **Transcriptions** get a row of their own once they are indexed *(Sean: "and transcriptions in the future")*.
  - The status bar item stays, for whoever turns the status bar back on.
  - **The pause's words.** The pause comes from the panel too, so what a search and `codebase_status` tell the agent
    says "indexing paused by the user", and a repo's Search tab "paused by you", rather than "from the status bar".
    The walkthrough's step points at the **index** button rather than the status bar. *(my calls)*
  - **Known limits.** The line counts as the status bar does, a copy set aside among those that wait for nothing; the
    table leaves it out, so while one is set aside and others wait, the two can differ by it. The totals are not
    checked against a live VS Code run: the host and page tests cover the panel, the service's tests its count.
  - Built on `works4`, on the branch `trim-bars` from `main` at `bf991dc5`, with the installer's change, merged locally
    into main in `3047a0e7` and included in 1.1.50.
- **The Repos part.** A workspace's tab gains a Codebase search section after its permissions: one switch, "Search the
  repositories in {label}", and a line on what it covers. A repo's tab gains Search, after PRs, Commits and
  Permissions, as drawn under Switches, above. With search off on the machine both say so, and their switches still
  work. With the Agents part off, the section and the link are left out; with it on but not answering, the section is
  left out, and Search says so, with Retry. Create writes an empty `.codebaseignore`, never over one.
- **The walkthrough** says what Turn On starts, without the pack, which is step 2's: indexing in the background, the
  most-used repositories first, on one core at the lowest priority, not on battery, and the **index** button to pause it
  (the status bar until 2026-12-19); search by meaning through its install, about 300 MB.
- **Before the second stage, settled:** the indexer stays a thread of the service's process, its stall a known limit
  still, a process of its own left for a later step to weigh; each copy's git folder is read from its `.git` and kept
  while the copy is in scope; the daily mark passes over vectors already marked that day (UTC); the protocol only grows.
- **Not checked in this build:** the second stage was not run on macOS or Windows (nor was the first). The Repos
  tabs, the footer's panel and the status bar item are covered by their host tests and the offline suites, not by a
  live VS Code run. The offline suites assume a Python without fastembed, so they search by keywords only.
- **Known limits** of the second stage, as built:
  - The first search across every repository maps every repository's vectors file into memory: about 380 MB for
    980,000 sections, held in the system's file cache. They are let go after 10 minutes unused. Planned to take seconds,
    it took minutes until 2026-12-18, then 11 s (16 s read from disk), and since 2026-12-19 about 1 s (1.3 s read from
    disk), 0.3 s warm (below). A copy whose file is not written yet, or that is short of vectors once the store has
    moved since its file was written, is read through the store as before: up to 2 s for the largest copy here. The
    indexer writes the file at the end of the copy's next pass, and a copy outside its roots gets none while it stays
    out: a temporary worktree no longer searched lately, that its repository's searches still pick, is read through
    the store each time a search reads its vectors again.
  - Each change rewrites the copy's whole file, twice (at the end of its keyword pass and of its vectors): 1.6 s and 114
    MiB for the largest copy here. Until then a search reads that copy through the store. For the tab's own copy the
    first write falls inside the search's check, which waits 2 s at most: right after an edit to one of the largest
    copies, a search may stop waiting and read it through the store. *(my call, from the review: left as it is)* A pass
    that changes more than 200 files, as after a switch of branch, moves the generation with each 200 it commits: a
    search of that copy while it runs reads it through the store again after each.
  - A file the service has mapped stays on disk, its name gone, until that copy's next search or the 10 minutes'
    let-go, as the vectors it held in memory did before: so too once a credential's section has been dropped.
  - The Agents part knows only its own window's loose folders as holders, the service every window's: a copy inside
    another window's loose folder can show a different "from" in the footer than the service goes by.
- **Found on 2026-12-18** *(Sean asked whether a question about a project in another repository, named nowhere in the
  session and with no IDE context, would use the index; then "yes" to finding out why it did not)*:
  - **What happened.** From a tab in `~/works`, two searches with no `repo` named each waited out the tab's 20 s and
    were answered from disk: by keywords, from the tab's own folder of 14 files. The one that matched nothing there said
    only "Nothing matched. Try other words, or grep for a name.", as if every repository had been searched. Named with
    `repo`, the same search answered by meaning in seconds.
  - **Why.** A copy's vectors, and its count of them, were read by joining its sections with the store, which holds
    every copy's vectors (1.2 million here). With no statistics to go by, SQLite read the whole store for each copy,
    looking each vector's section up by its hash: 2.3 s for a copy of 79 sections, about as long as for one of
    274,000. A search across 97 repositories with no copy's vectors in memory took 173 s, 155 s of it reading vectors
    and 17 s counting them; with them in memory, 1.7 s. So it was slow when cold: the first search after 10 minutes
    unused or a restart and, while the indexer adds vectors, any search a minute after the last.
  - **The fix.** The join takes the copy's sections first and keeps that order (`CROSS JOIN`, `WITH_VECTORS` in
    `indexer.py`), each vector then found by the store's key: in the copy's count, its vectors and the panel's count.
    The same search, there: 11 s cold, 1.7 s warm, by meaning across 93 repositories; 16 s with every index read from
    disk, as after the machine starts (measured on a copy of the indexes, dropped from memory first). No time limit on
    the other repositories' share of a search: the join was slow, not their number. A search that outruns the tab's
    20 s is answered from disk and says so, and the service, which finishes it, has the next one warm. *(my call)*
  - **Nothing matched, from disk,** now says how and over what the search went: "Nothing matched, by keywords from the
    index on disk; the search service is not answering (14 files indexed). Try other words, or grep for a name." In a
    tab inside Agentic Works a last line follows every answer from disk, whatever it is: "Other repositories were not
    searched: they wait for the search service." Last, so the count of files stays with the folder searched, and an
    answer that searched nothing (the tab's copy being built, set aside or off) says it too. *(my call)*
  - **Reviewed** by a fresh reviewer: ready to merge. It asked for the time read from disk (above) and the last line.
    Not taken: "or name one with `repo`" in place of "grep for a name", since with the service not answering a search
    naming a repository is answered from the tab's own copy too (`_call` in `server.py`); the new check running
    without numpy, since without it no vector is stored. Left as it was: each hour's idle upkeep reads the whole store
    once (`finish_rescreen()`; `rules` has no index), off the search path. *(my call)*
  - Built on `works2` from `main` at `24642c20`, merged locally into main in `c480e993` and included in 1.1.49.
- **Made fast on 2026-12-19** *(Sean asked why a search took 14 s and whether it could be made "super fast", then said
  "sounds good" to three changes: each repository's vectors kept as one file the service maps into memory, the vector
  count stored with that file, and the query turned into a vector once per search)*:
  - **Where the seconds went,** in the 11 s above: about 7 s reading each copy's vectors through its sections, a row at
    a time; 2.6 s counting them the same way; 0.5 s turning the query into a vector again for each of 93 repositories;
    1 s scoring. Read from disk, the first two were 8 s and 6.4 s of the 16 s.
  - **A file of each copy's vectors,** `vectors.bin`, beside its keyword index: the vectors at 8 bits in the sections'
    order, then each row's scale, its file (a number), lines and section name, the files' paths, and last what it was
    made from and where each part lies, which its last 8 bytes mark as whole. A search maps it into memory (on Windows,
    where a mapped file cannot be replaced, it reads it whole) and scores the vectors where they lie: nothing is read a
    row at a time, nor copied. *(my call: the format)*
  - **Its counts in it:** the copy's files, sections and vectors, with the keyword index's generation and a mark made
    each time the keyword index is made, so that the file of an index deleted and built again is never taken, whatever
    its generation. A search reads the counts from the file's last bytes, not through the store. *(my call)*
  - **Written by the indexer alone,** at the end of a keyword pass that went through and of a run of vectors that
    finished, when the file is missing, not whole, of another index or generation, or short of a vector the store holds
    for one of the copy's sections (another copy made it). It is written beside it, made whole on disk, then put in its
    place in one step: a search reads the old file or the new, never a part. A search writes nothing. A file cut short,
    or not one, is passed over: what it says of itself, each part's type, each row's file and the names' places are
    checked as it is read, and the copy is then read through the store, as before, until the indexer writes the file
    again. One it cannot write (the disk full, the index locked) it only does not write: the pass's work stands. A file
    written from a reading the keyword index has since moved on from (another process's pass, at that moment) is not
    put in place, and is taken away again if the index moved on just as it went in. A long pass moves the generation
    with each part it commits on the way (every 200 files changed), so the file of before is not taken should the pass
    go no further. The file goes with its keyword index; one left half written by a crash goes with the upkeep once a
    day old, and one left without its keyword index at once. *(my call)*
  - **A credential's section dropped** takes the file with it at once, as the section's vector goes from the store and
    its words from the keyword index, since the file holds each section's name; and with it any file being written at
    that moment from a reading before the drop. So too when the pass that drops it gives way before its end, or runs
    where no vectors can be made: the next pass through where they can writes the file again. A long pass does it with
    the first part it commits after the drop, with the mark to wipe the keyword index, so that a pass cut short there
    leaves no file holding the name, and the next update wipes the rest. *(my call, from the review)*
  - **Open files:** a search keeps each copy's file mapped, and so open, while it holds that copy's vectors: 97 for a
    search across 97 repositories. The service raises its limit of open files to 4,096 where it is lower (256 on macOS,
    unless the process that started it raised it). *(my call, from the review)*
  - **When a search takes it,** or the vectors it keeps in memory: while they match the keyword index (its mark and
    generation) and hold all the store has for the copy. That is always when every section has its vector; else for a
    minute after they were read, and then while the store has not moved. Otherwise the copy is read through the store,
    as before, and kept in memory. *(my call)*
  - **The query's vector once a search,** not once a repository: the searches' model keeps the last 16 queries'
    vectors, and lets them go with it.
  - **Each file's best section** by a partial sort: among the most similar 64 rows, or 8 for each file asked for if
    more, widened four times over while too few files are among them, up to the 4,000 as before. A row as similar as
    the last of them comes in too, so a tie goes to the earlier row, as in a sort of them all. *(my call)*
  - **Files with Windows line endings** get their vectors now (Found on the way, under step 1). Here 4,155 sections in
    59 copies had none: each of those copies was short of vectors for good, so once the store moved it was read through
    the store again, and a cold search took 12 s once more. *(my call: fixed here, since it undid the rest)*
  - **The same search, there,** on a copy of the indexes, the store moved since the files were written, a few runs
    each: 1.2 to 1.4 s cold read from disk, against 16 s; 1.0 to 1.15 s cold from memory, against 11 s; 0.25 to 0.4 s
    warm, against 1.5 s. By meaning across 97 repositories, four of which were searched by keywords before, for want of
    vectors. A new process's cold search spends 0.3 s of it loading numpy and fastembed, which the service does once,
    0.13 s loading the model, which it lets go after 10 minutes unused, and 0.02 s checking the files (0.07 s read from
    disk). On the same indexes the indexer before this gave the same answer, line for line, to three searches, in 10 to
    18 s each.
  - **What it costs:** 780 MiB of files here, against the 360 MB estimated: a file a copy, each worktree's its own (1.9
    million rows in 161 files), where the store holds a section's vector once for all its copies (800 MiB). Writing all
    161 took 12 s, the largest 1.6 s; the indexer's check that each is up to date and whole, 0.03 to 0.05 s for all,
    3 ms at most for one.
  - **Reviewed** by a fresh reviewer: with fixes, all made (above: a credential's section dropped, open files, ties, a
    file not whole or not written; each part's type checked), with the tests it asked for, the upkeep's removals and an
    index from 1.1.49 among them. A wipe no longer leaves the update's later waits at its own 2 s. Not made: deleting a
    stale file where no vectors can be made, since a stale file is never read and a credential's case is covered;
    `trackfd=False` for the mapping (Python 3.13 and later only), since the raised limit covers every version; checking
    each file's width against the query's, since a store holding the model's vectors at another width fails the same
    way; moving the file's write out of the search's check (Known limits). *(my call)*
  - **Reviewed again,** the fixes alone, by a fresh reviewer: all addressed, and two more found, both fixed (above).
    Taking the file away lists the folder and then deletes what it listed, so another process's file put in place
    between the two stayed: the writer now checks the keyword index before and after it puts the file in place. And a
    pass cut short after a part it committed left the file of before taken, with any dropped section's name in it.
    Found while testing that, and left as it was before: an update that fails partway leaves its connection, and the
    keyword index's lock for writing, open until Python's collector frees it (a connection's cache of statements makes
    a cycle): another update meanwhile waits for it, 30 s at most. *(my call)*
  - Built on `works2` from `main` at `15247dbd`, merged locally into main in `9a36af2c` and included in 1.1.50.

## Step 4: the file list with each message

Built only if step 1 says so, and it does ([Step 1](#step-1-the-test)); on by default, with a setting to turn it off.
*(owner: visible, paths only, switchable)*

- With each message sent from a Claude or Codex tab, Agentic Works asks the search service with the message's text,
  scoped as the tool is, and adds up to five paths with line ranges after the message, in a block of its own, the way
  IDE context is added today (`<ide_context>`, `ideContext()` in `src/extension.js`). About 100 tokens. Never in the
  prompt's prefix.
- The tab shows the block under the message, as a chip that opens to the list. A past message is shown without it, as
  with IDE context today (`src/sessionStore.js`).
- It never holds a message up: if the search has not answered in 300 ms, the message goes without a list. *(my call)*
- No list, either, *(my calls)*:
  - when nothing matches well: a threshold on meaning scores, which step 4's own plan measures. Step 1 set none:
    B's lists were the top five hits, uncut. They won even where they held no answer, by the codebase calls they
    spared ("What it rests on", under [Step 1](#step-1-the-test)), so a threshold is better judged by the turns it
    saves than by whether the list holds the answer;
  - when the tab's repository has no meaning index yet, or the pack has not landed: keyword scores have no threshold
    that holds from one question to the next;
  - when the tab's own copy is off: a list of other repositories' files is not what turning it off asked for;
  - for a short reply;
  - for one of Claude Code's own commands, which go without IDE context today for the same reason: a `/rename` sent
    with it made the block the session's name.
- Counted on the machine, never sent anywhere: lists added, files from a list that the agent then opened (Perch sees its
  Read calls), and `codebase_search` calls, per repository. A command shows the last 30 days. That count is how the
  owner goes on judging whether search is worth running. *(my call)*

**As built** *(2026-12-13, on `works6`; Sean: "do as you suggest", after "attach 5 matching files to each message
automatically instead of relying on Claude to call the search tool")*:

- **Which files:** inside a repository, its own copy's five best by meaning, and no other repository's, as step 1's
  lists were inside. *(my call)*
- **None outside a repository** (a loose folder such as `~/works`, or none), where step 1's lists ranked every
  repository together. Measured here on 2026-12-13, with 158 copies indexed: ranking them all took 155 s the first
  time and 77 s after, against 30 ms inside a repository once the model is loaded (1.9 s for the first). The message
  would long have gone without the list, and the service would go on working for nothing. *(my call, from that
  measurement)* Most of those seconds were the whole store read for each copy, fixed on 2026-12-18 ("Found on
  2026-12-18", under [Building it](#building-it)): ranking them all then took 11 s (16 s read from disk), and 1.7 s
  once read. Since 2026-12-19 ("Made fast on 2026-12-19", there) about 1 s, and 0.25 to 0.4 s once read: still past the
  300 ms a message waits, so the call stands.
- **No threshold yet:** the top five, uncut, as step 1's B. Each message that asked for a list writes one line to
  Perch's output, `file list: 5 files, top score 0.62` or `file list: none (why)`, so a threshold can be set from real
  messages. *(my call)*
- **By meaning only:** a copy searched by keywords gives none ("not by meaning"). Hits from sections still without
  vectors are left out.
- **A new worktree** gives none ("not indexed") until its own index is built: unlike a search, the list does not borrow
  a sibling copy's index. *(known limit)*
- **Nothing is checked:** the service's `files` op (`across.files_across`) answers from what the indexes hold, without
  the up-to-2-second check a search makes, and does not count as a search of the copy. *(my call)*
- **A short reply** is one of fewer than four words ("yes", "merged", "yes, build it"). *(my call)*
- **The block,** after the IDE context and before the skill pack's line:

  ```
  <codebase_files>
  Files that may be relevant, found by searching this message by meaning:
  src/a.js:10-40
  src/b.py:1-9
  </codebase_files>
  ```

  A path inside the tab's folder is relative to it, any other absolute (a tab in a folder inside the repository).
- **The tab:** the message's tag gains "5 files", and the tag's tooltip names them, in place of a chip that opens to
  the list. *(my call: the tag line has no chip that opens; the tooltip shows the same paths)*
- **Order:** the list is asked for as the message is sent and waited on for 300 ms at most; a message sent meanwhile
  goes after it, so messages reach the agent in the order they were sent. A tab closed during the wait drops its
  message, and no agent starts for it.
- **The setting:** `agents.codebaseIndex.fileList`, on by default, read at each message; it has effect only while
  search is on and can run.
- **Not built yet:** the counts (lists added, listed files opened, `codebase_search` calls). They come with the Search
  tab's numbers, the next step *(Sean, 2026-12-13)*.

## Turning it on

- The walkthrough's "Search your code by meaning" step keeps Turn On and Not Now. Its text says what Turn On starts: a
  one-time download of about 80 MB (the pack's, step 2; until then search by meaning is a download of about 300 MB, by
  **Agents: Install Codebase Search by Meaning**), then indexing in the background, the most-used repositories first, on
  one core at low priority, and how to pause it. Not Now: nothing downloads and nothing is indexed. *(owner)*
- The installer's `--codebase-search` turns on the same setting; the extension does the rest.
- The setting becomes one switch for the machine, at user scope, and the per-folder switches in the footer's index
  panel give way to the switches per workspace and per copy (Switches, under step 3). With the update, *(my calls)*:
  - a user-level "on" (what the walkthrough, the installer and the toggle write) is the machine's switch on;
  - a folder-level "off" on a checkout becomes that copy's switch, off;
  - a folder-level "on" with no user-level one does not turn the machine on. A notice, once, says that search now
    covers every repository and offers Turn On; until then search is off.
- While the indexer works, a status bar item shows how far it has got, and a click pauses or resumes it. It is hidden
  when there is nothing to do. *(my call)* Since 2026-12-19, with the status bar hidden by default, the footer's index
  panel and its pill show it too.
- Someone with search on at user level before this version gets all of it with the update, without being asked again:
  the pack, the wider scope, the old environment deleted. *(my call, following the owner's "once turned on, it starts
  by itself")* So far that is the wider scope, in 1.1.38; the rest waits for step 2.

## Flows

Turning search on, with the pack's download failing (step 2's, so not built yet):

```
 user       walkthrough /    extension              GitHub release       search service       tabs' search
            installer        (each window)          (search pack N)      and indexer          servers
                                                                         (one per machine)    (one per tab)
   |             |                 |                        |                    |                   |
   |-- Turn On ->|                 |                        |                    |                   |
   |             |-- setting on -->|                        |                    |                   |
   |             |                 |-- start, or find running (lock) ----------->|                   |
   |             |                 |   on the machine's Python: keywords only    |                   |
   |             |                 |   [no Python here can: nothing starts; tabs get no tool yet]    |
   |             |                 |-- GET pack N, this platform -->|            |                   |
   |             |                 |   (one download per machine)   |            |                   |
   |             |                 |<-- archive, about 80 MB -------|            |                   |
   |             |                 | [SHA-256 matches, trial passes] move into place                 |
   |             |                 |-- restart on the pack's Python ------------>|                   |
   |             |                 |                        |                    |<-- reconnect -----|
   |             |                 |                        |                    |   (same tools)    |
   |             |                 |                        |                    | keywords, then meaning
   |             |                 | [download fails, or SHA-256 differs] delete it; retry later     |
   |             |                 | [trial fails] no new download for this pack; keywords go on     |
   |             |                 |   either way the footer's search status says why                |
   |             |                 |<-- progress ---------------------------------|                   |
   |<-- the index pill and panel, the status bar: "Indexing 3 of 137" (pause)     |                   |
```

A search from a tab, its own repository fresh, or not indexed yet:

```
 agent             tab's search server     search service           indexer                indexes
 (Claude, Codex)   (stdio, one per tab)    (one per machine)        (one per machine)      (on disk)
   |                       |                       |                        |                      |
   |-- codebase_search --->|                       |                        |                      |
   |                       |-- search ------------>|                        |                      |
   |                       |                       |-- check the tab's repo, ahead of the queue -->|
   |                       |                       |   (changed files, keywords; up to 2 s)        |
   |                       |                       |<-- done ---------------|                      |
   |                       |                       |-- own repo, then the others' best 2 or 3 ---->|
   |                       |                       |<-- hits --------------------------------------|
   |                       |<-- own hits first, then the others, each with its repository's name   |
   |<-- hits --------------|                       |                        |                      |
   |                       | [service not up] start it (lock); answer by keywords from the indexes on disk
   |                       |                       | [own repo not indexed yet] its keyword index ahead of the
   |                       |                       |   queue; "still being indexed: grep it" + the others' hits
   |                       |                       | [own copy off, or .codebaseignore of *] say so + the
   |                       |                       |   others' hits
   |                       |                       | [own repo a new worktree, its index not ready] its sibling's
   |                       |                       |   hits, as paths in the tab's own worktree; say so
```

A message with the file list (step 4; as built, the message's tag and its tooltip in place of the chip, and nothing
counted yet):

```
 user               tab (extension)                    search service             agent
   |                       |                                 |                       |
   |-- message ----------->|                                 |                       |
   |                       |-- search with the message ----->|                       |
   |                       |<-- up to 5 paths, line ranges --|                       |
   |                       |-- the message, the list after it, as IDE context is --->|
   |<-- the message shown, the list a chip under it          |                       |
   |                       |-- counted: a list added; later, files from it the agent opened
   |                       | [no answer in 300 ms, nothing good, no meaning index yet, a short reply,
   |                       |  or one of Claude Code's own commands] the message goes alone
```

## What changes in note 240

| Note 240 | Now | Decided |
| --- | --- | --- |
| "Index every folder on the machine: the workspace root only" (What not to do) | The checkouts in the Repos sidebar's workspaces, and the window's folders | owner, 2026-12-06 |
| "Perch adds nothing to any turn"; it "never puts a search result into a prompt" | A list of paths after the message, visible and switchable, only if step 1 shows it helps: it did, and it is built, in 1.1.42 (step 4). The prompt's prefix still gets nothing | owner, 2026-12-06 |
| Search by meaning is an install: pip, PyPI, Hugging Face, the machine's Python | Agentic Works' own pack, fetched by itself (step 2, not built yet: it is still the install) | owner, 2026-12-06 |
| The setting is per folder | One switch per machine; under it, one per workspace and one per copy, set from the Repos part's tabs | owner, 2026-12-08 (the machine's switch: my call) |
| One server per tab, each holding the model and its vectors | One search service per machine; the tabs' servers pass calls to it | my call |
| A search re-reads its folder's changed files itself, at most every 30 seconds | The indexer does it for the searched repository, ahead of its queue, then makes the changed sections' vectors; the search waits up to 2 seconds | my call |

## Measurements this rests on

On the machine this was written on (20 cores), 2026-12-05 and 06, besides the pack's sizes and the tabs' usage above:

- About 135 checkouts and worktrees in the Repos sidebar's three workspaces. Git lists about 534,000 files in them
  (465,000 without worktrees); the largest repositories hold 84,000, 77,000 and 72,000.
- Indexable under the indexer's rules: about 360,000 files and 2.17 GB of text, plus 18,800 files and 0.2 GB in
  worktrees.
- Used in the last 30 days, by reflog: 39 checkouts and worktrees, 22,389 files, 232 MB of text.
- Embedding with MiniLM: 16 sections a second on one thread, 32 on two, 74 on eight. Everything: about 17 hours on one
  core.
- Keyword indexing alone, today's indexer at the lowest priority: a 12,591-file repository, 144 MB of text in 44,107
  sections, in 10 seconds (files likely in the disk cache), into an index of 248 MB. So a few minutes for everything.

## Left to the builder

- How the pack is built and archived, and the make targets around it.
- The processes: the search service and the indexer, one process or two; how they start, their locks, when they stop;
  the local socket; the priority and the battery check on each OS; the disk reserve's size. Decided in [Building
  it](#building-it).
- The store's layout: one per repository or one per machine, decided in [Building it](#building-it); how keyword
  scores from several repositories are combined (BM25 scores do not compare across indexes), the second stage's: decided
  there, *Ranked together*.
- The exact block and chip for step 4's list, and what counts as a short reply. Decided in
  [step 4](#step-4-the-file-list-with-each-message), *As built*.
- The Search link's wording and layout, and where the Search switch sits on a workspace's tab. Decided in
  [Building it](#building-it), *The Repos part*.
- The status bar item's wording, and the settings' names. Decided there and in step 4.
- Updating the README, the walkthrough's page, and note 810's mention of the old install. Done for steps 3 and 4; what
  they say of the install waits for step 2.
