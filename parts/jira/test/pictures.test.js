'use strict';
// src/pictures.js: which of an item's files a picture in its text is, and how it is read for the tab.
const test = require('node:test'); const assert = require('node:assert');
const { createPictures, pageFiles, ticketFiles } = require('../src/pictures');
const { JiraError, ConfluenceUnavailable, Offline, TooBig } = require('../src/http');
const { SignInNeeded } = require('../src/auth');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const HEADS = { png: PNG, jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), gif: Buffer.from('GIF89a...'), webp: Buffer.from('RIFF\0\0\0\0WEBPVP8 ') };
const MB = 1024 * 1024;
const f = (id, over = {}) => ({ id, name: `${id}.png`, type: 'image/png', size: 100, ...over });
const turns = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

/** Confluence with `lists`, the files of each page by its id; an Error in place of a list is what asking for it fails with. */
function confluence(lists) {
  const calls = [];
  return { calls,
    attachments: async (page) => { calls.push(['list', page]); const l = typeof lists[page] === 'function' ? lists[page]() : lists[page]; if (l instanceof Error) throw l; return l; },
    attachment: async (page, id, max) => { calls.push(['read', page, id, max]); return PNG; } };
}
/** Jira with a ticket's `files`, each with `media`, the id a text has it by (an Error: what asking for that fails with). */
function jira(files) {
  const calls = []; let most = 0, now = 0;
  return { calls, most: () => most,
    attachments: async (key) => { calls.push(['list', key]); return files.map(({ media, ...x }) => x); },
    attachment: async (id, max) => { calls.push(['read', id, max]); return PNG; },
    attachmentMedia: async (id) => {
      calls.push(['id', id]); most = Math.max(most, ++now); await turns(1); now--;
      let { media } = files.find((x) => x.id === id);
      if (typeof media === 'function') media = media();
      if (media instanceof Error) throw media;
      return media;
    } };
}
const named = (x) => x && x.name;

test("a page's picture is the file with its id, whatever it is called; the page's files are asked for once", async () => {
  const c = confluence({ 7: [f('a1', { fileId: 'm1' }), f('a2', { fileId: 'm2', name: 'plan.png' })] }), find = pageFiles(c, '7');
  const [one, two] = await Promise.all([find({ id: 'm1' }), find({ id: 'm2', name: 'a1.png' })]);
  assert.deepStrictEqual([one.name, two.name, two.type, two.size], ['a1.png', 'plan.png', 'image/png', 100]);
  assert.deepStrictEqual(await two.read(50), PNG);
  assert.strictEqual(await find({ id: 'm3' }), null);
  assert.deepStrictEqual(c.calls, [['list', '7'], ['read', '7', 'a2', 50]]);
});
test("a page's picture that no file has the id of is the one file of its name; of two such files it is neither", async () => {
  const c = confluence({ 7: [f('a1', { fileId: 'm1' }), f('a2', { fileId: 'm2', name: 'two.png' }), f('a3', { fileId: 'm3', name: 'two.png' })] }), find = pageFiles(c, '7');
  assert.strictEqual(named(await find({ id: 'old', name: 'a1.png', collection: 'contentId-7' })), 'a1.png');
  assert.strictEqual(await find({ id: 'old', name: 'two.png' }), null);
  assert.strictEqual(await find({ id: 'old', name: 'none.png', collection: 'contentId-7' }), null);
  assert.strictEqual(c.calls.length, 1, "its own page's files aren't asked for again");
});
test("a picture that belongs to another page is looked for among that page's files, not by its name here", async () => {
  const c = confluence({ 7: [f('a0', { fileId: 'm0' }), f('a1', { fileId: 'm1', name: 'same.png' })], 8: [f('b1', { fileId: 'n1', name: 'same.png' }), f('b2', { fileId: 'n2' })] }), find = pageFiles(c, '7');
  const x = await find({ id: 'n2', name: 'his words for it', collection: 'contentId-8' });
  await x.read(9);
  assert.deepStrictEqual(c.calls, [['list', '7'], ['list', '8'], ['read', '8', 'b2', 9]]);
  await (await find({ id: 'gone', name: 'same.png', collection: 'contentId-8' })).read(9);
  assert.deepStrictEqual(c.calls.slice(3), [['read', '8', 'b1', 9]]);
  assert.strictEqual(named(await find({ id: 'm1', name: 'x', collection: 'contentId-8' })), 'same.png', "with its id it is this page's");
  assert.strictEqual(named(await find({ id: 'gone', name: 'same.png', collection: 'MediaServicesSample' })), 'same.png', 'no page is named');
});
test("another page that is gone, or that he may not see, has no picture for this one, and is asked about once", async () => {
  const theirs = { id: 'n1', name: 'same.png', collection: 'contentId-8' };
  for (const status of [403, 404]) {
    const c = confluence({ 7: [f('a1', { fileId: 'm1', name: 'same.png' })], 8: new JiraError(status) }), find = pageFiles(c, '7');
    assert.deepStrictEqual([await find(theirs), await find(theirs)], [null, null], "nor is this page's file of the same name it");
    assert.deepStrictEqual(c.calls, [['list', '7'], ['list', '8']]);
  }
  // what isn't known for now is another matter, and so is what Confluence says of the page itself
  for (const [page, e] of [[8, new JiraError(503)], [8, new JiraError(429)], [8, new ConfluenceUnavailable()], [7, new JiraError(404)]]) {
    await assert.rejects(pageFiles(confluence({ 7: [], 8: [], [page]: e }), '7')(theirs), (x) => x === e);
  }
});
test("a page's files that couldn't be listed are asked for again", async () => {
  let n = 0; const c = confluence({ 7: () => (n++ ? [f('a1', { fileId: 'm1' })] : new Offline()) }), find = pageFiles(c, '7');
  await assert.rejects(find({ id: 'm1' }), Offline);
  assert.strictEqual(named(await find({ id: 'm1' })), 'a1.png');
});

test("the names of a page's files, by the ids its text has them by, are of the same one question", async () => {
  const c = confluence({ 7: [f('a1', { fileId: 'm1' }), f('a2', { fileId: 'm2', name: 'plan.pdf' })] }), find = pageFiles(c, '7');
  const [names] = await Promise.all([find.names(), find({ id: 'm1' })]);
  assert.deepStrictEqual([...names], [['m1', 'a1.png'], ['m2', 'plan.pdf']]);
  assert.strictEqual(c.calls.length, 1);
});

test("a ticket's picture is the one file of its name, with no other question", async () => {
  const j = jira([f('1'), f('2', { media: 'x' })]), find = ticketFiles(j, 'ACME-1');
  const [x] = await Promise.all([find({ id: 'any', name: '2.png' }), find({ id: 'any', name: '1.png' })]);
  assert.deepStrictEqual([x.name, x.type, x.size, await x.read(50)], ['2.png', 'image/png', 100, PNG]);
  assert.deepStrictEqual(j.calls, [['list', 'ACME-1'], ['read', '2', 50]]);
});
test("of a ticket's files with one name, a picture is the one with its id", async () => {
  const same = { name: 'image.png' }, j = jira([f('1', { ...same, media: 'm1' }), f('2', { media: 'm9' }), f('3', { ...same, media: 'm3' })]), find = ticketFiles(j, 'ACME-1');
  const x = await find({ id: 'M3', name: 'image.png' });
  await x.read(9);
  assert.deepStrictEqual(j.calls, [['list', 'ACME-1'], ['id', '1'], ['id', '3'], ['read', '3', 9]]);
  assert.strictEqual(await find({ id: 'm9', name: 'image.png' }), null, "another file's id, under a name it hasn't");
  assert.strictEqual(j.calls.length, 4, 'the ids are asked for once');
});
test("a ticket's picture with no name, or one no file has, is looked for by its id: pictures first, four at a time, twenty at most", async () => {
  const many = [f('pdf', { type: 'application/pdf', name: 'spec.pdf', media: 'mp' }), ...Array.from({ length: 24 }, (_, i) => f('p' + i, { media: 'm' + i }))];
  const j = jira(many), find = ticketFiles(j, 'ACME-1');
  assert.strictEqual(named(await find({ id: 'm5' })), 'p5.png');
  assert.deepStrictEqual(j.calls.slice(1).map((c) => c[1]), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'], 'no further than where it is found');
  assert.strictEqual(j.most(), 4);
  assert.strictEqual(named(await find({ id: 'm19', name: 'his words for it' })), 'p19.png');
  assert.strictEqual(await find({ id: 'm20' }), null);
  assert.strictEqual(j.calls.length, 1 + 20);
  const mixed = jira([...many.slice(0, 16), ...['d1', 'd2', 'd3', 'd4'].map((id) => f(id, { type: 'application/pdf', media: id }))]);
  assert.strictEqual(named(await ticketFiles(mixed, 'ACME-1')({ id: 'd4' })), 'd4.png', 'another file is found as well, after them');
  assert.deepStrictEqual(mixed.calls.slice(15).map((c) => c[1]), ['p14', 'pdf', 'd1', 'd2', 'd3', 'd4']);
});
test("a file whose id Jira won't tell is passed over; when Jira can't answer for now the picture fails, and the file is asked about again", async () => {
  for (const e of [new Offline(), new JiraError(429), new JiraError(500), new JiraError(503)]) {
    let n = 0;
    const j = jira([f('1', { media: new JiraError(404) }), f('2', { media: null }), f('3', { media: () => (n++ ? 'm3' : e) })]), find = ticketFiles(j, 'ACME-1');
    await assert.rejects(find({ id: 'm3' }), (x) => x === e);
    assert.strictEqual(named(await find({ id: 'm3' })), '3.png', e.message);
    assert.deepStrictEqual(j.calls.slice(1).map((c) => c[1]), ['1', '2', '3', '3']);
  }
});

/** A finder whose files are by their pictures' ids: read() gives `bytes`, or fails with an Error there. */
function finder(files) {
  const reads = [];
  const find = async ({ id }) => {
    const x = files[id];
    if (x instanceof Error) throw x;
    return x ? { size: 100, ...x, read: async (max) => { reads.push([id, max]); const b = typeof x.bytes === 'function' ? await x.bytes() : x.bytes; if (b instanceof Error) throw b; return b; } } : null;
  };
  return { find, reads };
}
test('a picture comes as data, by what its first bytes are, with the name of its file', async () => {
  for (const [kind, bytes] of Object.entries(HEADS)) {
    const { find, reads } = finder({ m: { name: 'a.png', type: 'image/png', bytes } });
    assert.deepStrictEqual(await createPictures(find).get({ id: 'm' }), { uri: `data:image/${kind};base64,${bytes.toString('base64')}`, name: 'a.png' });
    assert.deepStrictEqual(reads, [['m', 8 * MB]]);
  }
  for (const bytes of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html>', '', 'GIF', ' GIF89a', '\xff\xd8', 'RIFF\0\0\0\0WAVEfmt ', '    \0\0\0\0WEBPVP8 ']) {
    assert.deepStrictEqual(await createPictures(finder({ m: { name: 'a.png', type: 'image/png', bytes: Buffer.from(bytes, 'latin1') } }).find).get({ id: 'm' }), { uri: null, name: 'a.png' }, bytes);
  }
});
test('only a picture the tab can show is read, and none over 8 MB; of the others the name comes', async () => {
  const bytes = PNG;
  const yes = { jpg: { name: 'a', type: 'image/jpg', bytes }, jpeg: { name: 'a', type: 'IMAGE/JPEG', bytes }, gif: { name: 'a', type: 'image/gif', bytes }, webp: { name: 'a', type: 'image/webp', bytes },
    untyped: { name: 'a.PNG', type: 'application/octet-stream', bytes }, none: { name: 'a.jpeg', bytes }, full: { name: 'a.png', type: 'image/png', size: 8 * MB, bytes }, unsized: { name: 'a.png', type: 'image/png', size: undefined, bytes } };
  const no = { pdf: { name: 'a.pdf', type: 'application/pdf', bytes }, svg: { name: 'a.svg', type: 'image/svg+xml', bytes }, called: { name: 'a.png', type: 'text/html', bytes }, untyped2: { name: 'a.bin', type: 'application/octet-stream', bytes },
    video: { name: 'a.mp4', type: 'video/mp4', bytes }, big: { name: 'a.png', type: 'image/png', size: 8 * MB + 1, bytes } };
  const { find, reads } = finder({ ...yes, ...no }), p = createPictures(find);
  for (const id of Object.keys(yes)) assert.ok((await p.get({ id })).uri, id);
  assert.strictEqual(reads.length, Object.keys(yes).length);
  for (const [id, { name }] of Object.entries(no)) assert.deepStrictEqual(await p.get({ id }), { uri: null, name }, id);
  assert.deepStrictEqual(await p.get({ id: 'pdf-or-so' }), { uri: null, name: undefined }, 'no such file');
  assert.deepStrictEqual(await p.get({ id: 'full', nameOnly: true }), { uri: null, name: 'a.png' }, 'only its name was asked for');
  assert.strictEqual(reads.length, Object.keys(yes).length, 'none of these was read');
});
test('one that turns out too big as it is read is not asked for again; one that fails is, and the log names neither it nor its address', async () => {
  const lines = [], log = (l) => lines.push(l);
  const at = 'https://media.example.net/file/one?token=x';
  const { find } = finder({ big: { name: 'big.png', type: 'image/png', size: undefined, bytes: new TooBig() }, gone: { name: 'secret-plan.png', type: 'image/png', bytes: new JiraError(403, [at]) }, off: new Offline(at) });
  const p = createPictures(find, { log });
  assert.deepStrictEqual(await p.get({ id: 'big' }), { uri: null, name: 'big.png' });
  assert.deepStrictEqual(await p.get({ id: 'gone' }), { uri: null, name: 'secret-plan.png', again: true });
  assert.deepStrictEqual(await p.get({ id: 'off' }), { uri: null, name: undefined, again: true });
  assert.deepStrictEqual(lines, ["a picture couldn't be read: JiraError 403", "a picture couldn't be read: Offline"]);
});
test('once the sign-in is refused, nothing is asked for in five minutes; one that is only not there yet is no refusal', async () => {
  let t = 1e12, asked = 0, e;
  const p = createPictures(async () => { asked++; throw e; }, { now: () => t, log: (l) => assert.strictEqual(typeof l, 'string') });
  const get = async () => { const n = asked, { uri, again } = await p.get({ id: 'm' }); assert.deepStrictEqual([uri, again], [null, true]); return asked - n; };
  for (e of [new JiraError(403), new Offline(), new SignInNeeded('confluenceWait'), new SignInNeeded('none')]) assert.deepStrictEqual([await get(), await get()], [1, 1], e.message);
  for (e of [new ConfluenceUnavailable(), new SignInNeeded('rejected'), new SignInNeeded('refreshFailed')]) {
    assert.deepStrictEqual([await get(), await get()], [1, 0], e.name);
    t += 5 * 60000 - 1; assert.strictEqual(await get(), 0);
    t += 1; e = new Offline(); assert.strictEqual(await get(), 1);
  }
});
test('that rest is for every text that shares it, one loaded anew too, and is over as soon as it is said to be', async () => {
  let asked = 0; const rest = { until: 0 }, get = async () => { await createPictures(async () => { asked++; throw new ConfluenceUnavailable(); }, { rest }).get({ id: 'm' }); return asked; };
  assert.deepStrictEqual([await get(), await get()], [1, 1]);
  rest.until = 0;
  assert.strictEqual(await get(), 2);
});
test('four are read at a time, the rest in the order they were asked for, also as some fail', async () => {
  const going = {}, files = {}, order = [];
  for (let i = 0; i < 9; i++) files[i] = { name: `${i}.png`, type: 'image/png', bytes: () => new Promise((ok) => { order.push(i); going[i] = ok; }) };
  const p = createPictures(finder(files).find), all = Object.keys(files).map((id) => p.get({ id }));
  await turns(); assert.deepStrictEqual(order, [0, 1, 2, 3]);
  going[2](PNG); await turns(); assert.deepStrictEqual(order, [0, 1, 2, 3, 4]);
  going[0](new Offline()); going[1](PNG); await turns(); assert.deepStrictEqual(order, [0, 1, 2, 3, 4, 5, 6]);
  for (const i of [3, 4, 5, 6]) going[i](PNG);
  await turns(); assert.deepStrictEqual(order, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  going[7](PNG); going[8](PNG);
  assert.deepStrictEqual((await Promise.all(all)).map((x) => !!x.uri), [false, ...Array(8).fill(true)]);
});
