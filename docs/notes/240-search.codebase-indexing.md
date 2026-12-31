# 240 — Codebase indexing for agent tabs

Proposal, 2026-10-26. Status: built the same day, behind a switch that is off by default, as it still is in
1.1.54; Phase 0, on one repository, showed no gain, and a re-measurement with a stricter tool description
the same (see What was built, and Success). [Note 241](241-search.across-repos.md) (proposed 2026-12-06, in
1.1.38) takes the search to every repository in the Repos sidebar's workspaces and changes six of the rules
below ([its table](241-search.across-repos.md#what-changes-in-note-240)); read it for codebase search as it is now.

What still holds here: search is a tool the agents call, and nothing goes into the prompt's prefix; MiniLM, and
search by meaning as an install; *How the agents learn to use it*, which is kept up to date; *What is indexed*
and *Security and privacy*, where what changed is marked. What note 241 replaced, in 1.1.38: a server per tab
holding the model and the vectors, a switch per folder, and when the index is built and what a search waits
for; the sections on them say so. The phases and the candidates are the plan of 2026-10-26: the keyword and
vector rankings were never fused.

Give Perch tabs, Claude Code and Codex alike, a semantic "where is this?" search over the opened
workspace, similar in effect to Cursor's codebase index: a question in plain words finds the right
files even when the identifiers do not match.

Not the goal: Cursor's cloud index, its Merkle trees, Turbopuffer, or Cursor's agent loop.

## The constraint that decides the architecture

Perch is a shell, not an agent ([note 210](210-agents.purpose.md#why-a-shell-and-not-an-agent)). It runs the Claude Code
CLI and the Codex CLI through their SDKs, one process per tab, and never builds a model request. Prompt
caching only works if the prefix is byte-identical, and only the vendor's agent owns that prefix
([note 210](210-agents.purpose.md#token-economy-how-the-reuse-is-achieved)). That is why IDE context is appended at the
end of the user's message: a harness that re-renders editor state near the front, as Continue does, busts the cache.

So Perch must not index the repo and put the top chunks into every turn. That would make it a
harness, break the cache, and cost most where tokens are billed per request.

What is allowed is a tool the agents call. Tool results land after the cached prefix; Claude Code
and Codex already work that way with Grep, Glob and Read. Semantic search is one more tool, not a
hidden context injector.

## What Cursor does, so it is not copied blindly

On opening a project, Remote-SSH included, Cursor:

- walks the workspace, respecting `.gitignore` and `.cursorignore`;
- splits files into syntactic chunks (tree-sitter);
- embeds the chunks, stores the vectors remotely, and caches embeddings by content hash;
- at query time embeds the question, finds the nearest neighbours, and reads the matching source
  locally.

Its agent uses that as a retrieval tool, beside grep. It is not Lucene: Lucene is an inverted index
(terms to documents); Cursor is embeddings, with exact search as the complement.

Claude Code and Codex do not do this today. They grep and walk the tree at run time. That is why
Cursor feels as if it already knows the repo, and a Perch tab like a smart intern with `rg`.

**What the installed Cursor says of its own model** (read from Cursor 3.12.17, the desktop app and
the Remote-SSH server, 2026-10-27). Cursor runs no embedding model on the user's machine: neither
install carries a model file (no ONNX, safetensors or tokenizer) and neither mentions MiniLM,
sentence-transformers or ONNX Runtime. Its protocol names the models it has used, the enum
`aiserver.v1.EmbeddingModel` in `out/vs/code/electron-utility/alwaysLocalSingleton/alwaysLocalSingletonMain.js`:

| | Value | What it is |
| --- | --- | --- |
| 1 | `VOYAGE_CODE_2` | Voyage AI's hosted code-embedding model |
| 2 | `TEXT_EMBEDDINGS_LARGE_3` | OpenAI `text-embedding-3-large` |
| 3, 5, 6 | `QWEN_1_5B_CUSTOM`, `QWEN_1_5B_0618_CUSTOM`, `QWEN_1_5B_0618_FP8_MM_CUSTOM` | Cursor's own: a 1.5-billion-parameter Qwen fine-tune, a June version, an FP8 build |
| 4 | `MOCK_CHUNKER_ERROR` | a test value |

The numbering is the history: Voyage, then OpenAI, then the model of their own that their blog
says they trained on agent sessions. Which one serves a user is the server's choice; the client
carries only the enum. Nothing of the index is on the user's disk: a workspace's
`anysphere.cursor-retrieval` store holds the list of embeddable files and a folder description,
8 KB for one of this user's workspaces. Chunks go up; the vectors stay on Cursor's side.

Against this design's MiniLM, 22 million parameters, 384 dimensions, general English, on the
user's CPU, Cursor's current model is some 70 times the size, trained on code and on its own agents'
sessions, run on their GPUs. That is the quality gap the measurements show, and it is not closed by
a base-sized local model (tried: no better than MiniLM here); a model of Cursor's class on a CPU
would be minutes per thousand files, and sending the code out is the line this design draws.

## The shape: an MCP server, local-first

```
Perch tab → Claude Code CLI or Codex CLI → MCP: codebase_search
                                                │
            workspace files ──► indexer ──► local store
            query ──► (embed query) ──► top-k paths and line ranges
            the agent then Reads those files itself
```

| Approach | Verdict |
| --- | --- |
| Perch injects retrieved chunks into the prompt | No: it breaks the shell contract and the cache |
| A Perch command or page search, for people | A nice extra; not what makes the agent smarter |
| An MCP server both CLIs attach | Yes: the same tool in Claude and Codex tabs, and Perch stays a shell |
| Patching Claude Code or Codex | Out of our control |

Perch needs to know nothing of the index. Its tabs already take whatever MCP servers the CLIs are
configured with: a Claude tab loads all of Claude Code's settings, since Perch sets no
`settingSources`, and a Codex tab reads `~/.codex/config.toml`, Perch overriding it only for
Bedrock (since then also for this server, the tab's skill pack and [a company's docs and
skills](823-company.servers-in-codex.md)). Perch already shows Codex's MCP calls. So the server is installed once for
the CLIs and the tabs inherit it, and so does `claude` in a terminal. (As built, Perch hands it to its own tabs instead,
through the SDKs: *The toggle*, below.) Perch must not rewrite the MCP configuration in `~/.claude/settings.json` as a
side effect of opening a tab; at most an explicit, reversible setting.

### What the server must get right

Checked against Perch 0.6.55 and the Claude Agent SDK it ships (0.3.284):

1. **The tool's definition sits in the cached prefix.** Tool results come after the prefix, but the
   tool list is at its front, unless Claude Code's tool search defers the tool. MCP servers start
   in the background, so one that connects late adds its tool after turn 1, and the whole
   conversation is cached again: once per process start, which in Perch is every reload and
   resume. So:
   - set `"alwaysLoad": true` in the server's MCP configuration: Claude Code then waits up to 5 s
     for it and includes the tool from turn 1;
   - answer the MCP handshake at once and build the index in the background;
   - never put live state in the description or schema: "index building, 40%" belongs in a result.
   Codex's caching depends on an unchanged prefix too.
2. **A project `.mcp.json` does not load on its own in a Perch tab.** Project servers need approval
   (`enableAllProjectMcpServers`, `enabledMcpjsonServers`), and the SDK has no prompt for it. Add the
   server at user scope (`claude mcp add -s user`), or approve it once in a terminal `claude`. (No longer so: Claude
   Code 2.1.351 starts the servers of a repo's `.mcp.json` in a tab opened in that repo, without a question; tried on
   2026-12-29, note [253](253-skills.from-repos.md#servers).)
3. **Every call asks for permission** unless allowed. In default mode Claude Code asks `canUseTool` for
   each MCP call, `readOnlyHint` or not (checked live, 2026-10-26): in Perch that would be a permission
   card per search. Perch passes the two tools in the SDK's `allowedTools`, so no card and nothing
   written to the user's settings; `claude` in a terminal wants them in `permissions.allow`. Codex's
   approval policy does not cover MCP calls.
4. **Changes from git, not a watcher.** Without its generated and vendored trees a working repo is
   often small: one test repo is a couple of thousand files once its bulk of templates is left out,
   and rebuilding that takes seconds. On each query compare `git ls-files -s` (each file's blob hash,
   a content hash for free) and the untracked files (`git ls-files -o --exclude-standard`), and index
   what changed. That honours `.gitignore` exactly and avoids a container's file-watch limits. (As built,
   git only lists the files: a file's size and time, then a hash of its content, say whether it changed.)
5. **The index lives outside the repo**: `~/.cache/codebase-index/<hash of the root>/`, so no
   `.gitignore` entry is needed and two clones do not fight.
6. **Phase 0 needs questions worded without the code's own terms.** A "meaning-only" question that
   shares a distinctive word with its answer is found by grep, and cannot show the gap that
   embeddings close.
7. **One server per agent process, unless it is shared.** Each CLI process starts its own stdio MCP
   server, and every Perch tab is one: eight tabs are eight servers, each holding the model and the
   vectors (about 250 MB with MiniLM, measured). Either run one server per machine that every CLI
   reaches over HTTP (Claude Code's `http` server type, Codex's `--url` for a streamable HTTP
   server), or have each load the model on its first search and let it go after a quiet spell. (Since
   1.1.38 it is shared: a tab's server only passes its calls, over a local socket, to one search service
   for the machine, which holds the model and the vectors: [note 241](241-search.across-repos.md#building-it).)

## How the agents learn to use it

Not through a harness: the agent finds the tool, decides to call it, and words the query itself. Inside a repository,
Perch adds one thing to a message, the file list ([note 241](241-search.across-repos.md), step 4). As built
through note 241, brought up to date on 2026-12-19, and for Codex on 2026-12-27.

**What the agent reads,** once a session, so it sits in the cached prefix and costs nothing per turn as long as it does
not change between turns:

1. **The tool's description**, which Claude Code sends to the model with the tool. The tabs' Codex keeps it back until
   the model looks the tool up:

   > Search your repositories by meaning. Use it when you do not know the names of the files, functions or settings
   > involved: describe what the code or document does, in plain words. It returns the files whose sections match
   > best, most relevant first, with the matching line range: the repository you are in first, then the best of your
   > other repositories, each with its name. Read the first file; read another only if the first does not answer the
   > question. When you know an exact name, use grep instead.

   Its arguments: `query`; `repo`, one repository by its name; `top_k`, how many files (5 in a repository, 8 outside
   one).
2. **The MCP server's instructions**, returned in the handshake. Claude Code puts them in its system prompt, as it does
   for every MCP server that gives some. Codex gives them to the model with the server's name, in the versions that name
   it at all ([below](#codex-by-version-2026-12-27)):

   > codebase_search finds files in your repositories by meaning, the one you are in first. Use it first when a
   > question describes what something does without naming its files or identifiers; use grep for exact names.
3. **The repository's own instruction files**, if more is needed: a line in `CLAUDE.md` for Claude Code, in `AGENTS.md`
   for Codex.

Whether they steer well is measured, not assumed: by Phase 0's numbers, the test under *Success*, and note 241's
step 1.

**What a search does:**

1. **The agent decides to search, or not.** Nothing makes it. In note 241's step 1, Claude searched in 57 of 93 runs
   inside a repository and in 47 of 54 from outside one. Codex did in none, as the version tested hid the tool from its
   model; the one the tabs run searched in 3 of 3 ([below](#codex-by-version-2026-12-27)).
2. **It writes the query in its own words:** the user's phrase, or what it guesses the code does. It can name one
   repository, and ask for more files.
3. **The tab's server hands the query to the machine's search service,** which turns the words into a vector with the
   model that made every section's vector (all-MiniLM-L6-v2, 384 dimensions), scores every section by how close its
   vector is, and keeps each file's best section.
4. **Where it searches:** in a repository, its own five best files, then up to three from the other repositories;
   outside one (a loose folder such as `~/works`, or none), every repository ranked together, eight files; with
   `repo`, that one alone. A copy whose vectors are not made yet is searched by keywords, and the first line says so.
5. **What comes back:** a first line saying how and over what it searched ("Files by relevance across 93
   repositories, by meaning:"), then a line a file: the repository, the path, the section's lines and name, and its
   score. The agent never sees the index, only these lines.
6. **The agent reads the first file,** another only if the first does not answer, and answers from them.
7. **If the service does not answer in 20 s,** the tab's server answers from the index on disk, by keywords, from the
   tab's own copy only, and says so; in a tab inside Agentic Works a last line says the other repositories were not
   searched.

**Where it goes wrong:**

- **No search.** The agent's choice, above, or a Codex that hides the tool, below.
- **The words.** The model reads words in pieces, and a short name matches on its pieces. On 2026-12-19, from a tab
  outside any repository, a project's name written as one word found the project's main class first. Written as two
  words in a question ("what is the …"), the class fell out of the top eight, and one of the two words brought in
  files of an unrelated database whose name starts with it. A sentence on what the code does matches better than a
  bare name; an exact name is grep's.
- **Time.** A search across every repository maps each repository's file of vectors into memory: about 1 s the first
  time here, 1.3 s read from disk, and 0.3 s after (note 241, "Made fast on 2026-12-19"). Until 2026-12-19 it read
  them through the store: 11 s, 16 s from disk.

### Codex, by version (2026-12-27)

In note 241's step 1 Codex had the tool and never called it. That was its version's doing. The test ran the Codex in
`node_modules`, 0.159, which leaves an MCP server's tools out of what it shows the model and says only that some tools
may be omitted. An installed Agentic Works doesn't bring that one: its tabs run the ChatGPT extension's, or one the user
has set (`parts/agents/src/binaries.js`). The extension's tells the model each server's name and instructions as a
conversation starts, and searches by itself. The real runs below used 0.178.0-alpha.5, from the extension 26.1212. The
newest here on 2026-12-27, 26.1218, holds 0.180.0-alpha.5.1: it tells the model the same. No real run was made on it.

Whether a version's first request names the tool or its server to the model, read with a stand-in for the model's
service (gpt-5.6-sol, a scratch home, no account):

| Codex | Named to the model |
| --- | --- |
| 0.115.0 to 0.143.0 (10 builds tried) | yes |
| 0.144.0 to 0.166.0 (11 builds tried) | no |
| 0.167.2 to 0.180.0 (7 builds tried, those of three ChatGPT extensions among them) | yes |

Real runs on this repository (gpt-5.6-sol at effort ultra, read-only, no file list), on questions of step 1's that
describe the code without naming it, one run a question:

| Codex | Setup | Runs that searched |
| --- | --- | --- |
| 0.159 | as it is | 0 of 2 |
| 0.159 | a line in its developer instructions | 3 of 3 |
| 0.159 | the setting below | 4 of 4, one of them outside a repository |
| 0.178, the ChatGPT extension's | as it is | 3 of 3 |

- **So nothing was built.** A setting, `features.code_mode.direct_only_tool_namespaces=["mcp__codebase"]`, shows the
  tool where a version hides it. But 0.141 and older don't start with it, and the tabs' version doesn't need it.
- **No saving is shown.** Every answer was right, with a search or without, and one run a question is too few to compare
  turns or tokens.
- **Not tested:** other models, and whether the tabs' Codex still searches when the message brings the file list. In one
  run 0.159 with the setting didn't, though the list held no answer.
- **A Codex that hides the tool can still turn up:** in a terminal, as the user's own choice, or in an older ChatGPT
  extension. It needs telling, by a line in the repository's `AGENTS.md`.
- **A test of what Codex tabs do** runs the ChatGPT extension's Codex, not the one in `node_modules`, and the version
  that extension holds that day: it updates itself.
- **A Codex run cut off in the middle of a command** can leave empty `.git`, `.codex` and `.agents` folders in `/tmp`,
  which its sandbox puts there. With `/tmp/.git` there, every folder under `/tmp` looks like part of a repository, and
  six files of our suite fail until it is gone (`rmdir`).

## Phases

The plan of 2026-10-26. What came of it is under *What was built*, and the tool's arguments and answers as they
are now under *How the agents learn to use it*, above.

### Phase 0: prove the gap, with no product

On a test repo, pick ten questions of two kinds:

- **Identifier known**: a function, a flag, an extension id.
- **Meaning only**: what the code does, worded without its identifiers, and three or four with none
  of its distinctive words either.

Run each in Cursor with indexing on, in a Perch Claude tab, and in a Perch Codex tab, on one pinned
commit. Count the turns until the right file, the files read, the tokens, and the share read from
the cache. Both agents' records give these: Claude Code's session file and Codex's rollout.

Expected: identifier-known questions are a tie, since grep wins. On meaning-only questions Cursor is
faster and Perch wanders. If Perch is already fine there, stop: indexing is not worth its privacy and
upkeep cost.

### Phase 1: a lexical index, no embeddings (the 80 %)

A local process on the machine that holds the workspace, the remote one under Remote-SSH:

- the file walk, with `.gitignore` and an extra ignore list (below);
- SQLite FTS5 (BM25) over chunks: path, language, start and end line;
- optionally tree-sitter, or a cheap regex splitter, for functions, classes and headings;
- incremental re-indexing by content hash, skipping what is unchanged (point 4 above);
- the MCP tools:
  - `codebase_search(query, top_k=10, path_prefix?)` returning `{path, start, end, score, snippet}`;
  - `codebase_status`: file count, last sync, ignore rules.

Search returns pointers, not whole files: the agent still Reads the file. This is closer to Lucene
than to Cursor, and that is fine: where meaning-only questions still share words with their answers,
BM25 gets most of the win, with no embedding service, no GPU, and no code leaving the machine.

### Phase 2: embeddings, only if Phase 0 and 1 say so

Vectors beside the full-text index, the scores fused (reciprocal rank fusion, say). The embedder,
in order of preference:

1. None, if Phase 1 is enough.
2. A small local model (`nomic-embed-text` or `qwen3-embedding:0.6b` through Ollama), if the machine
   can run it. On CPU the first pass is the slow part, and done once. Measured on a 12-thread desktop
   CPU (2026-10-26), about 13,000 sections from 1,500 files: 2.2 minutes with `all-MiniLM-L6-v2`, 5.3
   with `bge-small-en-v1.5`, once each batch holds sections of like length (a batch is padded to its
   longest; unsorted, bge-small took 16 minutes) and each section is cut to 256 tokens. 8 threads were
   as fast as 16. Base-sized models measured 30 to 40 minutes, unsorted. After that a search takes 13
   to 30 ms, and an edit re-embeds only its own sections.
3. An embedding model inside the provider account (Bedrock Titan or Cohere, say). The code then
   leaves the machine as chunks, billed: a security decision, the same class of question as
   Cursor's cloud index.
4. A third-party embedding API (OpenAI, Voyage): no, for any sensitive source.

Cursor's edge in quality is a code-trained embedding model and ranking learnt from agent traces. A
generic model will be weaker: do not promise Cursor's quality. Never send raw source to a
third-party embedding API without an explicit security decision.

## What to try, and how to judge it

| | What | Why it is in the running |
| --- | --- | --- |
| A, the control | What the agents do today: `rg`, Glob, Read | The bar to beat |
| B, adopt | [Probe](https://probeai.dev): ripgrep and tree-sitter, BM25 or TF-IDF ranking, fully local, with an MCP server mode | Nothing to write: shows whether a code-aware lexical search alone closes the gap |
| C, build | SQLite FTS5 (BM25) from Python's standard library, behind a small stdio MCP server | Nothing to install, and the chunking and ranking are ours to tune |
| D, only if C falls short on meaning-only questions | C plus local embeddings on CPU, fused with BM25 | The vocabulary gap, closed without code leaving the machine |

**C in detail.**

- Chunks: Python by `ast` (functions and classes with exact line ranges, from the standard library);
  Markdown by headings; YAML by top-level blocks; anything else in windows of about 60 lines that
  overlap a little.
- What is indexed per chunk: its path, its name, and its text, with identifiers also split into
  words (`gateway_setup` and `gatewaySetup` as `gateway setup`), so a question in words meets code in
  identifiers; FTS5's Porter stemmer.
- Ranking: BM25 with the path and the chunk's name weighted above its text (`bm25()` column
  weights).
- Changes from git blob hashes, and the index under `~/.cache/codebase-index/`, as above.
- The MCP server by hand: JSON-RPC over stdio, `initialize`, `tools/list` and `tools/call`; no SDK to
  install.

**D in detail.**

- A small embedding model on CPU: a code-trained one (`jina-embeddings-v2-base-code`) against general
  ones (`nomic-embed-text`, Qwen3-Embedding 0.6B), through ONNX Runtime or Ollama.
- The vectors in a NumPy array: at tens of thousands of chunks a brute-force cosine scan takes
  milliseconds, so no vector database.
- Reciprocal rank fusion of the BM25 and vector rankings.
- D is the first candidate with dependencies to install (NumPy, an embedding runtime, a model).
- Memory, measured for about 13,000 sections (8 threads, length-sorted batches of 32): building
  peaks at 0.7 GB with MiniLM or bge-small (the BM25 index alone at 36 MB), 1.4 GB with jina's code
  model and 3.0 GB with nomic; a full build adds about 50 MB for the text and the vectors. Batches
  padded to 512 tokens took bge-small to 1.6 GB. A server holding MiniLM and its vectors stays at
  about 250 MB.

**MiniLM, the model D runs.** MiniLM is a small transformer from Microsoft (2020), distilled from a
larger BERT-style model. The one used here is `all-MiniLM-L6-v2`, the sentence-transformers version
trained to turn a text into one embedding: a vector of 384 numbers, close to the vectors of texts
that mean the same. Six layers and about 22M parameters, some 90 MB on disk, fast on a CPU without a
GPU. It reads about 256 tokens of a section and ignores the rest, which is why sections are kept
small. It was trained mostly on English prose, not code: it matches comments, docs and identifiers
split into words well enough, but understands code less well than a code-trained model would. It is
the common default for local semantic search because it is small, free and quick, not because it is
the best at code.

**How to judge, cheapest first.**

1. Retrieval alone, with no model: run the Phase 0 questions straight against B, C and D, and score
   recall at 5 and at 10 of the files that answer each. For A, a fixed list of the identifiers and
   keywords a model would grep for, per question. Minutes, and no tokens.
2. The agents, for the best candidate only: the Phase 0 runs in Perch tabs with the tool attached,
   against A, by turns, files read, tokens, and cache-read share.

**Not tried.** Zoekt or Sourcegraph, built for millions of files; vector databases (Milvus, Qdrant,
LanceDB), unneeded at this size; cloud indexes; a repository map put into the prompt, as Aider does,
which is the injection ruled out above (as a tool it could come later).

## Where the pieces live

Perch stays a shell: it never puts a search result into a prompt, but for the file list since 1.1.42, up to
five paths after a message sent from inside a repository
([note 241](241-search.across-repos.md#step-4-the-file-list-with-each-message)). The indexer and its MCP server
ship with Perch, in `codeindex/`, so the toggle below has something to start, and are written to run
without it: `claude mcp add -s user codebase -- python3 <perch>/codeindex/server.py` gives `claude`
in a terminal the same tool, and `codex mcp add` the same for Codex. Under Remote-SSH the server runs
on the remote, where the CLIs run; run on the desktop against a remote filesystem it would be slow
and wrong.

## The toggle

Decided 2026-10-26, after the Phase 0 runs showed no gain on the first test repository: build it
anyway, behind a switch, so it can be turned off, or refined, wherever it does not pay. On by default
for a few hours that day, then off: the re-measurement (*Success*) showed the tool still costing
Claude steps and tokens for no change in answers on the one repository measured, and a default
follows the evidence there is.

- **A Perch setting, `agents.codebaseIndex.enabled`**, off by default, and the command `Agents: Toggle
  Codebase Search`, which changes it in the user's settings: the machine's switch, whatever a workspace's
  settings say. (Until 1.1.38 it was settable per workspace, and the command changed it where it was
  set.) When on, Perch adds the server to the processes of its own tabs through the SDKs: Claude
  Code's `mcpServers` option, Codex's `--config mcp_servers.*` overrides. No file is written: not
  `~/.claude/settings.json`, not `~/.codex/config.toml`. Off leaves no trace. Where the machine's
  Python cannot run the server (older than 3.8, or SQLite without FTS5), there is no tool at all, rather
  than one that fails.
- **Per folder,** as it was until 1.1.38. (Now, under the machine's switch, there is one per workspace and
  one per copy of a repository; a tab gets the server wherever it works, and a search covers every
  repository, with `repo` in place of `folder` and 8 hits outside a repository:
  [note 241](241-search.across-repos.md#step-3-one-indexer-for-the-machine-search-across-repositories),
  *Switches* and *What a search returns*.) The setting's scope is `resource`: Perch reads it for each
  folder of the workspace, a folder's own `.vscode/settings.json` first, and hands the server every folder
  that is on, in the Explorer's order, an index each (`server.py root1 root2 …`). A folder added or
  removed reaches a tab from its next process, like the setting. With several folders the results carry full paths,
  since a tab's process works in the first folder only; search by meaning merges them by score,
  keywords a folder at a time by rank, BM25 scores not comparing across indexes. One embedding
  model serves all the folders of a server. A window with no folder gets no server: never the
  home directory. Many folders compete: measured on a twelve-folder workspace, three answers in
  the measured folder's own top ten fell out of the top five, mostly to another folder's
  skill documents matching generic words. So the tool takes an optional `folder`, one workspace
  folder by its Explorer name (`codebase_status` lists them), and returns 8 hits instead of 5
  when the workspace has more than two folders.
- **From each tab's next process, not mid-conversation.** The tool list sits at the front of the
  cached prompt, so a change re-caches the conversation once. A Claude tab picks it up after its
  current turn, as on a backend switch; a Codex tab, which runs each turn as a process, from its
  next turn.
- **A repository can opt out** with a `.codebaseignore` that is just `*`: the tool stays listed, so
  the prompt does not change, and answers that search is off here and to use grep (since 1.1.38, that it
  is off for this repository, and then the other repositories' best).
- **Search by meaning is an install.** Keyword search (BM25) needs Python's standard library alone
  and works at once. Search by meaning needs fastembed and MiniLM in a private environment
  (`~/.local/share/agentic-works/codeindex`, about 300 MB, built the way dictation's is). Perch offers it
  once a machine, as the first tab starts with search on (Install, Not Now, Turn Off), and `Agents:
  Install Codebase Search by Meaning` does it later. A server already running moves onto the new
  environment by itself: between two messages it replaces itself with the environment's Python
  (`exec`, POSIX only, once: the environment's `python` is a symlink to the machine's, so the two
  cannot be told apart by path, and a guard in the environment stops a second exec), on the same
  pipe with the same tools, so no tab restarts and no prompt changes. On Windows a tab takes it up
  with its next process. (Since 1.1.38 it is the machine's search service that moves, not a tab's server:
  the window that installed it stops the service and starts it again, and it goes on as the environment's
  Python as it starts. Windows gets no codebase search:
  [note 241](241-search.across-repos.md#building-it).)

## When the index is built, and what a search gets meanwhile

As first built. Since 1.1.38 the building is the machine's search service's, and a tab's server only passes
calls to it. Each window with search on starts the service as it opens, so no tab is needed. A search has the
tab's own copy checked first and waits 2 s for that at most, not 10; while that copy's index is being built,
it says how far it has got, then gives the other repositories' best. The panel's switches are kept in
`~/.config/agentic-works/codebase-search.json`, and the one in its header is the machine's. Still as below:
keywords first, then vectors; the first line says which of them answered; no file watcher; the panel's table
only reads. The flow as it is now: [note 241, Flows](241-search.across-repos.md#flows).

The server is started by the agent, as one of its MCP tools, when the agent's own process starts;
Perch starts that process at a tab's first message. So nothing is indexed until some tab has an
agent running: after a reload, a "hello" in any tab is what starts the build. (Perch building the
index itself at activation, so the first tab finds it ready, is offered below under *Not yet*.)

From the moment the server starts, it builds in the background, keywords for every folder first,
then vectors, and a search never fails for it; what changes is the text it returns:

1. **Keyword index not built yet** (the first seconds; about 3 s for 1,900 files): the call waits up
   to 10 s for it. If it is still not there, the result says so, with the count ("The index of
   tools is being built: 640 of 1,908 files. Use grep meanwhile."), and the agent greps.
2. **Keywords done, vectors still building** (minutes, on a CPU): the call answers by keywords and
   says so in its first line ("by keywords; search by meaning is still being built"). In a
   multi-folder search a folder whose vectors are finished already answers by meaning; folders are
   merged by rank until all are done.
3. **All vectors done**: "by meaning", merged by score.

Vectors are built on a background thread, so a search is not blocked by them; it shares the CPU
with them for those minutes. A second tab's server, starting while the first builds, finds the
index's lock held, waits for the keyword index rather than searching an empty one, and then shares
it; it never builds a second copy. `codebase_status` says where each folder stands.

The same for the user, with the switches: the footer's **index** button, beside **sub-agents**,
opens a table of the workspace's folders, each with its setting (a switch that writes the folder's
own `.vscode/settings.json`, the WorkspaceFolder target) and its index (files, sections, sections
with vectors, keywords or meaning, and whether the folder is being indexed or embedded: its lock
held); a switch in the header turns search on or off for the workspace, as the command does, where
the setting is set. The table is read from the indexes' files by `server.py --status` when opened,
at each turn's end, and every 5 s while open, so a first build shows its counts growing. It only
reads; a build starts with a tab's server, never from the panel. A change reaches a tab at its next
message, as from the command.

**A file changed later.** There is no file watcher: the server looks for changes when it is asked
something, at most every 30 s. The first search past that window does the check inline before
answering, a `stat` of every file (milliseconds for 1,900) and the re-indexing of the files whose
size or modification time changed, so the change is in that very answer by keywords; the changed
sections' vectors are made in the background, so by meaning it is there from the next search, a
second or so later. Searches within the window answer from the index as it stands: a pointer into a
changed file may be off by the edit, and the agent then reads the file itself, which is current.
Codex, whose every turn is a new process, starts each turn with a full check. Embedding holds a
lock of its own, so a keyword update never waits behind the minutes of a first build; two updaters
(two tabs started at the same moment) take turns, the second waiting up to two seconds for the
first.

```
Agent (Claude Code or Codex)   Search server (one per agent process)   Index (SQLite, ~/.cache/…)   Files
        │                                   │                                    │                     │
        │ process starts (a tab's first     │                                    │                     │
        │ message); MCP initialize          │                                    │                     │
        ├──────────────────────────────────▶│                                    │                     │
        │◀──────────────────────────────────┤ the tools, at once                 │                     │
        │                                   ├─ background, folder by folder:     │                     │
        │                                   │   update(): stat every file ───────┼────────────────────▶│
        │                                   │   changed files → sections ───────▶│                     │
        │                                   │   embed_missing(): vectors ───────▶│  (minutes, CPU)     │
        │                                   │                                    │                     │
        │ codebase_search(q)                │  keyword index not built yet       │                     │
        ├──────────────────────────────────▶│  waits ≤ 10 s                      │                     │
        │◀──────────────────────────────────┤ "being built: 640 of 1,908 files.  │                     │
        │                                   │  Use grep meanwhile."              │                     │
        │                                   │                                    │                     │
        │ codebase_search(q)                │  keywords built, vectors not       │                     │
        ├──────────────────────────────────▶├─ keywords(q) ─────────────────────▶│                     │
        │◀──────────────────────────────────┤ "by keywords; search by meaning    │                     │
        │                                   │  is still being built" + the files │                     │
        │                                   │                                    │                     │
        │ edits a file ─────────────────────┼────────────────────────────────────┼────────────────────▶│
        │                                   │                                    │                     │
        │ codebase_search(q)                │  > 30 s since the last check       │                     │
        ├──────────────────────────────────▶├─ update(), inline: stat all ───────┼────────────────────▶│
        │                                   ├─ the changed file → sections ─────▶│                     │
        │                                   ├─ background: its vectors ─────────▶│  (a second)         │
        │                                   ├─ meaning(q), or keywords(q) ──────▶│                     │
        │◀──────────────────────────────────┤ the files: current by keywords     │                     │
        │                                   │  now, by meaning from the next     │                     │
        │                                   │  search                            │                     │
        │ Read(file) ───────────────────────┼────────────────────────────────────┼────────────────────▶│
```

## What was built (2026-10-26)

- `codeindex/indexer.py`: sections (Python by `ast`, Markdown by headings, else windows of 60 lines),
  SQLite FTS5 with identifiers split into words, and vectors from MiniLM through fastembed (batches
  sorted by length, 8 threads, a section's first 2,000 characters). One SQLite file a tree, in
  `~/.cache/codebase-index/<hash of the root>/`: the files with their size, modification time and
  content hash; the sections; the full-text table; the vectors, keyed by the section's text and the
  model, so unchanged text keeps its vector. One process updates at a time (a file lock); the others
  read. Search is by meaning once nine sections in ten have vectors, else by keywords.
- `codeindex/server.py`: the MCP server over stdio. Two tools with fixed descriptions,
  `codebase_search` and `codebase_status`; the handshake answered at once and the index built in the
  background; changed files looked for at most every 30 seconds, on a search; the model let go after
  10 idle minutes. Its stdin is read without read-ahead, so the move onto the installed environment
  loses no message.
- `src/codeIndex.js`: whether the machine's Python can run the server (asked once), the server a tab
  gets, the install of search by meaning (a virtual environment, with pip's own installer where
  `ensurepip` is missing, as on Ubuntu without python3-venv), and its marker.
- In Perch: the setting and the two commands, the server handed to each tab's agent, a change applied
  from each tab's next process (a Claude tab restarted after its turn, a Codex agent told for its next
  turn), the one-time offer. Tests: `test/codeindex_test.py`, `test/codeIndex.test.js`, and the host
  tests.
- Measured on Perch's own repository (75 files, 448 sections): the keyword index in 0.2 s, its vectors
  in 6.2 s, a search by meaning in 0.4 s with the model to load and instantly after.

Not yet: Perch building the index itself at activation (`server.py --index <folders>` in the
background when the setting is on, and again on a change), so the first tab finds it ready and no
"hello" is needed; one shared server per machine (point 7 above: each tab's process has its own,
the model loaded on its first search and let go when idle); vectors shared between clones of one
repository; and a way for Codex to reach for the tool unprompted. (The first three came in 1.1.38, with the
search service below. The last came with Codex itself: the version the tabs run searches unprompted
([above](#codex-by-version-2026-12-27)). Since 1.1.42 the file list goes after a Codex tab's messages too.)

The first stage of note 241's step 3 (2026-12-08) replaced the server per tab, each holding its own
model and vectors, and each folder's `index.db`, by one search service per machine: the tabs' servers
pass it each call, and it keeps a keyword index per folder and one vector store, which copies of a
repository share ([note 241, Building it](241-search.across-repos.md#building-it)).

The second stage (2026-12-09, built on `works4`) made search reach across repositories, not one
folder: a search covers every repository in your workspaces and the Repos sidebar, returning the
tab's own repository's hits first and then the best from the others. Search is a single switch for
the machine (`agents.codebaseIndex.enabled` in your settings), with a switch per workspace and per
repository, from the Repos part's tabs and the footer, to turn any off; a per-folder setting no
longer turns it on. What is indexed below is the first stage's rule per repository; note 241 settles
how the copies are found and which one answers for a repository a tab is not in. Both stages are in 1.1.38.

Credentials kept out of the index, and an index that holds one cleaned (What is indexed; Security
and privacy), were built on `works4` from local `main` at `98250e2` and merged locally into main in
`228e96f` (2026-12-05) and included in 1.1.38.

## What is indexed

In a repository, git's own view of its files: tracked, and untracked but not ignored. A folder that
is no repository but holds some (a home directory opened as the workspace, as on a pod) is walked:
each repository inside is taken by git's view and its own `.codebaseignore`, and every hidden file
and directory is left out, there being no `.gitignore` to go by and a hidden file at a home's root
being a shell's history or a tool's credentials. The root's own `.codebaseignore` prunes that walk,
so a repository it names is never listed and cannot fill the 50,000-file cap before the others are
reached; links are followed, each real directory once. (Since 1.1.38 the walk, and its cap, are for such a
folder's loose files only. A repository directly in it is a copy of its own, read by git's view; one deeper
down is left out; and a home folder's own files are never indexed, only the repositories in it:
[note 241](241-search.across-repos.md#step-3-one-indexer-for-the-machine-search-across-repositories), *What is
indexed*.) (Found on 2026-10-27: a pod's home as the
workspace, 46,000 files indexed with `.bash_history` among them, each repository's ignore files
unread; then, the ignore file applied only after the walk, three repositories never reached.) (Found
on 2026-12-05: gcloud's GKE auth plugin keeps its access token in `gke_gcloud_auth_plugin_cache`,
beside the kubeconfig in use, and had written one at the root of a folder that is no repository,
opened as the workspace; it is no hidden file, so the walk took it, and the index kept the token in
its text. Credentials are now left out by name and by content, and an index that holds one is
cleaned: Security and privacy below.) Then `.gitignore`, plus a `.codebaseignore`, plus a default
list: virtual environments (`.venv*`), `node_modules`, `__pycache__`, lockfiles, `.git`, binaries, and
files over 256 KB. Build output, and any large generated or vendored tree, are not on it: where git does
not ignore them, name them in `.codebaseignore`. A library of thousands of scanner templates, say, drowns
every search unless it is left out; leave it in only when that is the work. Notes and docs
are indexed: much of "how does X work?" is answered there, not in code.

## Security and privacy

- Phase 1 uses no network beyond the MCP channel to the local CLI.
- Queries and snippets are logged to no cloud.
- Secrets are never indexed: whatever git ignores, and by name whatever git says: `.env` and
  `.env.*`, `.netrc`, `.npmrc`, `.pypirc`, `credentials` and `credentials.json`,
  `service-account.json`, `auth.json`, `id_rsa` and its kin, `*.pem`, `*.key`, `*.p12`, `*.pfx`,
  key stores, `*.gpg`, `*.pat`; and the files tools keep their tokens in: a kubeconfig
  (`kubeconfig`, `kubeconfig.yaml`, `.kubeconfig`, `*.kubeconfig`), gcloud's
  `gke_gcloud_auth_plugin_cache` and `application_default_credentials.json`, `.git-credentials`,
  `.pgpass`, Azure's `accessTokens.json` and `msal_token_cache.json`, and Terraform's state
  (`*.tfstate`, `terraform.tfstate.backup`), which keeps its resources' passwords and keys as they
  are. The index itself is as sensitive as the code: it
  holds the sections' text (since 1.1.38 their words only, where SQLite is 3.43 or newer), in a directory
  of the user's alone (mode 0700), never uploaded.
- Nor is a credential in any other file: a section whose text holds one is left out, the rest of
  its file indexed. A credential here is one of the secret check's named forms
  ([note 720](720-secrets.tool-output.md): a private key's first or last
  line, a JWT, a GitHub, Anthropic or OpenAI, AWS, Slack or Google key), a
  Google access token (`ya29.`), a password in an address, or a field named for a secret
  (`password`, `client_secret`, `refresh_token`, …) given a value of 16 characters or more with a
  digit in it, as a credential file writes one: not a path, an environment read, a page of results'
  token, nor, unquoted, a dotted name or a call. The secret check's own rule takes six characters;
  sixteen here keeps a test's or a note's example in, at the price of a short password. Each form
  is looked for only in a text whose lower case holds what any match of it holds (`private key`,
  `eyj`, `://`, a name ending `word`, `secret`, `key` or `token` and then `=` or `:`, …): the forms
  alone made the keyword index three times as slow to build, and with that first look it is a
  fifth slower (the agentic-works repository, 532 files: 1.21 s against 1.02 s). There, 11 of 3,361
  sections are left out, all tests' fake keys and the examples in the secret check's source and its
  section of note 212; a search finds the rest of those files.
- An index an older version filled is cleaned by its next update. Each section records the version
  of these rules it was screened by (`sections.screened`, `RULES` in `indexer.py`: raise it when the
  rules change); a file with a section screened by older rules is read again, whatever its size and
  time say, so the first update after an upgrade reads every file once. A section dropped for
  holding a credential, by its text or its file's name, takes with it every vector that no section
  has: its own, and those an older version made of a token cache's earlier texts, one each time the
  cache was rewritten, which nothing tells from the rest. (Vectors are otherwise kept, so text that
  comes back, as on a branch switched back to, keeps its vector; where this was found, an index of
  two files held 3,792 vectors, 3,790 of no section.) (Since 1.1.38 the vectors are in one store for the
  machine: the section's own goes at once, the others once every copy has been screened under the current
  rules: [note 241, Building it](241-search.across-repos.md#building-it), *Credentials*.) The index's
  files are then rewritten, as a deleted row's text otherwise stays in them: in the full-text
  table's segments until they are merged (`optimize`), in free pages until the file is rebuilt
  (`VACUUM`), and in the journal until it is written back and emptied
  (`wal_checkpoint(TRUNCATE)`). Another process reading at that moment holds the last step up: the
  update waits two seconds for it, then leaves a mark (`meta.wipe`), and the next update, in any
  process, does it again. The rewrite is the whole file, inline in the update a search may run, but
  only when a credential was dropped.
- A tab started before the upgrade runs the older version still, and its next update puts a
  credential file back; this version's embedder makes no vector of it, and its own next update
  drops it again. That stops once every tab has restarted. (Until 1.1.38: since then no tab's server
  writes an index, the machine's search service does, and a newer version's stops an older one's.)
- If Phase 2 sends chunks to a cloud embedder, write down that they leave the machine, beside
  Cursor's own "code chunks are embedded off-box", so the comparison is honest.
- Guardrails that already keep token files out of scans must not be undone by the indexer.

## What not to do

- Reimplement Cursor's cloud index.
- Put search hits into the prompt's prefix, system or tools.
- Make Perch spend an extra model call per turn choosing context: Continue-shaped, hostile to the
  cache, and dear where tokens are billed.
- Replace grep. Semantic search is for "I don't know the name"; exact names should still be grepped.
- Index every folder on the machine: the workspace root only. (Since 1.1.38: the checkouts in the Repos
  sidebar's workspaces, and the windows' folders.)
- Block the first message on a cold index: the tool says the index is building, how far along, and
  that grep is the way meanwhile.

## Success

Phase 1 ships if, on the Phase 0 set, meaning-only questions take fewer turns and fewer file reads
in Perch than today, and the cache-read share stays high (`cache_read_input_tokens`).

If token spend goes up, the agent searching and then grepping everything anyway, the tool's
description is wrong. It should teach: use `codebase_search` when you lack identifiers and grep
when you have them; do not carry the hit list into the next prompt; read the first file, another
only if it does not answer. Tried on the first test repository (2026-10-26): the stricter wording
and 5 hits instead of 8 cut the files read (20 to 14–16 over ten questions) but not the steps or
the tokens, and where the first hit was wrong it cost more. The description is a weak lever; the
ranking and the repository decide.

## Open questions before coding

1. Is the win for the agent (MCP) only, or also a search for people in Perch? Agent first.
2. Is a BM25 Phase 1, without embeddings, acceptable? (As built, yes: keywords alone until search by
   meaning is installed.)
3. May code ever be sent to a cloud embedder? No, until decided otherwise.
4. Perch in-tree, or a separate MCP server the CLIs load even without Perch? Separate preferred:
   `claude` in a terminal gets it too. (As built, both: it ships in Perch's `codeindex/` and runs without
   Perch.)
5. Scope: one team's machines, or any Perch user? (As built, any user, off by default.)

## Pointers

- Perch's design: notes [210](210-agents.purpose.md#why-a-shell-and-not-an-agent) (shell, not agent) and
  [210](210-agents.purpose.md#token-economy-how-the-reuse-is-achieved) (the cache).
- Cursor's documentation on codebase indexing, semantic search, and secure indexing.
- Prior art: local MCP indexers, full-text search with optional Ollama embeddings; Probe
  ([probeai.dev](https://probeai.dev), candidate B), checked on 2026-10-26: fully local, ripgrep and
  tree-sitter, BM25 or TF-IDF ranking, an MCP server mode.

In one line: do not put Cursor's index inside Perch; give Claude Code and Codex a local MCP search
tool, so they retrieve without Perch touching the prompt.
