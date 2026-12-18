'use strict';
// Where an older place's code index and voice models are, so the install at the new place takes them rather than
// downloading again. The carry-over (at Agentic Works' start) notes them in ~/.local/share/agentic-works/carried-over.json,
// as installs.<kind>.models, for each of the two that the older place had installed; this reads that file, and nothing
// else. No VS Code dependency.

const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * @param {'codeindex'|'voice'} kind
 * @param {string} [home]  the user's home
 * @returns {string|null}  the older place's models folder, while it is there; none otherwise
 */
function oldModels(kind, home = os.homedir()) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(home, '.local', 'share', 'agentic-works', 'carried-over.json'), 'utf8'));
    const dir = record && record.installs && record.installs[kind] && record.installs[kind].models;
    if (typeof dir !== 'string' || !dir || !fs.statSync(dir).isDirectory()) return null;
    return dir;
  } catch (_) { return null; }
}

module.exports = { oldModels };
