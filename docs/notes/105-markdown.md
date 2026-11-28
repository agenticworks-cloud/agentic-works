# 105 — Markdown files open rendered

Built, 2026-11-28, on the branch of notes [103](103-perch.md) and [104](104-gannet.md), cut from 1.1.11; in no
release yet. With Agentic Works installed, a `.md` file opens as its rendered page and not as its text, and VS Code's
own button at the right of the tab row turns the same tab into the text editor and back. The whole change is two
defaults that Agentic Works' manifest gives to settings of VS Code's: no viewer of its own, and no code that runs in
the window.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, and how his last answer was read |
| [What VS Code already has](#has) | The rendered editor, the switch, the two settings |
| [What was built](#built) | The two defaults, and the build change that lets Agentic Works give them |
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

<a id="why"></a>

## Why this

| Alternative | Why not |
| --- | --- |
| A viewer page of Agentic Works' own, with a labelled switch at its top | Much more to build and to keep: rendering, links, images, themes, the scroll position, and an editor to switch to. VS Code's editor has all of it, and its switch gives the real text editor in the same tab, which is what Sean said yes to |
| Writing the setting into the user's `settings.json`, at install or at start | It changes the user's own settings, and stays after an uninstall. A default goes with the extension, shows as a default in the Settings editor, and loses to the user's own value |
| A pattern per scheme or folder, such as `file:**/*.md` | It would beat the user's own `*.md` |
| A labelled button of ours in the tab row | Not needed for the behaviour. [Still open](#open), if VS Code's icon is too easy to miss |

<a id="comes"></a>

## What comes with it

**Seen** is in a VS Code 1.129.1 window ([the runs](#seen)); **read** is in the installed VS Code's code or
manifest, and not run.

| | What happens | Known how |
| --- | --- | --- |
| A `.md` file opened where VS Code chooses the editor | It opens rendered, in a tab of its own | Seen, through `vscode.open`: the Repos tree calls it, and it has VS Code choose the editor as a click in the Explorer does |
| Editing it | **Reopen as source file**, or Ctrl+Shift+V: the same tab becomes the text editor. **Open as Preview** turns it back | Seen, by running the three commands. The two buttons were seen in the tab row; no button was clicked and no key pressed |
| A file opened at a line, as a search hit and Ctrl+P with a line do | It opens rendered, and the line is not gone to | Seen, through `vscode.open` with a line |
| A new, empty `.md` file | An empty page: it has to be switched to text before anything can be typed | Seen |
| A link to a file in an agent's answer, in Perch | Unchanged: text, at its line. Perch opens those in the text editor itself | Seen for `showTextDocument`, which Perch calls |
| A diff: Source Control's, **Compare** | Text, as before | Seen, both |
| A file a provider serves read-only, as gannet's files of a repo not checked out are | Rendered, with the lock on its tab. The switch works on it both ways, and its text stays read-only | Seen with a stand-in: a read-only file system provider, registered as gannet registers its own. Gannet's own was not run: it wants a GitHub sign-in |
| `SKILL.md`, a `.prompt.md` file | Rendered: the pattern goes by the name, not the language. Front matter is drawn as a table at the top | Seen |
| `README.MD` | Rendered: the pattern ignores case | Seen |
| A `.markdown` file | Text, as before: VS Code offers its rendered editor for `*.md` only | Seen |
| A merge with conflicts | The merge editor, as before: the rendered editor's priority there is `never`, which a file association does not override | Read |
| IDE context in Perch | A rendered tab is no text editor. Perch now names the file such a tab shows | Note [103](103-perch.md#rendered) |

<a id="off"></a>

## Turning it off

| For | How |
| --- | --- |
| One file, for now | The button at the right of its tab row, or Ctrl+Shift+V |
| One user, for good | **Reopen Editor With...** (a right-click on the tab, or the Command Palette), then **Configure default editor for '*.md'...**, then **Text Editor**. It writes `"workbench.editorAssociations": { "*.md": "default" }` to the user's settings. With that value set, a `.md` file opened as text again in the window; the menu itself was not clicked |
| Everyone | Take the `configurationDefaults` block out of `agentic-works.contributes.json`, run `make manifest`, and drop the third of the tests below. The build change, and Perch's change of note 103, can stay |

<a id="seen"></a>

## Seen in a window

VS Code 1.129.1 on Linux, started with a profile and a home folder of its own on a virtual display, and driven by a
script loaded as the extension host's test entry, 2026-11-28. The script opened files through `vscode.open` and read
each tab's kind from the tabs API. It was a throwaway and is not in the repo.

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

<a id="open"></a>

## Still open

| | |
| --- | --- |
| **Whether this is what Sean wants as the default** | His "update the doc and commit" was read as a yes. He has seen the description, not the window |
| **A new, empty `.md` file opens as an empty page** | Nothing can be typed until it is switched to text. Code could switch an empty file to text as it opens; not built |
| **A line is lost** | A search hit, or Ctrl+P with a line, shows the rendered page and does not go to the line. VS Code's own behaviour for this editor |
| **VS Code older than 1.129** | Agentic Works declares 1.94 as its floor. Read in VS Code's code and release notes, not run: the same-tab switch came with 1.120, so before it a rendered tab has no button back and **Reopen Editor With...** is the way; `workbench.diffEditorAssociations` came with 1.129, so before it Markdown diffs follow the first setting and render. Raising the floor, or leaving the default out below a version, is undecided |
| **Not run** | A remote window; a window with the parts switched on; gannet's own files; VS Code's Agents window, where VS Code has a default of its own for `*.md`; any version but 1.129.1; a Mac or Windows; a real click in the Explorer or the Repos tree, on a button, or a key press (the commands they run were run) |
| **A labelled button** | The switch is VS Code's icon, with a tooltip and no words. A button of ours in the tab row, with words on it, would be small to add |
| **Where a user reads of it** | Here, and a sentence in the Repos part's README. The root README does not say it yet |

## Verification

- `make test` passes (2026-11-28): Agentic Works' own tests, each part's offline tests, and the manifest check.
- `test/manifest.test.js` holds three cases for it: the file's defaults merge with the parts' and a clash stops the
  build; the file may not declare settings; and the built manifest has both defaults, with Perch's own still there.
  Each was watched to fail with its part of the change taken out: the first with the build script as it was (the
  build refuses the file, so the cases that build the real tree fail with it); the third alone with the two
  defaults out; the second alone with a guard that lets `configuration` through.
- The runs under [Seen in a window](#seen).

## Where the rest is

- What Agentic Works contributes itself, and how the root `package.json` is built from the parts: note
  [101](101-agentic-works.md), and `scripts/build-manifest.js`.
- Perch's IDE context for a file shown rendered: note [103](103-perch.md#rendered).
- How gannet opens a file: [gannet's note](../../parts/repos/docs/notes/101-gannet.md), and
  [parts/repos/README.md](../../parts/repos/README.md).
