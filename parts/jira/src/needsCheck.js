'use strict';
// "Needs you" (design note 621): its own polls of Jira and Confluence, the shared folder of records (needsStore.js),
// the rules that make rows of them (needsYou.js), and this window's view (the sidebar's section and the badge). Rows
// show only for the account this window shows, and only while the folder is that account's; only then does it write.
const { LOOK_BACK_MS, ASSIGN_COMMENT_MS, ticketFacts, pageFacts, rowsOf, countsOf, badgeOf, clearPartial, isPerson } = require('./needsYou');
const { mentionsOf } = require('./adf');

const OVERLAP_MS = 60 * 1000;   // each poll reads a minute back past the last good one
const CONF_MAX = 200;           // his pages, and others' new comments, read per poll
const CONF_PAGE = 50;
const STOPPED = Symbol('stopped');   // alive() went false, or the folder isn't his: the poll ends quietly

const WATCHED_MS = 20 * 60 * 1000;   // the watched count reads this far back
const WATCHED_JQL = 'watcher = currentUser() AND (assignee != currentUser() OR assignee is EMPTY) AND updated >= "-20m"';

const iso = (ms) => new Date(ms).toISOString();
const ms = (s) => Date.parse(s);
const isStop = (e) => e === STOPPED
  || (!!e && (e.status === 429 || e.status === 503 || e.name === 'Offline' || e.name === 'SignInNeeded'));
const isLost = (e) => !!e && (e.status === 403 || e.status === 404);
// a record is made only when something counts; one stored is always kept up to date
const worth = (stored, p) => !!stored || !!p.mention || !!p.assigned || !!p.closed
  || (!!p.comment && (!!p.own || !!p.mineAt || !!p.reported));
const safeId = (id) => (/^[A-Za-z0-9]+$/.test(String(id)) ? String(id) : null);

/**
 * @param o.store        the shared folder (needsStore.js)
 * @param o.now          the clock, in ms
 * @param o.log          told what a write to the folder, or any other step of Needs you, threw
 * @param o.onView       told { rows, count, checked, badge } at each render
 * @param o.hideSecrets (text) → the text with its secrets hidden: every title and text a record keeps goes through it
 * @param o.confluenceOn () → whether Confluence is on, asked at each render and each poll
 * @param o.counts       a counts object (counts.js) the render adds what it drew and what left to, or null: none
 *                       counted
 */
function createNeedsCheck({ store, now, log, onView, confluenceOn, hideSecrets = (t) => t, counts = null }) {
  let shown = null;            // the account whose rows show; null while none do
  let pollOver = false;        // this window's first poll that wasn't stopped has ended
  let descriptionOff = false;  // the site refused `description ~ currentUser()`: skipped for the session
  let lastDrawn = null;        // the rows drawn at the last render (null: none shown), for the counts of rows that left
  let myPages = null;          // { meId, map: pageId → { title, url } }, from the first poll and each sweep

  // Needs you never breaks the tree, the tabs or the part's start: what it throws is logged, and the caller goes on
  function safely(fn) {
    try { return fn(); } catch (e) { log(e); return undefined; }
  }
  const write = safely;
  const ours = () => shown !== null && store.accountId() === shown;
  function own(meId) { store.account(meId); store.start(now() - LOOK_BACK_MS); }

  function render() {
    safely(() => {
      const records = store.records();
      const shows = ours();
      const rows = shows ? rowsOf(records, { confluenceOn: !!confluenceOn() }) : [];
      onView({ rows, count: rows.length, checked: pollOver || records.length > 0, badge: badgeOf(rows) });
      const before = lastDrawn;
      lastDrawn = shows ? rows : null;
      if (counts && shows) {
        const byKey = new Map(records.map((r) => [r.key, r]));
        for (const [name, key] of countsOf(before, rows, byKey)) counts.add(name, key);
      }
    });
  }
  function show(meId) { shown = meId; render(); }
  function hide() { shown = null; pollOver = false; render(); }

  /** Whether the folder is `meId`'s: one that names no account is claimed (emptied first); another's is left alone. */
  function claim(meId) {
    const id = store.accountId();
    if (id !== null) return id === meId;
    write(() => own(meId));
    return true;
  }

  /** A sign-in made in this window: the folder is `meId`'s from now (another account's records go), and his rows show. */
  function signedIn(meId) {
    write(() => own(meId));
    show(meId);
  }

  // One poll's or sweep's reads: each await and each write first checks that the sign-in and the folder are still his.
  // A read that fails once they aren't ends the poll as an answer does: not logged, and nothing more asked.
  function session({ api, conf, meId, alive }) {
    const live = () => alive() && store.accountId() === meId;
    const s = { api, conf, meId };
    s.wait = async (p) => {
      try { const v = await p; if (live()) return v; } catch (e) { if (live()) throw e; }
      throw STOPPED;
    };
    s.put = (partial) => { if (!live()) throw STOPPED; write(() => store.put(partial)); };
    s.live = live;
    // whether every search and read finished: only then may polled move, else the next poll reads this span again
    s.whole = true;
    s.broke = (e) => { s.whole = false; log(e); };
    // a ticket or page stands alone: a 403 or 404 takes its row out; a throttle, offline or lost sign-in stops all
    s.failed = (e, key) => {
      if (isStop(e)) throw e;
      if (isLost(e)) { if (store.get(key)) s.put({ key, lostAt: iso(now()) }); } else s.broke(e);
    };
    return s;
  }
  // each side's span: from its last whole read, less a minute's overlap; never older than 7 days, nor the look-back's start
  function spans() {
    const start = store.start(now() - LOOK_BACK_MS);
    const { at, confAt } = store.polled();
    const one = (since) => {
      const from = Math.max((since ?? start) - OVERLAP_MS, now() - LOOK_BACK_MS, start);
      return { from, mins: Math.ceil((now() - from) / 60000) + 1 };
    };
    return { jira: one(at), conf: one(confAt) };
  }

  /** One ticket's read. It covers every stored mention or comment it may drop; one it no longer yields is dropped. */
  async function judgeTicket(s, key, from) {
    const rkey = 'jira:' + key;
    const stored = store.get(rkey);   // before the read: a fact another window stores later isn't this read's to drop
    const begun = now();
    // back to the stored assignment too, so a reassignment away after it is in the history read, and to the stored
    // close, so it is read again with what its closer has said since
    const kept = stored ? [stored.mention, stored.comment, stored.assigned, stored.closed].map((f) => f && ms(f.time)).filter(Number.isFinite) : [];
    const sinceMs = Math.min(from, ...kept);
    const since = iso(sinceMs);
    try {
      const issue = await s.wait(s.api.issueForNeeds(key));
      // from a little before the history: what was said just before a close or an assignment is that row's text
      const comments = await s.wait(s.api.commentsSince(key, iso(sinceMs - ASSIGN_COMMENT_MS)));
      const changelog = await s.wait(s.api.changelog(key, since));
      const p = ticketFacts({ issue, comments, changelog, meId: s.meId, since, dropped: stored && stored.dropped, hide: hideSecrets });
      // kind-qualified: a mention edited out of a comment still there drops the mention; a deleted comment drops both
      const dropped = new Set();
      const had = new Set((stored && stored.dropped) || []);
      for (const k of ['mention', 'comment']) {
        const f = stored && stored[k];
        if (!f || had.has(k + ':' + f.id)) continue;
        const got = p[k];
        // a newer fact of the kind replaces it anyway; one read before it existed can't say it's gone
        if (ms(f.time) > begun || (got && (got.id === f.id || ms(got.time) > ms(f.time)))) continue;
        dropped.add(k + ':' + f.id);
        if (f.where === 'comment' && !comments.some((c) => c && c.id === f.id)) {
          dropped.add('mention:' + f.id).add('comment:' + f.id);
        }
      }
      if (dropped.size) p.dropped = [...dropped];
      if (worth(stored, p)) s.put(p);
    } catch (e) { s.failed(e, rkey); }
  }

  // up to `max` hits; `cut` on the list says the search had more than were read
  async function cql(s, q, max) {
    const out = [];
    out.cut = false;
    for (let start = 0; out.length < max;) {
      const r = await s.wait(s.conf.search(q, { limit: Math.min(CONF_PAGE, max - out.length), start }));
      const items = (r && r.items) || [];
      out.push(...items);
      start += items.length;
      if (!items.length || start >= r.total) break;
      if (out.length >= max) out.cut = true;
    }
    return out;
  }
  async function loadMyPages(s) {
    const pages = await cql(s, 'creator = currentUser() and type = page order by lastmodified desc', CONF_MAX);
    const map = new Map(pages.filter((p) => p.id).map((p) => [String(p.id), { title: p.title, url: p.webUrl }]));
    myPages = { meId: s.meId, map };
  }
  const mineOf = (s, pageId) => (myPages && myPages.meId === s.meId ? myPages.map.get(pageId) : null);

  /** One page's read: its comments, the people in them, and the hits that brought it in. */
  async function judgePage(s, pageId, hits, bodyRead) {
    const key = 'conf:' + pageId;
    const stored = store.get(key);
    try {
      const comments = await s.wait(s.conf.pageComments(pageId));
      const ids = comments.map((c) => c.authorId).concat(hits.map((h) => h.by && h.by.accountId)).filter(Boolean);
      const users = ids.length ? await s.wait(s.conf.users([...new Set(ids)])) : new Map();
      const hit = hits.find((h) => h.type !== 'comment');
      const mine = mineOf(s, pageId);
      let title = (hit && hit.title) || (mine && mine.title) || (stored && stored.title) || null;
      if (!title && typeof s.conf.titles === 'function') {
        title = (await s.wait(s.conf.titles([pageId]))).get(pageId) || null;
      }
      const since = iso(store.since() ?? now() - LOOK_BACK_MS);
      const byComment = hits.find((h) => h.type === 'comment' && h.webUrl);
      const url = (hit && hit.webUrl) || (mine && mine.url) || (byComment && byComment.webUrl) || null;
      const p = pageFacts({ pageId, title, url, own: !!mine, hits, bodyRead, comments, users, meId: s.meId, since,
        stored, now: iso(now()), hide: hideSecrets });
      if (worth(stored, p)) s.put(p);
    } catch (e) { s.failed(e, key); }
  }

  async function pollJira(s, from, mins) {
    const updated = (q) => `${q} AND updated >= "-${mins}m"`;
    const searches = [
      updated('comment ~ currentUser()'), updated('description ~ currentUser()'),
      `assignee = currentUser() AND assignee CHANGED AFTER "-${mins}m"`,
      `assignee = currentUser() AND created >= "-${mins}m"`,
      updated('assignee = currentUser()'),
      // tickets he reported, in any project: a comment by someone else, a close (Sean, 2026-12-22); his own are above
      updated('reporter = currentUser() AND (assignee != currentUser() OR assignee is EMPTY)'),
    ];
    const done = new Set();
    for (const q of searches) {
      const description = q.startsWith('description');
      if (description && descriptionOff) continue;
      let hits;
      try { hits = await s.wait(s.api.search(q, { fields: 'summary' })); } catch (e) {
        if (isStop(e)) throw e;
        if (description && e && e.status === 400) {
          descriptionOff = true;
          log(new Error('Needs you: the site refused the description search (400); it is skipped for this session'));
        } else s.broke(e);
        continue;
      }
      for (const h of hits) if (!done.has(h.key)) { done.add(h.key); await judgeTicket(s, h.key, from); }
    }
    // a stored ticket of his that none of these returned waits for the sweep
  }

  async function pollConfluence(s, mins) {
    try {
      if (!myPages || myPages.meId !== s.meId) await loadMyPages(s);
      const mentions = await cql(s, `mention = currentUser() AND lastmodified >= now("-${mins}m")`, CONF_MAX);
      // newest first: when there are more than are read, the ones read are the newest, and the span is read again
      const others = `type = comment AND creator != currentUser() AND created >= now("-${mins}m") order by created desc`;
      const comments = await cql(s, others, CONF_MAX);
      // a comment on a page not in his list may be on one he created since it was loaded: load it again, once
      if (comments.some((h) => h && h.pageId && !mineOf(s, String(h.pageId)))) await loadMyPages(s);
      const pages = new Map();
      const add = (h) => { const id = String(h.pageId); if (!pages.has(id)) pages.set(id, []); pages.get(id).push(h); };
      for (const h of mentions) if (h && h.pageId && (h.type === 'page' || h.type === 'comment')) add(h);
      for (const h of comments) if (h && h.pageId && mineOf(s, String(h.pageId))) add(h);
      for (const [id, hits] of pages) await judgePage(s, id, hits, false);
      return !comments.cut;
    } catch (e) { if (isStop(e)) throw e; s.broke(e); return false; }
  }

  /**
   * One Needs you poll. A throttle, offline or lost sign-in stops it and rethrows; alive() false stops it quietly.
   * `conf` null: Confluence isn't there for this sign-in (off, refused, no access, or still being probed), and Jira is
   * read alone. Each side's "since" moves only when that side was read whole: Jira's at every whole Jira read,
   * Confluence's only at a poll that read Confluence whole, so a span it skipped is read when it is back.
   */
  async function poll(o) {
    if (!o.alive() || !claim(o.meId)) return;
    const s = session(o);
    const startedAt = now();
    try {
      const sp = spans();
      await pollJira(s, sp.jira.from, sp.jira.mins);
      const jiraWhole = s.whole;
      let confWhole = false;
      if (confluenceOn() && s.conf) {
        s.whole = true;
        confWhole = (await pollConfluence(s, sp.conf.mins)) && s.whole;
      }
      if (!s.live()) return;
      const moved = {};
      if (jiraWhole) moved.at = startedAt;
      if (confWhole) moved.confAt = startedAt;
      if (jiraWhole || confWhole) write(() => store.setPolled(moved));
      pollOver = true;
    } catch (e) {
      if (e !== STOPPED) throw e;
    } finally { render(); }
  }

  /** Re-reads every record whose row shows, so an answer made elsewhere takes its row out. */
  async function sweep(o) {
    if (!o.alive() || !claim(o.meId)) return;
    const s = session(o);
    const on = !!confluenceOn() && !!s.conf;   // without Confluence, a page's row is left as it is
    try {
      const { from } = spans().jira;
      if (on) { try { await loadMyPages(s); } catch (e) { if (isStop(e)) throw e; log(e); } }
      for (const r of rowsOf(store.records(), { confluenceOn: on })) {
        if (r.kind === 'jira') { await judgeTicket(s, r.id, from); continue; }
        const stored = store.get(r.key);
        const id = safeId(r.id);
        const body = !!(id && stored && stored.bodySeen);
        let hits = [];
        // whether the body still mentions him: a poll's search finds only pages changed since
        try {
          if (body) hits = await cql(s, `id = ${id} AND mention = currentUser()`, 1);
        } catch (e) { s.failed(e, r.key); continue; }
        await judgePage(s, r.id, hits, body);
      }
    } catch (e) {
      if (e !== STOPPED) throw e;
    } finally { render(); }
  }

  /**
   * Note 610's relaxation, counted and not acted on: tickets he watches but isn't assigned, updated in the last 20
   * minutes; each comment there by a person who isn't him and doesn't mention him counts `jira.watched.comment`, and
   * its ticket `jira.watched.ticket`. Reads only; nothing it throws reaches the caller.
   */
  async function watched(o) {
    if (!counts || !o.alive() || !claim(o.meId)) return;
    const s = session(o);
    try {
      const since = iso(now() - WATCHED_MS);
      const issues = await s.wait(s.api.search(WATCHED_JQL, { fields: 'summary', max: 50 }));
      for (const issue of issues || []) {
        const comments = await s.wait(s.api.commentsSince(issue.key, since));
        let any = false;
        for (const c of comments || []) {
          if (!c || !isPerson(c.author) || c.author.accountId === s.meId || mentionsOf(c.body).includes(s.meId)) continue;
          if (!s.live()) throw STOPPED;
          counts.add('jira.watched.comment', c.id);
          any = true;
        }
        if (any && s.live()) counts.add('jira.watched.ticket', issue.key);
      }
    } catch (e) {
      if (e !== STOPPED) log(e);
    }
  }

  /** What today's polls read of a ticket (the tree, the tabs, his tickets): its comments, without its history. */
  function fromComments(issue, comments, meId) {
    safely(() => {
      if (!ours() || shown !== meId) return;
      const since = store.since();
      if (since === null) return;
      const stored = store.get('jira:' + issue.key);
      const dropped = stored && stored.dropped;
      const p = ticketFacts({ issue, comments, changelog: null, meId, since: iso(since), dropped, hide: hideSecrets });
      if (worth(stored, p)) write(() => store.put(p));
    });
  }

  /** He answered from a tab: the row goes at once, before a poll confirms it. */
  function answered(kind, id, { comment } = {}) {
    safely(() => {
      const key = kind + ':' + id;
      const at = iso(now());
      const partial = comment ? { key, myComment: at, myMove: at } : { key, myMove: at };
      if (store.get(key) && ours()) write(() => store.put(partial));
    });
    render();
  }

  /** Clear covers everything the record knows of: only a newer event brings the row back. */
  function clear(key) {
    safely(() => {
      const stored = store.get(key);
      if (stored && ours()) write(() => store.put(clearPartial(stored)));
    });
    render();
  }

  // another window's writes, and this one's, show within a second; a change never polls (polled.json wakes it too)
  const listening = store.onDidChange(() => render());

  return { show, hide, claim, signedIn, poll, sweep, watched, fromComments, answered, clear, render, dispose: () => listening.dispose() };
}

module.exports = { createNeedsCheck };
