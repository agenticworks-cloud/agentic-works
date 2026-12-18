'use strict';
// From the standalone Gannet extension (seanahn.gannet) to Agentic Works' Repos part. VS Code gives each extension its
// own global storage folder, side by side, so the standalone's is a sibling of this part's store:
// - its machine.json (the directories, the checkouts it knows, new folders) is copied once, when this store has none;
// - repos it checked out name its credential shim in their .git/config, and VS Code deletes that shim with the rest
//   of its storage when it is uninstalled: those it knew of are pointed at this part's shim instead.
const fs = require('fs');
const path = require('path');
const { configurePush } = require('./checkout.js');

const STANDALONE_ID = 'seanahn.gannet';
const oldStore = (store) => path.join(path.dirname(store), STANDALONE_ID);

/** Copies the standalone's machine.json into `store` if `store` has none; true when it did. */
function carryMachineState(store) {
  const from = path.join(oldStore(store), 'machine.json'), to = path.join(store, 'machine.json');
  if (path.resolve(oldStore(store)) === path.resolve(store) || fs.existsSync(to) || !fs.existsSync(from)) return false;
  fs.mkdirSync(store, { recursive: true });
  fs.copyFileSync(from, to);
  return true;
}

const HELPER = 'credential.https://github.com.helper';
const OLD_SHIM = `${path.sep}${STANDALONE_ID}${path.sep}gannet-credential"`;

/**
 * Points the checkouts `local` knows whose helper contains `named` at `shim`: { n: how many it changed, left: how many
 * may still name `named`: ones it failed to point and, with `every`, ones it cannot point (no login) or whose helper it
 * cannot read }. Without `every` only the checkouts Repos made itself, with a login, are looked at; with it, every one
 * known. With `tolerate` a failure is counted; without it, it is thrown.
 */
async function repointNaming({ run, local, shim, named, tolerate = false, every = false }) {
  let n = 0, left = 0;
  for (const list of local.all().values()) {
    for (const c of list) {
      if (!every && (!c.byGannet || !c.login)) continue;
      const r = await run('git', ['-C', c.path, 'config', '--local', '--get-all', HELPER]).catch(() => ({ code: -1 }));
      // exit 1 is git's "the key is not set"; any other failure leaves it unknown whether the checkout names it
      if (every && r.code !== 0 && r.code !== 1) { left++; continue; }
      if (r.code !== 0 || !String(r.stdout).includes(named)) continue;
      if (!c.login) { left++; continue; }
      try {
        await configurePush(run, c.path, c.login, `!"${shim}" ${c.login}`);
        n++;
      } catch (e) {
        if (!tolerate) throw e;
        left++;
      }
    }
  }
  return { n, left };
}

/** Points the checkouts `local` knows whose helper is the standalone's shim at `shim`; how many it changed. */
async function repointCheckouts({ run, local, shim }) {
  return (await repointNaming({ run, local, shim, named: OLD_SHIM })).n;
}

/** The program an old shim runs: the second quoted path on its exec line, as written (see tokenServer.js's writeShim); null when it has none. */
function programOf(text) {
  const line = String(text).split('\n').find((l) => / exec "/.test(l));
  if (!line) return null;
  const quoted = [...line.slice(line.indexOf(' exec ')).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
  return quoted.length >= 2 ? quoted[1] : null;
}

/**
 * This store's own old shim, <store>/gannet-credential (the name before the folders came under one name; the new one is
 * `shim`): every checkout `local` knows (a repo found on disk and pushed "as" an account has byGannet false) whose helper
 * names it is pointed at `shim`. It is deleted once none may still run it (one with no login, one that could not be
 * pointed, one whose helper could not be read all keep it) and the program it runs is gone, which is when the older
 * version it belonged to has been removed; until then that version still runs it. Run at each start. { repointed, removed }.
 */
async function repointOwnShim({ store, shim, local, run }) {
  const old = path.join(store, 'gannet-credential');
  let text;
  try { text = fs.readFileSync(old, 'utf8'); } catch (_) { return { repointed: 0, removed: false }; }
  const { n, left } = await repointNaming({ run, local, shim, named: `${old}"`, tolerate: true, every: true });
  const program = programOf(text);
  if (left || !program || fs.existsSync(program)) return { repointed: n, removed: false };
  try { fs.unlinkSync(old); } catch (_) { return { repointed: n, removed: false }; }
  return { repointed: n, removed: true };
}

module.exports = { carryMachineState, repointCheckouts, repointOwnShim, STANDALONE_ID };
