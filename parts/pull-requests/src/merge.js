'use strict';
// Merging (design 530, "Merging"): a modal confirm, a re-check of the row, then one guarded merge call. Never retried,
// never unguarded. Also the in-place branch update for a "behind base" row (design 530, "Updating a branch").
const { rowState } = require('./model');

const METHOD_LABEL = { SQUASH: 'Squash and merge', MERGE: 'Create a merge commit', REBASE: 'Rebase and merge' };

function pickMethod(allowed, preferred) {
  const a = allowed || {};
  if (a[preferred]) return preferred.toUpperCase();
  const first = ['squash', 'merge', 'rebase'].find((m) => a[m]);
  return first ? first.toUpperCase() : null;
}

const UPDATE_SETTLE_MS = 120000;

/** The one method a row can merge with, when it isn't the setting's to pick (design 530, "Why a PR is blocked"). */
const onlyMethod = (state) => (state.action && state.action.method) || null;

function createMerger({
  vscode, client, tokenFor, tracker, pollNow, preferred, onBusyChange = () => {}, onMerged = () => {}, onUpdated = () => {},
  now = Date.now, setTimer = (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; },
}) {
  const inFlight = new Map(); // url -> 'merge' | 'update'
  const refusedAt = new Map(); // url -> the head commit GitHub refused to update
  // url -> { head, until }: GitHub accepted an update, but no poll has shown its new head commit yet. The row stays on
  // "updating…" meanwhile, at most UPDATE_SETTLE_MS, so it doesn't flash back to "update branch" (Sean, 2026-11-20).
  const settling = new Map();
  const rowOf = (url) => tracker.rows().find((r) => r.pr.url === url);

  async function merge(url) {
    if (inFlight.has(url)) return 'busy';
    const row = tracker.rows().find((r) => r.pr.url === url);
    if (!row) return 'gone';
    const pr = row.pr;
    const only = onlyMethod(row.state);
    const method = only || pickMethod(pr.mergeMethods, preferred());
    if (!method) { tracker.setError(url, 'This repo allows no merge method kestrel can use'); return 'refused'; }
    if (!pr.headOid) { tracker.setError(url, 'Merge not confirmed: missing head commit'); return 'refused'; }

    const label = METHOD_LABEL[method];
    const answer = await vscode.window.showWarningMessage(`Merge ${pr.repo}#${pr.number} "${pr.title}"?`,
      only ? { modal: true, detail: row.state.detail.join('\n') } : { modal: true }, label);
    if (answer !== label) return 'cancelled';
    if (inFlight.has(url)) return 'busy';
    // A poll may have landed while the modal was open: merge only what Sean confirmed.
    const same = (state, p) => state.rule === 9 && p.headOid === pr.headOid && [null, method].includes(onlyMethod(state));
    const changed = () => { tracker.setError(url, 'The PR changed; check it again'); return 'changed'; };
    const now = tracker.rows().find((r) => r.pr.url === url);
    if (!now || !same(now.state, now.pr)) return changed();

    inFlight.set(url, 'merge');
    onBusyChange();
    try {
      const token = await tokenFor(pr.account);
      // GitHub says BLOCKED, and lets an admin's merge past a branch's protection: what the row was drawn from is read
      // again, so a check or a review the branch has come to require since isn't skipped.
      if (only) {
        const fresh = await client.prByUrl(token, url);
        if (!fresh || (fresh.state && fresh.state !== 'OPEN') || !same(rowState(fresh), fresh)) { pollNow(); return changed(); }
      }
      await client.merge(token, { id: pr.id, method, expectedHeadOid: pr.headOid });
      tracker.remove(url);
      onMerged(url);
      return 'merged';
    } catch (e) {
      if (e && e.kind === 'refused') { tracker.setError(url, e.message); return 'refused'; }
      tracker.setError(url, 'Merge not confirmed: ' + (e && e.message));
      pollNow();
      return 'unconfirmed';
    } finally {
      inFlight.delete(url);
      onBusyChange();
    }
  }

  function isSettling(url) {
    const p = settling.get(url);
    if (!p) return false;
    const row = rowOf(url);
    if (row && row.pr.headOid === p.head && now() < p.until) return true;
    settling.delete(url);
    return false;
  }

  /** Merge the base into a behind-base PR's branch. No confirm: it changes the branch, it merges nothing. */
  async function update(url) {
    if (inFlight.has(url) || isSettling(url)) return 'busy';
    const row = rowOf(url);
    if (!row) return 'gone';
    if (row.state.rule !== 7) return 'changed';
    const pr = row.pr;
    if (!pr.headOid) { tracker.setError(url, 'Update not confirmed: missing head commit'); return 'refused'; }
    inFlight.set(url, 'update');
    onBusyChange();
    try {
      const token = await tokenFor(pr.account);
      await client.updateBranch(token, { id: pr.id, expectedHeadOid: pr.headOid });
      refusedAt.delete(url);
      settling.set(url, { head: pr.headOid, until: now() + UPDATE_SETTLE_MS });
      setTimer(() => { if (settling.delete(url)) onBusyChange(); }, UPDATE_SETTLE_MS);
      onUpdated(url);
      pollNow();
      return 'updated';
    } catch (e) {
      if (e && e.kind === 'refused') { refusedAt.set(url, pr.headOid); tracker.setError(url, e.message); return 'refused'; }
      tracker.setError(url, 'Update not confirmed: ' + (e && e.message));
      pollNow();
      return 'unconfirmed';
    } finally {
      inFlight.delete(url);
      onBusyChange();
    }
  }

  /** GitHub refused to update this PR at its current head commit: the agent is the way forward until the head moves. */
  function updateFailed(url) {
    const at = refusedAt.get(url);
    if (at === undefined) return false;
    const row = rowOf(url);
    if (row && row.pr.headOid === at) return true;
    refusedAt.delete(url);
    return false;
  }

  return {
    merge, update, updateFailed,
    busy: (url) => inFlight.has(url) || isSettling(url),
    busyKind: (url) => inFlight.get(url) || (isSettling(url) ? 'update' : null),
  };
}

module.exports = { createMerger, pickMethod, METHOD_LABEL, UPDATE_SETTLE_MS };
