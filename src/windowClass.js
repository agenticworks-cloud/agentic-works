'use strict';
// The dock (docs/notes/107): on Linux the launcher of Agentic Works' own VS Code starts it with SNAP_INSTANCE_NAME set
// to its name's slug, so VS Code names its windows' class <slug>_code and the dock shows them under the launcher's
// icon. VS Code then sets CHROME_DESKTOP=<slug>_code.desktop, and everything it starts inherits both: an Electron
// program started with that CHROME_DESKTOP, or a VS Code with that SNAP_INSTANCE_NAME, would put its windows under the
// same icon. snapd sets SNAP with SNAP_INSTANCE_NAME, so one without SNAP is the launcher's: both are taken out of the
// extension host's environment, which what Agentic Works starts (the agents, the helpers, git) is given; a
// CHROME_DESKTOP of another name is left. Its terminals: VS Code takes SNAP_* out of them itself, and the installer's
// terminal setting takes out CHROME_DESKTOP.
function dropWindowClassName(env = process.env) {
  if (env.SNAP_INSTANCE_NAME === undefined || env.SNAP !== undefined) return false;
  if (env.CHROME_DESKTOP === `${env.SNAP_INSTANCE_NAME}_code.desktop`) delete env.CHROME_DESKTOP;
  delete env.SNAP_INSTANCE_NAME;
  return true;
}

module.exports = { dropWindowClassName };
