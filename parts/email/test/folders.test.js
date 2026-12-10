'use strict';
// The folders and the search, as a model (folders.js), over a fake mail that answers from tables, counts its calls and
// the reads in flight, and can hold a call or make it fail; with the real serial and pager, and a fake clock.
const test = require('node:test');
const assert = require('node:assert');
const { createFolders, PAGE_THREADS } = require('../src/folders');
const { createSerial } = require('../src/serial');

const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => { d.resolve = resolve; d.reject = reject; });
  return d;
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
/** Lets the reads run until `check()` holds. */
async function until(check) {
  for (let i = 0; i < 100 && !check(); i++) await tick();
  assert.ok(check(), 'it never happened');
}

const T0 = Date.UTC(2026, 11, 8, 9, 0);
const MIN = 60000;
const graphError = (status, retryAfterMs) =>
  Object.assign(new Error('x'), { name: 'GraphError', status, retryAfterMs });
const failure = (name) => Object.assign(new Error('x'), { name });
const person = (name, address) => ({ emailAddress: { name, address } });
const folder = (id, name, childCount = 0) => ({ id, name, childCount });

/** The `n`th newest email of a folder, alone in its thread, with the fields a page of rows asks for. */
const email = (folderId, n) => ({
  id: `${folderId}-m${n}`, conversationId: `${folderId}-c${n}`,
  receivedDateTime: new Date(T0 - n * MIN).toISOString(), sentDateTime: new Date(T0 - n * MIN - 5000).toISOString(),
  from: person('Ana Silva', 'ana.silva@example.com'), toRecipients: [person('Ben Carter', 'ben.carter@example.com')],
  subject: `Budget numbers ${n}`, bodyPreview: 'Could you send me the numbers?',
  webLink: `https://example.com/m/${folderId}-m${n}`, parentFolderId: folderId, isDraft: false,
});
/** A folder's `count` newest emails, newest first. */
const emails = (folderId, count) => Array.from({ length: count }, (_, i) => email(folderId, i + 1));
const ids = (rows) => rows.map((m) => m.id);

/** A fake mail answering from its tables, 25 emails a page; a page asked with a focus has only the emails Outlook
 *  sorted so, one with no `inferenceClassification` being Focused. `calls` records each call (a page's focus only
 *  when it is asked), `most` the most calls in flight at once. `hold(what, arg)` makes the next such call (its first
 *  argument `arg`, when given) wait for the deferred it returns; `fail(what, arg, error)` makes it throw. */
function fakeMail() {
  const m = {
    known: {
      inbox: 'inbox', sentitems: 'sent', drafts: 'drafts', archive: 'archive', deleteditems: 'deleted',
      junkemail: 'junk',
    },
    top: [folder('inbox', 'Inbox'), folder('sent', 'Sent Items'), folder('drafts', 'Drafts'),
      folder('archive', 'Archive'), folder('deleted', 'Deleted Items'), folder('junk', 'Junk Email'),
      folder('alerts', 'Alerts'), folder('projects', 'Projects', 1)],
    children: { projects: [folder('budget', 'Budget')] },
    messages: {},    // folder id → its emails, newest first
    found: {},       // words → the emails a search finds
    names: {},       // folder id → its name, for folderName
    mine: ['Ben.Carter@example.com'],
    pageSize: 25,
    calls: [], reading: 0, most: 0, rules: [],
  };
  m.hold = (what, arg) => { const gate = deferred(); m.rules.push({ what, arg, gate }); return gate; };
  m.fail = (what, arg, error) => { m.rules.push({ what, arg, error }); };
  m.call = async (what, args, answer) => {
    m.calls.push([what, ...args]);
    m.reading++;
    m.most = Math.max(m.most, m.reading);
    try {
      await tick();
      const i = m.rules.findIndex((r) => r.what === what && (r.arg === undefined || r.arg === args[0]));
      const rule = i < 0 ? {} : m.rules.splice(i, 1)[0];
      if (rule.gate) await rule.gate.promise;
      if (rule.error) throw rule.error;
      return answer();
    } finally {
      m.reading--;
    }
  };
  const page = (all, next) => {
    const at = next === undefined ? 0 : Number(next);
    const end = at + m.pageSize;
    return { messages: all.slice(at, end), next: end < all.length ? String(end) : null };
  };
  const copies = (folders) => (folders || []).map((f) => ({ ...f }));
  m.wellKnown = () => m.call('wellKnown', [], () => ({ ...m.known }));
  m.topFolders = () => m.call('topFolders', [], () => copies(m.top));
  m.childFolders = (id) => m.call('childFolders', [id], () => copies(m.children[id]));
  m.folderName = (id) => m.call('folderName', [id], () => m.names[id]);
  const sorted = (id, focus) => (m.messages[id] || [])
    .filter((e) => !focus || (e.inferenceClassification || 'focused') === focus);
  m.folderPage = (id, next, focus) =>
    m.call('folderPage', focus ? [id, next, focus] : [id, next], () => page(sorted(id, focus), next));
  m.searchPage = (words, next) => m.call('searchPage', [words, next], () => page(m.found[words] || [], next));
  return m;
}

/** A sign-in of its own over `mail`: his addresses are a read, counted with the others. */
const signInTo = (mail) => ({ mail, addresses: () => mail.call('addresses', [], () => mail.mine.slice()) });

/** The folders over a fake mail, signed in; `w.changes` holds what onChange was called with, `w.t` is the clock. */
function make() {
  const w = { mail: fakeMail(), changes: [], t: T0 };
  w.signIn = signInTo(w.mail);
  w.folders = createFolders({
    sign: () => w.signIn, serial: createSerial(), now: () => w.t, onChange: (node) => w.changes.push(node),
  });
  return w;
}
/** A world whose list of folders has been read once; the calls and changes it took are dropped. */
async function listed() {
  const w = make();
  await w.folders.round();
  w.mail.calls.length = 0;
  w.changes.length = 0;
  return w;
}
const topFolder = (w, name) => w.folders.list.top.find((n) => n.name === name);
/** The key of every folder the tree holds, in tree order, a folder's own folders after it. */
function keysShown(w) {
  const keys = [];
  const walk = (nodes) => { for (const n of nodes) { keys.push(n.key); walk(n.children || []); } };
  walk(w.folders.list.top);
  return keys;
}
const called = (w, what) => w.mail.calls.filter((c) => c[0] === what);
/** The folders whose emails were asked for, in turn. */
const foldersRead = (w) => called(w, 'folderPage').map((c) => c[1]);

test("the list: Outlook's six in order, then his own by name", async () => {
  const w = make();
  delete w.mail.known.archive;
  w.mail.top = [folder('projects', 'projects'), folder('junk', 'Junk Email'), folder('alerts', 'Alerts'),
    folder('drafts', 'Drafts'), folder('history', 'Conversation History'), folder('deleted', 'Deleted Items'),
    folder('inbox', 'Inbox'), folder('sent', 'Sent Items')];
  await w.folders.round();
  assert.deepStrictEqual(w.folders.list.top.map((n) => n.name),
    ['Inbox', 'Sent Items', 'Drafts', 'Deleted Items', 'Junk Email', 'Alerts', 'Conversation History', 'projects']);
  assert.strictEqual(w.folders.list.state, 'ready');
  assert.deepStrictEqual(w.folders.list.top[1], {
    kind: 'folder', key: 'folder:sent', id: 'sent', name: 'Sent Items', childCount: 0, children: null, open: false,
    rows: null, done: false, error: null, retrying: false,
  });
  assert.deepStrictEqual(w.changes, [null]);
  // whatever their case: a folder made since goes among them by name
  const shown = w.folders.list.top.slice();
  w.mail.top.push(folder('budget', 'budget'));
  await w.folders.round();
  assert.deepStrictEqual(w.folders.list.top.map((n) => n.name), ['Inbox', 'Sent Items', 'Drafts', 'Deleted Items',
    'Junk Email', 'Alerts', 'budget', 'Conversation History', 'projects']);
  assert.ok(shown.every((n) => w.folders.list.top.includes(n)), 'the folders shown are the same nodes');
  assert.deepStrictEqual(w.changes, [null, null]);
});

test('opening a folder reads its own folders, then its newest 25 threads; More… adds 25 until there are no more', async () => {
  const w = await listed();
  w.mail.messages.projects = emails('projects', 60);
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  assert.deepStrictEqual(w.mail.calls.map((c) => c[0]), ['childFolders', 'folderPage']);
  assert.strictEqual(projects.open, true);
  assert.deepStrictEqual(projects.children, [{
    kind: 'folder', key: 'folder:budget', id: 'budget', name: 'Budget', childCount: 0, children: null, open: false,
    rows: null, done: false, error: null, retrying: false,
  }]);
  assert.deepStrictEqual(ids(projects.rows), ids(emails('projects', 25)));
  assert.strictEqual(projects.rows.length, PAGE_THREADS);
  assert.strictEqual(projects.done, false);
  assert.deepStrictEqual(w.changes, [projects]);
  await w.folders.more(projects);
  assert.deepStrictEqual(ids(projects.rows), ids(emails('projects', 50)));
  assert.strictEqual(projects.done, false);
  await w.folders.more(projects);
  assert.deepStrictEqual(ids(projects.rows), ids(emails('projects', 60)));
  assert.strictEqual(projects.done, true);
  assert.deepStrictEqual(w.changes, [projects, projects, projects]);
});

test("a folder's own folders are in order by name, whatever their case", async () => {
  const w = await listed();
  w.mail.children.projects = [folder('p-zeta', 'Zeta'), folder('p-alpha', 'alpha'), folder('p-budget', 'Budget')];
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  assert.deepStrictEqual(projects.children.map((n) => n.name), ['alpha', 'Budget', 'Zeta']);
});

test('an empty folder is done, with no rows', async () => {
  const w = await listed();
  const alerts = topFolder(w, 'Alerts');
  await w.folders.opened(alerts);
  assert.deepStrictEqual(alerts.rows, []);
  assert.strictEqual(alerts.done, true);
  assert.strictEqual(alerts.error, null);
  assert.deepStrictEqual(alerts.children, []);
  assert.deepStrictEqual(called(w, 'childFolders'), [], 'it has no folders of its own to ask for');
});

test("a folder's first read that fails says so, and trying again reads it", async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 30);
  const inbox = topFolder(w, 'Inbox');
  w.mail.fail('folderPage', 'inbox', graphError(503));
  await w.folders.opened(inbox);
  assert.strictEqual(inbox.error, 'read');
  assert.strictEqual(inbox.rows, null);
  assert.strictEqual(inbox.retrying, false);
  assert.deepStrictEqual(w.changes, [inbox]);
  await w.folders.opened(inbox);   // VS Code asking for its children again doesn't try again by itself
  await w.folders.more(inbox);     // nor is there anything for More… to go on from
  assert.strictEqual(called(w, 'folderPage').length, 1);
  assert.strictEqual(inbox.error, 'read');
  await w.folders.retry(inbox);
  assert.strictEqual(inbox.error, null);
  assert.deepStrictEqual(ids(inbox.rows), ids(emails('inbox', 25)));
});

test('a later read that fails keeps the rows, and says retrying until a read works', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 30);
  const inbox = topFolder(w, 'Inbox');
  await w.folders.opened(inbox);
  const rows = inbox.rows;
  w.mail.fail('folderPage', 'inbox', graphError(503));
  await w.folders.round();
  assert.strictEqual(inbox.rows, rows);
  assert.strictEqual(inbox.retrying, true);
  assert.strictEqual(inbox.error, null);
  w.mail.fail('folderPage', 'inbox', graphError(403));
  await w.folders.round();
  assert.strictEqual(inbox.rows, rows);
  assert.strictEqual(inbox.retrying, true);
  w.mail.messages.inbox = [email('inbox', 0), ...emails('inbox', 30)];
  await w.folders.round();
  assert.strictEqual(inbox.retrying, false);
  assert.deepStrictEqual(ids(inbox.rows), ['inbox-m0', ...ids(emails('inbox', 24))]);
});

test('a More… that fails keeps the rows and says so; trying again goes on', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 60);
  const inbox = topFolder(w, 'Inbox');
  await w.folders.opened(inbox);
  const rows = inbox.rows;
  w.mail.fail('folderPage', 'inbox', graphError(503));
  await w.folders.more(inbox);
  assert.strictEqual(inbox.error, 'more');
  assert.strictEqual(inbox.rows, rows);
  assert.strictEqual(inbox.retrying, false);
  await w.folders.retry(inbox);
  assert.strictEqual(inbox.error, null);
  assert.deepStrictEqual(ids(inbox.rows), ids(emails('inbox', 50)));
  assert.deepStrictEqual(called(w, 'folderPage').map((c) => c[2]), [undefined, '25', '25'], 'on from where it stopped');
});

test('a round reads the list, then each open folder in turn, as many threads as it shows', async () => {
  const w = make();
  w.mail.top.find((f) => f.id === 'archive').childCount = 1;
  w.mail.children.archive = [folder('y2025', '2025')];
  w.mail.messages = { inbox: emails('inbox', 30), projects: emails('projects', 60), budget: emails('budget', 3),
    y2025: emails('y2025', 3) };
  await w.folders.round();
  const [inbox, archive, projects] = ['Inbox', 'Archive', 'Projects'].map((name) => topFolder(w, name));
  await w.folders.opened(inbox);
  await w.folders.opened(projects);
  await w.folders.more(projects);                  // it shows 50
  await w.folders.opened(projects.children[0]);    // Budget, inside it
  await w.folders.opened(archive);
  await w.folders.opened(archive.children[0]);     // 2025, inside Archive, which is closed again
  w.folders.closed(archive);
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(w.mail.calls, [
    ['wellKnown'], ['topFolders'], ['addresses'],
    ['folderPage', 'inbox', undefined, 'focused'],
    ['childFolders', 'projects'], ['folderPage', 'projects', undefined], ['folderPage', 'projects', '25'],
    ['folderPage', 'budget', undefined],
  ]);
  assert.strictEqual(w.mail.most, 1, 'one read at a time');
  assert.deepStrictEqual(ids(projects.rows), ids(emails('projects', 50)));
});

/** The email as Outlook sorted it into Other. */
const toOther = (e) => ({ ...e, inferenceClassification: 'other' });

test('the Inbox shows its Focused emails, and Other inside it, closed at first, the rest; no other folder is split',
  async () => {
    const w = await listed();
    // newest first: the 1st and 3rd are Focused, the 2nd and the 4th to 31st Other
    w.mail.messages.inbox = emails('inbox', 31).map((e, i) => (i === 0 || i === 2 ? e : toOther(e)));
    w.mail.messages.sent = emails('sent', 2);
    const [inbox, sent] = [topFolder(w, 'Inbox'), topFolder(w, 'Sent Items')];
    assert.deepStrictEqual(inbox.other, {
      kind: 'other', key: 'other:inbox', id: 'inbox', focus: 'other', name: 'Other', open: false, rows: null,
      done: false, error: null, retrying: false,
    });
    assert.strictEqual(sent.other, undefined);
    await w.folders.opened(inbox);
    assert.deepStrictEqual(ids(inbox.rows), ['inbox-m1', 'inbox-m3']);
    assert.strictEqual(inbox.done, true);
    await w.folders.opened(inbox.other);
    assert.strictEqual(inbox.other.open, true);
    assert.deepStrictEqual(ids(inbox.other.rows), ['inbox-m2', ...ids(emails('inbox', 27)).slice(3)]);
    await w.folders.more(inbox.other);
    assert.deepStrictEqual(ids(inbox.other.rows), ['inbox-m2', ...ids(emails('inbox', 31)).slice(3)]);
    assert.strictEqual(inbox.other.done, true);
    await w.folders.opened(sent);
    assert.deepStrictEqual(ids(sent.rows), ['sent-m1', 'sent-m2']);
    assert.deepStrictEqual(called(w, 'folderPage'), [
      ['folderPage', 'inbox', undefined, 'focused'],
      ['folderPage', 'inbox', undefined, 'other'], ['folderPage', 'inbox', '25', 'other'],
      ['folderPage', 'sent', undefined],
    ]);
    assert.deepStrictEqual(w.changes, [inbox, inbox.other, inbox.other, sent]);
  });

test("a round reads Other while it is open, after the Inbox's emails and before the folders in it; it stays one node",
  async () => {
    const w = make();
    w.mail.top.find((f) => f.id === 'inbox').childCount = 1;
    w.mail.children.inbox = [folder('receipts', 'Receipts')];
    w.mail.messages = { inbox: [email('inbox', 1), toOther(email('inbox', 2))], receipts: emails('receipts', 1) };
    await w.folders.round();
    const inbox = topFolder(w, 'Inbox');
    const other = inbox.other;
    await w.folders.opened(inbox);
    await w.folders.opened(inbox.children[0]);   // Receipts, inside it
    w.mail.calls.length = 0;
    await w.folders.round();
    assert.deepStrictEqual(called(w, 'folderPage'),
      [['folderPage', 'inbox', undefined, 'focused'], ['folderPage', 'receipts', undefined]], 'Other, closed, is left');
    await w.folders.opened(other);
    w.mail.messages.inbox.unshift(toOther(email('inbox', 0)));
    w.mail.calls.length = 0;
    await w.folders.round();
    assert.deepStrictEqual(w.mail.calls, [
      ['wellKnown'], ['topFolders'], ['addresses'],
      ['childFolders', 'inbox'], ['folderPage', 'inbox', undefined, 'focused'],
      ['folderPage', 'inbox', undefined, 'other'],
      ['folderPage', 'receipts', undefined],
    ]);
    assert.strictEqual(inbox.other, other, 'the same node, read after read of the list');
    assert.deepStrictEqual(ids(other.rows), ['inbox-m0', 'inbox-m2']);
  });

test("a read of Other waiting behind one that finds the Inbox gone (a 404) reads nothing: Other goes with its Inbox",
  async () => {
    const w = await listed();
    w.mail.messages.inbox = [email('inbox', 1), toOther(email('inbox', 2))];
    const inbox = topFolder(w, 'Inbox');
    const other = inbox.other;
    w.mail.fail('folderPage', 'inbox', graphError(404));
    await Promise.all([w.folders.opened(inbox), w.folders.opened(other)]);
    assert.ok(!w.folders.list.top.includes(inbox), 'the Inbox, found gone, is taken out');
    assert.deepStrictEqual(called(w, 'folderPage'), [['folderPage', 'inbox', undefined, 'focused']]);
    assert.strictEqual(other.rows, null);
    assert.deepStrictEqual(w.changes, [null]);
  });

test("Other found gone (a 404) says it couldn't read, as a folder's first read does, and stays", async () => {
  const w = await listed();
  const inbox = topFolder(w, 'Inbox');
  w.mail.fail('folderPage', 'inbox', graphError(404));
  await w.folders.opened(inbox.other);
  assert.strictEqual(inbox.other.error, 'read');
  assert.deepStrictEqual(w.changes, [inbox.other]);
  await w.folders.retry(inbox.other);
  assert.deepStrictEqual(inbox.other.rows, []);
  assert.strictEqual(inbox.other.error, null);
});

test('a 429 or a 5xx ends the round, and a Retry-After holds the next ones back', async () => {
  const w = await listed();
  w.mail.messages = { inbox: emails('inbox', 3), alerts: emails('alerts', 3) };
  const [inbox, alerts] = [topFolder(w, 'Inbox'), topFolder(w, 'Alerts')];
  await w.folders.opened(inbox);
  await w.folders.opened(alerts);
  w.mail.calls.length = 0;
  w.mail.fail('folderPage', 'inbox', graphError(429, 300000));
  await w.folders.round();
  assert.deepStrictEqual(foldersRead(w), ['inbox'], 'Alerts waits for the next round');
  w.t += 60000;
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(w.mail.calls, []);
  await w.folders.retry(inbox);   // what he does himself isn't held back
  assert.deepStrictEqual(foldersRead(w), ['inbox']);
  w.t += 241000;   // 301 s after the 429
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(foldersRead(w), ['inbox', 'alerts']);
  // a 5xx with no Retry-After ends the round too, and holds nothing back
  w.mail.calls.length = 0;
  w.mail.fail('folderPage', 'inbox', graphError(503));
  await w.folders.round();
  assert.deepStrictEqual(foldersRead(w), ['inbox']);
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(foldersRead(w), ['inbox', 'alerts']);
  // and so do offline, no answer in time, and a sign-in that needs him
  for (const name of ['Offline', 'GraphTimeout', 'TokenTimeout', 'SignInNeeded']) {
    w.mail.calls.length = 0;
    w.mail.fail('folderPage', 'inbox', failure(name));
    await w.folders.round();
    assert.deepStrictEqual(foldersRead(w), ['inbox'], name);
  }
  // a Retry-After on the list's read holds them back too
  w.mail.fail('topFolders', undefined, graphError(503, 120000));
  await w.folders.round();
  w.t += 60000;
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(w.mail.calls, []);
});

test("a 403 on one folder doesn't end the round", async () => {
  const w = await listed();
  w.mail.messages = { inbox: emails('inbox', 3), alerts: emails('alerts', 3) };
  const [inbox, alerts] = [topFolder(w, 'Inbox'), topFolder(w, 'Alerts')];
  await w.folders.opened(inbox);
  await w.folders.opened(alerts);
  w.mail.calls.length = 0;
  w.mail.messages.alerts = [email('alerts', 0), ...emails('alerts', 3)];
  w.mail.fail('folderPage', 'inbox', graphError(403));
  await w.folders.round();
  assert.strictEqual(inbox.retrying, true);
  assert.deepStrictEqual(foldersRead(w), ['inbox', 'alerts']);
  assert.deepStrictEqual(ids(alerts.rows), ['alerts-m0', ...ids(emails('alerts', 3))]);
});

test('a round asked for while one runs adds nothing', async () => {
  const w = make();
  const gate = w.mail.hold('topFolders');
  const first = w.folders.round();
  await until(() => called(w, 'topFolders').length === 1);
  const second = w.folders.round();
  gate.resolve();
  await Promise.all([first, second]);
  assert.strictEqual(called(w, 'wellKnown').length, 1);
  assert.strictEqual(called(w, 'topFolders').length, 1);
  await w.folders.round();   // once it has ended, the next one runs
  assert.strictEqual(called(w, 'topFolders').length, 2);
});

test('the list of folders, read again and failing, stays as it was', async () => {
  const w = await listed();
  await w.folders.opened(topFolder(w, 'Inbox'));
  w.mail.calls.length = 0;
  w.changes.length = 0;
  const shown = w.folders.list.top.slice();
  w.mail.fail('topFolders', undefined, graphError(503));
  await w.folders.round();
  assert.strictEqual(w.folders.list.state, 'ready');
  assert.strictEqual(w.folders.list.top.length, shown.length);
  assert.ok(shown.every((n, i) => w.folders.list.top[i] === n));
  assert.deepStrictEqual(w.changes, []);
  assert.deepStrictEqual(foldersRead(w), [], 'Microsoft busy: the round ends there');
  w.mail.fail('topFolders', undefined, graphError(403));
  await w.folders.round();
  assert.strictEqual(w.folders.list.state, 'ready');
  assert.deepStrictEqual(foldersRead(w), ['inbox'], 'a 403: the round goes on');
});

test('a list of folders never read that fails says so, and trying again reads it', async () => {
  const w = make();
  w.mail.fail('topFolders', undefined, graphError(503));
  await w.folders.round();
  assert.deepStrictEqual(w.folders.list, { state: 'failed', top: [] });
  assert.deepStrictEqual(w.changes, [null]);
  await w.folders.retry('list');
  assert.strictEqual(w.folders.list.state, 'ready');
  assert.deepStrictEqual(w.folders.list.top.map((n) => n.name),
    ['Inbox', 'Sent Items', 'Drafts', 'Archive', 'Deleted Items', 'Junk Email', 'Alerts', 'Projects']);
});

test('a folder found gone is dropped at once', async () => {
  const w = await listed();
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  await w.folders.opened(projects.children[0]);
  w.changes.length = 0;
  w.mail.fail('folderPage', 'budget', graphError(404));
  await w.folders.round();
  assert.deepStrictEqual(projects.children, []);
  assert.deepStrictEqual(w.changes, [projects, projects]);   // read, then its folder gone
  w.changes.length = 0;
  w.mail.fail('childFolders', 'projects', graphError(404));
  await w.folders.round();
  assert.strictEqual(topFolder(w, 'Projects'), undefined);
  assert.deepStrictEqual(w.changes, [null]);
});

test('a renamed folder shows its new name at the next round, and keeps its rows', async () => {
  const w = await listed();
  w.mail.messages.projects = emails('projects', 3);
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  w.folders.closed(projects);
  const { rows, children } = projects;
  w.mail.top.find((f) => f.id === 'projects').name = 'Accounts';
  w.changes.length = 0;
  await w.folders.round();
  assert.strictEqual(topFolder(w, 'Accounts'), projects);
  assert.strictEqual(projects.rows, rows);
  assert.strictEqual(projects.children, children);
  assert.strictEqual(projects.open, false);
  assert.deepStrictEqual(w.folders.list.top.slice(6).map((n) => n.name), ['Accounts', 'Alerts']);
  assert.deepStrictEqual(w.changes, [null]);
});

test('a folder moved in Outlook is the same node in its new place, shown once', async () => {
  const w = await listed();
  w.mail.children.projects = [folder('trips', 'Trips')];
  w.mail.messages.trips = emails('trips', 3);
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  const trips = projects.children[0];
  await w.folders.opened(trips);
  const rows = trips.rows;
  // moved out of Projects to the top level; Projects' next read finds Microsoft busy, which ends the round
  w.mail.children.projects = [];
  w.mail.top.find((f) => f.id === 'projects').childCount = 0;
  w.mail.top.push(folder('trips', 'Trips'));
  w.mail.fail('folderPage', 'projects', graphError(429, 300000));
  w.changes.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(keysShown(w), ['folder:inbox', 'folder:sent', 'folder:drafts', 'folder:archive',
    'folder:deleted', 'folder:junk', 'folder:alerts', 'folder:projects', 'folder:trips']);
  assert.strictEqual(topFolder(w, 'Trips'), trips);
  assert.strictEqual(trips.rows, rows);
  assert.strictEqual(trips.open, true);
  assert.deepStrictEqual(w.changes, [projects, null, projects], 'out of Projects; into the list; Projects retrying');
  // it is read in its new place
  w.mail.messages.trips = [email('trips', 0), ...emails('trips', 3)];
  w.folders.closed(trips);
  await w.folders.opened(trips);
  assert.deepStrictEqual(ids(trips.rows), ['trips-m0', ...ids(emails('trips', 3))]);
});

test('a folder moved into one he then opens is taken out of where it showed', async () => {
  const w = make();
  w.mail.top.find((f) => f.id === 'archive').childCount = 1;
  w.mail.children.archive = [];
  w.mail.top.push(folder('trips', 'Trips'));
  w.mail.messages.trips = emails('trips', 3);
  await w.folders.round();
  const trips = topFolder(w, 'Trips');
  await w.folders.opened(trips);
  const rows = trips.rows;
  // moved into Archive in Outlook; he opens Archive before the next round
  w.mail.children.archive = [folder('trips', 'Trips')];
  const archive = topFolder(w, 'Archive');
  w.changes.length = 0;
  await w.folders.opened(archive);
  assert.deepStrictEqual(keysShown(w), ['folder:inbox', 'folder:sent', 'folder:drafts', 'folder:archive',
    'folder:trips', 'folder:deleted', 'folder:junk', 'folder:alerts', 'folder:projects']);
  assert.strictEqual(archive.children[0], trips);
  assert.strictEqual(trips.rows, rows);
  assert.strictEqual(trips.open, true);
  assert.deepStrictEqual(w.changes, [null, archive]);
  w.mail.messages.trips = [email('trips', 0), ...emails('trips', 3)];
  w.folders.closed(trips);
  await w.folders.opened(trips);   // read in its new place
  assert.deepStrictEqual(ids(trips.rows), ['trips-m0', ...ids(emails('trips', 3))]);
});

test('a folder found inside a folder of its own waits for the next round to place it', async () => {
  const w = await listed();
  w.mail.children = { projects: [folder('budget', 'Budget', 1)], budget: [] };
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  const budget = projects.children[0];
  await w.folders.opened(budget);
  // in Outlook, Budget moved to the top, then Projects into Budget; Budget is read again before the next round
  w.mail.top = w.mail.top.filter((f) => f.id !== 'projects').concat(folder('budget', 'Budget', 1));
  w.mail.children = { budget: [folder('projects', 'Projects')] };
  w.folders.closed(budget);
  await w.folders.opened(budget);
  assert.deepStrictEqual(budget.children, [], 'Projects, which holds it here, is not put inside it');
  assert.deepStrictEqual(keysShown(w).slice(6), ['folder:alerts', 'folder:projects', 'folder:budget']);
  await w.folders.round();
  assert.deepStrictEqual(keysShown(w).slice(6), ['folder:alerts', 'folder:budget', 'folder:projects']);
  assert.strictEqual(topFolder(w, 'Budget'), budget);
});

test('a folder moved with the folder it held, both into a folder he opens, is still one node each', async () => {
  const w = make();
  w.mail.top.push(folder('alpha', 'Alpha', 1));
  w.mail.children.alpha = [folder('zeta', 'Zeta')];
  await w.folders.round();
  const alpha = topFolder(w, 'Alpha');
  await w.folders.opened(alpha);
  const zeta = alpha.children[0];
  // in Outlook, Alpha and Zeta, which it held, both moved into Projects; he opens Projects (Alpha sorts first)
  w.mail.top = w.mail.top.filter((f) => f.id !== 'alpha');
  w.mail.children = { projects: [folder('alpha', 'Alpha'), folder('budget', 'Budget'), folder('zeta', 'Zeta')] };
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  assert.deepStrictEqual(keysShown(w).slice(6),
    ['folder:alerts', 'folder:projects', 'folder:alpha', 'folder:budget', 'folder:zeta']);
  assert.strictEqual(projects.children[0], alpha);
  assert.strictEqual(projects.children[2], zeta);
  assert.deepStrictEqual(alpha.children, [], 'Zeta is no longer under Alpha');
});

test('a folder moved with the folder it held, both to the top level, is still one node each', async () => {
  const w = make();
  w.mail.top.find((f) => f.id === 'archive').childCount = 1;
  w.mail.children = { archive: [folder('alpha', 'Alpha', 1)], alpha: [folder('zeta', 'Zeta')] };
  await w.folders.round();
  const archive = topFolder(w, 'Archive');
  await w.folders.opened(archive);
  const alpha = archive.children[0];
  await w.folders.opened(alpha);
  const zeta = alpha.children[0];
  w.folders.closed(alpha);   // its folders stay as read, and the rounds leave it alone
  // in Outlook, Alpha and Zeta both moved out of Archive to the top level
  w.mail.top.find((f) => f.id === 'archive').childCount = 0;
  w.mail.children = {};
  w.mail.top.push(folder('alpha', 'Alpha'), folder('zeta', 'Zeta'));
  await w.folders.round();
  assert.deepStrictEqual(keysShown(w), ['folder:inbox', 'folder:sent', 'folder:drafts', 'folder:archive',
    'folder:deleted', 'folder:junk', 'folder:alerts', 'folder:alpha', 'folder:projects', 'folder:zeta']);
  assert.strictEqual(topFolder(w, 'Alpha'), alpha);
  assert.strictEqual(topFolder(w, 'Zeta'), zeta);
  assert.deepStrictEqual(alpha.children, [], 'Zeta is no longer under Alpha');
});

test('a folder Microsoft lists twice is one node: new or moved, at the top or inside a folder', async () => {
  const w = make();
  // new, and listed twice: at the top, and inside Projects
  w.mail.top.push(folder('later', 'Later'), folder('later', 'Later'));
  w.mail.children.projects = [folder('budget', 'Budget'), folder('budget', 'Budget')];
  await w.folders.round();
  const projects = topFolder(w, 'Projects');
  await w.folders.opened(projects);
  assert.deepStrictEqual(keysShown(w).slice(6), ['folder:alerts', 'folder:later', 'folder:projects', 'folder:budget']);
  const [later, budget] = [topFolder(w, 'Later'), projects.children[0]];
  // read again, and still listed twice: the same nodes, once each
  w.folders.closed(projects);
  await w.folders.round();
  await w.folders.opened(projects);
  assert.strictEqual(topFolder(w, 'Later'), later);
  assert.deepStrictEqual(projects.children, [budget]);
  // Budget moved to the top in Outlook, and listed there twice: the same node, out of Projects, once
  w.mail.children.projects = [];
  w.mail.top.push(folder('budget', 'Budget'), folder('budget', 'Budget'));
  await w.folders.round();
  assert.deepStrictEqual(keysShown(w).slice(6), ['folder:alerts', 'folder:budget', 'folder:later', 'folder:projects']);
  assert.strictEqual(topFolder(w, 'Budget'), budget);
});

test('a folder moved into one whose first read lists it twice is one node there, and the reads after it go on',
  async () => {
    const w = make();
    w.mail.top.find((f) => f.id === 'archive').childCount = 1;
    w.mail.children.archive = [];
    w.mail.top.push(folder('trips', 'Trips'));
    w.mail.messages.trips = emails('trips', 3);
    await w.folders.round();
    const trips = topFolder(w, 'Trips');
    await w.folders.opened(trips);
    const rows = trips.rows;
    // moved into Archive in Outlook; he opens Archive before the next round, and its first read lists Trips twice
    w.mail.top = w.mail.top.filter((f) => f.id !== 'trips');
    w.mail.children.archive = [folder('trips', 'Trips'), folder('trips', 'Trips')];
    const archive = topFolder(w, 'Archive');
    await w.folders.opened(archive);
    assert.deepStrictEqual(keysShown(w), ['folder:inbox', 'folder:sent', 'folder:drafts', 'folder:archive',
      'folder:trips', 'folder:deleted', 'folder:junk', 'folder:alerts', 'folder:projects']);
    assert.deepStrictEqual(archive.children, [trips]);
    assert.strictEqual(archive.error, null);
    assert.strictEqual(trips.rows, rows);
    // the next round reads the list, then Archive, then Trips inside it
    w.mail.calls.length = 0;
    await w.folders.round();
    assert.deepStrictEqual(w.mail.calls.map((c) => c.slice(0, 2)), [['wellKnown'], ['topFolders'], ['addresses'],
      ['childFolders', 'archive'], ['folderPage', 'archive'], ['folderPage', 'trips']]);
    assert.deepStrictEqual(archive.children, [trips]);
  });

test("an error nobody expected, in placing what a folder's read found, shows as a failed read and holds nothing up",
  async () => {
    const w = await listed();
    const projects = topFolder(w, 'Projects');
    const listing = w.mail.childFolders;
    w.mail.childFolders = (id) => w.mail.call('childFolders', [id], () => [null]);   // a list with a hole in it
    await w.folders.opened(projects);
    assert.strictEqual(projects.error, 'read');
    assert.strictEqual(projects.children, null);
    assert.deepStrictEqual(w.changes, [projects]);
    await w.folders.round();   // read again, as an open folder is, and still not placed
    assert.strictEqual(called(w, 'childFolders').length, 2);
    w.mail.childFolders = listing;
    await w.folders.round();
    assert.strictEqual(projects.error, null);
    assert.deepStrictEqual(projects.children.map((n) => n.key), ['folder:budget']);
  });

test('a round that ends in an error nobody expected holds back no later round', async () => {
  const w = make();
  const known = w.mail.wellKnown;
  w.mail.wellKnown = () => w.mail.call('wellKnown', [], () => null);   // not the names it asks for
  await w.folders.round().catch(() => {});   // the host logs what it says
  w.mail.wellKnown = known;
  w.mail.calls.length = 0;
  await w.folders.round();
  assert.deepStrictEqual(w.mail.calls.map((c) => c[0]), ['wellKnown', 'topFolders', 'addresses']);
  assert.strictEqual(w.folders.list.state, 'ready');
});

test('a read that ends after Sign Out shows nothing', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 3);
  const inbox = topFolder(w, 'Inbox');
  const gate = w.mail.hold('folderPage', 'inbox');
  const opening = w.folders.opened(inbox);
  const waiting = w.folders.opened(topFolder(w, 'Alerts'));   // its turn comes after
  await until(() => called(w, 'folderPage').length === 1);
  w.folders.forget();
  gate.resolve();
  await Promise.all([opening, waiting]);
  assert.deepStrictEqual(w.folders.list.top, []);
  assert.strictEqual(inbox.rows, null);
  assert.deepStrictEqual(foldersRead(w), ['inbox'], 'a read waiting its turn is not made');
  // a round's list of folders, the same: no folder of the other mailbox shows, nor his addresses
  const listGate = w.mail.hold('topFolders');
  const round = w.folders.round();
  await until(() => called(w, 'topFolders').length === 1);
  w.folders.forget();
  listGate.resolve();
  await round;
  assert.deepStrictEqual(w.folders.list, { state: 'unread', top: [] });
  assert.strictEqual(w.folders.mine.size, 0);
  // and a search's
  w.mail.found.budget = [email('elsewhere', 1)];
  const searchGate = w.mail.hold('searchPage');
  const finding = w.folders.find('budget');
  const search = w.folders.search;
  await until(() => called(w, 'searchPage').length === 1);
  w.folders.forget();
  searchGate.resolve();
  await finding;
  assert.strictEqual(w.folders.search, null);
  assert.strictEqual(search.rows, null);
  assert.deepStrictEqual(called(w, 'folderName'), []);
});

test('a read begun under another sign-in shows nothing', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 3);
  const inbox = topFolder(w, 'Inbox');
  const gate = w.mail.hold('folderPage', 'inbox');
  const opening = w.folders.opened(inbox);
  await until(() => called(w, 'folderPage').length === 1);
  w.signIn = signInTo(w.mail);   // signed in again: a sign-in of its own
  gate.resolve();
  await opening;
  assert.strictEqual(inbox.rows, null);
  assert.strictEqual(inbox.error, null);
  // a round's list too; and a round of the new sign-in, asked meanwhile, isn't held back by the old one
  const shown = w.folders.list.top.map((n) => n.id);
  w.mail.top.push(folder('later', 'Later'));
  const oldGate = w.mail.hold('topFolders');
  const first = w.folders.round();
  await until(() => called(w, 'topFolders').length === 1);
  const other = fakeMail();
  other.known = { inbox: 'inbox-2' };
  other.top = [folder('inbox-2', 'Inbox')];
  const newGate = other.hold('topFolders');
  w.signIn = signInTo(other);
  const second = w.folders.round();
  oldGate.resolve();
  await first;
  assert.deepStrictEqual(w.folders.list.top.map((n) => n.id), shown);
  newGate.resolve();
  await second;
  assert.deepStrictEqual(w.folders.list.top.map((n) => n.id), ['inbox-2']);
});

test("two opens while a folder's first read runs make one read", async () => {
  const w = await listed();
  w.mail.messages.projects = emails('projects', 30);
  const projects = topFolder(w, 'Projects');
  const gate = w.mail.hold('childFolders', 'projects');
  const expanded = w.folders.opened(projects);   // the expand event
  const asked = w.folders.opened(projects);      // getChildren
  assert.strictEqual(asked, expanded);
  gate.resolve();
  await Promise.all([expanded, asked]);
  assert.strictEqual(called(w, 'childFolders').length, 1);
  assert.strictEqual(called(w, 'folderPage').length, 1);
  assert.deepStrictEqual(ids(projects.rows), ids(emails('projects', 25)));
  await w.folders.opened(projects);   // asked again once it shows (its change fired): nothing more is read
  assert.strictEqual(called(w, 'folderPage').length, 1);
  // a round that comes to a folder while it is opened waits for that read, which shows, and adds none of its own
  const alerts = topFolder(w, 'Alerts');
  w.mail.messages.alerts = emails('alerts', 2);
  const listGate = w.mail.hold('wellKnown');
  const round = w.folders.round();
  await until(() => called(w, 'wellKnown').length === 1);
  const opening = w.folders.opened(alerts);
  listGate.resolve();
  await opening;
  assert.deepStrictEqual(ids(alerts.rows), ids(emails('alerts', 2)));
  await round;
  assert.deepStrictEqual(foldersRead(w), ['projects', 'alerts', 'projects']);
});

test('a More… pressed while its folder is read waits for that read, then goes on from where it stopped', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 60);
  const inbox = topFolder(w, 'Inbox');
  const gate = w.mail.hold('folderPage', 'inbox');
  const opening = w.folders.opened(inbox);
  const more = w.folders.more(inbox);
  gate.resolve();
  await Promise.all([opening, more]);
  assert.deepStrictEqual(ids(inbox.rows), ids(emails('inbox', 50)));
  assert.deepStrictEqual(called(w, 'folderPage').map((c) => c[2]), [undefined, '25']);
});

test('a read that ends after a newer one of its folder was asked changes nothing', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 3);
  const inbox = topFolder(w, 'Inbox');
  w.mail.fail('folderPage', 'inbox', graphError(503));
  await w.folders.opened(inbox);                  // Couldn't read this folder.
  const older = w.mail.hold('folderPage', 'inbox');
  const round = w.folders.round();                // reads it again, and is held
  await until(() => called(w, 'folderPage').length === 2);
  const newer = w.mail.hold('folderPage', 'inbox');
  const retried = [w.folders.retry(inbox), w.folders.retry(inbox)];   // he clicks it, twice, meanwhile
  w.changes.length = 0;
  older.resolve();
  await until(() => called(w, 'folderPage').length === 3);
  assert.strictEqual(inbox.rows, null, 'the older read, overtaken, changed nothing');
  assert.strictEqual(inbox.error, 'read');
  assert.deepStrictEqual(w.changes, []);
  w.mail.messages.inbox = emails('inbox', 4);
  newer.resolve();
  await Promise.all([round, ...retried]);
  assert.deepStrictEqual(ids(inbox.rows), ids(emails('inbox', 4)));
  assert.strictEqual(inbox.error, null);
  assert.strictEqual(called(w, 'folderPage').length, 3, 'the first click, overtaken before its turn, read nothing');
});

test('a folder opened again after it was closed is read again', async () => {
  const w = await listed();
  w.mail.messages.inbox = emails('inbox', 3);
  const inbox = topFolder(w, 'Inbox');
  await w.folders.opened(inbox);
  w.folders.closed(inbox);
  assert.strictEqual(inbox.open, false);
  await w.folders.round();
  assert.strictEqual(called(w, 'folderPage').length, 1, 'a closed folder is not read by a round');
  w.mail.messages.inbox = [email('inbox', 0), ...emails('inbox', 3)];
  await w.folders.opened(inbox);
  assert.strictEqual(inbox.open, true);
  assert.deepStrictEqual(ids(inbox.rows), ['inbox-m0', ...ids(emails('inbox', 3))]);
  await w.folders.opened(inbox);   // asked again while open: nothing more is read
  assert.strictEqual(called(w, 'folderPage').length, 2);
  // closed and opened again while a read of it runs: that read is the one it shows
  w.folders.closed(inbox);
  const gate = w.mail.hold('folderPage', 'inbox');
  const reopened = w.folders.opened(inbox);
  w.folders.closed(inbox);
  const again = w.folders.opened(inbox);
  gate.resolve();
  await Promise.all([reopened, again]);
  await w.folders.opened(inbox);
  assert.strictEqual(called(w, 'folderPage').length, 3);
});

test('a search: 25 threads at the top; a new one replaces it; closing it keeps its words for the box', async () => {
  const w = await listed();
  w.mail.found.budget = emails('inbox', 30);
  w.mail.found.kickoff = emails('sent', 2);
  await w.folders.find('budget');
  const budget = w.folders.search;
  assert.deepStrictEqual({ ...budget, rows: ids(budget.rows) }, {
    kind: 'search', key: 'search', words: 'budget', open: true, rows: ids(emails('inbox', 25)), done: false,
    error: null, retrying: false,
  });
  assert.strictEqual(w.folders.lastWords, 'budget');
  assert.deepStrictEqual(w.changes, [null, budget]);
  await w.folders.more(budget);
  assert.deepStrictEqual(ids(budget.rows), ids(emails('inbox', 30)));
  assert.strictEqual(budget.done, true);
  await w.folders.find('kickoff');
  assert.notStrictEqual(w.folders.search, budget);
  assert.strictEqual(w.folders.search.words, 'kickoff');
  assert.deepStrictEqual(ids(w.folders.search.rows), ids(emails('sent', 2)));
  w.changes.length = 0;
  w.folders.closeSearch();
  assert.strictEqual(w.folders.search, null);
  assert.strictEqual(w.folders.lastWords, 'kickoff');
  assert.deepStrictEqual(w.changes, [null]);
});

test("a search's read that ends after a new search, or after Close Search, shows nothing", async () => {
  const w = await listed();
  w.mail.found.budget = emails('inbox', 3);
  w.mail.found.kickoff = emails('sent', 2);
  const gate = w.mail.hold('searchPage', 'budget');
  const first = w.folders.find('budget');
  const budget = w.folders.search;
  await until(() => called(w, 'searchPage').length === 1);
  const second = w.folders.find('kickoff');
  gate.resolve();
  await Promise.all([first, second]);
  assert.strictEqual(budget.rows, null);
  assert.deepStrictEqual(ids(w.folders.search.rows), ids(emails('sent', 2)));
  const again = w.mail.hold('searchPage', 'budget');
  const third = w.folders.find('budget');
  const closed = w.folders.search;
  await until(() => called(w, 'searchPage').length === 3);
  w.folders.closeSearch();
  again.resolve();
  await third;
  assert.strictEqual(closed.rows, null);
  assert.strictEqual(w.folders.search, null);
});

test('the search is read by the rounds while it is open: closed, it is not; opened again, it is read at once',
  async () => {
    const w = await listed();
    w.mail.found.budget = emails('inbox', 3);
    await w.folders.find('budget');
    const search = w.folders.search;
    assert.strictEqual(search.open, true, 'it starts open');
    await w.folders.round();
    assert.strictEqual(called(w, 'searchPage').length, 2, 'a round reads it while it is open');
    w.folders.closed(search);
    assert.strictEqual(search.open, false);
    await w.folders.round();
    assert.strictEqual(called(w, 'searchPage').length, 2, 'and leaves it alone while it is closed');
    w.mail.found.budget = [email('inbox', 0), ...emails('inbox', 3)];
    await w.folders.opened(search);
    assert.strictEqual(search.open, true);
    assert.strictEqual(called(w, 'searchPage').length, 3, 'opened again, it is read at once');
    assert.deepStrictEqual(ids(search.rows), ['inbox-m0', ...ids(emails('inbox', 3))]);
    await w.folders.round();
    assert.strictEqual(called(w, 'searchPage').length, 4, 'and by the rounds again');
  });

test('words Microsoft refuses say so', async () => {
  const w = await listed();
  w.mail.fail('searchPage', 'from:', graphError(400));
  await w.folders.find('from:');
  assert.strictEqual(w.folders.search.error, 'words');
  assert.strictEqual(w.folders.search.rows, null);
  await w.folders.retry(w.folders.search);   // the same words would be refused again: the box opens instead
  await w.folders.round();
  assert.strictEqual(called(w, 'searchPage').length, 1);
  // a search that can't be read for another reason says so (Couldn't search.)
  w.mail.fail('searchPage', 'kickoff', graphError(503));
  await w.folders.find('kickoff');
  assert.strictEqual(w.folders.search.error, 'read');
  // refused on a later read, the rows stay, as for any later read that fails
  w.mail.found.budget = emails('inbox', 3);
  await w.folders.find('budget');
  w.mail.fail('searchPage', 'budget', graphError(400));
  await w.folders.round();
  assert.strictEqual(w.folders.search.error, null);
  assert.strictEqual(w.folders.search.retrying, true);
  assert.deepStrictEqual(ids(w.folders.search.rows), ids(emails('inbox', 3)));
});

test("a search's rows name their folders, a folder not yet known read once", async () => {
  const w = await listed();
  await w.folders.opened(topFolder(w, 'Projects'));   // Budget, inside it, is known from then on
  w.changes.length = 0;
  w.mail.calls.length = 0;
  w.mail.names = { z: 'Receipts', y: 'Old' };
  w.mail.found.budget = [email('inbox', 1), email('z', 2), email('z', 3), email('y', 4), email('budget', 5)];
  w.mail.found.kickoff = [email('z', 6), email('y', 7)];
  w.mail.fail('folderName', 'y', graphError(403));
  await w.folders.find('budget');
  const search = w.folders.search;
  assert.strictEqual(w.folders.nameOf('z'), 'Receipts');
  assert.strictEqual(w.folders.nameOf('inbox'), 'Inbox');
  assert.strictEqual(w.folders.nameOf('budget'), 'Budget');
  assert.strictEqual(w.folders.nameOf('y'), undefined, 'its read failed: left unnamed');
  assert.deepStrictEqual(w.changes, [null, search, search], 'the rows, then the names of their folders');
  await w.folders.find('kickoff');
  assert.deepStrictEqual(called(w, 'folderName'), [['folderName', 'z'], ['folderName', 'y']]);
});

test('a name lookup that finds Microsoft busy stops the lookups, and a later page makes them', async () => {
  const w = await listed();
  w.mail.names = { a: 'Receipts', b: 'Old', c: 'Travel' };
  // the first page has rows in a, b and c, not yet known, and in the Inbox; More… finds one more in each
  w.mail.found.budget = [email('a', 1), email('b', 2), email('c', 3), ...emails('inbox', 22),
    email('a', 4), email('b', 5), email('c', 6)];
  w.mail.fail('folderName', 'a', graphError(429, 60000));
  await w.folders.find('budget');
  assert.deepStrictEqual(called(w, 'folderName'), [['folderName', 'a']], 'Microsoft busy: nothing more is asked');
  assert.strictEqual(w.folders.nameOf('a'), undefined);
  await w.folders.round();   // its Retry-After holds back the rounds, as any read's does
  assert.deepStrictEqual(called(w, 'topFolders'), []);
  await w.folders.more(w.folders.search);   // his own read isn't held: its page's folders are looked up, a too
  assert.deepStrictEqual(called(w, 'folderName').map((c) => c[1]), ['a', 'a', 'b', 'c']);
  assert.deepStrictEqual(['a', 'b', 'c'].map((id) => w.folders.nameOf(id)), ['Receipts', 'Old', 'Travel']);
  w.t += 61000;   // once it has passed, the rounds run again
  await w.folders.round();
  assert.strictEqual(called(w, 'topFolders').length, 1);
});

test('Sign Out forgets the search and its words', async () => {
  const w = await listed();
  w.mail.names = { z: 'Receipts' };
  w.mail.found.budget = [email('z', 1)];
  await w.folders.find('budget');
  await w.folders.opened(topFolder(w, 'Inbox'));
  w.mail.fail('folderPage', 'inbox', graphError(429, 300000));
  await w.folders.round();   // Microsoft asks for 5 minutes
  w.changes.length = 0;
  w.folders.forget();
  assert.strictEqual(w.folders.search, null);
  assert.strictEqual(w.folders.lastWords, '');
  assert.deepStrictEqual(w.folders.list, { state: 'unread', top: [] });
  assert.strictEqual(w.folders.nameOf('inbox'), undefined);
  assert.strictEqual(w.folders.nameOf('z'), undefined);
  assert.strictEqual(w.folders.mine.size, 0);
  assert.deepStrictEqual(w.changes, [null]);
  // what was learnt of that mailbox holds nothing back: the next round runs, and a folder is named afresh
  await w.folders.round();
  assert.strictEqual(w.folders.list.state, 'ready');
  await w.folders.find('budget');
  assert.strictEqual(w.folders.nameOf('z'), 'Receipts');
  assert.deepStrictEqual(called(w, 'folderName'), [['folderName', 'z'], ['folderName', 'z']]);
});

test('nothing is read without a sign-in', async () => {
  const w = await listed();
  w.mail.messages = { inbox: emails('inbox', 3), alerts: emails('alerts', 30) };
  w.mail.found.budget = emails('inbox', 2);
  const [inbox, alerts] = [topFolder(w, 'Inbox'), topFolder(w, 'Alerts')];
  await w.folders.opened(alerts);   // 25 of its 30 threads: More… would have more to read
  w.mail.calls.length = 0;
  w.signIn = null;
  await w.folders.round();
  await w.folders.opened(inbox);
  await w.folders.more(alerts);
  await w.folders.retry(inbox);
  await w.folders.retry('list');
  await w.folders.find('budget');
  assert.deepStrictEqual(w.mail.calls, []);
  assert.strictEqual(inbox.open, true);
  assert.strictEqual(inbox.rows, null);
  // signed in again, the next round reads the folder he opened, and the search
  w.signIn = signInTo(w.mail);
  await w.folders.round();
  assert.deepStrictEqual(ids(inbox.rows), ids(emails('inbox', 3)));
  assert.deepStrictEqual(ids(w.folders.search.rows), ids(emails('inbox', 2)));
});

test('his addresses come with a read', async () => {
  const w = make();
  await w.folders.round();
  assert.deepStrictEqual([...w.folders.mine], ['ben.carter@example.com']);
});
