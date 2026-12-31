# 260 — Agentic Works Audio

Back to [200](200-agents.md).

Built, 2026-12-05, on branch feat/agentic-works-audio, merged locally into main in `b9faf88` (2026-12-06) and
included in 1.1.38, as Audio 1.0.0. Its icon, Sean's pick of four drafts, replaced Perch Audio's on 2026-12-06 (*The
extension*). Released since, both on 2026-12-18: 1.0.1 with 1.1.47 (the folders of
[note 131](131-folders-under-one-name.md)) and 1.1.0 with 1.1.48 (the desktop notifications of Teams' meeting
reminders, [note 313](313-teams.calendar.md#reminders-designed-2026-12-18)). 1.1.1 (its README's links alone) and
1.1.2 (Teams tells it whether the window is in front: [note 150](150-window.in-front-and-keyboard.md)) are in no
release yet. A design,
2026-12-05, from a conversation with Sean; he approved it the same day. The sections below say what was built, and
*Settled while building* what the build decided; *What there is today* is the repo before the build. What Sean said is
quoted; what I decided is marked *(my call)*, for him to check. How it reads for a user:
[its README](../../parts/agents/audio/README.md).

## Why

Dictation records from the microphone of the machine the user sits at, so it needs an extension of its own beside
Agentic Works, which runs with the workspace (note 212, *Dictation*). That is Perch Audio, in
`parts/agents/audio`. Its code is in this repo, but it is still published as `seanahn.perch-audio`, under Sean's own
publisher, its links go to the old Perch repo (`github.com/seanahn/perch`), and the Agents part's `make install-audio`
links a checkout of that repo. Sean wants nothing of it left under seanahn *(Sean, 2026-12-05: "i want to move
perch-audio to agenticworks-cloud repo"; asked whether that meant its publisher too, not only its links: "yes")*.

## What Sean decided

- **It stays an extension of its own**, published beside Agentic Works. It can't be a part: the parts are merged into
  Agentic Works, which runs with the workspace, and a webview can't open a microphone *(Sean asked: "wait do we want to
  have it as a part now? but we still need it published as a separate extension, right?")*.
- **It is renamed** *(Sean: "we do want to rename it")*: Agentic Works Audio, `agenticworks.agentic-works-audio`, as I
  suggested. The Marketplace wants a name and a display name no other extension has, so `perch-audio` and "Perch Audio"
  can't be reused under another publisher.
- **Its code stays where it is**, in this repo, not in a repo of its own *(Sean asked: "i'm wondering if it would be
  better with the old way, where we have 2 different repos on github"; told it never had one, it lived in the Perch
  repo, and that it shares the speech engine with the Agents part: "no, then, it looks good")*.
- **Its own version, released only when it has changed** *(Sean: "when we do "make release", we will release audio only
  when we have to, right?"; "so we will have works and audo on different versioning, right?")*.
- **`make release` stops when its code changed and its version didn't** *(Sean: "yes, but why would that happen? make
  release is the one that's releasing the audo as well, right?"; it is, but versions are raised by hand)*.
- **From my suggestion, which Sean agreed to** *("it looks good")*: its settings keep their names; a machine with the
  old one moves over, with the old one used until the new one is in, then removed; the old listing stays at 0.3.5.

## Goals, non-goals, anti-goals

**Goals:**
- Nothing of the audio extension under seanahn: not its publisher, its links or the repo's install targets.
- A machine with Agentic Works and the old Perch Audio ends up with the new one and without the old, and dictates the
  whole time.
- Whatever still calls the old one's commands dictates after it is gone: an older Agentic Works on another remote or in
  another window, and standalone Perch.
- Agentic Works' release releases the audio extension too, only when it changed, and never leaves a change out.

**Non-goals:**
- Changing or removing the old listing. Its 0.3.5 stays for whoever has it: the Marketplace counts about 800 installs
  of it (2026-12-05), most of them not through Agentic Works.
- The other parts' own manifests (publisher `seanahn`, links to the old repos of Perch, chirp, jay, kestrel and
  gannet), and how Agentic Works itself reaches the Marketplace: other changes.
- Standalone Perch itself, released from the perch repo: what it calls, and what it tells its users to install.
- Dictation itself: what it does, its speech engine, and where the engine keeps its models.

**Anti-goals:**
- A machine left without dictation for a while: both extensions installed and clashing, or the old one gone while
  something still calls its commands.
- A broken new one taking the place of a working old one.
- An Agentic Works release whose extension pack names an extension the Marketplace doesn't list.
- A change to the audio code or to the speech engine that ships in Agentic Works but not in the audio extension.

## What there is today

- **The extension:** `parts/agents/audio`, Perch Audio 0.3.5, `extensionKind: ["ui"]`. It was published from the perch
  repo on 2026-10-01 and came here with Perch's history; nothing in it has changed since, but four lines in each of its
  two tests (2026-12-03). Its `package.json` names publisher `seanahn` and links to `github.com/seanahn/perch`.
- **What it registers:** the commands `_perch.audio.available`, `start`, `level`, `stop`, `cancel`, `engine`, `setup`,
  `warm`, `transcribe` and `unload`; `perchAudio.listDevices` (*Perch Audio: Choose Microphone…*); and the settings
  `perchAudio.device`, `perchAudio.maxSeconds` and `perchAudio.saveRecordings`. It activates on `available`, `start`,
  `engine` and `unload`. `available` lists the microphones and answers whether one can record (`ok`, or `ok: false`
  with why, such as no microphone), with its `api`, 2; `engine` answers whether its speech engine is there and set up.
  Its messages name Perch and Perch's settings.
- **Who calls it:** the Agents part, in `src/voiceHost.js`, as `_perch.audio.<command>`. A command not found reads as no
  companion, with a message naming `seanahn.perch-audio`, and `make install-audio` "from a checkout of perch".
  Standalone Perch (`seanahn.perch`, released from the perch repo, 0.7.52 on the Marketplace) calls the same commands.
- **The speech engine** is one source, in the Agents part (`src/voice.js`, `voice/server.py`,
  `voice/requirements.txt`), copied into the audio extension when it is built (`make audio-engine`); the copies are not
  in git. Its environment and models are in `~/.local/share/agentic-works/voice` (an older version's are in
  `~/.local/share/perch/voice`), whichever extension runs it.
- **Who names it:** Agentic Works' extension pack (the Agents part's `package.json`, which the manifest build copies;
  `test/manifest.test.js`), and the installer's companions (`installer/agentic-works-install.sh`; note 810, step 4).
- **Publishing:** the Agents part's Makefile, under that part's publisher, `seanahn`: `publish-audio`, and `publish`,
  which publishes it first when the Marketplace lacks its version, then standalone Perch. That part's `package.json` is
  standalone Perch's manifest, at 0.7.44, while Perch is released from the perch repo, so that `publish` isn't used.
  Its `install-audio` links `/git/perch/audio`, a checkout of the old repo, and its `install` links `/git/perch` as
  standalone Perch. The token is a personal access token in `VSCE_PAT`, as for Agentic Works.
- **The root release** builds and publishes Agentic Works only: `make release` builds `dist/`, and
  `make release-publish` makes the GitHub release. Agentic Works reaches the Marketplace outside the Makefile.
- **The Marketplace** requires each extension's name and display name to be unique, and a removed extension's name
  stays reserved. It refused Agentic Works 1.1.17 for an icon too similar to an existing one (note 101). Deprecating a
  listing is asked of the VS Code team, in `microsoft/vscode-discussions` discussion 1 (self-service is announced, not
  there yet). VS Code then shows the old one struck through, with a **Migrate** button, and never migrates or
  uninstalls it by itself.
- **The token** used today, a personal access token for all accessible organizations, is a kind Azure DevOps retires:
  it stops working on January 27, 2027 (Microsoft's notice; VS Code's publishing page still says December 1, 2026).
  `vsce publish --azure-credential` signs in with Microsoft Entra ID instead.
- **VS Code** refuses to register a command that is already registered; a setting declared twice is only logged.

## The design

### The extension

- `name` `agentic-works-audio`, `displayName` *Agentic Works Audio*, `publisher` `agenticworks`; the id is
  `agenticworks.agentic-works-audio`.
- Version **1.0.0** to start, and its own numbers from then on *(my call)*.
- `repository` `https://github.com/agenticworks-cloud/agentic-works`; `homepage` that repo's
  `tree/main/parts/agents/audio`.
- Its description is today's, with Agentic Works' dictation for Perch's (and the reminders' notifications since
  1.1.0). Its messages name *Agentic Works Audio*, and
  Agentic Works' settings (`agents.voice.runOn`) where they name Perch's.
- **Its icon** is its own. Sean picks from drafts, as he did for Agentic Works' (note 101, 1.1.18). It must look unlike
  both Agentic Works' icon and Perch Audio's, or the Marketplace refuses it. **Picked**
  *(Sean, 2026-12-06, of four drafts: "D")*: a white microphone in a light-blue ring on a dark circle. It replaced
  Perch Audio's in `parts/agents/audio/media/icon.png`, so `make release` no longer stops at its icon check.
- Its code stays in `parts/agents/audio`; its README says what it is for, in Agentic Works' terms; its LICENSE stays.

### Its commands and settings

- **Commands of its own**, so it and the old one can be installed at once without clashing:
  `_agenticWorks.audio.<command>` for each of today's `_perch.audio.<command>`, and
  `agenticWorks.audio.chooseMicrophone` (*Agentic Works Audio: Choose Microphone…*) for `perchAudio.listDevices` *(my
  call: note 101's prefix for Agentic Works' commands)*. It activates on its own commands. What each command answers is
  unchanged, its `api` included. Since 1.1.0 it has two more, which the Teams part calls for its meeting reminders:
  `_agenticWorks.notify.remind` and `_agenticWorks.notify.answers`
  ([note 313](313-teams.calendar.md#where-it-lives)). Since 1.1.2 both take whether he is in this window, for the
  dialog; a Teams that doesn't say leaves it to VS Code's word.
- **The old commands too, while the old one isn't installed** *(my call)*. It also registers each of the old one's
  commands, `_perch.audio.<command>` and `perchAudio.listDevices`, answering as the old one does, when
  `vscode.extensions.getExtension('seanahn.perch-audio')` finds nothing (both run in the same extension host, on the
  machine the user sits at), and activates on them as well. So whatever still calls them dictates once the old one is
  gone: an older Agentic Works on another remote or in another window, a machine that Settings Sync moved, standalone
  Perch.
  - While the old one is installed, they are its: a command can't be registered twice.
  - When the old one goes while the window runs (`vscode.extensions.onDidChange`), it registers them then. If VS Code
    still has them, the old one is still running until the window reloads, and it leaves them to it until then.
  - They stay as long as something may call them; a later change decides when they go *(a follow-up)*.
- **Settings keep their names**, `perchAudio.device`, `perchAudio.maxSeconds` and `perchAudio.saveRecordings`, so a
  machine that moves over keeps its microphone and limits. Their section is titled *Agentic Works Audio*. While both
  extensions are installed, VS Code registers each setting once and logs the other's as already registered, which is
  harmless.

### It replaces the old one

- When it starts and the old one is installed too, it uninstalls it (`workbench.extensions.uninstallExtension`
  `seanahn.perch-audio`) *(my call: here, on the machine the user sits at, where both run, rather than in the Agents
  part, which may run on another machine)*.
- Only when it can itself record and transcribe: its recorder library and its engine load. A broken new one leaves a
  working old one in place.
- A recording on the old one goes on: as far as is known, an extension that is running when it is uninstalled goes on
  until the window reloads *(to check in a real window)*. If VS Code stops it at once instead, a recording in another
  window may be cut, which is rare and accepted.
- Once the uninstall has worked, it says so, once on the machine, in a notification: *Perch Audio was removed: Agentic
  Works Audio replaces it.* It keeps that it has said so in its own `globalState` *(my call)*.
- An uninstall that fails, or finds nothing (another window got there first), is logged, and nothing is shown. It tries
  again the next time it starts.

### The Agents part

- `voiceHost` calls `_agenticWorks.audio.<command>`, and when that isn't found, `_perch.audio.<command>`, so a machine
  still on the old one dictates as before. It keeps which one answered, and asks again only when that one stops
  answering; a recording's calls all go to the one it started on. With neither found: no companion, with a message
  naming *Agentic Works Audio* (`agenticworks.agentic-works-audio`), installed from the Extensions view on the machine
  the user sits at, or `make install-audio` in `parts/agents` from a checkout.
- Its messages name *Agentic Works Audio* and *Agentic Works Audio: Choose Microphone* where they name Perch Audio
  today. Its own strings still use its former name, Perch: the progress title *Perch voice input*, the *Perch: …*
  errors and info lines, and the comment on `AUDIO_API` *(a follow-up for Sean, outside this design)*.
- **Bringing the new one in.** Once in each window, a while after it starts *(my call)*, it asks the new one's
  `available`, and when that isn't found, the old one's. One *answers* when its command is found, whatever it answers:
  no microphone is still an answer.
  - **Only the old one answers:** it installs the new one (`workbench.extensions.installExtension`
    `agenticworks.agentic-works-audio`), as its extension pack would have, then asks the new one's `available` again,
    which starts it, and the new one replaces the old one. Dictation uses the old one meanwhile.
  - It tries once in each window and keeps no record *(my call: its own records are kept with the workspace, which may
    be another machine)*. An install that fails or is declined, such as with the Marketplace out of reach, is logged,
    and tried again in the next window to start. A new one that installs but doesn't answer until a reload leaves the
    old one in use until then.
  - **The new one answers, or neither does:** nothing to do. With neither, both were removed: no companion, as today.
- The fallback to the old commands and this step stay until a later release takes them out *(my call; a follow-up)*.

### The installer

- Its companions are `anthropic.claude-code`, `openai.chatgpt` and `agenticworks.agentic-works-audio`.
- After the companions, when the new one is installed and `seanahn.perch-audio` is too, it uninstalls the old one,
  without asking: nothing clashes and nothing of the user's is lost *(my call)*. When the new one couldn't be
  installed, the old one stays.
- Its lines name *Agentic Works Audio* where they name Perch's audio today.

### Releasing it

- **`make release`** first fetches origin's tags, and stops when it can't. Then it checks the audio extension's version,
  `<V>` in `parts/agents/audio/package.json`, against its tag, `agentic-works-audio-v<V>`, made at the commit it was
  published from *(my call)*:
  - **The tag is there:** it compares, between the tag and the tree, the files the extension is made of:
    `parts/agents/audio/` but its `node_modules` (the engine's copies there aren't in git), and the engine's sources,
    `parts/agents/src/voice.js`, `parts/agents/voice/server.py` and `parts/agents/voice/requirements.txt`.
    - **They differ:** it stops, with *Agentic Works Audio changed since `<V>`; raise its version in
      parts/agents/audio/package.json*, and the files that changed. Its version is raised by hand, in the release
      commit, as Agentic Works' is.
    - **They are the same:** nothing of it to publish. `dist/` gets no audio `.vsix`, and the build says so.
  - **No tag, and the Marketplace lists `<V>`:** it stops, with *Agentic Works Audio `<V>` is on the Marketplace but has
    no tag; tag the commit it was published from, or raise its version*. That only follows a publish made outside
    `make release-publish`, and is fixed by hand.
  - **No tag, and the Marketplace doesn't list `<V>`:** a new version. It copies the engine in, runs the extension's
    tests, builds `dist/agentic-works-audio-<V>.vsix`, checks that it holds the engine's copies and the recorder's
    library for each platform it ships to, and none of the extension's tests, and writes beside it the commit it was
    built from. A `.vsix` that fails the check stops the release with no commit beside it, so it can't be published
    (*Settled while building*). Since [note 910](910-repo.going-public.md#releases) the check also stops at a file that
    is neither tracked by git, a copy of one, nor an npm package's.
- **`make release-publish`** (Sean's step):
  1. Before publishing anything, as well as today's checks (a clean tree, HEAD in origin's main, `dist/` built for this
     version): GitHub has no release `v<Agentic Works' version>` yet, so a version not raised stops here, before the
     audio is published (a check that can't tell stops too); and an audio `.vsix` in `dist/` was built from HEAD.
  2. **An audio `.vsix` in `dist/`, and its tag not made here yet:** it publishes it (`vsce publish --packagePath`) and,
     as soon as that has worked, makes the tag at HEAD. A failed publish stops it: no tag, no GitHub release. **Its tag
     already made here** (a run again after the publish worked), the extension's files unchanged since: the publish is
     skipped, and the tag stays at the commit it was made at, HEAD or not (*Settled while planning*).
  3. Whether it published now or not, it waits until the Marketplace lists the audio extension's version, which can take
     some minutes after a publish, while the Marketplace checks it. Not listed by the end of the wait: it stops before
     the GitHub release, saying to run it again shortly.
  4. It pushes the tag to origin when origin doesn't have it.
  5. The GitHub release, as today.

  Since [note 910](910-repo.going-public.md#releases), it also stops first unless HEAD's files are public already, and
  the tag and the release are made in the private repo, from which the Publish workflow, started last, copies them to
  the public one.
- **The credential** *(my call)*: `vsce publish` takes the token in `VSCE_PAT` when it is set, as Agentic Works was
  published then, and otherwise `--azure-credential`, signed in to Azure with an account that is a member of the
  `agenticworks` publisher. From January 27, 2027, when today's kind of token stops working, `--azure-credential` is
  the way, for Agentic Works' own publishing too (a separate change).
- Agentic Works comes after it, so the audio extension is listed before any Agentic Works names it: on the Marketplace,
  outside the Makefile, until it came off it on 2026-12-11 ([note 810](810-install.installer.md#non-goals)), and since
  then from its GitHub release alone.
- The first release after this publishes 1.0.0, since there is no tag yet (it did, on 2026-12-11, with 1.1.38).

### The Agents part's Makefile

- It no longer publishes the audio extension: `publish-audio` goes, and so does `publish`'s audio step.
- `install-audio` links this checkout's `parts/agents/audio` as `agenticworks.agentic-works-audio-<V>` into the user's
  own VS Code and code-server extension folders (under `$(HOME)`, not a server's), removing the old links.
  `package-audio` stays, building `agentic-works-audio-<V>.vsix` to install by hand.
- **Standalone Perch's targets go** *(my call, in place of linking them to this repo)*. Standalone Perch isn't released
  from here: this part's manifest says 0.7.44, and the Marketplace has 0.7.52, from the perch repo. So `publish`,
  `publish-patch`, `publish-minor` and `login` go, and so do `install` and `install-vsix`, which would put standalone
  Perch beside Agentic Works, where the two clash (the same commands); `uninstall` keeps only the audio extension's
  links. The development install of Agentic Works is the root's `make install`, and of the audio extension,
  `make install-audio` here.

### The old listing

- `seanahn.perch-audio` stays on the Marketplace at 0.3.5, unchanged, for whoever has it.
- Once the new one is out, Sean asks for the old one to be deprecated in favor of `agenticworks.agentic-works-audio`, in
  `microsoft/vscode-discussions` discussion 1 (or by himself, once the Marketplace lets publishers). VS Code then shows
  it struck through, with **Migrate**; whoever migrates gets the new one, which answers standalone Perch too. Nothing
  here waits on that.

### The docs

They name *Agentic Works Audio* wherever they name the companion today:
- the root README (the companions) and notes 101 (the extension pack, and this note's entry) and 810 (step 4);
- the Agents part's README (dictation, its development install and publishing) and its notes 210, 211, 212
  (*Dictation*), 213 and 214;
- the audio extension's README.

The old ids stay only where they are history or the move itself. The tests that name them follow:
`test/manifest.test.js`, `installer/test/test_install.py`, and the Agents part's host tests and stubs.

## Flows

**A release.** The failures that matter: an audio change with no new version, and an Agentic Works version not raised.
`<V>` is the audio extension's version, `<AW>` Agentic Works'.

```
Releaser                make release                make release-publish               Marketplace           GitHub
    |                         |                               |                             |                   |
    |-- run ----------------->|                               |                             |                   |
    |                         |-- fetch tags ------------------------------------------------------------------>|
    |                         | [tag agentic-works-audio-v<V> exists: diff the audio and engine files against it]
    |                         | [they differ]                 |                             |                   |
    |<-- stop: "Agentic Works Audio changed since <V>; raise its version", and the files    |                   |
    |                         | [the same: dist/ has Agentic Works only; "nothing of the audio to publish"]     |
    |                         | [no tag]                      |                             |                   |
    |                         |-- is <V> listed? ------------------------------------------>|                   |
    |                         | [listed: stop, "on the Marketplace with no tag"; fixed by hand]                 |
    |                         | [not listed: copy the engine in, test, build both .vsix, check that the audio   |
    |                         |  one holds the engine and the recorder's libraries, no tests; note the commit]  |
    |<-- dist/ ---------------|                               |                             |                   |
    |-- run ------------------------------------------------->|                             |                   |
    |                         |                               |-- does release v<AW> exist? ------------------->|
    |                         |                               | [it exists: stop; nothing published]            |
    |                         |                               |-- vsce publish audio ------>|                   |
    |                         |                               | [fails: stop; no tag, no GitHub release]        |
    |                         |                               | tags agentic-works-audio-v<V> at HEAD, here     |
    |                         |                               |-- is <V> listed? (waits) -->|                   |
    |                         |                               | [not yet: stop; run it again shortly]           |
    |                         |                               |-- push the tag -------------------------------->|
    |                         |                               |-- gh release create v<AW> --------------------->|
    |-- Agentic Works .vsix, outside the Makefile ----------------------------------------->|                   |
```

(The last step is gone since 2026-12-11: *Releasing it*.)

**A machine with the old Perch Audio, after Agentic Works updates.** The failures that matter: the Marketplace out of
reach, and a new one that can't record.

```
Agents part (workspace)        VS Code (workbench)                 new audio (ui)        old audio (ui)      Marketplace
    |                                   |                                 |                     |                 |
    | [once in each window, a while after it starts]                      |                     |                 |
    |-- _agenticWorks.audio.available ->|                                 |                     |                 |
    |<-- command not found -------------|                                 |                     |                 |
    |-- _perch.audio.available -------->|------------------------------------------------------>|                 |
    |<-- answered ----------------------|<------------------------------------------------------|                 |
    | [dictation uses the old one meanwhile]                              |                     |                 |
    |-- installExtension -------------->|                                 |                     |                 |
    |                                   |-- fetch agenticworks.agentic-works-audio ------------------------------>|
    |                                   | [out of reach, or declined: logged; tried at the next window's start]   |
    |                                   |-- install --------------------->|                     |                 |
    |-- _agenticWorks.audio.available ->|-------------------------------->|                     |                 |
    |                                   |                                 | starts; the old one is installed,     |
    |                                   |                                 | so it leaves the old commands to it   |
    |<-- answered ----------------------|<--------------------------------|                     |                 |
    |                                   |                                 | [can't record itself: keeps the old one]
    |                                   |<-- uninstallExtension ----------|                     |                 |
    |                                   |-- uninstall seanahn.perch-audio --------------------->|                 |
    |                                   | [it is running: it stays until the window reloads; its recording goes on]
    |                                   | [fails, or finds nothing: logged; tried at the next start; nothing shown]
    |                                   |<-- notification, once ----------|                     |                 |
    |                                   | "Perch Audio was removed: Agentic Works Audio replaces it."             |
    |                                   |                                 | at the reload, the old one gone:      |
    |                                   |                                 | registers the old commands too        |
    | [later, from an older Agentic Works elsewhere, or standalone Perch:]|                     |                 |
    |-- _perch.audio.available -------->|-------------------------------->|                     |                 |
    |<-- answered ----------------------|<--------------------------------|                     |                 |
```

## Constraints

- The repo is public: no company names, and no earlier name of Agentic Works (`test/noOldName.test.js`).
- The Marketplace token is read from the environment only (`VSCE_PAT`), never written to a file in the repo and never
  printed.
- Publishing, tagging and pushing are Sean's step, `make release-publish`. Nothing in the build or the tests runs them.
- Tests never install or uninstall an extension on the machine, never touch the real `~/.vscode`, and never reach the
  Marketplace or GitHub: the workbench's commands, `vscode.extensions`, `vsce`, `gh` and origin are stubbed, as the host
  tests stub VS Code.
- Each new version has to work with the other one's version before it: the two update at different times. Their
  commands change only with a fallback, as here.

## My calls, for Sean to check

1. The new one starts at 1.0.0.
2. Its commands are `_agenticWorks.audio.*` and `agenticWorks.audio.chooseMicrophone`; its settings' section is titled
   *Agentic Works Audio*.
3. It answers the old commands too, whenever the old one isn't installed, for whatever still calls them: an older
   Agentic Works on another remote, a machine Settings Sync moved, standalone Perch. A later change decides when they
   go.
4. It removes the old one itself, when it starts and finds it, and only when it can record and transcribe; it says so
   once on the machine, in a notification.
5. Agentic Works installs the new one by itself when only the old one answers, once in each window and with no record
   kept, rather than waiting for VS Code's extension pack to do it.
6. The installer removes the old one without asking.
7. The Agents part's fallback to the old commands, and its install step, stay until a later release takes them out.
8. The release's tag is `agentic-works-audio-v<version>`. `make release-publish` checks that Agentic Works' own release
   is new before it publishes anything, tags the audio as soon as it is published, and waits until the Marketplace lists
   it before the GitHub release.
9. The publish takes `VSCE_PAT`, as today, else `--azure-credential`.
10. Standalone Perch's publish and install targets leave the Agents part's Makefile, since Perch isn't released from
    here, rather than being linked to this repo.

## Settled while planning (2026-12-05)

My calls, made while planning the build. The plan had the code-level names; it is deleted, and
`git show b0c23de:docs/superpowers/plans/2026-12-05-agentic-works-audio.md` reads it.

- **The release** is one script, `scripts/audio-release.js`, which the root Makefile runs three times: its check before
  `make release` builds anything, its build after Agentic Works' is built, and its publish in `make release-publish`
  after today's checks and before the GitHub release.
  - What changed since the tag: the extension's files and the engine's sources, between the tag and the working tree,
    with uncommitted and untracked files counted and ignored ones (the engine's copies, `node_modules`) not.
  - A new version is built only when those files have no uncommitted changes, and never with Perch Audio's icon, byte
    for byte: with that icon, a release stops and says so. Sean's pick replaced it on 2026-12-06.
  - The commit it was built from is written to `dist/agentic-works-audio-<V>.commit`.
  - The Marketplace lists a version when its answer names the id, in any letter case, with that version. Before a
    build, an error asking it stops the release; in the wait after a publish, an error counts as not listed yet. The
    wait is up to 15 minutes, asking every 30 seconds.
  - The tag goes to origin through GitHub's API (`gh api`), as the GitHub release does, and the release stops when
    origin has it at another commit.
  - **A run again after the publish**, the extension's files unchanged since its tag: nothing is published again, and
    the tag stays at the commit it was made at, even when HEAD has moved on (a commit of docs, say); origin gets it
    there. This changes step 2 of *Releasing it*, where the tag had to be at HEAD: a release cut short by the
    Marketplace's wait could otherwise go on only from that same commit.
- **Bringing the new one in**, in the Agents part: 20 seconds after it starts. What it did goes to its output channel:
  installed, and whether it answers yet, or couldn't be installed, and why.
- **The new one** takes the old commands all or none: when VS Code still has any of them, it takes none, and tries
  again when the extensions change. It logs to its extension host's log, as *Agentic Works Audio: …*: the old commands
  left to the old one, a removal skipped because it can't record or transcribe, a removal that failed. It keeps that it
  has said so under `replacedPerchAudio`. Its other messages: the setup's progress, *Agentic Works voice input*; the
  microphone picker, *Microphone for Agentic Works dictation*. Saved recordings are named
  `agentic-works-<time>-<device>.wav` (an older version's were `perch-<time>-<device>.wav`).
- **The installer:** removing the old one never fails its step. The step's line says it was removed, or that it is
  still installed and the new one removes it when it starts; a dry run shows the removal without making it. Its message
  when Agentic Works can't be installed names Agentic Works Audio among what VS Code fetches with it.
- **The id begins with Agentic Works' own** (`agenticworks.agentic-works-audio`): the root `make install`, which removed
  every `agenticworks.agentic-works-*` link, and the installer's helper, which took every such folder for an installed
  Agentic Works (to set the company's AI icon), now want a version after the prefix. The bar icon's watch and the
  installer's companion check already matched the whole id.
- **`make install-audio`** removes only links, named for the old or the new extension, in the user's own VS Code and
  code-server extension folders: an old one installed from the Marketplace is the new one's to remove. The Agents
  part's `package`, which builds a `.vsix` of that part's manifest and installs nothing, stays.
- **The icon:** four drafts for Sean to pick from, at least two not on the dark rounded square both other icons use.
  He picked D, on a dark circle (2026-12-06).

Built: branch feat/agentic-works-audio, merged locally into main in `b9faf88` (2026-12-06) and included in 1.1.38; the
plan's last commit: b0c23de.

## Settled while building (2026-12-05)

My calls, made while building, each with what it costs if it is wrong.

- **A command not found**, in the Agents part: a companion's command is missing when VS Code's rejection says "not
  found" (`command '<id>' not found`). Any other answer is an answer, an error too. If wrong: on a machine with only
  the new one, a handler whose own error says "not found" runs twice, and dictation says the companion isn't installed.
- **Dictation's messages** name Agentic Works Audio even when Perch Audio answered, as *The Agents part* says. If
  wrong: until the new one comes in, 20 seconds into the window, the silent-microphone message names a command the old
  one doesn't have.
- **"Once in each window"** counts from the Agents part's start: switching the part off and on brings the new one in
  again, in that window. If wrong: where the install failed or was declined, switching the part off and on asks again
  in the same window.
- **What bringing the new one in logs**, to the Agents part's output channel (*Perch*), is one of three lines:
  installed, and it answers; installed, but it doesn't answer yet, so the old one stays in use until a reload; or
  couldn't be installed, and why. Nothing is logged when the new one already answers, or when neither does. If wrong:
  a window with nothing to do leaves no line saying it asked.
- **The installer's Companions line:** the removal's text goes last, after `; `, and is the whole detail when nothing
  else was installed. A failed removal never fails the step. A dry run shows the removal and ends `dry run`. If wrong:
  a failed removal shows only in the text of a ✓ line.
- **`make release`'s build step** repeats the check's stops, so it builds nothing from a state the check would stop.
  If wrong: a second fetch of origin's tags, and for a new version a second question to the Marketplace.
- **The built `.vsix` is checked** before the commit it was built from is written (*Releasing it*). A new one that
  can't load its recorder or its engine keeps Perch Audio, but its commands are found, so the Agents part dictates
  through it. The two carry the same recorder and engine, so a new one that can't load them where the old one can is
  a bad build: the check stops it before it can be published, also for machines with only the new one, which no
  fallback in dictation could help. The rest is accepted: dictation goes on using the new one whenever its commands
  are found. If wrong: on a machine where the new one still can't load what the old one can, dictation through Agentic
  Works fails while a working Perch Audio stays installed, until a fixed version comes in.
- **The tag fetch** is `git fetch --tags --no-prune origin`, so a git config that prunes tags can never remove the
  local tag that a run again after the Marketplace's wait relies on. Git's own message is the stop's reason. If wrong:
  a tag deleted from origin by hand stays here until it is deleted here by hand too.
- **The release's checks against the Marketplace and the tree:** the clean-tree check before a new version counts
  untracked files, whatever `status.showUntrackedFiles` says. Each Marketplace request gives up after 30 seconds, and
  that counts as an error asking it: a stop before a build or a publish, and not listed yet in the wait after a
  publish. When the wait runs out and its last request failed, the stop says it couldn't ask the Marketplace, and why:
  otherwise an outage or a proxy would have it say that a version listed for months isn't listed yet. The release's
  own tests can't reach the Marketplace, GitHub or the network. If wrong: a Marketplace slower than 30 seconds stops a
  release, to be run again; and the wait's stop goes by its last request alone, so a passing failure at the end reads
  as an outage, though both stops say to run it again.
- **The icon fixture:** the release's test keeps a byte copy of Perch Audio's icon,
  `test/fixtures/perch-audio-icon.png`, so its "still has Perch Audio's icon" case keeps meaning the old icon after
  Sean's pick replaces `parts/agents/audio/media/icon.png`. If wrong: a 2.4 KB file in the tests.
- **The audio README's link to this note** is its address on GitHub (`blob/main`), not a relative link: vsce, when it
  packages the extension, joins a relative link from the repository's root, whatever folder the README is in, so on
  the Marketplace and in VS Code's details view a relative one leads to a 404. The README also says plainly that the
  extension replaces Perch Audio, and how, which it had said only through that link. If wrong: in a checkout, the link
  opens GitHub, not the file.

## Left to the builder

- The wording of messages this note doesn't give. The rest that was left here is settled (above): how the release
  check lists what changed, where the build commit is written, how long `make release-publish` waits for the
  Marketplace and how often it asks, when the Agents part asks, and where the new one logs.
- **To check in a real window:**
  - over Remote-SSH, `workbench.extensions.installExtension`, run from the workspace side, installs the new one on the
    user's machine, and it answers without a reload;
  - the new one's `workbench.extensions.uninstallExtension` removes the old one; a running old one goes on until the
    reload; and the old commands can be registered in the same window once the old one goes without running;
  - the Marketplace accepts the name, the display name and the icon (it did: 1.0.0, 2026-12-11);
  - the publisher-trust prompt, which VS Code may show on a first install from the `agenticworks` publisher: a decline
    counts as couldn't be installed, and is logged and asked again in the next window (machines that already have
    Agentic Works trust the publisher);
  - an install that resolves early: `workbench.extensions.installExtension` may resolve before the new one is
    registered, and then the re-ask says not yet, and the old one stays in use until a reload;
  - two windows at once: two windows starting together each install it, since no record is kept, and VS Code either
    combines the two installs, or the second fails and is logged in that window.
