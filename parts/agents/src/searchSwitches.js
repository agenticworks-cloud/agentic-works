'use strict';
// Codebase search switches (note 206): which workspaces and copies are searched, in one JSON file,
// { workspaces: { real path: bool }, copies: { real path: bool } }. The Python side (codeindex/scope.py) reads the same
// file and applies the same rule; test/fixtures/search-switches.json is run through both.
const fs = require('fs');
const os = require('os');
const path = require('path');

const SWITCHES_FILE = path.join(os.homedir(), '.config', 'agentic-works', 'codebase-search.json');

const holds = (holder, p) => p === holder || p.startsWith(holder.replace(/\/+$/, '') + '/');

function holderValue(holder, holders, store) {
  const v = store.workspaces[holder];
  if (typeof v === 'boolean') return v;
  const outer = holders.filter((h) => h !== holder && holds(h, holder));
  if (outer.length) return holderValue(outer.reduce((a, b) => (b.length > a.length ? b : a)), holders, store);
  return true;
}

function byHolders(p, holders, store) {
  const above = holders.filter((h) => h !== p && holds(h, p));
  if (!above.length) return { value: true, from: 'none', place: null };
  const h = above.reduce((a, b) => (b.length > a.length ? b : a));
  return { value: holderValue(h, holders, store), from: 'workspace', place: h };
}

/**
 * Whether `p` (a real path) is searched, and why: { value, from, place }. `kind` is 'checkout', 'worktree' or 'folder';
 * `main` a worktree's main checkout (or null); `holders` the workspace folders; `store` what `read()` gives.
 */
function switchOf(p, { kind, main, holders = [], store: raw }) {
  const store = { workspaces: (raw && raw.workspaces) || {}, copies: (raw && raw.copies) || {} };
  const own = kind === 'folder' ? store.workspaces : store.copies;
  if (typeof own[p] === 'boolean') return { value: own[p], from: 'copy', place: p };
  if (kind === 'worktree' && main) {
    const m = store.copies[main];
    if (typeof m === 'boolean') return { value: m, from: 'main', place: main };
    return { value: byHolders(main, holders, store).value, from: 'main', place: main };
  }
  return byHolders(p, holders, store);
}

const isBools = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'boolean');

function createSearchSwitches({ file = process.env.CODEINDEX_SWITCHES || SWITCHES_FILE, realpath = fs.realpathSync } = {}) {
  function read() {
    let raw;
    try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {
      return e.code === 'ENOENT' ? { workspaces: {}, copies: {} } : null;
    }
    let data;
    try { data = JSON.parse(raw); } catch { return null; }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;
    const out = {};
    for (const key of ['workspaces', 'copies']) {
      const v = data[key] === undefined ? {} : data[key];
      if (!isBools(v)) return null;
      out[key] = { ...v };
    }
    return out;
  }

  function write(store) {
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  }

  const key = (p) => { try { return realpath(p); } catch { return path.resolve(p); } };

  function change(section, p, value) {
    const store = read() || { workspaces: {}, copies: {} };
    const k = key(p);
    if (value === null || value === undefined || (section === 'workspaces' && value === true)) delete store[section][k];
    else store[section][k] = !!value;
    write(store);
  }

  return {
    file,
    read,
    setWorkspace: (p, value) => change('workspaces', p, value),
    setCopy: (p, value) => change('copies', p, value),
  };
}

module.exports = { SWITCHES_FILE, switchOf, createSearchSwitches };
