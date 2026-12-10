'use strict';
// The status bar item of codebase search (docs/notes/206): indexing progress, and a click pauses or resumes it.
const path = require('path');

function running(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

const WAITS = { battery: 'on battery', disk: 'under 2 GiB free', switches: 'the search switches cannot be read' };

/** What the item shows for the service's progress.json and the user's pause file: { show, text, tooltip }. */
function barState(progress, userPaused, alive = running) {
  const hidden = { show: false, text: '', tooltip: '' };
  if (!progress || !alive(progress.pid) || !(progress.waiting > 0)) return hidden;
  const copies = progress.copies, ready = Math.max(0, copies - progress.waiting);
  if (userPaused) return { show: true, text: `$(debug-pause) Indexing paused ${ready}/${copies}`, tooltip: `Codebase search: indexing paused, ${ready} of ${copies} repositories indexed. Click to resume.` };
  if (WAITS[progress.paused]) return { show: true, text: `$(debug-pause) Indexing waits ${ready}/${copies}`, tooltip: `Codebase search: indexing waits: ${WAITS[progress.paused]}. Click to pause it.` };
  let tip = `Codebase search: ${ready} of ${copies} repositories indexed.`;
  const j = progress.job;
  if (j) tip += ` Now: ${path.basename(j.root)}, ${j.phase === 'keywords' ? 'files' : 'vectors'} ${j.done} of ${j.total}.`;
  return { show: true, text: `$(sync~spin) Indexing ${ready}/${copies}`, tooltip: `${tip} Click to pause.` };
}

class SearchStatusBar {
  constructor({ vscode, codeIndex, everyMs = 3000 }) {
    this.vscode = vscode; this.codeIndex = codeIndex; this.everyMs = everyMs;
    this.item = null; this.timer = null;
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
  }
  dispose() { this.stop(); if (this.item) { this.item.dispose(); this.item = null; } }
  refresh() {
    if (!this.item) return;
    let s;
    try { s = barState(this.codeIndex.progress(), this.codeIndex.paused()); } catch (_) { s = { show: false }; }
    if (!s.show) { this.item.hide(); return; }
    this.item.text = s.text; this.item.tooltip = s.tooltip; this.item.show();
  }
  toggle() {
    this.codeIndex.setPaused(!this.codeIndex.paused());
    this.refresh();
  }
}

module.exports = { barState, SearchStatusBar };
