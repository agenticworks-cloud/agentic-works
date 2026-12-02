# 101 — Agentic Works: Perch, chirp, jay and kestrel as one extension

Built, 2026-11-23 (0.1.0). Written against Perch 0.7.42, chirp 0.2.5, jay 0.2.4, kestrel 0.1.10; imported at Perch
0.7.44. How to build, install and use it: [README.md](../../README.md).

## Intent

Four extensions by the same author already work together: kestrel puts a prompt into a Perch tab, Perch opens
Jira tickets and Confluence pages through jay, and chirp and jay keep the conversation, ticket or page in
front as a file an agent can read. Installing four extensions is already too much for many people: they do not
think at the operating-system level, and finding VS Code plus the right extensions is where they give up, which
is why they pick an editor that is one download. **Agentic Works** is the four as one extension: one thing to install,
and one codebase in which the links between the parts can grow stronger. *(Sean)*

It may stay an extension for good, become a VS Code fork later, or become Perch itself; that is decided after
seeing it work. The extension comes first either way: a fork would ship Agentic Works built in. *(Sean)*

### Goals

- One extension, `agenticworks.agentic-works`, in a new repo `agenticworks-cloud/agentic-works` (local `/git/agentic-works`). *(Sean)*
- Each part — **Agents** (Perch: Claude Code and Codex tabs), **Teams** (chirp), **Jira & Confluence** (jay), **PRs**
  (kestrel) — can be
  switched on or off in settings while VS Code runs, with no reload. **All on by default.** *(Sean)*
- A part whose service the user does not use simply does not work for them (Teams with no Microsoft sign-in
  only offers the sign-in) and never gets in the way of the others. *(Sean)*
- Still separate icons: Perch, Teams and Jira & Confluence in the activity bar, PRs as a panel tab. *(Sean)*
- A public product, on the Marketplace in time; a company can layer its own installer on top. *(Sean)*

### Non-goals

- A VS Code fork (later, if at all).
- Handling a standalone chirp, jay, kestrel or Perch installed alongside: the author is their only user; anyone
  else sorts it out. *(Sean)*
- Retiring the four repos and Marketplace listings: they stay as they are until the author decides. *(Sean)*
- New features or new links between the parts: this project makes them one; stronger links come after.
- Publishing Agentic Works to the Marketplace (its own step, when ready).

### Anti-goals

- A part that fails to start, or a service that is down, taking the other parts with it.
- Renaming commands or views, which would break keybindings, other parts' calls and any installer's layout.
  *(Settings were renamed after all, on 2026-11-23, with a carry-over of the user's values: see* Renamed parts and
  settings *below.)*
- Losing any repo's history.

## Identity and distribution (2026-11-27)

The extension is **Agentic Works**. *(Sean, 2026-11-27)* The parts keep their names (Perch, chirp, jay, kestrel)
and their settings, commands and views; they are retired once Agentic Works is complete. *(Sean)*

| what | value |
|---|---|
| name in prose | Agentic Works |
| extension id | `agenticworks.agentic-works` (`name` `agentic-works`, `publisher` `agenticworks`) *(my call)* |
| settings, commands, walkthrough, context keys, stored state | prefix `agenticWorks.` (e.g. `agenticWorks.agents.enabled`, `agenticWorks.getStarted`) *(my call)* |
| environment variables | `AGENTIC_WORKS_*` (e.g. `AGENTIC_WORKS_COMPANY_FILE`) *(my call)* |
| config folder | `~/.config/agentic-works/`: `company.json`, `skills.json`, `tokens/`, `anthropic-key`, `gateway-key` *(my call)* |
| installer | `installer/agentic-works-install.sh` with `installer/agentic-works-install-helper` inlined; release asset `agentic-works-install.sh`; `.vsix` `agentic-works-<version>.vsix` *(my call)* |
| repo | `agenticworks-cloud/agentic-works`, transferred from Sean's own account so history, releases and redirects stay; local `/git/agentic-works` *(Sean)* |
| install | `curl -fsSL https://agenticworks.cloud/install | bash` *(Sean)*, served by the org Pages repo `agenticworks-cloud/agenticworks-cloud.github.io` with the custom domain `agenticworks.cloud` (registered at GoDaddy); each release copies its installer there as `install` |
| first version | 1.0.1 *(Sean, 2026-11-27)* |

**Nothing moves from an earlier install.** No settings, state, config folder or extension carry over: Sean is
the only user so far, and uninstalls and installs fresh. *(Sean)* The repo names no earlier name anywhere
(`test/noOldName.test.js`). *(Sean)*

Not in scope: Marketplace publishing; changes to the Perch, chirp, jay or kestrel repos. The repo transfer, each
release and each deploy of a company's installer wait for Sean's go-ahead.

## What the four look like (recon, 2026-11-23)

| | Perch | jay | chirp | kestrel |
|---|---|---|---|---|
| Source | ~17.7k lines | ~13.4k | ~5.2k | ~4.6k |
| npm dependencies | Claude Agent SDK, Codex SDK | none | none | none |
| Icon / panel | `perch` | `jay` | `chirp` | `kestrel` (panel) |
| Settings / commands | 33 / 33 | 11 / 10 | 3 / 9 | 2 / 2 |
| Entry | `activate(context)` | `activate(context, deps)` | same | same |
| Stored state | globalState, files | SecretStorage, `~/.jay` | SecretStorage, `~/.chirp` | globalState `kestrel.hidden` |

All four are plain JavaScript with no build step, target VS Code `^1.90`, and prefix every setting, command,
view and file with their own name, so **nothing collides**. They talk today through commands (kestrel →
`perch.openPrSession`, `perch.findPrSession`, `perch.notePrMerged`, `perch.insertText`; Perch → `jay.activeIssueFile`,
`jay.activePageFile`, `jay.projectKeys`, `jay.siteUrl`, `jay.openPage`, `jay.openTicket` and jay's page types) and
through files in `~/.chirp` and `~/.jay`.

## How it is made

### The repo

`/git/agentic-works`, pushed to `github.com/agenticworks-cloud/agentic-works` (public, like Perch). Each repo is imported once with
a temporary clone of its `main` (kestrel's `master`) rewritten with `git filter-repo --to-subdirectory-filter
parts/<name>` and merged with `--allow-unrelated-histories`, keeping full history, under `parts/<name>/`, so `git
log` and `git blame` work on the `parts/` paths (a first import that left each file with a one-commit log under its
new path was redone this way). Commit
SHAs inside Agentic Works differ from the originals'; messages, authors and dates are kept. The layout
is built so that **a future part is one more folder** under `parts/`, with nothing else edited by hand *(Sean)*:

```
agentic-works/
  package.json            GENERATED from the parts (checked in); never edited by hand
  src/                    Agentic Works itself: the part loader, the on/off switches, shared services between parts
  parts/
    agents/         part.json  package.json  src/  media/  test/  docs/   (imported as parts/perch, plus part.json)
    jira/           part.json  …                                        (parts/jay)
    pull-requests/  part.json  …                                        (parts/kestrel)
    teams/          part.json  …                                        (parts/chirp)
  scripts/build-manifest.js
  docs/notes/             Agentic Works' own notes (this is 101); each part's notes stay in parts/<name>/docs
  Makefile                manifest, test (Agentic Works + every part), install / package / publish for agenticworks.agentic-works
```

**`parts/<name>/part.json`** describes a part to Agentic Works:

```json
{ "id": "teams", "title": "Teams", "entry": "src/extension.js", "needs": [] }
```

`id` names its switch (`agenticWorks.<id>.enabled`) and the context key `agenticWorks.<id>.failed` Agentic Works sets when it fails to start; `title` is what settings and messages call it;
`entry` exports the part's `activate` (and `deactivate`); `needs` lists parts it cannot work without (none
today: every existing link already tolerates the other part being absent). The part keeps its own
`package.json` for its `contributes` block (and, for Perch, its npm dependencies), as today.

After the import, development happens in Agentic Works; nothing is synced back. *(Sean: the four are retired eventually.)*
**Before the import:** Perch's `feat/phase-green` and chirp's `attachment-note` land on their `main`. *(Sean)*
Perch's stale `fix/gateway-opus-thinking-effort` (2026-10-23) stays behind.

### One manifest, generated, ids unchanged

VS Code reads only a static root `package.json`, so `scripts/build-manifest.js` (`make manifest`) builds it from
the parts: it reads every `parts/*/part.json` and that part's `package.json`, and writes the root manifest with

- the union of the parts' `contributes` blocks, with **every id kept**: `perch.*`, `chirp.*`, `jay.*`,
  `kestrel.*` commands (the settings were renamed later: *Renamed parts and settings*), the `perch`, `chirp` and `jay` activity-bar containers and the `kestrel`
  panel container, the webview types (`perch.session`, `chirp.conversation`, `jay.ticket`, `jay.page`). So the
  user's settings keep working and an installer's activity-bar layout (which hides and orders containers by id) does not
  change, plus Agentic Works' own `agenticWorks.openSettings` from `agentic-works.contributes.json`;
- `when: config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed` added to each part's views, menu entries (the Command
  Palette's included) and keybindings, combined with any `when` the part already has (view containers take no
  `when`: VS Code hides one whose views are all hidden);
- one `agenticWorks.<id>.enabled` setting per part, `true` by default, titled from `part.json`, collected in a first settings section titled Agentic Works (switches in part order, so they list before everything else), followed by one settings section per part titled from `part.json`, holding that part's own settings;
- the union of activation events and of npm dependencies (Perch's Claude Agent SDK and Codex SDK), which move
  into Agentic Works' `package.json` and `.vsix`; Perch's code finds them through Node's normal lookup from `parts/agents/`;
- Perch's `extensionPack` (perch-audio, Claude Code, ChatGPT). perch-audio stays a separate companion, since it
  must run on the user's own machine when VS Code is attached to a remote. *(my call)*

It **fails** on any id two parts both contribute, on a part without `part.json`, and on a `needs` that names no
part. A test checks that the checked-in manifest equals a fresh build, so a part's change without `make
manifest` fails the tests rather than shipping a stale manifest. Agentic Works' own identity (name, version,
publisher, icon, `extensionKind: ["workspace"]` so it runs beside the code over Remote-SSH, categories AI and Chat)
lives in a small `agentic-works.json` the script starts from. *(my call; extensionKind and categories: build)*

### Parts, and switching them

One setting per part, all `true` by default: today `agenticWorks.agents.enabled`, `agenticWorks.jira.enabled`,
`agenticWorks.pullRequests.enabled`, `agenticWorks.teams.enabled` *(ids: my call; `agents`: Sean)*. Agentic Works' loader finds the parts by reading the
same `part.json` files at runtime, so it has no list of parts to edit either.

- Agentic Works' `activate` starts each enabled part by calling that part's own `activate` with a **context of its own**:
  the real `ExtensionContext`'s fields, but its own `subscriptions` array. Stopping a part disposes that array
  and calls the part's `deactivate` if it has one.
- A setting change starts or stops that part at once.
- Each part's views, menu entries and keybindings get `when: config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed`,
  so a part that is off shows no icon, no panel tab and no commands in the palette or menus. The setting half is
  there from the window's first frame, so a part that is on shows its icon at once and a restored sidebar stays;
  Agentic Works sets only `agenticWorks.<id>.failed`. A part that is on but still starting shows its icon a moment before its
  views work, as a standalone extension does.
- **Isolation:** each part's `activate` runs in its own try/catch; a part that throws is reported once (a
  notification with "Show log", and Agentic Works' output channel) and left off for this window; the others run.
- A part's own background work (chirp's and kestrel's pollers, jay's mirror, Perch's timers) must stop with the
  part. Where a part keeps a timer outside its subscriptions today (Perch's `ticketTimer`, `firstStartTimer`,
  cleared only by its own `dispose`), Agentic Works' tests check that stopping the part leaves no timer running.
- **Parts start side by side** (`Promise.allSettled`), and Agentic Works' `activate` does not wait for them, so one part
  that hangs holds up neither the others nor Agentic Works. A start or stop that fails is logged and that part's later
  switches still run.
- **Retry:** switching a part off and on again retries a part that failed to start. From a failed start until
  the next good one, `agenticWorks.<id>.failed` is true (no icon or commands), whatever the setting says. *(my call)*
- **Switching a part off with tabs open** works like closing the window for that part *(my call)*: its editor
  tabs close, its agents stop, and its own saved tab list is kept, so switching it on again restores them as a
  window reload does. Before stopping a part Agentic Works calls its `confirmStop()` if it exports one; `false` puts the
  setting back on, at the scope it was changed in. Perch's asks while a turn runs ("Stop the running turn and
  close Perch's tabs?"). chirp and jay kept no tab list of their own before Agentic Works, so both got one in the build:
  the open conversations (with their titles), tickets and pages, in `workspaceState`; their `confirmStop()` only
  marks the stop as a switch-off, so their tabs close and stay listed. On start they reopen, after a 4-second wait
  for VS Code's own restore, any listed tab VS Code did not bring back; a listed tab that was never shown and that
  the user closes is forgotten.
- **A part that is off at startup:** Agentic Works still registers that part's webview serializers, so tabs VS Code
  restores for it are not lost: they are closed quietly and the part's saved tab list kept, so switching the
  part on brings them back. *(my call)* Agentic Works also tracks every serializer a part registers itself, by webview
  type, and removes it when the part stops or fails, so a part that threw after registering one (jay registers
  its outside its subscriptions) can be retried without "already registered".
- **Commands of a part that is off** are not registered (the part registers them in its `activate`). A call to
  one from another part, a keybinding or a script fails as a missing command does today when the other
  extension is not installed; existing callers already handle that.
- **Faults while running** are no different from today: the four standalone extensions already share one
  extension host process, so a part that hangs or spins already affects the others. Isolation in this design
  is about start-up and stopping.

### First start

On its very first activation Agentic Works opens, once: the PRs tab (`workbench.view.extension.kestrel`, kestrel's panel
container), so the bottom panel, closed on a fresh profile, shows it; the walkthrough (below); and last the side bar
on Perch's view (`workbench.view.extension.perch`, while Agents is on), since a fresh window can start with the side
bar closed and, with the activity bar on top, the part icons are then hidden with it *(Sean, after the first
installer run, 2026-11-24)*. Opened first, the Perch view gave way to Explorer in that run, so it goes last. It runs after the parts have started, is not
awaited by `activate`, and has no setting. Whatever happens (PRs off or failed, the command failing, which is
logged to the Agentic Works output channel) `agenticWorks.firstStart.done` is then recorded in the base context's `globalState`,
so it never happens again. The Agents part's own `agents.firstStart.openClaudeTab` (was `perch.…`) stays separate, for installers. It opens the one tab of the agent that can answer *(Sean, 2026-11-24)*: a Claude tab on the gateway when the gateway file is usable (a base URL and a token), else a Claude tab when Claude is signed in (a login or an API key), else a Codex tab when Codex is (its `auth.json`, or an API key), else a Claude tab, which offers the sign-in; placed as before, beside the walkthrough, 70/30. The setting keeps its name (Agents' note 203).

After the PRs tab, the same first start opens Agentic Works' **Get started** page *(0.5.0; it replaced opening the
walkthrough)*, a webview editor tab (`agenticWorks.getStarted`) in `src/getStarted.js`; a failure is logged like the PRs tab's.
**Agentic Works: Get Started** opens it again. Each step's controls are in the page, and no step opens another panel. A step shows
while its part is on and not failed; the first not-done step is open, the others closed with their tick, and a step once
done stays done (globalState `agenticWorks.getStarted.done`). The order and each step's signal:

| Step | Shown | Done when |
|---|---|---|
| Sign in to GitHub | with a company file first, else fifth; Pull Requests on | `kestrel.signedIn` |
| Connect Claude (the company's `steps.gateway` name with a gateway) | Agents on | `perch.gatewayReady` or `perch.claudeConnected`, or Not Now |
| Talk to Claude or Codex (`steps.talk`) | Agents on | `perch.messageSent` |
| Connect your tools (`steps.tools`) | company file lists `mcpServers` | `agenticWorks.toolsConnected`, or Not Now |
| Sign in to Teams | Teams on | `chirp.signedIn` |
| Connect Jira and Confluence | Jira on | `jay.signedIn` |
| Search your code (optional) | Agents on | the codebase search choice, or Not Now |
| Choose your parts | always | a switch, Done or All settings |

With a company file the order is GitHub, Claude, Talk, tools, Teams, Jira, code, parts; without one it is Claude, Talk,
Teams, Jira, GitHub, code, parts. VS Code's walkthrough is kept as the fallback on the Welcome page. It is Agentic Works' own (`contributes.walkthroughs` in agentic-works.contributes.json, the one contribution point only
Agentic Works may use), so it also sits on VS Code's Welcome page, and **Agentic Works: Get Started** opens it again. Its steps, each
shown only while its part is switched on and started (`when: config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed`; Connect
your tools only with a company file that lists MCP servers, `when: agenticWorks.companyTools`), have a button and a short
page (media/walkthrough/*.md). Their text is static: whatever depends on the company file is in a panel, not a step.
In order (the walkthrough's steps, which the page above replaces at first start):

| Step | Button | Done when |
|---|---|---|
| Sign in to GitHub, first (only with `agenticWorks.company`; step `githubFirst`) *(0.4.3)* | Agentic Works: Sign In to GitHub | as the later Sign in to GitHub step, which a company file hides (`!agenticWorks.company`): a server's `install` downloads through this sign-in |
| Connect Claude | Connect Claude (Agents: Connect Claude…, a panel of the ways Claude can run: the company's gateway only, else an LLM gateway, a Claude subscription, an Anthropic API key or AWS Bedrock; no Codex only since 0.4.3), or Not Now (`agenticWorks.connectClaudeNotNow`, hidden from the palette) | Claude is connected (`perch.claudeConnected`), or Not Now runs. It replaced 0.3's Use an LLM gateway (optional) step and its `agenticWorks.gatewayNotNow` *(0.4)* |
| Talk to Claude or Codex | New Claude Tab, New Codex Tab (opened beside the walkthrough, 70/30) | a message is sent from any tab (`perch.messageSent`) *(Sean, 2026-11-24: Agentic Works' installer no longer opens a tab on first start; the user opens the one they want here; either agent works, and the page says how each signs in)* |
| Connect your tools (only with `agenticWorks.companyTools`) | Agentic Works: Connect Your Tools (a panel, `agenticWorks.tools`, one row per MCP server in the company file, each signed in its own way and checked, then registered with Claude Code at user scope; with no servers the command says "Your company file lists no tools."), or Not Now (`agenticWorks.toolsNotNow`, hidden) | every row is connected (`agenticWorks.toolsConnected`, which Agentic Works sets after each change of a row: its check passed and Claude Code was given it), or Not Now runs *(0.4)* |
| Search your code (optional) | Agentic Works: Turn On Codebase Search, or Not Now | either runs; on goes through Agents: Toggle Codebase Search (which checks for a Python) and never turns it off; the installer leaves it off *(Sean, 2026-11-24)* |
| Sign in to Teams | Sign In to Teams (`agenticWorks.teamsSignIn`, hidden): with a company file and a tools row whose `doneWhen.file` is the expanded `teams.signIn.tokenFile`, the Connect Your Tools panel opens and runs that row's sign-in (unless it is connected already); else Teams: Sign In (`chirp.signIn`) | Teams is signed in (`chirp.signedIn`): chirp watches its token file, so a tools row's sign-in ticks it by itself |
| Connect Jira and Confluence | Connect Jira (`agenticWorks.jiraSignIn`, hidden: the matching tools row for `jira.signIn.tokenFile` as Teams does, else Jira: Sign In, `jay.signIn`, which opens the Jira view, whose sign-in form asks for the site URL, email and API token, with a Create one link to Atlassian's API tokens page) | Jira is signed in (`jay.signedIn`) *(Sean, 2026-11-24: no input box at the top)* |
| Sign in to GitHub (without a company file) | Agentic Works: Sign In to GitHub | gh has a login (`kestrel.signedIn`). Since 0.5.18 no terminal: the button runs `gh auth login --hostname github.com --git-protocol https --web` with no terminal and no input (`src/githubSignIn.js`), shows gh's one-time code on the step with Copy code & open and Cancel (from the Command Palette or Connect Your Tools, in a notification), then runs `gh auth setup-git`; once it ends Agentic Works runs `kestrel.refresh` (a failure, the PRs part being off, is ignored), so the PRs tab and the step pick up the login at once, not at kestrel's 30 s retry |
| Choose your parts | Agentic Works: Settings | that command runs |

"Done" follows VS Code's own completion events. The Choose your parts step, and Search your code's two buttons, are
ticked when their command runs (`onCommand:`); the agents step when a message is sent, Connect Claude when Claude is
connected, Connect your tools when every tool is (`onContext:`), or their Not Now. The three sign-in steps are ticked only once that part is actually signed in (`onContext:`): each
part sets its own context key, in its own namespace so it still works as an extension of its own, true when signed
in and false when signed out or stopped, and sends it only when it changes. chirp sets `chirp.signedIn` when a login
works and clears it when signed out; jay sets `jay.signedIn` while it runs with a sign-in; kestrel sets
`kestrel.signedIn` when gh lists a login and clears it when gh has none. *(Sean's first-time-user test, 2026-11-24:
with `onCommand:` the Teams step was ticked although the Microsoft sign-in had been abandoned.)* The pages say what
each sign-in does, for a first-time user. The step for Choose your parts has no `when`.

### Links between parts, for now

The existing links keep working unchanged, because the commands and files keep their names. Where a part calls
another's command and that part is off, the call already fails softly today (the other extension may not be
installed); that behaviour is kept. Turning those calls into direct in-process calls is the first follow-up,
not part of this project: **shared services** in Agentic Works' `src/` ("the ticket or page in front", "open or find a
PR session", "insert text into an agent's message box"), which a part provides and others use through Agentic Works
rather than by another part's command names. That is where the stronger links grow. *(Sean: stronger links
later; the place for them: my call)*

### Settings, from the explorer

The Perch view is an explorer (Sessions, Skills, MCP, Agents, Commands). Agentic Works adds a way to its settings
there *(Sean)*:

- a **gear** in the view's title bar, and a **Settings** row at the end of the explorer's sections;
- both run `agenticWorks.openSettings`, which opens VS Code's Settings filtered to Agentic Works (`@ext:agenticworks.agentic-works`): the
  parts' on/off switches first, then every part's own settings (`agents.*`, `jira.*`, `pullRequests.*`, `teams.*`).
  *(the filter and placement: my call)*

The gear and the row belong to Agentic Works, not to the Perch part, so they stay even if Perch's tabs are the only
part switched on; if the Perch part is off, the same command is in the Command Palette as **Agentic Works: Settings**.

### Installers that set up the four today

An installer that installs the four standalone extensions today must switch to Agentic Works. Installing Agentic Works beside them
would make Agentic Works' parts fail to start (the same command ids registered twice). So such an installer switches from
the four to `agenticworks.agentic-works`, and uninstalls the four, when Agentic Works' first GitHub release exists — not before (Agentic Works
ships through GitHub releases for now; note [102](102-agentic-works-installer.md)). *(my call: release order)*

### State that does not carry over

VS Code keeps an extension's SecretStorage and globalState per extension id, so Agentic Works starts without the
standalone extensions' stored state: **the user signs in to Teams and Jira once more**, and kestrel's hidden-PR
list, Perch's remembered tab state and Gannet's Recent list start empty. Files in `~/.chirp`, `~/.jay` and the agents' own session
records are shared and carry over. No migration of that state. (Settings are shared by every extension, so the
standalone ones' `perch.*`, `chirp.*`, `jay.*`, `kestrel.*` values are there for Agentic Works; since the rename each part
copies them to its new keys once: *Renamed parts and settings*.) *(my call: one sign-in, for one user, is cheaper than
migration code.)*

### Keybindings

A part's keybindings carry the same `when` as its views and commands, so a chord stays unbound while its part is
off. *(build)*

### Tests and packaging

`make test` runs each part's existing suite from its folder (Perch's `make test-offline` and `make test`,
the others' `make test`), plus Agentic Works' own tests: the manifest (a fresh build equals the checked-in one; no
duplicate ids; every view and menu of a part carries its `when`), starting and stopping parts, and isolation.
Adding a part: its folder with `part.json` under `parts/`, then `make manifest` and `make test`. `make package` builds one
`.vsix`; `make install` symlinks Agentic Works into the extension folders as `agenticworks.agentic-works-<version>`, the pattern
Perch uses. Agentic Works starts at version 0.1.0. `make deps` runs `npm ci` against the checked-in root lockfile, then in
each part. The package test (`make test-package`, which packages first) is outside `make test`, which must not need
a built artifact.

vsce reads only the root `.vscodeignore`, so Perch's exclusions moved there: the agents' platform programs (the
Claude Agent SDK's and Codex's per-platform packages, hundreds of megabytes; Perch runs the ones inside the
vendors' own extensions), source maps, Markdown, lockfiles, tests, docs, `__pycache__`, Perch's audio companion,
and the files only the manifest build reads (`agentic-works.json`, `agentic-works.contributes.json`, `.gitignore`). Excluding
`node_modules/**/*.md` also dropped licence files (the Claude Agent SDK's licence is its README), so scoped `!`
lines bring every dependency's `LICENSE*`/`LICENCE*` back without re-including the agents' programs. The `.vsix`
went from 495 MB to 10 MB; the package test checks the exclusions, the licence files and a size under 20 MB.
The root `LICENSE` is MIT (Sean Ahn, 2026), as each part's is.

### Renamed parts and settings (2026-11-23)

Built as 0.1.0, the parts kept their standalone names. Then *(Sean, 2026-11-23)*:

| folder (was) | part id | settings | Command Palette titles |
|---|---|---|---|
| `parts/agents` (`parts/perch`) | `agents` (was `perch`; switch `agenticWorks.agents.enabled`) | `perch.*` → `agents.*` | "Perch: …" → "Agents: …" |
| `parts/teams` (`parts/chirp`) | `teams` | `chirp.*` → `teams.*` | "chirp: …" → "Teams: …" |
| `parts/jira` (`parts/jay`) | `jira` | `jay.*` → `jira.*` | "jay: …" → "Jira: …" |
| `parts/pull-requests` (`parts/kestrel`) | `pullRequests` | `kestrel.*` → `pullRequests.*` | "kestrel: …" → "Pull Requests: …" |
| `parts/repos` (added 1.1.0, from Gannet) | `repos` | `gannet.*` → `repos.*` | "Gannet: …" → "Repos: …" |

The folders moved with `git mv`, so `git log --follow` and `git blame` reach back through the import. Part titles
stay, but for Agents: "Agents (Claude Code and Codex)". Folder order is now agents, jira, pull-requests, teams, so
the switches and settings sections list in that order. **Unchanged:** command ids, view and container ids, webview
types, context keys, globalState and secret keys, `~/.chirp` and `~/.jay`: users never see them, and the links
between the parts and the installers' layout depend on them.

**Carry-over.** Each part, at activation, copies the user's values from the old keys to the new: for each of its
settings and each scope (user, workspace, every workspace folder), if the new key has no value at that scope and
the old key has one, the old value is written to the new key at that scope; the old key is left. Then the part
records `<new prefix>.settingsCarriedOver` in globalState, so it runs once; a write that fails is logged in the
part's output channel and skipped. It is not awaited: a value carried over reaches the part through its
configuration-change handlers, or at its next start. The code is `src/settingsCarryOver.js`, the same file in each
part (a part does not require Agentic Works' `src/`, so it still runs on its own); Agentic Works' tests check the four copies
match and that each part calls it with its own prefixes. *(the copy per part: my call)*

Not carried over: language-specific values (`"[python]": { "perch.…" }`), and a workspace first opened after the
part's first start (the record is per user, not per workspace).

## Flows

Activation, and switching a part off:

```
 VS Code              Agentic Works activate            part (e.g. chirp)            settings
    |                       |                          |                         |
    |-- activate ---------->|                          |                         |
    |                       |-- register all parts' webview serializers          |
    |                       |-- read agenticWorks.*.enabled ------------------------>   |
    |                       |-- setContext agenticWorks.<part>.failed = false           |
    |                       |   [part off: its restored tabs closed quietly, its saved list kept]
    |                       |-- chirp.activate(own context) ->|                  |
    |                       |   [throws: log, notify once, leave off, setContext agenticWorks.teams.failed = true; others go on]
    |                       |<-- ok ----------------------|                      |
    |   ... later, the user turns Teams off ...           |                      |
    |                       |<-- onDidChangeConfiguration ---------------------- |
    |                       |   [Perch with a turn running: ask; cancel → setting back on]
    |                       |-- close its tabs; dispose its subscriptions (commands, pollers), deactivate ->|
    |                       |   [dispose throws: log it, still mark the part off]                         |
    |                       |   [no context key: the setting itself hides its views]
    |<-- icon, views, menus hidden (when clauses) -----|  |                      |
    |   ... the user turns Teams on again ...             |                      |
    |                       |-- chirp.activate(new own context) ->| [throws: as at start]
    |                       |-- [it had failed: setContext agenticWorks.teams.failed = false]; its saved tabs come back
```

The import:

```
 /git/perch, chirp, jay, kestrel            /git/agentic-works                        github agenticworks-cloud/agentic-works
    | [phase-green, attachment-note landed on main]   |                              |
    |-- clone; filter-repo → parts/perch; merge ----->|                              |
    |-- … parts/chirp, parts/jay, parts/kestrel ----->|                              |
    |                                                 |-- part.json ×4; Agentic Works src; make manifest (+ npm deps)
    |                                                 |-- npm install; make test (all parts, local)
    |                                                 |   [a test fails: fix in Agentic Works before the first push]
    |                                                 |-- push ----------------------------->|
```

## Settled while planning (2026-11-23)

- Part ids: `perch`, `teams` (chirp), `jira` (jay), `pullRequests` (kestrel); parts are ordered by folder name everywhere.
  (Perch's id became `agents` on 2026-11-23: *Renamed parts and settings*.)
  kestrel's id was `prs` until it became `pullRequests`, so its Settings switch reads "Pull Requests" not "Prs".
- A part's context is the real one with its own `subscriptions` and its folder as `extensionUri`, so each
  part's media and webview resource roots resolve under `parts/<name>/`; `globalState`, `workspaceState` and
  `secrets` are shared (every part already prefixes its keys).
- A part may export `confirmStop()`; Agentic Works calls it before stopping the part, and a `false` puts the switch
  back on. Perch implements it (the modal question while a turn runs).
- For a part that is off, Agentic Works registers a serializer for each of its webview types (from its
  `onWebviewPanel:` activation events) that closes restored panels, and removes it before starting the part.
  Where stopping a part today clears its saved tab list (Perch's `dispose` closing the window), a stop keeps it.
- A part's views, menus, palette entries and keybindings are gated on its setting and `agenticWorks.<id>.failed`
  (`config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed`), not on a key Agentic Works would set when it starts the part:
  settings context keys exist from the first frame, so icons do not arrive late and restored sidebars are
  not lost. Agentic Works clears every `agenticWorks.<id>.failed` as it starts and sets it for a part that fails; switching a
  part off or on, and closing the window, set no key. *(final review, Ruling 10)*
- Agentic Works' own contributions (the `agenticWorks.openSettings` command and its gear on the Perch view's title) live in
  `agentic-works.contributes.json`, merged by the manifest build. The **Settings** row is in the Perch part's page and
  runs the command; in a standalone Perch the row does nothing visible.
- `make deps / test / test-live / manifest / install / package`; the `.vsix` carries the root `node_modules`
  only; perch-audio is still built and published from `parts/agents/audio` as its own package.

Built: the 0.1 branch; the plan's last commit: 2fc496e. The plan
(in `docs/superpowers/plans/` at 2fc496e) is deleted; this note is the record.

## Follow-ups (after this project)

- **An Agentic Works installer** *(Sean, 2026-11-23)*. Built: note [102](102-agentic-works-installer.md). One command for people anywhere that installs VS Code first (the
  OS's package manager or the official download), then the Agentic Works extension, so someone who has never set up an
  editor gets Agentic Works in one step. It turns VS Code's built-in Copilot off (`"chat.disableAIFeatures": true`),
  since Agentic Works' Claude and Codex tabs take its place, skips the Welcome page, and keeps the secondary sidebar
  closed (`"workbench.secondarySideBar.defaultVisibility": "hidden"`), where Claude Code's and ChatGPT's own chat
  views would otherwise open: those two extensions stay installed (Perch runs their `claude` and `codex`), but
  Perch's tabs replace their views. It also sets the activity bar: on top
  (`"workbench.activityBar.location": "top"`), showing Explorer, Search, Extensions, Perch, Teams and Jira &
  Confluence, with Source Control, Run and Debug, Testing and the Claude Code and Codex icons hidden *(Sean,
  2026-11-23)*. Which icons show is not a setting: it is VS Code's UI state (`workbench.activity.pinnedViewlets2`
  in `User/globalStorage/state.vscdb`), which no extension can change for another, so the installer writes it
  before VS Code first starts, hidden rather than removed. The panel's Debug Console tab is hidden the same way, in
  the same write *(Sean, 2026-11-29)*. Public, so nothing company-specific; a company's installer stays a separate
  layer on top.

  Those icons sit far apart since VS Code 1.148, which is VS Code's look, not Agentic Works' *(Sean, 2026-11-29: "the
  icons in activity bar, why are they so spaced between them?")*. Its Modern UI (`workbench.experimental.modernUI`,
  on by default, and turned on in both of Sean's VS Codes by VS Code's experiment service) draws an activity bar on
  top as tabs joined to the side bar, its default "connected" tab style: each icon a tab 36 px wide
  (`--vscode-spacing-size360`) with 10 px either side of the icon, a divider between tabs, the chosen one raised. The
  classic top bar gave each 26 px and no dividers. Measured at a 1.25 display scale: about 54 screen pixels from one
  icon to the next, some 43 px before scaling. Left as it is *(Sean: "leave it there, just document")*: the installer
  sets neither of the two settings that tighten it, `"workbench.experimental.modernUIEditorTabStyle": "pill"` (28 px
  each and no dividers, by VS Code's CSS; editor tabs become rounded pills too) or `"workbench.experimental.modernUI":
  false` (the classic look throughout; an experimental setting, which a later VS Code may drop).

- **Stronger links** through shared services in `src/` (see *Links between parts, for now*).
- **Teams: a company's own Microsoft app — Built (0.3.0)** *(Sean, 2026-11-24; design below, then what was built)*. Both of chirp's sign-ins, the
  editor's and the sign-in code, use chirp's own app (`5d0faf94…`, "chirp, unverified"; the editor sign-in passes it
  in VS Code's `VSCODE_CLIENT_ID` scope, so it is not VS Code's app). A company that lets only admins approve apps,
  as Sean's company does, stops a first-time user at Microsoft's "Need admin approval" (Sean's first-time run,
  2026-11-24). Its people got in through the company's own approved app, by way of `ms365-mcp`'s token file (noted in
  that company's installer, kept outside this repo). Agentic Works
  cannot find a company's approved app itself (Microsoft has no lookup for it), so it makes the choice visible to
  the user who hits the wall and easy to set for the person who sets machines up:
  - **Settings** `teams.signIn.clientId` and `teams.signIn.tenant`, defaults chirp's app and `organizations`. With
    a company app set, `auto` prefers the sign-in code, which needs only the app's "allow public client flows";
    the editor sign-in also needs the app to accept VS Code's redirect, and is used when `editor` is chosen.
  - **The wall, explained.** When a sign-in fails because the app is not approved (Microsoft's consent error,
    `AADSTS65001` / `AADSTS90094`; to confirm on both paths which error reaches chirp), the Teams view says so
    and offers: *copy the approval link for IT* (Microsoft's admin-consent URL for the app in use,
    `https://login.microsoftonline.com/organizations/adminconsent?client_id=<id>`), *Use our company's app…*,
    and a line on Microsoft's own "Request approval" button, shown where a company has turned that on.
  - **Teams: Use a Company Microsoft App…** (palette, the message above, the walkthrough's Teams page): asks for
    the Application (client) ID and the Directory (tenant) ID, checks they are GUIDs, writes both settings at the
    user level, and signs in again.
  - **Installer:** `--teams-app <clientId>:<tenantId>` writes the two settings (only when absent, like the rest),
    so a company's own installer (kept outside this repo) passes its IDs in one flag. Company IDs
    never go into Agentic Works' public repo or installer.
  - Until it is built, the walkthrough's Teams page says that the app to approve is chirp, and what "Need admin
    approval" means.
  - **Built (0.3.0).** The two settings (GUID checks; the tenant may also be a domain such as
    `contoso.onmicrosoft.com`, or `organizations`; an invalid value is ignored with a note above the Teams lists),
    threaded into the editor sign-in (`VSCODE_CLIENT_ID:` / `VSCODE_TENANT:`), the sign-in code (the authority URL
    and `client_id`, refresh included) and **Copy admin link** (`https://login.microsoftonline.com/<tenant>/adminconsent?client_id=<app in use>`).
    A change to either restarts sign-in, like `teams.signIn.method`. Sign-in-code tokens now record their
    `client_id` (older ones are read from the token's `appid`) and are ignored, not deleted, under another app.
    **Teams: Use a Company Microsoft App…** asks for both IDs (checked as typed), writes both at the user level and
    signs in once. The installer's `--teams-app <clientId>:<tenant>` (note 102). The walkthrough's Teams page names
    the command. Differs from the design:
    - **The wall is not detected; it is explained after the fact.** Neither path reliably hands chirp Microsoft's
      consent error, so after any sign-in that ends cancelled, declined, expired, or with `AADSTS65001` /
      `AADSTS90094` (a new failure kind, `consent`, if they ever surface), the signed-out Teams view says *If
      Microsoft said Need admin approval, your company has to approve the app first:* with **Copy admin link** and
      **Use a company app…**. Not shown before a first attempt; gone once a sign-in starts. No line on Microsoft's
      own **Request approval** button there (the walkthrough page keeps it), to keep the view short.
    - With a company app, `auto` tries the sign-in code first and, if the app does not allow public client flows
      (`AADSTS7000218`), moves on to the editor sign-in with a note; the design had the code only.
    - `--teams-app` writes the pair only when **neither** key is set, so an app never meets another's tenant.
    - The walkthrough page names the command in its text, without a command link.
  - **What reaches chirp, verified and not.** Only by the offline tests: nothing here was run against a tenant
    that requires admin approval, or with a real company app. Not verified: (1) the editor path: whether VS Code's
    Microsoft provider ever rejects `getSession` with the consent error, rather than leaving the browser on "Need
    admin approval" until the user clicks Cancel (then chirp sees "Cancelled", mapped to cancelled); (2) the
    sign-in-code path: whether the token poll, after the user meets "Need admin approval" at devicelogin, answers
    `AADSTS65001`, `authorization_declined` / `access_denied`, or nothing until `expired_token` (all three end in
    the hint); (3) whether `VSCODE_TENANT:` takes a domain as well as a tenant ID (Microsoft's authority does).
  - **A form in the Teams view, not input boxes** *(Sean, 2026-11-24: no input box at the top)*. **Teams: Use a
    Company Microsoft App…** no longer opens VS Code's two input boxes at the top of the window: it reveals the Teams
    view and opens, prefilled from the two settings and focused, a **Use your company's app** section of the
    signed-out page (collapsed otherwise; the hint's **Use a company app…** opens it too). Fields: Application
    (client) ID; Directory (tenant) ID or domain; "Your IT team provides both."; **Save and sign in** (Enter too) and
    **Cancel**. The extension checks both with `clientIdProblem` / `tenantProblem` on submit (the page does not
    repeat the regexes) and sends what is wrong back by field, or a settings-write error under the fields; nothing is
    written unless both are right. Then both settings are written at the user level and Teams signs in once, the
    command's old code shared as `setCompanyApp`. With a company app set, the signed-out page says *Signing in with
    your company's app (0123abcd…) · Change*. **Signed in**, the command shows "Sign out first to change the app
    Teams signs in with." rather than a form under the account line (the form lives only in the signed-out page);
    while a sign-in is waiting, the command cancels it and opens the form.
- **Agents: a company's gateway, ready but for the key (Built, 0.4.0; superseded in shape by the company file below)** *(Sean, 2026-11-24)*. A company LLM
  gateway usually needs a personal key that each person makes on a web page of the company's. Today a company
  installer has to ask for it in the terminal before VS Code ever opens. Instead the installer prepares everything
  but the key, and the walkthrough is where the person gets the key and pastes it. Agentic Works stays generic: what a
  company's gateway is (its name, addresses, key page, environment) comes from a file its installer writes, never
  from Agentic Works' repo.
  - **The preset.** `preset.json`, beside the gateway file (`agents.claude.gatewayEnv`'s directory, by default
    `~/.config/gateway-claude/`), written by a company's installer:
    `{ "name": "Example Gateway", "baseUrls": ["https://ai.example.com/llm-api", "https://public.example.com/llm-api"],
    "keyPage": "https://ai.example.com/api-access", "requiredModel": "…" (optional), "env": { "ANTHROPIC_MODEL": "…",
    … } (optional), "keyFiles": ["~/.config/example-gateway/token"] (optional) }`. Read when present, ignored with a
    note in the form when it doesn't parse. `baseUrls` in order of preference: the first that answers wins (an office
    network or VPN address first, a public one after). `keyFiles`: other places the key is saved, for the company's
    own tools (a terminal launcher, Claude Code's `apiKeyHelper`).
  - **The key check.** `GET <baseUrl>/v1/models` with the key as both `Authorization: Bearer` and `x-api-key` (it
    authenticates the key and lists its models without calling one), each base URL in order until one answers at all.
    Verdicts: *works*; *works, but its scope lacks `requiredModel`*; *rejected* (401/403); *can't reach the gateway*
    (none answered: say "on the VPN?" when the preset has more than one address); *unexpected answer*. Only a key that
    works is saved. The same check serves the form without a preset, against the Base URL typed in.
  - **The form with a preset.** **Agents: Set Up a Gateway…** shows the preset's name, no Base URL field (the
    address that answered is shown once checked), a **Get a key** button that opens `keyPage` in the browser, a Key
    field (hidden as typed) and **Check and save**. On *works*: the gateway file gets `ANTHROPIC_BASE_URL` (the address
    that answered), `ANTHROPIC_AUTH_TOKEN` and the preset's `env`, mode 0600 as today; each `keyFiles` entry gets the
    key alone, mode 0600 in a 0700 directory; `perch.gatewayReady` turns true, and the form offers **New Claude Tab**
    on the gateway. A key already saved shows as set, with *Replace*; it is never sent to the form.
  - **The walkthrough with a preset.** Context key `perch.gatewayPreset` (the preset read and valid). Two gateway
    steps, one shown at a time: with a preset, **Connect to the company gateway** comes first, before *Talk to
    Claude or Codex* (button **Set Up the Gateway**, ticked on `perch.gatewayReady`; the page says the address is
    already known and only the key is needed; the step title can't carry the preset's name, as walkthrough text is
    static); without one, the optional *Use an LLM gateway* stays where it is. With a working gateway, the first
    step's **New Claude Tab** opens on the gateway (Perch's choice of backend; the first-start order already prefers a
    usable gateway).
  - **What a company installer then does** (one company's is noted in its own repo, outside this one): writes the preset; points the terminal's
    `claude` at the gateway with Claude Code's `apiKeyHelper` reading the key file (so it works as soon as the
    walkthrough saves the key; to confirm against the real gateway); no longer asks for the key in the terminal,
    keeping an optional flag for scripted installs.
  - **Open:** whether `apiKeyHelper` with a key that doesn't exist yet fails gently in a terminal `claude` started
    before the walkthrough; whether a VPN-off machine should prefer the public address silently or say so.

- **A company file, Connect Claude, and Connect your tools (Built, 0.4.0; supersedes the preset above)**
  *(Sean, 2026-11-24, designing a company installer on Agentic Works: "the walkthrough walks through everything except
  what's already determined" for the company; subscription, API, Bedrock and Codex must work as well as the
  company's gateway; the company's MCP servers get a walkthrough step; one sign-in serves an MCP server and the
  matching part)*. Company details stay out of this repo; they come from one file the company's installer writes.
  - **The company file**, `~/.config/agentic-works/company.json`: `name`; `gateway` (the preset above: `name`, `baseUrls`,
    `keyPage`, `requiredModel`, `env`, `keyFiles`, plus `terminal`: write terminal `claude`'s settings by default, and
    `routerPrefixes`: model-id prefixes the gateway menu groups as Routers, default none);
    `mcpServers`: a list of `{ id, name, about, register, connect }`, where `register` is what Claude Code is
    given (`http` with a URL and headers, `${token}` standing for the token; or `stdio` with a command and env) and
    `connect` is how it gets signed in: `tokenPage` (a page to open, the token pasted, a check request), `command`
    (a sign-in command run in a terminal, done when a file appears), `mcpTool` (the server's own sign-in tool: Agentic Works
    starts the server over stdio, calls the tool, shows what it returns, such as a device code, then calls it again
    with the `complete` arguments; for servers whose sign-in is a tool, with no command of its own), or `none`; and
    an optional `check` (a request, an MCP tool call that needs the sign-in, or a status command): a row is
    connected only once its check passes, not because a file exists. Read at start; context key
    `agenticWorks.company` when valid; a note in the Agentic Works output channel when it doesn't parse.
  - **Connect Claude** replaces *Use an LLM gateway (optional)* and comes first. One step, a small panel with the
    ways Claude can run: the company's gateway when the file has one (recommended: the preset form above, **Get a
    key**, **Check and save**; the address re-checked each time a Claude tab starts on the gateway, so a laptop
    moving on and off a VPN keeps working), a generic LLM gateway otherwise (today's form), **Claude subscription** (Agents: Log
    in to Claude), **Anthropic API key** (pasted, checked with `GET /v1/models`, kept in a file of the user's, mode
    600), **AWS Bedrock** (a profile or SSO already on the machine, and a region; checked with a model list), or
    **Codex only**. Ticked when one is set up, or **Not Now**. New Claude Tab then opens with that connection.
    **Terminal `claude`**, when asked ("use for `claude` in the terminal too", on by default when the company file's
    `gateway.terminal` is true, off otherwise): the choice is written to `~/.claude/settings.json` (gateway:
    `env.ANTHROPIC_BASE_URL` the address that answered, model env and `apiKeyHelper` reading the key file; API key:
    `apiKeyHelper`; Bedrock: `CLAUDE_CODE_USE_BEDROCK=1`, region; subscription: nothing). A value the user already
    has there is shown and replaced only when they agree. The gateway's address then follows the company address that
    answers: each time a Claude tab's start finds one, and once at activation (the company's `baseUrls` probed in the
    background with the gateway file's key, only when that file names one of them), `env.ANTHROPIC_BASE_URL` is
    rewritten to it, only while it still holds the address Agentic Works wrote there; a value the user changed is theirs, and
    the key is never added. *(Sean, 2026-11-24: no launcher; Agentic Works' installer installs the claude CLI, at
    `~/.local/bin/claude`, which Claude Code's updater rewrites.)*
  - **Connect your tools** *(company file with `mcpServers` only)*, after *Talk to Claude or Codex*: a panel, one
    row per server (name, what it gives the agent, connected or not, a button). `tokenPage`: open, paste, check,
    save; `command`: run in a VS Code terminal, connected when its file appears; then the server is registered
    with Claude Code at user scope, as `claude mcp add` would. Ticked when every row is connected, or **Not Now**.
  - **One sign-in, two uses:** a company installer can point Teams' and Jira's token-file settings at the files
    the matching MCP servers' sign-ins write. Those steps then tick by themselves after *Connect your tools*; with a
    company file, their buttons run the matching tools row instead of the part's own sign-in.
  - **A company installer layered on Agentic Works'** must never pass `--yes` (it would answer "uninstall the standalone
    four?" for the user), and should refuse a machine it wasn't meant for rather than migrate it.
  - Also: the installer installs `git` explicitly, when `git --version` doesn't run (note 102, step 4a).
  - Also found: the installer adds Homebrew's `brew shellenv` to the login profile only when VS Code came from
    Homebrew; it should whenever Homebrew was used (`gh` from Homebrew is otherwise not on new terminals' PATH, nor
    VS Code's, on a Mac whose profile lacks it).
  - **Settled while planning 0.4** *(my calls, 2026-11-24; the 0.4 plan)*:
    - *Company file.* `AGENTIC_WORKS_COMPANY_FILE` overrides the path. Any error makes the whole file invalid (the note names
      the path, `mcpServers[1].connect.kind: …`); unknown keys are ignored; `~` expands in key files, commands and
      `doneWhen` files; `${token}` is allowed only in a `tokenPage` server's `register`. `check` and `doneWhen` sit
      inside `connect`. A second context key, `agenticWorks.companyTools`, gates *Connect your tools*. The Agents part reads
      the file through its own copy of `src/company.js` (a part never requires Agentic Works' `src/`), checked identical.
    - *Key check.* A probe or check waits 3 s per address at a tab start, 10 s in a form. A 401/403 from the first
      address is final. `requiredModel` matches with a leading `anthropic/` ignored. Without a company gateway the
      form checks too, and only on an *unexpected answer* (a gateway with no `/v1/models`) offers **Save anyway**.
      At a tab start with no address answering, the tab uses the gateway file's address, with no note.
    - *Terminal `claude`* is written only when a connection is saved, so `apiKeyHelper` never points at a key that
      doesn't exist yet (the first *Open* above). There is no launcher (Sean, 2026-11-24: Agentic Works' installer installs
      the claude CLI at `~/.local/bin/claude`, and its updater rewrites that path): `settings.json` gets the address
      that answered, kept current as above (`syncTerminalBaseUrl`; the record of what Agentic Works wrote is globalState's
      `perch.terminal.written`). The key file for `apiKeyHelper` is `keyFiles[0]`, else
      `~/.config/agentic-works/gateway-key`. Agentic Works records what it wrote: a later choice removes Agentic Works' own values and treats
      any other value as the user's (shown, masked when its name says token, key or secret, and replaced only on
      **Replace**). A settings file that isn't a plain JSON object is never rewritten. Agents treats any `apiKeyHelper`
      in `settings.json` as a pinned machine (non-gateway tabs then take it off).
    - *Connect Claude* is an Agents panel (`perch.connectClaude`); its gateway way opens the gateway form. The choice is
      recorded (`perch.claude.connection`) and new Claude tabs follow it until a tab's footer picks a backend: the
      gateway picked there is recorded as the choice, another backend lets the choice go, except a company gateway's
      (the company's only way in), which stays, the pick then that tab's alone (Sean, 2026-12-01; in 1.1.28). The
      Anthropic API key lives in `~/.config/agentic-works/anthropic-key` and reaches a tab as `ANTHROPIC_API_KEY` (a third
      tab backend, `apiKey`; the footer's menu is unchanged). Bedrock is checked with the AWS CLI
      (`aws bedrock list-foundation-models --by-provider anthropic`); without the CLI it offers **Save anyway**; an
      expired SSO sign-in names `aws sso login`. With nothing recorded, the step counts as done when a gateway is ready
      or Claude can already run.
    - *Connect your tools* lives in Agentic Works' `src/`, not a part. Registration writes `~/.claude.json`'s `mcpServers`
      directly (re-read just before, atomic), rather than running `claude mcp add`, so a token is never in argv; a
      different entry of the same name is replaced only on **Replace**. `tokenPage` tokens are kept in
      `~/.config/agentic-works/tokens/<id>`. With no `check`, a row is connected when its `doneWhen` file exists (`none`:
      always). `mcpTool` uses one server process for both calls (60 s, then 15 minutes for `complete`); the code and
      link are picked from the tool's text. Checks run when the panel opens and after a sign-in, not at start (VS
      Code keeps a ticked step).
    - *Teams and Jira buttons* find their tools row by file: the row whose `doneWhen` file is the part's
      `signIn.tokenFile`.
    - *Order:* Connect Claude, Talk to Claude or Codex, Connect your tools, Search your code, Teams, Jira, GitHub,
      Choose your parts. `agenticWorks.gatewayNotNow` becomes `agenticWorks.connectClaudeNotNow`.
    - *Installer:* git is checked without running Apple's `/usr/bin/git` shim when the Command Line Tools are missing;
      on a Mac without Homebrew it runs `xcode-select --install` and waits up to 10 minutes. "Homebrew was used" means
      this run installed something with it, or `code`, `gh` or `git` comes from it; its shellenv goes in a block of
      its own, step `homebrew`, with no line when Homebrew wasn't used.

  - **Built (0.4.0), rulings made during the build and the final fixes** *(Sean's and mine, 2026-11-24; each: the
    ruling, why, and the cost if wrong)*:
    - *R1, no launcher.* Nothing is put at `~/.local/bin/claude`: Claude Code's CLI lives there and its updater
      rewrites it. Terminal `claude`'s address is kept current by Agentic Works instead (`syncTerminalBaseUrl`, after each
      successful re-probe at a gateway tab start and at activation), and only while the value is the one Agentic Works wrote.
      `desiredSettings('gateway')` always sets `env.ANTHROPIC_BASE_URL`. Sean chose it. If wrong: off the VPN with VS
      Code closed, terminal `claude` points at the last address until VS Code starts.
    - *R2, the installer installs the Claude Code CLI.* Step `claude` (after companions) downloads Anthropic's
      official installer and runs it (as Homebrew's is), when `claude` isn't on the PATH; `~/.local/bin` joins Agentic Works'
      PATH block when it isn't on the original PATH. Note 102 has the step; a company installer need not install it.
      Sean's call. If wrong: an extra download of about 100 MB for users who never use a terminal. The up-front
      list of system-wide changes counts the curl and ca-certificates this step may need.
    - *R3, never `--yes` for company layers.* An earlier line of note 102 said a company installer passes `--yes`;
      this note's rule wins (it would answer "uninstall the standalone four?" for the user), and 102 was fixed.
    - *R4, the final review ran before closing.* The whole-branch review needed the plan, so the plan was deleted
      only afterwards, with the final fixes folded in here.
    - *R5, company mentions removed.* Pre-existing company mentions were removed from the current files in one
      separate commit, with no history rewrite (the repo is public, nothing secret, the history already public, and
      SHAs are referenced elsewhere). The gateway menu's Routers grouping, once a fixed prefix, now follows the company
      file's `gateway.routerPrefixes` (default none). A guard test, `test/noCompanyNames.test.js`, run by `make
      test`, scans the tracked files for company names (stored encoded, so it doesn't name them) and fails on a
      hit. If wrong: a user with no company file loses the Routers grouping, and the company's own file
      must add `routerPrefixes` (until it does its routers show under Other).
    - *Task 3, whose address is probed.* The company's addresses are probed, and the gateway file's key sent to them,
      only when the file's `ANTHROPIC_BASE_URL` is one of the company's `baseUrls` (normalized); otherwise no address
      is tried. A key for a user's own gateway must not go to the company's hosts. The company form follows the same
      rule: it reuses the file's key only for a company address (`companyKeyKept`), else shows the key field and
      answers "A key is needed." with no request. If wrong: a company gateway saved under an address variant is
      not re-probed.
    - *Task 2, `company.js` copies.* `src/company.js` and `parts/agents/src/company.js` stay two byte-identical
      copies, since a part never requires Agentic Works' `src/` (as with `settingsCarryOver.js`); a test catches drift. If
      wrong: a later edit must touch both.
    - *Task 5, the walkthrough table.* This note's *First start* table was stale after the order changed; the task
      that owns the walkthrough order updates it, and this closing pass checked it against the shipped manifest.
    - *Task 6, "connected" and secrets.* A row is connected only when its registration succeeded with no conflict or
      reason, and *Connect your tools* is ticked only when all are. A `${token}` is allowed only in a `tokenPage`
      server's http headers or stdio env, never in args or the command (the argv rule); `company.js` validation
      (both copies) and registration refuse otherwise, so a server that wants the token as an argument must take it
      from env. `~/.claude.json` is Claude Code's file in `$HOME`: the rule there is a 0600 file, the 0700-directory
      rule doesn't apply.
    - *Final fixes.* (1) the company form no longer sends a key kept from another gateway (above). (2) Connect Claude's
      conflicts and Saved are remembered by the host and resent when its page is shown again, and the gateway form
      opens beside the panel, because a hidden webview drops messages. (3) `writeSettings` re-reads the file and
      applies each change only if the key still holds its `from`; a key that changed since the plan is returned as a
      conflict and asked again; a `kept` entry that changed is dropped from the record. (4) The installer's git
      step on Ubuntu and Debian runs `apt-get update` and then a non-interactive `apt-get install -y git`; the
      `claude` step's sudo (curl and ca-certificates) is listed up front. (5) A `command` sign-in's row says "If the
      sign-in failed, close its terminal to try again." while its terminal is open.
    - *A failed command sign-in ends the wait (Sean, 2026-11-27; built in 1.0.2).* Closing the Atlassian window
      mid-sign-in left the row on "Connecting…" until the terminal was closed. Now, where shell integration reports
      the command's exit code, an error ends the wait at once: the row says "The sign-in stopped before it finished;
      its terminal says why. Press the button to try again." and its button (e.g. Sign in with Atlassian) is the
      retry. The failed terminal stays open to be read, and is replaced when the sign-in is tried again. Without
      shell integration, closing the terminal still ends the wait, as before.
  - **Connect Claude, two decisions after 0.4.0** *(Sean, 2026-11-24; built in 0.4.2)*:
    - *With a company gateway, that gateway only.* When `company.json` is valid and has a `gateway`, the panel shows
      the company's gateway (its form: get a key, Check and save) and Codex only, and one line below: "Using your
      own Claude subscription, an API key or Bedrock instead? Switch any tab's backend in its footer (subscription /
      gateway / API) whenever you like." No subscription, API key or Bedrock way; the host ignores those messages
      too. Why: each tab's footer already switches backend, *Agents: Log in to Claude (subscription)* exists, and so
      does the window switch, so a company user can still use a subscription without the walkthrough offering it.
      Codex only stays (my call): it is not another Claude backend, and it lets a user with no Claude yet tick the
      step. If wrong: drop `codex` from `COMPANY_WAYS` in `claudeConnections.js` and from the page's list.
    - *Without one, Bedrock is checked only once picked.* The five ways stay, but Bedrock's section shows only
      **Use Bedrock…** until pressed; its form, its AWS text and the reading of `~/.aws` (`awsProfiles`) come after
      (`bedrockPick`, `state.bedrockOpen`; open at once when Bedrock is the way in use). Before, `connectState` read
      `~/.aws` on every open and the Bedrock section's AWS CLI text was shown to everyone; the CLI itself ran only on
      Bedrock's Check and save. Picked with no AWS CLI, the panel says, not as an error: "Bedrock needs the AWS CLI:
      install it (on macOS: brew install awscli), then try again." (Save anyway is still offered.) No AWS text shows
      unless Bedrock was chosen. The walkthrough page, being static, says a company's setup may offer its gateway
      only, and that any tab's footer switches backend.
  - **Built (0.4.0), not checked live.** Everything above was run by the offline tests only (`make test`, the
    installer's tests: 127 run, 4 skipped on this machine). Not run: hidden webviews in a real VS Code (the resend
    after a hidden page is covered by a stub that drops messages); a real gateway (the key check, the re-probe, the
    `routerPrefixes` grouping); a real installer run on a fresh machine (the `claude` and git steps, the PATH
    block); and `make test-package`'s size check, which cannot run in a worktree because `node_modules` is a
    symlink there.
  - **Plan:** the 0.4 plan in `docs/superpowers/plans/` at 7ca341d.
    Built: branch `feat/agentic-works-0.4`, merged directly, with no PR. The plan is deleted; this note is the record.

- **GitHub first, tools installed from the walkthrough (design, for 0.4.3; Built (0.4.3), below)** *(Sean, 2026-11-24: "gh auth login, why
  can't we put this as the first step of the walkthrough?"; "even codex, we can open a new codex tab and use the sub
  pill to configure")*. The terminal asks nothing but the Mac password; every sign-in is in VS Code.
  - **Installer:** no GitHub sign-in question; `gh` is still installed. The walkthrough's GitHub step signs in.
  - **Walkthrough with a company file:** **Sign in to GitHub** is the first step (a second copy of the step, `when`
    `agenticWorks.company`; the existing one keeps its place, `when` `!agenticWorks.company`; both tick on `kestrel.signedIn`).
    **Connect Claude** then offers the company's gateway only: **Codex only** goes too, since a Codex tab's footer
    already offers ChatGPT login, an OpenAI API key or Bedrock; the footer line names both.
  - **Tools installed from the panel:** a server's optional `install` in the company file:
    `{ "github": { "repo": "owner/name", "tag": "latest" | "<tag>", "assets": { "darwin-arm64": "<asset>",
    "darwin-x64": …, "linux-x64": …, "linux-arm64": … } }, "to": "~/.local/bin/<name>" }`. When `register.command`
    (or `to`) is missing, **Connect** first runs `gh release download` (argv, no shell; the platform's asset; to a temp
    file, then moved to `to`, mode 0755), then signs in. `gh` not signed in: the row says "Sign in to GitHub first",
    with that step's button. A platform with no asset: the row says so.
  - **A company installer** then only installs Agentic Works and writes the company file.
  - **Built (0.4.3)**, with what differs from the design above *(my calls unless marked)*:
    - *Installer.* `ensure_github` installs gh and asks nothing; `on_terminal` went with the question. Signed in, the
      line under ✓ GitHub says `signed in as <login>`; not signed in, `sign in from Agentic Works' walkthrough in VS Code
      (Sign in to GitHub)`. `--yes` no longer mentions GitHub. Note 102, step 4b, has it.
    - *Walkthrough.* The first copy is step `githubFirst`, `when` `agenticWorks.company && config.agenticWorks.pullRequests.enabled
      && !agenticWorks.pullRequests.failed` (it needs the PRs part, as the other copy does); its text says the company's
      tools may download through it. Both copies share `media/walkthrough/github.md`.
    - *No Codex only at all* *(Sean, 2026-11-24)*: not only with a company gateway. Without a company file it did
      nothing **Not Now** doesn't. The page and the walkthrough say instead: "Only using Codex? Click Not Now, then
      open a Codex tab: its footer signs you in (ChatGPT login, an OpenAI API key or Bedrock)." Gone with it: the
      host's `codex` message, the terminal box's `offered` flag (always shown now) and `isConnected`'s `codex` case, so
      a connection recorded as `codex` before 0.4.3 counts as none recorded (a gateway that is ready or a Claude that
      can run). With a company gateway the footer line reads: "Using your own Claude subscription, an API key or
      Bedrock, or Codex? Switch any tab's backend in its footer whenever you like; a Codex tab's footer offers ChatGPT
      login, an OpenAI API key or Bedrock."
    - *install.* Validated in `company.js` (both copies): `repo` matches `^[\w.-]+/[\w.-]+$`; `tag` defaults to
      `latest` and may not start with `-`; `assets` keys other than the four platforms are ignored, and a name may
      not hold `/` or start with `-`; `to` expands `~` and must then be absolute. Needed when `to`, or a stdio
      `register.command` that is a path, is missing. Only a button downloads (Connect, or a tokenPage row's Check and
      save or Connect); a check on opening the panel says "Not installed yet: Connect downloads it." Order: no asset
      for `process.platform-process.arch` ("No download of <name> for this computer (<platform>)."), then
      `gh auth status` (failing: "Sign in to GitHub first.", the row's `action: 'githubSignIn'`, whose **Sign In to
      GitHub** button runs `agenticWorks.githubSignIn`), then `gh release download [<tag>] --repo --pattern <asset> --output
      <tmp>` through the injected runner (argv, no shell, 5 min). `gh release download` with no tag downloads from
      the latest release (its `--help`; `--pattern` is then required, and given), so no `gh release view` step. The
      file is copied beside `to`, chmod 0755, renamed over it; the temp directory is removed. A failure is "The
      download of <name> failed: <gh's last stderr line>", with `gh[pousr]_…` and `github_pat_…` cut to the prefix;
      gh missing is said as such. Tests: `test/tools.test.js` with a fake runner (already there; downloaded, latest
      and a tag; not signed in, then signed in; no asset; download fails; gh missing).
    - *Not checked live:* a real `gh release download` of a private release, and the walkthrough's two GitHub steps
      in a real VS Code.

- **A Get started page of Agentic Works' own, everything in place — Built (0.5.0)** *(Sean, 2026-11-24, on the first run of a
  company's installer: "can we change the wording to Get Started with <the company>? and, instead of Connect Claude,
  Connect <the company's> Gateway, and do not open another form. do the whole thing in place"; the names are left out,
  as the guard test asks)*. VS Code's walkthrough can't do either: its text is
  fixed when Agentic Works is built (and Agentic Works names no company), and its detail pane holds no input fields. So Agentic Works shows its
  own page.
  - **The page:** a webview editor tab, **Get started**, opened by Agentic Works' first start in place of the walkthrough, and
    by **Agentic Works: Get Started**. One column of steps; each expands in place with its own controls and ticks when done
    (the same completion signals as today's steps: `kestrel.signedIn`, `perch.gatewayReady` / `perch.claudeConnected`,
    `perch.messageSent`, `agenticWorks.toolsConnected`, `chirp.signedIn`, `jay.signedIn`, codebase search's choice). No step
    opens another panel: GitHub's sign-in button, the gateway key field with **Get a key** and **Check and save**,
    Connect Claude's ways, the tools rows with their token fields and codes, Jira's site/email/token, the codebase
    search choice, and the part switches are all inline. A sign-in that needs the browser or a terminal (gh, Claude's
    login, a tools command) still opens it; the step shows it is waiting and ticks when done.
  - **Words from the company file:** optional `title` ("Get started with <title>", default "Agentic Works"), and optional
    step names: `steps.gateway` (e.g. "Connect <the gateway's name>"; default "Connect Claude"), `steps.tools`
    (default "Connect your tools"), and, since 0.5.1, `steps.talk` (e.g. "Talk to <the gateway's name>"; default
    "Talk to Claude or Codex") *(Sean, 2026-11-24)*. Without a company file: "Get started with Agentic Works" and Agentic Works' own step names. The
    repo names no company; the guard test still applies.
  - **Steps and order:** with a company file: GitHub, the gateway (the company's only: key field in place), Talk to
    Claude or Codex, Connect your tools (when it lists servers), Teams, Jira, Search your code, Choose your parts.
    Without one: Connect Claude (subscription, gateway, API key, Bedrock inline), Talk to Claude or Codex, Teams, Jira,
    GitHub, Search your code, Choose your parts. Steps of a part that is off are hidden, as today.
  - **The pieces it reuses:** the logic behind today's panels (the gateway check and save, Connect Claude's ways, the
    Tools rows, Jira's sign-in) is moved behind one host that the page talks to; the separate panels stay reachable
    from their commands for later use, but the page never opens them.
  - **VS Code's walkthrough** *(my call)*: kept as it is on the Welcome page, as a fallback and for people who look
    there; first start opens the page instead.
  - **Settled while planning 0.5** *(my calls, 2026-11-24; the 0.5 plan)*:
    - *How the page reaches the parts' logic.* Through commands the parts register, taking arguments and returning
      results: the pattern the parts already use with each other (`jay.openTicket` returns whether it opened,
      `jay.projectKeys` the keys, `perch.findPrSession` a session). `perch.connectClaude.request(msg)` takes one of the
      Connect Claude panel's messages, or one of the gateway form's renamed (`gatewayReady`, `getKey`, `gatewaySave`),
      and returns the replies that panel would have been posted (the form's renamed `gatewayState`, `gatewayError`,
      `gatewayVerdict`, `gatewaySaved`); `jay.signInWith({site, email, token})` returns the sign-in form's message, or
      null once signed in. So the panels and the page run one host code path, and the separate panels keep working.
      Both commands are contributed with `commandPalette` `when: false`, as jay's are. Not message-passing commands
      with callbacks: a reply that arrives late (Claude's subscription login) simply resolves the request later.
      Why: no new mechanism, and a part still never requires Agentic Works' `src/`. Cost if wrong: a part's later page message
      needs its request command taught it too.
    - *Secrets across the bridge.* A key goes page → Agentic Works' host → the part's command, in the extension host's own
      process (a command an extension runs that is registered in the same host is called directly, never sent out),
      never in argv; the parts' replies never hold one, so neither does anything Agentic Works posts. Agentic Works logs a message's
      `type` and an error's text, never its fields. Typed secret fields are emptied as they are sent.
    - *The Agents page context is the page's own.* Connect Claude's host keeps the page's choices (terminal box,
      pending Replace/Keep, Bedrock picked) apart from the panel's; a gateway saved from the page records the gateway
      way there, and the open panel's listener ignores it. Each reply goes to the request that caused it.
    - *Completion signals.* VS Code has no way to read a context key back, so Agentic Works watches the parts' `setContext`
      calls for `kestrel.signedIn`, `perch.gatewayReady`, `perch.claudeConnected`, `perch.messageSent`,
      `chirp.signedIn` and `jay.signedIn`, by wrapping `vscode.commands.executeCommand` before any part starts, as it
      already wraps `registerWebviewPanelSerializer` (the parts share Agentic Works' `vscode` object). Where it cannot be
      wrapped, that is logged and those steps tick only from Agentic Works' own knowledge. `agenticWorks.toolsConnected` and codebase
      search's setting are Agentic Works' own.
    - *Done is kept.* A step once done stays done, in globalState `agenticWorks.getStarted.done`, as VS Code keeps a ticked
      walkthrough step (`perch.messageSent` is per window). Not Now, Turn On and Settings on the page run the
      walkthrough's own commands, so its `onCommand:` ticks follow. Choose your parts ticks on a switch, Done or All
      settings.
    - *The page.* An editor tab, view type `agenticWorks.getStarted`, title **Get started**, one at a time, kept alive when
      hidden (`retainContextWhenHidden`), not brought back after a reload (no serializer, as Connect Your Tools).
      Heading `Get started with <title>` (`Agentic Works` without a company file or `title`). The first step shown that isn't
      done is open, the others closed with their tick; any can be opened. First start opens it where it opened the
      walkthrough; **Agentic Works: Get Started** opens it; the walkthrough stays reachable from VS Code's Welcome page only.
    - *The company file's words.* `title` and `steps` are optional; `title`, `steps.gateway`, `steps.tools` (and since 0.5.1
      `steps.talk`) must be non-empty strings when present (otherwise the whole file is invalid, as before); other `steps` keys are ignored.
    - *Steps shown.* As the walkthrough: while the part is switched on and not failed (GitHub: Pull Requests; Connect
      Claude, Talk to Claude or Codex, Search your code: Agents; Connect your tools: company tools listed). A company
      file without a gateway keeps the company order, and its Claude step offers every way, as the panel does.
    - *Steps in place.* GitHub: Sign in, or with a login "Signed in as …" and Add Another Account; the step waits while
      gh's terminal is open. Teams and Jira with a tools row for their token file: that row, shown and signed in in the
      step, without opening Connect Your Tools. Teams otherwise runs its own sign-in (the browser) and waits for
      `chirp.signedIn`. Jira otherwise: the site, email and API token form in place, through `jay.signInWith`; with a
      token file of its own and no row, Jira's own Sign In. Choose your parts: a switch per part, written at the user
      level (Agents' stop question may put it back; the page follows the setting), Done, and All settings.
    - *A part that isn't running.* A request whose command isn't there says "<part title> isn't running." in its step;
      a reply that comes after the page closed is dropped.
    - *Shared rows.* Connect Your Tools' rows are one script (`src/toolsRows.js`) used by both of Agentic Works' pages.

  - **Built (0.5.0), rulings made during the build and the final fixes** *(my calls unless marked; each: the ruling,
    why, and the cost if wrong; the 0.5 plan in docs/superpowers/plans/ at 3f4f2f1)*:
    - *Context keys are watched by wrapping `vscode.commands.executeCommand`.* It is the same pattern as wrapping
      `vscode.window` for `trackSerializers` (shipped and live since 0.1), and the parts load inside Agentic Works' extension,
      so they share its `vscode` object. If wrong: the Get started steps don't tick live. **To verify on the first live
      0.5 run.**
    - *Not Now, and Replace/Keep Mine, show in both modes.* The walkthrough's Not Now exists either way, and terminal
      settings conflicts happen with a company gateway too. If wrong: an extra button.
    - *The just-typed gateway token is held in page memory until the next reply* (never in the DOM, never sent back by the
      host), so Save anyway works; the secrets rule is about host to page. If wrong: brief extra exposure inside the
      webview.
    - *The final whole-branch review runs before Task 9*, because closing deletes the plan the reviewer needs (as in
      0.4). If wrong: nothing.
    - *Final fixes:*
      - Claude's login shows a waiting line, "Signing in to Claude in the terminal…", from the moment the request is out
        until it ends (a counter dropped in a `finally`, so an error clears it).
      - Teams shows a note, "Teams isn't signed in. Try again, or see the Teams view for why.", when `chirp.signIn`
        resolves but `chirp.signedIn` isn't true; the note clears on the next try and once signed in.
      - The page's held gateway token is always cleared (on any verdict, error or "isn't running" answer), except where
        Save anyway still needs it.
      - A key or token goes only to a part that is running (`running(id)`: Agentic Works' part state is `on`, set when activate
        has finished); otherwise the answer is "<part> isn't running." and no command is called.
      - A later error after a good gateway save keeps `gatewaySaved` in `perch.connectClaude.request`'s replies.
      - `AGENTIC_WORKS_TEST_HARNESS_STRICT_GH` replaces the old test guard name (`AGENTIC_WORKS_TEST`) for the gh guard in
        `src/extension.js`, the Makefile, `test/vscodeStub.js` and `test/realParts.test.js`.
    - *Known limits:* a second Sign In to Teams while one is going gets a wrong not-signed-in note until
      `chirp.signedIn` arrives; the interim verdict from Agents ("this panel notes it when you are done") can still reach
      the page for a moment.
  - **Built (0.5.0), not checked live.** Everything above was run by the offline tests only (`make test`): the page in
    a real VS Code; whether Agentic Works watching the parts' context keys works in a real extension host (the ruling to verify
    on the first live run); a real gateway, or a real sign-in (GitHub, Teams, Jira, Claude) through the page.

- **A key helper for the company gateway — Built (0.5.1)** *(Sean, 2026-11-24: get the gateway key automatically
  — "if [the] key does not exist yet, create one, get the key, if exist, refresh it, get the key"; "if for any
  reason cannot create or replace, what do we show to user?")*. A company file's `gateway.keyCommand` (optional,
  argv: first word absolute or `~/`) names a program that prints a fresh key on stdout and nothing else, progress
  and errors on stderr; exit 0 with a key, 2 when the person didn't finish signing in, anything else a failure.
  - **Get a key** runs it (argv, no shell; stdin closed; a timeout of 12 minutes, since a sign-in window may be open)
    while the step says "Getting your <gateway name> key…". On exit 0 the key goes straight to **Check and save**
    (never shown, never logged, never in argv); its verdicts are the usual ones.
  - **When it can't:** the step says "Couldn't get a key automatically:" and the program's last stderr line
    (anything key-shaped masked, one line, at most 200 characters); exit 2 reads "The sign-in wasn't completed.";
    a program that isn't there reads "The key helper isn't installed."; a timeout reads "That took too long." Then,
    always: **Try again**, and the manual way: **Open the key page**, the key field and **Check and save**. Nothing
    dead-ends.
  - A company's own helper (outside this repo) writes plain reasons for its cases: a key limit, the page changed,
    the gateway unreachable.
  - **Budget — Built (1.1.27)** *(2026-12-01)*: `gateway.budgetCommand` (optional, argv as `keyCommand`) names a program
    that prints the person's gateway budget as one JSON object, which a gateway tab's footer shows
    ([note 204](../../parts/agents/docs/notes/204-gateway-budget.md)).
  - **Usage page — Built (1.1.27)** *(2026-12-01)*: `gateway.usagePage` (optional, an http or https URL, as `keyPage`)
    is the page the budget reading opens when clicked ([note 204](../../parts/agents/docs/notes/204-gateway-budget.md)).
  - **Built (0.5.1), and where it differs** *(my calls unless marked)*:
    - *Where it runs: the Agents part.* `getKey` (the panel's and `perch.connectClaude.request`'s) runs the helper
      when the company gateway has a `keyCommand` (`parts/agents/src/keyCommand.js`, spawn with no shell, stdin
      `'ignore'`, stdout capped at 64 KiB, detached as a process group of its own; answered at its exit after a
      200 ms drain, not at its pipes' close, so a browser or refresher it leaves behind can't hold it open; that
      leftover group is stopped then; at the timeout the whole group gets SIGTERM, then SIGKILL) and hands the key to
      `saveGatewayForm`, the pasted key's path. The key never reaches Agentic Works' `src/`, a page or the log. Without a
      `keyCommand`, `getKey` opens the key page as before. A new request, `keyPage`, opens the key page either way
      (the manual way's button). A failure is answered `keyFailed {text}` (`gatewayKeyFailed` to Get started).
    - *The waiting line.* On Get started it is the host's step line, as Claude's login has it (a counter while a
      `getKey` with a helper is out); the panel shows its own. One helper at a time: a second Get a key while one
      runs (from the other page) is answered "A key is already being fetched; wait for it to finish."; the button is
      disabled meanwhile on the page that asked.
    - *The manual way when a helper exists* is behind **Paste a key instead**, and is shown by any failure, by
      the reason or by a verdict on the helper's key (the gateway rejected it), with Get a key renamed **Try again**.
    - *Reasons beyond the spec:* exit 0 with nothing printed reads "…: the key helper printed no key."; more than
      64 KiB on stdout reads "…: the key helper printed more than a key."; a failure with no stderr names the exit
      code. Masking replaces `sk-…` and any run of 20 or more characters (quotes, brackets and commas end a run) with
      "…", so a long URL or path in a reason is masked too. If wrong: a reason less helpful than it could be.
    - *`steps.talk`* *(Sean, 2026-11-24)*: the company file may name the Talk to Claude or Codex step too, like
      `steps.gateway` and `steps.tools`; New Claude Tab there is unchanged.
    - *Not checked live:* a real company helper, a real sign-in window, a real gateway.

- **Step details beside the steps — Built (0.5.2)** *(Sean, 2026-11-24, on the Get started page: "why don't i see the
  detailed information to the right?")*. The walkthrough showed longer text beside the selected step; the page, one
  column, had lost it. Now a details column shows the step last opened or clicked (before any click, the one opened
  for being the first not done): its name, then its text. Wide, the steps keep 680px and the details take the rest,
  up to 560px, sticky; at 1000px or narrower they go under the steps.
  - *The texts:* new, 80–200 words, `media/getstarted/<step id>.md`; the gateway step has `claude-company-gateway.md`
    and `claude-every-way.md`, picked as its controls are. `{{gateway}}` and `{{title}}` are the company file's words.
  - *Rendered in the host by Agentic Works' own small renderer* (`src/stepDetails.js`), not `markdown.api.render`, whose HTML
    isn't sanitized and which needs the built-in Markdown extension *(my call)*. Everything is escaped; the company's
    words are put back escaped after the markdown is made; only https links are kept, and the host opens a clicked
    one with `openExternal` (any other scheme: nothing). Not checked live: the layout in a real VS Code window.

- **Jira pre-filled; Search your code by meaning — Built (0.5.3)** *(Sean, 2026-11-24: "Connect Jira and
  Confluence, the same, use [the company's site] and the email address, we already know. then search your code, remove the
  optional part, say by meaning")*. The company file may hold an optional `jira` section, `{ site, email }`: the
  company's site and the person's email, which the Connect Jira and Confluence form is filled with, so only an API
  token is left to type.
  - *Never a token:* any other key in the section, a token among them, is ignored. A bad value (a site that isn't
    https, an email that doesn't look like one) is dropped with a note in the output; the rest of the file still
    loads, unlike a bad value anywhere else in it *(my call: a wrong prefill is not worth losing the gateway over)*.
  - *The site:* the user-level `jira.site` (`inspect().globalValue`, as the Jira part reads it) wins, else the
    company file's. Before this the page read it with `get()`, which could pick up a workspace's value.
  - *The form:* each of the site and email is filled from the state unless the user has typed another; nothing is
    sent until Sign in. The token is as before: never in the state, emptied as it is sent.
  - *The rename:* Search your code (optional) is now **Search your code by meaning**, on the page and in the
    walkthrough; the step is unchanged (off by default, Turn On or Not Now), and its text still says the by-meaning
    model is installed separately.

- **The talk step opens its own Claude tab; the Teams code in place — Built (0.5.4)** *(Sean, 2026-11-25: "for [the
  company], can we not show the claude or codex button, instead, can we open up a new claude tab?" and "only during
  the walkthrough, can we show the code and copy button in place?")*.
  - *The opt-in:* the company file's `gateway.openTabOnTalk: true` (under `gateway`, beside `terminal`: `steps` holds
    only the steps' names, and the tab is on the gateway). Without it nothing changes.
  - *The talk step with it:* no New Claude Tab / New Codex Tab; its text (and `agents-auto.md`) says a Claude tab
    opens on the gateway by itself. The host opens it (`agenticWorks.newClaudeGatewayTab`, beside the page, through the
    Agents part's new `perch.openGatewayTab`: an open gateway tab is shown rather than another opened, and a new one
    is on the gateway and in an editor whatever the saved backend, which may lag a gateway just saved) when the page
    is open, `perch.gatewayReady` is true now (a Not Now is not it), the step isn't done, Agents is running and no
    Perch tab is open (`perch.sessionCount`, which answers once the wait for restored tabs and the installer's first
    start tab are over). One open at a time, once per window, and never again once one has opened
    (`agenticWorks.getStarted.autoTabOpened`); a failed open is tried again after 1, 3 and 10 s while the page is open.
    With no Perch tab open (`perch.sessionOpen`) and the gateway ready, the step offers **Open Claude Tab**.
  - *The Teams code:* the page's Sign In to Teams calls `chirp.signIn` with `{ inPlace: true }`, so the code opens
    neither the Teams view nor a notification. The Teams part sets `chirp.signInCodeWaiting` while a code waits and
    answers `chirp.signInCode`; the step shows the code large, its address as text, **Copy code & open**
    (`chirp.copyCode`) and **Cancel** (`chirp.cancelSignIn`), and hides them once signed in or cancelled. Only a code
    of the page's own sign-in shows there, and it is never logged. The Teams view and the palette are as before.
- **A sign-in row before its sign-in; a finished step closes — Built (0.5.5)** *(Sean, 2026-11-25: "can we run
  jira-login from [the company setup]? instead of asking user to run it? and connect [the gateway], on completion the
  form does not collapse")*.
  - *Before the first sign-in:* a `command` row whose `doneWhen` file is missing says "Not signed in yet." without
    running its check: the check's own error ("Run 'x-login' first") told the user to run what the row's button runs.
    Once the file exists the check runs as before, and its last stderr line shows when it fails.
  - *The button's label:* `connect.button` (a command or mcpTool row, 1 to 40 characters) replaces "Connect", e.g.
    "Sign in with <provider>". A bad value is dropped with a note, like the jira section's.
  - *A finished step closes:* a step that turns done closes, whether Get started opened it or the user did, and the
    details follow the next open step. A step done from the start, or reopened by hand, is left alone.

- **Skills from the company file; a row with nothing tried yet isn't an error — Built (0.5.6)** *(Sean, 2026-11-25:
  the company installs and registers an MCP server whose release has a bug the agents must work around, so it ships
  the rules too; and "why not connected error message right away, is this intended?")*.
  - *The file:* `skills`, each `{ id, source }` (`src/company.js`; a bad entry makes the file invalid, as a server's).
  - *The pass* (`src/skills.js`, at each start with a valid company file; a missing one changes nothing, so a file
    briefly absent removes nothing): each skill copied to `~/.claude/skills/<id>/` and `~/.agents/skills/<id>/`
    (Codex's user skills); `~/.config/agentic-works/skills.json` holds each copy's file hashes (and executable bits). A copy
    still as recorded is replaced by a new version or removed once dropped; one edited (a link or odd file inside
    counts) or one Agentic Works never wrote is left, with a line in the output. A copy that already matches the source is
    Agentic Works', record or not, so a pass cut short or another window's loses nothing; the record is saved after each
    change, and a lock file (taken over after a minute) keeps windows from running passes at once. A source with a
    link, no `SKILL.md`, over 200 entries or 1 MB isn't used.
  - *Agentic Works' own skills* ([note 113](113-agent-instructions.md)): the same pass copies each folder of the
    extension's own `skills/` (`ownSkills`, today `agentic-works-items`) to the same two places, at every start, with a
    company file or without one; a folder whose name isn't a valid id isn't copied, as its record would drop it. Its
    record is `~/.config/agentic-works/own-skills.json`, with a lock of its own beside it, so the two kinds never touch
    each other's copies. An edited copy, or a folder of that name Agentic Works never wrote, is left as for the
    company's; a skill no longer shipped is removed.
    A company skill with the id of one of them is dropped with a note (`OWN_SKILL_IDS` in `src/company.js`), and the
    company file stays valid.
  - *Tests:* under the test harness (`AGENTIC_WORKS_TEST_HARNESS_STRICT_GH`, set by `test/vscodeStub.js` and `make
    test`) a start runs no pass unless the test gives one (`activate(base, { syncSkills })`). Before, every start in
    the tests ran the real one on the home with the test's company file, which lists no skills: a `make test` on
    2026-11-29 removed a company's skill from both folders of the machine it ran on, found on 2026-11-30 *(Sean: "do
    as you suggest")*. During a `make test`, a watch on the home's own entries and on the folders Agentic Works and its
    parts write in saw nothing else of the tests'.
  - *Nothing tried yet:* a row not installed, with no token, or not signed in says so in the ordinary colour, without
    "Not connected:" (`notYet` on the row); a check that ran and failed is still red.

- **An email step that the company's sign-ins get — Built (0.5.7)** *(Sean, 2026-11-25: the gateway's sign-in
  window asked for the address; "can we have email entry box in the walk through?", the domain prefilled, and "as a
  separate step, in case, someone opts out from" the gateway)*.
  - *The file:* `email: { domain, env }` and `steps.email` (`src/company.js`; a bad section is dropped with a note).
  - *The step* (company order, after GitHub, only with the section): a box ending in `@<domain>` with the cursor
    before the `@` (since 0.5.15: an empty box showing `your.name@<domain>` in grey, focused when the step opens;
    a bare name gets `@<domain>` on Save), **Save** (an address on the domain, kept lowercase) and **Not Now**; still editable once ticked.
  - *Where it goes:* globalState `agenticWorks.email`, which the parts share (a part's context is made from Agentic Works'); never
    logged. A setting was the other choice, but Agentic Works contributes none of its own today. The Jira form's email starts
    with it. The gateway's `keyCommand` (the Agents part, page and panel alike) and each `command` sign-in's terminal
    get it in the environment variable `env`; a helper may use it to fill in the sign-in page.
  - *Later:* on a managed Mac the address may be known already (Intune or Platform SSO): to look at when the company
    install is tried there.
- **The company's address in git — Built (1.1.23)** *(Sean, 2026-11-29: "we already asked for [the company's]
  email address during walk through. so we know it and we know that any repos on [the company's GitHub organization]
  should use [that] email address, then, the rest of repos should be personal, right?"; for someone with only the
  company's address, "use [that] one"; "we can configure the .gitconfig during walkthrough, right?")*.
  - *The file:* `email.gitOrgs`, the company's GitHub organizations (`src/company.js`; each kept as written, once in
    any case, as GitHub's names are; a name GitHub wouldn't take is left out with a note, and a field that isn't a
    list is ignored with one). Agentic Works' own code names no company.
  - *When:* each Save in the email step, with `gitOrgs` (`src/getStarted.js`, then `src/gitIdentity.js`). Not Now, or
    no `gitOrgs`, leaves git alone. The save is answered first (the step ticks), then git is set. And once at a start,
    for an address saved before git was set from it: before this release, before the company file listed its
    organizations, or one more *(Sean, 2026-11-30, on applying it at a start: "do whatever you suggest")*.
    `agenticWorks.email.gitApplied` keeps what git was set for (the address and the organizations), and a start sets
    git only when they changed. So git config the person changed by hand stays as they left it, from one start to
    the next. A Save that failed forgets it, so the next start tries again.
  - *What it writes:* the address, in a file of Agentic Works' own, `~/.config/agentic-works/company.gitconfig`,
    rewritten at each save *(my call: a new address rewrites only that file)*; and at the end of the global config
    git writes (`git config --global`: `~/.gitconfig`, or `$XDG_CONFIG_HOME/git/config` when only that one
    exists), once, a rule for each organization and form of remote that includes that file: `[includeIf
    "hasconfig:remote.*.url:<pattern>"]`, the organization's name in any case (`[aA][cC][mM][eE]-[cC][oO]` for
    `acme-co`, as GitHub takes it in any). The forms: `https://github.com/<org>/**` and `https://*@github.com/<org>/**`
    (a user or a token before the host), `ssh://*/<org>/**` and `*:<org>/**` (ssh as `ssh://` or `git@host:`, on
    any host, so that an alias such as `github.com-work` counts; the cost: an organization of that name on another
    host, say GitLab, counts too, as an alias can't be told from it). Nothing else there changes, so every other
    repo keeps git's default; saving again writes nothing there.
  - *The rules stay last:* the last address git reads wins, so a save moves the rules to the end again when
    something that may set an address has come after them: a `user.email` (a `git config --global user.email` puts
    a new `[user]` at the end when there is none above, after the person took theirs out, say, or with git's default
    written there) or an include (their own `includeIf`). Until that save, what came after wins in the company's
    repos. What the person wrote stays as it is; removing a rule's lines takes its emptied section out, but for one
    case: a comment beside or inside the section keeps its header, and git puts the line back under it, so the rule
    can't move (the line then says so).
  - *Two at once:* one save at a time on the machine, as two windows may start at once: a lock file of Agentic Works'
    own beside its file (`company.gitconfig.saving`, holding the window's pid), waited on for up to 10 seconds before
    the save goes ahead anyway. One older than 30 seconds (by its own time, a link's too; or one dated in the
    future, the clock set back since) is from a window that stopped mid-save, and is taken over. A save lets go of
    the lock only while it is still its own, as one that ran past 30 seconds may have lost it to another window. Two
    windows taking over the same old lock at once may both go ahead: a rule written twice, made one by the next save.
    A config another git holds locked is written again a moment later (up to three times). A save that stopped
    partway (a rule taken out to be moved, but not added back) is put right by the next.
  - *Git's default:* when git has no address at all (none in its config, no `EMAIL`), the saved one becomes it too
    *(my call, from "use [that] one")*, and it follows a later save while it is still the address saved before.
    Someone with an address of their own keeps it. So does anyone whose git config includes other files, anywhere
    git reads it (`--global` reads only the one file it writes, so both are read): an `includeIf "gitdir:~/work/"`,
    say, applies in some repos only, and a default at the end of the global config would override it in all. No
    default is set for them, even when those files hold no address *(my call: the safe side)*; nor for someone who
    wants none (`user.useConfigOnly`).
  - *The line:* under the email box, and in sight once the step closes on turning done *(my call)*: "Git: your
    commits in <org> repos use <address>.", with "Git has no other address of yours, so your other repos use it
    too." when it became the default; on git before 2.36, which ignores the rules (written anyway, for when git is
    updated), "Git <version> is too old to tell repos apart by their remote: from git 2.36, your commits in …". Git
    is then asked what a commit in each organization's repos carries (`git -c remote.origin.url=… config
    user.email`): when a setting git reads after its config files wins (from the environment, say), the line says
    "Git: your commits in <org> repos still use <other>: another git setting wins over the rule." When a rule
    couldn't be moved after what came after it, the line says so, and to move the sections to the end of that file
    by hand; that comes before the shadowed line, as what came after the rule is what git's answer then shows (on a
    git before 2.36, which ignores the rules, the too-old line comes before both). When git couldn't be
    set, it says why. A line that doesn't name the address ends "Git's default is <address> now." when it became
    the default. The line is there from the start, empty, so that a screen reader reads it out. A save goes through
    either way, and the address is never logged. At a start, the same line comes as a notification, once, and only
    when git changed: not in a window that found another had just set it *(my call)*. A failure at a start is
    logged, with the address taken out, and tells the person nothing *(my call: they didn't ask for anything just
    then)*.
  - *Where it does nothing:* git before 2.36 (Ubuntu 22.04's own is 2.34), and a Dev Container, which copies
    `~/.gitconfig` but not the file it includes (git skips a missing include), so the company's repos there commit
    as the default. A repo's own `user.email` (in its `.git/config`) still wins there, as git reads it after the
    global config. So do `author.email` and `committer.email`, or `GIT_AUTHOR_EMAIL` and `GIT_COMMITTER_EMAIL`, which
    win over `user.email`; the line doesn't see those, as git is asked for `user.email` only.
  - *Undoing it:* delete the `[includeIf "hasconfig:remote.*.url:…"]` sections whose `path` is
    `~/.config/agentic-works/company.gitconfig`, and that file; and, if the line said git's default became the
    address, the `user.email` in `[user]`. An organization taken out of `gitOrgs` keeps its rules until then. A
    start doesn't put back what was undone, unless the address or the organizations change; a Save does.
  - *Tests:* `test/gitIdentity.test.js` runs the real git in homes of its own (`HOME`, `XDG_CONFIG_HOME`, no system
    config) and asks git what a repo with each form of remote commits as (on a git before 2.36, only what is
    written); two processes saving at once write each rule once; the lock is waited on while held, and taken over
    when old, dated in the future or a link to nothing, and a save too slow to keep it leaves the next window's
    alone. The Get started tests stub it (`activate(base, {
    gitAddress })`), at a Save and at a start; under `AGENTIC_WORKS_TEST_HARNESS_STRICT_GH` an unstubbed one refuses.
  - *Left:* a git whose messages are in another language words "could not lock config file" its own way, so a
    config another git holds locked isn't waited on there: the save fails, says why, and the next one sets it.
- **The company's mark in place of Claude's — Built (1.0.2)** *(Sean, 2026-11-27: "the new claude tab button, can we show [the company's] icon
  instead of claude?"; all Claude badges, not only that button)*.
  - *The file:* `icons: { claude | codex: "<file>" | { light, dark } }`, an `.svg` or `.png` beside the company file
    (`src/company.js`; a bad entry is dropped with a note). Agentic Works ships no company's mark: the company's
    installer puts the file next to its company file.
  - *Where it shows:* the Agents part, wherever the kind's badge is (the New Claude Tab buttons, the + menu, the
    footer, the tab strip), as a mask of the light file tinted with the theme's text colour (a vendor's glyph keeps
    its own tint); the editor tabs and the past-sessions list get the light and dark files as they are. A Claude
    tab's editor tab and strip badge show it only while the tab is on the gateway (works2, "The company's mark on a
    Claude tab only on the gateway", below).
- **The company's mark on the AI activity bar — Built (1.1.21)** *(Sean, 2026-11-29: "for
  [his company's] installer, can we change the perch icon on activity bar to [his company's] icon?")*.
  - *The file:* `icons.ai`, beside `claude` and `codex`: one file or `{ light, dark }`, an `.svg` only, since it is
    copied over an `.svg` file. A bad entry is dropped with a note, as theirs is.
  - *Why a copy:* VS Code takes a view container's icon from the manifest only, as a file in the extension's folder,
    and reads it as a window starts; no API changes it. So the AI container's icon is `parts/agents/media/ai.svg`,
    which ships as the bird. `perch.svg` stays the bird and is never written.
  - *When:* as an installed Agentic Works starts (Production; one run from its source keeps the repo's own file), the
    Agents part copies the light file over `media/ai.svg`, or the bird back when the company names none or the
    company file is gone. VS Code shows it from its next start (`parts/agents/src/barIcon.js`). Before the first
    start, Agentic Works' installer does the same for each installed Agentic Works when the company file is already
    there (note [102](102-agentic-works-installer.md), step 6). *(the approach Sean approved, 2026-11-29)*
  - *Updates:* an update comes in a new folder beside the old one, with the bird in it, and VS Code restarts the
    extension host within seconds, so its first window read the bird before the new version could copy the mark in.
    So while the Agents part runs (Production only), it watches the extensions folder (or, where that can't be
    watched, lists it every 5 s) and copies the wanted icon over a newer version's `parts/agents/media/ai.svg` as it
    lands, waiting up to a minute for a folder still being unpacked; older versions and other extensions are left
    alone. And when a window still read the other icon as it started (its start had to write the file), it offers a
    reload once: "The company's icon shows after a reload." (or "The AI icon …" for the bird), with a Reload button.
    *(2026-12-02, approved: patch as it lands, and ask once when that was too late)*
  - *How it looks:* VS Code draws the shape in the bar's own colour, so the light and dark files would show alike:
    the light one is copied.
- **Teams and Jira in outline on the Activity Bar — Built (1.1.21)** *(Sean, 2026-11-29: "the
  teams icon in activity bar, can we just do 2 persons, outline draw like other icons in activity bar, no fill inside?
  remove the T."; for Jira, "can we also do outlined 3 arrows? if it's risky legally, do 2 arrows")*.
  - *Teams:* two people, the one behind shorter, as in the Teams logo (Sean: "can we do right person a little
    shorter? just like ms teams?"), and no T. The editor tabs kept the Teams-like icon in Teams purple until the
    next entry.
  - *The tabs too — Built (1.1.24)* *(Sean, 2026-12-01: "on the tabs in the main window, the icon still
    shows old one"; then "let's fix the icon for jira editor tab. show the 2 arrow icon that we built, leave
    confluence page's icon as it is")*. A Teams chat or channel tab shows the same two people, and a Jira ticket tab
    the two chevrons, where it had VS Code's own icon; a Confluence page's tab keeps VS Code's. A tab's icon is an
    image VS Code doesn't recolour for the theme, so each has two files, the lines in VS Code's own icon grey for each
    kind of theme (`#424242` light, `#c5c5c5` dark, as Repos' tabs have); Teams' purple one is gone *(my call: grey,
    like the other tabs' icons, not Teams purple)*. Each part's manifest test checks that they are its Activity Bar
    icon's shapes.
  - *Jira:* two chevrons pointing up and right. Three would copy the Jira logo, and Atlassian's brand guidelines say
    not to alter its logos or make one that resembles them, so it has two.
  - *How they're drawn:* lines 1.5 wide in the theme's colour on a 24 square, nothing filled in, like VS Code's own
    icons; each part's manifest test checks that. Sean picked both in a throwaway VS Code.
- **/tmp without asking — Built (1.1.21)** *(Sean, 2026-11-29: "/tmp folder should be allowed
  without asking, right? where can i say that? can it be installed from the installers?")*. Claude tabs read, edit
  and create files in /tmp's folders without a card, as in a Repos workspace's folders. Files directly in /tmp, its
  dot folders (until 1.1.25: *Dot folders without asking*, below), and commands in a tab working there still ask,
  and a link in it counts where it leads. A setting, `agents.permissions.tmp`, on by default, turns it off. No
  installer writes anything for it: Claude Code's own settings are left as they are, so a `claude` in a terminal
  goes on as before ([note 108](108-permissions.md#tmp)).
- **Dot folders without asking — Built (1.1.25)** *(Sean, 2026-12-01, of the Permissions page's "Covers every folder
  in /git whose name does not start with a dot …": "can we change the rule? do not exclude dot folders", then "but we
  have our own permission configuration screen and there we already disabled ask")*. A workspace's dot folders are
  covered as its other folders: a repository's `.git`, `.vscode` and `.claude`, a dot folder directly in `/git`, and
  /tmp's. A Claude tab writes there with "Edit and create files" on, without a card. Claude Code's own check of a
  write to such a file (a safety check, which no switch answered) is answered by the switches now, for `Write`,
  `Edit`, `MultiEdit` and `NotebookEdit`, when it is one of its two texts naming the file, the file is on its lists,
  and no link is on the way; its mods' and plugins' code, and a command's, still ask. That covers a repository's
  `lefthook.yml`, `.npmrc` and `.mcp.json` as well. Home's own dot folders (`~/.ssh`, `~/.claude`) and `~/Library`
  still ask *(my call, said to Sean before he chose)*, also where a link among them leads (a dotfiles repository's
  `ssh/.ssh`) and in any case, as does Claude Code's folder where the tab's `CLAUDE_CONFIG_DIR` puts it; the page of a
  workspace that is home, or holds it, says so. A hook or a task written there can run later with no card, which Sean
  was told ([note 108](108-permissions.md#cover)).
- **A working tab's icon spins — Built (1.1.22)** *(Sean, 2026-11-29: "does vscode have a way to
  indicate a tab is busy?", then "if spinning icon works, let's remove the ...")*. While a Claude or Codex tab's agent
  works, its icon is VS Code's own spinner (the theme icon `loading~spin`), and its vendor's or the company's icon
  comes back when the turn ends. The title no longer ends in `…`; the `●` of a tab waiting for the user stays. VS Code
  has no busy state for a tab, so the icon is the way: a throwaway VS Code 1.148 showed the spinner turning on a
  webview tab, and the icon switching back and forth.
- **A working tab draws the company's mark — Built (1.1.23)** *(Sean, 2026-11-30: "the chat tab, when a chat tab is
  busy, atm, we show a spinner, can we show more advanced icon, maybe an effect of drawing the [company's] icon?",
  then "the [company's] icon gets written, slowly [its first letter] then [its second], animated gif/svg or something
  if possible")*. While a tab whose icon is the company's mark works, its icon is the company's drawing of that mark,
  and the mark comes back when the turn ends. Any other working tab keeps the spinner.
  - *The file:* `icons.working`, beside `claude`, `codex` and `ai`: one file or `{ light, dark }`, an `.svg` only, since
    it moves. A bad entry is dropped with a note, as theirs is. The company draws its own mark: Agentic Works ships no
    company's mark, and only the company knows the order its strokes are written in.
  - *Which tabs:* one whose icon is the company's mark (`icons.claude`, or `icons.codex`). A tab showing a vendor's
    glyph, or any tab when the company names no working icon, keeps the spinner.
  - *A tab that starts working begins with the first letter* *(Sean: "yes", asked whether a tab that starts working
    should always begin with the first letter)*. VS Code draws a tab's icon as an image and runs one animation for each
    file, shared by every tab showing it; it drops a query on the file's link, so that is the same file. A tab that
    starts working would join the animation halfway, perhaps in its pause, when it looks like the idle mark. So it gets
    a new copy under a new name, in the Agents part's storage (`working-icons`), named after the window's extension
    host. A window's close removes the copies it made, and a window's start removes those of windows whose process is
    gone (`parts/agents/src/workingIcon.js`). In 1.1.23 each turn had a copy of its own, so two tabs drew out of step.
  - *Tabs draw in step — Built (1.1.24)* *(Sean, 2026-12-01: "the animating [company's] icon on the chat
    tabs, today the animation is not synchronized between multiple of them. synchronize them")*. The tabs drawing in a
    window all show one copy, so VS Code runs one animation for them. A tab that starts working gives them all a new
    copy, and they start over together with it *(my call: starting over keeps the first letter first for the new tab;
    joining the others midway would not)*. The copy goes when the last of them stops, is closed or moves to the
    sidebar. Tabs in two windows aren't in step: each window runs its own animations.
  - *Checked:* in a throwaway VS Code 1.148, an animated `.svg` played on a webview tab at 16 px, and a tab went from the
    still mark to the moving one and back. Two tabs on one file shared one animation, with or without a query on the
    link; a tab given its own copy started over.
  - *The look* is the company's file, not Agentic Works'. Of three mockups Sean picked the mark written over a faint copy
    of itself, its first letter then its second, a pause, a fade, about 5 seconds a round, so a tab still reads as the
    mark midway. The pulsing dot on the sidebar's tab strip stays; the orange ring on the chat's working line stayed
    until the line moved as its tab does (below). Then
    the pause went *(Sean, 2026-12-01: "the icon stay too long, making it harder to [tell] from static ones, as soon as
    the draw is complete, start fading away")*: the fade starts as the second letter ends, about 4 seconds a round. That
    too is the company's file.
- **The company's mark on a Claude tab only on the gateway; Claude's splash breathes — Built (1.1.32)**
  *(Sean, 2026-12-01: "atm, it always shows [company's] mark icon on the chat tabs as long as they are on
  claude. can we show claude icon if the mode is on sub or api? show the [company's] icon only on gw mode. and can we do
  claude icon animated as well")*. A Claude tab shows the company's mark (`icons.claude`), and its drawing while it
  works, only while the tab is on the gateway. On its subscription, on API / Bedrock, or following the window's setting
  (never the gateway), it shows Claude's own icon: still while it waits *(Sean: "for a tab that's not busy and on sub
  or api mode, it should show s[t]atic claude icon")*, breathing while it works. Codex tabs are as they were.
  - *Where:* the editor tab's icon, and the tab's badge in the sidebar's tab strip, which follows the route but doesn't
    move. Every other Claude badge keeps the company's mark: the New Claude Tab buttons, the + menu, the footer and the
    past-sessions list *(my call: they stand for Claude in the window, not for one tab's route)*.
  - *A switch shows at once:* putting a tab on or off the gateway in its footer changes its icon right away, even
    mid-turn, when its process only moves after the turn *(my call: the icon shows the choice, as the footer does)*.
  - *The breathing* *(Sean, first: "the splash(claude) changing, show me the animation first"; of four mockups, the
    rays breathing, the rays in turn, the terminal's spinner and the splash turning, he picked "A", the first)*: each
    ray pulls in toward the middle, to 45% of its length, and back out, each at its own time (rounds of 1.4 to 1.9
    seconds, their starts spread by the golden ratio), while the middle stays put. It is made as a tab starts working,
    from the installed Claude Code extension's icon (its activity bar `.svg`), so Agentic Works ships nothing of
    Claude's (`parts/agents/src/splashIcon.js`). The icon's one outline is split into rays: a tip is at least 60% as far
    out as the farthest point, two tips are one ray's unless the outline between them comes in to under 70% of the
    shorter, and a splash has five rays or more. The middle, inside the valleys between the rays, is drawn still; each
    ray is the outline clipped to it and squeezed toward its base, along the way it points.
  - *In step:* the file is named after what is in it, in the Agents part's storage (`working-icons`), so every
    working Claude tab in a window shows the one file and VS Code runs one animation for it. The tabs breathe in step,
    and a tab that starts working joins in *(my call: unlike the company's drawing, the breathing has no first letter
    to start from)*. Other windows show the same file, each running its own animation. The file stays: one for each
    icon Claude Code has had.
  - *When it can't:* Claude Code isn't installed, or its icon isn't one outline making a splash of rays (a stroke, a
    transform, a style of its own, fewer than five rays): a working tab spins, as before, and the log says why, once.
    Without Claude Code, a tab off the gateway shows its letter in the tab strip and no icon on its editor tab, never
    the company's mark *(my call)*.
  - *Checked:* from Claude Code 2.1.332's icon the splash has 12 rays, and in headless Chromium it breathes without a
    seam, as an image and as a CSS background (as VS Code shows a tab's icon), the two in step; it looks as mockup A
    did. Not yet seen on a VS Code tab.
- **The working line moves as its tab does, and its topic has no label — Built (works, not yet released)**
  *(Sean, 2026-12-02: "atm, after the spinner above the composer, the topic, it shows new topic:. do not show the new
  topic: and the spinner, replace with the animated claude or [company's] icons", then "atm, the topic is not merge,
  it's remove new topic:")*. While a turn runs, the working line above the message box starts with what the tab's
  editor tab shows while it works, in place of the orange ring: the company's mark being drawn, or Claude's splash
  breathing. Its topic shows without a label, and follows the conversation again.
  - *The icon:* the editor tab's own file, so the two move together: the window's copy of the company's drawing (a new
    one when a tab starts working, so the line starts over with the tab, its first letter first), or the one breathing
    file. The light or dark file goes with the theme (a light or high-contrast light theme takes the light one). The
    ring stays where nothing moves: red and still while the turn waits for an answer, grey and slow for background
    tasks between turns, and for a tab whose editor tab spins (a Codex tab showing ChatGPT's glyph, a gateway tab whose
    company file names no drawing, a Claude tab without Claude Code's splash). A file the page can't load leaves the
    ring till a new one comes *(my call)*. The pages may read the Agents part's `working-icons` folder and the folder of
    the company's drawing, as they read its marks' folder.
  - *In the sidebar,* which has no editor tab to keep in step with, a tab on the gateway draws the company's file
    itself, and one off it breathes *(my call)*.
  - *The topic:* Haiku had answered "New topic: merge works4 handoff", echoing its prompt's "reply with a new topic",
    and the label was kept. A label before the answer (`New topic:`, `**New topic:**`, `Topic:`, `New Topic -`, in any
    case) is left out now: SAME behind one is SAME, and a label alone is no topic. A topic kept with one comes back
    without it at the window's next start.
  - *Why it stuck:* asked again with the label in the current topic, about a message that was itself about "new
    topic:", Haiku answered SAME three times in three; with the label gone, a new topic ("composer spinner icons").
    And once in three it explained itself first and gave the topic on a line of its own at the end, which was thrown
    away as a sentence: such an answer is now read from its last line, when a blank line or a line ending as a sentence
    or a label does sets it apart (a topic broken over two lines stays one topic). The prompt is as it was *(my call:
    the answer is cleaned rather than the question changed)*.
  - *Checked:* the Agents tests (the page's, the host's and the topic's), and Haiku's own answers to the prompt the tab
    had sent, which are now read as the topics they meant. Not yet seen in VS Code.
- **A workspace line's icons, smaller and level — Built (1.1.22)** *(Sean, 2026-11-29: "the
  workspace list, the icons look big on the workspace lines, and the create new.../permission icons do not look
  aligned properly")*. In the Repos sidebar, a workspace line's folder, New Folder and shield were VS Code 1.148's
  codicons at VS Code's own 16 px, bigger than the panel's other icons. They are now drawn at about 14 px. New
  Folder's plus reaches its glyph's bottom right corner, which drew it a pixel lower than the shield beside it; each
  icon is now centred on its own middle, so the two are level. The shield is now VS Code 1.148's too, so the two are
  drawn alike. In a throwaway VS Code 1.148 the folder went from 14×12 px to 12×10, the size of the GitHub rows'
  icons, and New Folder and the shield had the same middle.
- **Confluence's section heads clear of their arrows — Built (1.1.22)** *(Sean, 2026-11-29:
  "the confluence page list, the first 2 nodes are cut from left side")*. On the Confluence side of the Jira and
  Confluence view, My pages and the space's page tree each have a head with an expand arrow, as a row has. When jay
  0.2.9 moved the ticket key closer to the arrow (an 8 px box with -3 px after it, made up by the row's 6 px gap), a
  head, which had no gap, began its name on its own arrow. A head now has the row's gap, so its arrow stands clear
  and its name starts where a top-level page's title does, as a throwaway VS Code 1.148 showed.
- **When a connection is lost — Surveyed, 2026-11-29; Stage 1 built (1.1.23)**
  *(Sean, 2026-11-29: "now per service that needs connection, when a connection is lost, what's the behavior? do we
  have an easy way to reconnect?")*.
  [Note 110](110-connections.md) holds, for each service, what happens when the network goes or a sign-in stops
  working, how to get it back by hand, and forty gaps. In short: Jira, Confluence, Teams and Pull Requests try again
  by themselves once the network is back, and Repos doesn't; each view's ⟳ is its own way back; nothing shows every
  service's state at once. The worst gaps: a Claude tab whose process has ended stays at Working… for good, and a
  Claude turn that failed says done. The same note holds a design, agreed from two mockups: one page for every
  connection, in Get started's look, that a view or a Claude tab links to when a connection has dropped *(Sean,
  2026-11-29: "do we want to have a single centralized page like the walk through page?
  for reconnecting/troubleshooting?")*. Stage 1 is built (works3): **Agentic Works: Connections** shows a row for
  each connection, with its state, why, what it stopped and what Sign In does, and **Check all**; the Teams, Jira,
  Pull Requests and Repos views link to it with **All connections…** while a connection is lost; each part answers
  the page's questions and signals a change. Gap 31 is fixed with it: a GitHub sign-in refreshes Repos. Stage 2, the
  Claude tabs' notes and link, and a tab picking a connection up again, is as designed and not built. The other gaps
  are as surveyed.
- **Its own icon in the dock — Built (1.1.22)** *(Sean, 2026-11-29: "is it possible to show AW
  icon on the dock, on linux?", "or [the company's] icon"; then "yes" to building it)*. On Linux, Agentic Works' own
  VS Code's windows showed under VS Code's icon in Ubuntu's dock. The launcher now starts VS Code with
  `SNAP_INSTANCE_NAME` set to its name's slug, so VS Code gives its windows a class of their own, and the desktop
  entry claims that class: the dock shows them under its own icon, apart from VS Code's. Agentic Works keeps the
  variable, and the `CHROME_DESKTOP` VS Code makes of it, from what it starts (its extension host; its terminals
  through VS Code and the installer's setting). An installer that replaces an older launcher while its VS Code runs
  says to quit it and start it again, as a reload isn't enough. `--icon` takes an SVG too, for a company's mark.
  Checked on Sean's screen with a trial entry; [note 107](107-own-vscode.md#the-dock-linux).
- **Get started comes back until it's finished — Built (0.5.8)** *(Sean, 2026-11-25: closing VS Code mid-walkthrough
  relaunched an empty window, "it becomes like this on next launch?"; and in a folder window too)*. The page isn't
  restored when VS Code restarts, the installer sets `workbench.startupEditor` to none, and an empty window starts with
  the side bar hidden. So each start, while a shown step is neither done nor Not Now'd, opens the Get started page and
  the Perch view as the first start does (not the PRs tab, which stays first-start only).
- **The prompt an answer is for, pinned — Built (0.5.9)** *(Sean, 2026-11-25: in the Perch tab "it's hard to see
  what the response is for"; "follow your scrolling")*. Ported from Perch 0.7.49 (its note 401): a strip above the
  transcript shows the prompt whose answer is at the top of the view, once its bubble has scrolled off; a long one
  shows its last two lines; a click goes to it.
- **Clearer pinned prompt; jay's own ticket tab; tabs kept off a gateway pinned later — Built (0.5.10)**
  *(Sean, 2026-11-25: the pinned prompt was "hard to notice" and "flickering"; "switch back to our own editor for jay
  by default, the one from confluence is ugly"; a subscription tab was answered by the gateway's model)*. The pinned strip is
  brighter with a focus-coloured edge and is only redrawn when its prompt changes (Perch 0.7.50). `jira.ticketView`
  defaults to `"jay"`. A subscription or API tab restarts on its own backend when `~/.claude/settings.json` gains or
  loses a gateway pin while it runs, since a running Claude Code takes up the file's new gateway (Perch 0.7.51).
- **Reactions in Teams — Built (0.5.11)** *(Sean, 2026-11-25: "the chirp does not have a way to tag with reaction";
  "full emoji pickers")*. A click on a reaction adds Sean's or takes it back; hovering a message shows six quick
  reactions and a picker with every emoji, a search, recent ones and a skin tone (parts/teams note 101, "Reacting").
  jay's ticket keys: someone else's in purple, unassigned ones plain, and closer to the expand arrow (jay 0.2.9).
- **Build's task count on the phase pill — Built (0.5.12)** *(ported from Perch 0.7.48, its note 203)*. In Build the
  pill reads "Build 5/9" and the card's Build row "Build — 5 of 9 tasks done", from the SDD ledger the session last
  named. Agentic Works' Get started tests no longer add "hello" sessions to the real session list: the test home keeps its own
  (`aw-test-reset`, outside this repo).
  The pinned prompt lies over the top of the transcript instead of taking its own space, so two prompts close
  together no longer flicker (ported from Perch 0.7.52).
- **Vendor buttons off the editor title bar — Built (0.5.13).** Claude Code and Codex each put an "open" button on
  every editor's title bar, Get started included. On a VS Code that has never been started, the installer's Icons step
  now hides them too, the way a right-click in the title bar does (note 102, step 6).
- **Send "Hello" — Built (0.5.14).** The Get started step that talks to Claude says to send "Hello" rather than "a message".
- **The email box: focused, with an example — Built (0.5.15).** *(Sean, 2026-11-25: "set focus to the email entry",
  "someone@… as background"; a witty name such as fledgling "may get the person confused")* The box is empty with
  `your.name@<domain>` in grey, takes the focus whenever the step opens, and a bare name gets `@<domain>` on Save.
  A company file can show its own format instead: `email.example` ("your.name for one company, but first.last for
  another"); a bad one is ignored with a note. A state refresh no longer moves steps that are already in place,
  which took the focus out of a box being typed in.
- **A company's own words in a step's details — Built (0.5.16).** *(Sean, 2026-11-25: at his company a newcomer makes
  their own GitHub account, then asks its git admins for access; "how will it work with the walkthrough?")* The
  GitHub step ticks on any `gh` login, so a new account signs in at once; repo access is the admins' and shows only as
  an empty PRs tab. The company file's optional `notes` puts the company's own text first in a step's details (keyed
  as `steps` is), rendered by the same escaping renderer. Git runs over HTTPS with gh's sign-in
  (`--git-protocol https`), so no SSH key is needed for the walkthrough.
- **"Hello" typed in the talk step's new tab — Built (0.5.17).** *(Sean, 2026-11-25: "can we type in hello to the
  perch tab and set focus?")* Get started opens the talk step's tab (the gateway tab, Open Claude Tab, New Claude Tab,
  New Codex Tab) with `{ fill: 'Hello' }`; Agents' `perch.openGatewayTab`, `perch.newClaude` and `perch.newCodex` take
  it as the new tab's prefill, which the page types in the box with the focus there, so Enter sends it. A tab already
  open is only shown, nothing typed; any other argument (a menu's URI) opens an empty tab.
- **GitHub's sign-in without a terminal — Built (0.5.18).** *(Sean, 2026-11-25, at the terminal's "Authenticate Git
  with your GitHub credentials? (Y/n)": "do we have to use the terminal? no way to make it easier?")* gh run with no
  terminal and no input asks nothing (checked with gh 2.45): it prints a one-time code and GitHub's device page and
  waits. `src/githubSignIn.js` runs it (argv, `GH_PROMPT_DISABLED=1`, `GH_BROWSER=true` so gh opens nothing itself),
  reads the code, and once gh is done runs `gh auth setup-git` (that question's yes). The step shows the code with
  **Copy code & open** (only GitHub's own device page is opened) and **Cancel**, as Teams' step does; a failure leaves
  gh's last line, never the code; the code's 15 minutes run out with "try again". One sign-in at a time, shared by the
  page and **Agentic Works: Sign In to GitHub** (which shows the code in a notification). Not VS Code's own GitHub sign-in:
  its token belongs to VS Code's app, which can revoke it on sign-out and which a company's GitHub organization would
  have to approve on its own.
- **GitHub's sign-in reads gh's newer line, and says when it can't read one — Built (1.1.14).** *(Sean, 2026-11-28,
  at Get started on a Mac: "starting github signin .... it hangs with the message")* The step stayed on "Starting
  GitHub's sign-in…" for as long as the code lived, with nothing to press.
  - **Why.** gh from 2.101 copies the code to the clipboard itself, where it can, and words its line "One-time code
    (XXXX-XXXX) copied to clipboard" (when the copy fails: "Failed to copy one-time code to clipboard", the reason,
    then the older "First copy your one-time code: XXXX-XXXX"). 1.1.13 read the older wording only: it never had a code
    to show, while gh waited on one. Homebrew's gh on a Mac is new enough; the 2.45 this was built with isn't.
  - **Now** the code is the first one on a line that says "one-time code", however the line goes on, with or without
    colour escapes around it. Only a code of GitHub's own shape counts, four and four with no more of it before or
    after: a longer one is never cut down to that *(my call: **Copy code & open** would put a wrong code over the
    right one gh copied)*.
  - **The next rewording** *(Sean, 2026-11-28: "yes to all", to the step saying so)*. gh prints the code's line before
    GitHub's page. Once the page is in its output with no code read, the sign-in is in a phase of its own, `nocode`,
    and the step says "This page couldn't read the code gh printed. gh may have copied it for you: open GitHub and
    paste it there. If that doesn't work, cancel and run gh auth login in a terminal.", with **Open GitHub** (GitHub's
    device page alone; the clipboard is left to gh) and **Cancel**. **Agentic Works: Sign In to GitHub** says the same
    in a notification. The log gets one line that it happened, never gh's output. A code that comes after all is shown
    as usual. A failure in that phase gives none of gh's lines as its reason *(my call: which line holds the code
    isn't known)*.
  - **Cancel while it starts** *(my call; the step above needs it too)*: to 1.1.13 a sign-in that had shown no code
    could only be waited out, 16 minutes.
  - **Checked.** Each test watched failing first. The class against gh itself on Linux, 2.106.0 with a clipboard tool
    on the PATH (the wording a Mac gets), with none, and with colour forced on, and 2.45.0: the code read within a
    quarter of a second each time, never by way of `nocode`. Not tried: the sign-in to its end on a Mac, which needs
    the code approved on GitHub; gh's failure lines and `gh auth status` with colour forced on; in the command's
    notification, a code that comes after "couldn't read" gets no second notification (Open GitHub there still opens
    GitHub's page).
  - **A test file that stopped early.** `test/githubSignIn.test.js` ended at its expiry test, two tests short, with
    exit 0: node ends once nothing is left to wait on, and the code's own timer doesn't hold it up. That test now holds
    node up itself, and the file fails a run that ends before its last test *(my call)*. The parts' own test folders
    weren't looked at for the same.
- **Teams' sign-in code opens where the company's other sign-ins are — Built (1.1.15).** *(Sean, 2026-11-28, at Get
  started on a Mac, of the gateway and Teams steps: "…repeat code pasting flow twice?"; then "let's do the fix you
  suggest first, and test again")* The gateway step signs in to Microsoft in the company's key helper's browser, which
  stays signed in. The Teams step's code went to the default browser, where Microsoft asked for the sign-in again.
  - **Now** a company file can name `teams.codeCommand`, a program that opens Microsoft's code page in a browser the
    company's other sign-ins share. **Copy code & open** copies the code and runs the program (`src/codeCommand.js`):
    the page's URL is its last argument, and the code is in `AGENTIC_WORKS_DEVICE_CODE`, never on its command line, with
    the email step's `env`. It runs with no shell and no input or output, in a process group of its own. It is stopped
    once the code stops waiting (signed in, cancelled or run out), and after 20 minutes at most. One at a time: another
    click while it runs for that code copies the code only.
  - **When it can't** (no program, or an exit other than 0 or 2, 2 being the window closed): Microsoft's page opens in
    the browser as before, with the code on the clipboard, and the log says why, never the code. The step shows the
    code and Copy code & open as before, so pasting still works if the program can't fill the code in *(my call)*.
  - **Not covered:** Teams' own sign-in outside the page (its view and its notification) still opens the default
    browser.
  - **Checked.** Each test watched failing first: the section's values and its notes; Copy code & open running a real
    program (its arguments, its environment, stopped once the code stops waiting), and opening the browser when the
    program isn't there. A company's program (a Playwright browser in its own profile) run headless on Microsoft's
    real page, with a code made for it and left unused: the code filled in and Next pressed. Microsoft now gives
    `https://login.microsoft.com/device` as the page. Not tried before the release: the sign-in to its end.
- **Files open in tabs of their own, and the editor area keeps its place when its last file closes — Built
  (1.1.16).** *(Sean, 2026-11-28, in the profile on a Mac: "when i open a file, the middle window show only the file,
  replacing the old file with it"; "is it possible to keep the layout with explorer, the middle editor window and the
  right chat window? when the last file in the middle is closed, the right chat window expands to the middle
  section"; then "yes to both")* The first is VS Code's preview tab: a file opened with one click takes the place of
  the one opened before it, unless that one was edited. The second is VS Code closing a group once its last tab
  closes, so the Claude tab's group took the whole editor area.
  - **Now** the installer writes `"workbench.editor.enablePreview": false` and `"workbench.editor.closeEmptyGroups":
    false` into the profile's settings, each only when it isn't set (note 102), so a rerun brings them to a profile
    made before. VS Code reads them without a restart.
  - **A new Claude tab with none open** goes into the right-most group when that group is empty and isn't the only one
    (Agents' `column()`); otherwise beside, as before. With empty groups kept, the group the last Claude tab left
    stays, empty and still locked (`workbench.editor.autoLockGroups`), and VS Code puts a tab opened beside past a
    locked group into a new one: a third column, then a fourth.
  - **Not possible:** a Get started tab that can't be closed. VS Code has no way for an extension to keep a tab open.
  - **Not covered:** a group closed on purpose (Close Group) goes, as before, and the next Claude tab opens beside, like
    the first one.
  - **Checked.** Each test watched failing first: the two settings written, and a value the user set kept; the new
    tab's column with the right-most group empty, all groups empty, one group, and a file in the right-most group. In
    a throwaway VS Code (1.129; the Mac has 1.148) with empty groups kept, a file open, the Claude tab closed and a
    new one opened: 1.1.15 put it in a third column, and in a fourth once everything was closed; 1.1.16 put it back on
    the right both times.
- **Tooltips are the page's own — Built (1.1.17).** *(Sean, 2026-11-28, in the profile on a Mac: "i see there are no
  tooltips showing up from perch session window"; "renmae this session or fork tooltips, they work fine on linux";
  then the page's own, on Linux too)* The Agents page's tooltips were the system's, from each element's `title`. VS
  Code 1.148 on the Mac showed none; 1.129 on Linux did. Whether the Mac or the newer VS Code makes the difference
  isn't known; the page's own tooltips depend on neither.
  - **Now** the page draws the tooltip from the `title` of what the pointer is on, in VS Code's hover colours, below it
    (above when there's no room) and inside the page. It shows after half a second, at once when the pointer moves
    straight on from one tooltip to the next, and goes on a click, a key or a scroll. While the pointer is on it, the
    element's `title` waits in `data-tip`, so the system's doesn't show as well, and comes back once the pointer
    leaves; a title the page changes meanwhile is the one shown. The chat tab and the session list are the same page,
    so both have them.
  - **Not covered:** keyboard focus shows no tooltip, as before. Perch on its own (its own repo) isn't changed.
  - **Checked.** The page test watched failing first: Rename's tooltip after the wait, Fork's at once straight after,
    the row's on two lines, a click hiding it with the title still aside, the title back once the pointer goes, and a
    title changed under the pointer. In a throwaway VS Code (1.129, Linux) with the pointer on the session list's
    refresh button: the page's tooltip, "Read the lists again", under the button, and no system one. Not tried before
    the release: the Mac.
- **A VS Code of its own, on Linux — Built (1.1.19)** *(Sean, 2026-11-29: "i don't want ppl to lose vscode";
  "forget about mac for now, let's build it to run enough on ubuntu")*. The website's installer on Linux puts Agentic
  Works into a VS Code of its own (own settings, extensions and shared-data folders), with a command and an app-launcher
  icon; the user's own VS Code is not touched. Design: note 107; installer steps: note 102. macOS stays as 1.1.18.
- **A Claude tab locks only its own group, and a renamed chat keeps its name — Built (1.1.20).**
  - **The lock** *(Sean, 2026-11-29: "clicked a teams chat, why did it open in a new window?"; "stop it coming
    back")*. A Teams chat opened into a third column because the empty middle group was locked. A Claude tab, as
    it was made, locked the group VS Code had active when the command ran, which could be Get started's: the tab is
    active before VS Code has put it in a group and told the tab API. Get started closed, its group stayed, empty and
    locked. Now the host locks only when the active group's active tab is the panel's own, in its column (the Agents
    part's note 104, "Locking the editor group").
  - **The name** *(Sean, 2026-11-29: a fork renamed `works2` had its old name a turn later)*. A tab with a running
    process names its session through that process (the SDK's `rename_session`), and a named tab gives its record
    the name again at the end of a turn if the record has lost it (the Agents part's note 104).
  - **Checked.** The host test watched failing first for the lock: a new tab locks nothing while the tab API shows
    another tab active, and does once its own is; the existing lock test's groups name their active tab, as VS Code's
    do. `make test` passes. Both changes ran in Sean's own window before the release, put in by hand.
  - **Also in this release:** note 108, a design for what agent tabs may do without asking, per folder (not built).
- **Per-folder permissions for Claude tabs, and works2's side bar and tabs — Built (1.1.21).** *(Sean, 2026-11-29:
  "can we rather release works and start from installing new version?")*
  - **Permissions** ([note 108](108-permissions.md), stage 1, PR #4). A shield on each workspace line in the Repos side
    bar opens that workspace's Permissions tab, one switch per kind of action; what the switches allow, a Claude tab
    does without asking, and writes a line in the chat in place of a card. Since PR #4: a search of home asks, and a
    search naming no folder is judged as one of the tab's own folder; a file tool's write in a repository's dot
    folders asks; and /tmp's folders (*/tmp without asking*, above).
  - **The side bar and tabs** (works2). The Agents side bar is titled AI, with no Stop or Sessions… on its title bar,
    and each Claude backend keeps its own model and effort. Repos uses VS Code's own folder icons, a workspace's
    Remove leads its row, and Hide Owner shows an open eye. A repo's tab is named for the repo alone, with its path and
    branch on a line under the name, and reads again what it shows once that is over a minute old. The PRs part says
    "waiting for GitHub" while GitHub works out a PR's merge state.
  - **Also in this release:** the company's mark on the AI activity bar, Teams and Jira in outline, and /tmp without
    asking (their entries, above); the installer hides the panel's Debug Console tab with the icons; note 109, a
    design for a repo tab's branch and its commits (not built).
  - **Checked.** `make test` and the installer's tests pass on the release commit. The code ran in Sean's own window
    before the release, put in by hand.
- **A repo tab's branch and its commits, and its own icon in the dock — Built (1.1.22).** *(Sean, 2026-11-29: "merge
  all to main, push, release")*
  - **A repo tab's branch and its commits** ([note 109](109-repo-branch-and-commits.md), works2). A branch on a repo
    tab's row of links, kept per repo, decides which PRs the tab lists (those into it) and which commits; a second
    link, Commits, lists the branch's commits, each with a page like a PR's. The PR's or commit's page in front is
    what a chat is told you are looking at. The repo line's button reads "PRs and Commits" ("Commits" with the PRs
    part off).
  - **Its own icon in the dock** (Linux; its entry, above). A VS Code of its own started by an older launcher shows
    under VS Code's icon until it is quit and started again, and this release's installer says so.
  - **Also in this release:** a working tab's icon spins, a workspace line's icons are smaller and level, and
    Confluence's section heads stand clear of their arrows (their entries, above); note 107's design for its own
    picture, a copy of the program (parked, not built).
  - **Checked.** `make test`, the installer's tests and `make release-test` pass on the release commit.
- **Open chat — Built (1.1.31)** *(Sean, 2026-12-01; [note 111](111-open-chat.md), stage 1, works4)*. A
  footer with **Open chat** on a Teams chat or channel, a Jira ticket, a Confluence page, a PR and a commit opens the
  item's one Claude chat, or makes it, and sends it a prompt for the newest thing on the item, through the Agents
  part's `perch.openItemChat`.
- **Where agents' instructions come from — Surveyed, 2026-12-02; recommendation 1 built and merged (PR #5), not yet
  released**
  *(Sean, 2026-12-02: "check what we have put and where they should come from")*. [Note 113](113-agent-instructions.md)
  lists what Claude and Codex read on Sean's desktop, who put each one there, and whether Agentic Works, the company
  layer or the user should ship it. In short: the Jira and Confluence lines in `~/.claude/CLAUDE.md` and the
  PR-origin hook are Agentic Works' and were added by hand; the Teams line was missing, and was added by hand the same
  day; Codex reads none of the lines; the company's Teams skill already comes through the company file. The
  recommendation: Agentic Works ships the three lines as a skill of its own, through its skills pass, so Claude and
  Codex both get them. Its design, with PRs and commits too, is agreed with Sean in what it's for, what it covers, how
  the agent behaves and what switching a part off does (it deletes the part's copies). Sean approved it, with
  uninstalling removing the skill and the copies too. It is built and merged into main (PR #5), not yet released, with
  its acceptance round still to run; see [note 113](113-agent-instructions.md#built).
- **The company's address in git, and a page for every connection — Built (1.1.23).** *(Sean, 2026-12-01: "one
  release publish", for one release with both)*
  - **The company's address in git** (its entry, above). With the company file's `email.gitOrgs`, each Save in the
    email step has git commit as the saved address in those organizations' repos, and makes it git's default when git
    has no address; a line under the email box says what git does with it. An address saved before this release has
    git set from it once, at a start.
  - **Connections** ([note 110](110-connections.md), stage 1, works3; *When a connection is lost*, above). **Agentic
    Works: Connections** shows a row for each connection, with its state, why, what it stopped and what Sign In does,
    and **Check all**; the Teams, Jira, Pull Requests and Repos views link to it with **All connections…** while a
    connection is lost.
  - **Also in this release:** a working tab draws the company's mark (works2; its entry, above); tests leave the
    home's skills and Get started request alone, after a `make test` removed a company's skill from the machine it ran
    on (*Skills from the company file* and *A request file opens Get started once*, above).
  - **Checked.** `make test`, the installer's tests and `make release-test` pass on the release commit.
- **Its own icon, and on the Marketplace — Built (1.1.18).** *(Sean, 2026-11-29: "publish it"; of four drafts, "B")*
  The Marketplace refused 1.1.17: "The extension icon is too similar to an existing icon". Agentic Works used the
  Agents part's icon, which is Perch's, and Perch is listed there already.
  - **Now** the extension's icon is `media/icon.png`, a white centre joined to five coloured dots, one per part, on a
    dark square; the parts keep theirs. The publisher `agenticworks` was made on the Marketplace for it.
  - **Also in this release**, merged before it: a repo's tab with its open PRs and a PR's page (stage 1 of note 106);
    Markdown files open rendered, with Edit and Preview on the tab row (note 105); a "no" stops the session and a
    waiting card is docked over the message box (note 103); the Repos panel's sections and sticky scroll (note 104).
  - **Checked.** The manifest test watched failing first: the icon is not a part's, and is a 128×128 PNG.
- **The pinned prompt looks like the prompt — Built (1.0.2)** *(Sean, 2026-11-27, on the strip over an answer: "the
  following user prompt is still not quite obvious"; "check how claude code cli in vscode or cursor do")*. Claude Code
  (2.1.332) pins the turn's own prompt bubble, unchanged, at the top while its answer scrolls, over a band that fades
  into the answer, and labels nothing. The strip here was a smaller, full-width grey card showing the prompt's last two
  lines, which didn't read as the prompt. Now it is a copy of the bubble that was sent: the bubble's tint, border, shape
  and size, on the right, from the prompt's start, three whole lines at most, over a band of the page's colour
  (`--page-bg`: the sidebar's or the editor's) that fades into the answer. It still lies over the transcript, so
  nothing flickers, and a click still goes to the prompt. *(Kept the overlay rather than true sticky, which would group
  the transcript into turns: my call.)*
- **Get a key says what it is doing, can be cancelled, and survives a reload — Built (1.0.3)** *(Sean, 2026-11-27,
  after a fetch on the saved sign-in looked dead: "the button is doing nothing now"; "yes" to a clearer wait, Cancel,
  and remembering a running fetch)*. The helper's stderr lines are its progress: the Agents part keeps the last one
  (its `name:` prefix dropped, anything key-shaped masked), and Get started asks for it every second
  (`keyStatus` → `gatewayKeyStatus {running, progress}`) and adds it to the step's line as a sentence ("Getting your
  <gateway> key… Sign in in the window that opened."). While it runs the button reads **Getting a key…** and is
  disabled, and **Cancel** beside it sends `cancelKey`, which stops the helper's process group and answers the run
  with "Cancelled." (no trace written); **Try again** and the manual way follow, as for any failure. The state's
  `claude.keyRunning` tells a page opened or reloaded mid-run that a key is being fetched; the page only takes
  *running* from it, so a state sent before a run's answer can't end that run early *(my call)*. The gateway panel
  keeps its own waiting text, without Cancel *(my call: Get started is where the wait was missed)*.
- **A step for the secret check — Built (1.0.4)** *(Sean, 2026-11-27: "agenticworks support secret checks on user
  prompts, right? can we have a step before [the code search] step?"; "by default it should be turned on")*. The Agents
  part's check (note 110 in parts/agents) runs before every message and is on by default, but no one heard of it until
  it fired. **Check messages for secrets** comes just before **Search your code by meaning**, in both orders, while the
  Agents part is on. It says whether the check is on (`agents.secretCheck.enabled`, unset is on), and its details list
  what it catches and the four ways through for a value that only looks like a key: Send anyway, Not a secret (its hash
  kept for good), Off for this repo, and `agents.secretCheck.ignore` for a whole format. The same check also covers what
  agents' tools return, [note 112](112-secret-check-tool-output.md).
  - On: **Keep it on**. Off: **Turn it on** and **Not Now**; when this workspace's settings turned it off (Off for this
    repo), the step says so. No off button *(Sean: on by default)*.
  - **Turn it on** removes a `false` at the user and workspace levels, so the default holds, rather than writing
    `true` *(my call: a user who never set it keeps no setting)*. A folder's own `false` in a multi-root workspace is
    left; **Agents: Turn the Secret Check On for This Folder** is for that.
  - Done only when a button is pressed, not from the setting, so the step is read once even though the check is
    already on *(my call)*. `notes.secrets` gives the company's own text; the name isn't the company file's to change,
    like the code search step's *(my call)*. Not added to VS Code's walkthrough *(my call: Get started is the page
    people use)*.
- **Gannet as the Repos part — Built (1.1.0)** *(Sean, 2026-11-27: "lets get the gannet merged to agentic works, just
  like teams or jira"; the id `repos`, "we can also have bitbucket later")*. Gannet came in with its history under
  `parts/repos`, as the others did. The part is **Repos** rather than GitHub so a Bitbucket host can join it later
  without a rename *(my call)*. As for the others: settings `gannet.*` → `repos.*`, carried over once; commands
  "Gannet: …" → "Repos: …" and its messages say Repos; command, view, container (`gannet`, titled GitHub) and
  globalState ids, the `gannet:` file scheme and the `gannet-credential` helper keep their names. The installer
  uninstalls a standalone Gannet with the other four. Agentic Works' VS Code floor rose to 1.94, Gannet's.
  - Gannet keeps its per-machine state in files in its global storage, not globalState: `machine.json` (the
    directories, the checkouts it knows, new folders), the `gannet-credential` shim and the token sockets. The part
    uses Agentic Works' own global storage, directly (no subfolder), since the part's code and tests assume a store
    of its own *(my call)*.
  - VS Code deletes an extension's global storage folder when it uninstalls it (`postUninstall` in its
    `extensionLifecycle.ts`), so the standalone's `machine.json` and its shim are gone once Gannet is. The installer
    copies `machine.json` into Agentic Works' global storage before it uninstalls Gannet, unless one is there. The part
    also copies it on its first start if the standalone is still installed (the sibling folder `seanahn.gannet`) and
    this store has none.
  - Repos the standalone checked out name its shim in their `.git/config`. Once, after writing its own shim, the part
    finds the checkouts it knows (from that `machine.json`) whose helper names the standalone's shim, and sets them up
    again with this store's shim and their login, as a new checkout would be *(my call: edit those repos' config, not
    recreate a folder of an uninstalled extension)*. `repos.checkoutsRepointed` in `machine.json` records it. A
    checkout the standalone didn't record, or every one when Gannet was uninstalled by hand, falls back to git's own
    sign-in until checked out again or added to gh. `src/standalone.js`.
  - The retired `gannet.checkoutFolder`, which only the one-time move to directories reads, is still read under its
    old name *(my call)*. The Recent list (globalState) starts empty, as other parts' stored state did.
- **A terminal on first start — Built (1.1.1)** *(Sean, 2026-11-27: the test VS Code sometimes showed no terminal
  area; asked "open the panel once at first start?", "yes")*. VS Code remembers the bottom panel per window and folder,
  and a fresh one may start with it closed; nothing in Agentic Works hides it. On the very first start, after the PRs
  tab, Agentic Works runs `workbench.action.terminal.focus`, which opens the panel on Terminal and starts a shell if
  there is none; the Get started page and the Perch view open after it, so they end up in front. Only once: later
  starts leave the panel as VS Code remembers it *(my call: Terminal is the tab shown, PRs one click away)*.
- **Default directories for Repos — Built (1.1.1)** *(Sean, 2026-11-27: "add /Users/<you>/ as default, unless you see
  some repos under different directory, for instance /Users/<you>/code"; "the same with linux … unless /git folder is
  used for git repos")*. Once per machine, when its list is empty (a new machine, not one carried over from Gannet),
  Repos adds the directories that hold git repos (a folder with at least one child that has `.git`): `/git` on Linux,
  then the folders one level under home, by name, skipping hidden ones and `~/Library`; then home itself if a repo
  sits directly in it. When none hold repos, home alone. `repos.directoriesDefaulted` in `machine.json` records it,
  so a directory removed from the list (its ×, **Remove from List**) stays removed. *(my calls: one level deep; /git
  built in on Linux rather than in the company file, since Sean's rule is for Linux generally; the first-checkout
  question, asked only when the list is empty, still offers `~/github`.)* `defaultDirectories` in
  `parts/repos/src/workspaces.js`.
- **On macOS, Repos doesn't look into the folders macOS guards — Built (1.1.13)** *(Sean, 2026-11-28: "yes fix and do
  all", after a first run on a Mac that showed no terminal and no Get started)*. The listing above reads each folder
  under home with `fs.readdirSync`, on the extension host's main thread, and macOS holds a read of some of them.
  - **Desktop, Documents, Downloads.** macOS asks the person before an app may read them ("... would like to access
    files in your Desktop folder"), and the read waits for the answer. On a Mac that had never been asked, the first
    start stopped there: every extension frozen ("Extension host is unresponsive"), no terminal, no Get started, until
    three prompts were answered, and they came with no word of why. In 1.1.1–1.1.12.
  - **Movies, Music.** Found while checking the fix on the Mac before the release: with those three passed over, the
    listing went on to `~/Movies`, which macOS guards with its media library service (`~/Music` the same). In one
    start both reads were answered at once. In the next two the listing of Movies never returned: the open failed as
    "interrupted" (`ls ~/Movies` over ssh said "Interrupted system call" just then), Node retries that without end,
    and each retry asked macOS again, about a hundred times a second, with no prompt on screen, until macOS restarted
    its own sandbox daemon. What decides between the two wasn't found.
  - **Now**, on macOS, the six folders it makes for a person's own files are passed over, not even listed: Desktop,
    Documents, Downloads, Movies, Music, Pictures *(my call for Pictures: it wasn't seen to hold a read; it holds the
    Photos library and is the same kind of folder)*. Someone who keeps repos in one (`~/Documents/GitHub`) adds it
    with **Add Workspace** (the +), and macOS asks then, of a person who has just asked for it. Elsewhere they are
    folders like any other.
  - **What still reads there.** The scan of a listed directory reads `<child>/.git/config` for each child; for the six
    that is a file that isn't there, which macOS doesn't guard (seen: "not there" at once, no request); a `stat`
    inside one isn't held either. One of them that is itself a git checkout would be read, and macOS would ask at that
    start *(left: rare)*.
  - **Checked.** The unit test wraps `fs.readdirSync`: on `darwin` none of the six is listed or returned, on `linux`
    all are; watched failing first, for the three and again for the other three. On the Mac (macOS 26.4), with VS
    Code's answers forgotten (`tccutil reset All com.microsoft.VSCode`) and the part's state put back to "never
    listed", the installed 1.1.12 with only `workspaces.js` swapped: 1.1.12's own file, the Desktop prompt 2 s after
    the start, the extension host unresponsive, its main thread in `uv_fs_scandir`; the new file, the list made, the
    checkouts found, and not one privacy request for VS Code in macOS's log. Then with the release itself, installed
    by a company's setup on the Mac reset to no VS Code, VS Code's answers forgotten, nobody at its screen: Get
    started's request taken 20 s after VS Code started, first start recorded as done, and in macOS's log, read at
    every level, no request for any of the six folders and no prompt. *(The check before the release read the log's
    upper level after the flood of requests above, so it rested on less than it seemed; see the next point. The one
    with the release shows the same.)*
  - **How to see it without the screen** (over ssh), within a few minutes of the start: `log show --start "<date
    time>" --info --debug --style compact --predicate 'subsystem == "com.apple.TCC"'`. Two lines per request stay for
    some minutes, at the log's lower level: the asking process's `SEND: … function=TCCAccessRequest,
    service=kTCCService…` (for a file read the asker is `sandboxd`), and the privacy service's `REQUEST_MSG`, which
    names the service and, in its audit token, the pid of the process the request is about (`ps` says which that is).
    A guarded read by an extension shows as `SystemPolicyAllFiles` and, 40 ms on, the folder's own service
    (`SystemPolicyDesktopFolder`, `…MediaLibrary`), both for the pid of VS Code's extension host. The service's own
    lines say more (`AUTHREQ_CTX` the service asked, `AUTHREQ_PROMPTING` a prompt up, `AUTHREQ_RESULT` the answer,
    and only `AUTHREQ_ATTRIBUTION` the app, so they are joined by `msgID`), but after the flood above they were gone
    from the log within a minute or two on the test Mac *(why wasn't found)*: read without `--info --debug`, or late,
    the log shows nothing, whatever happened. At any start of VS Code macOS's own Dock and `siriknowledged` ask too;
    those requests are about them, not VS Code. `sample <extension host pid> 2` shows the main thread in
    `uv_fs_scandir`. A prompt outlives the process that asked.
  - **Left.** The listing is still synchronous: a folder that answers slowly holds every extension for that long, once
    per machine (on the test Mac 6 s: a `stat` under an automount point nothing answers for). Not changed.
- **The side bar follows Get started — Built (1.1.1)** *(Sean, 2026-11-27: "show the relevant explorer … as we move
  through walkthrough … when github connection is done switch … to gannet, when everything's done, switch back to
  gannet"; "i meant when the walkthrough finishes")*. While the page is open, a step that becomes done shows its part's
  view container: Sign in to GitHub → Repos (`gannet`), Connect Claude and Talk → Perch, Sign in to Teams → Teams,
  Connect Jira and Confluence → Jira & Confluence; the others have no view of their own and switch nothing. When the
  walkthrough is finished (every shown step done or Not Now'd) the side bar shows Repos instead. Then the page is
  revealed again with focus, so the keyboard stays in it. *(my calls: only a step really done (its signal), not
  Not Now; nothing for steps done before the page first showed its state, so opening the page or restarting VS Code
  never moves the side bar; nothing for a part that is off.)*
- **A refused gateway key is said — Built** *(Sean, 2026-11-27: "Hello" in the first Claude tab only showed Working…;
  the gateway had answered every request 401 "Key is blocked", and Claude Code retried for three minutes)*. The relay
  reads the body of a 401 or 403 as it passes (the response still reaches Claude Code unchanged) and gives the tab the
  gateway's reason, to its first sentence, with token-like words hidden. The first refusal of a turn stops the turn,
  puts the message back in the box, and leaves a note: "The gateway refused this tab's key (401: …). Get a new key,
  then send the message again.", with **Get a Key** (the gateway panel) and **Leave the Gateway**. *(my calls: once a
  turn; 429 and 5xx are not refusals and keep Claude Code's own retrying.)*
- **The side bar says Repos — Built** *(Sean, 2026-11-27, "yes, do that")*. The Repos part's view container was still
  titled GitHub, from the standalone Gannet; it shows repos, GitHub's now and other hosts' later.
- **The installer opens VS Code only on a first install — Built (1.1.3)** *(Sean, 2026-11-27: "when i close the works
  and starts again, it does not remember the layout anymore"; "i don't want my remote ssh one to seclab affected")*.
  Causes: the installer opened `code --new-window`, an empty window whose layout VS Code doesn't keep, and a VS Code
  still running (any window, a Remote one too) never restores windows on a new start. VS Code keeps each folder's and
  workspace's layout itself, so opening it again brings it back. Now:
  - a first install (no Agentic Works before) ends with a plain `code`, which brings back any windows VS Code had;
  - an update or a repair opens nothing; when VS Code is open the summary says "Reload your local VS Code windows to
    use Agentic Works X; Remote windows aren't affected." (a Remote window runs its extensions on its host, which the
    installer never touches);
  - only when the standalone extensions go (they'd clash with Agentic Works in a local window), and VS Code is open, it
    asks once to close the local windows (a Remote window can stay) and press Enter, then goes on.
  *(1.1.2 waited up to three times and said Remote windows could stay, but a Remote window is the same app here
  (`pgrep -x code`; on macOS the app bundle's path) and can't be told apart, so it asked again while one was open.)*
- **The installer's `--profile <name>` — Built (1.1.9)** *(Sean, 2026-11-27: "can we hide it? show only what we
  agreed on")*. A company's installer can put Agentic Works in a VS Code profile of its own, beside the
  user's: the extensions (`code --profile`), the settings and the icon layout go into that profile, and the user's own
  profile is left as it is. The Profile step runs before any extension goes in, and a failure stops the run, so nothing
  lands in the user's profile.
  - VS Code closed: the helper (`vscode-profile <name>`) adds the profile to `storage.json` and makes its folder, with
    the user's settings, keybindings, tasks and snippets copied in.
  - VS Code open: it rewrites `storage.json` from memory, losing a profile written beside it (tried), so a window is
    opened on the name, which makes it; once `storage.json` lists it (up to 30 s), the user's files are copied in
    where the profile's own are blank (`--fill`).
  - A name is letters, digits, spaces, dots, dashes and underscores, up to 40.
  - Each profile has its own state, so it starts with a fresh walkthrough.
- **The installer's Profile step brings Apple's Command Line Tools — Built (1.1.13)** *(Sean, 2026-11-28: "yes fix and
  do all")*. A Mac with VS Code installed, no Homebrew and no Command Line Tools: its python3 is Apple's placeholder
  (run, it opens Apple's install dialog and does nothing), `--profile` needs python3, and the Profile step comes
  before the git step, the one that asked for the tools. The run stopped at "✗ Profile …: python3 is not installed",
  and every later step with it. Now the Profile step brings the tools, then goes on:
  - with Homebrew, whose installer brings them with nothing to answer, when this run installs Homebrew anyway (no
    `brew`, no `gh`, the GitHub step not skipped);
  - else with Apple's own installer window, waited for as the git step does;
  - when Homebrew can't be installed the step fails with Homebrew's reason, and no Apple window follows.
  *(my calls: those three; without `--profile` the git step still asks Apple and the GitHub step installs Homebrew
  after; Settings and Icons still skip when python3 doesn't run.)* Checked with stand-ins only: taking the tools off
  a real Mac needs its password. Note 102, step 2a.
- **The window that makes the profile opens trusted, with Get started — Built (1.1.12)** *(Sean, 2026-11-28: "still
  2 new vscode instances", the new one in Restricted Mode showing VS Code's own walkthrough)*. With VS Code open, the
  window opened on `--folder` came up in Restricted Mode: a running VS Code reads its trusted folders only when it
  starts, so a folder trusted beside it doesn't count yet. Agentic Works is off in Restricted Mode, so Get started
  couldn't show, and VS Code showed its own walkthrough.
  - `--trust-folder` (with `--folder`; a usage error without): that window opens with `--disable-workspace-trust`, so
    not in Restricted Mode. For a setup that made the folder itself, and trusts it for VS Code's later starts.
  - That window also gets `--skip-welcome`: none of VS Code's own walkthroughs.
  - Both only when the `code` call will be taken by a VS Code already running. That one takes a second call's options
    for the window it opens and no other; one being started would take them for its own window and every window opened
    from inside it until it quits. *(Corrected 2026-11-28, after the release, which said "for every window until it
    quits": a window that a later `code` call opens gets that call's options, whatever VS Code was started with. Note
    102, *Which options a window gets*. The installer's and the tests' comments say it right from 1.1.13.)*
  - VS Code's own test for that is a socket. Its main process listens on one named after the user data folder and the
    first four characters of its version: `$XDG_RUNTIME_DIR/vscode-<sha256 of the folder, 8 hex>-1.12-main.sock` on
    Linux for 1.129, `<folder>/1.12-main.sock` on macOS or with no `XDG_RUNTIME_DIR`. `code` connects to it, and starts
    a VS Code when nothing answers. So the installer asks `code --version` (which starts nothing), and the helper's
    `vscode-running --code-version <version>` connects to that socket, in the installer's own environment. No version,
    nothing answering, or `VSCODE_PORTABLE`, `VSCODE_APPDATA` or `VSCODE_DEV` set (other data): the window opens as
    before, with neither option.
  - Not `code.lock`, which a first version of this read (a live process called `code` named in it) *(review,
    2026-11-28)*. The lock outlives a crash, and says nothing of which `code` reaches the VS Code alive: with a newer
    `code` on disk (1.129 running, 1.130 installed) or another `XDG_RUNTIME_DIR`, `code` starts a second VS Code
    beside the first, and that one would have taken the options for its own window and those opened from inside it.
    *(Seen with another `XDG_RUNTIME_DIR`. The newer `code` follows from the socket's name and is in the helper's
    tests; there is no such version to try yet. Corrected 2026-11-28: this said "(seen)" of both.)*
  - The profile's settings in time: the window reads its settings.json about half a second after `code` is called and
    watches the file from about a second in; one written in between isn't applied until it is written again (VS Code
    1.129). So `code` runs behind while the helper (`vscode-profile <name> --fill --look --wait <seconds>`) puts the
    user's settings and the look into the profile's folder the moment VS Code makes it, and the Settings step writes
    the file once more (`vscode-settings --rewrite <seconds>`), not before the window has had 10 s
    (`AGENTIC_WORKS_INSTALL_SETTLE`).
  - The helper finds VS Code's User folder as VS Code does: on Linux `$XDG_CONFIG_HOME/Code/User` when that is set. It
    read `~/.config` whatever that said, so the settings went where VS Code didn't look. Gannet's `machine.json` is
    looked for there too.
  - `--skip settings` keeps the look out of the profile as it is made, too. `AGENTIC_WORKS_INSTALL_SETTLE=08` no longer
    ends the run (bash took it for a bad octal number).
  - Checked under Xvfb with VS Code 1.129.1 and throwaway homes. VS Code open: one new window, on the folder, not
    restricted, Get started showing, the look there from the start. VS Code closed: one window, the same, VS Code
    started with neither option. A lock left naming another process: the same. VS Code open but out of `code`'s reach
    (another `XDG_RUNTIME_DIR`): neither option in any process.
  - Left: workspace trust stays off in that window until VS Code restarts or the window opens another folder, so a
    folder added to its workspace meanwhile isn't asked about either (checked: `code --add`). Should VS Code quit in
    the moment between the check and the launch, the options would hold for the VS Code that starts: its own window
    and those opened from inside it.
  - Left: a VS Code out of `code`'s reach. `code` starts a second one on the same data, as before this release; in the
    run above that ended with the extension missing from the profile. The installer can't tell it from a lock a crash
    left (where all goes well), so it says nothing.
  - Left: the snap's VS Code is given a runtime folder of its own, so the helper should find no socket and the window
    open with neither option, as before (not tried). A portable VS Code (a `data` folder beside it) keeps other data
    than the installer writes to. macOS: the socket's place is from VS Code's code, not tried on a Mac.
  - Left: the Icons step is still skipped while VS Code runs. The user's snippets aren't copied where VS Code made the
    profile's snippets folder first.
  - How VS Code's instances, windows, profiles and trusted folders work, with sequence diagrams, and what each
    release from 1.1.9 changed: note 102, *A profile of its own, and how VS Code's instances work* *(added
    2026-11-28)*.
- **No VS Code welcome in the window that makes the profile — Built (1.1.11)** *(Sean, 2026-11-28: two "Welcome to
  VS Code" Copilot sign-ins; "we already turned offf the copilot. check how it came back")*. With VS Code open, the
  window that makes the profile starts before the profile has its settings (`chat.disableAIFeatures` among them); on
  VS Code's very first launch it showed VS Code's first-launch welcome, a Copilot sign-in. That welcome is read only
  from the user's own settings.json, whatever the profile.
  - The helper's `vscode-no-onboarding` adds `"workbench.welcomePage.experimentalOnboarding": false` there; a file
    with comments, or not plain UTF-8 JSON, is left alone. The installer runs it just before that window, only then.
  - Checked under Xvfb with a throwaway home: the welcome shows without the line and not with it.
  - Left then: in that window the profile's other settings arrived after it started, so the chat panel or VS Code's own
    walkthrough could still show there once. 1.1.12 puts them in as VS Code makes the profile.
- **One window when VS Code is open: `--folder` and `--window-mark` — Built (1.1.10)** *(Sean, 2026-11-27: "it
  started 2 new vscode, first one looks good, second one has trust issue")*. With VS Code open, `--profile` opens a
  window on the name to make the profile; a company's setup that then opened its own folder made a second window.
  - `--folder <dir>` (absolute, there): that window opens on the folder.
  - `--window-mark <file>` (absolute): made when the run opened a window, so the setup around it opens no other.
  - The installer's own open at the end of a first install is left out when it opened that window.
  - Agentic Works starts in that window as soon as it's installed, so the setup puts what it reads when it starts
    (the company file, its skills, the Get started request) there before running the installer.
- **The first terminal in the folder the installer was run in — Built (1.1.9)** *(Sean, 2026-11-27: "the current
  directory in terminal, can it be the original directory?")*. The request file may hold
  `{"terminalCwd": "<absolute folder>"}`; when it names a folder that's there, the first start's terminal opens in it,
  else the usual one.
- **That tab is empty when Talk is done — Built (1.1.8)** *(Sean, 2026-11-27: "do not enter hello message for the
  case")*. The first run's gateway tab has "Hello" typed in only while Talk to the gateway isn't done; someone who has
  talked to it gets an empty tab.
- **A company installer's first run: a terminal, and a chat tab when the gateway works — Built (1.1.7)** *(Sean,
  2026-11-27: "if it's first time, and if the ai gateway's connection is already there, it should open a chat tab, and
  if it's first time, the terminal should always open")*. When the request file is claimed, the start opens a terminal
  as the very first start does, and Get started opens a Claude tab on the gateway with "Hello" typed in once the key is
  known to work, even with Talk done, the tab opened before, or other Perch tabs open (an open gateway tab is shown
  instead). A refused key or no gateway: no tab, and the usual flow (Get a key, then the tab).
- **The gateway's key is checked with the gateway — Built (1.1.6)** *(Sean, 2026-11-27: Get started showed Connect and
  Talk to the company gateway done while the saved key was blocked; "how do we check if the connection is there")*.
  Before, the gateway was "ready" when its file had an address and a key, and nothing asked the gateway.
  - The Agents part asks the gateway (`GET /v1/models`, the key in a header) once per key a window, at start and when
    the file changes. Accepted: ready. Refused (401/403): not ready, and `perch.gatewayRefused` holds the gateway's
    reason (its first sentence without "Authentication Error, "; never the key), or true without one. Not reachable
    (offline, a gateway error): ready, since that says nothing about the key. While it is asked, not ready.
  - A key just saved by the gateway form or Get a key was checked then and isn't asked about again. A tab's 401/403
    asks again, so Get started learns of a key revoked while the window is open.
  - Get started, on a refusal: Connect and Talk are no longer done, the record that the talk step's tab opened is
    cleared, and the Connect step says "<gateway> refused your saved key (<reason>). Get a key to replace it." Once a
    key works, the tab opens by itself with "Hello" typed in, as for someone new (unless a Perch tab is open: then
    Open Claude Tab).
  - Get started's steps column is narrower (300–440px, was 680px) and its details get up to 640px; they stack only
    below 760px (Sean: "the description becomes so squeezed").
  - With a company gateway, Talk is ticked by `perch.gatewayAnswered` (a Claude tab on the gateway had a turn answered),
    no longer by a message sent, which may have been refused.
- **A request file opens Get started once — Built (1.1.5)** *(Sean, 2026-11-27: a new user of a company's setup goes
  through the walkthrough; "there will be some file under user's home directory that tells if it's first time use")*.
  A company's installer leaves `~/.config/agentic-works/open-get-started` (`AGENTIC_WORKS_GET_STARTED_REQUEST`
  overrides it) before opening VS Code on its first run. At start, the first window claims it by renaming it away and
  deleting it, then opens Get started and the Perch view as for steps left, even when every step is done. Only one
  window shows it; later starts follow the steps as before. Under the test harness
  (`AGENTIC_WORKS_TEST_HARNESS_STRICT_GH`) a start claims none but the file a test names, so a test run never takes an
  installer's request from the home *(2026-11-30, with the skills pass's guard)*.
- **A Cursor `code` command is never taken for VS Code — Built (1.1.4)** *(Sean, 2026-11-27: "if he was using cursor
  beforehand, what will be the experience?")*. Cursor can put its own `code` on the PATH so `code .` opens Cursor; the
  installer took it for VS Code, put Agentic Works into Cursor and its settings into VS Code's file, which Cursor doesn't
  read. Now `find_code` walks every `code` on the PATH and passes over one that lives, or links, under a Cursor folder
  (the path, lowercased, has `/cursor`); with VS Code there too it uses VS Code's and says "The code command on your PATH
  opens Cursor; Agentic Works uses VS Code's own."; with only Cursor it installs VS Code as for anyone without it. Cursor
  is never run. A folder of one's own named `cursor…` holding a `code` would be passed over too; judged unlikely.
  `works` does the same: it runs the installer with `--no-open` and opens VS Code itself only when Agentic Works
  wasn't installed before.
  - **Checked for real, 2026-11-28** *(Sean: "most ppl use cursor, so cursor is installed mostly. will the … show
    the walk through properly?")*, with 1.1.13 on a Mac (Apple silicon, macOS 26.4) that has Cursor installed and
    running and no VS Code, through a company's setup, over ssh. With no `code` command, and with a `code` first on
    the PATH that links to Cursor's own CLI: the line above is said, VS Code is installed beside Cursor, one VS Code
    window opens with Get started. No process of Cursor's started during the run (its processes listed about four
    times a second), the listing of its extensions folder and its settings files unchanged.
  - **Found: Homebrew won't install VS Code over a `code` in its own bin folder.** `brew install --cask
    visual-studio-code` moves the app in, stops at "It seems there is already a Binary at '<prefix>/bin/code'" and
    removes the app again; the VS Code step fails with its advice to download VS Code, and no extension goes in.
    Homebrew's bin folder is `/usr/local/bin` on an Intel Mac, which is where Cursor puts its `code`: so an Intel Mac
    with Cursor's `code` command and no VS Code. On Apple silicon it is `/opt/homebrew/bin`, and Cursor's `code` is no
    obstacle. Reproduced on the Apple-silicon Mac with a link to Cursor's CLI put at `/opt/homebrew/bin/code`
    (Homebrew 7.0.17); no Intel Mac was at hand. The way out the step's message gives was tried and works: VS Code
    from the download put into Applications, the setup run again, "VS Code (already)", Get started shown.
  - **Found: `code` can change hands.** After the install, a new terminal's `code` opens VS Code where it opened
    Cursor, whenever VS Code's comes first on the PATH: Homebrew's folder ahead of `/usr/local/bin` (its `brew
    shellenv` line in the login profile, which the Homebrew step adds too), or the "code on the PATH" block (VS Code
    from the download: seen). With Homebrew's folder last on the PATH, `code` stayed Cursor's. `cursor` opens Cursor
    either way.
  - **Both changed — Built (1.1.14)** *(Sean, 2026-11-28: "yes to all")*, where `code` opens Cursor as the PATH
    stands: a Cursor `code` comes before any of VS Code's, which is what `find_code` notes. On macOS the cask is then
    installed with `--no-binaries`: Homebrew links no `code` into its bin folder, so it has nothing to stop at and
    nothing of VS Code's comes before Cursor's; the installer finds VS Code's CLI inside the app. And on any system
    the "code on the PATH" step adds nothing, for the run or for new terminals: "– code on the PATH: your code command
    opens Cursor; left as it is", on every run, also once the profile has Agentic Works' block from the Claude step.
    The installer runs VS Code's CLI by its full path throughout. With VS Code's `code` first and Cursor's further
    down the PATH, nothing changes.
    - Checked for real, 2026-11-28, before the release: the installer and the .vsix as built for 1.1.14, run by a
      company's setup over ssh on the same Mac (Cursor installed and running, no VS Code, Homebrew 7.0.17), twice,
      each from a reset. With the link to Cursor's CLI at `/opt/homebrew/bin/code`, where 1.1.13 failed: "✓ VS Code
      (installed)", and the link is still Cursor's. With that link in a folder of its own, first on the PATH: no
      `code` in Homebrew's bin folder afterwards. In both: "– code on the PATH: your code command opens Cursor; left
      as it is", Agentic Works 1.1.14 in the profile, none of the installer's blocks in `~/.zprofile`, exit code 0,
      one VS Code window on the folder, the request for Get started taken; a new login shell's `code` is Cursor's
      where Cursor's is on its PATH and none otherwise, so VS Code is opened from the Dock or by the company's own
      command, not by `code`; Cursor's main process, the listing of its extensions folder and its settings files as
      before the runs.
    - Not covered: a Mac set up by 1.1.13 or before keeps the block that put VS Code's folder first (to give `code`
      back to Cursor, take the lines from `# added by agentic-works-install` to `# end agentic-works-install` out of
      `~/.zprofile`); a later `brew reinstall --cask visual-studio-code` or `brew upgrade --greedy` links `code`
      again, or on an Intel Mac stops at Cursor's; a `code` in Homebrew's bin folder that isn't on the PATH of the
      shell the installer runs in still stops the cask.
  - Not tried: the command typed into Cursor's own terminal (not reachable over ssh; the installer reads neither
    `TERM_PROGRAM` nor the `VSCODE_GIT_*` variables an editor's terminal sets); an Intel Mac itself; macOS before
    12.3, which has no `readlink -f`, so a `code` that is a link into Cursor would be told only by the link's own
    path.

## Left to the builder

- Where each part's media lives and how its asset paths are resolved under `<part>/` (29 uses of
  `extensionUri`/`asAbsolutePath` across chirp, jay and kestrel).
- Whether each part's `vscodeStub.js` / `test/stubs.js` stays separate or is shared.

## Verification

What was asked:

- `make test` green; a fresh window with Agentic Works and none of the four standalone extensions shows the Perch,
  Teams and Jira & Confluence icons and the PRs panel tab; each part works as its standalone did.
- Turning each part off hides its icon or tab and its commands at once, and stops its polling; turning it on
  brings it back without a reload.
- A part made to throw at start leaves the other three working, with one notification.
- `git log -- parts/perch/src/extension.js` in Agentic Works shows Perch's full history (since the rename:
  `git log --follow -- parts/agents/src/extension.js`).
- A throwaway fifth part (a folder with `part.json` and one view) appears with its own switch after `make
  manifest`, with no other file edited.

What was found (2026-11-23):

  - **0.3.3, from Sean's first-time run with his company's own app:** listing chirp's scopes stopped at "Need
    admin approval" over one the app lacks (`User.ReadBasic.All`; it has `User.Read.All`), since the tenant lets no
    user consent. With a company app chirp now asks for `https://graph.microsoft.com/.default` (plus
    `offline_access` for the sign-in code): exactly what the app was approved for, never a consent prompt. Channels
    are then tried, as with a token file, and a 403 turns them off.
- **History:** after the filter-repo import every source commit of a part's file is in Agentic Works' log of it
  (commit counts 194 / 35 / 21 / 42 for Perch, chirp, jay, kestrel; identical trees and blobs); `make test`'s
  import test checks it against the imported commits.
- **Fifth part:** a throwaway `parts/zz-demo/` (part.json, a view container, a view, a command) got its switch
  `agenticWorks.demo.enabled` after the four, its view gated on it and its command in the palette gated too, and the
  loader found it, with only `package.json` regenerated. The first run failed one of Agentic Works' own tests, which
  listed the four parts by hand; the tests now take the parts from `parts/`, and with the demo present `make
  manifest && make test` passes with nothing but `package.json` and the new folder changed. After removing it,
  `make manifest` gives a byte-identical `package.json`.
- **Live run** (Sean; a separate VS Code 1.129 profile; Agentic Works symlinked by `make install`): a Perch tab ran a
  Claude turn (the vendors' programs were found); the Perch explorer showed the Settings row and the gear; both
  opened Settings filtered to Agentic Works with the four switches first; Teams switched off and on again, its icon back;
  first start opened the PRs panel, which listed a real open PR; Agentic Works' output log stayed empty (no part failure,
  no serializer warning). The settings sections and the first-start PRs tab were added during this run.
- **Not checked live:** the Teams and Jira & Confluence views' content, the PRs and Jira switches, a part made to
  throw (covered by the loader's tests only), and tabs restored across a part that is off at startup (covered by
  the loader's and the parts' tests only).

## Parked

- Perch's `host.test.js` fails now and then in a full `make test` (a background session reported as `duplicate`, not
  `background`); it passes on its own and on a rerun (seen twice, 2026-11-24).
- The loader ignores `needs` at runtime: the manifest build checks that it names parts, and no part uses it.
- chirp and jay reopen their saved tabs after 4 seconds even where VS Code chose not to restore them (the cost
  of their tab lists, accepted).
- While Perch's stop question is open the setting already reads off, so Perch's sidebar hides; on Cancel the icon
  returns but the sidebar does not refocus Perch. One click; no data lost.
- chirp's and jay's tab lists match unrevived tabs by title: two tabs with one title (chirp's "Teams chat" before
  its list loads) can drop the wrong entry, and an unrevived tab moved between groups goes to the end of the list.
