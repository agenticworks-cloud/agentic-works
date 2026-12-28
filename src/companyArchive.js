// The company file as one file: a small zip writer and reader, no dependency (note 822).
// Standard zip: local headers, central directory, end record; deflate on write, deflate or stored on read.
// No zip64, no encryption. unpack checks every entry in memory first, so a bad archive writes nothing.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ARCHIVE_EXT = '.agenticworks';
const MAX_UNPACKED = 50 * 1024 * 1024;
const COMPANY_JSON = 'company.json';
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Returns the cleaned name (forward slashes, no leading ./), or throws Error with the reason.
function checkName(name) {
  if (typeof name !== 'string' || !name) throw new Error('empty entry name');
  if (name.includes('\0')) throw new Error(`entry name has a NUL byte: ${JSON.stringify(name)}`);
  if (name.includes('\\')) throw new Error(`entry name has a backslash: ${JSON.stringify(name)}`);
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new Error(`entry name is absolute: ${name}`);
  const isDir = name.endsWith('/');
  const norm = path.posix.normalize(name).replace(/\/+$/, '');
  if (!norm || norm === '.' || norm === '..' || norm.startsWith('../')) {
    throw new Error(`entry name leaves its folder: ${name}`);
  }
  return isDir ? norm + '/' : norm;
}

// The Unix mode an entry is stored with (the external attributes' upper half): a folder 0755; a file 0755 when `mode`
// has any exec bit (a skill's script keeps running once unpacked), else 0644.
const isExec = (mode) => Number.isInteger(mode) && (mode & 0o111) !== 0;
const unixMode = (name, mode) => (name.endsWith('/') ? 0o040755 : isExec(mode) ? 0o100755 : 0o100644);

// entries: [{ name, data, mode? }], mode a file's stat mode (only its exec bits count)
function pack(entries) {
  const list = entries.slice();
  const first = list.findIndex((e) => e.name === COMPANY_JSON);
  if (first > 0) list.unshift(list.splice(first, 1)[0]);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of list) {
    const nameStr = checkName(e.name);
    const name = Buffer.from(nameStr, 'utf8');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data || '');
    const method = data.length ? 8 : 0;
    const comp = method === 8 ? zlib.deflateRawSync(data) : data;
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // names are UTF-8
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE((3 << 8) | 20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE((unixMode(nameStr, e.mode) << 16) >>> 0, 38);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, comp);
    centrals.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// Reads the central directory: [{name, method, crc, csize, usize, offset}]. Throws Error on anything unusual.
function readDirectory(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('not a zip file');
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not a zip file');
  const disk = buf.readUInt16LE(end + 4);
  const cdDisk = buf.readUInt16LE(end + 6);
  const count = buf.readUInt16LE(end + 10);
  const cdSize = buf.readUInt32LE(end + 12);
  const cdOffset = buf.readUInt32LE(end + 16);
  if (disk || cdDisk || count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('zip64 or split zip files are not read');
  }
  if (cdOffset + cdSize > end) throw new Error('damaged zip file');
  const out = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('damaged zip file');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    // made on Unix (the high byte of "version made by" is 3): the mode is in the external attributes' upper half
    const exec = buf.readUInt8(p + 5) === 3 && isExec(buf.readUInt32LE(p + 38) >>> 16);
    if (flags & 1) throw new Error('encrypted zip files are not read');
    if (csize === 0xffffffff || usize === 0xffffffff || offset === 0xffffffff) throw new Error('zip64 is not read');
    if (method !== 0 && method !== 8) throw new Error(`zip method ${method} is not read`);
    if (p + 46 + nameLen > buf.length) throw new Error('damaged zip file');
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    out.push({ name, method, crc, csize, usize, offset, exec });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// Inflates one entry, at most `room` bytes, and checks its size and CRC.
function readEntry(buf, e, room) {
  const o = e.offset;
  if (o + 30 > buf.length || buf.readUInt32LE(o) !== 0x04034b50) throw new Error(`damaged zip entry: ${e.name}`);
  const start = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
  if (start + e.csize > buf.length) throw new Error(`damaged zip entry: ${e.name}`);
  const comp = buf.subarray(start, start + e.csize);
  let data;
  if (e.method === 0) {
    data = comp;
    if (data.length > room) throw new Error('archive is too large to unpack');
  } else {
    try {
      data = zlib.inflateRawSync(comp, { maxOutputLength: Math.max(1, room) });
    } catch (err) {
      if (err && err.code === 'ERR_BUFFER_TOO_LARGE') throw new Error('archive is too large to unpack');
      throw new Error(`damaged zip entry: ${e.name}`);
    }
    if (data.length > room) throw new Error('archive is too large to unpack');
  }
  if (data.length !== e.usize) throw new Error(`size mismatch in zip entry: ${e.name}`);
  if (crc32(data) !== e.crc) throw new Error(`CRC mismatch in zip entry: ${e.name}`);
  return data;
}

// slash: names may begin with one `/`, which is taken off first (a skill's zip, note 823); else such a name is refused
function unpack(buf, destDir, { slash = false } = {}) {
  try {
    const dir = readDirectory(buf);
    const seen = new Set();
    const files = new Set();
    const items = [];
    let total = 0;
    for (const e of dir) {
      if (slash && e.name === '/') continue;   // the folder itself
      const name = checkName(slash ? e.name.replace(/^\//, '') : e.name);
      const key = name.replace(/\/$/, '');
      if (seen.has(key)) throw new Error(`duplicate entry: ${e.name}`);
      seen.add(key);
      const isDir = name.endsWith('/');
      const data = readEntry(buf, e, MAX_UNPACKED - total);
      total += data.length;
      if (isDir && data.length) throw new Error(`folder entry with content: ${e.name}`);
      if (!isDir) files.add(key);
      items.push({ key, isDir, data, mode: e.exec ? 0o755 : 0o644 });
    }
    for (const it of items) { // a file and a folder of the same name, or a folder under a file
      const parts = it.key.split('/');
      for (let i = 1; i < parts.length; i++) {
        if (files.has(parts.slice(0, i).join('/'))) throw new Error(`entry under a file: ${it.key}`);
      }
    }
    const root = path.resolve(destDir);
    const targets = items.map((it) => {
      const target = path.resolve(root, it.key);
      if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`entry leaves its folder: ${it.key}`);
      return { ...it, target };
    });
    // Everything checked: now write.
    const mkdirs = (d) => {
      if (fs.existsSync(d)) return;
      mkdirs(path.dirname(d));
      fs.mkdirSync(d);
      fs.chmodSync(d, 0o755);
    };
    mkdirs(root);
    for (const t of targets) {
      if (t.isDir) { mkdirs(t.target); continue; }
      mkdirs(path.dirname(t.target));
      fs.writeFileSync(t.target, t.data, { mode: t.mode });
      fs.chmodSync(t.target, t.mode);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function readCompanyJson(buf) {
  try {
    const e = readDirectory(buf).find((x) => x.name === COMPANY_JSON);
    if (!e) return null;
    const data = readEntry(buf, e, MAX_UNPACKED);
    const parsed = JSON.parse(data.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

module.exports = { pack, unpack, readCompanyJson, ARCHIVE_EXT, MAX_UNPACKED };
