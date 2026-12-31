'use strict';
// The user's choice of the company's skills: ~/.config/agentic-works/skill-choices.json, { skills: { <id>: true|false } },
// written by the Skills list's switches (parts/agents) and read by the pass that copies the skills (src/skills.js). A
// skill is kept there only while its choice differs from the company file's `default`, so one never touched follows the
// company's default, and a company installer that rewrites the company file never touches the choices.
// Beside them, `catalogs: { <server id>: false }`: a company's skill catalog (an MCP server the company file marks
// skillCatalog) turned off in the Skills or the MCP list. A catalog is on unless turned off, so only `false` is kept.
// This file is copied byte for byte to parts/agents/src/skillChoices.js (a part never requires Agentic Works' src/); an
// Agentic Works test checks the copies match.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CHOICES = '.config/agentic-works/skill-choices.json';
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const SERVER_ID = /^[A-Za-z0-9_-]+$/;   // company.js's mcpServers id

// one map of the file, { id: boolean }, anything malformed dropped
function readMap(home, key, idOk) {
  let r;
  try { r = JSON.parse(fs.readFileSync(path.join(home, CHOICES), 'utf8')); } catch (_) { return {}; }
  const m = r && typeof r[key] === 'object' && r[key] && !Array.isArray(r[key]) ? r[key] : {};
  const out = {};
  for (const [id, on] of Object.entries(m)) if (idOk.test(id) && typeof on === 'boolean') out[id] = on;
  return out;
}

/** The choices, by skill id; anything malformed in the file dropped. */
function readChoices(home = os.homedir()) { return readMap(home, 'skills', ID); }

/** The catalogs turned off, by server id ({ <id>: false }); anything malformed dropped. */
function readCatalogs(home = os.homedir()) { return readMap(home, 'catalogs', SERVER_ID); }

/** Whether a company's skill catalog is on: unless turned off. */
function catalogOn(id, catalogs) { return catalogs[id] !== false; }

// written whole, at once, its owner's only; a map left empty is left out
function write(home, skills, catalogs) {
  const file = path.join(home, CHOICES);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const out = { skills };
  if (Object.keys(catalogs).length) out.catalogs = catalogs;
  const tmp = `${file}.${process.pid}-${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Whether a company skill ({ id, default }) is on: the user's choice, else the company's default. */
function isOn(skill, choices) {
  return Object.prototype.hasOwnProperty.call(choices, skill.id) ? choices[skill.id] : skill.default !== false;
}

/** The company's skills split by the choices: those to copy, and the ids to remove. */
function split(skills, choices) {
  return { on: skills.filter((s) => isOn(s, choices)), off: skills.filter((s) => !isOn(s, choices)).map((s) => s.id) };
}

/**
 * Turn skills on or off: `changes` is { <id>: true|false }, each an id of `skills` (the company file's). A choice equal
 * to the default is forgotten. Written whole, at once, its owner's only. Returns the choices now.
 */
function choose(home, skills, changes) {
  const choices = readChoices(home);
  for (const [id, on] of Object.entries(changes)) {
    const s = skills.find((x) => x.id === id);
    if (!s || typeof on !== 'boolean') continue;
    if (on === (s.default !== false)) delete choices[id]; else choices[id] = on;
  }
  write(home, choices, readCatalogs(home));
  return choices;
}

/** Turn a company's skill catalog (its MCP server's id) on or off. Returns the catalogs turned off now. */
function chooseCatalog(home, id, on) {
  if (typeof id !== 'string' || !SERVER_ID.test(id)) throw new Error(`not a catalog id: ${JSON.stringify(id)}`);
  const catalogs = readCatalogs(home);
  if (on) delete catalogs[id]; else catalogs[id] = false;
  write(home, readChoices(home), catalogs);
  return catalogs;
}

module.exports = { CHOICES, readChoices, isOn, split, choose, readCatalogs, catalogOn, chooseCatalog };
