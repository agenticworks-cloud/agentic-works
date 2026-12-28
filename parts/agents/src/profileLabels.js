'use strict';
// The labels that make groups of profiles, and which accounts have Due date on (note 232, "What is kept, and where"): a
// file of their own beside the profiles list, as a new field in the list would lock older installs out of it.
const { readState, writeAtomic } = require('./profileFolder');
const { watchIcons: watchLabels } = require('./profileIcons');
const { cleanLabel, labelKey } = require('./profileGroups');

const LABELS_FILE = '~/.config/agentic-works/profile-labels.json';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// the file's object, {} when there is none; null for one that can't be read, or is a later version's
function read(file) {
  const raw = readState(file);
  const known = raw && (raw.version === undefined || raw.version === 1)
    && [raw.labels, raw.due].every((v) => v === undefined || isObject(v));
  return known ? raw : null;
}

/** `{ labels: { [id]: label }, due: { [id]: true }, ok }`: what isn't of its type is passed over. */
function readLabelsFile(file) {
  const raw = read(file);
  const { labels = {}, due = {} } = raw || {};
  return {
    labels: Object.fromEntries(Object.entries(labels).map(([id, v]) => [id, cleanLabel(v)]).filter(([, v]) => v)),
    due: Object.fromEntries(Object.entries(due).filter(([, v]) => v === true)),
    ok: !!raw,
  };
}

// Read, changed and written at once, so two windows lose nothing of each other's. `edit` is given Maps, as ids are
// any words; what it leaves alone, and a later build's fields, stay as they are.
function change(file, edit) {
  const raw = read(file);
  if (!raw) throw new Error(`${file} can't be read, or isn't this version's; it is left as it is.`);
  const labels = new Map(Object.entries(raw.labels || {})), due = new Map(Object.entries(raw.due || {}));
  const was = JSON.stringify([[...labels], [...due]]);
  edit(labels, due);
  if (JSON.stringify([[...labels], [...due]]) === was) return;
  const next = { ...raw, version: 1, labels: Object.fromEntries(labels), due: Object.fromEntries(due) };
  writeAtomic(file, JSON.stringify(next, null, 2) + '\n');
}

const idsIn = (labels, key) => [...labels].filter(([, v]) => labelKey(v) === key).map(([id]) => id);

/**
 * Gives each id its label; '' takes it off. An account that leaves its group this way leaves its Due date too. `on`, for
 * a group that is made: those of the ids with Due date on from now, and no other of them, whatever it had.
 */
function setLabels(file, given, on) {
  change(file, (labels, due) => {
    for (const [id, text] of Object.entries(given)) {
      const label = cleanLabel(text);
      if (on || labelKey(labels.get(id)) !== labelKey(label)) due.delete(id);
      if (on && on.includes(id)) due.set(id, true);
      if (label) labels.set(id, label); else labels.delete(id);
    }
  });
}

/** Renames a group: the label of all its accounts. */
function renameLabel(file, key, to) {
  const from = labelKey(key), name = cleanLabel(to);
  // no key is what a label that isn't text has, which is left as it is
  if (!from || !name) return;
  change(file, (labels) => { for (const id of idsIn(labels, from)) labels.set(id, name); });
}

/** Takes the label off all of a group's accounts, and their Due dates. */
function removeLabel(file, key) {
  const from = labelKey(key);
  if (!from) return;
  change(file, (labels, due) => { for (const id of idsIn(labels, from)) { labels.delete(id); due.delete(id); } });
}

/** An account's Due date, on or off: of neighbours in a group with it on, the one whose week resets first is used first. */
function setDue(file, id, on) {
  change(file, (_labels, due) => { if (on) due.set(id, true); else due.delete(id); });
}

/** Due date off for all the accounts of a label. */
function clearDue(file, key) {
  const of = labelKey(key);
  if (!of) return;
  change(file, (labels, due) => { for (const id of idsIn(labels, of)) due.delete(id); });
}

module.exports = { LABELS_FILE, readLabelsFile, setLabels, renameLabel, removeLabel, setDue, clearDue, watchLabels };
