'use strict';
// Which branch a repo's tab starts on, and which branches its chooser offers.
// Pure choosing (startBranch, choicesOf) and the settling that reads GitHub for it (settle).

const { isBranch } = require('./branchStore.js');
const { wordsOf } = require('./github.js');

const THREE = ['main', 'develop', 'master'];

const byCountThenName = (a, b) => (b.count - a.count) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const countsOf = (bases) => (bases || []).filter((b) => b && isBranch(b.name));

/** The branch to start on: the kept one, else the one most open PRs go into (a tie: the default, then the name first), else the default. */
function startBranch({ kept, bases, defaultBranch }) {
  if (isBranch(kept)) return kept;
  const top = Math.max(0, ...countsOf(bases).map((b) => b.count));
  if (top > 0) {
    const tied = countsOf(bases).filter((b) => b.count === top).sort(byCountThenName);
    return (tied.find((b) => b.name === defaultBranch) || tied[0]).name;
  }
  return isBranch(defaultBranch) ? defaultBranch : null;
}

/** The chooser's branches, each once with its PR count: THREE that exist, the other bases, then the default, kept and current branch. */
function choicesOf({ present, bases, defaultBranch, kept, current }) {
  const counts = new Map(countsOf(bases).map((b) => [b.name, b.count]));
  const out = [];
  const add = (name) => { if (isBranch(name) && !out.some((c) => c.name === name)) out.push({ name, count: counts.get(name) || 0 }); };
  for (const name of THREE) if ((present || []).includes(name)) add(name);
  for (const b of [...countsOf(bases)].sort(byCountThenName)) add(b.name);
  add(defaultBranch); add(kept); add(current);
  return out;
}

/** What a tab shows for a repo: { branch, missing, choices, error }. Every reading is made at once, and no failing GitHub reading rejects it. */
async function settle({ client, repo, account, kept, current, bases }) {
  const [owner, name] = repo.split('/');
  const chosen = current || kept;
  const names = [...THREE];
  if (isBranch(chosen) && !names.includes(chosen)) names.push(chosen);
  const [repoRead, ...reads] = await Promise.allSettled([
    client.getRepo(owner, name),
    ...names.map((n) => client.hasBranch(owner, name, n)),
  ]);
  const has = new Map(names.map((n, i) => [n, reads[i].status === 'fulfilled' ? reads[i].value : undefined]));
  const info = repoRead.status === 'fulfilled' ? repoRead.value : null;
  const defaultBranch = info ? info.defaultBranch : null;

  const branch = current || startBranch({ kept, bases, defaultBranch });
  // missing only when GitHub says so: a reading that fails says nothing, and neither does a repo that can't be read (it
  // answers 404 to everything). Nor is the default branch ever missing: an empty repo answers 404 for every branch, its
  // default too (note 109, call 39)
  const missing = !!info && isBranch(chosen) && branch === chosen && chosen !== defaultBranch && has.get(chosen) === false;
  const choices = choicesOf({ present: THREE.filter((n) => has.get(n) === true), bases, defaultBranch, kept, current });
  const error = branch === null && repoRead.status === 'rejected' ? wordsOf(repoRead.reason, { repo, account }) : null;
  return { branch, missing, choices, error };
}

module.exports = { THREE, startBranch, choicesOf, settle };
