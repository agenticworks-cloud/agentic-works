# 114 — Adding files to a chat

Back to [101](101-agentic-works.md).

## Why

A complaint about Cursor and other IDE chats: a file the editor can't open, or one outside the workspace, is hard to give
the agent. The Claude Code CLI takes any path with `@`. Perch's chat tab can already do this (the **+** in the composer
opens a file picker and inserts `@path`), and Claude Code reads the file itself, so PDFs, images and files anywhere on the
machine work, with no upload or size limit. But almost nobody finds it, and it has gaps.

What is wrong today (parts/agents):

1. The **+** is an unlabelled icon whose tooltip says "Mention files".
2. The picker takes files only, not folders.
3. A path goes into the message box as plain `@` + path, unquoted: a path with a space (a download, a screenshot)
   is cut at the first space.
4. Typing `@` does nothing; the CLI and Cursor both search files as you type.
5. Dropping a file on the chat box does nothing.
6. The Repos explorer can't add a file to a chat.
7. An added file is only text in the box: easy to miss, break or delete; pasted images, by contrast, get thumbnails.

## Goals

- One way files travel with a message, the **chip**, reached from five places: the **+**, an "Add file…" link, `@`,
  a drop, and the Repos explorer's "Add to chat". Four since 2026-12-05: the link is gone, and the **+** is a
  paperclip (The ways in, below).
- Any path on the machine, files and folders, spaces and all.
- Claude and Codex tabs both.

Non-goals: uploading file contents (the agent reads the path itself); files that stay attached across messages (the IDE
context already does that for the active file); a file search over the whole disk.

Anti-goals: a path that reaches the agent broken or cut; a chip that silently isn't sent; anything from the webview
naming a path the host didn't give it or the user didn't pick.

## The chip

- Added files show as chips above the message box, one per file or folder: an icon (file / folder), the name, the full
  path as tooltip, and an ×. Pasted image thumbnails stay as they are.
- Chips go with **the next message only**, like the CLI's `@` and Cursor's attachments, then clear. A message queued
  while a turn runs takes its chips with it.
- A chip is the same path once per message (adding it again does nothing).
- A chip whose path is gone when the message is sent is dropped with a note in the transcript tag ("1 file not found"),
  not sent.
- How a chip reaches the agent: as an `@`-mention the agent's own client expands, with the path quoted when it has a
  space, in the form the vendor's CLI accepts; where the vendor does not expand mentions in what Perch sends, as a short
  block naming the paths, as the IDE context block does, asking the agent to read them. Checked with a real run on each
  vendor (2026-12-03), one turn each on the smallest model, a temp file holding a random word:
  - **Claude**: Claude Code (2.1.119 and the extension's 2.1.335) expands `@/abs/path` and `@"/abs/path with space"` in a
    user message sent through its stream-json input, the tab's: the session's record holds a `file` attachment with the
    file's text for each, and a `directory` attachment (its listing) for a folder; on its own line inside a block too. The
    old **+**'s unquoted `@/a b/c` is cut at the space. So a Claude message gets, after the text, `<attached_files>`, a
    sentence, and one mention per line, quoted when the path has a space (a path with both a space and a `"` cannot be
    quoted, and is named bare for Claude to read).
  - **Codex**: `codex exec` (0.173, the SDK's way in) does not expand `@path`: asked for the word without tools, it
    answered "NOFILE", and the thread's record holds no file text. Given `<attached_files>`, a sentence asking it to read
    them and one absolute path per line, it read both files (with its shell) and answered both words. Codex gets that.
  - Both blocks come after the message and before the IDE context, and a past session's transcript shows the message
    without them, the names as its tag (sessionStore's `splitIde`).
- The transcript shows the user's message with its chips as tags (names), as the IDE context shows its file.

## The ways in

1. **+** (the composer's button): the system file picker, files **and folders**, several at once; its tooltip says
   "Add files or folders to the message". Starts in the tab's working folder. Drawn as a paperclip since 2026-12-05
   *(Sean)*: a **+** didn't say what it adds.
2. **"Add file…"**: a text link after "IDE context" in the composer's bottom row; does what **+** does. Taken out
   2026-12-05 *(Sean: the two did exactly the same; the paperclip says what the button is for)*.
3. **`@`**: typed at the start of the box or after a space, it opens a list under the cursor: files and folders under the
   tab's working folder matching what follows the `@` (by name, then path; skips `.git`, `node_modules` and what the
   repo's `.gitignore` ignores, when cheap to know), at most 20, refined as you type; Enter or click makes a chip and
   removes the typed `@text`; Esc closes it and leaves the text. An `@` followed by an absolute path (`@/…` or `@~/…`)
   lists that folder's entries instead. Codex's own `@` behaviour, if any, does not apply here: the list is Perch's.
4. **Drop**: files dropped on the composer, from VS Code's explorer or the system's file manager, become chips when the
   drop gives their paths (VS Code passes `text/uri-list` for its explorer; for the system's file manager only where the
   webview receives a path). A drop that gives no path shows "Use the paperclip to add files from outside VS Code"
   ("Use + …" until 2026-12-05).
5. **Repos explorer**: right-click a file or folder in the Repos sidebar (the workspace tree) → **Add to chat**. The
   paths go to the chat tab used last (Perch's most recently focused tab), which comes to the front with the chips
   added. With no chat tab open, a new Claude tab is opened in that file's repo folder, or its workspace folder. Repos
   talks to Perch only through a command (`perch.addToChat`, `{ paths }`), with a soft fallback when Perch isn't there.

## Safety

- The webview never sends a path the host hasn't given it: chips are created by the host (from the picker, the `@`
  list it answered, a drop's URIs it checks exist, or `perch.addToChat`), and the page refers to them by id.
- Only `file:` URIs from a drop; anything else is ignored.
- A path with a control character is refused.

## Left to the builder

- The chip's look, matching the composer's existing tags and thumbnails.
- How the `@` list is built and cached, as long as it answers in well under a second in a large repo.
- Where the chips live (host per tab, sent with the tab state) and how a reload treats them (dropping them is fine).

## Built (2026-12-03, works4)

As designed, with these choices where the design left room or met a limit:

- **+ on Linux and Windows** asks **Files…** or **Folders…** first: VS Code's dialog there picks one or the other (asked
  for both, it picks folders only). On macOS, in a remote window and on the web, one dialog takes both.
- **A drop** from VS Code's Explorer needs Shift held, as VS Code asks for any drop into a page. In a remote window
  (Remote-SSH and the like) Explorer gives `vscode-remote` URIs: one whose authority is a workspace folder's own
  (`ssh-remote+host`, read from `workspaceFolders[].uri.authority` while `env.remoteName` is set; `remoteName` alone names
  only the kind of remote) is taken as its path on that machine, where the host runs; another remote's, or any in a
  window that is not remote or has no remote folder, is ignored, as is every other scheme. A drop from the system's
  file manager gives the page no path: it says "Use the paperclip to add files from outside VS Code"; an image
  dropped from there waits above the message as a pasted one does.
- **The @ list** comes from `git ls-files -co --exclude-standard` where the tab's folder is in a repo (so what git ignores
  is left out), else a walk that skips `.git` and `node_modules` and stops at 30,000 entries; a folder's listing is kept
  for 30 seconds. **Tab** on a folder of an absolute path's list goes into it.
- **The tab used last**, for **Add to Chat**: the editor tab in front, else the last tab anything was done in (a
  message, a click in its page), else the sidebar's. With none open, the new Claude tab runs in the file's repo (the
  nearest folder above it holding `.git`), else the workspace Repos names, else the file's folder.
- A message of chips alone is sent. A chip is not sent with one of Claude Code's own commands (it would become the
  command's argument): it stays for the next message.
- The agent's block is `<attached_files>` (Claude: mentions; Codex: paths), after the message and before the IDE
  context.

Merged locally into main in 4854e05 (2026-12-04). Included in 1.1.34.

The paperclip in place of the **+**, and the "Add file…" link taken out (The ways in, 1 and 2; Sean, 2026-12-05),
were built on `works5` from local `main` at `97ae060`, merged locally into main in `9e355eb` (2026-12-05) and included
in 1.1.38.
