'use strict';
// Loaded by `npm test` (--require) into the runner and, passed on by it, into each test file's process. Under
// --test-force-exit a file's process ends with process.exit() once its last report is handed to stdout; what the
// pipe to the runner hasn't taken by then is lost, and a runner that reads slowly hears of fewer tests than ran
// (Agentic Works' docs/notes/101-agentic-works.md, "Tests and packaging"). With blocking writes each report is in
// the pipe before the next line runs.
for (const stream of [process.stdout, process.stderr]) {
  if (stream._handle && typeof stream._handle.setBlocking === 'function') stream._handle.setBlocking(true);
}
