'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { createApi, FIELDS } = require('../src/api');

const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
function mk(replies) {
  const calls = [];
  const http = {
    get: async (p, q, o) => { calls.push(o === undefined ? { m: 'GET', p, q } : { m: 'GET', p, q, o }); const r = replies.shift(); return typeof r === 'function' ? r(p, q) : r; },
    send: async (m, p, b) => { calls.push({ m, p, b }); const r = replies.shift(); return typeof r === 'function' ? r(p, b) : r; },
    file: async (p, o) => { calls.push({ m: 'FILE', p, o }); return replies.shift(); },
    fileAt: async (p) => { calls.push({ m: 'AT', p }); return replies.shift(); },
  };
  const auth = { siteUrl: () => 'https://example.atlassian.net' };
  return { api: createApi(http, auth), calls };
}

test('search follows nextPageToken until absent', async () => {
  const { api, calls } = mk([fx('search-page1'), fx('search-page2')]);
  const issues = await api.search('project = DEMO');
  assert.deepStrictEqual(issues.map((i) => i.key), ['DEMO-10', 'DEMO-12']);
  assert.strictEqual(calls.length, 2); assert.strictEqual(calls[0].m, 'POST'); assert.strictEqual(calls[0].p, '/rest/api/3/search/jql');
  assert.deepStrictEqual(calls[0].b, { jql: 'project = DEMO', fields: FIELDS.split(','), maxResults: 100 });
  assert.strictEqual(calls[1].b.nextPageToken, 'tok-2');
  assert.strictEqual(issues[0].isEpic, true); assert.strictEqual(issues[1].parentKey, 'DEMO-10'); assert.strictEqual(issues[1].status.category, 'done');
});
test('search accepts custom fields', async () => {
  const { api, calls } = mk([{ issues: [] }]);
  await api.search('x', { fields: 'summary' }); assert.deepStrictEqual(calls[0].b.fields, ['summary']);
});
test('search with max stops paging once it has enough and caps maxResults', async () => {
  const page = (keys, token) => ({ issues: keys.map((k) => ({ key: k, id: k, fields: {} })), nextPageToken: token });
  const { api, calls } = mk([page(['A-1', 'A-2', 'A-3'], 't2'), page(['A-4'], 't3')]);
  const got = await api.search('x', { max: 3 });
  assert.deepStrictEqual(got.map((i) => i.key), ['A-1', 'A-2', 'A-3']);
  assert.strictEqual(calls.length, 1, 'no second page once max is reached');
  assert.strictEqual(calls[0].b.maxResults, 3);
  const two = mk([page(['A-1', 'A-2'], 't2'), page(['A-3', 'A-4'], 't3')]);
  assert.deepStrictEqual((await two.api.search('x', { max: 3 })).map((i) => i.key), ['A-1', 'A-2', 'A-3'], 'trimmed to max');
  assert.deepStrictEqual(two.calls.map((c) => c.b.maxResults), [3, 1], 'asks only for what is still missing');
  const big = mk([{ issues: [] }]); await big.api.search('x', { max: 500 });
  assert.strictEqual(big.calls[0].b.maxResults, 100);
});
test('issue normalization', async () => {
  const { api, calls } = mk([fx('issue-subtask'), fx('issue-epic')]);
  const i = await api.issue('DEMO-12');
  assert.strictEqual(calls[0].p, '/rest/api/3/issue/DEMO-12'); assert.strictEqual(calls[0].q.fields, FIELDS + ',description');
  assert.deepStrictEqual({ key: i.key, id: i.id, type: i.type, isSubtask: i.isSubtask, isEpic: i.isEpic, parentKey: i.parentKey }, { key: 'DEMO-12', id: '10042', type: 'Sub-task', isSubtask: true, isEpic: false, parentKey: 'DEMO-10' });
  assert.deepStrictEqual(i.status, { name: 'In Progress', category: 'indeterminate' });
  assert.strictEqual(i.assignee, null); assert.deepStrictEqual(i.reporter, { accountId: 'acc-sam', displayName: 'Sam Lee' });
  assert.deepStrictEqual(i.priority, { id: '3', name: 'Medium' }); assert.deepStrictEqual(i.labels, ['FY2026Q1']);
  assert.strictEqual(i.duedate, '2026-03-31'); assert.strictEqual(i.summary, 'Write the migration script'); assert.strictEqual(i.description.type, 'doc');
  const e = await api.issue('DEMO-10');
  assert.strictEqual(e.isEpic, true); assert.strictEqual(e.parentKey, null); assert.strictEqual(e.priority, null); assert.strictEqual(e.description, null); assert.deepStrictEqual(e.assignee, { accountId: 'acc-alex', displayName: 'Alex Kim' });
});
test('field returns the raw value', async () => {
  const { api, calls } = mk([{ fields: { duedate: '2026-03-31' } }]);
  assert.strictEqual(await api.field('DEMO-12', 'duedate'), '2026-03-31'); assert.deepStrictEqual(calls[0].q, { fields: 'duedate' });
});
test('comments returns the newest 50 oldest-first with total', async () => {
  const { api, calls } = mk([fx('comments'), { id: '9', author: { accountId: 'acc-sam', displayName: 'Sam Lee' }, created: 'c', updated: 'u', body: { type: 'doc' } }]);
  const r = await api.comments('DEMO-12');
  assert.deepStrictEqual(r.comments.map((c) => c.id), ['301', '302', '303']); assert.strictEqual(r.total, 3);
  assert.deepStrictEqual(calls[0].q, { orderBy: '-created', maxResults: 50 });
  assert.deepStrictEqual(r.comments[0], { id: '301', author: { accountId: 'acc-sam', displayName: 'Sam Lee', accountType: undefined, avatar: null }, created: '2026-01-07T10:00:00.000+0000', updated: '2026-01-07T10:00:00.000+0000', body: { type: 'doc', version: 1, content: [] } });
  const c = await api.comment('DEMO-12', '9'); assert.strictEqual(c.id, '9'); assert.strictEqual(calls[1].p, '/rest/api/3/issue/DEMO-12/comment/9');
});
test('every read of a comment says whether its author is an app, and has their photo', async () => {
  const c = { id: '5', author: { accountId: 'a1', displayName: 'Automation', accountType: 'app', avatarUrls: { '48x48': 'https://example.com/a1.png' } }, created: iso(5), updated: iso(5), body: { type: 'doc' } };
  const { api } = mk([{ comments: [c], total: 1 }, { comments: [c], total: 1 }, c]);
  const who = { accountId: 'a1', displayName: 'Automation', accountType: 'app', avatar: 'https://example.com/a1.png' };
  assert.deepStrictEqual((await api.comments('ACME-1')).comments[0].author, who);
  assert.deepStrictEqual((await api.commentsSince('ACME-1', iso(0)))[0].author, who);
  assert.deepStrictEqual((await api.comment('ACME-1', '5')).author, who);
});
test('transitions marks hasScreen', async () => {
  const { api, calls } = mk([fx('transitions')]);
  const t = await api.transitions('DEMO-12');
  assert.deepStrictEqual(calls[0].q, { expand: 'transitions.fields' });
  assert.deepStrictEqual(t, [
    { id: '11', name: 'Start', to: { name: 'In Progress', category: 'indeterminate' }, hasScreen: false },
    { id: '31', name: 'Done', to: { name: 'Done', category: 'done' }, hasScreen: true },
    { id: '21', name: 'Back to To Do', to: { name: 'To Do', category: 'new' }, hasScreen: false },
  ]);
});
test('myself has a null emailAddress when Jira hides it', async () => {
  const { api } = mk([{ accountId: 'acc-alex', displayName: 'Alex Kim' }]);
  assert.deepStrictEqual(await api.myself(), { accountId: 'acc-alex', displayName: 'Alex Kim', emailAddress: null });
});
test('projects pages through all results', async () => {
  const { api, calls } = mk([{ values: [{ key: 'DEMO', name: 'Demo', x: 1 }], isLast: false, total: 2 }, { values: [{ key: 'SAMP', name: 'Sample' }], isLast: true, total: 2 }]);
  assert.deepStrictEqual(await api.projects(), [{ key: 'DEMO', name: 'Demo' }, { key: 'SAMP', name: 'Sample' }]);
  assert.strictEqual(calls[1].q.startAt, 1);
});
test('people, priorities, myself', async () => {
  const u = { accountId: 'acc-alex', displayName: 'Alex Kim', emailAddress: 'alex@example.com' };
  const { api, calls } = mk([u, [u], [u], [{ id: '2', name: 'High', iconUrl: 'z' }]]);
  assert.deepStrictEqual(await api.myself(), { accountId: 'acc-alex', displayName: 'Alex Kim', emailAddress: 'alex@example.com' });
  assert.deepStrictEqual(await api.assignable('DEMO-12', 'al'), [{ accountId: 'acc-alex', displayName: 'Alex Kim' }]);
  assert.deepStrictEqual(calls[1].q, { issueKey: 'DEMO-12', query: 'al' });
  assert.deepStrictEqual(await api.users('al'), [{ accountId: 'acc-alex', displayName: 'Alex Kim' }]); assert.strictEqual(calls[2].p, '/rest/api/3/user/search');
  assert.deepStrictEqual(await api.priorities(), [{ id: '2', name: 'High' }]);
});
test('writes send the documented requests', async () => {
  const cm = { id: '5', author: { accountId: 'a', displayName: 'A' }, created: 'c', updated: 'u', body: { type: 'doc' } };
  const { api, calls } = mk([null, null, cm, cm]);
  await api.setFields('DEMO-12', { duedate: null }); await api.transition('DEMO-12', '31');
  const added = await api.addComment('DEMO-12', { type: 'doc' }); const edited = await api.editComment('DEMO-12', '5', { type: 'doc' });
  assert.deepStrictEqual(calls.map((c) => [c.m, c.p]), [['PUT', '/rest/api/3/issue/DEMO-12'], ['POST', '/rest/api/3/issue/DEMO-12/transitions'], ['POST', '/rest/api/3/issue/DEMO-12/comment'], ['PUT', '/rest/api/3/issue/DEMO-12/comment/5']]);
  assert.deepStrictEqual(calls[0].b, { fields: { duedate: null } }); assert.deepStrictEqual(calls[1].b, { transition: { id: '31' } });
  assert.deepStrictEqual(calls[2].b, { body: { type: 'doc' } }); assert.strictEqual(added.id, '5'); assert.strictEqual(edited.id, '5');
});
test('browseUrl', () => { assert.strictEqual(mk([]).api.browseUrl('DEMO-12'), 'https://example.atlassian.net/browse/DEMO-12'); });

test('search leaves description undefined unless it asked for it', async () => {
  const page = { issues: [{ key: 'DEMO-1', id: '1', fields: { summary: 's', description: null } }] };
  const { api } = mk([page, page]);
  assert.strictEqual((await api.search('x'))[0].description, undefined);
  assert.strictEqual((await api.search('x', { fields: FIELDS + ',description' }))[0].description, null);
});

test('estimate is the original estimate as Jira formats it, else null', async () => {
  const withEst = { key: 'DEMO-1', id: '1', fields: { timetracking: { originalEstimate: '2d 4h', originalEstimateSeconds: 72000 } } };
  const none = { key: 'DEMO-2', id: '2', fields: { timetracking: {} } };
  const missing = { key: 'DEMO-3', id: '3', fields: {} };
  const { api } = mk([{ issues: [withEst, none, missing] }]);
  const got = await api.search('x');
  assert.deepStrictEqual(got.map((i) => i.estimate), ['2d 4h', null, null]);
  assert.ok(FIELDS.split(',').includes('timetracking'));
});

test('boards pages through all results with startAt/isLast and never refreshes the sign-in', async () => {
  const { api, calls } = mk([{ values: [{ id: 1, name: 'Demo board', type: 'scrum', x: 1 }], isLast: false }, { values: [{ id: 2, name: 'Kanban', type: 'kanban' }], isLast: true }]);
  assert.deepStrictEqual(await api.boards('DEMO'), [{ id: 1, name: 'Demo board', type: 'scrum' }, { id: 2, name: 'Kanban', type: 'kanban' }]);
  assert.deepStrictEqual(calls.map((c) => c.p), ['/rest/agile/1.0/board', '/rest/agile/1.0/board']);
  assert.deepStrictEqual(calls[0].q, { projectKeyOrId: 'DEMO', startAt: 0, maxResults: 50 });
  assert.strictEqual(calls[1].q.startAt, 1);
  assert.deepStrictEqual(calls[0].o, { refresh: false });
});
test('sprints: active and future in full; closed only the last page, for the most recent', async () => {
  const s = (id, state) => ({ id, name: `Sprint ${id}`, state, startDate: '2027-01-01T00:00:00.000Z', endDate: '2027-01-14T00:00:00.000Z', originBoardId: 1 });
  const { api, calls } = mk([
    { values: [s(7, 'active'), s(8, 'future')], isLast: false }, { values: [s(9, 'future')], isLast: true },
    { values: [s(1, 'closed'), s(2, 'closed')], isLast: false, total: 6, maxResults: 2 },
    { values: [s(5, 'closed'), s(6, 'closed')], isLast: true, total: 6, maxResults: 2 },
  ]);
  const got = await api.sprints(1);
  assert.deepStrictEqual(got[0], { id: 7, name: 'Sprint 7', state: 'active', startDate: '2027-01-01T00:00:00.000Z', endDate: '2027-01-14T00:00:00.000Z' });
  assert.deepStrictEqual(got.map((x) => x.id), [7, 8, 9, 1, 2, 5, 6]);
  assert.strictEqual(calls[0].p, '/rest/agile/1.0/board/1/sprint');
  assert.deepStrictEqual(calls.map((c) => [c.q.state, c.q.startAt]), [['active,future', 0], ['active,future', 2], ['closed', 0], ['closed', 4]]);
  assert.ok(calls.every((c) => c.q.maxResults === 50 && c.o.refresh === false));
  const empty = mk([{ values: [], isLast: false }, { values: [], isLast: true, total: 0 }]);
  assert.deepStrictEqual(await empty.api.sprints(3), [], 'an empty page ends the paging');
});
test('sprints: a board with hundreds of closed sprints costs a bounded number of requests', async () => {
  const closed = Array.from({ length: 730 }, (_, i) => ({ id: i + 1, name: `S${i + 1}`, state: 'closed', endDate: new Date(Date.UTC(2010, 0, 1) + i * 864e5 * 14).toISOString() }));
  const calls = [];
  const http = { get: async (p, q) => {
    calls.push(q);
    if (q.state !== 'closed') return { values: [], isLast: true };
    const values = closed.slice(q.startAt, q.startAt + 50);
    return { values, isLast: q.startAt + values.length >= closed.length, total: closed.length, maxResults: 50 };
  } };
  const got = await createApi(http, {}).sprints(1);
  assert.ok(calls.length <= 4, `${calls.length} requests`);
  assert.ok(got.some((x) => x.id === 730) && got.some((x) => x.id === 728), 'the most recent closed sprints are in');
  const { sprintChoices } = require('../src/periods');
  assert.deepStrictEqual(sprintChoices(got).map((c) => c.id), ['730', '729', '728', 'any']);
});

// ---- the open sprints, read from a project's tickets
// Jira Software's Sprint field, which a site can have beside others of the same name
const FIELD_LIST = [
  { id: 'summary', name: 'Summary', schema: { type: 'string', system: 'summary' } }, { id: 'parent', name: 'Parent' },
  { id: 'customfield_1', name: 'Sprint', schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' } },
  { id: 'customfield_2', name: 'Iteration', schema: { type: 'array', items: 'json', custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
];
const inSprint = (id, state = 'active', o = {}) => ({ id, name: `Sprint ${id}`, state, boardId: 5, goal: '', startDate: '2027-01-04T10:00:00.000Z', endDate: '2027-01-18T10:00:00.000Z', ...o });
const SEARCH = '/rest/api/3/search/jql';
/** A project whose tickets are in these sprints: `tickets` holds each one's Sprint field; a search leaves out what it says to. */
function sprintJira(tickets, fields = FIELD_LIST) {
  const calls = [];
  const http = {
    get: async (p) => { calls.push({ p }); return typeof fields === 'function' ? fields() : fields; },
    send: async (m, p, b, o) => {
      calls.push({ m, p, jql: b.jql, fields: b.fields, max: b.maxResults, o });
      const not = /sprint not in \(([^)]*)\)/.exec(b.jql); const but = new Set(not ? not[1].split(', ').map(Number) : []);
      const open = tickets.filter((ss) => ss.some((x) => x.state === 'active') && !ss.some((x) => but.has(x.id)));
      return { issues: open.slice(0, b.maxResults).map((ss, i) => ({ key: `DEMO-${i + 1}`, fields: { customfield_1: 'x', customfield_2: ss } })), ...(open.length > b.maxResults ? { nextPageToken: 't' } : {}) };
    },
  };
  return { api: createApi(http, {}), calls, searches: () => calls.filter((c) => c.p === SEARCH) };
}
test("ticketSprints: the open sprints the project's tickets are in, from Jira Software's own Sprint field", async () => {
  // a ticket names the sprints it was in before too, and two teams' tickets can be in the same answer
  const { api, calls } = sprintJira([[inSprint(40, 'closed'), inSprint(42)], [inSprint(44)], [inSprint(44)], [inSprint(43, 'future')]]);
  assert.deepStrictEqual(await api.ticketSprints('DEMO'), [42, 44].map((id) => (
    { id, name: `Sprint ${id}`, state: 'active', boardId: 5, startDate: '2027-01-04T10:00:00.000Z', endDate: '2027-01-18T10:00:00.000Z' })));
  assert.deepStrictEqual(calls, [{ p: '/rest/api/3/field' },
    { m: 'POST', p: SEARCH, jql: 'project = "DEMO" AND sprint in openSprints()', fields: ['customfield_2'], max: 50, o: { read: true } }], 'one search when every ticket fits');
  assert.deepStrictEqual(await sprintJira([]).api.ticketSprints('DEMO'), []);
});
test('ticketSprints: a sprint with hundreds of tickets hides no other: each search leaves out the sprints found', async () => {
  const many = (id, n) => Array.from({ length: n }, () => [inSprint(id)]);
  const { api, searches } = sprintJira([...many(42, 300), ...many(44, 60), [inSprint(43)]]);
  assert.deepStrictEqual((await api.ticketSprints('DEMO')).map((x) => x.id), [42, 44, 43]);
  assert.deepStrictEqual(searches().map((c) => c.jql.replace('project = "DEMO" AND sprint in openSprints()', '')), ['', ' AND sprint not in (42)', ' AND sprint not in (42, 44)']);
  // never without end: a page that names no new sprint is the last, and so is the tenth; what names no sprint is passed over
  const noSprint = [{ key: 'DEMO-1' }, { fields: { customfield_2: null } }, { fields: { customfield_2: [{ state: 'active', name: 'No id' }] } }];
  const odd = []; const same = createApi({ get: async () => FIELD_LIST, send: async (m, p, b) => { odd.push(b.jql); return { issues: [...noSprint, { fields: { customfield_2: [inSprint(42)] } }], nextPageToken: 't' }; } }, {});
  assert.deepStrictEqual((await same.ticketSprints('DEMO')).map((x) => x.id), [42]); assert.strictEqual(odd.length, 2);
  let n = 0; const endless = createApi({ get: async () => FIELD_LIST, send: async () => ({ issues: [{ fields: { customfield_2: [inSprint(++n)] } }], nextPageToken: 't' }) }, {});
  assert.strictEqual((await endless.ticketSprints('DEMO')).length, 10);
});
test('ticketSprints: null without Jira Software (no Sprint field), and nothing searched; the field is looked up once, again after a failure', async () => {
  const none = sprintJira([[inSprint(42)]], FIELD_LIST.slice(0, 3));
  assert.strictEqual(await none.api.ticketSprints('DEMO'), null); assert.deepStrictEqual(none.searches(), []);
  let fail = true;
  const r = sprintJira([[inSprint(42)]], () => { if (fail) throw new Error('offline'); return FIELD_LIST; });
  await assert.rejects(r.api.ticketSprints('DEMO'), /offline/);
  fail = false;
  await r.api.ticketSprints('DEMO'); await r.api.ticketSprints('OTH');
  assert.strictEqual(r.calls.filter((c) => c.p === '/rest/api/3/field').length, 2);
  assert.deepStrictEqual(r.searches().map((c) => c.jql.slice(0, 16)), ['project = "DEMO"', 'project = "OTH" ']);
});
test('versions of a project, read like any other call', async () => {
  const { api, calls } = mk([[
    { id: '10001', name: 'v1.0', released: true, archived: false, releaseDate: '2026-10-01', self: 'x' },
    { id: '10002', name: 'v1.1', released: false, archived: false },
  ]]);
  assert.deepStrictEqual(await api.versions('DEMO'), [
    { id: '10001', name: 'v1.0', released: true, archived: false, releaseDate: '2026-10-01' },
    { id: '10002', name: 'v1.1', released: false, archived: false, releaseDate: null },
  ]);
  assert.strictEqual(calls[0].p, '/rest/api/3/project/DEMO/versions');
  assert.strictEqual(calls[0].o, undefined, 'a plain read: a 401 refreshes the sign-in like any other');
});
test('remoteLinks maps object url and title', async () => {
  const { api, calls } = mk([[{ id: 1, object: { url: 'https://example.atlassian.net/wiki/x/AbCd', title: 'Demo Home' } }, { id: 2, object: { url: 'https://example.com/a' } }]]);
  assert.deepStrictEqual(await api.remoteLinks('DEMO-1'), [{ url: 'https://example.atlassian.net/wiki/x/AbCd', title: 'Demo Home' }, { url: 'https://example.com/a', title: 'https://example.com/a' }]);
  assert.strictEqual(calls[0].p, '/rest/api/3/issue/DEMO-1/remotelink');
});

const iso = (n) => new Date(Date.UTC(2026, 11, 1, 0, 0, n)).toISOString();
test('who keeps accountType and the 48px avatar', () => {
  const { who, person } = require('../src/api');
  assert.deepStrictEqual(who({ accountId: 'a1', displayName: 'Ana Lima', accountType: 'app', avatarUrls: { '48x48': 'https://x/48.png' } }),
    { accountId: 'a1', displayName: 'Ana Lima', accountType: 'app', avatar: 'https://x/48.png' });
  assert.deepStrictEqual(who({ accountId: 'a2', displayName: 'Ben Carter' }), { accountId: 'a2', displayName: 'Ben Carter', accountType: undefined, avatar: null });
  assert.strictEqual(who(null), null);
  assert.deepStrictEqual(person({ accountId: 'a1', displayName: 'Ana', accountType: 'app' }), { accountId: 'a1', displayName: 'Ana' });
});
test('commentsSince pages until older than since', async () => {
  const c = (id, n) => ({ id, author: { accountId: 'a1', displayName: 'Ana Lima', accountType: 'atlassian' }, created: iso(n), updated: iso(n), body: { type: 'doc' } });
  const p1 = Array.from({ length: 100 }, (_, i) => c(String(300 - i), 300 - i));
  const p2 = [c('200', 200), c('100', 100)];
  const { api, calls } = mk([{ comments: p1, total: 102 }, { comments: p2, total: 102 }, { comments: [], total: 102 }]);
  const got = await api.commentsSince('ACME-1', iso(150));
  assert.deepStrictEqual(calls.map((x) => x.q.startAt), [0, 100]);
  assert.strictEqual(calls[0].p, '/rest/api/3/issue/ACME-1/comment');
  assert.deepStrictEqual({ o: calls[0].q.orderBy, m: calls[0].q.maxResults }, { o: '-created', m: 100 });
  assert.strictEqual(got[0].id, '200'); assert.strictEqual(got[got.length - 1].id, '300');
  assert.ok(got.every((x, i) => i === 0 || got[i - 1].created <= x.created));
  assert.strictEqual(got[0].author.accountType, 'atlassian');
  const one = mk([{ comments: [c('5', 5)], total: 1 }]);
  assert.strictEqual((await one.api.commentsSince('ACME-1', iso(0))).length, 1); assert.strictEqual(one.calls.length, 1, 'no more pages');
});
test('changelog reads backwards from the last page', async () => {
  const e = (id, n) => ({ id: String(id), author: { accountId: 'a1', displayName: 'Ana Lima' }, created: iso(n),
    items: [{ field: 'assignee', from: 'x', to: 'y', fromString: 'X', toString: 'Y' }, { field: 'status', from: '1', to: '2', fromString: 'Open', toString: 'Done' }] });
  const last = Array.from({ length: 100 }, (_, i) => e(150 + i, 250 + i)); const mid = Array.from({ length: 100 }, (_, i) => e(50 + i, 100 + i));
  const { api, calls } = mk([{ values: [], total: 250 }, { values: last, total: 250 }, { values: mid, total: 250 }, { values: [], total: 250 }]);
  const got = await api.changelog('ACME-1', iso(150));
  assert.deepStrictEqual(calls.slice(1).map((c) => c.q.startAt), [150, 50]);
  assert.strictEqual(calls[1].p, '/rest/api/3/issue/ACME-1/changelog'); assert.strictEqual(calls[1].q.maxResults, 100);
  assert.strictEqual(got[0].created >= iso(150), true);
  assert.ok(got.every((x, i) => i === 0 || got[i - 1].created <= x.created));
  assert.deepStrictEqual(got[0].items, [{ field: 'assignee', from: 'x', to: 'y', toName: 'Y' }, { field: 'status', from: '1', to: '2', toName: 'Done' }]);
  assert.strictEqual(got[0].author.displayName, 'Ana Lima');
  const small = mk([{ values: [], total: 1 }, { values: [e(1, 1)], total: 1 }]); assert.strictEqual(small.api && (await small.api.changelog('ACME-1', iso(0))).length, 1);
  assert.strictEqual(small.calls[1].q.startAt, 0);
});
test("changelog: an item with no toString has toName null, not Object's own toString", async () => {
  const e = { id: '1', author: { accountId: 'a1' }, created: iso(1), items: [{ field: 'resolution', from: '10', to: null }] };
  const { api } = mk([{ values: [], total: 1 }, { values: [e], total: 1 }]);
  assert.deepStrictEqual((await api.changelog('ACME-1', iso(0)))[0].items, [{ field: 'resolution', from: '10', to: null, toName: null }]);
});
test('issueForNeeds asks for the needed fields and returns who for people', async () => {
  const raw = { key: 'ACME-1', id: '1', fields: { summary: 'S', created: iso(1), description: { type: 'doc' },
    creator: { accountId: 'c1', displayName: 'Ben Carter', accountType: 'atlassian', avatarUrls: { '48x48': 'u' } }, assignee: null,
    reporter: { accountId: 'r1', displayName: 'Ana Lima', accountType: 'atlassian' } } };
  const { api, calls } = mk([raw]);
  const i = await api.issueForNeeds('ACME-1');
  assert.deepStrictEqual(calls[0].q, { fields: 'summary,created,description,creator,assignee,reporter' });
  assert.strictEqual(i.reporter.accountId, 'r1');
  assert.strictEqual(i.key, 'ACME-1'); assert.strictEqual(i.assignee, null); assert.strictEqual(i.creator.avatar, 'u'); assert.deepStrictEqual(i.description, { type: 'doc' });
  const err = Object.assign(new Error('no'), { status: 403 });
  await assert.rejects(mk([() => { throw err; }]).api.issueForNeeds('ACME-1'), (x) => x === err);
});

test("attachments: a ticket's files; none is an empty list", async () => {
  const raw = (id, filename, mimeType, size) => ({ id, filename, mimeType, size, content: `https://example.atlassian.net/rest/api/3/attachment/content/${id}`, author: {} });
  const { api, calls } = mk([{ fields: { attachment: [raw('501', 'a b.png', 'image/png', 12), raw('502', 'c.pdf', 'application/pdf', 3)] } }, { fields: {} }, {}]);
  assert.deepStrictEqual(await api.attachments('ACME-1'), [{ id: '501', name: 'a b.png', type: 'image/png', size: 12 }, { id: '502', name: 'c.pdf', type: 'application/pdf', size: 3 }]);
  assert.deepStrictEqual([await api.attachments('ACME-2'), await api.attachments('ACME-3')], [[], []]);
  assert.deepStrictEqual(calls[0], { m: 'GET', p: '/rest/api/3/issue/ACME-1', q: { fields: 'attachment' } });
});
test("attachment and attachmentMedia: a file's bytes, and the id a text has it by, which only the address of its bytes tells", async () => {
  const id = '0a1B2d4e-1111-4222-8333-444455556666', other = 'ffffffff-1111-4222-8333-444455556666';
  const { api, calls } = mk([Buffer.from('png'), `https://media.example.net/file/${id}/binary?token=x&client=${other}&name=a.png`, `https://media.example.net/file/1/binary?client=${other}`, null]);
  assert.deepStrictEqual(await api.attachment('5/1', 99), Buffer.from('png'));
  assert.strictEqual(await api.attachmentMedia('5/1'), id.toLowerCase());
  assert.strictEqual(await api.attachmentMedia('502'), null, 'an id in the rest of the address is about something else');
  assert.strictEqual(await api.attachmentMedia('503'), null, 'the site gives the file itself');
  assert.deepStrictEqual(calls.slice(0, 2), [{ m: 'FILE', p: '/rest/api/3/attachment/content/5%2F1', o: { max: 99 } }, { m: 'AT', p: '/rest/api/3/attachment/content/5%2F1' }]);
});

test('changelog never reads an entry twice when the last page is short', async () => {
  const all = Array.from({ length: 250 }, (_, i) => ({ id: String(i), author: null, created: iso(i + 10), items: [] }));
  const pageOf = (_p, q) => ({ values: all.slice(q.startAt, q.startAt + q.maxResults), total: 250 });
  const { api } = mk([pageOf, pageOf, pageOf, pageOf]);
  const got = await api.changelog('ACME-1', iso(0));
  assert.deepStrictEqual(got.map((e) => e.id), all.map((e) => e.id));
});
test('changelog and commentsSince compare times, not strings, across offsets', async () => {
  const since = '2026-12-01T10:00:00.000+0000';
  const early = '2026-12-01T10:30:00.000+0100';   // 09:30Z: older than since, though greater as a string
  const late = '2026-12-01T10:30:00.000-0100';    // 11:30Z: newer
  const ch = mk([{ values: [], total: 2 }, { values: [{ id: '1', created: early, items: [] }, { id: '2', created: late, items: [] }], total: 2 }]);
  assert.deepStrictEqual((await ch.api.changelog('ACME-1', since)).map((e) => e.id), ['2']);
  const cm = mk([{ comments: [{ id: '2', created: late }, { id: '1', created: early }], total: 5 }]);
  assert.deepStrictEqual((await cm.api.commentsSince('ACME-1', since)).map((e) => e.id), ['2']);
  assert.strictEqual(cm.calls.length, 1, 'stops at the page that reaches back past since');
});
