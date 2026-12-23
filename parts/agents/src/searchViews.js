'use strict';
// What the Repos part and a tab's footer are told of codebase search (note 241): the checkout a folder counts as, a
// workspace's and a copy's switch, and the index's line. Pure but for reading .git: no VS Code dependency.
const fs = require('fs');
const path = require('path');
const { switchOf } = require('./searchSwitches');

/**
 * The checkout `folder` counts as: the nearest folder with a `.git` up from it, itself included. { path, kind, main }:
 * kind 'worktree' when its `.git` is a file naming a git folder whose `commondir` leads to a folder named `.git`
 * (main: that folder's parent), else 'checkout'; in no checkout, 'folder' (path: its real path).
 */
function copyOf(folder, { realpath = fs.realpathSync } = {}) {
  const real = (p) => { try { return realpath(p); } catch (_) { return path.resolve(p); } };
  const start = real(folder);
  for (let d = start; ; d = path.dirname(d)) {
    const dot = path.join(d, '.git');
    let st = null;
    try { st = fs.statSync(dot); } catch (_) { /* none here */ }
    if (st) {
      if (st.isFile()) {
        try {
          const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dot, 'utf8'));
          if (m) {
            const gitdir = path.resolve(d, m[1].trim());
            const common = real(path.resolve(gitdir, fs.readFileSync(path.join(gitdir, 'commondir'), 'utf8').trim()));
            if (path.basename(common) === '.git') return { path: d, kind: 'worktree', main: path.dirname(common) };
          }
        } catch (_) { /* not a worktree of a main checkout: a checkout all the same */ }
      }
      return { path: d, kind: 'checkout', main: null };
    }
    if (path.dirname(d) === d) break;
  }
  return { path: start, kind: 'folder', main: null };
}

/** A workspace's switch: { path, value, machine }; a workspace with no value of its own is on. */
function workspaceView(p, { store, machine }) {
  const v = store && store.workspaces && store.workspaces[p];
  return { path: p, value: typeof v === 'boolean' ? v : true, machine };
}

/**
 * A copy's switch: { path, kind, value, from, place, back, machine }. `back` is the place the copy would borrow its value
 * from were its own dropped (switchOf on a store without it; a path), or null when it has none of its own or none to borrow from.
 */
function copyView(p, { store, holders = [], machine, kind, main }) {
  const got = switchOf(p, { kind, main, holders, store });
  let back = null;
  if (got.from === 'copy') {
    const own = kind === 'folder' ? 'workspaces' : 'copies';
    const without = { workspaces: Object.assign({}, store && store.workspaces), copies: Object.assign({}, store && store.copies) };
    delete without[own][p];
    back = switchOf(p, { kind, main, holders, store: without }).place;
  }
  return { path: p, kind, value: got.value, from: got.from, place: got.place, back, machine };
}

const ordinal = (n) => {
  const t = n % 100, s = ['th', 'st', 'nd', 'rd'];
  return n + (t >= 11 && t <= 13 ? 'th' : s[n % 10] || 'th');
};
// user: the pause from the footer's index panel, or the status bar's item (note 241)
const PAUSE = { battery: 'paused: on battery', disk: 'paused: under 2 GiB free', user: 'paused by you' };

/**
 * The index's line for a copy: `Index: {files} files · {state}`. `folder` is a row of codeIndex.status() with the
 * copy's `on` added; `meaning` whether search by meaning is installed.
 */
function indexLine(folder, meaning) {
  const f = folder || {};
  const head = `Index: ${Number(f.files || 0).toLocaleString('en-US')} files · `;
  if (f.on === false) return head + 'off';
  if (f.off) return head + 'off: .codebaseignore is *';
  if (f.failed) return head + 'set aside: it stopped the indexer twice';
  if (f.updating) return head + 'being built';
  if (!f.built) return head + 'not built yet';
  let s = head + 'keywords ready';
  if (meaning) s += ` · meaning ${f.sections ? Math.round(100 * (f.vectors || 0) / f.sections) : 0}%`;
  const queued = Number.isInteger(f.queued) ? f.queued : null;
  if (queued !== null) s += ` · ${ordinal(queued)} in the queue`;
  if (queued !== null && PAUSE[f.paused]) s += ` · ${PAUSE[f.paused]}`;
  return s;
}

/**
 * The index's row for a copy, the footer panel's columns (Sean, 2026-12-11): { files, sections, vectors, search, state }.
 * `vectors` is null without search by meaning. `search` and `state` say what the footer's do (webview.js indexSearch and
 * indexState), and `state` also says the queue paused by the user, as the index line did.
 */
function indexRow(folder, meaning) {
  const f = folder || {};
  const sections = f.sections || 0, vectors = f.vectors || 0;
  const short = !!meaning && sections > 0 && vectors < 0.9 * sections;   // the server's rule for search by meaning: 90% of the sections
  const search = f.on === false || f.off || f.built === undefined ? '—' : meaning && sections && !short ? 'meaning' : 'keywords';
  const queued = Number.isInteger(f.queued) && f.queued > 0 ? f.queued : null;
  let state;
  if (f.on === false) state = 'off';
  else if (f.off) state = 'off: .codebaseignore is *';
  else if (f.failed) state = 'set aside: it stopped the indexer twice';
  else if (f.updating) state = 'indexing files';
  else if (f.embedding) state = 'making vectors';
  else if ((!f.built || queued || short) && PAUSE[f.paused]) state = PAUSE[f.paused];
  else if (!f.built) state = 'not built yet' + (queued ? ', ' + ordinal(queued) + ' in the queue' : '');
  else if (queued) state = ordinal(queued) + ' in the queue';
  else if (short) state = `vectors ${vectors.toLocaleString('en-US')} of ${sections.toLocaleString('en-US')}`;
  else state = 'up to date';
  return { files: f.files || 0, sections, vectors: meaning ? vectors : null, search, state };
}

module.exports = { copyOf, workspaceView, copyView, indexLine, indexRow };
