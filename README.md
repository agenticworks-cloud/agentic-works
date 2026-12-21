# Agentic Works

One VS Code extension with six parts:

- **Agents** (Claude Code and Codex): their sessions as editor tabs, side by side, any number of them.
- **Teams**: Microsoft Teams chats and channels, each conversation in a tab.
- **Email**: the emails that need you, counted on the activity bar until you reply or clear them, each thread in a
  tab with a reply box. It signs in with Teams' Microsoft sign-in.
- **Jira & Confluence**: tickets and pages in tabs, with the space tree and your own work in the sidebar.
- **PRs**: your open pull requests in a panel tab, with their checks and reviews, and the chat that made each one.
- **Repos**: your GitHub accounts' repos in the sidebar, to browse on GitHub, check out where you keep them, and push
  as the account they belong to.

Agents (the Perch icon), Teams, Email, Jira & Confluence and Repos (the GitHub icon) each have their own icon in the
activity bar; PRs is a tab in the bottom panel. Each part but Email was a separate extension before (Perch, chirp,
jay, kestrel and Gannet); Agentic Works carries their histories under `parts/agents`, `parts/teams`, `parts/jira`,
`parts/pull-requests` and `parts/repos`. Email was made in Agentic Works, in `parts/email`.

## Install

In a terminal:

```sh
curl -fsSL https://agenticworks.cloud/install | bash
```

That is the latest release's `agentic-works-install.sh`; it is also on the
[releases page](https://github.com/agenticworks-cloud/agentic-works/releases). The design is
[docs/notes/101-agentic-works.md](docs/notes/101-agentic-works.md), the installer's
[docs/notes/102-agentic-works-installer.md](docs/notes/102-agentic-works-installer.md).

Run it without `sudo`: it asks for your password when it needs it, after listing what it adds system-wide. It:

- installs VS Code if it is missing (Homebrew on macOS, Microsoft's package repository on Linux) and puts `code` on
  the PATH;
- offers to uninstall the standalone Perch, chirp, jay, kestrel and Gannet extensions, which would clash with Agentic Works;
- installs Agentic Works (checked against its SHA-256) and its companions, Claude Code, ChatGPT and Agentic Works Audio;
- installs the GitHub CLI, for the PRs panel (you sign in to GitHub from the Get started page, not the terminal);
- sets the look (Copilot off, no Welcome page, the activity bar on top) without overwriting a setting you made,
  and trims the activity-bar icons and the Claude Code and Codex buttons on editor title bars, on a VS Code that
  has never been started;
- opens VS Code, where Agentic Works' first start opens its Get started page (again any time: Agentic Works: Get Started).

On Linux it sets Agentic Works up in a VS Code of its own: the same VS Code program, with its own settings,
extensions and recent folders under `~/.local/share/agentic-works/<name>/`, so your own VS Code is left exactly as it
is (nothing uninstalled there) and both can run at once. You start it with the `agentic-works` command
(`~/.local/bin`) or its icon in the app launcher; its windows show under that icon in the dock, apart from VS Code's,
and `code` in its own terminals opens in it. The design:
[docs/notes/107-own-vscode.md](docs/notes/107-own-vscode.md).

It prints a ✓ / – / ✗ checklist and is safe to run again; a second run changes nothing that is in place. Running
the newest installer is also how Agentic Works is updated.

| Flag | |
|---|---|
| `--dry-run` | print each command instead of running it |
| `--skip <step>` | leave a step out (repeatable): `vscode path launcher standalone extension companions claude skillpacks git github homebrew settings icons open` |
| `--yes` | answer yes to uninstalling the standalone four (needed with no terminal) |
| `--no-open` | don't open VS Code at the end |
| `--codebase-search` | turn codebase search on in Claude and Codex tabs (off otherwise; the Get started page offers it) |
| `--teams-app <clientId>:<tenant>` | sign Teams in with your company's own Microsoft app: its Application (client) ID, then the Directory (tenant) ID or domain, from your IT team (written to `teams.signIn.clientId` and `teams.signIn.tenant` only when neither is set) |
| `--name <name>` | Linux: the name of its own VS Code ("Agentic Works" otherwise): its folders, command (`acme-works` for "Acme Works") and icon |
| `--icon <file>` | Linux: the icon's picture, a PNG or an SVG (Agentic Works' own otherwise) |
| `--help` | the options |

Supported: macOS (arm64, x86_64); Ubuntu 22.04+ and Debian-based Linux; RHEL/Rocky 8 and 9; Fedora, on a desktop
where VS Code runs. Not Windows, and not a server reached over Remote-SSH. The design:
[docs/notes/102-agentic-works-installer.md](docs/notes/102-agentic-works-installer.md).

## Switching parts on and off

Open **Settings → Agentic Works** (the gear on the AI view, the **Settings** row at the end of its explorer, or
**Agentic Works: Settings** in the Command Palette). The first section holds one switch per part, all on by default:

| Part | Switch |
|---|---|
| Agents (Claude Code and Codex) | `agenticWorks.agents.enabled` |
| Email | `agenticWorks.email.enabled` |
| Jira & Confluence | `agenticWorks.jira.enabled` |
| PRs | `agenticWorks.pullRequests.enabled` |
| Repos | `agenticWorks.repos.enabled` |
| Teams | `agenticWorks.teams.enabled` |

A switch takes effect at once, with no reload. A part that is off shows no icon, panel tab or commands; its open
tabs close, and come back when you switch it on again. If an agent's turn is running, Agentic Works asks before stopping it.
Switching Teams, Email, Jira & Confluence or Repos off also deletes the copies of the item in front that agents read
(`current.teams`, `current.email`, `current.jira`, `current.confluence`, `current-pr.md` and `current-commit.md`, at
the top of `~/.cache/agentic-works/`; the parts' other copies are in its `copies/` folder), so an agent doesn't answer
from a part that is off; a window where the part is still on writes its copy again when an item comes to the front
there. Uninstalling Agentic Works removes the secret check on what tools return (its program, and its entries in
Claude Code's `~/.claude/settings.json`), Agentic Works' own skill (unless you edited it), those six copies of the
item in front and the lists of what needs you beside them (`needs-you.teams`, `needs-you.email`); the company's
skills stay. Uninstall then deletes the old folders (`~/.chirp`, `~/.jay`, `~/.cache/perch`, `~/.cache/kestrel`,
`~/.local/share/perch`) once nothing older is installed or running.
A part that fails to start is reported once and left off; the others keep working. Each part's own settings
follow in a section of their own, under the part's name: `agents.*`, `teams.*`, `email.*`, `jira.*`, `pullRequests.*`
and `repos.*`, and its commands are listed as **Agents: …**, **Teams: …**, **Email: …**, **Jira: …**,
**Pull Requests: …** and **Repos: …**.

The first section also has `agenticWorks.sideBar.keep`, off by default. VS Code hides the side bar when its edge is
dragged under the minimum width, and the window then starts without it until you press Ctrl+B. With the setting on,
a side bar dragged closed on one of Agentic Works' views comes back at once, on that view (at the minimum width: drag
it wider from there). Ctrl+B, the activity bar and View → Appearance still hide it, and the bottom panel is left as
VS Code has it. An installer that sets a company's people up may set it for them.

Email's are new; the others were `perch.*`, `chirp.*`, `jay.*`, `kestrel.*` and `gannet.*` in the standalone
extensions. On its first start each of those parts copies any value you set under the old name to the new one, at
the same level (user, workspace or folder), unless the new one is already set there; the old entries stay in your
`settings.json`, unused, for you to delete.

## First start

On its very first start Agentic Works opens the PRs tab once and then a terminal, so the bottom panel shows, and its
**Get started** page in an editor tab. Open the page again any time with **Agentic Works: Get Started** in the Command Palette. It is Agentic Works' own
page, with each step's controls in place. A step shows while its part is on. Without a company file the steps run:
Connect Claude, Agentic Development Skill Pack, Sign in to Teams, Connect Jira and Confluence, Sign in to GitHub, Check
messages for secrets, Search your code by meaning, Choose your parts. With one: Your email, Sign in to <the company's
sign-in profile>, Connect Claude, Sign in to GitHub, Agentic Development Skill Pack, Connect your tools, Sign in to
Teams, Connect Jira and Confluence, Check messages for secrets, Search your code by meaning, Choose your parts. Your
email appears only when the company file has an `email`, the sign-in only when it has a `signIn`
([note 133](docs/notes/133-two-claude-profiles-from-the-company.md)), and Connect your tools only when it lists at
least one `mcpServers` entry. The first step not yet done is open, the others closed with their tick, and a step once
done stays done. VS Code's own walkthrough is still there as a fallback, on the Welcome page.

Until every step shown has been done or dismissed with Not Now, each start opens the page again. Once they all have,
the walkthrough is finished on that machine, for good: it is recorded in `~/.config/agentic-works/get-started-finished`,
and no start opens the page by itself again, in any app or profile there. A sign-in or key that stops working later
shows on the Connections page. Delete the file and the page comes back at each start until every step shown is done
or dismissed again.

While the page is open, a step you complete shows its part in the side bar: Sign in to GitHub shows Repos, the
company's sign-in, Connect Claude and the skill pack show Perch, Teams and Jira their own. Not Now doesn't, nor does a
step done before the page opened. When the last step is done the side bar shows Repos. The page keeps the keyboard.

**Agentic Works: Connections**, also in the Command Palette, is the page to come back to when a connection has dropped.
It shows a row for each connection of the parts that are on (Claude, GitHub, your tools, Teams, Jira and Confluence,
Codex), in Get started's order. A row says how that connection is now, why when it isn't connected, what it stopped
when it is lost, and what its Sign In does, and has its sign-in controls in place. **Check all** asks every service
now, and the top line says when the page last checked. The Teams, Jira and Confluence, Pull Requests and Repos views
link to it with **All connections…** while their connection is lost; the AI Sessions view's title bar always has a
**Connections** button (the plug) that opens it at the Claude row. Its design:
[note 110](docs/notes/110-connections.md).

## For a company's installer

A company can set Agentic Works up for its people by writing one file, `~/.config/agentic-works/company.json` (the
`AGENTIC_WORKS_COMPANY_FILE` environment variable overrides the path). Agentic Works reads it at start; an invalid file is noted in
the Agentic Works output channel and ignored. Two installs that share a HOME but not a company file share one profile
list, and the one without a company file takes the company's profiles off at each start: give one of them its own list
with `PERCH_PROFILES_FILE`, the list file's path (`~/.config/agentic-works/profiles.json` by default). The company
file's fields:

The file is rejected as a whole if anything in it is invalid (the Agentic Works output channel names the offending value,
such as `mcpServers[1].connect.kind`); unknown keys are ignored, and `~` expands in key files, commands and `doneWhen`
files. Required keys are marked **required**.

- `name` (**required**): the company's name.
- `title` (optional): a non-empty string; the Get started page reads "Get started with <title>" (default Agentic Works).
- `steps` (optional): `email`, `signIn`, `gateway` and `tools`, each an optional non-empty string naming that step of
  the Get started page (defaults Your email, Sign in to <`signIn`'s name>, Connect Claude, Connect your tools). A `talk`
  is still checked the same way, so an older file keeps loading, and names nothing: the talk step is gone.
- `notes` (optional): the company's own text at the top of a step's details, such as how its people get GitHub
  access: keys `github`, `email`, `signIn`, `gateway`, `tools`, `teams`, `jira`, `secrets`, `codebase`, `parts`; each
  markdown of up to 2000 characters, rendered like Agentic Works' own (escaped, https links only). A bad one is ignored
  with a note. A `talk` note is still read, and shown nowhere.
- `email` (optional): `domain` (**required**, such as `example.com`), `env` (an upper-case environment variable
  name, not one the system uses) and `example` (the name part shown in grey before `@<domain>`, such as `first.last`;
  `your.name` without one). The Get started page then has an email step, its first: a box showing
  `<example>@<domain>` in grey, **Save** (only an address on that domain; a bare name gets `@<domain>`) and **Not Now**. The address stays in Agentic Works' own storage,
  is never logged, starts the Jira step's email, is the account of the `signIn` profile, and goes in `env` to the
  gateway's `keyCommand`, to `teams.codeCommand`, to `signIn.browserCommand` and to the `command` sign-ins of
  `mcpServers` (their environment, never their command line), so they can fill it in.
  With `gitOrgs`, a list of the company's GitHub organizations (such as `["acme-co"]`), each **Save** also has git
  (2.36 or later) commit as the address in their repos, over https or ssh: the address goes in
  `~/.config/agentic-works/company.gitconfig`, which the global git config includes for those repos (an `[includeIf
  "hasconfig:remote.*.url:…"]` for each organization and form of remote, at its end), and it becomes git's default
  too when git has no address at all. A line under the box says what git does with it. An address saved before is
  set this way once, at a start. To undo it, delete those sections and that file, and the `user.email` too if the
  line said it became git's default.
  A bad section is dropped with a note, as `jira`'s is.
- `icons` (optional): the company's own mark in place of a vendor's, keyed `claude` or `codex`: an `.svg` or `.png`
  file beside the company file (or a `~/` path), or `{ "light": …, "dark": … }` for light and dark themes. The Agents
  pages (the New Claude Tab buttons, the + menu, the footer) show its shape in the theme's text colour, and the
  editor tabs show the file itself. A Claude tab shows the mark only while it is on the gateway: on its subscription
  or API it shows Claude's own icon, as the Claude Code extension has it. Keyed `ai` (an `.svg` only), the mark takes
  the bird's place on the activity bar from VS Code's next start, or from its first when the company file is there
  before Agentic Works' installer runs. An update is given the mark as it lands, and on Linux the command that starts
  its own VS Code puts it in first, so a `.vsix` installed by hand shows it too. A window that still shows the
  other icon offers a reload. Keyed `working` (an `.svg` only, as it moves), the company's drawing of its
  mark is the icon of a tab showing that mark while its agent works, and heads the working line above the tab's
  message box. The tabs drawing it in a window draw in step: one that starts working starts them all over, its first
  letter first. A working tab showing Claude's own icon shows Claude's splash breathing in both places, made from
  Claude Code's icon; any other working tab shows a spinner.
  A bad entry is dropped with a note; the rest stay.
- `activityBar` (optional): the activity bar's icons, in order, from `explorer`, `search`, `scm`, `debug`, `testing`,
  `extensions`, `ai`, `teams`, `email`, `jira` and `repos`, such as `["repos", "ai", "teams", "jira", "extensions"]`.
  The others of those are hidden, and so are Claude Code's and Codex's; other extensions' icons are left to VS Code.
  Without it the installer shows Explorer, Search, Extensions, AI, Teams, Email and Jira, and leaves Repos to VS
  Code. The installer writes it only on a VS Code that has never started, as the rest of its icons, so write the
  company file before running the installer. A bad value gets those default icons, and the installer's Icons step
  says why. Agentic Works reads it too: a bar the person hasn't changed takes it from VS Code's next start (macOS and
  Linux, with `python3`).
- `parts` (optional): which parts are on, such as `{ "repos": false }`; keys `agents`, `email`, `jira`,
  `pullRequests`, `repos`, `teams`, each true or false. `statusBar` (optional): true shows VS Code's status bar,
  false hides it. `newTabs` (optional): `{ "claude": false }` hides the New Claude Tab buttons and menu entries, and
  `codex` Codex's. `stepsOff` (optional): Get started steps left out, from `email`, `secrets`, `skillPack`,
  `claude`, `tools` and `codebase`; a step left out isn't shown, doesn't count, and has no Connections row. Each
  goes to the matching setting at start, unless the person has changed that setting: theirs wins
  ([note 137](docs/notes/137-publishing-the-company-file.md)). A bad value is dropped with a note, as `jira`'s is.
- `version` and `published` (optional): the file's version, a whole number (0 without one), and `{ "at", "by" }`,
  when and from which Agentic Works it was published. Publish writes both.
- `gateway` (optional): `name` (**required**), `baseUrls` (**required**, a non-empty list of http(s) URLs, tried in
  order, so a VPN address can come first), `keyPage` (**required**, an http(s) URL where a person makes a key), and
  optional `requiredModel`, `env` (strings; a key without `requiredModel` is saved all the same, each of `env`'s model
  names it doesn't list set to the first chat model it has), `keyFiles` (other places the key is saved), `terminal` (true, so
  terminal `claude` is set up by default too), `openTabOnTalk` (true: on the first start a company installer asks for,
  Get started opens a Claude tab by itself, empty, beside the page, on the profile new tabs start on, once it can run:
  the `signIn` profile once signed in, the gateway's once ready; named for the talk step it once belonged to) and
  `routerPrefixes` (non-empty strings: the gateway's model names that start with one are its routers, which pick a
  model for each request, and get a menu group of their own; none by default), and `keyCommand` (a non-empty array of
  strings, the program and its arguments, its first word an absolute path or starting with `~/`: a key helper that
  prints a fresh key on stdout and nothing else, progress and errors on stderr; exit 0 with a key, 2 when the person
  didn't finish signing in, anything else a failure). With a `keyCommand`, **Get a key** runs it (no shell, stdin
  closed, at most 12 minutes) and checks and saves the key it prints; when it can't, the step says why (the helper's
  last stderr line, key-shaped words masked), with **Try again** and the manual way (the key page, the key field,
  **Check and save**).
- `jira` (optional): `site` (an https URL, the company's Atlassian site) and `email` (the person's email), each
  optional, filled in on the Connect Jira and Confluence step so only an API token is left to type. Publish never
  carries `email`: it is each person's own. A user-level
  `jira.site` setting wins over the file's site. Never a token: any other key is ignored. Unlike the rest of the
  file, a bad value here is dropped with a note in the Agentic Works output channel, and the rest of the file still loads.
- `teams` (optional): `codeCommand`, a non-empty array of strings, the program and its arguments, its first word an
  absolute path or starting with `~/`. It names a program that opens Microsoft's page for the Teams sign-in code in a
  browser the company's other sign-ins share, so Microsoft doesn't ask the person to sign in again. The Get started
  page's **Copy code & open** copies the code and runs the program (no shell, no input or output, at most 20 minutes).
  The page's URL is its last argument, and the code is in `AGENTIC_WORKS_DEVICE_CODE`, never on its command line, so
  the program can fill it in. It is stopped once the code stops waiting (signed in, cancelled or run out). Exit 0, or
  2 when the window was closed, ends quietly. If the program can't be started or fails, Microsoft's page opens in the
  browser instead. A bad value is dropped with a note, as `jira`'s is.
- `signIn` (optional; it needs `email`): a second Claude profile from the company, beside the gateway's, signed in on
  the address the email step saves, such as the company's Claude Enterprise. `name` (**required**: 1 to 200
  characters, not the company's `name`, which the gateway's profile has) names it. `browserCommand` (optional: a
  non-empty array of strings, the program and its arguments, its first word an absolute path or starting with `~/`)
  names the program its sign-in page opens in: the browser the company's other sign-ins share, so its single sign-on
  asks once. Everyone with the file gets the profile, signed out, just before the gateway's in the list. It can't be
  renamed or removed, as the gateway's can't, nor changed; on a new machine it is first, and new tabs start on it. Get
  started has its step after the email step. The program is run with no shell and no input, the address in `email.env`;
  its last two arguments are the sign-in page's address and the callback prefix (the page's `redirect_uri`, on this
  machine). It opens the page, catches its browser's request to the callback, prints that address on a line of its own
  and exits 0, and Agentic Works requests it, which ends the sign-in; exit 2 means its window was closed, or no callback
  came in time, and ends the sign-in; anything else, or no program, and the page opens in the browser as any Claude
  sign-in's does. It is stopped once the sign-in is over, and after 15 minutes at most. The profile may share its
  account with one of the person's own, whose Remove then signs nothing out. A bad `signIn` is dropped with a note, as
  `jira`'s is, and a bad `browserCommand` alone, the page then opening in the browser. Its design:
  [note 133](docs/notes/133-two-claude-profiles-from-the-company.md).
- `topic` (optional): how a tab's topic is picked, the few words that show what it is working on while it works.
  `rule` is text of 1 to 500 characters, such as `"Start with the Jira key when the message has one."`. `words` is
  the most words a topic may have, a whole number from 2 to 12 (4 by default). Both are optional, and both are added
  after Agentic Works' own question to the small model that names the topic; where they disagree, the company's wins.
  A person can give a tab its own rule by telling the tab, and Agentic Works' `agentic-works-topic` skill saves it.
  The tab's rule comes after the company's and wins over it, and so do its `words`. The AI sidebar's Rules tab lists
  the rules for the tab in front. A bad value is dropped with a note, as `jira`'s is.
- `mcpServers` (optional): a list of servers with distinct ids, each `{ id, name, about, register, connect }`.
  - `id` (**required**): letters, digits, `_` or `-`. `name` and `about` (**required**): strings.
  - `register` (**required**) is what Claude Code is given: `{ "type": "http", "url", "headers" }` or
    `{ "type": "stdio", "command", "args", "env" }`. `${token}` may appear only in a `tokenPage` server's http
    `headers` or stdio `env`, never in a URL, a command or its args.
  - `connect` (optional, default `none`) says how the server is signed in; `kind` is one of:

    | `kind` | Keys |
    | --- | --- |
    | `tokenPage` | `page`: an http(s) URL to open; the person pastes the token |
    | `command` | `command`: a non-empty array, the sign-in command run in a terminal; `doneWhen.file` (required): the file that appears once signed in |
    | `mcpTool` | `tool`: the server's own sign-in tool; `args` and `complete`: the arguments of the first and second call; `doneWhen.file`; needs a `stdio` `register` |
    | `none` | nothing to sign in |

    Any kind may also have `doneWhen` and a `check` that must pass before the row counts as connected. A `check` is
    one of three shapes: `{ "method", "url", "body" }` (a request), `{ "mcpTool", "args" }` (a tool call that needs
    the sign-in) or `{ "command": [ ... ] }` (a status command). A `command` row's check runs only once its
    `doneWhen.file` exists; before that the row says it isn't signed in yet. A `command` or `mcpTool` row may have
    `button` (1 to 40 characters), the label of its button in place of **Connect**; a bad one is ignored with a note.
  - `install` (optional): where the server's program comes from when it isn't there yet:
    `{ "github": { "repo": "owner/name", "tag": "latest", "assets": { "darwin-arm64": "<asset>", "darwin-x64": …,
    "linux-x64": …, "linux-arm64": … } }, "to": "~/.local/bin/<name>" }`. `tag` is `latest` (the default) or a
    release tag; `assets` names the release asset for each platform (a file name: no `/`, not starting with `-`);
    `to` is where it goes (`~` expands). When `to`, or a `stdio` `command` that is a path, is missing, **Connect**
    first downloads this computer's asset with `gh release download` (the person's GitHub sign-in, so a private
    repository works), puts it at `to` with mode 0755, then signs in. Not signed in to GitHub: the row says so, with
    a **Sign In to GitHub** button. A platform with no asset: the row says so.
- `skills` (optional): agent skills that come with the company's tools, each `{ "id", "source" }`. `id` is the
  skill's name (lowercase letters, digits and single hyphens, at most 64); `source` is a folder holding `SKILL.md`
  (`~` expands; a relative path is from the company file's folder). At each start Agentic Works copies each to
  `~/.claude/skills/<id>/` (Claude Code) and `~/.agents/skills/<id>/` (Codex), and records what it copied in
  `~/.config/agentic-works/skills.json`. It replaces or removes only a copy still as it left it: one the user edited, or a
  folder of that name it never wrote, is left alone, with a line in the Agentic Works output channel. A skill dropped from
  the file is removed at the next start. A source holding a link isn't used. An entry with `"default": false` is off
  until the user turns it on: the Perch sidebar's Skills tab lists the company's skills with a switch on each, so a user
  can turn any of them, on by default or not, on or off. The choices are kept in
  `~/.config/agentic-works/skill-choices.json` and applied at once.
- `hooks` (optional): the company's own Claude Code hooks, each `{ "id", "event", "matcher", "source", "timeout" }`.
  `id` is named as a skill's is, and appears once; `event` is a Claude Code hook event (`PreToolUse`, `PostToolUse`,
  `SessionStart` and the rest); `matcher` (optional) is the tool pattern Claude Code matches, such as
  `mcp__mail__respond`; `source` is a `.js` file (`~` expands; a relative path is from the company file's folder);
  `timeout` (optional) is in seconds, 1 to 600, 10 by default. Each Claude tab's process is given each hook in its
  launch settings, after its skill pack's: Claude Code runs the file with VS Code's own Node, the hook's JSON on its
  stdin, and takes what it prints as it takes any command hook's output, so a `PreToolUse` hook can rewrite a call's
  input (`updatedInput`) or refuse it (`permissionDecision: "deny"`). A missing file, or a missing Node, lets the call
  through. The terminal `claude` and Codex tabs aren't given them. Its design: [note 131](docs/notes/131-company-hooks.md).
- `skillCatalog` (optional, on one entry of `mcpServers`): `true` marks that server as the company's skill catalog, a
  server through which a task finds and fetches the company's skills as it needs them, rather than a set copied at
  each start. The Skills tab gives it one node, "<company>'s skills", with one switch, on unless the user turns it
  off. On, the server is registered for Claude Code as any connected row is; with no token yet, Connect your tools
  opens on it. Off, Agentic Works takes its own entry out of `~/.claude.json` (an entry of that name it didn't write is
  left), keeps the token, and doesn't register it again until it is turned back on. A chat sees the change from its
  next start. Codex isn't given it. What the server offers, and where a fetched skill goes, is the company's.
- `skillList` (optional, on the skill catalog, whose `register` must be `http`): `{ "url": "https://…", "open": [...] }`,
  where the catalog's whole list can be read. Agentic Works fetches it with a GET and the register's headers (the saved
  token in them), expecting a JSON array of `{ name, description, semanticVersion, category }`, and keeps the newest
  version of each name. With the catalog on, the Skills tab shows them under its node by `category`: the groups named
  in `open` first and open, the rest by name and closed. The URL may not hold `${token}`.

  Agentic Works' own skills (its `skills/` folder, today `agentic-works-items`, `agentic-works-search`
  ([note 134](docs/notes/134-search-everywhere.md)) and `agentic-works-topic`) are copied the same way at every start,
  with a company file or without one, and recorded in `~/.config/agentic-works/own-skills-2.json` (begun as a copy of
  an older version's `own-skills.json`). A copy you edited, or a folder of that name Agentic Works never wrote, is left
  alone.
  A company `skills` entry with one of those ids is dropped with a note, and the file stays valid.
- `secretFilter` (optional, on an entry of `mcpServers`): `true` puts Agentic Works' `aw-mcp-filter` in front of that
  server, so what the secret check's rules find in its answers is hidden before an agent reads it
  ([note 124](docs/notes/124-secrets-in-mcp-answers.md)). Only a server started as a command (a `stdio` `register`)
  can have it; on any other, the file is invalid. **Connect your tools** then gives Claude Code the filtered entry in
  place of the server's own: the filter's program, with the server's command and arguments after `--` and its `env`
  as it was. An entry of the server's own that Agentic Works wrote before moves to the filtered one by itself, at the
  next window start or when its row is checked, and back the same way when `secretFilter` is taken out. On Windows
  there is no filter, and Claude Code is given the server's own entry. Uninstalling Agentic Works puts the server's
  own entry back.

```json
{
  "name": "Example Co",
  "gateway": {
    "name": "Example gateway",
    "baseUrls": ["https://gateway.example.com", "https://gateway.vpn.example.com"],
    "keyPage": "https://keys.example.com",
    "requiredModel": "example-model",
    "keyFiles": ["~/.config/example/key"],
    "terminal": true,
    "routerPrefixes": ["example-router"]
  },
  "mcpServers": [
    {
      "id": "wiki",
      "name": "Wiki",
      "about": "Search the company wiki.",
      "register": { "type": "http", "url": "https://wiki.example.com/mcp", "headers": { "Authorization": "Bearer ${token}" } },
      "connect": {
        "kind": "tokenPage",
        "page": "https://wiki.example.com/tokens",
        "check": { "method": "GET", "url": "https://wiki.example.com/api/me" }
      }
    }
  ]
}
```

What Agentic Works does with it (the design and what was built: [note 101](docs/notes/101-agentic-works.md), the 0.4 and 0.5 bullets under Follow-ups):

- **Your email**, with `email`, is the Get started page's first step, and, with `signIn`, the company's sign-in comes
  next, since it signs in with that address. **Sign in to GitHub** comes just after Connect Claude, before Connect
  your tools (without a company file it comes later), since a server's `install` downloads through that sign-in.
- The page's heading reads "Get started with" and the company's `title`; its email, sign-in, Claude and tools steps are
  named by `steps.email`, `steps.signIn`, `steps.gateway` and `steps.tools`.
- **Connect Claude** offers the company's gateway only. The other ways (a Claude subscription, an Anthropic API key,
  AWS Bedrock, and Codex's ChatGPT login, OpenAI API key or Bedrock) are a tab's footer away, whenever the person
  likes. With `gateway.terminal`, `claude` in the terminal uses the same connection, and its address in `~/.claude/settings.json` follows whichever of `baseUrls` answers.
- **Connect your tools** lists each MCP server, signs it in the way `connect` says, checks it, and registers it with
  Claude Code.

One sign-in can serve two uses: point `teams.signIn.tokenFile` or `jira.signIn.tokenFile` at the file the matching
server's sign-in writes, and the Teams or Jira step ticks by itself after Connect your tools.

**Publish** makes the company file from a person's own setup
([note 137](docs/notes/137-publishing-the-company-file.md)). From its first start, each install keeps track of
what the person changes among the parts, the status bar, the activity bar, the Get started steps left out and the
New Claude and Codex Tab buttons (`~/.config/agentic-works/own-choices.json`). The status bar counts as off by
default, as the installer leaves it, so turning it on is a change. With a company file, the activity bar that goes
in is the person's recorded change to it, not the bar as it shows now.
**Agentic Works: Publish Company File** (in the Command Palette, and linked from the `agenticWorks.companySource`
setting) shows what will go in, lets the person untick any of their changes, and writes one file, such as
`acme.agenticworks`: a zip of the company file in use, the files it names beside it (icons, skills, hooks), and those
changes, with the next `version`. A key or token in any file it carries, or a file it names that isn't there, stops
it. A `~/` or absolute path, or one outside the company file's folder, is not carried: it must be on each laptop
already. `jira.email` is left out: it is each person's own. A file's exec bit goes with it, so a skill's script
still runs.

Put that file on each laptop, or at a location every install reads, with two machine settings put in place as the
company file is (an installer, Intune):

- `agenticWorks.companySource`: the path of the `.agenticworks` file (local or on a share), or an `https://` address,
  such as `https://tools.example.com/acme.agenticworks`. At each start Agentic Works fetches it (at most 10 s, with
  the last ETag), and takes it when its `version` is newer, unpacked into `~/.config/agentic-works/company/`, which
  comes before `company.json`. When the location can't be reached, answers with a web page, or holds a broken file,
  the last copy taken stays in use; with none, individual mode. A bare `company.json` stays where it is today. With
  the setting cleared, the next start removes that copy, and `company.json` is read again.
- `agenticWorks.companyVersion`: the version the company asks for, `3` for exactly 3 or `>=3` for 3 or later. An
  install below it keeps working, and its Connections page says it is behind.

The Connections page's Company file row says which version is in use, and why a location was passed over. Whatever
the company file says, a change the person made stays theirs. A company can't roll back: an install takes only a
newer version. To go back, republish the old setup as the next version.

A company installer runs Agentic Works' installer (`agentic-works-install.sh`) with `--no-open` and **never** `--yes`, which would
answer the standalone-four uninstall for the user. It refuses a machine it wasn't meant for rather than migrating it.

## Build and install

```sh
make deps       # npm ci for Agentic Works and every part
make test       # Agentic Works' tests, then each part's, then a check that package.json matches the parts
make install    # symlink this checkout into your VS Code extension folders; then reload the window
make package    # build agentic-works-<version>.vsix
```

`make test-live` adds the Agents part's live tests, one tiny turn through each agent with your real logins.

## Adding a part

A part is a folder under `parts/` with a `part.json` beside its own `package.json`:

```json
{ "id": "demo", "title": "Demo", "entry": "src/extension.js", "needs": [] }
```

Run `make manifest`: the root `package.json` is generated from the parts (never edit it by hand), and the new
part gets its switch and its views with no other file edited. Then `make test`.

## Companion extensions

Installing Agentic Works also installs, through its extension pack:

- **Claude Code** and **ChatGPT**: the Agents part runs the `claude` and `codex` programs they ship.
- **Agentic Works Audio** (`agenticworks.agentic-works-audio`): dictation's recording companion, which runs on your
  own machine even when VS Code is attached to a remote one. It replaces Perch Audio, and removes it when it finds
  it.

## Issues

Agentic Works takes issues, not pull requests: its changes come from its maintainer. To report a problem or ask for
something, [open an issue](https://github.com/agenticworks-cloud/agentic-works/issues). A vulnerability is reported
privately: see [SECURITY.md](SECURITY.md), which also says how to check a release and everything Agentic Works
connects to.

## Licence

MIT. See [LICENSE](LICENSE).

## Design

[docs/notes/101-agentic-works.md](docs/notes/101-agentic-works.md): what Agentic Works is, how it was built, and what was verified.

[docs/notes/110-connections.md](docs/notes/110-connections.md): when a connection is lost, and the Connections page.

[docs/notes/111-open-chat.md](docs/notes/111-open-chat.md): Open chat, one Claude chat per Teams chat, ticket, page, PR and commit, found again with one click.

[docs/notes/112-secret-check-tool-output.md](docs/notes/112-secret-check-tool-output.md): the secret check on what tools return: an ask before a secret store is read, and keys kept from the agent.

[docs/notes/113-agent-instructions.md](docs/notes/113-agent-instructions.md): where the instructions Claude and Codex read come from, and which of them Agentic Works, a company or the user should ship. Its first recommendation, a skill of Agentic Works' own for the item in front, was built on works2, then merged and released in 1.1.33.

[docs/notes/117-email.md](docs/notes/117-email.md): the Email part, which counts the emails that need you on the
activity bar and opens each thread in a tab to read, ask about and answer; built on works5, merged locally into main in
`872a1bf` and included in 1.1.38.

[docs/notes/118-security-review.md](docs/notes/118-security-review.md): the security review of pull requests: a model reads every PR into main for credentials and for the private rules' words, and a PR merges by itself only when it and the secret scan both pass. Built on works6, merged into main, and set up on 2026-12-10.

[docs/notes/119-going-public.md](docs/notes/119-going-public.md): going public: this repo stays private, where work is
pushed and reviewed, and a public repo gets each merge into main the review passed, one commit with its PR's title,
from a workflow whose GitHub App is the only thing allowed to write there. Built, set up on 2026-12-10, and first
published on 2026-12-11.

[docs/notes/121-teams-needs-you.md](docs/notes/121-teams-needs-you.md): Teams' Needs you: a section at the top of the
Teams sidebar for the chats and channels waiting on you, which the Teams icon's badge counts, kept in a folder every
window shares, with a mentions-only switch in the view's menu. Built on works7 and included in 1.1.39.

[docs/notes/122-jira-needs-you.md](docs/notes/122-jira-needs-you.md): Jira and Confluence's Needs you: a section above
the Jira part's Jira | Confluence switch for the mentions of you anywhere on the site, the tickets newly assigned to
you, and others' comments on your tickets and pages, which the Jira icon's badge counts, kept in a folder every window
shares. Built on works7 and included in 1.1.41.

[docs/notes/123-secrets-in-copies.md](docs/notes/123-secrets-in-copies.md): Secrets in the copies: what the secret
check's rules find is hidden in the copies agents read and in what the sidebars keep, a copy is deleted with the last
tab showing its item, and an agent uses a hidden value by its handle, fetched with `aw-secret` in its own command once
you allow that command. Built on works4, merged locally into main in `49d0731e` and included in 1.1.42; what a window
holds in memory, bounded for a window left open, on held-values-bounded, merged locally into main in `816f720b` and
included in 1.1.46.

[docs/notes/124-secrets-in-mcp-answers.md](docs/notes/124-secrets-in-mcp-answers.md): Secrets in an MCP server's
answers: `aw-mcp-filter`, a small MCP server of Agentic Works' that stands in front of a server under its name, hides
what the secret check's rules find in each answer before the agent's client reads it, whatever the check's switch says,
and an agent uses a hidden value by its handle, as in the copies. A flag in the company file puts the filter in front of
a server. Built on works4, merged locally into main in `88c1c754` and included in 1.1.44.

[docs/notes/126-one-way-to-hide-mcp-answers.md](docs/notes/126-one-way-to-hide-mcp-answers.md): One way to hide an
MCP answer: with the secret check on, an MCP tool's output is hidden as `aw-mcp-filter` hides an answer, ids kept and
each value held by a window with a handle, and the turn goes on, so an answer the filter hid comes out of the check
unchanged and the check's proof that a filter is in front is taken out. Built on works4, merged locally into main in
`5cf65adc` and included in 1.1.45.

[docs/notes/127-key-from-a-chat-step-by-step.md](docs/notes/127-key-from-a-chat-step-by-step.md): Using a key sent in
a chat, step by step: what happens when an agent is asked to use a colleague's AWS keys from a Teams chat and configure
a cluster, from the chat it reads, through the keys hidden with handles in the copy or the MCP answer, to `aw-secret`'s
ask and what is looked for after; in a tab, a terminal, with the check off, in Codex, and on Windows. Two UML sequence
diagrams draw the whole path, a warm-up and one at a glance, and nine numbered ones its flows, each step said after its
diagram. Written on works4, merged locally into main in `ff7c4b6e` and included in 1.1.46; the two diagrams of the
whole path on flows-at-a-glance, merged locally into main in `fc5018be` and included in 1.1.46.

[docs/notes/129-needs-you-ready-ahead.md](docs/notes/129-needs-you-ready-ahead.md): Needs you, ready ahead: for each
chat, channel and email thread in Needs you, a run on Haiku with no tools reads the newest part, its secrets hidden, and
writes one or two very short lines, anything that waits on him first. They show as the row's tooltip, Ask opens a chat
already ending with them and sends them with his next message, and the copies and a list per part carry them. Built on
works3, merged locally into main in `c43e7a24` and included in 1.1.47.

[docs/notes/130-links-to-jira-open-in-jira.md](docs/notes/130-links-to-jira-open-in-jira.md): A link to Jira opens in
the Jira part, wherever it's clicked: in a Claude or Codex answer, a Teams chat, an email, a Jira ticket or Confluence
page, a pull request or a commit, a plain click on a link to a ticket or a Confluence page of the Jira part's site opens
it in the Jira part, and the browser gets it only when the Jira part can't. Ticket keys of the projects it knows,
written as plain text, are links too, and so are Jira's smart links in the Jira part's own tabs. Built on links-to-jira,
merged locally into main in `94d6b754` and included in 1.1.46.

[docs/notes/131-folders-under-one-name.md](docs/notes/131-folders-under-one-name.md): The parts' folders, under Agentic
Works' name: every folder and file Agentic Works writes as it runs is named for it, not for the extensions it grew out
of. The parts' copies go to `~/.cache/agentic-works` and what must last to `~/.local/share/agentic-works`; the six
files that say what is in front sit together at the top of the first. The new version carries over, once, what it
can't fetch again; an older Agentic Works beside it, in another VS Code or a window not yet reloaded, keeps working
with the old folders, which go once none is installed or running. Built on folders-under-one-name, merged locally into
main in `6de2a253` and included in 1.1.47.

[docs/notes/134-search-everywhere.md](docs/notes/134-search-everywhere.md): A name asked about, looked up everywhere you
can see: a Claude tab asked about a name it can't place, a project, system, team or code name, looks it up on its own,
with the person's own access, in their mail, Teams chats, files, Jira and Confluence (in the repository first, when
the tab works in one), trying the ways people write the name, and answers in two to four sentences, then its sources
and the places it couldn't search. Agentic Works' own skill `agentic-works-search` does it with the tools the tab
already has; nothing is indexed or kept on the laptop. Measured with ten real names, it found nine, against two
without it, in about a minute a name. Built on search-everywhere, merged locally into main in `2d51f9da` and included
in 1.1.50.

[docs/notes/136-checking-a-release.md](docs/notes/136-checking-a-release.md): Checking a release, and what leaves the
machine: `node scripts/verify-release.js` checks that a release's .vsix holds only the public source at its tag, the
npm packages its lockfile pins and vsce's own files, and that its installer is the tag's and installs that .vsix.
[SECURITY.md](SECURITY.md) says how to report a vulnerability, how changes are checked, and every host Agentic Works
connects to, a list a test keeps in step with the code. Built on security-md, merged locally into main in `56a0d378`
and included in 1.1.50.
