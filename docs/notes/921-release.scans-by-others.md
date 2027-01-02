# 921 — Scans by others: npm, VirusTotal and the extension stores

Back to [900](900-publishing.md).

Written 2026-12-30 on scans-by-others, from local main at `55825f53`: a question of Sean's, what the scanners outside do
today, and what I suggest. He asked, picking up [note 920](920-release.checking.md): "we talked out how we can boost
confidence for a potential downloder, for malicious behavior such as backdoor code. what if we create a giant npm lib?
will nmp community scan then?", and then, of the answer: "document all these" *(Sean)*. Merged locally into main in
`3047a925` and included in 1.1.63.

The first of the suggestions was built the same day, on release-scan, from local main right after that merge: VirusTotal
scans each release's file ([The scan of each release](#the-scan-of-each-release)). I had asked him whether to build it
with a script that sends each release by itself: "yes" *(Sean)*. Merged locally into main in `ba15d160` and included
in 1.1.63.

Changed 2026-12-31 (Sean: "yes"), on the branch `scan-link`, merged locally into main in `f86f3a04` and included
in 1.1.64: the site's link names what VirusTotal's AI says too, and here is
[why its text isn't on the site](#the-ais-text).

Everything else here is *(my call)*, for him to check. What outside services do is what their own pages said on
2026-12-30 ([Sources](#sources)).

## In short

- **A giant npm package would be scanned, but by machines alone, and a downloader would learn little from it.** Not
  suggested.
- **Suggested instead, in this order:** each release's own file on VirusTotal, linked beside the download, which is
  built; a release built by GitHub; one release read by somebody outside.
- **No scan shows that there is no backdoor.** A clean one says only that nothing was found.

## What is there, and what is missing

Note 920 answers two of a downloader's questions: `scripts/verify-release.js` shows that a release is the public source,
and [SECURITY.md](../../SECURITY.md) says what it sends where. Neither says that the source means no harm. That takes
somebody else's reading, or scanning.

Most of a release has been scanned already. On 2026-12-30 the release check passed on 1.1.62, and counted what is in
its .vsix:

| Files | Whose they are | Scanned by others |
| --- | --- | --- |
| 5,628 | the npm packages that the lockfile pins | yes: npm scans every version of every package |
| 503 | Agentic Works' own | no: this release is in no store or registry |
| 4 | vsce's own | no |

So the question is about those 503.

## A giant npm package

The idea: all of Agentic Works' code in one npm package, so that whoever scans npm scans it.

**What would happen.** GitHub, which runs npm, scans every version of every package for malware, and a person looks at
what the scan flags. By a change announced on 2026-07-28, the scan comes before a package can be installed, and takes
about five minutes: the package then goes live, is held for a person, or is blocked. Companies that sell scans, Socket
for one, look at new packages too. A package that nothing flags is read by nobody.

**Why not:**

- **A pass doesn't show.** The package goes live like any other. npm's announcement names no mark that a visitor would
  see.
- **It is another file.** People install the .vsix. The two could be tied together, as the release check holds a .vsix's
  packages to the lockfile, but only by publishing all of our code to npm first, at every release.
- **It is one more account to guard.** Whoever got hold of it could publish in Agentic Works' name.
- **It might be taken for malware.** Agentic Works starts programs, reads sign-ins and talks to the network, and so does
  malware. npm asks packages that look like that to say so, in a field and a file that can't be taken out again; whether
  it would ask it of us isn't known.

## What a scan can't show

On 2026-05-18 somebody with a contributor's stolen sign-in published an update of Nx Console, a VS Code extension, that
stole credentials. It passed the Marketplace's automated checks and Open VSX's scan, and was up there for about 11 and
36 minutes. Neither store's scan stopped it: it came down because a maintainer read the Marketplace's routine email
about a release that nobody expected.

A scan finds mostly what is known already, or carelessly made. npm says as much of its own: it "blocks the malware we
can detect".

## Suggested, in this order

### 1. The release's file on VirusTotal

Built: [The scan of each release](#the-scan-of-each-release).

VirusTotal runs a file through dozens of antivirus scanners and shows anybody the result, on a page found by the file's
SHA-256. Two AI readers there know .vsix files: its own Code Insight, since 2025-08-14, and Knostic's, since 2026-06-08.
Knostic's looks for "deliberate backdoor behaviors" too, and says BENIGN, SUSPICIOUS or MALICIOUS, and why.

**Why first.** It is free, needs no new listing, and is about the very file that people install. The installer has that
file's SHA-256 stamped in it, so anybody can see that the page is about the same one.

**The first try.** On 2026-12-30 Sean tried 1.1.62's .vsix. Its page shows what 53 scanners say of it, and Code
Insight's reading, though Code Insight reads scripts of up to 1 MB each and this is 12 MB in 6,135 files. Whether
Knostic's reader took it isn't known yet.

**What is sent stays.** The page is public and can't be counted on to go away again, a false alarm's too, and VirusTotal
may share the file with its customers. So only what is public already goes there.

**By what it says:**

- **Clean:** the link goes beside the download on the site, where note 920 has a status to add.
- **Flagged:** what it names is looked at first. If it is right, it is fixed. If it is a false alarm, the scanner's own
  vendor has to take it back; VirusTotal changes nobody's verdict.
- **Once one release has the link, each release has it, whatever it says.** A link that is there only when the result is
  clean tells nobody anything. A false alarm gets a line of explanation beside it.

### 2. A release built by GitHub

In note 920's *What's left* already, as build provenance. Today a release is built on Sean's machine. If GitHub built it
from the public tag, and attested it, nobody would have to trust that machine, or run our check, to know that the file
is the source.

### 3. One release read by somebody outside

A firm, or a reviewer people know, is paid to read one release and publishes what they found under their own name. Of
the three, only this really speaks to a backdoor written to look ordinary. It costs money, and it ages fast: 1.1.38 to
1.1.62 were 25 releases in 18 days. So it is kept for when a company asks, and the report then says which release was
read, for the release check to tie to the file.

## The scan of each release

`node scripts/virustotal.js <file>` asks VirusTotal what it has on a file, by the file's SHA-256, or by a SHA-256 alone.
With `--send` it sends a file that hasn't been scanned, and waits for its scan. It says how many scanners looked, names
those that flag the file, and prints VirusTotal's own verdict on it, its sandboxes', what the AI readers say, and the
page's address, which is `https://www.virustotal.com/gui/file/` and the SHA-256. Its exit is the answer: 0, scanned, and
nothing flags it; 1, something does; 2, no answer, and why.

Two steps of a release run it:

- **`make release-publish` sends the .vsix,** after its own checks and before anything goes out.
- **`make release-site` asks about it,** and sends nothing, before it makes the branch that moves the site to that
  release.

```
 Sean, or an agent              make release-publish            VirusTotal       Marketplace, GitHub
   |                                   |                             |                    |
   |-- run it ------------------------>|                             |                    |
   |                                   | [HEAD's files are public, and dist/ holds only those and npm packages]
   |                                   |-- this SHA-256? ----------->|                    |
   |                                   |<-- never seen --------------|                    |
   |                                   |-- the .vsix --------------->|                    |
   |                                   |-- done? (every 30 s) ------>|                    |
   |                                   |<-- what each scanner says --|                    |
   |                                   | [nothing flags it]          |                    |
   |                                   |-- Audio, when it is new ------------------------>|
   |                                   |-- the release, its notes with the page's link -->|
   |                                   | [something flags it, or no answer]               |
   |<-- what, or why; nothing is out --|                             |                    |
   |-- again, with SCAN=skip once ---->|                             |                    |
   |   its page has been read          |                             |                    |
```

Decided for the build, all *(my call)*:

- **Before the release goes out,** not after it, as this note first had it: once a release is out, it can't be changed.
  Nothing private can leave by it. By then `release-publish-check` has seen that HEAD's files are public, and
  `scripts/vsix-check.js` that the .vsix holds only those and npm packages. `make release` alone sends nothing, since a
  test build may hold files that aren't public.
- **A flag stops it, and so does no answer,** also when the script itself breaks off. `SCAN=skip`, on either command,
  goes on without asking. It is for a false alarm, once its page has been read, and for a release without a key or an
  answer. The file is then dropped on virustotal.com by hand: until somebody does, the link leads to no page.
- **Any word but "nothing found" is a flag,** so one that VirusTotal adds later is one too. A scanner that gave no
  answer isn't counted, and with fewer than 20 that did it isn't a finished scan, which is no answer: results may show
  while most scanners are still at work. 1.1.62's page had 53.
- **VirusTotal's own verdict on the file counts as a scanner's does, and so does each sandbox's,** which is what came of
  running the file. `VERDICT_UNKNOWN` says only that it has none: that stops nothing, and nor does a verdict that isn't
  there.
- **An AI reader's verdict counts; its text alone stops nothing,** and is printed for somebody to read. In a field
  called `verdict`, any word but "benign" is a flag; in another field, "malicious" or "suspicious" is.
- **What comes later than the scanners' answers is heard later.** VirusTotal's own verdict, the sandboxes' and the AI
  readers' may. Then `release-publish` goes by the scanners, and `release-site`, which asks later, is the first to hear
  the others.
- **A run that sends ends within 6 minutes, one that only asks within a minute and a half,** with all it asks again. An
  agent runs each step as one command, which may take 2 minutes, or 10 when it says so. When the scanners need longer,
  the same command run again finds the scan done.
- **What VirusTotal says is printed as plain text,** without the characters that move a terminal's cursor or hide
  text: they are other people's words in a release's log. The key goes to its API's address alone; an answer that leads
  elsewhere is none.
- **The link says what it leads to, not what came of it.** A release's notes keep the address of its own page, and
  Publish copies them to the public release. The site's front page has one link, for the release that its installer
  installs: `release-site`'s branch changes the two together, and `test/sitePages.test.js` fails when they differ.

### The AI's text

Of VirusTotal's page for 1.1.63, Sean asked what Code Insight says there, read it, and then: "can we put that to my
website? embed it?", "actually the whole thing from package" *(Sean, 2026-12-31)*. It isn't on the site, for two
reasons:

- **VirusTotal's terms don't allow a copy,** as I read them. [The ones in force][vt-terms] are Google's, have a section
  for VirusTotal, and count its free users in. Nobody may "publicly perform or display, or otherwise share" its content
  or its results, but where the terms say so. [The ones before][vt-old-terms] said the same.
- **A live piece of the page doesn't work.** It refuses to be shown inside another site (`frame-ancestors`), and
  [its widget][vt-widget] is, by those terms, for paying customers.

So the link names it: "See this release's malware scan on VirusTotal, and what its AI says about the code" *(my
suggestion; Sean: "yes")*. VirusTotal [says itself how to link to a report][vt-link]. Who follows the link, signed in or
not, finds Code Insight's text at the top of the page (looked at on 2026-12-31). There it is always the release's own,
and it counts for more than a copy on our page would. With VirusTotal's permission the text could be on the site as
well. Nobody has asked for it.

### The key

The script needs the key of a VirusTotal account, which is Sean's to make, and free: [sign up][vt-join], then
[copy the key][vt-key]. It is kept in `~/.vt.toml`, where VirusTotal's own command line keeps it. This asks for it in a
terminal (bash or zsh) and writes the file, readable by its owner alone; the key shows on no screen and in no history:

```sh
(umask 077; printf 'VirusTotal key: '; read -rs k && printf 'apikey="%s"\n' "$k" > ~/.vt.toml && echo ' saved')
```

The free API takes 4 requests a minute, 500 a day, and files of up to 32 MB in one request; 1.1.62's .vsix has 12.6 MB.
Its terms keep it out of commercial products and services, and out of business workflows that bring it no new files. A
release step fits both: "agentic works is a free product" *(Sean, 2026-12-30)*, and each release is a new file.

## The extension stores

For scans by the community, an extension store fits better than npm, because it takes the .vsix itself:

| | Marketplace (Microsoft) | Open VSX (Eclipse Foundation) |
| --- | --- | --- |
| Before a version goes live | several antivirus engines, a run in a sandbox, a look for secrets | a look for known malicious patterns and for secrets; what looks suspicious is held (announced 2026-01-28) |
| Scanned by Socket | since 2026-10-06, as an experiment | since 2025-11-20, as an experiment |
| Agentic Works there | unpublished on 2026-12-11; all twenty versions, 1.1.18 to 1.1.37, are still held (asked 2026-12-30) | not there (asked 2026-12-30) |
| In the way | listing it again would most likely show those twenty again, and a single one can't be removed ([note 910](910-repo.going-public.md#releases)) | a publisher's account and token to guard, and one more step at each release |

Of the two, Open VSX is the clean one. VS Code itself doesn't install from it, but editors made from VS Code do.

Either would change who can reach a machine. An installed Agentic Works changes only when its user runs the installer
([note 810](810-install.installer.md)). An extension from a store is updated by the editor itself, so a stolen
publishing account reaches every editor that looks for updates while the bad version is up, as Nx Console's did. So a
listing comes only if the page on VirusTotal turns out not to be enough.

## What waits on Sean

- Whether he wants a listing on Open VSX at all.

[The key](#the-key) is there since 1.1.63, and what Code Insight says of that release he has read (2026-12-31).

## Known limits

- **What the script makes of a flag was tried on a stand-in alone** (`test/virustotal.test.js`). It was written before
  there was a key, after VirusTotal's pages, which describe the AI readers' part, show no example, and name no field for
  a verdict. Since 1.1.63 it has real answers. What it printed of that release was compared with the page on 2026-12-31:
  the same number of scanners, and both AI readers that the page shows, each with its verdict in a field called
  `verdict`, as the script's rule had guessed.
- **The link can promise more than the page has yet.** An AI's reading may come after the scanners' answers.
  `release-site` says so when it asks and there is none, and goes on.
- **Some of a page is there alone:** the rules that match a file (YARA, Sigma) and the community's votes. They are
  matches and opinions, no verdicts on it, so the script doesn't read them.
- **A scan is of its day.** What a scanner says of a file may change later, and nothing asks again once the site has the
  link.
- **A secret scanner may take the link for a key.** TruffleHog looks for the word virustotal with 64 hex characters
  close by, tries them at VirusTotal as a key, and finds that they are none. At 3.100.1 that doesn't fail the pull
  request's check, with a network or without (tried); a later version may see it otherwise.
- **npm and the stores weren't tried.** Nothing was sent to any of them.
- **It changes fast.** npm's scan moved ahead of the install in July 2026, and Socket took up the Marketplace in
  October. Read the pages again before building on them.
- **Socket's page for a single extension wasn't read:** its site refuses automated requests. Whether anybody can see
  its verdict on one isn't known.
- **The extensions installed beside it** have pages of their own, or none: Agentic Works Audio, Claude Code and ChatGPT
  come from the Marketplace, which checks them. A page for Agentic Works' .vsix says nothing of them, and a release step
  sends none of them.

## Sources

Read on 2026-12-30; VirusTotal's terms, its widget and its links, on 2026-12-31.

- npm: [scanning at publish time, and dual-use packages][npm-scan]; GitHub: [every npm version is scanned][npm-all]
- VirusTotal: [Code Insight and .vsix][vt-insight], [its size limit][vt-size], [Knostic's reader][vt-knostic],
  [what becomes of a file][vt-how], [false alarms][vt-false], [the free API's terms][vt-api]; its API:
  [sending a file][vt-send], [an analysis][vt-analysis], [a file's report][vt-file], [errors][vt-errors]; its
  [command line][vt-cli], for the key's file; [its terms][vt-terms] (section 3), [those before][vt-old-terms],
  [its widget][vt-widget], [links to a report][vt-link]
- Nx: [what happened to Nx Console][nx]
- Microsoft: [the Marketplace's checks][marketplace]; Eclipse: [Open VSX's checks][openvsx]
- Socket: [the Marketplace][socket-marketplace], [Open VSX][socket-openvsx]

[npm-scan]: https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/
[npm-all]: https://github.blog/security/supply-chain-security/securing-the-open-source-supply-chain-across-github/
[vt-insight]: https://blog.virustotal.com/2025/08/code-insight-expands-to-uncover-risks.html
[vt-size]: https://docs.virustotal.com/docs/codeinsight-supported-files
[vt-knostic]: https://blog.virustotal.com/2026/06/crowdsourced-ai-knostic.html
[vt-how]: https://docs.virustotal.com/docs/how-it-works
[vt-false]: https://docs.virustotal.com/docs/false-positive
[vt-api]: https://docs.virustotal.com/reference/public-vs-premium-api
[vt-send]: https://docs.virustotal.com/reference/files-scan
[vt-analysis]: https://docs.virustotal.com/reference/analyses-object
[vt-file]: https://docs.virustotal.com/reference/files
[vt-errors]: https://docs.virustotal.com/reference/errors
[vt-cli]: https://github.com/VirusTotal/vt-cli
[vt-join]: https://www.virustotal.com/gui/join-us
[vt-key]: https://www.virustotal.com/gui/my-apikey
[vt-terms]: https://cloud.google.com/terms/secops/service-terms
[vt-old-terms]: https://docs.virustotal.com/docs/historic-terms-of-service
[vt-widget]: https://docs.virustotal.com/reference/widget-overview
[vt-link]: https://docs.virustotal.com/docs/most-recent-report
[nx]: https://nx.dev/blog/nx-console-v18-95-0-postmortem
[marketplace]: https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security
[openvsx]: https://blogs.eclipse.org/post/christopher-guindon/strengthening-supply-chain-security-open-vsx
[socket-marketplace]: https://www.socket.dev/blog/vscode-extensions
[socket-openvsx]: https://www.socket.dev/blog/introducing-socket-scanning-for-openvsx-extensions
