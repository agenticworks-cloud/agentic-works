'use strict';
// What a paste holds, and a pasted image made ready to send (media/pastedImage.js), in jsdom. jsdom reads files but has
// no pictures: createImageBitmap and the canvas are stand-ins, a drawing's bytes as many as the test says.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'pastedImage.js'), 'utf8');

/**
 * The script in a page of its own. `width` and `height`: every picture's; `weighs(type, scale)`: the bytes a drawing of
 * it has. `drawn` lists each as { type, quality, width, height, on }, `on` what the canvas was painted before the picture.
 */
function page({ width = 1000, height = 500, weighs = () => 30 } = {}) {
  const w = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window, drawn = [], open = new Set();
  w.createImageBitmap = async (file) => {
    if (file.name.startsWith('broken')) throw new Error('The source image could not be decoded.');
    const bitmap = { width, height, close: () => open.delete(bitmap) }; open.add(bitmap);
    return bitmap;
  };
  const paint = new WeakMap();
  w.HTMLCanvasElement.prototype.getContext = function () {
    const canvas = this;
    return { fillRect(...at) { paint.set(canvas, [this.fillStyle, ...at]); }, drawImage(bitmap, ...at) { assert.ok(open.has(bitmap)); assert.deepStrictEqual(at, [0, 0, canvas.width, canvas.height]); } };
  };
  w.HTMLCanvasElement.prototype.toDataURL = function (type, quality) {
    drawn.push({ type, quality, width: this.width, height: this.height, on: paint.get(this) });
    const bytes = weighs(type, this.width / width);
    return bytes ? `data:${type};base64,${Buffer.alloc(bytes).toString('base64')}` : 'data:,';
  };
  w.eval(SCRIPT);
  return { w, drawn, open, file: (name, type, bytes) => new w.File([new Uint8Array(bytes)], name, { type }) };
}
const base64 = (bytes) => Buffer.alloc(bytes).toString('base64');
const plain = (x) => JSON.parse(JSON.stringify(x));

test('a paste is its files, unless it has text too, as cells copied from a spreadsheet do; their own names are not that', () => {
  const p = page(), shot = p.file('image.png', 'image/png', 3), two = p.file('b.pdf', 'application/pdf', 3);
  const paste = (text, ...files) => plain(p.w.pastedFiles({ items: [{ kind: 'string', type: 'text/html', getAsFile: () => null }, ...files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f }))], getData: (type) => (type === 'text/plain' ? text : '<b>x</b>') }).map((f) => f.name));
  assert.deepStrictEqual(paste('', shot), ['image.png']);
  assert.deepStrictEqual(paste('', shot, two), ['image.png', 'b.pdf'], 'whatever they are: the box says which it takes');
  assert.deepStrictEqual(paste('Q3\t1200\n', shot), [], 'text');
  assert.deepStrictEqual(paste('hello'), []);
  for (const names of ['image.png\nb.pdf', '/tmp/image.png\r\n/tmp/b.pdf\r\n', 'file:///tmp/image.png\nfile:///tmp/b.pdf', 'C:\\shots\\image.png']) assert.deepStrictEqual(paste(names, shot, two), ['image.png', 'b.pdf'], names);
  for (const text of ['see image.png', 'image.png\nis the one']) assert.deepStrictEqual(paste(text, shot), [], 'a text that names it');
  const gone = p.w.pastedFiles({ items: [{ kind: 'file', type: 'image/png', getAsFile: () => null }], getData: () => '' });
  assert.deepStrictEqual(plain(gone), []);
});

test('a PNG, JPEG or GIF that fits goes as it is, whatever its size on the screen', async () => {
  const p = page({ width: 1600, height: 980 });
  for (const type of ['image/png', 'image/jpeg', 'image/gif']) {
    assert.deepStrictEqual(plain(await p.w.readImage(p.file('x', type, 30), 40)), { type, data: base64(30), width: 1600, height: 980, size: 30 }, type);
  }
  assert.deepStrictEqual([p.drawn, p.open.size], [[], 0]);
});

test('one too big for the room there is becomes a JPEG on white, at full size when that fits, else as much smaller as it takes', async () => {
  const whole = page({ weighs: () => 27 });
  assert.deepStrictEqual(plain(await whole.w.readImage(whole.file('x.png', 'image/png', 31), 40)), { type: 'image/jpeg', data: base64(27), width: 1000, height: 500, size: 27 });
  assert.deepStrictEqual(whole.drawn, [{ type: 'image/jpeg', quality: 0.9, width: 1000, height: 500, on: ['#fff', 0, 0, 1000, 500] }]);
  // a drawing's bytes go with its area: 4 times over, it takes half of each side
  const smaller = page({ weighs: (type, scale) => Math.round(120 * scale * scale) }), image = plain(await smaller.w.readImage(smaller.file('x.jpg', 'image/jpeg', 300), 40));
  assert.deepStrictEqual([image.width, image.height, image.size, smaller.drawn.length, smaller.open.size], [500, 250, 30, 2, 0]);
  // one that hardly gets smaller is tried again, each time by a tenth at least, but not below a fifth: he couldn't read it
  const stays = page({ weighs: () => 31 });
  await assert.rejects(stays.w.readImage(stays.file('x.png', 'image/png', 31), 40), /too big/);
  assert.ok(stays.drawn.length < 17 && stays.drawn.at(-1).width >= 200 && stays.drawn.at(-1).width < 250, JSON.stringify(stays.drawn.map((x) => x.width)));
});

test('a WebP becomes a PNG, which Teams shows everywhere, and a JPEG when that is too big', async () => {
  const fits = page({ weighs: (type) => (type === 'image/png' ? 30 : 9) }), over = page({ weighs: (type) => (type === 'image/png' ? 31 : 9) });
  const types = async (p) => [(await p.w.readImage(p.file('x.webp', 'image/webp', 6), 40)).type, p.drawn.map((x) => [x.type, x.on])];
  assert.deepStrictEqual(await types(fits), ['image/png', [['image/png', undefined]]], 'nothing painted under it: what is clear stays so');
  assert.deepStrictEqual(await types(over), ['image/jpeg', [['image/png', undefined], ['image/jpeg', ['#fff', 0, 0, 1000, 500]]]]);
});

test('what cannot go says why: a file that is no such image, one that cannot be read or drawn, a GIF too big, which would stand still', async () => {
  const p = page(), why = (name, type, bytes = 3, from = p) => from.w.readImage(from.file(name, type, bytes), 40).then(() => 'went', (e) => e.message);
  assert.strictEqual(await why('b.pdf', 'application/pdf'), 'Only PNG, JPEG, GIF and WebP images can be pasted here');
  assert.strictEqual(await why('a.svg', 'image/svg+xml'), 'Only PNG, JPEG, GIF and WebP images can be pasted here');
  assert.strictEqual(await why('broken.png', 'image/png'), "This image can't be read");
  assert.strictEqual(await why('long.png', 'image/png', 31, page({ weighs: () => 0 })), "This image can't be read", 'larger than a canvas can be');
  assert.strictEqual(await why('x.gif', 'image/gif', 31), 'This image is too big: a message takes about 3 MB of them');
  assert.deepStrictEqual([p.drawn, p.open.size], [[], 0]);
});
