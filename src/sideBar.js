'use strict';
// The side bar's view at a start (docs/notes/101, 2026-12-15). VS Code reopens the side bar's last view only after
// Reload Window; any other start opens the Explorer. So Agentic Works remembers which of its own side bar views showed
// last, per window and folder (workspaceState), and at a start opens it again when VS Code didn't. Its parts' views say
// when they show or hide through the `sideBarViews` service; a view of VS Code's or another extension's can't be told,
// so a side bar left on one, or closed, records `none` and starts as VS Code starts it.

const KEY = 'agenticWorks.sideBar.last';
const WAIT_MS = 1000;
// each side bar view, by its container (agentic-works.contributes.json); the PRs view is in the bottom panel, which
// VS Code restores itself
const CONTAINERS = { 'perch.main': 'perch', 'pigeon.list': 'pigeon', 'jay.sidebar': 'jay', 'gannet.main': 'gannet', 'chirp.sidebar': 'chirp' };
const KNOWN = new Set(Object.values(CONTAINERS));

class SideBarMemory {
  // `state`: a memento (workspaceState); `run`: executeCommand; `isOn(container)`: its part on and started;
  // `editorActive()`: an editor tab had the focus's group; `setTimer`/`clearTimer`: setTimeout's pair (fakes in tests)
  constructor({ state, run, isOn, editorActive, log, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { state, run, isOn, editorActive, log, setTimer, clearTimer });
    this.visible = new Set();   // the containers whose view says it is visible
    this.noneTimer = null;      // the second's wait before `none` is recorded
    this.disposed = false;
  }

  // the service's one call, from a part's view: when it is resolved, and at each change of its visibility
  shown(viewId, visible) {
    const container = CONTAINERS[viewId];
    if (!container || this.disposed) return;
    if (visible) {
      this.visible.add(container);
      this.cancelNone();
      this.write(container);
      return;
    }
    this.visible.delete(container);
    if (this.visible.size || this.noneTimer) return;
    // one of ours replacing another hides the first before it shows the second: wait a second before `none`
    this.noneTimer = this.setTimer(() => {
      this.noneTimer = null;
      if (!this.visible.size && !this.disposed) this.write('none');
    }, WAIT_MS);
  }

  cancelNone() { if (this.noneTimer) { this.clearTimer(this.noneTimer); this.noneTimer = null; } }

  write(value) {
    if (this.state.get(KEY) === value) return;
    Promise.resolve(this.state.update(KEY, value)).catch((err) => this.log(`Agentic Works could not record the side bar's view: ${err && err.message}`));
  }

  // At a start, once the parts have started and the first start's openings are done: the last view, unless the record
  // says none, its part is off, `skip` (the first start has just opened the Perch view), or one of ours shows within a
  // second (VS Code reopened it, after a reload, or he picked one).
  async restore({ skip = false } = {}) {
    const want = this.state.get(KEY);
    if (skip || this.disposed || !KNOWN.has(want) || !this.isOn(want)) return;
    const hadEditor = !!this.editorActive();
    await new Promise((resolve) => { this.setTimer(resolve, WAIT_MS); });
    if (this.disposed || this.visible.size) return;
    try {
      await this.run(`workbench.view.extension.${want}`);
      // opening a container focuses it: the focus goes back where VS Code put it, an editor tab
      if (hadEditor) await this.run('workbench.action.focusActiveEditorGroup');
    } catch (err) {
      this.log(`Agentic Works could not reopen the side bar's view: ${err && err.message}`);
    }
  }

  // Agentic Works stopping (a window closing): a `none` still waiting isn't written, and nothing is after
  dispose() { this.disposed = true; this.cancelNone(); }
}

module.exports = { SideBarMemory, KEY, CONTAINERS, WAIT_MS };
