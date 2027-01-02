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
- A public product, on the Marketplace in time; a company can layer its own installer on top. *(Sean)* It was on the
  Marketplace from 1.1.18 to 1.1.37, unpublished on 2026-12-11 (*Its own icon, and on the Marketplace*, in the
  follow-ups); it is installed with the installer's one line, or a release's `.vsix`.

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
and their settings, commands and views; they are retired once Agentic Works is complete. *(Sean)* *(Since 2026-11-23
the settings and the Command Palette's titles are named for what each part does, `agents.*` and "Agents: …"; the ids of
commands and views stay: see* Renamed parts and settings *below.)*

| what | value |
|---|---|
| name in prose | Agentic Works |
| extension id | `agenticworks.agentic-works` (`name` `agentic-works`, `publisher` `agenticworks`) *(my call)* |
| settings, commands, walkthrough, context keys, stored state | prefix `agenticWorks.` (e.g. `agenticWorks.agents.enabled`, `agenticWorks.getStarted`) *(my call)* |
| environment variables | `AGENTIC_WORKS_*` (e.g. `AGENTIC_WORKS_COMPANY_FILE`) *(my call)* |
| config folder | `~/.config/agentic-works/`: `company.json`, `skills.json`, `tokens/`, `anthropic-key`, `gateway-key`, and more since (`own-skills-2.json`, `skill-choices.json`, `profiles/` among them) *(my call)* |
| installer | `installer/agentic-works-install.sh` with `installer/agentic-works-install-helper` inlined; release asset `agentic-works-install.sh`; `.vsix` `agentic-works-<version>.vsix` *(my call)* |
| repo | `agenticworks-cloud/agentic-works`, transferred from Sean's own account so history, releases and redirects stay; local `/git/agentic-works` *(Sean)*. Since 2026-12-10 that repo is the private `agenticworks-cloud/awp`, where work is pushed, and `agenticworks-cloud/agentic-works` is a new public one, which gets each merge once its review has passed ([note 910](910-repo.going-public.md#repos)) |
| install | `curl -fsSL https://agenticworks.cloud/install | bash` *(Sean)*, served by the org Pages repo `agenticworks-cloud/agenticworks-cloud.github.io` with the custom domain `agenticworks.cloud` (registered at GoDaddy); each release copies its installer there as `install`, since 2026-12-21 through a PR that changes `site/install` in this repo, which Publish then copies there ([note 930](930-site.through-review.md#the-shape)) |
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
view and file with their own name, so **nothing collides**. They talk today through commands (among them kestrel →
`perch.openPrSession`, `perch.findPrSession`, `perch.notePrMerged`, `perch.insertText`; Perch → `jay.activeIssueFile`,
`jay.activePageFile` and jay's page types; Perch, chirp and the Email and Repos parts → `jay.linkRules`, then
`jay.openTicket` and `jay.openPage` for a link to Jira) and through files, in `~/.chirp` and `~/.jay` until 1.1.47 and
in `~/.cache/agentic-works` since ([note 131](131-folders-under-one-name.md)).

## How it is made

### The repo

`/git/agentic-works`, pushed to `github.com/agenticworks-cloud/awp` (private), whose reviewed merges Publish copies to
`github.com/agenticworks-cloud/agentic-works` (public, like Perch; the pushes went there until 2026-12-10:
[note 910](910-repo.going-public.md#repos)). Each repo is imported once with
a temporary clone of its `main` (kestrel's `master`) rewritten with `git filter-repo --to-subdirectory-filter
parts/<name>` and merged with `--allow-unrelated-histories`, keeping full history, under `parts/<name>/`, so `git
log` and `git blame` work on the `parts/` paths (a first import that left each file with a one-commit log under its
new path was redone this way). Commit
SHAs inside Agentic Works differ from the originals'; messages, authors and dates are kept. The layout
is built so that **a future part is one more folder** under `parts/`, with nothing else edited by hand *(Sean)*. Today
a new part with a side bar view also needs its container in `src/sideBar.js` (`CONTAINERS`) and `src/extension.js`
(`SIDE_BAR_PARTS`):

```
agentic-works/
  package.json            GENERATED from the parts (checked in); never edited by hand
  agentic-works.json      what it starts from: the name, the version, the icon
  agentic-works.contributes.json   Agentic Works' own commands, menus and walkthrough, merged into it
  src/                    Agentic Works itself: the part loader, the on/off switches, shared services between parts
  parts/
    agents/         part.json  package.json  src/  media/  test/          (imported as parts/perch, plus part.json)
    email/          part.json  …                                        (new, never a standalone extension)
    jira/           part.json  …                                        (parts/jay)
    pull-requests/  part.json  …                                        (parts/kestrel)
    repos/          part.json  …                                        (Gannet, added 1.1.0)
    teams/          part.json  …                                        (parts/chirp)
  scripts/                build-manifest.js; the checks of a release, and Agentic Works Audio's own release
  installer/, site/       the installer (note 810), and the files of agenticworks.cloud (note 930)
  skills/, media/, test/  Agentic Works' own skills (note 250), its icons and step texts, its tests
  .github/                the pull requests' review and scans, and Publish (notes 910 and 911)
  docs/notes/             the notes, a part's too, by area; 000-notes.md is their index (this is 101)
  Makefile                manifest, test (Agentic Works + every part), install / package / release
```

**`parts/<name>/part.json`** describes a part to Agentic Works:

```json
{ "id": "teams", "title": "Teams", "entry": "src/extension.js", "needs": [] }
```

`id` names its switch (`agenticWorks.<id>.enabled`) and the context key `agenticWorks.<id>.failed` Agentic Works sets when it fails to start; `title` is what settings and messages call it;
`entry` exports the part's `activate` (and `deactivate`); `needs` lists parts it cannot work without, and
`make manifest` checks that each names a part. Only Email has one, `["teams"]`, as it signs in with Teams' sign-in
([note 320](320-email.design.md)); every other link tolerates the other part being absent. The part keeps its own
`package.json` for its `contributes` block (and, for Perch and Email, their npm dependencies), as today.

After the import, development happens in Agentic Works; nothing is synced back. *(Sean: the four are retired eventually.)*
**Before the import:** Perch's `feat/phase-green` and chirp's `attachment-note` land on their `main`. *(Sean)*
Perch's stale `fix/gateway-opus-thinking-effort` (2026-10-23) stays behind.

### One manifest, generated, ids unchanged

VS Code reads only a static root `package.json`, so `scripts/build-manifest.js` (`make manifest`) builds it from
the parts: it reads every `parts/*/part.json` and that part's `package.json`, and writes the root manifest with

- the union of the parts' `contributes` blocks, with **every id kept**: `perch.*`, `chirp.*`, `jay.*`,
  `kestrel.*` commands (the settings were renamed later: *Renamed parts and settings*), the `perch`, `chirp` and
  `jay` activity-bar containers and the `kestrel` panel container, the webview types (`perch.session`,
  `chirp.conversation`, `jay.ticket`, `jay.page`); since then Repos' `gannet.*` and Email's `pigeon.*` too. So the
  user's settings keep working and an installer's activity-bar layout (which hides and orders containers by id) does not
  change, plus Agentic Works' own from `agentic-works.contributes.json`: `agenticWorks.openSettings` at first, now its
  other commands, the walkthrough and two default settings ([note 105](105-markdown.md)) as well;
- `when: config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed` added to each part's views, menu entries (the Command
  Palette's included) and keybindings, combined with any `when` the part already has (view containers take no
  `when`: VS Code hides one whose views are all hidden). `!agenticWorks.off` came with it on 2026-12-24
  ([a folder VS Code doesn't trust](#a-folder-vs-code-doesnt-trust-2026-12-24));
- one `agenticWorks.<id>.enabled` setting per part, `true` by default, titled from `part.json`, collected in a first
  settings section titled Agentic Works (switches in part order, so they list before everything else, then, since
  1.1.51, Agentic Works' own settings: `OWN_SETTINGS` in the script,
  [note 822](822-company.publishing-the-file.md)), followed by one settings section per part titled from `part.json`,
  holding that part's own settings;
- the union of activation events and of npm dependencies (Perch's Claude Agent SDK and Codex SDK, Email's parse5),
  which move into Agentic Works' `package.json` and `.vsix`; a part's code finds them through Node's normal lookup from
  its own folder (`parts/agents/`);
- Perch's `extensionPack` (Agentic Works Audio, Claude Code, ChatGPT). Agentic Works Audio stays a separate companion,
  since it must run on the user's own machine when VS Code is attached to a remote. *(my call)*

It **fails** on any id two parts both contribute, on a part without `part.json`, and on a `needs` that names no
part. A test checks that the checked-in manifest equals a fresh build, so a part's change without `make
manifest` fails the tests rather than shipping a stale manifest. Agentic Works' own identity (name, version,
publisher, icon, `extensionKind: ["workspace"]` so it runs beside the code over Remote-SSH, categories AI and Chat)
lives in a small `agentic-works.json` the script starts from. *(my call; extensionKind and categories: build)*

### Parts, and switching them

One setting per part, all `true` by default: today `agenticWorks.agents.enabled`, `agenticWorks.email.enabled`,
`agenticWorks.jira.enabled`, `agenticWorks.pullRequests.enabled`, `agenticWorks.repos.enabled`,
`agenticWorks.teams.enabled` *(ids: my call; `agents`: Sean)*. Agentic Works' loader finds the parts by reading the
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
  notification with "Show Log", and Agentic Works' output channel) and left off for this window; the others run.
- A part's own background work (chirp's and kestrel's pollers, jay's mirror, Perch's timers) must stop with the
  part. Where a part keeps a timer outside its subscriptions today (Perch's `linkTimer`, `firstStartTimer`,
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
container), so the bottom panel, closed on a fresh profile, shows it, then a terminal beside it (since 1.1.1: *A
terminal on first start*, in the follow-ups); the Get started page (below); and last the side bar
on Perch's view (`workbench.view.extension.perch`, while Agents is on), since a fresh window can start with the side
bar closed and, with the activity bar on top, the part icons are then hidden with it *(Sean, after the first
installer run, 2026-11-24)*. Opened first, the Perch view gave way to Explorer in that run, so it goes last. It runs
after the parts have started, is not awaited by `activate`, and has no setting. Whatever happens (PRs off or failed,
the command failing, which is logged to the Agentic Works output channel) `agenticWorks.firstStart.done` is then
recorded in the base context's `globalState`, so it never happens again, but for two cases in the follow-ups: while a
Get started step is left, each start opens the page and the Perch view (*Get started comes back until it's finished*),
and an installer can ask for them and a terminal once (*A request file opens Get started once*). The Agents part's own
`agents.firstStart.openClaudeTab` (was `perch.…`) stays separate, for installers. It opens the one tab of the agent
that can answer *(Sean, 2026-11-24)*: since 1.1.34 a Claude tab on the Claude profile last used when that is ready, else
a Codex tab on the Codex profile last used when that is, else a Claude tab with no profile, which offers to add one
(`chooseFirstTab`, [note 230](230-profiles.how-a-tab-connects.md#new-tabs)); placed as before, beside the page, 70/30
until 2026-12-29 and half each since (*Half the window for the first run's chat*, in the follow-ups). The setting keeps
its name (note 252).

After the PRs tab, the same first start opens Agentic Works' **Get started** page *(0.5.0; it replaced opening the
walkthrough)*, a webview editor tab (`agenticWorks.getStarted`) in `src/getStarted.js`; a failure is logged like the
PRs tab's. **Agentic Works: Get Started** opens it again. Each step's controls are in the page, and no step opens
another panel. A step shows while its part is on and not failed, unless `agenticWorks.getStarted.stepsOff` leaves it out
(since 1.1.51, [note 822](822-company.publishing-the-file.md)); the first not-done step is open, the others closed with
their tick, and a step once done stays done (globalState `agenticWorks.getStarted.done`), but for Connect Claude's with
a company gateway, which a refused key undoes. The order and each step's signal:

| Step | Shown | Done when |
|---|---|---|
| Sign in to <the profile> (`steps.signIn`; `companySignIn`) | company file's `signIn`; Agents on | `perch.companySignedIn`, or Not Now |
| Connect Claude (the company's `steps.gateway` name with a gateway) | Agents on | `perch.gatewayReady` or `perch.claudeConnected`, or Not Now |
| Sign in to GitHub | with a company file after Connect Claude, else fifth; Pull Requests on | `kestrel.signedIn` |
| Connect <the tool's name>, a step for each tool (`tool:<its id>`) | company file lists the tool (`mcpServers`) | the tool's row is connected, or Not Now |
| Sign in to Teams | Teams on, and no tool's step standing for it | `chirp.signedIn` |
| Connect Jira and Confluence | Jira on, and no tool's step standing for it | `jay.signedIn` |
| Search your code by meaning | Agents on | the codebase search choice, or Not Now |
| Choose your parts | always | a switch, Done or All settings |

*Since 2026-12-13, finished once, finished for good:* once every step the user's parts call for has been done or Not
Now'd, the machine records the walkthrough finished (`~/.config/agentic-works/get-started-finished`), and no start in
any app or profile there opens the page by itself again, whatever a step's mark says later (*Get started, finished
once, finished for good*, in the follow-ups). *Since 2026-12-26 a link under the steps records it with steps left: I'm
done for now, in the follow-ups.*

*Since 2026-12-18 there is no Talk step (Talk to Claude or Codex, `steps.talk`, done by `perch.messageSent`), on the
page or in VS Code's walkthrough: No talk step, in the follow-ups.* *Since 2026-12-21 there is no secrets step
either: A step for the secret check, in the follow-ups.* The email and skill pack steps came later (in the follow-ups
too). With a company file the order is email, the company's sign-in, Claude, GitHub, skill pack, the tools in the file's
order, Teams, Jira, code, parts, the sign-in only when the file names its profile (`signIn`); GitHub was first, before
the email, until 2026-12-19 ([note 821](821-company.two-claude-profiles.md)), and until 2026-12-24 one step, Connect
your tools, held every tool (*Each of the company's tools is a step of its own*, in the follow-ups). Without one it is
Claude, skill pack, Teams, Jira, GitHub, code, parts.
VS Code's walkthrough is kept as the fallback on the Welcome page. It is Agentic Works' own
(`contributes.walkthroughs` in agentic-works.contributes.json, the one contribution point only Agentic Works may use),
so it also sits on VS Code's Welcome page; **Agentic Works: Get Started** opened it until 0.5.0, and opens the page
above since. Its steps, each shown only while its part is switched on and started
(`when: config.agenticWorks.<id>.enabled && !agenticWorks.<id>.failed`; Connect
your tools only with a company file that lists MCP servers, `when: agenticWorks.companyTools`), have a button and a short
page (media/walkthrough/*.md). Their text is static: whatever depends on the company file is in a panel, not a step.
In order (the walkthrough's steps, which the page above replaces at first start):

| Step | Button | Done when |
|---|---|---|
| Sign in to your company's Claude (only with `agenticWorks.companySignIn`, a company file's `signIn`; step `companySignIn`) *(note 821)* | Sign In (`agenticWorks.companySignIn`, hidden: the Agents part's `perch.companySignIn`), or Not Now (`agenticWorks.companySignInNotNow`, hidden) | the company's sign-in profile is signed in (`perch.companySignedIn`), or Not Now runs |
| Connect Claude | Connect Claude (Agents: Connect Claude…, a panel of the ways Claude can run: the company's gateway only, else an LLM gateway, a Claude subscription, an Anthropic API key or AWS Bedrock; no Codex only since 0.4.3), or Not Now (`agenticWorks.connectClaudeNotNow`, hidden from the palette) | Claude is connected (`perch.claudeConnected`), or Not Now runs. It replaced 0.3's Use an LLM gateway (optional) step and its `agenticWorks.gatewayNotNow` *(0.4)* |
| Sign in to GitHub, after Connect Claude (only with `agenticWorks.company`; step `githubFirst`) *(0.4.3; first until 2026-12-19, note 821)* | Agentic Works: Sign In to GitHub | as the later Sign in to GitHub step, which a company file hides (`!agenticWorks.company`): a server's `install` downloads through this sign-in |
| Agentic Development Skill Pack (step `skillPack`) *(1.1.38, [note 251](251-skills.packs.md#the-walkthrough))* | Choose a skill pack (Agents: Agentic Development Skill Pack…, `perch.chooseSkillPack`) | a pack was picked for new chats (`perch.skillPackChosen`) |
| Connect your tools (only with `agenticWorks.companyTools`) | Agentic Works: Connect Your Tools (a panel, `agenticWorks.tools`, one row per MCP server in the company file, each signed in its own way and checked, then registered with Claude Code at user scope; with no servers the command says "Your company file lists no tools."), or Not Now (`agenticWorks.toolsNotNow`, hidden) | every row is connected (`agenticWorks.toolsConnected`, which Agentic Works sets after each change of a row: its check passed and Claude Code was given it), or Not Now runs *(0.4)* |
| Search your code by meaning | Agentic Works: Turn On Codebase Search, or Not Now | either runs; on goes through Agents: Toggle Codebase Search (which checks for a Python) and never turns it off; the installer leaves it off *(Sean, 2026-11-24)* |
| Sign in to Teams | Sign In to Teams (`agenticWorks.teamsSignIn`, hidden): with a company file and a tools row whose `doneWhen.file` is the expanded `teams.signIn.tokenFile`, the Connect Your Tools panel opens and runs that row's sign-in (unless it is connected already); else Teams: Sign In (`chirp.signIn`) | Teams is signed in (`chirp.signedIn`): chirp watches its token file, so a tools row's sign-in ticks it by itself |
| Connect Jira and Confluence | Connect Jira (`agenticWorks.jiraSignIn`, hidden: the matching tools row for `jira.signIn.tokenFile` as Teams does, else Jira: Sign In, `jay.signIn`, which opens the Jira view, whose sign-in form asks for the site URL, email and API token, with a Create one link to Atlassian's API tokens page) | Jira is signed in (`jay.signedIn`) *(Sean, 2026-11-24: no input box at the top)* |
| Sign in to GitHub (without a company file) | Agentic Works: Sign In to GitHub | gh has a login (`kestrel.signedIn`). Since 0.5.18 no terminal: the button runs `gh auth login --hostname github.com --git-protocol https --web` with no terminal and no input (`src/githubSignIn.js`), shows gh's one-time code on the step with Copy code & open and Cancel (from the Command Palette or Connect Your Tools, in a notification), then runs `gh auth setup-git`; once it ends Agentic Works runs `kestrel.refresh` (a failure, the PRs part being off, is ignored), so the PRs tab and the step pick up the login at once, not at kestrel's 30 s retry |
| Choose your parts | Agentic Works: Settings | that command runs |

"Done" follows VS Code's own completion events. The Choose your parts step, and Search your code's two buttons, are
ticked when their command runs (`onCommand:`); Connect Claude when Claude is connected, the company's sign-in when its
profile is signed in, Connect your tools when every tool is (`onContext:`), or their Not Now. The three sign-in steps
are ticked only once that part is actually signed in (`onContext:`): each part sets its own context key, in its own
namespace so it still works as an extension of its own, true when signed in and false when signed out or stopped, and
sends it only when it changes. chirp sets `chirp.signedIn` when a login works and clears it when signed out; jay sets
`jay.signedIn` while it runs with a sign-in; kestrel sets `kestrel.signedIn` when gh lists a login and clears it when
gh has none. *(Sean's first-time-user test, 2026-11-24: with `onCommand:` the Teams step was ticked although the
Microsoft sign-in had been abandoned.)* The pages say what each sign-in does, for a first-time user. The step for
Choose your parts has no `when`.

### The side bar's view at a start (2026-12-15)

Sean, 2026-12-15, after File > Exit and a start of 1.1.44: "why is the explorer icon back on the activity bar after
restarting?", then "but can we build it not to do that?", and "go" to works' proposal, which this writes out; "yes" to
this design the same day. Built on works7, from local main at `bf651fd3`, and merged locally into main in `ff97ede5`
and included in 1.1.45: `src/sideBar.js` (the record and the start), `src/sideBarTell.js` (a view's telling, copied
byte for byte into the five parts), wired in `src/extension.js`.

**Why it happens** (measured by works, on VS Code 1.148): VS Code reopens the side bar's last view only after Reload
Window. On any other start of a release build it opens the Explorer, whatever view the side bar was left on (the
folder's saved `workbench.sidebar.activeviewletid` is kept only on a reload, in a development window, or when it is
the default container); there is no setting for it. And VS Code draws the open container's icon on the activity bar
even when it is hidden, so a hidden Explorer's icon shows until another icon is picked. Agentic Works activated about
half a second after the window's first log line.

**What changes:**

- **Agentic Works remembers which of its own side bar views the side bar showed last**, per window and folder, and at
  a start, when the side bar isn't showing that view, opens it. After Reload Window VS Code has already reopened it,
  so nothing happens. *(Sean: "go")*
- **Only Agentic Works' own views come back**: AI (Perch), Email, Jira and Confluence, Repos and Teams. An extension
  isn't told when the Explorer, Search or Extensions is open, so a side bar left on one of those, or closed, starts
  on the Explorer as today. The PRs view is in the bottom panel, which VS Code restores itself; it is left out.
- **For every Agentic Works**, with a company file or without *(works' suggestion, in what Sean said go to)*. No
  setting.
- **The Explorer still shows for a moment** before the view opens: Agentic Works can act only once it has started.

**How** *(my calls, unless marked)*:

- **Telling which view shows.** Each of the five views is a webview view its part registers. The root offers its
  parts a service, `sideBarViews` (the Services registry, note 320), with one call, `shown(viewId, visible)`. Each
  part's view calls it when it is resolved, on each change of its visibility, and (hidden) when it is disposed. A
  part on its own, without the service, calls nothing. Each part registers its view through `toldSideBar(context,
  viewId, provider)` (`src/sideBarTell.js`, the same file in each part, as `company.js` is): `perch.main` (Agents),
  `pigeon.list` (Email), `jay.sidebar` (Jira), `gannet.main` (Repos) and `chirp.sidebar` (Teams) *(in the build: a
  shared file rather than five inline copies)*.
- **The record**, in Agentic Works' `workspaceState`, key `agenticWorks.sideBar.last`: the view container's id
  (`perch`, `pigeon`, `jay`, `gannet`, `chirp`) as soon as one of the five becomes visible; `none` once none of the
  five has been visible for 1 second, which is what the side bar moved to another extension's or VS Code's view, or
  closed, looks like. The second's wait lets one view of ours replace another without a `none` between, and a
  window closing, if VS Code hides the views as it goes, writes nothing: deactivating Agentic Works cancels the
  pending wait. VS Code's own saved value (in its private `state.vscdb`) would name any view, but it isn't an API, so
  it isn't read.
- **At a start**, after the parts have started and the first start's own openings (*First start*, above) are done:
  if the record names a container whose part is on, and none of its views has said it is visible within 1 second,
  Agentic Works runs `workbench.view.extension.<id>`. If the first start has just opened the Perch view (the first
  start, or Get started unfinished), that wins and nothing more is opened. A record of `none`, or none at all (a
  folder never opened since this ships, an empty window whose state isn't kept), does nothing.
- **Focus.** Opening a container focuses it. If an editor tab was active before (a Claude tab, a file), the focus
  goes back to its group (`workbench.action.focusActiveEditorGroup`), so a start doesn't take the cursor from where
  VS Code put it.
- **A part that's off or failed**, or switched off since: its record is ignored. **The side bar hidden at exit**:
  the record says `none`, and it stays hidden.

**Tests:** `test/sideBar.test.js`, the record and the start (each case above: a view shown, one replacing another,
none for a second, disposal during the wait, a start with the record's view already visible, with its part off, after
the first start's Perch, with an editor active, a failing command); `test/getStarted.test.js`, a real start with
fake parts (Teams reopened, then the focus back in an active editor, a stop within the start's second, a reload's own
view, Teams off, `none`, Get started unfinished, and a window closing with a hide pending, so the stop's disposal is
what keeps the record; added 2026-12-16, after works' mutations E1, M6 and E7 passed unseen, and merged locally into
main in `b06e4783` and included in 1.1.45); `test/sideBarTell.test.js`, what a view tells, nothing without the
service, the five copies byte for byte, and each part's view registered through it *(in the build: one root test of
the five registrations, rather than one test in each part's harness)*.

**For Sean to check, live:** File > Exit and start, with the side bar on AI, and again on Teams; Reload Window; a side
bar left on Search (starts on the Explorer); the side bar closed at exit; that a closing window doesn't record
`none` (if it does, the record at exit always says `none`, and the fix is to keep the last visible view as well).

### The side bar dragged closed (2026-12-20)

Sean, 2026-12-20: "atm if you reduce the window width of the explorer sidebar, you can remove the window. is it
possible not allowing remove?"; of the two ways offered, "make it optional in agentic works and disable removing the
window on […], do option 1" (the elision is the company's build), option 1 being that the side bar comes back when it
was dragged closed, and only then; "yes" to the description the same day. Built on works6c, from local main at
`ca7f938f`, and replayed onto local main as `2bcb7f00`, `d1c15664` and `68bbb690` and included in 1.1.51, where the
setting is the last of Agentic Works' own settings (`OWN_SETTINGS` in `scripts/build-manifest.js`, note 822).

**Why it happens** (VS Code 1.148): the Primary Side Bar is a view of the workbench's grid with `snap` set and a
minimum width of 170 px, and the grid hides a view with `snap` when its sash is dragged under the minimum
(`findFirstSnapIndex`); the bottom panel and the secondary side bar are the same. The one side bar setting is
`workbench.sideBar.location`: nothing turns the snap off, in VS Code or in code-server. And once closed, the record
above says `none` at the next start, so the window stays without its side bar until Ctrl+B or View > Appearance >
Primary Side Bar.

**What changes:**

- **A setting, `agenticWorks.sideBar.keep`, off by default** *(my call on the name and the default; Sean: "make it
  optional in agentic works")*, in the first section of Settings → Agentic Works. With it on, a side bar dragged
  closed on one of our five views comes back at once, on that view. Ctrl+B, the activity-bar click and View >
  Appearance still hide it; the bottom panel (PRs) is left as VS Code has it.
- **A company's installer turns it on** for its people *(Sean: "disable removing the window on […]")*: it writes
  the setting when absent, with the others it writes. Laptops set up before get it by running the installer again, or
  by hand.

**How** *(my calls)*:

- **A drag told from Ctrl+B by the width.** Each of the five views' pages watches `window.innerWidth`, at load and on
  `resize`, and posts `{ type: 'sideBarNarrow', narrow }` when it goes to or from ≤ 180 px (the side bar's 170 px
  minimum, with room for the view's chrome; 0 is hidden, not a width). A drag clamps the side bar at its minimum
  before it snaps shut, so the page has said `narrow: true` by then; Ctrl+B, the activity bar and the menu hide it at
  whatever width it had. No timer: a slow drag that pauses at the minimum still counts. The one edge: a side bar left
  at its minimum width and then hidden with Ctrl+B comes back too.
  - *Known limits:* the pages' tests take 170, 172 and 176 px as narrow and 300 as wide, so the 180 px line itself can
    move anywhere from 176 to 299 with every test passing; the live check below is what settles it. Found by the break
    check after the replay.
- **Passed on by the shared wrapper.** `src/sideBarTell.js` (the five copies, byte for byte) listens on the view's
  webview for that message and calls the service's `narrowed(viewId, narrow)`; a dispose tells `narrowed(false)`
  first. A root whose service has no `narrowed` (an older Agentic Works with a newer part) is left alone.
- **Opened again by the side bar memory.** `SideBarMemory.shown(viewId, false)` with that container in `narrow` and
  `keep()` true runs `workbench.view.extension.<container>` and, if an editor tab was active, gives the focus back
  (`workbench.action.focusActiveEditorGroup`): the two commands the start-up restore uses, now in `reopen()`, which
  restore shares. *(Since 1.1.54 it waits for the drag to end; since 1.1.55 it no longer opens the view by name either:
  `afterDrag()`, both below. `reopen()` is the start's alone again.)* Shown again within the second, no `none` is
  recorded. The setting is read as the view hides, so a
  change takes effect at once. The Repos page's watcher is a pure function, `narrowWatch(win, post)`, as its page
  tests work; the other four pages have the same lines inline.
- **It comes back at the minimum width**: VS Code remembers the width at the moment of hiding. Widening it by command
  (`workbench.action.increaseViewWidth`, 60 px a call) is possible but untested in a window; not in this round.

**Tests:** `test/sideBar.test.js` (hidden while narrow → the two commands, the focus back only with an editor
active, the record kept when it shows again; nothing with the setting off, a view never narrow, widened again,
another view narrow, or one not ours, and `none` recorded then; a failing command logged; nothing after dispose);
`test/sideBarTell.test.js` (the message passed on, as a boolean only and from that message alone, false on dispose; a
service without `narrowed`, a view without a webview); each part's page test (a resize to 170 says narrow once, 0 says
nothing, 300 says wide, and 0 after it says nothing either; Repos also narrow at load); the company installer's own test
expects the setting. *(The message alone, and 0 after 300, were added after the replay, from its break check: the
wrapper's type check and each page's guard for 0 could be dropped with every test passing.)*

**For Sean to check, live:** with the setting on, drag the side bar shut on AI, on Teams, slowly and fast: it comes
back on the same view, at its minimum width; drag it wider. Ctrl+B hides it and it stays hidden; the activity-bar
click too. With the setting off, nothing changes. The side bar at its minimum width, then Ctrl+B: it comes back (the
known edge). That the 180 px line is right on this VS Code: if a drag shut keeps the side bar shut, the view's page
never reached ≤ 180 px, and the line needs raising.

**Reopened once the drag is over (2026-12-22)** *(Sean, with the setting on in a company's build: a side bar dragged shut
stayed shut, slowly too; "yes" to the fix)*. Merged locally into main in `bcb634f6` and included in 1.1.54. The live
check above failed, and not at the 180 px line: the
window's record of its last view still said Email (`pigeon`), not `none`, so the reopen had run and Agentic Works
counted the view as shown while the screen had it hidden.

- **Why:** VS Code 1.148's splitview, during a sash drag, decides at each mouse move whether a snapping view shows
  (`resize` with the drag's `snapBefore`: `setVisible(delta >= limitDelta)`). The reopen ran as the side bar snapped
  shut, with the button still down, and the next move hid it again inside the drag, which leaves VS Code's layout
  saying shown.
- **Now** *(my calls)*: a hide while narrow, with the setting on, waits `DRAG_MS` (700 ms: a drag ends about as it
  snaps, and less than a second still reads as at once), then runs `workbench.action.closeSidebar`, which puts VS
  Code's record back in step with the screen (nothing when it already is), then opens the view, and gives the focus
  back to an editor that had it when it hid. A show during the wait (dragged back out, or he opened it) cancels it, and
  so does the window closing; no `none` is recorded while it waits. A drag held more than 700 ms after the snap may
  still leave it shut (if VS Code tells the view of the drag's second hide, it waits again; if not, it can't be told):
  Ctrl+B brings it back.
- **Tests** (`test/sideBar.test.js`): nothing at the hide, one wait of `DRAG_MS`, no `none` wait behind it, then the
  close, the view and the focus; a show during the wait drops it, one reopen in all; a show or dispose during the wait,
  no reopen. Its break check: dropping the close, the wait, the cancel on a show or at dispose, or the early return
  each fails a test; three guards that only repeated another line's work were taken out.
- **For Sean to check, live:** the same drags as above, slow and fast, then releasing at once and holding a moment:
  it comes back about 0.7 s after the button goes up at the latest, on the same view, with no second Ctrl+B needed
  after.

**A click on the activity bar at that width (2026-12-22)** *(Sean, the side bar very narrow: "clicking the icons like
mail or others do not switch. it refreshes to the old content")*. Merged locally into main in `c4eccb73` and included
in 1.1.55. A view hides at the minimum width for a click on the activity bar too, not only for a drag, and the reopen
opened the old view by name, which undid the click.

- **Two cases.** Before the wait above (a build up to 1.1.53), every such click was undone at once. With the wait, a
  click on another of ours was already safe (its show drops the wait), but a click on a view not ours (the Explorer,
  Search) was undone 0.7 s later, and so was a switch whose show is told before the first view's hide.
- **Now** *(my calls)*: after the close, the side bar is opened with `workbench.action.focusSideBar` ("Focus into
  Primary Side Bar"), not with the old view's name. In VS Code 1.148 it shows the side bar when hidden, on its last
  view, and focuses it; it never switches views. After a drag that view is ours; after a click it is the one he
  picked. No wait is started while another of ours shows. After the reopen `none` waits its second as after any hide:
  one of ours showing drops it, and on a view not ours `none` is recorded, as it should have been.
- **The cost:** at that width, a click on a view not ours blinks 0.7 s later (closed, opened on the same view), and
  the focus goes back to an editor that had it. A hide while narrow can't be told from a drag any other way: only
  our own views report.
- **Tests** (`test/sideBar.test.js`): the commands after the wait are the close, the focus and the editor's, and no
  view by name; another of ours picked, shown after the hide or before it, runs nothing and keeps its record; a view
  not ours ends recorded as `none`, a drag keeps its record. Break check: dropping the close, the focus, the editor's
  focus, the test for another of ours showing, the `none` wait after the reopen or its guard each fails a test.
- **For Sean to check, live** (a build with this in): the side bar at its narrowest, then each activity bar icon in
  turn, ours and the Explorer: each switches and stays. Then a drag shut: it still comes back on the same view.

### A folder VS Code doesn't trust (2026-12-24)

Sean, 2026-12-24, on somebody's first run of a company's build: "on first run, it showed empty screen. however, tehre
was no way to make the trust folder message coming up"; then "yes, as you recommend" to this and to a note in the
window an installer opens early ([note 810](810-install.installer.md#a-note-in-the-early-window-2026-12-24)). Built on
`works8`, from local main at `ee6b3eba`, merged locally into main in `376740ca` and included in 1.1.58.

**Why it happened** *(seen, VS Code 1.148)*: in a folder VS Code doesn't trust (its Restricted Mode), an extension that
doesn't declare `capabilities.untrustedWorkspaces` is off. So Agentic Works showed nothing at all there: no icon and no
word. VS Code used to ask about a new folder, once. Since 1.126 it asks nothing by itself
(`security.workspace.trust.startupPrompt` is `never`): there is only its thin banner, which a person's own settings may
have turned off. Every new folder opened in Agentic Works' VS Code starts so, on Linux as on a Mac.

**What changes:**

- **Agentic Works says that it is off.** In such a window it has one icon, AI, whose view is titled "Agentic Works is
  off" (a company's title in its place), says why, and has a button, **Trust This Folder…**, for VS Code's own page.
- **Everything else stays off.** No part starts, nothing is fetched, and nothing in the folder is read.
- **Once the folder is trusted, everything starts at once**, in the same window and as at any other start: the icons,
  Get started while it has a step left, and any tab of ours VS Code had brought back, which waits until then.

**How** *(my calls)*:

- **VS Code starts Agentic Works there** because `agentic-works.json` declares `untrustedWorkspaces` as `limited`.
  `activate` then goes to `src/off.js` rather than on. That reads the company file in the home, for its title, and
  nothing else. Its notice up, it closes the note an installer may have left in the window
  ([note 810](810-install.installer.md#a-note-in-the-early-window-2026-12-24)).
- **A context key of ours, `agenticWorks.off`,** is set in such a window only. The parts' views, menus, palette entries
  and keybindings carry `!agenticWorks.off` beside their switch, and so do Agentic Works' own palette commands and its
  walkthrough (`scripts/build-manifest.js`, `agentic-works.contributes.json`).
- **Not VS Code's `isWorkspaceTrusted`.** It is false for a moment at every start, in a trusted folder too: a view that
  carries it is hidden then, and the side bar goes to the Explorer and stays there. `!isWorkspaceTrustEnabled ||
  isWorkspaceTrusted` did the same *(both seen, frame by frame)*. With a key of ours a start in a trusted folder is as
  it was. In the other folder our five icons show for a second or two, until Agentic Works has started and set the key.
- **A second key, `agenticWorks.offNotice`,** shows the notice's view (`agenticWorks.notice`, in the AI container). It
  is set before the first key and cleared after it, so that container always has a view. With one key it had none for a
  moment, and the side bar went to the Explorer. The folder may be trusted between the two keys: what was asked for last
  holds, so nothing stays hidden.
- **The walkthrough has `isWorkspaceTrusted` as well.** VS Code opens a new extension's walkthrough by itself as it
  installs it, before that extension has run and so before our key is set. "Get started with Agentic Works" came up
  beside the notice, and its buttons did nothing *(seen)*. It is no view of the side bar, so the moment at a start does
  it no harm.
- **The notice opens by itself** at every start in such a window, until the person goes to another view or closes the
  side bar there. From then on it waits behind its icon. `SideBarMemory` keeps that, in a record of its own
  (`agenticWorks.off.last`), which is cleared once the folder is trusted in that window. An editor tab that had the
  focus gets it back.
- **VS Code's page has the last word.** The button opens it (`workbench.trust.manage`; a dialog in the middle of the
  window on 1.148), and its own Trust button does it. An extension can't put the question itself:
  `requestWorkspaceTrust` is a proposed API. The page isn't opened by itself. VS Code closes the dialog as soon as Get
  started opens behind it.
- **The start waits for the other extensions,** 3 s at most. VS Code tells Agentic Works of the trust first, and turns
  on what it had left off (Claude Code, ChatGPT) about 0.1 s later. The Agents part looks for those as it starts, so
  the start waits for VS Code to say that its extensions have changed.
- **Edit and Preview on a Markdown file work there too.** Agentic Works' default setting that opens one in the preview
  holds in such a window, so the way back to the text has to.
- **A window that was trusted comes here too** *(since 2027-01-01)*, when a repository joins it and the user says No to
  VS Code's question about that one. The folder then goes out again and the window is loaded again, with no notice:
  [note 151](151-window.one-for-every-repository.md#trust).

**Left:**

- In a window without a folder that VS Code doesn't trust (`security.workspace.trust.emptyWindow` off), the notice says
  "this folder" all the same.
- **Don't Trust**, pressed on VS Code's page in a window that was trusted, stops everything and brings the notice up
  *(seen)*. Our tabs stay in that window, but VS Code drops them once it is quit, as it did before this.

**Tests:** `test/off.test.js`, through Agentic Works' own `activate` with two fake parts (nothing starts, the two keys
and their order, trust that comes between them, the notice's opening and its record, the start on trust, a window
closing in between); `test/manifest.test.js` (what the manifest shows while the key is set, and `isWorkspaceTrust…` on
the walkthrough only); `test/sideBar.test.js` (a record of its own). 73 deliberate breaks of the code, one at a time:
each fails one of them.

**Checked** in VS Code 1.148 on Linux, on a hidden display and in a home of its own: a first start, a quit and a second
one, a reload, the notice left for the Explorer and gone back to, and Trust. Then a trusted folder's start, cold and
after a reload, with Get started finished and unfinished: its icons and side bar go through the same steps as 1.1.57's.
Agentic Works was also installed while a window was open on an untrusted folder: the notice came, and no walkthrough,
which can be opened once the folder is trusted. Not tried on a Mac.

### Links between parts, for now

The existing links keep working unchanged, because the commands keep their names (as the files did until 1.1.47,
[note 131](131-folders-under-one-name.md)). Where a part calls
another's command and that part is off, the call already fails softly today (the other extension may not be
installed); that behaviour is kept. Turning those calls into direct in-process calls is the first follow-up,
not part of this project: **shared services** in Agentic Works' `src/` ("the ticket or page in front", "open or find a
PR session", "insert text into an agent's message box"), which a part provides and others use through Agentic Works
rather than by another part's command names. That is where the stronger links grow. *(Sean: stronger links
later; the place for them: my call)* Three other services are built since (*Stronger links*, in the follow-ups); the
three named here still go by command.

### Settings, from the explorer

The Perch view is an explorer (Sessions, Skills, Rules, MCP, Agents, Commands). Agentic Works adds a way to its settings
there *(Sean)*: a **gear** in the view's title bar. It runs `agenticWorks.openSettings`, which opens VS Code's Settings
filtered to Agentic Works (`@ext:agenticworks.agentic-works`): the parts' on/off switches first, then every part's own
settings (`agents.*`, `email.*`, `jira.*`, `pullRequests.*`, `repos.*`, `teams.*`). *(the filter and placement: my
call)*

The gear belongs to Agentic Works, not to the Perch part, so it stays even if Perch's tabs are the only part switched
on; if the Perch part is off, the same command is in the Command Palette as **Agentic Works: Settings**.

At first there was a **Settings** row too, at the end of the explorer whatever tab showed. It is gone since 2026-12-26,
on works8, merged locally into main in `34fff687` and included in 1.1.61: "we don't need anohter settings there, as the
header of the sidarbar contains the gear icon which is the settings" *(Sean)*.

### Installers that set up the four today

An installer that installs the four standalone extensions today must switch to Agentic Works. Installing Agentic Works beside them
would make Agentic Works' parts fail to start (the same command ids registered twice). So such an installer switches from
the four to `agenticworks.agentic-works`, and uninstalls the four, when Agentic Works' first GitHub release exists — not before (Agentic Works
ships through GitHub releases for now; note [810](810-install.installer.md)). *(my call: release order)*

### State that does not carry over

VS Code keeps an extension's SecretStorage and globalState per extension id, so Agentic Works starts without the
standalone extensions' stored state: **the user signs in to Teams and Jira once more**, and kestrel's hidden-PR
list, Perch's remembered tab state and Gannet's Recent list start empty. Files in `~/.chirp`, `~/.jay` and the agents'
own session records are shared and carry over (since 1.1.47 the parts' files are kept under Agentic Works' own name, and
only the few that can't be fetched again are copied there, once: [note 131](131-folders-under-one-name.md)). No
migration of that state. (Settings are shared by every extension, so the
standalone ones' `perch.*`, `chirp.*`, `jay.*`, `kestrel.*` values are there for Agentic Works; since the rename each
part copies them to its new keys once: *Renamed parts and settings*.) *(my call: one sign-in, for one user, is cheaper
than migration code.)*

### Keybindings

A part's keybindings carry the same `when` as its views and commands, so a chord stays unbound while its part is
off. *(build)*

### Tests and packaging

`make test` runs each part's existing suite from its folder (Perch's and Repos' `test:offline` script, the others'
`test`; Perch's `make test`, with one tiny live turn through each agent, is `make test-live` here), plus Agentic
Works' own tests: the manifest (a fresh build equals the checked-in one; no duplicate ids; every view and menu of a part
carries its `when`), starting and stopping parts, and isolation; and since then the tests of the scripts in `.github/`.
Adding a part: its folder with `part.json` under `parts/`, then `make manifest` and `make test`. `make package` builds
one `.vsix`; `make install` symlinks Agentic Works into the extension folders as `agenticworks.agentic-works-<version>`,
the pattern Perch uses. Agentic Works starts at version 0.1.0. `make deps` runs `npm ci` against the checked-in root
lockfile, then in each part. The package test (`make test-package`, which packages first) is outside `make test`, which
must not need a built artifact.

**The test files run side by side (2026-12-25)** *(Sean: "it seems make test takes more than 7m. is it possible to
parallelize the tests without thread-safety worries?", and "yes" to the design below)*. One after another, the 316
files took 429 s on a 20-core machine; 8 at a time they take about 75 s.

- **`test/runAll.js` runs them all from one queue.** Each file is a process of its own, as it was before, so they share
  no memory. The list is made from what is there: the root's test files, those of the scripts in `.github/`, and each
  part's `testFiles`, or its `test:offline` script, or else its `test`, taken apart into one command for each file. One
  it can't take apart, or that names a file that isn't there, fails the run rather than run fewer tests.
- **Eight at a time**, or half the cores where that is fewer. More is no faster: Teams' `host.test.js` alone takes some
  75 s, and at 16 or 20 at a time the run took as long. The biggest files start first, so that none is left to run
  alone at the end. `make test JOBS=<n>` says how many. *(the numbers are my call)*
- **As strict as before.** One file that fails fails the run, with no second try, and so does something left in the temp
  folder. All the files run even after one fails: the failed ones' output comes last, and their names at the very end.
  A file's output is printed whole as it ends.
- **A test that fails only on a busy machine is mended, not run alone or tried again.** With every core kept busy by
  something else, and with two whole runs at once, four files did, with nothing broken in what they test:
  - `codeservice_test.py` emptied its switches file before it filled it, and a poll in between read it as broken: it
    replaces the file whole. Its indexers, at the lowest priority on purpose, got no turn within its limits: once that
    priority has been checked, it runs them at the normal one.
  - `toolSecrets.test.js` timed by the clock what only computes: its limits are in processor time.
  - Agents' `host.test.js` counted the open tabs after the 60 ms in which more of them open *(found by the works2
    session)*: it now knows the restored one by itself.
  - Teams' `host.test.js` waited 30 ms for a file to be written: it now waits as long as one is. It takes 76 s by
    itself, so the most a Teams test file may take is 300 s, not 120.
- `make test` still brings the parts' packages up to date first (`npm install`), now for every part. Built on
  parallel-tests, merged locally into main in `1bea74b8` and included in 1.1.58.
- **The Agents part's tests by themselves run so too (2026-12-26)** *(Sean: "other works session, they all do
  parallelize tests when they run tests, right?", then "do as you suggest")*. In `parts/agents`, `npm run test:offline`
  and `make test-offline` run `test/runAll.js` for that part only: 60 to 72 s, where one after another took 153. Of
  those, `host.test.js` alone takes some 60. Its files are named by three patterns in `testFiles`, in its
  `package.json`, no longer one by one, so a new test file is run without being added to a list. That is not a script on
  purpose: as one, run by itself, it ran 3 of the 88 files and passed, since the shell hands Node all the names of a
  pattern and Node runs the first. Teams, Email, Jira and PRs already ran theirs side by side, with `node --test`.
  Built on agents-tests-together, merged locally into main on 2026-12-26, with its head at `bf00663c`, and included
  in 1.1.59.

**Every test's report reaches the runner (2026-12-15)** *(Sean, to the works session's recommendation: "do as you
recommend")*. Email, Jira, PRs and Teams run their files under `node --test --test-force-exit`, which ends a file's
process with `process.exit()` once its last report is handed to stdout. What the pipe to the runner hasn't taken by
then is still in the process, and goes with it: when the runner read slowly the count came out short and the run
still passed (Jira once reported 747 of its 769 tests, and on 2026-12-15 two runs of three reported 768). A failing
file still fails, as it exits non-zero, though its reports could be cut the same way. The flag stays *(my call)*:
without it Email's and Teams' `host.test.js` and Teams' `needsCheck.test.js` time out on handles they leave open, and
Jira's files take twice as long to end; PRs' would end, and keep it too, so the four run alike. Instead each test
script loads its part's `test/blockingOutput.js` (`--require`, which the runner passes on to each file's process),
which makes stdout and stderr blocking: every report is in the pipe before the next line runs, and a file waits for
a slow runner rather than leave reports behind. It calls `_handle.setBlocking`, which Node itself uses for terminals
and for Windows pipes, not a public API. `test/partsTestReports.test.js` runs, with the options of each part whose
test script is `node --test`, a test file that stops the runner (SIGSTOP), fills the pipe and has 12 tests reported;
the runner must hear of all 12. It skips on Windows. Checked on Linux with Node v23.6.1. Done on works2b (`9072e573`),
merged locally into main in `9954d4c3` and included in 1.1.45.

**A test run leaves nothing in the temp folder (2026-12-23)** *(Sean, to the works session's offer to have the tests
remove their own folders and to delete the old ones: "yes clean up"; how is my call)*. The tests had left 1.39 million
folders in one machine's `/tmp`, 42 GB in 5.6 million files and folders. One run left 2,138 more, from 42 of the 309
commands `make test` runs.

- **A test file that makes folders in the temp folder loads `test/ownTemp.js` first.** That makes one folder of the
  process's own (`awt-…`) and points `TMPDIR` at it, for the file and for the programs it starts, and removes it as the
  process ends, however it ends. What the file makes there it can leave there.
- **`make test` finds the one that doesn't.** Its recipe (`test-each`) runs through the same file, in a temp folder of
  the run's own. A run that passes but leaves something there fails and says what: `Left in the temp folder by the
  tests: perch-voice-* (27).` The folder goes all the same. Node's compile cache, which npm turns on, doesn't count.
- **Sockets.** A socket's path has some 100 characters at most, so where the temp folder is as long as macOS's, the
  process's own is made in `/tmp`, as the Agents part's `test/shortTmp.js` does.
- **Left out.** A run that is killed leaves its one folder. On Windows nothing changes, as `os.tmpdir()` reads another
  variable there. The installer's tests needed nothing: they remove their own.
- **Checked** with a `make test` that had an empty `/tmp` of its own, and left it empty. Built on tests-clean-up, merged
  locally into main in `52543ab2` and included in 1.1.55.

**A test that starts Agentic Works has a home of its own (2026-12-23).** Agentic Works writes in the home as it starts.
One test of its own started it in the home of whoever ran `make test`, and what that test turned off was recorded there
as the person's choice ([note 822](822-company.publishing-the-file.md#a-record-for-each-install-2026-12-23)). So
`test/vscodeStub.js` refuses to start it in a home outside the temp folder. *(my call)*

vsce reads only the root `.vscodeignore`, so Perch's exclusions moved there: the agents' platform programs (the
Claude Agent SDK's and Codex's per-platform packages, hundreds of megabytes; Perch runs the ones inside the
vendors' own extensions), source maps, Markdown, lockfiles, tests, docs, `__pycache__`, the Agentic Works Audio
companion, and the files only the manifest build reads (`agentic-works.json`, `agentic-works.contributes.json`,
`.gitignore`). Excluding
`node_modules/**/*.md` also dropped licence files (the Claude Agent SDK's licence is its README), so scoped `!`
lines bring every dependency's `LICENSE*`/`LICENCE*` back without re-including the agents' programs. The `.vsix`
went from 495 MB to 10 MB; the package test checks the exclusions, the licence files and a size under 20 MB.
The root `LICENSE` is MIT (Sean Ahn, 2026), as each imported part's is (Email, made here, has no file of its own).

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
stay, but for Agents: "Agents (Claude Code and Codex)". Folder order is now agents, email, jira, pull-requests, repos,
teams, so the switches and settings sections list in that order. **Unchanged:** command ids, view and container ids,
webview types, context keys, globalState and secret keys, `~/.chirp` and `~/.jay` (until 1.1.47:
[note 131](131-folders-under-one-name.md)): users never see them, and the links
between the parts and the installers' layout depend on them.

**Carry-over.** Each part, at activation, copies the user's values from the old keys to the new: for each of its
settings and each scope (user, workspace, every workspace folder), if the new key has no value at that scope and
the old key has one, the old value is written to the new key at that scope; the old key is left. Then the part
records `<new prefix>.settingsCarriedOver` in globalState, so it runs once; a write that fails is logged in the
part's output channel and skipped. It is not awaited: a value carried over reaches the part through its
configuration-change handlers, or at its next start. The code is `src/settingsCarryOver.js`, the same file in each
part (a part does not require Agentic Works' `src/`, so it still runs on its own); Agentic Works' tests check the
copies (five, with Repos'; Email, never renamed, has none) match and that each part calls it with its own prefixes.
*(the copy per part: my call)*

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
  `agentic-works.contributes.json`, merged by the manifest build. *(The **Settings** row that ran the command from the
  Perch part's page is gone: [Settings, from the explorer](#settings-from-the-explorer).)*
- `make deps / test / test-live / manifest / install / package`; the `.vsix` carries the root `node_modules`
  only; Agentic Works Audio is built and published from `parts/agents/audio` as its own package.

Built: the 0.1 branch; the plan's last commit: 2fc496e. The plan
(in `docs/superpowers/plans/` at 2fc496e) is deleted; this note is the record.

## Follow-ups (after this project)

- **An Agentic Works installer** *(Sean, 2026-11-23)*. Built: note [810](810-install.installer.md). One command for people anywhere that installs VS Code first (the
  OS's package manager or the official download), then the Agentic Works extension, so someone who has never set up an
  editor gets Agentic Works in one step. It turns VS Code's built-in Copilot off (`"chat.disableAIFeatures": true`),
  since Agentic Works' Claude and Codex tabs take its place, skips the Welcome page, and keeps the secondary sidebar
  closed (`"workbench.secondarySideBar.defaultVisibility": "hidden"`), where Claude Code's and ChatGPT's own chat
  views would otherwise open: those two extensions stay installed (Perch runs their `claude` and `codex`), but
  Perch's tabs replace their views. It also sets the activity bar: on top
  (`"workbench.activityBar.location": "top"`), showing Explorer, Search, Extensions, Perch, Teams, Email and Jira &
  Confluence, with Source Control, Run and Debug, Testing and the Claude Code and Codex icons hidden *(Sean,
  2026-11-23)*. Which icons show is not a setting: it is VS Code's UI state (`workbench.activity.pinnedViewlets2`
  in `User/globalStorage/state.vscdb`), which no extension can change for another, so the installer writes it
  before VS Code first starts, hidden rather than removed. The panel's Debug Console tab is hidden the same way, in
  the same write *(Sean, 2026-11-29)*. Public, so nothing company-specific; a company's installer stays a separate
  layer on top. A company file's `activityBar` names other icons in their place, such as Repos first with Explorer
  and Search hidden; the installer reads it (note 810, step 6, *A company's own icons*; 2026-12-05), and since 1.1.51
  Agentic Works does too, putting a new one in for VS Code's next start unless the person has changed theirs
  ([note 822](822-company.publishing-the-file.md)).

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

- **Stronger links** through shared services in `src/` (see *Links between parts, for now*). The first, built on
  works5 for the Email part and included in 1.1.38, is the Teams part's Microsoft sign-in (`src/services.js`;
  [note 320](320-email.design.md), *Signing in*). Four more since: the Agents part's `secretValues` (1.1.42,
  [note 721](721-secrets.copies.md)), Agentic Works' own `sideBarViews` (1.1.45, *The side bar's view at a start*,
  above), its keeper's `signIns` ([note 140](140-sign-ins.kept-in-vs-code.md), merged locally into main in
  `34fff687` and included in 1.1.61), and the Agents part's `newChatIcon`, the icon a new chat would open with
  (2026-12-28, chat-icon; [note 224](224-tab.open-chat.md)). The other links still go by command.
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
    signs in once. The installer's `--teams-app <clientId>:<tenant>` (note 810). The walkthrough's Teams page names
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
  - **A key without the company's models** *(Sean, 2026-12-03: "if [the company's] model is not available, use
    whatever available")*. A key that works without `requiredModel` is saved all the same, and the models it lists
    decide the env's model names (Claude Code's model variables: `ANTHROPIC_MODEL`, `ANTHROPIC_SMALL_FAST_MODEL`,
    `ANTHROPIC_DEFAULT_<NAME>_MODEL`, `CLAUDE_CODE_SUBAGENT_MODEL` and the others of `ALL_MODEL_VARS` in
    `parts/agents/src/gateway.js`). Each name the key doesn't list becomes a stand-in:
    the first chat model of the gateway's model menu, Claude first, then OpenAI, the routers and the rest, never an
    effort variant and never a model that isn't for chat (embeddings, reranking, images, speech, moderation). It is
    sent as the menu sends it, `anthropic/<name>`, and keeps its `[1m]` ending; the names the key lists stay as they
    are. A key that has `requiredModel`, or any key when the company names none, keeps the company's names: a gateway
    can serve a key names it doesn't list (aliases, wildcards). The gateway file and terminal `claude`'s settings get
    the same names, from Get a key and from the form alike (terminal `claude`'s only where Agentic Works wrote them and
    they haven't been changed since). The tabs' model menu takes the key's list at once; a list is the key's, so one
    the gateway sends late for a key since replaced is dropped. The form, Get started and Connections say which, once:
    "Your key can't use X or Y, so Claude tabs use Z instead.", or "Your key can't use X." when the env's names are all
    listed; on Get started and Connections the line stays in sight under the step when it closes on turning done. A
    key the gateway lists no chat models for is saved with the company's names, and the page says "The gateway offers
    your key no chat models right now, so Claude tabs may not answer until it does." Nothing switches back by itself:
    each save fits the company's env afresh, so the next Get a key or Check and save brings back the names the key can
    use again. Seen 2026-12-03: after the gateway's keys were revoked in an incident, a new key's scope held only three
    OpenAI models, and the check refused it, so Get a key made keys that were never saved. *(The fallback order, the
    `anthropic/` form, fitting only a key without `requiredModel` and no automatic switch-back are my calls.)*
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
    company file, their buttons run the matching tools row instead of the part's own sign-in. *(Since 2026-12-24 Get
    started has one step for such a sign-in, the tool's: Each of the company's tools is a step of its own, below.)*
  - **A company installer layered on Agentic Works'** must never pass `--yes` (it would answer "uninstall the standalone
    four?" for the user), and should refuse a machine it wasn't meant for rather than migrate it.
  - Also: the installer installs `git` explicitly, when `git --version` doesn't run (note 810, step 4a).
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
      **Replace**). A settings file that isn't a plain JSON object is never rewritten. It is read as Claude Code reads
      it (`parseSettings`, 2026-12-25): with a byte-order mark too, or in UTF-16, both of which Windows PowerShell
      saves, and an empty one as `{}`, once it has been empty for five seconds: an editor empties a file before it
      writes it. Written, it is in UTF-8. The list of a Claude tab's skills reads the plugins turned on the same way.
      Agents treats any `apiKeyHelper` in `settings.json` as a pinned machine (non-gateway tabs then take it off).
    - *Connect Claude* is an Agents panel (`perch.connectClaude`); its gateway way opens the gateway form. The choice is
      recorded (`perch.claude.connection`) and new Claude tabs follow it until a tab's footer picks a backend: the
      gateway picked there is recorded as the choice, another backend lets the choice go, except a company gateway's
      (the company's only way in), which stays, the pick then that tab's alone (Sean, 2026-12-01; in 1.1.28). *(Since
      1.1.34 a tab connects by its profile, and a new one starts on the Claude profile last used:
      [note 230](230-profiles.how-a-tab-connects.md#new-tabs).)* The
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
      link are picked from the tool's text. The row shows one line from them ("Enter the code ABCD-1234 at
      microsoft.com/devicelogin") and the tool's own text closed under **Details**: that text is often written for an
      agent (Microsoft 365's ends "Immediately call the login tool again with complete=true…"), which filled the row
      on Get started. With neither a code nor a link, the text is the only guide and shows as it is. Checks run when the panel opens and after a sign-in, not at start (VS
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
      PATH block when it isn't on the original PATH. Note 810 has the step; a company installer need not install it.
      Sean's call. If wrong: an extra download of about 100 MB for users who never use a terminal. The up-front
      list of system-wide changes counts the curl and ca-certificates this step may need.
    - *R3, never `--yes` for company layers.* An earlier line of note 810 said a company installer passes `--yes`;
      this note's rule wins (it would answer "uninstall the standalone four?" for the user), and 810 was fixed.
    - *R4, the final review ran before closing.* The whole-branch review needed the plan, so the plan was deleted
      only afterwards, with the final fixes folded in here.
    - *R5, company mentions removed.* Pre-existing company mentions were removed from the current files in one
      separate commit, with no history rewrite (the repo is public, nothing secret, the history already public, and
      SHAs are referenced elsewhere). The gateway menu's Routers grouping, once a fixed prefix, now follows the company
      file's `gateway.routerPrefixes` (default none). A guard test, `test/noCompanyNames.test.js`, run by `make
      test`, scans the tracked files for company names (stored encoded, so it doesn't name them; since 1.1.38 in a
      file git doesn't track, without which the test skips: [note 910](910-repo.going-public.md)) and fails on a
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
      opens beside the panel (until 2026-12-20: *Connect Claude's Set Up… doesn't split the window*, below), because a
      hidden webview drops messages. (3) `writeSettings` re-reads the file and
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
      step. If wrong: drop `codex` from `COMPANY_WAYS` in `claudeConnections.js` and from the page's list. *(Dropped in
      0.4.3, with a company gateway or without: No Codex only at all, below.)*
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
    already offers ChatGPT login, an OpenAI API key or Bedrock; the footer line names both. *Since 2026-12-19 GitHub's
    step comes just after Connect Claude, on the page and in the walkthrough, and the email step is the company order's
    first: [note 821](821-company.two-claude-profiles.md).*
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
      (Sign in to GitHub)`. `--yes` no longer mentions GitHub. Note 810, step 4b, has it.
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
      Since profiles (note 230) both lines name the profile pill instead: "Only using Codex? Click Not Now, then open a
      Codex tab: its profile pill adds a ChatGPT sign-in, an OpenAI API key or Bedrock." and "Using your own Claude
      subscription, an API key or Bedrock, or Codex? Click the profile pill in any tab's footer, then ＋ Add a profile…;
      a Codex tab's list adds a ChatGPT sign-in, an OpenAI API key or Bedrock."
    - *install.* Validated in `company.js` (both copies): `repo` matches `^[\w.-]+/[\w.-]+$`; `tag` defaults to
      `latest` and may not start with `-`; `assets` keys other than the four platforms are ignored, and a name may
      not hold `/` or start with `-`; `to` expands `~` and must then be absolute. Needed when `to`, or a stdio
      `register.command` that is a path, is missing. Only a button downloads (Connect, or a tokenPage row's Check and
      save or Connect); a check on opening the panel says "Not installed yet: Connect downloads it." Order: no asset
      for `process.platform-process.arch` ("No download of <name> for this computer (<platform>)."), then
      `gh auth status` (failing: "Sign in to GitHub first.", the row's `action: 'githubSignIn'`, whose **Sign In to
      GitHub** button runs `agenticWorks.githubSignIn`; since 2026-12-29 only for the account gh uses, as a newer gh
      fails for any it has), then `gh release download [<tag>] --repo --pattern <asset> --output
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
    "Talk to Claude or Codex") *(Sean, 2026-11-24)*, still read but shown nowhere since 2026-12-18 (*No talk step*,
    below). Without a company file: "Get started with Agentic Works" and Agentic Works' own step names. The
    repo names no company; the guard test still applies. *Since 2026-12-24 `steps.tools` names the tools' row on the
    Connections page alone: here each tool's step goes by the tool's name.*
  - **Steps and order:** with a company file: GitHub, the gateway (the company's only: key field in place), Talk to
    Claude or Codex, Connect your tools (when it lists servers), Teams, Jira, Search your code, Choose your parts.
    Without one: Connect Claude (subscription, gateway, API key, Bedrock inline), Talk to Claude or Codex, Teams, Jira,
    GitHub, Search your code, Choose your parts. Steps of a part that is off are hidden, as today. *Since 2026-12-19
    GitHub's step comes just after the gateway's, and the company order starts with the email step and the company's
    sign-in: [note 821](821-company.two-claude-profiles.md); today's order is under First start, above.*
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
      walkthrough's own commands, so its `onCommand:` ticks follow *(they don't, seen in VS Code 1.148.0 on 2026-12-24:
      see* As they were *in the follow-up on the company's tools, below)*. Choose your parts ticks on a switch, Done or
      All settings.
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
      step, without opening Connect Your Tools *(since 2026-12-24 only with the tools' steps left out, `stepsOff`: the
      tool's own step stands for theirs otherwise)*. Teams otherwise runs its own sign-in (the browser) and waits for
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
    ([note 231](231-profiles.gateway-budget.md)).
  - **Usage page — Built (1.1.27)** *(2026-12-01)*: `gateway.usagePage` (optional, an http or https URL, as `keyPage`)
    is the page the budget reading opened when clicked; since 2026-12-05 the reading opens the usage panel, whose
    Budget row links to it ([note 231](231-profiles.gateway-budget.md)).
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
  up to 560px, sticky; at 1000px or narrower they go under the steps. *(Since 1.1.6 the steps take 300 to 440px, the
  details up to 640px, and they go under at 760px or narrower; since 2026-12-31 each open step has its own there: A
  step's details in the open step, below.)*
  - *The texts:* new, 80–200 words, `media/getstarted/<step id>.md`; the gateway step has `claude-company-gateway.md`
    and `claude-every-way.md`, picked as its controls are. `{{gateway}}` and `{{title}}` are the company file's words.
  - *Rendered in the host by Agentic Works' own small renderer* (`src/stepDetails.js`), not `markdown.api.render`, whose HTML
    isn't sanitized and which needs the built-in Markdown extension *(my call)*. Everything is escaped; the company's
    words are put back escaped after the markdown is made; only https links are kept (any other scheme: its text),
    and VS Code opens a clicked one itself, as it does any link clicked in a webview, in a trusted workspace without
    asking. The host used to open it as well, with `openExternal`, which VS Code doesn't stop by the page's
    preventDefault: so it opened twice, and asked first for a domain VS Code doesn't trust (2026-12-05, after the
    same in a Teams tab). That fix was built on works4, merged locally into main in 591114f (2026-12-05)
    and included in 1.1.38. Not checked live: the layout in a real VS Code window.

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
    *Since 2026-12-18 there is no talk step, and the tab opens by itself only on a company installer's first run,
    empty: No talk step, below. Since 2026-12-19 it opens on the profile new tabs start on, once that can run
    (`perch.newTabReady`), through `agenticWorks.openFirstTab` and the Agents part's `perch.openFirstTab`: note 821.*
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
  - *Agentic Works' own skills* ([note 250](250-skills.agent-instructions.md)): the same pass copies each folder of the
    extension's own `skills/` (`ownSkills`, today `agentic-works-items`, `agentic-works-needs-you`,
    `agentic-works-search`, `agentic-works-todo` and `agentic-works-topic`) to the same two places, at every start, with
    a company file or without one; a folder whose name isn't a valid id isn't copied, as its record would drop it. Its
    record is `~/.config/agentic-works/own-skills-2.json` (begun as a copy of an older version's `own-skills.json`,
    which it leaves as it was), with a lock of its own beside it, so the two kinds never touch each other's copies. An
    edited copy, or a folder of that name Agentic Works never wrote, is left as for the company's; a skill no longer
    shipped is removed.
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
  - *Turned on and off by the user (2026-12-08)* *(Sean, of a company shipping its core skills on and the rest for
    whoever wants them: "is it possible for a user to control that through ui", and "also turn off the core 20";
    merged locally into main in `ee973fa` and included in 1.1.38)*:
    - *The file:* a `skills` entry may say `"default": false`: off until the user turns it on. Absent or true, on
      until the user turns it off. Any other value makes the file invalid, as a bad entry does. An older Agentic Works
      ignores it and copies every skill listed.
    - *The choice:* `~/.config/agentic-works/skill-choices.json`, `{ skills: { <id>: true|false } }`, written by the
      switches, its owner's only (`src/skillChoices.js`, copied byte for byte to `parts/agents/src/skillChoices.js`).
      A skill is kept there only while its choice differs from the company's default, so one never touched follows the
      company file, and a company installer that rewrites the company file never touches it *(my call: the name)*.
    - *The pass* copies the skills that are on and removes those that are off, by the rules above: an edited copy is
      left, with "turned off in the Skills list" as the reason in the output.
    - *The Skills list* (the Perch sidebar's Skills tab, `parts/agents`): the company's skills first, under "<company
      name>'s skills · N of M on", with All on and All off (that line gone on 2026-12-15: see the catalog's tree below),
      and a switch on each row; an off one dimmed; `core` beside
      one on by default; a note when the home doesn't hold what the switch says ("not copied yet"; off and still there,
      "not removed yet" while the pass's record still lists it, else "left in place", an edited copy or one it never
      wrote). Its copy in `~/.claude/skills` isn't listed again as the user's own *(my call: in the Skills tab, no new
      page)*.
    - *A switch* writes the choice, then runs `agenticWorks.syncCompanySkills`, the company's pass with the company file
      and the choices read afresh, and the list is read again. A chat sees the change from its next start. Perch on its
      own keeps the choice for Agentic Works' next start.
    - *The switch's look (2026-12-11)* *(Sean: "can we fix the checkbox's locations? they look super ugly and i myself
      cannot figure out what they do"; built on works4, merged locally into main in `dbb173fc` and
      included in 1.1.39)*: an On/Off pill at the
      right end of the row, every switch in one column, where a checkbox at its left was; its word is its state, and
      its tooltip says what a click does. The catalog's row has the same switch. Since 2026-12-20 the pill is Agentic
      Works' one switch, a knob and no word (*One switch for every tab*, below). Since 2026-12-30 the catalog's
      switch is in the MCP list too: see [note 253](253-skills.from-repos.md#catalog).
  - *A company's skill catalog, one switch (2026-12-08)* *(Sean, of a company whose skills, 308 of them, sit behind
    its own MCP server, searched and fetched on demand: "just have a on/off swith for the entire set", the switch
    registering the server for Claude; merged locally into main in `ee973fa` and included in 1.1.38)*:
    - *The file:* an `mcpServers` entry may say `"skillCatalog": true`, on one entry at most; any other value, or a
      second one, makes the file invalid. It is a Connect your tools row as any other.
    - *The choice:* `catalogs: { <server id>: false }` in `skill-choices.json`, beside `skills`; on unless turned off,
      so only `false` is kept *(my call: on by default, as the company file asks for the server; it is registered only
      once its row is connected)*.
    - *The Skills list:* one row first, above the skills' header, "<company>'s skill catalog", `via <server name>`, and
      "not connected yet" while on and not in `~/.claude.json`, or "still in Claude Code" while off and an entry of
      that name is there (those words before the server's name since 2026-12-24, below); dimmed when off; no file to
      open. Since 2026-12-30 it comes after the repositories' nodes, and the MCP list has a row too, its first after the
      repositories': under the server's name, with the same switch, the company's name and Claude Code's status, and a
      click opens `~/.claude.json` once the entry is there. See [note 253](253-skills.from-repos.md#catalog).
    - *The switch* writes the choice and runs `agenticWorks.applySkillCatalog` (Tools.applyCatalog). Off: Agentic
      Works' own entry is taken out of `~/.claude.json` (`claudeMcp.unregister`: only an entry equal to the one it
      registers with the saved token; another of that name is left), the token kept, and no check, new token or
      Replace registers it while off; the Connect your tools row says "Signed in. Off in the Skills list, so Claude
      isn't given it." ("so no agent is given it", since 2026-12-27, where Codex tabs have the server too: [note
      823](823-company.servers-in-codex.md)). An entry of that name that isn't as Agentic Works would write it now
      (registered before the company file changed the server, or the user's own) is left, and the row says Claude Code
      still has it. Off is applied even during a check or a sign-in. On: the row is checked with the saved token (a
      check, never a download) and registered on a pass; not connected (no token yet, or a failing check) and no check
      under way, the Connections page opens on Connect your tools. Each start applies off (turned off while Agentic
      Works wasn't running), never on: a check is a request to the company's server. Since 2026-12-30 the
      switch is in the MCP list too, and those words say "Off in the MCP list".
    - *Not here:* what the server offers (its search, its download tool), and where a fetched skill goes: the
      company's. Codex wasn't given it, as Connect your tools registers servers for Claude Code only. Since 2026-12-27 a
      company can give it to Codex tabs too, through a program of Agentic Works' own ([note
      823](823-company.servers-in-codex.md)).
  - *The catalog's skills, as a tree (2026-12-15)* *(Sean, of the Skills tab: "when i click all on, nothing happens",
    then "when it's on, it should show all skills, when it'off all the skillis disappear from the ui", "ms365 teams
    skill is not … skill", and "can we do like tree structure? starting from … node?"; "yes" to the layout below; the
    company's name is taken out of his words, as "…"; built on works7, merged locally into main in `0baa45e4` and
    included in 1.1.44; tests for five cases no test caught, merged in `8de75044`)*. Since 2026-12-30 a skill that the
    chat has itself is grey in it, and Claude is told to use its own: see [note 253](253-skills.from-repos.md#catalog).
    - *The file:* the catalog's entry may say `"skillList": { "url": "https://…", "open": ["<group>", …] }`: an https
      address that answers a GET with a JSON array of the catalog's skills, each `{ name, semanticVersion, category,
      description }` (other fields ignored). `open` names the groups shown first; since 2026-12-19 they start closed
      like the rest (below), and the name `open` is kept so company files written for it still work. It is allowed only
      on the skill catalog, and only when its `register` is `http`: the list is fetched with the register's headers, the
      saved token in them as Claude Code gets it. A bad value makes the file invalid, as a bad `skillCatalog` does. No
      token in the address.
    - *The fetch:* Agentic Works' `agenticWorks.skillCatalogList` (Tools.catalogList), so the token never leaves Agentic
      Works: `{ skills: [{ name, version, group, description }] }`, the newest version of each name (by its numbers),
      or `{ error }` (no token yet, an HTTP status, no answer in 10 s, not a list). Never logged with the token. The
      Agents part asks once a window, when the catalog is on and its list is first shown; ↻ asks again, and so does
      turning the catalog on. Until the answer comes the node says "Loading…". Since 2026-12-30 a redirect is
      followed without those headers where it leads to another server, a chat's start asks too, and so does a sign-in
      after an error *(works4, merged locally into main in `7c8a47c` and included in 1.1.63)*.
    - *Claude's models, kept beside it (2026-12-24)* *(found while mending the model lists,
      [note 213](213-agents.quality-and-open-work.md), "Backend-correct tabs", 7; built on own-cloud, from local main at
      `0af4f498`, merged locally into main in `87c64362` and included in 1.1.58)*: a window whose Agents sidebar is open
      as it starts asks for Claude's models and, a moment later, for these skills. Until now one counter told a late
      answer of either list from the latest ask (`catalogGen`, since 1.1.44), so asking for the skills dropped the
      models: a tab on `~/.claude` or an API key offered "default" and no other model until **Agents: Refresh Model
      Lists**, which in turn dropped skills still on their way. The skills' ask has no counter now: its own "Loading…"
      says whether its answer is still waited for (`fetchCatalogSkills`).
    - *The tree:* the catalog's row is the node, named "<company>'s skills", with its one switch. On, it opens on its
      groups (by each skill's `category`; none, "other"), each with its count: those `open` names first, in that order,
      then the rest by name. Every group starts closed *(Sean, 2026-12-19: "when you open up the skills tab, by defualt
      the first tree node expands? if we do, can we not do that? show everything collapsed for the first time"; before,
      the `open` groups started open; built on works7, merged locally into main in `63c545a1` and included in 1.1.50)*.
      The node itself showed its groups with no way to close it *(my call)*, until 2026-12-24 (below). A group's leaves
      are its skills, by name: the name, its version, and its description on hover. A click on a leaf does nothing: the
      catalog is one switch, and fetching a skill into the user's own folder is a separate step *(my call)*. Off, the
      node has nothing under it. Which groups the user opened or closed is kept for the window *(my call)*. The search
      box finds leaves by name, description or group, showing each match with its group and the node.
    - *No line under it (2026-12-27)* *(Sean, with a screenshot of the Skills tab: "remvoe the horizontal bar below …'s
      skills"; built on no-skills-line, merged locally into main in `a33d5547` and included in 1.1.61)*: the rows that
      follow come right under the node and all it holds. From 1.1.50 to 1.1.60 a thin line stood between them, so that
      a skill with no twisty below it didn't read as one of the catalog's groups *(Sean, 2026-12-20: "is
      agentic-works-items under …'s skills or not? hard to tell, can we have a horizontal devider?"; built on
      skills-divider, merged locally into main in `bf15f5a7`)*. Since 2026-12-24 (both below) the node starts closed,
      and the skill he asked about, Agentic Works' own, is under a node of its own.
    - *Every node closes (2026-12-24)* *(Sean, with a screenshot of the Skills tab: "…'s skills is not collapsiable, can
      we make it collapsable and collapsed by default? and otehr skills like anthroipc-skills, can we show them in
      parent nodes?"; built on skills-tree, from local main at `6fb3fa25`, merged locally into main in `656b2c0b` and
      included in 1.1.57)*: the catalog's node starts closed, and a click on its row opens or closes it; turning it on
      opens it, so what came with it is seen *(my call)*. The skills whose name has a group before the colon,
      claude.ai's (`anthropic-skills`) and each plugin's, come last, each group under a node of its name with its count,
      closed at first; under it a skill goes by its own name, the whole one on hover. The user's own, the folder's and
      the company's copied skills stay rows of their own *(my call)*. The search finds skills in closed nodes, each
      shown under its node. What is open is kept for the window.
    - *Agentic Works' own three under a node too (2026-12-24)* *(Sean: "i have 3 agentic works skills, can we do the
      tree structure as well"; built on own-skills-node, merged locally into main in `59ec99cb` and included
      in 1.1.58)*: `agentic-works-items`, `-search` and `-topic` are under **agentic-works**, the first of the
      nodes, closed at first, as items, search and topic, the whole name on hover. Only the names it ships go there:
      a skill of the user's own that begins so stays a row, as does a folder's copy *(my call)*. *(Four since
      [note 612](612-needs-you.in-your-own-words.md), with `-needs-you`.)*
    - *The Agents tab's too (2026-12-27)* *(Sean: "it shows a lot of pstack lines, can we group them, into pstack
      node?"; built on agents-nodes, merged locally into main in `27ce0ec7` and included in 1.1.61)*: pstack's plugin
      brings 27 agents, most of them one for a model and an effort. A plugin's agents are under a node as its skills
      are, `pstack, tstack` for pstack's, after the folder's and the user's own: closed at first, with their count, each
      by the rest of its name, the whole one on hover, and found by the search. The node opens and closes apart from the
      Skills tab's of the same name. The Commands and MCP tabs stay plain lists *(my calls)*, until 2026-12-30, when the
      repositories' nodes came to them ([note 253](253-skills.from-repos.md#tree)).
    - *claude.ai's skills once each (2026-12-24)* *(my call)*: Claude Code keeps a synced copy for each account signed
      in on the machine (`~/.claude/skills/synced/<account>`), so with three accounts each skill was listed three times.
      The list shows a name once, from the account synced last. It doesn't tell which account a chat runs on, so a skill
      only one account has is listed for all.
    - *The company's copied skills* (its file's `skills`) are no longer under a header of the company's name: each is an
      ordinary row with its switch, `core` beside one on by default, among the user's skills. The header line ("…'s
      skills · N of M on", All on, All off) is gone: the skills a company copies aren't its catalog *(Sean: "do we need
      the greyed second line?")*.
    - *The catalog's own name stays in sight (2026-12-24)* *(found while giving a company's tool a longer, clearer name,
      Sean: "do as you suggest"; built on email-box-and-skills-row, merged locally into main in `6764f4a6` and included
      in 1.1.58)*: its row says "not connected yet · via <server name>", until then the other way round, and where the
      side bar has no room for all of it that line is cut at its end, the row's own name last of all. The line never
      gave way before. With a server's name of 21 characters it left one letter of the row's own in a side bar 314 px
      wide, and at 250 px it pushed the switch out of sight. The words "not connected yet" are on hover too, as the
      server's name was *(my calls)*. A connected row, or one with room for all of it, takes the room it did.
    - *Codex's skills too, and every pack's (2026-12-26)* *(Sean, with a screenshot of the Skills tab: "why don't i see
      skills for codex here?", "yes" to one list with each agent's icon on its rows and a group for Codex's own, then
      "what about tstack, pstack, superpowers skills??"; built on codex-skills, merged locally into main in `ef63804f`
      and included in 1.1.60)*: the list held only what Claude Code loads, and of its plugins only those
      `settings.json` turns on.
      - *Who has it:* at the end of each row, before its switch, Claude's icon, Codex's or both, as in the Sessions tab,
        each in a column of its own; on a node, those of all its skills; on the catalog and its skills, Claude's, as
        Codex isn't given it (both since 2026-12-27, where the company gives it to Codex tabs: [note
        823](823-company.servers-in-codex.md)). Since 2026-12-30 one that the chat has itself is without Claude's: [note
        253](253-skills.from-repos.md#catalog). The end of the row was picked from pictures of three places: names and
        the tree stay where they were *(my call)*. With no Codex home on the computer there are no icons, and the list
        is Claude's alone.
      - *In line down the list* *(Sean, 2026-12-27, with a screenshot of the Skills tab: "can we align the lines better?
        the icons are not aligned"; built on skills-align, merged locally into main in `3cf85bfd` and included
        in 1.1.61)*: while any row has a switch, one with none keeps the switch's place free, so Claude's icons, Codex's
        and the switches each stand in one column; with no Codex home, the words before the switches do. Until then the
        icons of a row with no switch stood 34 px further right. In a side bar too narrow for all of such a row, its
        words are cut, "claude.ai · 15" say, and its name keeps a letter or two, 16 px *(my call)*. With no switch in
        the list, and in the other tabs, no place is kept.
      - *One that both have is one row:* one `SKILL.md`, whatever folder or link leads to it, or the same name from the
        same place (yours, this folder, one plugin or pack). A click opens Claude's file. On hover are both files, and
        Codex's name for it where that is another (`superpowers:brainstorming`, of Trivialpowers); the search finds it
        by that name too.
      - *Two nodes of Codex's alone, last:* **Codex**, the skills built into it (with a capital, as OpenAI's plugin for
        Claude Code is named `codex`), and **openai-plugins**, those of the ChatGPT account's plugins, which Codex keeps
        in its cache. Which of these are on is kept with the account and in no file, so all are listed, and the node
        says so on hover *(my calls)*.
      - *The packs* are listed wherever they are installed, since a chat is handed its own whatever `settings.json` and
        `config.toml` say ([note 251](251-skills.packs.md)); so are their agents, commands and MCP servers, in those
        tabs. pstack's node is named `pstack, tstack`: tstack is pstack's skills under rules of its own. Any other
        plugin that is off stays out *(my call)*.
      - *Read from the files Codex reads, with no Codex started* (`src/codexSkills.js`; the rules are Codex 0.159.0's):
        `~/.agents/skills` and `~/.codex/skills`; built in, `~/.codex/skills/.system`; for the whole computer,
        `/etc/codex/skills`; and `.agents/skills` and `.codex/skills` in each folder from the nearest with a `.git` down
        to this one. In each, six folders down, links followed and hidden folders not; one with no description is left
        out. Of a plugin, its newest version in `~/.codex/plugins/cache`, in the folders its manifest names. What
        `config.toml` turns off, one skill by its name or file, the built-in ones or all plugins, stays out. The test
        builds a home with a skill in every kind of place and holds the list to the bundled Codex's own `skills/list`.
      - *Claude's own rows, put right for it* (found while building, and by its review; tried against the bundled Claude
        Code): a skill whose folder is a link is listed, such as one to the copy Codex reads, and so are those of the
        folders above this one in its repository. With them left out, a skill that both have would have been marked as
        Codex's alone. One `SKILL.md` that several folders lead to is one row, so with the home folder open the user's
        own are no longer there twice. A description that starts on the line after its key is read, for agents too.
      - *What is on is what a chat in this folder gets.* A skill turned off in Claude Code's `/skills` isn't listed (its
        `skillOverrides`, which go by the name of the skill's folder), and a plugin turned on for this project alone is,
        its agents, commands and MCP servers too, in those tabs. Claude Code reads both from the user's `settings.json`,
        this folder's `.claude/settings.json` and `settings.local.json`, then the `settings.local.json` at the top of
        the repository (for a worktree, of its main checkout); for each skill or plugin the last one to name it counts.
      - *A plugin's skills* are read from `skills/` and from each folder its manifest names, each of them one skill or a
        folder of skills, under the name the manifest gives the plugin; a plugin with neither may be one skill itself.
      - *Not read.* For Codex: inline tables in `config.toml`; a project's own `config.toml`, the computer's and a
        profile's; `project_root_markers`; plugins in the Agent Plugins format; and a skill's own word that it is for
        another OpenAI product. For Claude: outside a repository, the skills of the folders above; those of the window's
        other folders; in a worktree with no `.claude/skills`, its main checkout's; a marketplace's own word on where a
        plugin's skills are; plugins synced from claude.ai or kept in a skills folder; what an administrator sets for
        the computer; and those built into Claude Code, which are in no file. For both: front matter past a file's
        first 8 KB.
      - *Listed though the agent doesn't load it:* a project's skill of the same name as one of the user's, of which
        Claude Code takes the user's; one whose name is over 64 characters, or whose front matter isn't YAML, which
        Codex refuses; and those of the one of OpenAI's own marketplaces that Codex leaves out by how a chat is signed
        in.

- **An email step that the company's sign-ins get — Built (0.5.7)** *(Sean, 2026-11-25: the gateway's sign-in
  window asked for the address; "can we have email entry box in the walk through?", the domain prefilled, and "as a
  separate step, in case, someone opts out from" the gateway)*.
  - *The file:* `email: { domain, env }` and `steps.email` (`src/company.js`; a bad section is dropped with a note).
  - *The step* (company order, after GitHub, and first since 2026-12-19, note 821; only with the section): a box
    ending in `@<domain>` with the cursor before the `@` (since 0.5.15: an empty box showing `your.name@<domain>` in
    grey, focused when the step opens; a bare name gets `@<domain>` on Save), **Save** (an address on the domain, kept
    lowercase) and **Not Now**; still editable once ticked.
  - *Where it goes:* globalState `agenticWorks.email`, which the parts share (a part's context is made from Agentic Works'); never
    logged. A setting was the other choice, but Agentic Works contributed none of its own then (it does since 1.1.51:
    [note 822](822-company.publishing-the-file.md)). The Jira form's email starts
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
  - *Only for a profile (2026-12-27)* *(Sean, of the Skills tab: "it should be claude icon instead of [the company's],
    right? does [the company's] icon mean [the company's] ai gateway and claude?"; of the session list: "is it the same
    case"; "yes"; built on claude-own-icon, merged locally into main in `98bd66c` and included in 1.1.61)*: the mark
    reads as the company's gateway, so a line that only says Claude has Claude's own icon: who has a skill, the past
    sessions (the Sessions tab, All sessions…, the + menu's Go back to and VS Code's own box), "Continued on Claude" in
    a chat, and the + menu's row for a tab with no profile, whose tab had Claude's icon already *(the last two my
    call)*. The mark stays where it is a profile's: its tabs, the footer and the lists of profiles, and since 2026-12-28
    the button that opens an item's chat ([note 224](224-tab.open-chat.md), *The button is an icon*). A past session
    doesn't say which profile it ran on. Without Claude Code there is no icon of Claude's to show: the letter C, and in
    VS Code's box none. Codex's lines show what they did.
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
    there (note [810](810-install.installer.md), step 6). *(the approach Sean approved, 2026-11-29)*
  - *Updates:* an update comes in a new folder beside the old one, with the bird in it, and VS Code restarts the
    extension host within seconds, so its first window read the bird before the new version could copy the mark in.
    So while the Agents part runs (Production only), it watches the extensions folder (or, where that can't be
    watched, lists it every 5 s) and copies the wanted icon over a newer version's `parts/agents/media/ai.svg` as it
    lands, waiting up to a minute for a folder still being unpacked; older versions and other extensions are left
    alone. And when a window still read the other icon as it started (its start had to write the file), it offers a
    reload once: "The company's icon shows after a reload." (or "The AI icon …" for the bird), with a Reload button.
    *(2026-12-02, approved: patch as it lands, and ask once when that was too late)*
  - *Its own VS Code's launcher (Linux):* a `.vsix` installed by hand (`<command> --install-extension … --force`) while
    that VS Code is closed brings the bird back, and nothing puts the mark in before its next start reads it: that
    window showed the bird and offered the reload (seen 2026-12-06, twice). So the launcher (note
    [811](811-install.own-vscode.md)) runs the installer's own `ai-icon` (note 810, step 6) on its extensions folder
    before it starts VS Code, whenever the company file is there, from a copy of the helper that the installer's
    launcher step keeps in its folder (`<root>/agentic-works-install-helper`). It prints nothing and never keeps VS Code
    from starting; without the company file, the copy or a python3 it runs nothing, and the Agents part's start does it,
    as before. A Reload Window doesn't go through the launcher. *(Sean, 2026-12-06: "the [company's] launcher copy the
    icon in before it starts VS Code"; built on `works5` from local `main` at `2684f71`, merged locally into main in
    `c248b34` and included in 1.1.38)*
    - *Claude's calls:* the helper's own step, not a second copy of its rule in the launcher, so the installer and
      the launcher can't differ; run at every launcher call, not only one that starts VS Code (about 30 ms, and
      nothing to run without a company file); python3 from the PATH as it starts; like the installer's step, it
      puts no bird back when the company file names none (the Agents part's start does).
  - *An installer run stopped before its end:* the installer's step ran near its end, after the skill packs, so a run
    stopped earlier (Ctrl-C at a step that hung) left the new version's bird in, and the window a company's setup
    opened after it, with `code` rather than the launcher, read the bird; the Agents part's start put the mark in for
    the next start and offered the reload. So the installer's step now runs right after its Agentic Works step (note
    [810](810-install.installer.md), step 6). *(Sean, 2026-12-12: "in the activity bar, why is the sessions icon
    go back to the old perch icon? we just restarted after installing from the local server", then yes to that; built
    on `works2` from local `main` at `ca5fc66`, merged locally into main in `60b9a013` and included in 1.1.41)*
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
  goes on as before ([note 710](710-permissions.per-folder.md#tmp)).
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
  was told ([note 710](710-permissions.per-folder.md#cover)).
- **A working tab's icon spins — Built (1.1.22)** *(Sean, 2026-11-29: "does vscode have a way to
  indicate a tab is busy?", then "if spinning icon works, let's remove the ...")*. While a Claude or Codex tab's agent
  works, its icon is VS Code's own spinner (the theme icon `loading~spin`), and its vendor's or the company's icon
  comes back when the turn ends. The title no longer ends in `…`; the `●` of a tab waiting for the user stays. VS Code
  has no busy state for a tab, so the icon is the way: a throwaway VS Code 1.148 showed the spinner turning on a
  webview tab, and the icon switching back and forth. *(Since then most tabs move in their own icon instead, and spin
  only where it can't: the company's mark drawn, 1.1.23; Claude's splash breathing, 1.1.32; Codex's knot drawn, 1.1.37,
  all below.)*
  - *While its background tasks run — Built (1.1.38)* *(Sean, 2026-12-06: "when there are only subagent works
    with no main work, the busy animation on the tab icon goes away. is that the desirable behavior?", then "ok" to
    "While any of a tab's background tasks run, including subagents, keep its icon showing the same busy animation as
    during a turn"; built on `works8` from local `main` at `dc13c41`, merged locally into main in `802653e` and
    included in 1.1.38)*. The
    icon followed the turn alone. Between turns the working line said what ran in the background, in grey, since
    2026-11-19 ([the Agents part's architecture note](211-agents.architecture.md)), but the
    editor tab went still while its subagents worked, and moved again when they reported back. Now it works on, as in
    a turn, while Claude Code lists a task of the tab's running in the background, a subagent or a command, its
    housekeeping left out as Claude Code asks; it is still again once the last ends, and a task started between turns
    sets it working too (`iconWorking`, `parts/agents/src/extension.js`). The working line still tells the two apart,
    between turns with its own slower spinner *(my call: the "ok" was for the tab's icon)*. A command that never ends
    by itself, such as a dev server, keeps its tab working until it is stopped.
  - *Each task in the background stopped on its own — Built on stop-background-task* *(Sean, 2026-12-18, his
    working line showing a command in the background: "do we have no way to stop background work?", then "yes" to a
    stop for each task with Stop left as it is; built on works4's branch stop-background-task, from local main at
    `122a22d0`, merged locally into main in `2d49212a` and included in 1.1.47)*. Between turns there was no Stop, and
    nothing in the tab stopped such a task. Where the working line names what runs in the background, a click now
    opens their list under it, each with how long it has run and a Stop of its own, which asks Claude Code to stop
    that one (`stop_task`); the turn and the other tasks go on. It reads Stopping… until Claude Code lists the task
    no more, and one Claude Code doesn't stop is said in its words. A dev server left running can be stopped from its
    tab now ([note 215](215-agents.changes.md#one-task)).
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
  or api mode, it should show s[t]atic claude icon")*, breathing while it works. Codex tabs are as they were. *(Since
  1.1.38 a tab shows its profile's icon: the company's mark on the company's profile and on any it is picked for, and a
  cube on Bedrock. A profile's own icon, and a cube for Bedrock, below.)*
  - *Where:* the editor tab's icon, and the tab's badge in the sidebar's tab strip, which follows the route but doesn't
    move. Every other Claude badge keeps the company's mark: the New Claude Tab buttons, the + menu, the footer and the
    past-sessions list *(my call: they stand for Claude in the window, not for one tab's route;
    until 2026-12-27, above)*.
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
  - *It fades as it breathes — Built (1.1.37)* *(Sean, 2026-12-05: "the splashing claude animated
    icon in the tab name, it's hard to see that the session is busy. can we do color pulsating effect as well?"; of four
    mockups, the breathing as it was, a glow to near white, a fade, and a pulse to VS Code's blue, he picked "C", the
    fade)*. While the rays breathe, the whole splash fades to a quarter and back every 1.2 seconds, smoothly, so a
    working tab is seen among still ones. The middle and the rays fade as one, so where they overlap it never shows
    darker. It is still the one file, so the editor tab and the working line fade in step. A tab that waits, a gateway
    tab's drawing and the spinner are as they were. Built on works2; merged locally into main in 953be9d (2026-12-05)
    and included in 1.1.37.
- **A working Codex tab draws its knot — Built (1.1.37)** *(Sean, 2026-12-05: "codex, atm does not
  have busy icon, let's create one, i want to have it similar to [company's] animation. so the 2 triangles will be
  drawn"; of three mockups, two triangles, the knot filled in around the clock and Codex's own ">_" mark: "it's
  combination of A and B, each triangle is double lined, so the double line will be drawn"; then of two drawings of
  that, "D", one side at a time)*. While a Codex tab showing the Codex extension's knot works, its icon is the knot
  being drawn, and the still knot comes back when the turn ends. The knot is six bands woven round a hexagon; read as
  two triangles, each side of a triangle is a double line: the band along that side of the hexagon and, outside it,
  the band before, on its way round.
  Built on works2; merged locally into main in 953be9d (2026-12-05) and included in 1.1.37.
  - *The drawing:* over a faint copy of the knot (at 22%), one triangle is drawn a side at a time, each side's two lines
    together, the outer one curling round a petal at the triangle's corner: the left side, the upper right, the lower
    right; then the other triangle's upper left, right and lower left. Then it fades and starts again, every 4 seconds,
    on the company's drawing's clock: drawn by 78% of the round, gone by 90%. It is drawn as one group, so where lines
    cross it never shows darker. Its working line draws it too, in place of the spinner (below).
  - *The first triangle is drawn whole — Built on the branch `codex-icon-whole`, merged locally into main in `0af55c19`
    and included in 1.1.63* *(Sean, 2026-12-29: "the first one, it draws as discontin[uous] lines for the second
    [triangle], can we do that in continuous lines and gets fixed when the second one overlaps?", then "yes" to a
    mock-up beside the icon as it was)*. In the knot a triangle's lines end or turn off where the other triangle's pass.
    Until then both triangles were clipped to the knot from the start, so the first one stood in six pieces until the
    second closed the gaps. Now its two lines run on across those gaps, unbroken, each closed by 39% of the round, as
    the second triangle starts:
    - The second is drawn as the knot has it, clipped to the knot's outline. Behind the pens of each of its sides goes a
      wipe, between the side's two lines, which takes off what of the first triangle isn't in the knot there. So each
      crossing turns into the knot's just as the second triangle passes it.
    - Drawn, at 78%, the lines give way to the knot itself, which then fades: it ends on exactly the knot, however
      close the lines came *(my call)*.
    - Both lines of a side of the first triangle take all of the side's time, so that neither stops at a corner to wait
      for the other. The second's go at one pace, as both triangles' did *(my call)*.
    - Its pen is a band wide and a hair, as nothing trims its lines; the second's is wider than a band, as before.
    - A knot whose petals' ends are too small for the first triangle's outer line to reach its next side makes no
      drawing: such a tab spins.
    - *Checked:* the Agents tests; and the knots of the installed Codex extension (26.1212.42035) in headless Chromium,
      stopped at moments of the round, as a drawing, as an image and as a CSS background, large and at a tab's 16 px. At
      78% it is the knot, but for the faint copy under it, which shows at its edges (14 of 255 at most, the black one).
      Four of them running take about a tenth more of the processor than before. And on tabs of a VS Code (1.148.0) off
      screen, put there by a small extension beside the icon as it was: in a dark theme, and in a light one at twice
      the resolution, the first triangle stands whole before the second starts. Not yet seen on a working Codex tab.
  - *Made from the installed Codex extension's knots* as a tab starts working, the white one of its activity bar and
    that one's black twin, so Agentic Works ships nothing of OpenAI's (`parts/agents/src/knotIcon.js`; written as
    Claude's splash is, one file for each knot, named after what is in it and kept, `src/iconFiles.js`). A light
    theme's drawing is made from the black knot, a dark one's from the white, each in its own colour *(my call)*. The
    knot's measures are read from the file, not assumed: the hexagon, six straight sides turning 60° (± 3°), all within
    10% of one length; along each side, outside it, three straight edges at the same offsets on every side (within
    10%), the first two its petal's; and each petal's end a circle, tangent to the inner edge of the band outside it,
    ahead clockwise. A knot woven the other way, a petal turned off its side, a band wider than the rest: no knot.
  - *In step,* drawn as the company's mark is (above): the window's working Codex tabs all show one copy, and a Codex
    tab that starts working gives them all a new one, so they start over together, the first triangle first *(my call,
    as for the company's drawing)*. The copy goes when the last of them stops, is closed or moves to the sidebar. The
    company's drawing is a drawing of its own: a Codex tab that starts doesn't start it over.
  - *Which tabs:* a Codex tab showing the Codex extension's knot. A company file with a mark of its own for Codex tabs
    (`icons.codex`) keeps it, drawn or spinning as before; a company file without one changes nothing of this. A tab
    that waits shows the still knot, as before.
  - *When it can't:* the Codex extension isn't installed, its icon isn't such a knot (another shape, a transform, a
    style of its own), or its white knot has no black twin: a working tab spins, as before, and the log says why,
    once *(my call)*.
  - *Checked:* the Agents tests, on a knot drawn for them (`parts/agents/test/knotFixture.js`), so no test carries
    OpenAI's mark; and the knots of the installed Codex extension (26.1120.50957), drawn in headless Chromium at ten
    times their size. Fully drawn, the drawing matches the knot to within 36 of 255 at every pixel for the white knot
    and 22 for the black; frame by frame it follows mockup D, apart from up to 107 of 57,600 pixels at the strokes'
    heads while they move. Not yet seen on a VS Code tab.
- **The working line moves as its tab does, and its topic has no label — Built (1.1.33)**
  *(Sean, 2026-12-02: "atm, after the spinner above the composer, the topic, it shows new topic:. do not show the new
  topic: and the spinner, replace with the animated claude or [company's] icons", then "atm, the topic is not merge,
  it's remove new topic:")*. While a turn runs, the working line above the message box starts with what the tab's
  editor tab shows while it works, in place of the orange ring: the company's mark being drawn, or Claude's splash
  breathing. Its topic shows without a label, and follows the conversation again.
  - *The icon:* the editor tab's own file, so the two move together: the window's copy of the company's drawing (a new
    one when a tab starts working, so the line starts over with the tab, its first letter first), or the one breathing
    file; for a Codex tab, since 1.1.37, the window's copy of its knot being drawn (above)
    *(my call)*. The light or dark file goes with the theme (a light or high-contrast light theme takes the light one).
    The ring stays where nothing moves: red and still while the turn waits for an answer, grey and slow for background
    tasks between turns, and for a tab whose editor tab spins (a Codex tab without the Codex extension's knot, a
    gateway tab whose company file names no drawing, a Claude tab without Claude Code's splash). A file the page can't
    load leaves the ring till a new one comes *(my call)*. The pages may read the Agents part's `working-icons` folder
    and the folder of the company's drawing, as they read its marks' folder.
  - *In the sidebar,* which has no editor tab to keep in step with, a tab on the gateway draws the company's file
    itself, and one off it breathes *(my call)*; a Codex tab shows the file made from the knot itself, not a copy
    *(my call)*.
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
- **A bare "NEW:" before a topic is a label too — Built on topic-new-label, merged locally into main in `c13eded3` and
  included in 1.1.50** *(Sean, 2026-12-19: "why do we have NEW: for the current topic?", then "yes" to the fix as
  described)*. A tab's working line showed its topic with "NEW:" before it: Haiku had answered so, setting NEW against
  the SAME its question asks for, and the label was kept, as only a label with the word "topic" in it was left out.
  Asked again with that topic as the current one, it answered the same way: the tab's topic before it had the label too.
  A bare `New:` or `New -`, in any case and in bold or not, is now left out as `New topic:` is: SAME behind it is SAME,
  and the word alone (`NEW`) is no topic. A topic that starts with the word itself ("new login page", "new-user flow")
  is the topic's own, as is one that starts with a longer word ("news: feed layout"). A topic kept with the label comes
  back without it at the window's next start, and is asked about without it. The question is as it was, as above *(my
  call)*. An earlier version kept the word alone (`NEW`) as a topic, and `NEW: SAME` too: such a topic comes back as
  none, for the next message to name *(my call, after a review)*.
  - *Checked:* the topic tests, and a host test of tabs coming back with such topics. Each part of the change, undone
    alone, fails them: the label, the word alone, SAME behind it on a kept topic, and "new" as a whole word. The
    Agents part's offline tests pass. Not yet seen in VS Code.
  - *Known limits:* other labels Haiku might make up ("Updated topic:") still show, and so do `NEW` on a line of its
    own above the topic, `**NEW**` with no colon after it, and a dash with no spaces (`NEW—tab icons`). A topic typed
    with `New:` before it keeps it until the window's next start.
- **The working line says Compacting… while Claude compacts — Built (1.1.40)** *(Sean,
  2026-12-11: "when context is compacted on claude, atm, above the composer, it shows working... is it possible to say
  compacting...?", then "yes" to the change as described; built on works2, merged locally into main in `02a176dc` and
  included in 1.1.40)*.
  While Claude Code compacts a Claude tab's conversation, by
  /compact or by itself, the working line above the message box says *Compacting…* where it said *Working…*, the turn's
  time running on. Once it is done, the line says what Claude is doing again, and the transcript's *context compacted*
  stays. A prompt waiting on the user is still said first.
  - *Between turns* *(my call)*: Claude Code also compacts a long conversation while its tab sits idle (`idleCompaction`,
    on by default). The line then says *Compacting…* in the grey of background tasks, timed from its start, with the
    tasks counted after it, so a message sent meanwhile doesn't look stuck. The tab strip and the editor tab's icon are
    as they were.
  - *A failure* *(my call)*: the transcript says *context not compacted:* and Claude Code's reason, or *context not
    compacted* alone when it gives none; nothing when the user stopped it. A /compact the user typed that fails may give
    its reason twice, in that note and on the turn's own line.
  - *How it's read:* Claude Code (2.1.321) sends a status of `compacting` as it starts and again every 30 seconds, and
    as it ends a status naming no mode, with `compact_result: 'failed'` and `compact_error` when it failed. A status
    naming the mode it changed to says nothing of compacting. The agent tells the tab once as it starts and once as it
    ends (`compacting`, `parts/agents/src/claudeAgent.js`); the compact boundary, a request of the conversation's own
    and the process ending end it too. The tab keeps since when, in its state as its background tasks are; a restart
    clears it.
  - *Codex:* its SDK says nothing of compacting, so a Codex tab still says *Working…*.
  - *Checked:* the Agents tests (the agent's, the host's and the page's). Not yet seen in VS Code.
- **A tab's topic is kept as no session — Built (1.1.35)** *(Sean, 2026-12-05: "looking at the session list,
  there are Repos file search... sessions, what are they?", then "yes" to stopping them and deleting the ones kept)*.
  Each topic question was a session of its own: `claude -p` keeps every run unless told not to, so every message of six
  words or more left one more in the tab's folder, and Sessions listed them all (here, a run of rows named *Repos file
  search…*). A Claude tab now asks with `--no-session-persistence`; a Codex tab's question was kept as none already
  (`codex exec --ephemeral`).
  Merged locally into main in 83e4da3 (2026-12-05) and included in 1.1.35.
  - *Those already kept:* the 388 on the machine where this was seen, files whose only message was a topic question,
    were deleted *(Sean, 2026-12-05: "can you just delete the sessions")*; Claude Code had kept nothing else of those
    runs. Before 1.1.35 each such message left one. Anywhere else they stay, and Sessions lists
    them; passing over a session whose only message is a topic question is not built.
  - *A Claude Code without the option* (it was missing from the CLI for a while in early 2026) refuses the question:
    its tab names no topic, and the output channel says why. The Claude Code bundled today (2.1.336, 2.1.337) has it.
  - *Checked:* the host tests (the question's options, on the gateway and off it), the Agents tests and `make test`;
    and the bundled 2.1.337 itself, given the question's options and no model it could reach: no session file with the
    option, one without it. Not yet seen in VS Code.
- **The sidebar's two buttons at the top — Built (1.1.37)** *(Sean, 2026-12-05: "there's big
  vertical space on top of the two new tab buttons, can we remo[v]e it")*. With no tab of its own, the Agents
  sidebar starts with its New Claude tab and New Codex tab buttons, which sat 22 px below the view's title: the
  page's top padding (10 px) and the buttons' own top margin (12 px). They now sit 4 px below it *(my call: a hair,
  so they don't touch the title)*, and the list keeps its 14 px under them. In headless Chromium the buttons went
  from 22 px to 4 px below the top of the view. Not yet seen in VS Code.
  Built on works2; merged locally into main in 3bdb66c (2026-12-05) and included in 1.1.37.
- **Topic rules: the company's, a tab's own, and a Rules tab — Built (1.1.38)** *(2026-12-05: "a user
  should be able to customize it per session, for example, from the worker session, the user may want to prompt like
  "when deciding topic, if you're working on a handoff note, use the session name that the work was done like
  worker1"", then "i also want a company be able to customer for their company installer" and "i just wanted rules to
  show up in a list on ui, as we list skills already")*. The question a tab's topic is asked with stays Agentic Works'
  own (`parts/agents/src/topic.js`); two rules can go after it. Built on works4; merged locally into main in f59ad5f
  (2026-12-05) and included in 1.1.38.
  - *The company's:* `topic` in the company file, `{ "rule", "words" }`, both optional: text of 1 to 500 characters,
    and the most words a topic may have, 2 to 12. A bad value is dropped with a note, and the rest of the file loads.
  - *A tab's own:* the user says it in the tab, in plain words. The tab's agent saves it with a skill Agentic Works
    ships, `agentic-works-topic` (copied as `agentic-works-items` is), to the file `AGENTIC_WORKS_TOPIC_RULE` names in
    its process: `~/.config/agentic-works/topic-rules/<tab id>.md`, the rule after an optional `words: N` in front
    matter. A new rule replaces the old one, a rule dropped deletes the file, and so does closing the tab. The folder
    is made when a tab's agent first starts. A Codex tab writes there in its sandbox (the folder is one of its writable
    roots); a Claude tab asks first, as for any file outside its folder. *(My call: a file the agent writes, rather
    than a setting or a tool of its own, so it works the same in both kinds of tab.)*
  - *How they combine:* Agentic Works' question, then the company's rule, then the tab's, each named. Where they
    disagree, the later one wins, and neither can change the answer's form (SAME, or the topic alone). The limit is
    the tab's, else the company's, else 4. The model is asked for 2 to N words; an answer is still thrown away past
    N + 2 words, or past 40 characters and 10 more for each word over 4. No limit above 12 *(my call)*. The rules
    are read at each question, so a new one applies from the next message the topic is asked about.
  - *Either switched off* (since 2026-12-26, note [613](613-needs-you.rule-switches.md)): the company's with the
    setting `agents.topic.companyRule`, a tab's own with `off: true` in its file's front matter, beside `words:`. A rule
    that is off isn't in the question, from the next message on, and its limit goes with it. Its text stays. Told to,
    the tab's agent switches its own rule off or on.
  - *The Rules tab:* after Skills in the AI sidebar's explorer, one row for each rule the tab in front is asked with,
    the one that wins first: its own (*<title> (this tab)*), the company's (by its name), then Agentic Works'
    (*SAME, or a new topic of 2 to 4 words*). Hover shows the rule and its limit. A click opens the tab's file, to
    edit, the company file at its `topic` entry, or Agentic Works' question as a read-only document
    (`agentic-works:/topic-rule.md`, made from the code's own prompt). The list follows the tab in front, a rule
    saved, changed or dropped (the folder is watched), and a tab closed. *(Since
    [note 612](612-needs-you.in-your-own-words.md) each row shows its rule's words too, the folder is made as Agentic
    Works starts, and the rules of Needs you's model come after the topic's. Since 2026-12-26 a
    rule or a skill opens rendered: note [105](105-markdown.md#listed). Since the same day each rule is a line with a
    switch, the code's rules of Needs you among them, and Agentic Works' own topic rule is the first line, "Names each
    tab's work", not the last: note [613](613-needs-you.rule-switches.md).)*
  - *Not built:* a personal rule for every tab (CLAUDE.md already reaches a Claude tab's question), rules for
    anything but the topic (Needs you's since, note 612), and prefixed names for Agentic Works' own skills in the
    Skills list (only a plugin's skills get one; left as it is).
  - *Checked:* the topic, company, explorer, host and page tests, and `make test`. Not yet seen in VS Code.
- **The user sets a tab's topic — Built (1.1.38)** *(Sean, 2026-12-05: "in the session, the topic is not
  quite right, but before we fix the rules, we need a way for user to override it", then "Haiku allowed", and on
  clicking it: "it flickers? is it doable?")*. Built on works2 and merged locally into main in ed98d90 (2026-12-06)
  and included in 1.1.38.
  - *Ways in:* a click on the topic, on the working line while a turn runs or at the transcript's end between turns
    (hover says "— click to change the topic"), and **Topic…** in the tab's menu beside Rename, in the sidebar and in
    an editor tab. The topic is one element whose text is replaced, so it can be clicked while a turn runs; the line
    around it moves, which is why the menu row is there too. Since 2026-12-07 a click changes it where it is (*The
    topic changed where it is*, below).
  - *The box:* VS Code's input box, titled Topic, the topic in it and chosen: **Topic…**'s, and a click's until
    2026-12-07. What is typed is the topic, as typed, its spaces made single, up to 80 characters *(my call: no lower
    case and no word limit, as Haiku's has)*. Empty clears it, for the next message it is asked about to name; Escape
    changes nothing. Kept with the tab, as Haiku's is. Both kinds of tab *(my call)*.
  - *Haiku goes on:* it is given the user's topic as the current one; its SAME keeps it, and a new topic of its own
    replaces it. A question already out about an earlier message is dropped when the user sets one.
  - *Checked:* the host and page tests and the part's offline suite. Not seen in VS Code then; Sean used it there by
    2026-12-07 (*The topic changed where it is*, below).
- **A Claude tab on a profile without Haiku names its topic with its own model — Built (1.1.38)** *(Sean,
  2026-12-06: "to determine topic like "worker session setup", we use haiku, right? and haiku is anthropic model?
  what's the fallback for openai, then?", then "what do you suggest?", and "yes" to that profile's tabs using their
  own model, as a Codex tab does on Bedrock; built on `works8` from local `main` at `65ed65f`, merged locally into
  main in `8e72727` and included in 1.1.38)*.
  A Claude tab's topic is asked of Haiku (`claude -p --model haiku`) where the tab runs. On a
  profile that won't serve Haiku, a gateway without it or Bedrock with it not turned on, no topic was named, and the
  output channel said so at every message of six words or more. Now, when Claude Code says the profile won't serve
  that model, the same question goes to the model the tab's process runs: its own (at its effort, where the gateway
  puts that in the name) or, with none chosen, its default. That profile's later questions go there at once, from each
  of its tabs, until the window reloads, and the output channel says so once, with Claude Code's line. Codex tabs are
  as they were.
  - *How it's known:* Claude Code's own words in print mode (2.1.119), `Run --model to pick a different model` or
    `Try --model to switch to …`, after a 404 from the API or a gateway and after Bedrock's errors about the model id;
    and a LiteLLM gateway's "Invalid model name" (400) and "not allowed to access model" (401) (`Topic.modelMissing`).
    *(My call: the run's own failure, since neither a gateway file nor Bedrock says up front whether Haiku is served;
    and only those words, so an overloaded or slow Haiku, or a failed sign-in, is as before: no topic, and a line.)*
  - *Remembered for the window, by profile* *(my call)*: a reload asks Haiku again, so a gateway that starts serving
    it is used again. A profile moved to another backend keeps asking its tabs' own models until then.
  - *Never another vendor:* a Claude tab doesn't ask a GPT model, nor a Codex tab Haiku, since the message would go to
    a second company, on another login and bill *(my suggestion, before Sean's "yes")*.
  - *Cost:* the tab's own model is bigger than Haiku, so each topic on such a profile costs more.
  - *Known limits:* if Claude Code's words change, such a profile is back to no topic and a line at each message.
  - *Checked:* the topic and host tests (Claude Code's 404 on stdout, Bedrock's on stderr, a LiteLLM gateway's 400 on
    a gateway whose model names carry the effort), each part of the change undone in turn, and `make test`. Not yet
    seen in VS Code.
- **The explorers' search has the focus — Built (1.1.38)** *(Sean, 2026-12-05: "for sessions and teams
  explorers, the search entry, can we give it focus when the tab is select[ed] and switched to?")*. With no tab of its
  own, the Agents sidebar is an explorer (Sessions, Skills, Rules, MCP, Agents, Commands). Its search box now takes
  the focus when a tab is picked and when the view is switched to, so typing searches at once. The Teams sidebar's
  filter (*Filter chats and channels*) takes it the same way when its view is switched to.
  - *Switched to* is VS Code giving the view the focus, from the Activity Bar or a command that focuses the view
    *(my call)*. A view that is only shown, as when the window opens with the sidebar showing, takes no focus from an
    editor.
  - Something else in the page that holds the focus keeps it: a new-tab button, say, as the lists come again. Going to
    an editor and back still brings the focus to the search, because the page loses its focus to the editor. Only the
    focus moves; the search's text isn't selected *(my call)*.
  - The host sends the explorer's lists again each time the view is shown. A search typed into keeps the focus, its text
    and its cursor as they come. Lists that come to a view just opened, after VS Code gave it the focus, put the focus in
    the search. On a page without the focus (the user is in an editor) they take none.
  - Teams: only while its lists show; signed out, the filter is left alone *(my call)*. `/` and *Teams: Filter Chats
    and Channels* still put the focus there.
  - **A press is not the view switched to** (2026-12-18) *(Sean: "on teams chat, often, when i scroll down on the
    sidebar and click a chat, the sidebar just scrolls back to the top doing nothing. If I repeat that again, it works
    then, why?")*. A page without the focus gets it between the press and the release, so the first click after an
    editor had the focus (as after opening a chat) handed the filter the focus. The filter, at the top, scrolled the
    list to it, the release landed on another row, and no click came; the second click, on a page with the focus,
    worked. Now the focus that comes with a press leaves the filter alone, and the filter, taking the focus as the view
    is switched to, leaves the list where it is (`preventScroll`). The press is forgotten at its release, as the focus
    comes, or as the page loses the focus. The Agents explorer isn't touched: its rows scroll in a box of their own,
    under the search, so the search taking the focus moves nothing. Built on works7, merged locally into main in
    `7f62d9d3` and included in 1.1.47.
  - *Checked:*
    - The page tests in both parts. Each rule, removed in turn, made a test fail.
    - Headless Chromium, with the real pages nested and focused the way VS Code 1.148 nests and focuses a view: the
      search and the filter took the focus and the typing. Clicking a button or plain text, and dragging over text,
      worked as before.
    - Not yet seen in VS Code.
  Built on works2; merged locally into main in ddf569e (2026-12-05) and included in 1.1.38.
- **The topic between turns, at the transcript's end — Built (1.1.38)** *(2026-12-05: "the topic atm shows
  only when the session is busy. but it would be good if we can show the topic when the last message is turn message,
  maybe before the done ... if the last message is not the turn summary, show the topic right aligned", then "yes" to
  the suggestion)*. While a turn runs, the tab's topic is in the working line, as before. Between turns it is at the end
  of the transcript: first in the turn's summary line when that is the last thing in it (*repos copy pins handoff ·
  done · 72.1s · …*), else on a line of its own under the last thing, right-aligned in the summary line's small grey
  type. A tab brought back after a window reload is drawn from its session file, which gives no summary lines, so it
  takes the line of its own; a page drawn again from the host's own record (a tab moved to the sidebar, say) has them.
  The page had the topic all along: only the page changed (`parts/agents/src/webview.js`, `placeTopic`).
  - *One place:* only the last summary line carries the topic. When anything comes after it (a note, say), the topic
    moves under that, and an earlier summary keeps none *(my call: most would repeat the same few words)*. It was the
    grey of the rest of the line, as it was dimmed in the working line *(my call)*; it is muted yellow in both now
    (*A tab's topic in muted yellow, wherever it shows*, below).
  - *A message just sent:* the page is told of the message a moment before it is told the tab works, so the topic is
    held off the end until the next word from the host: it goes from the end to the working line, never under the
    message. A message whose turn doesn't start gets it back under what comes next (an error, say).
  - *As before:* no topic, or nothing in the transcript, shows nothing. Background tasks between turns keep the working
    line's *In the background: …*, without the topic, which is at the end. The line scrolls with the transcript, and
    the transcript keeps to its end when the line comes. A topic that changes between turns changes where it is.
  - *Checked:* the page tests (each of 13 rules, removed in turn, made one fail) and `make test`; and the page drawn in
    headless Chrome both ways. Not yet seen in VS Code.
  Built on works4; merged locally into main in b534f70 (2026-12-05) and included in 1.1.38.
- **A tab's topic in muted yellow, wherever it shows — Built (1.1.38)** *(Sean, 2026-12-06, at a working
  line reading "Working… · handoff note workflow · 19m 05s": "the topic, that reads as 'handoff note workflow' in the
  screen shot, can we do muted yellow everywhere?")*. The topic was the grey of the line it is in, and dimmed on the
  working line. Now it is muted yellow in both places the page draws it, in an editor tab and in the sidebar: on the
  working line while a turn runs, and between turns at the transcript's end, in the last summary line or on a line of
  its own (`parts/agents/src/webview.js`).
  - *The yellow:* the theme's own (`charts.yellow`), mixed 70% with the grey of the line it is in
    (`descriptionForeground`), one rule for every topic *(my call)*. It follows the theme: a soft gold on a dark theme,
    a mustard on a light one, where a paler yellow could not be read on white, and never the full yellow the page gives
    a warning. The working line no longer dims it, so the two places match *(my call)*.
  - *The dots:* the `·` before it on the working line, and the one after it in a summary line, keep the line's grey
    *(my call)*. The one after it is a span of its own inside the topic (`.sep`), not drawn by CSS, so a summary line
    copied from the transcript still reads *handoff note workflow · done · …*.
  - *Not the page's to color:* the topic in the box **Topic…** opens, in its hover text and in the output channel's
    lines stays as VS Code draws it.
  - *Checked:* the page tests (each new rule, undone in turn, made one fail), the part's offline suite and `make test`;
    and the two lines drawn in headless Chrome with Light Modern's, Dark Modern's, Light+'s, Dark+'s and both
    high-contrast themes' colors. Not yet seen in VS Code.
  Built on works6 from main at `d9450cd`; merged locally into main in `f6e5fb5` (2026-12-06) and included in 1.1.38.
- **A short reply asks for the topic, with the answer before it — Built (1.1.38)** *(Sean, 2026-12-06:
  "works8's current topic reads as worker session setup and it should be something like busy icon on only subagent
  works. the reason is i guess the topic decision calls to haiku happens only with my prompts. but this case, a prompt
  response had the clue", then "wouldn't that add LLM cost significantly?", and, to the figures below and to building
  it, "add that to the doc and yes")*. A message under six words asked nothing, so a tab whose user took up something
  new in a word kept its old topic: works8 stayed at *worker session setup* after his "ok" to its own one-line
  suggestion for the busy icon. Once a tab has an answer, such a message is a reply and is asked about too, with the
  agent's last answer before it, which is where its subject is. A message of six words or more is asked as before,
  without the answer. Built on works9, from local main at `65ed65f`; merged locally into main in `e48b63d`
  (2026-12-06) and included in 1.1.38. *Since 2026-12-22 every message is asked with the answer before it, in a new
  question: The topic names one piece of work, below.*
  - *The answer:* the last text the tab's transcript shows, so a tab restarted, or brought back after a reload, still
    has it. Whole up to 1,500 characters, else its first 1,000 and last 500 with an ellipsis between *(my call: an
    answer's end is where it asks what the reply answers; what was agreed was its start)*. The question names it as
    what the message replies to: SAME when the two go on with the current topic, else a new one. A short message with
    no answer before it (a tab's first) still asks nothing, and so does a slash command (*/compact*), which replies
    to nothing *(my call)*. Agentic Works' own rule, the Rules tab's read-only document, shows both questions.
  - *Every answer said:* each answer goes to the Agents part's output channel (*Perch*) now, one line: SAME and the
    topic it keeps, the new topic and the one it replaces, an answer that is no topic (its first 120 characters, or that
    it was empty), and one a later question or the user's own topic overtook. A reply's line says it was asked with the
    answer. Before, only failures were written, which is why works8's other miss can't be explained: its 24-word message
    was asked and the topic stayed, so the answer was SAME or one thrown away, and nothing recorded which.
  - *What it costs (2026-12-06; estimated, no question measured):* little. A question is a `claude -p` of its own with
    no tools, MCP servers or hooks: its input is mostly Claude Code's own instructions and the CLAUDE.md files, a few
    thousand tokens, and its output a few words. At Haiku 5.5's API price ($0.10 a million input tokens, $0.50 a
    million output), that is about $0.0005 a question, and the answer's 1,500 characters (about 400 tokens) add about
    $0.00004. That day, the Claude tabs of one profile on the machine where this was asked had 150 messages typed by
    the time of asking, 68 of them under six words: asking those too is about 68 more questions, some 4¢ a day.
    works8's turns that day came to about $0.081 for a 1.6 s one and $1.28 for a long one, so a day of the extra
    questions costs about half the smaller. And a tab on a Claude sign-in, as works8 is, asks on its own login, off
    any gateway, so its questions use a little of the plan's usage, not money. On a gateway, `haiku` is the model the
    gateway's settings name for it; the machine where this was asked pins every model name, haiku's too, to a GPT
    Luna model, which LiteLLM's table prices as Haiku 5.5 (gpt-6-luna) or at twice that (gpt-5.6-luna).
  - *Checked:* the topic and host tests, the part's offline suite and `make test`. No question was put to Haiku
    itself; not seen in VS Code then (works5's "continue", in the next entry, was asked about there).
- **The topic names one piece of work, and every message is asked with the answer before it — Built on
  topic-new-work** *(Sean, 2026-12-22, at works5's working line: "works5 is sitll working on vulnerabilities task? why
  does the topic says pr 622 merge safety?", then "yes" to changing how the topic is asked, tried on Haiku with that
  morning's messages first)*. works5's topic was *pr 622 merge safety* when he asked it, in a message of 45 words, to
  deal with the repositories' security alerts first. Haiku answered SAME, and SAME again at his "continue" to its
  answer about them, so the tab worked on the alerts under the pull request's topic. The question gave it the topic's
  few words and the message alone: it matched them, it seems, by kind of work, both about the repository's safety,
  and kept the topic when in doubt. Built on topic-new-work, from local main at `19c7fb8d`; merged locally into main
  in `c14a58a1` (2026-12-22) and included in 1.1.54.
  - *The question:* a topic names the one piece of work the agent is on (a pull request, a branch, a bug, a feature, a
    ticket, a mail, a question). A follow-up, a correction, a go-ahead, a question or remark about it, or a greeting is
    SAME; another piece of work, even one of the same kind (another pull request, another branch's handoff, another
    bug), a related one or one to do first, gets a new topic. A current topic that names no particular work (a
    greeting, next steps in general) counts as none, for the message to name. Made-up examples follow the question:
    a login page bug kept through a question about its tests and a hello, and new topics for a signup form, security
    alerts to fix first, a "continue" to an answer about a parser upgrade, and another branch's handoff note.
  - *The answer with every message:* a message of six words or more is asked with the agent's last answer before it
    too, cut as a reply's is (whole up to 1,500 characters, else its first 1,000 and last 500). A reply has its own
    question: unless it asks for something else itself, it goes on with the work the answer is about, and the topic
    stays only if that is the work the topic names. A tab with no topic yet is asked for one, with the answer when it
    has one. Agentic Works' rule in the Rules tab shows the three questions, and a reply's line in the output channel
    now says it was asked about the answer's work.
  - *Tried first (my calls):* twelve versions of the question, each put to Haiku as a tab puts it, on 69 messages from
    this machine's tabs that I labelled, then the best few on that morning's 60, labelled first by a subagent that
    saw no answers. Right on the 69: today's question 47 and 54 in two runs (and 52 of an earlier set of 70), this
    one 64, 63 and 64 in three. On the 60: 45 and 45, this one 49 and 49; topics kept that should have changed went
    from 11 to 10, and topics changed that should have stayed from 4 to 1. works5's 45-word message got a new topic in
    3 runs of 3, against 2 of 3 for today's question (and SAME from production that morning). Dropped: the model
    giving its reason before the topic (harder to read, no better) and the question naming the message the topic was
    named for (no better, and new state for each tab).
  - *What it costs:* the question is about 1,900 characters on average instead of 970, and a long message's about
    1,930 instead of 620: some 330 tokens more, about $0.00003 a question at Haiku 5.5's API price, on top of Claude
    Code's own instructions, a few thousand tokens. A tab on a Claude sign-in asks on its own login: plan usage, not
    money. The tries were about 1,880 questions to Haiku, on this machine's sign-in.
  - *Known limits:* Haiku is noisy: about 5 of the 60 messages got a different answer from one run to the next. A
    short reply to an answer about related work ("continue", "safe to merge??") still often keeps a stale topic, as
    every run did for works5's "continue" (it would have been named at the message before), and a new bug told as a
    remark can be kept as the same work. A Codex tab's small GPT model and a gateway's models weren't tried with it.
    The tries ran the `claude` on the machine's path, 2.1.119, not the extension's own; the question and model are the
    same. In ~/works, that `claude` left a title-only session file for each question despite
    `--no-session-persistence`, 1,655 of them in its Sessions list (removed the same day); the extension's own leaves
    none, so tries are now run in a folder of their own.
  - *Code:* `parts/agents/src/topic.js` (`prompt`, `EXAMPLES`, `NO_WORK`, `defaultRule`) and the reply's line in
    `nameTopic` in `parts/agents/src/extension.js`. `SECURITY.md`'s line on what a topic question sends now names a
    reply too, left out since 1.1.38.
  - *Checked:* the topic and host tests (each of 20 simple breaks, made in turn, made one fail), the part's offline
    suite and `npm run check`, and the root's name checks, its SECURITY.md checks and its company and skills tests.
    The questions the tries asked are the built `prompt`'s, character for character, on all 129 messages. Not yet seen
    in VS Code.
- **The topic changed where it is — Built (1.1.38)** *(Sean, 2026-12-07, at VS Code's input box at the top of
  the window: "atm, when clicking the current topic, it uses the vscodes' top entry box, to edit, can we do in-place
  or above the topic?", then "but won't it flicker as the line itself constantly changes?", and "yes" to the answer
  below)*. A click on the topic, on the working line or at the transcript's end, turns its words into a box with them
  in it, chosen, where they were. Enter saves, Escape leaves it as it was, and a click elsewhere, in the page or out
  of it, saves, as a rename in the Explorer does. Nothing in it clears the topic, for the next message to name; up to
  80 characters, as before. Built on works9, from local main at `082294e`; merged locally into main in `7194dca`
  (2026-12-07) and included in 1.1.38.
  - *No flicker:* while the box is open the page doesn't draw it again, nor anything in it, and a topic Haiku names
    meanwhile doesn't replace what is typed. The words before it on the working line (*Running Bash…*, *Waiting for
    your answer*) wait, and catch up when it closes; the time after it goes on, so the box doesn't move. In a narrow
    pane the words before it give way first, then the box, down to a few words, and a time that grows by a character
    narrows the box rather than moving it. The line keeps its height.
  - *A turn starting or ending:* the topic moves between the working line and the transcript's end, and the box moves
    with it, with what is typed, the caret where it was, and the keyboard. That is the one move it makes: under a
    message just shown it stays where it was until the turn takes it to the working line. A transcript given again
    while it is open (a replay) takes it out and puts it back the same way.
  - *What is sent:* the host hears only a topic saved and changed (`setTopic`, with what was typed); Enter or a click
    elsewhere with nothing changed sends nothing, so a topic Haiku named meanwhile stays *(my call)*. The page shows
    the saved topic at once. The host keeps it as before, and drops an answer on its way to a message before it.
    After Enter or Escape the keyboard is back in the message box *(my call)*.
  - *A longer topic:* Haiku's can pass 80 characters under a rule of many words (up to 120 at 12 words). The box
    shows it whole and takes no more typing until it is under 80; changed, it is saved cut after its last whole word
    within the 80, as a too-long topic is wherever it is typed now *(my call: it was cut at the 80th character)*.
  - *Topic… as it was:* the menu row still asks in VS Code's box *(my call: a tab with no topic has nothing to
    click)*.
  - *Chrome's blur:* Chrome sends a blur when the page moves a focused box, as at a turn's end. The box closes on a
    blur only when the focus is then elsewhere or the page has lost it; a blur for a box the page took out, or moved
    and focused again, is let pass.
  - *The box keeps the keyboard:* a press on the dot beside it, or the space between, leaves the keyboard in it.
    VS Code's menu from a right-click in it (Cut, Copy, Paste) takes the focus out of the page, so the box waits for
    the focus to come back, for the paste, and closes if it comes back elsewhere. *(Since 2026-12-31 the box has the
    keyboard again then, and closes if it hasn't within a second: seen in VS Code, it had closed as the menu did,
    [note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-chat-he-comes-back-to).)* Text for the message box while
    it is open (dictation, another extension's prompt, a Teams Ask, a fill) goes in the message box without taking the
    keyboard from it, and is there when the box closes.
  - *Code:* `parts/agents/src/webview.js` (`editTopic`, `moveBox`, `keepBox`, `closeTopic`, `focusInput`, and
    `syncWork` and `placeTopic` while the box is open), `parts/agents/src/extension.js` (`putTopic`, for the page's
    message and the menu's box alike) and `parts/agents/src/topic.js` (`typed`, which the page runs too).
  - *Checked:* the topic, host and page tests (each new rule, undone in turn, made one fail), the part's offline suite
    and `make test`; and the page in headless Chrome at 1000×800 and in a 260-pixel pane: the box kept its place to
    the pixel through the line's redraws, the line its height, and the box its text, caret and keyboard through a
    turn's end and start, past the blur Chrome sent at each, and through real clicks on the dots beside it. Not yet
    seen in VS Code, so not VS Code's right-click menu.
- **Topics can be switched off — Built (1.1.42)** *(Sean, 2026-12-12, at a tab's working line: "the current topic
  resolution, like skill packs in works in the screen shot, do we allow turning it off?"; told there was no way: "i'm
  thinking of that not everyone will want it", and who: "if the work pattern is having the session tab name synched to
  the topic, this additional topic does not have value for him, furthermore, the accuracy is not 100% and that may
  bother him even more"; then "looks good" to what off does, and to where the switch is)*. Built on works3, from local
  main at `ca5fc663`; merged locally into main in `47aa201f` (2026-12-12) and included in 1.1.42.
  - *The switch:* the setting `agents.topic.enabled`, on by default: "Name each tab's topic, the few words on its
    working line, with a small model in the background." A VS Code setting, as the part's other on and off choices
    are (`agents.ideContext`, `agents.secretCheck.enabled`): each person's, in user settings for every window, and a
    workspace can set its own. The company file has no say. Since 2026-12-26 the company's rule and a tab's own can
    each be switched off alone, with topics left on, by note [613](613-needs-you.rule-switches.md) (*Topic rules*), and
    the first line of the Rules tab, *Names each tab's work*, is this setting's switch.
  - *Off:* no tab asks for a topic: no headless run, and no line about one in the Agents part's output channel. None
    shows, on the working line, in a turn's summary line or under the last answer, and none can be typed: Topic… isn't
    offered (its menu rows and the command palette have `config.agents.topic.enabled` in their `when`), and does
    nothing if run anyway; a topic saved from a box left open isn't kept, and the page is told the tab again. The
    company's rule and a tab's own aren't used, and the Rules tab shows one row instead, *Off: no tab names or shows
    a topic*, which opens the setting *(my call: the row opens it)*. *(Since 2026-12-26 the tab's first line is off
    instead, and those two rules, under it, are dim: note [613](613-needs-you.rule-switches.md).)*
  - *At once:* open tabs follow the switch at once. A question out when it is switched off: its answer isn't taken,
    and on a profile without Haiku it isn't asked again of the tab's own model. Each tab keeps the topic it had, and
    shows it again when topics are switched on; the next message names one as before.
  - *Code:* `parts/agents/src/extension.js` (`topicsOn`, and its checks in `nameTopic`, `toTab`, `setTopic` and
    `putTopic`; `topicChanged`, on the setting's change), `parts/agents/src/ruleLines.js` (its line in the Rules tab,
    since note 613), `parts/agents/src/topic.js` (`SETTING`) and `parts/agents/package.json`.
  - *Checked:* the explorer and host tests (each new check, taken out in turn, made one fail), the part's offline
    suite and `npm run check`, and the root's tests and manifest check. Not yet seen in VS Code.
- **A profile's own icon, and a cube for Bedrock — Built (1.1.38)** *(Sean, 2026-12-05: "for user
  defined profiles, can we allow using [the company's] icon as well? ... And, i want to also provide AWS icon, both
  static/animated for Bedrock profile")*. Each profile the user added gets an icon of its own: its way's until another
  is picked on its Change…, that is Claude's, Codex's or, for Bedrock, a cube in outline that turns and pulses orange
  while its tab works. The company's mark is one of the icons where the company file has it. The marks above, the
  company's, Claude's splash and Codex's knot, become icons a profile can show, on the editor tab, the tab strip, the
  footer, the working line and the pill's list; while its tab works, it moves on the editor tab, the working line and
  the footer, as it does here *(the footer's stays still since 2026-12-09, in 1.1.38 too)*. The design, and what was
  built, is note 230's [A profile's icon](230-profiles.how-a-tab-connects.md#a-profiles-icon). Built on works6 from main
  at `1a9191d`; merged locally into main in `760da70` (2026-12-06) and included in 1.1.38.
- **A copy's switches in its repo's tab, one button on a repo row, and row buttons that fit — Built (1.1.38)**
  *(Sean, 2026-12-06: "when there's permission and PRs and commits, can we combine them into one icon? the
  panel will combine as well", then "approve" to the design; and, for the row buttons, "the branch it's on is very
  long", then "looks good"; [note 710](710-permissions.per-folder.md#repotab) and note
  [510](510-repos.design.md))*. In the Repos sidebar, a repo row's shield and panel button are
  one button, titled for what its tab holds: **PRs, Commits and Permissions**, or fewer where the PRs part or the
  Agents part is off or no copy is here. The repo's tab links **PRs · Commits · Permissions** *(and **Search** since
  2026-12-09, in 1.1.38 too)*; Permissions shows the chosen copy's switches, with a chooser when the repo has several
  copies, and a copy row's shield opens it on that copy. A copy's own Permissions tab is gone; a workspace keeps its
  own. A row's hover buttons keep their width: when the row is too narrow, the branch gives way first, then the name
  (note 510, *A long name or branch*). Built on feat/repos-row-buttons and merged locally into main in `4b9472e`
  (2026-12-06) and included in 1.1.38; not yet tried in a real window.
- **The Permissions tab opens among the files, not in a new split — Built (1.1.38)** *(Sean, 2026-12-06,
  after a click on Permissions at the foot of a repo's tab: "when i click permissions, it splits the middle window and
  opens up. can we not split the window?")*. The central Permissions tab always opened beside the group in front, so a
  click in a repo's tab split that group. It opens now where a workspace's or a copy's tab does, by the Repos part's
  rule (note 520): in the group in front unless that holds only chats, else in the lowest group that doesn't, and
  beside only when every group holds chats; open already, it is shown where it is. The rule moved from `repoPanel.js`
  into `column.js`, copied byte for byte into the Agents part, and a root test keeps the two the same
  (`test/column.test.js`), as `frontTime.js` is kept *(my call)*. Notes 520 and 710 say so. Checked: the Permissions
  tab's tests (four layouts of groups; each of five changes undoing it made one fail), the Repos part's tests and
  `make test`. Built on works6 from main at `f07c5ff`; merged locally into main in `7be36f4` (2026-12-06) and included
  in 1.1.38; not yet tried in a real window.
- **A row's arrow, icon and name closer together — Built (1.1.38)** *(Sean, 2026-12-06: "there's bigger
  spaces between the collapse/expand icons and the node icon and the node name, compact them"; note
  [510](510-repos.design.md))*. In the Repos sidebar's trees, a row's icon sits right against
  its arrow and its name 4 px after the icon; folder and file names still line up, and the boxes under a row move with
  it. Built on feat/repos-compact-rows and merged locally into main in `03a6b67` (2026-12-06) and included in 1.1.38;
  not yet tried in a real window.
- **A workspace's gear, and its Delete in its tab — Built (1.1.42)** *(Sean, 2026-12-13, at the Repos sidebar's
  Workspaces: "i realize the folders for workspaces, ppl will rarely delete a folder recursively right there. can we
  move the trash icon function into the permissions panel? then, the shield icons can change to configuration or
  something, right?"; then "yes" to doing it on the workspace lines only, and "looks good" to a mockup; note
  [510](510-repos.design.md#ws-delete-tab) and [note 710](710-permissions.per-folder.md#ui))*. In the Repos
  sidebar, a workspace line (`/git`, `~/code`, `~`) has no bin, and its shield is a gear, **Settings**, which opens the
  workspace's tab. The tab is headed with the workspace's name; after Permissions and Codebase search, while the Agents
  part is on, it ends with **Delete**: a line on what it does and **Delete Recursively…**, which opens the Delete… box
  under it, with the same check and the same name to type. Home's tab has no Delete, so with the Agents part off home's
  line has no gear. Once the folder is gone, the workspace leaves the list and its tab closes. The bins in a workspace's
  tree and the copies' shields stay. Built on works3, from local main at `df640d08`; merged locally into main in
  `6a0090c1` (2026-12-13) and included in 1.1.42.
- **Agentic Development Skill Pack, chosen for each chat — Built (1.1.38)** *(Sean, 2026-12-06: "now
  trivialpowers, can we allow user to choose between trivialpowers, superpowers and pstack, during walkthrough and per
  session ... and allow not using at all", then "codex as well"; [note 251](251-skills.packs.md))*. A chat works with
  tstack, pstack (open-pstack), Superpowers, Trivialpowers or no pack, in that order, picked on the workflow pill's
  card, now titled Agentic Development Skill Pack, and first in the walkthrough or on Get started. Each chat keeps its
  own, and a new chat starts with the one picked last, else the company file's, else Trivialpowers; a pick made before
  the company file named a pack gives way to it once. Claude and Codex tabs both have it (Superpowers not on Codex until
  its Codex plugin is known). A pack that is not installed shows dimmed, with Install. The installer installs the three
  and leaves only Trivialpowers on. It replaces note 520's workflow choice per checkout. Built on works2 from main at
  `c4ce4737`; merged locally into main in `eea680d` (2026-12-06) and included in 1.1.38; not tried in a real window at
  the merge (Sean had picked a pack on a chat's card by 2026-12-12: Talk stays done, below).
  tstack, pstack with no spec and no test written first, was built afterwards on works7 (2026-12-07), merged locally
  into main in `4ccbf3d` and included in 1.1.38 ([note 251, tstack](251-skills.packs.md#tstack)).
  - *The company's default:* `skillPack` in the company file, `{ "default": "<id>" }`: the pack new chats start with
    until the user picks one (note 251). The id is one of `tstack`, `pstack`, `superpowers`, `trivialpowers` or `none`.
    A bad value is dropped with a note, and the rest of the file loads.
- **A way back to the end of the transcript — Built (1.1.38)** *(Sean, 2026-12-07: "today, if i scroll up to
  check the chat history in the chat tab, there's no way to come down to the bottm without scrolling all the way down.
  what does cursor or claude code cli in vscode do?", then "yes" to doing as Claude Code does; built on `works8` from
  local `main` at `e7cd5f2`, merged locally into main in `80f4ca9` and included in 1.1.38)*.
  Scrolled up in a chat tab, the wheel was the
  only way back down. Claude Code's extension (2.1.337) shows a round ↓ over the foot of its transcript while the end
  is out of view, with a dot once new output has come in, and goes to the end when a message is sent; Cursor 3.0 added
  a "scroll to bottom" button to its agent panel. A chat tab now does as Claude Code does: while its transcript is
  away from its end, a round ↓ shows at its foot, centred; a click goes to the end, and the transcript keeps to its
  end again, as when scrolled back by hand. Sending a message goes to the end too (`parts/agents/src/webview.js`).
  - *The dot:* once anything new comes in below while the button shows: a row of any kind (an answer, a tool call or
    its result, a note, an error) or more of an answer as it streams. The working line and the topic aren't new
    output *(my call)*. The dot goes with the button once the end is reached, by it or by hand; while it shows, the
    hover text reads *Jump to the bottom: new output*.
  - *Where:* over the transcript, 8 px above its bottom edge, so above the dock of waiting prompts and the working
    line, and taking no room: nothing moves when it shows *(my call; Claude Code puts its own just above the message
    box, where its transcript ends)*. Its colors are the theme's: a widget's background and border, and the focus
    color for the dot and on hover.
  - *The keyboard stays in the message box:* pressing it doesn't take the focus, and Tab passes it by, as in Claude
    Code *(my call)*.
  - *Always on:* no setting turns off going to the end on send, where Claude Code has one
    (`claudeCode.scrollToBottomOnSend`) *(my call)*.
  - *The end in view by itself:* when the pane grows until the end shows (a wider window, the dock closing), the
    transcript keeps to its end again with no scroll, and the button goes.
  - *Known limits:* no keyboard shortcut goes to the end. Coming back to a tab still opens it at its end, as before.
  - *Checked:* the page tests (each of 15 parts of the change, undone in turn, made one fail), the part's offline
    suite and `make test`; and the page drawn in headless Chrome, dark and light: the transcript as tall with the
    button as without it, the button 8 px above its foot, centred and on top where it's clicked, and a click reaching
    the end. Not yet seen in VS Code.
- **Dictation works again on VS Code 1.148 — Built (1.1.38)** *(Sean, 2026-12-07: "agentic-works audio is
  broken, it cannot show what i say", at a tab that said "Voice input: 'auto' is not a valid language code (accepted
  language codes: af, am, …)"; built on `works8` from local `main` at `aa4050a`, merged locally into main in
  `76cdde7` and included in 1.1.38)*.
  VS Code 1.148 has a voice mode of its own, with settings under `agents.voice.`, among them
  `agents.voice.language`: `auto` and nine languages, `auto` by default, taken from user settings only. VS Code
  registers it before Agentic Works can, so Agentic Works' own declaration of that key, empty by default for "detect",
  is refused (the window's log: *Cannot register 'agents.voice.language'. This property is already registered.*).
  Dictation read VS Code's `auto` and passed it to Whisper (faster-whisper) as the language; Whisper has none by that
  name, so every dictation failed. Now `auto`, like an empty value, has Whisper detect the language
  (`VoiceHost.language`, `parts/agents/src/voiceHost.js`).
  - *One setting for both* *(my call)*: dictation still reads `agents.voice.language`, so a language set for VS
    Code's voice mode is dictation's too. The Settings editor offers VS Code's choices; any other code Whisper knows
    can be typed into `settings.json`, which VS Code marks as not one of its choices. Agentic Works keeps its own
    declaration, which still counts on a VS Code before 1.148.
  - *Until this is installed:* `"agents.voice.language": "en"`, or the language dictated in, in the user settings
    makes dictation work; so does `""`, which keeps detecting the language.
  - *Known limits:* VS Code now names settings of its own under `agents.`, the Agents part's prefix, so a later VS
    Code could take another of the part's settings the same way. Today only this one is taken: the window's log names
    no other.
  - *Checked:* the host tests (VS Code's `auto`, and `Auto` with spaces around it, reach the engine here, and Agentic
    Works Audio's, as no language; each of 5 parts of the change, undone in turn, made one fail), the part's offline
    suite and `make test`. Not yet dictated with the fix in VS Code.
- **A workspace line's icons, smaller and level — Built (1.1.22)** *(Sean, 2026-11-29: "the
  workspace list, the icons look big on the workspace lines, and the create new.../permission icons do not look
  aligned properly")*. In the Repos sidebar, a workspace line's folder, New Folder and shield were VS Code 1.148's
  codicons at VS Code's own 16 px, bigger than the panel's other icons. They are now drawn at about 14 px. New
  Folder's plus reaches its glyph's bottom right corner, which drew it a pixel lower than the shield beside it; each
  icon is now centred on its own middle, so the two are level. The shield is now VS Code 1.148's too, so the two are
  drawn alike. In a throwaway VS Code 1.148 the folder went from 14×12 px to 12×10, the size of the GitHub rows'
  icons, and New Folder and the shield had the same middle. *Since 1.1.42 the shield is a gear: A workspace's gear, and
  its Delete in its tab, above.*
- **Confluence's section heads clear of their arrows — Built (1.1.22)** *(Sean, 2026-11-29:
  "the confluence page list, the first 2 nodes are cut from left side")*. On the Confluence side of the Jira and
  Confluence view, My pages and the space's page tree each have a head with an expand arrow, as a row has. When jay
  0.2.9 moved the ticket key closer to the arrow (an 8 px box with -3 px after it, made up by the row's 6 px gap), a
  head, which had no gap, began its name on its own arrow. A head now has the row's gap, so its arrow stands clear
  and its name starts where a top-level page's title does, as a throwaway VS Code 1.148 showed. *Needs you's head, in
  the view since 1.1.41, had the same fault on both sides until 2026-12-25. Since that day the space's head picks the
  space too: [note 420](420-confluence.design.md), "The space is picked in its folder".*
- **When a connection is lost — Surveyed, 2026-11-29; Stage 1 built (1.1.23)**
  *(Sean, 2026-11-29: "now per service that needs connection, when a connection is lost, what's the behavior? do we
  have an easy way to reconnect?")*.
  [Note 110](110-connections.md) holds, for each service, what happens when the network goes or a sign-in stops
  working, how to get it back by hand, and forty gaps. In short: Jira, Confluence, Teams and Pull Requests try again
  by themselves once the network is back, and Repos doesn't; each view's ⟳ is its own way back; nothing shows every
  service's state at once. The worst gaps: a Claude tab whose process has ended stays at Working… for good, and a
  Claude turn that failed says done *(both fixed since: the first in 1.1.32, the second in 1.1.34)*. The same note holds
  a design, agreed from two mockups: one page for every connection, in Get started's look, that a view or a Claude tab
  links to when a connection has dropped *(Sean, 2026-11-29: "do we want to have a single centralized page like the walk
  through page? for reconnecting/troubleshooting?")*. Stage 1 is built (works3): **Agentic Works: Connections** shows a
  row for each connection, with its state, why, what it stopped and what Sign In does, and **Check all**; the Teams,
  Jira, Pull Requests and Repos views link to it with **All connections…** while a connection is lost; each part answers
  the page's questions and signals a change. Gap 31 is fixed with it: a GitHub sign-in refreshes Repos. Stage 2, the
  Claude tabs' notes and link, and a tab picking a connection up again, is as designed and not built. The other gaps
  were as surveyed then; the note marks those fixed since.
- **Its own icon in the dock — Built (1.1.22)** *(Sean, 2026-11-29: "is it possible to show AW
  icon on the dock, on linux?", "or [the company's] icon"; then "yes" to building it)*. On Linux, Agentic Works' own
  VS Code's windows showed under VS Code's icon in Ubuntu's dock. The launcher now starts VS Code with
  `SNAP_INSTANCE_NAME` set to its name's slug, so VS Code gives its windows a class of their own, and the desktop
  entry claims that class: the dock shows them under its own icon, apart from VS Code's. Agentic Works keeps the
  variable, and the `CHROME_DESKTOP` VS Code makes of it, from what it starts (its extension host; its terminals
  through VS Code and the installer's setting). An installer that replaces an older launcher while its VS Code runs
  says to quit it and start it again, as a reload isn't enough. `--icon` takes an SVG too, for a company's mark.
  Checked on Sean's screen with a trial entry; [note 811](811-install.own-vscode.md#the-dock-linux).
- **Get started comes back until it's finished — Built (0.5.8)** *(Sean, 2026-11-25: closing VS Code mid-walkthrough
  relaunched an empty window, "it becomes like this on next launch?"; and in a folder window too)*. The page isn't
  restored when VS Code restarts, the installer sets `workbench.startupEditor` to none, and an empty window starts with
  the side bar hidden. So each start, while a shown step is neither done nor Not Now'd, opens the Get started page and
  the Perch view as the first start does (not the PRs tab, which stays first-start only). *Since 2026-12-13, only until
  the walkthrough has been finished once on the machine: Get started, finished once, finished for good, below.*
- **The prompt an answer is for, pinned — Built (0.5.9)** *(Sean, 2026-11-25: in the Perch tab "it's hard to see
  what the response is for"; "follow your scrolling")*. Ported from Perch 0.7.49 (note 220): a strip above the
  transcript shows the prompt whose answer is at the top of the view, once its bubble has scrolled off; a long one
  shows its last two lines; a click goes to it. *Since 1.0.2 the strip is a copy of the prompt's own bubble, from its
  start: The pinned prompt looks like the prompt, below.*
- **Clearer pinned prompt; jay's own ticket tab; tabs kept off a gateway pinned later — Built (0.5.10)**
  *(Sean, 2026-11-25: the pinned prompt was "hard to notice" and "flickering"; "switch back to our own editor for jay
  by default, the one from confluence is ugly"; a subscription tab was answered by the gateway's model)*. The pinned
  strip is brighter with a focus-coloured edge and is only redrawn when its prompt changes (Perch 0.7.50; a copy of the
  bubble since 1.0.2, below). `jira.ticketView` defaults to `"jay"`. A subscription or API tab restarts on its own
  backend when `~/.claude/settings.json` gains or loses a gateway pin while it runs, since a running Claude Code takes
  up the file's new gateway (Perch 0.7.51).
- **Reactions in Teams — Built (0.5.11)** *(Sean, 2026-11-25: "the chirp does not have a way to tag with reaction";
  "full emoji pickers")*. A click on a reaction adds Sean's or takes it back; hovering a message shows six quick
  reactions and a picker with every emoji, a search, recent ones and a skin tone (note 310, "Reacting").
  jay's ticket keys: someone else's in purple, unassigned ones plain, and closer to the expand arrow (jay 0.2.9).
- **Build's task count on the phase pill — Built (0.5.12)** *(ported from Perch 0.7.48, note 252)*. In Build the
  pill reads "Build 5/9" and the card's Build row "Build — 5 of 9 tasks done", from the SDD ledger the session last
  named. Agentic Works' Get started tests no longer add "hello" sessions to the real session list: the test home keeps its own
  (`aw-test-reset`, outside this repo).
  The pinned prompt lies over the top of the transcript instead of taking its own space, so two prompts close
  together no longer flicker (ported from Perch 0.7.52).
- **Vendor buttons off the editor title bar — Built (0.5.13).** Claude Code and Codex each put an "open" button on
  every editor's title bar, Get started included. On a VS Code that has never been started, the installer's Icons step
  now hides them too, the way a right-click in the title bar does (note 810, step 6).
- **Send "Hello" — Built (0.5.14).** The Get started step that talks to Claude says to send "Hello" rather than "a message".
  *Gone with the step since 2026-12-18: No talk step, below.*
- **The email box: focused, with an example — Built (0.5.15).** *(Sean, 2026-11-25: "set focus to the email entry",
  "someone@… as background"; a witty name such as fledgling "may get the person confused")* The box is empty with
  `your.name@<domain>` in grey, takes the focus whenever the step opens, and a bare name gets `@<domain>` on Save.
  A company file can show its own format instead: `email.example` ("your.name for one company, but first.last for
  another"); a bad one is ignored with a note. A state refresh no longer moves steps that are already in place,
  which took the focus out of a box being typed in. *Until 2026-12-24 the box had the browser's own look, short, and
  white in a dark theme: the page's rule for its boxes named text and password ones, not an email one (seen in VS Code
  while checking the tools' steps; Sean: "do as you suggest"; built on email-box-and-skills-row, merged locally into
  main in `6764f4a6` and included in 1.1.58). The Account email box on Add a Profile (note 230) had the same fault,
  fixed on 2026-12-25.*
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
  open is only shown, nothing typed; any other argument (a menu's URI) opens an empty tab. *Since 2026-12-18 Get
  started types "Hello" in no tab: No talk step, below. Since 2026-12-19 `perch.openGatewayTab` is
  `perch.openFirstTab`: note 821.*
- **GitHub's sign-in without a terminal — Built (0.5.18).** *(Sean, 2026-11-25, at the terminal's "Authenticate Git
  with your GitHub credentials? (Y/n)": "do we have to use the terminal? no way to make it easier?")* gh run with no
  terminal and no input asks nothing (checked with gh 2.45): it prints a one-time code and GitHub's device page and
  waits. `src/githubSignIn.js` runs it (argv, `GH_PROMPT_DISABLED=1`, `GH_BROWSER=true` so gh opens nothing itself),
  reads the code, and once gh is done runs `gh auth setup-git` (that question's yes). The step shows the code with
  **Copy code & open** (only GitHub's own device page is opened) and **Cancel**, as Teams' step does; a failure leaves
  gh's last line, never the code; the code's 15 minutes run out with "try again". One sign-in at a time, shared by the
  page and **Agentic Works: Sign In to GitHub** (which shows the code in a notification). Not VS Code's own GitHub sign-in:
  its token belongs to VS Code's app, which can revoke it on sign-out and which a company's GitHub organization would
  have to approve on its own. *Since 2026-12-29 a sign-in leaves gh on the account it used, on this step too, which says
  which one that is when there are several. The Connections page adds more, makes one the default and removes one:
  [note 110](110-connections.md#github-accounts).*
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
    false` into the profile's settings, each only when it isn't set (note 810), so a rerun brings them to a profile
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
  icon; the user's own VS Code is not touched. Design: note 811; installer steps: note 810. On macOS it still goes into
  the user's own, as in 1.1.18.
- **A Claude tab locks only its own group, and a renamed chat keeps its name — Built (1.1.20).**
  - **The lock** *(Sean, 2026-11-29: "clicked a teams chat, why did it open in a new window?"; "stop it coming
    back")*. A Teams chat opened into a third column because the empty middle group was locked. A Claude tab, as
    it was made, locked the group VS Code had active when the command ran, which could be Get started's: the tab is
    active before VS Code has put it in a group and told the tab API. Get started closed, its group stayed, empty and
    locked. Now the host locks only when the active group's active tab is the panel's own, in its column (the Agents
    part's note 211, "Locking the editor group").
  - **The name** *(Sean, 2026-11-29: a fork renamed `works2` had its old name a turn later)*. A tab with a running
    process names its session through that process (the SDK's `rename_session`), and a named tab gives its record
    the name again at the end of a turn if the record has lost it (the Agents part's note 211).
  - **Checked.** The host test watched failing first for the lock: a new tab locks nothing while the tab API shows
    another tab active, and does once its own is; the existing lock test's groups name their active tab, as VS Code's
    do. `make test` passes. Both changes ran in Sean's own window before the release, put in by hand.
  - **Also in this release:** note 710, a design for what agent tabs may do without asking, per folder (not built then;
    stage 1 came with 1.1.21, next).
- **Per-folder permissions for Claude tabs, and works2's side bar and tabs — Built (1.1.21).** *(Sean, 2026-11-29:
  "can we rather release works and start from installing new version?")*
  - **Permissions** ([note 710](710-permissions.per-folder.md), stage 1, PR #4). A shield on each workspace line in the
    Repos side bar opens that workspace's Permissions tab, one switch per kind of action; what the switches allow, a
    Claude tab does without asking, and writes a line in the chat in place of a card. Since PR #4: a search of home
    asks, and a search naming no folder is judged as one of the tab's own folder; a file tool's write in a repository's
    dot folders asks; and /tmp's folders (*/tmp without asking*, above). *(Since 1.1.38 the switches for commands, the
    web, MCP tools and sub-agents are one central set, for every Claude tab:
    [note 710](710-permissions.per-folder.md#split). Since 1.1.42 the shield is a gear, **Settings**.)*
  - **The side bar and tabs** (works2). The Agents side bar is titled AI, with no Stop or Sessions… on its title bar,
    and each Claude backend keeps its own model and effort. Repos uses VS Code's own folder icons, a workspace's
    Remove leads its row, and Hide Owner shows an open eye. A repo's tab is named for the repo alone, with its path and
    branch on a line under the name, and reads again what it shows once that is over a minute old. The PRs part says
    "waiting for GitHub" while GitHub works out a PR's merge state. *(Since 1.1.34 each Claude profile keeps its own
    model and effort. Remove and Hide Owner are both a crossed-out pin now, since 1.1.33 and 1.1.38.)*
  - **Also in this release:** the company's mark on the AI activity bar, Teams and Jira in outline, and /tmp without
    asking (their entries, above); the installer hides the panel's Debug Console tab with the icons; note 521, a
    design for a repo tab's branch and its commits (not built then; it is in 1.1.22, next).
  - **Checked.** `make test` and the installer's tests pass on the release commit. The code ran in Sean's own window
    before the release, put in by hand.
- **A repo tab's branch and its commits, and its own icon in the dock — Built (1.1.22).** *(Sean, 2026-11-29: "merge
  all to main, push, release")*
  - **A repo tab's branch and its commits** ([note 521](521-repo-tab.branch-and-commits.md), works2). A branch on a repo
    tab's row of links, kept per repo, decides which PRs the tab lists (those into it) and which commits; a second
    link, Commits, lists the branch's commits, each with a page like a PR's. The PR's or commit's page in front is
    what a chat is told you are looking at. The repo line's button reads "PRs and Commits" ("Commits" with the PRs
    part off). *(Since 1.1.38 it can read "PRs, Commits and Permissions": A copy's switches in its repo's tab, above.)*
  - **Its own icon in the dock** (Linux; its entry, above). A VS Code of its own started by an older launcher shows
    under VS Code's icon until it is quit and started again, and this release's installer says so.
  - **Also in this release:** a working tab's icon spins, a workspace line's icons are smaller and level, and
    Confluence's section heads stand clear of their arrows (their entries, above); note 811's design for its own
    picture, a copy of the program (parked, not built).
  - **Checked.** `make test`, the installer's tests and `make release-test` pass on the release commit.
- **Open chat — Built (1.1.31)** *(Sean, 2026-12-01; [note 224](224-tab.open-chat.md), stage 1, works4)*. A
  footer with **Open chat** (**Ask** since 1.1.32) on a Teams chat or channel, a Jira ticket, a Confluence page, a PR
  and a commit opens the item's one Claude chat, or makes it, and sends it a prompt for the newest thing on the item,
  through the Agents part's `perch.openItemChat`. Since 2026-12-05 (works7, merged locally into main in 0d2f2ea and
  included in 1.1.38) a click sends nothing:
  the chat is shown, or made with TL;DR in its box, unsent ([note 224](224-tab.open-chat.md)). Since 2026-12-22
  (empty-ask-box, merged locally into main in 55488667 and included in 1.1.54) a new chat's box is empty. Since
  2026-12-06 (works7, merged locally into main in db09725 and included in 1.1.38) each Teams message has its own
  **Ask**: the conversation's chat, with a line naming the message in its box, or on the clipboard when the chat is
  open in another window *(Sean)*. Since 2026-12-28 (chat-icon) the footer's button is an icon, the one a new chat would
  open with *(Sean)*. Since 2026-12-29 (other-windows) a chat that is open in another window is shown here, the line in
  its box ([note 225](225-tab.other-windows.md)). Since 2027-01-01 (ask-on-rows) the icon is on the side bars' rows too,
  where it opens the chat without the item's page *(Sean)*.
- **Where agents' instructions come from — Surveyed, 2026-12-02; recommendation 1 Built (1.1.33)**
  *(Sean, 2026-12-02: "check what we have put and where they should come from")*. [Note
  250](250-skills.agent-instructions.md) lists what Claude and Codex read on Sean's desktop, who put each one there, and
  whether Agentic Works, the company layer or the user should ship it. In short: the Jira and Confluence lines in
  `~/.claude/CLAUDE.md` and the PR-origin hook are Agentic Works' and were added by hand; the Teams line was missing,
  and was added by hand the same day; Codex reads none of the lines; the company's Teams skill already comes through the
  company file. The recommendation: Agentic Works ships the three lines as a skill of its own, through its skills pass,
  so Claude and Codex both get them. Its design, with PRs and commits too, is agreed with Sean in what it's for, what it
  covers, how the agent behaves and what switching a part off does (it deletes the part's copies). Sean approved it,
  with uninstalling removing the skill and the copies too. It is built (PR #5) and released in 1.1.33, with its
  acceptance round still to run; see [note 250](250-skills.agent-instructions.md#built).
- **Adding files to a chat — Built (1.1.34)** *(2026-12-03; [note 223](223-tab.adding-files.md),
  works4)*. Files and folders from anywhere on the machine travel with a chat message as chips above the message box,
  from **+**, an **Add file…** link, `@` typed in the box, a drop from VS Code's Explorer, and **Add to Chat** in the
  Repos sidebar (`perch.addToChat`). Claude Code expands the `@`-mentions Perch sends; Codex is given the paths to read.
  Merged locally into main in 4854e05 (2026-12-04). Since 2026-12-05 the **+** is a paperclip and the link is gone
  *(Sean: the two did the same)*.
- **Agentic Works Audio — Built (1.1.38)** *(Sean, 2026-12-05: "i want to move perch-audio to
  agenticworks-cloud repo"; [note 260](260-audio.md), approved the same day)*. Dictation's recording
  companion, Perch Audio, renamed and moved to the `agenticworks` publisher as `agenticworks.agentic-works-audio`, its
  code staying in `parts/agents/audio`. A machine with the old `seanahn.perch-audio` moves over by itself, the new one
  answers the old one's commands once it is gone, and the release publishes the new one only when it has changed.
  Built on feat/agentic-works-audio and merged locally into main in b9faf88 (2026-12-06) and included in 1.1.38 as
  Audio 1.0.0; not yet tried in a real window. Its icon, since 2026-12-06, is a white microphone in a light-blue
  ring on a dark circle *(Sean, of four drafts: "D")*. Audio 1.0.1 came with 1.1.47, and 1.1.0 with 1.1.48.
- **Agentic Works' exports hold nothing — Built (1.1.38)** *(2026-12-06, works5; Sean said "continue" to
  closing it now, on its own)*. Found while designing an Email part that would share Teams' sign-in: `activate`
  returned Agentic Works' whole object, which VS Code hands to any extension that asks
  (`vscode.extensions.getExtension(…).exports`). The object held the extension's context, and so its secret storage,
  where the Teams part keeps a sign-in code's tokens. Only the tests read it. `activate` now returns nothing, and
  `start`, which it runs, returns the object to the tests. An extension that goes looking inside the extension host,
  which all extensions share, can still find its way in; this shuts the way open to any extension that asks. Built on
  works5 and merged locally into main in `6380b31` (2026-12-06) and included in 1.1.38.
- **Email — Built (1.1.38)** *(Sean, 2026-12-06: "once in a while i miss emails that i need to act on";
  [note 320](320-email.design.md), approved the same day, works5)*. An Email part: an Activity Bar icon whose badge
  counts the emails that need him (in the Inbox, to him in To, from a person, not yet answered or cleared), a list of
  them, and a tab per thread with a reply box and the Teams tab's **Ask**. It signs in with the Teams part's Microsoft
  sign-in, which gains a mail step, through the first of the shared services between parts (*Stronger links*,
  above). Built on works5 from main at `ffcab478`, merged locally into main in `872a1bf` (2026-12-07) and included in
  1.1.38; not tried in a real window then (Sean has used it since: its entries below), and the live checks against his
  mailbox wait on him (note 320, *Checked against his Inbox*). Its second version, folders and search *(Sean,
  2026-12-08: "can we have inbox, sent, etc?" and "have a search entry")*: Needs you stays as the first folder, below a
  search, above his Outlook folders; merged locally into main in `19d97a6` and included in 1.1.38 (note 320, *Folders
  and search (the second version)*). Then its Inbox split into Focused and Other, as Outlook splits it *(Sean,
  2026-12-09: "yes")*: merged locally into main in `349af22` and included in 1.1.38 (note 320, *Focused and Other
  (2026-12-09)*). *The folders' tree became a flat list, in 1.1.38 too: Email: a flat list under a folder picker,
  below.*
- **The security review of PRs — Merged locally into main in `288ee99`, set up on 2026-12-10** *(Sean,
  2026-12-07: "i just need the security part"; [note 911](911-repo.security-review.md), approved the same day)*. A model
  reads every PR into main for credentials TruffleHog may miss and for anything the private rules name, in everything
  a merge makes public; a PR merges by itself only when the review and the secret scan both pass. Signs in to the
  Claude API with GitHub's own token, no stored key. Built on works6; the Console, GitHub settings and the private
  rules were set up on 2026-12-10 ([note 911, Setting it up](911-repo.security-review.md#setup)).
- **Going public — Built, set up on 2026-12-10 and first published on 2026-12-11** *(Sean, 2026-12-08:
  "i'm plannnig to move it to public soon";
  [note 910](910-repo.going-public.md), approved the same day)*. This repo stays private, where work is pushed and
  reviewed, and a public repo gets each merge into main that the review passed, one commit with its PR's title, from a
  workflow (`Publish`) whose GitHub App is the only thing allowed to write there. A mode of the security review, Check
  main, reads every file of main once before the first publish. Built on works5. The rename to `awp`, the public repo
  and the App were set up on 2026-12-10, and Sean ran the first publish on 2026-12-11
  ([note 910](910-repo.going-public.md)).
- **People photos — Built (1.1.38)** *(Sean, 2026-12-09: "can we have the ppl photos like how outlook client
  does?"; [note 330](330-people.photos.md), approved the same day)*. Each person in the email list, the open email, the
  Teams chat list and a Teams conversation gets their round photo, fetched from the user's own Microsoft sign-in
  (`/users/{id}/photo/$value`) and cached on disk, with the Outlook colored-initials disc when there is no photo. One
  SVG per person serves the native tree icon (gone with the email list's tree, the next entry) and the webviews, so no
  webview is opened to a remote host. Built on `people-photos`; not tried in a real window at the merge, and used by
  Sean since. Whether coworkers' photos resolve against the tenant still waits on him (note 330, *Known limits*).
- **Email: a flat list under a folder picker — Built (1.1.38)** *(Sean, 2026-12-10: "each mail thread is not
  aligned properly … can we show the first line of the message as second line just like how outlook client does? can we
  also not have it in a tree structure, but, show selector on top of the sidebar, then, just plain list of email
  threads?"; [note 320](320-email.design.md), *A flat list under a folder picker (the third version)*, approved the same
  day)*. The Email view leaves the native tree for a webview: most-used folders (Needs you, Inbox, Sent Items) as quick
  links on top, an **All folders** dropdown and a Focused/Other toggle under them, and a flat, three-line Outlook-style
  list (avatar, sender + time, subject, greyed preview). *(Since 1.1.44 Needs you is a section above the quick links,
  its emails under it, as in Teams.)* The activity-bar badge stays from start-up through a hidden `pigeon.badge` view.
  Built on `email-flat-list`; the live checks — that the hidden-view badge shows, and the look at real sizes — wait on
  Sean (note 320, *Decided in the build (2026-12-10)*).
- **Teams: the chats that need you — Built (1.1.39)** *(Sean, 2026-12-11: "can we make it
  configurable? count metions only versus any new message? and does it make sense to have Needs you for chat as welll?",
  then "i want to implement needs you folder together"; [note 620](620-needs-you.teams.md), approved the same day,
  works7)*. A Needs you section first in the Teams sidebar (under Today since 1.1.46), which the Teams icon's badge
  counts: one-to-ones where the other person spoke last, and group chats' @mentions, until he answers or clears them;
  with mentions only switched off from the sidebar's … menu, a group chat's new messages too, until he reads them; and
  channel posts that @mention him.
- **Jira and Confluence: what needs you — Built (1.1.41)** *(Sean, 2026-12-12: "both email and teams chat have
  "Need you" folder in the sidebar, do we want the same for jira or confluence?", then "both" and "sit above";
  [note 621](621-needs-you.jira.md), approved the same day; built on works7, merged locally into main in `e03b9547`
  and included in 1.1.41)*. A Needs you section above the Jira part's Jira | Confluence switch, which the Jira icon's
  badge counts: mentions of him anywhere on the site, tickets newly assigned to him by someone else, and comments from
  others on his tickets and pages, until he answers or clears them, kept in a folder every window shares. *Since 1.1.54
  it also counts a ticket he reported that someone else comments on or closes (note 621).*
- **Buttons a finger can reach — Built (1.1.42)** *(Sean, 2026-12-13, in VS Code for the web on his tablet: "the unpin
  icon on the workspaces repo in the repos sidebar cannot work on a tablet as they show up only when the mouse is
  hovered over, right?", then "yes" to the change, starting with Repos and checking the other sidebars)*. On a screen
  that can't hover (CSS `@media (hover: none)`: a tablet's), whatever a hover alone shows is always there. In Repos: a
  workspace line's Remove from List, and each row's buttons; the selected row shows its buttons with a mouse too, as VS
  Code's own trees do; and the right-click menu (a long press, where the browser makes it one) has Remove from List on a
  workspace's line and Add to Recent or Remove from Recent on a row with a pin (note
  [510](510-repos.design.md), *Buttons a finger can reach*). In the AI sidebar: a past chat's ✎
  and ⑂, Copy on a code block or a command, and a profile's ✎ (note
  [220](220-tab.ui.md), *Interaction and accessibility*). In Email and Jira, a Needs
  you row's Clear ([320](320-email.design.md), [621](621-needs-you.jira.md)): it showed on hover or with the row
  focused, but the tap that focuses a row opens its thread, ticket or page, which takes the focus. In Pull Requests, a
  row's eye ([its design](530-prs.design.md)): the selected row showed it, but faded out on the
  others it still took a tap, unseen. Teams is unchanged: the selected row shows its Clear, a row stays selected while
  its chat opens, and hidden on the others the Clear takes no tap. The button of an item's Claude chat, on the side
  bars' rows since 2027-01-01, is always there in all five ([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)).
  Built on touch-buttons, from local main at
  `df640d08`; merged locally into main in `61d32b07` (2026-12-13) and included in 1.1.42.
  - **A tap on a message** *(2026-12-14: Sean left it to the works session, "do as you suggest"; built on
    tap-shows-buttons, merged locally into main in `b0402033` and included in 1.1.42)*: in editor tabs, an email
    thread's **Ask** and a Teams message's hover bar (its reactions, Ask and ⋯) showed only on hover or with focus
    inside the message, which a tap on it doesn't give. Always there, they would be on every message of a thread. Now
    a tap on a message shows that message's, as a hover does, until a tap elsewhere; the message drawn again keeps
    them. A finger's or a pen's tap (its pointer's type), not a mouse's click, whose hover shows them already; a
    mouse's click elsewhere still hides them. A finger that scrolls is no tap, and nor is one dragged more than 10
    pixels where nothing scrolls. In a channel, a reply is tapped on its own, not with its post.
  - **Kept so:** `test/touchButtons.test.js` reads every part's stylesheets and the two pages with their CSS in their
    code, and fails on a rule that shows something only on hover with no twin in an `@media (hover: none)` after it,
    unless the test lists it, with why: shown on the selected row too, dimmed rather than hidden, shown on a tapped
    message too (the page's tests tap it), or, since 2026-12-22, one that only hides (a repo row's dot, which makes way
    for the row's button), which the block must then show. One it lists that stays hidden where nothing hovers must be
    hidden with visibility or display, since a tap still hits a button hidden by its opacity alone. It also fails on a
    rule that shows something on hover inside another at-rule (`@supports`, another `@media`). It reads CSS only: a
    button a script shows on hover would get past it, and none does today.
  - **Not tried on a device.** The rules were checked in headless Chrome, with a mouse and with touch emulated, not on
    a tablet. So was the tap on a message (2026-12-14): on main, a tap showed neither page's buttons, and a tap where
    the Ask would be did nothing; with the change, a tap showed that message's and its Ask asked, a finger's scroll
    (a pointercancel there, even where nothing could scroll) left them, a tap elsewhere hid them, and a mouse's hover
    and click were as before. Safari, which a tablet may run, wasn't tried. Whether a long press opens VS Code's menu
    in the browser of Sean's tablet is untried: a repo row can be dragged, and a touch browser may take a long press
    on it for the start of a drag.
- **Get started, finished once, finished for good — Built (1.1.42)** *(Sean, 2026-12-13: "why is the get started page
  always show up when we do vscode reload?", then "the thing is this is not even a new installation. after installation
  is done with first first walk though, the walkthrough page should not show up ever, right? if a connection is broken,
  it should be connections page. is it because we do not have latest installation yet? but the code chnage already got
  it?", and "yes" to the change as described)*.
  - *Why it showed:* in his VS Code of its own, Talk wasn't done. With a company gateway it is done only by a turn
    answered in a Claude tab on the gateway's profile, and his tabs start on his own sign-in's; it has no Not Now; and
    the tab that opens by itself for it (`gateway.openTabOnTalk`) opens only while no Perch tab is open, which a window
    that brings its tabs back never is. Until 1.1.40 a refused key also erased Talk's mark, and it still erases Connect
    Claude's. Each start opened the page while a step was left (*Get started comes back until it's finished*, 0.5.8).
    His build was main's (1.1.41): main didn't change this.
  - *Finished once:* once every step the user's parts call for (below) has been done or Not Now'd, Agentic Works writes
    `~/.config/agentic-works/get-started-finished`, beside the profiles and the installer's request
    (`AGENTIC_WORKS_GET_STARTED_FINISHED` overrides it; under the test harness there is none unless a test names one).
    From then on no start opens Get started by itself, in any app or profile on the machine: a VS Code of its own, the
    user's own VS Code, VS Code for the web, whose extensions run there too *(my call: on the machine, not in
    globalState, which each app and profile keeps apart, and VS Code for the web in the browser)*. A step's mark lost
    later, Connect Claude's to a refused key among them, changes nothing: a broken connection is the Connections page's
    to show, and that page doesn't open by itself. **Agentic Works: Get Started** still opens the page, and so does an
    installer's request file, once *(my call: an installer asks for it on its first run)*. A first start in another
    app or profile of a finished machine opens the PRs tab, a terminal and the Perch view, and not the page. Nothing
    removes the file; deleting it brings back the rule of 0.5.8.
  - *When it is looked for:* when a step is newly done or Not Now'd, at Done or All settings in Choose your parts, and
    at each start. Not when steps are only hidden, as a part switched off does: the page's switch does Choose your
    parts without looking, since its part is about to show or hide its steps, or a refused stop puts it back; Done
    looks, unless a switch is still under way, from its setting being written until its part has started or stopped,
    or a refused stop has put the switch back. A part left off finishes it at Done or the next start.
  - *The user's parts, not this window's:* the finish is judged by the parts as the user's settings switch them. A part
    that failed to start, or one this workspace's settings switch off, still has its steps counted, done or not; one
    only this workspace switches on has none. *(My call: the record is for good, and a window's state may not be.)* A
    company file that is there but not valid holds the record back, its steps unknown; one that isn't there can't be
    told from no company.
  - *Records from earlier builds:* at its first start on this build, each app and profile's record is looked at once
    (`agenticWorks.getStarted.carriedOver`), judged by the user's parts too. Every step done or Not Now'd but
    Connect Claude and Talk, the two marks a refused key erased, counts as finished *(my call: someone mid-walkthrough
    with only those two left stops seeing the page by itself)*. Once means once there is an answer: a record that
    counts but can't be recorded yet, its company file not valid or the write refused, is looked at again at the next
    start. Sean's record in his VS Code of its own is one; his own VS Code's (the skill pack left as well) isn't, and
    shares the machine's record once the other has written it. A record started on this build is finished only by
    finishing: its first start never has Choose your parts done, which only the page marks. *(Since then: there is no
    Talk, 1.1.47, and the company's sign-in step counts as done here too, 1.1.50,
    [note 821](821-company.two-claude-profiles.md).)*
  - *Not done:* in a remote window (SSH, WSL, a container) Agentic Works runs on the remote, so its record is the
    remote's, while the step marks and the look at an earlier record are the app's, kept locally: the look can be spent
    there, leaving this machine on the rule of 0.5.8 until its last steps are done.
  - *Checked:* the loader and Get started tests. Each new test failed first, or failed with its check taken out: the
    user's parts (a part failed, off or on only in the workspace, for the finish and for the earlier record), a company
    file not valid, the look waiting for an answer, the page's switch and a refresh not looking for the finish, Done
    looking unless a switch is under way (its setting being written, or a stop that asks, then is refused), the
    once-a-window write. A write that fails is logged once a window and tried again at the next start. The whole
    offline suite (`make test`). Reviewed three times by a fresh agent: the first two's findings fixed, and the third's
    one hardening, Done waiting out the switch's start or stop, taken. Not yet seen in VS Code. After the merge, each
    check broken in turn found two that no test caught; each has a test since (2026-12-14, built on
    getstarted-gap-tests, merged locally into main in `c839f3ea` and included in 1.1.42), which fails with its check
    taken out: the last step, done after Choose your parts, records the finish then; and a write that failed at a start
    isn't tried again in that window when Done is pressed.
  Built on get-started-once, from local main at `612dd4f5`; merged locally into main in `5642c634` (2026-12-14) and
  included in 1.1.42.
- **I'm done for now — Built** *(Sean, 2026-12-26: "in the middle of walkthrough, some people may not want to finish
  all connections, then, can we have a link for I'm done for now, i'll do the rest later, when clicked, connections
  page is open and walkthrough will not show up again")*.
  - *The link:* **I'm done for now. I'll do the rest later.**, under the steps, whichever one is open. It is there while
    a step is left, and not once all are done or Not Now'd.
  - *A click* writes the finished record (*Get started, finished once, finished for good*, above), opens the
    Connections page and closes Get started. No start opens it by itself again, in any app or profile on the machine.
    **Agentic Works: Get Started** still opens it, with the steps left unticked *(my call: they weren't done)*, and so
    does an installer's request file, once, as for any finished walkthrough. *Since 2026-12-29 a chat opens beside the
    Connections page when the window has none: A chat at the end, below.*
  - *Recorded whatever the steps are:* also with a company file that is there but not valid, which holds the finish back
    otherwise, and after a write that failed earlier in the window. A write that fails now is logged and the pages still
    change; the next start then opens Get started again. With no Connections page to show, Get started stays open.
  - *What isn't on the Connections page:* the company email, the skill pack, code search and Choose your parts aren't
    connections, so they have no row there ([note 110](110-connections.md)); Get started and the settings have them.
  - *Not changed:* VS Code's own walkthrough, on its Welcome page, has no such link, and never opens by itself.
  Built on done-for-now, merged locally into main in `d6e700ff` and included in 1.1.59.
- **A chat at the end — Built** *(Sean, 2026-12-29, after Get started in VS Code in a browser: "weren't we supposed to
  show one chat tab once done is clicked or i'll do the rest later?", then "let's frame it this way, when one of those
  2 links are clicked, if there's no chat tab at all, open one")*.
  - *When:* each click on **Done**, in Choose your parts, and on **I'm done for now. I'll do the rest later.**, with
    steps left or not, in the app and in a browser, with a company file or without. **All settings**, Not Now, a part's
    switch and VS Code's own walkthrough open none.
  - *A chat is there already:* any tab of the Agents part in this window, Claude or Codex, in an editor or the side
    bar, one that VS Code brings back after a reload too *(my call)*. Then nothing is opened or shown, and the keyboard
    stays where it is. One in another window doesn't count, but a tab here on it does ([note
    225](225-tab.other-windows.md)) *(my call)*.
  - *Which one opens:* an empty one, always in an editor, as the first run's *(my call)*, beside the page: Get started
    after Done, the Connections page after the link. The message box has the keyboard *(my call)*; with no profile yet,
    the list of profiles that opens in its place has it. It is a Claude tab on the profile a new one starts on; a Codex
    tab when that profile can't run now and Codex's can, the rule he gave for a first start's tab on 2026-11-24; and
    Claude when neither can, so that it works once he signs in *(my call)*. Where only one of New Claude Tab and New
    Codex Tab shows ([note 822](822-company.publishing-the-file.md)), it is of that kind *(my call)*.
  - *Its width* is VS Code's to give, half the window *(my call)*. The first run's tab had 30 % then, from 2026-11-24,
    when the walkthrough beside it was VS Code's own and needed the rest. In a window 1440 wide that is 325 px, and the
    chat's Send button and microphone are out of sight: a review found it in this one, built that way at first. The
    first run's has half since (*Half the window for the first run's chat*, next).
  - *A step done while he is in the chat,* or in any other tab, is ticked and no more *(my call)*: the side bar stays
    as it is, and Get started doesn't come to the front. Each step done used to bring it there. With a chat beside
    steps still left, a login started from the chat's footer then took the keyboard as it landed, and the rest of a
    sentence was lost. A click on the page itself, such as Not Now or Done, shows what it did before.
  - *Why he had none:* the tab a company installer's first run opens by itself (*No talk step*, below) belongs to the
    window that took the installer's request, and he had reloaded that window before he signed in. Nothing opened one
    at the end. That tab stays as it is: where it has come, Done finds it.
  - *How:* `openChatIfNone` (`src/getStarted.js`) asks the Agents part's `perch.openTabIfNone`. It first waits for the
    view that Done shows, or the page would take the keyboard back from the chat, and for a part switch under way: with
    the Agents part just switched on, the chat comes once it runs. With that part off, none does. The part answers once
    it has run for 4 s, when the tabs VS Code brings back after a reload are there to be counted: after a Done sooner
    than that, the chat comes a moment later. One that can't open is logged, and the pages change all the same. With no
    Connections page to show, Get started stays and none opens.
  - *A click from another editor group* brings the page to the front before anything opens. VS Code looks only every
    quarter of a second which page has the keyboard: until it has, the chat opened beside the group the click came
    from, in a third column, and the link's Connections page over the file there.
  - *The keyboard:* in a real window VS Code gives it to a new tab's page, not to the box on it, so what is typed goes
    nowhere until a click in the box. This tab's page is told to take it, as an Ask's is ([note
    224](224-tab.open-chat.md)). Since the same day every new tab's is, one from the **+** too ([note
    221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)).
  - *Checked:* the Agents part's host and groups tests and the root's Get started tests, each seen to fail first; and in
    VS Code itself, the app and a browser, the server beside it and 40 and 90 ms away: Done with the last step left and
    with more, again, and after the chat was closed; the link; both with the keyboard in a file of a second group; a
    login landing in the middle of a sentence; a chat open already; the Agents part off, then switched on. Reviewed by
    a fresh agent: its five findings are in this (the width, the login, and three on the words).
  Built on chat-tab-at-the-end, merged locally into main in `f88febd9` and included in 1.1.63.
- **Half the window for the first run's chat — Built** *(Sean, 2026-12-29: "do all as you suggest", to my question
  whether the chat that opens by itself at the first start should have half the width too)*.
  - *Which:* the tab that a company installer's first run opens beside Get started, the one of
    `agents.firstStart.openClaudeTab`, and **New Claude Tab** on the Connect Claude form *(the form's: my call)*. Each
    is as wide as VS Code makes a new group beside another: half. Until then they had 30 %.
  - *Why:* a chat needs 366 px for its mode and its Send button to be in sight. In the app, 1600 px wide with a side bar
    at each side, it had 325 px beside Get started's 757; now both have 541.
  - *How:* nothing sets the editors' layout any more, in the Agents part (`firstStart`) or here.
    `agenticWorks.newClaudeTab`, `newCodexTab` and `openFirstTab` only pass on to the Agents part's commands what they
    are given, and what those answer.
  - *What it costs:* the page beside it is narrower. At 760 px and less, Get started puts a step's details below all the
    steps instead of beside them. With half the width that is so where the editors have up to 1,520 px between them (a
    window up to some 1,870 px wide, with one side bar), with 70 % it was up to 1,085 (a window up to some 1,430 px).
    Found by a review. *Since 2026-12-31 each open step has its own there: next.*
  - *The keyboard:* the form's tab has it in its message box, as every new tab he opens has since the same day. The two
    that open by themselves leave it in Get started, and have it the first time he is in them ([note
    221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)).
  - *Checked:* the root's loader test and the Agents part's host test, each seen to fail first; and each of the three in
    VS Code itself, the app 1.148.0 and 1.151.1 and a browser: the widths, that the chat's own controls are whole and in
    sight, and what he writes in Get started while the tab opens. Also a company's whole first run: his address, its
    sign-in with VS Code behind the browser, and the tab that opens then.
  Built on tabs-ready-to-type (up to `75aaad8e`), merged locally into main on 2026-12-31 and included in 1.1.63.
- **A step's details in the open step, in a narrow window — Built** *(Sean, 2026-12-31: "yes to all", to my question
  whether to show them right under the open step when the page is narrow)*.
  - *What:* at 760 px and less, each open step has its own details in it, as long as it is open: under its controls, and
    under what it keeps in sight there, such as the email step's line on git. There is no column then. Until now the
    column went under all the steps, so that he had to scroll to it. Wider, it is beside the steps as it was.
  - *Each step its own,* not one box that goes to the step last clicked *(my call)*: with two steps open nothing moves
    as he goes from one to the other, and a step closed closes its details. They have no heading there, as the step's
    name is one. With every step closed there are none, until he opens one.
  - *How:* the page has both, and its CSS alone picks by the width. Nothing is moved or built again as the page gets
    wider or narrower, so a box he types in keeps the keyboard and its text.
  - *Moving on:* once one of the company's tools is done, the next step comes into view. With its details in it that one
    can be higher than the window, and then it comes in by its top: else he, scrolled down to read the one before, had
    its end in sight, and its name and its button above that. Found by a review.
  - *A screen reader* says the step's name as the keyboard comes into it, in a wide window too: each step is a group of
    that name. The column, which said it by its heading, isn't there in a narrow one.
  - *What it costs:* what is under the open step, the link *I'm done for now* too, is further down by the height of its
    details: 378 px for the email step and 529 px for GitHub's in a page 526 px wide. The page as a whole isn't longer
    with one step open; with a second it is, by that one's details. Connect Claude's still begin some 740 px below its
    name where there is no company gateway, as its own ways to connect are above them (1,110 px before).
  - *The Connections page* has the same since the same day (note 110, The details in the open row).
  - *Checked:* the page's own test, seen to fail first; and VS Code itself, the app 1.148.0 and 1.151.1 and a browser,
    the server beside it and 40 ms away: half a window and a whole one, two steps open, a link in the details, and a
    word typed while the page went from one width to the other and back. In Chrome alone: the company's tools done one
    after another, each read to its end first, in pages 340 to 526 px wide and 420 to 540 high: the next one's name and
    its button are in sight each time (48 of 48; 18 of 48 with a step that comes in by whichever end is nearest).
  Built on details-in-step, merged locally into main in `8133f124` and included in 1.1.63.
- **Secrets in the copies: hidden when written, used by handle — Built (1.1.42)** *(Sean, 2026-12-13, that a hidden
  value must still be usable: "there's no point of doing all these, if we cannot use claude to do the work";
  [note 721](721-secrets.copies.md), approved the same day, works4, from local main at `df640d08`; merged locally
  into main in `49d0731e` (2026-12-14) and included in 1.1.42)*. The copies agents read (Teams chats and channels,
  email threads, Jira tickets, Confluence pages, PR and commit pages), and the records the sidebars keep on disk, hide
  what the secret check's rules find; the tabs show the real text. A copy is deleted when the last tab showing its item
  closes, in any window. An agent uses a hidden value by its handle, fetching it with `aw-secret` in its own command: a
  modal shows him the whole command, and only Allow gives the value to it. While the check is on (off by default since
  1.1.52), a hidden value found in later tool output is withheld there.
- **Secrets in an MCP server's answers: a filter in front of it — Built on mcp-filter, merged locally into main in
  `88c1c754` and included in 1.1.44** *(Sean, 2026-12-14, after an agent with the check off read a chat's key through
  the Microsoft 365 MCP server: one that "wraps the ms365 mcp server and does the secret splitting out into files by
  default"; [note 722](722-secrets.mcp-answers.md), approved the same day; built on works4's branch mcp-filter,
  from local main at `12137309`)*. A small MCP server of Agentic Works' stands in front of the Microsoft 365 one under
  its name, passes every call through, and hides what note 721's rules find in each answer before the agent's client
  reads it, whatever the check's switch says. A hidden value gets a handle, held by a window while the agent's session
  runs, and is used through `aw-secret` as a copy's is. A flag in the company file puts it in front of a server. With
  the check on, an MCP answer is now hidden as the filter hides one ([note 723](723-secrets.one-way-to-hide.md)), so
  the filter's answer comes out of the check unchanged.
- **Email: a Gmail beside Outlook — Designed, not yet approved; on hold since 2026-12-15, nothing built** *(Sean,
  2026-12-12: "i want to support adding a personal gmail to works", then, 2026-12-13: "i just want to provide it for
  people who wishes to use it in works"; [note 321](321-email.gmail.md), works2)*. Anyone who wants it adds their
  personal Gmail to the Email part, as a second mailbox beside Outlook, with what Outlook has there: the badge, the
  list, a tab per thread with **Ask**, and the reply box. Each person makes their own Google app in Google's Personal
  mode, which Email opens filled in and takes the downloaded file from; every Gmail read and reply goes through Google's
  Gmail MCP server, as Google's new AI terms ask of a tool that runs AI agents.
- **Secrets in MCP answers: one way to hide them — Built on check-hides-like-filter, merged locally into main in
  `5cf65adc` and included in 1.1.45** *(Sean, 2026-12-15, asking whether the MCP filter and Agentic Works now do the
  same work twice, then "yes" to writing up how to stop it, and "yes" to the design;
  [note 723](723-secrets.one-way-to-hide.md); built on works4's branch check-hides-like-filter, from local main at
  `001c4bf2`)*. With the check on, an MCP tool's output is hidden as note 722's filter hides an answer: the same rules,
  ids kept, a handle for each value, and the turn going on. An answer the filter has hidden then comes out of the check
  unchanged, so the check's proof that a filter is in front, and all that served only it, is taken out.
- **Email: each email as it's written — Built on email-as-written, merged locally into main in `e791e154` and included
  in 1.1.45** *(Sean, 2026-12-14, with screenshots of one Teams notification email in Outlook and in the thread tab: "in
  outlook, it looks like the first one. however, in works email, it looks like the second one. can we make it look
  better?", then "suggest" and "yes"; [note 320](320-email.design.md), *As it's written (2026-12-14)*)*. A thread tab
  shows each email as it's written, in a light box of its own: its HTML, made a tree by the host, rebuilt with nothing
  that runs or loads, the pictures sent with it, and its links by their words. Its pictures on the web load only after
  its **Show pictures**, for that time only, fetched by Agentic Works from public https addresses. An email in Junk, and
  one too big, too long to build or lay out, an older one when its thread's HTML is too much to send the tab at once, or
  past its thread's newest 100, still shows as text; a text too long to lay out in time is cut, its rest in Outlook; and
  the copies agents read stay text. Built on email-as-written, from local main at `30e8e214`; merged locally into main
  in `e791e154` and included in 1.1.45.
- **Using a key sent in a chat: what happens, step by step — Written on key-from-chat-steps, merged locally into main in
  `ff7c4b6e` and included in 1.1.46** *(Sean, 2026-12-16, asking to be shown step by step what happens when he asks an
  agent to use a colleague's keys and configure the cluster, then "document this in its entirety";
  [note 724](724-secrets.key-from-a-chat.md); works4, from local main at `7465eb29`)*. One ask followed through
  notes 720, 721, 722 and 723: which chat the agent reads, how the keys reach it as placeholders with handles, from the
  copy or through the ms365 server, the command it writes, `aw-secret`'s ask, and what is looked for after; then a
  terminal, the check off, Codex and Windows. Its flows are nine numbered UML sequence diagrams, each followed by a
  numbered line for every step *(Sean, 2026-12-16: "each flow, number them, and, after the diagram, have numbered lines
  with what the flow does")*, after two of the whole path with `aw-mcp-filter` in front of the ms365 server *(Sean,
  2026-12-17: "in a single diagram, tldr style, not verbose")*: a warm-up, with the filter, the window and `aw-secret`
  drawn as one lifeline *(Sean: "as a warm up diagram")*, then the same at a glance *(both written on flows-at-a-glance,
  merged locally into main in `fc5018be` and included in 1.1.46)*. It found three gaps: a key pair split across messages
  can't be used from a copy, the items skill has no step for a person's name, and note 721 still called the MCP path
  raw, which this branch corrects there.
- **Teams: today's calendar in the sidebar, the week and month in a tab — Built on works2** *(Sean, 2026-12-17: "put
  in the teams sidebar. as the sidebar is narrow, maybe today's calendar, and a way to show week or month calendar in
  the main window?"; [note 313](313-teams.calendar.md), approved the same day; built on works2, from local main at
  `c26f2735`, merged locally into main in `32d0d1ff` and included in 1.1.46)*. A Today section at the top of the Teams
  sidebar lists today's meetings with Join, and folded, its tooltip lists those still to come; a click on a meeting
  opens its meeting chat, else the meeting in Outlook on the web. Week ↗ and "Teams: Open Calendar" open a Calendar
  tab with a Week | Month toggle. It only reads, with `Calendars.Read`, asked behind **Allow calendar** as Email's
  mail permission is, and the setting `teams.calendar.show` turns it all off.
- **A link to Jira opens in the Jira part, wherever it's clicked — Built on links-to-jira** *(Sean, 2026-12-17: "when
  i click a jira link on teams chat, it opens up in an external brower, it should show up in the jira tab instead,
  right?", then "every place"; [note 411](411-jira.links.md), approved the same day; built on works5's
  branch links-to-jira, from local main at `cb8c14a7`, merged locally into main in `94d6b754` and included in 1.1.46)*.
  A plain click on a link to a ticket or a Confluence page of the Jira part's site opens it in the Jira part, in every
  tab that shows someone's words: the Claude and Codex tabs, Teams, Email, the Jira part's ticket and page tabs, and the
  Repos part's pull requests and commits. Ticket keys of the projects it knows are links there too, and Jira's smart
  links, drawn as `[inlineCard]` before, are links in its own tabs. An email's Safe Links wrapper is looked inside. The
  browser gets a link the Jira part can't open, and every other link as before. The rules are one file, copied into each
  part as `sideBarTell.js` is.
- **Secrets in memory: what a window holds is bounded — Built on held-values-bounded** *(Sean, 2026-12-17: "let's
  discuss on secrets in memory. do we do upper cap?", then "how many pile up, oom, as we now would support always-on",
  and "yes" to the three bounds and to building them, then "1 MiB of values" for the budget;
  [note 721](721-secrets.copies.md#memory); built on works4's branch held-values-bounded, from local main at
  `f560b0b4`, merged locally into main in `816f720b` and included in 1.1.46)*. A held value was a pointer into the
  answer it was found in, so 50 answers of 2 MB with a key each kept 101 MB; each value is now a copy of its own, and
  the same 50 keep 5.8 MB. A window holds at most 10,000 values, of 1 MiB in all, under all its tabs, filters,
  terminals and copies, the oldest going first, and no value over 4,096 characters, which is hidden all the same, with
  no handle.
- **Needs you, ready ahead: a TL;DR of each chat and email before you ask — Built on works3** *(Sean,
  2026-12-17: "i want to use LLM to do the "what's the ask or latest in tldr style" for "needs you" emails or chats
  automatically and ready for the user when user clicks the "ask" button or uses ms365 mcp server and ask about a
  chat"; [note 630](630-needs-you.ready-ahead.md), approved the same day; built on works3, from local main at
  `c26f2735`, merged locally into main in `c43e7a24` and included in 1.1.47)*. For each chat, channel and email
  thread in Needs you, a run on Haiku with no tools reads the newest part, its secrets hidden, and writes one or two
  very short lines, anything that waits on him first. They show as the row's tooltip, and the chat Ask opens already
  ends with TL;DR and them; the copies and a list per part carry them, so other tabs answer from them first.
- **The company's own hooks: `hooks` in company.json — Built on works8** *(Sean, 2026-12-18, of a mail tool whose
  reply text is read as HTML, so its paragraphs ran together: the fix is the company's, by a hook, not a server he
  doesn't own; "company.json hooks", "additive for now", and the plan "as described";
  [note 820](820-company.hooks.md); built on works8, from local main at `75090ec0`, merged locally into main in
  `cd43f0ec` and included in 1.1.47)*. Each entry is `{ id, event, matcher?, source, timeout? }`; each Claude
  tab's process runs each `source` as a command hook with VS Code's own Node, after its skill pack's hooks. What a
  hook prints goes to Claude Code as it is, so it can rewrite a call's input or refuse the call. The terminal
  `claude` and Codex tabs aren't given them.
- **No talk step: the walkthrough no longer has you say hello — Built on works3** *(Sean, 2026-12-18: "during walk
  through, we let the user say hello, let's get rid of this step", then, of the tab a company installer's first run
  opens by itself, "open by itself just empty"; built on works3, from local main at `aa9f50d0`, merged locally into
  main in `4771bf6f` and included in 1.1.47)*.
  - *Gone:* the Talk to Claude or Codex step (`agents`, named by a company's `steps.talk`), from Get started in both
    orders and from VS Code's walkthrough, with its details (`agents.md`, `agents-auto.md`) and its walkthrough page.
    No tab gets "Hello" typed in. Get started is finished with one step fewer.
  - *Kept, empty:* with `gateway.openTabOnTalk`, a company installer's first run (its request file: *A request file
    opens Get started once*, 1.1.5) still opens a Claude tab on the gateway by itself, beside the page, once the gateway
    is ready now (`perch.gatewayReady`; a Not Now is not it) while the page is open and the Agents part running,
    alongside any other Perch tab. One open at a time and one tab a first run; a failed open is tried again after 1, 3
    and 10 s while the page is open. After four failed opens that window gets no tab, even after a refused key and then
    one that works: before, a refused key gave the tries back *(not in the handoff; the merge's review found it. It
    stays, my call: tries are spent only while the gateway is ready, so four failures mean the Agents part couldn't
    open a tab, which a new key is unlikely to fix)*. The field keeps its name *(my call)*. *Since 2026-12-19 the tab
    opens on the profile new tabs start on, once that can run (`perch.newTabReady`), not on the gateway once
    `perch.gatewayReady`: [note 821](821-company.two-claude-profiles.md).*
  - *Gone with the step (my calls):* the rest of its tab: the tab that opened by itself once ever outside a first run
    (its record, `agenticWorks.getStarted.autoTabOpened`), Open Claude Tab, New Claude Tab and New Codex Tab on the
    page, and the refused key's clearing of that record. A refused key still undoes Connect Claude.
  - *The company file:* `steps.talk` and `notes.talk` are checked as before, so a file that has them still loads, and
    are shown nowhere.
  - *Left behind (my calls):* an earlier build's records (`autoTabOpened`, the step's done mark `agents`) stay in
    globalState, unread. The Agents part's `perch.sessionCount`, `perch.sessionOpen`, `perch.messageSent` and
    `perch.gatewayAnswered`, and `agenticWorks.newCodexTab` (hidden from the palette), have no caller now.
    `agenticWorks.newClaudeTab` stays for the Connect Claude form's New tab, `agenticWorks.newClaudeGatewayTab` for
    the first run's tab (`agenticWorks.openFirstTab` since 2026-12-19, note 821). The walkthrough's page for the step
    also said how a tab's profile and sign-in work (more tabs, the footer's pill, *Signing in*); no step says it now.
  - *Checked:* the root tests and the Agents part's offline tests. The Get started, page, step details, manifest and
    loader tests were changed first and failed on the old code. In a copy, each put back was caught: "Hello" in the
    first run's tab, the tab outside a first run, New tab's message, and the tab before the gateway is ready. Not yet
    seen in VS Code.
- **The parts' folders, under Agentic Works' name — Built on folders-under-one-name** *(Sean, 2026-12-16: "can we put
  them together?", of the files that say what is in front, then "i dont want agentic-works to have  the names popping
  up even as directory names", as he takes the old extensions' repos out of his account; of an older Agentic Works
  beside the new one, "they should both work with different folders"; to the design, "approve" (2026-12-17);
  [note 131](131-folders-under-one-name.md); works5, from local main at `4367cb00`, merged locally into main in
  `6de2a253` and included in 1.1.47)*. Every folder and file Agentic Works writes as it runs is named for it: the
  parts' copies under `~/.cache/agentic-works`, with the six files that say what is in front side by side at its top,
  and what must last under `~/.local/share/agentic-works`, in place of `~/.chirp`, `~/.jay`, `~/.cache/perch`,
  `~/.cache/kestrel`, `~/.local/share/perch` and the `perch-…` folders in each Claude config folder. The new version
  carries over, once, what it can't fetch again, and leaves the old places to an older version still installed or
  running, in another VS Code or a window not yet reloaded; it deletes them once none is. The items skill reads both
  versions' current files and takes the one brought to the front last. The names in VS Code and in the code are a
  second change.
- **Needs you's rules, in one place, and a model after them — Built on works3** *(Sean, 2026-12-18: "atm needs you
  folders for email chat, they have programmatic rule and llm rules right?", then "what about jira and confluence? let's
  document all the code-based rules. then, think about model-based filters"; [note 610](610-needs-you.rules.md), its
  model approved by him the same day ("looks good"); built on works3, from local main at `9d5d96c3`, merged locally into
  main in `de77fd98` and included in 1.1.50)*. Before it, what landed in Needs you, stayed and left, in Email, Teams,
  Jira and Confluence, was decided by code alone; the one model, note 630's, wrote a TL;DR for a row already there. The
  note lists each part's rules and checks as they were, what they let through and miss, and fourteen places where the
  code differs from notes 320, 620 and 621. Then its design, *Not for you*, now built: in Email and Teams, the TL;DR's
  run also says whether a row asks something of him, and one it is sure doesn't moves to a folded line under Needs you
  that the badge doesn't count, with Needs me to bring it back and Clear all; no new model call, at most 100 runs a day,
  talk's runs 15 minutes apart, and daily counts in each part of its rows, and of what each relaxed rule would let in,
  before any is relaxed. No rule is relaxed. Its live checks are Sean's.
- **Two Claude profiles from the company: its gateway and a sign-in — Built on works3** *(Sean, 2026-12-19: "i
  realize the ai gateway maybe down sometimes, however, the claude enterprise is always available, … so maybe we setup
  both ai gateway claude enterprise profiles as default?"; [note 821](821-company.two-claude-profiles.md),
  approved the same day, "yes"; built on works3, from local main at `bf991dc5`, merged locally into main in `3f40cea9`
  and included in 1.1.50)*. A company file's `signIn` names a second Claude profile, a sign-in on the company email
  through the company's single sign-on, beside its gateway's. Everyone with the file gets both, the sign-in profile just
  before the gateway's and locked as it is, and new tabs on a new machine start on the sign-in; nothing switches between
  them by itself. Get started's email step comes first, the sign-in's step after it, and Sign in to GitHub moves to just
  before the skill pack, after Connect Claude, on the page and in VS Code's walkthrough, and GitHub's row after Claude's
  on the Connections page; a company installer's first run opens its tab on the profile new tabs start on, once that can
  run. The sign-in opens in the company's own browser program (`signIn.browserCommand`), where its other sign-ins are,
  so its single sign-on is signed in to once. The sign-in profile may share its account with a profile of the user's
  own, whose Remove then signs nothing out.
- **A name asked about, looked up everywhere you can see — Built on search-everywhere** *(Sean, 2026-12-19, of
  someone outside engineering asking a tab about a project's name: "it may not show up from a repo as you have no
  access to any repo. however, in some emails or jira ticket or teams chat it may show up", and "it seems we want to
  extend the search by meaning to everywhere, right?"; then "yes" to searching each place live, the tab trying the
  ways people write the name, and an index by meaning later; [note 242](242-search.everywhere.md), approved the same
  day ("looks good"); built on works5's branch search-everywhere, from local main at `bf991dc5`, merged locally into
  main in `2d51f9da` and included in 1.1.50)*. A Claude tab asked about a name it can't place looks it up on its own,
  with the person's own access, in their mail, Teams chats and chat names, files, Jira and Confluence, and in the code
  index where they have repositories, trying the name as typed, joined, hyphenated and as an acronym or what it stands
  for. Asked in a repository, it looks there first; a well-known product, or a public standard and its letters, it
  answers from what it knows. It answers in two to four sentences, then its sources: Jira keys that open in the Jira
  part, pages and files by link, mail by subject, sender and date, chat messages by their chat's name, sender and date,
  and the places it could not search, a place signed out with where to sign in. Agentic Works' own skill
  `agentic-works-search` does it with the tools the tab already has; nothing is indexed or kept on the laptop. Measured
  with ten real names, it found nine, against two without it, at a median of 61 seconds a name against 9. Codex tabs
  come later: they have none of these tools today.
- **Needs you on Codex — Built on works6b** *(Sean, 2026-12-19: "what if a company uses only codex?", then "yes" to a
  design; [note 631](631-needs-you.on-codex.md), approved by him the same day ("approve"); built on works6b, from local
  main at `3e467a91`, merged locally into main in `66db606b` and included in 1.1.50)*. A machine with no Claude, but
  with Codex, gets the TL;DRs and Not for you on a small GPT model, run as tab topics run on Codex but with every tool
  off and the prompt on stdin. A machine with Claude runs on Claude, as today, and never on Codex. One cap of 100 runs a
  day for both, and the counts say which model judged.
- **Checking a release, and what leaves the machine — Built on security-md** *(Sean, 2026-12-19: "is there a tool or
  scanner that can help people to determin the state of the project? like no malice code inside", then "do your
  suggestions first"; [note 920](920-release.checking.md); works4, from local main at `65359e6b`, merged locally into
  main in `56a0d378` and included in 1.1.50)*. Anyone can check a release from a clone:
  `node scripts/verify-release.js [<version>]` checks that the release can't be changed and its files are the ones it
  recorded, GitHub's attestations, that the installer installs its .vsix and is the one the tag makes, that every file
  in the .vsix is the tag's, a locked npm package's or one of vsce's own, and that the site's installer is the
  release's; on 1.1.49 every check passed. [SECURITY.md](../../SECURITY.md) says how to report a vulnerability, how
  changes are checked, with no second reviewer, and what leaves the machine: every host Agentic Works, its installer and
  the programs it starts connect to, what goes there, when, and what stops it. `test/securityHosts.test.js` fails when a
  shipped file names a host the list doesn't have, or the list names one no code does. Five findings are left to Sean,
  the meter still reading in cost mode among them.
- **A reply that quotes you is a mention in Teams — Built on quoted-reply-is-mention** *(Sean, 2026-12-20, of a
  colleague's reply in a group chat: "[a colleague] sent me a message yesterday, even mentioned me. why did n't the
  need you folder have that and the chat was not blinking?", then "yes" to counting it as an @mention;
  [note 620](620-needs-you.teams.md), *A reply that quotes him*; works4, from local main at `9e60bd6b`, merged locally
  into main in `6817cae8` and included in 1.1.50)*. The message was Teams' Reply with quote of one of his messages,
  with no @mention: Teams keeps a quote with no mention, and the part counted only mentions. Now someone else's reply
  that quotes one of his messages is a mention of him: its chat's row pulses with the red @, and a group chat lands in
  Needs you with mentions only on, until he answers or clears it. His own quote of his own message, a quote of someone
  else's, and Teams' older form of a quote aren't.
- **A PR that waits on a person stops spinning — Built on waits-on-person** *(Sean, 2026-12-20, of a PR its review
  bot may not approve: "security review is done as human review needed right? but the PR in the PRs window is forever
  spinning", then "yes" to the fix; [the PRs part's design](530-prs.design.md),
  *States*; works4, from local main at `5de81730`, merged locally into main in `8c061d29` and included in 1.1.50)*. The
  bot had posted its summary on the head, with a reason it may not approve, and held a commit status pending until a
  person approves. The row counted that status as a check still running, and running checks come before "needs human
  review", so the spinner never stopped. Now, once the bot's summary on the head lists blockers, a pending commit
  status doesn't count as running: the row reads "needs human review", with the bot's reasons in its tooltip, as soon
  as the check runs finish. Check runs still running, and a pending commit status with no blockers from the bot, still
  spin.
- **The site through review and Publish — Built on works7** *(Sean, 2026-12-20: "don't we want to make it
  go through the same way that awp -> agentic-works repos do?", then "yes" to a design;
  [note 930](930-site.through-review.md); works7, from local main at `df64e26b`, merged locally into main in
  `3a282400` and included in 1.1.51)*. The Pages site's files move into awp's `site/`, so a post is a PR read by the
  Security review; Publish then puts each passed merge's `site/` into the site repo with the App's token, never ahead
  of the public code repo, and only the App may push there.
- **A question that waits leaves the transcript where you are — Built on transcript-stays-put** *(Sean, 2026-12-20:
  "atm, when shown the question answer dialog, the chat window still flows to the end. we fixed this in the past. can
  you check?", then "yes" to the fix; [note 215](215-agents.changes.md#dock), *A prompt that waits is docked*; works4,
  from local main at `ca7f938f`, replayed onto local main as `cdfaf687` and included in 1.1.51)*. A question or a
  permission card that came took the transcript to its end and kept it there, past the rule that a transcript scrolled
  away from its end stays put (*A way back to the end of the transcript*, above). The jump was left from before the
  dock, when the card was the transcript's last row; in the dock the card shows wherever the transcript is. Now a card
  that comes leaves the transcript where it is: scrolled up to read, the reader stays there, and the ↓ at its foot gets
  its dot; at its end, it keeps to its end as before. A note with buttons, such as the secret check's, still takes the
  transcript to its end: it isn't docked.
- **Publishing the company file from your own setup — Built on works2** *(Sean, 2026-12-20: "can we have an admin
  mode with it?", then "looks good" to [note 822](822-company.publishing-the-file.md); works2, from local main at
  `9e60bd6b`, merged locally into main in `cf09ef6b` and included in 1.1.51)*. Anyone's install keeps track, from its
  first start, of what they change on a short list (parts, the activity bar, the status bar, the walkthrough's optional
  steps, the icons that open a Claude tab), and Publish makes one file of the company file they started from, its files
  and those changes, for the company to put on laptops itself or at a network location installs read. A person's own
  choice wins over the company's.
- **Connect Claude's Set Up… doesn't split the window — Built on gateway-form-no-split** *(Sean, 2026-12-20, after a
  Claude tab's gateway key was refused and its Get a Key opened Connect Claude: "on broken connectoin to [his
  company's] gateway, when i click the setup button, it created yet anohter page, but in a split window";
  gateway-form-no-split, from local main at `8675fec1`, merged locally into main in `8b833268` and included
  in 1.1.51)*. Set Up… opened the gateway form beside the panel: in VS Code's terms, the group beside the one in front.
  That group is the chats', which Perch locks (`agents.lockGroup`), and beside a locked group VS Code makes a new one,
  so every Set Up… split the window. Now the form opens in the panel's own group, in front of it, as the Permissions
  tab opens among the files (*The Permissions tab opens among the files, not in a new split*, above); open already, it
  is shown where it is. The panel behind the form still gets its answer: a question the save leaves, Replace or Keep
  Mine for terminal `claude`'s settings, brings the panel to the front of its group, with the focus left where it is
  *(my call)*; Saved alone leaves it behind the form, which says Saved itself. A save Connect Claude can't record
  brings it forward the same way, its error kept for the page made anew and said once *(added after the merge, from its
  break check: the error had gone to the hidden page, which VS Code tells nothing)*. A Claude tab's Get a Key still
  opens Connect Claude, so a new key is still two pages away, Connect Claude and then the form (until 2026-12-21: *A
  Claude tab's Get a Key goes straight to the key*, below) *(left for Sean: the tab's note is to link to the
  Connections page instead, [note 110](110-connections.md#design-tab))*.
- **A Claude tab's Get a Key goes straight to the key — Built on get-a-key-straight** *(Sean, 2026-12-21, of the two
  pages: "suggest?", then "yes" to going straight to the key; get-a-key-straight, from local main at `68bbb690`, merged
  locally into main in `b4cb7022` and included in 1.1.51)*. Get a Key, under a refused gateway key, now opens the
  gateway form itself for a tab on the window's gateway (the company's profile, or another on the window's file), with
  no Connect Claude before it, where a file would open and never among the chats, as the Permissions tab does
  (`column.js`). On the company's gateway it presses the form's Get a key for you: the company's key helper fetches the
  key, which is checked and saved as after a click; with no helper, the key page opens in the browser and the form waits
  for the key to be pasted. With no company gateway there is nothing to press, and the form waits for a token. A form
  open already is shown where it is and pressed at once; behind another tab its page is gone, so it is pressed once it
  is back. It is pressed once only, and a press waiting on a form closed in the meantime is dropped *(my calls)*. A tab
  on a gateway profile with a file of its own gets Change… on that profile, whose form takes the key, and a tab no
  longer on the gateway (an old note's button) gets Connect Claude, as before *(my calls)*. The note is still to link to
  the Connections page too ([note 110](110-connections.md#design-tab), stage 2).
- **A button that can't be clicked looks it — Built on get-a-key-straight** *(Sean, 2026-12-21: "the [his company's]
  Gateway, when i click the get key, atm, the label switches to getting... however, the button is still clickable";
  get-a-key-straight, from local main at `68bbb690`, merged locally into main in `b4cb7022` and included in 1.1.51)*.
  While it fetched a key, Get a key was disabled and a click did nothing, but it looked as before: Get started,
  Connections and the gateway form had no look for a disabled button. Now one is faded to half, with no hand over it, as
  on the repo's other pages. On Get started and Connections that shows too on Check all while it checks, and on Get
  started's sign-in buttons while a sign-in waits. A disabled main button still takes the hover color; Get a key, a
  secondary one, has none *(my call: left)*.
- **Clear is a ✓ in every Needs you — Built on clear-is-a-check** *(Sean, 2026-12-21: "at the moment, needs you
  folders across email, chat and jira, dismissing one line sometimes is x mark, other times check mark. can we
  unify?", then "yes" to ✓; [note 320](320-email.design.md), *Clear* under the list page; works4, from local main at
  release 1.1.52, merged locally into main in `c8b5a016` and included in 1.1.54)*. Email's list page drew a ✕ on a Needs
  you or Not for you row, with "Clear" alone for its tooltip, where Teams' and Jira's rows and Email's own thread tab
  show a ✓ with "Clear: done, or not for me", as note 320 had it. It shows that ✓ and that tooltip now, as do the list's
  mockups in notes 320 and 321. The ✕ that closes Email's search, and Jira's × that closes a Recent item, aren't a Clear
  and stay.
- **Needs you by your rule: emails like this one, from the sidebar — Built on needs-you-by-rule** *(Sean, 2026-12-22,
  of an email in front of him: "this mail matters to me. first, how can we get this in needs you folder, second, can
  we allow setting a rule, like put mails like this one to needs you folder in the future from the sidebar";
  [note 611](611-needs-you.your-own-rule.md); works4, from local main at `87e98ffe`, merged locally into main in
  `78fb98df` and included in 1.1.54)*. An email Email's rules leave out, such as a service's notice To you, gets
  **Needs me** on its row in the Inbox. A click shows what a rule would match, the sender's address and the subject,
  and **Add rule** puts the email in Needs you, with each new one like it, marked "your rule", until you take the rule
  off. A match skips the To and automated-sender checks; from outside your company, one whose sender Microsoft doesn't
  confirm comes in all the same, marked "sender not confirmed".
- **One alert for what needs you, not two — Built on works6g** *(Sean, 2026-12-23: "many cases, for example, the ms
  teams sidebar, when you get an alert, it goes into need you folder and becomes an alert on the chat. atm, when i clear
  it up in needs you folder, it does not clear up the alert on the teams chat line, vice versa. suggest", then "yes";
  [note 620](620-needs-you.teams.md#one-alert-2026-12-23) for Teams,
  [note 621](621-needs-you.jira.md#one-alert-2026-12-23) for Jira and Confluence; works6g, from local main at
  `0d5de817`, merged locally into main in `93be2202` and included in 1.1.57)*. A row in Needs you, and the bold, @ or
  pulse on the line of its chat, channel, ticket or Confluence mention, knew nothing of each other, so each had to be
  ended by hand. Clearing or answering the row now ends the line's alert too, and a chat cleared is marked read in
  Teams. In Teams a row also leaves once you have read it, unless its message asks you something, which the small model
  that makes the TL;DR already judges. Opening a ticket or a page still leaves its row, since no model judges those.
- **A name looked up in about 20 seconds, not 40 to 60 — Built on search-quick** *(Sean, 2026-12-24: "so back to the
  slow response. what can we do?", then "if we can build the real answer sufficiently by then, why do we still bother
  waiting for teams or emails?", then "yes" to the design; [note 242](242-search.everywhere.md#quick-look);
  search-quick, from local main at `b20b9ad5b`, merged locally into main in `f1a9f0ff` and included in 1.1.57)*. Asked
  what something is or where it stands, a Claude tab looks in the repositories first, by meaning, which takes a second,
  and stops when a file there explains it. Else it takes a quick look, one search a place, and searches everything only
  when that finds no answer or you say "dig deeper". Its last line says how far it looked. The Teams part keeps the
  names of your chats in a file beside the copies, so a chat is found by its name at once, where each look took six
  seconds. On the same questions the same day, the median went from 38 seconds to 22 for what a thing is, and from 40 to
  28 for where it stands, its first words at 23.
- **Chats of your other windows — Built on other-windows** *(Sean, 2026-12-27: "often the sessions have multiple hour
  work to do and they get stuck at a question. […] Wanted to unblock", then "yes" to the design;
  [note 225](225-tab.other-windows.md); works5, merged locally into main in `807b8260` and included in 1.1.63)*. A chat
  runs in the window that its tab is in. Each other window on the machine, such as VS Code on the web on your tablet,
  lists it now, says whether it waits for you, and opens it in a shared tab: one chat, live in both windows, with one
  agent. You type, answer its prompts, stop it or change its model from either, and what you click opens where you
  clicked. When the chat's window goes, the shared tab says so, keeps what you typed, and goes on once that window is
  back. A window claims a conversation before it starts an agent on it, so two never run on one unasked. Before, a click
  on a session that another window had open gave it a second tab, whose first message started a second agent.
  `agents.otherWindows.enabled` switches it all off. After a browser that went without a word, a chat comes back in the
  mode that was picked last for its conversation *(Sean, 2026-12-29: "yes"; works5, merged locally into main in
  `6cfe034c` and included in 1.1.63)*.
- **Bypass takes in a chat that was started in another mode — Built on bypass-takes** *(Sean, 2026-12-30: "do as you
  recommend"; [note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs);
  works5, from local main at `18f1b73cb`, merged locally into main in `090ffe5c` and included in 1.1.63)*. Claude Code
  lets only a process that was started for Bypass into it. So Bypass picked in a chat that began in Ask was refused,
  while the footer said Bypass and the chat went on asking. Now the next message is in Bypass, on the same conversation.
  While Claude works, the footer shows the mode it works in, and one line in the chat says when Bypass starts and how to
  have it at once. A mode that Claude Code refuses for good, such as Auto on an account without it, puts the footer back
  where it was, with the reason in the chat.
- **The Permissions switches leave your ask rules to you — Built on compound-asks** *(Sean, 2026-12-30: "fix";
  [note 710](710-permissions.per-folder.md#ask-rules);
  works5, from local main at `3c69ec25c`, merged locally into main in `ca10165f` and included in 1.1.63)*. A rule in
  Claude Code's own settings, such as one to ask before `git push`, wins over the switches. But for a longer command,
  such as `npm test && git push`, Claude Code doesn't tell a tab that a rule caught a part of it, so the switches said
  yes. Now the tab asks Claude Code for your rules and looks for them in the command, and you get the card, which names
  the rule.
- **A to-do list at the top of the side bar, now titled Agentic Development — Built on todo-list** *(Sean, 2026-12-31:
  "a list of todo with a few words each, and a way to copy the words to clipboard";
  [note 290](290-side-bar.to-do-list.md);
  works5, from local main at `7c2b2d09f`, merged locally into main in `a2e67728` and included in 1.1.63)*. Type a few
  words and press Enter. Once a tab is free, ⧉ copies them for its message box, and the line turns grey; × takes it off.
  It is one list for all of your windows on a computer. The side bar's title was "AI: Sessions".
- **Alerts for to-dos, one offered under an answer, and "remind me" — Built on todo-alerts** *(Sean, 2026-12-31:
  "schedule an alert if it says" in 1 day, "offer setting a todo automatically", "remind me tomorrow prompt case skill,
  together"; [note 290](290-side-bar.to-do-list.md#alerts);
  works3, from local main at `43c79a811`, merged locally into main in `951535b3` and included in 1.1.64)*. A to-do that
  says when gets a bell, and at that time its words pulse until you click them. Where an answer leaves you something to
  do later, the chat offers a to-do for it under the answer, on the list with one click. "Remind me tomorrow to check PR
  12", said in a tab, has its agent put it there. A small model reads the time in the words, and two lines in the Rules
  tab switch it off. With the same change, how many sessions, skills or rules there are is in the tooltips of the side
  bar's tabs, and no longer on them *(Sean: "make thee numbers show up only as tooltips")*.
- **The agents' side bar is titled AI Agents — Built on ai-agents-title** *(Sean, 2027-01-01: "what title is better",
  then "ok"; [note 290](290-side-bar.to-do-list.md#the-title);
  works3, from local main at `43e63e7d6`, merged locally into main in `0bd8f189` and included in 1.1.64)*. It read
  "Agentic Development" in 1.1.63, a day before, and "AI: Sessions" until then. The texts elsewhere that send you to
  its Rules tab say the new name too.
- **An item's Claude chat from its row in a side bar — Built on ask-on-rows** *(Sean, 2027-01-01: "can we allow
  skipping the middle window by having the ask button directly in the sidebar on each chat, channel, email, jirticket,
  etc", then "yes"; [note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar);
  works4, from local main at `abab3e198`, merged locally into main in `4903d2eb` and included in 1.1.64)*. Point at a
  chat, a channel, an email, a ticket, a page or a PR in its side bar, and its row has the icon that the item's page
  has at the foot. A click opens the item's Claude chat, and the middle stays as it is. The item stays unread, and in
  Needs you, and Claude reads it with the Microsoft 365, Jira or GitHub tools.
- **A to-do's icons are closer together — Built on todo-icons-closer** *(Sean, 2027-01-01: "comlact spacee between the
  jcons per line"; [note 290](290-side-bar.to-do-list.md#what-it-does);
  works3, from local main at `abab3e198`, merged locally into main in `d95c7e69` and included in 1.1.64)*. The bell, ⧉
  and × are as near to each other as the icons in VS Code's own lists, and the words get the room. For a finger they
  are a little further apart.
- **And so are its lines — Built on todo-lines-closer** *(Sean, 2027-01-01: "Too much space between lines on todo list
  on session sidebar"; [note 290](290-side-bar.to-do-list.md#what-it-does);
  works4, from local main at `b2e272758`, merged locally into main in `b7659472` and included in 1.1.64)*. A to-do's
  line is 22 px high, as in VS Code's own lists and as the sessions below it, where it was 26. For a finger it is 28 px,
  where it was 40.
- **A remote session shows that it is one — Built on remote-session-look** *(Sean, 2027-01-01: "Hard to tell that this
  session is owned by desktop"; [note 225](225-tab.other-windows.md#its-colour);
  works3, from local main at `34e22a8bb`, merged locally into main in `59b32969` and included in 1.1.64)*. A tab on a
  chat that runs in another window, such as the desktop's on a tablet, has a blue title. A blue band over its transcript
  says "Remote session · runs in works (desktop)". What a window has of its own looks as ever.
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
  - **Now** the extension's icon is `media/icon.png`, a white centre joined to five coloured dots, one per part then, on
    a dark square; the parts keep theirs. The publisher `agenticworks` was made on the Marketplace for it.
  - **Also in this release**, merged before it: a repo's tab with its open PRs and a PR's page (stage 1 of note 520);
    Markdown files open rendered, with Edit and Preview on the tab row (note 105); a "no" stops the session and a
    waiting card is docked over the message box (note 215); the Repos panel's sections and sticky scroll (note 511).
  - **Checked.** The manifest test watched failing first: the icon is not a part's, and is a 128×128 PNG.
  - **Unpublished on 2026-12-11** *(Sean)*, with 1.1.18 to 1.1.37 on it ([note 910](910-repo.going-public.md#releases)).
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
- **A step for the secret check — Built (1.0.4), removed in 1.1.53** *(Sean, 2026-11-27: "agenticworks support secret
  checks on user prompts, right? can we have a step before [the code search] step?"; "by default it should be turned
  on")*. The Agents part's check (note 212) runs before every message and was on by default then, but no one heard of it
  until it fired. **Check messages for secrets** comes just before **Search your code by meaning**, in both orders,
  while the Agents part is on. It says whether the check is on (`agents.secretCheck.enabled`, unset is off since
  2026-12-20), and its details list what it catches and the four ways through for a value that only looks like a key:
  Send anyway, Not a secret (its hash kept for good), Off for this repo, and `agents.secretCheck.ignore` for a whole
  format. The same check also covers what agents' tools return, [note 720](720-secrets.tool-output.md).
  - On: **Keep it on**. Off: **Turn it on** and **Not Now**; when this workspace's settings turned it off (Off for this
    repo), the step says so. No off button.
  - **Turn it on** writes `true` in user settings and removes a `false` at the workspace level. A folder's own `false`
    in a multi-root workspace is left; **Agents: Turn the Secret Check On for This Folder** is for that.
  - **Off by default since 2026-12-20** *(Sean, 2026-12-20, on a test Mac: "can we make it turn off by default, and the
    step has no way to turn off. it has only turn on switch"; included in 1.1.52)*. The walkthrough reads it as something
    to turn on, so it starts off. Unset, or a `check.json` that doesn't say, is off everywhere: the setting's default,
    the Agents part's host, the hook outside the tabs and the step. Someone who set it to `true` keeps it; someone who
    never set it has it go off with the upgrade, and isn't told *(my call: nothing they chose changes)*. The page in a
    tab checks typed messages until the host has told it the setting, as before *(my call: the host tells it at once,
    and checking a moment too long is the safe side)*.
  - Done only when a button is pressed, not from the setting, so the step is read once even when the check is
    already on *(my call)*. `notes.secrets` gives the company's own text; the name isn't the company file's to change,
    like the code search step's *(my call)*. Not added to VS Code's walkthrough *(my call: Get started is the page
    people use)*.
  - **Removed 2026-12-21** *(Sean, on a test Mac: "remove the turn on secret step, by default turn off"; included
    in 1.1.53)*. There is no step: the check is off unless `agents.secretCheck.enabled` is set to `true`, in settings or
    with **Agents: Turn the Secret Check On for This Folder**. The page gets no `secretCheck` state and sends no
    `secretsOn`; a page left open from before that sends one changes nothing, and a Not Now for `secrets` is ignored.
    `media/getstarted/secrets.md` is gone. `notes.secrets` in a company's file still loads and shows nowhere, as
    `notes.talk` does, so no file breaks *(my call)*. A walkthrough already finished stays finished, and one not
    finished has one step fewer to wait on.
- **Gannet as the Repos part — Built (1.1.0)** *(Sean, 2026-11-27: "lets get the gannet merged to agentic works, just
  like teams or jira"; the id `repos`, "we can also have bitbucket later")*. Gannet came in with its history under
  `parts/repos`, as the others did. The part is **Repos** rather than GitHub so a Bitbucket host can join it later
  without a rename *(my call)*. As for the others: settings `gannet.*` → `repos.*`, carried over once; commands
  "Gannet: …" → "Repos: …" and its messages say Repos; command, view, container (`gannet`, titled GitHub) and
  globalState ids, the `gannet:` file scheme and the `gannet-credential` helper keep their names *(since then the
  container is titled Repos, 1.1.2, and the shim git runs is `agentic-works-credential`, 1.1.47,
  [note 131](131-folders-under-one-name.md))*. The installer uninstalls a standalone Gannet with the other four. Agentic
  Works' VS Code floor rose to 1.94, Gannet's.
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
  so a directory removed from the list (its ×, a crossed-out pin since 1.1.33, **Remove from List**) stays removed.
  *(my calls: one level deep; /git built in on Linux rather than in the company file, since Sean's rule is for Linux
  generally; the first-checkout question, asked only when the list is empty, still offers `~/github`.)*
  `defaultDirectories` in `parts/repos/src/workspaces.js`.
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
  never moves the side bar; nothing for a part that is off.)* *(Since then the skill pack step, 1.1.38, and the
  company's sign-in step, 1.1.50, show Perch too; Talk is gone, 1.1.47; and a tool's step that stands for Teams' or
  Jira's shows that part's view, built on tool-steps, merged locally into main in `1accb89a` and included in 1.1.58.
  Since 2026-12-29 a step done while another tab is in front, a chat beside the page say, is only ticked: A chat at the
  end, above.)*
- **A refused gateway key is said — Built (1.1.2)** *(Sean, 2026-11-27: "Hello" in the first Claude tab only showed
  Working…; the gateway had answered every request 401 "Key is blocked", and Claude Code retried for three minutes)*.
  The relay reads the body of a 401 or 403 as it passes (the response still reaches Claude Code unchanged) and gives the
  tab the gateway's reason, to its first sentence, with token-like words hidden. The first refusal of a turn stops the
  turn, puts the message back in the box, and leaves a note: "The gateway refused this tab's key (401: …). Get a new
  key, then send the message again.", with **Get a Key** (the gateway panel, until 2026-12-21: *A Claude tab's Get a Key
  goes straight to the key*, above) and **Leave the Gateway**. *(my calls: once a turn; 429 and 5xx are not refusals and
  keep Claude Code's own retrying.)*
- **The side bar says Repos — Built (1.1.2)** *(Sean, 2026-11-27, "yes, do that")*. The Repos part's view container was
  still titled GitHub, from the standalone Gannet; it shows repos, GitHub's now and other hosts' later.
- **The installer opens VS Code only on a first install — Built (1.1.3)** *(Sean, 2026-11-27: "when i close the works
  and starts again, it does not remember the layout anymore"; "i don't want my remote ssh one to devbox affected")*.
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
  *(Since 1.1.19 this holds for macOS alone. On Linux it is Agentic Works' own VS Code that opens, the summary says
  "Reload Agentic Works' windows to use Agentic Works X.", and there are no standalone extensions to ask about.)*
- **The installer's `--profile <name>` — Built (1.1.9)** *(Sean, 2026-11-27: "can we hide it? show only what we
  agreed on")*. A company's installer can put Agentic Works in a VS Code profile of its own, beside the
  user's: the extensions (`code --profile`), the settings and the icon layout go into that profile, and the user's own
  profile is left as it is. The Profile step runs before any extension goes in, and a failure stops the run, so nothing
  lands in the user's profile. *(Since 1.1.19 on macOS alone: on Linux Agentic Works has a VS Code of its own, and
  `--profile` is refused, [note 811](811-install.own-vscode.md).)*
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
  a real Mac needs its password. Note 810, step 2a.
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
    810, *Which options a window gets*. The installer's and the tests' comments say it right from 1.1.13.)*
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
    release from 1.1.9 changed: note 810, *A profile of its own, and how VS Code's instances work* *(added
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
  talked to it gets an empty tab. *Since 2026-12-18 the tab is always empty: No talk step, above.*
- **A company installer's first run: a terminal, and a chat tab when the gateway works — Built (1.1.7)** *(Sean,
  2026-11-27: "if it's first time, and if the ai gateway's connection is already there, it should open a chat tab, and
  if it's first time, the terminal should always open")*. When the request file is claimed, the start opens a terminal
  as the very first start does, and Get started opens a Claude tab on the gateway with "Hello" typed in once the key is
  known to work, even with Talk done, the tab opened before, or other Perch tabs open (an open gateway tab is shown
  instead). A refused key or no gateway: no tab, and the usual flow (Get a key, then the tab). *Since 2026-12-18 the
  tab is empty, and there is no Talk: No talk step, above.*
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
    Open Claude Tab). *Since 2026-12-12 Talk stays done, and the tab opens so only for someone who hasn't talked to the
    gateway yet: Talk stays done, below. Since 2026-12-18 there is no Talk, and a refused key only undoes Connect: No
    talk step, above.*
  - Get started's steps column is narrower (300–440px, was 680px) and its details get up to 640px; they stack only
    below 760px (Sean: "the description becomes so squeezed"). *Since 2026-12-31 each open step has its own there: A
    step's details in the open step, above.*
  - With a company gateway, Talk is ticked by `perch.gatewayAnswered` (a Claude tab on the gateway had a turn answered),
    no longer by a message sent, which may have been refused.
- **Talk stays done; any pick of a skill pack does its step — Built (1.1.40)** *(Sean, 2026-12-12:
  "talk to [the company's] ai gateway becomes unchecked when we lose connection to [the company's] ai gateway one even
  after the initial walkthrough. but this one specifically is just to help people on-board. so, if we lose connection
  to the gateway or not should not un-check it. it should not show up on the connections panel, right? furthermore, why
  did get started with [the company's build] even show up?", then "yes" to the change as described; built on works2,
  merged locally into main in `fcf507f8` and included in 1.1.40)*. *Since 2026-12-18 there is no Talk step: No talk
  step, above.*
  - *Talk:* a refused key still undoes Connect, whose step says the gateway's reason and is done again by itself once a
    key works. Talk, once done, stays done: it is there to help people on board, and whether the gateway answers now is
    the Connections page's to show, on the gateway profile's row (Talk has no row there, and gets none). Someone who
    hadn't talked to the gateway yet still gets the tab opening by itself, "Hello" typed in, once a key works; someone
    who had gets no tab *(my call: the tab opening by itself is for someone new)*.
  - *The skill pack step:* `perch.skillPackChosen` was set only by a pick in the walkthrough's list and by Get started's
    Not Now, so a pack picked on a chat's card left the step undone. The Agents part sets it on every pick of the
    default pack now, a card's included, and as a window starts where a pick is stored, so a pick made on a card before
    this build does the step at the next start.
  - *Why the page showed:* Get started opens at each start while a shown step is neither done nor Not Now'd (*Get
    started comes back until it's finished*, 0.5.8). Here two weren't: Talk, undone by a refused key and done again
    only by a gateway tab's answer (a tab on another profile doesn't count), and the skill pack step, picked on a card.
    A window in that state still has Talk to do: one answered message in a Claude tab on the gateway (the step's Open
    Claude Tab) does it for good. *Since 2026-12-13 a walkthrough finished once is finished for good, and a record
    from before with only Connect and Talk left counts as finished: Get started, finished once, finished for good,
    above.*
  - *Checked:* the Get started tests and the Agents host tests, each new test failing first, and failing again with the
    Talk-done check before the tab, the call at start or the once-a-window check taken out. Not yet seen in VS Code.
- **A request file opens Get started once — Built (1.1.5)** *(Sean, 2026-11-27: a new user of a company's setup goes
  through the walkthrough; "there will be some file under user's home directory that tells if it's first time use")*.
  A company's installer leaves `~/.config/agentic-works/open-get-started` (`AGENTIC_WORKS_GET_STARTED_REQUEST`
  overrides it) before opening VS Code on its first run. At start, the first window claims it by renaming it away and
  deleting it, then opens Get started and the Perch view as for steps left, even when every step is done. Only one
  window shows it; later starts follow the steps as before. *Since 2026-12-13 the request opens it on a machine where
  the walkthrough is finished too: Get started, finished once, finished for good, above.* Under the test harness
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
- **One switch for every tab** *(Sean, 2026-12-20: "toggle switches in various windows and tabs, they are all
  different, we can unify with a rectangular looking left-to-right switch? moreve On pill styles and the one on repo
  search tab is pill style and too big"; to my guess, `off [■   ]  on [   ■]`, "yes"; of three sizes in a mockup, "B";
  built on one-switch, merged locally into main in `61f7b697` and included in 1.1.51)*:
  - *Where:* every on/off switch: the Skills tab's (a skill's, and the catalog's; since 2026-12-30 the catalog's is in
    the MCP tab too, and there are a repository's in the Skills, Agents and Commands tabs and a repository's server's in
    the MCP tab, [note 253](253-skills.from-repos.md#tree)), a Claude tab's codebase-search panel (the machine's and
    each folder's), the Permissions tab's, and the Repos part's (a workspace's or a copy's switches, and Search in a
    repo's tab and a workspace's). Each stays where it was; only its look changed. Since 2026-12-23 also the one under
    the Sessions list, which trims old transcripts (note [280](280-sessions.trim-transcripts.md)). Since 2026-12-26 also
    the Rules tab's, one a rule (note [613](613-needs-you.rule-switches.md)). Since 2026-12-27 also Due date, on the
    accounts of a group of profiles, in the footer's list and on the Connections page, and since 2026-12-28 in New
    group… (note [232](232-profiles.groups.md#due-date)).
  - *The look:* a box 28 by 14 pixels with corners of 2, and a square knob of 8. Off, the knob is at the left and grey,
    the box in the theme's checkbox colours; on, the knob is at the right in the button's foreground colour, the box
    in the button colour; neither (an All row whose rows differ), a dashed box with the knob half way. It is centred on
    its line, its border is the focus colour under the pointer, and the index panel's, which wait for their answer, are
    dimmed meanwhile. It doesn't slide: every answer draws the switch again.
  - *No word:* the On/Off pills and the panel's on/off buttons are gone. Their tooltips still say what a click does
    (the Permissions tab's and the Repos part's switches had none, and have none), and a screen reader hears a switch,
    its name, and on or off (`role="switch"`, `aria-checked`); the panel's were toggle buttons (`aria-pressed`) and are
    switches now *(my call)*.
  - *One copy per page:* parts share no files, so each page keeps the switch's rules between the same two comments: the
    Agents part's page and its Permissions tab, the Repos part's switches, and the Connections page.
    `test/switch.test.js` finds every copy
    by its first comment and checks that each is the switch Sean picked, rule for rule, with only its page's scope in
    front (the Repos part keeps its rules under `.switches`), and that nothing else in those files names the switch.
    The rules are for `button.sw[role="switch"]`, so a switch without its role isn't drawn as one; in the Agents
    part's page they come last, so the index panel head's button rule can't restyle them *(my calls)*.
  - *Left as they are (my call):* checkboxes in forms (Get started's parts, Connect Claude's "Use for `claude` in the
    terminal too", Email's Reply all) and the two-button choices (Jira or Confluence, Week or Month): none is an
    on/off switch.
  - *Known limits:* `test/switch.test.js` looks for other rules that name the switch as `button.sw` or `sw[role`, so a
    page rule that names it another way, such as `#past .row .sw`, could restyle it on that page alone with every test
    passing. Found by the break check of the merge in `61f7b697`.
- **Naming a tab as it is opened, and Rename… on the tab itself** *(Sean, 2026-12-22: "creating a new session from top
  right + icon allows you to choose model, but no new tab name. can we allow editing the tab name? does vscode allow you
  to change tab name in place?"; to a name box in the list, Enter opening the first profile, and Rename… in the tab's
  right-click menu, "yes"; built on works8, merged locally into main in `19c7fb8d` and included in 1.1.54)*:
  - *The name box* is at the top of the "+" list: note 221 of the Agents part, "The list".
  - *VS Code has no in-place rename for editor tabs* (1.148 has one for terminals only), so Rename… opens the input box
    Agents: Rename Active Tab… does.
  - *Which tab was clicked:* it need not be the one in front. VS Code gives the command the tab's address, which holds
    `webview-perch.session-` (the menu's condition; `webview-perch.shared-` for a tab on another window's chat,
    [note 225](225-tab.other-windows.md)) and an id no extension is told, with its group's id, which none can look up,
    and its place in the group. So the tab is found by that place, its name, and whether it is in front
    (`clickedTabs`). Where two groups each have a session at that place, or two sessions behind others in one group
    have one name, the sessions are listed to pick from *(my call)*; none found is said, and nothing is renamed.
  - *Checked* under Xvfb with VS Code 1.148 and a throwaway home, with a small extension having the same condition:
    background tabs and the one in front each gave their own place, and another extension's tab had no such item.
  - *A tab VS Code has kept without its page* (not shown since a reload) is given its page, in front, as it is renamed:
    VS Code would go on showing the old name on it otherwise *(my call)*. One on another window's chat isn't found then:
    the command says to open it first.
- **The sessions list leaves out records with no conversation** *(Sean, 2026-12-22: "works7 transcript is gone, how?"
  and "even with search, it does not show up"; to skipping title-only files, "yes"; built on works9, merged locally into
  main in `e2cee6d3` and included in 1.1.54)*:
  - *What happened:* a test ran `claude -p --no-session-persistence` in his folder about 1,650 times. Each run left a
    file holding only a title, and the list, the newest 200, was all of those and the sessions in use. Its search looks
    through the list, so a session closed that morning couldn't be found.
  - *Now:* a record with no first message, no start and under 64 KB, all of which the Agent SDK reads, is skipped and
    takes no place (`titleOnly`, `listClaude`). When one is among the newest 200, all are asked for, once: 0.1 to 0.25 s
    with 1,655 of them.
  - *Known limit:* the list and its search still reach the newest 200 of each agent's sessions, no further.
- **A new gateway key reaches the tabs already open** *(Sean, 2026-12-22, at a tab whose key the gateway had refused:
  "is [his company's] ai gateway down again??"; to saving a key restarting the tabs on that gateway, after their
  current turn if they're busy, "do as you suggest"; built on works8, merged locally into main in `06c87483` and
  included in 1.1.55)*:
  - *What happened:* the gateway was up, and refused the key: blocked. He saved a new one and sent the message again,
    and it was refused again. A tab's process keeps the key it started with, and nothing restarted it ([note
    110](110-connections.md#gaps-agents), gap 3).
  - *Now:* as a message is sent, a tab between turns whose gateway file has a key, an address or a model name its
    process was not started with starts a new one, on the same conversation, and says so: "The gateway's key changed,
    so this tab restarts on the new one; the conversation continues, the prompt cache starts over."
    (`gatewayChanged`). It is the file that is looked at, so a key saved in the gateway's form, with Change… in
    another window, or by hand counts the same.
  - *As the message is sent, not as the key is saved (my call):* so what a tab left running in the background goes on
    until the tab is used. The restart ends it, which is said. A file no process could start on, half edited or gone,
    restarts nothing *(my call)*; nor does one with the same lines in another order.
  - *A key refused while a newer one is saved:* the note says to send the message again, and asks for no key *(my
    call)*.
  - *Messages queued behind a refused turn* kept the tab on the refused key: Claude Code ran them next, in the same
    process, and retried for minutes behind Working…, with nothing said. They now go back in the box with the turn's
    own (`keyRefused`), taken out of Claude Code's queue before the stop. One it can't be asked for is refused in its
    own turn, which is said then *(my call: found while checking the above with the real Claude Code)*.
  - *A key refused in a turn during which another profile was picked:* the turn stops too, so the tab moves at once,
    and no key is asked for. Before, a tab leaving the gateway said nothing, and moved only once Claude Code had given
    up *(my call)*.
  - *The box gets the words of the turn that was refused.* When that turn's message had been queued, it got those of
    the message before it, already answered; a refused sign-in did the same.
  - *A headless run beside a tab (its topic) no longer sends one gateway's key to another's address:* the address a
    company's gateway had answered on was kept when the tab moved to another gateway's profile (`restart`).
  - *Checked* with a stand-in gateway and the real Claude Code, the one his tabs run (2.1.351, the Claude Code
    extension's) among them: [note
    213](213-agents.quality-and-open-work.md#verified-against-real-services-on-the-development-machine).
  - *Known limits:* a message queued during a turn whose key still works runs in the same process, on that key.
    Bedrock settings changed with Change… reach the tabs of that window only, as an Anthropic API key did until
    2026-12-25 ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 10). A company's address is
    still chosen once per process, so a tab doesn't follow a VPN.
- **A Publish Company File… button on the Connections page** *(Sean, 2026-12-23: "will we have a ui button or something
  that a user can publish?"; built on works8, merged locally into main in `0c2e09c7` and included in 1.1.55)*.
  Publishing ([note 822](822-company.publishing-the-file.md)) was in the Command Palette and behind a link in a
  setting's description. The button is at the top of the page, beside Check all, with or without a company file. Publish
  also asks for the company's icon when the file names none *("what do we do with company icon?")*.
- **One icon, the +, for a new tab and for going back to a session** *(Sean, 2026-12-23, of the + and the clock at the
  top right of a chat tab: "can we merge into one icon?"; built on works8, merged locally into main in `46c17fa1` and
  included in 1.1.56)*. The + list has the five most recent closed sessions under its profiles, and **All sessions…**
  for the rest; the clock is gone, and `Agents: Sessions…` is in the ⋯ menu
  ([note 221](221-tab.new-fork-and-copy.md#the-list)).
- **All sessions… in the + list's own place** *(Sean, 2026-12-24, of VS Code's box at the top of the window: "ugly. can
  we do in place?"; built on sessions-in-place, merged locally into main in `18a8c5d2` and included in 1.1.58)*. The +
  list turns into a search box and the folder's sessions, each opened, renamed or deleted in its row; ‹ goes back.
  `Agents: Sessions…` opens the same when a chat tab is in front ([note 221](221-tab.new-fork-and-copy.md#the-list)).
- **Each of the company's tools is a step of its own in Get started** *(Sean, 2026-12-24: "we said during walkthrough
  steps, having [his company's] tools group and child steps in there is confusing and we would make them independent
  steps. however, that did not happen"; built on tool-steps, merged locally into main in `1accb89a` and included
  in 1.1.58)*:
  - *Before:* one step, Connect your tools, held a row for each tool, and was done with the last of them. Where a tool
    keeps Teams' or Jira's sign-in, that part's step came after it and showed the same row a second time.
  - *Why it was still so:* on 2026-12-21 he wrote "connect your tools during walkthrough or maybe in connections page,
    they don't have to be in anohter group visually, right?". It was taken as the look alone: the rows lost their boxes
    (included in 1.1.52) and stayed in the one step.
  - *Now:* a step for each tool (`tool:<its id>`), where that one stood, in the company file's order, named Connect and
    the tool's `name` (its id without one). It is like any other step: its own controls, Not Now and details, done once
    its own row is connected. `tools` in `stepsOff` leaves all of them out, and the company's `tools` note heads each
    one's details.
  - *One sign-in, one step (my call):* a tool whose sign-in is Teams' or Jira's too (its `doneWhen.file` is the part's
    `signIn.tokenFile`) stands for that part's step, which isn't shown and doesn't count toward the finish. Its details
    say so, with the company's note for that part, and once done it shows that part's view in the side bar. With the
    tools' steps left out, the part's own step is there, the tool's row in it, as before.
  - *Moving on:* once a tool's step is done, the step that opens next comes into view, and a tool's has the focus on its
    first control, as the rows did inside the one step ([note 110](110-connections.md#tools), *How far along, and the
    next row*). Nothing moves while the user is in another step, and no focus is taken while the page hasn't it *(my
    calls)*.
  - *Details:* one text, `media/getstarted/tools.md`. Its paragraphs marked `{{if …}}` show only for a tool they are
    true of: how it signs in (`connect.kind`), whether it is downloaded first, which part it signs in
    (`paragraphsFor`, `src/stepDetails.js`).
  - *A record from an earlier build* has one mark for the tools, `tools`. Each tool's step takes it, once, but not a
    tool that now stands for a part's step nobody had done or put aside *(my call)*. A tool the company adds later is
    not done.
  - *As they were:* Connect Your Tools and the Connections page have the tools in one list, the page's row still named
    by `steps.tools`. VS Code's own walkthrough has one step for them, its steps being fixed when Agentic Works is
    built. It ticks when the last tool is connected while it is open, or by its own Not Now. The page's Not Now never
    ticked it: VS Code doesn't count a command that an extension registers and runs itself, nor what was done before
    that walkthrough was first opened in the window (tried in 1.148.0, with no start page). So a tool's Not Now no
    longer runs `agenticWorks.toolsNotNow`. The page's other steps still run their commands, which tick nothing there
    either.
  - *The cursor stays in the token box* *(found in Chrome while checking this; so since 2026-11-24)*: each update put
    every tool's row in the page anew, which took the cursor out of the box being typed in, so that after a wrong token
    the next one went nowhere. A row is moved now only when it is out of its place, in Connect Your Tools and on the
    Connections page too (`ToolsList`, `src/toolsRows.js`).
  - *Jira's step ticked by itself, left* *(found in VS Code while checking this)*: with `jira.signIn.tokenFile` set, the
    Jira part says it is signed in (`jay.signedIn`) at its start, before it has read that file, so its own step was
    ticked from the first start with nobody signed in. Where a tool stands for that step, this no longer shows. Where
    none does, it still happens.
  - *Checked:* the offline tests, with 141 simple breaks tried on them, each caught. The real host and page in Chrome,
    with real keys and clicks and stand-ins for the tools: the whole way through at 1000, 700 and 420 px (a wrong
    token, the right one, then each sign-in, one with the browser in front); and at 1000 px, Not Now on each tool,
    sign-ins already saved, and tools done while the user is in another step. All of Agentic Works in VS Code 1.148.0,
    with no network and a made-up company, the Teams and Jira parts on and the others off: three tools signed in on the
    page (by token, in a terminal, by code), Not Now on each, and the three signed in from Connect Your Tools. Not with
    a real company's sign-ins.
- **Your repositories' skills, commands, sub-agents and servers in the lists** *(Sean, 2026-12-29: "can we show skills
  in a tree structure on the skills sidebar instead of on each repo's panels? then, we can have toggle switch to turn
  on/off per repo"; works4, merged locally into main in `0eebce08` and included in 1.1.63)*. The Skills, Agents,
  Commands and MCP tabs begin with your repositories' nodes, and a Claude chat is given what is in them, a server once
  it is on: [note 253](253-skills.from-repos.md). In the company's skill catalog a skill that the chat has itself is
  grey, and Claude is told to use its own *(Sean, 2026-12-30; works4, merged locally into main in `7c8a47c` and included
  in 1.1.63)*.

## Left to the builder

- Where each part's media lives and how its asset paths are resolved under `<part>/` (29 uses of
  `extensionUri`/`asAbsolutePath` across chirp, jay and kestrel). *(Settled: each part keeps its own `media/`, and its
  `extensionUri`, `extensionPath` and `asAbsolutePath` are its own folder's: `partContext` in `src/parts.js`.)*
- Whether each part's `vscodeStub.js` / `test/stubs.js` stays separate or is shared. *(Settled: separate, each part its
  own; Agentic Works' own tests have `test/vscodeStub.js`.)*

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
- **Not checked live:** the Teams and Jira & Confluence views' content *(used by Sean since: what he asked for there
  is in the follow-ups)*, the PRs and Jira switches, a part made to throw (covered by the loader's tests only), and tabs
  restored across a part that is off at startup (covered by the loader's and the parts' tests only).

## Parked

- Perch's `host.test.js` fails now and then in a full `make test` (a background session reported as `duplicate`, not
  `background`); it passes on its own and on a rerun (seen twice, 2026-11-24).
- The loader ignores `needs` at runtime: the manifest build checks that it names parts. *(Email's names Teams, since
  1.1.38; with Teams off, Email's own view says that it needs Teams turned on.)*
- chirp and jay reopen their saved tabs after 4 seconds even where VS Code chose not to restore them (the cost
  of their tab lists, accepted).
- While Perch's stop question is open the setting already reads off, so Perch's sidebar hides; on Cancel the icon
  returns but the sidebar does not refocus Perch. One click; no data lost.
- chirp's and jay's tab lists match unrevived tabs by title: two tabs with one title (chirp's "Teams chat" before
  its list loads) can drop the wrong entry, and an unrevived tab moved between groups goes to the end of the list.
  *(Rarer since 1.1.47: opening a chat, ticket or page closes the unrevived tabs of its kind, unless one may hold
  unsent text or an open editor.)*
