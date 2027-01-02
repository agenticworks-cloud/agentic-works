# Security

Agentic Works runs in VS Code with your accounts: Microsoft 365, Jira and Confluence, GitHub, and the Claude and
ChatGPT agents. This page says how to report a vulnerability, how its changes are checked, how to check that a release
is this repo's source, everything it connects to, and what can connect to it.

## Reporting a vulnerability

Report it privately, on this repo's Security tab:
[Report a vulnerability](https://github.com/agenticworks-cloud/agentic-works/security/advisories/new). Please don't
put its details in an issue; if that button isn't there, open an issue that asks for a private way to report, with no
details in it.

Only the latest release is supported: a fix comes in a new release, which the installer at
<https://agenticworks.cloud/install> installs.

## How changes are checked

- Agentic Works has one maintainer, and AI agents write most of its code, at his direction. No second person reviews
  its changes.
- The work happens in a private repo, whose main takes changes only through pull requests. Each one is:
  - scanned for credentials by TruffleHog, which must pass before it can merge;
  - read by a model for credentials and for words that must stay private;
  - checked with `npm audit`, which flags a high or critical advisory it adds, but doesn't stop it merging.

  It merges by itself once TruffleHog and the model's review pass, and the maintainer can merge one by hand.
- This repo gets each merge as one commit, made by a GitHub App, the only thing allowed to write here; a merge goes out
  once the model's review has passed it, or once the maintainer has read it and let it out. So you'll find no pull
  requests or reviews here: they happen before a change arrives. The workflows are in
  [.github/workflows](.github/workflows), and notes [911](docs/notes/911-repo.security-review.md) and
  [910](docs/notes/910-repo.going-public.md) say how they work and why.
- The tests run on the maintainer's machine, not in CI.
- A release is built on the maintainer's machine. The build refuses a .vsix that holds a file which is neither this
  repo's nor an npm package's, and a release is published only once this repo's main has the same files. Before it goes
  out, VirusTotal scans its .vsix (*Checking a release*, below); when something there flags it, or there is no answer,
  the maintainer decides. A release's files can't be changed once it is out, and GitHub attests each one.

## Checking a release

A release is built on one machine, so anyone can check that it is this repo's source:

```sh
git clone https://github.com/agenticworks-cloud/agentic-works
cd agentic-works
node scripts/verify-release.js           # the latest release
node scripts/verify-release.js 1.1.49    # or a version
```

It downloads the release's .vsix and installer from GitHub, and checks that:

1. the release can't be changed, and each file is the one it recorded (its SHA-256);
2. GitHub's attestation for each file holds;
3. the installer installs this .vsix: the SHA-256 stamped in it is the .vsix's;
4. every file in the .vsix is the tag's, byte for byte; or a file of the npm packages the tag's lockfile pins, as
   `npm ci --ignore-scripts` puts them; or one of the four files vsce makes (the manifest, its content types, and the
   README and licence copied in);
5. the installer is the one the tag's `installer/build-release.sh` makes from this .vsix;
6. the installer at <https://agenticworks.cloud/install> is this one, when it is this version's.

It ends with `Agentic Works 1.1.49 is the public source at v1.1.49, with its locked npm packages.`, or names each file
that differs. It needs git, Node.js 18 or later with npm, unzip and sh; on Windows, run it in WSL. The attestations need
a GitHub CLI recent enough to have `gh release verify-asset`, signed in; without one, that check is skipped and the
others run. It works in a scratch folder and installs nothing: no package's scripts run, and of the tag only
`installer/build-release.sh` runs. It uses Node.js's standard library alone, and is short enough to read before you run
it. `--keep` keeps its folder, with the tag and its packages in `source/` and the unpacked .vsix in `vsix/`, to scan
with your own tools.

What it shows: what you install is what you can read here at the release's tag, with the npm packages its lockfile
pins. What it doesn't: that this source is safe, which is for reading it and for the list below; and the extensions
installed from the Marketplace beside it (Claude Code, ChatGPT and Agentic Works Audio).

**Scanned for malware, by others:** the notes of each release after 1.1.62, and <https://agenticworks.cloud>, link to
its .vsix's page on VirusTotal, where dozens of antivirus scanners, and AI models that read the code, say what they
found. A page there is found by the file's SHA-256, so its address ends in the one stamped in the installer
(`AGENTIC_WORKS_SHA256`). A clean page shows that nothing was found, not that nothing is there; an address that leads
to no page, that the release went out unscanned. How it is made part of a release is in
[note 921](docs/notes/921-release.scans-by-others.md#the-scan-of-each-release).

## What leaves the machine

Agentic Works sends no telemetry: it has no analytics, usage counts or crash reports, and nothing goes to its
maintainer. What leaves your machine is what each part does for you, with your own accounts, as listed here. A part you
switch off (`agenticWorks.<part>.enabled`) stops. In a remote window the parts run on the remote machine, and their
traffic leaves from there; Agentic Works Audio runs on yours.

With no click, once you've signed in where a part needs it: Teams, Email, Jira and Confluence keep up to date; Pull
Requests does whenever gh is signed in to GitHub; the usage meter reads your Claude plan's usage; Claude Code names
tabs' topics, writes Needs you's lines, and looks for the time in your to-dos and for what an answer leaves you to do
later; and Get started, which opens by itself on a first start, checks your company's tools and gh's sign-in. The tables
and the list under them say when each happens.

### What its own code connects to

| Host | What goes there | When | To stop it |
| --- | --- | --- | --- |
| `graph.microsoft.com` | Teams and Email, with your Microsoft sign-in: your chats, channels, mentions, calendar, mail and people's photos are read, and what you write is sent. For the dot on a photo, the status of the people in your chats of two is read, or, where your sign-in doesn't allow that, when their calendars say they are busy or out. The Calendar tab's New meeting reads your company's rooms and when they and the people you add are free, and sends the meeting. Its Time off, where your company has one, adds an "Out of office" entry to your own calendar when you leave that box ticked, and deletes it when you cancel. | Once you've signed in: Teams every 5 seconds to 30 minutes, the conversation in front most often; Email every 2 minutes. | Switch Teams or Email off, or sign out. For people's status alone, turn `teams.status.show` off. |
| `login.microsoftonline.com` | Microsoft's sign-in, for Agentic Works' Teams app, and its token's refresh. | When you sign in, and when the token runs out. | The same. |
| SharePoint and OneDrive, at the addresses Microsoft gives | Requests for attachments' previews, without your token. | When a conversation shows an attachment. | Switch Teams off. |
| Your Jira site and its Confluence | With your email and API token: searches, tickets, comments, pages, the pictures in them and mentions are read, and your comments, edits and transitions sent. | Once you've signed in: every 30 seconds to 15 minutes. | Switch Jira & Confluence off, or sign out. |
| `api.atlassian.com` | The same, when your token file holds an OAuth token. | The same. | The same. |
| The host Jira and Confluence keep their files on, at the addresses Atlassian gives | Requests for the pictures in a ticket's or a page's texts, without your sign-in. | When one comes into view. | Switch Jira & Confluence off, or sign out. |
| The hosts of Jira's pictures of people | Requests for those pictures, without credentials. | When the Jira sidebar shows people. | Switch Jira & Confluence off. |
| `api.github.com` | With gh's sign-in or VS Code's: Pull Requests reads your pull requests, their checks, descriptions and reviewers, and merges the ones you merge. It finds people and teams by what you type when you look for a reviewer, asks the ones you click, and takes a request back when you do. Repos reads your repositories, files, branches and commits. | Pull Requests: every 10 to 60 seconds whenever gh is signed in to github.com, with no sign-in in Agentic Works, and as you look for a reviewer. Repos: when its view or a repo's tab shows; while it does, what the tab shows is read again each minute, and how far the copies it lists are behind GitHub every 10. | Switch Pull Requests or Repos off. |
| `github.com`, `*.githubusercontent.com` | Requests for the pictures in a pull request's description. | When you open a pull request in a repo tab. | Switch Repos off. |
| `api.anthropic.com` | The usage meter asks for your Claude plan's usage, with Claude Code's sign-in. A key you enter for Claude is checked. | The meter: at start, then every 5 minutes (`agents.meter.pollMinutes`). A key: when you enter it. | Nothing is asked without a Claude plan's sign-in. `agents.meter.mode: cost` stops the window's own meter; a tab signed in to a Claude plan still reads its usage. |
| `api.openai.com` | A key you enter for Codex is checked. | When you enter it. | |
| Your company's LLM gateway | A gateway tab's Claude Code traffic (your prompts, the files it reads, tools' output), through a relay on 127.0.0.1; its key is checked and its models listed. | While a gateway tab works; the checks at start and when its settings change. | None without a gateway. |
| `raw.githubusercontent.com` | A request for LiteLLM's public list of model prices, without credentials. | When a gateway tab starts, at most once a week. | None without a gateway. |
| `bootstrap.pypa.io` | A request for pip's installer, `get-pip.py`. | When you turn on codebase search or voice, if Python can't set up pip itself. | |
| The hosts an email's pictures are on | Requests for those pictures, without cookies or a referrer; addresses on your own network are refused. The sender can tell you opened the email. | When you click Show pictures on that email. | |
| Your company's tool servers, from its company file | Checks of the tools it names, with their saved tokens. A server you connect is added to Claude Code for your user, so every Claude Code session can reach it. | When Tools, Get started or Connections check them. | None without a company file; disconnect in Tools. |

### Programs it starts

These make their own connections, and their own documentation says what they send.

- **Claude Code** (`claude`, from Anthropic's Claude Code extension) and **Codex** (`codex`, from OpenAI's ChatGPT
  extension) take your conversations to their backend: Anthropic or OpenAI, your company's gateway, or Amazon Bedrock.
  Claude Code also runs with no click, on the backend of the tab, or of the last Claude profile used:
  - to name a tab's topic, after a message of six words or more, or a shorter reply once the agent has answered: the
    message's first 1,500 characters and a clip of the agent's last answer (`agents.topic.enabled`);
  - to write Needs you's lines and sort its rows: the Teams chats and emails other people sent you, and in Teams your
    own last message before them, with their secrets hidden, and the rules in words it goes by, yours and your
    company's, a limited number of runs a day (`agents.needsYouTldr.enabled`, `agents.needsYouFilter.enabled`);
  - to find the time that a to-do in the side bar names, once it is added or changed: its words, their secrets hidden,
    and the date and time, at most 200 runs a day (`agents.todoAlerts.enabled`);
  - to find what an answer leaves you to do later, as a turn ends with one that has words of a time to come: the
    answer's last 3,000 characters without its blocks of code, the last ten such to-dos that you took or turned down in
    that tab, their secrets hidden, and the date and time, at most 100 runs a day (`agents.todoOffers.enabled`);
  - to tell whether a skill that a repo has for Cursor works in Claude Code too, once for each version of it: up to
    40,000 characters of its Markdown files, with their secrets hidden, at most 100 runs a day (a repo's switch in the
    Skills tab, or its Read in Permissions, stops it);
  - to read its list of models: the main one when the Agents view or a tab first loads in a window, and one more for
    each profile on an API key, on Bedrock or on a sign-in in a folder of its own that an open tab is on, or whose
    models you look at; that one again when what the profile runs with changes (its key, its region, the models named
    for it, say), or when it couldn't be had.

  Codex does this for its own tabs, on the tab's account: their topics, and what their answers leave you to do. On a
  computer with no Claude it writes Needs you's lines and reads your to-dos as well.

  On a tab signed in to a Claude plan, Claude Code also sends Anthropic its own side traffic (feature flags, telemetry,
  error reports, update checks), as it does by default, even if your `~/.claude/settings.json` switches it off, as a
  company gateway's setup does. Where that file has an `apiKeyHelper`, Claude Code does so too on a tab with an
  Anthropic API key, and as it reads its main list of models, also in a window with gateway tabs alone. To stop it, set
  `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` in the environment VS Code starts with. Their tools (fetching web pages,
  searching, the shell, your MCP servers) reach whatever hosts the model picks and your permissions allow: Agentic Works
  adds none, and limits none.
- **gh** signs you in to GitHub and checks its sign-in (`gh auth status`, when Get started, Connections or the GitHub
  parts look), and downloads a company tool's program from its GitHub release when you connect it. **Make Default** and
  **Remove**, on the Connections page, change only which accounts it holds on this machine, and which it uses; a gh from
  2.106 on has GitHub revoke a removed account's token, too.
- **git** clones, fetches and pulls for Repos, from `github.com` or a copy's own remote, and gets Git LFS's files from
  where the repository keeps them.
- **Python and pip**, when you turn on codebase search or voice: packages from PyPI, or your pip's own index, and the
  models those packages download (from Hugging Face, by their documentation).
- **VS Code** installs Claude Code, ChatGPT and Agentic Works Audio from its extension gallery with Agentic Works; and
  Agentic Works Audio 20 seconds after a start, where only the old Perch Audio answers.
- **Your company's programs**, from its company file: MCP servers, sign-in and key commands, hooks. A gateway's budget
  command runs every 5 minutes while a gateway tab is in view. The one for days off runs every 30 minutes at most while
  the Calendar tab is in view, and files or cancels a request only once you've said yes to what it says it will do. With
  `agenticWorks.keepSignIns` on, the one that renews a tool's sign-in runs about every 50 minutes while a window is
  open, with the Jira part off too, and gets the sign-in on its input; the switch, or deleting the tool's sign-in file,
  stops it. Where the company file names the first version of a tool that can work so (`keep.from`), the tool's server
  is started to ask its version: once, and again after its program has changed, or 10 minutes after a start that failed.
- **Skill packs** for Claude Code and Codex, installed when you ask, from three repositories on `github.com`.
- **The pull request hook** (`parts/pull-requests/hooks`), only if you install it by hand: it writes your machine's
  name, the Claude session's id, its folder, its transcript's path and the time into each pull request Claude opens,
  hidden in the description. In a public repository, where anybody can read it, it writes the session's id and the time
  alone. It writes through gh, as the account that opened the pull request: the one gh is on, or another one signed in
  to it.

### The installer

`curl -fsSL https://agenticworks.cloud/install | bash` downloads:

| Host | What | When |
| --- | --- | --- |
| `agenticworks.cloud` | The installer itself. | When you run that command. |
| `github.com` | Agentic Works' .vsix, from its release, checked against the SHA-256 stamped in the installer; and the skill packs for Claude Code and Codex. | Every install. |
| `api.github.com` | Who gh is signed in as. | When gh is installed. |
| `claude.ai` | Claude Code's installer, which it then runs. | When Claude Code is missing. |
| `raw.githubusercontent.com` | Homebrew's installer, which it then runs. | On a Mac without Homebrew. |
| `packages.microsoft.com` | VS Code's signing key and package repository. | On Linux without VS Code. |
| `cli.github.com` | The GitHub CLI's signing key and package repository. | On Linux without gh. |
| Your system's package mirrors, Homebrew and Apple | VS Code, git, gh and the tools they need. | For what is missing. |
| VS Code's extension gallery | Claude Code, ChatGPT and Agentic Works Audio. | Every install. |

### Links it opens in your browser

Your browser goes somewhere only when you click a link, or when you sign in: GitHub's device page (`github.com`),
Microsoft's (`microsoft.com`), Claude's (`claude.ai`, `claude.com`, `anthropic.com`) and Codex's (`auth.openai.com`).
The links are those in chats, emails, tickets, pages, pull requests and agents' answers; the page for a Jira API token
(`id.atlassian.com`); Claude's and ChatGPT's usage pages (`claude.ai`, `chatgpt.com`) and consoles
(`console.anthropic.com`, `platform.openai.com`); the GitHub CLI's page (`cli.github.com`); Outlook's form
for a new meeting (`outlook.office.com`), its time in the link; and your company's pages.

### Named in the code, never connected to

| Name | Why it is there |
| --- | --- |
| `www.w3.org` | The XML namespaces of SVG and HTML. |
| `schema.skype.com` | A name in Teams' message HTML, matched as text. |
| `safelinks.protection.outlook.com` | Outlook's Safe Links are recognised, to open the link they wrap. |
| `kubernetes.io` | Part of a file path the secret check recognises. |
| `prosemirror.net` | A link in an error message of the bundled ProseMirror editor. |
| `github.com.helper` | Part of git's setting `credential.https://github.com.helper`, not a host. |
| `ssh.github.com` | GitHub's own host for ssh over port 443: a copy whose address has it is recognised as GitHub's. |
| `code.visualstudio.com` | Printed by the installer, as where to get VS Code. |
| `example.atlassian.net`, `your-site.atlassian.net`, `yourcompany.atlassian.net`, `contoso.onmicrosoft.com` | Examples and placeholders. |

The bundled Claude Agent SDK names more of Anthropic's hosts among its constants; Agentic Works uses it only to start
`claude`. `test/securityHosts.test.js` keeps this list and the code in step: it fails when a shipped file names a host
that isn't here, or when a host in the first and last tables is no longer in the code.

## What can connect to it

Agentic Works opens nothing to the network. It listens on your machine alone:

- on sockets that only you can open; on Windows the Repos part's is a named pipe;
- on 127.0.0.1, which every user of the machine can reach: a gateway tab's relay, which adds no key to what it passes
  on, and, while a Codex program is checked, two stand-ins: one for OpenAI's service, and one for a proxy, which closes
  every connection.

While a sign-in runs, the program that does it, such as `codex login` or `claude auth login`, opens a port of its own on
the machine, for the browser to come back to.

Your VS Code windows show and drive each other's chats through a socket that only you can open
([note 225](docs/notes/225-tab.other-windows.md#who)). Each window has one in `~/.local/share/agentic-works/windows`,
while `agents.otherWindows.enabled` is on, as it is by default. Who can connect to it:

- **No other user of the machine.** The folder and the socket are closed to them. A window that finds the folder open to
  others takes no part.
- **Any program that runs as you,** and so one that an agent runs: a window can't tell your programs apart. Such a
  program could read a chat, send a message in it, or press Allow on a prompt or on the ask below. It can already change
  `~/.claude/settings.json` and your shell's files, so it gains no power that it lacked, but this way is shorter.
- **Not a command in an agent's sandbox.** That was tried on Linux: Claude Code's sandbox refuses it, and so does
  Codex's, read-only and workspace-write. With `network_access` on for Codex's sandbox, or with no sandbox, a command
  can connect. macOS is untried.

A chat that shows in more than one window says in which of them a prompt was answered, by the name that window gave
itself. With the setting off, a window has no such socket and connects to no other's.

**A value hidden from the agents** ([note 721](docs/notes/721-secrets.copies.md)) goes to an agent's command only after
an Allow. The window that holds the value asks for it, and so does each window that shows a chat of its, or has one that
it shows; the first answer counts. The other windows are sent the words of the ask: for each value the rule that found
it, who sent it, when and in which item, and the whole command. The value itself isn't sent to them. No log has any of
it. Where another window answered first, the dialog of the one that holds the value stays until you close it, and then a
message says which window that was, and what it answered.
