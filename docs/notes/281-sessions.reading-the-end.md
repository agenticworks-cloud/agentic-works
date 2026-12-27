# 281 — A tab's past, read from the end of its file

Back to [200](200-agents.md). Built on works6, branch `tabs-load-fast`, 2026-12-27, from local main at `55810666`,
merged locally into main in `604fce9f` and included in 1.1.60.

## Why

Sean: "They take a while like more than 10 secs to load up in all tabs atm, any suggestion?" His window opens with nine
Claude tabs, whose sessions' files are 32 to 319 MB. Measured with 1.1.59: the first tab showed its past after
3 s and the last after 17 s, with 4.9 GB of memory at most.

A tab showed its past only once its file had been read whole, up to three times: by the Agent SDK's
`getSessionMessages`, for the words of Claude Code's notices, and for the workflow phase. But what the SDK shows starts
at the last compaction, 1 to 3 MB from the end of the file.

## What it does

**The transcript.** `readEnd` (`src/claudeEnd.js`) reads the last 4 MB of the file and gives those records to the SDK's
own `getSessionMessages`, as a session store that holds nothing else. So which messages are the conversation, and in
what order, is still the SDK's to say. The end is enough when what comes back

- begins at a record that nothing comes before (no `parentUuid`), nearly always a compaction (`compact_boundary`); and
- has in it every message that this compaction kept from before it (`preservedMessages.uuids`, or the first of an older
  one's `preservedSegment`), and another answer before the first of them. That one may be a part of an answer whose
  other parts the SDK adds.

If it isn't, the last 16 MB are tried, then 64 MB, and then the SDK reads the file itself, as before. That is so for a
conversation taken back to before its last compaction, and for a long one never compacted. A file shorter than what was
read is always enough. The notices' words come from the same records.

`preservedMessages.allUuids` isn't looked at: about half of those aren't in the file.

**The phase.** The skill that set it can be anywhere in the file, and Build's ledgers too, so its search does read
all of it. Three things keep that from being felt:

- The transcript is shown first; the phase follows. One session is read at a time, 4 MB at a time, so the window
  answers in between and little memory is held.
- What was found is kept with how far the file was read (`perch.phaseBySession.v1`, in the folder's own VS Code memory,
  the last 100 sessions). The next time, only what was added since is read. A Skill call whose result isn't there yet
  is where that reading begins.
- A hash of the last 1 KB before that place says whether it is still the same file. After a trim
  ([note 280](280-sessions.trim-transcripts.md)) it isn't, and the file is searched from its start, once.

Of what a skill was given, only the plan's file name is kept: the rest can be anything the user wrote.

A tab that has been on both vendors reads the phase of the Claude session it is on now; another's is read when the tab
goes back to it.

## Checked

Read only, on the 218 sessions of the machine it was built on, main's code against this:

| | Before | Now |
| --- | --- | --- |
| The same transcript, and the same phase | | 218 of 218 |
| Nine big ones together (133 to 320 MB), as when the window opens | 16.2 s, 3.2 GB of memory | 0.19 s, 0.2 GB |
| Every transcript, one after another | 32.5 s, phases included | 1.2 s |
| The biggest one, 319 MB (the SDK's part alone before) | 1.4 s | 0.02 s |
| Every phase, the first time | | 10.7 s |
| Every phase, the next time | | 0.05 s |

`claudeEnd.test.js` compares the two on made-up sessions with the SDK's own reader: messages kept near and far, an older
compaction, an answer in parts, a conversation taken back, one never compacted, a sub-agent's compaction, half a last
line. An update of the SDK that reads a session store otherwise fails there. The SDK marks session stores as alpha; if
it stopped taking them, tabs would go back to being slow, not wrong: it would read the whole file.

## Limits

- The first opening after the update searches every open tab's whole file for its phase, one after another, so the
  workflow pill of the last can take some ten seconds to appear. The transcripts don't wait for it.
- Moving a tab to Codex still reads the whole conversation (`claudeThread`): there it is all wanted.
