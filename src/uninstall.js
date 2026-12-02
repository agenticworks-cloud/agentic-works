'use strict';
// VS Code runs this after Agentic Works is uninstalled (vscode:uninstall, note 113): the secret check's uninstall
// first (note 112), then Agentic Works' own skill (only while unedited) and the parts' copies. Each step is tried on
// its own; run as a program it never fails, as VS Code ignores the answer.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { syncSkills, OWN_RECORD } = require('./skills');
const { uninstall, paths } = require('../parts/agents/src/secretHookInstall');

// The copies of the front item the parts write, relative to the home.
const COPIES = [
  '.chirp/current.teams',
  '.jay/current.jira',
  '.jay/current.confluence',
  '.cache/agentic-works/repo-pages/current-pr.md',
  '.cache/agentic-works/repo-pages/current-commit.md',
];

function uninstallAll({ home, env, log = () => {} }) {
  const step = (name, fn) => { try { fn(); } catch (e) { log(`Uninstall: ${name}: ${e.message}`); } };
  step('secret check', () => uninstall(paths(env)));
  step('own skill', () => syncSkills([], { home, record: OWN_RECORD, gone: 'gone with Agentic Works', log }));
  for (const c of COPIES) step(c, () => fs.rmSync(path.join(home, c), { force: true }));
}

module.exports = { COPIES, uninstallAll };

if (require.main === module) {
  try { uninstallAll({ home: os.homedir(), env: process.env }); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
