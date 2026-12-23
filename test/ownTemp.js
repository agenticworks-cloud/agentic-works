'use strict';
// A temp folder of this process's own, removed as it ends (note 101, "Tests and packaging"). A test file that makes
// folders there loads this first: os.tmpdir() is that folder from then on, for the file and for the programs it starts.
// As a program, `node test/ownTemp.js <command>` runs the command with one, and fails if the command passes but leaves
// something in it; `make test` runs so. A run that is killed leaves its folder.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// a short one: a socket's path has some 100 characters at most, and what the parts add to it takes about 50. So it's in
// /tmp when the temp folder is as long as macOS's, as with the Agents part's shortTmp.js
const long = process.platform !== 'win32' && path.join(os.tmpdir(), 'awt-XXXXXX').length > 50;
const own = fs.mkdtempSync(path.join(long ? '/tmp' : os.tmpdir(), 'awt-'));
process.env.TMPDIR = own;
process.on('exit', () => {
  try { fs.rmSync(own, { recursive: true, force: true }); } catch (_) { /* left for the system */ }
});

if (require.main === module) {
  process.on('SIGINT', () => {});   // Ctrl-C reaches the command too: this ends after it, and removes the folder
  const r = spawnSync(process.argv[2], process.argv.slice(3), { stdio: 'inherit' });
  if (r.error) console.error(r.error.message);
  process.exitCode = r.status === null ? 1 : r.status;
  if (r.status === 0) {
    const kinds = new Map();
    for (const name of fs.readdirSync(own).sort()) {
      if (name === 'node-compile-cache') continue;   // Node's own, which npm turns on: no test's
      const kind = name.replace(/(?<=[-_.])[A-Za-z0-9]{6}$/, '*');   // mkdtemp's six letters
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
    }
    if (kinds.size) {
      console.error(`Left in the temp folder by the tests: ${[...kinds].map(([k, n]) => (n > 1 ? `${k} (${n})` : k)).join(', ')}. The test file that makes them loads test/ownTemp.js first.`);
      process.exitCode = 1;
    }
  }
}
