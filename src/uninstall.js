'use strict';
// VS Code runs this after Agentic Works is uninstalled (vscode:uninstall, note 113): the secret check's uninstall
// first (note 112), then aw-mcp-filter's entries put back as the servers' own (note 124), then Agentic Works' own
// skill (only while unedited) and the parts' copies. Each step is tried on its own, and a failed one is logged (to
// stderr as a program); run as a program it exits 0, as VS Code ignores the answer. A folder where a copy should be
// isn't one Agentic Works wrote, so it is left and logged.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { syncSkills, OWN_RECORD } = require('./skills');
const { unwrapFilters } = require('./claudeMcp');
const { uninstall, paths } = require('../parts/agents/src/secretHookInstall');

// The copies of the front item the parts write, relative to the home.
const COPIES = [
  '.chirp/current.teams',
  '.jay/current.jira',
  '.jay/current.confluence',
  '.cache/agentic-works/repo-pages/current-pr.md',
  '.cache/agentic-works/repo-pages/current-commit.md',
  '.cache/agentic-works/email/current.email',
];

function uninstallAll({ home, env, log = () => {} }) {
  const step = (name, fn) => { try { fn(); } catch (e) { log(`Uninstall: ${name}: ${e.message}`); } };
  // the secret check's uninstall answers a failure ({ ok: false, error }) instead of throwing: logged as the others are
  step('secret check', () => { const r = uninstall(paths(env)); if (r && r.ok === false) throw new Error(r.error || r.reason); });
  // the program the filter's shim runs goes with Agentic Works: each server's own entry back, at user scope and in each
  // project's own, in <home>/.claude.json, which Connect your tools writes, and in the one in CLAUDE_CONFIG_DIR, Claude
  // Code's own when that names another folder. Each file is its own step: one that fails doesn't stop the other
  const own = path.join(home, '.claude.json');
  step('MCP filters', () => unwrapFilters(own));
  const other = env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, '.claude.json') : '';
  if (other && path.resolve(other) !== path.resolve(own)) step('MCP filters', () => unwrapFilters(other));
  step('own skill', () => syncSkills([], { home, record: OWN_RECORD, gone: 'gone with Agentic Works', log }));
  for (const c of COPIES) step(c, () => fs.rmSync(path.join(home, c), { force: true }));
}

module.exports = { COPIES, uninstallAll };

if (require.main === module) {
  try { uninstallAll({ home: os.homedir(), env: process.env, log: (l) => console.error(l) }); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
