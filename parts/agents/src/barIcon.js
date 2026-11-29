'use strict';
// The AI activity bar icon (note 101, "The company's mark on the AI activity bar"). VS Code takes a view container's
// icon from the manifest only, as a file in the extension's folder, and draws its shape in the bar's own colour. So the
// company's mark, the company file's icons.ai, is copied over that file, media/ai.svg, as the Agents part starts, and
// the bird, media/perch.svg, back over it when the company names none. VS Code reads the file as a window starts: a
// change shows from the next start. Before the first, a company's installer has put it in already (the installer's
// helper, ai-icon).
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

module.exports = { setBarIcon, syncBarIcon };
