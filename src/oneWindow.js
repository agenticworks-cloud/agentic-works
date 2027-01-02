'use strict';
// One window for a company's people, on a workspace file, so that repositories from anywhere can join it
// (docs/notes/151-window.one-for-every-repository.md). VS Code opens the window on the folder that the company file names,
// as an older command asks it to, or on an untitled workspace of an earlier checkout's. As Agentic Works starts in such a
// window, before any of its parts, the window goes over to the file in that folder with its tabs, and one beside the
// file's own closes itself. Each window on the file writes down that it is, in its log folder: VS Code makes one for each
// window of a run and clears them away itself.
const fs = require('node:fs');
const path = require('node:path');
const { alive } = require('./places');
const { fileFor, newText, read, withFolders, replace } = require('./workspaceFile');
const { placesOf, justOpened, openedBefore, unsaved, profileFor, otherWindows, copyStore } = require('./windowStore');
const { samePath } = require('../parts/repos/src/joinRecord');

const ASKS = 'window.confirmSaveUntitledWorkspace';   // whether VS Code asks to save an untitled workspace as its window goes
// in ms. again: the file's window is looked for again. stay: VS Code hasn't opened the file here, or the window that has
// it hasn't come. close: this window hasn't closed. write: another may have written the file meanwhile
const WAITS = { again: 500, stay: 10000, poll: 250, close: 5000, write: 200 };
const WRITES = 5;
const RECORD = /^on-file-\d+\.json$/;

const errorText = (e) => (e && e.message) || String(e);

// a folder where there is none yet, and not those above it: a company's folder that is gone isn't made again
function makeIfNone(dir) {
  try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
}

/**
 * `company`: what the company file says, if there is one. `over()`: null when the window stays as it is, which is known at
 * once; else a promise, true when the window closed meanwhile, as it does to its extensions when VS Code loads it on the
 * file. `close()`: it closes.
 */
function createOneWindow({ vscode, context, company, log, waits = WAITS, now = Date.now }) {
  const { workspace, env, commands } = vscode;
  const folder = company && company.folder, places = folder ? placesOf(context) : null, file = places && fileFor(folder);
  const open = workspace.workspaceFile, untitled = !!open && open.scheme === 'untitled';
  let closed = false, record = '', end;
  const ended = new Promise((r) => { end = r; });   // the window closes: nothing is waited for any more
  const wait = (ms) => { let timer; return Promise.race([new Promise((r) => { timer = setTimeout(r, ms); }), ended]).finally(() => clearTimeout(timer)); };

  if (places && open && samePath(open.fsPath, file)) {
    const at = path.join(places.logs, `on-file-${process.pid}.json`);
    try {
      fs.mkdirSync(places.logs, { recursive: true });
      fs.writeFileSync(at, JSON.stringify({ pid: process.pid, file }));
      record = at;
    } catch (e) {
      log(`Another window can't tell that this one is on ${file}: ${errorText(e)}`);
    }
  }

  // whether another window of this run is on the file, by what it wrote down and by its extensions' process
  const isOpen = () => otherWindows(places).some((window) => {
    const dir = path.join(window, 'exthost', path.basename(places.logs));
    let names = [];
    try { names = fs.readdirSync(dir).filter((f) => RECORD.test(f)); } catch (e) { /* it is on something else */ }
    return names.some((f) => {
      try {
        const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        return r.file === file && r.pid !== process.pid && alive(r.pid);
      } catch (e) {
        return false;
      }
    });
  });

  // the folders of the window after the first when that is the company's, and the window holds nothing else; null else
  function others() {
    const uris = (workspace.workspaceFolders || []).map((f) => f.uri);
    if (!uris.length || uris.some((u) => u.scheme !== 'file') || !samePath(uris[0].fsPath, folder)) return null;
    if (!open) return [];
    if (!untitled) return null;
    const its = read(ownFile());
    const plain = its && its.folders && Object.entries(its.more).every(([k, v]) => k === 'settings' && Object.keys(v || {}).every((s) => s === ASKS));
    return plain ? uris.slice(1).map((u) => u.fsPath) : null;
  }
  const ownFile = () => path.join(places.data, 'Workspaces', open.path, 'workspace.json');
  const ours = (its) => !!(its.folders && its.folders[0]) && samePath(its.folders[0], folder);

  async function write(more) {
    for (let n = 1; n <= WRITES; n++) {
      const its = read(file);
      if (its && !ours(its)) throw new Error('the file is no longer on it');
      const missing = more.filter((p) => !its || !its.folders.some((f) => f && samePath(f, p)));
      if (its && !missing.length) return;
      makeIfNone(path.dirname(file));
      replace(file, its ? withFolders(its.text, missing) : newText(company.title || 'Agentic Works', missing));
      await wait(waits.write);
    }
    throw new Error('the file is written to all the time');
  }

  const ask = (value) => workspace.getConfiguration().update(ASKS, value, vscode.ConfigurationTarget.Workspace);

  async function closeItself() {
    log(`A window is on ${file} already: this one closes itself`);
    await commands.executeCommand('workbench.action.closeWindow');
    await wait(waits.close);   // the user may have been asked, and kept it
    return closed;
  }

  async function go(more, profile) {
    if (untitled && otherWindows(places).length) {   // one of them may be the file's, or on its way to it
      for (const end = Date.now() + waits.stay; !closed && !isOpen() && Date.now() < end;) await wait(waits.poll);
    }
    if (closed) return true;
    // the tabs first: the file must not be there without them, as the next start would open it
    if (!isOpen()) await copyStore(places, file, vscode.Uri.file(file).toString(), { log });
    await write(more);
    if (untitled) await ask(false);
    if (closed) return true;
    log(`The window goes over to ${file}`);
    await commands.executeCommand('vscode.openFolder', vscode.Uri.file(file), { forceReuseWindow: true, ...(profile.name ? { forceProfile: profile.name } : {}) });
    for (const ms of [waits.again, waits.stay]) {   // the file's window was there already, or the two started together
      await wait(ms);
      if (closed) return true;
      if (isOpen()) return closeItself();
    }
    throw new Error('VS Code didn\'t open the file in it');
  }

  const from = untitled ? 'an untitled workspace' : folder;
  const stays = (why) => { log(`The window stays on ${from}, and not on ${file}: ${why}`); return null; };

  function over() {
    if (!places || env.uiKind !== vscode.UIKind.Desktop || env.remoteName || (env.appHost && env.appHost !== 'desktop')) return null;
    const more = others();
    if (!more) return null;
    if (!justOpened(places, { now: now() })) return stays('it goes over only in its first half minute, as VS Code starts');
    if (!openedBefore(places)) return stays('it was open there in no earlier run of VS Code');
    const at = untitled ? ownFile() : folder;
    if (unsaved(places, at)) return stays('something in it isn\'t saved');
    const its = read(file);
    if (its && !ours(its)) return stays(its.folders ? 'the file has another folder first' : 'the file can\'t be read');
    const profile = profileFor(places, vscode.Uri.file(at).toString(), env.language);
    if (!profile) return stays('which profile of VS Code\'s it has can\'t be told');
    return go(more, profile).catch((e) => { stays(errorText(e)); return false; })
      .then(async (gone) => {
        try {
          if (!gone && untitled) await ask(undefined);
        } catch (e) {
          log(`VS Code won't ask about the untitled workspace as its window closes: ${errorText(e)}`);
        }
        return gone;
      });
  }

  return {
    over,
    close() {
      closed = true;
      end();
      try { if (record) fs.unlinkSync(record); } catch (e) { /* gone already: its process ends with the window all the same */ }
    },
  };
}

module.exports = { createOneWindow };
