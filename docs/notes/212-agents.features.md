# 212 — Agents: features

The composer, the usage meters and the footer, dictation, and what Perch
does and does not do with the user's data.

- [The composer](#the-composer)
- [Usage meters](#usage-meters)
- [Dictation](#dictation)
- [Security and privacy](#security-and-privacy)

## The composer

One composer, shared by all tabs on a page, reflecting the active tab.
It takes its vendor's look through a class on the container and CSS
`order`, so both layouts are the same elements.

### Claude tab

| Tool | Data |
| --- | --- |
| Paperclip | Files or folders, as chips above the box (note 223); a **+** until 2026-12-05 |
| **/** | Slash commands. Typing `/` opens the same list |
| Ring | Context used. Amber at 80%, red at 95% |
| Clock | Minutes until the prompt cache goes cold |
| Pill | Model and effort; opens the list of models (below) |
| `↯` | Fast mode on or off, on a model that has it (below) |
| IDE context | On or off: the active file and selection go with each message ([note 211](211-agents.architecture.md#the-agents)) |
| Bolt | Permission mode: Ask, Edits, Plan, Auto, Bypass; the one that runs, while the tab works and Bypass waits for the next message ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs)) |
| Microphone | Dictation |
| Square | Send, or Stop |

### Codex tab

The paperclip, the sandbox behind a shield (Full access in amber), the model with
its effort and a chevron, IDE context, the microphone, and a round send
button. The Codex extension's "Work locally" chooser is not copied: the
SDK runs local threads only (no cloud option), and a label styled like
the vendor's chooser read as a broken switch; it was taken out on
2026-10-02.

### The model pill's list, and fast mode

Built 2026-12-22 *(Sean: "the model switch pill, can we have the drill down look like the one from
vendor switch pill, and, if the model support fast mode, have fast as the leaf?", then "effort
level, then, fast")*, on works6e, from local main at `e7ea348e`, merged locally into main in
`5fc98c00` (2026-12-22) and included in 1.1.54. Until then the pill opened one flat menu: the
models, then an Effort section for the tab's model. Fast mode was first a row of the list,
**Fast**, under each effort. The same day it became a toggle beside the pill *(Sean: "is it better
to have the lightening icon togglable just like the IDE context and take out from the model choice
menu")*, and the list has had no part in it since.

**The list.** The pill opens the tab's models, the tab's own ticked. A model with effort control
has a › to its own efforts, drawn as the footer's list draws a profile's models (`effortList` in
`src/webview.js`, which that list and the "+" list use too): a header "Opus 5.5 effort", the hint
"Click the model itself for its default, High." where the agent names a model's default (Codex
does; for Claude it reads "the model's default"), and the tab's effort ticked under its own model.
A Codex tab's list is drawn the same way.

| Click | The tab is then on |
| --- | --- |
| A model | that model, at its default effort |
| An effort under a model | that model, at that effort |

A click on a model puts the effort back on the model's default, as a click on a model does in the
footer's list (my call). There is no "default" row under a model, the model's own row being that.

**Where the efforts open.** Beside their model, as the pointer passes over it, or at its › or →. Until
2026-12-22 that took a tab about 745px wide or more. In a narrower one the pointer opened nothing,
and › drew the efforts in the list's place *(Sean, of a tab 605px wide: "when the model chooser does
not have enough space to the right, it does not show up the effort level")*. In that tab the list,
opened at the pill, left 130px at its right, and the efforts asked for 269px, their hint being on one
line. Now the two make room (built on the branch `list-makes-room`, from local main at `c4eccb73`;
merged locally into main on 2026-12-23, with its head at `05f40d32`, and included in 1.1.55):

- Where neither side of the list would have 190px, the list opens left of the pill, by just what
  gives the efforts that at its right: 65px, in that tab.
- Where the efforts' own width doesn't fit, they are as wide as the room, 190px at least, and their
  hint wraps.
- In a tab too narrow for the two side by side (under 550px, with a list 340px wide: the sidebar),
  it is as it was: the list at the pill, nothing for the pointer, and › or → for the efforts in the
  list's place ([note 221](221-tab.new-fork-and-copy.md#the-list)).

The numbers are `src/menuPlace.js`'s, whose source the page runs. The footer's list and the "+" list
go by them too (note 221).

**One message.** A pick is one message from the page, `setChoice` (`model`, `effort`), taken by
`Session.choose` in `src/extension.js`. It is checked against the list as the page was given it
(`modelOptions`): a model not in it is no pick, and an effort the model lacks is its default. The
tab's process is told what changed, in this order: the model, the effort, then fast mode where
the tab has it on (below). A pick that changes nothing tells it nothing. A pick of the tab's own
model is a change when the session runs another in its place (Claude Code moved it there when the
model's safeguards stopped a response, or says it runs another, `offModel`): the model is asked
for again. `setModel` and `setEffort` are still taken (the "+" list's pick uses the same
methods), and a change of model there leaves fast mode as a pick does.

**The toggle.** `↯`, Claude Code's own mark for fast mode, is a button right after the pill, built
as the IDE context toggle is (`#t-fast` in `src/webview.js`): `[ Fable 5.2 High ] ↯`. A click
turns fast mode on or off for the tab: one message, `setFast` (`value`), taken by
`Session.setFast`, which takes true or false and nothing else.

| The mark is | When |
| --- | --- |
| grey | fast mode is off |
| the composer's accent colour, the send button's orange | fast mode is on |
| the accent colour, half-lit | on, and at standard speed for now: paused after a rate limit (`cooldown`), or Claude Code still checking that it can be used (`pending`) |

Its hover text says how it stands, what a click does and what fast mode costs. It is there where
the tab's model has fast mode (so not in a Codex tab, on Bedrock or on a gateway), and wherever
fast mode is on, so that what is on can always be turned off. The mark alone, with no word beside
it, and in the accent colour, not the IDE toggle's green (my calls).

**What a click says.** Fast mode bills at a higher rate, and a toggle is one click, so turning it
on says a line in the tab, with the cost: "Fast mode is on from the next message. Up to 2.5×
faster output at a higher price, billed to usage credits on a subscription. Turned on
mid-conversation, the conversation so far is billed again at that price. Each later switch bills
part or all of it again." (`FAST_STARTS` in `src/extension.js`, and `FAST_COST` in
`src/models.js`, which the hover text gives too, however the mark stands; Claude Code's fast mode
page, 2026-12; my call). Fast mode and standard speed keep separate caches, so a switch either way
bills again what the other has not cached; a pause after a rate limit and the return from it are
switches too (Claude Code's prompt caching page, 2026-12). Until the merge the line said the
conversation was billed again "once". A turn runs at the speed it began with (below), so a change
made while a turn runs says that: "Fast mode starts when this turn ends.", with the cost, or "Fast
mode stops when this turn ends." (`FAST_STOPS`). Turned off in an idle tab, the mark going grey is
all there is.

**A pick leaves it alone.** A pick of a model or of an effort does not change fast mode, as a
change of model does not in Claude Code: the tab stays in fast mode on a model that has it, and
its process is asked for it again after the model (below). A move to a model without fast mode
turns it off, and it stays off when the tab is back on a model that has it. A pick of `default`
in a running session is not judged before its process has said what it runs
(`settlePickedFast`): default is Claude Code's built-in one there, which the model new sessions
start on need not be. Fast mode stays as it was, and Claude Code says how it stands on that model
with the next turn; off there is said as any refusal is (below).

**Gone while a turn runs.** Fast mode that goes off during a turn by other than the toggle (a pick
of a model without it, a move to another profile, a model list that comes without it) is said as
the toggle says it, "Fast mode stops when this turn ends." (`Session.fastGone`): the turn goes on
as it began, with the mark gone. For a change of model that is the latest it stops, Claude Code
taking up a new model within the turn (read in 2.1.321, not tried). In an idle tab nothing is
said, the mark going being all there is.

**Which models have it.** Those marked in the model list the tab chooses from
(`supportsFastMode`, kept as `fast` on the catalog's entries by `src/models.js`): on 2026-12-22,
Fable 5.2, Opus 5.5 and Opus 5. None on Bedrock, and none on a gateway, whose list is not Claude
Code's. A sign-in has its own list: the window's on `~/.claude`, and one loaded for it in a folder
of its own. An Anthropic API key has its own too, loaded on that key (`profileCatalog`; until
2026-12-24 its tabs chose from the window's). Whether Claude Code leaves fast mode out of that list
for a key whose organization has none isn't known: only a made-up key was tried, where Anthropic
couldn't be asked. So the toggle can still show where the key is refused fast mode, which is then
said (below).

**The tab's own.** Fast mode belongs to the tab (`Session.fast`). It is saved with the tab, so it
comes back after a reload with the tab's model and effort. It is no part of the profile's choice
for new tabs (`noteChoice` keeps the model and effort), so a new tab starts at standard speed, and
so does a fork of a tab in fast mode. It goes when the tab moves to a model without it, to another
profile (another account would be billed for it), or to the other vendor, and it is not kept for
the way back: it is turned on again. A tab on `default` whose process is started again lets it go
when the model new sessions start on has none (`restart`), as its effort goes there.

**How it is turned on** (`src/claudeAgent.js`). A process started for a tab with fast mode has
`fastMode: true` in its launch settings (Claude Code's `--settings`, which it reads as flag
settings). A running process is told with `applyFlagSettings({ fastMode })` (`setFast`). Three
things read in the Claude Code 2.1.321 program shape this, none tried against the service:

- It has a reason for refusing an Agent SDK session whose host has not set that flag,
  `sdk_opt_in_required` ("Fast mode is not available in the Agent SDK"). So `/fast on` typed in a
  tab whose toggle is off is expected to be refused: the toggle is the way.
- On Fable 5.2 and Mythos 5.2 it wants fast mode chosen in the session, and takes a flag change
  that turns it on as that choice only when the flag was off before. So `setFast(true)` on a
  process that has the flag already (after a model change) sends off first, then on.
- It takes a change of fast mode at once, and answers it, while a turn runs too; one that comes
  while a change of model is still on its way waits behind that one, so changes are taken in the
  order they come. A turn takes fast mode as it stood when the turn began, for all its requests,
  and both its `init` and its `result` say how it stood then. So a change made during a turn is
  from the next turn; and each change is sent as it is made, both steps of an on from on too,
  with no wait for an answer in between: the last one stands. Waiting for each answer before
  sending the next would only hold a later change back behind a change of model. (Until the
  second review, 2026-12-22, this note had a change held, with its answer, until the turn's end.
  The program's handler does not read so, and the agent then passed on a stale `off` from a turn
  begun before a click, which the tab took for a refusal.)

A process that has ended is asked nothing: the next one starts as the tab has it. Nor is one the tab
leaves told that fast mode is on (another profile picked during a turn, `Session.leaving`): a turn
queued in it would run fast on the account left, and be billed there. The next process starts with
it, and what the one left says of fast mode is no word on the tab's, save that it could not turn it
off ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 8; until 2026-12-24 it
was told, and its refusal turned off the tab's).

**How it stands.** Claude Code says how fast mode stands on `system`/`init`, the first message of
each turn, and on each `result` (`fast_mode_state`: `on`, `cooldown`, `off`, with
`fast_mode_disabled_reason`), both of the turn as it began. The agent passes it on as a `fast`
event, which the host keeps as the tab's `fastState` and does not put in the transcript. What
Claude Code says while a change the tab asked for is still unanswered is dropped (`fastAsks`).
So is all that the turn a change was asked in says, to its `result`, that being of before the
change (`fastStale`). A message sent and not yet begun counts as that turn, whichever side of
the change it began on, so a refusal of a change made right behind a message can be said a turn
late. Asked with no turn under way, a `result` read before a turn has begun is dropped the same
way. A change Claude Code takes is not said by the agent: the tab knows what it asked.

**The mark follows the click.** As the host asks the process for any change of fast mode, it
forgets what the process said before (`Session.tellFast`, `fastState` empty again), that being of
before the change. The mark then shows the tab's own choice, at once, also for a click made while
a turn runs, and the next turn says how it stands. On, or paused, as the process says, shows as
on in a tab that did not choose it, so that a click turns it off.

**A refusal is said.** Off, for a tab that asked for it, is Claude Code not giving it. The tab
goes to standard speed, saved so; a warning line says why ("Fast mode is off: your organization
has it turned off. This tab runs at standard speed."); and the process is told off, so that
nothing turns it on behind the tab. Each of Claude Code's reasons has its words (`FAST_OFF` in
`src/extension.js`); one there are no words for, or none, reads "Claude Code reports it off on
Fable 5.2". `pending` is Claude Code still checking, and says nothing: the mark is half-lit until
it has said.

**For want of credits, where they are had.** That line reads "Fast mode is off: it needs usage
credits, and they are off or used up for this account. They are bought apart from the plan, at
https://claude.ai/settings/usage (on a Team or Enterprise plan, by an admin, at
https://claude.ai/admin-settings/usage). This tab runs at standard speed.", each address a link, as
in any line of a tab (on works6f, from local main at `a1ae756f`, merged locally into main in
`9ea97014` (2026-12-22) and included in 1.1.55). Until 2026-12-22 it stopped at "for this account".
The admin's address came at the merge (2026-12-23, Sean's yes): for an organization, credits are
turned on there, and the line had sent an admin to the page of a plan of one's own. Sean, refused in
a tab whose plan had usage left, asked why he had no credits for fast mode, and took a plan's monthly
API credits for them. Three things look alike there, and one of them pays (Anthropic's fast mode,
usage credits and API credits pages, 2026-12):

| On a subscription | Pays for fast mode |
| --- | --- |
| the usage the plan includes, the percentages in the footer | no, also with usage left |
| the monthly API credits some plans come with, spent through an API key | no |
| usage credits, bought on top of the plan | yes |

The page either link opens is that of the account the browser is signed in to, which need not be the
tab's.

**Credits that run out in a turn.** Claude Code then runs each refused request again at standard
speed and price. In a session of the Agent SDK it keeps fast mode on and goes on reporting `on`:
its only word of it is a notice, once a turn (`system`/`notification`, with the key
`fast-mode-overage-rejected`). The agent passes that on as `off` for want of credits, and the tab
takes it as any refusal: the line, the mark grey, its process told off. Claude Code does the same
in its own terminal. Added at the merge (2026-12-22), from its fast mode page and the 2.1.321
program, not tried; until then the mark stayed on and nothing was said.

**A change it does not take.** An answer that is an error does not say the change was left
undone. A turn-on not taken is said as a refusal is, with Claude Code's own words ("Fast mode is
off: Claude Code could not change it (…). This tab runs at standard speed."), and the process is
told off as after any refusal, which makes the line true. A turn-off not taken, that one or the
toggle's, leaves the tab at standard speed by its own account alone, and it says so, once: "Fast
mode may still be on: Claude Code could not turn it off (…). The next message shows how it
stands." (`fastUnsureNote`). The process is not asked again: the next turn says how it stands,
and on shows as on, to be turned off. The second review found the bundled program refusing a
change only as its process ends; there the line errs to caution, the next process starting as
the tab has it.

**What the cost readings say of it.** A turn's own cost in the tab is Claude Code's figure
(`total_cost_usd`), and Claude Code prices a response the service marks fast at the fast rate
(`usage.speed`; read in 2.1.321, not tried against the service). The footer's cost-mode estimate
([Usage meters](#usage-meters)) prices transcripts from its own list, which has no fast rate, so for a tab in fast
mode on an API key it reads low. On a subscription fast mode is billed to usage credits, and the
footer shows that spend only for a plan with no window ([note 230](230-profiles.how-a-tab-connects.md)): for a plan
with windows it is not in the footer.

**A model list that changes.** When a tab's own list comes, or comes again (`Agents: Refresh Model
Lists`, or its profile changed), without fast mode for the tab's model, the tab lets fast mode go,
saved so, its process is told, and where a turn runs it is said (above). Until that list has come, a
tab keeps the fast mode, and the effort, it had: the window's list, which stands in for a profile's
own until then, judges only a model picked from it. Until 2026-12-24 it also decided what a saved tab
kept, so a tab on a sign-in in a folder of its own could lose both at a reload, where the account on
`~/.claude` has less. A list open in the page is not drawn again while it is open.

### The cache clock

How long Claude Code keeps the prompt cache warm, by Claude Code's own
rule (read from the 2.1.119 binary; `src/meter.js`, `promptCacheMinutes`):

1. `FORCE_PROMPT_CACHING_5M` set: five minutes.
2. `ENABLE_PROMPT_CACHING_1H` set (on Bedrock,
   `ENABLE_PROMPT_CACHING_1H_BEDROCK`): one hour.
3. Otherwise one hour on a claude.ai login, five minutes on an API key,
   a gateway token, Bedrock, Vertex, or Foundry.

The variables are read as Claude Code sees them: a gateway file's
variables, which the tab's process is given as settings of its own, over
the settings files' `env` blocks over the process environment. A running
tab keeps the lifetime of the backend it started on.

The clock counts down from the last request, not the last answer: the
agent says `responded` when each response of a turn begins (the SDK's
`message_start`, which the request that touched the cache brought), and
again at the turn's end. Counting from the turn's end only, as it first
did, left the pill reading "cold" all through a turn that began after an
expiry, however long the turn ran and however many requests had warmed
the cache since (seen on 2026-10-05). A subagent's requests are another
conversation's cache and do not restart the clock.

### Slash filter

A filter of one or two letters matches command **names** only.
Descriptions are searched from three letters. Otherwise `/c` matched
`/model`, whose description contains a "c".

### Secret check

Built in 0.7.44, 2026-11-23. A password or key pasted into the composer by mistake would go to the model and into the
session's record, which Perch cannot take back. So Send first runs a quick check, in the page, on the text alone
(no network call), for Claude and Codex tabs alike; nothing reaches the agent until it passes or the user says so.
Since 1.1.52 the check is off until it is turned on (Settings, below); until then it was on by default.

**What counts** (a fixed list of rules, each with a name shown to the user):

| Rule | Matches |
|---|---|
| Anthropic / OpenAI key | `sk-` followed by 20+ key characters with a digit or mixed case among them (`sk-ant-…`, `sk-proj-…`; not `sk-learn-…`) |
| GitHub token | `ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_` + 36 characters; `github_pat_…` |
| AWS access key | `AKIA` or `ASIA` + 16 upper-case letters or digits |
| Slack token | `xoxb-`, `xoxp-`, `xoxa-`, `xoxr-` … |
| Google API key | `AIza` + 35 characters |
| JSON Web Token | `eyJ…` `.` `eyJ…` `.` signature |
| Private key | `-----BEGIN … PRIVATE KEY-----`, and PGP's `… PRIVATE KEY BLOCK-----` |
| Password in a URL | `scheme://user:password@host`, the user name may be empty (`redis://:pw@host`) |
| Secret assignment | `password`, `passwd`, `pwd`, `secret`, `api_key`, `apikey`, `token`, `access_token`, with a prefix of pieces ending in `_`, `-` or `.` (`db_password`, `GITHUB_TOKEN`, `x-api-key`, `config.password`), and camelCase or `-`/`_` names such as `accessToken`, `refreshToken`, `clientSecret`, `apiKey`, `secretAccessKey`, `privateKey`, then `=` or `:` then a value of 6+ non-space characters (quotes allowed); not a type expression (`string`, `boolean`, `None` alone or followed by `[ < | ? , ; )`, `Optional[…]`, `List[…]`…), not one starting `$`, `process.env`, `os.environ`, `env.`, `<`, `/`, `~` or `{{`, not code (an unquoted call or subscript, a dotted name, or a name and `;` after a space), and not a pagination token (`next_page_token`, `NextToken`, `pageToken`). Detail in [note 720](720-secrets.tool-output.md) |
| Random-looking string | one token of 32+ characters, no spaces, high entropy (≥ 4.0 bits per character over letters, digits and `+/_-=`, with the Miller–Madow small-sample correction, without which 4% of random 32-character keys fall short), with a digit in it (long identifiers reach 4.2 bits); not words run together (separators or camelCase boundaries, and pieces averaging 3+ letters, most with a vowel, none with five consonants in a row; a one-case key with no separators is never words), not a UUID, not a 40- or 64-hex hash, not a `sha256-`/`sha384-`/`sha512-` integrity value, not a URL without credentials, not a `data:` URI, not a file path (`./`, a drive, `a/b.ext`, `host.tld/…`, or `/…` and `~/…` most of whose folders read as names: words in any case, with dots, dashes, `_`, `@`, `~`, or a UUID or hex id; `//` and one-character folders are not names) |

**What happens.** The message stays in the box, and a strip above it says how many values it found — *"This looks
like a password or key: 2 values in this message. It would go to the model and into the session record."* — and lists
them (Sean, 2026-12-02: a long handoff note was held, and he could not tell what the check had found in it). One row
per distinct value, in the order they first appear: the line it first appears on (left out for a message of one line),
the rule's name, and the value as typed, highlighted among up to 24 characters either side of it on its line. A value
longer than 48 characters is cut in the middle (its first 24 and last 16), its spaces and line breaks shown as one
space; one that appears more than once shows ×N. Five rows show, the rest behind **N more**. The first value is
selected in the box; clicking a row selects its value, and clicking it again steps to its next place. A textarea does
not scroll to a selection by itself (Chrome scrolls it only to the caret, when it gains focus), so the page measures the
text before the value in an off-screen copy of the box and scrolls the box to put that line in the middle (`reveal` in
`src/webview.js`). The list is built in the page from the text typed; nothing new is stored or sent. The strip offers:

- **Send anyway** — sends it unchanged; the same text is not flagged again in this tab.
- **Not a secret** — sends it and remembers the values found, so they are never flagged again anywhere, until taken
  back (below). Perch keeps only a SHA-256 hash of each value, in its own stored state, never the value. The page works
  the hash out itself, in plain JavaScript (`sha256Hex` in `src/secretCheck.js`), so the check stays synchronous and
  needs no `crypto.subtle`, which a page served over plain http (code-server) does not have.
- **Off for this repo** — turns the check off for the tab's folder, in that folder's own settings (as **Agents: Turn
  the Secret Check Off for This Folder** does), then sends it.
- **Edit** — closes the strip, focus back in the box.
- **Why?** — the rule's name and a one-line description of what it matches.

**Taking back Not a secret** (Sean, 2026-12-02). Only hashes are kept, so a value marked by mistake cannot be found by
looking at the list. Beside each hash (`perch.secretCheck.allowed`) Perch keeps when it was marked, the rule's id and
the value's length (`perch.secretCheck.allowedInfo`: `{ [hash]: { at, rule, length } }`), never the value or where it
was typed: a label for the chat it came from would not help a few days later, and the user usually sees quickly that
it was a secret, so the time is what finds it. **Agents: Remove Values Marked Not a Secret…** lists them newest first,
each as its time (local, to the minute) with its rule and length beside it — *2026-12-02 14:35*, *Random-looking
string · 32 characters* — and those marked before times were kept come last, as *Earlier* *(my call)*. Several can be
picked at once; those picked are forgotten, here and in the hooks' `check.json`, so they are flagged again at once, in
the tabs and in Claude Code outside them. A message already sent stays sent. Only a rule's id and a whole positive
length are kept beside a hash, so nothing else the page sends can be stored *(my call)*. **Agents: Clear Secret-Check
Exceptions** forgets them all. Not a secret on a tool-output note
([note 720](720-secrets.tool-output.md)) keeps the same three beside its hashes.

**Settings.** `agents.secretCheck.enabled` (default `false` since 1.1.52, `true` before) switches the check on.
`agents.secretCheck.ignore`: a list of regular expressions; a matched value that any of them matches in full is never
flagged (a trace-id or build-id format, say). An invalid expression is skipped, with one note in the tab.
`agents.secretCheck.commands`: regular expressions; a Bash command one of them matches asks before it runs, for Claude
Code's tool output check ([note 720](720-secrets.tool-output.md)).

**Per repo** (Sean, 2026-11-24: per repo). All three have resource scope: in a multi-root workspace a folder's own
`.vscode/settings.json` decides for the tabs working in it. A tab's folder is the innermost workspace folder holding its
working directory (the window's first folder unless the tab was opened elsewhere, a PR session's checkout say); a tab
outside every folder has the window's value. The host's `secretCheck` message to the pages carries the window's
`enabled` and `ignore` at the top, each open tab's own in `perTab: {sid: {enabled, ignore}}`, and the `allowed` hashes,
which stay global; the page checks with the tab's own, or the top for a tab it has not been told of. It is resent on a
setting change, a folder added or removed, and a new tab. **Agents: Turn the Secret Check Off for This Folder** and
**…On for This Folder** write `secretCheck.enabled` for the active tab's folder at the WorkspaceFolder target (in a
window of one folder, the Workspace target: the same file), asking with a picker when the tab has no folder, and say
which folder it was.

**Not covered:** pasted images, text sent by other means (handoffs, kestrel's prompts, which the user reviews before
pressing Enter). A slash command's own text is checked like any message. What an agent's tools return (files it
reads, commands it runs), in Claude tabs and in Claude Code anywhere on the machine, is checked by the same rules and
settings, and asks before a secret store is read: see [note 720](720-secrets.tool-output.md).
Outside the tabs there are exceptions: a failed command's output, and output in a session that keeps no session file,
are warned about, not kept from the agent; and on Windows nothing is installed, so only the tabs are checked there.
The hooks it keeps in `~/.claude/settings.json` for that are there only while the check is on for the user or for some
folder (since 2026-12-23; until then, whether it was on or not), and uninstalling the extension removes them.

---

## Usage meters

The footer follows the active tab.

### Claude

Ported from [AI Meter](https://github.com/seanahn/ai-meter), by the same
author, and merged in rather than called across extensions.

**Subscription mode.** `GET api.anthropic.com/api/oauth/usage`, with the
OAuth token Claude Code stores in `~/.claude/.credentials.json` or the
macOS Keychain. Polled every five minutes and kept in a file
(`~/.config/agentic-works/usage/claude.json`; in `globalState` until
2026-12-07), so the gauge is there at once after a reload.

**Cost mode.** Used when Claude is configured for Bedrock or API, where
there is no quota to report. Tokens and estimated cost are computed from
the transcripts under `~/.claude/projects/`. Files are read
incrementally, and one message, which produces a line per content block,
is counted once.

Prices used, in dollars per million tokens:

| Model family | Input | Output |
| --- | --- | --- |
| Fable, Mythos | 10 | 50 |
| Opus 5 and 4.5 to 4.8 | 5 | 25 |
| Opus 4.0, 4.1, 3 | 15 | 75 |
| Sonnet | 3 | 15 |
| Haiku 4 | 1 | 5 |
| Haiku 3.5 | 0.8 | 4 |
| Older Haiku | 0.25 | 1.25 |

A model that matches none of these is counted in tokens and shown as
having no price data, rather than priced by guess.

Cache reads bill at 0.1 times input; cache writes at 1.25 times for a
five-minute lifetime and 2 times for an hour. These are list prices.
Bedrock or partner billing may differ.

**Failures are classified by HTTP status.**

| Status | Read as | Response |
| --- | --- | --- |
| 429 | rate limited | Keep the reading, mark it stale, wait |
| 401, 403 | login expired | Offer login |
| 5xx | network | With a reading: keep it, mark it stale, ask again at the next poll. With none: ask again every 15 seconds (`~/.claude`'s login; one in a folder of its own, at the next poll) |
| 200, unusable body | bad response | The same |

**Back-off.** After a 429 perch waits at least a minute, doubling to
half an hour and honouring `Retry-After`, and makes no request in that
time even when refresh is clicked. The original read a 429 as a
malformed body and retried every 15 seconds, which prolongs a rate
limit.

Since 2026-12-07 the reading and the wait are shared by every window on
the machine, one file per sign-in, and a turn's end no longer asks
([note 230](230-profiles.how-a-tab-connects.md#one-reading-for-every-window)).

**A window whose reset has passed since the reading is shown as full**
(since 2026-12-28), as a Codex tab's is, below. A reading is kept until a
newer one comes, and a sign-in not used overnight gets none until its
next message ([note 230](230-profiles.how-a-tab-connects.md#usage-readings)).

**Since profiles (2026-12-04)** a Claude tab's backend is its profile's,
picked from the pill in its footer, and the window's switch is gone,
with Agents: Switch Claude Backend ([note 230](230-profiles.how-a-tab-connects.md)). The
window's switch, a backend of the tab's own, the model and effort of
each backend, and how the gateway is chosen, its hold and its sticking,
below, say how it was before.

**The backend switch** (`Perch: Toggle Claude Backend`) writes
`env.CLAUDE_CODE_USE_BEDROCK` in `~/.claude/settings.json`: the window's
default, for tabs that have not chosen a backend of their own and for
`claude` in a terminal.

- The settings value wins over an exported environment variable, and
  `settings.local.json` over `settings.json`. Verified against Claude
  Code by AI Meter.
- Model pins are backend-specific. Switching to subscription sets aside
  a Bedrock model id and blanks provider-prefixed `ANTHROPIC_MODEL` pins.
  Switching back restores them.
- The file is written atomically, by rename.
- A settings file that is not valid JSON is **refused**, not replaced.
- An open Claude tab that follows the window moves to the new backend
  (a tab given a backend of its own in the footer's menu, carried to its
  process as settings of its own, stays): its process ends (after
  the current turn, if one is running) and the next message resumes the
  session on the new backend, as after a window reload. The transcript
  and the session id stay; the prompt cache starts over, being a
  property of the backend. The tab is told so.

**A backend of the tab's own (0.7.12, 2026-10-29).** The footer's menu
chooses for this tab alone, all three entries: subscription, API /
Bedrock, or the gateway. Subscription or API / Bedrock is kept on the
tab (`own`, saved with it, carried across a vendor switch) and given to
its next process as settings of its own — `CLAUDE_CODE_USE_BEDROCK` and
the model slots, as `ownBackendSettings` in `src/gateway.js` makes them,
the same mechanism that takes a tab off a pinned gateway — which Claude
Code applies over `~/.claude/settings.json`. So two tabs run on different
backends side by side, nothing is written to the file, and the window's
switch leaves such a tab where it is. A process already on the backend
asked for is not restarted. The catalog of the other backend is loaded
once when a tab first needs it (`claudeCatalog`), the window's serving
meanwhile with names mapped across backends. The footer's pill shows the
tab's backend; where the window's reading does not apply (a tab on API
under a subscription window, or the reverse), the reading shows `—` and
the usage panel says whose reading it is. The held-message notes and
the login dialog act on the tab's own backend. Outside Perch nothing
changes: a terminal `claude` reads only the file.

**The model and effort of each backend (2026-11-29).** Each backend
keeps its own: a Claude tab moved to another backend — subscription,
API / Bedrock, the Anthropic API key, or the gateway — takes the model
and effort it last had there; on a backend it was never on, the last
chosen there in any tab (`perch.claude.choiceByBackend` in global state,
written when a model or effort is chosen); else that backend's default
model at its default effort *(Sean: "when switching between sub/api/gw,
atm the model and effort stays with the old mode … keep what model and
effort was used last time on the new mode and switch to that, if the
mode was ever used")*. What the tab had where it was is kept with it
(`perBackend`, beside `chosenOn`, the backend its model and effort are
for), across a reload and a switch to Codex and back. The footer's menu
and the window's switch both move it: the window's moves the tabs that
follow it. Asking for the backend a tab already runs on changes
nothing. New tabs start as before, from `perch.claude.model`. Until then
the model and effort stayed as they were, but a tab moved onto the
gateway with a catalog model chosen started from the file's default,
an alias (opus, sonnet, haiku) carried across.

**The gateway** is a third backend, a tab's own rather than the window's.
A gateway is an Anthropic-compatible endpoint reached with
`ANTHROPIC_BASE_URL` and a token, as a company's LLM proxy is. The user
keeps its variables in a file written as a shell reads it
(`export KEY=VALUE`), `~/.config/gateway-claude/env` by default
(`agents.claude.gatewayEnv`), so one file serves a terminal launcher and
perch. A tab on the gateway gets the file's variables in its process's
environment and settings (`src/gateway.js` reads the file each time a
process starts, or a `tabs` message is built: it is small, and the user
may be editing it). Nothing else changes: `~/.claude/settings.json` is
not written, the token is in no file of perch's but those under
[Credentials](#credentials), and the session record, `CLAUDE.md`, memory,
and MCP servers are those of any other tab.
Verified: with an OAuth login present in `~/.claude`, Claude Code
authenticates with the environment's bearer token at the environment's
base URL and leaves the login alone ([note 213](213-agents.quality-and-open-work.md#verified-and-not-verified)).

- The choice is a field of the session, saved with it. Moving a tab onto
  or off the gateway ends its process and resumes the session, as the
  window's switch does; the window's switch leaves tabs on the gateway
  alone.
- A gateway tab's first message is held when the file is missing or sets
  no URL or token, or when the window is on API / Bedrock, since Claude
  Code's settings win over a process's environment. The offers: open the
  file (made from a template, mode 600, never over an existing one), use
  the subscription, or take the tab off the gateway.
- The gateway is a backend of a Claude tab, not a kind of tab. It is
  chosen in the footer's backend menu under any Claude tab, where the
  entry reads **LLM gateway** (this tab only), beside the window's two;
  the picker, **+** and the sessions list offer Claude and Codex only.
  A kind of its own ("Claude on the gateway", then "LLM gateway", with
  its own numbering and icon) was tried on 2026-10-02 and taken out the
  same day: the tab's prompt, tools, permissions, `CLAUDE.md`, skills and
  record are all Claude Code's, and only the route differs, so a second
  identity in the tab bar said the wrong thing. The name "LLM gateway"
  stayed, since the client being Claude Code matters less than the router
  behind it, which is what the tab is of; the file, the setting and the
  code keep the plain word "gateway", which fits anyone's proxy.
- The choice sticks. Once a tab is put on the gateway, new Claude tabs
  start on it (`perch.claude.newTabsOnGateway` in global state, since the
  gateway file is the machine's), until a tab is put back on the
  subscription or API / Bedrock from the same menu; those two stick
  through Claude Code's own setting, as before. The first-message help's
  "Leave the Gateway" moves one tab and changes no default.
- The gateway's model menu is the file's names, not Claude Code's
  catalog: the default is `ANTHROPIC_MODEL`, and opus, sonnet and haiku
  are what `ANTHROPIC_DEFAULT_*_MODEL` map them to (`src/gateway.js`,
  `gatewayModels`), which is what the gateway receives, because those
  three aliases are exactly what Claude Code translates through those
  variables and a catalog id such as `claude-fable-5-1` would go out
  untranslated to a router that has no such name. Effort offers the usual
  levels, a router's names saying nothing of it. This is now the
  fallback: since 0.7.19 the menu is the gateway's own list, asked of
  `GET /v1/models` when a gateway tab needs it and again after ten
  minutes (`gatewayCatalog`, `fetchGatewayModels`). Its 100 names on
  2026-11-10 were 13 models: each also listed with an `anthropic/`
  prefix, most with effort variants (`opus-high` … `opus-max`). The menu
  shows one entry per model, grouped Claude, OpenAI, other, routers, and
  sends `anthropic/<model>[1m]`, which Claude Code passes through as it
  is; the effort chosen goes into the name (`anthropic/opus-high[1m]`,
  `gatewayModelName`), with no effort setting on top, since the
  variants are how the gateway pins effort. A model offers only the
  levels the gateway names (Sonnet has no `low`; routers none). The
  default stays `ANTHROPIC_MODEL`, sent by no name, so it offers no
  effort. A tab moved onto the gateway it was never on starts from the
  file's default, so the pill never names a Claude model while the
  gateway answers (see the model and effort of each backend, above).
- A tab whose file is missing or incomplete holds its first message,
  puts it back in the box, and says why in a note. The two ways on, the
  file (made from the template if absent) and the tab off the gateway,
  are buttons under that note (a note event may carry `actions`; the page
  posts `noteAction`), where they stay: the notification beside them,
  which says more, hides itself after a few seconds, and on a first run
  that was the whole of the guidance. Each button is safe to press again,
  since an old note keeps its buttons. The other first-message holds
  carry theirs the same way: Claude on API / Bedrock with no credentials
  (Open settings.json, Use Subscription), Claude on the subscription with
  no login (Log In, Use API / Bedrock), and Codex with no login (Log In,
  Device Code). A button acts only on what still applies: Use
  Subscription does nothing in a window already on it, Log In says so
  when the login is already there, and a login taken from a button runs
  without the notification, which may be gone or still waiting unseen
  in the notification centre. The Codex sign-in is one run at a time
  whichever asked for it, since it listens on a fixed port. (Since
  profiles a hold names the tab's profile and offers that profile's own
  way in: Sign In, Open the File, Connect Claude… or Open settings.json,
  and for Codex Log In and Device Code, or, on Bedrock, Use ChatGPT.)
- A Claude login refused in a running session is met the same way
  (2026-11-17). The login file was there, so nothing held the message,
  and Claude Code answered with its own words, "this login reached its
  time limit and cannot be renewed. Run `claude auth login`", a command
  where the tab has a button. Its message, marked `authentication_failed`,
  now brings a note with Log In and Use API / Bedrock (since profiles
  with one button, that profile's Sign In), and the message goes back to
  the box. This Log In signs in although a login file is there, since
  that login is the one refused; the next message starts a fresh process,
  which reads the new login. On the gateway or API /
  Bedrock the login is not the subscription's, and Claude Code's words
  stand alone.
- With no `ANTHROPIC_MODEL` in the file the model button reads
  "default" and its tooltip says to set one. It first read "the gateway's
  default", which was wrong as well as long: the gateway does not choose,
  Claude Code sends the name it would use anyway (the environment's
  `ANTHROPIC_MODEL`, or its own default), which a gateway may not know.
- The template turns the hour-long prompt cache on (`ENABLE_PROMPT_CACHING_1H=1`).
  Claude Code's rule, read from the 2.1.119 binary: `FORCE_PROMPT_CACHING_5M`
  forces five minutes, `ENABLE_PROMPT_CACHING_1H` forces the hour (Bedrock
  needs `ENABLE_PROMPT_CACHING_1H_BEDROCK`), and otherwise the hour goes only
  to a claude.ai login that is not in overage, which an `ANTHROPIC_AUTH_TOKEN`
  is not, so a gateway tab would send no `ttl` and get five minutes. On a
  per-token bill the hour costs 0.75× more on each write and saves a whole
  re-write of the context at the first pause over five minutes; with a 150 K
  context one pause an hour pays for it several times over, so the file
  turns it on and says what to remove if the gateway rejects it. The cache
  pill reads the same three variables, from the gateway file over
  settings.local.json's env block over settings.json's over the process
  (the order Claude Code applies them); overage is not visible to it.
- The gauge shows nothing under a gateway tab. The gateway's usage is its
  own, and the cost-mode figures would be at Anthropic list prices for
  names the gateway may map to anything. The result line under each
  answer still shows the tokens. (Since 1.1.27 the company's gateway shows
  its budget there, when the company file names a program that reads it:
  [note 231](231-profiles.gateway-budget.md).)
- The cache clock assumes five minutes, the API's lifetime, unless the
  file turns the hour on (above).
- **Which model answered.** A routed name is resolved per request, and
  the gateway's answer body carries the alias, not the deployment; the
  Agent SDK surfaces no response headers. So the tab's process goes
  through the relay ([note 211](211-agents.architecture.md#the-agents)), and the gateway's `x-litellm-model-name`
  is read off each response. The host counts them per turn and puts them
  on the `result` (`via gpt-6-luna ×3, grok-4.6` under the answer: a turn
  is several requests, and the router may send each somewhere else), and
  the last one on the tab, for the model button's tooltip. The same
  headers carry the gateway's own
  price for each response (`x-litellm-response-cost`); the host sums
  them per turn and the result line shows that figure in place of
  Claude Code's `total_cost_usd`, which prices a gateway's names by
  guess (≈$0.045 against the gateway's $0.0021 for one "hello" on
  Luna). The session's sum is saved with the tab. But LiteLLM puts that
  header only on a response it has finished pricing, and a streamed one
  is not priced when its headers go out: Claude Code streams every
  request, so a tab never sees it (measured 2026-10-02: the same request
  unstreamed carried `x-litellm-response-cost: 0.000918`, streamed it
  carried the zeroed `-original`, `-input`, `-output` parts and no cost).
  So each response's token counts are priced by the host at the
  answering model's list rates. The counts are taken from the response's
  own stream, when it ends (`claudeAgent.js`: the largest value of each
  field across `message_start` and `message_delta`, per conversation,
  said at `message_stop`), not from the SDK's assistant message: a
  gateway in front of another vendor's model sends zeros at the start and
  the real counts in the closing delta (measured 2026-10-05: start
  `input 0, output 0`, end `input 9, output 17`), and a figure taken at
  the start read ≈$0.0000 for a turn that had written 92,842 tokens. They
  are priced
  (`src/prices.js`): the relay's model names are queued per turn in
  order and each `usage` takes the next, so a turn of two requests on
  Luna and one on Grok is three requests at their own rates. The rates
  are LiteLLM's public table (`model_prices_and_context_window.json`,
  the one the gateway prices with, short of a deployment's own
  overrides), fetched once a week into the extension's global storage,
  and a name is looked up as the gateway spells it and then without its
  region and provider prefixes (`global.openai.gpt-6-luna` →
  `openai.gpt-6-luna`; `xai/grok-4.6` as is). The result line shows that
  figure with `≈` when the gateway gave none, and the tooltip says the
  reckoning; for the `hello` that Claude Code priced at ≈$0.594 as Opus
  the Luna rate gives ≈$0.012. The gateway also puts the token's running
  total on every response (`x-litellm-key-spend`, every use of the token
  included, and not quite monotonic across the gateway's replicas); the
  host keeps the last seen and the tooltip states it, since it is the
  one figure that is the gateway's own. Observed on a gateway with routed names: a routed name sent trivial
  and code prompts to one model and a proof to another, and a one-word
  turn from Claude Code went to a third through a fallback. The agent is Claude Code; the
  model is whatever answered, and the tab now says which.

**The usage panel (2026-10-28).** The footer's reading is compact by
design; the detail is a panel, the same control under both vendors, from
note 220's proposal. The **usage** button and the reading both toggle it
(the reading alone since 2026-12-05, the button taken out).
It shows the tab's profile (the backend, until profiles), the plan as
the vendor reports it (ChatGPT's plan name and credits; Anthropic's
usage endpoint names no plan, so none is invented), each window with its
level in words as well as colour and its reset time, the cost estimate
under API / Bedrock marked as an estimate, the gateway's silence (since
1.1.27 the company gateway's budget), a stale reading marked stale, and
when the reading was made. Refresh and login are buttons in it rather
than a click on the numbers; the account's usage page is a link. The
Codex-only plan badge is gone. The page holds the panel's open state;
the host acts on nothing until a button asks (`meterRefresh`,
`meterLogin`, `openExternal`). One of the footer's three panels is open
at a time, and Escape closes it before it reaches the composer.

**The workflow phase (0.7.41; moved in 0.7.42; green in 0.7.43).** Under a tab, on the right just before the session
stats, a pill names the phase (Design, Plan, Build, Finish) of a skill-driven workflow the conversation is in;
its hover card lists the four with the current one marked. The phase reads green. Since 1.1.38 the pill is the skill
pack's, under Codex tabs too: with no phase it reads the chat's pack, dimmed, or `no skill pack`, and its card lists the
packs, to pick or install one ([note 251](251-skills.packs.md#card)). Until then only Claude tabs had it; with no phase
it read `no workflow`, dimmed, and the card marked none and said how to start one (`Start one with /brainstorming.`,
the plugin and command from Claude Code's command list) or that no workflow plugin was loaded. Two settings serve an
installer that prepares a machine: `agents.claude.defaultBackend` (`gateway` starts new Claude tabs on the gateway until
a message has been sent on a Claude profile, or Connect Claude has set one up) and `agents.firstStart.openClaudeTab`
(opens one tab on the right at the next start, once, then writes itself back to `false`; Claude, unless only Codex's
profile is ready). [Note 252](252-skills.workflow-phase.md).

**No status bar items.** The gauge is the footer of each tab, where it
follows the tab's vendor. An earlier version put AI Meter's two items in
the status bar as well, standing down while that extension was installed;
they showed Claude's figures under a Codex tab too, and were removed.
(Codebase search has one, while it indexes or is paused:
[note 241](241-search.across-repos.md).)

### Codex

After every turn Codex appends a `token_count` event to the session's
rollout file under `~/.codex/sessions/YYYY/MM/DD/`. It carries the plan's
limits:

```json
"rate_limits": {
  "primary":   { "used_percent": 4.0, "window_minutes": 300,   "resets_at": 1790719106 },
  "secondary": { "used_percent": 1.0, "window_minutes": 10080, "resets_at": 1791305906 },
  "plan_type": "plus"
}
```

perch reads the newest such event, from the last 256 KB of the newest
files.

- No request is made, so there is nothing to rate-limit.
- The reading is as old as the last Codex turn on the machine, from any
  client. The tooltip says when.
- **A window whose reset has passed is shown as full.** Otherwise a
  reading from yesterday would show a nearly empty window that has long
  since reset.
- perch re-reads after each Codex turn it runs.

### A session's usage, thread by thread

Built for Codex first (below), and given to Claude tabs on 2026-10-27, from Claude Code's own
records: the session's file for the main thread (its dated files too, once it is trimmed:
[note 280](280-sessions.trim-transcripts.md)), and for each sub-agent the file Claude Code 2.1
keeps under `<session>/subagents/` (`agent-<id>.jsonl`, with `agent-<id>.meta.json` naming it and
the Agent call that started it; the call's result in the parent's file says it finished). A response
comes as one record per block, each with the response's usage so far, so it is counted once, at its
largest figures; `input` counts every token sent, cached and written among them, as Codex's does; a
turn is a prompt of the user's, attributed to the model that answered it. Priced at Anthropic's list
rates from the same LiteLLM table; on a subscription the figures say where the work went. Read from
this session's own files: 387 turns, 1.03 G input tokens of which 1.015 G from the cache, 3.4 M out,
two models over its life, and one sub-agent.

The plan's limits say how much is left, not where it went. A session that
starts sub-agents spends in many threads at once: the user's own thread on
2026-10-12 had 76 sub-agents, which together took 42 % of the session's
cost. Under a Codex tab, the footer's **sub-agents** button opens a table
of the whole session, one row per thread: the main thread first, then each
sub-agent it started (and any those started, by path, `alpha/deep`), then
the sub-agents' total and the session's. Each row has the model and effort
(every model, with its turns, when the thread moved), turns, input with
the cached part of it, output, the cost at list prices, and its share of
the session. The sub-agents sort by any column; by cost until another is
chosen.

- **Read from the files, on demand.** The host reads the session's rollout
  file and each sub-agent's own (`sessionStore.sessionUsage`): the threads
  from the `SubAgentActivity` records, each thread's tally from its own
  `turn_context` and `token_usage_record` records, whole. Nothing is kept
  in perch's state. The table is read when opened, and again when a turn
  ends while it is open. The user's thread (95 MB, 76 sub-agent files) reads
  in under a second.
- **A turn is counted once, by its id.** A turn records its context again
  after a compaction: 21 of that thread's 205 turns did. Counting records
  showed 226.
- **A fork's copy of its parent's history is not its own.** A sub-agent
  forked from the conversation has the parent's history copied into the top
  of its file, contexts included: 390 copied against 161 of their own, in
  those 74 files. The sub-agent's own `session_meta`, the file's first
  line, names where its own records begin
  (`subagent_history_start_ordinal`), and `UsageTally` skips the records
  before it. Before this, every forked sub-agent showed a turn more than it
  had, on its parent's model, in the foot's table and on its end line too.
  Token records are never copied (none of the 2,121 in those files names
  another thread), so the token figures were right.
- **Priced per model, at list rates.** Each request's tokens go under the
  model of the turn they are in, so a thread moved to another model is
  priced at each one's rates: uncached input, input written to the cache,
  cached input, and output, from LiteLLM's public price table, the same one
  a gateway's turns are priced with. A thread with a model the table does
  not price shows no cost, and says which model; shares are then of tokens.
- **What the cost means.** On a ChatGPT plan nothing is billed per token:
  turns count against the plan's limits, and the cost says where the work
  went. On an API key it is what OpenAI's list prices charge; Bedrock bills
  at its own rates. The tooltip says which.

---

## Dictation

### The constraint that shapes it

perch runs with the workspace. Under Remote-SSH that is another machine,
and the microphone is not on it. A webview cannot open a microphone
either. So dictation is two extensions:

| Part | `extensionKind` | Runs on | Does |
| --- | --- | --- | --- |
| **Agentic Works Audio** | `ui` | the machine the user sits at | Records; transcribes when that machine is the one with the GPU |
| **perch** | `workspace` | the machine with the workspace | Transcribes otherwise; decides which |

OpenAI's Codex extension is built the same way, with a `codex-audio`
companion, for the same reason.

**Where the words are worked out** (`agents.voice.runOn`): both
extensions carry the same engine (`src/voice.js` and `voice/`, copied
into Agentic Works Audio by `make audio-engine`, so each package is
whole). With no remote they are one machine and perch's own engine is
used. Under Remote-SSH, `auto` asks Agentic Works Audio whether its
machine has an NVIDIA GPU (`nvidia-smi -L`, once) and, if so, has it transcribe: a desktop
with a GPU keeps its own audio, and a CPU-only container is spared the
work; only the text crosses. Otherwise the audio crosses and perch
transcribes, as before. `local` and `remote` force either. Each side
sets up its own environment, in the same place
(`~/.local/share/agentic-works/voice`) so that on one machine the two share it.

```mermaid
sequenceDiagram
  participant Pg as Page
  participant H as perch (workspace)
  participant A as Agentic Works Audio (UI)
  participant W as Whisper server
  Pg->>H: voiceStart
  H->>A: _agenticWorks.audio.available
  opt remote, runOn auto or local
    H->>A: _agenticWorks.audio.engine (installed? GPU?)
  end
  H->>A: _agenticWorks.audio.start
  alt words worked out by perch
    H-->>W: start, load model
  else by Agentic Works Audio
    H->>A: _agenticWorks.audio.warm
  end
  loop every 120 ms
    H->>A: _agenticWorks.audio.level
    H->>Pg: voice: recording, level, seconds
  end
  Pg->>H: voiceStop
  alt by perch
    H->>A: _agenticWorks.audio.stop
    A-->>H: PCM, base64
    H->>W: transcribe
    W-->>H: text
  else by Agentic Works Audio
    H->>A: _agenticWorks.audio.transcribe
    A-->>H: text
  end
  H->>Pg: insert
```

The model starts loading when recording begins, so it is ready by the
time the user stops speaking.

### Agentic Works Audio

Internal commands, prefixed with an underscore:

| Command | Returns |
| --- | --- |
| `_agenticWorks.audio.available` | `{ ok, api, devices, states, device, busy }` |
| `_agenticWorks.audio.start` | `{ ok, id, device, sampleRate, maxSeconds }` |
| `_agenticWorks.audio.level(id)` | `{ level, seconds, ended, silent }` |
| `_agenticWorks.audio.stop(id)` | `{ pcm, sampleRate, seconds, silent, ended }` |
| `_agenticWorks.audio.cancel(id)` | `{ ok }` |
| `_agenticWorks.audio.engine(opts)` | `{ ok, installed, gpu, home, host }` (api 2) |
| `_agenticWorks.audio.setup(opts)` | `{ ok }` after the one-time setup there, with its progress shown there |
| `_agenticWorks.audio.warm(opts)` | `{ ok }`; loads the model |
| `_agenticWorks.audio.transcribe(id, { engine, language, prompt })` | `{ text, language, seconds, silent, ended }`: stops the recording and transcribes it there |
| `_agenticWorks.audio.unload()` | `{ ok }` |

The old `_perch.audio.*` commands, which Perch Audio answered, are
answered too, the same way, while Perch Audio isn't installed (note 260);
perch calls the new ones and falls back to the old.

`opts` are the engine settings (`model`, `device`, `python`, `idleMs`),
sent with each request so that Agentic Works Audio needs no settings of
its own. `api` is 2 with these; an Agentic Works Audio at 1 still
records, and perch then transcribes, whatever `runOn` says short of `local`.

Audio is 16 kHz, mono, 16-bit, carried as base64 because a command's
arguments and results must be JSON to cross between machines. That is
32 KB a second. Recording stops at `perchAudio.maxSeconds`, 180 by
default, about 8 MB encoded.

**Choosing a device.** Two traps, both found by testing on real
hardware:

1. **The system default cannot be trusted.** On Linux the first device
   listed is often a *monitor* source, which records what the speakers
   play. Devices named "Monitor of …" are passed over.
2. **An analog input exists whether or not anything is plugged in.**
   Recording an empty jack yields electrical noise. On Linux Agentic
   Works Audio asks the sound server, `pactl -f json list sources`, for
   each port's availability.

| Every port reports | State | Treated as |
| --- | --- | --- |
| at least one `available` | connected | preferred |
| all `not available` | unplugged | not a microphone |
| anything else, or no ports | unknown | usable |

USB and Bluetooth inputs have no jack to sense and report unknown, so
they are never ruled out. A device the user has chosen by name is used
whatever the system reports.

**Bluetooth headsets.** In the A2DP profile a headset has no source at
all, and PipeWire's own switch to the headset profile happens only for a
stream on the default source, not for a recorder that opens a device by
name. So Agentic Works Audio reads `pactl -f json list cards`, offers
each `bluez_card` that has a headset profile with a source under its
description (which is also the source's name once it exists), and around
a recording from it runs `set-card-profile` to the headset
profile (mSBC first, 16 kHz) and back to the previous one. It waits up
to four seconds for the microphone to be listed. Verified with Galaxy
Buds Live on 2026-09-30: the profile switch takes about a second and the
source appears as "Galaxy Buds Live (0310)".

### The engine

Everything lives under `~/.local/share/agentic-works/voice`, never in the system
Python:

| Path | Holds | Size |
| --- | --- | --- |
| `venv/` | faster-whisper, CTranslate2, NVIDIA's cuBLAS and cuDNN wheels | about 2.6 GB |
| `models/` | the Whisper model | about 1.6 GB for `large-v3-turbo` |
| `installed.json` | what was installed, from which requirements | |

"Installed" means the environment exists, was built from the current
`requirements.txt`, and this model has been fetched. A changed
requirements file means a fresh install.

The environment is `python3 -m venv`. Debian and Ubuntu ship `python3`
without `ensurepip` until `python3-venv` is installed, and a container
often has no `sudo` to add it: `venv` then lays the environment out and
exits 1, and a second try finds a `python` with no `pip`. Setup takes
such an environment as it is (`--without-pip`), and brings pip in:
`ensurepip` if the interpreter has it, otherwise pip's own installer
fetched from `bootstrap.pypa.io`, run once and deleted. Only when both
fail does the user see a message, naming `python3-venv` and
`agents.voice.python`. Seen on a JupyterHub container (Ubuntu 22.04 image, no
`python3-venv`, no `sudo`) on 2026-09-30.

**The server** speaks JSON lines over stdin and stdout:

```
-> {"id": 1, "op": "transcribe", "pcm": "<base64>", "sample_rate": 16000, "language": null}
<- {"id": 1, "ok": true, "text": "...", "language": "en", "seconds": 3.2, "took_ms": 210}
```

| Behaviour | Reason |
| --- | --- |
| CUDA libraries are loaded by path at start | NVIDIA's wheels install them where the loader does not look |
| The model is run once on silence at load | A GPU that loads a model can still fail on first use |
| Falls back `cuda float16` to `cuda int8_float16` to `cpu int8` | Works without a GPU |
| `--model auto` is `large-v3-turbo` on a GPU and `small` on a CPU | Measured on a 30-core container: turbo's encoder is 4 s a pass on the CPU, `small` under 1 s |
| On a CPU, threads follow the cores allowed (affinity, cgroup quota; at most 16) | CTranslate2's default is 4 threads whatever the machine: 6.8 s a pass became 4.0 |
| On a CPU, greedy decoding; a beam of 5 on a GPU | The beam is most of the CPU wait for a few words |
| Voice-activity detection is on | A pause is not transcribed as words |
| Stops after ten idle minutes | Frees about 2.5 GB of GPU memory for other work |
| Asked to quit before being killed | It can exit cleanly |

**Setup** is asked for once, in a modal that names the machine it will
install on. That matters under Remote-SSH, where the install lands on
the remote.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| Local Whisper | **Chosen.** Private, free, works in both kinds of tab |
| ChatGPT's own dictation | Rejected. It uploads to a private `/transcribe` endpoint on ChatGPT's backend with the user's login: undocumented, and unsanctioned for other tools |
| Codex's recorder commands | Rejected. Private and undocumented. The same open-source library is used directly |
| OpenAI transcription API | Not built. Needs a key, costs per minute, sends audio out |
| Codex realtime voice | Not applicable. A spoken conversation, not dictation, and only through the app-server protocol |

### The editors' and vendors' own dictation (checked 2026-11-02)

Why Perch has a dictation of its own, against what is already there:

| | Dictation | Speech recognised where | Types into |
| --- | --- | --- | --- |
| Claude Code (CLI, extension) | none — nothing voice-related in the binary, the extension's commands or its settings; Anthropic's voice mode is in the Claude desktop and mobile apps | — | — |
| Codex (ChatGPT extension) | yes, with the **Codex Audio** companion (`openai.codex-audio`, "local microphone support for Codex dictation, including remote workspaces") | OpenAI's service: the `codex` binary speaks a realtime-session / `appendSpeech` protocol on the ChatGPT login; nothing stays on the machine | the ChatGPT extension's own panel |
| VS Code | the built-in speech service (*Voice: Start Dictation in Editor*), inert until a provider extension registers | **VS Code Speech** (`ms-vscode.vscode-speech`): Microsoft's on-device models; 1.5 M installs, last release 2025-06 | the editor and Copilot Chat; not a webview |
| Cursor | VS Code's, inherited by the fork; no voice feature or setting of its own (3.12.17) | no provider available: VS Code Speech is not on Open VSX, Cursor's registry, and its licence is for VS Code proper | — |
| Perch | yes, Agentic Works Audio on the local machine, the engine on whichever machine suits (`agents.voice.runOn`) | locally, faster-whisper on a GPU or a CPU (`small` by default on a CPU) | Perch's composer, Claude and Codex tabs alike |

Platforms: run on Linux, where it was built and measured. macOS and Windows have the recorder's native libraries in the package and CPU wheels for the engine, and have not been run (note 213 lists what a first run there would exercise).

Perch's composer is a webview, outside the editor's speech service, so VS Code's
dictation cannot reach it even where it is installed; Codex's reaches only the
ChatGPT extension's panel, and Perch runs the CLIs headless. Hence the engine of
Perch's own, which also keeps the audio on the user's machines. Codex Audio and
Agentic Works Audio make the same split, microphone local and recognition elsewhere;
the difference is where the recognition is.

**Why VS Code's dictation could not be used by a Perch tab.** The speech
service feeds the workbench's own surfaces only — the editor
(`workbench.action.editorDictation.start`) and Copilot Chat
(`workbench.action.chat.startVoiceChat`). What extensions get is the other
direction: `speech.registerSpeechProvider`, to *supply* recognition to VS Code,
and it is still a proposed API, closed to a Marketplace extension. There is no
call that hands an extension the words. The only route would have been a
composer that is a real text editor (an untitled document in the tab) rather
than the webview's box: VS Code Speech would then dictate into it, with no
Agentic Works Audio and no Whisper install — at the cost of the vendor-styled composer
and its tools, and under VS Code Speech's own limits (official VS Code and the
Microsoft Marketplace only, so not code-server, VSCodium or Cursor; no model,
language or placement choice). Not taken. Codex's panel is a webview too, which
is why OpenAI built Codex Audio instead of using VS Code's.

**Cursor's dictation is VS Code's, inherited by the fork, not an integration.**
Its 3.12.17 build carries the `editorDictation` feature and the speech service
unchanged, with no voice code of its own (no `cursor.*` voice or dictation
setting, no "voice mode"), and no provider can be installed, since VS Code
Speech is not on Open VSX, Cursor's registry: the menu entry exists and fails
with "no speech provider is registered". Its agent panel is a webview as well,
so a provider would not have reached it either.

---

## Security and privacy

### The page

| Measure | Detail |
| --- | --- |
| Content Security Policy | `default-src 'none'`. Scripts and styles by nonce. Images from the webview origin and `data:` only |
| Resource roots | perch's directory; the two vendor extensions' directories and the company file's, for their icons; and the working icons' folder in perch's own storage |
| No markup from data | Text from the host is set with `textContent`. `innerHTML` is used for static artwork only |
| Escaping | Icon URIs are escaped for the stylesheet and the script. Tests inject hostile strings on every surface |

### Credentials

| Secret | Read by | Sent to |
| --- | --- | --- |
| Claude OAuth token | `src/meter.js` | `api.anthropic.com/api/oauth/usage` only |
| Gateway token | `src/gateway.js`, from the user's env file into a gateway tab's process environment and its settings, a private file there while it runs (`src/settingsFile.js`, below), never its arguments | the gateway, by Claude Code, through `src/relay.js`, which forwards the request's headers as they are and keeps nothing. The relay listens on `127.0.0.1` only, on a port of its own per process, and is gone with the process. perch itself also sends it to the gateway's `GET /v1/models`, to list the models and check the key |
| Codex login | the Codex binary | OpenAI, by Codex. perch looks only whether one is there and when it was last refreshed (`src/codexAuth.js`), and takes no token from it |
| Anthropic API key, in `~/.config/agentic-works/anthropic-key` (Connect Claude's) or a profile's own `~/.config/agentic-works/profiles/<id>/anthropic-key`: mode 600, its folder 700 | `src/profileLaunch.js`, into the environment and the settings of a tab's process on that profile, as the gateway token, never its arguments; terminal `claude`, through the `apiKeyHelper` Connect Claude writes when its terminal box is ticked | Anthropic's API only: that process runs with no other token, no `ANTHROPIC_BASE_URL` and no `apiKeyHelper` ([note 230](230-profiles.how-a-tab-connects.md)) |
| OpenAI API key, in `~/.config/agentic-works/openai-key` (moved there from VS Code's secret storage) or a profile's own `~/.config/agentic-works/profiles/<id>/openai-key`: mode 600 | `src/profileLaunch.js`, given to a Codex tab's process on that profile | OpenAI, by Codex |
| The gateway file's key, copied to `~/.config/agentic-works/gateway-key`: mode 600 | terminal `claude`, through the `apiKeyHelper` Connect Claude writes when its terminal box is ticked and the company file names no key file of its own | the gateway, by terminal Claude Code |
| A profile's own folder, `~/.config/agentic-works/profiles/<id>/`, made 700: a gateway profile's `gateway.env` (mode 600, a token in it); a Claude sign-in's `claude/` folder (700), its login in `.credentials.json` there as Claude Code writes it or, on macOS, in a Keychain item named after the folder | `src/gateway.js` for `gateway.env`, as the gateway token above; Claude Code for the login, and `src/meter.js` to ask the usage endpoint | the gateway, as above; for the login, Anthropic, by Claude Code, and `api.anthropic.com/api/oauth/usage` by the meter |
| No secret: `~/.config/agentic-works/profiles.json`, the profile list (names, ways, paths): mode 600, its folder 700 | `src/profileStore.js` | nowhere |

### Files perch writes outside its repository

| File | When | Safeguards |
| --- | --- | --- |
| `~/.claude/settings.json` | The backend switch, until profiles (2026-12-04, [note 230](230-profiles.how-a-tab-connects.md)) | One key. Atomic. Refuses unparseable files |
| `~/.claude/settings.json` | The secret check's hooks ([note 720](720-secrets.tool-output.md)) | Three hook entries (PreToolUse, PostToolUse, PostToolUseFailure), our own only: the user's are never changed or reordered. Atomic. A file that is not plain JSON, can't be read, or is a link or read-only is left alone, with a message saying why; once nothing older is installed or running, though, the clean-up takes an older version's entries out of a link's target and keeps the link ([note 131](131-folders-under-one-name.md)). There only while the check is on somewhere (since 2026-12-23). Removed on uninstall. Not on Windows |
| `~/.claude.json` | The terminal login fallback, until 0.6.55 (2026-10-23), when Log In became Claude Code's own `claude auth login` | Marked onboarding complete. Kept an existing theme |
| The gateway file, `~/.config/gateway-claude/env` by default | "Open the File", when there is none | From a template with empty values. Mode 600. Never over an existing file |
| The gateway file | Saving a gateway in Agents: Set Up a Gateway… or Connect Claude | Only the lines of what was saved change. Through a temp file, mode 600 from the start, renamed over the file; a link keeps pointing where it did |
| `~/.config/agentic-works/profiles.json` | A profile added, changed, renamed or removed, and the profile a message was last sent on ([note 230](230-profiles.how-a-tab-connects.md)) | Read again before each change, then written whole through a temp file, flushed to disk, renamed over it. Mode 600, in a folder made 700. A file that can't be read, or is of a later version, is never written over. A change that changes nothing writes nothing. No lock between windows: two writing in the same instant lose one change |
| `~/.config/agentic-works/profiles/<id>/claude/` | A Claude sign-in with a folder of its own: made when it is added, and made ready before each start and Sign In | Mode 700. Its own login and account file; the rest are links to `~/.claude`. Only a folder exactly there is prepared or removed. Remove signs it out first, and deletes it only when the profile made it |
| `~/.config/agentic-works/profiles/<id>/anthropic-key`, `openai-key`, `gateway.env` | Add and Change… | Through a temp file in the same folder, mode 600 from the start, flushed to disk, renamed over the file; a link keeps pointing where it did. Remove deletes one only when the profile made it |
| `~/.config/agentic-works/openai-key` | While VS Code's secret storage holds an OpenAI key from an earlier version | Written only when missing or empty, mode 600, flushed to disk before it is put in place, never over another install's key. The secret is deleted once the file holds it |
| `~/.claude/`, what a sign-in's folder made | A sign-in profile's start, and its Remove | What Claude Code made in the profile's folder moves into `~/.claude`, then is linked: an entry `~/.claude` lacks, or a file newer than `~/.claude`'s, written through a temp file and keeping that file's mode. Never the account's own entries. A folder `~/.claude` runs into is refused |
| `~/.local/share/agentic-works/voice/` | Voice setup; and an update, where the older version had voice installed | With consent, but for an update: where the older version had voice or the code index installed, the update sets that one up at its new place without asking, once, taking the older version's models rather than downloading them ([note 131](131-folders-under-one-name.md), "The models") |
| `~/.local/share/agentic-works/secret-check/` | The secret check's hooks | The program (eight small files), `check.json` (mode 600: the user-level settings and **Not a secret** hashes, never a value), `folders/` (one file for each workspace folder open in a window, named by the SHA-256 of its path, mode 600: its path and the settings it sets), `asked/` (calls the user was asked about; files over 7 days old removed), and `read/` (the sessions that got text from outside, and where it first came from, mode 600; files not renewed for 30 days removed). Removed on uninstall |
| `~/.cache/agentic-works/launches/` | A Claude process started on an Anthropic API key or a gateway: a tab's, a headless run's (a topic's beside a tab, a TL;DR's beside none), a plugin command's, a key's model list's (since 2026-12-25) | The process's settings, with its key or token in them. A new file for each, mode 600 from the start, in a folder made 700. Removed as the process ends or the window closes; those of a window that was killed, as a later one starts, once they are five minutes old, or as Agentic Works is uninstalled. If it can't be written, nothing starts ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9) |
| `agentic-works/` beside Claude Code's projects folder, so `~/.claude/agentic-works/` | Every minute while a window is open; and as a chat is made for an item, is written in, or has had its pull request merged | What the user's windows know of each other without a connection: the chats that each has open and those it claims, the merges noted, and those that a chat is still to be told of ([note 131](131-folders-under-one-name.md#where-things-go) has the folders). Session ids, windows' names, items' keys and pull requests' addresses, never a word of a chat. A claim is made only where there is none, so of two windows one has it |

The Agents part's other folders under `~/.cache/agentic-works/` and `~/.local/share/agentic-works/`, with the sockets by
which the user's windows show each other's chats, are in note 131 too.

### What leaves the machine

The Agents part's share, by kind of data. Every host Agentic Works connects to, what goes there, when, and what stops
it: SECURITY.md's [What leaves the machine](../../SECURITY.md#what-leaves-the-machine).

| Data | Destination |
| --- | --- |
| Conversations | Each vendor, through its own agent |
| Each agent's own side traffic (feature flags, telemetry, error reports, update checks) | Its vendor, as the agent is configured. Perch changes that in one case: a Claude tab on the subscription runs without a switch-off of that traffic in `~/.claude/settings.json`, as a gateway's setup puts there, because with the switch on Claude Code lists out-of-date models ([Backend-correct tabs, 5](213-agents.quality-and-open-work.md#backend-correct-tabs-0655-subscription--gateway--api-first-class)). Where that file pins a gateway, so do a tab on an API key and the process that reads the window's list of models. A switch the machine's own environment exports is kept |
| Usage query | Anthropic |
| Audio | Nowhere. From the UI machine to the workspace machine over VS Code's connection, and no further |
| Codex usage, cost-mode figures | Nowhere |

### Commands for other extensions

`perch.frontChanged()` is run by the Repos part when the page its repo tab shows changes with no tab changing, a
PR's page to the list say, by jay when its ticket or page in front changes, finishes loading or closes, and by the Email
part when its thread in front does; perch then asks again which file to name to a chat
([IDE context](211-agents.architecture.md#the-agents); [note 521](521-repo-tab.branch-and-commits.md)). It
is declared in no package.json and is not in the palette.

`perch.insertText(text)` puts `text` at the end of the active tab's input box (after a space if the draft doesn't end in
one; it replaces nothing already typed, unlike dictation, which inserts at the cursor) and shows that tab, without
sending it; it returns `false` with no tab or no text. A tab on another window's chat counts too, where it was the one
used last ([note 225](225-tab.other-windows.md)): the text goes in its box. While nothing reaches that chat it returns
`false`, and no other tab gets the text. Not in the palette.

`perch.notePrMerged(url)` tells the Claude Code session that made a GitHub PR that it was merged,
and asks it for nothing; kestrel calls it after a merge. It takes only
`https://github.com/{owner}/{repo}/pull/{n}` and finds the session in `~/.claude/projects/*/*.jsonl`
written in the last 30 days, each with its dated files if it was trimmed
([note 280](280-sessions.trim-transcripts.md); src/prSessions.js): the one where the URL came back from a call that
makes a PR (Bash's `gh pr create`, or a GitHub tool's `create_pull_request`), else the one Claude Code linked to the PR
first (`pr-link`). Until 2026-12-27 it was else the one that mentioned it first
([note 224](224-tab.open-chat.md#which-chat-made-a-pr)). The merge goes with the next message there, and nothing runs
for it (src/mergeNotes.js; Sean, 2026-12-29):

- **It is kept until that message,** whether the chat is open or not: in `agentic-works/merges-to-tell/`, next to
  Claude Code's projects folder, a file for each session, named by its id, with a line of JSON for each merge: its
  `url`, and `at`, when it was heard of, in milliseconds.
- **The message takes it along,** from whichever window that goes. As it is given to the agent, the file is taken: it is
  renamed before it is read, so only one window ever has it. `For the record: PR … was merged at HH:MM.` goes ahead of
  the message, which stays as typed; on another day the time has its date, `2026-12-28 15:46`. Several join, they are
  saved with the tab, and they are let go once a turn that carried them ends. A slash command doesn't take them. All of
  a tab's sessions with Claude are looked for, so a chat that has gone to Codex since is told there. A queued message
  that is taken back, or that comes back to the box by itself, has told nothing: the next one takes them along. Where a
  file is there and can't be taken, the message goes without it, and the reason goes to the Perch output channel.
- **What is seen** is a line, `{owner}/{repo}#{n} was merged (HH:MM)`, once in a tab: at once in a chat that is open in
  a window which hears of the merge, else right above the message that takes it along, or below that one where it had
  waited in the tab. The tab is not shown or focused. Where the chat isn't open, the status bar says for 4 s
  `Noted the merge of {owner}/{repo}#{n} for "{title}"`.

Each merge is noted once per machine: the first window to note it creates a claim file for that PR in
`agentic-works/noted-merges/`, beside that folder (an older version's window's file, in `perch-noted-merges/` next to
Claude Code's projects folder, counts too and is left as it is), and any other window asked about it gets `duplicate`
(kestrel tells every window when a PR merged on GitHub leaves the list). Where the merge can't be kept, the claim is
removed, so a later ask can note it, a chat that is open in that window has the sentence in its tab all the same, and
the reason goes to the Perch output channel. Returns
`{ result: 'tab' | 'kept' | 'none' | 'failed' | 'duplicate', sessionId? }`: `tab` where the chat is open in the window
that was asked, `kept` where it isn't. Not in the palette.

A chat that goes on in a terminal, or in another program, isn't told of the merge. The file of a chat that is never
written in again stays, with its line for each merge.

**What an older version has left.** Until 2026-12-29, a chat that was open in no window was told by a run of its own
there: `claude -p --resume`, on Haiku and with no tools, given a sentence that ends in `reply only 'Noted.'`. Claude
Code goes on with the model of a conversation's last answer, so such a chat went on with Haiku. Now, as a Claude tab
starts a process on a conversation and has no model of its own to give it, it looks at the last 1 MB of the record. If
that ends with such a note, or several, each answered in whatever words, the process is started on the model that the
chat's own last answer before them was asked of (`modelBehind`, in src/mergeNotes.js and in `Session`). Otherwise none
is named. Nor is one on Bedrock, or on a gateway whose file names models: Claude Code starts on the default there,
whatever the last answer was. Two things stay:

- A window of an older version goes on telling chats in that way until it is updated, where it hears of a merge first.
- A chat that is on Haiku by choice may still go by what the run has left there about tools: that it has none.

`perch.findPrSession(url)` says which Claude Code session on this machine made a GitHub PR; kestrel asks it, in the
background, for every PR it lists. It is the same search, and returns `{ session, cwd, transcript, host, created }`
(`cwd` is the folder the PR was made in, `transcript` the record's path, `host` is `os.hostname()`, `created` is true
when the URL came back from a call that makes a PR, false when Claude Code linked the session to it), or `null` for a
URL that is no PR's, no session, or a failed search, which goes to the Perch output channel; it never throws. Answers
are kept per URL for the life of the window, a `null` for 10 minutes, and one search runs at a time (notePrMerged's
too), the others queued behind it. `perch.openPrSession({ url, session?, cwd?, transcript? })` opens that chat when the
user clicks the PR's line: the session is `session` (the PR's own pr-origin record) when its record is on this machine
(`transcript`, when that file exists and is named `<session>.jsonl`, else `<session>.jsonl` under
`~/.claude/projects/*/`), else the one findPrSession finds. Open in a tab, or among a tab's periods: that tab is shown
and focused, `'tab'`. Open in another window: its chat is shown here, `'tab'` too
([note 225](225-tab.other-windows.md)). Where that window can't share it, the user is asked first, as a second agent
would start; with Cancel nothing opens, and that is `'tab'` as well. Otherwise a new Claude tab resumes it and is
focused, nothing sent, `'resumed'`; its process runs in the session's own folder, the one its record is filed under
([note 224](224-tab.open-chat.md#a-prs-chat-in-its-own-folder)), or in `cwd` when the record names none, and the tab
keeps that folder as its own through reloads (`dir` in its saved state; it follows the window when the two are the
same). A folder no longer on this machine: the window's, and the tab opens with
`this chat ran in {folder}, which isn't on this machine now`. Nothing on this machine: `'none'`, and nothing is done;
kestrel opens GitHub. With `fill` (a reason link in kestrel, such as "changes requested"), the text goes at the end of
that chat's box once it is shown or resumed, never sent; a fill that isn't text is ignored. With or without one, the box
has the keyboard ([note 224](224-tab.open-chat.md)). Neither is in the palette.

### Vendor icons

perch ships no logos. Icons are read at runtime from the installed vendor
extensions, so no trademarked artwork is redistributed and the icons
track vendor updates. Without an extension, a tab shows a letter. A
company file's own icons take their place.
