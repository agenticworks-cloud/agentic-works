'use strict';
// For partsTestReports.test.js: a test file that stops its runner reading (SIGSTOP to its parent), fills the pipe to
// it, then has AW_REPORTS_COUNT tests reported. Its process.exit() leaves a mark, so that test knows when to let the
// runner read again. Run any other way, it stops nothing and fails.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = process.env.AW_REPORTS_DIR;
const count = Number(process.env.AW_REPORTS_COUNT);

test('the runner stops reading, and the pipe to it fills', () => {
  assert.ok(dir && count > 0 && process.env.NODE_TEST_CONTEXT === 'child-v8', 'run by partsTestReports.test.js alone');
  process.on('exit', () => fs.writeFileSync(path.join(dir, 'exited'), ''));
  process.kill(process.ppid, 'SIGSTOP');
  fs.writeFileSync(path.join(dir, 'stopped'), '');
  // Until a write is left waiting in this process (the pipe is full), or 1 MB. With blocking writes none is left
  // waiting: each write waits for the runner instead.
  const chunk = ' '.repeat(4096);
  for (let sent = 0; sent < 1 << 20 && process.stdout.writableLength === 0; sent += chunk.length) {
    process.stdout.write(chunk);
  }
});

for (let i = 1; i <= count; i++) test(`report ${i}`, () => {});
