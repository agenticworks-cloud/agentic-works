'use strict';
// A VS Code User folder for the tests: each profile's state database, as VS Code makes one (ItemTable: key, value; an
// extension's globalState under its id, as JSON). Made with python3, whose sqlite3 the script under test uses too.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { INSTALL_ID_KEY } = require('../src/companyChoices');
const manifest = require('../package.json');

const PINNED = 'workbench.activity.pinnedViewlets2';           // the activity bar's icons
const OWN_STATE = `${manifest.publisher}.${manifest.name}`;    // Agentic Works' globalState
const MAKE = [
  'import json, sqlite3, sys',
  'con = sqlite3.connect(sys.argv[1])',
  'con.execute("CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")',
  'for key, value in json.loads(sys.argv[2]).items(): con.execute("INSERT INTO ItemTable (key, value) VALUES (?, ?)", (key, value))',
  'con.commit()',
  'con.close()',
].join('\n');

// `user` made with `profiles`: { folder: { key: text } }, '' the default profile
function userFolder(user, profiles) {
  for (const [name, rows] of Object.entries(profiles)) {
    const storage = path.join(user, ...(name ? ['profiles', name] : []), 'globalStorage');
    fs.mkdirSync(storage, { recursive: true });
    const r = spawnSync('python3', ['-I', '-c', MAKE, path.join(storage, 'state.vscdb'), JSON.stringify(rows)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
  }
  return user;
}
// Agentic Works' globalState with this install's id in it
const state = (id) => JSON.stringify({ 'agenticWorks.firstStart.done': true, [INSTALL_ID_KEY]: id });

module.exports = { userFolder, state, PINNED, OWN_STATE };
