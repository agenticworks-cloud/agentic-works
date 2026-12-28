'use strict';
// VS Code runs this after Agentic Works is uninstalled (vscode:uninstall, note 250): the secret check's uninstall first
// (note 720), then aw-mcp-filter's entries put back as the servers' own (note 722), then Agentic Works' own skill (only
// while unedited), the parts' copies, what Codex tabs have of the company's server (note 823) and the settings with a
// key that a killed window left (note 213), and last the clean-up of an older version's places, which deletes them only
// when nothing older is installed or running (note 131). Each step is tried on its own, and a failed one is logged (to
// stderr as a program, as are the clean-up's lines); run as a program it exits 0, as VS Code ignores the answer. A
// folder where a copy should be isn't one Agentic Works wrote, so it is left and logged.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { syncSkills, OWN_RECORD, OLD_OWN_RECORD } = require('./skills');
const { unwrapFilters } = require('./claudeMcp');
const { cleanUp } = require('./cleanUp');
const { uninstall, paths } = require('../parts/agents/src/secretHookInstall');
const { clearLeftovers } = require('../parts/agents/src/settingsFile');

// The copies of the front item the parts write, Teams' and Email's lists of what needs him (note 630) and Teams' chat
// names (note 242), relative to the home.
const COPIES = [
  '.cache/agentic-works/current.teams',
  '.cache/agentic-works/current.jira',
  '.cache/agentic-works/current.confluence',
  '.cache/agentic-works/current-pr.md',
  '.cache/agentic-works/current-commit.md',
  '.cache/agentic-works/current.email',
  '.cache/agentic-works/needs-you.teams',
  '.cache/agentic-works/needs-you.email',
  '.cache/agentic-works/chat-names.teams',
];
// The lists of the company's server's tools, and the skills got with it: folders of Agentic Works' alone.
const FOLDERS = ['.cache/agentic-works/company-servers', '.cache/agentic-works/codex-skills'];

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
  step('own skill', () => syncSkills([], { home, record: OWN_RECORD, beginFrom: OLD_OWN_RECORD, gone: 'gone with Agentic Works', log }));
  for (const c of COPIES) step(c, () => fs.rmSync(path.join(home, c), { force: true }));
  for (const f of FOLDERS) step(f, () => fs.rmSync(path.join(home, f), { recursive: true, force: true }));
  // a Claude process's settings with its key: those of a window that still runs, in another kind of VS Code say, stay
  step('keys left behind', () => clearLeftovers({ home, wait: 0 }));
  // last: the own skill's step has read the older version's record (beginFrom), which the clean-up may delete
  step('clean-up', () => cleanUp({ home, env, log }));
}

module.exports = { COPIES, uninstallAll };

if (require.main === module) {
  try { uninstallAll({ home: os.homedir(), env: process.env, log: (l) => console.error(l) }); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
