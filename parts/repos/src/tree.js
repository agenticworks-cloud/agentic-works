'use strict';
// The Gannet view: one node per owner an account reaches, each with its recent repos and All repos (the account's
// full list, kept on disk once read); the owners come from what the last fetch kept, and are fetched again after; a
// repo lists its files from GitHub, a
// folder at a time, until it is checked out, and from disk after. Errors show as items in place of what failed.
const fs = require('fs');
const path = require('path');
const { labelOf, tilde } = require('./workspaces.js');
const { toUri } = require('./fsProvider.js');
const { branchOf, headLabelOf, parseOrigin, originOf, isDir } = require('./localRepos.js');

const LARGE = 10 * 1024 * 1024;
const PUSHED_PAGE = 100;   // Recent's pool from GitHub: one page of the recently pushed repos

const pad = (n) => String(n).padStart(2, '0');
const byName = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);

const hasGit = (p) => fs.existsSync(path.join(p, '.git'));   // a folder or, in a worktree or submodule, a file

/**
 * A folder on disk as tree nodes: folders first, .git hidden; a missing folder says so.
 * `root` is the checkout the folder is in (null: none); a folder holding .git is a checkout of its own, with the one
 * it is in as `outer` when there is one (a worktree or a submodule), and its files and folders have it as `root`.
 */
function diskChildren(dir, root = null) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return [{ kind: 'info', label: 'Not found on disk' }]; }
  return ents.filter((d) => d.name !== '.git')
    .sort((a, b) => (Number(b.isDirectory()) - Number(a.isDirectory())) || byName(a.name, b.name))
    .map((d) => {
      const p = path.join(dir, d.name), n = { kind: 'disk', path: p, dir: d.isDirectory(), root };
      if (n.dir && hasGit(p)) { n.root = p; if (root !== null) n.outer = root; }
      return n;
    });
}

function diskTreeItem(vs, node) {
  const it = new vs.TreeItem(path.basename(node.path), node.dir ? vs.TreeItemCollapsibleState.Collapsed : vs.TreeItemCollapsibleState.None);
  it.resourceUri = vs.Uri.file(node.path);
  it.iconPath = node.dir ? vs.ThemeIcon.Folder : vs.ThemeIcon.File;   // see entryIcon
  it.contextValue = node.dir ? 'disk-dir' : 'disk-file';
  if (!node.dir) it.command = { command: 'vscode.open', title: 'Open', arguments: [it.resourceUri] };
  // in a workspace's tree: ws-*, which have Delete…; a repo there shows the cat, its GitHub repo and its changed files
  if (node.ws) it.contextValue = node.dir ? 'ws-dir' : 'ws-file';
  if (node.ws && node.repo) {
    it.iconPath = new vs.ThemeIcon('github-alt');
    it.description = [node.repo.full, node.repo.changed ? `${node.repo.changed} changed` : ''].filter(Boolean).join(' · ');
    it.tooltip = [node.path, branchOf(node.path), node.repo.changed ? `${node.repo.changed} changed (git status)` : ''].filter(Boolean).join(' · ');
  }
  return it;
}

/** A checkout in a tooltip: where it is, its branch, and whom it pushes as. */
const checkoutLine = (c) => [c.path, branchOf(c.path), c.login && `pushes as ${c.login}`].filter(Boolean).join(' · ');

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();   // GitHub names ignore case

class GannetTree {
  constructor({ vscode, accounts, clientFor, recent, local, cache, workspaces, home, hiddenOwners = () => [], hiddenAccounts = () => [], newFolders = null, onAccounts = () => {}, onProblem = () => {}, countOf = null, windowPlace = () => '' }) {
    this.countOf = countOf;   // a workspace's repo: (dir) => how many files git last said are changed, or null
    this.windowPlace = windowPlace;   // (dir) => what it is to the window (joining.js's placeOf), for the row's menu
    this.onAccounts = onAccounts;   // the accounts as the last read listed them, after each read of the owners
    this.onProblem = onProblem;     // an account's error was shown, or went
    this.problems = new Map();      // login -> { state, reason } of the account's last error (note 110); not cleared by a redraw
    this.hiddenOwners = hiddenOwners;
    this.hiddenAccounts = hiddenAccounts;
    this.newFolders = newFolders;
    Object.assign(this, { vscode, accounts, clientFor, recent, local, cache, workspaces, home });
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    this.refreshedAt = 0;   // a kept list fetched before this is read again from GitHub when All repos opens
    // the owners are drawn from what the last fetch kept on disk, and fetched again in the background (bg, one at a
    // time); drawnSig is what the last drawing showed, so the tree is drawn again only when the fetch differs
    this.gen = 0;              // ⟳ counts up: a background fetch begun before it is dropped
    this.mustFetch = false;    // after ⟳ the owners wait for GitHub, as at a first start
    this.bg = null;
    this.drawnSig = '';
    this.reported = null;      // the accounts last given to onAccounts, as JSON
    this.drawnLogins = [];
    this.clear();
  }

  clear() {
    this.pushed = new Map();    // login -> Repo[]
    this.orgs = new Map();      // login -> string[]
    this.full = new Map();      // login -> Repo[], read this session
    this.listings = new Map();  // login fullName path -> { entries, truncated }
    this.accountList = null;    // [{ login, source }] as read this session
    this.kept = new Map();      // login -> { pushed, orgs } as kept on disk, read once per drawing
  }

  /** ⟳: everything is read again, and each kept list from GitHub when its All repos next opens. */
  refresh() { this.clear(); this.gen++; this.mustFetch = true; this.refreshedAt = Date.now(); this.changed.fire(undefined); }

  /** After a checkout, a workspace or account change: drawn again, the kept lists kept. */
  redraw() { const full = this.full; this.clear(); this.full = full; this.changed.fire(undefined); }

  async getChildren(node) {
    try {
      if (!node) { const owners = await this.owners(); return this.hiddenList().length ? [...owners, { kind: 'hidden' }] : owners; }
      switch (node.kind) {
        case 'hidden': return this.hiddenList();
        case 'owner': return node.error ? [this.errorNode(node.error, node)] : await this.ownerChildren(node);
        case 'group': return await this.everyRepo(node);
        case 'repo': return await this.repoChildren(node);
        case 'entry': return await this.remoteDir(node.account, node.repo, node.entry.path);
        case 'checkout': return this.diskDir(node.checkout.path, node.checkout.path);
        case 'newFolder': return this.diskDir(node.rec.path, hasGit(node.rec.path) ? node.rec.path : null);
        case 'disk': return node.ws ? await this.wsDir(node.path, node.root) : this.diskDir(node.path, node.root);
        case 'wsRoot': return await this.wsDir(node.path, hasGit(node.path) ? node.path : null);
        default: return [];
      }
    } catch (e) {
      return [this.errorNode(e, node)];
    }
  }

  /** An account's recently pushed repos: this session's, else the kept ones, else fetched now. */
  async pushedOf(login) {
    if (this.pushed.has(login)) return this.pushed.get(login);
    const kept = !this.mustFetch && this.keptOwners(login);
    if (kept) return kept.pushed;
    return (await this.fetchAccount(login)).pushed;
  }

  /** An account's recently pushed repos and organizations from GitHub, both at once; kept in memory and on disk. */
  async fetchAccount(login, gen = this.gen) {
    const client = this.clientFor(login);
    const [pushed, answer] = await Promise.all([
      client.listRepos({ sort: 'pushed', max: PUSHED_PAGE }),
      // a refusal (a token without read:org) is an answer too: none, and the owners come from the repos
      Promise.resolve().then(() => client.listOrgs()).catch((e) => (e.kind === 'other' && e.status === 403 ? [] : null)),
    ]);
    // any other error (a limit, an outage) is no answer: the ones this session or an earlier one read stand, and nothing
    // is saved, so that a start with none kept asks before it draws
    const orgs = answer || this.orgs.get(login) || (this.keptOwners(login) || { orgs: [] }).orgs;
    if (gen !== this.gen) return { pushed, orgs };   // fetched before ⟳: not kept
    this.pushed.set(login, pushed); this.orgs.set(login, orgs);
    if (answer) this.keep(() => this.cache.setOwners(login, { pushed, orgs }));
    return { pushed, orgs };
  }

  /** A write to the kept files; one that fails (a full disk) only means the next start waits for GitHub. */
  keep(write) { if (this.cache && this.cache.setOwners) { try { write(); } catch { /* fetched again next start */ } } }

  keptAccounts() {
    const k = this.cache && this.cache.getAccounts && this.cache.getAccounts();
    if (!k) return null;
    const hide = new Set(this.hiddenAccounts() || []);   // as accounts.list() leaves them out
    return k.accounts.filter((a) => a && a.login && !hide.has(a.login));
  }

  keptOwners(login) {
    if (!this.kept.has(login)) this.kept.set(login, (this.cache && this.cache.getOwners && this.cache.getOwners(login)) || null);
    return this.kept.get(login);
  }

  async readAccounts() {
    const list = await this.accounts.list();
    this.accountList = list;
    this.keep(() => this.cache.setAccounts(list));
    return list;
  }

  /** What a drawing of the owners shows, as a string: the accounts, and each one's organizations and pushed rows. */
  sigOf(list, data) {
    return JSON.stringify(list.map((a, i) => {
      const d = data[i];
      if (d.error) return [a.login, a.source, 'error', d.error.kind || '', d.error.message || String(d.error)];
      return [a.login, a.source, d.orgs, d.pushed.map((r) => [r.fullName, !!r.private, !!r.archived, r.defaultBranch || ''])];
    }));
  }

  /** The accounts, and each one's repos and organizations, fetched again after a drawing from what was kept; the
   *  tree is drawn again only when they differ from it. An account GitHub fails for keeps its kept rows. */
  refreshInBackground() {
    if (this.bg) return this.bg;
    const gen = this.gen;
    // after the drawing has gone out, so nothing here holds it up
    this.bg = new Promise((r) => setImmediate(r)).then(async () => {
      const list = await this.accounts.list();
      const got = await Promise.all(list.map(({ login }) => this.fetchAccount(login, gen).then((d) => ({ d }), (error) => ({ error }))));
      if (gen !== this.gen) return;
      this.accountList = list;
      this.keep(() => this.cache.setAccounts(list));
      const data = list.map(({ login }, i) => {
        const { d, error } = got[i];
        this.noteProblem(login, error || null, login);
        if (d) return d;
        this.pushed.delete(login); this.orgs.delete(login);   // the next drawing shows the kept rows, and asks again
        return this.keptOwners(login) || { error };
      });
      const json = JSON.stringify(list);
      if (json !== this.reported) { this.reported = json; this.onAccounts(list); }
      const sig = this.sigOf(list, data);
      if (sig !== this.drawnSig) { this.drawnSig = sig; this.changed.fire(undefined); }
    }).catch(() => { /* the accounts could not be read: what was kept stays drawn */ }).finally(() => { this.bg = null; });
    return this.bg;
  }

  /** The account's full list as far as known without asking GitHub: this session's, else the one kept on disk. */
  knownList(login) {
    if (this.full.has(login)) return this.full.get(login);
    const kept = this.cache && this.cache.get(login);
    return kept ? kept.repos : [];
  }

  /** The full list for All repos: kept on disk once read; read again only after ⟳. */
  async fullList(login) {
    if (this.full.has(login)) return this.full.get(login);
    const kept = this.cache && this.cache.get(login);
    if (kept && !(Date.parse(kept.fetchedAt) < this.refreshedAt)) { this.full.set(login, kept.repos); return kept.repos; }
    const repos = (await this.clientFor(login).listRepos({ sort: 'full_name' })).slice().sort((a, b) => byName(a.fullName, b.fullName));
    if (this.cache) this.cache.set(login, repos);
    this.full.set(login, repos);
    return repos;
  }

  /** One node per owner each account reaches: its login, its organizations, and the owners of its repos. */
  async owners() {
    const out = [];
    // drawn from what this session fetched, else from what was kept (then fetched in the background), else fetched now
    const fetchNow = this.mustFetch;
    let stale = false;
    let list = this.accountList || (!fetchNow && this.keptAccounts());
    if (list && !this.accountList) stale = true;
    if (!list) list = await this.readAccounts();
    const data = await Promise.all(list.map(async ({ login }) => {
      if (this.pushed.has(login)) return { pushed: this.pushed.get(login), orgs: this.orgs.get(login) || [] };
      const kept = !fetchNow && this.keptOwners(login);
      if (kept) { stale = true; return { ...kept, kept: true }; }
      try { return await this.fetchAccount(login); } catch (error) { return { error }; }
    }));
    if (fetchNow) this.mustFetch = false;
    list.forEach((account, i) => {
      const { login } = account;
      const error = data[i].error || null;
      // noted in the same tick as onAccounts below, so the Connections page is told once; a kept list says nothing yet
      if (!data[i].kept) this.noteProblem(login, error, login);
      const pushed = error ? [] : data[i].pushed, orgs = error ? [] : data[i].orgs;
      const found = new Map();   // lowercased -> { owner, org }
      const add = (owner, org = false) => {
        if (!owner) return;
        const k = owner.toLowerCase();
        if (!found.has(k)) found.set(k, { owner, org });
        else if (org) found.get(k).org = true;
      };
      add(login);
      if (!error) {
        for (const o of orgs) add(o, true);
        for (const r of pushed) add(r.owner);
        for (const r of this.knownList(login)) add(r.owner);
      }
      const hide = new Set((this.hiddenOwners() || []).map((o) => String(o).toLowerCase()));
      for (const { owner, org } of found.values()) {
        const own = same(owner, login);
        if (!own && hide.has(owner.toLowerCase())) continue;
        out.push({ kind: 'owner', account, owner, own, org: org && !own, hasOrgs: orgs.length > 0, error: own ? error : null });
      }
    });
    this.drawnSig = this.sigOf(list, data);
    this.drawnLogins = list.map((a) => a.login);
    this.reported = JSON.stringify(list);
    this.onAccounts(list);
    if (stale) this.refreshInBackground();
    return out.sort((a, b) => byName(a.owner, b.owner) || byName(a.account.login, b.account.login));
  }

  /** An account's state for the Connections page, from an error GitHub gave it (null: none, it is fine again). */
  noteProblem(login, error, owner) {
    const had = this.problems.get(login);
    if (!error) { if (had) { this.problems.delete(login); this.onProblem(); } return; }
    let p;
    if (error.kind === 'auth') p = { state: 'signedOut', reason: 'Signed out' };
    else if (error.kind === 'sso') p = { state: 'refused', reason: `${owner || 'An organization'} needs SSO authorization` };
    else if (error.kind === 'rate') p = { state: 'throttled', reason: this.rateLabel(error) };
    else { const m = (error && error.message) || String(error); p = { state: 'unreachable', reason: /^Could not reach GitHub/.test(m) ? m : `Could not reach GitHub: ${m}` }; }
    if (!had || had.state !== p.state || had.reason !== p.reason) { this.problems.set(login, p); this.onProblem(); }
  }

  rateLabel(e) { const t = e.retryAt; return t ? `Rate limited — try again at ${pad(t.getHours())}:${pad(t.getMinutes())}` : 'Rate limited — try again later'; }

  /** What Hide Owner and Hide Account left out, as set, so each can be shown again. */
  hiddenList() {
    return [...(this.hiddenOwners() || []).map((owner) => ({ kind: 'hiddenOwner', owner: String(owner) })),
      ...(this.hiddenAccounts() || []).map((login) => ({ kind: 'hiddenAccount', login: String(login) }))];
  }

  /** Whether GitHub lists this repo for any account, as far as read: recently pushed, or a kept All repos list. */
  isListed(fullName) { return !!this.listedBy(fullName); }

  /** The repo as the account's own list has it, as far as read, or null: only such a repo has a row under the account. */
  listedIn(login, fullName) {
    const hit = (list) => (list || []).find((r) => same(r.fullName, fullName));
    return hit(this.pushed.get(login) || (this.keptOwners(login) || {}).pushed) || hit(this.knownList(login)) || null;
  }

  /** Whether the repo shows in Recent under its owner's row for `login`, as ownerChildren draws it. */
  async inRecent(login, fullName) {
    const shown = await this.topOf(login, String(fullName).split('/')[0]);
    return shown.some((r) => same(r.fullName, fullName));
  }

  /** An owner's Recent (2026-12-05): every repo with a copy here pinned and every used one, then GitHub's
   *  recently pushed while fewer than 10; never one checked out here with every copy unpinned. */
  async topOf(login, owner) {
    const known = new Map(this.knownList(login).map((r) => [r.fullName, r]));
    const pinned = [], held = [];
    for (const k of this.local.byActivity()) (this.pinnedCopies(login, k).length ? pinned : held).push(k);
    return this.recent.merge(login, await this.pushedOf(login), known, (r) => same(r.owner, owner), pinned, held);
  }

  /** A repo's copies here that are pinned for the account: all of them but those unpinned one by one, and none while
   *  the repo is out of Recent as a whole (unpinned with no copy here, or before copies had their own pins). */
  pinnedCopies(login, fullName) {
    if (this.recent.isOut(login, fullName)) return [];
    const out = this.recent.copiesOut(login, fullName);
    return this.local.checkoutsOf(fullName).filter((c) => !out.has(c.path));
  }

  unpinnedCopies(login, fullName) {
    const pinned = new Set(this.pinnedCopies(login, fullName).map((c) => c.path));
    return this.local.checkoutsOf(fullName).filter((c) => !pinned.has(c.path));
  }

  /** The copies a repo row stands for, as now known: those it was drawn with (Recent's pinned ones, "..."'s others)
   *  still on disk; a row drawn elsewhere, all of the repo's. */
  copiesOf(node) {
    const all = this.checkouts(node.repo);
    if (!node.copies) return all;
    const drawn = new Set(node.copies.map((c) => c.path));
    return all.filter((c) => drawn.has(c.path));
  }

  /** Into Recent: these copies of the repo (none named, as by a row drawn before it had any: all of them), and the
   *  repo as used; one out as a whole keeps its other copies out. */
  async pin(login, fullName, paths = []) {
    const copies = this.local.checkoutsOf(fullName).map((c) => c.path);
    const these = paths.length ? paths : copies;
    if (this.recent.isOut(login, fullName)) await this.recent.unpinCopies(login, fullName, copies.filter((p) => !these.includes(p)));
    await this.recent.pinCopies(login, fullName, these);
    await this.recent.touch(login, fullName);
  }

  /** Out of Recent: these copies of the repo; none named, or none here, the repo as a whole. */
  async unpin(login, fullName, paths = []) {
    if (!paths.length || !this.local.checkoutsOf(fullName).length) return this.recent.drop(login, fullName);
    return this.recent.unpinCopies(login, fullName, paths);
  }

  /** The repo as an account's list names it (its exact spelling) and that login, or null. */
  listedBy(fullName) {
    const hit = (list) => (list || []).find((r) => same(r.fullName, fullName));
    const logins = new Set([...this.pushed.keys(), ...this.drawnLogins]);   // drawn from a kept list too
    for (const login of logins) { const r = hit(this.pushed.get(login) || (this.keptOwners(login) || {}).pushed); if (r) return { login, fullName: r.fullName }; }
    for (const login of new Set([...logins, ...this.full.keys()])) { const r = hit(this.knownList(login)); if (r) return { login, fullName: r.fullName }; }
    return null;
  }

  /** This owner row's folders not on GitHub yet. A folder gone is forgotten; one whose origin GitHub lists becomes a
   * checkout of that repo (nothing written in it) and the whole tree redraws, so its owner's rows show it. */
  async newFolderNodes(account, owner) {
    if (!this.newFolders) return [];
    const out = [];
    let moved = false;
    for (const rec of this.newFolders.forRow(owner, account.login)) {
      if (!isDir(rec.path)) { await this.newFolders.forget(rec.path); continue; }
      const full = parseOrigin(originOf(rec.path));
      const listed = full && this.listedBy(full);
      if (listed) {
        await this.newFolders.forget(rec.path);
        await this.local.remember(full, { path: rec.path });
        await this.pin(listed.login, listed.fullName, [rec.path]);   // at its owner's top level, even when old
        moved = true;
        continue;
      }
      out.push({ kind: 'newFolder', account, owner, rec, pending: full });
    }
    if (moved) this.redraw();
    return out;
  }

  async ownerChildren(node) {
    const { account, owner } = node;
    const fresh = await this.newFolderNodes(account, owner);
    const recent = await this.topOf(account.login, owner);
    // "...": the owner's other repos, those not in Recent (Sean, 2026-12-01: "the number should show left over repos
    // except the pinned"), and those in it with copies unpinned; counted once the full list is known, and left out
    // when none are left ("the ... node itself should disappear")
    const inRecent = recent.map((r) => r.fullName.toLowerCase());
    const rest = this.restOf(account.login, owner, inRecent);
    const group = rest === 0 ? [] : [{ kind: 'group', which: 'all', account, owner, inRecent, rest }];
    return [...fresh, ...recent.map((repo) => ({ kind: 'repo', place: 'recent', account, repo, copies: this.pinnedCopies(account.login, repo.fullName) })), ...group];
  }

  /** How many rows "..." has, or null while the account's full list is unread, or kept from before ⟳ (then the row
   *  shows, uncounted, so opening it reads the list again and finds new repos). */
  restOf(login, owner, inRecent) {
    const kept = this.cache && this.cache.get(login);
    if (!this.full.has(login) && !(kept && !(Date.parse(kept.fetchedAt) < this.refreshedAt))) return null;
    const top = new Set(inRecent);
    return this.knownList(login).filter((r) => same(r.owner, owner)
      && (!top.has(r.fullName.toLowerCase()) || this.unpinnedCopies(login, r.fullName).length > 0)).length;
  }

  /** "...": each of the owner's repos not in Recent, with its copies; one in Recent with copies unpinned, with those
   *  (2026-12-05: "it will show up in the hidden node, right?"). */
  async everyRepo(node) {
    const top = new Set(node.inRecent || []), login = node.account.login;
    const rows = [];
    for (const repo of await this.fullList(login)) {
      if (!same(repo.owner, node.owner)) continue;
      const inTop = top.has(repo.fullName.toLowerCase());
      const copies = inTop ? this.unpinnedCopies(login, repo.fullName) : this.checkouts(repo);
      if (!inTop || copies.length) rows.push({ kind: 'repo', place: 'all', account: node.account, repo, copies });
    }
    if (node.rest == null && node.inRecent) this.redraw();   // read for the first time: the row gets its count, or goes
    return rows;
  }

  checkouts(repo) { return this.local.checkoutsOf(repo.fullName); }

  async repoChildren(node) {
    const copies = this.copiesOf(node);
    if (copies.length === 1) return this.diskDir(copies[0].path, copies[0].path);
    if (copies.length > 1) return copies.map((checkout) => ({ kind: 'checkout', place: node.place, account: node.account, repo: node.repo, checkout }));
    await this.pin(node.account.login, node.repo.fullName);
    try {
      return await this.remoteDir(node.account, node.repo, '');
    } catch (e) {
      if (e && e.kind === 'empty') return [{ kind: 'info', label: 'Empty repository' }];
      if (e && e.kind === 'notFound') {
        await this.recent.forgetRepo(node.account.login, node.repo.fullName);
        return [{ kind: 'info', label: 'No longer on GitHub' }];
      }
      throw e;
    }
  }

  async remoteDir(account, repo, p) {
    const key = `${account.login} ${repo.fullName} ${p}`;
    if (!this.listings.has(key)) this.listings.set(key, await this.clientFor(account.login).listDir(repo.owner, repo.name, p));
    const { entries, truncated } = this.listings.get(key);
    const out = entries.map((entry) => ({ kind: 'entry', account, repo, entry }));
    if (truncated) {
      const url = `https://github.com/${repo.fullName}/tree/${encodeURIComponent(repo.defaultBranch || 'HEAD')}${p ? '/' + p.split('/').map(encodeURIComponent).join('/') : ''}`;
      out.push({ kind: 'info', label: 'More files — open on GitHub', url });
    }
    return out;
  }

  diskDir(dir, root = null) { return diskChildren(dir, root); }

  /**
   * A workspace directory's folder on disk, as the Workspaces section's tree draws it (Sean, 2026-12-01): its folders
   * and files, each one deletable; a folder that is a git repo carries its GitHub repo and how many files git says are
   * changed. One level at a time, and at once (a folder of 101 repos took 25 s when it waited for git): the count is
   * git's last answer (countOf); the sidebar asks git as the rows are listed, and draws the folder again when a count
   * moves (note 510).
   */
  async wsDir(dir, root = null) {
    const kids = diskChildren(dir, root).map((n) => (n.kind === 'disk' ? { ...n, ws: true } : n));
    for (const n of kids) {
      if (n.kind !== 'disk' || !n.dir || n.root !== n.path) continue;
      n.repo = { full: parseOrigin(originOf(n.path)), changed: this.countOf ? this.countOf(n.path) : null };
    }
    return kids;
  }

  /** The checkout a row is in and its path there, `/`-separated ('' for its own line); `outer` for one inside another. */
  gitOf(node) {
    const own = (root) => ({ root, rel: '' });
    switch (node.kind) {
      case 'disk': {
        if (!node.root) return null;
        const rel = (from) => path.relative(from, node.path).split(path.sep).join('/');
        const g = { root: node.root, rel: rel(node.root) };
        if (node.outer) g.outer = { root: node.outer, rel: rel(node.outer) };
        return g;
      }
      case 'checkout': return own(node.checkout.path);
      case 'repo': { const copies = this.copiesOf(node); return copies.length === 1 ? own(copies[0].path) : null; }
      case 'newFolder': return hasGit(node.rec.path) ? own(node.rec.path) : null;
      default: return null;
    }
  }

  errorNode(e, node) {
    const account = node && node.account;
    const n = { kind: 'error', error: e, account };
    const owner = node && ((node.repo && node.repo.owner) || (node.owner !== undefined && !node.own && node.owner));
    // one repo's or folder's error stays on its node; it marks the account only when the account itself is in question:
    // signed out, SSO, rate limited, or GitHub not reached at all (status 0)
    if (account && e && (['auth', 'sso', 'rate'].includes(e.kind) || (e.kind === 'other' && e.status === 0))) this.noteProblem(account.login, e, owner);
    if (e && e.kind === 'auth') {
      if (account && this.accounts.forget) this.accounts.forget(account.login);   // read afresh next time
      n.label = 'Signed out';
      return n;
    }
    if (e && e.kind === 'sso') { n.label = `${(node && ((node.repo && node.repo.owner) || (node.owner !== undefined && !node.own && node.owner))) || 'An organization'} needs SSO authorization`; return n; }
    if (e && e.kind === 'rate') { n.label = this.rateLabel(e); return n; }
    n.label = (e && e.message) || String(e);
    return n;
  }

  getTreeItem(node) {
    const it = this.treeItem(node);
    if (['disk', 'checkout', 'repo', 'newFolder'].includes(node.kind)) {
      const git = this.gitOf(node);
      if (git) it.git = git;
    }
    return it;
  }

  treeItem(node) {
    const vs = this.vscode, S = vs.TreeItemCollapsibleState;
    switch (node.kind) {
      case 'owner': {
        const { account, owner, own } = node;
        const open = node.org || (own && (!node.hasOrgs || !!node.error));
        const it = new vs.TreeItem(owner, open ? S.Expanded : S.Collapsed);
        it.id = `owner:${account.login.toLowerCase()}:${owner.toLowerCase()}`;
        if (!own) it.description = `via ${account.login}`;
        const gh = account.source === 'gh';
        it.contextValue = !own ? 'owner' : gh ? 'account-gh' : 'account-vscode';
        it.tooltip = !own ? `${owner}, reached through ${account.login}`
          : gh ? `${account.login}, logged in with the gh CLI` : `${account.login}, signed in to VS Code. To sign out, use VS Code's Accounts menu; Hide only removes it from Repos.`;
        it.iconPath = new vs.ThemeIcon(node.org ? 'organization' : 'account');
        return it;
      }
      case 'hidden': {
        const it = new vs.TreeItem('Hidden', S.Collapsed);
        it.description = String(this.hiddenList().length);
        it.tooltip = 'Owners and accounts you hid; the pin on one shows it again';
        it.contextValue = 'group-hidden';
        it.iconPath = new vs.ThemeIcon('eye-closed');
        return it;
      }
      case 'hiddenOwner': case 'hiddenAccount': {
        const owner = node.kind === 'hiddenOwner';
        const it = new vs.TreeItem(owner ? node.owner : node.login, S.None);
        it.description = owner ? 'owner' : 'account';
        it.tooltip = `Hidden; the pin shows ${owner ? 'this owner' : 'this account'} again`;
        it.contextValue = owner ? 'hidden-owner' : 'hidden-account';
        it.iconPath = new vs.ThemeIcon(owner ? 'organization' : 'account', new vs.ThemeColor('descriptionForeground'));
        return it;
      }
      case 'group': {
        // All repos, a row that reads "..." (Sean, 2026-11-28); the row no longer says what it is, so its tooltip does
        const it = new vs.TreeItem('...', S.Collapsed);
        const login = node.account.login;
        if (node.rest != null) it.description = String(node.rest);
        const kept = this.cache && this.cache.get(login);
        const what = "The rest of this owner's repos the account can reach: those not in Recent, and copies taken out of it";
        it.tooltip = kept ? `${what}\nFetched ${new Date(kept.fetchedAt).toLocaleString()} — ⟳ fetches again` : what;
        it.contextValue = 'group-all';
        it.iconPath = new vs.ThemeIcon('repos');   // not a codicon: the sidebar page draws it, two cats
        return it;
      }
      case 'repo': {
        const { repo } = node;
        const it = new vs.TreeItem(repo.name, S.Collapsed);
        const copies = this.copiesOf(node);
        // no disk path on the row, only in its tooltip: one checkout has its branch, which the page draws as a label
        // that opens the branch drop-down (read from .git/HEAD as the row is drawn: no git runs, so nothing waits);
        // several say how many
        it.description = [repo.archived && 'archived', copies.length > 1 && `${copies.length} copies`].filter(Boolean).join(' · ') || undefined;
        if (copies.length === 1) { it.branch = headLabelOf(copies[0].path) || undefined; it.windowPlace = this.windowPlace(copies[0].path); }
        it.contextValue = !copies.length ? 'repo-remote' : copies.length > 1 ? 'repo-multi' : copies[0].login ? 'repo-local' : 'repo-local-foreign';
        it.tooltip = !copies.length ? 'Only on GitHub' : copies.map(checkoutLine).join('\n');   // Sean: the row already names the repo
        it.iconPath = copies.length ? new vs.ThemeIcon('github-alt', new vs.ThemeColor('charts.green')) : new vs.ThemeIcon('github-alt');
        return it;
      }
      case 'newFolder': {
        const { rec, pending } = node;
        const it = new vs.TreeItem(path.basename(rec.path), S.Collapsed);
        it.description = pending ? `${pending}, not on GitHub yet` : `not on GitHub yet · ${labelOf(rec.path, this.workspaces ? this.workspaces.list() : [], this.home)}`;
        it.contextValue = 'newfolder';
        it.windowPlace = this.windowPlace(rec.path);
        it.tooltip = checkoutLine({ path: rec.path });
        it.iconPath = new vs.ThemeIcon('github-alt', new vs.ThemeColor('descriptionForeground'));
        return it;
      }
      case 'checkout': {
        const c = node.checkout;
        const it = new vs.TreeItem(tilde(c.path, this.home), S.Collapsed);
        it.contextValue = c.login ? 'checkout-local' : 'checkout-local-foreign';
        it.windowPlace = this.windowPlace(c.path);
        it.tooltip = checkoutLine(c);
        it.resourceUri = vs.Uri.file(c.path);
        it.iconPath = vs.ThemeIcon.Folder;
        return it;
      }
      case 'entry': {
        const e = node.entry;
        const it = new vs.TreeItem(e.name, e.type === 'dir' ? S.Collapsed : S.None);
        // with a resource and the File/Folder kind, VS Code draws the file icon theme's icons as its explorer does:
        // no folder icons under Seti, and file icons lined up with the folders' arrows
        it.resourceUri = toUri(vs, node.account.login, node.repo.owner, node.repo.name, e.path);
        if (e.type === 'dir') { it.contextValue = 'dir'; it.iconPath = vs.ThemeIcon.Folder; return it; }
        if (e.type === 'submodule') {
          it.contextValue = 'submodule'; it.description = 'submodule';
          it.command = { command: 'gannet.openUrl', title: 'Open on GitHub', arguments: [e.htmlUrl] };
          it.iconPath = new vs.ThemeIcon('file-submodule');
          return it;
        }
        it.contextValue = e.size > LARGE ? 'file-large' : 'file';
        if (e.type === 'symlink') it.description = 'symlink';
        it.command = { command: 'gannet.openFile', title: 'Open', arguments: [node] };
        it.iconPath = vs.ThemeIcon.File;
        return it;
      }
      case 'disk': return diskTreeItem(vs, node);
      case 'info': {
        const it = new vs.TreeItem(node.label, S.None);
        it.contextValue = 'info';
        if (node.url) it.command = { command: 'gannet.openUrl', title: 'Open on GitHub', arguments: [node.url] };
        return it;
      }
      case 'error': {
        const it = new vs.TreeItem(node.label, S.None);
        const e = node.error || {};
        it.iconPath = new vs.ThemeIcon('warning');
        it.contextValue = e.kind === 'sso' ? 'error-sso' : 'error';
        it.tooltip = e.message || String(e);
        if (e.kind === 'auth' && node.account) {
          if (node.account.source === 'gh') it.description = 'run gh auth login';
          else it.command = { command: 'gannet.signIn', title: 'Sign in', arguments: [node.account] };
        }
        if (e.kind === 'sso' && e.ssoUrl) { it.description = 'Authorize'; it.command = { command: 'gannet.openUrl', title: 'Authorize', arguments: [e.ssoUrl] }; }
        return it;
      }
      default: return new vs.TreeItem('', S.None);
    }
  }
}

module.exports = { GannetTree, LARGE, diskChildren, diskTreeItem, byName };
