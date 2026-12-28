# 280 — A big old transcript, trimmed to its last days

Back to [200](200-agents.md). The Agents README describes it under
[Names and past sessions](../../parts/agents/README.md#names-and-past-sessions).

Built on works4, 2026-12-23, from local main at `5513b199`, and merged locally into main in `68741674` and included
in 1.1.56, after a conversation with Sean the same day. The wait between two trims was built on trim-weekly, 2026-12-24,
from local main at `b0b4ba15`, and merged locally into main in `5798001f` and included in 1.1.57. What Sean said is
marked *(Sean)*; what I proposed and he agreed to, *(Sean, to my proposal)*; what I decided, *(my call)*, for him to
check.

## Why

Some tabs are one session used for months. Claude Code writes a session to one file,
`~/.claude/projects/<folder>/<id>.jsonl`, and only adds to it. After a compaction the model is sent a summary in place
of the older messages, but the file keeps them all, so it grows for as long as the session is used. Sean: "the
transcripts are huge, right? what's the best way to cut the size?" What he asked for, as it took shape:

- "something similar to CLAUDE_CODE_TRANSCRIPT_LOCAL_GC=1, 7 days maybe, and old transcripts get timestamp suffix so
  that we do not lose"
- "can this be part of agentic-works? and allow individual or company to opt in/out? maybe some ui toggle in the
  sessions sidebar?"
- "some transcript like for a jira ticket has minimum content and ppl may come back a month later. […] can we add size
  limit? so both size and days together"
- "the ask is not to cut to empty. the ask is to keep only 7 days worth. so maybe, 1. if the trasncript contains
  content that's older than 7 days. 2. if the file is big enough that we want trim off"
- "how do we control frequence of rolling over?", once it was built. Nothing did but the 5 MB below, so a session in
  heavy use left a dated file a day, or several.

## What it does

With the switch on, a Claude session whose file is **over 20 MB** and has **content over 7 days old** is trimmed as
its tab's process starts: with the first message after a window reload, or after opening the session again. What is
older moves to a file beside it, named for the last day in it. The session goes on, under the same id and in the same
tab, in a file with its last days.

```
in ~/.claude/projects/-home-me-work/

before   7c1e40a2….jsonl                          84 MB

after    7c1e40a2….jsonl                          21 MB: 7 days, and a little more
         7c1e40a2….jsonl.until-2026-12-08         64 MB: up to that day
         7c1e40a2….jsonl.until-2026-11-21.gz      an earlier trim's, zipped
```

- **Both limits together** *(Sean)*. A ticket's chat stays whole however old it gets, as it stays small. 20 MB is my
  call.
- **It is cut at a compaction** *(my call)*: the newest one over 7 days old. The model is only ever sent the last
  compaction's summary, the messages it kept and what came since, and all of that stays, so the agent sees exactly
  what it did. The file keeps its 7 days whole, and what goes back from there to the compaction it is cut at. A
  session with no compaction that old isn't trimmed.
- **Less than 5 MB isn't moved** *(my call)*. It waits for a later start.
- **It is trimmed again once there are 7 more days to move** *(Sean, to my proposal)*. So a session leaves a dated file
  a week at most, however much is said in it and however often its window is reloaded. The 7 are the setting's, and go
  by the days in the files' names. In between, the session's own file grows to about 14 days: at 10 MB a day, from some
  80 MB to 140, with 70 MB in each dated file.
- **A trim loses nothing.** However it goes, or stops, the session's file is whole: as it was, or trimmed, with what
  went from it in a dated file.
- **The tab says so**: "This session's transcript was 84 MB and is now 21 MB. What was said up to 2026-12-08 is in …".
  It says so too when a trim can't be done, and goes on all the same.
- **What reads a session's history reads its dated files too** *(Sean, to my proposal)*: [below](#what-reads-them).
- **Dated files stay as long as their session** *(Sean, to my proposal)*, and go with it.
- Sub-agents' transcripts, files of their own beside the session's, are left alone. So are Codex's.

### The switch, and who decides

It is at the foot of the Sessions list in the sidebar, above **Keep sign-ins in VS Code**
([note 140](140-sign-ins.kept-in-vs-code.md#switch)): **Trim transcripts**, one switch for all the person's Claude
sessions. Its words say on hover the size and the days it goes by, and open the three settings. They said both
themselves, "Trim transcripts over 20 MB to 7 days", until 2026-12-26 (works8, merged locally into main in `34fff687`
and included in 1.1.61): "too long, can we just leave trim scripts without over 20MB... part?" *(Sean)*. A session's
row says on hover how big its file is, and its dated files: "21 MB, and 2 dated files up to 2026-12-08".

| Setting | Default | Company file |
| --- | --- | --- |
| `agents.trimTranscripts.enabled` | `false` | `"trimTranscripts": { "enabled": true }` |
| `agents.trimTranscripts.days` | `7`, and never less | `"trimTranscripts": { "days": 14 }` |
| `agents.trimTranscripts.megabytes` | `20`, and never under 5 | `"trimTranscripts": { "megabytes": 50 }` |

- The person's own choice wins, then the company's file, then the default *(Sean, to my proposal)*. The three are
  tracked as [note 822](822-company.publishing-the-file.md) says, each alone, so **Publish** carries them too. A
  company can turn it on or off for everyone, but can't force it.
- **Off by default** *(Sean, to my proposal)*: other programs that read Claude Code's files, such as cost trackers,
  stop seeing what was moved.
- 7 days is the least, as the tabs' own cost estimates look back that far and read no dated file *(my call)*.
- The settings' scope is `application`, so a repository's own settings can't switch it on *(my call)*.

## How a trim goes

`trim` in `parts/agents/src/trimTranscripts.js`, called by `trimFirst` in `claudeAgent.js`.

```
 the tab                      trimTranscripts.js                 ~/.claude/projects/<folder>/
    |                                 |                                  |
 1  |-- a process is to start: ------>|                                  |
    |   trim its session?             |                                  |
 2  |                                 |-- over 20 MB, 7 more days to     |
    |                                 |   move, and a compaction that    |
    |                                 |   old? ------------------------->| <id>.jsonl
 3  |                                 |-- reads each line: where to cut, |
    |                                 |   and what must stay ----------->| <id>.jsonl
 4  |                                 |-- takes the session's lock ----->| <id>.jsonl.trim.tmp
 5  |                                 |-- what came before the cut ----->| <id>.jsonl.part.tmp
    |                                 |-- what stays of it, and the      |
    |                                 |   rest ------------------------->| <id>.jsonl.next.tmp
 6  |                                 |-- not written to meanwhile? ---->| <id>.jsonl
 7  |                                 |-- names the first for its last   |
    |                                 |   day -------------------------->| <id>.jsonl.until-2026-12-08
    |                                 |-- puts the second in its place ->| <id>.jsonl
 8  |<-- was 84 MB, is now 21 MB -----|                                  |
 9  |-- starts claude on <id> and tells it where the older part is       |
```

1. A tab's process starts with a message: the first after a window reload or after opening the session again, or the
   next one after the process ended or its key changed. Only then is no process of the tab's writing to the file. A
   new session has nothing to trim, and a copy, as it is made, leaves its original as it is.
2. Most sessions stop here. One under the size costs a look at its size. One trimmed before costs a look at the names in
   the projects' folders, until 7 days or more can go. Any other is read, but only lines that say they are a compaction
   are parsed. A transcript that is a link is the person's own arrangement, and is left alone.
3. The cut is at the newest compaction over 7 days old. Where a rewind took the conversation back to before it, the
   session can't be cut there, and an earlier one is tried. If the last words before the cut are from under 7 days after
   the newest dated file, it waits.
4. The lock keeps two windows off one session: the second leaves it alone. The file is looked at again once it is
   held.
5. Both files are written whole, and are on the disk, before anything else changes.
6. Written to since step 2, by a `claude` in a terminal, say: it is left as it is, for another time.
7. Two renames, with no wait between that look and them. A line another process wrote at that very moment went to the
   old file, still open here, and is added to the new one. When the second rename comes back as not done (no
   permission, say), the dated file goes again. After any other error it stays: a network disk can do a rename and
   lose the answer, and then it has the only copy. If that rename wasn't done after all, the session's file is whole,
   and is trimmed once there are 7 more days to move.
8. A note in the tab, with the dated file's path.
9. Claude Code goes on from the trimmed file. A mode, a model or an effort picked while it was trimmed is what the
   process starts with, and a Stop pressed meanwhile stops the turn as it begins.

**What stays from before the cut** is only what Claude Code still needs, each line as it was. After the cut, every
byte is as it was.

- The messages a compaction kept word for word, which it names, and the files' versions saved with them.
- A message that a later line hangs on.
- Of lines where the last of a kind is what counts, such as the title, the mode or the cost so far, that last one,
  unless there is a later one.
- Any line that adds to the ones before it, that this doesn't know, or that is torn.

## What the agent is told

The summary a compaction leaves tells the model to read the full transcript at the session's own file, which no longer
has the older part. So an agent whose session has dated files is told where they are: with the first message after a
trim, and after each compaction. They are hooks of the tab's own: `UserPromptSubmit`, once, and `SessionStart` with
`compact`. Claude Code runs the Agent SDK's `SessionStart` hook after a compaction, and not as a session is resumed
(seen in 2.1.321), hence the first of them.

## The dated files

**They are beside the session's own file**, under its name and the last day in them: `<id>.jsonl.until-2026-12-08`. No
name is ever taken over. 1.1.56 could make more than one of a day: the second has `-2`, and so on, and they are read in
that order. *(My call. I had proposed a folder of ours, `~/.claude/agentic-works/transcripts/`, and built that first; a
review of it is why it changed.)*

- What happens to a project's folder happens to them: archived, moved to another disk or deleted, it takes them along.
  In a folder of ours they looked like a deleted session's as soon as their project's folder was somewhere else, and
  went a week later.
- Claude Code leaves them alone: it reads, lists and deletes `<id>.jsonl` and a few other names of its own there (read
  in the 2.1.321 program). An agent may read them as it may its session's own file: that rule goes by the folder.
- They follow it. Claude Code moves a session's file to another project's folder when the session goes on there (`/cd`,
  or into a worktree and out again), and leaves these behind; within a day they are beside it again (below). Wherever
  they are, they are found by the session's id, in every project's folder, one that is a link to another counting once.
- A date alone is what someone's own copy of a session may be named for, hence "until". A file that isn't ours by its
  whole name, the session's id in full with it, is never read, moved or deleted.

**A copy of a session (⑂) gets them too**, under its own id: a copy has the older part nowhere else, and the
original's dated files go with the original. They are the same files under a second name, or copies where the disk
can't do that. They are looked for before the copy is made and again after it, as another window may be trimming the
session just then. A copy that can't be given them isn't made, and the window says why.

- **Fork from here** at an answer from before the cut, which is there because the compaction kept it, is refused, and
  says which file has what led to it. The session's file starts at that answer, so the copy would hold next to
  nothing.
- A copy that Claude Code makes itself needs none: it has what follows the last compaction, whether the session was
  trimmed or not. Those are `claude --fork-session` and a tab's own when another account's conversation is refused
  ([note 230](230-profiles.how-a-tab-connects.md#switching)), both tried with 2.1.321, and `/branch`, read in it.

90 seconds after a window starts, and then daily (`tidy`):

- **Each dated file is put beside its session's own file**, when Claude Code has moved that. It stays where it is when
  the other folder is on another disk, when more than one folder has the session, and while one can't be read, as that
  one may have it too.
- **Each is zipped**, to a file that is read back and compared before the original goes.
- **Those of a session that is gone are deleted, a week later.** Claude Code deletes a session not used for 30 days
  (`cleanupPeriodDays`), and its dated files follow. Once nothing else of the session is left in any project's folder,
  nor in one below it, where someone may have put it away, an empty `<id>.jsonl.no-session` beside them says since
  when. Whatever has the session's id in its name counts: its file, its folder, or what someone made of them, such as
  a zip or a copy. After a week of nothing they go, unless Claude Code, asked through the Agent SDK, knows the session
  all the same. While a folder can't be read, or there is no session at all, none counts as gone.
- What a stopped window left half written is cleared after a day.

A session deleted from the Sessions list takes its dated files with it at once, unless a file of that session is left
in a project's folder or below it: a copied project's own, say, or a backup. They are that one's too. Small files that
Claude Code leaves there itself don't count, and one in a folder that can't be read just then isn't seen. Uninstalling
Agentic Works leaves them all where they are, and one deleted by hand is only missing: the session goes on without it.

### What reads them

| Reader | What it does |
| --- | --- |
| A session's token table (`claudeSessionUsage`) | Counts every part; what is in two of them, once |
| The session that made a pull request (`findPrSession`) | Looks through every part, and answers with the session |
| The folder a session runs in (`recordedCwd`) | Takes the one its file is filed under, whichever part says it; else the first one said, in the oldest part |
| Moving a tab to Codex (`claudeThread`) | Has the whole conversation, across the cuts |

A tab's scroll-back needs nothing: it is what follows the last compaction, trimmed or not
([note 281](281-sessions.reading-the-end.md)).

## Not Claude Code's own cut

`CLAUDE_CODE_TRANSCRIPT_LOCAL_GC=1` is a switch of Claude Code's for sessions of the Agent SDK and `claude -p`. Read
in the 2.1.321 program, and tried: it cuts at the last compaction, after each one, in a file of 5 MB or more. So it
leaves minutes, not days, and it keeps nothing of what it cuts off. My first design used it, with the old file kept
under a second name; "the ask is not to cut to empty" *(Sean)* ended that, and it was never merged. While our switch
is on, a tab's process starts with Claude Code's off, so nobody who has set it loses what this keeps.

## Checked

- `trimTranscriptsLive.test.js` runs the bundled Claude Code, from the tab's own agent, on a whole session and on the
  same one trimmed, with a stand-in for the API and no network. The requests are the same but for the words that tell
  the agent of the dated file; the id is the same; no line is missing from the two files together, after another
  compaction too; the next process finds nothing to trim; the Agent SDK reads back the same messages; and a copy of
  the trimmed session goes on as a copy of the whole one does, with all that was said in it. How Claude Code reads a
  transcript isn't documented, so this is what says when a newer one does it otherwise.
- `trimTranscripts.test.js` has the Agent SDK make the copies, as what it writes in one isn't documented either.
- A throwaway program put this code through 15,600 random chains of 120 steps each: trims, moves between projects,
  copies, deletions, files zipped or put away by hand, folders that go away and come back, and the daily tidying. After
  every step, whoever had a file of a session found all of it, in order. The version before the last fixes lost some
  of one in half of the chains. 4,350 more, with the wait between two trims: the same, and the days in the names of a
  session's dated files were never under 7 apart.
- Half a year of made-up sessions, at 10 MB a day, went through the same code: 1.1.56's left 7 dated files a week, of 9
  to 12 MB, or 9 a week with four reloads a day, and the session's own file stayed at some 80 MB. Now it is one a week,
  of 70 MB, both ways, and the session's own file goes from some 80 MB to 140. At 3 MB a day, one a week of 21 MB where
  there were 3 of 7, and at 1 MB a day nothing changes: the 20 MB hold it back longer.
- A made-up session of 400 MB, on this machine: 0.6 s to trim to 52 MB, 0.1 s at most when there is nothing to trim;
  then 1.3 s to zip the part, 0.4 s for the token table, with the same totals, 0.2 s to look for a pull request in it,
  and 0.5 s to hand it over. None of it held the window up for over 14 ms. In the review's own runs a trim held it for
  66 ms at most, and for 0.39 s where the conversation had been rewound past 130 compactions.

## Known limits

- A session that was never compacted isn't trimmed, however big; one last compacted 20 days ago keeps those 20 days.
- A tab open for weeks is trimmed only after a reload. `claude` in a terminal trims nothing.
- Two trims can be less than 7 days apart, though the days in their files aren't: when the first one came late, just
  after the switch was turned on or after a break, in a session whose compactions are days apart.
- An answer from before the cut can still be in view in a tab that hasn't read its past back since. Forking from it is
  refused as above, or with "Message … not found in session …" when the compaction didn't keep it.
- The workflow phase in the footer comes from the last days only.
- Someone who moves a session's file out of the projects' folders by hand has to take its dated files along. Left with
  nothing else of the session, they are deleted a week later, as nothing tells that from Claude Code's own cleanup.
- For up to a day after Claude Code moved a session's file to another project's folder, its dated files are still in the
  first one: archiving one of the two folders just then leaves the other half behind.
- While a project's folder can't be read, the dated files in it are passed over: a copy made just then lacks them, and a
  trim doesn't wait for them. A session deleted from the list just then takes those in the other folders with it, though
  this one may have a file of it.
- On a home folder shared over a network, a session in use on two machines at once could lose what the other one was
  just writing as it is trimmed: such a disk can take a while to show it. Not tried.

## Later

- Claude Code deletes a session not used for 30 days, whatever this does, so a ticket's chat may be gone when someone
  comes back to it a month later. `cleanupPeriodDays` in its settings is the way to keep them longer. Not changed
  here: it is for Sean to say.
