'use strict';
// How far the branch of each copy on disk is behind GitHub, and the pull that brings it up to date (note 510, "The arrow
// that pulls"): what the ↓ on its row and in its repo's tab show and do. What is here is read from git; GitHub is asked
// for the branch's newest commit, and how many lie between, without fetching, at most every LOOK_MS for a copy. One
// store for the window, by the copy's folder.
const fs = require('fs');
const path = require('path');
const { git, fetchOrigin, HEADS, ORIGIN } = require('./branches.js');
const { GitHubError } = require('./github.js');
const { parseOrigin } = require('./localRepos.js');
const { signIn, withSettings, UNSEEN } = require('./signIn.js');
const { getFiles } = require('./pullFiles.js');
const Words = require('./pullWords.js');

const LOOK_MS = 10 * 60000;    // GitHub is asked about a copy's branch at most this often, but on ⟳
const AGAIN_MS = 60000;        // and this soon again when it could not be reached
const AT_ONCE = 4;             // copies looked at together
// what is here is read with git told not to go to the network for a commit a partial clone lacks
const HERE = { env: { ...process.env, ...UNSEEN, GIT_NO_LAZY_FETCH: '1' } };
/**
 * The merge's environment: no sign-in, which the repo's own hooks would see; none of the user's settings that have a merge
 * stash, squash or make a commit, which --ff-only doesn't stop; and noted in the branch's log as git's own pull is.
 */
const mergeEnv = (branch) => withSettings({ ...process.env, ...UNSEEN, GIT_REFLOG_ACTION: 'pull' },
  [['merge.autoStash', 'false'], ['pull.twohead', 'recursive'], [`branch.${branch}.mergeOptions`, '']]);

// what git says once GitHub has refused the token it was given, and it has no other
const PASSWORD = /could not read (Username|Password) for /;

const traceOf = (e) => (e && e.stack) || String(e);

/** What is at `p` on disk: a file by when it was written, a folder, as a submodule is, as just that. */
function onDisk(p) {
  let s;
  try { s = fs.lstatSync(p, { bigint: true }); } catch { return 'nothing'; }
  return s.isDirectory() ? 'folder' : String(s.mtimeNs);
}

/**
 * The store. `last(dir)`: { branch, text (how far behind it is), pulling, why (it could not be pulled; both pullWords.js),
 * at (the place that was clicked) }, or null when there is nothing to get.
 *
 * `look(dir, login)` asks GitHub as that account (none given: the one given last) when it is time to, and else only reads
 * again a copy with something to get, which may have been pulled in a terminal; `recount(dir)` reads any copy looked at
 * before again, asking GitHub only when that says too little; `refresh()` (⟳) makes it time for every copy.
 * `pull(dir, { login, at })` fetches and moves the branch forward, or says why not until `close(dir)`; `fetch(dir, login)`
 * only fetches: { ok } or { ok: false, error }, and what it brought is counted after. All answer when done, and never fail.
 *
 * `onChange(fn)`: fn(dir) when last(dir) may differ; `onPulled(fn)`: fn(dir) once a pull has moved its branch.
 */
function createBehind({ run, clientFor, accounts, now = Date.now, log = () => {} }) {
  const states = new Map();      // folder -> what is known of it
  const quiet = new Map();       // account -> not asked as before this: GitHub's limit was reached
  const changed = new Set(), pulled = new Set();   // the listeners
  const fetches = new Set();     // the fetches under way, each to be stopped
  const waiting = [];            // looks waiting for a place
  let busy = 0, disposed = false;

  const fresh = () => ({
    login: '',                 // the account GitHub is asked as
    here: null,                // what git said of the copy last: read()
    tip: undefined,            // its branch's newest commit on GitHub: undefined as of the last fetch, null when it has none
    counted: {},               // { key, n }: the two commits counted between last, and the count
    count: 0,
    looked: -Infinity,         // when GitHub was last asked
    work: null, again: false,
    round: 0,                  // raised by a pull: a look from before it says nothing more
    pulling: false, why: null, at: null,
    said: 'null',              // what the listeners were last told of
  });
  const stateOf = (dir) => { if (!states.has(dir)) states.set(dir, fresh()); return states.get(dir); };

  // ---- what is here ----

  const sh = (dir, args) => git(run, dir, args, HERE);

  /** What git says a line each of, a name and what it is: a Map. */
  const byName = ({ stdout }) => new Map(stdout.split('\n').map((l) => l.split(' ')));
  /** The commit of each ref of `names` that is there, and of any under them (git takes a name for a folder too). */
  const refsOf = async (dir, names) => byName(await sh(dir, ['for-each-ref', '--format=%(refname) %(objectname)', ...names]));

  /**
   * The copy as it is: { branch, head, ref, of, refSha, own, behind }. `ref` is where the last fetch left the branch on
   * GitHub it goes with, `of` that branch's name, `own` how many commits HEAD has that ref hasn't, `behind` the other way;
   * ref is null when it goes with none. That branch is the one of its own name, unless its upstream is on another remote,
   * a fork's branch or a pull request; for a branch cut from another one of origin's and not on GitHub itself, that other
   * one until it has commits of its own.
   */
  async function read(dir) {
    const none = (branch) => ({ branch, head: null, ref: null, of: null, refSha: null, own: 0, behind: 0 });
    // the upstream as it is set: git's own %(upstream) says there is none where that is a fork's, by its address
    const [at, set] = await Promise.all([sh(dir, ['symbolic-ref', '-q', 'HEAD']), sh(dir, ['config', '--get-regexp', '^branch\\..*\\.(remote|merge)$']).then(byName)]);
    const full = at.stdout.trim();
    if (!full.startsWith(HEADS)) return none(null);
    const branch = full.slice(HEADS.length), remote = set.get(`branch.${branch}.remote`), merge = set.get(`branch.${branch}.merge`);
    if ((remote && remote !== '.' && remote !== 'origin') || (merge && !merge.startsWith(HEADS))) return none(branch);
    const refs = await refsOf(dir, [full, ORIGIN + branch]), head = refs.get(full);
    if (!head) return none(branch);
    let of = branch, sha = refs.get(ORIGIN + of);
    if (!sha && remote === 'origin' && merge) { of = merge.slice(HEADS.length); sha = (await refsOf(dir, [ORIGIN + of])).get(ORIGIN + of); }
    if (!sha) return none(branch);
    let own = 0, behind = 0;
    if (sha !== head) {
      const n = await sh(dir, ['rev-list', '--left-right', '--count', `${head}...${sha}`]);
      if (n.code !== 0) return none(branch);
      [own, behind] = n.stdout.trim().split(/\s+/).map(Number);
    }
    if (of !== branch && own) return none(branch);
    return { branch, head, ref: ORIGIN + of, of, refSha: sha, own, behind };
  }

  /** What read() said, kept: another branch, or one fetched or pushed since, is not what GitHub answered about before. */
  function take(s, here) {
    const was = s.here;
    s.here = here;
    if (!was) return;
    if (was.branch !== here.branch || was.ref !== here.ref) Object.assign(s, { tip: undefined, looked: -Infinity, why: null, at: null });
    else if (was.refSha !== here.refSha) s.tip = undefined;
  }

  // ---- the count ----

  /** How many commits GitHub's branch has that HEAD hasn't: undefined when only GitHub can say and `gh` is not given. */
  async function behindBy(dir, s, gh) {
    const { head, refSha, behind } = s.here;
    const tip = s.tip === undefined ? refSha : s.tip;
    if (tip === null) return 0;
    if (tip === refSha) return behind;
    const key = `${head}..${tip}`;
    if (s.counted.key !== key) {
      const n = await sh(dir, ['rev-list', '--count', key]);   // fails when that commit is not here
      s.counted = { key, n: n.code === 0 ? Number(n.stdout) : undefined };
    }
    if (s.counted.n === undefined && gh) s.counted = { key, n: await gh.ahead(head, refSha, behind, tip) };
    return s.counted.n;
  }

  /** GitHub, asked about one repo: its branch's newest commit, and the count of what is missing here. */
  function asking(login, repo) {
    const [owner, name] = repo.split('/'), client = clientFor(login);
    return {
      tip: (branch, have) => client.branchTip(owner, name, branch, have),
      // from HEAD, or when GitHub has never seen it (a commit of its own) from the last one fetched; null when it can't be had
      async ahead(head, refSha, behind, tip) {
        try {
          const n = await client.commitsAhead(owner, name, head, tip);
          if (n !== null) return n;
          const m = await client.commitsAhead(owner, name, refSha, tip);
          return m === null ? null : m + behind;
        } catch (e) { refused(login, e); return null; }
      },
    };
  }

  /** origin's address as it is written in the copy's settings, the one git fetches from; '' with none. */
  const addressOf = async (dir) => (await sh(dir, ['config', '--get-all', 'remote.origin.url'])).stdout.split('\n')[0].trim();

  const due = (s) => now() - s.looked >= LOOK_MS && !(now() < quiet.get(s.login));

  /** GitHub said no to an account: a token it refuses is read afresh next time, and its limit waited out. An error that is
   *  not GitHub's is a bug of ours, and goes on to lookAt(). */
  function refused(login, e) {
    if (!(e instanceof GitHubError)) throw e;
    if (e.kind === 'auth') accounts.forget(login);
    if (e.kind === 'rate') quiet.set(login, e.retryAt ? e.retryAt.getTime() : now() + LOOK_MS);
  }

  /** One look at a copy: what is here, told at once; then GitHub, when it is time to ask it or only it can say. */
  async function check(dir, s) {
    const { round } = s;
    const over = () => disposed || s.round !== round;
    const here = await read(dir);
    if (over()) return;
    take(s, here);
    if (!here.ref) { s.count = 0; s.looked = now(); tell(dir, s); return; }
    const settle = async (gh) => {
      const n = await behindBy(dir, s, gh);
      if (over()) return false;
      if (n !== undefined) s.count = n;
      tell(dir, s);
      return n !== undefined;
    };
    const known = await settle(null);
    if (over() || (known && !due(s)) || !s.login || now() < quiet.get(s.login)) return;
    s.looked = now();
    if (s.counted.n === null) s.counted = {};   // a count that could not be had is asked for again
    const repo = parseOrigin(await addressOf(dir));
    if (!repo || over()) return;
    try {
      const gh = asking(s.login, repo);
      const tip = await gh.tip(here.of, s.tip || here.refSha);
      if (over()) return;
      s.tip = tip;
      await settle(gh);
    } catch (e) {   // what was known stays, and no one is told
      refused(s.login, e);
      if (e.status === 0) s.looked = now() - LOOK_MS + AGAIN_MS;
    }
  }

  /** check(), which fails only by a bug of ours: that is logged, and what is known told as it stands. */
  async function lookAt(dir, s) {
    if (disposed) return;
    try { await check(dir, s); } catch (e) { log(`behind GitHub: could not look at ${dir}: ${traceOf(e)}`); tell(dir, s); }
  }

  // ---- when ----

  /** `fn` run when one of the AT_ONCE places is free. */
  async function place(fn) {
    if (busy < AT_ONCE) busy++; else await new Promise((go) => waiting.push(go));
    await fn();
    if (waiting.length) waiting.shift()(); else busy--;
  }

  /** A look at the copy, or one more after the one under way, whose reading may be old by now. */
  function work(dir, s) {
    if (s.work) { s.again = true; return s.work; }
    s.work = place(async () => {
      do { s.again = false; await lookAt(dir, s); } while (s.again);
    }).then(() => { s.work = null; });
    return s.work;
  }

  /** Read again, a copy looked at before and not being pulled. */
  function recount(dir) {
    const s = states.get(dir);
    return s && !s.pulling ? work(dir, s) : Promise.resolve();
  }

  // ---- the pull ----

  /**
   * `get`, which has git get something from GitHub, given git's sign-in as the account the copy is listed under, over HTTPS
   * whatever address origin has, and what stops it with the part. The token is read anew, as one kept from before may have
   * run out. git goes by its own settings when there is none to be had, or origin is not on GitHub. Returns { ok } or
   * { ok: false, error }, as `get` does.
   */
  async function signedIn(dir, login, get) {
    const url = await addressOf(dir), repo = parseOrigin(url);
    let token = '';
    if (repo) { accounts.forget(login); try { token = await accounts.token(login); } catch { /* git's own, then */ } }
    if (disposed) return { ok: false, error: 'stopped' };
    const stop = new AbortController();
    fetches.add(stop);
    const r = await get({ as: token ? signIn(token, { repo, url }) : null, signal: stop.signal });
    fetches.delete(stop);
    return !r.ok && token && PASSWORD.test(r.error) ? { ok: false, error: `GitHub refused the sign-in of ${login}.` } : r;
  }
  const fetchAs = (dir, login, branch) => signedIn(dir, login, (o) => fetchOrigin(run, dir, { ...o, branch }));

  /**
   * GitHub's newest fetched, then the branch moved forward to it, and nothing else ever: no merge commit, no stash, no
   * file of the user's overwritten, an ignored one included (git's own default would). null, or why not.
   */
  async function forward(dir, s, was) {
    const f = await fetchAs(dir, s.login, was.of);
    if (!f.ok) return Words.fetchFailed(f.error);
    s.looked = -Infinity;   // GitHub is asked once more after: is this its newest?
    // null when it was switched in a terminal meanwhile, to a branch the click was not about; or pulled there
    const toMove = (h) => (disposed || h.branch !== was.branch || !h.behind ? null : h);
    const move = (h) => `${h.head}..${h.refSha}`;
    let here = toMove(await read(dir)), ready = '', before = null;
    while (here) {
      if (here.own) {
        const mine = await sh(dir, ['-c', 'log.showSignature=false', 'log', `--max-count=${Words.COMMITS}`, '--format=%h %s', `${here.refSha}..${here.head}`]);
        return Words.ownCommits(here.branch, here.own, mine.stdout.split('\n').filter(Boolean));
      }
      // what the move needs is got for one commit, and that can take minutes. So the last look is after it, right before the
      // merge; and when the copy, or GitHub's branch as it is here, has moved on by then, what that needs is got as well
      if (ready !== move(here)) {
        ready = move(here);
        const got = await signedIn(dir, s.login, (o) => getFiles(run, dir, here, o));
        if (!got.ok) return Words.filesFailed(got.error);
        before = await asTheyAre(dir, here);
        here = toMove(await read(dir));
        continue;
      }
      const m = await git(run, dir, ['merge', '--ff-only', '--no-stat', '--no-overwrite-ignore', here.refSha], { env: mergeEnv(here.branch), atExit: true });
      if (m.code === 0) { tellAll(pulled, dir); return null; }
      // it isn't the merge that failed when the branch has moved since that look, by a commit made or another git's pull
      const h = await read(dir);
      if (!h.head || h.head === here.head) return Words.mergeRefused(m, await written(dir, here, before));
      here = toMove(h);
    }
    return null;
  }

  /**
   * Each file the merge would write, by its path, as it is now: whether git holds it as `head` has it, and what is on disk.
   * null when git can't say.
   */
  async function asTheyAre(dir, { head, refSha }) {
    const paths = async (...args) => { const r = await sh(dir, args); return r.code === 0 ? r.stdout.split('\0').filter(Boolean) : null; };
    const its = await paths('diff-tree', '-r', '-z', '--no-renames', '--name-only', head, refSha);
    const other = await paths('diff-index', '--cached', '-z', '--no-renames', '--name-only', head);
    if (!its || !other) return null;
    const changed = new Set(other);
    return new Map(its.map((p) => [p, `${changed.has(p)} ${onDisk(path.join(dir, p))}`]));
  }

  /**
   * The files a merge that failed had written by then, as git writes them before it moves the branch: those that are not as
   * they were `before` it (asTheyAre()). What the user had changed is none of them, as they would be told to undo it. null
   * when git can't say.
   */
  async function written(dir, here, before) {
    const now = await asTheyAre(dir, here);
    return before && now && [...now.keys()].filter((p) => now.get(p) !== before.get(p));
  }

  async function pull(dir, { login, at }) {
    const s = states.get(dir);
    if (!view(s) || s.pulling) return;
    Object.assign(s, { login: login || s.login, round: s.round + 1, pulling: true, why: null, at });
    tell(dir, s);
    let why;
    try { why = await forward(dir, s, s.here); } catch (e) {   // a bug of ours: said, so that no row spins for ever
      log(`behind GitHub: could not pull ${dir}: ${traceOf(e)}`);
      why = { text: `Not pulled: ${e.message}`, items: [], more: 0, last: '' };
    }
    Object.assign(s, { pulling: false, why });
    await lookAt(dir, s);
  }

  // ---- what is said ----

  const view = (s) => (s && s.count !== 0
    ? { branch: s.here.branch, text: Words.behindText(s.here, s.count), pulling: s.pulling, why: s.why, at: s.at } : null);

  function tellAll(listeners, dir) {
    for (const fn of [...listeners]) {
      try { fn(dir); } catch (e) { log(`behind GitHub: a listener failed on ${dir}: ${traceOf(e)}`); }
    }
  }

  function tell(dir, s) {
    if (s.count === 0) Object.assign(s, { why: null, at: null });   // nothing left to get, so nothing to say of it
    const said = JSON.stringify(view(s));
    if (said === s.said) return;
    s.said = said;
    tellAll(changed, dir);
  }

  const listen = (listeners) => (fn) => { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; };

  return {
    last: (dir) => view(states.get(dir)),
    look(dir, login) {
      const s = stateOf(dir);
      s.login = login || s.login;
      return !s.pulling && (due(s) || view(s)) ? work(dir, s) : Promise.resolve();
    },
    recount,
    pull,
    async fetch(dir, login) {
      const r = await fetchAs(dir, login);
      recount(dir);   // not waited for, as it may have to wait for the looks at other copies
      return r;
    },
    close(dir) {
      const s = states.get(dir);
      if (s && s.why) { Object.assign(s, { why: null, at: null }); tell(dir, s); }
    },
    refresh() { quiet.clear(); for (const s of states.values()) s.looked = -Infinity; },
    onChange: listen(changed), onPulled: listen(pulled),
    dispose() {
      disposed = true;
      for (const stop of fetches) stop.abort();
    },
  };
}

module.exports = { createBehind, LOOK_MS, AGAIN_MS, AT_ONCE };
