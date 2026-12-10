'use strict';
// What Email tells Perch (the agents part) about the thread in front. Perch asks pigeon.activeThreadFile as its tabs
// change, and keeps the answer; a copy written again changes nothing it would see. perch.frontChanged makes it ask
// again. Parts talk only through commands, and Perch may be absent or not started yet, so a failure is ignored.

/** A function that runs perch.frontChanged once for all of one tick's calls. */
function createFrontSignal(vscode) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; return vscode.commands.executeCommand('perch.frontChanged'); }).catch(() => { /* no Perch */ });
  };
}

module.exports = { createFrontSignal };
