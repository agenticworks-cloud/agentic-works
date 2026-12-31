# 822 — Publishing the company file from your own setup

Proposal, 2026-12-20. Status: design approved by Sean the same day ("looks good"); built on branch works2, from main
`9e60bd6b`, the same day ([As built](#as-built)); merged locally into main in `cf09ef6b` and included in 1.1.51. Since
2026-12-23 each VS Code profile has a record of its own ([below](#a-record-for-each-install-2026-12-23)). The plan was
deleted after `496a33ea`;
`git show 496a33ea:docs/superpowers/plans/2026-12-20-publishing-the-company-file.md` prints it. Decisions are marked
*(Sean)*, his in that conversation, or *(my call)*, mine, for him to check. Follows the company file as the README's
[For a company's installer](../../README.md#for-a-companys-installer) describes it, and the installer of
[note 810](810-install.installer.md).

## Intent

Agentic Works is for companies to make their own: a company sets it up for its people with one file, the company
file. Today a person writes that file by hand. The way a company really comes to it is different: someone downloads
Agentic Works from the website, uses it on their own (individual mode, as now), likes it, and decides everyone at the
company should have it, set up the way they have come to use it. They may have brought back VS Code's Search button,
shown the status bar, switched a part off, or left a step of the walkthrough out. *(Sean)*

So Agentic Works keeps track, from a person's very first start, of what they change on a short list of things, and
**Publish** turns that, with whatever company file they started from, into a company file for everyone. *(Sean)*

## Goals

- **Anyone can publish.** There is no admin mode to switch on: whoever can write where the company keeps its file is,
  in effect, its admin. Where that is, and who may write there, is the company's business. *(Sean: "who is admin
  depends on where the person is allowed to publish")*
- **Tracked from the first start:** each install records the person's changes to the list below, from its first start
  to the moment they publish, with or without a company file. *(Sean)*
- **A short list, triaged:** only what is reasonable for a company to set, not every setting. *(Sean: "we will triage
  what makes reasonal. not everything")* The first list (my call, for Sean to trim or add to):
  - the parts on or off: Agents, Teams, Email, Jira & Confluence, PRs, Repos (`agenticWorks.*.enabled`);
  - the activity bar: which icons show and in what order, VS Code's own among them (Explorer, Search, Source Control,
    Run and Debug, Testing, Extensions) — what the company file's `activityBar` says today, taken from the person's
    window instead of written by hand;
  - the status bar shown or hidden (the installer hides it, `workbench.statusBar.visible`);
  - which of the walkthrough's optional steps the company's people see;
  - the icons that open a Claude tab (the New Claude Tab buttons, the + menu's Claude entry) shown or hidden, and so
    Codex's. *(Sean: "it's icons to open claude chat tab, for instance")*
  - since 2026-12-23, whether big old Claude transcripts are trimmed, after how many days and above what size
    ([note 280](280-sessions.trim-transcripts.md)). *(Sean: "allow individual or company to opt in/out")*
- **One file, everything in it.** Publish writes a single file that holds the company file and every file it points
  to: icons, the key command's and sign-ins' scripts, skills, hooks. *(Sean: "publish should be everything. maybe a
  single file")*
- **Two ways to reach people,** the company's choice *(Sean)*:
  - the file put in place on each laptop, by an installer or a device-management tool such as Intune;
  - a network location (a shared path or an https address) each install checks at start, taking a newer version when
    one is published. The company can require that everyone is on one version of the file, or at least one version.
    *(Sean: "they may dictate that everyone to be on a version or at least a version")*
- **The person's own choice wins.** Where a person has changed something the company file also sets, theirs stays,
  through every later version of the company file. A company that wants its standard kept says so to its people;
  Agentic Works enforces nothing. *(Sean: "if theres conflict, personal choice wins. enforcement to company's standard
  will happen verbally")*

## Non-goals

- **Authoring what a developer writes.** The company's AI gateway, its tools (`mcpServers`), its domains and the
  scripts behind them (a key command, browser scripting with Playwright) stay a developer's work in the company file.
  Publish carries them through as they are and never edits them. *(Sean: "adding something like [the company's] AI
  gateway will need a developer as there's playwright scripting and all that")*
- **Everything VS Code can set:** theme, fonts, keybindings, other extensions stay the person's own. *(my call, from
  "not everything")*
- **Access control:** who may publish where, and who reads the file, is the file system's or the web server's.

## Anti-goals

- **A secret in a published file.** Nothing a person signed in with, saved or was given goes in: no key, token,
  cookie, account, email address, profile, repository list or chat. The file is meant to be copied to everyone.
- **A person's setup overwritten.** A new company file never takes back a change a person made.
- **A broken company file taking an install down.** An unreachable location, a damaged file or a version the install
  can't read leaves the person working with the last good file, or in individual mode.

## How it works

### What an install records

From its first start, each install keeps a small record of the listed things the person has changed, and to what:
the value they chose, not every step on the way. *(my call)* A change made back to the company file's value, or to
Agentic Works' own default without a company file, takes the entry out: the person then follows the company again.
*(my call)* It is a file beside the company file's copy in `~/.config/agentic-works/`, readable by its owner only.
*(my call)*

An install is one profile of one VS Code or, with VS Code in a browser, that browser. Each has its own icons, and so a
record of its own: a part turned off in one is no change in another. *(my call, 2026-12-23)* Some share their settings,
as every browser on one code-server does. There a part turned off in one is off in the other, and counts as the
person's change in both. *(my call, 2026-12-23)*

Agentic Works sets some of these itself, as the installer does the activity bar and the status bar: those settings
are Agentic Works', not the person's, and are not recorded. Only what the person changes after counts. *(my call)*

### Publish

**Agentic Works: Publish Company File**, in the Command Palette and on the Settings page (a link in the
`agenticWorks.companySource` setting's description). *(my call)* It shows what the file will hold, in plain words,
before writing: the sections carried from the company file it started from, and each of the person's changes going in,
each of which they can leave out. *(my call)* The file is made of:

1. the company file the install is using, if any, as it is, with every file it points to;
2. the person's recorded changes, over the company file's own values for the same things;
3. a version, one more than the file it started from, and when and from which Agentic Works it was published.

With no company file to start from, Publish asks for the company's name, which a company file needs, and makes one from
the changes alone. *(my call)*

It writes the file to a path the person picks, local or on a share, and remembers it as the next Publish's default.
*(my call)* Publishing to an https address is the company's own upload; Publish writes a file. *(my call)*

After a Publish the record stays as it is: the person's choices are still theirs. Where the install reads the file
just published, each entry now equal to the company file's value drops out, as any change back does. *(my call)*

### The single file

A zip archive: the company file (`company.json`) at its root, and the files it points to under their paths relative
to it, as they are beside it today. *(my call)* An install unpacks it into a folder of its own, checks it as the company
file is checked today, and only then uses it in place of the last one; the company file's relative paths then work as
now. *(my call)* Where an install is given a bare `company.json`, as today, it is read as today, from where it is
today: a location takes only the single file. *(my call, in the build)*

**What goes in:** every file the company file names by a path relative to its folder (icons, skills, hooks, a
command's script beside it). A `~/` or absolute path is left as written and not carried: `keyFiles` and `doneWhen` name
each person's own files, and a command may be a program installed on each laptop. The preview lists those as "must be
on each laptop already". *(my call)* Each carried text file goes through Agentic Works' secret check first; one that
holds a key or token stops the Publish, naming the file. *(my call, from the anti-goal)*

**Trust:** a published file carries programs every laptop runs (hooks, a key command), so whoever can write the
location can run code on every laptop: the same as whoever writes `company.json` today. Access to the location is the
company's, as Sean said; Agentic Works does not sign the file. A web location must be https. *(my call; Sean to
check)* Unpacking refuses a path outside its folder and stops past a size limit.

**Versions:** a whole number, the file's `version`, one more than the company file the publisher's install uses; a
bare `company.json` without one is 0. Two people publishing from the same version both write the next: the later file
wins, as any write to the location does. *(my call)* Publish writes the file beside its place and then renames it in,
so an install never reads half a file. *(my call)*

### How an install finds the company's file

A local setting names where the company's single file is: a path, local or on a share, or an https address. A bare
`company.json` has no setting and stays where it is today. *(my call, in the build)* The company puts that setting in
place as it does the file today (an installer, Intune). *(my call)*
At start an install with a network location reads it and takes a newer version; when the location can't be reached
(no VPN), it keeps the last good copy, and with none it runs in individual mode, saying why on the Connections page.
*(my call)*

The required version, exact or minimum, goes in the same local setting as the location, so an install knows it before
it fetches, and the company changes it as it puts the setting in place. *(my call)* An install whose copy doesn't meet
it keeps trying the location at each start and says on the Connections page that it is behind; it keeps working
meanwhile. That notice is all the enforcing Agentic Works does: the rest is the company's word. *(my call, from Sean's
"enforcement ... will happen verbally")* A location that answers with a sign-in page or an error is treated as
unreachable, and a newer file that fails its check is passed over for the last good copy; both are said on the
Connections page. *(my call)* An install reads a location's version from the archive's `company.json`, after
fetching the whole file: over https it sends the last ETag, so an unchanged file isn't fetched again. *(my call, in the
build)*

### Where the person's choice and the company's meet

For each listed thing: the person's recorded change if there is one, else the company file's value, else Agentic Works'
own default. A new company file changes what people follow, never what they chose. *(Sean)*

To tell the company's values from the person's, Agentic Works keeps what it last wrote for each listed thing, or the
company's value where it was there already; a value that differs from that is the person's change. *(my call)* Parts and
the status bar are user settings, written at start. The activity bar is VS Code's own state, which an extension can't
change in a running window: a new company file's activity bar applies from VS Code's next start, as the company's `ai`
icon does today, unless the person has changed the bar, and the person's changes are read from that state at each
start. *(my call)* The bar is one value: a change to any icon makes the whole bar the person's. *(my call, in the
build)*

The company file gains the fields for these (parts, status bar, steps left out, version, the activity bar read by
Agentic Works as well as the installer); an older Agentic Works ignores them, as it does unknown keys today. Which
walkthrough steps can be left out: those with Not Now today. *(my call)*

## Flows

Publishing, from an install that started with a developer's company file:

```
 person          Agentic Works              record of changes       company file (in use)     share / path
   |                   |                            |                        |                      |
   |-- Publish ------->|                            |                        |                      |
   |                   |-- read changes ----------->|                        |                      |
   |                   |-- read file and its files ------------------------->|                      |
   |                   | [no company file]: ask the company's name            |                      |
   |                   |-- secret check on each carried file                  |                      |
   |                   | [a key found]: stop, name the file                   |                      |
   |<-- what goes in, what must be on each laptop already; each change can be left out             |
   |-- confirm ------->|                            |                        |                      |
   |                   |-- write beside, then rename in: company.json + files + version N+1 ------->|
   |                   | [write fails]: say so; the location keeps the file it had                 |
   |<-- published, version N+1, where -------------|                        |                      |
```

An install at start, with a network location:

```
 install                 network location        last good copy        person's record     VS Code settings
   |                            |                       |                     |                    |
   |-- fetch the file (https: with its last ETag) ->|   |                     |                    |
   | [unchanged]: 304, keep the last good copy          |                     |                    |
   |<-- the single file; its company.json's version     |                     |                    |
   | [newer than the copy]      |                       |                     |                    |
   |-- unpack, check whole -------------------------->  | (replaced only if whole)                 |
   | [not newer]: keep the last good copy               |                     |                    |
   | [unreachable, sign-in page, or fails its check]: last good copy; Connections says so          |
   | [no copy at all]: individual mode; Connections says why                  |                    |
   | [copy below the required version]: Connections says it is behind; work goes on                |
   |-- read the person's changes -------------------------------------------->|                    |
   |-- write: person's change, else company's value, else default ------------------------------->|
   |   (activity bar: from VS Code's next start)        |                     |                    |
```

## Settled on approval

- The icons to hide are those that open a Claude tab, as guessed. *(Sean)*
- The first list stands as written; more is triaged later. *(Sean: "looks good")*

## As built

What was built on works2, with the calls made in the plan and during the build, all mine for Sean to check. The
README's [For a company's installer](../../README.md#for-a-companys-installer) says it for a company.

- **New fields** (`src/company.js`, the same in the Agents part): `version` (a whole number, 0 or more; absent is 0),
  `published` (`at`, `by`: when, and from which Agentic Works; Publish writes it), `parts` (`agents`, `email`, `jira`,
  `pullRequests`, `repos`, `teams`, each true or false), `statusBar` (true or false), `newTabs` (`claude`, `codex`,
  each true or false), `stepsOff`, and `activityBar`, read by Agentic Works too now. A bad value in one is dropped
  with a note; the rest loads. *(my call)* Since 2026-12-23 also `trimTranscripts` (`enabled`, `days`, `megabytes`,
  each alone: [note 280](280-sessions.trim-transcripts.md)), and since 2026-12-27 `keepSignIns` (true or false:
  [note 140](140-sign-ins.kept-in-vs-code.md)).
- **Steps that can be left out** (`stepsOff`): `email`, `secrets`, `skillPack`, `claude`, `tools`, `codebase`, those
  with Not Now. A step left out is not shown, doesn't count toward the walkthrough's finish, and has no Connections
  row (that row filter is in `Connections.shown()`, `src/connections.js`). `[]` is a company value, every step shown;
  no `stepsOff` is no value, so a company can clear a list it gave before. *(my call)* The secret check's step is gone
  since 1.1.53: `secrets` is still read, and leaves nothing out. The company's sign-in step
  ([note 821](821-company.two-claude-profiles.md)) has a Not Now too, and can't be left out. `tools` leaves out the
  step of every one of the company's tools, each a step of its own since 2026-12-24
  ([note 101](101-agentic-works.md)); one tool's step alone can't be left out *(my call)*.
- **New settings,** all declared in `scripts/build-manifest.js`'s `OWN_SETTINGS`: the manifest builder refuses
  settings in `agentic-works.contributes.json`, and the Agents part's own hold only `agents.`-prefixed keys. *(my
  call)* Per person: `agenticWorks.agents.claudeTabButton` and `agenticWorks.agents.codexTabButton` (true by default;
  off hides the New Claude Tab or New Codex Tab buttons and menu entries, through context keys the Agents part sets;
  the Claude one also hides the New Claude Tab buttons inside Connect Claude and the gateway form, which arrived with
  [note 821](821-company.two-claude-profiles.md) *(my call, at the merge with main)*; since 2026-12-29 the chat at Get
  started's end is of the kind still shown: [note 101](101-agentic-works.md), *A chat at the end*) and
  `agenticWorks.getStarted.stepsOff` (a list, `[]` by default). Machine-wide (`scope: machine`), put in place by
  the company: `agenticWorks.companySource` (where the single file is) and `agenticWorks.companyVersion` (`3` for
  exactly 3, `>=3` for 3 or later; anything else asks for nothing). *(my call)*
- **The record:** `~/.config/agentic-works/own-choices/<id>.json`, one for each install, by the id Agentic Works keeps
  in its own state there ([below](#a-record-for-each-install-2026-12-23)); mode 0600, written to a temp file and
  renamed in, and only when it changed. It holds `userDir`, the User folder of the VS Code whose settings it is about;
  `chosen`, the person's value for each tracked thing they changed; and `written`, the value that is no change of
  theirs: what Agentic Works last wrote itself, or the company's value where the setting had it already. The installer
  reads `userDir` and `chosen` too, to leave a status bar the person turned back on
  ([note 810](810-install.installer.md)); a test runs it on a record written here *(2026-12-23)*. Tracked: the
  six part switches, `workbench.statusBar.visible`, the two tab buttons, `stepsOff`, the activity bar, since
  2026-12-23 the three settings that trim old transcripts ([note 280](280-sessions.trim-transcripts.md)), and since
  2026-12-27 `agenticWorks.keepSignIns` ([note 140](140-sign-ins.kept-in-vs-code.md)). A value that
  equals the company's, or with the company setting nothing Agentic Works' default, takes the choice out, and the
  person follows the company again. With no choice recorded, one that equals `written` is Agentic Works' own. Any other
  is the person's choice. *(my call)* Agentic Works' default for the status bar is off (what the installer writes), not
  VS Code's on, so a bar turned on with no company value is the person's change and Publish carries it as
  `statusBar: true`. *(Sean, final review)* It is kept from the first start, with or without a company file. At each
  start the company's values go to the user settings the person hasn't chosen; `written` is in the file before each
  write, so another window's change event sees Agentic Works' own write. Each window reads the file afresh before it
  changes it: an install's windows share its record. *(my call)*
- **The single file:** a zip named `*.agenticworks`, written and read with Node's zlib (no new dependency), its
  `company.json` at the root. Unpacking refuses a path outside its folder and stops past 50 MB unpacked. *(my call)*
  An install unpacks into a top folder of mode 0700 (in `company.d`, also 0700); the files inside are 0644, or 0755
  for one carried with any exec bit (the zip's Unix mode), so a skill's script keeps running. *(my call; exec bit from
  the final review)*
  Carried: what `icons`, `skills[].source` and `hooks[].source` name by a path relative to the company file (a folder
  whole). Listed as "must be on each laptop already", not carried: a `~/` or absolute path there, the gateway's
  `keyFiles`, `keyCommand` and `budgetCommand`, the tools' commands and `doneWhen` files, since 2026-12-27 their renew
  commands (`keep.renew`: [note 140](140-sign-ins.kept-in-vs-code.md)), `teams.codeCommand`, and a
  link that leads out of the company file's folder. *(my call)* Every text file going in, `company.json` too, goes
  through the Agents part's secret check; a key or token stops Publish, naming the file. A file the company file names
  beside it that isn't there stops Publish too. *(my call, in the build)* `jira.email` (the person's email, as the
  README defines it) is never carried, whatever the company file in use holds: it is each person's own. *(Sean, final
  review)* No other field of the company file is defined as a person's own value. Publish writes beside the path the
  person picks, then renames in, and keeps that path as the next Publish's default.
- **The activity bar in Publish:** with a company file, only the person's recorded change to the bar goes in, never
  the bar as it shows now, which may not have taken a newer company bar yet (that comes from VS Code's next start).
  With no company file, the bar as read now. *(my call, final review)*
- **The button:** *Publish Company File…*, at the top of the Connections page beside Check all, runs the command *(Sean,
  2026-12-23: "will we have a ui button or something that a user can publish?"; built on works8, merged locally into
  main in `0c2e09c7` and included in 1.1.55)*. It is always there, not on the Company file row: that row needs a
  location set, and whoever publishes for the first time has none. *(my call)*
- **The preview:** first a message of what always goes in and what doesn't: the company file's sections, the files
  beside it, what is left out as each person's own (`jira.email`), what must be on each laptop already, and the
  activity bar when it was needed and could not be read. Then a list of only the person's own changes, each ticked, to
  untick any to leave out. Without a company file it asks for the company's name. Then the save dialog. *(my call)*
  The command's window side (`src/publishCommand.js`: the message, the pick list, the save dialog) had no automated
  test; since works8 `test/publishCommand.test.js` drives it with a fake window.
- **The company's icon:** after the name, Publish asks for an icon *(Sean, 2026-12-23: "what do we do with company
  icon?", then "let's include company icon"; built on works8, merged locally into main in `0c2e09c7` and included
  in 1.1.55)*. It asks when there is no company file, or when the one in use names neither `icons.claude` nor
  `icons.ai`; a file that names either is left as it is. The icon is an `.svg`, as the activity bar takes nothing else,
  then the same file or another for dark themes; or No icon. It goes in as `company-icon.svg` and
  `company-icon-dark.svg`, for both `claude` and `ai`. Claude's tabs show it only on the company's gateway, so a file
  with no gateway shows it on the activity bar alone. The animated `working` icon is still written by hand: someone has
  to draw it. *(my calls)*
- **No rollback:** a company can't send its people back to an older version: an install takes only a newer one. To
  go back, republish the old setup as the next version. *(Sean, final review)*
- **Fetching** (`src/companySource.js`): the single file only, from a path (absolute or `~/`) or an `https://`
  address; a bare `company.json` stays where it is today (`~/.config/agentic-works/company.json`, or
  `AGENTIC_WORKS_COMPANY_FILE`). A `.json` path, another scheme, or a redirect away from https is refused with a
  reason. *(my call)* The whole file is fetched, in at most 10 s, with the last ETag kept in
  `~/.config/agentic-works/company.d/source.json`. A web page in answer (a sign-in page) or a file that isn't whole
  counts as unreachable. A file whose version is above the copy's is unpacked into a new folder, checked, renamed to
  `company.d/<version>-<random>`, and put in by renaming a new link `~/.config/agentic-works/company` over the old
  one. Where no link can be made or renamed over (Windows), the folder itself is renamed in, and a reader in between
  sees no copy for an instant. The copy before stays as the last good one; older ones go. *(my call)*
  `companyFile()` prefers `company/company.json` over `company.json`; `AGENTIC_WORKS_COMPANY_FILE` still wins over
  both. At start the fetch is waited on for at most 3 s; past that the install goes on with the copy it has and the
  fetch finishes in the background, a newer file then applying in full from the next start. *(my call)* With
  `agenticWorks.companySource` empty, a start removes the copy taken before (the link, or the folder put in where no
  link could be made) before the company file is read, and logs one line, so `company.json` is read again;
  `company.d` stays. A source cleared by mistake costs one download when it is set again. *(Sean, final review)*
  A location's reasons go to the output channel without a web address's query and fragment, as on the Connections
  page.
- **The activity bar:** read from VS Code's `state.vscdb`, read-only, by `src/activity-bar.py` (Python 3.6, standard
  library only; its copy of the installer's icon table is checked against the installer's by a test). Each profile
  has a `state.vscdb` of its own: the one read, and written, is the one where Agentic Works' state holds the
  install's id. One value for the whole bar: the pinned icons, in the list's own order. An icon with nothing to show
  (its part is off) stays pinned, so turning a part off is no change to the bar. The first read, with nothing written
  yet, is the baseline, not a choice. *(my call)* A company bar the person hasn't overruled is handed to the same
  script, started detached: it waits for VS Code's main process (the extension host's parent, `process.ppid`) to exit,
  asking ten times a second for up to 24 hours, then writes in one transaction. If the bar changed while it waited, it
  writes nothing. One helper waits at a time for an install: `own-choices/<id>.lock` holds its pid, its bar and the bar
  it expects to find, and a start that wants another bar stops it and starts a new one. A start that finds a bar that
  is neither of the two takes it as the person's change, whatever became of the helper. Not on Windows. *(my call)* The
  read (python, up to 10 s) runs once the start is ready, so it never holds up the parts or the first start's pages.
  *(final review)* Since 2026-12-29 a run of the installer with VS Code closed writes a company's bar too, by the same
  rule and noted in the same record, in a place of Agentic Works' own. It also hides Claude Code's and Codex's icons and
  the title bar's buttons, which this script leaves alone (note 810, step 6).
- **The Connections row:** Company file, first among the rows, with a location set. It says "checking" and the
  place while the start's fetch is still out, "version N" when the copy is current, and when the location was passed
  over, why, and "using version N" or "individual mode". Below `agenticWorks.companyVersion` it adds "version N; the
  company asks for >=M". An https address shows its host only. *(my call)*

## Known limits and live checks

From the build, for Sean:

- `process.ppid` is VS Code's main process on the Linux desktop (seen, 1.148, 2026-12-23) and on macOS (seen, 1.151,
  2026-12-29); code-server and remote windows differ. A wrong pid only means the helper writes early, VS Code
  overwrites it at exit, and the bar applies later or not at all. **Live check:** a company's bar taken at a quit on a
  Mac.
- The helper waits 24 hours at most, from the start of a window. A Mac's VS Code goes on when its windows are closed, so
  the wait can run out; the next window to start there begins another, for the quit after it. Until then VS Code's own
  icons show *(tried with a wait of 15 s, 2026-12-29)*.
- **Live check:** Windows is untested: the folder rename in place of a link, and the activity bar, which is neither
  read nor written there at start.
- Switching between the link and the folder fallback (a link that could not be made or renamed over) leaves no copy
  for an instant, and a reader then sees `company.json` or none.
- A 304 (unchanged) with no copy there gives no version on the Connections row.
- A part the company turns off may start and then stop once, at the start that applies it, and may bring up that
  part's confirm prompt; a "keep" there is recorded as the person's choice. *(Sean, final review: left as is)*
- The record has no lock across windows: two windows changing it at the same instant may lose one change.
- A missing or unreadable bar when VS Code has exited counts as the person's change; a VS Code pid used again by
  another program keeps the helper waiting up to 24 hours.
- A single file holding two names that differ only in case fails to unpack on macOS and Windows, and is passed over.
- With a location set and nothing checked yet, the Connections row says "Not checked yet".
- A setting changed with no VS Code open, by hand in `settings.json`, isn't noticed at a start. The company's value goes
  over it, unless a change was recorded there before: then the setting stays, and Publish offers it as it is now. Set
  to a value the company gave before, it counts as that change taken back, and the company is followed again.
- Two windows open at an install's very first start may each make an id, and the one saved last stays. A change
  recorded under the other counts from the next start; until then Publish may not offer it.
- The record of a VS Code, a profile or a browser that is gone stays in `own-choices/`, a small file each, and is read
  with the others.
- Two profiles of one VS Code with settings of their own can't be told from two that share them: an extension isn't
  told its profile, nor where its settings are. What the person chose in one counts as their change in the other too,
  where the setting has the same value there, and a newer company value doesn't replace it. With two browsers on such a
  code-server, a company value can also go over their change, in a browser that wasn't open as they made it. Two
  computers connected to one remote home should be the same case *(read in 1.148's code, not tried)*.
- Of two browsers on one code-server, one not started again since the company took a change of the person's, or closed
  as they undid it, may still count it as theirs. The setting then stays as it is, where the company says otherwise
  later. The other way round, a change to a value the company gave before may count as followed instead: Publish then
  doesn't offer it, and a newer company value goes over it.
- A settings file that can't be read at a start reads as the defaults. The Get started steps the person left out can be
  lost that way: when they had chosen the default list in another browser before, and the company says it later.
- The record all shared in 1.1.51 to 1.1.54 names no VS Code, so it counts in every one of the home's, a new one too: a
  change it has is the person's there as well. And a new VS Code that starts from a copy of another's settings may lose
  a change that came with them, where Agentic Works had written the same value under those versions.
- 1.1.54 and older don't read the new records. A VS Code put back to one of them writes the company's values over the
  changes made since.
- A remote window (SSH, WSL, a container) keeps its record in the remote machine's home, as before. A change made in a
  local window isn't known there, and a company file there writes its value over it.
- VS Code started again at once reads its icons some 0.3 s after the old one's end, and a waiting company bar was
  written within 0.1 s of it *(1.148, 2026-12-23)*. Where a busy machine writes it too late, that session still shows
  the old bar. An extension with an icon of its own, installed in that session, then makes the old bar the person's.
- Icons that 1.1.51 to 1.1.54 hid in a person's own profile ([below](#a-record-for-each-install-2026-12-23)) stay
  hidden after the update: nothing says whether the person hid them. Ticked again in the bar's right-click menu, they
  stay.
- A new icon in the script's table, such as a new part's, makes the bar differ from the recorded one, which reads as
  the person's change. Whoever adds one has to allow for it.
- `testing` in a company's `activityBar` does nothing in VS Code 1.148: the icon table, and the installer's copy, name
  `workbench.view.testing`, and the icon is `workbench.view.extension.test`, shown by VS Code only once an extension
  has tests. Left as it is. *(my call, 2026-12-23)*

## A record for each install (2026-12-23)

Two faults showed in Sean's own setup. His record said Teams and Jira were off, so Publish would have offered both,
ticked, though both were on in his window. And it had his activity bar as AI, Jira and Teams, where the window showed
Email, Teams, Repos, AI and Jira. Asked whether to fix the two: *(Sean: "yes"; built on works7, merged locally into main
in `02bfe590` and included in 1.1.55)*. A third was found on the way, the last of these causes:

- **Teams and Jira off: our own tests.** `test/getStarted.test.js` started Agentic Works without a home of its own. Run
  in the engineer's home, the parts it turns on and off were recorded there as the engineer's changes: always Teams
  off, Agents on, Jira off. His file was written twice that morning, each time 32 s after a `make test` began.
- **One record for every VS Code of a home.** 1.1.51 to 1.1.54 kept one `own-choices.json`, and one lock, for them all.
  A part turned off in one VS Code, or in the one in a browser, counted as the person's change in the others too.
- **The bar misread.** The script took the icons marked `visible`, in the order of `order`. VS Code shows the pinned
  ones, in the list's own order; `visible` is false of most icons that show.
- **Another profile's bar.** An extension is told of the default profile's storage folder whichever profile its window
  is on, and the bar was read and written beside that folder. Where Agentic Works has a profile of its own in the
  person's VS Code, as a company's own installer may give it on a Mac, a company's `activityBar` went into the
  person's profile and hid their icons, and never reached Agentic Works' own. Seen with 1.1.54.

What changed:

- **An id for each install:** 16 random hex digits in the extension's own state (`globalState`), which VS Code keeps
  apart for each profile and each browser. The record and the helper's lock are named by it. *(my call)* They stay in
  `~/.config/agentic-works/`: VS Code's storage folder for an extension goes when it is uninstalled. *(my call)*
- **The bar** is read as VS Code shows it, and read and written in the `state.vscdb` that holds that id. VS Code
  writes its state a moment behind, so a new id is looked for during 5 s: it was on disk, the icons with it, 0.4 to
  0.5 s after the start. *(my call)*
- **The home's records are read together at each start.** Settings may be shared, by every browser on one code-server or
  by a profile that uses the default one's, and only the installs open at the time record a change. So where a setting
  has a value that is neither the company's nor the change recorded here, the records say whose it is: of those that
  have that value, the one changed last. A change there is the person's here too. A value Agentic Works wrote is no
  change, and the one recorded here goes: it was changed back since. No install writes another's record. *(my call)*
- **A record names its VS Code's User folder,** as another VS Code's is about other settings. That one counts only where
  no record of this folder has the value, and only for a setting that is set here, which may have come with a copy of
  the other's settings. It takes no change recorded here away. Without this, Teams turned on against the company in one
  VS Code stayed on in another where the person never touched it, and a later change in the one could undo what they
  changed in the other. *(my call, from the review)*
- **A setting that isn't set here takes no recorded change away:** a settings file broken for the moment reads as the
  defaults, and would lose it. Only another record's change to that default replaces it, as a setting put back to its
  default in another browser isn't set either. Publish offers each change as the setting is now, and not one that is
  back to the company's value. *(my call)*
- **Going back to a value the company set before is a change too.** `written` is the company's value now also where the
  setting had it already. Before, someone who turned Teams off, published that, and later turned it on again found it
  off at the next start. *(my call)*
- **The record all shared in 1.1.51 to 1.1.54** is read with the others, in each VS Code as one of its own, since it
  doesn't say whose it is. It stays as it is for a VS Code still on one of those. No install takes over the bar in it:
  it is the default profile's, by the old reading. *(my call)*
- **A helper an older version left waiting** for this VS Code to quit is stopped at the start. *(my call)*
- **The tests:** `getStarted`'s has a home of its own, and the stub of VS Code (`test/vscodeStub.js`) refuses to start
  Agentic Works in any that isn't a temp folder.

One cost, once, at the update: a bar changed under 1.1.51 to 1.1.54 isn't known to be the person's, and the company's
comes back over it. An icon hidden again then stays hidden.

Checked in a real VS Code, 1.148 on Linux, with throwaway homes:

- 1.1.54 and then this version over it, with a record and icons like Sean's. Nothing was recorded as his change, the
  company's bar was there from the next start, and Publish had nothing to offer. An icon then hidden with its
  right-click menu stayed hidden, and was the one change Publish offered.
- A profile of its own beside the person's. 1.1.54 hid the person's icons. They ticked them again, and this version
  left them so and gave its own profile the company's bar.
- The update put in place while a window was open and 1.1.54's helper waited, then the window reloaded: that helper was
  stopped, one of this version's waited in its place, and only Agentic Works' own profile got the company's bar.
- Teams turned off, and VS Code started again: its icon went, and the bar's record stayed as it was.
- VS Code quit and started again at once while a company bar waited, seven times: it showed the company's bar each time.
- code-server 4.151 in two browsers, which share its settings. Teams turned off in one stayed off in both at each start
  after, with a company file that turns it on, with none, and with 1.1.54 when it was turned off.

## Left to the builder

- The record's format, and how each listed thing is noticed changing (settings through VS Code's configuration events;
  the activity bar's order and visibility from VS Code's own state, which no API reports, so read as the installer
  writes it).
- How the archive is read and checked, its size limit, and the names of the new settings and fields.
- The Settings page's Publish row and the preview's layout. The row was built as a link to the command in the
  `agenticWorks.companySource` setting's description.
