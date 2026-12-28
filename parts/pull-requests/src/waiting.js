'use strict';
// What the Repos side bar's Needs you and Review requests show (design 530, "Review requests"): the PRs that ask for his
// review, read here account by account, and his own that need a move of his, from the PRs panel's rows. The Repos part
// asks for it through kestrel.waiting, and is told by gannet.waitingChanged when it is no longer what it last was.
const { offNames, offSaid } = require('./switches');
const EVERY_MS = 30000;   // the requests are read at most this often; a round comes every 60 s, and every 10 s while fast
const KEPT_MS = 24 * 3600000;   // a clear whose PR is in no list is kept this long
const STOPS = new Set(['throttle', 'offline', 'rate']);   // GitHub's or the network's: the poller waits these out

/** What Clear covers: the PR as its row showed it. Anything new on it gives it another mark, and the row is back. */
const markOf = (updatedAt, state) => `${state}|${updatedAt}`;

/**
 * @param o.client     reviewRequests(token)
 * @param o.tokenFor   (login) → its token
 * @param o.logins     () → the accounts whose PRs show now
 * @param o.rows       () → the PRs panel's rows, each with `hidden`
 * @param o.note       () → why GitHub isn't read now (a throttle, no network), or null
 * @param o.off        () → the rules of Needs you switched off (switches.js), asked at each view: they filter it alone
 * @param o.cleared    { get, set }: [{ url, mark, gone? }], kept for every window; `gone`: since when no list has it
 * @param o.onChange   told when what view() gives is no longer what it was
 */
function createWaiting({ client, tokenFor, logins, rows, note = () => null, off, cleared, now, onChange = () => {} }) {
  const read = new Map();     // login -> { named, all, more }, its last good reading
  const failed = new Map();   // login -> why its last reading failed
  let last = -Infinity, told = null;

  const requestRow = (r, account) => ({
    url: r.url, repo: r.repo, number: r.number, title: r.title, author: r.author, account, isDraft: r.isDraft, opened: r.createdAt, at: r.updatedAt,
  });
  /** Each PR once, though two accounts are asked: the first account's. */
  function once(list, seen = new Set()) {
    return list.filter((r) => !seen.has(r.url) && seen.add(r.url));
  }
  const newestFirst = (list) => list.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0) || (a.url < b.url ? -1 : 1));

  /**
   * Everything that waits on him, the cleared too: his own PRs first, so one that also asks his other account shows its
   * state. `without`: the rules that let nothing in now; with his own PRs' among them, that one waits as a request.
   */
  function waitingRows(accounts, without = new Set()) {
    const own = without.has('yours') ? [] : rows().filter((r) => r.state.actionable && !r.hidden && accounts.includes(r.pr.account)).map(({ pr, state }) => ({
      url: pr.url, repo: pr.repo, number: pr.number, title: pr.title, author: null, account: pr.account, isDraft: false, opened: pr.createdAt, at: pr.updatedAt,
      why: state.rule === 9 ? 'ready to merge' : state.text, dot: state.dot, mark: markOf(pr.updatedAt, state.key),
    }));
    const asked = without.has('reviews') ? [] : accounts.flatMap((login) => (read.has(login) ? read.get(login).named.map((r) => ({
      ...requestRow(r, login), why: 'asks your review', dot: 'ask', mark: markOf(r.updatedAt, 'review'),
    })) : []));
    return once([...own, ...asked]);
  }

  /**
   * { signedIn, checked, needsYou, off, requests: { you, teams, bots, more }, notes }, the newest first in each list.
   * `off`: what is said of the rules switched off, null with none.
   */
  function view() {
    const accounts = logins();
    const known = accounts.filter((l) => read.has(l));
    const marks = new Map(cleared.get().map((c) => [c.url, c.mark]));
    // cleared as its row would be with every rule on, a PR stays out when one is switched off
    const withAllOn = new Map(waitingRows(accounts).map((r) => [r.url, r.mark]));
    const isCleared = (r) => [r.mark, withAllOn.get(r.url)].includes(marks.get(r.url));
    const seen = new Set();
    const you = once(known.flatMap((l) => read.get(l).named.map((r) => requestRow(r, l))), seen);
    const others = known.flatMap((l) => read.get(l).all.map((r) => ({ ...requestRow(r, l), bot: r.bot })));
    const teams = once(others, seen);
    const plain = ({ bot, ...r }) => r;
    const why = note();
    return {
      signedIn: accounts.length > 0,
      checked: known.length > 0,
      needsYou: newestFirst(waitingRows(accounts, off()).filter((r) => !isCleared(r))),
      off: offSaid(offNames(off())),
      requests: {
        you: newestFirst(you), teams: newestFirst(teams.filter((r) => !r.bot).map(plain)), bots: newestFirst(teams.filter((r) => r.bot).map(plain)),
        more: known.reduce((n, l) => n + read.get(l).more, 0),
      },
      notes: [...(why ? [why] : []), ...accounts.filter((l) => failed.has(l)).map((l) => `${l}: ${failed.get(l)}`)],
    };
  }

  /**
   * A clear is over once his own PR needs no move of his (its checks run again, say): the same reason later is news. One
   * whose PR is in no list is kept a day, as a hidden PR is (tracker.js): GitHub's search leaves an open one out at times.
   */
  function prune(readNow) {
    const accounts = logins(), list = cleared.get();
    const waits = new Set(waitingRows(accounts).map((r) => r.url));
    const settled = new Set(rows().filter((r) => !r.state.actionable).map((r) => r.pr.url));
    const all = accounts.length > 0 && accounts.every((l) => readNow.has(l));
    const next = [];
    for (const { url, mark, gone } of list) {
      if (waits.has(url)) next.push({ url, mark });
      else if (settled.has(url)) continue;
      else if (!all) next.push(gone === undefined ? { url, mark } : { url, mark, gone });   // not every account is known
      else if (gone === undefined || now() - gone < KEPT_MS) next.push({ url, mark, gone: gone === undefined ? now() : gone });
    }
    if (JSON.stringify(next) !== JSON.stringify(list)) cleared.set(next);
  }

  function changed() {
    const json = JSON.stringify(view());
    if (json === told) return;
    told = json;
    onChange();
  }

  /** After a good round of the PRs panel: the requests read again, when it is time. Throws what the poller waits out. */
  async function run() {
    if (now() - last < EVERY_MS) { changed(); return; }
    last = now();
    const readNow = new Set();
    try {
      for (const login of logins()) {
        try {
          read.set(login, await client.reviewRequests(await tokenFor(login)));
          failed.delete(login);
          readNow.add(login);
        } catch (e) {
          if (e && STOPS.has(e.kind)) throw e;
          failed.set(login, (e && e.message) || 'could not be read');   // the last reading stays
        }
      }
      prune(readNow);
    } finally { changed(); }
  }

  /** Clears a row of Needs you as it was drawn, also when its rule was switched off since; one that has changed stays. */
  function clear(url, mark) {
    if (typeof url !== 'string' || typeof mark !== 'string') return false;
    const accounts = logins();
    if (![...waitingRows(accounts), ...waitingRows(accounts, off())].some((r) => r.url === url && r.mark === mark)) return false;
    cleared.set([...cleared.get().filter((c) => c.url !== url), { url, mark }]);
    changed();
    return true;
  }

  return { run, view, clear, changed, /** The next round reads them, however recent the last reading. */ again() { last = -Infinity; } };
}

module.exports = { createWaiting, EVERY_MS, KEPT_MS };
