'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const { createNeedsCheck } = require('../src/needsCheck');
const { createApi } = require('../src/api');
const { LOOK_BACK_MS } = require('../src/needsYou');

const ME = 'acc-me';
const T0 = Date.parse('2026-11-10T10:00:00Z');
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const at = (m) => iso(T0 + m * MIN);
const from = (m) => at(m - 5);   // where a read starts that judges what came since m: what was said with a close or an assignment
let NOW = T0;

const doc = (...content) => ({ type: 'doc', version: 1, content });
const para = (...c) => ({ type: 'paragraph', content: c });
const text = (t) => ({ type: 'text', text: t });
const mention = (id) => ({ type: 'mention', attrs: { id, text: '@x' } });
const person = (accountId, displayName, accountType = 'atlassian') => ({ accountId, displayName, accountType, avatar: null });
const me = person(ME, 'Sean Me');
const ana = person('acc-ana', 'Ana Lima');
const ben = person('acc-ben', 'Ben Doe');
const PEOPLE = new Map([me, ana, ben].map((u) => [u.accountId, u]));

const fail = (status, name) => Object.assign(new Error('failed ' + status), { status, name: name || 'JiraError' });
const comment = (id, author, m, body = doc(para(text('plain words')))) => ({ id, author, created: at(m), updated: at(m), body });
const mentioning = (id, author, m) => comment(id, author, m, doc(para(text('can you check '), mention(ME))));
const ticket = (key, o = {}) => Object.assign({
  issue: { key, summary: 'Rotate the deploy keys', created: at(-30000), description: null, creator: ben, assignee: null },
  comments: [], changelog: [],
}, o);

/** A fake api: `tickets` by key (an Error throws), `hits(jql)` the keys a search returns. By default the comment search
 *  returns those with a comment that mentions him, as Jira's does, and the last search all the others, whoever's. */
function jira(tickets, o = {}) {
  const api = { jql: [], reads: [] };
  const t = (key) => { const x = tickets[key]; if (x instanceof Error) throw x; if (!x) throw fail(404); return x; };
  const finds = (key) => (!tickets[key].comments || tickets[key].comments.some((c) => JSON.stringify(c.body).includes(ME)) ? 'comment ~' : 'reporter =');
  api.search = async (jql) => {
    api.jql.push(jql);
    const e = o.error && o.error(jql);
    if (e) throw e;
    return (o.hits ? o.hits(jql) : Object.keys(tickets).filter((key) => jql.startsWith(finds(key)))).map((key) => ({ key }));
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
  const onView = (v) => { views.push(v); if (o.onView) o.onView(v); };
  let offNow = new Set(o.off);
  const check = createNeedsCheck({ store, now: () => NOW, log: (e) => logs.push(e), onView, confluenceOn: () => confOn, off: () => offNow,
    counts: o.counts || null });
  check.show(ME);
  const s = { dir, store, check, views, logs, last: () => views[views.length - 1], setConf: (v) => { confOn = v; },
    switchOff: (...rules) => { offNow = new Set(rules); check.render(); } };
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
    ['OPS-9', 'comment', 'Ben Doe', 'which account?', undefined],
    ['OPS-8', 'closed', 'Ben Doe', '', 'No longer applicable'],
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
    if (clears) s.check.clear('jira:OPS-7', at(-2));
    // three minutes after the close; the next poll's own span starts a minute before the last one, after the close
    closed.comments.push(comment('c1', ana, 1, doc(para(text('role created, try it now')))));
    NOW = T0 + 2 * MIN;
    api.sinces.length = 0;
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(api.sinces, [['OPS-7', from(-2)]], 'the history is read back to the stored close');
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
    assert.deepStrictEqual(api.sinces, [['ACME-1', from(3)]], 'the history is read for the span alone');
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), [['assigned', withIt || 'by Friday, please']]);
  }
});

test('a comment read only for what may have been said with a close or an assignment is no row', async () => {
  const issue = { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me };
  const start = -LOOK_BACK_MS / MIN;   // where Needs you starts: what was said before doesn't count
  for (const says of [comment, mentioning]) {
    const s = setup();
    const api = jira({ 'OPS-7': ticket('OPS-7', { issue, comments: [says('c1', ana, start - 3)] }) }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) });
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.strictEqual(s.last().count, 0);
  }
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

test('a 429 stops the poll, leaves read.json and records as they were, and rethrows', async () => {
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
  assert.deepStrictEqual([s.last().rows[0].why, s.last().rows[0].by], ['comment', 'Ben Doe']);
});

// ---- a record keeps one comment and one mention, the newest: what they stand in front of is read again once they go
const says = (id, author, m, t, ...more) => comment(id, author, m, doc(para(text(t), ...more)));
const START = -LOOK_BACK_MS / MIN;   // the look-back's start, for a folder made at T0, in minutes
/** His ticket (or the one `issue` makes it), polled at 0, 2 and 31: Ana asks at 1, and `later` comes at 30.5. This
 *  computer's clock is `behind` minutes behind Jira's. */
async function asked(later, o = {}) {
  const s = setup();
  const t = ticket('ACME-1', { issue: Object.assign(ticket('ACME-1').issue, { assignee: me }, o.issue) });
  const api = jira({ 'ACME-1': t }, o.api);
  const read = async (m, how = 'poll') => { NOW = T0 + (m - (o.behind || 0)) * MIN; api.sinces.length = 0; await s.check[how]({ api, conf: confluence(), meId: ME, alive }); };
  const rows = () => s.last().rows.map((r) => [r.why, r.by, r.text]);
  await read(0);
  if (o.before) t.comments.push(o.before);
  t.comments.push(o.question || says('c1', ana, 1, 'which account do you need?'));
  await read(2);
  await read(29);
  if (o.between) o.between(s, t);
  t.comments.push(later);
  await read(31);
  return { s, t, api, read, rows, remove: (id) => { t.comments = t.comments.filter((c) => c.id !== id); } };
}
const ANAS = ['comment', 'Ana Lima', 'which account do you need?'];

test('a question is back once the later comment that hid it is deleted, at a poll or at the sweep', async () => {
  for (const how of ['poll', 'sweep']) {
    const a = await asked(says('c2', ben, 30.5, 'oops, wrong ticket'));
    assert.deepStrictEqual(a.rows(), [['comment', 'Ben Doe', 'oops, wrong ticket']]);
    a.remove('c2');
    await a.read(46, how);
    assert.deepStrictEqual(a.rows(), [ANAS], how);
    assert.deepStrictEqual(a.s.store.get('jira:ACME-1').dropped.sort(), ['comment:c2', 'mention:c2']);
    // read again once, not at every read after it
    await a.read(48, how);
    assert.deepStrictEqual([a.rows(), a.api.sinces], [[ANAS], [['ACME-1', from(1)]]], how);
  }
});

test('a mention is back once the later one that hid it is deleted, or edited out, at a poll or at the sweep', async () => {
  const first = says('c1', ana, 1, 'which account? ', mention(ME));
  const carl = person('acc-carl', 'Carl Doe');
  for (const [edited, how] of [[false, 'poll'], [true, 'poll'], [false, 'sweep'], [true, 'sweep']]) {
    // neither his nor his report: only a mention counts
    const a = await asked(says('c2', ben, 30.5, 'and which role? ', mention(ME)), { question: first, issue: { assignee: carl, reporter: carl } });
    assert.deepStrictEqual(a.rows(), [['mention', 'Ben Doe', 'and which role? @x']]);
    a.remove('c2');
    if (edited) a.t.comments.push(says('c2', ben, 30.5, 'and which role?'));
    await a.read(46, how);
    assert.deepStrictEqual(a.rows(), [['mention', 'Ana Lima', 'which account? @x']], `${edited ? 'edited out' : 'deleted'}, ${how}`);
  }
});

test("an app's comment kept as a person's hides no question for good", async () => {
  const bot = person('acc-bot', 'Automation', 'app');
  const a = await asked(says('c2', bot, 30.5, 'four hours left'));
  assert.deepStrictEqual(a.rows(), [ANAS]);
  // a window on an older version: its reads for the tree don't say who is an app
  a.s.store.put({ key: 'jira:ACME-1', comment: { id: 'c2', time: at(30.5), by: 'Automation', byId: 'acc-bot', avatar: null, text: 'four hours left', where: 'comment' } });
  await a.read(33);
  assert.deepStrictEqual(a.rows(), [ANAS]);
  assert.deepStrictEqual(a.s.store.get('jira:ACME-1').dropped, ['comment:c2']);
});

test("the tree's and the tabs' reads leave an app's comment out, and keep the photo", async () => {
  const s = setup();
  s.check.claim(ME);
  const raw = (id, u, m, t) => ({ id, author: { accountId: u.accountId, displayName: u.displayName, accountType: u.accountType, avatarUrls: { '48x48': 'https://example.com/' + u.accountId + '.png' } }, created: at(m), updated: at(m), body: doc(para(text(t), mention(ME))) });
  const bot = person('acc-bot', 'Automation', 'app');
  const http = { get: async () => ({ comments: [raw('c2', bot, -1, 'four hours left '), raw('c1', ana, -9, 'which account? ')], total: 2 }) };
  const { comments } = await createApi(http, {}).comments('ACME-5');
  s.check.fromComments({ key: 'ACME-5', summary: 'Pager rules', assignee: { accountId: ME } }, comments, ME);
  const r = s.store.get('jira:ACME-5');
  assert.deepStrictEqual([r.comment.id, r.mention.id, r.mention.avatar], ['c1', 'c1', 'https://example.com/acc-ana.png']);
});

test('what was said before is read back to what he last answered or cleared, and no further', async () => {
  const oops = says('c2', ben, 30.5, 'oops, wrong ticket');
  // [what he did, how far the second read goes, what shows then]
  const cases = [
    ['nothing', {}, START, [ANAS]],
    ['commented before she asked', { before: comment('m1', me, 0.5) }, 0.5, [ANAS]],
    ['commented after', { between: (s) => s.store.put({ key: 'jira:ACME-1', myComment: at(20) }) }, 20, []],
    ['cleared it', { between: (s) => s.check.clear('jira:ACME-1', at(1)) }, 1, []],
    ['lost sight of the ticket', { between: (s) => s.store.put({ key: 'jira:ACME-1', lostAt: at(25) }) }, 25, []],
  ];
  for (const [did, o, since, rows] of cases) {
    const a = await asked(oops, o);
    assert.deepStrictEqual(a.rows(), [['comment', 'Ben Doe', 'oops, wrong ticket']], did);
    a.remove('c2');
    await a.read(33);
    assert.deepStrictEqual([a.rows(), a.api.sinces], [rows, [['ACME-1', from(30)], ['ACME-1', from(since)]]], did);
  }
  // he answered it all in this very read, or cleared the deleted one: there is nothing to read again
  const answered = await asked(oops);
  answered.remove('c2');
  answered.t.comments.push(comment('m2', me, 32));
  await answered.read(33);
  assert.deepStrictEqual([answered.rows(), answered.api.sinces], [[], [['ACME-1', from(30)]]]);
  const cleared = await asked(oops);
  cleared.s.check.clear('jira:ACME-1', at(30.5));
  cleared.remove('c2');
  await cleared.read(33);
  assert.deepStrictEqual([cleared.rows(), cleared.api.sinces], [[], [['ACME-1', from(30)]]]);
  // nor when this read has an older one already, or began no later than what he last cleared
  const nearer = await asked(oops, { between: (s, t) => t.comments.push(says('c4', ana, 30.2, 'and by when?')) });
  nearer.remove('c2');
  await nearer.read(33);
  assert.deepStrictEqual([nearer.rows(), nearer.api.sinces], [[['comment', 'Ana Lima', 'and by when?']], [['ACME-1', from(30)]]]);
  const there = await asked(oops, { between: (s) => s.store.put({ key: 'jira:ACME-1', clearedAt: at(30) }) });
  there.remove('c2');
  await there.read(33);
  assert.deepStrictEqual([there.rows(), there.api.sinces], [[], [['ACME-1', from(30)]]]);
});

test("what was said before the ticket became his isn't back with it", async () => {
  const carl = 'acc-carl';
  // Ben comments while it is Carl's; he takes it himself, which is no row and leaves no record; then Ana asks
  const s = setup();
  const t = ticket('ACME-1', { issue: Object.assign(ticket('ACME-1').issue, { assignee: person(carl, 'Carl Doe') }), comments: [says('c0', ben, 1, 'for Carl')] });
  let his = false;
  const api = jira({ 'ACME-1': t }, { hits: (q) => (his && q.startsWith('assignee =') ? ['ACME-1'] : []) });
  const read = async (m) => { NOW = T0 + m * MIN; await s.check.poll({ api, conf: confluence(), meId: ME, alive }); };
  await read(0);
  await read(4);
  his = true;
  t.issue = Object.assign({}, t.issue, { assignee: me });
  t.changelog.push({ id: 'h1', author: me, created: at(10), items: [{ field: 'assignee', from: carl, to: ME }] });
  await read(11);
  assert.strictEqual(s.store.get('jira:ACME-1'), null);
  await read(30);
  t.comments.push(says('c1', ana, 30.5, 'oops, wrong ticket'));
  await read(31);
  assert.deepStrictEqual(s.last().rows.map((r) => r.by), ['Ana Lima']);
  t.comments.pop();
  await read(33);
  assert.deepStrictEqual(s.last().rows, []);
});

test('a second read that fails takes nothing out: the next poll reads it all again', async () => {
  let n = 0, failing = false;
  const a = await asked(says('c2', ben, 30.5, 'oops, wrong ticket'), { api: { onComments: () => { if (failing && ++n === 2) throw fail(500); } } });
  const before = a.s.store.get('jira:ACME-1');
  a.remove('c2');
  failing = true;
  await a.read(33);
  assert.strictEqual(n, 2, 'the second read was made');
  assert.deepStrictEqual(a.s.store.get('jira:ACME-1'), before);
  assert.strictEqual(a.s.store.polled().at, T0 + 31 * MIN);
  assert.strictEqual(a.s.logs.length, 1);
  a.s.logsExpected = true;
  failing = false;
  await a.read(35);
  assert.deepStrictEqual(a.rows(), [ANAS]);
});

test("a question is back once his move answers the close, and the closer's words, that hid it", async () => {
  for (const reopens of [true, false]) {
    const a = await asked(says('c2', ben, 30.5, 'no answer, so I am closing it'), { issue: { assignee: ben, reporter: me } });
    a.t.comments.push(says('c4', ben, 31.5, 'ask again if you need it'));
    a.t.changelog.push({ id: 'h1', author: ben, created: at(30.4), items: [{ field: 'resolution', from: null, to: '10', toName: 'Done' }] });
    await a.read(32);
    assert.deepStrictEqual(a.rows(), [['closed', 'Ben Doe', 'ask again if you need it']]);
    // he says nothing new, and that answers Ben, not Ana: he reopens it, or corrects a comment of his in the ticket's
    // tab, which the history never has
    if (reopens) a.t.changelog.push({ id: 'h2', author: me, created: at(33), items: [{ field: 'resolution', from: '10', to: null, toName: null }] });
    else {
      NOW = T0 + 33 * MIN;
      a.s.check.answered('jira', 'ACME-1', { comment: false });
      assert.deepStrictEqual(a.rows(), [], "Ben's row goes at once, and what he said with the close doesn't take its place");
    }
    await a.read(34);
    assert.deepStrictEqual(a.rows(), [ANAS], reopens ? 'reopened' : 'corrected');
    // the tree's read of the same comments, without the history, puts neither of Ben's back in front
    a.s.check.fromComments(a.t.issue, a.t.comments, ME);
    a.s.check.render();
    assert.deepStrictEqual(a.rows(), [ANAS], reopens ? 'reopened' : 'corrected');
    // answered with a comment, it goes
    a.t.comments.push(comment('m1', me, 35));
    await a.read(36);
    assert.deepStrictEqual(a.rows(), []);
  }
});

// what a ticket's history can have, m minutes after T0
const entry = (id, author, m, ...items) => ({ id, author, created: at(m), items });
const closes = (id, author, m) => entry(id, author, m, { field: 'resolution', from: null, to: '10', toName: 'Done' });
const opens = (id, author, m) => entry(id, author, m, { field: 'resolution', from: '10', to: null, toName: null });
const labels = (id, author, m) => entry(id, author, m, { field: 'labels', from: '', to: 'infra' });
// a ticket he reported, Ben's to do; and what the rows say after a poll or a sweep, m minutes after T0
const filed = (people, more) => ticket('OPS-7', Object.assign({ issue: Object.assign({ key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ben, reporter: me }, people) }, more));
const reader = (s, api) => async (m, how = 'poll') => { NOW = T0 + m * MIN; await s.check[how]({ api, conf: confluence(), meId: ME, alive }); return s.last().rows.map((r) => [r.why, r.text]); };

test('what Ben asks once his close is answered stays until he is answered with a comment', async () => {
  const s = setup();
  const t = filed();
  const read = reader(s, jira({ 'OPS-7': t }));
  await read(0);
  t.changelog.push(closes('h1', ben, 8));
  assert.deepStrictEqual(await read(8.5), [['closed', '']]);
  t.changelog.push(opens('h2', me, 9));
  assert.deepStrictEqual(await read(10.5), []);
  t.comments.push(says('c1', ben, 11, 'ok, so which account?'));   // within five minutes of his close
  assert.deepStrictEqual(await read(12.5), [['comment', 'ok, so which account?']]);
  await read(60);
  t.changelog.push(labels('h3', me, 70));
  for (const [m, how] of [[71, 'poll'], [86, 'sweep'], [90, 'poll']]) assert.deepStrictEqual(await read(m, how), [['comment', 'ok, so which account?']], how + ' at ' + m);
  t.comments.push(comment('m1', me, 91));
  assert.deepStrictEqual(await read(92), []);
});

test("a change of his answers what was there when he made it; the next one doesn't go back for what came since", async () => {
  // Ben closes a ticket he reported, or gives him one; he corrects a comment of his in the ticket's tab, which Jira's
  // history never has; Ben asks, within five minutes of his own change; then he changes something else
  const ASKS = [['comment', 'ok, so which account?']];
  const makes = [
    ['closed', { assignee: ben, reporter: me }, closes('h1', ben, 8)],
    ['assigned', { assignee: me, reporter: ben }, entry('h1', ben, 8, { field: 'assignee', from: 'acc-ben', to: ME })],
  ];
  for (const [row, people, change] of makes) {
    for (const [when, next] of [['an hour later', 70], ['before the next poll', 12]]) {
      for (const where of ['in Jira', 'in the tab']) {
        const what = `${row}, then ${where} ${when}`;
        const s = setup();
        const t = filed(people);
        const read = reader(s, jira({ 'OPS-7': t }));
        const corrects = (m) => { NOW = T0 + m * MIN; s.check.answered('jira', 'OPS-7'); };
        await read(0);
        t.changelog.push(change);
        assert.deepStrictEqual(await read(8.5), [[row, '']], what);
        corrects(9);
        if (next > 12) assert.deepStrictEqual(await read(10.5), [], what);
        t.comments.push(says('c1', ben, 11, 'ok, so which account?'));
        if (next > 12) assert.deepStrictEqual(await read(11.5), ASKS, what);
        if (where === 'in Jira') t.changelog.push(labels('h3', me, next)); else corrects(next);
        for (const [m, how] of [[1, 'poll'], [16, 'sweep'], [20, 'poll']]) assert.deepStrictEqual(await read(next + m, how), ASKS, `${what}: the ${how} ${m} minutes after`);
        t.comments.push(comment('m1', me, next + 21));
        assert.deepStrictEqual(await read(next + 22), [], what);
      }
    }
  }
});

test('what Ben asks behind a mention is still there when the mention goes', async () => {
  const ASKS = [['comment', 'ok, so which account?']];
  for (const gone of [30, 20.5]) {
    const s = setup();
    const t = filed({}, { changelog: [closes('h1', ben, 8)], comments: [mentioning('c0', ana, 8.2), says('c1', ben, 8.5, 'ok, so which account?')] });
    const read = reader(s, jira({ 'OPS-7': t }));
    assert.deepStrictEqual(await read(9), ASKS);
    // his label answers the close, which Ana's mention is in front of; she takes that back later, or before the next poll
    t.changelog.push(labels('h2', me, 20));
    if (gone > 21) assert.deepStrictEqual(await read(21), ASKS);
    t.comments.shift();
    for (const [m, how] of [[1, 'poll'], [16, 'sweep']]) assert.deepStrictEqual(await read(gone + m, how), ASKS, `gone at ${gone}: ${how}`);
  }
});

test("what Ben asks behind another's comment is still there when that goes, though a change of his answered his close", async () => {
  // Ben closes it and asks, or gives it to him and asks; Ana says something before the next poll: hers is the row
  const makes = [[{ assignee: ben, reporter: me }, closes('h1', ben, 8)], [{ assignee: me, reporter: ben }, entry('h1', ben, 8, { field: 'assignee', from: 'acc-ben', to: ME })]];
  const GREEN = [['comment', 'the build is green']], ASKS = [['comment', 'which account?']];
  for (const [people, change] of makes) {
    for (const where of ['in Jira', 'in the tab']) {
      for (const gone of [30, 20.5]) {   // she deletes it later, or before the next poll
        const what = `${change.items[0].field}, moved ${where}, hers gone at ${gone}`;
        const s = setup();
        const t = filed(people, { changelog: [change], comments: [says('c1', ben, 8.5, 'which account?'), says('c2', ana, 9, 'the build is green')] });
        const read = reader(s, jira({ 'OPS-7': t }));
        assert.deepStrictEqual(await read(10), GREEN, what);
        t.changelog.push(labels('h2', me, 20));
        if (where === 'in the tab') { NOW = T0 + 20 * MIN; s.check.answered('jira', 'OPS-7'); }
        if (gone > 21) assert.deepStrictEqual(await read(21), GREEN, what);
        t.comments.pop();
        for (const [m, how] of [[1, 'poll'], [16, 'sweep'], [20, 'poll']]) assert.deepStrictEqual(await read(gone + m, how), ASKS, `${what}: the ${how} ${m} minutes after`);
        t.comments.push(comment('m1', me, gone + 21));
        assert.deepStrictEqual(await read(gone + 22), [], what);
      }
    }
  }
});

test("what waits on his report still does after a while as another's", async () => {
  const carl = person('acc-carl', 'Carl Doe');
  const waiting = [
    ['a question', [['comment', 'which region?']], () => ({ comments: [says('c1', ben, 5, 'which region?')] })],
    ['a close', [['closed', 'done, the key is live']], () => ({ comments: [says('c1', ben, 4.9, 'done, the key is live')], changelog: [closes('h1', ben, 5)] })],
  ];
  for (const [what, rows, more] of waiting) {
    // [who changes the reporter, and back; at what minutes; whether a read comes in between, and finds it Carl's]
    for (const [who, away, back, between] of [[ana, 100, 101, false], [me, 100, 101, false], [ana, 100, 201, true], [ana, 100, 201, false]]) {
      const say = `${what}, Carl's from ${away} to ${back} by ${who.displayName}${between ? ', and read then' : ''}`;
      const s = setup();
      const t = filed({}, more());
      const read = reader(s, jira({ 'OPS-7': t }));
      const hands = (m, to) => { t.changelog.push(entry('to' + m, who, m, { field: 'reporter', from: t.issue.reporter.accountId, to: to.accountId })); t.issue = Object.assign({}, t.issue, { reporter: to }); };
      assert.deepStrictEqual(await read(6), rows, say);
      hands(away, carl);
      if (between) for (const how of ['poll', 'sweep']) assert.deepStrictEqual(await read(117, how), [], say);
      hands(back, me);
      // his own change of the reporter answers a close, as any change of his does
      const left = who === me && what === 'a close' ? [] : rows;
      for (const [m, how] of [[1, 'poll'], [16, 'sweep'], [20, 'poll']]) assert.deepStrictEqual(await read(back + m, how), left, `${say}: the ${how} ${m} minutes after`);
      t.changelog.push(labels('h9', me, back + 30));
      assert.deepStrictEqual(await read(back + 31), what === 'a close' ? [] : rows, say + ', then his label');
    }
  }
});

const CARL = person('acc-carl', 'Carl Doe');
/** His report with Ben's question of minute 5, read at 6. `hands` makes someone else its reporter, `tree` is the tree's read. */
async function asksOnHis() {
  const s = setup();
  const t = filed({}, { comments: [says('c1', ben, 5, 'which region?')], changelog: [] });
  const api = jira({ 'OPS-7': t }), read = reader(s, api);
  assert.deepStrictEqual(await read(6), [['comment', 'which region?']]);
  return { s, t, api, read,
    hands: (m, to) => { t.changelog.push(entry('to' + m, ana, m, { field: 'reporter', from: t.issue.reporter.accountId, to: to.accountId })); t.issue = Object.assign({}, t.issue, { reporter: to }); },
    tree: (m) => { NOW = T0 + m * MIN; s.check.fromComments(t.issue, t.comments, ME); s.check.render(); } };
}

test("nor is it lost behind what others say while it is another's, or since", async () => {
  // a record keeps the newest comment alone, so a read from there on sees Carl's turn, and not that it was his before
  const ASKS = [['comment', 'which region?']], TO_CARL = [['comment', 'Carl, any news?']], SINCE = [['comment', 'can you look?']];
  // which read finds the newer one first: Jira's history comes with the sweep, and not with the tree's read
  for (const how of ['the sweep', "the tree's read"]) {
    // whether a sweep had found the ticket Carl's before that, and whether another came once it was his again
    for (const [seen, more] of [[false, false], [true, false], [false, true], [true, true]]) {
      const say = how + (seen ? ", once a sweep has found it Carl's" : '') + (more ? ', and one since' : '');
      const { s, t, api, read, hands, tree } = await asksOnHis();
      const histories = async (m) => { const had = api.sinces.length; await read(m); return api.sinces.length - had; };
      hands(100, CARL);
      if (seen) assert.deepStrictEqual(await read(105, 'sweep'), [], say);
      t.comments.push(says('c2', ana, 110, 'Carl, any news?'));
      if (how === 'the sweep') await read(117, 'sweep'); else tree(111);
      assert.deepStrictEqual(s.last().rows, [], say);
      await read(200);
      // his again: the newest is in front, and those behind it are there once it goes
      hands(200.9, me);
      if (more) { t.comments.push(says('c4', ben, 201.5, 'can you look?')); tree(201.6); }
      // the poll that covers that change reads the ticket further back, and the next one doesn't
      assert.deepStrictEqual([await histories(202), await histories(204)], [2, 1], say);
      for (const [m, by] of [[206, 'poll'], [217, 'sweep']]) assert.deepStrictEqual(await read(m, by), more ? SINCE : TO_CARL, `${say}: the ${by} at ${m}`);
      if (more) {
        t.comments.pop();
        assert.deepStrictEqual(await read(232, 'sweep'), TO_CARL, say + ', the last deleted');
      }
      t.comments.pop();
      assert.deepStrictEqual(await read(247, 'sweep'), ASKS, say + ", Ana's deleted");
      t.comments.push(comment('m1', me, 250));
      assert.deepStrictEqual(await read(251), [], say + ', answered');
    }
  }
});

test('a ticket that is his report again is read further back, whatever its newest comment was before the read', async () => {
  const { t, read, hands, tree } = await asksOnHis();
  hands(100, CARL);
  await read(117, 'sweep');
  await read(200);
  // Ana's is to Carl, a moment before it is his again; Ben's, which the tree's read finds, is deleted before the poll
  t.comments.push(says('c2', ana, 200.5, 'Carl, any news?'));
  hands(201, me);
  t.comments.push(says('c4', ben, 201.2, 'sorry, wrong ticket'));
  tree(201.3);
  t.comments.pop();
  assert.deepStrictEqual(await read(202), [['comment', 'Carl, any news?']]);
  t.comments.pop();
  assert.deepStrictEqual(await read(217, 'sweep'), [['comment', 'which region?']]);
});

test("what waits on his report still does after it was another's twice", async () => {
  const { t, read, hands, tree } = await asksOnHis();
  hands(20, CARL);
  t.comments.push(says('c2', ana, 60, 'Carl, any news?'));
  tree(61);
  await read(99);
  hands(100, me);
  // the poll's own span shows that it became his at 100, no more; Ben's new one is in front
  t.comments.push(says('c4', ben, 100.5, 'can you look?'));
  tree(100.6);
  assert.deepStrictEqual(await read(101), [['comment', 'can you look?']]);
  // Carl's again, and Ben's is deleted meanwhile; then his a third time
  hands(120, CARL);
  t.comments.pop();
  assert.deepStrictEqual(await read(135, 'sweep'), []);
  await read(149);
  hands(150, me);
  assert.deepStrictEqual(await read(151), [['comment', 'Carl, any news?']]);
  t.comments.pop();
  assert.deepStrictEqual(await read(166, 'sweep'), [['comment', 'which region?']]);
});

test('a ticket that has just become his report is read whole, whatever was said to its last reporter', async () => {
  const s = setup();
  const t = filed({ reporter: CARL }, { comments: [], changelog: [] });
  const api = jira({ 'OPS-7': t }), read = reader(s, api);
  await read(0);
  t.comments.push(says('c1', ben, 1, 'Carl, which region?'));
  t.changelog.push(entry('h1', ana, 1.5, { field: 'reporter', from: 'acc-carl', to: ME }));
  t.issue = Object.assign({}, t.issue, { reporter: me });
  assert.deepStrictEqual(await read(2), []);
  // read further back too, for what waited on him before Carl's turn: nothing did; and the next poll starts from this one
  assert.deepStrictEqual([api.sinces.length, s.store.polled().at, s.store.get('jira:OPS-7').reporterAt], [3, T0 + 2 * MIN, at(1.5)]);
  t.comments.push(says('c2', ben, 3, 'can you look?'));
  assert.deepStrictEqual(await read(4), [['comment', 'can you look?']]);
});

test('a ticket that has become his report is read further back then, not at each read from then on', async () => {
  // a change in the minute before a poll begins is the next one's to cover too
  for (const [became, reads] of [[99.9, [2, 1, 1, 1]], [100.5, [2, 2, 1, 1]]]) {
    // Ana's mention is a row all along, so that each sweep reads the ticket too; its newest comment is one to Carl
    const s = setup();
    const t = filed({ reporter: CARL }, { comments: [mentioning('c0', ana, 1), says('c1', ben, 5, 'Carl, which region?')], changelog: [] });
    const api = jira({ 'OPS-7': t }), read = reader(s, api);
    const histories = async (m, how) => { const had = api.sinces.length; await read(m, how); return api.sinces.length - had; };
    assert.deepStrictEqual([await histories(6), await histories(21, 'sweep')], [1, 1]);
    t.changelog.push(entry('h1', ana, became, { field: 'reporter', from: 'acc-carl', to: ME }));
    t.issue = Object.assign({}, t.issue, { reporter: me });
    assert.deepStrictEqual([await histories(101), await histories(103), await histories(118, 'sweep'), await histories(120)], reads, 'since ' + became);
    // nor when it goes to another
    t.changelog.push(entry('h2', ana, 130, { field: 'reporter', from: ME, to: 'acc-carl' }));
    t.issue = Object.assign({}, t.issue, { reporter: CARL });
    assert.strictEqual(await histories(131), 1);
    assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.by]), [['mention', 'Ana Lima']]);
  }
});

test('what others do on his report is a row once it is his again, though it was handed on before any read here saw that', async () => {
  // this computer sleeps from 0 on: Ben asks, or closes it, and Ana makes Carl its reporter
  const waiting = [
    ['a question', [['comment', 'which region?']], () => ({ comments: [says('c1', ben, 60, 'which region?')] })],
    ['a close', [['closed', 'done, the key is live']], () => ({ comments: [says('c1', ben, 59.9, 'done, the key is live')], changelog: [closes('h1', ben, 60)] })],
  ];
  for (const [what, rows, more] of waiting) {
    for (const between of [true, false]) {   // whether it is awake while the ticket is Carl's
      const say = what + (between ? ', read while it is Carl\'s' : '');
      const s = setup();
      const t = filed();
      const read = reader(s, jira({ 'OPS-7': t }));
      const hands = (m, to) => { t.changelog.push(entry('to' + m, ana, m, { field: 'reporter', from: t.issue.reporter.accountId, to: to.accountId })); t.issue = Object.assign({}, t.issue, { reporter: to }); };
      await read(0);
      Object.assign(t, more());
      hands(120, CARL);
      if (between) for (const how of ['poll', 'sweep']) assert.deepStrictEqual(await read(600, how), [], say);
      hands(700, me);
      for (const [m, how] of [[702, 'poll'], [717, 'sweep'], [720, 'poll']]) assert.deepStrictEqual(await read(m, how), rows, `${say}: the ${how} at ${m}`);
      t.comments.push(comment('m1', me, 730));
      assert.deepStrictEqual(await read(731), [], say + ', answered');
    }
  }
});

test('and so each time it is handed on, though nothing had been said the time before', async () => {
  const waiting = [
    ['a question', [['comment', 'which region?']], (t) => t.comments.push(says('c1', ana, 50.3, 'which region?'))],
    ['a close', [['closed', '']], (t) => t.changelog.push(closes('h1', ben, 50.3))],
  ];
  for (const [what, rows, happens] of waiting) {
    const s = setup();
    const t = filed({}, { comments: [], changelog: [] });
    // as Jira's own search: the ticket is found while he is its reporter
    const read = reader(s, jira({ 'OPS-7': t }, { hits: (q) => (t.issue.reporter === me && q.startsWith('reporter =') ? ['OPS-7'] : []) }));
    // Ana changes a label with it, and another just after
    const hands = (m, to) => {
      const [label] = labels('', ana, m).items;
      t.changelog.push(entry('to' + m, ana, m, label, { field: 'reporter', from: t.issue.reporter.accountId, to: to.accountId }), labels('l' + m, ana, m + 0.1));
      t.issue = Object.assign({}, t.issue, { reporter: to });
    };
    await read(0);
    hands(20, CARL);
    await read(22);
    hands(30, me);
    for (const m of [31, 33, 50]) assert.deepStrictEqual(await read(m), [], what);
    assert.strictEqual(s.store.get('jira:OPS-7'), null, 'nothing counts yet, so there is no record');
    // between two polls it happens, and the ticket is Carl's again
    happens(t);
    hands(50.6, CARL);
    for (const m of [52, 60, 69]) assert.deepStrictEqual(await read(m), [], what);
    hands(70, me);
    for (const [m, how] of [[71, 'poll'], [86, 'sweep'], [90, 'poll']]) assert.deepStrictEqual(await read(m, how), rows, `${what}: the ${how} at ${m}`);
    t.comments.push(comment('m1', me, 95));
    assert.deepStrictEqual(await read(96), [], what);
  }
});

test("what waits on its own still does once the ticket is another's report", async () => {
  // Ana gives him a ticket he reported, and asks; Ben closes it; his label answers the close, the row in front
  const ASKS = [['comment', 'which account?']];
  const s = setup();
  const t = filed({ assignee: me }, { comments: [says('c1', ana, 8.2, 'which account?')], changelog: [entry('h1', ana, 8, { field: 'assignee', from: 'acc-ana', to: ME })] });
  const read = reader(s, jira({ 'OPS-7': t }));
  const reporter = (id, m, to) => { t.changelog.push(entry(id, ana, m, { field: 'reporter', from: t.issue.reporter.accountId, to: to.accountId })); t.issue = Object.assign({}, t.issue, { reporter: to }); };
  assert.deepStrictEqual(await read(9), [['assigned', 'which account?']]);
  t.changelog.push(closes('h2', ben, 10));
  assert.deepStrictEqual(await read(11), [['closed', '']]);
  t.changelog.push(labels('h3', me, 20));
  assert.deepStrictEqual(await read(21), ASKS);
  // nothing of that changes when Carl is its reporter, or he is again
  reporter('h4', 100, person('acc-carl', 'Carl Doe'));
  for (const [m, how] of [[101, 'poll'], [116, 'sweep']]) assert.deepStrictEqual(await read(m, how), ASKS, how);
  reporter('h5', 120, me);
  assert.deepStrictEqual(await read(121), ASKS);
  t.comments.push(comment('m1', me, 130));
  assert.deepStrictEqual(await read(131), []);
});

test("a change of his answers the row in front when he made it, whoever the ticket's reporter is by the next read", async () => {
  // Ana gives him a ticket he reported, and asks; Ben says why, and closes it
  const ASKS = [['comment', 'which account?']], SAYS = [['comment', 'no answer, so I am closing it']];
  const carl = person('acc-carl', 'Carl Doe'), label = labels('h3', me, 20);
  const hands = (who, m, to) => entry('to' + m, who, m, { field: 'reporter', from: to === me ? 'acc-carl' : ME, to: to.accountId });
  const cases = [
    // his change answers the close, with Ben's words; the ticket is Carl's report from then on, or for a moment
    ["Carl's since", ASKS, label, hands(ana, 20.3, carl)],
    ["Carl's for a moment", ASKS, label, hands(ana, 20.3, carl), hands(ana, 20.6, me)],
    ['he hands it on', ASKS, hands(me, 20, carl)],
    ["Carl's for a moment before", ASKS, hands(ana, 15, carl), hands(ana, 16, me), label],
    ["Carl's for a moment before, and since", ASKS, hands(ana, 15, carl), hands(ana, 16, me), label, hands(ana, 20.3, carl)],
    // the close was over before his label, and Ben's words were a row of their own
    ["Carl's before", SAYS, hands(ana, 15, carl), label],
    ['his label while it was, for a moment', SAYS, hands(ana, 15, carl), label, hands(ana, 20.3, me)],
    ['reopened before', SAYS, opens('h4', ana, 15), label, hands(ana, 20.3, carl)],
  ];
  for (const [what, rows, ...changes] of cases) {
    for (const polled of ['after each', 'after the close', 'once all is done']) {
      const s = setup();
      const t = filed({ assignee: me }, { comments: [says('c1', ana, 8.2, 'which account?')], changelog: [entry('h1', ana, 8, { field: 'assignee', from: 'acc-ana', to: ME })] });
      const read = reader(s, jira({ 'OPS-7': t }));
      assert.deepStrictEqual(await read(9), [['assigned', 'which account?']]);
      t.comments.push(says('c2', ben, 9.8, 'no answer, so I am closing it'));
      t.changelog.push(closes('h2', ben, 10));
      if (polled !== 'once all is done') assert.deepStrictEqual(await read(11), [['closed', 'no answer, so I am closing it']]);
      for (const e of changes) {
        t.changelog.push(e);
        const [{ field, to }] = e.items;
        if (field === 'reporter') t.issue = Object.assign({}, t.issue, { reporter: to === ME ? me : carl });
        if (polled === 'after each') await read((Date.parse(e.created) - T0) / MIN + 0.1);
      }
      for (const [m, how] of [[21, 'poll'], [36, 'sweep']]) assert.deepStrictEqual(await read(m, how), rows, `${what}, polled ${polled}: ${how}`);
    }
  }
});

test("what Ben said just before his close, answered with it, isn't back when a newer comment goes", async () => {
  const s = setup();
  const t = filed({}, { comments: [says('c1', ben, 7.5, 'no answer, so I am closing it')], changelog: [closes('h1', ben, 8)] });
  const read = reader(s, jira({ 'OPS-7': t }));
  assert.deepStrictEqual(await read(8.2), [['closed', 'no answer, so I am closing it']]);
  // the read that has his label judges what came since the close, which Ben's words didn't
  t.changelog.push(labels('h2', me, 9));
  t.comments.push(says('c2', ana, 9.2, 'oops, wrong ticket'));
  assert.deepStrictEqual(await read(9.5), [['comment', 'oops, wrong ticket']]);
  t.comments.pop();
  assert.deepStrictEqual(await read(12), []);
});

test('a change he makes while a poll is reading the ticket is judged with what came just before it', async () => {
  // Ben closes the ticket, Carl asks why, and Ben says: with Carl's still there, no read goes further back for Ben's
  const s = setup();
  const t = filed({}, { comments: [says('c1', CARL, 8.2, 'why?'), says('c2', ben, 8.5, 'no answer, so I am closing it')], changelog: [closes('h1', ben, 8)] });
  const api = jira({ 'OPS-7': t }), read = reader(s, api);
  // what happens between the poll's two requests, whichever of them comes first
  let between = null;
  for (const k of ['commentsSince', 'changelog']) {
    const asks = api[k];
    api[k] = async (...a) => { const got = await asks(...a), then = between; between = null; if (then) then(); return got; };
  }
  assert.deepStrictEqual(await read(9), [['closed', 'no answer, so I am closing it']]);
  // Ana's comment is in front of the close when his label comes, so Ben's words wait for a comment of his
  between = () => { t.comments.push(says('c4', ana, 20.1, 'the build is green')); t.changelog.push(labels('h2', me, 20.2)); };
  await read(20);
  assert.strictEqual(between, null);
  assert.deepStrictEqual(await read(22), [['comment', 'the build is green']]);
  t.comments.pop();
  for (const [m, how] of [[37, 'sweep'], [40, 'poll']]) assert.deepStrictEqual(await read(m, how), [['comment', 'no answer, so I am closing it']], how);
});

test("the history is read from a little before the comments it judges: Ben's close, just before his words, was answered", async () => {
  const a = await asked(says('c2', ben, 30.5, 'over to you'), { issue: { assignee: ben, reporter: me } });
  // he answered Ben's close, and Ana has closed it again, all in reads of an older version, which take nothing out
  a.t.changelog.push(closes('h1', ben, 30.2), opens('h2', me, 31.2), closes('h3', ana, 31.5));
  a.s.store.put({ key: 'jira:ACME-1', myMove: at(31.2), closed: { id: 'h3', time: at(31.5), by: 'Ana Lima', byId: 'acc-ana', avatar: null, text: '', where: 'comment', status: '(Done)' } });
  await a.read(33);
  assert.deepStrictEqual([a.rows(), a.api.sinces[0]], [[['closed', 'Ana Lima', '']], ['ACME-1', from(30)]]);
  a.t.changelog.push(labels('h4', me, 34));
  await a.read(35);
  assert.deepStrictEqual(a.rows(), [ANAS]);
});

test("a question is back though this computer's clock is behind Jira's", async () => {
  for (const behind of [0, 3, 60]) {
    const a = await asked(says('c2', ben, 30.5, 'no answer, so I am closing it'), { issue: { assignee: ben, reporter: me }, behind });
    a.t.changelog.push(closes('h1', ben, 30.4));
    await a.read(32);
    assert.deepStrictEqual(a.rows(), [['closed', 'Ben Doe', 'no answer, so I am closing it']], behind + ' minutes');
    a.t.changelog.push(opens('h2', me, 32.5));
    await a.read(33);
    assert.deepStrictEqual(a.rows(), [ANAS], behind + ' minutes');
    // and so with one deleted
    const d = await asked(says('c2', ben, 30.5, 'oops, wrong ticket'), { behind });
    d.remove('c2');
    await d.read(31.5);
    assert.deepStrictEqual(d.rows(), [ANAS], behind + ' minutes, deleted');
  }
});

test("what was said and closed before he became the ticket's reporter isn't back with a question", async () => {
  const s = setup();
  const carl = person('acc-carl', 'Carl Doe');
  const t = ticket('OPS-7', { issue: { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: carl, assignee: ben, reporter: carl },
    comments: [says('c1', ben, 1, 'Carl, your access is ready')], changelog: [closes('h1', ben, 1.1)] });
  const api = jira({ 'OPS-7': t }, { hits: (q) => (t.issue.reporter === me && q.startsWith('reporter =') ? ['OPS-7'] : []) });
  const read = async (m) => { NOW = T0 + m * MIN; await s.check.poll({ api, conf: confluence(), meId: ME, alive }); return s.last().rows.map((r) => [r.why, r.text]); };
  await read(4);
  t.issue = Object.assign({}, t.issue, { reporter: me });
  t.changelog.push(entry('h2', carl, 100, { field: 'reporter', from: 'acc-carl', to: ME }));
  assert.deepStrictEqual(await read(101), []);
  // the tree's read, or a tab's, has only the comments: it is the record that says since when the ticket is his report
  s.check.fromComments(t.issue, t.comments, ME);
  s.check.render();
  assert.deepStrictEqual(s.last().rows, []);
  await read(200);
  t.comments.push(says('c2', ana, 201, 'oops, wrong ticket'));
  assert.deepStrictEqual(await read(202), [['comment', 'oops, wrong ticket']]);
  t.comments.pop();
  assert.deepStrictEqual(await read(204), []);
});

// ---- an edit can add a mention of him to a comment made before the last poll
const DAY = 24 * 60;
/** Ana's comment `id` of `t`, edited at minute `m`: it mentions him from then on, and is as old as it was. */
const names = (t, id, m) => { t.comments = t.comments.map((c) => (c.id === id ? Object.assign(says(id, ana, (Date.parse(c.created) - T0) / MIN, 'which account? ', mention(ME)), { updated: at(m) }) : c)); };
const NAMED = ['mention', 'which account? @x'];

test("a mention that an edit adds to an older comment is a row at the next poll, on tickets that aren't his", async () => {
  for (const edited of [4, 13, 6 * DAY]) {
    const s = setup();
    const tickets = Object.fromEntries(['OPS-7', 'OPS-8'].map((key) => [key, filed({ key, reporter: CARL }, { comments: [], changelog: [] })]));
    const both = Object.values(tickets), read = reader(s, jira(tickets));
    await read(0);
    for (const t of both) t.comments.push(says('c1', ana, 1, 'which account?'));
    for (const m of [2, edited - 1]) assert.deepStrictEqual(await read(m), [], 'nothing asks him yet');
    for (const t of both) names(t, 'c1', edited);
    for (const [m, how] of [[1, 'poll'], [3, 'poll'], [16, 'sweep']]) assert.deepStrictEqual(await read(edited + m, how), [NAMED, NAMED], `edited at ${edited}: the ${how} ${m} minutes after`);
    assert.strictEqual(s.last().rows[0].time, at(1), "the comment's own time");
    both[0].comments.push(comment('m1', me, edited + 20));
    assert.deepStrictEqual(await read(edited + 21), [NAMED], 'answered on one');
  }
});

test('and so on one that was his, though its record starts at a newer comment', async () => {
  const s = setup();
  const t = filed({ assignee: me, reporter: CARL }, { comments: [says('c1', ana, 1, 'which account?'), says('c2', ben, 3, 'the build is green')], changelog: [] });
  const read = reader(s, jira({ 'OPS-7': t }));
  assert.deepStrictEqual(await read(4), [['comment', 'the build is green']]);
  t.changelog.push(entry('h1', ana, 5, { field: 'assignee', from: ME, to: 'acc-ben' }));
  t.issue = Object.assign({}, t.issue, { assignee: ben });
  assert.deepStrictEqual(await read(6), []);
  names(t, 'c1', 22);
  assert.deepStrictEqual(await read(23), [NAMED]);
});

test('but none in a comment from before what he last answered or cleared there, which is as far as the ticket is read', async () => {
  const cases = [
    ['commented', (o) => o.t.comments.push(comment('m1', me, 5))],
    ['cleared the row', (o) => o.s.check.clear('jira:OPS-7', at(3))],
    ['lost sight of the ticket', async (o) => { o.tickets['OPS-7'] = fail(404); await o.read(6); o.tickets['OPS-7'] = o.t; }],
  ];
  for (const [did, does] of cases) {
    const s = setup();
    const t = filed({ reporter: CARL }, { comments: [says('c1', ana, 1, 'which account?'), mentioning('c2', ben, 3)], changelog: [] });
    const tickets = { 'OPS-7': t }, api = jira(tickets), read = reader(s, api);
    assert.deepStrictEqual(await read(4), [['mention', 'can you check @x']]);
    await does({ s, t, tickets, read });
    t.comments.push(says('c4', ana, 8, 'which account?'));
    assert.deepStrictEqual(await read(9), [], did);
    names(t, 'c1', 12);
    api.sinces.length = 0;
    assert.deepStrictEqual([await read(13), api.sinces], [[], [['OPS-7', from(3)]]], did + ": Ana's from before it");
    names(t, 'c4', 14);
    assert.deepStrictEqual(await read(15), [NAMED], did + ": Ana's from after it");
  }
  // he had commented on it when nothing there counted yet, so the record doesn't know: the read finds that out
  const s = setup();
  const t = filed({ reporter: CARL }, { comments: [says('c1', ana, 1, 'which account?'), comment('m1', me, 5)], changelog: [] });
  const read = reader(s, jira({ 'OPS-7': t }));
  await read(9);
  assert.strictEqual(s.store.get('jira:OPS-7'), null);
  names(t, 'c1', 12);
  assert.deepStrictEqual(await read(13), []);
});

test('nor in one more than 7 days old: a ticket that mentions him is read back as far as a poll may span', async () => {
  for (const [age, rows] of [[6.9, [NAMED]], [7.1, []]]) {
    const s = setup();
    const now = 20 * DAY;
    const t = filed({ reporter: CARL }, { comments: [], changelog: [] });
    const api = jira({ 'OPS-7': t }), read = reader(s, api);
    await read(0);
    t.comments.push(says('c1', ana, now - age * DAY, 'which account?'));
    await read(now - 2);
    names(t, 'c1', now - 1);
    api.sinces.length = 0;
    assert.deepStrictEqual([await read(now), api.sinces], [rows, [['OPS-7', from(now - 7 * DAY)]]], age + ' days old');
  }
});

test("a mention is a row though this computer's clock is ahead of Jira's", async () => {
  for (const ahead of [0, 5, 60]) {
    const s = setup({ now: T0 + ahead * MIN });
    const t = filed({ reporter: CARL }, { comments: [], changelog: [] });
    const read = reader(s, jira({ 'OPS-7': t }));
    for (const m of [0, 2, 4]) await read(m + ahead);
    t.comments.push(mentioning('c1', ana, 5));
    assert.deepStrictEqual(await read(6 + ahead), [['mention', 'can you check @x']], ahead + ' minutes');
  }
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
  s.check.clear('jira:ACME-1', at(-10));
  s.check.answered('jira', 'ACME-1', { comment: true });
  let r = s.store.get('jira:ACME-1');
  assert.strictEqual(r.clearedAt, null);
  assert.strictEqual(r.myComment, null);
  nameFolder(s.dir, ME);
  s.check.hide();
  s.check.clear('jira:ACME-1', at(-10));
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
  t.check.clear('jira:ACME-1', at(-10));
  assert.strictEqual(t.store.get('jira:ACME-1').clearedAt, at(-10));
  assert.strictEqual(t.last().count, 0);
});

test('One alert (note 621): Clear keeps when he clicked, beside what it covered', async () => {
  const s = setup();
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.store.get('jira:ACME-1').clickedAt, null);
  NOW = T0 + 3 * MIN;
  s.check.clear('jira:ACME-1', at(-10));
  const r = s.store.get('jira:ACME-1');
  assert.deepStrictEqual([r.clearedAt, r.clickedAt], [at(-10), at(3)]);
  s.check.clear('jira:ACME-9', at(-10));
  assert.strictEqual(s.store.get('jira:ACME-9'), null, 'no record: none made');
  // answered in another window just before the click: there is no row left, and the click counts all the same
  const t = setup();
  await t.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  createNeedsStore({ dir: t.dir, watch: noWatch }).put({ key: 'jira:ACME-1', myComment: at(2) });
  NOW = T0 + 3 * MIN;
  t.check.clear('jira:ACME-1', at(-10));
  assert.deepStrictEqual([t.store.get('jira:ACME-1').clearedAt, t.store.get('jira:ACME-1').clickedAt, t.last().count], [at(-10), at(3), 0]);
});

test("One alert: Clear covers the row he saw, with all said with it; a newer row nobody had drawn by the click stays", async () => {
  const s = setup();
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  // another window's read has found the next one; this one still shows the first
  const first = s.store.get('jira:ACME-1').mention;
  createNeedsStore({ dir: s.dir, watch: noWatch }).put({ key: 'jira:ACME-1', mention: Object.assign({}, first, { id: 'c2', time: at(-1) }) });
  assert.deepStrictEqual(s.last().rows.map((r) => r.time), [at(-10)]);
  s.check.clear('jira:ACME-1', at(-10));
  const r = s.store.get('jira:ACME-1');
  assert.deepStrictEqual([r.clearedAt, r.clickedAt], [at(-10), at(0)]);
  assert.deepStrictEqual(s.last().rows.map((x) => [x.why, x.time]), [['mention', at(-1)]]);
  // a close, and what the closer said just after it: one row, one Clear; its time written another way is the same time
  const his = { key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me };
  const closed = ticket('OPS-7', { issue: his, comments: [comment('c1', ana, -1.5, doc(para(text('role created'))))],
    changelog: [{ id: 'h1', author: ana, created: at(-2), items: [{ field: 'resolution', from: null, to: '10', toName: 'Done' }] }] });
  const t = setup();
  await t.check.poll({ api: jira({ 'OPS-7': closed }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(t.last().rows.map((x) => [x.why, x.text, x.time, x.upTo]), [['closed', 'role created', at(-2), at(-1.5)]]);
  t.check.clear('jira:OPS-7', at(-1.5).replace('Z', '+00:00'));
  assert.deepStrictEqual([t.last().count, t.store.get('jira:OPS-7').clearedAt], [0, at(-1.5)]);
});

test("One alert: Clear on a close covers the closer's words when its row showed them, and only then", async () => {
  const his = (o) => Object.assign({ key: 'OPS-7', summary: 'Read-only DNS role', created: at(-30000), description: null, creator: me, assignee: ana, reporter: me }, o);
  const close = { id: 'h1', author: ana, created: at(-5), items: [{ field: 'resolution', from: null, to: '10', toName: 'Done' }] };
  const words = comment('c1', ana, -4, doc(para(text('role created'))));
  const given = { id: 'h2', author: ben, created: at(-2), items: [{ field: 'assignee', from: 'acc-ana', to: ME }] };
  const taken = { id: 'h3', author: ben, created: at(-1), items: [{ field: 'assignee', from: ME, to: 'acc-ana' }] };
  const reads = (s, issue, comments, changelog) => s.check.poll({ conf: confluence(), meId: ME, alive,
    api: jira({ 'OPS-7': ticket('OPS-7', { issue, comments, changelog }) }, { hits: (q) => (q.startsWith('reporter =') ? ['OPS-7'] : []) }) });
  const rows = (s) => s.last().rows.map((x) => [x.why, x.by, x.text]);

  // drawn with them; then Ben gives him the ticket, which isn't drawn yet as he clicks, and takes it away again
  const s = setup();
  await reads(s, his(), [words], [close]);
  const seen = s.last().rows[0];
  await reads(s, his({ assignee: me }), [words], [close, given]);
  s.check.clear('jira:OPS-7', seen.upTo);
  assert.deepStrictEqual([s.store.get('jira:OPS-7').clearedAt, rows(s)], [at(-4), [['assigned', 'Ben Doe', '']]]);
  await reads(s, his(), [words], [close, given, taken]);
  assert.deepStrictEqual(rows(s), [], 'the words he cleared stay cleared');

  // drawn without them: she had said nothing yet, and what she has said since isn't drawn as he clicks
  const t = setup();
  await reads(t, his(), [], [close]);
  assert.deepStrictEqual(rows(t), [['closed', 'Ana Lima', '']]);
  await reads(t, his(), [words], [close]);
  t.check.clear('jira:OPS-7', at(-5));
  assert.deepStrictEqual([t.store.get('jira:OPS-7').clearedAt, rows(t)], [at(-5), [['comment', 'Ana Lima', 'role created']]]);
});

test("One alert: a Clear of a close or an assignment leaves what its row, as drawn then, doesn't show", async () => {
  // Ben closes a ticket he reported, or gives him one, with a word or none; then he asks, which only the tree's read has
  // found by the click: that one knows of no close, so the row shows no more than it did
  for (const [why, people, change] of [
    ['closed', { assignee: ben, reporter: me }, closes('h1', ben, 8)],
    ['assigned', { assignee: me, reporter: ben }, entry('h1', ben, 8, { field: 'assignee', from: 'acc-ben', to: ME })],
  ]) {
    for (const word of ['', 'all yours']) {
      const say = `${why}, ${word || 'no word'}`;
      const s = setup();
      const t = filed(people, { comments: word ? [says('c0', ben, 8.5, word)] : [], changelog: [change] });
      const read = reader(s, jira({ 'OPS-7': t }));
      assert.deepStrictEqual(await read(9), [[why, word]], say);
      t.comments.push(says('c1', ben, 9.5, 'which region?'));
      NOW = T0 + 10 * MIN;
      s.check.fromComments(t.issue, t.comments, ME);
      s.check.render();
      const [row] = s.last().rows;
      assert.deepStrictEqual([row.why, row.text, s.store.get('jira:OPS-7').comment.id], [why, word, 'c1'], say);
      s.check.clear(row.key, row.upTo || row.time);
      const ASKS = [['comment', 'which region?']];
      assert.deepStrictEqual(s.last().rows.map((r) => [r.why, r.text]), ASKS, say);
      for (const [m, how] of [[11, 'poll'], [26, 'sweep']]) assert.deepStrictEqual(await read(m, how), ASKS, `${say}: the ${how}`);
      // the question's own row, cleared
      s.check.clear('jira:OPS-7', at(9.5));
      assert.deepStrictEqual([s.last().count, await read(28)], [0, []], say);
    }
  }
});

test("One alert: record is the one the view was made from, already so as the view is told; none while the folder isn't the account's shown", async () => {
  let s = null; const told = [];
  const clicked = () => { const r = s.check.record('jira:ACME-1'); return r && r.clickedAt; };
  s = setup({ onView: () => { if (s) told.push(clicked()); } });
  await s.check.poll({ api: jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) }), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.check.record('jira:ACME-1').mention.id, 'c1');
  assert.strictEqual(s.check.record('jira:ACME-9'), null);
  NOW = T0 + 3 * MIN;
  s.check.clear('jira:ACME-1', at(-10));
  assert.strictEqual(told.at(-1), at(3));
  // another window's click
  createNeedsStore({ dir: s.dir, watch: noWatch }).put({ key: 'jira:ACME-1', clickedAt: at(4) });
  s.check.render();
  assert.strictEqual(told.at(-1), at(4));
  nameFolder(s.dir, 'acc-other');
  s.check.render();
  assert.deepStrictEqual([told.at(-1), clicked()], [null, null]);
  nameFolder(s.dir, ME);
  s.check.render();
  assert.strictEqual(clicked(), at(4));
  s.check.hide();
  assert.deepStrictEqual([told.at(-1), clicked()], [null, null]);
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
  assert.deepStrictEqual([s.last().rows[0].time, s.last().rows[0].by, s.last().rows[0].url], [iso(T0), 'Ben Doe', 'https://example.atlassian.net/wiki/p1']);
  NOW = T0 + 10 * MIN;
  editor = ana;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual([s.last().rows[0].time, s.last().rows[0].by], [iso(T0), 'Ben Doe']);
  // answered with a comment of his on the page
  conf.pages.p1 = [{ id: 'k1', authorId: ME, createdAt: at(11), adf: doc(para(text('done'))) }];
  NOW = T0 + 12 * MIN;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
});

/** A comment on a page: it starts a thread at the page's foot, or replies in `thread`. */
const onPage = (id, who, m, adf = doc(para(text('done'))), thread = id) => ({ id, thread, foot: true, authorId: who.accountId, createdAt: at(m), adf });
const asksHim = doc(para(mention(ME)));
const mentionHit = (id) => ({ id, type: 'comment', title: 'Re: x', pageId: 'p1', by: { accountId: ben.accountId, displayName: ben.displayName }, webUrl: null });

test("One alert: a comment from the page's own tab answers the mentions the record has of it, which are in front of him there", async () => {
  const s = setup();
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [pageHit(ben)] : []), pages: { p1: [] } });
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  conf.pages.p1.push(onPage('k1', ben, 1, asksHim));
  NOW = T0 + 2 * MIN;
  await s.check.poll({ api: jira({}), conf, meId: ME, alive });
  assert.deepStrictEqual([s.last().rows.map((r) => r.commentId), s.store.get('conf:p1').answered], [['k1'], undefined]);
  NOW = T0 + 3 * MIN;
  s.check.answered('conf', 'p1', { comment: true });
  assert.deepStrictEqual([s.last().count, s.store.get('conf:p1').answered], [0, ['k1', `body:p1@${at(0)}`]]);
  // a page with no mention, and a ticket, keep no such list
  s.store.put({ key: 'conf:p2', kind: 'conf', id: 'p2', own: true });
  s.store.put({ key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', mention: s.store.get('conf:p1').mention });
  s.check.answered('conf', 'p2', { comment: true });
  s.check.answered('jira', 'ACME-1', { comment: true });
  assert.deepStrictEqual(['conf:p2', 'jira:ACME-1'].map((k) => [s.store.get(k).myComment, 'answered' in s.store.get(k)]), [[at(3), false], [at(3), false]]);
});

test('One alert: the sweep also re-reads each page with a line still lit in Mentions though its row has gone, once', async () => {
  const s = setup();
  // two pages of two threads, each with a mention of him; he had replied in each page's first before any read
  const page = (n) => [onPage(`k${n}1`, ben, -9, asksHim), onPage(`k${n}2`, ben, -8, asksHim), onPage(`h${n}1`, me, -5, undefined, `k${n}1`)];
  const conf = confluence({ pages: { p1: page(1), p2: page(2) },
    search: (q) => (q.startsWith('mention') ? ['p1', 'p2'].map((pageId) => Object.assign(mentionHit('k'), { pageId })) : []) });
  const api = jira({});
  const kept = () => ['conf:p1', 'conf:p2'].map((k) => s.store.get(k).answered);
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.deepStrictEqual([s.last().count, kept()], [0, [['k11'], ['k21']]]);
  for (const n of [1, 2]) conf.pages['p' + n].push(onPage(`h${n}2`, me, 1, undefined, `k${n}2`));
  NOW = T0 + 15 * MIN;
  conf.read.length = 0;
  await s.check.sweep({ api, conf, meId: ME, alive, litPages: () => [] });
  assert.deepStrictEqual(conf.read, []);
  // a page can have two lines; one with no record has nothing an answer could end
  await s.check.sweep({ api, conf, meId: ME, alive, litPages: () => ['p9', 'p1', 'p2', 'p1'] });
  assert.deepStrictEqual([conf.read, kept(), s.store.get('conf:p9')], [['p1', 'p2'], [['k11', 'k12'], ['k21', 'k22']], null]);
  // one whose row shows is read once; without Confluence none is
  conf.pages.p1.push(onPage('k13', ben, 16, asksHim));
  NOW = T0 + 17 * MIN;
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.strictEqual(s.last().count, 1);
  conf.read.length = 0;
  await s.check.sweep({ api, conf, meId: ME, alive, litPages: () => ['p1'] });
  assert.deepStrictEqual(conf.read, ['p1']);
  await s.check.sweep({ api, conf: null, meId: ME, alive, litPages: () => assert.fail('not asked') });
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
  assert.deepStrictEqual(s.last().rows.map((r) => [r.key, r.why, r.by]), [['conf:p2', 'comment', 'Ben Doe']]);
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
  // what was taken out isn't in front of an older one
  s.store.put({ key: 'jira:ACME-8', dropped: ['comment:c9', 'mention:c9'] });
  s.check.fromComments({ key: 'ACME-8', summary: 'Z', assignee: { accountId: ME } }, [mentioning('c8', ana, -5), mentioning('c9', ben, -1)], ME);
  assert.deepStrictEqual(['mention', 'comment'].map((k) => s.store.get('jira:ACME-8')[k].id), ['c8', 'c8']);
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

const reach = (q) => Number(/"-(-?\d+)m"/.exec(q)[1]);   // how many minutes back a search reads
test("a poll doesn't go on from a since later than now, which a clock that was ahead left, but from the look-back's start", async () => {
  const s = setup();
  const tickets = {};
  const read = async (conf = confluence()) => {
    const api = jira(tickets);
    await s.check.poll({ api, conf, meId: ME, alive });
    return [api.jql[0], conf.cql.find((q) => q.startsWith('mention'))].map(reach);
  };
  const week = Math.ceil(LOOK_BACK_MS / MIN) + 1;
  assert.deepStrictEqual(await read(), [week, week], 'the first');
  assert.deepStrictEqual(await read(), [2, 2]);
  s.store.setPolled({ at: T0 + 480 * MIN, confAt: T0 + 480 * MIN });
  tickets['ACME-1'] = ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] });
  assert.deepStrictEqual(await read(), [week, week]);
  assert.deepStrictEqual([s.last().count, s.store.polled()], [1, { at: T0, confAt: T0 }], 'put right');
  // two windows' clocks can be up to a minute apart: that is no such since
  s.store.setPolled({ at: T0 + MIN, confAt: T0 + MIN });
  assert.deepStrictEqual(await read(), [1, 1]);
  s.store.setPolled({ at: T0 + MIN + 1, confAt: T0 + MIN + 1 });
  assert.deepStrictEqual(await read(), [week, week]);
});

test("nor from a look-back's start that a clock that was ahead left: what others wrote before then is a row, on a ticket and on a page", async () => {
  const s = setup();
  s.store.account(ME);
  s.store.start(T0 + 2 * 24 * 60 * MIN);   // 7 days before a clock 9 days ahead
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  const conf = confluence({ search: (q) => (q.startsWith('mention') ? [mentionHit('k1')] : []), pages: { p1: [onPage('k1', ben, -20, asksHim)] } });
  await s.check.poll({ api: jira(tickets), conf, meId: ME, alive });
  assert.deepStrictEqual(s.last().rows.map((r) => [r.key, r.time]), [['jira:ACME-1', at(-10)], ['conf:p1', at(-20)]]);
  assert.strictEqual(s.store.since(), T0 - LOOK_BACK_MS, 'put right');
});

test("a clock set forward just before a poll began, as its first answer tells: the next one goes on from that answer, however long the rest took", async () => {
  const s = setup();
  await s.check.poll({ api: jira({}), conf: confluence(), meId: ME, alive });
  // two minutes later, by a clock another two ahead; then five minutes for one ticket's comments
  NOW = T0 + 4 * MIN;
  let told = false;
  const hits = (q) => { if (!told) { told = true; NOW = T0 + 2 * MIN; } return q.startsWith('comment ~') ? ['ACME-1'] : []; };
  const api = jira({ 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, 1)] }) }, { hits, onComments: () => { NOW += 5 * MIN; } });
  await s.check.poll({ api, conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(s.store.polled(), { at: T0 + 2 * MIN, confAt: T0 + 2 * MIN });
});

test('every search of a poll reaches back to the same moment, however long the reads between them take', async () => {
  const { dir, store, check } = setup();
  await check.poll({ api: jira({}), conf: confluence(), meId: ME, alive });
  // another window's, which has his pages to look up first
  const s = setup({ dir, now: T0 + 2 * MIN });
  const slow = ticket('ACME-1', { comments: [mentioning('c1', ben, 1)] });
  const api = jira({ 'ACME-1': slow }, { onComments: () => { NOW += 5 * MIN; } }), conf = confluence({ search: () => { NOW += 3 * MIN; } });
  await s.check.poll({ api, conf, meId: ME, alive });
  assert.deepStrictEqual(api.jql.map(reach), [4, 9, 9, 9, 9, 9]);
  assert.deepStrictEqual([conf.cql.length, ...conf.cql.slice(-2).map(reach)], [3, 12, 15]);
  assert.deepStrictEqual(store.polled(), { at: T0 + 2 * MIN, confAt: T0 + 2 * MIN }, 'and the next goes on from its start');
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
  assert.deepStrictEqual(api.sinces, [['ACME-1', from(0)]], 'the sweep reads the history back to the assignment');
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
  s.check.clear('jira:ACME-1', at(-10));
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

// ---- the switches (note 613): a rule off takes its rows out of the view, and nothing else
/** A ticket whose mention of him his status change came after, with no comment: a row, though he has moved since. */
const movedAfter = () => ticket('ACME-1', { comments: [mentioning('c1', ben, -10)],
  changelog: [{ id: 'h1', author: me, created: at(-5), items: [{ field: 'status', from: '1', to: '3' }] }] });
const drawnAs = (s) => s.last().rows.map((r) => [r.why, r.time]);

test('a rule off takes its rows and leaves the records', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  await s.check.poll({ api: jira({ 'ACME-1': movedAfter() }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(drawnAs(s), [['mention', at(-10)]]);
  const kept = files(s.dir);
  counts.list.length = 0;
  s.switchOff('mentions');
  assert.deepStrictEqual([s.last().count, s.last().badge.value], [0, 0]);
  s.check.render();
  assert.deepStrictEqual(counts.list, [], 'neither cleared nor answered, at that render or the next');
  s.switchOff();
  assert.deepStrictEqual(drawnAs(s), [['mention', at(-10)]]);
  assert.deepStrictEqual(counts.list, [['jira.mention.in', `jira:ACME-1|${at(-10)}`]]);
  assert.deepStrictEqual(files(s.dir), kept, 'the same bytes');
});

test('a rule on again that puts a newer reason in front counts the row it replaces as neither', async () => {
  const counts = fakeCounts();
  const s = setup({ counts, off: ['assigned'] });
  const t = movedAfter();
  t.issue = Object.assign({}, t.issue, { assignee: me });
  t.changelog.push({ id: 'h2', author: ana, created: at(-3), items: [{ field: 'assignee', from: null, to: ME }] });
  await s.check.poll({ api: jira({ 'ACME-1': t }), conf: confluence(), meId: ME, alive });
  assert.deepStrictEqual(drawnAs(s), [['mention', at(-10)]]);
  counts.list.length = 0;
  s.switchOff();
  assert.deepStrictEqual(drawnAs(s), [['assigned', at(-3)]]);
  assert.deepStrictEqual(counts.list, [['jira.assigned.in', `jira:ACME-1|${at(-3)}`]]);
});

test('one rule off for another, as many off as before, counts the row that left as neither', async () => {
  const counts = fakeCounts();
  const s = setup({ counts, off: ['reported', 'assigned'] });
  const t = movedAfter();
  t.issue = Object.assign({}, t.issue, { assignee: me });
  t.changelog.push({ id: 'h2', author: ana, created: at(-3), items: [{ field: 'assignee', from: null, to: ME }] });
  await s.check.poll({ api: jira({ 'ACME-1': t }), conf: confluence(), meId: ME, alive });
  counts.list.length = 0;
  s.switchOff('reported', 'mentions');
  assert.deepStrictEqual(counts.list, [['jira.assigned.in', `jira:ACME-1|${at(-3)}`]]);
});

test('the render after a switch counts as before: a row answered then is counted', async () => {
  const counts = fakeCounts();
  const s = setup({ counts });
  await s.check.poll({ api: jira({ 'ACME-1': movedAfter() }), conf: confluence(), meId: ME, alive });
  s.switchOff('assigned');
  counts.list.length = 0;
  s.check.answered('jira', 'ACME-1', { comment: true });
  assert.deepStrictEqual(counts.list, [['jira.mention.answered', `jira:ACME-1|${at(-10)}`]]);
});

test('the sweep still reads a ticket whose row is hidden', async () => {
  const reads = [];
  for (const off of [[], ['mentions']]) {
    const s = setup();
    const tickets = { 'ACME-1': movedAfter() };
    await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
    s.switchOff(...off);
    NOW = T0 + 15 * MIN;
    const api = jira(tickets);
    await s.check.sweep({ api, conf: confluence(), meId: ME, alive });
    reads.push([api.reads, api.sinces]);
  }
  assert.deepStrictEqual(reads[0][0], ['ACME-1']);
  assert.deepStrictEqual(reads[1], reads[0]);
});

test('Clear on a row whose rule has just gone off', async () => {
  const s = setup();
  const tickets = { 'ACME-1': ticket('ACME-1', { comments: [mentioning('c1', ben, -10)] }) };
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  s.switchOff('mentions');
  s.check.clear('jira:ACME-1', at(-10));
  assert.strictEqual(s.store.get('jira:ACME-1').clearedAt, at(-10));
  tickets['ACME-1'].comments.push(mentioning('c2', ana, 1));
  NOW = T0 + 2 * MIN;
  await s.check.poll({ api: jira(tickets), conf: confluence(), meId: ME, alive });
  assert.strictEqual(s.last().count, 0);
  s.switchOff();
  assert.deepStrictEqual(drawnAs(s), [['mention', at(1)]]);
});

test('Clear on a row goes as far as the row: what a switch hides before it goes too, and what came after it stays', async () => {
  for (const [describedAt, back] of [[-20, []], [-5, [['mention', at(-5)]]]]) {
    const s = setup({ off: ['mentions'] });
    // his ticket, with Ben's comment, and a mention of him in the description, which is off
    const t = ticket('ACME-1', { comments: [comment('c1', ben, -10)],
      changelog: [{ id: 'h1', author: ana, created: at(describedAt), items: [{ field: 'description', from: null, to: null }] }] });
    t.issue = Object.assign({}, t.issue, { assignee: me, description: doc(para(mention(ME))) });
    const api = jira({ 'ACME-1': t }, { hits: (q) => (q.startsWith('assignee =') ? ['ACME-1'] : []) });
    await s.check.poll({ api, conf: confluence(), meId: ME, alive });
    assert.deepStrictEqual(drawnAs(s), [['comment', at(-10)]]);
    const [row] = s.last().rows;
    s.check.clear(row.key, row.upTo || row.time);   // what the page sends
    assert.deepStrictEqual(drawnAs(s), []);
    s.switchOff();
    assert.deepStrictEqual(drawnAs(s), back, `described at ${describedAt}`);
  }
});
