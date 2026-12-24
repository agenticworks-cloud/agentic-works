'use strict';
// The sidebar's two folders above the project picker (design 410, "Two folders above the pickers"): Assigned to me and
// Filed by me, the open tickets in every project. A folder asks Jira only while it is open.
const PAGE = 25;   // how many it shows at first, and how many More adds
const OPEN_KEY = 'jay.folders';   // the ones he left open, { assigned, filed }, for the next reload
const JQL = new Map([
  ['assigned', 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC'],
  // without the ones assigned to him: those are in the folder above
  ['filed', 'reporter = currentUser() AND statusCategory != Done AND (assignee != currentUser() OR assignee is EMPTY) ORDER BY updated DESC'],
]);

/**
 * @param store VS Code's globalState
 * @param ensureSession resolves once this sign-in has said who it is
 * @param search(jql, { max }) this sign-in's search
 * @param addPoller(name, run) a poller for `run`, not started
 * @param itemOf(issue) an issue as the page's rows take it
 * @param render sends the page its state, state()'s answer in it
 */
function createFolders({ store, ensureSession, search, addPoller, itemOf, render }) {
  const stored = () => { const v = store.get(OPEN_KEY); return v && typeof v === 'object' ? v : {}; };
  // read once: a window sees what another one stores, and a folder opened there has no poll here
  const open = new Map([...JQL.keys()].map((name) => [name, stored()[name] === true]));
  // this sign-in's lists, by name: { issues: null until some came, more, want, failed, poller }; none while signed out
  const lists = new Map();
  const newList = () => ({ issues: null, more: false, want: PAGE, failed: false });

  async function poll(name, l) {
    const gone = () => lists.get(name) !== l;   // the sign-in it asked for has ended
    try {
      await ensureSession();
      if (gone()) return;
      const want = l.want, found = await search(JQL.get(name), { max: want + 1 });   // one more than it shows: are there more?
      if (gone()) return;
      Object.assign(l, { issues: found.slice(0, want), more: found.length > want, failed: false });
      render();
    } catch (e) {
      if (!gone()) { l.failed = true; render(); }
      throw e;   // to the poller, which backs off, or asks him to sign in again
    }
  }

  return {
    /** { [name]: { open: false } }, and for an open one its rows, whether there are more, and how its load stands. */
    state() {
      const out = {};
      for (const [name, isOpen] of open) {
        const l = lists.get(name) || newList();
        const waiting = !l.issues || (l.more && l.issues.length < l.want);
        out[name] = isOpen ? { open: true, items: (l.issues || []).map(itemOf), more: l.more, loading: waiting && !l.failed, failed: l.failed && !l.issues } : { open: false };
      }
      return out;
    },
    /** His click on a folder's heading. Its tickets are kept while it is shut, and shown at once when he opens it again. */
    set(name, isOpen) {
      if (!open.has(name) || typeof isOpen !== 'boolean') return;
      open.set(name, isOpen);
      store.update(OPEN_KEY, { ...stored(), [name]: isOpen });
      const l = lists.get(name);
      if (l) { if (isOpen) l.poller.start(); else l.poller.stop(); }
      render();
    },
    /** His click on More. */
    more(name) {
      const l = lists.get(name);
      if (!l || !l.more) return;
      if (l.issues.length >= l.want) l.want += PAGE;
      else if (!l.failed) return;   // the last More's are on their way
      l.failed = false;
      render();
      l.poller.kickAfter();
    },
    /** A sign-in began: empty lists, with pollers of their own, so an older sign-in's read still running holds none up. */
    start() {
      for (const [name, isOpen] of open) {
        const l = newList();
        l.poller = addPoller(name, () => poll(name, l));
        lists.set(name, l);
        if (isOpen) l.poller.start();
      }
    },
    /** It ended: nothing of it is kept. */
    stop() { for (const l of lists.values()) l.poller.stop(); lists.clear(); },
    /** Asks again now, for the open ones. */
    kick() { for (const l of lists.values()) l.poller.kick(); },
  };
}

module.exports = { createFolders };
