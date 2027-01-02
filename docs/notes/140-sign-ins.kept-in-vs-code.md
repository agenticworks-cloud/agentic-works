# 140 — A company's sign-ins kept in VS Code's storage, and only the next hour's token in a file

Back to [100](100-app.md).

A design, 2026-12-26, from a conversation with Sean on works8, who approved it the same day. Step 1 of [its
order](#changes) is built, on the branch `works8`, merged locally into main in `34fff687` and included in 1.1.61: the
keeper, the switch and the Jira part. Nothing of it shows until a company file says `keep`. Its plan is deleted; the
plan's last commit is `c2a4283e2` (`git show c2a4283e2:docs/superpowers/plans/2026-12-26-keep-sign-ins.md` reads it).

Step 5, Microsoft's sign-in, was designed anew on 2026-12-28, on the branch `works8`, merged locally into main in
`599e0b36` and included in 1.1.62: the company's tool [stays as it is](#front). That isn't built.

Step 3, the trial, began on 2026-12-31: a Linux computer and [a Mac](#mac) each keep [a real sign-in](#real), and
neither asked anything. How that was tested and what happened was written here on
the branch `keep-mac-tried`, from local main at `faacfc53`, merged locally into main in `def75c87` and included
in 1.1.64.

What Sean said is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. A fresh reader checked the
design, trials in a real VS Code settled the main thing that reader asked, and what was built was tried in one as well
([Tried, and only read](#tried)). It rests on the code at `58040a238` and on VS Code 1.148.0.

## In short

The tools a company lists in its company file, for Jira or Microsoft 365 say, keep their sign-ins in plain files in the
home folder. Each file holds two tokens. One works for about an hour (the access token). The other gets new ones for
months (the refresh token).

With this design Agentic Works takes the second one out of the file, keeps it in VS Code's storage for secrets, and
renews the sign-in itself. The file stays, with only the hour's token in it, and every program goes on reading it there.

It is an option *(Sean)*: a switch at the foot of the Sessions sidebar, off until it has been tried on a Mac. That began
on 2026-12-31, and the Mac [asks nothing](#mac). Jira comes first. Microsoft 365 follows once that has been tried, with
[its tool as it is](#front) *(Sean)*.

With it on, the user is asked nothing new. What gets worse: with no VS Code window open for an hour, these tools stop
until one is opened. Two rarer cases are [below](#worse).

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [Where each sign-in is today](#today) | And why the files can't simply move |
| [Goals](#goals) | And what this is not for |
| [The switch](#switch) | Where it is, what it says, and who decides |
| [How it works](#how) | The file, the keeper, taking over a sign-in, renewing it, two installs, turning it off, the order of its steps |
| [What gets worse](#worse) | No window open, and two rarer cases |
| [No new questions, case by case](#questions) | What the user sees |
| [What a tool has to do](#contract) | For whoever writes a company's tool |
| [A tool that stays as it is](#front) | Microsoft's: a program in front of it does the rest |
| [The company file](#company-file) | `connect.keep` and `keepSignIns` |
| [What it protects against](#protects) | And what it doesn't |
| [Ways considered](#ways) | And why the file stays |
| [The flows](#flows) | Three diagrams |
| [What changes, and in what order](#changes) | |
| [How it will be checked](#checks) | And what was tried so far, also [on a Mac](#mac) and [with a real sign-in](#real) |
| [Left to the builder](#builder), [Not now](#not-now) | |

<a id="asked"></a>

## Asked

Sean, 2026-12-26:

1. "tokens for ms ad, or jira, etc, atm, they are stored on local disk, right? let's discuss. can we store a key into
   vscode storage store and use the key to encrypt/decrypt? or, maybe store all the key files directly into vscode
   storage store?"
2. Told that the long-lived tokens could live in VS Code's storage, with other programs handed an hour's token: "but,
   will it ask user more often for the permission?"
3. Told no, and why, and offered this design with "no new questions for the user" as its rule: "yes".
4. Told what this note says, and asked whether an hour's token may stay in the file: "can we make it as an option?
   somewhere on a sidebar, maybe session, with a toggle switch? and turn it off by default for now, until we test it on
   mac?"
5. Asked whether to start building the switch, off by default and Jira first: "yes".
6. Asked whether the plan for that is what he wants, and whether subagents should build it, one part at a time:
   "subagent".

Asked what it should protect against most, he hasn't said. I took it to be the long-lived sign-ins lying in plain files
*(my call)*.

On 2026-12-28, about Microsoft 365, for which this design had wanted the company's tool changed:

1. "Microsoft 365 (Teams, email)? no, i dont want to change the mcp server".
2. Told that the sign-in then stays in its file: "Microsoft 365 stays in its file? we cannot move it to vcode secrte
   store? or use a enc/dec key?"
3. Told that it can move with the server as it is, with a program of ours in front of it, built after the Jira trial and
   under the same switch, and asked whether to put that here in place of changing the server: "yes".

<a id="today"></a>

## Where each sign-in is today

| Sign-in | Kept in | Read by |
| --- | --- | --- |
| A company's Jira, through its sign-in command | the file `jira.signIn.tokenFile` names | the company's Jira tool, the Jira part |
| Microsoft 365, through a company's tool | the file `teams.signIn.tokenFile` names | that tool, the Teams part, and Email through it |
| A token pasted for a company's tool | `~/.config/agentic-works/tokens/<id>`, with a copy in `~/.claude.json` | Claude Code |
| Anthropic and OpenAI keys, a gateway's key | files in `~/.config/agentic-works` ([note 212](212-agents.features.md#credentials)) | `claude`, `codex` |
| Claude's and Codex's own logins | their own files; on a Mac, Claude's is in the Keychain | themselves, and the usage meter |
| GitHub | the system's keyring where there is one, by `gh` | `gh`, Repos, Pull Requests |
| A typed Jira API token, Teams' own sign-in code | VS Code's storage already | the part itself |

All these files are readable by their owner only. This design is about the first two rows, the sign-ins several programs
share through one file. For the others, see [Not now](#not-now).

**Why the files can't simply move.** Sean's first idea, a key in VS Code's storage and the files encrypted with it, is
what VS Code's storage already is: a key in the system's own store (the Keychain on a Mac, the keyring on Linux), and
the values, encrypted with it, in VS Code's database. His second idea, everything in that storage, would stop the tools:
only VS Code's extensions can open it, and these files are read by programs that Claude Code starts, in a tab or in a
terminal. Something has to stay where those programs can read it. Here it is worth an hour instead of months.

<a id="goals"></a>

## Goals

- **No new questions for the user** *(Sean)*: no prompt, dialog or password box that wasn't there before
  ([case by case](#questions)).
- **No long-lived sign-in left in a file**, once it has been taken over.
- **What works goes on working:** Claude's tools in a tab and in a terminal, Teams, Email, Jira and Confluence, several
  windows at once, and one Microsoft sign-in for all of them *(Sean, [note 110](110-connections.md#design-shared): "one
  shared sign-in")*.
- **No sign-in lost** by the move, by an update, by being offline, or by turning this off again.
- **An option** *(Sean)*, off until the user turns it on, or the company does for its people. Without a company file, or
  with today's, there is nothing to turn on *(my call)*.

**Not goals:** the other rows of the table; keeping out a program that already runs as the user and knows where to look,
which only a Mac does ([What it protects against](#protects)); enforcing it on someone who turns it off.

**What would make it a failure:** people signed out because of it; a question that keeps coming back; a token in a
program's arguments, in a log, or in a message.

<a id="switch"></a>

## The switch

It is at the bottom of the Sessions list in the sidebar, under the one that trims old transcripts
([note 280](280-sessions.trim-transcripts.md)), and works as that one does. Its words are as few as that one's, which
Sean had shortened *(the words: my call)*:

```
 Trim transcripts              [▪  ]
 Keep sign-ins in VS Code      [  ▪]
 Kept: Jira, Microsoft 365
```

| The switch | The small line under it *(my call)* |
| --- | --- |
| Off | None |
| Just turned on | "From VS Code's next start" ([why](#lasts)) |
| On | "Kept: Jira, Microsoft 365", by the names the company file gives the tools |
| On, but something is in the way | What it is: "Waiting: the keyring is closed", "Waiting: no keyring answers", "Waiting: VS Code's storage doesn't answer", or "Not kept: Jira" |

On hover the small line says more: what to do about it, or why a tool's sign-in stays in its file, such as "Jira: its
tool is older than 0.3.0." When one is kept and another isn't, the line names the first and its hover the other.

- **Who decides:** the person's own choice wins, then the company's file, then the default, as with the switch above it.
  Off by default *(Sean)*.

  | Setting | Default | Company file |
  | --- | --- | --- |
  | `agenticWorks.keepSignIns` | `false` | `"keepSignIns": true` |

- **After the trial on a Mac** the company turns it on for its people in its company file, and whoever has set the
  switch by hand keeps their choice. Agentic Works' own default can stay off, since only a company file gives it
  something to keep *(my call)*.
- **It shows only where it can do something** *(my call)*: the company file names a tool that can do it, and the window
  is one the keeper works in ([The keeper](#keeper)).
- **Its words** open the setting. On hover they say what it does and what it costs: "The long-lived part of these
  sign-ins is kept in VS Code's storage, and their files hold only the next hour's token. With no VS Code window open
  for an hour, claude in a terminal can't use these tools until one is opened."
- The setting's scope is `application`: one switch for all of an install's profiles, as its storage is.

<a id="how"></a>

## How it works

### The file

```
 today                                      kept
 {                                          {
   "access_token":  "…",    an hour           "access_token": "…",       an hour
   "refresh_token": "…",    months            "kept_by": { "app": "Acme Works", "id": "…" },
   "cloud_id": "…", …       the rest          "cloud_id": "…", …         the rest, as it was
 }                                          }
```

It keeps its place, its name and its mode (600), and is always replaced whole, never half written. `app` is what the
user calls the program that keeps the sign-in (the company's `title`, or Agentic Works), for messages. `id` tells which
storage has the rest. A file with no `access_token` means signed out, as it does today. For [a tool that stays as it
is](#front) the kept file has an empty `refresh_token` as well (not built yet).

Only a JSON file with these two tokens under these names can be kept, as both tools write it. Any other stays as it is.
Where the file is a link, the one it leads to is replaced.

<a id="keeper"></a>

### The keeper

The keeper is a new piece of Agentic Works itself, not of a part, so it runs with the Teams and Jira parts off too
*(my call)*. For each sign-in it keeps one entry in VS Code's storage: the whole sign-in as the file had it, and the
file's path. It works only where all of these hold. Anywhere else the files stay exactly as they are today:

- the company file says the tool can do it ([The company file](#company-file));
- [the switch](#switch) is on;
- it is a Mac, or Linux with GNOME, the desktop that Ubuntu and Fedora come with *(my call: others when someone asks)*;
- on Linux, VS Code isn't set to its weaker store (`password-store`, in its `argv.json` or as it was started), which is
  no better than a file. An `argv.json` with a mistake in it counts as well *(my call)*: VS Code can leave one there
  itself as it starts, after it has read the file, and once the file is mended the weaker store is back;
- the window is on this computer: not a remote one (SSH, WSL, a container), and not VS Code in a browser;
- VS Code's storage is known to last.

It checks the others at each start before it opens the storage at all: VS Code deletes an entry that it can't decrypt,
and after a change to the weaker store that would be every one.

<a id="lasts"></a>

### Finding out that the storage lasts

Where VS Code finds no keyring, or a closed one, it keeps secrets in memory, and they go when it quits. It doesn't tell
an extension which of the two it does. So when the switch is turned on, the keeper first stores a mark, an `id` it makes
up, with nothing secret in it. It takes over sign-ins only when a later start of VS Code finds that mark *(my call)*.

One start is told from another by the number of VS Code's main process (`VSCODE_PID`), which all its windows share. Such
numbers come round again, so once a later start has found the mark, the mark says for good that the storage lasts
*(my call)*.

At each start the keeper looks for the mark first. One from an earlier start is all it needs. When there is none, on
Linux it asks the keyring whether it is open, which shows nothing. With the keyring closed, or when none answers, it
stores nothing, since that would bring up a notification of VS Code's, and it leaves every file alone until the next
start. This goes for all windows of that start, also when another program has opened the keyring meanwhile, as VS Code
asks for its key only as it starts *(my call)*.

With the keyring open and no mark, the keeper makes a new one, always with a new `id`. So a storage that was reset never
passes for the one that kept a file's sign-in. The mark stays when the switch goes off: turned on again, it acts at
once.

One notification is left *(my call)*: the keyring was closed when VS Code started, another program has opened it since,
and only then is the switch turned on, for the first time. The mark then brings up VS Code's own notification, once: the
other windows of that start don't store it again.

### What it does with what it finds

Every window looks at each file every 10 seconds. What the file and the storage hold decides:

| The file has | The storage has | The keeper |
| --- | --- | --- |
| a long-lived token | an entry, or none | takes it over: a sign-in just made, or the first day's |
| `kept_by`, with this storage's `id` | the entry | renews it when it is due |
| the same | no entry | writes the file with neither token nor `kept_by`: the sign-in is lost |
| the same, asked for by a path that the company file doesn't name: a link to it, or a copy | no entry under that path | leaves the file alone, and says that it can't be read *(my call)* |
| `kept_by`, with the `id` this storage had before it was reset | no entry | the same, once it is known to last again |
| the same | an entry: only the mark was lost | puts the whole sign-in back into the file, and takes it over again *(my call)* |
| the same | an entry it can't read just now | leaves the file alone |
| `kept_by`, with another `id` | an entry | drops the entry: another install has a newer sign-in |
| nothing, the file is gone | an entry | drops the entry: deleting the file signs the tool out, as today |
| the entry's own token, but no long-lived one and no `kept_by`: another program has rewritten it | the entry | puts the whole sign-in back into the file, and leaves it alone until VS Code's next start. A tool must not write the file, but no sign-in is to be lost by it *(my call)* |
| the same, with another token or none | an entry | drops the entry: that is how a tool signs its user out. Only when the last try couldn't write the file, as while the other program was writing it, does the sign-in go back whatever the token is: the entry is the newer one then *(my call)* |

An entry that can't be read just now is never dropped.

For each sign-in it keeps, it has a small record in Agentic Works' own folder in VS Code, with nothing secret in it: the
file's path, the storage's `id`, and when to try again. So it still knows its files when the company file no longer
names them, it can tell a storage that was reset from another install's, and its windows share what they know *(my
call)*. A kept file whose record has gone gets a new one: without it nobody would put that sign-in back.

Before it changes anything, it takes the file's lock and looks again. The lock is one per file, for all of the user's
windows and installs (in `~/.local/share/agentic-works`). For Jira's file it takes the Jira part's own lock as well, so
that a window still on an older version of Agentic Works stays out of its way *(my call)*. A lock older than 90 s is
taken over, as today: a laptop may have gone to sleep with it. So is one dated more than 90 s ahead, which is there when
the clock has been set back since *(my call)*. The keeper makes its lock new again just before a renewal, which may take
60 s. A VS Code that was killed in the middle of a renewal leaves its lock behind, and so does one that quit in a
renewal too slow to wait for. The next start then waits until the lock is old, up to 90 s *(my call)*: the token in the
file is good for some minutes more, and letting go of the lock earlier could have two windows renew at once.

### Taking over a sign-in

1. It stores the whole sign-in.
2. It waits 5 s, as VS Code writes its storage to disk a moment after it says so, and reads it back.
3. It writes the file without the long-lived token and with `kept_by`, but only if the file is still what it read. If a
   newer one has come meanwhile, it starts again with that.

Until step 3 the file has everything, so a crash loses nothing. The sign-in commands and tools stay as they are: they
write the whole sign-in into the file, as now.

### Renewing it

The keeper renews a sign-in when its token has 10 minutes left *(my call)*. That is before any reader of the file would
try by itself: the tools do at 5 minutes, the Jira part at 4, the Teams part at 1. The file's `expires_at` says when the
token ends (seconds since 1970), or else the token itself does (a JWT's `exp`). A sign-in with neither can't be kept,
and stays in its file. A part whose token was refused before its time asks for a renewal at once, though not twice in a
minute. One that asks while VS Code still waits for the keyring's password waits up to 20 s *(my call)*.

- **Microsoft:** the request the Teams part makes today, with the app and the tenant the file names (`client_id`,
  `tenant_id`; without them the sign-in stays in its file).
- **Any other service:** a command that the company names. It gets the whole sign-in on its standard input, and prints
  the renewed one, whole, on its standard output. Nothing secret is in its arguments or its environment. Its exit code
  says how it went: 0 is done, 2 is refused, 3 is that the service can't be reached, and anything else means that the
  command itself doesn't work. No answer in 60 s counts as 3 *(my call)*. A whole sign-in that it printed counts even
  when the command then doesn't end by itself: the service may take the old one no longer *(my call)*.

The renewed sign-in goes into the storage first. A second later the hour's token goes into the file, again only if the
file is still what was read. If the file has gone, the user has signed out; if it has a newer sign-in, that is taken
over. The second is for a crash *(my call)*: a new token in the file, while the disk still had the old sign-in, would
have the next start renew that one an hour later, too late for Atlassian. If another window has renewed the sign-in
meanwhile, as after a laptop's sleep, the answer is dropped and the other window's stays.

**When the service can't be reached** (offline, too slow, a proxy's page, an error on its side), the keeper keeps what
it has and tries again some 10, 20 and 40 seconds later, then after 1 and 2 minutes, then every 5 *(my call)*: a laptop
wakes up before its network does, every day, and Claude's tools wait only 20 s for a token. It does the same *(my call)*
when the file can't be written, with the renewed sign-in safe in the storage, and when this computer's clock says that a
token just given has ended already: the clock is wrong, and the token is used all the same. When the user presses
Refresh in the Jira view, or **Check all** on the Connections page, with a token that has ended or soon will, the keeper
tries at once.

**When the service refuses the sign-in,** nothing is destroyed *(my call)*. The keeper takes the token out of the file
and leaves `kept_by`, so the tools and the views say signed out, as they do today. It keeps its entry and tries again
after 5, 10, 20 and 40 minutes, then every hour, and at once when the user presses Refresh: some of Microsoft's refusals
pass, such as one for being outside the company's network. A new sign-in replaces the entry.

**When in doubt, the file** *(my call)*. Whenever the keeper has a sign-in in hand and can't keep it, it puts the whole
of it back into the file and drops its entry, and that sign-in is as it is today. That is so when storing fails or
doesn't read back, when the renew command is gone or doesn't work, and when another program has rewritten the file. It
then leaves that file alone until VS Code's next start.

**When VS Code quits,** or a window is reloaded, in the middle of a renewal, it waits for that up to 4 s *(my call)*; VS
Code gives an extension 5. The renewed sign-in then goes whole into the file, as what was just stored may not be on disk
yet, and the next start takes it over. A take-over that is still waiting is given up: the file has everything.

### Two installs of VS Code

Each install has a storage of its own: VS Code, VS Code Insiders, Cursor, a company's own copy. The one that takes over
a sign-in keeps it, and the others read the file, which is enough while the keeping one is open. When it is closed, the
others' Teams and Jira views say, beside their Sign In button: "This sign-in is kept by another VS Code on this computer
(Acme Works). Open that one, or sign in here." Signing in there makes that install the keeper. The line under the
others' switch doesn't mention such a sign-in *(my call)*.

A part waits up to 20 s before its view says so, as the other VS Code may be renewing the sign-in just then. When the
user pressed Sign In himself, or Refresh while signed out, the view says it at once *(my call)*.

**Sign In** in the view opens the company's own sign-in, in every case where only a new sign-in helps: this one, a
refused one, a closed keyring, a storage that can't be read. The Teams view's button does that today. The Jira view's
was built to do it for a kept file only; since later on 2026-12-27 it does it for any token file *(Sean;
[note 410](410-jira.design.md))*.

### Turning it off, and signing out

When the switch goes off, or the company file no longer says `keep` or is gone, the keeper puts every such sign-in back
into its file, and nobody signs in again. The switch acts at once; only the first time does turning it on wait for VS
Code's next start. While it is off, the keeper works only as long as it has a record of a sign-in to put back. So for
someone who never turns it on, nothing at all happens: no file is looked at, the storage isn't opened, and the keyring
isn't asked.

A window reads the company file once, when it starts, and acts on a change in it only then. So a window that was open
before the file said `keep` doesn't undo what a newer one has taken over. One that was open before `keep` was taken out
may take a sign-in over once more, and the next start of a window puts that right.

**Sign Out** in the Teams or Jira view does what it does today: it stops that view, and leaves the file and the tool
alone. Deleting the file, today's way to sign the tool out, still does that: the entry goes too, and so does what a
crash may have left of a file that was being written.

<a id="order"></a>

### What it writes, and in what order

The newest sign-in is written to its next place before it goes from its last one. So wherever the keeper is stopped, the
next look goes on from what is there *(my call: the order and the waits)*. S1 is the sign-in there was, S2 the renewed
one.

| What it does | Written last | The file has | The storage has | The next look |
| --- | --- | --- | --- | --- |
| Taking over | the record | S1, whole | nothing, or an older one | takes it over |
| | the storage; it waits 5 s | S1, whole | S1 | takes it over |
| | the file | S1's token | S1 | does nothing until it is due |
| Renewing | nothing yet, but the service has given S2 | S1's token | S1 | renews S1 again: [the one weak moment](#checks) |
| | the storage; it waits 1 s | S1's token | S2 | puts S2's token into the file |
| | the file, then the record | S2's token | S2 | does nothing until it is due |
| Refused | the file, then the record | no token | S1 | tries again when it is time |
| Putting back | the file | S1, whole | S1 | deletes the entry |
| | the storage; it waits 1 s | S1, whole | nothing | deletes the record |
| | the record | S1, whole | nothing | does nothing |

The last wait is for a crash as well: VS Code writes a deletion to the disk some 0.2 s later. An entry that a crash
brings back is known by its record alone, so the record goes last.

### What may change while it waits

It waits for the lock, for the storage, for the command, and for the pauses above. Meanwhile the user, a tool, another
window or the switch may change anything. So after each wait it looks again before a step that can't be undone *(my
call)*:

- **The file** is replaced only if it still has the text that was read, and one that needs no writing is read once more
  for that. Whether a whole sign-in found there is a new one is told by both its tokens, as a service may give the same
  hour's token again beside a new long-lived one.
- **The switch,** turned off while a sign-in is taken over: the take-over is given up. In a renewal, the next look puts
  the sign-in back.
- **The lock** may be another window's by now, as after a laptop's sleep, and that window may have done all its work.
  The keeper asks whether the lock is still its own before each step that could undo that. An answer with no sign-in in
  it, such as a refusal, counts only while it is, and only while the file has no token that is new to the keeper. Else
  it may tell of an old sign-in, and a newer one is there.
- **A renewed sign-in** waits for no lock, as nobody else has it. It goes into the storage unless another window's newer
  one is there, and it takes the old one's place wherever that is by now, since the service soon takes the old one no
  longer.
- **The storage:** an answer that hasn't come in 20 s counts as a failure.
- **The clock,** set back: a gap that would then last longer than it should is over.

<a id="worse"></a>

## What gets worse

With the switch on:

1. **No window open for an hour.** The keeper runs in a VS Code window. With none open, the token in the file runs out,
   and `claude` in a terminal can't use the tool. The tool says why: "The sign-in is kept in Acme Works, which hasn't
   renewed it. Open Acme Works and try again, or sign in again." Once a window opens, the token is renewed within
   seconds, and the same `claude` goes on without a restart.

   Today the tool would renew the sign-in itself. This has to get worse: whatever can renew a sign-in with no window
   open can do it only by reading the long-lived token outside VS Code. Someone who runs `claude` on a schedule, or
   never opens VS Code, leaves the switch off.
2. **On Linux, closing the keyring's password box.** After a login with a fingerprint, or an automatic one, the keyring
   is closed, and VS Code asks for its password when it starts. It does so today, whatever Agentic Works does. Closing
   that box is harmless now. For someone whose sign-ins are kept, the tools and the views then stop within the hour. The
   views say so: "Your sign-in is in the computer's keyring, which is closed. Restart VS Code and enter the keyring's
   password, or sign in again." Someone who always closes the box never gets here, since with the keyring closed nothing
   is taken over.
3. **The storage gone or out of reach:** the keyring reset, VS Code set to its weaker store or started on another
   desktop, Agentic Works uninstalled with the switch on, or an older version of it put back. The user signs in again.
   Where Agentic Works can tell, the views say: "Your sign-in is in VS Code's storage, which can't be read. Restart VS
   Code, or sign in again."

[A tool that stays as it is](#front) costs two small things more, which are told there.

<a id="questions"></a>

## No new questions, case by case

| When | What the user sees |
| --- | --- |
| Turning the switch on, the move, and every renewal | Nothing but the small line under the switch |
| A Mac | Nothing: VS Code reads its own key from the Keychain without asking, also after an update of VS Code ([tried](#mac)) |
| Linux with GNOME, logging in with a password | Nothing: that opens the keyring |
| Linux with GNOME, logging in with a fingerprint or automatically | What VS Code shows today, at its own start: the keyring's password box. The design adds nothing to it |
| Linux with no keyring, or with another desktop | Nothing: the files stay as they are today |
| A remote window, or VS Code in a browser | Nothing: the same |
| Offline, or behind a proxy's sign-in page | Nothing new: the views say they are offline, as today |

On the Connections page a kept sign-in's details get a line: "Kept in VS Code's storage; the file has the next hour's
token at most." *(my call)* Nothing else shows that anything changed.

<a id="contract"></a>

## What a tool has to do

A tool that only reads the file needs no change while a window is open, since the token in it never runs out. To get by
with none open, and to take a file with no long-lived token for what it is, a tool must:

1. take a file with `kept_by` and an access token as signed in, though it has no `refresh_token`;
2. never renew that sign-in, and never write the file, except when the user signs in again: then it writes the whole new
   sign-in, without `kept_by`, as today;
3. when the token has 5 minutes or less left, or the service answers 401, read the file again and use the token in it;
4. when that one has ended too, look again once a second for up to 20 s, as a window may be renewing it;
5. then answer the call with "The sign-in is kept in Acme Works, which hasn't renewed it. Open Acme Works and try again,
   or sign in again.", with `kept_by.app` as the name, and keep running: the next call looks again. When the service
   refuses a token that hasn't ended, and the file has no other, it says that, and to sign in again, as today.

**A tool that writes a kept file all the same,** with only the hour's token in it, gets the whole sign-in back into the
file, once in a start of VS Code. The second time, or from a copy older than the last renewal, it costs the user a new
sign-in *(my call)*.

**An older copy of a tool** can go wrong in two ways:

- It may take a file with no `refresh_token` for signed out. `from` is for that ([The company file](#company-file)): the
  sign-in stays in its file until the newer tool is there.
- It may remember the long-lived token from its start, and use it after the keeper has. Atlassian, for one, then ends
  the whole sign-in ([note 410](410-jira.design.md)), so for such a service the company turns `keep` on only when no
  such copy is in use any more. A tool that reads the token from the file each time is safe. At Microsoft an older token
  can be used again: the copy writes a whole sign-in into the file, and the keeper takes that over.

**A tool that renews a whole sign-in itself** may be doing so just as the keeper takes it over *(found 2026-12-28)*.
Both then have the same long-lived token, and the keeper has it renewed a few seconds later. A service such as Atlassian
may end the whole sign-in when a token comes twice. The keeper takes no lock of a tool's, as each has its own kind *(my
call)*, so for such a service this is up to the company's two programs:

- The tool holds a lock of its own while it renews, and puts the renewed sign-in into the file, whole, before it lets go
  of it, though the file is a kept one by then.
- The renew command takes the same lock, and doesn't wait for it. While the tool has it, or when the file has a whole
  sign-in, the command asks the service nothing and ends with 3. The keeper then looks at the file again, and takes over
  what is there.

A gap of far less than a millisecond stays *(my call)*, between the keeper's last look at the file and its own writing
of it. A sign-in that the tool saves just then is lost, and the older token comes a second time some seconds later.
Atlassian allows that for 10 minutes.

<a id="front"></a>

## A tool that stays as it is

The company's Microsoft tool is an MCP server that won't be changed *(Sean)*. It falls short of
[the list above](#contract) in two ways. It takes a file with no `refresh_token` for signed out. And it reads the file
only as it starts, so it never sees the next hour's token. Both can be put right from outside: [tried](#tried) with that
server as it is. Not built yet; it belongs to [step 5](#changes).

**An empty long-lived token.** The kept file of such a tool has `"refresh_token": ""` beside its `kept_by` *(my call)*.
The server then takes the hour's token for a sign-in, and leaves the file as it is.

**A program in front of the server** starts it again with each new token *(my call)*. Agentic Works has a program like
it already, which hides the secrets in a server's answers ([note 722](722-secrets.mcp-answers.md#front)). This one is
also an MCP server over stdio that starts the company's as its child and passes the messages on, and it changes none of
them. VS Code's own Node runs it, so `claude` in a terminal has it too, with no window open. It looks at the file before
each call of a tool, and the first row that fits counts:

| The server was started with | The file has now | The call |
| --- | --- | --- |
| a whole sign-in | a whole one, or it is gone | goes to that server, which renews the sign-in itself, as today |
| either | a kept one, with 6 minutes or less left | waits: the program looks again once a second for up to 20 s, and then answers in [the words of point 5](#contract). The next call looks again. The server itself refuses from 5 minutes on, and works through its calls one by one, so one may get to its turn a little later: hence 6 *(my call)* |
| either | a kept one, with the same token | goes to that server |
| either | anything else: a newer token, none any more, a new sign-in, a whole one since the switch went off | goes to another server, started now |

Another server gets the client's first messages again, and its answer to them goes to nobody. The one before ends once
it has answered what it was given, so a new token cuts no call off. Only the calls of the sign-in's own tool
(`connect.tool`) always go to the server that is there: it may have to remember the first one's code for the second.

**How it is put in front.** The company file says `"restart": true` in the tool's `keep`. While [the switch](#switch) is
on, Connect your tools registers the server with the program in front, as it does the filter, and moves an entry of its
own there at a window's start. The server's own entry comes back when the switch goes off, when the key goes, and when
Agentic Works is uninstalled. So with the switch off nothing changes here either.

Agentic Works itself writes the program's start script at each window's start. The filter's comes from the Agents part,
which may be off, and [the keeper](#keeper) works without it *(my call)*. Codex tabs aren't given this server yet
([note 823](823-company.servers-in-codex.md#not-now)); once they are, they need the program in front as well.

- **With the secret filter as well,** the filter is outside and this program inside *(my call)*. The filter then stays
  the same through every new server, and a window goes on holding the values it has hidden for it.
- **A window that doesn't keep this sign-in itself,** one of another install or in a browser, leaves such an entry
  alone, as long as the program it names is there *(my call)*. While the file is whole the program only passes messages
  on. Without it, the server would be signed out within the hour. When the program is gone, as after an install that was
  deleted by hand, the server couldn't start at all: then the window writes its own entry over it.
- **The keeper leaves the sign-in in its file** while Claude Code has the server with nothing in front *(my call)*. The
  switch's line then says "Not kept: Microsoft 365", and why on hover.

**What it costs,** besides one more small process for each session:

- What a server remembers from call to call goes with it, about once an hour. Microsoft's compares the mailbox's time
  zone with the computer's at the first calendar call, and where they differ it says so in place of an answer. Someone
  who travels sees that once an hour then, and not once a session.
- A program that starts the server with nothing in front is signed out of it within the hour, until it starts the server
  again. Another editor with its own list of servers is one, and so is Codex where the user has put the server in
  Codex's own settings.

**Not chosen:**

- **The file encrypted with a key** *(Sean asked)*. The server reads the file itself and can't decrypt it, and it would
  write a plain one at each renewal of its own.
- **A home folder of the server's own,** with a file of its own in it. The server goes by the home folder for which of
  the user's files it may attach, too: it would refuse those in Downloads, Desktop and Documents.
- **A program of the company's in front,** as one can be written for its Jira tool. Each company would need its own, and
  here one does for all.

<a id="company-file"></a>

## The company file

Two things, each of its own; the README's [For a company's installer](../../README.md#for-a-companys-installer) has
them among the file's other keys. The top-level `"keepSignIns": true` turns [the switch](#switch) on for the company's
people. `keep`, in a server's `connect`, says that a tool can do it. It is beside `doneWhen`, whose file is the one to
keep:

```json
{ "id": "acme-jira",
  "connect": { "kind": "command", "command": ["~/.local/bin/acme-jira-login"],
    "doneWhen": { "file": "~/.acme/jira.json" },
    "keep": { "renew": ["~/.local/bin/acme-jira-renew"] } } }

{ "id": "acme-microsoft",
  "connect": { "kind": "mcpTool", "tool": "login", "complete": { "complete": true },
    "doneWhen": { "file": "~/.acme/microsoft.json" },
    "keep": { "renew": "microsoft", "restart": true } } }
```

- `renew` (required): the command, or the word `microsoft`. When the command's program isn't there, the sign-in stays in
  its file. The company brings a program of its own for this rather than a new option of its sign-in command: an older
  sign-in command that doesn't know the option might start a sign-in instead *(my call)*.
- `from` (optional): the first version of the tool that does what [the section above](#contract) asks, compared with the
  version the tool's own server reports when it starts. The keeper learns that by starting the server for its first
  exchange, and remembers it until the program's file or its arguments change. A server that didn't start is asked again
  10 minutes later. The server has to be a program that the company file names by its path: one that `npx`, `uvx` or
  `docker` runs can't be asked. Only the numbers at the start of a version count, so 0.3.0-rc1 is 0.3.0, and a window
  starts a server for this at most once in 10 minutes *(my call)*. Older, or not known: the sign-in stays in its file,
  and the switch's line says why on hover.
- `restart` (optional, not built yet): `true` for [a tool that stays as it is](#front) and reads its sign-in only as it
  starts. Such a tool needs no `from` *(my call: the name)*.
- A bad `keep` is dropped whole, with a note in the log, as a bad `button` is. So is one with a key it doesn't know: a
  mistyped `from` must not take over the sign-in of a tool too old for it *(my call)*. A tool with no `doneWhen` file
  has nothing to keep, and of two tools that name one file the first one's `keep` counts.
- Until [step 5](#changes), `"microsoft"` and `restart` are dropped the same way, and the file that
  `teams.signIn.tokenFile` names stays as it is whatever its `keep` says: the Teams part can't live with a kept one yet
  *(my call)*. Only the user's own setting counts there, or its default: a repository's could else have a sign-in put
  back into its file.

<a id="protects"></a>

## What it protects against

| Who or what | Gets today | Gets with this |
| --- | --- | --- |
| A backup, a synced or copied home folder, a disk that isn't encrypted | a sign-in good for months | a token that has ended by the time anyone reads it |
| An agent or a script that prints the file, into a chat that is kept | a sign-in good for months | a token that ends within the hour |
| A program that sweeps home folders for token files | a sign-in good for months | a token that ends within the hour |
| A program running as the user that goes after VS Code's storage, on a Mac | a sign-in good for months | the same hour's token: the Keychain asks the user before it gives VS Code's key to another program |
| The same, on Linux | a sign-in good for months | no better: any program the user runs can ask an open keyring for the key |
| Another VS Code extension | a sign-in good for months | no better: VS Code doesn't keep its extensions apart |

The months are the services' own rule: a long-lived token ends after 90 days without use, and each use starts the 90
days again ([Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens),
[Atlassian](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/)). What the systems' keychains do and
don't do is [Electron's description](https://www.electronjs.org/docs/latest/api/safe-storage) of them.

**Two limits.** After each new sign-in the file has the long-lived token for some seconds, or until a window opens, and
it has it from a quit in the middle of a renewal to the next start. And copies made before the move stay good at
Microsoft, which doesn't end an old token when it gives a newer one: one in an old backup works for up to 90 days.
Atlassian ends the old one 10 minutes after it gives the new one.

<a id="ways"></a>

## Ways considered

| Way | What speaks for it | What speaks against it |
| --- | --- | --- |
| Leave it as it is | Nothing to build. The files are the owner's only, and many command-line tools keep theirs the same way | A backup, an agent that prints the file, or a program sweeping for such files gets a sign-in good for months |
| A key in VS Code's storage, the files encrypted with it *(Sean's first idea)* | A copied file is of no use | VS Code's storage is that already, and every tool would need the key |
| Everything in VS Code's storage *(Sean's second idea)* | Nothing on disk | The tools and the terminal can't read it, and stop working |
| Tools ask Agentic Works for the hour's token, as git does in Repos | Nothing on disk, not even an hour's token | Every tool has to learn to ask, each in its own language, and to find the right window. A program running as the user can ask too, so against one of those it gains nothing |
| Each program uses the system's keychain itself | Works with no window open | On a Mac, a program that didn't make the entry has to ask the user, and may have to again after each renewal |
| **The file stays, with the hour's token** (this design) | Tools change little. A terminal, a second install and several windows go on as today | An hour's token is on disk |

**Why the file stays.** In the conversation I had described tools asking Agentic Works for the token. Working it out, I
found that leaving the file in place gives nearly the same, with much less to change and to go wrong. The only
difference is a program that sweeps for files and uses what it finds within the hour. Asked about it, Sean wanted this
way as an option and said nothing against the hour's token, which I took for a yes. If nothing at all should be on disk
one day, asking can be added: the keeper, its storage and the renewing stay the same, and only the last step, the file,
changes.

<a id="flows"></a>

## The flows

### 1. A sign-in is taken over

```
 Sign-in command/tool        The file                Agentic Works (the keeper)              VS Code's storage
        |                       |                               |                                    |
        |                       |        [the switch is turned on, and all the conditions hold]      |
        |                       |                               |-- store a new mark --------------->|
        |                       |        [the next start of VS Code]                                 |
        |                       |                               |-- the mark? ---------------------->|
        |                       |                               |<-- there: the storage lasts -------|
        |-- whole sign-in ----->|                               |                                    |
        |                       |<-- read, with the lock held --|                                    |
        |                       |-- the whole sign-in --------->|                                    |
        |                       |                               |-- store it; wait 5 s; read back -->|
        |                       |                               |<-- the same -----------------------|
        |                       |        [the file is still what was read]                           |
        |                       |<-- hour's token + kept_by ----|                                    |
        |                       |        [a newer sign-in is in it: start again with that]           |
        |                       |        [storing fails: the file stays as it is]                    |
```

### 2. A renewal, with two windows open

```
 Claude's tool        The file          Window A             Window B          VS Code's storage      Jira or Microsoft
      |                  |                  |                    |                      |                      |
      |                  |    [the token has 10 minutes left, or a part's was refused before its time]         |
      |                  |                  |-- takes the lock   |                      |                      |
      |                  |                  |                    |-- waits for the lock |                      |
      |                  |<-- read ---------|                    |                      |                      |
      |                  |                  |-- the sign-in? -------------------------->|                      |
      |                  |                  |<-- the long-lived token ------------------|                      |
      |                  |                  |-- renew (for Jira, through the company's command) -------------->|
      |                  |    [renewed]     |                    |                      |                      |
      |                  |                  |<-- a new sign-in ------------------------------------------------|
      |                  |                  |-- store it ------------------------------>|                      |
      |                  |<-- hour's token -|                    |                      |                      |
      |                  |                  |-- gives the lock ->|                      |                      |
      |                  |<-- read: renewed already, no more to do                      |                      |
      |-- read --------->|                  |                    |                      |                      |
      |<-- the new token |                  |                    |                      |                      |
      |                  |    [the service can't be reached]     |                      |                      |
      |                  |                  |-- keeps everything; tries again after 10 s, then up to 5 min     |
      |                  |    [refused]     |                    |                      |                      |
      |                  |                  |<-- no -----------------------------------------------------------|
      |                  |<-- no token -----|                    |                      |                      |
      |                  |                  |-- keeps its entry; tries again after 5 min, then up to 60 min    |
      |-- read --------->|                  |                    |                      |                      |
      |<-- signed out    |                  |                    |                      |                      |
```

### 3. No window open for more than an hour

```
 You               Claude in a terminal     The tool             The file       Agentic Works      Jira or Microsoft
  |                         |                   |                    |                 |                   |
  |                         |                   |            [no window has been open for an hour]          |
  |-- "my open tickets?" -->|                   |                    |                 |                   |
  |                         |-- call ---------->|                    |                 |                   |
  |                         |                   |-- read ----------->|                 |                   |
  |                         |                   |<-- an ended token -|                 |                   |
  |                         |                   |-- reads again, once a second for 20 s: still that one    |
  |                         |<-- "… kept in Acme Works, which hasn't renewed it. Open Acme Works and try again, …"
  |<-- says so -------------|                   |                    |                 |                   |
  |-- opens Acme Works --------------------------------------------------------------->|                   |
  |                         |                   |          [it finds the mark, then the sign-in, in its storage]
  |                         |                   |                    |                 |-- renew --------->|
  |                         |                   |                    |                 |<-- a new sign-in -|
  |                         |                   |          [it stores that, then writes the file]          |
  |                         |                   |                    |<- hour's token -|                   |
  |-- "try again" --------->|                   |                    |                 |                   |
  |                         |-- call ---------->|                    |                 |                   |
  |                         |                   |-- read ----------->|                 |                   |
  |                         |                   |<-- the new token --|                 |                   |
  |                         |<-- the tickets ---|                    |                 |                   |
```

<a id="changes"></a>

## What changes, and in what order

| Where | What |
| --- | --- |
| The root: the keeper, new, and the setting `agenticWorks.keepSignIns` | All of [How it works](#how), [in seven files](#built). The parts reach the keeper as the service `signIns` (`src/services.js`): is this file kept here, renew it now, it changed; and what the switch's line says |
| `parts/agents/src/webview.js`, `extension.js` | [The switch](#switch)'s row, as the one that trims transcripts is made (`trimRow`, `chooseTrim`) |
| `src/company.js`, the README | `connect.keep` and `keepSignIns` |
| `src/companyChoices.js`, `src/publishCommand.js` | `keepSignIns`, one more choice that a company sets and Publish carries |
| `src/tools.js` | A sign-in in a terminal is done when the file has a new sign-in, not when the keeper has rewritten it meanwhile (`stamp`, `connectCommand`) |
| `src/mcpClient.js` | The server's version, from its first answer |
| `src/connectionRows.js` | The line in a kept sign-in's details |
| `parts/jira/src/auth.js` | A kept file: ask the keeper, which takes the lock, in place of running the refresh command. When another install keeps it: wait for the file, and then say so |
| `parts/jira/src/extension.js`, `http.js` | What the view says when there is no token to be had, and what its Sign In then does; and which token it was that Jira refused |
| `parts/jira/src/refreshLock.js`, new | The part's lock, out of `auth.js`, so that the keeper can take it too |
| `parts/teams/src/tokenStore.js` | The same; and it no longer writes a kept file |
| [The program in front](#front) of a server, new, and what writes, knows and takes out its entry: `parts/agents/src/mcpFiltered.js`, `src/claudeMcp.js`, `src/tools.js` | Starting the server again with each new token; `restart` in `keep`; the empty long-lived token |
| `src/publish.js` ([note 822](822-company.publishing-the-file.md)) | The renew command is listed among what must be on each laptop already, as the sign-in command is |
| `SECURITY.md` | That the keeper renews with the Teams and Jira parts off too, what it sends where, and how to stop it |
| The company's own | The renew command, which its installer brings; its tools' side of [the list above](#contract); `keep` in its company file. For Microsoft only `keep` |

In this order, each step of use without the next:

1. **The keeper, with `from`, the switch and the Jira part:** built, 2026-12-27. The switch is off, and shows nowhere
   until a company file says `keep`, so this can be released as it is. `from` is in it from the start: a version that
   knew `keep` alone would take over the sign-in of a tool too old for it.
2. **A company's Jira:** its renew command, its tool, and `keep` in its company file. From then on its people see the
   switch, still off. Done, 2026-12-28.
3. **The trial** *(Sean: "until we test it on mac")*: the switch turned on by hand, on one Linux machine and then on a
   Mac ([what to try](#checks)). Begun on both, 2026-12-31 ([what happened](#real)).
4. **On for the company's people:** `"keepSignIns": true` in its company file.
5. **Microsoft,** with [its tool as it is](#front) *(Sean)*, once the trial of step 3 has gone well: the Teams part,
   `renew: "microsoft"`, and the program in front with its `restart`, all of it here. Then `keep` in the company file,
   and the same trial. By then the switch may be on for everyone, so `keep` is first only in the company file of the
   computers it is tried on *(my call)*.

<a id="built"></a>

**The keeper's files,** all in `src/`:

| File | What it does |
| --- | --- |
| `keepSignIns.js` | Makes the keeper from the company file, the settings and where this window runs, and offers the service `signIns`. The words of the switch's line are here |
| `keeper.js` | Looks at each file, and takes over, renews and puts back, each with the file's lock |
| `keeperRules.js` | Decides which of these a file needs, and when to try again; and keeps the records |
| `keptFile.js` | Reads a sign-in's file, and writes it whole or kept |
| `keeperStorage.js` | Where VS Code's storage can be used and whether it lasts, and the entries in it |
| `renewCommand.js` | Runs the company's renew command |
| `toolVersion.js` | Whether a tool is new enough for `from`, and its renew command is there |

<a id="checks"></a>

## How it will be checked

For step 1 all of this was done by 2026-12-27, but for the last: that one is Sean's.

- **Tests of the rules** with a stand-in for VS Code's storage, temporary files and a clock of the test's own: each line
  of [How it works](#how), and each row of its table and of [No new questions](#questions) that code decides.
- **Two processes and one file:** one renewal, not two; a sign-in that comes in the middle of taking one over, or of a
  renewal, is the one that stays; a laptop that slept in the middle of a renewal, with the lock taken over meanwhile.
- **A crash at each step** ([the steps](#order)): VS Code killed between any two leaves a sign-in that works. The one
  weak moment is after the service has given a new long-lived token and before VS Code has written it to disk, one to
  two tenths of a second. The old one is then still in the storage. At Microsoft it goes on working, at Atlassian for 10
  minutes. So only a crash in that moment, with VS Code not opened again within 10 minutes, costs a sign-in, to Jira.
  Quitting VS Code in a renewal that takes longer than the 4 s it waits is the same moment. The other ways to lose one
  that were found need three rare things at once: a service that gives the same hour's token twice, say, a lock lost at
  that moment, and a window that stood still over a whole renewal by another. And there is [a tool that writes a kept
  file](#contract), which it must not.
- **A real VS Code** on a hidden display, with a home folder and a keyring of the test's own, as in the trials below. In
  each case the test looks for anything VS Code or the desktop shows.
- **The trial, for Sean:** the switch turned on on his own machine, then on a Mac: the next start of VS Code, a day's
  use, `claude` in a terminal with VS Code closed for more than an hour, a restart of the computer, an update of VS
  Code, and the switch off and on again. Anything that asks a question is a failure. Begun on both on 2026-12-31: the
  next start went well ([with a real sign-in](#real)), and the rest of this list is to come.
- **For step 5,** a stand-in server that reads its sign-in only as it starts: each row of [the table](#front), one call
  still running and two at once when the token changes, and the cases [the builder](#builder) is told of. Then the
  company's own server with made-up tokens, and the trial above with a real sign-in.

<a id="tried"></a>

### Tried, and only read

Tried on 2026-12-26, in VS Code 1.148.0 on Linux with GNOME's keyring, each with a home folder, a keyring and a hidden
display of its own:

| Tried | What happened |
| --- | --- |
| The keyring open | A stored secret is there at the next start and at the next login. Another window hears of a change after 0.2 s. Nothing shows |
| VS Code killed just after it said that a secret was stored | Gone when killed within 0.1 s, there from 0.2 s on |
| The keyring closed | VS Code shows the keyring's password box at its own start, also in a new home where no extension has ever stored anything. With the password given, the stored secret is there |
| The same, the box closed (it took three times) | Reading gives nothing and shows nothing. Storing brings a notification, and that secret is in memory only. The one stored earlier is there again at the next login with the keyring open |
| No keyring at all | Reading shows nothing. The first store brings the notification, and the secret is gone at the next start |
| Another desktop (i3) | The first store brings a dialog of VS Code's about the keyring |
| Asking the keyring whether it is open | An answer at once, and nothing shows |

What was built, tried on 2026-12-27 in the same VS Code, each case again with a home folder, a keyring and a hidden
display of its own. Company, tool, renew command and service were made up; the service gives a new long-lived token each
time and refuses an old one after 10 minutes, as Atlassian does.

| Tried | What happened |
| --- | --- |
| The switch pressed, with a sign-in in the file | "From VS Code's next start", after a reload of the window too, and nothing stored but the mark. At the next start "Kept: Jira" after 5.5 s, and the file has the hour's token alone |
| A token with 10 minutes left, two windows open | Renewed once, and both windows say "Kept: Jira". No program has a token in its arguments or its environment |
| A window reloaded in the middle of a renewal | Kept, with a new token, 3 s later |
| VS Code quit in the middle of one | The renewed sign-in is whole in the file, and the next start takes it over |
| The same, with a service that takes 9 s | VS Code ends before the answer is there. The next start waits for the lock left behind and renews after 86 s |
| VS Code killed in the middle of a renewal, and 0 and 0.1 s after the service's answer | The new sign-in is lost, and the old one still works: the next start renews it, after 90 s |
| The same, 0.3 s to 3 s after the answer | The new one is there at the next start, which has nothing to renew |
| VS Code killed at four moments of taking a sign-in over | The file has everything, and the next start takes it over |
| The service out of reach, and then refusing | Tried again 10 s later and 20 s after that, with the token left as it is. Back again: renewed about a second after Refresh in the Jira view, or **Check all** on the Connections page, was pressed, and at the next try when nobody presses anything. Refused: no token in the file, and a new sign-in is taken over |
| The switch off, and on again | The sign-in is whole in its file within a second, and gone from the storage after another. On again, it is kept after 5 s, with no restart |
| The file deleted | The entry goes. A new sign-in is taken over |
| A kept file rewritten by another program, with the same hour's token alone | The whole sign-in is back in the file within 5 s, "Not kept: Jira" says why on hover, and it stays so until VS Code's next start, which keeps it again. Rewritten with no token at all: the entry goes |
| A tool older than `from`, then a newer one | "Not kept: Jira", and why on hover. With the newer one, kept after a reload |
| A tool whose server doesn't start at first | "Not kept: Jira", and why on hover. Asked again after 10 minutes, and kept then |
| The keyring closed, and its password box closed three times | The box is VS Code's own. After it nothing shows but "Waiting: the keyring is closed", and nothing is changed or renewed. At the next login with the keyring open: renewed after a second |
| `password-store` `basic`, in `argv.json` or as an argument, and another desktop | No switch, and the file and the storage as they were. Without it again: renewed within 2 s |
| Two installs, the keeping one closed and opened again | The other never renews. Opened again, the first renews after a second. A sign-in made with the other alone open is kept by that one, and the first drops its own |
| **Sign In** in the Jira view, with the sign-in refused, kept by another VS Code, or behind a closed keyring | The view says why each time, and the button starts the tool's own sign-in within 2 s, once. The new sign-in is kept, by the VS Code it was made in; with the keyring closed it stays whole in its file. Sign In on the Connections page does the same, after 7 s |
| A company file with no `keep`, as they all are now, and the setting on | The same in every step as before this change: no switch, nothing stored and nothing written; the Jira part has the tool's own command renew the sign-in, and Sign In reads the file again. Since then it goes on to the tool's own sign-in where that is needed, tried the same way: it started after 1.3 s |

After each case nothing had been shown but VS Code's own box, no long-lived token was in any file but the sign-in's own
while it is whole, the logs included, and nothing had gone out to the network.

With a closed keyring, VS Code brings up its notice about the keyring today too, when the Teams part is on: as it
starts, that part asks VS Code for a Microsoft session, and VS Code's own extension for those then stores something. In
the trial that part was off.

The company's Microsoft tool as it is, tried on 2026-12-28 for step 5, with made-up tokens and no network:

| Its file has | What it does with a call |
| --- | --- |
| `kept_by`, an hour's token and no `refresh_token` | "Not logged in. Call login first." |
| The same, with an empty `refresh_token` | It goes to Microsoft with the hour's token, and leaves the file as it is |
| The same, and the file is gone once the server has started | The same: it doesn't read the file again |
| The same, with 4 minutes left | It tries to renew, can't, and says "Not logged in. Call login first." With a newer token in the file by then, the same server goes on saying so |

That it renews only when a call needs it is read in its source.

<a id="mac"></a>

#### On a Mac

Until 2026-12-31 it was only read, in VS Code's source and in documentation, that a Mac asks nothing. That day it was
tried on Sean's Mac (macOS 26.4, VS Code 1.151.1), with the code of 1.1.63 and a made-up sign-in. It ran over ssh, with
the Mac's screen locked and nobody at it. So a question would have had no answer, and the step behind it no result.

How it was tested, with scripts outside the repository:

1. **A VS Code of the test's own,** beside Sean's, which went on running. It is the same app, as that is the one the
   Keychain gives VS Code's key to without asking. It has folders of its own (`--user-data-dir`, `--extensions-dir`,
   `--shared-data-dir`) and runs in a profile, as Agentic Works does on a Mac. `open -n -g` starts it as the Dock
   would, also from ssh.
2. **The home folder is the real one,** as the user's Keychain is in it. So the rest of Agentic Works stays out, or it
   would write into the user's own settings. A small extension has the 22 files that the switch needs, as they were
   released, and gives the keeper a company with one tool. All that the keeper writes goes into the test's folders.
3. **The service is made up:** a renew command that gives a new long-lived token each time and refuses all but the
   newest. Its hour's tokens last 10 and a half minutes, so that the keeper renews each after 30 s.
4. **After each step the test looks for a question:** the Mac's password box (the program `SecurityAgent`, and at the
   end the Mac's log), and a notification or a dialog in the window, which it reads through the window's debugging port.

| Tried | What happened |
| --- | --- |
| The switch turned on | "From VS Code's next start", after a reload of the window too, and the file stays whole |
| VS Code quit and started again | "Kept: Jira" after 5.1 s, and the file has the hour's token alone |
| A token with 10 minutes left | Renewed |
| Quit and started again after that | "Kept: Jira" after 0.2 s, and renewed again half a minute later. The service takes only the newest long-lived token, so that one was in the storage |
| The switch off, and on again 0.3 s later | The sign-in is whole in its file within 0.1 s. On again, it is kept after 13 s, with no restart |
| The company's own renew command, with the made-up sign-in | It starts, with the Mac's own Python (3.9.6), and reaches the service, which refuses. The file has no token then, and the line goes on saying "Kept: Jira", as the entry stays for another try |

Nothing asked anything: no password box, no notification, no dialog. No long-lived token was in plain text in VS Code's
folders or logs. An update of VS Code brings no question either: its key had been in the Keychain since July 29, and the
VS Code that used it was installed on December 18.

The test changed one thing of the user's. At each start VS Code writes into `~/.vscode/argv.json` whether to send crash
reports, by its telemetry setting, and all of the user's VS Codes read that file. The test's VS Code had telemetry off.
The line was put back, and the scripts leave that setting alone now.

<a id="real"></a>

#### With a real sign-in

The trial of [step 3](#changes), with 1.1.63 and the company's Jira, begun on 2026-12-31 on Sean's Linux computer
(Ubuntu 24.04, VS Code 1.148.0) and on the same Mac. Each has a sign-in of its own.

| | On Linux | On the Mac |
| --- | --- | --- |
| The switch | Pressed by Sean | Turned on in the settings, over ssh |
| Kept | 8 s after the next start | 7 s after the next start |
| Renewed | A minute later, as the token had 10 minutes left, and every 50 minutes since | 50 minutes after the sign-in, with the screen locked |
| Jira, after the move and after a renewal | Answers in a Claude tab | Answers to the company's tool started by itself, as `claude` in a terminal starts it |
| Asked | Nothing | Nothing |

- **Closing a window isn't quitting.** On Linux one window was closed and opened again while another stayed open. VS
  Code had gone on running, so the line still said "From VS Code's next start", as it should.
- **Nobody had to be at the Mac for its sign-in.** The sign-in command waits for the browser on a port of its own
  computer. `ssh -L` led that port to the Linux computer, and the page was approved in the browser there.

Still to come, on both, is the rest of [the list](#checks). On a Mac also: a sleep, and a Mac whose Keychain has no key
of VS Code's yet.

<a id="builder"></a>

## Left to the builder

- For step 5: what counts as Microsoft's refusal. The rule of the Teams part's own sign-in (`refused()` in
  `parts/teams/src/deviceCode.js`), which passes over a proxy's page, rather than its token file's, which doesn't.
- For step 5: the name of [the program in front](#front), and how it hands over from one server to the next. A program
  that does so for a company's Jira tool met these in December 2026:
  - Some servers drop the call they are working on when their input closes, so it stays open until that is answered.
  - A new server that hangs as it starts holds up every later call. It gets a minute; then the call says so, the one
    before goes on, and the next call tries again. One that has ended already is told of in the same way.
  - What a server says before its first answer isn't that answer, and goes to the client.
  - Two servers number their own requests to the client alike.
  - A call that the client has cancelled isn't waited for any more.
  - When the server ends by itself the program ends too, or the client waits for an answer that never comes.

What step 1's builders chose:

- **A tool's version** is remembered in VS Code's own memory of the extension, beside its arguments and the size and
  dates of its program's files, for all windows and starts. A server that didn't start is asked again 10 minutes later.
- **The log's lines** begin with `Sign-ins:` and name the tool, what was done and why, such as "Sign-ins: Jira: its
  sign-in has been renewed". Of a command that failed they give the exit code and nothing it said.

<a id="not-now"></a>

## Not now

- **A token pasted for a company's tool.** It is in two plain files and can be good for a year, so it comes next. Claude
  Code can ask a command for a server's headers at each connection; that needs a design of its own.
- **Anthropic, OpenAI and gateway keys.** `claude` and `codex` read them from files or from their environment, also in a
  terminal, and such a key can't be swapped for an hour's token. So this way of doing it doesn't fit them.
- **Claude's and Codex's own logins.** Theirs to keep.
- **A newer tool for people who have the old one.** Agentic Works downloads a tool (`install`) only when it is missing.
  This was to come with a changed Microsoft tool, which isn't wanted now *(Sean)*. If a tool needs it one day: when its
  program is older than `from`, the keeper downloads the tag that the company file names, in the background, at most
  once a day, and puts it in the old one's place *(my call)*. A copy already running goes on as it is.
- **Nothing on disk at all,** and **Linux desktops other than GNOME:** when someone asks.
