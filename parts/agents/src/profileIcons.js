'use strict';
// A profile's icon (note 205, "A profile's icon"): the icons, each way's own, the one a profile shows, and the file
// beside the profiles list that keeps the icons picked. Pure: it reads and writes only the files it is given.
const fs = require('fs');
const path = require('path');
const { readState, writeAtomic } = require('./profileFolder');

const ICONS_FILE = '~/.config/agentic-works/profile-icons.json';

/** Agentic Works' own drawings, their files in the part's media/. Each is offered always: it ships with the part. */
const DRAWINGS = [
  { id: 'cube', name: 'Bedrock', still: { light: 'cube-light.svg', dark: 'cube-dark.svg' }, moving: { light: 'cube-working-light.svg', dark: 'cube-working-dark.svg' } },
];

/** The icons in the order they are offered; read from DRAWINGS each time. */
const icons = () => ['claude', 'codex', ...DRAWINGS.map((d) => d.id), 'company'];

const drawing = (id) => DRAWINGS.find((d) => d.id === id);

/** An icon's name; undefined for the company's (its file's `name`, which the host has) and for ids not known. */
function iconName(id) {
  if (id === 'claude') return 'Claude';
  if (id === 'codex') return 'Codex';
  return drawing(id)?.name;
}

/** The icon a way shows: its vendor's, the cube for Bedrock. */
function wayIcon(p) {
  if (p.way === 'bedrock') return 'cube';
  return p.vendor === 'codex' ? 'codex' : 'claude';
}

/** The icon a profile shows: the company's mark for the company's profile, else its pick, else its way's; each only when offered. */
function iconFor(p, picks, offered) {
  if (!p) return null;
  const own = offered.includes(wayIcon(p)) ? wayIcon(p) : null;
  if (p.company === true) return offered.includes('company') ? 'company' : own;
  const pick = picks && picks[p.id] && picks[p.id].icon;
  return typeof pick === 'string' && offered.includes(pick) ? pick : own;
}

/** The entries kept from the file's parsed object: those with a string `icon`, as `{ icon }`. */
function picksOf(raw) {
  const out = {};
  for (const [id, e] of Object.entries(raw)) {
    if (e && typeof e === 'object' && typeof e.icon === 'string') out[id] = { icon: e.icon };
  }
  return out;
}

/** The picks by profile id, and whether the file could be read ({} when it is missing). */
function readIconsFile(file) {
  const raw = readState(file);
  return raw ? { picks: picksOf(raw), ok: true } : { picks: {}, ok: false };
}

/** The file's object as it is, to change one key of; a file that can't be read throws, so it is never written over. */
function objectToWrite(file) {
  const raw = readState(file);
  if (!raw) throw new Error(`${file} can't be read, or isn't an object of icons; it is left as it is.`);
  return raw;
}

/** Keeps `{ icon }` for the profile `id`; `icon` being its `way`'s own deletes the entry. Other entries stay as they are. */
function setIcon(file, id, icon, way) {
  const all = objectToWrite(file);
  if (icon === way) { removeKey(file, all, id); return; }
  if (all[id] && Object.keys(all[id]).length === 1 && all[id].icon === icon) return;
  all[id] = { icon };
  writeAtomic(file, JSON.stringify(all, null, 2) + '\n');
}

/** Drops the profile's entry; the others stay. Throws as setIcon does. */
function removeIcon(file, id) { removeKey(file, objectToWrite(file), id); }

function removeKey(file, all, id) {
  if (!(id in all)) return;
  delete all[id];
  writeAtomic(file, JSON.stringify(all, null, 2) + '\n');
}

/** Tells `onChange` of a write to the file, as ProfileStore.watch does: the folder is watched, as a rename replaces the file. */
function watchIcons(file, onChange) {
  const dir = path.dirname(file), base = path.basename(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const watcher = fs.watch(dir, { persistent: false }, (_event, name) => {
    if (name && name !== base) return;
    onChange();
  });
  watcher.on('error', () => {});
  return { close() { watcher.close(); } };
}

module.exports = { ICONS_FILE, DRAWINGS, icons, drawing, iconName, wayIcon, iconFor, readIconsFile, setIcon, removeIcon, watchIcons };
