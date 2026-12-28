// The company file as one file: pack, unpack, readCompanyJson (note 822).
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { pack, unpack, readCompanyJson, ARCHIVE_EXT, MAX_UNPACKED } = require('../src/companyArchive');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-archive-'));
const listing = (dir) => {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name); out.push(path.relative(dir, p)); if (e.isDirectory()) walk(p);
  } };
  walk(dir);
  return out.sort();
};

// Build a raw zip by hand so a test can plant names, sizes and CRCs pack would never write.
function rawZip(entries, { method = 8, lie } = {}) {
  const locals = []; const centrals = []; let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'latin1');
    const data = e.data;
    const comp = method === 8 ? zlib.deflateRawSync(data) : data;
    const crc = e.crc !== undefined ? e.crc : zlib.crc32 ? zlib.crc32(data) : 0;
    const size = lie ? lie : data.length;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc >>> 0, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(size, 22);
    lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc >>> 0, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(size, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, comp); centrals.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

assert.strictEqual(ARCHIVE_EXT, '.agenticworks');
assert.strictEqual(MAX_UNPACKED, 50 * 1024 * 1024);

// Round trip.
{
  const json = Buffer.from(JSON.stringify({ version: 3, name: 'Acme' }));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const buf = pack([{ name: 'icons/acme.svg', data: svg }, { name: 'company.json', data: json }]);
  assert.ok(Buffer.isBuffer(buf));
  assert.deepStrictEqual(pack([{ name: 'icons/acme.svg', data: svg }, { name: 'company.json', data: json }]), buf,
    'same input, same bytes');
  assert.strictEqual(buf.indexOf(Buffer.from('company.json')), 30, 'company.json is first');
  const dest = path.join(tmp(), 'out');
  assert.deepStrictEqual(unpack(buf, dest), { ok: true });
  assert.deepStrictEqual(fs.readFileSync(path.join(dest, 'company.json')), json);
  assert.deepStrictEqual(fs.readFileSync(path.join(dest, 'icons/acme.svg')), svg);
  assert.strictEqual(fs.statSync(path.join(dest, 'company.json')).mode & 0o777, 0o644);
  assert.strictEqual(fs.statSync(path.join(dest, 'icons')).mode & 0o777, 0o755);
  assert.deepStrictEqual(readCompanyJson(buf), { version: 3, name: 'Acme' });
}

// Stored entries are read too; directory entries make folders.
{
  const buf = rawZip([{ name: 'empty/', data: Buffer.alloc(0) }, { name: 'a/b.txt', data: Buffer.from('hi') }], { method: 0 });
  const dest = tmp();
  assert.deepStrictEqual(unpack(buf, dest), { ok: true });
  assert.strictEqual(fs.readFileSync(path.join(dest, 'a/b.txt'), 'utf8'), 'hi');
  assert.ok(fs.statSync(path.join(dest, 'empty')).isDirectory());
}

// refuses entries outside its folder
for (const name of ['../x', '/etc/x', 'a/../../x', 'C:\\x', '\\x', 'a\\b', 'a\0b', 'C:/x']) {
  const dest = tmp();
  const r = unpack(rawZip([{ name, data: Buffer.from('x') }]), dest);
  assert.strictEqual(r.ok, false, `refuses ${JSON.stringify(name)}`);
  assert.ok(typeof r.error === 'string' && r.error);
  assert.deepStrictEqual(listing(dest), [], 'nothing written');
}
// A harmless .. that stays inside is fine.
assert.deepStrictEqual(unpack(rawZip([{ name: 'a/../b.txt', data: Buffer.from('x') }]), tmp()), { ok: true });

// Duplicates refused.
assert.strictEqual(unpack(rawZip([{ name: 'a', data: Buffer.from('1') }, { name: 'a', data: Buffer.from('2') }]), tmp()).ok, false);

// A 51 MB entry is refused, even when the header says it is small.
{
  const big = Buffer.alloc(51 * 1024 * 1024);
  const dest = tmp();
  assert.strictEqual(unpack(pack([{ name: 'company.json', data: big }]), dest).ok, false);
  assert.deepStrictEqual(listing(dest), []);
  assert.strictEqual(unpack(rawZip([{ name: 'big', data: big }], { lie: 10 }), dest).ok, false, 'header size not trusted');
  // Many entries that add up past the limit.
  const part = Buffer.alloc(20 * 1024 * 1024);
  assert.strictEqual(unpack(pack([1, 2, 3].map((i) => ({ name: `p${i}`, data: part }))), dest).ok, false, 'running total');
  assert.deepStrictEqual(listing(dest), []);
}

// Not a zip.
for (const junk of [Buffer.from('<html>'), Buffer.alloc(0), Buffer.alloc(100)]) {
  const dest = tmp();
  assert.strictEqual(unpack(junk, dest).ok, false);
  assert.deepStrictEqual(listing(dest), []);
}

// CRC mismatch: refused, and a bad archive writes nothing (the good entry before it is not written either).
{
  const dest = path.join(tmp(), 'never');
  const buf = rawZip([{ name: 'good.txt', data: Buffer.from('ok') }, { name: 'bad.txt', data: Buffer.from('no'), crc: 1234 }]);
  const r = unpack(buf, dest);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /crc/i);
  assert.ok(!fs.existsSync(dest), 'destDir not even created');
}

// zip64 / encrypted refused; truncated archives refused.
{
  const buf = pack([{ name: 'company.json', data: Buffer.from('{}') }]);
  const enc = Buffer.from(buf); enc.writeUInt16LE(1, 6); // flag bit 0 in the local header
  const cd = enc.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  enc.writeUInt16LE(1, cd + 8);
  assert.strictEqual(unpack(enc, tmp()).ok, false, 'encrypted');
  assert.strictEqual(unpack(buf.subarray(0, buf.length - 5), tmp()).ok, false, 'truncated');
}

// readCompanyJson never throws.
{
  assert.strictEqual(readCompanyJson(Buffer.from('<html>')), null);
  assert.strictEqual(readCompanyJson(undefined), null);
  assert.strictEqual(readCompanyJson(null), null);
  assert.strictEqual(readCompanyJson(pack([{ name: 'a.txt', data: Buffer.from('x') }])), null, 'no company.json');
  assert.strictEqual(readCompanyJson(pack([{ name: 'company.json', data: Buffer.from('not json') }])), null);
  assert.strictEqual(readCompanyJson(rawZip([{ name: 'company.json', data: Buffer.from('{}'), crc: 7 }])), null, 'bad crc');
}

// A file's exec bit goes through: 0755 in, 0755 out (a skill's script keeps running); anything else is 0644.
{
  const dir = tmp();
  const buf = pack([{ name: 'company.json', data: Buffer.from('{}') },
    { name: 'skills/x/run.sh', data: Buffer.from('#!/bin/sh\necho hi\n'), mode: 0o100755 },
    { name: 'skills/x/owner.sh', data: Buffer.from('#!/bin/sh\n'), mode: 0o744 },
    { name: 'skills/x/SKILL.md', data: Buffer.from('# x\n'), mode: 0o100600 },
    { name: 'skills/x/plain.md', data: Buffer.from('# y\n') }]);
  assert.deepStrictEqual(unpack(buf, dir), { ok: true });
  const mode = (n) => fs.statSync(path.join(dir, ...n.split('/'))).mode & 0o777;
  if (process.platform !== 'win32') {
    assert.strictEqual(mode('skills/x/run.sh'), 0o755);
    assert.strictEqual(mode('skills/x/owner.sh'), 0o755);
    assert.strictEqual(mode('skills/x/SKILL.md'), 0o644);
    assert.strictEqual(mode('skills/x/plain.md'), 0o644);
    assert.strictEqual(mode('company.json'), 0o644);
  }
  // a hand-made zip with no Unix attributes reads as 0644
  const plain = tmp();
  assert.deepStrictEqual(unpack(rawZip([{ name: 'company.json', data: Buffer.from('{}') }]), plain), { ok: true });
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(path.join(plain, 'company.json')).mode & 0o777, 0o644);
}

// Opens with unzip where it exists.
{
  const has = spawnSync('unzip', ['-v']);
  if (has.error) console.log('skip: unzip not installed');
  else {
    const dir = tmp(); const file = path.join(dir, 'x' + ARCHIVE_EXT);
    fs.writeFileSync(file, pack([{ name: 'company.json', data: Buffer.from('{"a":1}') },
      { name: 'icons/acme.svg', data: Buffer.from('<svg/>') }]));
    const r = spawnSync('unzip', ['-t', file], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    const l = spawnSync('unzip', ['-l', file], { encoding: 'utf8' });
    assert.match(l.stdout, /company\.json/); assert.match(l.stdout, /icons\/acme\.svg/);
  }
}

// Names that begin with / (note 823): refused, unless asked to take one / off; the rest is judged as ever.
{
  const z = (...names) => rawZip(names.map((name) => ({ name, data: Buffer.from(name.endsWith('/') ? '' : 'x') })));
  const at = (buf, opts) => { const d = tmp(); const r = unpack(buf, d, opts); return [r.ok ? 'ok' : r.error, listing(d)]; };
  assert.deepStrictEqual(at(z('/', '/s/', '/s/SKILL.md')), ['entry name is absolute: /', []]);
  assert.deepStrictEqual(at(z('/', '/s/', '/s/SKILL.md', 't.md'), { slash: true }), ['ok', ['s', 's/SKILL.md', 't.md']]);
  assert.deepStrictEqual(at(z('//etc/x'), { slash: true }), ['entry name is absolute: /etc/x', []]);
  assert.deepStrictEqual(at(z('/../x'), { slash: true }), ['entry name leaves its folder: ../x', []]);
  assert.deepStrictEqual(at(z('/s/a', 's/a'), { slash: true }), ['duplicate entry: s/a', []]);
}

console.log('companyArchive ok');
