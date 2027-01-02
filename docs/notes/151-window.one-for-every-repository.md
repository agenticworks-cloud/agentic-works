# 151 — One window, with every repository you check out in it

Back to [100](100-app.md).

*Built 2027-01-01 (branch `one-window`).*
Merged locally into main in `24ea06a1`
and included in 1.1.64.

*The file's place changed the same day, before any release (branch `window-file`): [no Codex chat can write
there](#costs).*
Merged locally into main in `e905bbb5` and included in 1.1.64.

Asked whether to build it as it was designed here, Sean said "do as you recommend". All of it is there.
[The company's command](#company) is in the company's own repository, and follows. What he said is marked *(Sean)*; what
I decided, *(my call)*. What building it has changed is [listed](#changed). It rests on VS Code 1.148, and its steps
were [tried](#tried) first in throwaway VS Codes, with a small extension standing in for Agentic Works and, where it
says so, with all of it.

## In short

A repository that you check out from Repos joins your window by itself. VS Code's Explorer, search, Source Control and
Go to File have it at once. Nothing loads again, and chats that are working go on. There is one window, also at the next
start.

For that the window has to be open on a *workspace file* and not on a folder. A window on a folder can't take a second
one: VS Code makes an untitled workspace of it, which loses the chats' tabs and comes back at every start beside the
window you asked for ([note 510](510-repos.design.md#add-to-window-2026-12-31)). A window on a file takes folders from
anywhere, and writes them into the file.

So a company's window, on `~/works` say, goes over to such a file once, by itself, as VS Code starts:
`~/works/.agents/works.code-workspace`. What is open in it comes along.

VS Code still asks whether you trust a repository's files as it joins, unless it is in a folder that you trust. After
**No** it stays out of the window.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [Goals](#goals) | And what this is not for |
| [The file](#file) | Where it is, and what is in it |
| [The window goes over](#over) | When, in which steps, and what if it can't |
| [A repository joins](#joins) | Which, and in which windows |
| [Trust](#trust) | VS Code's question, and what No means |
| [Out of the window again](#out) | |
| [The window's name](#name) | |
| [The company's side](#company) | The company file's `folder`, its command, and older versions beside newer ones |
| [What it costs, and what it opens up](#costs) | Memory, and what a Codex chat may write |
| [The flows](#flows) | Two diagrams |
| [Ways considered](#ways) | |
| [Changed while building](#changed) | |
| [Tried](#tried), [How it was checked](#checks) | |
| [Known limits](#limits), [In the code](#code), [Not now](#not-now) | |
| [For Sean](#sean) | The calls to look at first |

<a id="asked"></a>

## Asked

Sean, 2027-01-01, of **Add to Window**, which a checkout has needed since note 510:

1. "add to window button? but dun we always want a folder checked to be added?"
2. "i dun want secon vscode window. single one. but when i check out to for example /git/ directory, it needs the trus
   vscode dialog?"
3. "but if the folder was created through check out from icon, add to window shojld happen automatically, right?"
4. "not convinced that its vscodes behavior. with vscode workspace file, you cannot have folders in different places?"
5. Asked whether to design it so that each checkout joins his one window by itself: "yes".

To the fourth: you can. A window on a workspace file has folders from wherever they are. It is the window on a *folder*
that can't.

<a id="goals"></a>

## Goals

- **Goals.** A repository checked out from Repos is in the window, with no click but VS Code's own about trust *(Sean)*.
  One window *(Sean)*, whichever way VS Code is started. Nothing loads again as a repository joins. What is open comes
  along when the window goes over to the file.
- **Not.** A window on a folder that no company file names, in a VS Code of your own: it stays as it is, with Add to
  Window. Nor windows in a browser, over SSH or in a container. Nor a folder opened by name (`works <folder>`): that is
  asked for, and gets a window of its own *(my calls)*.
- **A failure, even if it works.** A second window. Tabs, chats, or text that was typed, lost on the way. A working chat
  stopped because a repository joined. A repository in the window that the user said No to.

<a id="file"></a>

## The file

`<folder>/.agents/<the folder's name>.code-workspace`, so `~/works/.agents/works.code-workspace` *(my call)*:

```
// The window of Acme Works: VS Code keeps here which folders are open in it.
{
  "folders": [
    { "path": ".." }
  ]
}
```

- **The folder itself comes first** and stays first. A new chat starts in the window's first folder. It is `..` here, as
  a path in the file goes from where the file is.
- **In the folder, as VS Code trusts that already,** with all that is in it. Anywhere else it would ask about the file
  too, and until then the window is in Restricted Mode, with Agentic Works off.
- **In its `.agents`, as Codex lets no chat write there** ([who can change the file](#costs)). Agentic Works makes that
  folder when there is none. What else is in it, such as skills, stays as it is.
- **VS Code keeps it from then on**: the folders that join and go, and whatever the user sets for the workspace. It
  leaves the comment as it is. The name in it is the company file's `title`, else "Agentic Works".

<a id="over"></a>

## The window goes over

Agentic Works does it as it starts, before any of its parts, so that no chat is taken up twice and no tab counts as
closed. All of these have to hold *(my calls)*:

1. The company file names the folder ([below](#company)), and the window is open on just that, by the same path.
2. It is a window of the app, on this computer.
3. VS Code trusts the folder, and had it open in an earlier run: what it keeps of the window is older than this run's
   folder for logs. On a Mac Agentic Works' installer may have opened the window just now, with trust for that window
   alone ([note 810](810-install.installer.md#which-options-a-window-gets)). The file would then come up in Restricted
   Mode.
4. **The window has only just been opened.** VS Code gives each window a folder for its logs, and that is no more than
   30 seconds old. After a reload, or a restart of the extensions, it is as old as the window. Then nothing moves: a
   program in a terminal lives through those, but not through this. Nor does VS Code write down a window's tabs at once.
5. **Nothing in it is unsaved**, by VS Code's own backups of the window (`Backups/<id>` in its data folder) and not by
   its tabs. As a window opens, an unsaved tab behind another one counts as saved. VS Code would then ask nothing, and
   the text would stay behind.
6. The profile it has is known, and can be named (step 3 below).

In every other case Agentic Works starts as it does today, and the next start of VS Code looks again. From the third on,
its output channel says why.

Then:

1. VS Code's store of this window is copied for the file, unless the file has one of its own already. That is where the
   tabs are, the layout, and what each extension keeps of the window, such as its chats: `User/workspaceStorage/<id>`. A
   file's id is the md5 of its path, in lower case except on Linux. `workspace.json` in it says whose it is, and is
   written anew. `vscode.lock` names the process that uses the store, and is left out. The copy gets its name once it is
   made. One that no window has used is made anew in a later run, as the tabs are others by then.
   - VS Code's own files, the tabs among them, have to be at rest. Copied while VS Code was writing, they are copied
     again, up to five times. After that the window stays on the folder.
   - Each folder in the store is an extension's, or one of VS Code's own. No more than 500 MB of them is copied, the
     smaller ones first and each try counted, as the window's start waits for it *(my call)*: 195 MB in 20,000 files
     took 1.1 seconds. One that is written to all the time is left out as well. Both are most likely an index, which its
     extension makes again. The output channel names what was left out, and the folder's own store still has it.
   - 30 seconds after its start VS Code deletes each folder beside the stores that isn't named as one. That clears away
     what a crash leaves of a copy. When it got at one that was still being made, that one isn't used, and the window
     stays.
2. The file is written, if it isn't there. It comes after the copy *(my call)*: once it is there, the next start may
   open it, and that must not find it without its tabs. One that is there is taken as it is, when the folder comes first
   in it. If another does, or it can't be read, as a link that leads nowhere can't, the window stays on the folder. So
   it does when nothing can be written in `.agents`, as when a file has that name, or when the folder itself is gone:
   that isn't made again.
3. VS Code is asked to open the file in this window: `vscode.openFolder` with `forceReuseWindow`, and with this window's
   own profile as `forceProfile`. Two to three seconds later it is there. With no profile given, the file gets that of
   the window used last and keeps it: on a Mac perhaps one without Agentic Works. Which profile a folder has is in VS
   Code's `storage.json`. VS Code takes one by its name, and makes a new one of a name it doesn't know. The name of its
   own profile, "Default", is another word in another language. So in a VS Code that isn't in English, a window in that
   profile stays on the folder when there are other profiles beside it *(my call)*. With none beside it nothing is
   given.
4. **If the file's window is open already**, VS Code brings that one to the front instead, and leaves this one alone.
   This one then closes itself. It goes by a record and not by the time that has passed: on a slow computer it would
   close the only window, and VS Code with it. A window on the file writes down that it is, with its own extensions'
   process, in Agentic Works' log folder of that window (`on-file-<process>.json`), and takes it away as it closes. VS
   Code keeps the log folders of one run together, so a record can only be of the same VS Code. It counts while its
   process runs. This one closes only when there is one half a second after VS Code was asked for the file.
5. **If it is still there after 10 seconds**, it looks for that record once more, as the two may have started together,
   and closes itself if there is one. If not, Agentic Works starts in the window as ever, and VS Code's next start tries
   again. Nothing is taken away: VS Code may still be on its way to the file.

The user sees the window load twice, once. Nothing else is said *(my call)*, but for a line in the output channel. The
folder's own store stays as it was, for an older version.

**Untitled workspaces from before** go into the file as well *(my call)*. Checkouts made them until 2026-12-31, and Add
to Window still does, in a window on a folder. VS Code opens each of them at every start, beside the window that was
asked for. This is for one in which the company's folder comes first, on the same conditions. One with a setting of its
own, or with a folder on another computer, would lose that and stays as it is *(my call)*. The others' folders are
written into the file, unless that is read-only: then the window stays. If the file is open, its window has them at
once. Two windows may write it at the same moment: 0.2 seconds later each looks whether its folders are there, and
writes them again if not. When the file's window is there, this one closes itself. Beside other windows it waits up to
10 seconds for that one, as that has the newer tabs; then, or alone, it goes over itself, with its tabs. VS Code would
ask whether to save such a workspace. So `window.confirmSaveUntitledWorkspace` is set to false in it, and in it alone:
VS Code then deletes it. If it stays after all, that is taken back.

<a id="joins"></a>

## A repository joins

- **Which:** what Repos has just checked out, in any of its ways, also when a checkout goes on after a restart; and the
  folder that **Create New Local Repo Folder…** has made, or has taken on because it was there already *(my call)*. A
  clone that is picked there is only pinned, as before. What joins comes after the window's other folders.
- **In which windows:** the one it was asked for in, when that is a workspace with a folder in it, saved or untitled. So
  also in a workspace of the user's own, over SSH and in a browser: there too nothing loads again. VS Code writes the
  folder into that workspace's file, by its path on this computer, so git shows a file that is kept in a repository as
  changed. A checkout writes down which workspace it was asked for in. When it goes on after a restart in a window on
  another one, it adds nothing. Nor does one that an older version began.
- **Not when it is there already:** a checkout inside one of the window's folders, in `~/works` itself for instance, is
  in the window as it is.
- **One at a time.** VS Code refuses the next folder until it has told of the last, which it does once its question
  about trust has its answer. The next one waits 3 seconds more *(my call)*: VS Code tells of a folder after a No too,
  and ends the extensions within two seconds. **Delete…** waits its turn as well, and takes out each of the window's
  folders in what it deleted. Before, it took out the first alone.
- **Any other window** stays as it is, with **Add to Window** in the repo's tab and the row's menu, as today.
- **Copies from before** don't join by themselves *(my call)*: there may be dozens. **Add to Window** adds one at once
  and asks nothing, as it does in every workspace already. It goes the same way, so a No there keeps that one out too
  *(my call)*.
- **No setting** *(my call)*: a folder goes [out again](#out) with one click.

<a id="trust"></a>

## Trust

As a folder joins, VS Code asks: "Do you trust the authors of the files in this folder? You are adding files that are
not currently trusted to a trusted workspace." It doesn't say which folder. It asks nothing when the user trusts the
folder, or one that holds it.

- **Yes:** it joins. Nothing restarts.
- **No** means that the repository stays out of the window *(my call)*. By itself VS Code would add the folder all the
  same. It would put the whole window in Restricted Mode, where Agentic Works is off, and open it so at every start. So
  Agentic Works takes the folder out again. It runs in such a window too, as far as it takes to say that it is off
  ([note 101](101-agentic-works.md#a-folder-vs-code-doesnt-trust-2026-12-24)). VS Code then trusts the window as before.
  The copy is on disk and in Repos, with **Add to Window**.
- **What a No costs:** VS Code restarts the extensions, so chats that are working stop, as with Restart Extensions. The
  tabs would then stand there with nobody behind them ([note 220](220-tab.ui.md)). So once the folder is out and the
  window is trusted, Agentic Works starts none of its parts but loads the window again *(my call)*, as Add to Window
  does in a window on a folder. About two seconds after the No it is as after any reload: each tab in its place, with
  its page and what was typed in it. A program in a terminal has gone on.
- **The tabs come along** because Agentic Works sees to it just before. VS Code keeps a tab over a reload only while an
  extension says that it gives tabs of that kind their pages back. The parts say so, and none of them runs in such a
  window. So Agentic Works says it for them.
- **How it knows which folder:** Repos puts each folder on a list before it asks VS Code for it. The list is in VS
  Code's store of that window (`joining.json`), so no other window goes by it. A folder stays on it as long as the
  question stands, and for 10 seconds after VS Code has told of it. In Restricted Mode the folders on the list go out,
  the last first, and only until VS Code trusts the window again: one before that may have had its Yes a moment ago. The
  window's first folder never goes. A window that VS Code trusts clears the list as it starts. Until then a folder also
  stays on it when somebody else has changed the window's folders while VS Code asked: the answer can't be seen then.
- **VS Code stopped while it asks:** it has the folder in its file by then. So after a computer was switched off with
  the question open, the window starts in Restricted Mode. The list is there, and the folder goes out.
- **When that isn't enough,** as VS Code refuses, or doesn't trust the window for another reason, the window says that
  Agentic Works is off, with its button for trust. So it does when nothing has come of it in 2 seconds. Once the user
  trusts the window there, it is loaded again as well.
- **When the list can't be written,** nothing joins by itself *(my call)*: a No would leave the window in Restricted
  Mode. **Add to Window** adds the folder all the same.
- **So as not to be asked each time,** the user can trust the folder that his checkouts are in, once: **Workspaces:
  Manage Workspace Trust**, then **Add Folder**. From then on all that is checked out there is trusted unasked. That is
  his to do: Agentic Works neither answers VS Code's question nor writes to its list *(my call)*.

<a id="out"></a>

## Out of the window again

- **Remove from Window** in the row's menu, where Add to Window is for a copy the window hasn't *(my call)*. For each of
  the window's folders but the first, which has neither: without that one VS Code starts the extensions again. Nothing
  restarts, and the copy stays on disk. The menu follows as the window's folders change. When VS Code refuses, a message
  says so, with the button again.
- **Delete…** takes the folder out of the window, and any other of the window's that was in it.
- **Gone by another way.** VS Code goes on listing a folder that was deleted or moved, and says nothing. Repos takes out
  those that it had added itself, as the window starts and at ⟳, when the folder is gone and the one that held it has
  something else in it *(my call)*: an empty one may be the place of a disk that isn't there. Which those are, it keeps
  in the window's own state. Others are the user's.

<a id="name"></a>

## The window's name

VS Code calls it "works (Workspace)", in the title too. Agentic Works goes on saying "works": in Sessions' list of the
user's other windows, and wherever it names a window (`windowName()`). It takes the file's name without its ending
*(my call)*: VS Code's "(Workspace)" is another word in another language. Over SSH the computer's name stays after it,
as a folder's window has it: "works [SSH: box]". An untitled workspace keeps VS Code's name.

<a id="company"></a>

## The company's side

**The company file** gets one more key *(my call)*. Without it nothing goes over, and older versions ignore it:

- `folder` (optional): the folder that the company's command opens, such as `~/works`. A value that is no absolute path,
  nor one from `~/`, is dropped with a note, and the rest of the file still loads.

**The company's command**, which opens that folder:

- opens the file when it is there, else the folder;
- writes the file as well when it makes the folder for the first time, so that a new computer starts on it;
- counts `.agents` as its own, with nothing but the file in it, where it looks at what is in the folder, before it
  trusts it for instance;
- takes a window on the file for the one on the folder, where it looks for that.

It is in the company's own repository. What it has to do goes into this one's README, under *For a company's installer*.

**Agentic Works' installer** opens the file too, when the folder given with `--folder` has it *(my call)*. On a Mac
where VS Code is open, it is the installer that opens a new computer's first window. With `--trust-folder` a setup
vouches for that folder, and trust is then off for the whole window, whatever is in it. So the file opens with it only
while it names nothing but the folder, as a new one does. Else the folder opens, as before *(my call)*.

**Older beside newer.** Either can be updated first:

| The command | Agentic Works | What happens |
| --- | --- | --- |
| older: names the folder | this one | VS Code closed: the folder's window goes over to the file as it starts. VS Code open: a second window, for two or three seconds |
| this one: names the file when it is there | older | The file isn't there: the folder opens, as today. It is, after a step back to an older version: the file opens, and **Add to Window** adds at once |
| none: started by its icon | this one | VS Code brings back its last window, the file's |
| any | this one, and a company file without `folder` | As today |

<a id="costs"></a>

## What it costs, and what it opens up

**Memory.** VS Code watches every folder of each repository in the window. Measured with real ones, each for 90 seconds
in a VS Code that takes 444 MB at rest:

| Repository | Folders | More memory | Processor |
| --- | --- | --- | --- |
| a big one, as checked out | 17,000 | 71 MB | 3 s |
| another, with its worktrees and packages | 85,000 | 387 MB | 6 s |

Linux lets a user watch a number of folders, 524,288 on this computer. An extension for a language may read a whole
repository as well, once it is in the window.

**What a Codex chat may write.** It may write in all of the window's folders ([note
710](710-permissions.per-folder.md#today)). So a chat started after a repository has joined may write there too, without
leaving its sandbox, and from the window's next start every chat may. For a Claude chat nothing changes: that goes by
the Permissions switches, whatever the window holds.

**Who can change the file.** VS Code takes what is written there at once: a folder, or a setting for the whole window.
With `/git` trusted, a folder in there joins unasked, and the Codex chats after it may write in it. A setting can say
that they run without a sandbox. So a Codex chat must not write the file, though it may write in the folder that the
file is for. Sean, asked whether to keep Codex out of it: "yes".

- **Codex keeps its chats out itself.** In each folder that a chat may write in, its sandbox leaves `.agents`, `.codex`
  and `.git` as they are, with all that is in them, and lets no chat make one that isn't there. It is documented, and
  was [tried](#tried). Agentic Works changes nothing in how it starts Codex. The rule is that program's own: the one
  that comes with OpenAI's extension has it too.
- **The folder's own settings** were another way, as a chat may write `.vscode/settings.json`. In a window on the folder
  they hold for the window. In one on the file VS Code takes from there only what is for files in that folder, and none
  of Agentic Works' settings about Codex is.
- **Not kept out:** a Claude chat, which may change it as its switches say, like any other file there; a Codex chat with
  full access, which is also what a person may have picked where Codex's sandbox can't start ([note
  210](210-agents.purpose.md#decision-log)); and a Codex that is in a folder above, such as the home folder, and
  doesn't have this one named to it. When VS Code asks about a folder and no repository is being checked out, **No** is
  the answer.
- **It is this file alone.** A Codex chat may write the rest of the folder, as it may in any folder it works in. That
  includes what other programs go by there, such as `.vscode/tasks.json` and Claude Code's `.claude/settings.json`
  ([note 710](710-permissions.per-folder.md#cover)).

**What a repository's own settings may do.** VS Code reads `.vscode/settings.json` in each of the window's folders, for
what is done in that folder. The secret check's settings count there ([note 212](212-agents.features.md)), so a
repository can switch the check off for the chats that work in it. That is part of what trusting a repository means, as
in a window of its own today.

**Links in an answer.** One that names a file by a short path, such as `README.md`, was looked for in the window's
folders, in their order. With several repositories there it could open another one's. So it is looked for in the chat's
own folder first, as the names of files in an answer were already *(my call)*.

**What stays.** A new chat starts in the window's first folder, and Sessions lists that folder's chats. No part but
Repos and Agents looks at the window's folders.

**Search by meaning** covers the repositories in Repos' workspaces already ([note 241](241-search.across-repos.md)). A
copy elsewhere is searched too, once it has joined.

<a id="flows"></a>

## The flows

**VS Code starts on the folder.**

```
 VS Code                          Agentic Works, as it starts                the disk
    |                                        |                                  |
    |-- a window on ~/works, its tabs ------>|                                  |
    |                                        |-- the company file's folder? --->|
    |                                        |-- the window's age, backups? --->| in VS Code's own folders
    |                                        |-- the file: folder first in it? >|
    |                                        | [one of these fails]             |
    |                                        |   starts its parts, as ever      |
    |                                        |-- the window's store, copied --->| unless the file's window was open once
    |                                        |-- .agents/works.code-workspace ->| unless it is there
    |<-- open the file, in this profile -----|                                  |
    | [no window has the file]               |                                  |
    |-- the window loads it, with its tabs ->| on the file                      |
    |                                        |-- its own record --------------->| gone as it closes
    |                                        | starts its parts                 |
    | [another window has it]                |                                  |
    |-- that one comes to the front          |                                  |
    |                                        |-- its record? ------------------>| half a second later
    |<-- close this window ------------------|                                  |
    | [neither]                              |                                  |
    |                                        |-- a record by now? ------------->| 10 s later
    |                                        | [yes] closes this window         |
    |                                        | [no] starts its parts, as ever   |
```

**A checkout.**

```
 the user         Repos                         VS Code                        Agentic Works, as it starts
    |               |                              |                                    |
    |-- Check Out ->|                              |                                    |
    |               | clones it; its row is there  |                                    |
    |               | [in the window already: no more]                                  |
    |               | [a window on a folder, or not the one it was asked for in:        |
    |               |  no more; its row has Add to Window]                              |
    |               | waits for the folder before it, if one is on its way              |
    |               | puts it on the window's list of those joining                     |
    |               |-- add it to the window ----->|                                    |
    |               |                              | [trusted already: asks nothing]    |
    |<-- do you trust its authors? ----------------| [not yet]                          |
    |-- Yes -------------------------------------->|                                    |
    |               |<-- the window has it --------|                                    |
    |               | 3 s later: the next one; 10 s later: this one off the list        |
    |               |                              |                                    |
    |-- No --------------------------------------->|                                    |
    |               |<-- the window has it --------|                                    |
    |               X ends, with every extension --|                                    |
    |               |                              |-- starts in Restricted Mode ------>|
    |               |                              |<-- takes the list's folders out ---| the last first
    |               |                              |-- the window is trusted ---------->|
    |               |                              |<-- keep the tabs, load it again ---|
    |               |<-- starts its parts ----------------------------------------------|
    |<-- the tabs are back; the copy's row has Add to Window                            |
```

<a id="ways"></a>

## Ways considered

- **The folder that holds all checkouts, as one folder of the window.** Each checkout is in it at once, with one
  question about trust. But so is everything else there: `/git` on Sean's computer has 154 folders with 292,000 in them,
  more than half of what Linux lets him watch.
- **Links in `~/works` to each checkout.** VS Code's Source Control and its watching don't follow links, and each file
  has two paths.
- **The untitled workspace, kept.** VS Code can't save one as a file without its dialog. By then the window has loaded
  again and the chats' tabs are gone.
- **The company's command does it**, while VS Code is closed. Text that isn't saved could come along as well. But who
  starts VS Code by its icon never runs the command, and every company would have to write it.
- **A file in a folder of Agentic Works' own.** VS Code doesn't trust it: the window opens in Restricted Mode.
- **The file in the folder itself,** as it was first built. A Codex chat may write there. And in a window that stays on
  the folder, one in a browser say, VS Code offers to open a workspace file that it finds there.
- **Telling Codex to leave this one file alone,** by one of its permission profiles. It worked in all four versions that
  were tried. But OpenAI calls them beta; one takes the place of `--sandbox`, and with that of what the user has set for
  it (`[sandbox_workspace_write]`); and it would hold only for the chats that Agentic Works starts.
- **The folder's `.codex`** in place of `.agents`. Codex keeps its chats out of that as well. But it is where Codex
  looks for a project's own settings.
- **In every window on one folder.** That puts a file into people's folders unasked. The folder a company file names is
  one that its command has made.
- **Writing VS Code's list of trusted folders.** The question is there to protect from what a repository brings. The
  answer is the user's.

<a id="changed"></a>

## Changed while building

Each is in its place above; these are the calls that are new since the design was approved *(my calls)*:

1. The tabs are copied before the file is written, not after.
2. That the folder was open before is read from the age of what VS Code keeps of it, not from a record of Agentic Works'
   own. So the first start after an update can go over already.
3. A window on the file writes its record in its log folder, with no `VSCODE_PID`: the run's log folders are the same VS
   Code's, and VS Code clears them away itself.
4. A window in VS Code's own profile stays on the folder when VS Code isn't in English and has other profiles.
5. An untitled workspace with a setting of its own stays as it is.
6. The folders that are joining are on a list in the window's own store, not in one record for all windows. No window
   can take another's out, and with two in a row both are on it.
7. The next folder waits 3 seconds after the one before it has joined.
8. After a No the folders on the list go out the last first, and only until VS Code trusts the window.
9. Agentic Works itself keeps the tabs over the load after a No. The steps had been [tried](#tried) with tabs of an
   earlier start, and those VS Code keeps by itself.
10. **Add to Window** goes the same way in a workspace with a folder.
11. With nothing written down, nothing joins by itself.
12. With `--trust-folder`, the installer opens only a file that names nothing but its own folder.
13. Of the folders in the window's store no more than 500 MB is copied, and none that is written to all the time.
14. A folder that joined and is gone from the disk stays when the one that held it is empty.
15. The file is in the folder's `.agents`, where Codex lets no chat write ([who can change it](#costs)). First it was in
    the folder itself, and was left open to chats.

<a id="tried"></a>

## Tried

In VS Code 1.148 on Linux, each in an empty home. With a file's tab, an extension's page with words typed in it, what
that extension kept of the window, and a terminal:

- **Going over** with the store copied: all of it came along, the terminal as a new shell. Without the copy: nothing.
- **With something unsaved** in front, VS Code asked, and Cancel left the window where it was. Behind another tab it
  asked nothing, no extension saw it, and the text was missing in the file's window. The backups had it from the first
  line on.
- **A program in a terminal** ended, and lived through a reload.
- **The window's log folder** was 0.5 to 0.8 seconds old as the extensions started in a new window, and as old as the
  window after a reload and after a restart of the extensions.
- **The folder opened beside the file's window**, twice in one run: the file's came to the front, and the other closed
  itself half a second later, by the record. The record of a VS Code that had been killed counted for nothing: the
  folder's window went over.
- **Folders from elsewhere** joined the file's window, and were there at the next start, with the file named and with
  nothing named. The comment in the file stayed.
- **Trust.** The file in the trusted folder: no question. Each folder that joined: one. After No: Restricted Mode, the
  folder taken out by the extension, and the window trusted again at once.
- **All of Agentic Works**, with made-up accounts, at the branch `repo-tabs-back`: a file, a Teams chat with half a
  sentence typed, an email, a ticket, a repo's tab and a Claude chat were open. On the file, its store copied while VS
  Code was closed, all of them had their pages, and the half sentence. Then a repository was added and VS Code answered
  with No. With the window loaded again, all was there 1.5 seconds after it. Without that, the chat's tab kept the page
  from before, and the others came back one by one as each was in front for a second.
- **A folder that was deleted** stayed listed, with nothing said.
- **A profile**, as an install on a Mac uses, with a window of another profile used last: the file got that other one.
  With the profile given in the call it kept its own.
- **An untitled workspace** of the folder and a repository went over with its tabs, and VS Code asked nothing. Beside
  the file's open window it closed itself. Each time VS Code had deleted it, and the next start had one window.
- **Folders written into the file** joined its open window at once. VS Code asked about those it didn't trust.

In a browser (1.151's server): a window on the file took folders from elsewhere without loading again, and a second page
on the same file had them too. A window on the folder loaded again and had no tabs.

**What a Codex chat can do to the file,** in Codex 0.159, 0.171, 0.178 and 0.180 on Linux. Each time it ran as a chat's
turn does, with the folder as its own and as one added to it, and nothing was sent to a model:

- With the file there, it couldn't write into it, put another in its place, write it by a link, or move or delete it or
  the folder it is in, nor make a file beside it. With none there yet, it could make neither the file nor its folder,
  nor a link of that name. Codex's own tool for patches was refused too, and so was a command that asked to leave the
  sandbox.
- It could read the file, and write elsewhere in the folder.
- In the folder above, with this one not named to it, it could write the file.
- While a command runs in a folder that has no `.agents`, Codex puts an empty one there, and takes it away afterwards. A
  file written into it meanwhile stays.
- Where `.agents` is a link, the file is written where that leads. In such a folder Codex ran no command at all.
- On a Mac (macOS 26.4, Codex 0.180, by its `sandbox` command) the same was refused, in a linked `.agents` too, where
  the other commands did run. So were other capitals: `.AGENTS` is the same folder there.

<a id="checks"></a>

## How it was checked

- **Tests** for each condition of [going over](#over), for a copy that is large, cut off, or made while VS Code writes,
  for the records of open windows, for untitled workspaces, and for the company file's key. Then for which folders
  [join](#joins), and in which windows; for two in a row; for what VS Code refuses or gives up, or somebody else changes
  meanwhile; and for each step after a [No](#trust). One asks the Codex in Agentic Works whether a chat can write the
  file (`codexWindowFile.test.js`). With the file in the folder itself the answer was yes.
- **The whole Agentic Works in a real VS Code** (1.148, and again in 1.151.1, on Linux), with made-up accounts. All of
  it was done once more when the file had its place in `.agents`:
  - A file, a Teams chat with half a sentence typed, an email, a ticket, a repo's tab, a Claude chat and a terminal were
    open. VS Code was started again on the folder, as an older command does. There was one window, on the file, with all
    of them, each with its page, and the half sentence. So it was at the next start on the folder, and at one on the
    file. Agentic Works was there after 3.7 seconds, and after 1.3 on the file.
  - The older command, twice, while the file's window was open: a second window for 2.1 seconds, in which nothing
    started. The file's went on as it was. Both asked for at once: one window in the end.
  - Text that isn't saved, in front and behind another tab: the window stayed on the folder, with the text. Once it was
    saved, the next start went over.
  - An untitled workspace beside the folder's window, and one alone: one window on the file, with the folders of both,
    and no untitled workspace left.
  - A window on another folder, and one with none: as ever, and nothing said.
  - The folder's own `.vscode/settings.json`, with Codex's sandbox off, another program for Codex, and the secret check
    off: in the window on the folder each of them counted, in the one on the file the secret check's alone.
  - Two profiles: Agentic Works in one of its own, as on a Mac, and a window of VS Code's default used last. Then the
    folder asked for with the profile; or nothing asked for, and both windows back by themselves. And the other way
    round: Agentic Works in the default, and a window of a profile of the user's own used last. Each time the file had
    the profile of the folder's window, and its tabs, also at the next start.
- **The same with VS Code's trust on,** the window's folder alone trusted, and a chat in Claude Code itself that was
  answering meanwhile (a stand-in for its service):
  - Two repositories checked out, one right after the other, and Yes to both. The second question came 3 seconds after
    the first Yes. Each tab kept its page, the extensions ran on, and the chat ended its answer. At the next start there
    was one window with all three folders, and nothing was asked.
  - No, after 14 seconds: the window was back two seconds later without the folder, trusted, and nothing of it was in
    the file. All was as after a reload by hand, which was tried beside it: the tabs in their order, half a sentence in
    a Teams chat, the repo's tab, the terminal. The chat had stopped. Then **Add to Window**, and No again; then Yes.
  - Yes, then No: the first stayed, the second went out.
  - VS Code killed while it asked: started again, the folder went out.
  - **Delete Local Copy…** of a copy with two of the window's folders in it: both went. One deleted by hand: gone at ⟳.
  - **Remove from Window**, then **Add to Window** in the same menu: out of the window and of the file, then in both
    again, with nothing asked. The tabs, their pages and the chat went on.
- **On a Mac** (macOS 26.4, VS Code 1.151.1, Apple's own processor), with the file in `.agents`: all of that once more,
  in a throwaway VS Code with a home of its own, which macOS's sandbox kept from everything else there. It showed the
  same. Agentic Works was there 5 to 6 seconds after the start when the window went over, and after 2 on the file. The
  Trash was out of the trial's reach. So **Delete Local Copy…** could only say that it couldn't put the copy there, and
  the window kept its folders. Deleted by hand, the copy went at ⟳.
- **In a browser** (1.151's server), with VS Code's trust on and a saved workspace of the user's own, its folder alone
  trusted. One repository checked out, and Yes: it was in the window, the extensions ran on, and each tab had the page
  it had before. Another, and No: the window was back 2.3 seconds later without it, trusted, with its tabs, half a
  sentence in a Teams chat and the terminal.
- **What the installer runs** on a Mac, tried on Linux beside an open VS Code: one new window on the file, trusted, with
  the note that Agentic Works is still being installed, and nothing asked. Without `--trust-folder`, and with another
  folder in the file: one window in Restricted Mode, with the note.

<a id="limits"></a>

## Known limits

- With something unsaved at every start, the window never goes over. Save it or close it once, and start VS Code again.
- The first time, a terminal comes along as a new shell, without the text it had: VS Code has taken that out of the
  window's store by then. At each later start it is there again.
- A question half typed in a chat's box is gone when VS Code starts again, as it is without this, and after a No.
- The path has to be the one in the company file: a window on a link to the folder, or, on a Mac, on the folder in
  another case, stays as it is. So does one on a disk that doesn't keep when a folder was made.
- After a No, chats that are working stop, and a second checkout that waited for its turn doesn't join: **Add to
  Window**. Should VS Code not load the window again then, Agentic Works starts in it after 5 seconds. A tab that came
  to the front meanwhile may stay empty until the window is loaded again.
- VS Code's question doesn't say which repository it is about. With two checked out at once, they are asked about in the
  order in which they were ready.
- An untitled workspace that goes into the file leaves its tabs behind when the folder's window has gone over first. Its
  chats are in Sessions.
- After a step back to an older version and forward again, the tabs opened in between stay with the folder's window, and
  their chats are in Sessions.
- Two VS Codes on the one file, the app and one in a browser say: a repository that joins in one comes to the other too,
  which asks about trust by itself. A No there leaves that window in Restricted Mode.
- The copy of the store, the age of the log folder, the backups and the window's profile rest on how VS Code names and
  lays out its own files, which it doesn't document. If that changes, the window goes over with no tabs, and the chats
  are in Sessions; or it doesn't go over.
- In a workspace VS Code reads only some of `.vscode/settings.json` in a folder. Settings for the whole window have to
  be in the file.
- Deleted by hand, the file is made again at the next start on the folder, without the repositories that had joined.
- A clone that an agent makes with git doesn't join. Nor does one that was made by hand: **Add to Window** is there for
  each, once Repos lists it.
- Not tried on Windows. How VS Code names the file's store there was read in its code. On a Mac not tried through a
  company's command, nor with Agentic Works' installer.

<a id="code"></a>

## In the code

- `src/oneWindow.js`: whether the window goes over, and how; the record of a window on the file. `activate` in
  `src/extension.js` asks it before anything else starts.
- `src/windowStore.js`: what VS Code keeps of a window in its own folders, and the copy of its store.
- `src/workspaceFile.js`: the file itself: where it is, and read and written with its comments and its layout kept.
  `parts/agents/test/codexWindowFile.test.js` asks the Codex in Agentic Works whether a chat can write it there.
- `src/company.js`: the key `folder`.
- `parts/repos/src/joining.js`: the window's folders, in and out, one change at a time; and which go out after a No.
  `joinRecord.js` beside it: the list of those joining.
- `src/off.js`: a window in Restricted Mode. After a No: the folders out, the tabs kept, the window loaded again.
- `parts/agents/src/extension.js`: the window's name (`windowName`), and where a link's file is looked for
  (`fileRoots`).
- `installer/agentic-works-install.sh`: what its window opens on (`window_on`).

<a id="not-now"></a>

## Not now

- Carrying unsaved text along.
- The same for a window in a browser.
- Offering it in a VS Code of one's own, where no company file names a folder.
- Repos offering the window's own folder first as the place for checkouts. What is checked out there is in the window,
  and trusted, already.
- A checkout asked for in another window joining this one.

<a id="sean"></a>

## For Sean

1. **Trust stays VS Code's question**, once for each repository outside the folders you trust. Trusting `/git` once ends
   it, and then whatever is checked out there is trusted.
2. **No means out of the window.** The window loads again, and chats that are working stop.
3. **Every checkout joins, big ones too.** The cost is in [the table](#costs).
4. **Codex chats may write in each repository that has joined**, but not in the file that says which folders the window
   has. A Claude chat may, as your Permissions switches say: [who can change the file](#costs).
5. **Two things you didn't ask for:** **Remove from Window**, and that the untitled workspaces of earlier checkouts go
   into the file too.
