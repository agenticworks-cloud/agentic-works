'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { sprintChoices, versionChoices, defaultOf, periodJql, kindOf, createPeriods, UNAVAILABLE } = require('../src/periods');
const { JiraError } = require('../src/http');

const sp = (id, state, o = {}) => ({ id, name: `Sprint ${id}`, state, startDate: null, endDate: null, ...o });
const ver = (id, o = {}) => ({ id: String(id), name: `v${id}`, released: false, archived: false, releaseDate: null, ...o });

test('kindOf accepts the three modes and falls back to quarter', () => {
  assert.strictEqual(kindOf('sprint'), 'sprint'); assert.strictEqual(kindOf('fixVersion'), 'fixVersion');
  assert.strictEqual(kindOf('quarter'), 'quarter'); assert.strictEqual(kindOf('weird'), 'quarter'); assert.strictEqual(kindOf(undefined), 'quarter');
});

test('sprint choices: active first, then up to 3 future by start asc, then up to 3 closed by end desc, then any; deduped by id', () => {
  const list = [
    sp(5, 'closed', { endDate: '2026-10-01T00:00:00Z' }), sp(9, 'future', { startDate: '2027-02-01T00:00:00Z' }),
    sp(7, 'active'), sp(8, 'future', { startDate: '2027-01-01T00:00:00Z' }), sp(3, 'closed', { endDate: '2026-08-01T00:00:00Z' }),
    sp(10, 'future', { startDate: '2027-03-01T00:00:00Z' }), sp(11, 'future', { startDate: '2027-04-01T00:00:00Z' }),
    sp(4, 'closed', { endDate: '2026-09-01T00:00:00Z' }), sp(2, 'closed', { endDate: '2026-07-01T00:00:00Z' }),
    sp(7, 'active'), sp(12, 'active'), sp(13, 'future'),
  ];
  const c = sprintChoices(list);
  assert.deepStrictEqual(c.map((x) => x.id), ['7', '12', '8', '9', '10', '5', '4', '3', 'any']);
  assert.deepStrictEqual(c.map((x) => x.label), ['Sprint 7', 'Sprint 12', 'Sprint 8 (future)', 'Sprint 9 (future)', 'Sprint 10 (future)',
    'Sprint 5 (closed)', 'Sprint 4 (closed)', 'Sprint 3 (closed)', 'Any sprint']);
  assert.strictEqual(defaultOf('sprint', c), '7', 'the first active sprint');
  assert.strictEqual(defaultOf('sprint', sprintChoices([sp(8, 'future')])), 'any', 'no active sprint: any');
  assert.deepStrictEqual(sprintChoices([]).map((x) => x.id), ['any']);
});

test('version choices: unreleased unarchived in Jira order, then up to 3 released by date desc, then any', () => {
  const list = [
    ver(30), ver(10, { released: true, releaseDate: '2026-06-01' }), ver(20), ver(40, { archived: true }),
    ver(11, { released: true, releaseDate: '2026-09-01' }), ver(12, { released: true, releaseDate: '2026-08-01' }),
    ver(13, { released: true, releaseDate: '2026-07-01' }), ver(14, { released: true, archived: true, releaseDate: '2026-10-01' }),
  ];
  const c = versionChoices(list);
  assert.deepStrictEqual(c.map((x) => x.id), ['30', '20', '11', '12', '13', 'any']);
  assert.deepStrictEqual(c.map((x) => x.label), ['v30', 'v20', 'v11 (released)', 'v12 (released)', 'v13 (released)', 'Any version']);
  assert.strictEqual(defaultOf('fixVersion', c), '30');
  assert.strictEqual(defaultOf('fixVersion', versionChoices([ver(10, { released: true })])), 'any');
});

test('period JQL', () => {
  assert.strictEqual(periodJql({ kind: 'sprint', id: 'any' }), 'sprint in openSprints()');
  assert.strictEqual(periodJql({ kind: 'sprint', id: '42' }), 'sprint = 42');
  assert.strictEqual(periodJql({ kind: 'fixVersion', id: 'any' }), 'fixVersion in unreleasedVersions()');
  assert.strictEqual(periodJql({ kind: 'fixVersion', id: '10001' }), 'fixVersion = 10001');
  assert.throws(() => periodJql({ kind: 'sprint', id: '1 OR x' }));
});

// ---- the selection, against a fake store, settings and api
function memo(init = {}) { const m = new Map(Object.entries(init)); return { m, get: (k) => m.get(k), update: (k, v) => { if (v === undefined) m.delete(k); else m.set(k, JSON.parse(JSON.stringify(v))); return Promise.resolve(); } }; }
// tickets: the open sprints the project's tickets name; null on a site without Jira Software
function rig({ period = 'sprint', stored = {}, boards = [{ id: 1 }], sprints = { 1: [sp(7, 'active'), sp(8, 'future')] }, versions = [ver(30), ver(20)], tickets = null, t = Date.UTC(2027, 0, 15, 12) } = {}) {
  const config = { 'period': period };
  const calls = [];
  const api = {
    ticketSprints: async (p) => { calls.push(['tickets', p]); if (typeof tickets === 'function') return tickets(p); return tickets; },
    boards: async (p) => { calls.push(['boards', p]); if (typeof boards === 'function') return boards(); return boards; },
    sprints: async (id) => { calls.push(['sprints', id]); const v = sprints[id]; if (typeof v === 'function') return v(); return v || []; },
    versions: async (p) => { calls.push(['versions', p]); if (typeof versions === 'function') return versions(); return versions; },
  };
  const store = memo(stored); const clock = { t };
  const periods = createPeriods({ api, store, cfg: (k, d) => (k in config ? config[k] : d), now: () => clock.t });
  return { periods, store, calls, config, clock };
}

test('quarter mode selects as before and needs no API calls', async () => {
  const r = rig({ period: 'quarter', stored: { 'jay.quarter': 'any' } });
  assert.strictEqual(await r.periods.ensure('DEMO'), false);
  const p = r.periods.select('DEMO');
  assert.strictEqual(p.kind, 'quarter'); assert.strictEqual(p.id, 'any'); assert.strictEqual(p.period, 'any'); assert.strictEqual(p.note, null);
  assert.deepStrictEqual(p.choices.map((c) => c.id), ['FY2027Q2', 'FY2027Q1', 'FY2026Q4', 'FY2026Q3', 'FY2026Q2', 'FY2026Q1', 'any']);
  assert.deepStrictEqual(r.calls, []);
});

test('sprint mode: nothing until the list loads, then the active sprint by default; the default follows the active one', async () => {
  const r = rig();
  assert.deepStrictEqual(r.periods.select('DEMO').choices, []); assert.strictEqual(r.periods.select('DEMO').period, null);
  assert.strictEqual(await r.periods.ensure('DEMO'), true);
  assert.deepStrictEqual(r.calls, [['boards', 'DEMO'], ['sprints', 1]]);
  let p = r.periods.select('DEMO');
  assert.deepStrictEqual(p.choices, [{ id: '7', label: 'Sprint 7' }, { id: '8', label: 'Sprint 8 (future)' }, { id: 'any', label: 'Any sprint' }]);
  assert.strictEqual(p.id, '7'); assert.deepStrictEqual(p.period, { kind: 'sprint', id: '7' });
  assert.strictEqual(await r.periods.ensure('DEMO'), false, 'fresh: no refetch');
  // 15 minutes on, sprint 7 has closed and 8 is active: the default moves with it
  r.clock.t += 15 * 60000 + 1;
  const api = { 1: [sp(7, 'closed', { endDate: '2027-01-20T00:00:00Z' }), sp(8, 'active')] };
  Object.assign(r, rig({ sprints: api, stored: Object.fromEntries(r.store.m) , t: r.clock.t }));
  await r.periods.ensure('DEMO');
  p = r.periods.select('DEMO');
  assert.strictEqual(p.id, '8');
});

test('a remembered sprint stays; one no longer listed falls back to the default; choosing the default stores current', async () => {
  const r = rig({ stored: { 'jay.sprint': '8' } });
  await r.periods.ensure('DEMO');
  assert.strictEqual(r.periods.select('DEMO').id, '8');
  r.store.update('jay.sprint', '99');
  assert.strictEqual(r.periods.select('DEMO').id, '7', 'gone: the default');
  assert.strictEqual(r.periods.choose('DEMO', 'nope'), false);
  assert.strictEqual(r.periods.choose('DEMO', 5), false);
  assert.strictEqual(r.store.get('jay.sprint'), '99');
  assert.strictEqual(r.periods.choose('DEMO', 'any'), true); assert.strictEqual(r.store.get('jay.sprint'), 'any');
  assert.strictEqual(r.periods.choose('DEMO', '7'), true); assert.strictEqual(r.store.get('jay.sprint'), 'current');
  assert.strictEqual(r.store.get('jay.quarter'), undefined, 'each mode has its own key');
});

test('kanban boards (400 on sprints) are skipped; sprints are deduped across boards', async () => {
  const r = rig({ boards: [{ id: 1 }, { id: 2 }, { id: 3 }], sprints: { 1: [sp(7, 'active')], 2: () => { throw new JiraError(400); }, 3: [sp(7, 'active'), sp(9, 'future')] } });
  await r.periods.ensure('DEMO');
  assert.deepStrictEqual(r.periods.select('DEMO').choices.map((c) => c.id), ['7', '9', 'any']);
});

test('an Agile API refusal falls back to quarters with a note, without touching the setting; other errors propagate', async () => {
  for (const status of [401, 403, 404]) {
    const r = rig({ boards: () => { throw new JiraError(status); }, stored: { 'jay.quarter': 'any' } });
    assert.strictEqual(await r.periods.ensure('DEMO'), true);
    const p = r.periods.select('DEMO');
    assert.strictEqual(p.kind, 'quarter'); assert.strictEqual(p.setting, 'sprint'); assert.strictEqual(p.period, 'any');
    assert.strictEqual(p.note, UNAVAILABLE.sprint); assert.strictEqual(p.note, 'Sprints not available with this sign-in');
    assert.strictEqual(r.config.period, 'sprint');
    assert.strictEqual(r.periods.choose('DEMO', 'FY2027Q1'), true); assert.strictEqual(r.store.get('jay.quarter'), 'current', 'picks go to the quarter');
  }
  const r = rig({ sprints: { 1: () => { throw new JiraError(403); } } });
  await r.periods.ensure('DEMO');
  assert.strictEqual(r.periods.select('DEMO').note, UNAVAILABLE.sprint, 'refused on a board\'s sprints too');
  const off = rig({ boards: () => { const e = new Error('offline'); e.name = 'Offline'; throw e; } });
  await assert.rejects(off.periods.ensure('DEMO'), /offline/);
  const bad = rig({ boards: () => { throw new JiraError(500); } });
  await assert.rejects(bad.periods.ensure('DEMO'), (e) => e.status === 500);
});

test('version mode: lists, default, remembered choice under jay.version', async () => {
  const r = rig({ period: 'fixVersion', versions: [ver(30), ver(20), ver(10, { released: true, releaseDate: '2026-01-01' })] });
  await r.periods.ensure('DEMO');
  assert.deepStrictEqual(r.calls, [['versions', 'DEMO']]);
  const p = r.periods.select('DEMO');
  assert.deepStrictEqual(p.choices.map((c) => c.id), ['30', '20', '10', 'any']);
  assert.strictEqual(p.id, '30'); assert.deepStrictEqual(p.period, { kind: 'fixVersion', id: '30' });
  assert.strictEqual(r.periods.choose('DEMO', '10'), true); assert.strictEqual(r.store.get('jay.version'), '10');
  assert.strictEqual(r.periods.select('DEMO').id, '10');
});

test('lists are per project, kept across restarts, and markStale refetches', async () => {
  const r = rig();
  await r.periods.ensure('DEMO');
  const again = rig({ stored: Object.fromEntries(r.store.m), sprints: { 1: [] } });
  assert.strictEqual(again.periods.select('DEMO').id, '7', 'the last list shows at once after a restart');
  assert.deepStrictEqual(again.periods.select('OTH').choices, [], 'another project has its own list');
  assert.strictEqual(await again.periods.ensure('DEMO'), false);
  again.periods.markStale();
  assert.strictEqual(await again.periods.ensure('DEMO'), true);
  assert.strictEqual(again.periods.select('DEMO').id, 'any');
});

// ---- review fixes
const { SignInNeeded } = require('../src/auth');

test('versions: a 403 or 404 gives the versions note and quarters; SignInNeeded is not swallowed', async () => {
  for (const status of [403, 404]) {
    const r = rig({ period: 'fixVersion', versions: () => { throw new JiraError(status); } });
    await r.periods.ensure('DEMO');
    const p = r.periods.select('DEMO');
    assert.strictEqual(p.kind, 'quarter'); assert.strictEqual(p.note, 'Versions not available with this sign-in');
  }
  const r = rig({ period: 'fixVersion', versions: () => { throw new SignInNeeded('rejected'); } });
  await assert.rejects(r.periods.ensure('DEMO'), SignInNeeded);
  assert.deepStrictEqual(r.periods.select('DEMO').choices, [], 'nothing recorded');
});

test('one board refusing its sprints is skipped; quarters only when every board with sprints refused', async () => {
  const refuse = (s) => () => { throw new JiraError(s); };
  let r = rig({ boards: [{ id: 1 }, { id: 2 }, { id: 3 }], sprints: { 1: refuse(403), 2: [sp(7, 'active')], 3: refuse(404) } });
  await r.periods.ensure('DEMO');
  assert.strictEqual(r.periods.select('DEMO').note, null);
  assert.deepStrictEqual(r.periods.select('DEMO').choices.map((c) => c.id), ['7', 'any']);
  r = rig({ boards: [{ id: 1 }, { id: 2 }], sprints: { 1: refuse(403), 2: refuse(400) } });
  await r.periods.ensure('DEMO');
  assert.strictEqual(r.periods.select('DEMO').note, UNAVAILABLE.sprint, 'the only scrum board refused');
  r = rig({ boards: [{ id: 2 }], sprints: { 2: refuse(400) } });
  await r.periods.ensure('DEMO');
  assert.strictEqual(r.periods.select('DEMO').note, null, 'kanban only: no sprints, not refused');
  assert.deepStrictEqual(r.periods.select('DEMO').choices.map((c) => c.id), ['any']);
});

test('a failed refetch keeps the cached list (and waits 15 minutes again); with no list the error propagates', async () => {
  let fail = null;
  const r = rig({ boards: () => { if (fail) throw fail; return [{ id: 1 }]; } });
  await r.periods.ensure('DEMO');
  r.clock.t += 15 * 60000 + 1;
  for (fail of [new JiraError(500), new JiraError(400), Object.assign(new Error('offline'), { name: 'Offline' })]) {
    r.periods.markStale();
    assert.strictEqual(await r.periods.ensure('DEMO'), false);
    assert.strictEqual(r.periods.select('DEMO').id, '7', 'the older list is still used');
    const n = r.calls.length;
    assert.strictEqual(await r.periods.ensure('DEMO'), false); assert.strictEqual(r.calls.length, n, 'its time moved forward');
  }
  fail = new SignInNeeded('rejected'); r.periods.markStale();
  await assert.rejects(r.periods.ensure('DEMO'), SignInNeeded);
  const none = rig({ boards: () => { throw new JiraError(500); } });
  await assert.rejects(none.periods.ensure('DEMO'), (e) => e.status === 500);
});

// ---- the current sprints, after the quarters
const cur = (id, o = {}) => sp(id, 'active', { boardId: 1, startDate: '2027-01-04T10:00:00Z', endDate: '2027-01-18T10:00:00Z', ...o });
const DAY = 86400000, QUARTER_MS = 15 * 60000;
const ids = (r, project = 'DEMO') => r.periods.select(project).choices.map((c) => c.id);
const listed = async (o) => { const r = rig({ period: 'quarter', ...o }); await r.periods.listSprints('DEMO'); return r; };

test("quarter mode: the project's current sprints come after the quarters, by name; a quarter stays the default and waits for no list", async () => {
  const r = rig({ period: 'quarter', tickets: [cur(42, { name: 'Team B 10' }), cur(41, { name: 'Team B 9' }), cur(42, { name: 'Team B 10' }), cur(50, { name: 'Team A 3' }), cur(39, { state: 'closed' }), cur(60, { state: 'future' })] });
  assert.strictEqual(await r.periods.ensure('DEMO'), false); assert.deepStrictEqual(r.calls, [], 'a quarter needs no list');
  assert.strictEqual(await r.periods.listSprints('DEMO'), true); assert.deepStrictEqual(r.calls, [['tickets', 'DEMO']], 'read from the tickets, not from boards');
  const p = r.periods.select('DEMO');
  assert.deepStrictEqual(p.choices.slice(6), [{ id: 'any', label: 'Any quarter' }, { id: '50', label: 'Team A 3', sprint: true }, { id: '41', label: 'Team B 9', sprint: true }, { id: '42', label: 'Team B 10', sprint: true }]);
  assert.deepStrictEqual([p.kind, p.id, p.defaultId, p.note], ['quarter', 'FY2027Q1', 'FY2027Q1', null]);
  assert.deepStrictEqual([p.period.fy, p.period.q], [2027, 1]);
  assert.strictEqual(ids(r, 'OTH').length, 7, "another project's sprints are its own"); assert.strictEqual(r.periods.select(null).choices.length, 7);
  // read again after 15 minutes, or when marked stale
  assert.strictEqual(await r.periods.listSprints('DEMO'), false);
  r.clock.t += QUARTER_MS + 1; assert.strictEqual(await r.periods.listSprints('DEMO'), true);
  r.periods.markStale(); assert.strictEqual(await r.periods.listSprints('DEMO'), true);
  assert.strictEqual(r.calls.length, 3);
  // no project, and the other modes, have no such list, however old it is
  r.periods.markStale(); assert.strictEqual(await r.periods.listSprints(null), false);
  r.config.period = 'sprint'; assert.strictEqual(await r.periods.listSprints('DEMO'), false);
  r.config.period = 'fixVersion'; assert.strictEqual(await r.periods.listSprints('DEMO'), false);
  assert.strictEqual(r.calls.length, 3);
});

test('a sprint left open long after its end is not current; one running late is, and so is one with no end', async () => {
  const end = (days) => new Date(Date.UTC(2027, 0, 15, 12) - days * DAY).toISOString();
  const r = await listed({ tickets: [cur(1, { endDate: end(500) }), cur(2, { endDate: end(31) }), cur(3, { endDate: end(29) }), cur(4, { endDate: null })] });
  assert.deepStrictEqual(ids(r).slice(7), ['3', '4']);
});

test('a picked sprint is the period, remembered over a restart, and its list is waited for; a quarter picked again takes over', async () => {
  const r = await listed({ tickets: [cur(42)] });
  assert.strictEqual(r.periods.choose('DEMO', '43'), false, 'not listed');
  assert.strictEqual(r.periods.choose('DEMO', '42'), true);
  let p = r.periods.select('DEMO');
  assert.deepStrictEqual([p.kind, p.id, p.period, p.defaultId], ['quarter', '42', { kind: 'sprint', id: '42' }, 'FY2027Q1']);
  assert.strictEqual(r.store.get('jay.sprint'), undefined, "the sprint mode's choice is its own");
  // a restart: the last list shows at once, and the view that needs it waits for a new one
  const again = rig({ period: 'quarter', stored: Object.fromEntries(r.store.m), tickets: [cur(42)] });
  assert.strictEqual(again.periods.select('DEMO').id, '42');
  assert.strictEqual(await again.periods.ensure('DEMO'), false, 'still fresh');
  again.periods.markStale(); assert.strictEqual(await again.periods.ensure('DEMO'), true); assert.deepStrictEqual(again.calls, [['tickets', 'DEMO']]);
  // another project has no such sprint: the current quarter there, and the sprint back here
  assert.deepStrictEqual([again.periods.select('OTH').id, again.periods.select('DEMO').id], ['FY2027Q1', '42']);
  for (const [id, kept] of [['FY2026Q4', 'FY2026Q4'], ['any', 'any'], ['FY2027Q1', 'current']]) {
    again.periods.choose('DEMO', '42'); assert.strictEqual(again.periods.choose('DEMO', id), true);
    assert.strictEqual(again.store.get('jay.quarter'), kept); assert.strictEqual(again.periods.select('DEMO').id, id);
  }
  p = again.periods.select('DEMO'); assert.deepStrictEqual([p.period.fy, p.period.q], [2027, 1]);
});

test("a picked sprint that has ended is followed by its board's next one; between two, the current quarter; another board's never takes its place", async () => {
  let open = [cur(42, { boardId: 7 }), cur(50, { boardId: 8, name: 'A first' })];
  const r = await listed({ tickets: () => open });
  r.periods.choose('DEMO', '42');
  const next = async (list) => { open = list; r.clock.t += QUARTER_MS + 1; assert.strictEqual(await r.periods.ensure('DEMO'), true); return r.periods.select('DEMO').id; };
  assert.strictEqual(await next([cur(50, { boardId: 8, name: 'A first' }), cur(43, { boardId: 7 })]), '43');
  assert.deepStrictEqual(r.periods.select('DEMO').period, { kind: 'sprint', id: '43' });
  assert.strictEqual(await next([cur(50, { boardId: 8, name: 'A first' })]), 'FY2027Q1', 'its board has none now');
  assert.strictEqual(await next([cur(44, { boardId: 7 })]), '44', 'the next one began');
  assert.strictEqual(await next([cur(41, { boardId: 7 }), cur(42, { boardId: 7 })]), '42', 'two at once on the board: the one picked, not the first');
  // Jira named no board: nothing says which sprint comes next
  const bare = await listed({ tickets: () => open }); open = [cur(42, { boardId: null })];
  bare.clock.t += QUARTER_MS + 1; await bare.periods.listSprints('DEMO'); bare.periods.choose('DEMO', '42');
  assert.strictEqual(bare.periods.select('DEMO').id, '42');
  open = [cur(43, { boardId: null })]; bare.clock.t += QUARTER_MS + 1; await bare.periods.ensure('DEMO');
  assert.strictEqual(bare.periods.select('DEMO').id, 'FY2027Q1');
});

test("no sprints where they can't be read, without a note and for 15 minutes; a failure tries again at the next poll, or keeps the older list", async () => {
  const refuse = (s) => () => { throw new JiraError(s); };
  for (const tickets of [null, [], refuse(400), refuse(401), refuse(403), refuse(404)]) {
    const r = rig({ period: 'quarter', tickets });
    assert.strictEqual(await r.periods.listSprints('DEMO'), true);
    const p = r.periods.select('DEMO'); assert.deepStrictEqual([p.choices.length, p.id, p.note], [7, 'FY2027Q1', null]);
    assert.strictEqual(await r.periods.listSprints('DEMO'), false); assert.strictEqual(r.calls.length, 1);
  }
  let fail = new JiraError(500);
  const r = rig({ period: 'quarter', tickets: () => { if (fail) throw fail; return [cur(42)]; } });
  await assert.rejects(r.periods.listSprints('DEMO'), (e) => e.status === 500);
  fail = new SignInNeeded('rejected'); await assert.rejects(r.periods.listSprints('DEMO'), SignInNeeded);
  fail = null; assert.strictEqual(await r.periods.listSprints('DEMO'), true, 'not remembered as none');
  fail = new JiraError(500); r.periods.markStale();
  assert.strictEqual(await r.periods.listSprints('DEMO'), false); assert.deepStrictEqual(ids(r).slice(7), ['42']);
});

test('sign-out forgets the sprints, and a list still on its way then is dropped', async () => {
  let release; const gate = new Promise((res) => { release = res; });
  const r = rig({ period: 'quarter', tickets: async () => { await gate; return [cur(42)]; } });
  const p = r.periods.listSprints('DEMO'); r.periods.clear(); release();
  assert.strictEqual(await p, false); assert.strictEqual(ids(r).length, 7); assert.strictEqual(r.store.get('jay.periodLists'), undefined);
  await r.periods.listSprints('DEMO'); assert.strictEqual(ids(r).length, 8);
  r.periods.clear(); assert.strictEqual(ids(r).length, 7);
});

test("another sign-in: a list still on its way for the last one isn't kept as its own; the lists shown stay until read again", async () => {
  const waiting = []; const r = rig({ period: 'quarter', tickets: () => new Promise((res) => waiting.push(res)) });
  const last = r.periods.listSprints('DEMO'); r.periods.signedInAgain();
  const own = r.periods.listSprints('DEMO'); waiting[1]([cur(43)]); assert.strictEqual(await own, true);
  waiting[0]([cur(42)]); assert.strictEqual(await last, false);
  assert.deepStrictEqual(ids(r).slice(7), ['43']);
  r.periods.signedInAgain(); assert.deepStrictEqual(ids(r).slice(7), ['43']);
  const again = r.periods.listSprints('DEMO'); waiting[2]([cur(44)]); assert.strictEqual(await again, true); assert.deepStrictEqual(ids(r).slice(7), ['44']);
});

test("sprint mode where boards can't be read: the sprints the tickets are in; the note only when those can't be read either", async () => {
  const refuse = (s) => () => { throw new JiraError(s); };
  for (const o of [{ boards: refuse(401) }, { boards: refuse(403) }, { boards: refuse(404) }, { sprints: { 1: refuse(403) } }]) {
    const r = rig({ ...o, tickets: [cur(42), cur(43)] });
    assert.strictEqual(await r.periods.ensure('DEMO'), true);
    const p = r.periods.select('DEMO');
    assert.deepStrictEqual([p.kind, p.note, p.id], ['sprint', null, '42']);
    assert.deepStrictEqual(p.choices, [{ id: '42', label: 'Sprint 42' }, { id: '43', label: 'Sprint 43' }, { id: 'any', label: 'Any sprint' }]);
  }
  const none = rig({ boards: refuse(403), tickets: refuse(403) });
  await none.periods.ensure('DEMO');
  assert.deepStrictEqual([none.periods.select('DEMO').kind, none.periods.select('DEMO').note], ['quarter', UNAVAILABLE.sprint]);
  // boards that answer are asked alone
  const both = rig({ tickets: [cur(42)] }); await both.periods.ensure('DEMO');
  assert.deepStrictEqual(both.calls, [['boards', 'DEMO'], ['sprints', 1]]);
  const down = rig({ boards: refuse(500), tickets: [cur(42)] });
  await assert.rejects(down.periods.ensure('DEMO'), (e) => e.status === 500); assert.deepStrictEqual(down.calls, [['boards', 'DEMO']]);
});
