'use strict';
// Images and files in a message (design 310, "Images and files"): which pasted images and attached files a message
// has, their previews for the page (data URIs, fetched with the Graph token here, never in the page), their content for
// Download and Open (written to disk as it arrives, under a .part name until it is whole), which of them Open shows, and
// safe names on disk. Previews are kept for the session and fetched a few at a time.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { TooBig } = require('./graph');

const INLINE_MAX = 8 * 1024 * 1024;   // a bigger image shows as a file card: a data URI that size slows the page
const CONCURRENT = 4;
const CACHE_MAX = 96 * 1024 * 1024;   // previews kept, in data URI characters; the oldest go first
const NAME_MAX = 120;
const NAME_BYTES = 200;   // most disks allow 255 bytes in a name; this leaves room for " (999)"
/** The image types a page may get as a data URI: not svg, which is a document that can carry script. */
const INLINE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const EXT_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const TYPE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1];
const typeByName = (name) => EXT_TYPES[String(extOf(name) || '').toLowerCase()] || '';
/** Whether a file's name says it is an image the page can show. */
const isImageName = (name) => !!typeByName(name);

/**
 * What Open shows, by a file's extension on disk (design 310, "Images and files"):
 * - 'image', in VS Code's own image preview: the types it shows.
 * - 'text', in VS Code's own text editor. Nothing in either runs, whatever app the system would pick (a .csv would go
 *   to Excel, which evaluates formulas) or editor the user or an extension has set for the type.
 * - 'app', with the system's app: PDF, and the Office and OpenDocument files whose apps run no macros in them by
 *   default. Office has none in .docx, .xlsx and .pptx; LibreOffice runs no unsigned macros.
 * Anything else is Download only: a script, an installer, a launcher, a web page, an archive or a macro-enabled Office
 * file could run when its app opens it, and so could the older .doc, .xls and .ppt (macros under their usual names) and
 * .rtf (its embedded objects, long a way to deliver exploits through Word). Nothing saved here has the "downloaded from
 * the internet" mark that makes Office or the system check a file, and anyone in a chat can attach one.
 */
const OPENERS = new Map([
  ...['png', 'jpg', 'jpe', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg'].map((x) => [x, 'image']),
  ...['txt', 'md', 'csv', 'log', 'json'].map((x) => [x, 'text']),
  ...['pdf', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].map((x) => [x, 'app']),
]);
/**
 * How Open shows a file named `name` on disk: 'image', 'text', 'app' or null (Open isn't offered). By the name alone,
 * which the system goes by, never by the type Graph reports.
 */
const opener = (name) => OPENERS.get(String(extOf(name) || '').toLowerCase()) || null;
/** Open asked for a file it doesn't show; `file` is its name. */
class NotOpened extends Error { constructor(file) { super(`${file} isn't opened from a chat`); this.name = 'NotOpened'; this.file = file; } }

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** A Graph hosted content link: https on graph.microsoft.com itself, ending in /hostedContents/{id}/$value. */
function hostedUrl(src) {
  let u;
  try { u = new URL(src); } catch (_) { return null; }
  return u.protocol === 'https:' && u.host === 'graph.microsoft.com' && /\/hostedContents\/[^/]+\/\$value$/.test(u.pathname) ? src : null;
}

/** The pasted images in a message body, in order: the src of each <img> that is Graph hosted content, not an emoji. */
function hostedImages(html) {
  const out = [];
  for (const tag of String(html || '').match(/<img\b[^>]*>/gi) || []) {
    if (/itemtype\s*=\s*["'][^"']*Emoji/i.test(tag)) continue;
    const m = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const src = m && hostedUrl(decode(m[1] !== undefined ? m[1] : m[2]));
    if (src) out.push(src);
  }
  return out;
}

/** A message's attached files: reference attachments with an https link, as the page draws them. */
const fileAttachments = (m) => (m.attachments || []).filter((a) => a.contentType === 'reference' && /^https:\/\//.test(a.contentUrl || ''))
  .map((a) => ({ name: a.name, url: a.contentUrl, image: isImageName(a.name) }));

/** Graph's sharing id for a link: "u!" and the link in base64url, without padding. */
const sharesId = (url) => 'u!' + Buffer.from(String(url)).toString('base64url').replace(/=+$/, '');

/**
 * Invisible format characters, such as a right-to-left override (U+202E), which makes "invoice<U+202E>fdp.exe" read as
 * "invoiceexe.pdf"; not the joiners (ZWNJ U+200C, ZWJ U+200D) that some scripts and emoji need.
 */
const FORMAT_CHARS = /(?![\u200c\u200d])\p{Cf}/gu;
const AT_END = /[.\s\u200c\u200d]/;
/**
 * A name's ends: no leading dots, spaces or _ (no hidden file, no ..), no trailing dots or spaces, no joiner at either.
 * The end is trimmed a character at a time: a regex ending in "+$" takes time in the square of a long run before it.
 */
function trimEnds(s) {
  s = s.replace(/^[.\s_\u200c\u200d]+/, '');
  let n = s.length;
  while (n && AT_END.test(s[n - 1])) n--;
  return s.slice(0, n);
}
/**
 * A name safe on any file system, that reads as it is: invisible format characters go; path separators, characters
 * Windows refuses and control characters (C0 and C1) become _; see trimEnds for its ends; at most NAME_MAX characters
 * and NAME_BYTES bytes of UTF-8, cut between characters, keeping the extension (up to 16 characters). Having no ":", it
 * never becomes a link in a VS Code notification. Its time is in proportion to the name, however long a sender makes it.
 */
function safeName(name, fallback = 'file') {
  let s = trimEnds(String(name || '').replace(FORMAT_CHARS, '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/g, '_'));
  const fits = (x) => x.length <= NAME_MAX && Buffer.byteLength(x) <= NAME_BYTES;
  if (!fits(s)) {
    // by code points; the stem first cut to NAME_MAX of them, so the loop is short
    const full = path.extname(s), ext = Array.from(full).slice(0, 16).join('');
    const stem = Array.from(s.slice(0, s.length - full.length)).slice(0, NAME_MAX);
    while (stem.length && !fits(stem.join('') + ext)) stem.pop();
    s = trimEnds(stem.join('') + ext);
  }
  return s || fallback;
}

/**
 * Writes `body` (a Buffer, or a readable written as it arrives) in `dir` (made if missing) as `name`, else
 * "name (1).ext", "name (2).ext"…, and resolves with the path. Until it is whole it is a ".name.<random>.part" file
 * beside it (hidden, except on Windows), so a download cut off at any point, even by the extension host going away,
 * leaves no part of it under the real name; one that fails while this runs leaves nothing at all. With `fresh`, it goes
 * in a new folder of its own under `dir`, readable only by you (Open's). A body whose file can't even be started is let
 * go, so its connection doesn't stay open.
 */
async function saveTo(dir, name, body, { fresh = false } = {}) {
  const src = Buffer.isBuffer(body) ? Readable.from([body]) : body;
  let made = null, part = null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fresh) dir = made = fs.mkdtempSync(path.join(dir, 'agentic-works-files-'));
    // at most 40 characters of the name, so the .part name fits wherever the final one does
    const p = path.join(dir, `.${Array.from(name).slice(0, 40).join('')}.${crypto.randomBytes(6).toString('hex')}.part`);
    const fd = fs.openSync(p, 'wx');
    part = p;
    await pipeline(src, fs.createWriteStream(p, { fd }));
    const done = claim(part, dir, name);
    made = null;
    return done;
  } catch (e) {
    src.destroy();
    if (part) { try { fs.unlinkSync(part); } catch (_) { /* gone already */ } part = null; }
    if (made) { try { fs.rmdirSync(made); } catch (_) { /* not empty: leave it */ } }
    throw e;
  } finally {
    if (part) { try { fs.unlinkSync(part); } catch (_) { /* gone already */ } }
  }
}

/**
 * Gives the finished `part` the first free name of `name`, "name (1).ext"… in `dir`, never over a file nor through a
 * link put at the name: with a hard link; on a disk without them (FAT, exFAT), by reserving the name with an empty file
 * made 'wx' and renaming `part` onto it, so the file is never copied. A failed rename takes its empty file back.
 */
function claim(part, dir, name) {
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 0; ; i++) {
    const p = path.join(dir, i ? `${stem} (${i})${ext}` : name);
    try {
      try { fs.linkSync(part, p); return p; } catch (e) { if (e.code === 'EEXIST') throw e; }
      fs.closeSync(fs.openSync(p, 'wx'));
      try { fs.renameSync(part, p); } catch (e) { try { fs.unlinkSync(p); } catch (_) { /* gone already */ } throw e; }
      return p;
    } catch (e) { if (e.code !== 'EEXIST' || i >= 999) throw e; }
  }
}

const dataUri = (type, buf) => `data:${type};base64,${buf.toString('base64')}`;
/** The type a data URI gets: the answer's, else the one the driveItem or name says; null unless png, jpeg, gif or webp. */
const inlineType = (...types) => types.find((t) => INLINE_TYPES.has(t)) || null;

/**
 * @param o.g          the Graph (graph.js)
 * @param o.inlineMax  the largest image shown inline, in bytes
 */
function createFiles({ g, inlineMax = INLINE_MAX, concurrent = CONCURRENT }) {
  // a few fetches at once: a long chat scrolled through would otherwise ask Graph for every image together
  let running = 0;
  const queue = [];
  function limit(run) {
    return new Promise((resolve, reject) => {
      const go = () => { running++; run().then(resolve, reject).finally(() => { running--; if (queue.length) queue.shift()(); }); };
      if (running < concurrent) go(); else queue.push(go);
    });
  }

  // previews by link, as promises, so two asks for one image fetch it once; a failure is dropped, to be asked again
  const cache = new Map();
  let cached = 0;
  const weight = (r) => (r.image || '').length + ((r.card && r.card.thumb) || '').length;
  function kept(key, make) {
    if (cache.has(key)) return cache.get(key).p;
    const entry = { p: make(), size: 0 };
    cache.set(key, entry);
    entry.p.then((r) => {
      if (cache.get(key) !== entry) return;
      entry.size = weight(r); cached += entry.size;
      for (const [k, e] of cache) { if (cached <= CACHE_MAX || k === key) break; cache.delete(k); cached -= e.size; }
    }, () => { if (cache.get(key) === entry) cache.delete(key); });
    return entry.p;
  }

  async function hostedPreview(url) {
    let b;
    try { b = await limit(() => g.bytes(url, { max: inlineMax })); }
    catch (e) { if (e instanceof TooBig) return { card: { name: 'image', size: e.size, thumb: null }, open: true }; throw e; }
    const type = inlineType(b.type);
    if (!type) throw new Error(`Not an image the page shows: ${b.type || 'no type'}`);
    return { image: dataUri(type, b.buf), open: true };
  }

  /** The first page's thumbnail, if Graph has one; a failure only means none. */
  async function thumbnail(share) {
    try {
      const t = await limit(() => g.get(`${share}/thumbnails`));
      const set = ((t && t.value) || [])[0] || {};
      const url = ((set.large || set.medium || set.small) || {}).url;
      if (!/^https:\/\//i.test(url || '')) return null;
      const b = await limit(() => g.bytes(url, { auth: false, max: inlineMax }));
      const type = inlineType(b.type);
      return type ? dataUri(type, b.buf) : null;
    } catch (_) { return null; }
  }

  /** An attached file's name on disk, and how Open would show it: judged by that name, which the system goes by. */
  const onDisk = (di, item) => { const name = safeName(di.name || item.name); return { name, how: opener(name) }; };

  async function filePreview(item) {
    const share = `/shares/${sharesId(item.url)}/driveItem`;
    const di = (await limit(() => g.get(share))) || {};
    const name = di.name || item.name || 'file', size = di.size;
    const mime = (di.file && di.file.mimeType) || '';
    const open = !!onDisk(di, item).how;
    if (inlineType(mime, typeByName(name)) && !(size > inlineMax)) {
      try {
        const b = await limit(() => g.bytes(`${share}/content`, { max: inlineMax }));
        const type = inlineType(b.type, mime, typeByName(name));
        if (type) return { image: dataUri(type, b.buf), name, size, open };
      } catch (e) { if (!(e instanceof TooBig)) throw e; }
    }
    return { card: { name, size, thumb: await thumbnail(share) }, open };
  }

  return {
    /**
     * What the page shows for an item ({ kind: 'image', url } or { kind: 'file', url, name }): an image or a card, and
     * `open`, whether it offers Open.
     */
    preview(item) { return item.kind === 'image' ? kept(item.url, () => hostedPreview(item.url)) : kept('share:' + item.url, () => filePreview(item)); },
    /**
     * Saves an item in `dir` (made if missing) under a free name, written as it arrives (see saveTo): never held whole,
     * so any size takes no more memory than a chunk. A pasted image is named by its type, a file by its driveItem's name
     * made safe. `open`: for Open, in a new folder of its own under `dir`, and only what opener shows; anything else is
     * NotOpened, before its content is fetched. Resolves with { path, opener } (see opener).
     */
    async save(item, dir, { open = false } = {}) {
      if (item.kind === 'image') {
        const s = await g.stream(item.url);
        return { path: await saveTo(dir, 'image.' + (TYPE_EXT[s.type] || 'png'), s.body, { fresh: open }), opener: 'image' };
      }
      const share = `/shares/${sharesId(item.url)}/driveItem`;
      const { name, how } = onDisk((await g.get(share)) || {}, item);
      if (open && !how) throw new NotOpened(name);
      const s = await g.stream(`${share}/content`);
      return { path: await saveTo(dir, name, s.body, { fresh: open }), opener: how };
    },
    /** Forgets every preview (signing out). */
    clear() { cache.clear(); cached = 0; },
  };
}

module.exports = { createFiles, hostedImages, fileAttachments, sharesId, safeName, saveTo, isImageName, opener, NotOpened };
