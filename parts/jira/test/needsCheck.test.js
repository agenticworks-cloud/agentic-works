'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const { createNeedsCheck } = require('../src/needsCheck');
const { LOOK_BACK_MS } = require('../src/needsYou');

const ME = 'acc-me';
const T0 = Date.parse('2026-11-10T10:00:00Z');
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const at = (m) => iso(T0 + m * MIN);
let NOW = T0;

const doc = (...content) => ({ type: 'doc', version: 1, content });
const para = (...c) => ({ type: 'paragraph', content: c });
const text = (t) => ({ type: 'text', text: t });
const mention = (id) => ({ type: 'mention', attrs: { id, text: '@x' } });
const person = (accountId, displayName, accountType = 'atlassian') => ({ accountId, displayName, accountType, avatar: null });
const me = person(ME, 'Sean Me');
const ana = person('acc-ana', 'Ana Lima');
const ben = person('acc-ben', 'Ben Carter');
const PEOPLE = new Map([me, ana, ben].map((u) => [u.accountId, u]));

const fail = (status, name) => Object.assign(new Error('failed ' + status), { status, name: name || 'JiraError' });
const comment = (id, author, m, body = doc(para(text('plain words')))) => ({ id, author, created: at(m), updated: at(m), body });
const mentioning = (id, author, m) => comment(id, author, m, doc(para(text('can you check '), mention(ME))));
const ticket = (key, o = {}) => Object.assign({
  issue: { key, summary: 'Rotate the deploy keys', created: at(-30000), description: null, creator: ben, assignee: null },
  comments: [], changelog: [],
}, o);

/** A fake api: `tickets` by key (an Error throws), `hits(jql)` the keys a search returns (default: the comment search, all). */
function jira(tickets, o = {}) {
  const api = { jql: [], reads: [] };
  const t = (key) => { const x = tickets[key]; if (x instanceof Error) throw x; if (!x) throw fail(404); return x; };
  api.search = async (jql) => {
    api.jql.push(jql);
    const e = o.error && o.error(jql);
    if (e) throw e;
    return (o.hits ? o.hits(jql) : jql.startsWith('comment ~') ? Object.keys(tickets) : []).map((key) => ({ key }));
  };
  api.issueForNeeds = async (key) => { api.reads.push(key); return t(key).issue; };
  api.commentsSince = async (key, since) => {
    if (o.onComments) await o.onComments(key);
    return t(key).comments.filter((c) => Date.parse(c.created) >= Date.parse(since));
  };
  // what was asked of the history: [key, since]; entries at or after since, as api.js's changelog
  api.sinces = [];
  api.changelog = async (key, since) => { api.sinces.push([key, since]); return t(key).changelog.filter((e) => Date.parse(e.created) >= Date.parse(since)); };
  return api;
}

/** A fake Confluence: `search(cql)` the hits, `pages` pageId → its comments. */
function confluence(o = {}) {
  const conf = { cql: [], read: [], pages: o.pages || {} };
  conf.search = async (cql, { limit = 25, start = 0 } = {}) => {
    conf.cql.push(cql);
    const all = (o.search && o.search(cql)) || [];
    return { items: all.slice(start, start + limit), total: all.length };
  };
  conf.pageComments = async (id) => { conf.read.push(id); return conf.pages[id] || []; };
  conf.users = async (ids) => new Map(ids.filter((id) => PEOPLE.has(id)).map((id) => [id, PEOPLE.get(id)]));
  return conf;
}

const noWatch = () => ({ close() {}, on() {} });
const tmpDir = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jira-needs-check-')), 'jira', 'needs');
function setup(o = {}) {
  NOW = o.now || T0;
  const dir = o.dir || tmpDir();
  const store = createNeedsStore({ dir, watch: noWatch });
  const views = []; const logs = [];
  let confOn = o.confOn !== undefined ? o.confOn : true;
  const check = createNeedsCheck({ store, now: () => NOW, log: (e) => logs.push(e), onView: (v) => views.push(v), confluenceOn: () => confOn, counts: o.counts || null });
  check.show(ME);
  const s = { dir, store, check, views, logs, last: () => views[views.length - 1], setConf: (v) => { confOn = v; } };
  made.push(s);
  return s;
}
// a step that throws is logged and swallowed: no test passes on a throw it didn't expect
const made = [];
test.afterEach(() => {
  for (const s of made.splice(0)) if (!s.logsExpected) assert.deepStrictEqual(s.logs.map(String), []);
});
const alive = () => true;
const nameFolder = (dir, id) => fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ id }));
const files = (dir) => fs.readdirSync(dir).sort().map((n) => [n, fs.readFileSync(path.join(dir, n), 'utf8')]);

test('a mention found by the comment search lands a row and the badge', async () => {
  const s = setup();
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  assert.strictEqual(s.last().badge.value, 1);
  assert.strictEqual(s.last().badge.tooltip, '1 needs you: ACME-1');
  assert.strictEqual(s.last().rows[0].why, 'mention');
  assert.strictEqual(s.last().checked, true);
});

test('a ticket he reported, closed by someone else, is found by the reporter search and lands a row', async () => {
  const s = setup();
  const closed = ticket('OPS-7', {
    issue: { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me },
    comments: [comment('c1', ana, -10, doc(para(text('role created'))))],
    changelog: [{ id: 'h1', author: ana, created: at(-10), items: [
      { field: 'resolution', from: null, to: '10', toName: 'Done' }, { field: 'status', from: '1', to: '5', toName: 'Closed' }] }],
  });
  const his = { created: at(-30000), description: null, creator: me, assignee: ana, reporter: me };
  // closed with no comment (a form check's automation), and only commented on
  const quiet = ticket('OPS-8', { issue: { key: 'OPS-8', summary: 'Second request', ...his }, changelog: [{ id: 'h2', author: ben, created: at(-8), items: [
    { field: 'resolution', from: null, to: '7', toName: 'No longer applicable' }] }] });
  const talked = ticket('OPS-9', { issue: { key: 'OPS-9', summary: 'Third request', ...his }, comments: [comment('c9', ben, -6, doc(para(text('which account?'))))] });
  const api = jira({ 'OPS-7': closed, 'OPS-8': quiet, 'OPS-9': talked }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7', 'OPS-8', 'OPS-9'] : []) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  const first = Math.ceil(LOOK_BACK_MS / MIN) + 1;
  assert.ok(api.jql.includes(`reporter = currentUser() AND (assignee != currentUser() OR assignee is EMPTY) AND updated >= "-${first}m"`), api.jql.join('\n'));
  assert.deepStrictEqual(s.last().rows.map((r) => [r.id, r.why, r.by, r.text, r.status]), [
    ['OPS-9', 'comment', 'Ben Carter', 'which account?', undefined],
    ['OPS-8', 'closed', 'Ben Carter', '', 'No longer applicable'],
    ['OPS-7', 'closed', 'Ana Lima', 'role created', 'Closed (Done)']]);
  assert.strictEqual(s.last().badge.tooltip, '3 need you: OPS-9; OPS-8; OPS-7');
});

test("the closer's comment, made after a poll that saw the close: its text while the row is open, else a row of its own", async () => {
  const his = { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me };
  for (const clears of [false, true]) {
    const s = setup();
    const closed = ticket('OPS-7', { issue: his, changelog: [{ id: 'h1', author: ana, created: at(-2), items: [
      { field: 'resolution', from: null, to: '10', toName: 'Done' }, { field: 'status', from: '1', to: '5', toName: 'Closed' }] }] });
    const api = jira({ 'OPS-7': closed }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) });
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), [['closed', '']]);
    if (clears) s.check.clear('jira:OPS-7');
    // three minutes after the close; the next poll's own span starts a minute before the last one, after the close
    closed.comments.push(comment('c1', ana, 1, doc(para(text('role created, try it now')))));
    NOW = T0 + 2 * MIN;
    api.sinces.length = 0;
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(api.sinces, [['OPS-7', at(-2)]], 'the history is read back to the stored close');
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), [[clears ? 'comment' : 'closed', 'role created, try it now']]);
    // and what she adds then, still within the close's five minutes
    closed.comments.push(comment('c2', ana, 2.5, doc(para(text('you may have to sign in again')))));
    NOW = T0 + 4 * MIN;
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), [[clears ? 'comment' : 'closed', 'you may have to sign in again']]);
  }
});

test('what an automation says a second before it closes his ticket stays the text of the close', async () => {
  const s = setup();
  const bot = person('acc-bot', 'Automation', 'app');
  // no person's comment, so the record keeps the close alone: later reads start at the close, a second after the words
  const closed = ticket('OPS-7', {
    issue: { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me },
    comments: [comment('c1', bot, -2 - 1 / 60, doc(para(text('please use the request form'))))],
    changelog: [{ id: 'h1', author: bot, created: at(-2), items: [{ field: 'resolution', from: null, to: '7', toName: 'No longer applicable' }] }],
  });
  const api = jira({ 'OPS-7': closed }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) });
  const rows = () => s.last().rows.map((r) => [r.why, r.text]);
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(rows(), [['closed', 'please use the request form']], 'at the poll that finds it');
  NOW = T0 + 2 * MIN;
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(rows(), [['closed', 'please use the request form']], 'at the next poll');
  NOW = T0 + 15 * MIN;
  await s.check.sweep({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(rows(), [['closed', 'please use the request form']], 'at the sweep');
});

test("the assigner's comment from before the poll's own span is the assignment's text, unless one came with it", async () => {
  for (const withIt of [null, 'take this one, please']) {
    const s = setup();
    const given = ticket('ACME-1');
    let his = false;   // neither his nor his report until it is assigned to him: no search finds it before
    const api = jira({ 'ACME-1': given }, { hits: (q) => (his && q.startsWith('assignee =') ? ['ACME-1'] : []) });
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    given.comments.push(comment('c1', ben, 1, doc(para(text('by Friday, please')))));
    NOW = T0 + 4 * MIN;
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.strictEqual(s.last().count, 0);
    his = true;
    given.issue = Object.assign({}, given.issue, { assignee: me });
    given.changelog.push({ id: 'h1', author: ben, created: at(5), items: [{ field: 'assignee', from: null, to: ME }] });
    if (withIt) given.comments.push(comment('c2', ben, 5, doc(para(text(withIt)))));
    NOW = T0 + 6 * MIN;
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(api.sinces, [['ACME-1', at(3)]], 'the history is read for the span alone');
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), [['assigned', withIt || 'by Friday, please']]);
  }
});

test('a comment read only for what may have been said with a close or an assignment is no row', async () => {
  const s = setup();
  const issue = { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me };
  const start = -LOOK_BACK_MS / MIN;   // where Needs you starts: what was said before doesn't count
  const api = jira({ 'OPS-7': ticket('OPS-7', { issue, comments: [comment('c1', ana, start - 3)] }) }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
});

test('the description search refused with 400 is skipped and the rest still run', async () => {
  const s = setup();
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }, { error: (q) => (q.startsWith('description') ? fail(400) : null) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(api.jql.map((q) => q.split(' ')[0] + ' ' + q.split(' ')[1]),
    ['comment ~', 'description ~', 'assignee =', 'assignee =', 'assignee =', 'reporter =']);
  assert.strictEqual(s.last().count, 1);
  assert.strictEqual(s.store.polled().at, T0, 'the poll still ran to its end');
  NOW = T0 + 2 * MIN;
  api.jql.length = 0;
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.ok(api.jql.length === 5 && !api.jql.some((q) => q.startsWith('description')));
  assert.strictEqual(s.logs.length, 1, 'logged once');
  s.logsExpected = true;
});

test('a 429 stops the poll, leaves polled.json and records as they were, and rethrows', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  const before = files(s.dir);
  NOW = T0 + 2 * MIN;
  tickets['ACME-1'].comments.push(comment('c2', me, 1));
  const conf = confluence();
  const api = jira(tickets, { error: (q) => (q.startsWith('comment') ? fail(429) : null) });
  await assert.rejects(s.check.poll({ api, conf, meId: ME, alive }), (e) => e.status === 429);
  assert.deepStrictEqual(files(s.dir), before);
  assert.strictEqual(api.jql.length, 1, 'no search after the 429');
  assert.deepStrictEqual(conf.cql, []);
  // a fresh window whose first poll is stopped is still "Checking…"
  const f = setup();
  await assert.rejects(f.check.poll({ api: jira({}, { error: () => fail(0, 'Offline') }), conf: confluence(), meId: ME, alive }), (e) => e.name === 'Offline');
  assert.strictEqual(f.last().checked, false);
  assert.deepStrictEqual(f.store.polled(), { at: null, confAt: null });
});

test('a poll that ends sets polled to its start, and the next poll\'s JQL uses the shorter span', async () => {
  const s = setup();
  const api = jira({});
  const conf = confluence();
  await s.check.poll({ api, conf, meId: ME, alive });
  const first = Math.ceil(LOOK_BACK_MS / MIN) + 1;   // never older than the look-back's start
  assert.strictEqual(api.jql[0], `comment ~ currentUser() AND updated >= "-${first}m"`);
  assert.ok(api.jql.includes(`assignee = currentUser() AND assignee CHANGED AFTER "-${first}m"`));
  assert.ok(api.jql.includes(`assignee = currentUser() AND created >= "-${first}m"`));
  assert.ok(conf.cql.includes(`mention = currentUser() AND lastmodified >= now("-${first}m")`));
  assert.deepStrictEqual(s.store.polled(), { at: T0, confAt: T0 });
  NOW = T0 + 2 * MIN;
  api.jql.length = 0;
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.strictEqual(api.jql[0], 'comment ~ currentUser() AND updated >= "-4m"');
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 2 * MIN, confAt: T0 + 2 * MIN });
});

test('a stored mention the read no longer yields is dropped and the row goes', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  NOW = T0 + 2 * MIN;
  tickets['ACME-1'].comments = [];   // deleted; its time is before this poll's span, which the read still covers
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
  assert.deepStrictEqual(s.store.get('jira:ACME-1').dropped.sort(), ['comment:c1', 'mention:c1']);
});

test('on his ticket, a comment whose mention of him is edited out becomes a comment row', async () => {
  const s = setup();
  const mine = (comments) => ({ 'ACME-1': ticket('ACME-1', { comments, issue: Object.assign(ticket('ACME-1').issue, { assignee: me }) }) });
  await s.check.poll({ api: jira(mine([mentioning('c1', ben, -10)])), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().rows[0].why, 'mention');
  NOW = T0 + 2 * MIN;
  await s.check.poll({ api: jira(mine([comment('c1', ben, -10)])), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.store.get('jira:ACME-1').dropped, ['mention:c1']);
  assert.strictEqual(s.last().count, 1);
  assert.deepStrictEqual([s.last().rows[0].why, s.last().rows[0].by], ['comment', 'Ben Carter']);
});

test('a 500 on one ticket\'s read leaves polled, and the next poll\'s span still covers it', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.store.polled().at, T0);
  NOW = T0 + 2 * MIN;
  const broken = jira(tickets, { onComments: () => { throw fail(500); } });
  await s.check.poll({ api: broken, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0, confAt: T0 + 2 * MIN }, "Jira's stays; Confluence was read whole");
  assert.strictEqual(broken.jql.length, 6, 'the other searches still ran');
  s.logsExpected = true;
  NOW = T0 + 4 * MIN;
  const api = jira(tickets);
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.strictEqual(api.jql[0], 'comment ~ currentUser() AND updated >= "-6m"');
  assert.strictEqual(s.store.polled().at, T0 + 4 * MIN);
  // a 500 on a search leaves Jira's; one on his pages leaves Confluence's
  NOW = T0 + 6 * MIN;
  await s.check.poll({ api: jira(tickets, { error: (q) => (q.startsWith('assignee') ? fail(500) : null) }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 4 * MIN, confAt: T0 + 6 * MIN });
  const conf = confluence();
  conf.search = async () => { throw fail(500); };
  const t = setup();
  t.logsExpected = true;
  await t.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(t.store.polled(), { at: T0, confAt: null });
});

test('two windows: the slower window\'s older read brings no row back', async () => {
  const a = setup();
  const b = setup({ dir: a.dir });
  const fresh = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10), comment('c2', me, -5), mentioning('c3', ana, -2)] }) };
  const stale = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  // b has read the search and is reading the comments when a's newer poll ends
  const slow = jira(stale, { onComments: () => a.check.poll({ api: jira(fresh), conf: confluence(), meId: ME, alive }) });
  await b.check.poll({ api: slow, conf: confluence(), meId: ME, alive });
  const r = a.store.get('jira:ACME-1');
  assert.strictEqual(r.mention.id, 'c3', 'the newer mention a stored is not dropped by b\'s older read');
  assert.deepStrictEqual(r.dropped, []);
  a.check.render();
  assert.strictEqual(a.last().rows[0].by, 'Ana Lima');
  // and an answer a read is not undone by b's older read
  const answered = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10), mentioning('c3', ana, -2), comment('c4', me, -1)] }) };
  const before = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10), comment('c2', me, -5), mentioning('c3', ana, -2)] }) };
  const slow2 = jira(before, { onComments: () => a.check.poll({ api: jira(answered), conf: confluence(), meId: ME, alive }) });
  await b.check.poll({ api: slow2, conf: confluence(), meId: ME, alive });
  assert.strictEqual(b.last().count, 0);
});

test('a 404 takes the row out', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  NOW = T0 + 2 * MIN;
  tickets['ACME-1'] = fail(404);
  await s.check.poll({ api: jira(tickets, { hits: (q) => (q.startsWith('comment') ? ['ACME-1'] : []) }), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
  assert.strictEqual(s.store.get('jira:ACME-1').lostAt, iso(NOW));
});

test('answered and clear write only while the folder names the account shown', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  nameFolder(s.dir, 'acc-other');
  s.check.clear('jira:ACME-1');
  s.check.answered('jira', 'ACME-1', { comment: true });
  let r = s.store.get('jira:ACME-1');
  assert.strictEqual(r.clearedAt, null);
  assert.strictEqual(r.myComment, null);
  nameFolder(s.dir, ME);
  s.check.hide();
  s.check.clear('jira:ACME-1');
  assert.strictEqual(s.store.get('jira:ACME-1').clearedAt, null, 'nothing shows: nothing writes');
  s.check.show(ME);
  NOW = T0 + 5 * MIN;
  s.check.answered('jira', 'ACME-1', { comment: true });
  r = s.store.get('jira:ACME-1');
  assert.deepStrictEqual([r.myComment, r.myMove], [iso(NOW), iso(NOW)]);
  assert.strictEqual(s.last().count, 0);
  s.check.answered('jira', 'ACME-9', {});
  assert.strictEqual(s.store.get('jira:ACME-9'), null, 'no record: nothing to answer');
  // clear
  const t = setup();
  await t.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  t.check.clear('jira:ACME-1');
  assert.strictEqual(t.store.get('jira:ACME-1').clearedAt, at(-10));
  assert.strictEqual(t.last().count, 0);
});

test('a folder that names another account shows no rows; claim of a folder that names none empties it first', async () => {
  const s = setup();
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  nameFolder(s.dir, 'acc-other');
  s.check.render();
  assert.strictEqual(s.last().count, 0);
  assert.strictEqual(s.last().badge.value, 0);
  assert.strictEqual(s.check.claim(ME), false);
  const api = jira({ 'ACME-2': ticket('ACME-2', { comments: [mentioning('c9', ben, -1)] }) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(api.jql, [], 'another account\'s folder: no poll');
  assert.strictEqual(s.store.get('jira:ACME-2'), null);
  fs.rmSync(path.join(s.dir, 'account.json'));   // a stray record left in a folder that names no one
  assert.strictEqual(s.check.claim(ME), true);
  assert.strictEqual(s.store.accountId(), ME);
  assert.deepStrictEqual(s.store.records(), []);
  assert.strictEqual(s.check.claim(ME), true);
});

const pageHit = (by, o = {}) => Object.assign({ id: 'p1', type: 'page', title: 'Release checklist v8', pageId: 'p1', by: { accountId: by.accountId, displayName: by.displayName }, webUrl: 'https://example.atlassian.net/wiki/p1' }, o);

test('a Confluence page mention keeps its first time across polls', async () => {
  const s = setup();
  let editor = ben;
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [pageHit(editor)] : []) });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  assert.deepStrictEqual([s.last().rows[0].time, s.last().rows[0].by, s.last().rows[0].url], [iso(T0), 'Ben Carter', 'https://example.atlassian.net/wiki/p1']);
  NOW = T0 + 10 * MIN;
  editor = ana;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual([s.last().rows[0].time, s.last().rows[0].by], [iso(T0), 'Ben Carter']);
  // answered with a comment of his on the page
  conf.pages.p1 = [{ id: 'k1', authorId: ME, createdAt: at(11), adf: doc(para(text('done'))) }];
  NOW = T0 + 12 * MIN;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
});

test('a comment on someone else\'s page is not a row; on his page it is', async () => {
  const s = setup();
  const k = (id, pageId) => ({ id, type: 'comment', title: 'Re: x', pageId, by: { accountId: ben.accountId, displayName: ben.displayName }, webUrl: null });
  const conf = confluence({
    search: (q) => (q.startsWith('creator = currentUser()') ? [{ id: 'p1', type: 'page', title: 'Release checklist v8', pageId: 'p1', webUrl: 'https://example.atlassian.net/wiki/p1' }]
      : q.startsWith('type = comment') ? [k('k1', 'p1'), k('k2', 'p2')] : []),
    pages: { p1: [{ id: 'k1', authorId: ben.accountId, createdAt: at(-3), adf: doc(para(text('the sign-off line is missing'))) }], p2: [{ id: 'k2', authorId: ben.accountId, createdAt: at(-3), adf: doc(para(text('x'))) }] },
  });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(conf.read, ['p1']);
  assert.strictEqual(s.last().count, 1);
  const row = s.last().rows[0];
  assert.deepStrictEqual([row.id, row.why, row.title, row.text], ['p1', 'comment', 'Release checklist v8', 'the sign-off line is missing']);
  assert.ok(conf.cql.includes('type = comment AND creator != currentUser() AND created >= now("-10081m") order by created desc'));
});

test('a comment on a page he created since his pages were loaded: the list is loaded again in that poll', async () => {
  const s = setup();
  const page = (id) => ({ id, type: 'page', title: 'Page ' + id, pageId: id, webUrl: 'https://example.atlassian.net/wiki/' + id });
  const k = (id, pageId) => ({ id, type: 'comment', title: 'Re: x', pageId, by: { accountId: ben.accountId, displayName: ben.displayName }, webUrl: null });
  let mine = [page('p1')];
  let others = [];
  const conf = confluence({
    search: (q) => (q.startsWith('creator = currentUser()') ? mine : q.startsWith('type = comment') ? others : []),
    pages: { p2: [{ id: 'k2', authorId: ben.accountId, createdAt: at(3), adf: doc(para(text('looks good'))) }],
      p3: [{ id: 'k3', authorId: ben.accountId, createdAt: at(3), adf: doc(para(text('x'))) }] },
  });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(conf.cql.filter((q) => q.startsWith('creator')).length, 1);
  // he creates p2; Ben comments on it, and on someone else's p3, before the next sweep
  mine = [page('p2'), page('p1')];
  others = [k('k2', 'p2'), k('k3', 'p3')];
  NOW = T0 + 4 * MIN;
  conf.cql.length = 0;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(conf.cql.filter((q) => q === 'creator = currentUser() and type = page order by lastmodified desc').length, 1, 'loaded again, once');
  assert.deepStrictEqual(s.last().rows.map((r) => [r.key, r.why, r.by]), [['conf:p2', 'comment', 'Ben Carter']]);
  assert.deepStrictEqual(conf.read, ['p2'], "p3 isn't his");
  assert.strictEqual(s.store.polled().confAt, NOW);
  // a failing reload breaks the Confluence read: Confluence's since holds
  others = [k('k4', 'p4')];
  NOW = T0 + 6 * MIN;
  const search = conf.search;
  conf.search = async (q, o) => { if (q.startsWith('creator')) throw fail(500); return search(q, o); };
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 6 * MIN, confAt: T0 + 4 * MIN });
  s.logsExpected = true;
});

test('a page reached only through a comment mention takes the comment hit\'s url', async () => {
  const s = setup();
  const hit = { id: 'k5', type: 'comment', title: 'Re: Pager rules', pageId: 'p5', by: { accountId: ben.accountId, displayName: ben.displayName }, webUrl: 'https://example.atlassian.net/wiki/p5?focusedCommentId=k5' };
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [hit] : []),
    pages: { p5: [{ id: 'k5', authorId: ben.accountId, createdAt: at(-3), adf: doc(para(mention(ME))) }] } });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().rows[0].url, hit.webUrl);
});

test('confluence off: no CQL is sent and conf rows don\'t show', async () => {
  const s = setup();
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [pageHit(ben)] : []) });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  s.setConf(false);
  s.check.render();
  assert.strictEqual(s.last().count, 0);
  conf.cql.length = 0;
  NOW = T0 + 2 * MIN;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(conf.cql, []);
  await s.check.sweep({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(conf.cql, []);
});

test('sweep re-reads only the records whose row shows', async () => {
  const s = setup();
  const tickets = {
    'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }),
    'ACME-2': ticket('ACME-2', { comments: [mentioning('c2', ben, -10), comment('c3', me, -5)] }),
  };
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [pageHit(ben), pageHit(ben, { id: 'p2', pageId: 'p2' })]
    : q.startsWith('id = p1') ? [pageHit(ana)] : []),
    pages: { p2: [{ id: 'k1', authorId: ME, createdAt: at(1), adf: doc(para(text('done'))) }] } });
  await s.check.poll({ api: jira(tickets), conf, meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => r.id).sort(), ['ACME-1', 'p1']);
  NOW = T0 + 15 * MIN;
  const api = jira(tickets);
  conf.read.length = 0; conf.cql.length = 0;
  await s.check.sweep({ api, conf, meId: ME, alive });
  assert.deepStrictEqual(api.reads, ['ACME-1']);
  assert.deepStrictEqual(conf.read, ['p1']);
  assert.ok(conf.cql.includes('creator = currentUser() and type = page order by lastmodified desc'), 'his pages are fetched again at each sweep');
  // the sweep checks the body: the mention of him gone from p1, its row goes
  assert.ok(conf.cql.some((q) => q.includes('id = p1') || q.includes('id = "p1"')));
  assert.strictEqual(s.last().count, 2);
  conf.read.length = 0;
  const gone = confluence({ pages: conf.pages });
  await s.check.sweep({ api, conf: gone, meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => r.id), ['ACME-1']);
});

test('fromComments records what today\'s polls read, only while the folder names the account shown', async () => {
  const s = setup();
  s.check.claim(ME);
  s.check.fromComments({ key: 'ACME-5', summary: 'Pager rules', assignee: { accountId: ME } }, [mentioning('c5', ben, -1)], ME);
  assert.strictEqual(s.store.get('jira:ACME-5').mention.id, 'c5');
  s.check.fromComments({ key: 'ACME-6', summary: 'Quiet', assignee: null }, [comment('c6', ben, -1)], ME);
  assert.strictEqual(s.store.get('jira:ACME-6'), null, 'nothing that counts: no record');
  nameFolder(s.dir, 'acc-other');
  s.check.fromComments({ key: 'ACME-7', summary: 'X', assignee: null }, [mentioning('c7', ben, -1)], ME);
  assert.strictEqual(s.store.get('jira:ACME-7'), null);
});

test('alive() false stops a poll quietly: nothing more is written and polled stays', async () => {
  const s = setup();
  let live = true;
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }, { onComments: () => { live = false; } });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive: () => live });
  assert.strictEqual(s.store.get('jira:ACME-1'), null);
  assert.deepStrictEqual(s.store.polled(), { at: null, confAt: null });
  assert.strictEqual(s.last().checked, false);
});

test('a read that ends once alive() is false, well or badly, is the last one: nothing more is asked, logged or thrown', async () => {
  const s = setup({ counts: fakeCounts() });
  const two = Object.fromEntries(['ACME-1', 'ACME-2'].map((key, i) => [key, ticket(key, { comments: [mentioning('c' + i, ben, -10)] })]));
  await s.check.poll({ api: jira(two), conf: confluence(), meId: ME, alive });   // two rows, for the sweep to read again
  const polled = s.store.polled();
  NOW += MIN;
  for (const fails of [true, false]) {
    for (const [how, inConfluence] of [['poll'], ['sweep'], ['watched'], ['poll', true], ['sweep', true]]) {
      let live = true, asked = 0;
      const late = async () => { asked++; live = false; if (fails) throw fail(500); return inConfluence ? { items: [{}], total: 2 } : [{ key: 'ACME-1' }]; };
      const [api, conf] = inConfluence ? [jira({}), { search: late }] : [{ search: late, issueForNeeds: late, commentsSince: late, changelog: late }, null];
      await s.check[how]({ api, conf, meId: ME, alive: () => live });
      assert.deepStrictEqual([how, fails, asked, s.logs.map(String)], [how, fails, 1, []]);
    }
  }
  assert.deepStrictEqual([s.last().count, s.store.polled()], [2, polled]);
});

test('no Confluence for this sign-in (conf null): Jira alone is read, and a page row is left as it is', async () => {
  const s = setup();
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [pageHit(ben)] : []) });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  const page = s.store.get('conf:p1');
  NOW = T0 + 10 * MIN;
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, 5)] }) });
  await s.check.poll({ api, conf: null, meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => r.key), ['jira:ACME-1', 'conf:p1']);
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 10 * MIN, confAt: T0 }, "Jira's moves; Confluence wasn't read");
  await s.check.sweep({ api, conf: null, meId: ME, alive });
  assert.deepStrictEqual(s.store.get('conf:p1'), page, 'not read, not lost');
  assert.strictEqual(s.last().count, 2);
});

test('a poll without Confluence (still probing) lands Jira rows, moves Jira\'s since only, and marks the window checked', async () => {
  const s = setup();
  await s.check.poll({ api: jira({}), conf: null, meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0, confAt: null });
  assert.strictEqual(s.last().checked, true, 'the poll ended, with nothing to show');
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, 0)] }) });
  await s.check.poll({ api, conf: null, meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => r.key), ['jira:ACME-1'], 'the Jira row lands');
  // the probe answered: Confluence's first read starts from the look-back, and only it moves Confluence's since
  NOW = T0 + 2 * MIN;
  const conf = confluence({ search: () => [] });
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 2 * MIN, confAt: T0 + 2 * MIN });
  assert.ok(conf.cql.includes(`mention = currentUser() AND lastmodified >= now("-${Math.ceil(LOOK_BACK_MS / MIN) + 1}m")`));
});

test('Confluence keeps its own since: a poll without it moves only Jira\'s, and its next read covers the span it missed', async () => {
  const s = setup();
  const conf = confluence();
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0, confAt: T0 });
  NOW = T0 + 30 * MIN;
  await s.check.poll({ api: jira({}), conf: null, meId: ME, alive });   // unavailable
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 30 * MIN, confAt: T0 });
  s.setConf(false);
  NOW = T0 + 40 * MIN;
  conf.cql.length = 0;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });   // off
  assert.deepStrictEqual(conf.cql, []);
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 40 * MIN, confAt: T0 });
  s.setConf(true);
  NOW = T0 + 42 * MIN;
  const api = jira({});
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.strictEqual(api.jql[0], 'comment ~ currentUser() AND updated >= "-4m"', "Jira's span from its own since");
  assert.ok(conf.cql.includes('mention = currentUser() AND lastmodified >= now("-44m")'), "Confluence's from its own");
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 42 * MIN, confAt: T0 + 42 * MIN });
});

test('each span is at most 7 days back; the comments search reads newest first, and one cut short leaves Confluence\'s since', async () => {
  const s = setup();
  const first = confluence();
  await s.check.poll({ api: jira({}), conf: first, meId: ME, alive });
  assert.ok(first.cql.includes('creator = currentUser() and type = page order by lastmodified desc'), 'his pages, newest changed first');
  // VS Code closed for ten days: the polls read the last 7 days, not 10
  NOW = T0 + 10 * 24 * 60 * MIN;
  const week = Math.ceil(LOOK_BACK_MS / MIN) + 1;
  const api = jira({}); const conf = confluence();
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.strictEqual(api.jql[0], `comment ~ currentUser() AND updated >= "-${week}m"`);
  assert.ok(conf.cql.includes(`mention = currentUser() AND lastmodified >= now("-${week}m")`));
  assert.ok(conf.cql.includes(`type = comment AND creator != currentUser() AND created >= now("-${week}m") order by created desc`));
  const tenDays = NOW;
  assert.deepStrictEqual(s.store.polled(), { at: tenDays, confAt: tenDays });
  // more comments than are read: Confluence's since stays, so the next poll reads the span again
  const many = Array.from({ length: 201 }, (_, i) => ({ id: 'k' + i, type: 'comment', title: 'Re: x', pageId: 'px' + i, webUrl: null }));
  const busy = confluence({ search: (q) => (q.startsWith('type = comment') ? many : []) });
  NOW = tenDays + 2 * MIN;
  await s.check.poll({ api: jira({}), conf: busy, meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: tenDays + 2 * MIN, confAt: tenDays });
});

test('an assignment row leaves when someone else assigns the ticket away, at the sweep', async () => {
  const s = setup();
  const carl = person('acc-carl', 'Carl Doe');
  const t = ticket('ACME-1', { issue: Object.assign(ticket('ACME-1').issue, { assignee: me }),
    changelog: [{ id: 'h1', author: ana, created: at(0), items: [{ field: 'assignee', from: null, to: ME }] }] });
  NOW = T0 + MIN;
  await s.check.poll({ api: jira({ 'ACME-1': t }, { hits: (q) => (q.includes('assignee CHANGED') ? ['ACME-1'] : []) }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => [r.key, r.why]), [['jira:ACME-1', 'assigned']]);
  // 20 minutes later Ana gives it to Carl; no search returns a ticket that isn't his
  t.issue = Object.assign({}, t.issue, { assignee: carl });
  t.changelog.push({ id: 'h2', author: ana, created: at(20), items: [{ field: 'assignee', from: ME, to: carl.accountId }] });
  NOW = T0 + 28 * MIN;
  await s.check.poll({ api: jira({ 'ACME-1': t }, { hits: () => [] }), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 1, 'no poll sees it');
  NOW = T0 + 30 * MIN;
  const api = jira({ 'ACME-1': t }, { hits: () => [] });
  await s.check.sweep({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(api.sinces, [['ACME-1', at(0)]], 'the sweep reads the history back to the assignment');
  assert.strictEqual(s.last().count, 0);
});

test('signedIn: a sign-in made in this window owns the folder: another account\'s records go, the look-back starts again', async () => {
  const s = setup();
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  nameFolder(s.dir, 'acc-other');
  s.store.setPolled({ at: T0 + MIN, confAt: T0 + MIN });
  s.check.render();
  assert.strictEqual(s.last().count, 0, 'not his folder: nothing shows');
  assert.strictEqual(s.check.claim(ME), false);
  NOW = T0 + 5 * MIN;
  s.check.signedIn(ME);
  assert.strictEqual(s.store.accountId(), ME);
  assert.deepStrictEqual(s.store.records(), [], "the other account's records went");
  assert.deepStrictEqual(s.store.polled(), { at: null, confAt: null });
  assert.strictEqual(s.store.since(), NOW - LOOK_BACK_MS);
  await s.check.poll({ api: jira({ 'ACME-2': ticket('ACME-2', { comments: [mentioning('c2', ben, -1)] }) }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => r.key), ['jira:ACME-2']);
  s.check.signedIn(ME);
  assert.strictEqual(s.last().count, 1, 'his own folder: kept as it is');
});

// ---- the counts (note 610)
const fakeCounts = () => { const list = []; return { list, add: (n, k) => { list.push([n, k]); return true; }, once: () => true }; };

test('the rows drawn are counted in, and a row cleared or answered afterwards is counted as it left', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }),
    'ACME-2': ticket('ACME-2', { comments: [mentioning('c2', ana, -9)] }) });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(counts.list.map((c) => c[0]).sort(), ['jira.mention.in', 'jira.mention.in']);
  assert.deepStrictEqual(counts.list.map((c) => c[1]).sort(), [`jira:ACME-1|${at(-10)}`, `jira:ACME-2|${at(-9)}`]);
  counts.list.length = 0;
  s.check.clear('jira:ACME-1');
  s.check.answered('jira', 'ACME-2', { comment: true });
  assert.deepStrictEqual(counts.list.filter((c) => !c[0].endsWith('.in')).sort(), [
    ['jira.mention.answered', `jira:ACME-2|${at(-9)}`], ['jira.mention.cleared', `jira:ACME-1|${at(-10)}`]]);
});

test('without counts, or with no account shown, nothing is counted and nothing throws', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  s.check.hide();
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(counts.list, [], 'rows not shown: none counted');
  const plain = setup();
  await plain.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  await plain.check.watched({ api: jira({}), meId: ME, alive });
  assert.strictEqual(plain.last().count, 1);
});

const watchedApi = (tickets) => {
  const api = jira(tickets, { hits: (q) => (q.startsWith('watcher') ? Object.keys(tickets) : []) });
  const search = api.search;
  api.searches = [];
  api.search = async (jql, opts) => { api.searches.push([jql, opts]); return search(jql, opts); };
  return api;
};

test('watched counts a person\'s comment on a watched ticket, not his own, an app\'s, nor one that mentions him', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  const api = watchedApi({
    'ACME-1': ticket('ACME-1', { comments: [comment('c1', ben, -10), comment('c2', ana, -5), comment('c3', me, -4)] }),
    'ACME-2': ticket('ACME-2', { comments: [comment('c4', me, -3), comment('c5', person('acc-bot', 'Automation', 'app'), -3), mentioning('c6', ben, -2)] }),
    'ACME-3': ticket('ACME-3', { comments: [comment('c7', ben, -30)] }) });
  await s.check.watched({ api, meId: ME, alive });
  assert.deepStrictEqual(api.searches, [['watcher = currentUser() AND (assignee != currentUser() OR assignee is EMPTY) AND updated >= "-20m"',
    { fields: 'summary', max: 50 }]]);
  assert.deepStrictEqual(counts.list, [['jira.watched.comment', 'c1'], ['jira.watched.comment', 'c2'], ['jira.watched.ticket', 'ACME-1']]);
});

test('watched asks for the comments of the last 20 minutes', async () => {
  const s = setup({ counts: fakeCounts() });
  const api = watchedApi({ 'ACME-1': ticket('ACME-1') });
  const asked = [];
  const since = api.commentsSince;
  api.commentsSince = async (k, at0) => { asked.push([k, at0]); return since(k, at0); };
  await s.check.watched({ api, meId: ME, alive });
  assert.deepStrictEqual(asked, [['ACME-1', at(-20)]]);
});

test('two checks in one slot search once; the next slot searches again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jira-counts-'));
  const { createCounts } = require('../src/counts');
  const api = watchedApi({ 'ACME-1': ticket('ACME-1', { comments: [comment('c1', ben, -10)] }) });
  const a = createCounts({ dir, now: () => NOW }); const b = createCounts({ dir, now: () => NOW });
  const one = setup({ counts: a }); const two = setup({ counts: b });
  NOW = T0;
  // what the sweep does: the slot's first caller reads
  for (const [c, s] of [[a, one], [b, two], [a, one]]) {
    if (c.once('jira.watched.' + Math.floor(NOW / 900000))) await s.check.watched({ api, meId: ME, alive });
  }
  assert.strictEqual(api.searches.length, 1);
  NOW += 900000;
  if (a.once('jira.watched.' + Math.floor(NOW / 900000))) await one.check.watched({ api, meId: ME, alive });
  assert.strictEqual(api.searches.length, 2);
});

test('watched does nothing once alive() is false or the folder is another account\'s, and logs a throw without throwing', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  const api = watchedApi({ 'ACME-1': ticket('ACME-1', { comments: [comment('c1', ben, -10)] }) });
  await s.check.watched({ api, meId: ME, alive: () => false });
  nameFolder(s.dir, 'acc-other');
  await s.check.watched({ api, meId: ME, alive });
  assert.strictEqual(api.searches.length, 0);
  nameFolder(s.dir, ME);
  // alive() turns false during the search: stopped quietly, nothing counted
  let on = true;
  api.search = async () => { on = false; return [{ key: 'ACME-1' }]; };
  await s.check.watched({ api, meId: ME, alive: () => on });
  assert.deepStrictEqual(counts.list, []);
  // a throw is logged and ends it
  s.logsExpected = true;
  api.search = async () => { throw fail(500); };
  await s.check.watched({ api, meId: ME, alive });
  assert.strictEqual(s.logs.length, 1);
  assert.deepStrictEqual(counts.list, []);
});
