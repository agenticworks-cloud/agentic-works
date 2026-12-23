'use strict';
// What the second picker lists (design 410, "Periods: quarters, sprints or fix versions"): quarters and the project's current
// sprints, its sprints, or its fix versions. Per mode: the choices, the default, the remembered choice, and the JQL clause
// for the members.
const { quarterChoices } = require('./quarters');
const { SignInNeeded } = require('./auth');

const KINDS = ['quarter', 'sprint', 'fixVersion'];
const STORE = { quarter: 'jay.quarter', sprint: 'jay.sprint', fixVersion: 'jay.version' };
const UNAVAILABLE = { sprint: 'Sprints not available with this sign-in', fixVersion: 'Versions not available with this sign-in' };
const LISTS = 'jay.periodLists';   // the last sprint/version list per mode and project, so a restart shows the cached view at once
const LIST_MS = 15 * 60000;        // as often as the tree's full reload
const MORE = 3;                    // future, closed or released choices shown
const LEFT_OPEN_MS = 30 * 86400000;   // an open sprint this long past its end was never closed: not a current one
const REFUSED = new Set([401, 403, 404]);
const ID_RE = /^\d+$/;

const kindOf = (v) => (KINDS.includes(v) ? v : 'quarter');
const time = (s) => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : null; };
// by a time, ascending or descending; missing times last
const byTime = (f, dir) => (a, b) => {
  const x = time(f(a)), y = time(f(b));
  if (x === y) return 0; if (x === null) return 1; if (y === null) return -1;
  return dir * (x - y);
};

/** The sprints with an id, each once, in Jira's order. */
function eachOnce(sprints) {
  const seen = new Set(); const list = [];
  for (const s of sprints || []) {
    const id = s && String(s.id);
    if (s && ID_RE.test(id) && !seen.has(id)) { seen.add(id); list.push(s); }
  }
  return list;
}

/** Quarter mode's own: the current sprints by name, each with its board, which says which sprint follows it. */
function currentSprints(sprints, at) {
  const leftOpen = (s) => { const end = time(s.endDate); return end !== null && at - end > LEFT_OPEN_MS; };
  return eachOnce(sprints).filter((s) => s.state === 'active' && !leftOpen(s))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }))
    .map((s) => ({ id: String(s.id), label: s.name, board: s.boardId || null }));
}

/** Active sprints (deduped by id, in Jira's order), then up to 3 future by start, then up to 3 closed by end (latest first). */
function sprintChoices(sprints) {
  const list = eachOnce(sprints);
  const of = (state) => list.filter((s) => s.state === state);
  const pick = (s, label) => ({ id: String(s.id), label, state: s.state });
  return [
    ...of('active').map((s) => pick(s, s.name)),
    ...of('future').sort(byTime((s) => s.startDate, 1)).slice(0, MORE).map((s) => pick(s, `${s.name} (future)`)),
    ...of('closed').sort(byTime((s) => s.endDate, -1)).slice(0, MORE).map((s) => pick(s, `${s.name} (closed)`)),
    { id: 'any', label: 'Any sprint' },
  ];
}

/** Unreleased, unarchived versions in Jira's (release) order, then up to 3 released ones, latest first. */
function versionChoices(versions) {
  const list = (versions || []).filter((v) => v && ID_RE.test(String(v.id)) && !v.archived);
  return [
    ...list.filter((v) => !v.released).map((v) => ({ id: String(v.id), label: v.name, state: 'unreleased' })),
    ...list.filter((v) => v.released).sort(byTime((v) => v.releaseDate, -1)).slice(0, MORE)
      .map((v) => ({ id: String(v.id), label: `${v.name} (released)`, state: 'released' })),
    { id: 'any', label: 'Any version' },
  ];
}

/** The default: the first active sprint or unreleased version, else any. */
function defaultOf(kind, choices) {
  const first = choices.find((c) => c.state === (kind === 'sprint' ? 'active' : 'unreleased'));
  return first ? first.id : 'any';
}

/** The JQL clause that makes a ticket a member of a sprint or version period. */
function periodJql({ kind, id }) {
  if (id !== 'any' && !ID_RE.test(String(id))) throw new Error(`bad ${kind} id`);
  if (kind === 'sprint') return id === 'any' ? 'sprint in openSprints()' : `sprint = ${id}`;
  if (kind === 'fixVersion') return id === 'any' ? 'fixVersion in unreleasedVersions()' : `fixVersion = ${id}`;
  throw new Error(`not a member period: ${kind}`);
}

/**
 * The host's period selection. select(project) is synchronous, from what ensure(project) and listSprints(project) last fetched.
 * @param api boards, sprints, ticketSprints, versions; @param store globalState; @param cfg (key, default) for jay.* settings
 */
function createPeriods({ api, store, cfg, now = Date.now }) {
  const lists = Object.assign({}, store.get(LISTS) || {});   // `${kind}|${project}` -> { at, choices, refused }
  let gen = 0;   // moves on at another sign-in and at clear(): a fetch still in flight then keeps nothing
  const setting = () => kindOf(cfg('period', 'quarter'));
  const keyOf = (kind, project) => `${kind}|${project}`;
  const shown = (choices) => choices.map(({ id, label }) => ({ id, label }));

  const currentOf = (project) => (lists[keyOf('quarter', project)] || { choices: [] }).choices;
  // A sprint picked in quarter mode is stored as { sprint, board }: once it has ended, the pick is its board's next one.
  const sprintPick = () => { const v = store.get(STORE.quarter); return v && v.sprint ? v : null; };
  function pickedOf(sprints) {
    const v = sprintPick();
    return (v && (sprints.find((c) => c.id === v.sprint) || (v.board && sprints.find((c) => c.board === v.board)))) || null;
  }

  // the quarters, then these sprints; with none of them picked, the stored quarter or the current one
  function quarterPick(setting0, note, sprints = []) {
    const quarters = quarterChoices(new Date(now()), cfg('quarter.fiscalYearStart', 1));
    const stored = store.get(STORE.quarter) || 'current';
    const sprint = pickedOf(sprints);
    const period = sprint ? { kind: 'sprint', id: sprint.id }
      : stored === 'any' ? 'any' : quarters.find((c) => c.id === stored && c.id !== 'any') || quarters[1];
    return { kind: 'quarter', setting: setting0, choices: [...shown(quarters), ...shown(sprints).map((c) => ({ ...c, sprint: true }))],
      id: period === 'any' ? 'any' : period.id, period, defaultId: quarters[1].id, note };
  }

  /**
   * kind is the picker's mode (quarter when the setting's list was refused); period is the loader's input (a quarter,
   * 'any', or { kind, id }), null until the list has loaded; note is the picker note.
   */
  function select(project) {
    const kind = setting();
    if (kind === 'quarter') return quarterPick(kind, null, currentOf(project));
    const entry = project ? lists[keyOf(kind, project)] : null;
    if (entry && entry.refused) return quarterPick(kind, UNAVAILABLE[kind]);
    if (!entry) return { kind, setting: kind, choices: [], id: null, period: null, defaultId: null, note: null };
    const def = defaultOf(kind, entry.choices);
    const stored = store.get(STORE[kind]) || 'current';
    const id = stored !== 'current' && entry.choices.some((c) => c.id === stored) ? stored : def;
    return { kind, setting: kind, choices: shown(entry.choices), id, period: { kind, id }, defaultId: def, note: null };
  }

  // A kanban board (400) or a board this sign-in may not read (401/403/404) is skipped; when every board with sprints
  // refused, the whole list counts as refused.
  async function boardSprints(project) {
    const out = []; let ok = 0, refused = null;
    for (const b of await api.boards(project)) {
      try { out.push(...await api.sprints(b.id)); ok++; } catch (e) {
        if (e && REFUSED.has(e.status)) refused = e;
        else if (!(e && e.status === 400)) throw e;
      }
    }
    if (refused && !ok) throw refused;
    return out;
  }
  // A sign-in without Jira Software's scopes can't read boards: the open sprints its tickets are in, then.
  async function sprintsOf(project) {
    try { return await boardSprints(project); } catch (e) {
      const open = e && REFUSED.has(e.status) ? await api.ticketSprints(project) : null;
      if (!open) throw e;
      return open;
    }
  }
  const READ = {
    quarter: async (project) => currentSprints(await api.ticketSprints(project), now()),
    sprint: async (project) => sprintChoices(await sprintsOf(project)),
    fixVersion: async (project) => versionChoices(await api.versions(project)),
  };

  /** Fetches the list the view needs, when missing or 15 minutes old: the setting's. A quarter needs none; a sprint picked
   *  among the quarters does. True when it fetched. */
  async function ensure(project) {
    const kind = setting();
    return !!project && (kind !== 'quarter' || !!sprintPick()) && fetchList(kind, project);
  }
  /** The same for the current sprints that quarter mode lists after the quarters. */
  async function listSprints(project) { return !!project && setting() === 'quarter' && fetchList('quarter', project); }

  async function fetchList(kind, project) {
    const k = keyOf(kind, project); const e = lists[k];
    if (e && now() - e.at < LIST_MS) return false;
    const g0 = gen; let entry;
    try {
      entry = { at: now(), choices: await READ[kind](project) };
    } catch (err) {
      if (err instanceof SignInNeeded) throw err;
      // in quarter mode a 400 is no sprints too: Jira doesn't know the search here
      if (!(err && (REFUSED.has(err.status) || (kind === 'quarter' && err.status === 400)))) {
        // offline, throttled, a 500: an older list still serves, tried again in 15 minutes; with none the poller handles it
        if (!e || g0 !== gen) throw err;
        e.at = now(); store.update(LISTS, lists);
        return false;
      }
      entry = { at: now(), choices: [], refused: true };
    }
    if (g0 !== gen) return false;
    lists[k] = entry; store.update(LISTS, lists);
    return true;
  }

  /** Remembers a pick from the page if it is one of the current choices; the default is stored as 'current', to follow. */
  function choose(project, id) {
    const p = select(project); const c = p.choices.find((x) => x.id === id);
    if (!c) return false;
    const { board } = c.sprint ? currentOf(project).find((x) => x.id === id) : {};
    store.update(STORE[p.kind], c.sprint ? { sprint: id, board } : id === p.defaultId ? 'current' : id);
    return true;
  }

  function markStale() { for (const e of Object.values(lists)) e.at = 0; }
  /** Another sign-in may see other sprints, or be allowed what the last one was refused. */
  function signedInAgain() { gen++; markStale(); }
  /** Sign-out: the lists are Jira data. */
  function clear() { gen++; for (const k of Object.keys(lists)) delete lists[k]; store.update(LISTS, undefined); }

  return { select, ensure, listSprints, choose, markStale, signedInAgain, clear, setting };
}

module.exports = { KINDS, UNAVAILABLE, kindOf, sprintChoices, versionChoices, defaultOf, periodJql, createPeriods };
