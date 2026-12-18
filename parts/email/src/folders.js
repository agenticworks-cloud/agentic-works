'use strict';
// His folders and the search, as a model with no vscode in it: what is read and when, one read at a time through
// `serial`, and what each node shows after a failure. list.js shows the nodes; extension.js calls this on the view's
// events (opened, closed), after each check that works (round), and at Sign Out (forget).
// VS Code's tree knows a node by the object: a node is updated in place across reads, never replaced by another.

const { createPager } = require('./pager');
const { WELL_KNOWN } = require('./mail');

/** Threads a folder shows when first read, and More… adds. */
const PAGE_THREADS = 25;

const statusOf = (e) => (e && e.name === 'GraphError' ? e.status : undefined);
/** Microsoft busy, offline, no answer in time, or a sign-in that needs him: the round's other reads would fail the same
 *  way, and wait for the next round. The TL;DR runs' reads (extension.js) hold theirs on it too. */
const endsRound = (e) => !!e && (['Offline', 'GraphTimeout', 'TokenTimeout', 'SignInNeeded'].includes(e.name)
  || statusOf(e) === 429 || statusOf(e) >= 500);
const byName = (a, b) => String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase());
const nothing = () => {};

/** Outlook's six he has, in WELL_KNOWN's order, then every other folder by name, case aside. */
function inOrder(known, folders) {
  const rank = new Map(WELL_KNOWN.filter((name) => known[name]).map((name, i) => [known[name], i]));
  const six = folders.filter((f) => rank.has(f.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
  return six.concat(folders.filter((f) => !rank.has(f.id)).sort(byName));
}

/**
 * `sign()` is the current sign-in `{ mail, addresses() }`, or null; `serial` runs every read, one at a time;
 * `onChange(node)` names the node whose own item or children changed, null for the root (the list, the search).
 * A read's failure never rejects: it shows on its node.
 */
function createFolders({ sign, serial, now = Date.now, onChange = () => {} }) {
  const list = { state: 'unread', top: [] };
  let search = null;
  let lastWords = '';
  let mine = new Set();
  let names = new Map();           // folder id → name: from the folders read, and the search rows' lookups
  let tried = new WeakMap();       // sign-in → the folder ids looked up by name under it, each once
  let epoch = 0;                   // forget() moves it: a read begun before lands nowhere
  let heldUntil = 0;               // Microsoft's Retry-After: no round before it
  let rounding = null;             // the round that runs: { going(), done }
  const parents = new WeakMap();   // a folder node → the folder node it is in, null at the top
  const reads = new WeakMap();     // a node → its reads (readsOf)

  /** A node's reads: `asked` counts its fresh reads (only the newest shows), `full` is the one in flight, `read` says
   *  one was made, `reopen` that the node was closed since, `pager` is where More… goes on from. */
  function readsOf(node) {
    if (!reads.has(node)) reads.set(node, { asked: 0, full: null, read: false, reopen: false, pager: null });
    return reads.get(node);
  }

  // ---- What a read may still change

  /** Whether `node` still shows: the search, Other while its Inbox shows, or a folder still in its folder, all the way
   *  up. */
  function shown(node) {
    if (node.kind === 'search') return node === search;
    const parent = parents.get(node);
    if (node.kind === 'other') return shown(parent);
    if (parent === undefined) return false;
    return (parent ? parent.children || [] : list.top).includes(node) && (parent === null || shown(parent));
  }

  /** A check for a read begun now under sign-in `s`: what it read may show only while forget() hasn't been called and
   *  the sign-in is the same (it read that mailbox), and while its node, if any, still shows. */
  function current(s, node) {
    const at = epoch;
    return () => at === epoch && sign() === s && (!node || shown(node));
  }

  /** Microsoft's Retry-After holds back the rounds till it has passed; what he does himself isn't held. */
  function holdFor(e) {
    if (e && e.retryAfterMs > 0) heldUntil = Math.max(heldUntil, now() + e.retryAfterMs);
  }

  // ---- The list of folders

  function folderNode(f, parent) {
    const node = {
      kind: 'folder', key: 'folder:' + f.id, id: f.id, name: f.name, childCount: f.childCount, children: null,
      open: false, rows: null, done: false, error: null, retrying: false,
    };
    parents.set(node, parent);
    return node;
  }

  /** Other, the first thing in the Inbox, as Outlook has it: the Inbox's emails Outlook sorted out of Focused, read
   *  from the Inbox with that sorting, as the Inbox's own rows are read with Focused. It has no folders, and is never
   *  found gone. Its `id` is the Inbox's, for its reads (pagesOf), and its `key` tells the two apart; it is in no
   *  folder's `children`, so nothing that finds a folder by its id (nodeWithId, holds, nodesOf) ever meets it. */
  function otherNode(inbox) {
    const node = {
      kind: 'other', key: 'other:' + inbox.id, id: inbox.id, focus: 'other', name: 'Other', open: false, rows: null,
      done: false, error: null, retrying: false,
    };
    parents.set(node, inbox);
    return node;
  }

  /** The folders `found`, in their order, as nodes: one already shown, here (in `had`) or elsewhere (moved in Outlook),
   *  is kept, with its rows, its folders and its open state, and takes its new name and count; one not found goes.
   *  One listed twice is one node, where it is first listed. Every node is found before any is moved, since a folder
   *  can be moved here with the folder that held it. One that holds `parent` here (moved twice since) can't go inside
   *  it, and waits for the next round's list.
   *  Their names are kept for nameOf. */
  function nodesOf(found, had, parent) {
    const kept = new Map((had || []).map((n) => [n.id, n]));
    const once = new Map();   // folder id → the folder as first listed
    for (const f of found) if (!once.has(f.id)) once.set(f.id, f);
    const here = [...once.values()].filter((f) => !holds(f.id, parent));
    const elsewhere = here.map((f) => (kept.has(f.id) ? undefined : nodeWithId(f.id)));
    return here.map((f, i) => {
      names.set(f.id, f.name);
      const node = kept.get(f.id) || (elsewhere[i] && moveHere(elsewhere[i], parent)) || folderNode(f, parent);
      node.name = f.name;
      node.childCount = f.childCount;
      return node;
    });
  }

  /** Whether folder `id` is `node`, or a folder `node` is in. */
  function holds(id, node) {
    for (let n = node; n; n = parents.get(n)) if (n.id === id) return true;
    return false;
  }

  /** The node of folder `id` wherever the tree holds it: at the top, or among the folders read of any folder, open or
   *  closed. */
  function nodeWithId(id, nodes = list.top) {
    for (const n of nodes) {
      const found = n.id === id ? n : nodeWithId(id, n.children || []);
      if (found) return found;
    }
    return undefined;
  }

  /** A folder shown elsewhere and found in `parent`, moved in Outlook: taken out of its old place, so that it is one
   *  node, in one place. */
  function moveHere(node, parent) {
    takeOut(node);
    parents.set(node, parent);
    return node;
  }

  const listShape = () => JSON.stringify([list.state, list.top.map((n) => [n.id, n.name])]);

  /** Reads the top level of his folders, and his addresses. Resolves to its failure, or null. */
  function readList(s) {
    const fresh = current(s);
    return serial.run(async () => {
      if (!fresh()) return null;
      let known, found, addresses;
      try {
        known = await s.mail.wellKnown();
        found = await s.mail.topFolders();
        addresses = await s.addresses();
      } catch (e) {
        if (!fresh()) return null;
        holdFor(e);
        // once a read has worked, the folders stay as they were
        if (list.state === 'unread') { list.state = 'failed'; onChange(null); }
        return e;
      }
      if (!fresh()) return null;
      const before = listShape();
      mine = new Set(addresses.map((a) => String(a).toLowerCase()));
      list.top = nodesOf(inOrder(known, found), list.top, null);
      const inbox = list.top.find((n) => n.id === known.inbox);
      if (inbox && !inbox.other) Object.assign(inbox, { focus: 'focused', other: otherNode(inbox) });
      list.state = 'ready';
      if (listShape() !== before) onChange(null);
      return null;
    });
  }

  // ---- A folder's read, More…, and the search's

  const pagesOf = (node, s) => (node.kind === 'search'
    ? (next) => s.mail.searchPage(node.words, next)
    : (next) => s.mail.folderPage(node.id, next, node.focus));

  /** Takes a folder out of where it shows: found gone (a 404), or found elsewhere (moved). */
  function takeOut(node) {
    const parent = parents.get(node);
    if (parent) {
      parent.children = parent.children.filter((n) => n !== node);
      onChange(parent);
    } else {
      list.top = list.top.filter((n) => n !== node);
      onChange(null);
    }
  }

  /** A read of `node` failed. A folder found gone goes. A More… keeps the rows and says so; a later read keeps them
   *  and says retrying; a first read says so: `words` for the search's words refused (400), else `read`. */
  function failed(node, e, inMore) {
    holdFor(e);
    if (node.kind === 'folder' && statusOf(e) === 404) return takeOut(node);
    if (inMore) node.error = 'more';
    else if (node.rows) node.retrying = true;
    else node.error = node.kind === 'search' && statusOf(e) === 400 ? 'words' : 'read';
    onChange(node);
  }

  /** Reads `node` afresh: a folder's own folders when it has some, then as many threads as it shows, 25 at least, from
   *  a new pager. A newer one asked meanwhile makes this one change nothing. What fails, the reads or placing what they
   *  found, shows on the node as a failed read. `shown` resolves once it shows what it read; `ended` to its failure (or
   *  null) once its reads have ended, the search's name lookups with them. */
  function readNode(node, s) {
    const r = readsOf(node);
    const asked = ++r.asked;
    r.read = true;
    r.reopen = false;
    const live = current(s, node);
    const fresh = () => r.asked === asked && live();
    const step = serial.run(async () => {
      if (!fresh()) return {};
      const pager = createPager(pagesOf(node, s));
      try {
        let found = [];
        if (node.kind === 'folder' && node.childCount > 0) found = await s.mail.childFolders(node.id);
        const page = await pager.take(Math.max(PAGE_THREADS, node.rows ? node.rows.length : 0));
        if (!fresh()) return {};
        if (node.kind === 'folder') node.children = nodesOf(found.slice().sort(byName), node.children, node);
        r.pager = pager;
        Object.assign(node, { rows: page.rows, done: page.done, error: null, retrying: false });
        onChange(node);
        return { rows: page.rows };
      } catch (e) {
        if (!fresh()) return {};
        failed(node, e, false);
        return { error: e };
      }
    });
    const entry = {
      // cleared however the step ends, so that nothing waits on a read that is over
      shown: step.finally(() => { if (r.full === entry) r.full = null; }),
      ended: step.then(async ({ error = null, rows }) => { await named(node, rows, s); return error; }),
    };
    r.full = entry;
    return entry;
  }

  /** 25 more threads of `node` from its pager. A read of it in flight ends first, since `serial` runs them in turn. */
  function readMore(node, s) {
    const r = readsOf(node);
    const fresh = current(s, node);
    return serial.run(async () => {
      if (!r.pager || !fresh()) return null;
      let page;
      try {
        page = await r.pager.take(PAGE_THREADS);
      } catch (e) {
        if (fresh()) failed(node, e, true);
        return null;
      }
      if (!fresh()) return null;
      Object.assign(node, { rows: node.rows.concat(page.rows), done: page.done, error: null });
      onChange(node);
      return page.rows;
    }).then((rows) => named(node, rows, s));
  }

  /** After a page of the search's rows, each of their folders not yet named is read once by name; a failure leaves it
   *  unnamed. One that would end a round (Microsoft busy, offline, a sign-in needed) ends the lookups instead: it and
   *  the rest are left for a later page or round. */
  async function named(node, rows, s) {
    const fresh = current(s);
    if (node.kind !== 'search' || !rows || !fresh()) return;
    if (!tried.has(s)) tried.set(s, new Set());
    const asked = tried.get(s);
    let learnt = false;
    for (const id of new Set(rows.map((m) => m.parentFolderId))) {
      if (names.has(id) || asked.has(id) || !fresh()) continue;
      asked.add(id);
      const error = await serial.run(async () => {
        try {
          const name = await s.mail.folderName(id);
          if (fresh()) { names.set(id, name); learnt = true; }
          return null;
        } catch (e) {
          if (!fresh()) return null;
          holdFor(e);
          return e;
        }
      });
      if (endsRound(error)) { asked.delete(id); break; }
    }
    if (learnt && node === search) onChange(node);
  }

  // ---- The rounds

  /** Each open folder of `nodes` in turn, then what is open inside it (the Inbox's Other first), depth first; one being
   *  read already is waited for rather than read twice. False once the round ends, or `going()` says its sign-in has
   *  gone. */
  async function readOpen(nodes, s, going) {
    for (const node of nodes) {
      if (!going()) return false;
      if (!node.open || !shown(node)) continue;
      const error = await (readsOf(node).full || readNode(node, s)).ended;
      const inside = (node.other ? [node.other] : []).concat(node.children || []);
      if (endsRound(error) || !(await readOpen(inside, s, going))) return false;
    }
    return true;
  }

  /** The list, then each open folder in tree order, then the search while it is open, one read at a time. A round
   *  asked for while one of this sign-in runs adds nothing; one of a sign-in gone, or forgotten, ends at its next read
   *  and holds none back. */
  function round() {
    if (rounding && rounding.going()) return rounding.done;
    const s = sign();
    if (!s || now() < heldUntil) return Promise.resolve();
    const going = current(s);
    const run = async () => {
      if (endsRound(await readList(s)) || !(await readOpen(list.top, s, going)) || !going()) return;
      if (search && search.open && search.error !== 'words') await (readsOf(search).full || readNode(search, s)).ended;
    };
    // however it ends: a round that failed holds back no later one
    const done = run().finally(() => { if (rounding && rounding.done === done) rounding = null; });
    rounding = { going, done };
    return done;
  }

  return {
    get list() { return list; },
    get search() { return search; },
    get lastWords() { return lastWords; },
    get mine() { return mine; },
    nameOf: (folderId) => names.get(folderId),

    /** VS Code shows `node`, a folder or the search, open (it was expanded, or its children are asked for). One never
     *  read is read, and one closed since is read again; resolves when that read, or the one in flight, ends. */
    opened(node) {
      node.open = true;
      const r = readsOf(node);
      if (r.full) { r.reopen = false; return r.full.shown; }
      const s = sign();
      if (!s || (r.read && !r.reopen)) return Promise.resolve();
      return readNode(node, s).shown;
    },
    /** A closed folder or search is left alone by the rounds. */
    closed(node) {
      node.open = false;
      readsOf(node).reopen = true;
    },
    more(node) {
      const s = sign();
      return s ? readMore(node, s) : Promise.resolve();
    },
    /** Tries again what failed: the list; a node's first read; its More…; or, after a later read, what it shows.
     *  Words Microsoft refused aren't tried again (the box opens with them instead). */
    retry(target) {
      const s = sign();
      if (!s || target.error === 'words') return Promise.resolve();
      if (target === 'list') return readList(s).then(nothing);
      if (target.error === 'more') return readMore(target, s);
      return readNode(target, s).ended.then(nothing);
    },
    round,
    /** A search of his whole mailbox, which replaces the one before. It starts open. */
    find(words) {
      lastWords = words;
      search = {
        kind: 'search', key: 'search', words, open: true, rows: null, done: false, error: null, retrying: false,
      };
      onChange(null);
      const s = sign();
      return s ? readNode(search, s).ended.then(nothing) : Promise.resolve();
    },
    /** Close Search: its words stay, for the box. */
    closeSearch() {
      search = null;
      onChange(null);
    },
    /** Sign Out, or a sign-in as another account: all of this mailbox goes, and a read in flight lands nowhere. */
    forget() {
      epoch++;
      list.state = 'unread';
      list.top = [];
      search = null;
      lastWords = '';
      mine = new Set();
      names = new Map();
      tried = new WeakMap();
      heldUntil = 0;
      onChange(null);
    },
  };
}

module.exports = { createFolders, PAGE_THREADS, endsRound };
