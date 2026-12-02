'use strict';
// What jay tells Perch (the agents part) about the ticket or page in front. Perch asks jay.activeIssueFile and
// jay.activePageFile as its tabs change, and keeps the answer; a ticket that finishes loading after that question, or a file
// written again, changes nothing it would see. perch.frontChanged makes it ask again. Parts talk only through commands, and
// Perch may be absent or not started yet, so a failure is ignored.

/** A function that runs perch.frontChanged once for all of one tick's calls. */
function createFrontSignal(vscode) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; return vscode.commands.executeCommand('perch.frontChanged'); }).catch(() => { /* no Perch */ });
  };
}

/**
 * Why an answer for Perch is null, logged once per reason: Perch asks on every change of tabs, and a line each time would
 * bury the one that explains a missing file. say(null) is a good answer: the next failure is logged again.
 */
function createWhy(log, prefix) {
  let last = null;
  return (reason) => {
    if (reason === last) return;
    last = reason;
    if (reason) log(`${prefix}: no file for the agent: ${reason}`);
  };
}

module.exports = { createFrontSignal, createWhy };
