'use strict';
// Asking for a review from the panel (design 530, "Asking for a review"): whom to offer for a PR, the search, the ask, and
// taking one back. A person or a team is { kind: 'user' | 'team', id, name }, `id` a login or a team's slug.
const OFFERED = 10;          // the page shows five: it leaves out those who are asked already
const BEFORE_MS = 600000;    // whom he asked before in a repo is read again after this long
const TEAMS = 4;             // teams in one search's answer

/** What tells one from another: GitHub takes logins and slugs in any case. */
const keyOf = (r) => `${r.kind}:${r.id.toLowerCase()}`;
/** The name to show: the one given on GitHub, else the login. */
const labelOf = (r) => r.name || r.id;

/**
 * What the page draws of each: { key, label, title }. A team's label says that it is one, but not on a PR's row (`onRow`),
 * where it is short. Of two with the same name each has its login or slug too.
 */
function described(list, onRow = false) {
  const names = list.map(labelOf);
  return list.map((r, i) => {
    const isTeam = r.kind === 'team';
    const note = isTeam && !onRow ? 'team' : names.indexOf(names[i]) !== names.lastIndexOf(names[i]) ? r.id : null;
    return {
      key: keyOf(r), label: note ? `${names[i]} (${note})` : names[i],
      title: isTeam ? `The team ${r.id}${onRow ? '' : ': everyone in it may be told'}` : r.id,
    };
  });
}

/**
 * @param o.client       askedBefore, findPeople, findTeams, requestReview, takeBackRequest (github.js)
 * @param o.tokenFor     (login) → its token
 * @param o.tracker      the panel's rows: a PR's account, whether he may ask there, and who is asked
 * @param o.sync         setAsked(url, asked): GitHub's answer, which a round that read the PR before it may not undo
 * @param o.pollNow      reads GitHub again, when an ask had no answer
 * @param o.onBusyChange told when what busyText gives has changed
 * @param o.onAsked      (pr) told once GitHub has answered an ask, or the taking back of one, and the row says so
 */
function createReviewers({ client, tokenFor, tracker, sync, pollNow, onBusyChange = () => {}, onAsked = () => {}, now = Date.now }) {
  const before = new Map();    // account and repo -> { at, list }: whom he asked before there, a promise that never fails
  const met = new Map();       // account and repo -> Map(key -> reviewer): whom the page was given there; only these it may ask
  const turns = new Map();     // url -> the last of the asks on that PR, each waiting for the one before
  const waiting = new Set();   // the asks in those lines, so that a second click on the same name is none
  const doing = new Map();     // url -> what its row says while an ask runs

  /** The PR, when it is in the panel and he may ask for a review of it. */
  function askable(url) {
    const row = tracker.rows().find((r) => r.pr.url === url);
    return row && row.pr.canAsk ? row.pr : null;
  }
  const placeOf = (pr) => `${pr.account} ${pr.repo}`;
  const metAt = (pr) => { const k = placeOf(pr); if (!met.has(k)) met.set(k, new Map()); return met.get(k); };

  /** Those of `list` who can review this PR, so without its author: given to the page, which may ask them from now on. */
  function give(pr, list) {
    const author = keyOf({ kind: 'user', id: pr.author || '' });
    const given = list.filter((r) => keyOf(r) !== author);
    for (const r of given) metAt(pr).set(keyOf(r), r);
    return given;
  }

  /** Whom he asked before in the PR's repo, the latest first; nobody when it can't be read, and then it is read again. */
  function askedBefore(pr) {
    const place = placeOf(pr), had = before.get(place);
    if (had && now() - had.at < BEFORE_MS) return had.list;
    const entry = { at: now() };
    entry.list = tokenFor(pr.account).then((token) => client.askedBefore(token, { repo: pr.repo }))
      .catch(() => { before.delete(place); return []; });
    before.set(place, entry);
    return entry.list;
  }

  /** Whom he just asked comes first in what is offered there from now on. */
  function offerFirst(pr, who) {
    const entry = before.get(placeOf(pr));
    if (entry) entry.list = entry.list.then((list) => [who, ...list.filter((r) => keyOf(r) !== keyOf(who))]);
  }

  async function offers(url) {
    const pr = askable(url);
    return pr ? give(pr, await askedBefore(pr)).slice(0, OFFERED) : [];
  }

  /** People, then teams, by a part of a name or a login: { list, more, error }, `more` how many match and aren't in it. */
  async function find(url, typed) {
    const pr = askable(url), text = String(typed || '').trim();
    if (!pr || !text) return { list: [], more: 0, error: null };
    const [owner, name] = pr.repo.split('/');
    try {
      const token = await tokenFor(pr.account);
      // two requests: a token may lack the right to read an organization's teams, and the people stand without them
      const [found, teams] = await Promise.all([
        client.findPeople(token, { owner, name, text }), client.findTeams(token, { owner, name, text }).catch(() => []),
      ]);
      const more = Math.max(0, found.total - found.people.length) + Math.max(0, teams.length - TEAMS);
      return { list: give(pr, [...found.people, ...teams.slice(0, TEAMS)]), more, error: null };
    } catch (e) { return { list: [], more: 0, error: `Could not search: ${(e && e.message) || e}` }; }
  }

  /** GitHub's answer has nobody's name, only the login: the names are those on the row, and that of the one just asked. */
  function withNames(pr, who, answer) {
    const known = new Map([...pr.asked, who].map((r) => [keyOf(r), r]));
    return answer.map((r) => known.get(keyOf(r)) || r);
  }

  /** One ask, or taking one back. Never sent twice: with no answer from GitHub, the next round shows how it is. */
  async function change(url, key, back) {
    const pr = askable(url);
    const asked = pr && pr.asked.find((r) => keyOf(r) === key);
    const who = back ? asked : pr && !asked && metAt(pr).get(key);
    if (!who) return 'nothing';   // clicked on what was so a moment ago
    doing.set(url, back ? 'taking back the request…' : `asking ${labelOf(who)}…`);
    tracker.setError(url, null);
    onBusyChange();
    try {
      const spec = { repo: pr.repo, number: pr.number, reviewer: who };
      const sent = tokenFor(pr.account).then((token) => (back ? client.takeBackRequest(token, spec) : client.requestReview(token, spec)));
      // no longer "asking …" when the answer, or why there is none, is drawn: it comes in its place
      const answer = withNames(pr, who, await sent.finally(() => { doing.delete(url); }));
      sync.setAsked(url, answer);
      tracker.setAsked(url, answer);
      onAsked(pr);
      if (!back) offerFirst(pr, who);
      return 'done';
    } catch (e) {
      const why = (e && e.message) || String(e);
      if (e && e.kind === 'refused') { tracker.setError(url, why); return 'refused'; }
      tracker.setError(url, `${back ? 'Taking back the request to' : 'Asking'} ${labelOf(who)} not confirmed: ${why}`);
      sync.setAsked(url, null);
      pollNow();
      return 'unconfirmed';
    } finally { onBusyChange(); }
  }

  /** After the asks before it on the same PR: each answer says who is asked by then, so they may not cross. */
  function inTurn(url, key, back) {
    const id = JSON.stringify([url, key, back]);
    if (waiting.has(id)) return Promise.resolve('nothing');
    waiting.add(id);
    const turn = Promise.resolve(turns.get(url)).then(() => change(url, key, back)).finally(() => {
      waiting.delete(id);
      if (turns.get(url) === turn) turns.delete(url);
    });
    turns.set(url, turn);
    return turn;
  }

  return {
    offers, find,
    /** Asks the one with this key, from what offers or find gave. Resolves: 'done', 'refused', 'unconfirmed' or 'nothing'. */
    ask: (url, key) => inTurn(url, key, false),
    /** Takes back the request to the one with this key, from the PR's row. Resolves as `ask` does. */
    takeBack: (url, key) => inTurn(url, key, true),
    /** What a PR's row says while an ask runs, or null. */
    busyText: (url) => doing.get(url) || null,
  };
}

module.exports = { createReviewers, described, keyOf, labelOf };
