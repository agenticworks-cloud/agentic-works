# 920 — Checking a release, and what leaves the machine

Back to [900](900-publishing.md).

Written 2026-12-19 on security-md, from local main at `65359e6b`. Merged locally into main in `56a0d378` and included
in 1.1.50. Sean asked: "agentic-works is delivered as an opensource vsce. is there a tool or scanner that can help
people to determin the state of the project? like no malice code inside as the code is for enterprise and people would
be concerned of some code sending out some secrets somewhere?" Four things were suggested: a list of every host Agentic
Works connects to, kept true by a test; a script anyone can run to check that a release is the public repo's source; a
SECURITY.md that says how to report a vulnerability and, as it is, how changes are checked; and, later, a build GitHub
makes and attests from the source. He said "do your suggestions first" *(Sean)*. The first three are built here:
[SECURITY.md](../../SECURITY.md), `scripts/verify-release.js` and `test/securityHosts.test.js`, with
`test/verifyRelease.test.js`; the fourth is in *What's left*.

What Sean said is marked *(Sean)*; what I decided is marked *(my call)*, for him to check.

## What it is for

Someone deciding whether Agentic Works may go into their company's VS Code asks three things: is what I install what
I can read; what does it send where; and who checks its changes. The source is public, but the .vsix is built on the
maintainer's machine, and nothing showed that the two match. No page listed everything the extension connects to. And
the public repo's history, a copy made by a GitHub App, shows no reviews. Each piece answers one question:

- **Is it the source:** `node scripts/verify-release.js [<version>]`, from a clone.
- **What it sends where:** SECURITY.md's *What leaves the machine*, which `test/securityHosts.test.js` holds to the
  code both ways.
- **Who checks:** SECURITY.md's *How changes are checked*, from notes [911](911-repo.security-review.md) and
  [910](910-repo.going-public.md), as they are.

## Goals, and what it is not

- **Goals.** Anyone can check any release with one command; only GitHub's attestations need an account. Every host is
  listed with what goes there, when, and what stops it. The list can't go stale without a test failing. How changes
  are checked is said as it is, gaps included.
- **Not a proof that the source is safe.** That is for reading it, and scanning it: `--keep` leaves the tag, its
  packages and the unpacked .vsix for other tools.
- **Not a reproducible build.** The .vsix's zip isn't made again bit for bit; its files are compared one by one
  *(my call: a zip records times, and vsce's build was never made reproducible)*.
- **Not a second reviewer, and not a score.** Tools that score a project count reviews on its pull requests, and the
  public repo has none.

## The release check

`scripts/verify-release.js` downloads the release's .vsix and installer from GitHub and checks, in order:

1. **The release:** it is immutable, and each file's SHA-256 is the digest the release recorded. A release that can be
   changed is a FAIL *(my call: all twelve public releases, 1.1.38 to 1.1.49, are immutable)*.
2. **GitHub's attestations,** with `gh release verify-asset <tag> <file> -R agenticworks-cloud/agentic-works`, for
   both files. A gh without the command is skipped, not failed: gh 2.45 answers `verify-asset --help` with the help
   of `gh release` and exit 0, so the help must show the command's own usage line. A gh that isn't signed in is
   skipped too. The other checks need no account *(my call)*.
3. **The installer installs this .vsix:** the `AGENTIC_WORKS_SHA256` stamped in it is the .vsix's.
4. **The .vsix against the tag.** The tag is cloned, and `npm ci --ignore-scripts --no-audit --no-fund` puts in the
   packages its lockfile pins, which npm checks against the lockfile's integrity hashes; no package's script runs.
   Then each file in the .vsix must be one of:
   - the tag's, at the same path, byte for byte;
   - a node_modules file, the same as the one `npm ci` put at that path;
   - one of vsce's four: the manifest, whose identity must be the package's name, publisher and this version;
     `[Content_Types].xml`; `readme.md` and `changelog.md`, which must be the README and CHANGELOG once vsce's links
     to `github.com/<repo>/blob/HEAD/` and `raw/HEAD/` are taken back out; and `LICENSE.txt`, the LICENSE.

   Anything else is named, with why *(my call: vsce's files are matched by what vsce does to them, so no other file
   outside the tag passes)*. The agents' platform packages are left out of the .vsix by `.vscodeignore`, so a check
   run on macOS or Windows, where `npm ci` installs other platforms' packages, compares the same files: none of the
   lockfile's fourteen platform packages is in 1.1.49's .vsix.
5. **The installer is the tag's:** the tag's own `installer/build-release.sh`, run on this .vsix, makes the same
   bytes. It is the only code of the tag that runs.
6. **The site's installer** at `https://agenticworks.cloud/install` is this one, when it is this version's; for another
   version it says which, and skips *(my call)*.

Before anything is unpacked, the zip's central directory is read: a link, a path out of its folder (absolute, a drive,
or `..`), or a name twice, in any case, is a FAIL, and the .vsix isn't unpacked *(my call)*. A release built to attack
the person checking it gets no further than that. Info-ZIP's unzip already strips `../` and makes links last; the check
doesn't depend on which unzip is installed. Two entries of one name were the way past: which one is kept depends on
the program that unpacks them, and on whether the disk tells case apart, so the check could compare one file while VS
Code installs the other.

It exits 0 when every check passed or was skipped, 1 when something differs, and 2 when it couldn't check: no such
release or tag, no network, a program missing, `npm ci` failing (with npm's own error line, not its last). Its
scratch folder is removed unless `--keep`.

It is one file using Node.js's standard library alone, and requires none of the repo's code, so that a person can read
it in one sitting before running it *(my call)*. That keeps it apart from `scripts/vsix-check.js`, which runs at
build time for another purpose: it keeps files that aren't public out of a release, accepting a copy of any blob in
HEAD at any path, and doesn't look inside node_modules. The two share only the idea of vsce's own files. Four
environment variables, `AGENTIC_WORKS_VERIFY_API`, `_GIT`, `_SITE` and `_GH`, stand in for GitHub's API, the public
repo, the site and the GitHub CLI, for the tests *(my call)*.

**Run on 1.1.49, the latest release, on 2026-12-19:** every check passed. The .vsix held 405 of the tag's files, 5,686
of the locked packages' and vsce's 4; the installer made again from the tag was the same, and so was the site's. The
attestations held with gh 2.108.0, signed in; gh 2.45 and an unsigned 2.108.0 skipped them, and the rest passed. It
took about ten seconds.

**Its tests** (`test/verifyRelease.test.js`) serve a made-up release from a local HTTP server, clone a scratch
repo with real git, pack each .vsix with zip, and put stubs for npm and gh first on PATH: a good release; the latest;
a file changed or added; a package file changed or added; vsce's copies; a manifest of another version, and a file
outside `extension/`; a link, a `../` entry and a name twice; an installer that isn't the tag's, or installs another
.vsix; a digest that isn't the release's, and a release that isn't immutable; the site's installer of this version
and of another; gh with verify-asset, without, missing, failing and not signed in, as each really answers; `--keep`;
npm failing; no tag, and an argument that isn't a version.

## What leaves the machine

**How the list was made.** An agent read the code on 2026-12-19: every file the .vsix ships, Agentic Works Audio and
the installer, looking for URLs, hostnames written bare, as `owner/repo` or escaped in a regular expression, every
network call (`fetch`, `https.get` and `request`), every program started (gh, git, claude, codex, python, pip, curl,
brew, apt, dnf, code), the webviews' content policies, `openExternal` and the clipboard. It wrote what each host gets,
when, and what stops it. Its weightiest claims were then checked against the code by hand: no telemetry package (only
`@opentelemetry/api`, under Anthropic's SDK, with no exporter); the settings named as switches, and their defaults;
the usage meter; Claude Code's side traffic on a subscription tab; topic naming's 1,500 characters and six words; the
pull request poller's 10, 20 and 60 seconds; the price list's week; Audio's install after 20 seconds; attachments
fetched without the token; company tool servers registered at user scope; email pictures only on a click.

**Where it lives.** In SECURITY.md, not in a note *(my call)*: a reader looks there, and GitHub shows it on the
Security tab. Its parts: what its own code connects to (a table); the programs it starts, which connect on their own;
the installer (a table); the links it opens in the browser; and the names in the code it never connects to (a table).
The intervals and switches in the tables are said as the code has them today.

**`test/securityHosts.test.js`** holds the list to the code both ways *(my call, all of it)*:

- **What it reads:** the tracked text files but tests, docs, build scripts, the site, Makefiles, lockfiles, licences
  and SECURITY.md itself, which must not vouch for its own list: what the .vsix ships, Agentic Works Audio and the
  installer.
- **What counts as a host:** a URL's host (`https://`, `wss://`), a template's suffix (`https://${site}.atlassian.net`
  counts as `*.atlassian.net`), a quoted name ending in a common top-level domain, and a name escaped in a regular
  expression (`auth\.openai\.com`). A line that is only a comment doesn't count, nor do the names kept for examples
  (`example.com`, `.example`, `.invalid`, `.test`, `localhost`).
- **Forward:** every host the files name is written somewhere in *What leaves the machine*, as code.
- **Back:** every host in the first column of *What its own code connects to* and of *Named in the code, never
  connected to* is still in the shipped code, Markdown aside.
- **Its cases:** the scan's own rules run on sample lines first. Ten mutations of a scratch copy behaved: a listed host
  taken off; a host no code names, added to the first table; a row of the last table renamed; a host only Markdown
  names, added to the last table; a new host as a URL in the extension, as a quoted name in a part, in the installer,
  and escaped in Audio: each failed. A host on a comment line, and one in a test file, passed.

On 2026-12-19 the shipped files named thirty hosts, and all of them were listed.

## Found while writing this

For Sean; none of it is changed here.

- **The meter's cost mode** (`agents.meter.mode: cost`) stops the window's own usage reading, but a tab signed in to a
  Claude plan still reads its own: in cost mode every followed sign-in folder counts as having a reading of its own
  (`ownReading` in `parts/agents/src/meterHost.js`). SECURITY.md says so.
- **The old name on the wire:** the price list is fetched with the user-agent `perch` (`parts/agents/src/prices.js`).
- **Wider than its use:** the content policies of Teams' conversation and sidebar, and of Email's sidebar, allow images
  from any https host (`img-src https:`), beside VS Code's own resources and `data:`. Their people's photos are VS
  Code resources, and the agent found no image they show from anywhere else. The policies and those photos were
  checked; every image path wasn't.
- **Claude Code's side traffic:** a tab signed in to a Claude plan clears `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
  unless the environment VS Code started with sets it, even where `~/.claude/settings.json` sets it, as a company
  gateway's setup does (`signInSettings` in `parts/agents/src/gateway.js`). That is as designed in
  [note 213](213-agents.quality-and-open-work.md), for Claude Code's full list of models, so its
  feature flags, telemetry and error reports go to Anthropic. SECURITY.md says so, and how to stop it. Where that file
  has an `apiKeyHelper`, a tab on an API key clears it too, and so does the process that reads the window's list of
  models, also in a window with gateway tabs alone (`offGatewaySettings`). SECURITY.md left those two out until
  2026-12-24.
- **Wider than a part:** a company tool server connected in Tools is registered with Claude Code at user scope, so
  every Claude Code session on the machine can reach it, not only Agentic Works' tabs. SECURITY.md says so.

## SECURITY.md

- **Reporting:** through GitHub's private vulnerability reporting, with an issue that asks for a private way as the
  fallback *(my call)*. Sean turned it on for the public repo on 2026-12-19 (Settings, Advanced Security, Private
  vulnerability reporting; it needs the repo's admin), and the API then answered `{"enabled":true}`.
- **Supported versions:** the latest release *(my call)*.
- **How changes are checked,** from notes 911 and 910: one maintainer, AI agents writing most of the code at his
  direction, and no second person reviewing. Work happens in a private repo, whose main takes changes only through
  pull requests. TruffleHog's scan is required to merge; a pull request merges by itself once it and the model's
  review pass, and the maintainer can merge one by hand. `npm audit` flags what a change adds but doesn't stop it
  merging: main's ruleset requires TruffleHog alone (note 911, *The dependency audit*). The public repo gets each
  merge the review passed, or the maintainer let out, as one commit by the App. The tests run on the maintainer's
  machine, not in CI. And how a release is built and published *(my call: the wording; the facts are the notes')*.
- **Checking a release:** the commands, the six checks, what it needs, and what it shows and doesn't; then the scan by
  VirusTotal, since [note 921](921-release.scans-by-others.md#the-scan-of-each-release).
- **What leaves the machine,** as above.
- **What can connect to it,** since [note 225](225-tab.other-windows.md#who): where it listens, and who can reach that.

SECURITY.md isn't in `.vscodeignore`, so it ships in the .vsix beside the README *(my call: it is harmless there)*.

## What waits on Sean

- **Read *How changes are checked*:** it describes his work in his name, "AI agents write most of its code, at his
  direction" included.
- **Whether `npm audit` becomes a required check,** as note 911 left to him; SECURITY.md's line on it changes then.
- **The findings above.**

## What's left

- **A status on the site,** under the download link. Sean: "we can have the latest status of depedabot on the main
  page after the link to download, right? is there anything else that would boost confidence of a potential
  downloader?" *(Sean)*. To propose, not built: a public job that runs the check on each release and daily, and
  `npm audit` of the shipped lockfile, with their results and logs; a way to download, check and then run the
  installer, beside the pipe into bash.
- **Build provenance:** a release built by GitHub from the tag, with its own attestation, so no one machine makes it.
- **Scans by others,** for malicious code: [note 921](921-release.scans-by-others.md), of 2026-12-30. Its first, a scan
  of each release by VirusTotal, is built, with a link where that status would go; the others aren't.
- **Agentic Works Audio's .vsix,** from the Marketplace, isn't checked; nor are Claude Code and ChatGPT, which are
  their vendors'.

## Known limits

- **The checker is in the repo it checks:** someone who controls the repo controls it. It is one short file, to be
  read before it runs.
- **Files, not the build:** it proves the .vsix holds the source's files, not that vsce packed them as the source says.
- **A literal host only:** the test sees hosts written in the shipped files. Those made at run time from settings (a
  Jira site, a gateway, a company's tools), and those the programs it starts reach on their own, are listed from
  reading, and a change to them needs SECURITY.md changed by hand. So does a change to an interval or a switch.
- **Its patterns:** a quoted or escaped name counts only under com, net, org, io, ai, cloud, dev, app, co, us, gov
  or edu; a URL under any domain counts. A line of code that starts like a comment (a `*` or `#` line inside a
  template string) isn't scanned.
- **node_modules isn't scanned:** the packages name many documentation hosts, and the Claude Agent SDK names more of
  Anthropic's; SECURITY.md says Agentic Works uses the SDK only to start `claude`.
- **GitHub's attestations need a signed-in gh,** even for a public repo.
