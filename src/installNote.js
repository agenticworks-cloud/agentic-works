'use strict';
// The note in the window that a company's setup opens before Agentic Works is in (docs/notes/810, 2026-12-24): a text file,
// open in a tab, which says that it is still being installed. installer/agentic-works-install.sh writes it. Once Agentic
// Works has something of its own to show in that window, the tab closes and the file goes, with its folder.
//
// Nothing of the person's goes with it. VS Code proposes the note's folder for a new file that is saved in that window, and
// they may write in the note itself. The installer lets nobody write to it: VS Code then asks before it saves over it, and
// one that can be written to since is theirs.
const fs = require('node:fs');
const path = require('node:path');

const NAME = 'Installing ';   // and the profile's: what the installer calls it
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `home`: the user's; `log(line)`. Never throws. A note whose tab isn't in this window stays: the run that wrote it may be
 * going on, and says in it how it went. One left for a day goes at any window's start: its tab may have been closed by hand.
 */
async function closeInstallNote({ vscode, home, log, now = Date.now() }) {
  const folder = path.join(home, '.config', 'agentic-works', 'installing');
  const say = (what, err) => log(`Agentic Works could not ${what} the note of its installation: ${(err && err.message) || err}`);
  const about = (file) => fs.statSync(file, { throwIfNoEntry: false });
  const named = (file) => path.dirname(file) === folder && path.basename(file).startsWith(NAME);
  const asWritten = (stat) => !(stat.mode & 0o200);
  const gone = new Set();
  try {
    // one that has been typed in stays: VS Code would ask whether to save it
    const its = ({ input, isDirty }) => {
      if (isDirty || !input || !input.uri || input.uri.scheme !== 'file' || !named(input.uri.fsPath)) return false;
      const stat = about(input.uri.fsPath);
      return !stat || asWritten(stat);
    };
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    const tabs = groups.flatMap((g) => g.tabs || []).filter(its);
    if (tabs.length && await vscode.window.tabGroups.close(tabs, true)) for (const t of tabs) gone.add(t.input.uri.fsPath);
  } catch (err) {
    say('close', err);
  }
  try {
    for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
      const file = path.join(folder, name), stat = about(file);
      if (stat && named(file) && asWritten(stat) && now - stat.mtimeMs > DAY_MS) gone.add(file);
    }
    for (const file of gone) fs.rmSync(file, { force: true });
    if (gone.size && fs.existsSync(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
    // from File > Open Recent, which would find no such file
    for (const file of gone) await vscode.commands.executeCommand('vscode.removeFromRecentlyOpened', file);
  } catch (err) {
    say('remove', err);
  }
}

module.exports = { closeInstallNote };
