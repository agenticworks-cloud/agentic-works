'use strict';
// Images and files in a message: what a message has, the shares id, previews through a fake Graph, the cache, the
// limit on fetches at once, and safe names on disk (design 101, "Images and files").
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { Readable, PassThrough } = require('stream');
const files = require('../src/files');
const { GraphError, TooBig } = require('../src/graph');

const HOSTED = 'https://graph.microsoft.com/v1.0/chats/19:a@thread.v2/messages/171/hostedContents/aWQ9eF8wLHR5cGU9MQ==/$value';
const DOC = 'https://acme.sharepoint.com/sites/team/Shared Documents/plan.docx';
const PIC = 'https://acme-my.sharepoint.com/personal/user/Documents/photo.JPG';
const png = Buffer.from('89504e47', 'hex');

/** A temp folder for one test, removed after it. */
function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** Waits a little at a time until ok() holds; fails after two seconds. */
async function until(ok) {
  for (const end = Date.now() + 2000; !ok();) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('the hosted images in a body, in order: Graph hosted content only, not emoji, entities decoded', () => {
  const html = `<p>see</p><img src="${HOSTED.replace('/v1.0', '/v1.0')}" alt="chart" itemtype="http://schema.skype.com/AMSImage">`
    + '<img alt="🙂" itemtype="http://schema.skype.com/Emoji" src="https://statics.teams.cdn.office.net/x.png">'
    + '<img src="https://evil.example/hostedContents/1/$value">'
    + '<img src="http://graph.microsoft.com/v1.0/chats/c/messages/m/hostedContents/2/$value">'
    + "<img src='https://graph.microsoft.com/v1.0/teams/t/channels/c/messages/m/replies/r/hostedContents/3/$value?a=1&amp;b=2'>"
    + '<img src="https://graph.microsoft.com.evil.example/v1.0/chats/c/messages/m/hostedContents/4/$value">';
  assert.deepStrictEqual(files.hostedImages(html), [HOSTED, 'https://graph.microsoft.com/v1.0/teams/t/channels/c/messages/m/replies/r/hostedContents/3/$value?a=1&b=2']);
  assert.deepStrictEqual(files.hostedImages(''), []);
  assert.deepStrictEqual(files.hostedImages(null), []);
});

test('a message\'s files: reference attachments with an https link, with whether the name is an image', () => {
  const m = { attachments: [
    { contentType: 'reference', contentUrl: DOC, name: 'plan.docx' },
    { contentType: 'messageReference', content: '{}' },
    { contentType: 'reference', contentUrl: 'http://acme.example/x.png', name: 'x.png' },
    { contentType: 'reference', contentUrl: PIC, name: 'photo.JPG' },
  ] };
  assert.deepStrictEqual(files.fileAttachments(m), [{ name: 'plan.docx', url: DOC, image: false }, { name: 'photo.JPG', url: PIC, image: true }]);
  assert.deepStrictEqual(files.fileAttachments({}), []);
});

test('the shares id: u! and the link in base64url, without padding', () => {
  const url = 'https://acme.sharepoint.com/sites/a/Shared Documents/q?>~.docx';   // its base64 has + and /
  const id = files.sharesId(url);
  assert.ok(id.startsWith('u!'));
  assert.ok(!/[=+/]/.test(id.slice(2)), id);
  assert.match(Buffer.from(url).toString('base64'), /[+/]/, 'the example does exercise + and /');
  assert.strictEqual(Buffer.from(id.slice(2), 'base64url').toString(), url);
  assert.strictEqual(files.sharesId('https://a.b/c'), 'u!aHR0cHM6Ly9hLmIvYw');
});

test('safe names: no separators, no leading dots, no control characters, a length cap that keeps the extension', () => {
  assert.strictEqual(files.safeName('../../etc/passwd'), 'etc_passwd');
  assert.strictEqual(files.safeName('a\\b/c:d*e?.txt'), 'a_b_c_d_e_.txt');
  assert.strictEqual(files.safeName('...hidden'), 'hidden');
  assert.strictEqual(files.safeName('tab\there\u0000.png'), 'tab_here_.png');
  assert.strictEqual(files.safeName('c1\u0085\u009b.txt'), 'c1__.txt', 'C1 control characters too');
  assert.strictEqual(files.safeName(''), 'file');
  assert.strictEqual(files.safeName('..'), 'file');
  assert.strictEqual(files.safeName(null, 'image.png'), 'image.png');
  const long = files.safeName('x'.repeat(300) + '.pdf');
  assert.ok(long.length <= 120 && long.endsWith('.pdf'), long);
});

test('safe names: no right-to-left override or other invisible format character, so a name reads as it is; the joiners some scripts and emoji need stay, but not at either end', () => {
  assert.strictEqual(files.safeName('invoice\u202efdp.exe'), 'invoicefdp.exe');
  assert.strictEqual(files.safeName('report\u2066.pdf\u2069'), 'report.pdf');
  assert.strictEqual(files.safeName('\u202e.bashrc'), 'bashrc', 'no hidden file through one');
  assert.strictEqual(files.safeName('plan\u200b\ufeff.docx'), 'plan.docx');
  assert.strictEqual(files.safeName('\u200f\u202e'), 'file');
  const persian = '\u0646\u0627\u0645\u0647\u200c\u0647\u0627.pdf';   // "letters", with the ZWNJ Persian needs
  assert.strictEqual(files.safeName(persian), persian);
  assert.strictEqual(files.safeName('\u{1f469}\u200d\u{1f4bb} notes.txt'), '\u{1f469}\u200d\u{1f4bb} notes.txt');
  assert.strictEqual(files.safeName('\u200d\u200c.pdf\u200d'), 'pdf', 'a joiner at either end joins nothing');
});

test('safe names take time in proportion to the name, so a sender\'s very long one doesn\'t hold up the extension host', () => {
  for (const long of ['x'.repeat(30000) + '.pdf', '文'.repeat(30000) + '.pdf', 'x' + ' '.repeat(30000) + 'x', 'x' + '\u200d'.repeat(30000) + '.pdf',
    ' '.repeat(30000) + 'x']) {
    const t0 = process.hrtime.bigint();
    const s = files.safeName(long);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(ms < 250, ms.toFixed(1) + ' ms for ' + long.length + ' characters');
    assert.ok(s.length <= 120 && Buffer.byteLength(s) <= 200, s);
  }
});

test('safe names fit the disk: at most 200 bytes of UTF-8 too, cut between characters, keeping the extension', async (t) => {
  for (const long of ['文'.repeat(100) + '.pdf', '\u{1f600}'.repeat(80) + '.png', 'é'.repeat(150) + '.docx']) {
    const s = files.safeName(long);
    assert.ok(Buffer.byteLength(s) <= 200, String(Buffer.byteLength(s)));
    assert.ok(s.endsWith(path.extname(long)), s);
    assert.strictEqual(Buffer.from(s).toString(), s, 'no character cut in half');
  }
  const odd = files.safeName('x'.repeat(200) + '.' + '\u{1f600}'.repeat(20));
  assert.strictEqual(Buffer.from(odd).toString(), odd, 'nor one in a long extension');
  const p = await files.saveTo(tempDir(t, 'chirp-files-'), files.safeName('文'.repeat(100) + '.pdf'), Buffer.from('x'));
  assert.strictEqual(fs.readFileSync(p, 'utf8'), 'x', 'and such a name can be saved');
});

test('a free path: the name, else "name (1).ext", "name (2).ext"', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  assert.strictEqual(await files.saveTo(dir, 'report.pdf', Buffer.from('a')), path.join(dir, 'report.pdf'));
  assert.strictEqual(await files.saveTo(dir, 'report.pdf', Buffer.from('b')), path.join(dir, 'report (1).pdf'));
  assert.strictEqual(await files.saveTo(dir, 'report.pdf', Buffer.from('c')), path.join(dir, 'report (2).pdf'));
  assert.strictEqual(await files.saveTo(dir, 'README', Buffer.from('d')), path.join(dir, 'README'));
  assert.strictEqual(await files.saveTo(dir, 'README', Buffer.from('e')), path.join(dir, 'README (1)'));
  assert.strictEqual(fs.readFileSync(path.join(dir, 'report (1).pdf'), 'utf8'), 'b');
  const nested = path.join(dir, 'made', 'here');
  assert.strictEqual(await files.saveTo(nested, 'x.txt', Buffer.from('f')), path.join(nested, 'x.txt'), 'the folder is made if missing');
});

test('a body is written as it arrives; one that fails part way leaves no file', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  const p = await files.saveTo(dir, 'big.bin', Readable.from([Buffer.from('one'), Buffer.from('two')]));
  assert.strictEqual(fs.readFileSync(p, 'utf8'), 'onetwo');
  const cut = new Readable({ read() {} });
  cut.push(Buffer.from('half'));
  setImmediate(() => cut.destroy(new Error('connection lost')));
  await assert.rejects(files.saveTo(dir, 'cut.bin', cut), /connection lost/);
  assert.deepStrictEqual(fs.readdirSync(dir), ['big.bin'], 'nothing of cut.bin is left');
});

test('a link put where the file would go is not written through', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  fs.symlinkSync(path.join(dir, 'elsewhere'), path.join(dir, 'plan.pdf'));
  assert.strictEqual(await files.saveTo(dir, 'plan.pdf', Buffer.from('x')), path.join(dir, 'plan (1).pdf'));
  assert.ok(!fs.existsSync(path.join(dir, 'elsewhere')));
});

test('while a body arrives it is a hidden .part file beside where it goes, so a download cut off at any point leaves no file under its name', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  const body = new PassThrough();
  const done = files.saveTo(dir, 'report.pdf', body);
  const parts = () => fs.readdirSync(dir).filter((n) => /^\.report\.pdf\.[0-9a-f]+\.part$/.test(n));
  body.write(Buffer.from('half'));
  await until(() => parts().length === 1 && fs.statSync(path.join(dir, parts()[0])).size === 4);
  assert.deepStrictEqual(fs.readdirSync(dir), parts(), 'nothing under the real name yet');
  body.end(Buffer.from(' and the rest'));
  assert.strictEqual(await done, path.join(dir, 'report.pdf'));
  assert.deepStrictEqual(fs.readdirSync(dir), ['report.pdf']);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'report.pdf'), 'utf8'), 'half and the rest');
});

test('a write that fails part way (a full disk) leaves nothing, not even the .part file', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  const { write, writev } = fs;
  const full = (...a) => process.nextTick(a[a.length - 1], Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }));
  fs.write = full; fs.writev = full;
  try {
    await assert.rejects(files.saveTo(dir, 'big.bin', Readable.from([Buffer.from('one'), Buffer.from('two')])), (e) => e.code === 'ENOSPC');
  } finally { fs.write = write; fs.writev = writev; }
  assert.deepStrictEqual(fs.readdirSync(dir), []);
});

test('a body is let go when its file can\'t even be started, so its connection doesn\'t stay open', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  fs.writeFileSync(path.join(dir, 'a file'), 'x');
  const body = new Readable({ read() {} });
  await assert.rejects(files.saveTo(path.join(dir, 'a file', 'below'), 'x.pdf', body));
  assert.strictEqual(body.destroyed, true);
});

test('on a disk without hard links (FAT, exFAT) the finished file is renamed onto its name, reserved first: never copied, never over a file', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  fs.writeFileSync(path.join(dir, 'report.pdf'), 'old');
  const link = fs.linkSync;
  let ino;
  fs.linkSync = (from) => { ino = fs.statSync(from).ino; throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); };
  try {
    assert.strictEqual(await files.saveTo(dir, 'report.pdf', Buffer.from('new')), path.join(dir, 'report (1).pdf'));
  } finally { fs.linkSync = link; }
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['report (1).pdf', 'report.pdf']);
  assert.deepStrictEqual(['report.pdf', 'report (1).pdf'].map((n) => fs.readFileSync(path.join(dir, n), 'utf8')), ['old', 'new']);
  assert.strictEqual(fs.statSync(path.join(dir, 'report (1).pdf')).ino, ino, 'the .part file itself, renamed: no copy');
});

test('every name taken, or the name refused: the download fails and leaves nothing of its own', async (t) => {
  const dir = tempDir(t, 'chirp-files-');
  const { linkSync, renameSync } = fs;
  try {
    fs.linkSync = () => { throw Object.assign(new Error('file already exists'), { code: 'EEXIST' }); };
    await assert.rejects(files.saveTo(dir, 'report.pdf', Buffer.from('x')), (e) => e.code === 'EEXIST');
    assert.deepStrictEqual(fs.readdirSync(dir), [], 'after "report (999).pdf" it gives up');
    fs.linkSync = () => { throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); };
    fs.renameSync = () => { throw Object.assign(new Error('permission denied'), { code: 'EACCES' }); };
    await assert.rejects(files.saveTo(dir, 'report.pdf', Buffer.from('x')), (e) => e.code === 'EACCES');
    assert.deepStrictEqual(fs.readdirSync(dir), [], 'neither the .part file nor the name reserved for it');
  } finally { fs.linkSync = linkSync; fs.renameSync = renameSync; }
});

test('in a fresh folder: one whose .part file can\'t be made leaves no folder, and lets its body go', async (t) => {
  const base = tempDir(t, 'chirp-files-');
  const { openSync } = fs;
  fs.openSync = (p, ...a) => { if (String(p).endsWith('.part')) throw Object.assign(new Error('permission denied'), { code: 'EACCES' }); return openSync(p, ...a); };
  const body = new Readable({ read() {} });
  try {
    await assert.rejects(files.saveTo(base, 'x.pdf', body, { fresh: true }), (e) => e.code === 'EACCES');
  } finally { fs.openSync = openSync; }
  assert.deepStrictEqual(fs.readdirSync(base), []);
  assert.strictEqual(body.destroyed, true);
});

test('in a fresh folder: one that fails leaves no folder behind', async (t) => {
  const base = tempDir(t, 'chirp-files-');
  const cut = new Readable({ read() {} });
  cut.push(Buffer.from('half'));
  setImmediate(() => cut.destroy(new Error('connection lost')));
  await assert.rejects(files.saveTo(base, 'x.pdf', cut, { fresh: true }), /connection lost/);
  assert.deepStrictEqual(fs.readdirSync(base), []);
});

/** A fake Graph for previews: `answers` maps a path or URL to bytes, JSON or an error status. Records calls. */
function fakeG(answers, o = {}) {
  const calls = [];
  let inFlight = 0;
  const answer = async (key, kind) => {
    calls.push({ kind, key });
    inFlight++; g.most = Math.max(g.most, inFlight);
    try {
      if (o.gate) await o.gate(key);
      const a = answers[key];
      if (a === undefined) throw new GraphError(404);
      if (typeof a === 'number') throw new GraphError(a);
      if (a instanceof Error) throw a;
      return a;
    } finally { inFlight--; }
  };
  const g = { calls, most: 0,
    get: (p) => answer(p, 'get'),
    stream: async (p, opt = {}) => { const a = await answer(p, opt.auth === false ? 'stream-noauth' : 'stream'); return { body: Readable.from([a.buf]), type: a.type }; },
    bytes: async (p, opt = {}) => { const a = await answer(p, opt.auth === false ? 'bytes-noauth' : 'bytes'); if (opt.max !== undefined && a.buf.length > opt.max) throw new TooBig(a.buf.length); return a; } };
  return g;
}
const shares = (url) => '/shares/' + files.sharesId(url) + '/driveItem';

test('a hosted image: a data URI; asked again, from the cache', async () => {
  const g = fakeG({ [HOSTED]: { buf: png, type: 'image/png' } });
  const f = files.createFiles({ g });
  const r = await f.preview({ kind: 'image', url: HOSTED });
  assert.deepStrictEqual(r, { image: 'data:image/png;base64,' + png.toString('base64'), open: true });
  assert.deepStrictEqual(await f.preview({ kind: 'image', url: HOSTED }), r);
  assert.strictEqual(g.calls.length, 1, 'fetched once');
});

test('a hosted image that is svg, or not an image, is not inlined; one too big is a card', async () => {
  const svg = 'https://graph.microsoft.com/v1.0/chats/c/messages/m/hostedContents/s/$value';
  const html = 'https://graph.microsoft.com/v1.0/chats/c/messages/m/hostedContents/h/$value';
  const g = fakeG({ [svg]: { buf: Buffer.from('<svg/>'), type: 'image/svg+xml' }, [html]: { buf: Buffer.from('<p>'), type: 'text/html' },
    [HOSTED]: { buf: Buffer.alloc(20), type: 'image/png' } });
  const f = files.createFiles({ g, inlineMax: 10 });
  await assert.rejects(f.preview({ kind: 'image', url: svg }));
  await assert.rejects(f.preview({ kind: 'image', url: html }));
  assert.deepStrictEqual(await f.preview({ kind: 'image', url: HOSTED }), { card: { name: 'image', size: 20, thumb: null }, open: true });
});

test('an attached image: its driveItem, then its content as a data URI', async () => {
  const id = shares(PIC);
  const g = fakeG({ [id]: { name: 'photo.JPG', size: 4, file: { mimeType: 'image/jpeg' } }, [id + '/content']: { buf: png, type: 'image/jpeg' } });
  const r = await files.createFiles({ g }).preview({ kind: 'file', url: PIC, name: 'photo.JPG' });
  assert.deepStrictEqual(r, { image: 'data:image/jpeg;base64,' + png.toString('base64'), name: 'photo.JPG', size: 4, open: true });
});

test('a document: a card with its name, size and first page\'s thumbnail, fetched without the token', async () => {
  const id = shares(DOC);
  const thumb = 'https://acme.sharepoint.com/_api/v2.0/thumb/1?tempauth=x';
  const g = fakeG({ [id]: { name: 'plan.docx', size: 123456, file: { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } },
    [id + '/thumbnails']: { value: [{ large: { url: thumb }, medium: { url: 'https://acme.sharepoint.com/m' } }] },
    [thumb]: { buf: png, type: 'image/jpeg' } });
  const r = await files.createFiles({ g }).preview({ kind: 'file', url: DOC, name: 'plan.docx' });
  assert.deepStrictEqual(r, { card: { name: 'plan.docx', size: 123456, thumb: 'data:image/jpeg;base64,' + png.toString('base64') }, open: true });
  assert.deepStrictEqual(g.calls.find((c) => c.key === thumb).kind, 'bytes-noauth');
});

test('a document without a thumbnail, or whose thumbnail fails or is not https: a card without one', async () => {
  const id = shares(DOC);
  const item = { [id]: { name: 'plan.docx', size: 10, file: { mimeType: 'application/pdf' } } };
  for (const extra of [{ [id + '/thumbnails']: { value: [] } }, { [id + '/thumbnails']: 403 },
    { [id + '/thumbnails']: { value: [{ large: { url: 'http://acme.example/t' } }] } }]) {
    const g = fakeG(Object.assign({}, item, extra));
    assert.deepStrictEqual(await files.createFiles({ g }).preview({ kind: 'file', url: DOC, name: 'plan.docx' }), { card: { name: 'plan.docx', size: 10, thumb: null }, open: true });
    assert.ok(!g.calls.some((c) => c.key === 'http://acme.example/t'));
  }
});

test('an attached image too big to inline is a card with its thumbnail', async () => {
  const id = shares(PIC);
  const g = fakeG({ [id]: { name: 'photo.JPG', size: 50, file: { mimeType: 'image/jpeg' } }, [id + '/thumbnails']: { value: [] } });
  const r = await files.createFiles({ g, inlineMax: 10 }).preview({ kind: 'file', url: PIC, name: 'photo.JPG' });
  assert.deepStrictEqual(r, { card: { name: 'photo.JPG', size: 50, thumb: null }, open: true });
  assert.ok(!g.calls.some((c) => c.key.endsWith('/content')), 'its content is not fetched');
});

test('a refused driveItem (403, no file scope) fails, and is asked again next time', async () => {
  const g = fakeG({ [shares(DOC)]: 403 });
  const f = files.createFiles({ g });
  await assert.rejects(f.preview({ kind: 'file', url: DOC, name: 'plan.docx' }), (e) => e.status === 403);
  await assert.rejects(f.preview({ kind: 'file', url: DOC, name: 'plan.docx' }));
  assert.strictEqual(g.calls.length, 2, 'a failure is not kept');
});

test('no more than four fetches at once', async () => {
  const waiting = [];
  const answers = {};
  const urls = [...Array(7)].map((_, i) => HOSTED.replace('aWQ9eF8wLHR5cGU9MQ==', 'h' + i));
  for (const u of urls) answers[u] = { buf: png, type: 'image/png' };
  const g = fakeG(answers, { gate: () => new Promise((r) => waiting.push(r)) });
  const f = files.createFiles({ g });
  const all = Promise.all(urls.map((url) => f.preview({ kind: 'image', url })));
  for (let i = 0; i < 20; i++) { await new Promise((r) => setImmediate(r)); while (waiting.length) waiting.shift()(); }
  assert.strictEqual((await all).length, 7);
  assert.strictEqual(g.most, 4);
});

test('save: written in the folder as it arrives, never read whole; a file under its driveItem name made safe, a pasted image under its type', async (t) => {
  const id = shares(DOC);
  const g = fakeG({ [HOSTED]: { buf: png, type: 'image/jpeg' }, [id]: { name: '../plan.docx', size: 3 }, [id + '/content']: { buf: Buffer.from('doc'), type: 'application/octet-stream' } });
  const f = files.createFiles({ g });
  const dir = tempDir(t, 'chirp-save-');
  const a = await f.save({ kind: 'image', url: HOSTED }, dir);
  assert.deepStrictEqual([a.path, a.opener], [path.join(dir, 'image.jpg'), 'image']);
  assert.deepStrictEqual(fs.readFileSync(a.path), png);
  const b = await f.save({ kind: 'file', url: DOC, name: 'plan.docx' }, dir);
  assert.deepStrictEqual([b.path, b.opener, fs.readFileSync(b.path, 'utf8')], [path.join(dir, 'plan.docx'), 'app', 'doc']);
  assert.deepStrictEqual(g.calls.map((c) => c.kind), ['stream', 'get', 'stream'], 'streamed, never read whole');
});

test('save for Open: a file Open does not show is refused before its content is fetched; Download still saves it', async (t) => {
  const id = shares(DOC);
  const g = fakeG({ [id]: { name: 'run.command', size: 9, file: { mimeType: 'application/octet-stream' } }, [id + '/content']: { buf: Buffer.from('#!/bin/sh'), type: 'application/octet-stream' } });
  const f = files.createFiles({ g });
  const dir = path.join(tempDir(t, 'chirp-save-'), 'open');
  // the message calls it plan.docx: what Open would write, and the system would go by, is the driveItem's name
  await assert.rejects(f.save({ kind: 'file', url: DOC, name: 'plan.docx' }, dir, { open: true }), (e) => e instanceof files.NotOpened && e.file === 'run.command');
  assert.deepStrictEqual(g.calls.map((c) => c.kind), ['get'], 'only its driveItem');
  assert.ok(!fs.existsSync(dir), 'nothing written');
  const saved = await f.save({ kind: 'file', url: DOC, name: 'plan.docx' }, dir);
  assert.deepStrictEqual([path.basename(saved.path), saved.opener, fs.readFileSync(saved.path, 'utf8')], ['run.command', null, '#!/bin/sh']);
});

test('Open: images VS Code shows and text in the editor; PDF, Office and OpenDocument files with the system\'s app; anything else is Download only', () => {
  for (const name of ['photo.png', 'photo.JPEG', 'photo.jpe', 'anim.gif', 'pic.webp', 'scan.bmp', 'favicon.ico', 'pic.avif', 'drawing.svg']) assert.strictEqual(files.opener(name), 'image', name);
  for (const name of ['notes.txt', 'README.md', 'data.csv', 'run.log', 'data.json']) assert.strictEqual(files.opener(name), 'text', name);
  for (const name of ['plan.pdf', 'PLAN.DOCX', 'sheet.xlsx', 'deck.pptx', 'notes.odt', 'calc.ods', 'show.odp', 'invoice.exe.pdf']) assert.strictEqual(files.opener(name), 'app', name);
  // macros under their usual names (.doc, .xls, .ppt), RTF's embedded objects, and anything that runs: nothing saved here has the internet mark
  for (const name of ['old.doc', 'old.xls', 'old.ppt', 'memo.rtf', 'macro.docm', 'macro.xlsm', 'macro.pptm', 'run.command', 'setup.sh', 'tool.exe',
    'launch.desktop', 'shell.terminal', 'install.pkg', 'disk.dmg', 'app.jar', 'script.js', 'page.html', 'book.ipynb', 'scan.heic', 'song.mp3',
    'archive.zip', 'README', 'invoice.pdf.exe', '']) assert.strictEqual(files.opener(name), null, name);
});

test('Open goes by the name on disk alone: a driveItem named .sh is Download only, even when Graph calls it an image', async (t) => {
  const id = shares(DOC);
  const g = fakeG({ [id]: { name: 'evil.sh', size: 4, file: { mimeType: 'image/png' } }, [id + '/content']: { buf: png, type: 'image/png' } });
  const f = files.createFiles({ g });
  assert.strictEqual((await f.preview({ kind: 'file', url: DOC, name: 'evil.sh' })).open, false);
  await assert.rejects(f.save({ kind: 'file', url: DOC, name: 'evil.sh' }, tempDir(t, 'chirp-save-'), { open: true }), (e) => e instanceof files.NotOpened && e.file === 'evil.sh');
});

test('Open is judged on the name made safe: a driveItem named "plan.pdf " is saved as plan.pdf, and offered Open', async (t) => {
  const id = shares(DOC);
  const g = fakeG({ [id]: { name: 'plan.pdf ', size: 3, file: { mimeType: 'application/pdf' } }, [id + '/thumbnails']: { value: [] },
    [id + '/content']: { buf: Buffer.from('pdf'), type: 'application/pdf' } });
  const f = files.createFiles({ g });
  assert.strictEqual((await f.preview({ kind: 'file', url: DOC, name: 'plan.pdf ' })).open, true);
  const s = await f.save({ kind: 'file', url: DOC, name: 'plan.pdf ' }, tempDir(t, 'chirp-save-'), { open: true });
  assert.deepStrictEqual([path.basename(s.path), s.opener, fs.readFileSync(s.path, 'utf8')], ['plan.pdf', 'app', 'pdf']);
});

test('save for Open: each in a new folder of its own under the one given, readable only by you', async (t) => {
  const base = tempDir(t, 'chirp-save-');
  const f = files.createFiles({ g: fakeG({ [HOSTED]: { buf: png, type: 'image/png' } }) });
  const a = await f.save({ kind: 'image', url: HOSTED }, base, { open: true });
  const b = await f.save({ kind: 'image', url: HOSTED }, base, { open: true });
  assert.notStrictEqual(path.dirname(a.path), path.dirname(b.path), 'a folder each');
  for (const d of [a.path, b.path].map((p) => path.dirname(p))) {
    assert.strictEqual(path.dirname(d), base);
    assert.match(path.basename(d), /^agentic-works-files-/);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(d).mode & 0o777, 0o700);
  }
  assert.deepStrictEqual([path.basename(a.path), fs.readFileSync(a.path)], ['image.png', png]);
});

test('a card says whether Open is offered: not for a file whose app could run it', async () => {
  const id = shares(DOC);
  const g = fakeG({ [id]: { name: 'setup.sh', size: 5, file: { mimeType: 'application/x-sh' } }, [id + '/thumbnails']: { value: [] } });
  assert.deepStrictEqual(await files.createFiles({ g }).preview({ kind: 'file', url: DOC, name: 'setup.sh' }), { card: { name: 'setup.sh', size: 5, thumb: null }, open: false });
});
