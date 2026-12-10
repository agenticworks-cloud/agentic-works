'use strict';
// The repos used recently in Gannet, per account, merged with this machine's checkouts and GitHub's "recently pushed" list.
const KEY = 'gannet.recent';
const MAX = 10;    // shown per owner, GitHub's filling up to it
const KEEP = 50;   // remembered per account, so each owner keeps its own used repos
const OUT_KEY = 'gannet.recentOut';   // per account: repos taken out of Recent (lowercased) until used again
const OUT_KEEP = 500;
// per account, per repo (lowercased): the paths of its copies on this machine taken out of Recent, kept in the
// machine's file: the paths are this machine's, and global state is shared by the machines Remote-SSH reaches
const COPIES_KEY = 'gannet.copiesOut';

function createRecent(memento, machine = memento) {
  const load = () => memento.get(KEY, {}) || {};
  const save = (all) => memento.update(KEY, all);
  const loadOut = () => memento.get(OUT_KEY, {}) || {};
  const loadCopies = () => machine.get(COPIES_KEY, {}) || {};
  const lc = (f) => String(f).toLowerCase();
  const setCopies = (login, fullName, change) => {
    const all = loadCopies();
    const mine = { ...(all[login] || {}) };
    const k = lc(fullName), had = mine[k] || [];
    const next = change(had);
    if (next.length === had.length && next.every((p, i) => p === had[i])) return Promise.resolve();
    if (next.length) mine[k] = next; else delete mine[k];
    all[login] = mine;
    return machine.update(COPIES_KEY, all);
  };
  return {
    /** Used in Gannet: to the top of Recent, and back in it if it was taken out. */
    async touch(login, fullName) {
      const out = loadOut();
      if ((out[login] || []).includes(lc(fullName))) {
        out[login] = out[login].filter((f) => f !== lc(fullName));
        await memento.update(OUT_KEY, out);
      }
      const all = load();
      all[login] = [fullName, ...(all[login] || []).filter((f) => f !== fullName)].slice(0, KEEP);
      return save(all);
    },
    /** Remove from Recent: kept out of every source of it until touch(). */
    async drop(login, fullName) {
      const out = loadOut();
      out[login] = [lc(fullName), ...(out[login] || []).filter((f) => f !== lc(fullName))].slice(0, OUT_KEEP);
      await memento.update(OUT_KEY, out);
      const all = load();
      all[login] = (all[login] || []).filter((f) => lc(f) !== lc(fullName));
      return save(all);
    },
    /** Whether drop() took the repo out, and no touch() has put it back. */
    isOut: (login, fullName) => (loadOut()[login] || []).includes(lc(fullName)),
    /** The paths of the repo's copies taken out of Recent for the account. */
    copiesOut: (login, fullName) => new Set((loadCopies()[login] || {})[lc(fullName)] || []),
    /** Copies of the repo out of Recent, by path; pinCopies puts them back. */
    unpinCopies: (login, fullName, paths) => setCopies(login, fullName, (had) => [...had, ...paths.filter((p, i) => !had.includes(p) && paths.indexOf(p) === i)]),
    pinCopies: (login, fullName, paths) => setCopies(login, fullName, (had) => had.filter((p) => !paths.includes(p))),
    forgetRepo(login, fullName) {
      const all = load();
      all[login] = (all[login] || []).filter((f) => f !== fullName);
      return save(all);
    },
    /** Recent: the pinned ones, all of them: used repos first, then the repos checked out on this machine with a copy
     *  pinned, in the order given (local: full names, any case); then GitHub's pushed order while fewer than 10. Only
     *  repos GitHub lists, of those keep() accepts, no duplicates; none taken out, nor held (checked out here with
     *  every copy unpinned). */
    merge(login, pushed, known, keep = () => true, local = [], held = []) {
      const byName = new Map(known);
      for (const r of pushed) if (!byName.has(r.fullName)) byName.set(r.fullName, r);
      const byKey = new Map();
      for (const r of byName.values()) byKey.set(r.fullName.toLowerCase(), r);
      const away = new Set([...(loadOut()[login] || []), ...held.map(lc)]);
      const out = [], seen = new Set();
      const add = (r) => { if (r && !seen.has(r.fullName) && !away.has(lc(r.fullName)) && keep(r)) { seen.add(r.fullName); out.push(r); } };
      for (const f of load()[login] || []) add(byName.get(f));
      for (const f of local) add(byKey.get(String(f).toLowerCase()));
      for (const r of pushed) if (out.length < MAX) add(r);
      return out;
    },
  };
}

module.exports = { createRecent, MAX, KEEP };
