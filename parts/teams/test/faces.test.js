'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');
const { createFaces } = require('../src/faces');

const hash = (k) => crypto.createHash('sha1').update(String(k).toLowerCase()).digest('hex').slice(0, 16);
const tick = () => new Promise((r) => setImmediate(r));
const JPG = { buf: Buffer.from('JPG'), type: 'image/jpeg' };

/** A fake bytes: answers in order (the last repeats); each is a value, an error to reject with, or a function. */
function fakeBytes(...answers) {
  const calls = [];
  const f = async (p, o) => {
    calls.push(p);
    const a = answers[Math.min(calls.length - 1, answers.length - 1)];
    const v = typeof a === 'function' ? await a() : a;
    if (v instanceof Error) throw v;
    return v;
  };
  f.calls = calls; return f;
}
const httpErr = (status) => Object.assign(new Error('http ' + status), status === undefined ? {} : { status });
const setup = (bytes, o = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'faces-'));
  const faces = createFaces({ dir, bytes, ...o });
  const changed = []; faces.onChanged((k) => changed.push(k));
  return { dir, faces, changed, h: hash('a@x') };
};
const read = (p) => fs.readFileSync(p, 'utf8');

test('initials disc at once, then one fetch of the user photo', async () => {
  const bytes = fakeBytes(new Promise(() => {}));
  const { faces } = setup(bytes);
  const p = faces.uriFor('a@x', 'Teo Kowal');
  assert.ok(p.endsWith('.i.svg'));
  assert.match(read(p), /TK/);
  assert.deepStrictEqual(bytes.calls, ['/users/a%40x/photo/$value']);
});

test('photo swaps in and onChanged fires', async () => {
  const bytes = fakeBytes(JPG);
  const { faces, changed } = setup(bytes);
  faces.uriFor('a@x', 'Teo Kowal');
  await tick();
  assert.deepStrictEqual(changed, ['a@x']);
  const p = faces.uriFor('a@x', 'Teo Kowal');
  assert.ok(p.endsWith('.p.svg'));
  assert.ok(read(p).includes('base64,' + Buffer.from('JPG').toString('base64')));
  assert.strictEqual(bytes.calls.length, 1);
});

test('404 is remembered: marker, initials, no onChanged, no second fetch', async () => {
  const bytes = fakeBytes(httpErr(404));
  const { faces, changed, dir, h } = setup(bytes);
  faces.uriFor('a@x', 'Teo Kowal');
  await tick();
  assert.ok(fs.existsSync(path.join(dir, h + '.none')));
  assert.ok(faces.uriFor('a@x', 'Teo Kowal').endsWith('.i.svg'));
  await tick();
  assert.strictEqual(bytes.calls.length, 1);
  assert.deepStrictEqual(changed, []);
});

test('403 is remembered too', async () => {
  const bytes = fakeBytes(httpErr(403));
  const { faces, dir, h } = setup(bytes);
  faces.uriFor('a@x', 'A B'); await tick();
  assert.ok(fs.existsSync(path.join(dir, h + '.none')));
});

test('non-image type and over-max body are remembered misses', async () => {
  for (const ans of [{ buf: Buffer.from('x'), type: 'text/html' }, { buf: Buffer.alloc(10), type: 'image/png' }]) {
    const { faces, dir, h, changed } = setup(fakeBytes(ans), { max: 5 });
    faces.uriFor('a@x', 'A B'); await tick();
    assert.ok(fs.existsSync(path.join(dir, h + '.none')));
    assert.deepStrictEqual(changed, []);
  }
});

test('a transient failure leaves no marker; asked again only after the backoff', async () => {
  for (const err of [httpErr(undefined), httpErr(429), httpErr(503)]) {
    const bytes = fakeBytes(err);
    let skew = 0;
    const { faces, dir, h } = setup(bytes, { now: () => Date.now() + skew });
    faces.uriFor('a@x', 'A B'); await tick();
    assert.ok(!fs.existsSync(path.join(dir, h + '.none')));
    faces.uriFor('a@x', 'A B'); await tick();
    assert.strictEqual(bytes.calls.length, 1, 'inside the backoff');
    skew = 61000;
    faces.uriFor('a@x', 'A B'); await tick();
    assert.strictEqual(bytes.calls.length, 2);
  }
});

test('keys differing in case share one fetch', async () => {
  const bytes = fakeBytes(new Promise(() => {}));
  const { faces } = setup(bytes);
  faces.uriFor('A@x', 'A B'); faces.uriFor('a@X', 'A B');
  assert.strictEqual(bytes.calls.length, 1);
});

test('a bytes that throws synchronously does not shrink the gate', async () => {
  let n = 0;
  const bytes = (p) => { n++; if (n <= 2) throw new Error('boom'); return Promise.resolve(JPG); };
  const { faces, changed } = setup(bytes, { concurrent: 1 });
  faces.uriFor('a', 'A'); await tick(); faces.uriFor('b', 'B'); await tick();
  faces.uriFor('c', 'C'); await tick();
  assert.deepStrictEqual(changed, ['c']);
});

test('uriFor still returns a path when the disk will not take a write', () => {
  const { faces, dir } = setup(fakeBytes(new Promise(() => {})));
  fs.writeFileSync(path.join(dir, 'blocker'), '');
  const f2 = createFaces({ dir: path.join(dir, 'blocker', 'sub'), bytes: fakeBytes(new Promise(() => {})) });
  assert.ok(f2.uriFor('a@x', 'A B').endsWith('.i.svg'));
  assert.ok(f2.uriFor('', 'A').endsWith('.svg'));
});

test('single-flight: concurrent asks share one fetch', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const bytes = fakeBytes(() => gate.then(() => JPG));
  const { faces, changed } = setup(bytes);
  faces.uriFor('a@x', 'A B'); faces.uriFor('a@x', 'A B');
  assert.strictEqual(bytes.calls.length, 1);
  release(); await tick(); await tick();
  assert.strictEqual(bytes.calls.length, 1);
  assert.deepStrictEqual(changed, ['a@x']);
});

test('concurrent caps simultaneous fetches', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const bytes = fakeBytes(() => gate.then(() => JPG));
  const { faces } = setup(bytes, { concurrent: 2 });
  for (const k of ['a', 'b', 'c']) faces.uriFor(k, k);
  assert.strictEqual(bytes.calls.length, 2);
  release(); await tick(); await tick(); await tick();
  assert.strictEqual(bytes.calls.length, 3);
});

const old = (p) => { const t = new Date(Date.now() - 3 * 86400000); fs.utimesSync(p, t, t); };

test('a stale photo is still shown while it is fetched again; a stale marker is fetched again', async () => {
  let bytes = fakeBytes(JPG);
  let s = setup(bytes, { ttlMs: 86400000 });
  s.faces.uriFor('a@x', 'A B'); await tick();
  old(path.join(s.dir, s.h + '.p.svg'));
  const p = s.faces.uriFor('a@x', 'A B'); await tick();
  assert.strictEqual(bytes.calls.length, 2);
  assert.ok(p.endsWith('.p.svg'), 'a stale photo is shown');
  bytes = fakeBytes(httpErr(404));
  s = setup(bytes, { ttlMs: 86400000 });
  s.faces.uriFor('a@x', 'A B'); await tick();
  old(path.join(s.dir, s.h + '.none'));
  s.faces.uriFor('a@x', 'A B'); await tick();
  assert.strictEqual(bytes.calls.length, 2);
});

test('a stale photo whose refetch fails transiently stays shown', async () => {
  const bytes = fakeBytes(JPG, httpErr(503));
  const s = setup(bytes, { ttlMs: 86400000 });
  s.faces.uriFor('a@x', 'A B'); await tick();
  old(path.join(s.dir, s.h + '.p.svg'));
  s.faces.uriFor('a@x', 'A B'); await tick();
  assert.strictEqual(bytes.calls.length, 2);
  assert.ok(s.faces.uriFor('a@x', 'A B').endsWith('.p.svg'));
});

test('a stale photo that is now a 404 gives way to initials', async () => {
  const bytes = fakeBytes(JPG, httpErr(404));
  const s = setup(bytes, { ttlMs: 86400000 });
  s.faces.uriFor('a@x', 'A B'); await tick();
  old(path.join(s.dir, s.h + '.p.svg'));
  s.faces.uriFor('a@x', 'A B'); await tick();
  assert.deepStrictEqual(s.changed, ['a@x', 'a@x']);
  assert.ok(s.faces.uriFor('a@x', 'A B').endsWith('.i.svg'));
});

test('an empty key is a ? disc and never fetches', async () => {
  const bytes = fakeBytes(JPG);
  const { faces } = setup(bytes);
  for (const k of ['', null, undefined]) {
    const p = faces.uriFor(k, 'Someone');
    assert.ok(p.endsWith('.svg'));
    assert.match(read(p), />\?</);
  }
  await tick();
  assert.strictEqual(bytes.calls.length, 0);
});

test('the signed-in user is fetched from /me', async () => {
  const bytes = fakeBytes(JPG);
  const { faces } = setup(bytes, { meKey: 'Me@x' });
  faces.uriFor('me@x', 'Me');   // keys compare as the cache names them, case-insensitively
  const bytes2 = fakeBytes(JPG);
  const t = setup(bytes2);
  t.faces.setMe('me@x'); t.faces.uriFor('me@x', 'Me');
  assert.deepStrictEqual(bytes.calls, ['/me/photo/$value']);
  assert.deepStrictEqual(bytes2.calls, ['/me/photo/$value']);
});

test('initials come from the first and last words; palette is stable', () => {
  const { faces } = setup(fakeBytes(new Promise(() => {})));
  assert.match(read(faces.uriFor('k1', '  ada   b  lovelace ')), />AL</);
  assert.match(read(faces.uriFor('k2', 'cher')), />C</);
  assert.match(read(faces.uriFor('k5', 'Kowal, Teo (Contoso)')), />KT</);
  assert.match(read(faces.uriFor('k3', '')), />\?</);
  assert.strictEqual(read(faces.uriFor('k1', 'Ada Lovelace')), read(faces.uriFor('k1', 'Ada Lovelace')));
  assert.ok(!/<script|onload/i.test(read(faces.uriFor('k4', '<script>x</script> <b>'))));
});

test('clear empties the cache and the next ask regenerates', async () => {
  const bytes = fakeBytes(JPG);
  const { faces, dir } = setup(bytes);
  faces.uriFor('a@x', 'A B'); await tick();
  assert.ok(fs.readdirSync(dir).length > 0);
  faces.clear();
  assert.deepStrictEqual(fs.readdirSync(dir), []);
  const p = faces.uriFor('a@x', 'A B');
  assert.ok(p.endsWith('.i.svg') && fs.existsSync(p));
  assert.strictEqual(bytes.calls.length, 2);
});

test('onChanged disposer stops notifications', async () => {
  const { faces } = setup(fakeBytes(JPG));
  const got = []; const off = faces.onChanged((k) => got.push(k)); off();
  faces.uriFor('a@x', 'A B'); await tick();
  assert.deepStrictEqual(got, []);
});

test('an over-max rejection (413) is a remembered miss, not a transient retry', async () => {
  const bytes = fakeBytes(httpErr(413));
  const { faces, dir, h, changed } = setup(bytes);
  faces.uriFor('a@x', 'A B'); await tick();
  assert.ok(fs.existsSync(path.join(dir, h + '.none')));
  assert.ok(faces.uriFor('a@x', 'A B').endsWith('.i.svg'));
  await tick();
  assert.strictEqual(bytes.calls.length, 1, 'not asked again');
  assert.deepStrictEqual(changed, []);
});

test("an over-max rejection named 'TooBig' (no status) is a remembered miss", async () => {
  const bytes = fakeBytes(Object.assign(new Error('300000 bytes is too big'), { name: 'TooBig', size: 300000 }));
  const { faces, dir, h, changed } = setup(bytes);
  faces.uriFor('a@x', 'A B'); await tick();
  assert.ok(fs.existsSync(path.join(dir, h + '.none')));
  faces.uriFor('a@x', 'A B'); await tick();
  assert.strictEqual(bytes.calls.length, 1, 'not asked again');
  assert.deepStrictEqual(changed, []);
});
