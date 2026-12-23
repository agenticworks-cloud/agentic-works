'use strict';
// The status bar item of codebase search (docs/notes/241): indexing progress, and a click pauses or resumes it. The same
// state is told to the index panel under a tab's composer, for its line and the footer's pill, the status bar being
// hidden by default.
const path = require('path');

function running(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

const WAITS = { battery: 'on battery', disk: 'under 2 GiB free', switches: 'the search switches cannot be read' };

/**
 * What the indexer is doing, from the service's progress.json and the user's pause file: null while nothing waits or no
 * service runs; else { state, ready, copies, why, job }. `state` is 'indexing', 'paused' (the user's pause) or 'waits'
 * (`why`: on battery, the disk, the switches' file); `ready` of `copies` wait for nothing; `job`, while indexing, is the
 * repository being indexed, { name, phase: 'files' or 'vectors', done, total }, or null.
 */
function indexing(progress, userPaused, alive = running) {
  if (!progress || !alive(progress.pid) || !(progress.waiting > 0) || !Number.isFinite(progress.copies)) return null;
  const copies = progress.copies, ready = Math.max(0, copies - progress.waiting);
  if (userPaused) return { state: 'paused', ready, copies, why: null, job: null };
  if (WAITS[progress.paused]) return { state: 'waits', ready, copies, why: WAITS[progress.paused], job: null };
  const j = progress.job;
  const job = j && typeof j.root === 'string' ? { name: path.basename(j.root), phase: j.phase === 'keywords' ? 'files' : 'vectors', done: j.done, total: j.total } : null;
  return { state: 'indexing', ready, copies, why: null, job };
}

/** What the item shows for that state: { show, text, tooltip }. */
function barOf(s) {
  if (!s) return { show: false, text: '', tooltip: '' };
  const { ready, copies } = s;
  if (s.state === 'paused') return { show: true, text: `$(debug-pause) Indexing paused ${ready}/${copies}`, tooltip: `Codebase search: indexing paused, ${ready} of ${copies} repositories indexed. Click to resume.` };
  if (s.state === 'waits') return { show: true, text: `$(debug-pause) Indexing waits ${ready}/${copies}`, tooltip: `Codebase search: indexing waits: ${s.why}. Click to pause it.` };
  const now = s.job ? ` Now: ${s.job.name}, ${s.job.phase} ${s.job.done} of ${s.job.total}.` : '';
  return { show: true, text: `$(sync~spin) Indexing ${ready}/${copies}`, tooltip: `Codebase search: ${ready} of ${copies} repositories indexed.${now} Click to pause.` };
}

/** What the item shows for the service's progress.json and the user's pause file: { show, text, tooltip }. */
function barState(progress, userPaused, alive = running) { return barOf(indexing(progress, userPaused, alive)); }

class SearchStatusBar {
  /** `onState(state)`: told each change of indexing()'s state while the item runs, and null once it stops. */
  constructor({ vscode, codeIndex, everyMs = 3000, onState = () => {} }) {
    this.vscode = vscode; this.codeIndex = codeIndex; this.everyMs = everyMs; this.onState = onState;
    this.item = null; this.timer = null; this.state = null; this.told = 'null';
  }
  start() {
    if (!this.item) {
      this.item = this.vscode.window.createStatusBarItem('perch.codebaseIndex', this.vscode.StatusBarAlignment.Right, 50);
      this.item.command = 'perch.codebaseIndex.pause';
    }
    if (!this.timer) { this.timer = setInterval(() => this.refresh(), this.everyMs); if (this.timer.unref) this.timer.unref(); }
    this.refresh();
  }
  /** Hidden, its timer cleared; start() shows it again. */
  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.item) this.item.hide();
    this.tell(null);
  }
  dispose() { this.stop(); if (this.item) { this.item.dispose(); this.item = null; } }
  refresh() {
    if (!this.item) return;
    let s;
    try { s = indexing(this.codeIndex.progress(), this.codeIndex.paused()); } catch (_) { s = null; }
    const b = barOf(s);
    if (b.show) { this.item.text = b.text; this.item.tooltip = b.tooltip; this.item.show(); } else this.item.hide();
    this.tell(s);
  }
  /** The state kept, and told when it changed; a listener that throws changes nothing here. */
  tell(s) {
    const key = JSON.stringify(s);
    if (key === this.told) return;
    this.told = key; this.state = s;
    try { this.onState(s); } catch (_) { /* the pages' business */ }
  }
  toggle() {
    this.codeIndex.setPaused(!this.codeIndex.paused());
    this.refresh();
  }
}

module.exports = { barState, indexing, SearchStatusBar };
