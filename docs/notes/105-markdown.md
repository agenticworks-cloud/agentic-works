# 105 — Markdown files open rendered

Built, 2026-11-28, on the branch of notes [215](215-agents.changes.md) and [511](511-repos.changes.md), cut from 1.1.11;
released in 1.1.18. With Agentic Works installed, a `.md` file opens as its rendered page and not as its text. The word
**Edit** at the right of its tab row turns the same tab into the text editor, and **Preview** turns it back; VS
Code's own two icons beside the word, and Ctrl+Shift+V, do the same. Opening rendered is two defaults that Agentic
Works' manifest gives to settings of VS Code's, and each word is a command of Agentic Works' that runs VS Code's own
switch. There is no viewer of Agentic Works' own.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, and how his answers were read |
| [What VS Code already has](#has) | The rendered editor, the switch, the two settings |
| [What was built](#built) | The two defaults, and the build change that lets Agentic Works give them |
| [The words Edit and Preview](#words) | The switch said in a word, where it shows, and what a tab row cannot do |
| [Skills and rules](#listed) | The Agents part's lists open them rendered too, and keep a switch to text |
| [Why this](#why) | The alternatives |
| [What comes with it](#comes) | What changes for a user, each row marked seen or read |
| [Turning it off](#off) | For a file, for a user, for everyone |
| [Seen in a window](#seen) | The runs |
| [Still open](#open) | |

<a id="asked"></a>

## Asked

- "now markup files show up as text files. can we show it up as mark up display and have a switch in the biggining
  of the viewer?" *(Sean, 2026-11-28)*
- With a picture of his window, a note open as text in the middle group: "i want it to show up as mark up by default
  when clicked on vscode explorer or from gannet explorer" *(Sean)*.
- To "when you flip the switch to text you want the real editor in that same tab, so you can edit there; is that
  right?": "yes" *(Sean)*.
- He was then told that VS Code already has the switch and that only the default is missing, what would be built,
  and what comes with it ([below](#comes)). His answer: "update the doc and commit" *(Sean)*. That was read as a yes
  to building it *(builder's reading)*. The default is a commit of its own, so it can be taken out alone.
- With the default built: "the problem is that not many people know they can enter ctrl-shft-v to toggle, is it
  still easy to add a toggle switch on top?" *(Sean)*. He was told it could be a word in the tab row and not a switch
  inside the page ([why](#cannot)), **Edit** on the rendered page and **Preview** on the text, and was asked whether
  to add it with those two words: "yes and commit" *(Sean)*. The words are a commit of their own as well. He was
  told they would be at the left of VS Code's own icon; they are at the right of the row's icons instead
  ([why](#words)) *(builder's call)*.

<a id="has"></a>

## What VS Code already has

VS Code's built-in Markdown extension can show a `.md` file rendered as the tab's own editor, and not only in a
second preview tab beside the text. In VS Code 1.129.1:

| | |
| --- | --- |
| The rendered editor | **Markdown Preview**, id `vscode.markdown.preview.editor`. VS Code offers it for `*.md`, and by default only offers it: its priority is `option` |
| Text to rendered, in the same tab | **Open as Preview**, the preview icon at the right of the tab row (`markdown.reopenAsPreview`) |
| Rendered to text, in the same tab | **Reopen as source file**, the file icon in the same place (`markdown.reopenAsSource`) |
| Either way, by key | Ctrl+Shift+V, Cmd+Shift+V on a Mac: **Markdown: Toggle Preview** (`markdown.togglePreview`) |
| Which editor opens a file | The setting `workbench.editorAssociations`, a map from a file-name pattern to an editor's id. **Reopen Editor With...**, then **Configure default editor for '*.md'...**, writes it |
| The same for a diff | The setting `workbench.diffEditorAssociations` |

So the switch asked for exists, at the right of the tab row; only "by default" was missing. VS Code's own Agents
window makes the same editor the default for `*.md` with the same setting: its build registers
`workbench.editorAssociations` with `{ "*.md": "vscode.markdown.preview.editor" }` as that window's default.

<a id="built"></a>

## What was built

`agentic-works.contributes.json`, which holds what Agentic Works itself contributes, gives two settings a default:

```json
"configurationDefaults": {
  "workbench.editorAssociations": { "*.md": "vscode.markdown.preview.editor" },
  "workbench.diffEditorAssociations": { "*.md": "default" }
}
```

- **The first** makes the rendered editor the one VS Code chooses for a `.md` file, wherever VS Code chooses: a
  click in the Explorer, a click in the Repos tree (gannet opens a file with `vscode.open`), Quick Open, a search
  hit.
- **The second** keeps a comparison of two Markdown files a text diff. Without it the first applies to diffs too,
  and VS Code draws them as rendered pages under a warning of its own: "Rendered Markdown diffs may hide important
  changes such as formatting, whitespace, links, or HTML. Switch to the text diff if you need to review them."
  *(builder's call: diffs stay text)*
- **The key is the plain `*.md`**, as VS Code's own menu writes it, so a user's own choice for `*.md` replaces the
  default. A longer pattern of ours would beat it: the longest pattern wins.
- **They are Agentic Works' defaults, not a part's**: they hold with every part switched off.

`scripts/build-manifest.js` refused both `configurationDefaults` and `configuration` in that file. It now takes
`configurationDefaults`, merged with the parts' defaults key by key, and two unequal values for one key stop the
build. It still refuses `configuration` there: the settings are generated (the switches, then a section per part),
and a `configuration` in that file would be dropped without a word.

<a id="words"></a>

## The words Edit and Preview

VS Code's switch is an icon with a tooltip, and a key that few know. So the tab row of a Markdown file also says it
in a word, after the row's icons and just before **Split Editor**:

| The tab shows | The word | A click on it |
| --- | --- | --- |
| The rendered page | **Edit** | The same tab becomes the text editor |
| The text of a `.md` file | **Preview** | The same tab becomes the rendered page |

- **Two commands of Agentic Works' own**, `agenticWorks.markdownEdit` and `agenticWorks.markdownPreview`, each with
  an `editor/title` entry in `agentic-works.contributes.json`. Like the defaults they are no part's, and hold with
  every part switched off. They are hidden from the Command Palette, where VS Code's own Markdown commands already
  are.
- **A title and no icon.** VS Code draws a tab-row command as its icon when it has one, and as its title when it has
  none. Leaving the icon out is what puts a word there.
- **Both at one place, the last of the row's own entries** (`navigation@90000`). Only what ends every row comes
  after: **Split Editor**, which VS Code has at 100000, and `···`. So the two words end at the same spot, and a
  second click there switches back. They were first built at the left of VS Code's icons, as Sean had been told.
  There the row moved under the pointer, since the text has one icon more than the page and **Preview** is the
  wider word: after a click on **Edit** the pointer was on VS Code's **Open Preview to the Side**. *(builder's
  call)*
- **Each runs VS Code's own switch**, the command VS Code's icon runs: `markdown.reopenAsSource` for **Edit**,
  `markdown.reopenAsPreview` for **Preview**. The handlers are in `activate()` in `src/extension.js`.
- **Where a word shows.** **Edit**: when the editor in front is VS Code's rendered Markdown editor. **Preview**:
  when it is the text editor, on a file whose name ends in `.md` in any case. Those are the files the default is
  for, so a `.markdown` file gets no word; VS Code's own icons are still on its text. Neither word is on a
  comparison of two files.
- **On a VS Code before 1.119** there is no same-tab switch to run. When VS Code answers that the command is not
  there, **Edit** runs **Reopen Editor with Text Editor** (`workbench.action.reopenTextEditor`), which is the same
  tab as text, and **Preview** runs **Markdown: Open Preview** (`markdown.showPreview`), which is the rendered page
  in a tab of its own: what Ctrl+Shift+V did there. Any other failure of the switch is shown as it is, and is not
  answered with the older command. *(builder's call. Both older commands were run in 1.129.1; no older VS Code was
  run: [Still open](#open))*

<a id="cannot"></a>

**What a tab row cannot do.** Sean asked for "a toggle switch on top". This is as near to one as an extension gets
in VS Code's own editor:

| | | Known how |
| --- | --- | --- |
| A word and an icon together | No. An icon takes the word's place, and a title written `$(edit) Edit` is drawn letter for letter | Seen: VS Code's own entries have a title and an icon, and show the icon; the written-out title, with a stand-in extension |
| A pressed or highlighted state, as a toggle has | No: a command that an extension contributes has no field for it. The word itself changes instead | Read, in the schema VS Code holds for an extension's commands |
| The word in every group | Only the group in front shows it. Another group shows `···` until it is clicked into | Seen. What `···` holds was not opened |
| A switch inside the page, at its top | The page is the Markdown extension's own: its script keeps to itself the one handle a page has for sending a message out, and links that run a command are off in it | Read, not tried |

<a id="listed"></a>

## Skills and rules

Built on md-preview, merged locally into main in `b71460b7` and included in 1.1.59, 2026-12-26 *(Sean: "atm, a skill or
a rule, they always show up in edittable tab. somewhere, i said md will show up in preview mode by default. can we do
that same here, unless the user switched to editor mode, then, remember the decision")*. A row of the Agents side bar's
lists opened its file in the text editor by name, which goes past the default above. Now:

- **A `.md` file opens as the Explorer would open it**: rendered, or as text for a user whose own setting says so. That
  is every such file of the Skills, Rules, Agents and Commands tabs *(my call: he named two, and the four share their
  rows)*, a skill's other files too. Any other file, and an entry at its line in a JSON or TOML file, opens as text.
- **A switch is kept.** Once one of them is turned into its text, they all open as text, in every window and after a
  restart, until one is turned back *(my call: one choice for all of them, not one per file)*. It is kept in the
  extension's own state (`agents.listedMarkdownAsText`), and no setting of the user's is written. The Explorer and the
  Repos tree don't follow it.
- **By the word, VS Code's icon or Ctrl+Shift+V alike.** Agentic Works isn't told of the last two, so it reads the
  switch from the tabs: the file's other editor opens, comes to the front, and the one before closes, within a second
  (`parts/agents/src/listedMarkdown.js`). A page closed with the file's text open beside it is no switch.
- **Agentic Works' own rules**, the topic's, Needs you's, and the page of each rule the code goes by ([note
  613](613-needs-you.rule-switches.md)), are always rendered, and a switch of one is not kept: they are read-only, and
  VS Code 1.148 doesn't turn the text of a document an extension writes back into its page: **Preview** does nothing
  there. A click on the row shows the page again.
- **Your own rule for Needs you** ([note 612](612-needs-you.in-your-own-words.md)) opens as text while it holds no rule,
  at the line where one is written, as before; with a rule in it, rendered.
- **A link in an agent's answer** is as it was: text, at its line.

**Seen** in a VS Code 1.148.0 window with a home of its own, with this module and two files: a row, **Edit**'s command,
both rows again (text), **Preview**'s command, a row (rendered), the key's command each way, the text opened over the
page, everything closed, and the older command behind **Edit**. The first try kept a switch when everything was closed;
hence the second's limit. The whole extension was not run in a window, nor the words clicked.

**Not kept:** a switch of a file that was open before the window was reloaded, until its row is clicked again; and, on
a VS Code before 1.119, **Preview**, which opens a tab of its own there.

<a id="why"></a>

## Why this

| Alternative | Why not |
| --- | --- |
| A viewer page of Agentic Works' own, with a labelled switch at its top | Much more to build and to keep: rendering, links, images, themes, the scroll position, and an editor to switch to. VS Code's editor has all of it, and its switch gives the real text editor in the same tab, which is what Sean said yes to |
| Writing the setting into the user's `settings.json`, at install or at start | It changes the user's own settings, and stays after an uninstall. A default goes with the extension, shows as a default in the Settings editor, and loses to the user's own value |
| A pattern per scheme or folder, such as `file:**/*.md` | It would beat the user's own `*.md` |
| Leaving the switch to VS Code's icon and key | That was the first build. "not many people know they can enter ctrl-shft-v to toggle" *(Sean)*, so the tab row now says it in a word: [the words](#words) |
| A switch drawn inside the rendered page | Not open to an extension: [what a tab row cannot do](#cannot) |

<a id="comes"></a>

## What comes with it

**Seen** is in a VS Code 1.129.1 window ([the runs](#seen)); **read** is in the installed VS Code's code or
manifest, and not run.

| | What happens | Known how |
| --- | --- | --- |
| A `.md` file opened where VS Code chooses the editor | It opens rendered, in a tab of its own, with **Edit** in its tab row | Seen, by a real click on the file in the Explorer, and through `vscode.open`, which the Repos tree calls |
| Editing it | **Edit**, VS Code's **Reopen as source file** icon beside it, or Ctrl+Shift+V: the same tab becomes the text editor. **Preview**, VS Code's **Open as Preview** icon, or the key again turns it back | Seen, by real clicks on each word and a real Ctrl+Shift+V each way. VS Code's two icons were seen and not clicked; the commands they run were run |
| Ctrl+Shift+V with the keyboard in the terminal | Paste, as before. The key switches only with the keyboard in the editor or on the rendered page | Seen: pressed with a terminal focused, it left the tab as it was. The condition is in the Markdown extension's manifest |
| A file opened at a line, as a search hit and Ctrl+P with a line do | It opens rendered, and the line is not gone to | Seen, through `vscode.open` with a line |
| A new, empty `.md` file | An empty page: it has to be switched to text before anything can be typed | Seen |
| A skill or a rule opened from the Agents side bar | Rendered, or as text once the user has switched one: [Skills and rules](#listed) | Seen, with the module alone |
| A link to a file in an agent's answer, in Perch | Unchanged: text, at its line. Perch opens those in the text editor itself | Seen for `showTextDocument`, which Perch calls |
| A diff: Source Control's, **Compare** | Text, as before, and no word | Seen, both; that there is no word, on a comparison of two files |
| A file a provider serves read-only, as gannet's files of a repo not checked out are | Rendered, with the lock on its tab. The words work on it both ways. **Edit** shows its text there, and the text stays read-only | Seen with a stand-in, by real clicks on the words: a read-only file system provider, registered as gannet registers its own. Gannet's own was not run: it wants a GitHub sign-in |
| `SKILL.md`, a `.prompt.md` file | Rendered, with the words: the pattern and the words' condition go by the name, not the language. Front matter is drawn as a table at the top | Seen; the words, on the `.prompt.md` file |
| `README.MD` | Rendered, with the words: the pattern ignores case, and so does the words' condition | Seen |
| A `.markdown` file | Text, as before, and no word: VS Code offers its rendered editor for `*.md` only. VS Code's own two icons are on it | Seen |
| A merge with conflicts | The merge editor, as before: the rendered editor's priority there is `never`, which a file association does not override | Read |
| IDE context in Perch | A rendered tab is no text editor. Perch now names the file such a tab shows | Note [215](215-agents.changes.md#rendered) |

<a id="off"></a>

## Turning it off

| For | How |
| --- | --- |
| One file, for now | **Edit** in its tab row, VS Code's icon beside it, or Ctrl+Shift+V |
| One user, for good | **Reopen Editor With...** (a right-click on the tab, or the Command Palette), then **Configure default editor for '*.md'...**, then **Text Editor**. It writes `"workbench.editorAssociations": { "*.md": "default" }` to the user's settings. With that value set, a `.md` file opened as text again in the window; the menu itself was not clicked |
| The words, for one user | A right-click on the word, then **Hide 'Edit'**, and the same on **Preview**. It is VS Code's menu for any entry of the row. Seen offered; not clicked |
| Everyone: the default | Take the `configurationDefaults` block out of `agentic-works.contributes.json`, run `make manifest`, and drop the third of the default's tests ([Verification](#verification)). The build change, and Perch's change of note 215, can stay |
| Everyone: the words | Take the two commands, their two `editor/title` entries and their two `commandPalette` entries out of `agentic-works.contributes.json` and the two registrations out of `activate()` in `src/extension.js`, run `make manifest`, and drop the words' tests. The default does not need them |

<a id="seen"></a>

## Seen in a window

VS Code 1.129.1 on Linux, started with a profile and a home folder of its own on a virtual display, and driven by a
script loaded as the extension host's test entry, 2026-11-28. The script opened files through `vscode.open` and read
each tab's kind from the tabs API. For the words it also sent real pointer clicks and key presses to the virtual
display, through the X server's XTEST extension. It found a word by its light pixels in a dump of the screen, where
VS Code's icons are dimmer, and clicked in its middle. It was a throwaway and is not in the repo.

**The settings, set as a user's, with no Agentic Works** (a stub extension in its place):

| Set | A `.md` file | Two `.md` files compared, and Source Control's diff |
| --- | --- | --- |
| Neither | Text | Text diffs |
| `workbench.editorAssociations` only | Markdown Preview | Rendered Markdown diffs, under the warning quoted above |
| Both | Markdown Preview | Text diffs |

**The extension of this branch, every part switched off:**

| | |
| --- | --- |
| Before the change | Neither setting had a default, and a `.md` file opened as text |
| After it | Each setting read back the default above as its default value, with no value of the user's |
| Opened, then **Reopen as source file**, **Open as Preview**, **Toggle Preview** twice | Markdown Preview; text; Markdown Preview; text, then Markdown Preview. One tab throughout |
| The other rows of [What comes with it](#comes) marked seen | As written there |
| The user's `"*.md": "default"` set | Text. Taken away again: Markdown Preview |

**The words, in the same extension with every part switched off:**

| | |
| --- | --- |
| `note.md` opened | Rendered. Its row: VS Code's **Open Changes** and **Reopen as source file** icons, **Edit**, **Split Editor**, `···` |
| The command behind **Edit**, then the one behind **Preview** | Text, with **Preview** where **Edit** was; rendered again. One tab throughout |
| A real click on the middle of **Edit**, a second at the same point, a third | Text; rendered; text. After each click the other word was under the pointer |
| The same from the middle of **Preview**, from its left end, and from the right end of **Edit** | Each second click switched back. From the left end of **Preview** the pointer was then on VS Code's **Reopen as source file** icon, which does what **Edit** does |
| A real Ctrl+Shift+V, the page in front, then the text in front | Text; rendered. In between, a real letter typed into the text arrived |
| The same key with a terminal focused | The tab stayed as it was. The extension's first start opens a Terminal panel, and the click meant for the page had landed in it |
| A real click on `note.md` in the Explorer | Rendered, **Edit** in its row |
| A file from a read-only provider, the stand-in above: a real click on **Edit**, then on **Preview** | Its text; rendered again. The words were at the same place as on `note.md` |
| `README.MD`, `review.prompt.md` | Rendered with **Edit**; as text, **Preview** |
| `notes.markdown`, `plain.txt`, two `.md` files compared | No word |
| Three groups side by side, the note in each | The word in the group in front; `···` alone in the other two |
| A real right-click on **Edit** | **Configure Keybinding**, **Hide 'Edit'**, and the row's four entries with a tick on each. Nothing was clicked |
| The words at the left of VS Code's icons, as first built | A real click on **Edit** left the pointer on **Open Preview to the Side**, whose tooltip came up. No second click was made there |
| `workbench.action.reopenTextEditor`, the rendered note in front | Text, in the same tab |
| `markdown.showPreview`, the text in front | A second tab, **Preview note.md**, beside the text's. The words are not on it |
| A command this VS Code does not have | Refused with an `Error` whose message is `command '<its id>' not found`: the message the words' handlers go by |

<a id="open"></a>

## Still open

| | |
| --- | --- |
| **Whether this is what Sean wants** | His "update the doc and commit" was read as a yes to the default. When it was built he had seen descriptions of the default and of the words, not the window, and the words are not where he was told they would be ([why](#words)). It has been in every release since 1.1.18 |
| **A new, empty `.md` file opens as an empty page** | Nothing can be typed until it is switched to text. Code could switch an empty file to text as it opens; not built |
| **A line is lost** | A search hit, or Ctrl+P with a line, shows the rendered page and does not go to the line. VS Code's own behaviour for this editor |
| **An older VS Code** | Agentic Works declares 1.94 as its floor, and only 1.129.1 was run. The rest of this row was read in VS Code's source at its release tags. The rendered editor is offered for `*.md` at 1.94.0 already, so the default would hold there. The same-tab switch is in 1.119.0 and not in 1.118.0. Before it the Markdown extension's icon on a rendered tab runs `markdown.showSource`, which shows the file's text in the same group, and its Ctrl+Shift+V runs `markdown.showPreview`, from the text only; the words run the older commands ([above](#words)), which are both in 1.94.0. `workbench.diffEditorAssociations` is in 1.120.0 and not in 1.119.0: before it a comparison of two Markdown files follows the first setting, and would show two rendered pages. Raising the floor, or leaving the default out below a version, is undecided |
| **Not run** | A remote window; a window with the parts switched on; gannet's own files and its tree; VS Code's Agents window, where VS Code has a default of its own for `*.md`; any version but 1.129.1; a Mac or Windows; a click on VS Code's own two icons (the commands they run were run); **Hide 'Edit'**; the `···` of a group not in front; a window with other extensions' entries in the tab row |
| **VS Code's Markdown extension switched off** | Not run. Read: the rendered editor is then not there, a `.md` file opens as text, and **Preview** still shows on it. Both of its commands are the Markdown extension's, so a click would end in VS Code's "command not found" |
| **Another extension's entry after the words** | An entry placed between 90000 and 100000 that shows on only one of the two views would move the words apart again. None is known |
| **A hint that the words are there** | Offered to Sean as a next step: a note shown once, the first time a file opens rendered. Not asked for, and not built |
| **Where a user reads of it** | Here, and a sentence in the Repos part's README. The root README does not say it yet |

<a id="verification"></a>

## Verification

- `make test` passes (2026-11-28): Agentic Works' own tests, each part's offline tests, and the manifest check.
- **The default.** `test/manifest.test.js` holds three cases for it: the file's defaults merge with the parts' and a
  clash stops the build; the file may not declare settings; and the built manifest has both defaults, with Perch's
  own still there. Each was watched to fail with its part of the change taken out: the first with the build script
  as it was (the build refuses the file, so the cases that build the real tree fail with it); the third alone with
  the two defaults out; the second alone with a guard that lets `configuration` through.
- **The words.** `test/manifest.test.js` holds one case: the two commands with a title and no icon, their two
  tab-row entries with their conditions and their place, and both hidden from the palette. `test/loader.test.js`
  holds three, each with every part off: the words run VS Code's switch; without that switch they run the older
  commands; and a switch that is there and fails, or that fails on some other command being missing, is not answered
  with the older command. All four were watched to fail before the code was there, and the manifest's case again
  when the words moved to the end of the row. The second and third of the loader's were then each watched to fail
  against a changed copy of the handler: the second with no older command, and the third with the older command run
  on any failure, and again with it run on any "not found".
- The runs under [Seen in a window](#seen).

## Where the rest is

- What Agentic Works contributes itself, and how the root `package.json` is built from the parts: note
  [101](101-agentic-works.md), and `scripts/build-manifest.js`.
- Perch's IDE context for a file shown rendered: note [215](215-agents.changes.md#rendered).
- How gannet opens a file: [gannet's note](510-repos.design.md), and
  [parts/repos/README.md](../../parts/repos/README.md).
