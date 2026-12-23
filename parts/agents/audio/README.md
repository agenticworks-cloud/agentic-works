# Agentic Works Audio

Microphone capture for Agentic Works' dictation.

Agentic Works runs where your workspace is. Over Remote-SSH that is another
machine, which cannot reach your microphone. Agentic Works Audio runs on the
computer you sit at, records when Agentic Works asks it to, and either hands
the recording over for Agentic Works to turn into text, or turns it into text
itself and hands over the words. It does the latter when this computer has an
NVIDIA GPU (or `agents.voice.runOn` is `local`), with the same Whisper
engine Agentic Works has, set up once into `~/.local/share/agentic-works/voice` here
([note 131](https://github.com/agenticworks-cloud/agentic-works/blob/main/docs/notes/131-folders-under-one-name.md)
says where it and the other folders are).

It is installed with Agentic Works. On its own it does nothing.

- `Agentic Works Audio: Choose Microphone…` picks the microphone to record
  from. Bluetooth headsets are listed even while in their music profile; one
  is switched to headset mode for a recording and back after.
- `perchAudio.device` names it; empty uses the system default.
- `perchAudio.maxSeconds` is how long a recording may run, 180 by default.
- `perchAudio.saveRecordings`, a diagnostic: a directory on this computer
  where each recording is saved as a WAV, with a `transcripts.log` of what
  was heard when the words are worked out here. Empty, the default, saves
  nothing.

Meeting reminders: Agentic Works' Teams part can run on another machine, which
cannot raise a desktop notification here. When it has a meeting to remind you
of, it asks this extension to show it: a desktop notification with Join,
Snooze 5m and Dismiss (`notify-send` on Linux; macOS shows the text without
buttons), and, when the meeting is starting now and this window is focused, a
dialog with the same choices; when the notification is still out and you bring
a window forward later, the dialog shows then. Windows share
`~/.config/agentic-works/notify`, so a reminder shows once however many are
open. The first answer counts; a Join or Dismiss in a dialog still up after a
Snooze from the notification counts too, while the meeting is on, and an
answer in the dialog takes the notification down. Entries there older than two
days are dropped when the extension starts. Where no notifier is found, only
the dialog is used. An old libnotify without action support shows no
notification at all; the badge and the dialog still work. A notification
claimed by a window that closed before it was answered isn't shown again by
another window. The design, and the limits:
[note 313, Reminders](https://github.com/agenticworks-cloud/agentic-works/blob/main/docs/notes/313-teams.calendar.md#reminders-designed-2026-12-18).

Audio is held in memory only while a recording is in progress. Nothing is
written to disk, and nothing here reads workspace files.

Agentic Works Audio replaces Perch Audio (`seanahn.perch-audio`). Where both
are installed, it removes Perch Audio once it can itself record and
transcribe, and says so once. Where Perch Audio isn't installed, it answers
Perch Audio's commands too, for whatever still calls them.

The design, and how it replaces Perch Audio:
[note 260](https://github.com/agenticworks-cloud/agentic-works/blob/main/docs/notes/260-audio.md).
