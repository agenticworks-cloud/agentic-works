'use strict';
// The side bar's view at a start (docs/notes/101, 2026-12-15). VS Code reopens the side bar's last view only after
// Reload Window; any other start opens the Explorer. So Agentic Works remembers which of its own side bar views showed
// last, per window and folder (workspaceState), and at a start opens it again when VS Code didn't. Its parts' views say
// when they show or hide through the `sideBarViews` service; a view of VS Code's or another extension's can't be told,
// so a side bar left on one, or closed, records `none` and starts as VS Code starts it.
// The side bar dragged closed (docs/notes/101, 2026-12-20): VS Code hides the side bar when its edge is dragged under
// its minimum width (170 px). A view's page says when it is at that width, so a view hiding then was dragged shut, not
// hidden with Ctrl+B; with agenticWorks.sideBar.keep on, the side bar is opened again, on its own last view.

const KEY = 'agenticWorks.sideBar.last';
const WAIT_MS = 1000;
// A side bar dragged shut is opened again only once the drag is over: VS Code (1.148, splitview's resize) decides at
// each mouse move of a drag whether the side bar shows, so a reopen while the button is still down is hidden again by
// the next move, and VS Code then still counts it as shown (docs/notes/101, 2026-12-22)
const DRAG_MS = 700;
// each side bar view, by its container (agentic-works.contributes.json); the PRs view is in the bottom panel, which
// VS Code restores itself
const CONTAINERS = { 'perch.main': 'perch', 'pigeon.list': 'pigeon', 'jay.sidebar': 'jay', 'gannet.main': 'gannet', 'chirp.sidebar': 'chirp' };

class SideBarMemory {
  // `state`: a memento (workspaceState); `run`: executeCommand; `isOn(container)`: its part on and started;
  // `editorActive()`: an editor tab had the focus's group; `keep()`: the agenticWorks.sideBar.keep setting, read as a
  // view hides; `setTimer`/`clearTimer`: setTimeout's pair (fakes in tests); `key` and `containers`: the record, and
  // the views it is of, where they aren't the parts' (src/off.js)
  constructor({ state, run, isOn, editorActive, log, keep = () => false, setTimer = setTimeout, clearTimer = clearTimeout, key = KEY, containers = CONTAINERS }) {
    Object.assign(this, { state, run, isOn, editorActive, log, keep, setTimer, clearTimer, key, containers });
    this.visible = new Set();   // the containers whose view says it is visible
    this.narrow = new Set();    // the containers whose view's page says it is at the side bar's minimum width
    this.noneTimer = null;      // the second's wait before `none` is recorded
    this.dragTimer = null;      // the wait before a side bar dragged shut is opened again
    this.disposed = false;
  }

  // the service's one call, from a part's view: when it is resolved, and at each change of its visibility
  shown(viewId, visible) {
    const container = this.containers[viewId];
    if (!container || this.disposed) return;
    if (visible) {
      this.visible.add(container);
      this.cancelNone();
      this.cancelDrag();   // shown again, by the drag or by him: nothing to reopen
      this.write(container);
      return;
    }
    this.visible.delete(container);
    // hidden while at the side bar's minimum width: dragged shut, not hidden with Ctrl+B or the activity bar, which
    // leave the width alone. With the setting on it is opened again once the drag is over (DRAG_MS from the last hide),
    // and no `none` is recorded while that waits
    // A view hides at that width for a click on the activity bar too, so nothing waits while another of ours shows
    if (this.narrow.has(container) && this.keep() && !this.visible.size) {
      const hadEditor = !!this.editorActive();
      this.dragTimer = this.setTimer(() => {   // a show cancels it (above), and so does dispose()
        this.dragTimer = null;
        this.afterDrag(hadEditor);
      }, DRAG_MS);
      return;
    }
    this.waitNone();
  }

  // one of ours replacing another hides the first before it shows the second: wait a second before `none`
  waitNone() {
    if (this.visible.size || this.noneTimer) return;
    this.noneTimer = this.setTimer(() => {
      this.noneTimer = null;
      if (!this.visible.size && !this.disposed) this.write('none');
    }, WAIT_MS);
  }

  // The drag is over, and none of ours shows. The side bar is closed first, so VS Code's record of it, which a drag can
  // leave saying shown while it is hidden, agrees with the screen; then "Focus into Primary Side Bar" shows it on its
  // own last view: ours after a drag, and the one he picked when the hide was a click on the activity bar for a view
  // not ours (opening ours by name undid that click: Sean, 2026-12-22). It never switches views. Then `none` waits its
  // second: one of ours showing drops it
  async afterDrag(hadEditor) {
    try {
      await this.run('workbench.action.closeSidebar');
      await this.run('workbench.action.focusSideBar');
      if (hadEditor) await this.run('workbench.action.focusActiveEditorGroup');
    } catch (err) {
      this.log(`Agentic Works could not reopen the side bar's view: ${err && err.message}`);
    }
    this.waitNone();
  }

  // a view's page saying it is at the side bar's minimum width, or wide again (src/sideBarTell.js passes it on)
  narrowed(viewId, narrow) {
    const container = this.containers[viewId];
    if (!container || this.disposed) return;
    if (narrow) this.narrow.add(container); else this.narrow.delete(container);
  }

  // the side bar opened on one of our views. Opening a container focuses it: with `hadEditor` (an editor tab was
  // active) the focus goes back to its group. At a start only: after a drag it is afterDrag()
  async reopen(container, hadEditor = !!this.editorActive()) {
    try {
      await this.run(`workbench.view.extension.${container}`);
      if (hadEditor) await this.run('workbench.action.focusActiveEditorGroup');
    } catch (err) {
      this.log(`Agentic Works could not reopen the side bar's view: ${err && err.message}`);
    }
  }

  cancelNone() { if (this.noneTimer) { this.clearTimer(this.noneTimer); this.noneTimer = null; } }

  cancelDrag() { if (this.dragTimer) { this.clearTimer(this.dragTimer); this.dragTimer = null; } }

  write(value) {
    if (this.state.get(this.key) === value) return;
    Promise.resolve(this.state.update(this.key, value)).catch((err) => this.log(`Agentic Works could not record the side bar's view: ${err && err.message}`));
  }

  // At a start, once the parts have started and the first start's openings are done: the last view, unless the record
  // says none, its part is off, `skip` (the first start has just opened the Perch view), or one of ours shows within a
  // second (VS Code reopened it, after a reload, or he picked one).
  async restore({ skip = false } = {}) {
    const want = this.state.get(this.key);
    if (skip || this.disposed || !Object.values(this.containers).includes(want) || !this.isOn(want)) return;
    const hadEditor = !!this.editorActive();
    await new Promise((resolve) => { this.setTimer(resolve, WAIT_MS); });
    if (this.disposed || this.visible.size) return;
    await this.reopen(want, hadEditor);   // the focus goes back where VS Code put it, an editor tab
  }

  // Agentic Works stopping (a window closing): a `none` still waiting isn't written, and nothing is after
  dispose() { this.disposed = true; this.cancelNone(); this.cancelDrag(); }
}

module.exports = { SideBarMemory, KEY, CONTAINERS, WAIT_MS, DRAG_MS };
