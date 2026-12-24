'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createChatNames, FRESH_MS, WALK_PAGES } = require('../src/chatNames');

const ME = 'u-me';
const chat = (id, topic, day, members = ['Dana Wu'], chatType = 'group') => ({ id, topic, chatType,
  lastMessagePreview: { createdDateTime: `2026-12-${day}T20:00:00Z` },
  members: [{ userId: ME, displayName: 'Lee Park' }, ...members.map((n) => ({ userId: 'u-' + n, displayName: n }))] });
const mk = (over = {}) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-names-')), 'cache', 'chat-names.teams');
  const at = { now: Date.UTC(2026, 11, 20, 12) }, logs = [], lists = [];
  const names = createChatNames(Object.assign({ file, now: () => at.now, log: (m) => logs.push(m),
    list: async (pages) => { lists.push(pages); return { chats: at.chats || [], more: !!at.more }; } }, over));
  return { file, names, at, logs, lists, text: () => fs.readFileSync(file, 'utf8'), rows: () => fs.readFileSync(file, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')) };
};

test('the walk writes every chat, newest first: its name, day and id on one line', async () => {
  const h = mk();
  h.at.chats = [chat('19:b@thread.v2', 'Amber relay weekly', '18'), chat('19:a@thread.v2', null, '02', ['Dana Wu'], 'oneOnOne'), chat('19:c@thread.v2', null, '01', ['Dana Wu', 'Omar Haddad'])];
  await h.names.walk(ME);
  assert.deepStrictEqual(h.lists, [WALK_PAGES]);
  assert.deepStrictEqual(h.rows(), ['Amber relay weekly | 2026-12-18 | 19:b@thread.v2', 'Dana Wu | 2026-12-02 | 19:a@thread.v2', 'Dana, Omar | 2026-12-01 | 19:c@thread.v2']);
  assert.match(h.text(), /^# Teams chats, by name: 3\n/);
  assert.ok(!/more chats than these/.test(h.text()));
});

test('a list Graph has more after says so', async () => {
  const h = mk(); h.at.chats = [chat('1', 'One', '18')]; h.at.more = true;
  await h.names.walk(ME);
  assert.match(h.text(), /^# There are more chats than these: the newest are here\.$/m);
});

test('the file is only its owner\'s to read, in a folder that is too', async () => {
  const h = mk(); h.at.chats = [chat('1', 'One', '18')];
  await h.names.walk(ME);
  assert.strictEqual(fs.statSync(h.file).mode & 0o777, 0o600);
  assert.strictEqual(fs.statSync(path.dirname(h.file)).mode & 0o777, 0o700);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(h.file)), ['chat-names.teams'], 'no temporary file left');
});

test('a name is one line, cannot pass for a header, and is hidden as the copies are', async () => {
  const h = mk({ hide: (t) => t.replace('hunter2', '[secret hidden]') });
  h.at.chats = [chat('1', '# Teams chats\nhunter2 | x', '18')];
  await h.names.walk(ME);
  assert.deepStrictEqual(h.text().split('\n').filter((l) => l.includes('secret hidden')), [' # Teams chats [secret hidden] / x | 2026-12-18 | 1']);
});

test('due: with no file, one of another account, or one older than the limit; not with a fresh one', async () => {
  const h = mk(); h.at.chats = [chat('1', 'One', '18')];
  assert.strictEqual(h.names.due(ME), true);
  await h.names.walk(ME);
  assert.strictEqual(h.names.due(ME), false);
  assert.strictEqual(h.names.due('u-other'), true);
  h.at.now += FRESH_MS - 1; assert.strictEqual(h.names.due(ME), false);
  h.at.now += 1; assert.strictEqual(h.names.due(ME), true);
  h.at.now -= 2 * FRESH_MS; assert.strictEqual(h.names.due(ME), true, 'a time ahead of the clock counts for nothing');
});

test('merge: a new chat goes in, a renamed one changes, the others stay; it does not make the list look freshly read', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10'), chat('b', 'Blue', '09')]; h.at.more = true;
  await h.names.walk(ME);
  h.at.now += FRESH_MS - 1;
  h.names.merge([chat('c', 'Copper', '19'), chat('b', 'Blue relay', '18')], ME);
  assert.deepStrictEqual(h.rows(), ['Copper | 2026-12-19 | c', 'Blue relay | 2026-12-18 | b', 'Amber | 2026-12-10 | a']);
  assert.match(h.text(), /^# Teams chats, by name: 3\n/);
  assert.match(h.text(), /more chats than these/);
  h.at.now += 1;
  assert.strictEqual(h.names.due(ME), true);
});

test('merge: a name alone that changed goes in, and so does a day alone; one with no message yet stays last', async () => {
  const h = mk(); h.at.chats = [{ id: 'n', topic: 'New', chatType: 'group', members: [] }, chat('a', 'Amber', '10'), chat('b', 'Blue', '09')];
  await h.names.walk(ME);
  assert.deepStrictEqual(h.rows(), ['Amber | 2026-12-10 | a', 'Blue | 2026-12-09 | b', 'New | - | n']);
  h.names.merge([chat('b', 'Blue relay', '09')], ME);
  assert.deepStrictEqual(h.rows(), ['Amber | 2026-12-10 | a', 'Blue relay | 2026-12-09 | b', 'New | - | n']);
  h.names.merge([chat('b', 'Blue relay', '11')], ME);
  assert.deepStrictEqual(h.rows(), ['Blue relay | 2026-12-11 | b', 'Amber | 2026-12-10 | a', 'New | - | n']);
});

test('a file with another first line is none of ours: due, and no chat goes into it', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10')];
  await h.names.walk(ME);
  const other = h.text().replace('# Teams chats, by name: ', '# Something else: ');
  fs.writeFileSync(h.file, other);
  assert.strictEqual(h.names.due(ME), true);
  h.names.merge([chat('b', 'Blue', '11')], ME);
  assert.strictEqual(h.text(), other);
});

test('merge: nothing changed writes nothing', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10')];
  await h.names.walk(ME);
  const was = fs.statSync(h.file).ino;
  h.names.merge([chat('a', 'Amber', '10')], ME);
  assert.strictEqual(fs.statSync(h.file).ino, was);
});

test('merge: no list yet, or another account\'s, is left to the walk', async () => {
  const h = mk();
  h.names.merge([chat('a', 'Amber', '10')], ME);
  assert.ok(!fs.existsSync(h.file));
  h.at.chats = [chat('a', 'Amber', '10')];
  await h.names.walk(ME);
  h.names.merge([chat('b', 'Blue', '11')], 'u-other');
  assert.deepStrictEqual(h.rows(), ['Amber | 2026-12-10 | a']);
});

test('off: nothing is due, read or written', async () => {
  const h = mk({ enabled: () => false }); h.at.chats = [chat('a', 'Amber', '10')];
  assert.strictEqual(h.names.due(ME), false);
  await h.names.walk(ME); h.names.merge(h.at.chats, ME);
  assert.deepStrictEqual(h.lists, []);
  assert.ok(!fs.existsSync(h.file));
});

test('a walk that outlives its account, or the switch, writes nothing', async () => {
  let on = true;
  const h = mk({ enabled: () => on }); h.at.chats = [chat('a', 'Amber', '10')];
  await h.names.walk(ME, () => false);
  assert.ok(!fs.existsSync(h.file));
  const walking = h.names.walk(ME); on = false; await walking;
  assert.ok(!fs.existsSync(h.file));
});

test('a failed read keeps the list there is, and is the caller\'s to see', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10')];
  await h.names.walk(ME);
  const bad = createChatNames({ file: h.file, list: async () => { throw Object.assign(new Error('slow down'), { status: 429 }); } });
  await assert.rejects(bad.walk(ME), { status: 429 });
  assert.deepStrictEqual(h.rows(), ['Amber | 2026-12-10 | a']);
});

test('a write that fails is logged without a chat\'s name, and never thrown', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10')];
  fs.mkdirSync(path.dirname(path.dirname(h.file)), { recursive: true });
  fs.writeFileSync(path.dirname(h.file), 'a file where the folder goes');
  await h.names.walk(ME);
  assert.strictEqual(h.logs.length, 1);
  assert.ok(!h.logs[0].includes('Amber'));
});

test('drop deletes it, and is quiet with none', async () => {
  const h = mk(); h.at.chats = [chat('a', 'Amber', '10')];
  h.names.drop();
  await h.names.walk(ME);
  h.names.drop();
  assert.ok(!fs.existsSync(h.file));
});

test('a chat with no message yet has no day; one with no id is left out', async () => {
  const h = mk();
  h.at.chats = [chat('a', 'Amber', '10'), { id: 'n', topic: 'New', chatType: 'group', members: [] }, { topic: 'No id' }];
  await h.names.walk(ME);
  assert.deepStrictEqual(h.rows(), ['Amber | 2026-12-10 | a', 'New | - | n']);
});
