# 213 — Agents: quality and open work

How Perch is tested, what has been verified against the vendors' agents
and what has not, and the limitations and the work still open.

- [Testing](#testing)
- [Verified and not verified](#verified-and-not-verified)
- [Limitations and open work](#limitations-and-open-work)

## Testing

| Suite | What it runs | Model calls |
| --- | --- | --- |
| `test/meter.test.js` | Usage, cost, the switch (until profiles), in throwaway homes and four timezones | no |
| `test/gateway.test.js` | The gateway file: parsing, what makes it usable, the template, in a throwaway directory | no |
| `test/relay.test.js` | The relay, against a stand-in gateway on the loopback interface: forwarding, streaming, headers read, errors passed on, a gateway that is down | no |
| `test/codexMeter.test.js` | Codex usage, in throwaway session directories | no |
| `test/models.test.js` | Catalog and command parsing | no |
| `test/voice.test.js` | The engine, against a stand-in server | no |
| `audio/test/recorder.test.js` | The recorder and its commands, with a library that plays back frames | no |
| `test/host.test.js` | The host, against a stubbed VS Code API and stand-in agents | no |
| `test/page.test.js` | The real page script, in jsdom | no |
| `test/otherWindows`, `otherChats`, `sharedTab`, `windowGoes`, `oneAgent` and `secretAsk`, each `.test.js` | Chats of other windows, and the ask for a hidden value in each: two windows or more, each a process of its own, joined by real sockets, or one alone, with a stand-in for its connection ([note 211](211-agents.architecture.md#testing-two-windows)) | no |
| `test/harness.mjs` | Live: both agents, catalogs, usage, queueing, the secret check | **yes** |

`make test-offline`, in `parts/agents`, runs all of these but the last, and the
many added since (every test file there: `testFiles` in its `package.json`).
`make test` there runs the live one too.

### Rules learned the hard way

1. **Assert on what is rendered, not on attributes.** A test checked the
   `hidden` attribute while a `display: flex` rule overrode it, so every
   pane drew on top of the others and the test passed. It now checks
   computed style.
2. **`set -o pipefail` before any pipeline that gates a commit.** A
   failing suite was piped through a filter, the filter's status won,
   and a commit went in with a test failing.
3. **The page script lives in a template literal.** An escape written one
   level short, `\n` for `\\n`, becomes a raw line break inside a string
   and the script does not parse. The page test checks parsing first and
   names this cause.
4. **Never touch the user's own Claude or Codex files.** Each
   `install()` in the tests is a machine of its own, with a fresh home
   and profile list, so no test reaches the real `~/.claude`,
   `~/.claude.json`, `~/.codex` or `~/.config/agentic-works`
   (`test/stubs.js`). The live check, which reads the user's Claude
   settings, compares that file before and after. Until profiles
   (2026-12-04) this rule named the backend switch, which wrote it.
5. **Do not call the usage endpoint in a loop.** It rate-limits. The live
   check treats a rate limit as a skip.
6. **Kill test processes by name, not by pattern.** A pattern that
   appears in the command that runs it matches that command's own shell.
7. **Anchor time-dependent tests to local noon.** "Today" is a local
   notion, and a fixed UTC instant lands on different days.
8. **A stand-in must behave like the real thing.** A stand-in server that
   answered requests concurrently produced failures the real server
   cannot.
9. **Point the tests at a gateway file of their own.** The default path
   is a real file on the developer's machine; a host test read it and
   found a gateway on offer that the test had not made. The stub now
   names a path that does not exist, and the gateway tests write their
   own file in a throwaway directory.
10. **Probe the CLI from a clean environment.** A probe run from inside a
    Claude Code session inherits its variables (`CLAUDECODE`,
    `CLAUDE_CODE_CHILD_SESSION`, its effort), and the CLI it started
    answered `supportedModels()` without the `default` entry, which
    looked like a finding about the SDK. Probes now run under `env -i`
    with only `HOME`, `PATH`, `USER` and `LANG`.

---

## Verified and not verified

### Verified against real services, on the development machine

| Claim | Evidence |
| --- | --- |
| Both agents run on existing logins | Live harness, every run |
| Claude's permission callback | A `Write` prompted, was allowed, and wrote the file |
| Live effort change | Started at low, switched to medium, completed a turn |
| Context usage and slash commands | 3% of a 1M window; 69 to 70 commands |
| Claude queueing | Two messages sent together answered in order, idle once |
| Claude's idle word | `session_state_changed` running/idle arrives when `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1` is in the CLI's environment; without it the SDK has the CLI mark it host-only and swallows it (probed 2026-09-30; 6 state words over the harness run) |
| Claude catalog without a request | 11 models in about 0.5 s |
| The traffic switch and the Claude catalog | Claude Code 2.1.322 on the subscription (2026-11-10): 13 models; with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` inherited, 4; with `''` over it in the process's settings, 13 again; with `0` over it, 4. The live harness repeats the first three on every run |
| The model a Claude session starts on, read without a request | SDK 0.3.284's CLI on Bedrock, idle, in a clean environment (2026-10-15): `getContextUsage({ detail: 'summary' })` gave the start model's id. With `ANTHROPIC_MODEL` set to Sonnet 4.6, the catalog named the default Sonnet 4.6, efforts low to max with no `xhigh`, in 712 ms; with the settings' `model` set to Fable, as on the desktop, Fable, in 694 ms. With either, and with neither, the SDK's `default` entry was the built-in Opus 5.5 |
| Default in a running Claude session is the built-in default | The same CLI (2026-10-15): started on `ANTHROPIC_MODEL`, on the settings' `model`, and on neither, `setModel(undefined)` then reported Opus 5.5 each time. One request after it, from a start on Haiku 4.5: `init` and the answer both Opus 5.5, $0.07 |
| Codex usage, fresh after a turn | A reading zero to one second old |
| Claude usage response shape | Parsed three limits from a live response |
| The usage endpoint rate-limits | Observed HTTP 429 |
| Whisper on the GPU | 11 s of speech in 0.3 s, transcribed exactly |
| Whisper resampling, silence, CPU fallback | 48 kHz input; empty result for silence; `small` on CPU in 1.9 s |
| The recorder library loads and opens a device | Captured frames |
| Unplugged-jack detection | This machine's input reported `unplugged` |
| Dictation end to end | Messages dictated into a tab by the user, 2026-09-30 |
| System prompt size, SDK default against Claude Code's | 15,226 and 21,581 tokens written to the cache on a first turn (2026-09-30) |
| Images reach both agents | A solid red 64×64 PNG; both answered "Red" |
| A Claude question round trip | Claude asked "Which colour do you prefer?", perch answered "Blue", Claude replied "You chose Blue" |
| Renaming a Claude session | On a copy of a real session in a temporary config directory: the custom title was written and read back |
| Reading real records | 23 sessions listed for a folder; transcripts of 86 and 169 entries read |
| A Codex model switch is accepted | A thread on `gpt-5.5` was taken up on `gpt-5.6-luna`; Codex noted the change. The turn itself was refused by a usage limit |
| The packaged extension runs | From the unpacked `.vsix`, Claude answered through the Claude Code extension's program |
| The environment's token wins over the login | With an OAuth login in `~/.claude`, `claude -p` run with `ANTHROPIC_BASE_URL` pointing at a local listener and `ANTHROPIC_AUTH_TOKEN=probe-…` sent `Authorization: Bearer probe-…` to the listener's `/v1/messages`, no `x-api-key`, and nothing to Anthropic (2026-10-01, Claude Code 2.1.119). This is what lets a gateway tab share `~/.claude` with the others |
| The gateway names the deployment in a header, not the body | Direct calls to a LiteLLM gateway with a routed model name answered with the deployment's model or the alias in the body and the deployment in `x-litellm-model-name` in the headers, with `x-litellm-attempted-fallbacks`; through Claude Code the body says the alias. LiteLLM 1.102.0, 2026-10-01 |
| Claude Code through the relay | The real Agent SDK, `ANTHROPIC_BASE_URL` on the relay, the relay on the gateway: a turn streamed and answered in 4.5 s; the relay saw `/api/hello` (302, no model) and `/v1/messages?beta=true` (200, `global.openai.gpt-6-luna`) (2026-10-01) |
| Installation from the marketplace, and under Remote-SSH | Perch 0.6.1 through 0.6.37 and Perch Audio 0.1.0 through 0.3.5 published; installed on a CPU-only JupyterHub container over Remote-SSH and used there daily since 2026-09-30, with Perch Audio on the desktop recording for it |
| A Bluetooth headset as the microphone | Galaxy Buds Live, in A2DP with no source: switched to `headset-head-unit-msbc`, the source "Galaxy Buds Live (0310)" appeared in about a second, recorded, switched back (2026-09-30). The user found a condenser microphone clearer and kept it |
| Codex without a sandbox where the kernel forbids user namespaces | On such a container `bwrap` failed every command and `features.use_legacy_landlock` panicked; `danger-full-access` ran `echo` and `uname` through one `codex exec` (2026-09-30) |
| Codex's device-code login, as far as ChatGPT allows it | `codex login --device-auth` printed the link and code on the container; ChatGPT's consent page then asked for a setting the account could not turn on. The user's own login was copied to the container instead (2026-09-30) |
| A LiteLLM gateway is Anthropic-compatible | One serving `/v1/messages`: Claude Code, which speaks nothing else, runs through it (the relay row above) |
| A streamed response carries no price from the gateway | The same `Reply with ok` to a LiteLLM gateway twice (2026-10-02): unstreamed, `x-litellm-response-cost` and the parts; streamed, no `x-litellm-response-cost`, the parts at `0.0`. Both carried `x-litellm-model-name`, `x-litellm-call-id` and `x-litellm-key-spend`; the proxy said `x-litellm-version: 1.102.0`. The management routes (`/model/info`, `/key/info`, `/spend/logs`) answered 401 to the token: no price catalog or after-the-fact lookup from the client |
| LiteLLM's public table names the gateway's deployments | `xai/grok-4.6`, `gpt-6-luna` and `openai.gpt-6-luna`, `claude-opus-5-5` and the Bedrock spellings are all entries (4,453 entries, 3 MB, 2026-10-02) |
| A gateway tab under a `settings.json` that forces Bedrock | In a throwaway `CLAUDE_CONFIG_DIR` whose settings set `CLAUDE_CODE_USE_BEDROCK=1` and a Bedrock `ANTHROPIC_MODEL`, with a stand-in gateway on the loopback (2026-10-05): the gateway's variables in the environment alone, nothing reached the gateway (the CLI went to Bedrock); with `--settings '{"env":{"CLAUDE_CODE_USE_BEDROCK":"0"}}'` the CLI's request arrived at `/v1/messages`; through the Agent SDK with `gatewaySettings(...)`, it arrived with the file's model and the token |
| The gateway on a machine pinned to Bedrock, first run to first answer | A remote container (2026-10-05): `CLAUDE_CODE_USE_BEDROCK=1` in both `~/.claude/settings.json` and the container's environment, a Bedrock `ANTHROPIC_MODEL` exported, no gateway file. A tab put on the gateway held its message with the note and its two buttons; the file was made from the template, then filled; the next message was answered through the gateway (a `via` line, the file's model on the model button, cache pill 60m), the window's Bedrock tabs untouched |
| Deleting a session, by each agent's own means | Two sessions made for the purpose in a temporary folder (2026-10-05): a Claude one, listed by the SDK before `deleteSession` and not after (`getSessionInfo` then answers nothing); a Codex one, whose rollout was there before `codex delete --force` and gone after |
| A streamed response's token counts arrive at its end | One streamed request to a LiteLLM gateway (2026-10-05): `message_start` usage `input 0, output 0, cache 0`; `message_delta` usage `input 9, output 17`. On a remote container the estimate taken at the start had read ≈$0.0000 for a turn whose record shows 92,842 tokens written |
| What Codex's cache is worth on Luna through Bedrock | A five-turn session on `us.openai.gpt-6-luna` through the runtime endpoint (2026-10-06): read README and design, four questions on them. 401 K input tokens in all, of which 352,575 read from the cache, 48,424 written, 22 sent fresh; 4,474 out. As billed at Bedrock's list prices $0.0130; the same tokens with no cache $0.0466: 72 % less. The hits are within a turn as much as between turns: the first turn, a dozen file reads, already read 61,679 tokens from the cache of its own earlier steps |
| The runtime endpoint's extra tokens were the connector apps | Requests captured against a stand-in endpoint (2026-10-06): runtime with `us.openai.gpt-6-luna` 236 KB, 25 tools (218 KB: `mcp__codex_apps__chatgpt_space` 62 KB, `sites` 41 KB, `gmail` 33 KB, `google_calendar` 18 KB, …, `multi_agent_v1` 10 KB); Mantle with `openai.gpt-6-luna` 51 KB, 16 tools (27 KB, `tool_search` among them); instructions 18 KB and the three input items identical. Of five overrides tried, only `features.apps=false` changed anything: 44 KB, 11 tools. Real turns with it: runtime 7,914 in, Mantle 9,220 in, both `ok` |
| Codex on Amazon Bedrock | `codex exec` with the built-in provider and the user's AWS profile (2026-10-06): Mantle in us-east-1 with `openai.gpt-6-luna` answered (12,412 in, 5 out); the runtime endpoint in us-west-2 with `us.openai.gpt-6-luna` answered (37,536 in); Mantle in us-west-2 was 404 for every spelling; the runtime endpoint refused `openai.gpt-6-luna` without the cross-region prefix. Then one turn through perch's `CodexAgent` with the Bedrock options and no model chosen: `ok`, the model sent as `openai.gpt-6-luna` |
| Codex's prompt cache holds on Bedrock | Three one-line turns in one thread on Bedrock Mantle, GPT-6 Luna (2026-10-06), Codex's cumulative usage: input 12,438 / 24,894 / 37,425, cache reads 0 / 12,396 / 24,810, so each turn after the first read its whole prefix from the cache and wrote only its own ~12.4 K (the system instructions and tools; a turn's own text is a few hundred). The same three turns on the ChatGPT backend: input 14,508 / 29,511 / 44,542, cache reads 11,008 / 25,088 / 36,096 (the first turn already hit a shared prefix), no writes reported on the plan. So Bedrock Mantle carries OpenAI's prompt caching through: automatic prefix caching within a thread, and the usage in OpenAI's shape (`cached_input_tokens`, `cache_write_input_tokens`, so writes billed the GPT-5.6 way). Two differences: no cross-thread hit on a first turn (identical runs 15–20 minutes earlier had cached nothing reusable: the cache is scoped by `prompt_cache_key`, which Codex sets to the thread id, or its lifetime is shorter than OpenAI's 30 minutes), and no published TTL |
| Codex in a multi-root VS Code workspace | An eleven-folder workspace (2026-10-07): after Perch passed the ten secondary roots as SDK `additionalDirectories`, a new Codex session in **Workspace** mode reported every folder as a writable workspace root, including `/git/ai-assistant`; the offline host test also verifies deduplication and the real agent's SDK options |
| A revoked Codex login, as `codex exec` reports it | The desktop's login, a copy of which had been put on a remote container by hand on 2026-09-30, failed on 2026-10-12 15:54 UTC, five minutes after the container refreshed its copy (15:49): `codex exec` (0.159) wrote ten JSON errors `Reconnecting... n/5 (workspace routing discovery unauthorized (401))` and `turn.failed` with the same, and in its log `auth error code: token_revoked` and `TokenErrorDetail { error_code: Some("refresh_token_invalidated"), error_message: Some("Your session has ended. Please log in again.") }`; `auth.json` was not rewritten by the failed attempt. `codexAuth.refused` takes all of them; the container's copy went on working |
| A ChatGPT plugin installed for Perch's Codex, and its connect link | A remote container (2026-10-09), with the binary perch runs there (the ChatGPT extension's `codex-cli 0.162.0-alpha.17.2`): `codex plugin add sharepoint@openai-curated-remote --json` installed version 0.1.8, `authPolicy: ON_INSTALL`, with no prompt and no change to `config.toml`; `codex plugin list` then said *installed, enabled*. The next `codex exec` had `microsoft_sharepoint.search` and called it on a SharePoint site; it answered `connector_1e4f6a44acf14e3ca1d96672f8c945bc is not connected` (`USER_NOT_LOGGED_IN`) with `_meta._codex_apps.connector_auth_failure` `{auth_reason: missing_link, install_url: https://chatgpt.com/plugins/plugin_connector_1e4f6a44acf14e3ca1d96672f8c945bc}`; the model reported that no link was given |
| A queued Claude message taken back by Claude Code | The vendor extension's Claude Code (2.1.295) on Haiku (2026-10-09): a message queued 2.5 s into a long first turn and handed over, then `cancelAsyncMessage` 0.6 s later: `{cancelled: true}`, and the session had one turn and one result. Left queued instead, it ran, and the turn that took it up was stamped with its uuid. Cancelled after a short first turn had ended: `{cancelled: false}`, and it ran: too late, as the tab says |
| A gateway's key refused with messages queued, then a new key saved | Perch's host code and `ClaudeAgent`, with a throwaway home and a stand-in gateway on the loopback (2026-12-23), on Claude Code 2.1.321 (the Agent SDK 0.3.321's) and 2.1.351 (the Claude Code extension's, with the 0.3.330 that ships). As it was (2.1.321): the first 401 stopped the turn, and the message queued behind it went next in the same process, on the same key. Eight of its requests were refused, and the tab was still at Working… when the watch ended, 99 s later. Two queued went together, as one turn. Now, on both: the two taken back at once (within 25 ms on 2.1.321), the tab idle at the refusal, and the three messages in the box. With a new key saved in the gateway's form, the message sent again went to a new process, which resumed the session and was answered on that key; so did a message sent after a key that worked had been replaced. With another gateway's profile picked during the refused turn (2.1.351), the tab moved at the refusal and answered on that profile's key; as it was, it was still retrying the old one 20 s later. With a `ClaudeAgent` that can't take a message back, the queued turn was refused, and said, as the first was. 2.1.119, of April, gives them back too |
| Sub-agents and async questions read from a running Codex turn's file | The user's own thread (2026-10-09, 49.5 MB, two days): read back in 195 ms as 2,587 events with 365 sub-agent lines and 6 past questions, no collaboration call left as a tool call; a watch on the running turn said `desktop_local_conversation answered` and `desktop_audio_transport reported` as they were written. The record shapes were read from 127 session files: `SubAgentActivity` kinds started 42, interacted 366, completed 77, interrupted 2; reports to `/root` MESSAGE 224, FINAL_ANSWER 76; seven async questions, all answered `{"accepted":true}` by Codex itself |
| Each sub-agent's model and tokens from its own thread file | The same thread on 2026-10-12 (77 MB, five days, 74 sub-agent threads of 0.2–8.7 MB): read back in 822 ms as 3,892 events with 759 sub-agent lines; every one of its 146 end lines was given `info` for the turn it ended in (133 on `gpt-6.1-sol`, 13 on `gpt-5.6-sol`: the parent was moved from one to the other on 2026-10-08, and each sub-agent kept the model it started on), the last, `capture_failure_diagnosis` (Lagrange), at 2 turns, 2.1 M input nearly all cached, 5.6 k output; read over its whole life, as the first version did, the same line said 17 turns and 14.4 M. The turn of 16:30 that day, whose foot said `…` for that sub-agent (started 2026-10-09, given a follow-up), was replayed through the watch from its root file: found by the follow-up's `interacted`, said as `gpt-6.1-sol` · ultra, 1 turn, 485 k input, 1.3 k output. The three record shapes (`turn_context` model/effort, `token_usage_record` usage, `session_meta` agent_nickname/parent_thread_id/agent_path) were read from those 74 files and the root's; one sub-agent spawned 29 s after the parent's model change held 30 token-less `turn_context` records on the old model before its real turns on the new, which the table shows as both. Not yet seen in a running perch turn after that fix |
| A Codex session's usage, thread by thread | The user's thread on 2026-10-12 (95 MB, its 76 sub-agents' files all found): read in 0.9 s. The main thread 207 turns (226 context records: 21 turns recorded theirs twice), on `gpt-5.6-sol` for 95 and `gpt-6.1-sol` for 112; at LiteLLM's list prices fetched that day (`gpt-6.1-sol` $2, $0.10 cached, $10 out per million; `gpt-5.6-sol` $4, $0.40, $20), ≈$82.46, and the sub-agents ≈$58.79, 42 % of ≈$141.26. 65 of its first 74 sub-agents were forked: 390 copied contexts against 161 of their own, and none of their 2,121 token records named another thread. `inference_adapters` showed 17 turns before the fix and 10 after; `mic_research` 2 and 1 |
| A web search as `codex exec` reports it | `codex-cli 0.159.0`, the binary the SDK carries, on `gpt-6.1-sol` in code mode (2026-10-12), asked to search, open the page found, and look for a phrase in it: three `web_search` items, each `item.started` with `query: ""` and `action: {type: "other"}`, and `item.completed` with `{type: "search", query}` and 12 results; `other` with an empty query and the page as its one result; `{type: "find_in_page", url, pattern}` and the page. Each result: `type`, `domain`, `ref_id`, `snippet`, `title`, `url` (and `thumbnail_url` for a page). The rollout file spells the last `findInPage` and gives a search's `queries` |
| What Claude Code sends through a gateway, with and without the hour flag | A stand-in gateway on the loopback read the bodies: with the gateway file as it is, `cache_control.ttl` is `1h` on every cached block; with `ENABLE_PROMPT_CACHING_1H` unset, no `ttl` at all (2026-10-02). A real turn through a LiteLLM gateway with the flag answered (22,306 tokens written); its usage carried a zeroed `cache_creation` breakdown, so the route accepts the field; whether the hour took upstream is not visible from the client (the `total_cost_usd` of that run was Claude Code's own reckoning, Opus-class list prices at the five-minute write rate for a model name it does not know, not the gateway's figure) |

### Not verified

| Claim | Why not |
| --- | --- |
| **Anything under Remote-SSH** | Run daily on a remote container since 2026-09-30 (*Installation from the marketplace, and under Remote-SSH*, above). Before that it had not been run in a remote window; the design follows VS Code's documented extension-kind model |
| **Agentic Works Audio on macOS or Windows** | Prebuilt binaries ship for both. Not run. Checked 2026-11-02 without a Mac: the recorder's `mac/arm64` and `mac/x86_64` libraries are in the package (`vsce ls`), `ctranslate2` has an Apple-silicon wheel and `faster-whisper` is pure Python, the CUDA wheels are gated to Linux by their markers, and the server ends at CPU/int8, so a Mac runs `small` on the CPU (no Metal or CoreML path in CTranslate2). First things a Mac would exercise: the microphone permission prompt (TCC) — declined or unshown, the recorder gets silence rather than a clear message; and device handling, which is Linux-only (`probeInputs`, the headset profile switch), so a Mac uses the system default input with no unplugged-jack detection. The designed case from a Mac is Remote-SSH: Agentic Works Audio records locally, Whisper runs on the remote |
| **Microphone permission prompts** | No device to trigger one |
| **The page in a real webview** | Tested in jsdom, which does not lay out or paint. Visual defects have been found by eye and fixed |
| **Editor-tab restoration in VS Code** | The serializer is tested against a stub. Seen in a live window since: after a restart Sean's tabs came back (2026-12-01, [note 215](215-agents.changes.md#moved)) |
| **Codex cache reuse across `exec` processes** | Inferred from the design and the `cached_input_tokens` figures; the SDK exposes no cache key |
| **Group locking, the sessions list, and the question card in a live window** | Tested against stubs and jsdom. In use in live windows since; what Sean found wrong there, and its fix, is in [note 211](211-agents.architecture.md#locking-the-editor-group) (the lock), [note 101](101-agentic-works.md) (the list, 2026-12-22) and [note 215](215-agents.changes.md#dock) (the card) |
| **The browser sign-in for Codex over Remote-SSH** | The port-forwarded return trip (`asExternalUri` on `localhost:1455`) is tested against stubs; the remote container was already logged in when it was built |
| **The gateway's model menu and the sticky default in a live window** | Tested against stubs. Since 0.7.19 the menu is the gateway's own list, asked of it, with the file's names as the fallback; the sticky default went with profiles in 1.1.34 ([note 212](212-agents.features.md#usage-meters)) |
| **Fast mode against the service** | The toggle beside the pill, the tab's state and the agent's calls are tested against stubs and jsdom ([note 212](212-agents.features.md#the-composer), 2026-12-22). Claude Code's side was read in the 2.1.321 program and not run, since it bills at a higher rate: that a process started with `fastMode: true` in its launch settings reports `on`; that `applyFlagSettings` turns it on and off in a running session, and on Fable 5.2 only from off; that it takes such a change at once, while a turn runs too, and one that comes while a change of model is on its way behind that one; that a turn runs at the speed it began with, and says how fast mode stood then on its first message and on its result; which reasons it gives when it is off; and that, when usage credits run out in a turn, it gives a notice and goes on reporting `on` |
| **A second gateway** | One file, one gateway, until 1.1.34. Since then each gateway profile has a file of its own ([note 230](230-profiles.how-a-tab-connects.md)) |

---

## Limitations and open work

| Item | Notes |
| --- | --- |
| Codex approvals cannot prompt, and Codex cannot ask a question | A property of `codex exec`. Codex's `request_user_input` needs the app-server protocol, at the cost of rewriting the Codex integration. A question it asks and does not wait for (`request_user_input_async`) is shown as a card since 0.6.52, and the answer goes as the next message |
| A Codex name written by perch may not show in the ChatGPT extension | perch appends to `session_index.jsonl`, Codex's own name file; Codex also keeps titles in a database perch does not write |
| Resumed transcripts show the last thousand entries | Older ones are the agent's; a note says how many |
| No streaming for Codex text | The SDK reports completed messages |
| Mentions are inserted as text | The agent resolves `@path`. Done in 1.1.34: a file is a chip above the box, and its path goes in a block after the message ([note 223](223-tab.adding-files.md)) |
| AI Meter's fixes are not upstreamed | The rate-limit back-off and the settings safeguards would benefit the standalone extension |
| Two extensions poll the usage endpoint | While AI Meter is also installed, both query it. Uninstalling AI Meter removes the duplicate |
| Agentic Works Audio must be installed by hand from a `.vsix` | No longer: it comes with Agentic Works, through `extensionPack`, and the installer adds it where it is missing ([note 260](260-audio.md)) |
| No syntax colouring in code blocks | The Markdown renderer draws code as text |
| One gateway at a time | The file names one. Done in 1.1.34: each gateway profile has a file of its own ([note 230](230-profiles.how-a-tab-connects.md)). `CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY` could also let Claude Code list the gateway's own models for the menu; off in the user's file, and not used: since 0.7.19 perch asks the gateway for them itself |
| The footer's cost estimate has no fast rate | In cost mode the footer prices transcripts from its own list ([note 212](212-agents.features.md#usage-meters)), so it reads low for a tab in fast mode on an API key; a turn's own cost in the tab is Claude Code's figure, at the fast rate ([note 212](212-agents.features.md#the-composer), 2026-12-22). A transcript's usage record carries `speed` (`standard` seen; no fast turn has been run), so a fast rate for a record that says fast would be the remedy |
| A change of fast mode Claude Code does not take | Its answer does not say the change was left undone. After a turn-on not taken the tab says so, goes to standard speed and tells its process off; after a turn-off not taken it says, once, that fast mode may still be on, and does not ask again ([note 212](212-agents.features.md#the-composer), 2026-12-22). Until the next turn says how it stands, the tab cannot know which it is |
| The fast-mode toggle shows its choice before Claude Code has confirmed it | The toggle is lit from the click, and what Claude Code says comes with the next turn's first message: a refusal turns it off then, with a line ([note 212](212-agents.features.md#the-composer), 2026-12-22). So for the length of one message's start it can be lit in a tab that will be refused; and for a turn longer where the click came right behind a message sent, all that turn says of fast mode being dropped as of before the change |
| An API key's fast-mode toggle can show where the key has no fast mode | The toggle follows the key's own model list, loaded on that key since 2026-12-24 (*Backend-correct tabs* below, 7); until then it followed the window's, the one a sign-in on `~/.claude` has. Whether Claude Code leaves fast mode out of the list of a key whose organization has none hasn't been tried. Where the toggle shows and the key is refused, the tab says so and runs at standard speed ([note 212](212-agents.features.md#the-composer), 2026-12-22) |
| A gateway tab is told apart in the footer, not the tab bar | By choice ([note 212](212-agents.features.md#usage-meters)): the tab is Claude's. A small `gw` mark on the title would be the cheap remedy if wanted. Since 1.1.38 a tab's icon is its profile's: the company's profile has the company's mark, and an icon can be picked for any other ([note 230](230-profiles.how-a-tab-connects.md#a-profiles-icon)) |
| Backend switch under a gateway pinned in `settings.json` | Fixed in 0.6.55: see *Backend-correct tabs* below. The window's switch itself went with profiles, on 2026-12-04 ([note 230](230-profiles.how-a-tab-connects.md)) |
| The changes of 2026-11-28: a "no" to a card, the dock for prompts that wait, links to images | What was measured, what was not tried in a window and what is open (Stop leaves a message queued in Claude Code to run) are in [note 215](215-agents.changes.md#open). A card Claude Code has taken back no longer stays live on the page (2026-12-01, [note 215](215-agents.changes.md#taken)) |
| A request sent with no key, refused, is taken for the tab's key | As it starts, Claude Code asks the gateway one thing with no key (`HEAD /api/hello` in 2.1.351, `HEAD /` in 2.1.119), and the relay reports any 401 or 403. Behind a gateway that refuses that one, the first turn of each process is stopped, and the note blames the key. Seen with a stand-in gateway only (2026-12-23); the gateway in use answered it with a 302 (*Claude Code through the relay*, above). The remedy: the relay reports a refusal only of a request that had a key |

### Backend-correct tabs (0.6.55): subscription / gateway / API first-class

**Problem.** When `~/.claude/settings.json` pins a gateway for *all* Claude Code (`ANTHROPIC_BASE_URL`
plus an `apiKeyHelper`, as a managed machine may), a tab set to **subscription** or
**API/Bedrock** still runs on the gateway, yet the footer prints "sub" and the model menu lists the
gateway's own names. The label lies and the list is wrong. Perch should present every
backend truthfully, independent of what the machine pins.

**Root cause (code spots).**
- `claudeAgent.js:78` passes Claude Code's `--settings` **only for gateway tabs** (`gatewaySettings`).
  Non-gateway tabs pass nothing, so the pinned `settings.json` wins and the tab runs on the gateway.
- `extension.js:300` `catalog()` returns `Gateway.gatewayModels(...)` for gateway tabs, else the single
  `view.catalog.claude` — which `extension.js:1122` loads **once**, via `loadClaudeModels()` under the
  pinned env, so it *is* the gateway catalog. Sub/API tabs therefore show gateway models.

**Verified gate (2026-10-22).** `--settings` with `{"env":{"CLAUDE_CODE_USE_BEDROCK":"0","ANTHROPIC_BASE_URL":""},"apiKeyHelper":""}`
**does** take the CLI off the pinned gateway: it then rejected the gateway's model name as an
*unrecognized model* (that name exists only on the gateway) instead of answering. So a per-backend `--settings`
override works. It also proved a second requirement: switching off the gateway must **also drop the
gateway's `model`**, or the subscription 400s on an unknown id.

**Plan (coupled — they move together).**
1. **Per-backend `--settings`.** Add `offGatewaySettings(bedrock)` → `{env:{CLAUDE_CODE_USE_BEDROCK:
   bedrock?'1':'0', ANTHROPIC_BASE_URL:''}, apiKeyHelper:'', model:''}`. In `claudeAgent.js:78`, pass it
   for non-gateway tabs (gateway tabs keep `gatewaySettings`). This routes sub/API tabs off the pinned
   gateway.
2. **Per-backend catalog.** `loadClaudeModels` gains a `settings` arg (passed to the SDK `query`
   options); load `view.catalog.claude` under the subscription override so a sub tab lists native
   `Opus/Sonnet/Haiku`. Gateway tabs keep `gatewayModels`. (A machine with no subscription login simply
   gets no sub catalog and falls back to the static list — honest.)
3. **Model reset on switch + honest label.** On a non-gateway tab, don't carry a model that isn't in
   its catalog (drop to default); the footer label then reflects the real backend (the `gw`/label code
   at `webview.js:1095/1103` already distinguishes — it just needs the routing to be real).
4. **The model slots too (found 2026-10-23, before the release).** Clearing `model` was not enough: the
   pinned file also sets the model slots (`ANTHROPIC_DEFAULT_OPUS_MODEL` and the Sonnet and Haiku ones) to
   the gateway's names, so the sub catalog still resolved Opus, and Haiku, which Claude Code's background
   calls use, to names that are refused off the gateway. `offGatewaySettings(bedrock, inherited)` also sets
   each of `OFF_GATEWAY_VARS` (every variable in which Claude Code takes a model's name, `ALL_MODEL_VARS`,
   and the gateway's `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS`) to what the tab inherits,
   the machine's own export, when that suits the backend (a Bedrock id such as
   `us.anthropic.claude-sonnet-4-6` only on Bedrock), else to `''`, Claude Code's default.

   Fable's slot, `ANTHROPIC_DEFAULT_FABLE_MODEL`, was missing from the list until 2026-12-24. Where a gateway's
   setup fills it too, `fable`, chosen in the menu of a tab off the gateway or given to a sub-agent there, was
   sent as the gateway's name and refused ("There's an issue with the selected model"). The menu didn't show it
   on a sign-in or an API key, where it said "Fable 5.2"; on Bedrock it listed the gateway's name. Claude Code
   has a slot for each of its aliases, and `test/gateway.test.js` checks the list against what the Agent SDK
   has, so that the next alias isn't forgotten. Checked with the bundled Claude Code (2.1.321) in a
   network of its own, with stand-ins for Anthropic's API and Bedrock's, on a settings file that fills every
   slot: on a sign-in, an API key and Bedrock, `fable` is sent as its own name (`claude-fable-5-2`, with
   Bedrock's prefix there) and is still in the menu. A sub-agent on Fable was tried on the first two.
   Built on branch `fable-own-sign-in`, from local main at `728fca6e`, merged locally into main in `5afd654e`
   and included in 1.1.57.

   Four names that aren't an alias's were still missing (found 2026-12-25): `ANTHROPIC_DEFAULT_MODEL`, the default
   where nothing else says which; `CLAUDE_CODE_AUTO_MODE_MODEL`, which checks the commands of a tab in auto mode;
   `CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL`, a workflow's agents'; and `CLAUDE_CODE_BG_CLASSIFIER_MODEL`, which
   2.1.321 has but doesn't read. With the first set for a gateway, exported or in a pinned machine's file, no message
   of a tab off that gateway was answered; with the second, auto mode couldn't check a command. The test takes every
   name of a model now, not the aliases' alone, and a company's names (`isModelVar`) are told by the same list.
   Checked as above: each of the names set for a gateway, exported and in a pinned machine's file, on a sign-in and on
   Bedrock. None gets there any more; a workflow's agents weren't started.
   Built on branch `own-keys`, from local main at `6bc73c0d`, merged locally into main in `73d7bb0b` and included
   in 1.1.59.

   **The models named for Bedrock count there (2026-12-24).** With no gateway pinned, a Bedrock profile's process
   has settings of its own too (`ownBackendSettings`), and since 2026-12-03 they set these same names to the
   machine's exports, else to `''`. They rank above `~/.claude/settings.json`, so a model named in that file, where
   the README says to name it, never counted in a tab: the tab ran Claude Code's default, which the AWS account may
   not have, while `claude` in a terminal ran the one named. Now the names are read from the file's `env` block as
   the process starts (`bedrockNames`), and go in its settings over the exports, as Claude Code puts the file over
   the environment. The betas switch goes with them.
   - None are taken where the machine's Claude Code (the file's `env` over the environment) is set up for a gateway or
     another cloud: the names are that one's then, and Bedrock would refuse them.
   - A process keeps the names it started with. When they change, an open tab on Bedrock starts a new one as its next
     message is sent, and says so, as with a gateway's file (`namesChanged`). So whoever names a model because the
     default was refused goes on in the same tab.
   - A file that can't be read, saved half done in an editor say, changes nothing: the tab's process runs on, where it
     would have started again without the names, and once more as the file was whole. One that starts meanwhile has no
     names, and the tab takes them once the file is whole. The gateway's pin is read the same way now (`pinChanged`).
   - The names are for every Bedrock profile. One with a region's prefix is asked for as it is, so a profile in another
     part of the world, which ran on its own region's default before, is now refused it. One without
     (`claude-opus-4-8`) gets each region's: tried with `us-west-2` and `eu-west-1`. The setup note says so.
   - Names in a project's own `.claude/settings.json` don't count on a Bedrock tab, as before.
   - The model menu's list is loaded with the same settings, and again as a tab's process starts with other names (7).
     With an Opus named it has that one in place of the Opus versions, as Claude Code's own `/model` does.
   - The first way tried left the names out of the process's settings, for Claude Code to read from the file itself.
     In a folder whose own settings set up a gateway, Bedrock was then asked for the gateway's names, so it was
     dropped.

   Checked with the bundled Claude Code (2.1.321) in a network of its own, with a stand-in for Bedrock: the default,
   the Opus alias, small work and a sub-agent each ask for the model the file names, and so does an open tab after
   each change. Beside a gateway, pinned or by a token, Vertex or Foundry, and on a sign-in or an API key, the same
   models are asked for as before.
   Built on branch `bedrock-named-models`, from local main at `0af4f498`, merged locally into main in `87c64362` and
   included in 1.1.58.

   **A gateway's names, exported (found 2026-12-24).** Where VS Code's environment has a gateway's address and its model
   names, from a shell's startup file say, the tabs off that gateway took the names for the machine's own: a sign-in and
   an API key asked Anthropic for `acme-opus`, and a Bedrock profile asked Bedrock for it. Neither has it, so a tab on
   its default was refused. Now one question decides for the file's names and for the exported ones (`setUpElsewhere`):
   whether what they stand beside sets up a gateway, or another cloud than Bedrock. If so, they are that one's, and no
   tab off it takes them (`ownNames`).
   - Names exported with neither count as before, beside Bedrock's switch too.
   - With more than one set up, it is the one Claude Code itself goes to (`machineGoesTo`): the first cloud switched on,
     Bedrock before the others, and a gateway's address only with none on. Before, a Bedrock tab took none of the names
     in a file that has a gateway's address beside Bedrock's switch, though `claude` in a terminal ran them on Bedrock.
   - Anthropic's own address (`https://api.anthropic.com`) is no gateway's. Before, a Bedrock tab took none of the names
     beside it in the file.
   - For the exported names only the environment is asked, not the file. A machine that has its gateway in the file and
     that gateway's models in an export still has them asked for off the gateway.
   - The traffic switch (5) is kept wherever it is exported, beside a gateway too: exporting it is how to stop that
     traffic ([SECURITY.md](../../SECURITY.md#what-leaves-the-machine)).
   - A gateway's tab whose own file names no model still asks for the exported one, as its menu says.

   Checked with the bundled Claude Code (2.1.321) in a network of its own: with a gateway and its names exported, a tab
   on a sign-in, an API key and Bedrock each ask for Claude Code's own default; with a name exported alone, or beside
   Anthropic's own address, for that one.
   Built on branch `own-keys`, from local main at `6bc73c0d`, merged locally into main in `73d7bb0b` and included
   in 1.1.59.

   **Names that still reach other tabs, as before (seen 2026-12-25).**
   - `ANTHROPIC_CUSTOM_MODEL_OPTION` adds a model to Claude Code's menu. Set for a gateway, it is in the menu of a tab
     off it too, and once picked there, each message is refused. It is left as it is: a sign-in's and an API key's tabs
     take no name from the file, so a model that someone adds there for Anthropic would go from their menus.
   - `modelOverrides` in `~/.claude/settings.json` maps Claude's names to a gateway's or to Bedrock's. A tab that goes
     elsewhere asks for the mapped name as well, and is refused. Claude Code merges the map with a tab's own, so an
     empty one undoes nothing: each name would have to be mapped to itself.
   - The file's `model`, where `/model` in a terminal saves one, is what a gateway's tab asks for on default, where the
     gateway's own file has no `ANTHROPIC_MODEL`.
   - With an `apiKeyHelper` in the file, a Bedrock tab takes none of its names, also where Bedrock's switch is on there
     and `claude` in a terminal runs them: a helper counts as a gateway's (`machinePinned`).
5. **The traffic switch too, on the subscription (0.7.18, found 2026-11-10).** A gateway's setup also puts
   `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` in the pinned file, since a gateway serves none of Claude
   Code's side traffic (feature flags, telemetry, error reports, update checks). A subscription tab taken
   off the gateway kept the switch, and with it on Claude Code lists a short set of models that can be a
   release behind: on a pinned machine the menu had four, its "Fable" still 5.1 the day after 5.2, where
   Claude Code without the switch listed thirteen, 5.2 among them. `offGatewaySettings(false, inherited)`
   now also puts the switch (`TRAFFIC_VAR`) back to what the tab inherits, the machine's own export, else
   `''`. The catalog is loaded under the same settings, so the menu and the tab agree. Measured with Claude
   Code 2.1.322:
   - `DISABLE_TELEMETRY=1` alone shortens the list the same way; `DISABLE_ERROR_REPORTING` and
     `DISABLE_AUTOUPDATER` do not. The full list seems to come with Claude Code's feature flags: the first
     start without the switch refreshed its cache of them (`cachedGrowthBookFeatures` in `~/.claude.json`),
     and with the switch on even a fresh cache is not used. So there is no setting for "no telemetry, full
     list".
   - The switch is on at any value. Over an inherited `1`, `0` in the process's settings left the list
     short; `''` brought it back.
   - The first list after the switch is lifted can itself be a release behind, because Claude Code lists
     from the flags it last cached and fetches new ones in the background. On the pinned machine the first
     load gave twelve models, without 5.2, and the next gave thirteen. **Agents: Refresh Model Lists**, or
     a window reload, is the remedy.
   - With the switch on the names still work: `fable` asked outright ran `claude-fable-5-2`. But a tab off
     a pinned gateway keeps only a model its catalog has (3), so no setting reached 5.2 there before this.

   A tab on API / Bedrock keeps the file's switch: Bedrock's list had 5.2 with the switch on, and such a
   tab's conversations do not go to Anthropic. `ownBackendSettings` leaves the switch alone too: with no
   gateway pinned, a switch in the file is the user's own. What changes for the user is in
   [note 212](212-agents.features.md#security-and-privacy), *What leaves the machine*. The live harness asks the real
   Claude Code on every run whether the off-gateway settings still bring the full list back.

   On a pinned machine the window's own list is loaded this way in every window, also one with gateway tabs alone,
   so Claude Code sends Anthropic its side traffic from there too. That stays as it is *(Sean, 2026-12-25)*: with the
   switch on, the menu would be the short list. SECURITY.md says so, and how to stop it.
6. **The other clouds too (found 2026-12-24).** Claude Code can run on six clouds, each behind a switch of its own:
   Bedrock and its second endpoint (Mantle), Vertex, Foundry, and the Claude Platform on AWS and on Google Cloud. One
   that is on goes before a login, a key and a gateway's address. A tab was told of two of them, Bedrock and Vertex.
   With another switched on, in `~/.claude/settings.json`, in the folder's own settings or by an export, a tab on a
   sign-in, an API key or a gateway sent its messages to that cloud, while its footer named its profile. Where that
   cloud was set up to need no credential, a gateway's tab sent it the gateway's token. Now a process is told of all
   of them, in its environment and in its settings (`cloudSwitches`): all off, but Bedrock's for a Bedrock profile.
   - Claude Code's switch for a gateway of its own kind (`CLAUDE_CODE_USE_GATEWAY`) is off too, except on a gateway's
     tab, which goes to its own gateway either way. With an address and a token beside it, it goes before every cloud,
     and had taken a Bedrock tab to that gateway.
   - Bedrock's second endpoint is left on a Bedrock tab as the machine has it: it is in the same AWS account.
   - A gateway's file keeps the last word: a cloud it switches on stays on.
   - `test/gateway.test.js` checks the list against the switches the Agent SDK names, so that the next cloud isn't
     forgotten.
   - A company's managed settings still win: they rank above a process's own, as they are meant to. A cloud switched on
     there takes every tab but Bedrock's.
   - Not covered: `~/.claude` signed in to a gateway of Claude Code's own kind (by `/login`, where a company has set one
     up). That sign-in is saved beside the login, and a process takes it up as it starts, before any cloud, key or
     login; nothing in a tab's environment or settings stops it. So every tab goes to that gateway, as `claude` in a
     terminal does, but one on a sign-in with a folder of its own, whose logins are its own.

   Checked with the bundled Claude Code (2.1.321) in a network of its own, with a stand-in for each cloud: the four
   kinds of tab, five clouds, each switched on in the three places. Each tab's message goes where its profile says;
   before, 36 of the 60 went to the other cloud.
   Built on branch `own-cloud`, on top of `bedrock-named-models`, merged locally into main in `87c64362` and
   included in 1.1.58.
7. **The model menu's names (found 2026-12-24).** The window has one list of Claude's models, loaded as it starts. With
   no gateway pinned it was loaded with `~/.claude/settings.json` as it stands, but for the clouds' switches, while a
   tab's process has settings of its own, which put aside the models the file names (4) and, on a sign-in, its `model`.
   So the menu could name models the tab doesn't run: Bedrock's or a gateway's (one set up with a token isn't taken for
   pinned), or the one `/model` in a terminal had saved. Tabs on an API key chose from that list too, though their
   settings aren't a sign-in's. Now a list is loaded with the settings and the environment its tabs' process gets
   (`loadClaudeCatalog`), and an API key has its own (`profileCatalog`).
   - A key's list is loaded on that key, as a tab opens on the profile or its submenu does. As with the others, no
     message is sent for it.
   - A profile's own list holds for the settings and the environment it was loaded with. Once a process of the profile
     would have others, the list goes and is loaded again (`modelsFollow`): at once as **Change…** saves a key, or
     Bedrock's profile or region, or Connect Claude edits its profile; else, as for the models named for Bedrock (4), as
     a tab's process next starts on it. Before, it stayed until **Agents: Refresh Model Lists**, so a profile moved to
     another region went on offering the models of the one it had left.
   - A list that couldn't be had holds for no launch, so it is asked for again as a tab's process next starts on the
     profile, or as the profile is changed; not as the tabs are drawn. Before, that too waited for the command.
   - Until a profile's own list comes, the window's stands in for it, as before (not on Bedrock), but only to pick a
     model from: a pick is held to what it says that model takes, one made with a switch from Codex too. It also used to
     decide which effort, and whether fast mode, a tab had already kept, so a tab on a sign-in in a folder of its own
     could lose them at a reload, where the account on `~/.claude` has less. Those now wait for the profile's own
     (`Session.standIn`). So does the check that keeps a gateway's model names off its tabs on a machine that pins one
     (3): with the window's list lacking the tab's model, a process that started first ran Claude Code's default, and
     nothing put it right as the profile's own came. Now the model goes with the process.
   - The window's list (`loadWindowCatalog`) is loaded in every window, on a sign-in or not. So the traffic switch (5)
     in the file still counts there, though a sign-in's own tabs put it aside; a pinned gateway's doesn't. With that
     switch in the file and no gateway pinned, this list and a key's stay Claude Code's short one, which can be a
     release behind.

   Checked with the bundled Claude Code (2.1.321) in a network of its own, on eight settings files, with a sign-in and
   an API key: the model a tab asks for on default and as Opus, beside the one its menu names. All 16 agree; before, 9
   didn't.
   Built on branch `own-cloud`, on top of `bedrock-named-models`, merged locally into main in `87c64362` and included
   in 1.1.58.
8. **A tab that waits to move (found in review, 2026-12-24).** Another profile picked while a Claude tab works moves the
   tab once its process is idle. Until then that process runs the turn, and those queued in it, on the profile left. But
   it was told each model and effort picked in the tab meanwhile, and fast mode turned on, which are for the profile the
   tab moves to. So the turn's next request asked the old account for a model it may not have (Bedrock's name for one,
   on a sign-in), and a turn queued behind it ran fast there, and was billed for it.
   - Now they are the next process's alone (`Session.leaving`, `tellChoice`, `tellFast`). The pill names the model
     picked, not the one the process left goes on reporting, and what that one says of fast mode isn't taken for a
     refusal of the tab's.
   - Fast mode the tab had is still turned off there, for the turns queued, as before.
   - With the profile left picked again before the turn ends, the tab stays, on the model and effort it had there, which
     the process still runs. Before, the process ran those picked for the other profile.
   - A Codex tab's process stays with the tab, and each of its turns starts on what the tab has then, so it is told as
     before.
   - A Claude process that has ended is told nothing, as with fast mode: the next one starts as the tab has it. The tab
     gave an error, `could not set effort: Query closed before response received`, for a change it had taken.

   Built on branch `own-cloud`, merged locally into main in `87c64362` and included in 1.1.58.
9. **A tab's key is its own (found 2026-12-24).** A tab's key or token was in its process's environment only, since its
   settings went as an argument, and any user of the machine can read a process's arguments. But Claude Code puts the
   `env` block of `~/.claude/settings.json`, and of a folder's own settings, over the environment. So a key or a token
   named there could go in place of the tab's:
   - A tab on an Anthropic API key ran on the key in the file, and that one was billed, while its footer named its own
     profile.
   - A gateway's tab sent its gateway the file's token in place of its own, or the file's key where its own is a key.
     With an `apiKeyHelper` in the file it sent the helper's key beside its own. Connect Claude writes one for **Use for
     `claude` in the terminal too**, so after that every gateway's tab sent the user's own Anthropic key to its gateway.
     With no key named anywhere, one that Claude Code's own `/login` had saved went along, beside the gateway's token.
   - So did the small run beside a tab that names its topic, and the plugin commands run for a profile (its list, a
     skill pack's Install); and a key's model list was read on the file's key.
   - A run with no Claude profile in the list, such as a TL;DR, was taken off a gateway the file pins, but kept what the
     file has for it: the gateway's token, key and request headers went to Anthropic.

   Now the key or the token is in the process's settings too, which go over both, and a gateway's leave out the file's
   `apiKeyHelper` as the other ways' did. The rule is made in one place (`claudeAgent.backendSettings`): what a profile
   puts in its process's environment is in its settings as well.
   - **Settings with a key in them are never an argument.** They are a file that only the user can read, and the
     argument is its path (`src/settingsFile.js`). The files are in `~/.cache/agentic-works/launches/`. Each is there
     from just before its process starts until it has ended, and those still there go as the window closes. Those of a
     window that was killed go as a later one starts, but not in the first five minutes, as the window may be on another
     machine that shares this home; or as Agentic Works is uninstalled, however new they are (`src/uninstall.js`).
     One stays while a program has its window's process number, which may be another program by then. After an
     uninstall it stays for good.
   - **A gateway's token goes in place of a saved key**, where its file has no key of its own. The key's variable is
     blank there, which to Claude Code is no key: it goes on to the one its `/login` saved, in `~/.claude.json` or
     macOS's Keychain. A helper goes before that one, so the tab's settings have an `apiKeyHelper` of its own, which
     prints the tab's token (`gatewaySettings`). The gateway gets its token as the key too then, as Agents already asked
     for its models with both. One that won't have a key beside the token can be sent a blank one:
     `ANTHROPIC_CUSTOM_HEADERS="x-api-key:"` in its file.
     - The token could be in the key's variable instead (`8ce35cce` had it there). But each command, hook and MCP server
       of the tab has these variables, and a program that knows `ANTHROPIC_API_KEY` and not the gateway's address would
       send Anthropic the gateway's token.
     - So a `claude` that a command starts in the tab, which has the tab's variables and not its settings, still sends
       the gateway the machine's own key beside the token: the helper's in `~/.claude/settings.json`, or a saved one.
     - Once the tab's settings change as it runs (its effort, say), the token goes as the token alone: Claude Code asks
       a helper again only where it has no token. No other key goes in its place.
     - On Windows the helper is `cmd.exe`'s `echo`, not tried there.
   - **Plugin commands have the settings too** (`packRun`), ahead of the command: `claude --settings … plugin list
     --json`. Claude Code makes requests of its own there as well, on the key it finds. With the environment alone that
     could be one the file names, or a gateway's own key sent to Anthropic, where the file has Anthropic's address.
   - **A run with no profile** starts as a profile's process does, where the file pins a gateway (`headlessSettings` in
     `src/extension.js`): on Bedrock where the window is; else on the login in `~/.claude`; with none there, on the key
     the window exports, and no other. Where its exports have `claude` go to a gateway or another cloud, that key is
     that one's, and nothing runs, as with nothing to sign in with. Where nothing is pinned, it goes where `claude` in a
     terminal does, as before.
   - If the file can't be written, nothing starts, neither with the key as an argument nor without it. The tab says
     `Claude Code could not start: the settings file with its key could not be written: …`.
   - Settings with no key, a sign-in's and Bedrock's, are an argument as before.
   - All that a gateway's file sets but its token was in the arguments too: a header with a key in it, for one
     (`ANTHROPIC_CUSTOM_HEADERS`). It is in the file now.
   - Claude Code (2.1.321) reads the file once, as it starts. It stays all the same: another Claude Code that this one
     starts, a teammate of an agent team's in a tmux pane, is given its path too, and another version may read it again.
   - Other ways were looked at and left. The key itself given by an `apiKeyHelper`, or by a file descriptor, and not in
     the settings: a gateway's can hold other secrets, so they need the file anyway. The user's settings left out
     altogether (`--setting-sources`): his permissions and hooks would go with them.
   - A company's managed settings still win, as with the clouds (6).

   Checked with the bundled Claude Code (2.1.321) in a network of its own: a tab on an API key and on a gateway, by
   token and by key, beside a key, a token or a helper in the file, or in the folder's own settings, eleven cases. Each
   conversation carries the tab's own credential alone; before, seven carried another's. So it does with a key added
   to the file while a tab is open, beside a key saved by `/login`, for the topic's run, for plugin commands, for a run
   with no profile, and for a key's model list. A gateway's token went to its gateway only, signed in to claude.ai or
   not.

   Built on branch `own-keys`, from local main at `6bc73c0d`, merged locally into main in `73d7bb0b` and included
   in 1.1.59.
10. **A new API key reaches the tabs open on it (found 2026-12-24).** A process keeps the key it started with. A
    gateway's file is looked at as each message is sent ([note 101](101-agentic-works.md), *A new gateway key reaches
    the tabs already open*); an Anthropic API key's wasn't. So a key pasted in Connect Claude for a profile that was
    there went into the profile's file, and the tabs open on it ran on with the old one until the window was reloaded:
    refused again where that one was revoked, billed to it where not. **Change…** told the tabs, but only its own
    window's. Now the key is looked at the same way (`keyChanged`), however it was saved. The tab says `The API key
    changed, so this tab restarts on the new one; the conversation continues, the prompt cache starts over.`
    - A message sent during a turn still goes to that turn's process, on the old key. The first one after it doesn't.
    - A file emptied or gone is no change: the tab goes on with the key it has.

    Built on branch `own-keys`, on top of 9, merged locally into main in `73d7bb0b` and included in 1.1.59.
11. **The machine's own request headers go only where its own requests go (found 2026-12-24).** Claude Code sends the
    headers in `ANTHROPIC_CUSTOM_HEADERS` with its requests: a team's name, a trace's id, or a key (`Authorization`,
    `x-api-key`). Those set for the machine's own Claude Code, in `~/.claude/settings.json` or by an export, went with
    every tab's: a sign-in's tab sent Anthropic a header meant for the company's gateway, and a gateway's tab sent its
    gateway one meant for Anthropic, even a key. Now they go along with a tab only where the machine's own Claude Code
    sends them: to Anthropic, to Bedrock or to the same gateway (`machineHeaders`, `headersOf`). For any other tab's
    process the variable is blank, and the output channel says so as it starts: a gateway that needs one of them refuses
    the tab in words of its own.
    - Amazon Bedrock's own, `X-Amzn-Bedrock-…`, are for Bedrock wherever the others go. So a Bedrock tab has those all
      the same: a company's guardrail can hang on one, and without it the tab would run with no guardrail.
    - Where the machine's own requests go is read from what stands beside the headers, the file's `env` over the
      environment, in Claude Code's own order (`machineGoesTo`): the first cloud switched on, Bedrock before the others,
      whatever address is beside it; a gateway's address; Bedrock again, where there is an address for it alone; else
      Anthropic. Claude Code's own gateway switch, with an address and a token, goes before every cloud. The same
      question decides for the models named there (4).
    - A gateway's own file goes first: the headers in it, or a blank, are what its tabs send. It can hold several, as a
      shell file does: a value in quotes goes on over the lines that follow (`assignments` in `src/gateway.js`), one
      header a line. Before, the first line alone was read, its quote with it, and Claude Code refused each message:
      `Invalid ANTHROPIC_CUSTOM_HEADERS`. A company can give them in `company.json`'s `gateway.env`, which Connect
      Claude writes into that file; it refused a value with a line break. A quote that isn't closed before the next
      variable is still read as a slip, which costs no other variable.
    - Where they go along, the process is told nothing of them: Claude Code reads them as it did, and a folder's own
      headers too. Where they don't, a folder's own are blanked with them.
    - While it can't be told where the machine's own requests go, none go along but Bedrock's own: while
      `~/.claude/settings.json` can't be read; or, on a gateway, the company's file, which can have more addresses of
      that gateway's. The output channel says which file, when headers are known to be set: with the settings unread,
      that is those exported. A comment in the settings, or a comma too many, counts as unread for as long as it is
      there: Claude Code doesn't load such a file either.
    - A settings file with a byte-order mark, in UTF-16 or left empty is read, as Claude Code reads it
      ([note 101](101-agentic-works.md)). Counted as half saved, it kept the headers a gateway asks for from that
      gateway's own tabs, and the models named for Bedrock from Bedrock's. One with a value that Claude Code doesn't
      take (`"cleanupPeriodDays": "soon"`) is read here too, though Claude Code leaves out the whole file.
    - A running Claude Code takes up the headers saved in that file by itself, whomever they are for, and goes on
      sending one taken out of it. So a tab that would send others now than its process does starts a new one as its
      next message is sent (`headersChanged`): `The request headers for this tab (ANTHROPIC_CUSTOM_HEADERS) changed, so
      this tab restarts; the conversation continues, the prompt cache starts over.` A header saved there for the place
      the tab is on needs none.
    - The Sign In terminal has them blanked: as a sign-in ends, Claude Code asks Anthropic what the account may use, and
      sent them along. A sign-out sends none.
    - Not stopped here:
      - With a login in `~/.claude`, a gateway's tab asks Anthropic the same as it starts, with the gateway's headers,
        as `claude` in a terminal on that gateway does. `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` in the gateway's
        file stops that request.
      - Headers saved in `~/.claude/settings.json` for another place while a turn runs can go with that turn's
        requests. Nor is it seen that some were saved and taken out again between two of a tab's messages.
      - A header in a folder's own `.claude/settings.json` goes where the folder's tabs go, unless the machine's own are
        kept from them: the launch doesn't read that file.
      - An address in a company's managed settings isn't counted as where the machine's own requests go.
      - With `CLAUDE_CONFIG_DIR` exported into VS Code, a tab reads the `settings.json` in that folder, but for a
        sign-in with a folder of its own. Whom its headers are for is told by `~/.claude/settings.json` all the same,
        and so are the gateway's pin and the models named for Bedrock. Which folder counts is open
        ([note 230](230-profiles.how-a-tab-connects.md), *Undecided, for Sean*).
      - `CLAUDE_CODE_EXTRA_BODY`, which adds fields to the body of each request, and `ANTHROPIC_BETAS` go with every
        tab's requests, whomever they were set for.

    Checked with the bundled Claude Code (2.1.321) in a network of its own: each kind of tab with a header alone in the
    file; tabs with one exported, beside a gateway's address and beside Bedrock's switch; one header, and two, in a
    gateway's own file; a gateway and its header saved in the file while a sign-in's tab is open; a header blanked there
    and one taken out, with another exported too; a guardrail's beside a gateway's key; and a sign-in.

    Built on branch `own-keys`, on top of 10, merged locally into main in `73d7bb0b` and included in 1.1.59.
12. **A sign-in's tab runs on its login, whatever Console account the machine names (found 2026-12-24).** Anthropic's
    tools keep Console accounts in `~/.config/anthropic`, and Claude Code uses them too. One picked by its name
    (`ANTHROPIC_PROFILE`) goes before a login. So does a federated identity: another sign-in service's token, a build
    job's say, which Anthropic takes by a rule of the organization's (`ANTHROPIC_FEDERATION_RULE_ID`, with its
    `ANTHROPIC_ORGANIZATION_ID`). With either in `~/.claude/settings.json` or exported, a tab that says it is on your
    plan sent its messages on that account, which paid for them. A sign-in's process now has both blank, in its
    environment and in its settings, beside the keys and tokens it had blank already (`SIGN_IN_CLEARS` in
    `src/gateway.js`). So have its headless runs and its model list.
    - A tab on an API key, a gateway or Bedrock wasn't affected, as its own goes before those. It keeps the names, for
      the commands Claude runs in it.
    - In a sign-in's tab, such a command (Anthropic's own `ant`, say) uses the active Console account, not the one
      exported by name.
    - Not covered: a federated identity that is the machine's active account in `~/.config/anthropic` still goes before
      a login. A name that is no account's would stop it, but those commands would then find no account at all. An
      ordinary Console account that is the active one comes after a login.

    Checked with the bundled Claude Code (2.1.321) in a network of its own: a Console account exported by name, and a
    federated identity in the file and exported. A sign-in's tab ran on each of them before, and runs on its login now;
    an API key's runs on its key, before and now.

    A profile's Sign In and sign-out no longer end the account that `claude` in a terminal has from the Console either:
    [note 230](230-profiles.how-a-tab-connects.md), *What a profile runs with*.

    Built on branch `own-keys`, on top of 11, merged locally into main in `73d7bb0b` and included in 1.1.59.
