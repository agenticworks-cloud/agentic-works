'use strict';
// The AI activity bar icon (note 101, "The company's mark on the AI activity bar"). VS Code takes a view container's
// icon from the manifest only, as a file in the extension's folder, and draws its shape in the bar's own colour. So the
// company's mark, the company file's icons.ai, is copied over that file, media/ai.svg, as the Agents part starts, and
// the bird, media/perch.svg, back over it when the company names none. VS Code reads the file as a window starts: a
// change shows from the next start. Before the first, a company's installer has put it in already (the installer's
// helper, ai-icon). An update comes as a new folder beside this one, with the bird in it, and starts within seconds: so
// while the part runs it patches a newer version's file as it lands, and a window that read the other icon offers a
// reload.
const fs = require('fs');
const path = require('path');

/**
 * media/ai.svg under `root` made to hold `mark` (an .svg file's path) or, with none, media/perch.svg. True when it wrote
 * the file; false when the file held that already, or when it couldn't be written (which `log` is told). Never throws.
 */
function setBarIcon(root, mark, log = () => {}) {
  let target = null, tmp = null;
  try {
    target = path.join(root, 'media', 'ai.svg');
    const want = fs.readFileSync(mark || path.join(root, 'media', 'perch.svg'));
    let have = null;
    try { have = fs.readFileSync(target); } catch (_) { have = null; }   // not there yet: it is made
    if (have && have.equals(want)) return false;
    tmp = `${target}.${process.pid}.new`;
    fs.writeFileSync(tmp, want);
    fs.renameSync(tmp, target);   // a window starting meanwhile reads the old file or the new one, never half of one
    log(`the AI activity bar icon is now ${mark ? `the company's mark (${mark})` : 'the bird'}, from VS Code's next start`);
    return true;
  } catch (e) {
    if (tmp) { try { fs.unlinkSync(tmp); } catch (_) { /* never made */ } }
    log(`the AI activity bar icon: ${(e && e.message) || e}`);
    return false;
  }
}

/**
 * At the Agents part's start: an installed Agentic Works gets the company's mark, or the bird back. One run from its
 * source (Development) or under test keeps its folder as it is: that media/ai.svg is the repo's own file.
 */
function syncBarIcon({ vscode, context, mark, log }) {
  const modes = vscode && vscode.ExtensionMode;
  if (!modes || !context || context.extensionMode !== modes.Production || typeof context.extensionPath !== 'string') return false;
  return setBarIcon(context.extensionPath, mark, log);
}

/** [major, minor, patch] of a version folder `name` of the extension `id` (publisher.name-1.2.3[-platform]), else null. */
function versionOf(name, id) {
  const prefix = `${String(id).toLowerCase()}-`;
  if (!name.toLowerCase().startsWith(prefix)) return null;
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(name.slice(prefix.length));
  return m ? m.slice(1).map(Number) : null;
}
const newer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

/**
 * While the Agents part runs, an installed Agentic Works patches the AI icon of each newer version that lands beside it,
 * so that the new version's first window shows the mark too: VS Code installs it in a new folder and restarts the
 * extension host within seconds, too soon for that version to patch itself. The extensions folder is watched (fs.watch,
 * or a poll every `pollMs` where it can't be), and scanned once now. A folder that lands before its media/ai.svg is
 * looked at again every `settleMs` for up to `settleFor`. Older versions and other extensions are left alone. Disposed
 * with the part (context.subscriptions); null when there's nothing to watch. Never throws.
 */
function watchUpdates({ vscode, context, mark, log = () => {}, watch = fs.watch, pollMs = 5000, settleMs = 500, settleFor = 60000 }) {
  try {
    const modes = vscode && vscode.ExtensionMode, self = context && context.extension;
    if (!modes || context.extensionMode !== modes.Production || typeof context.extensionPath !== 'string') return null;
    if (!self || typeof self.id !== 'string' || typeof self.extensionPath !== 'string') return null;
    const dir = path.dirname(self.extensionPath), part = path.relative(self.extensionPath, context.extensionPath);
    const ours = versionOf(path.basename(self.extensionPath), self.id)
      || versionOf(`${self.id}-${(self.packageJSON && self.packageJSON.version) || ''}`, self.id);
    const done = new Set(), pending = new Map();   // folder name → when to stop waiting for its ai.svg
    let watcher = null, poll = null, settle = null, disposed = false, unread = false;
    const timer = (fn, ms) => { const t = setInterval(fn, ms); if (t.unref) t.unref(); return t; };
    // a folder whose ai.svg is there is written once; one still being extracted is waited for
    const visit = (name) => {
      const root = path.join(dir, name, part);
      if (fs.existsSync(path.join(root, 'media', 'ai.svg')) && fs.existsSync(path.join(root, 'media', 'perch.svg'))) {
        pending.delete(name);
        done.add(name);
        setBarIcon(root, mark, (l) => log(`${name}: ${l}`));
        return;
      }
      if (!pending.has(name)) pending.set(name, Date.now() + settleFor);
      else if (Date.now() > pending.get(name)) { pending.delete(name); done.add(name); log(`${name}: no ${path.join(part, 'media', 'ai.svg')} came; its AI icon is left as it is`); }
    };
    const settleTick = () => {
      if (disposed) return;
      for (const name of [...pending.keys()]) visit(name);
      if (!pending.size && settle) { clearInterval(settle); settle = null; }
    };
    const scan = () => {
      if (disposed) return;
      let names;
      try { names = fs.readdirSync(dir); } catch (e) {
        if (!unread) log(`the AI activity bar icon: ${(e && e.message) || e}`);   // once: a poll would say it every time
        unread = true;
        return;
      }
      unread = false;
      for (const name of names) {
        if (done.has(name)) continue;
        const v = versionOf(name, self.id);
        if (!v || (ours && !newer(v, ours))) continue;
        try { visit(name); } catch (e) { log(`${name}: ${(e && e.message) || e}`); }
      }
      if (pending.size && !settle) settle = timer(settleTick, settleMs);
    };
    const fallBack = (e) => {
      if (watcher) { try { watcher.close(); } catch (_) { /* gone */ } watcher = null; }
      if (disposed || poll) return;
      log(`the AI activity bar icon: the extensions folder is polled, as it can't be watched (${(e && e.message) || e})`);
      poll = timer(scan, pollMs);
    };
    try {
      watcher = watch(dir, { persistent: false }, () => scan());
      watcher.on('error', fallBack);
    } catch (e) { fallBack(e); }
    scan();
    const disposable = { dispose() {
      disposed = true;
      if (watcher) { try { watcher.close(); } catch (_) { /* gone */ } watcher = null; }
      clearInterval(poll); clearInterval(settle);
      poll = settle = null;
    } };
    if (Array.isArray(context.subscriptions)) context.subscriptions.push(disposable);
    return disposable;
  } catch (e) {
    log(`the AI activity bar icon: ${(e && e.message) || e}`);
    return null;
  }
}

/**
 * At the Agents part's start: the icon set (syncBarIcon), newer versions patched as they land (watchUpdates), and, when
 * this window read the other icon, a reload offered once. Resolves when the offer is answered; never rejects.
 */
function startBarIcon({ vscode, context, mark, log = () => {}, ...timing }) {
  const changed = syncBarIcon({ vscode, context, mark, log });
  watchUpdates({ vscode, context, mark, log, ...timing });
  if (!changed) return Promise.resolve();
  return Promise.resolve()
    .then(() => vscode.window.showInformationMessage(mark ? "The company's icon shows after a reload." : 'The AI icon shows after a reload.', 'Reload'))
    .then((pick) => (pick === 'Reload' ? vscode.commands.executeCommand('workbench.action.reloadWindow') : undefined))
    .catch((e) => log(`the AI activity bar icon: ${(e && e.message) || e}`));
}

module.exports = { setBarIcon, syncBarIcon, watchUpdates, startBarIcon };
