'use strict';
// People's round profile photos (design 120): for an identity key (an email address) and a display name, uriFor gives a
// path to an .svg at once, never waiting on the network: the person's cached photo, if there is a fresh one, else a
// generated disc with their initials. Meanwhile the photo is fetched from Microsoft Graph, cached, and onChanged(key)
// fires so the caller can show it. Every picture is an .svg, so a TreeView icon and a webview <img> take it alike.
//
// This file is copied into the Teams part, and no part may require another's: keep it free of `vscode` and of any
// module outside node's own, so it is tested with plain node:test. What it needs comes in as options: the cache `dir`,
// `bytes(graphPath) => Promise<{ buf, type }>` (the part's Graph), and the clock.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TTL_MS = 30 * 24 * 3600 * 1000;   // a photo, or the fact that there is none, is trusted this long
const MAX = 256 * 1024;                 // the largest photo kept, in bytes
const CONCURRENT = 4;
/** White text reads on each of these (all at least 4.5:1). */
const PALETTE = ['#0f6cbd', '#8f3fb5', '#c239b3', '#b4372b', '#a35000', '#067a4f', '#00727c', '#5b5fc7', '#6b5b95', '#a02b6a'];

const digest = (s) => crypto.createHash('sha1').update(String(s)).digest();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One or two letters: the first of the first and of the last word of `name`, uppercased; "?" for none. */
function initialsOf(name) {
  // only words that start with a letter: not "," nor "(Contoso)"
  const words = String(name || '').split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  if (!words.length) return '?';
  const first = (w) => Array.from(w)[0];
  return (words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1])).toUpperCase();
}

function initialsSvg(name) {
  const text = initialsOf(name);
  const fill = PALETTE[digest(name || '').readUInt32BE(0) % PALETTE.length];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">'
    + `<circle cx="20" cy="20" r="20" fill="${fill}"/>`
    + `<text x="20" y="20" fill="#ffffff" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="${text.length > 1 ? 16 : 18}" font-weight="600" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`
    + '</svg>';
}

function photoSvg(type, buf) {
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 40 40" width="40" height="40">'
    + '<defs><clipPath id="c"><circle cx="20" cy="20" r="20"/></clipPath></defs>'
    + `<image clip-path="url(#c)" x="0" y="0" width="40" height="40" preserveAspectRatio="xMidYMid slice" href="data:${esc(type)};base64,${buf.toString('base64')}"/>`
    + '</svg>';
}

/**
 * @param o.dir         the cache folder (made if missing)
 * @param o.bytes       (graphPath, { max }) => Promise<{ buf, type }>; a rejection with status 404, 403, or 413, or named
 *                      'TooBig' (over the size limit), means no usable photo (remembered); any other is transient (not remembered, asked again next time)
 * @param o.meKey       the signed-in user's key, fetched as /me
 * @param o.now         the clock, in ms
 * @param o.timers      unused; accepted so a part can pass the same options to every helper
 * @param o.concurrent  fetches at once
 * @param o.ttlMs       how long a photo or a "no photo" is trusted
 * @param o.max         the largest photo accepted, in bytes
 */
function createFaces({ dir, bytes, meKey = null, now = Date.now, timers, concurrent = CONCURRENT, ttlMs = TTL_MS, max = MAX }) {
  let me = meKey ? String(meKey).toLowerCase() : null;
  let epoch = 0;                    // clear() bumps it, so a fetch begun before it writes nothing after it
  const flying = new Map();         // lowercased key -> the fetch in progress
  const retryAt = new Map();        // lowercased key -> when a failed fetch may be tried again (in memory only)
  const listeners = new Set();

  let running = 0;
  const queue = [];
  const BACKOFF_MS = 60000;
  function limit(run) {
    return new Promise((resolve, reject) => {
      const go = () => { running++; run().then(resolve, reject).finally(() => { running--; if (queue.length) queue.shift()(); }); };
      if (running < concurrent) go(); else queue.push(go);
    });
  }

  const lc = (key) => String(key).toLowerCase();
  const hashOf = (key) => digest(String(key).toLowerCase()).toString('hex').slice(0, 16);
  const file = (key, ext) => path.join(dir, `${hashOf(key)}.${ext}`);
  const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch (_) { return null; } };
  const exists = (p) => mtime(p) !== null;
  /** Written whole or not at all: a reader never sees half a file. */
  function write(p, data) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${p}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, p); }
    catch (e) { try { fs.unlinkSync(tmp); } catch (_) { /* gone already */ } throw e; }
  }
  const graphPath = (key) => (me !== null && String(key).toLowerCase() === me ? '/me/photo/$value' : `/users/${encodeURIComponent(key)}/photo/$value`);

  async function fetchPhoto(key) {
    const mine = epoch;
    const hadPhoto = exists(file(key, 'p.svg'));
    let b;
    try { b = await limit(async () => bytes(graphPath(key), { max })); }
    catch (e) {
      const gone = !!e && (e.status === 404 || e.status === 403 || e.status === 413 || e.name === 'TooBig');
      if (mine === epoch && gone) { try { write(file(key, 'none'), ''); } catch (_) { /* no marker: asked again */ } }
      if (mine === epoch && !gone) retryAt.set(lc(key), now() + BACKOFF_MS);
      // a photo shown until now gives way to initials: the caller redraws
      if (mine === epoch && gone && hadPhoto) notify(key);
      return;   // anything else is transient: nothing written; asked again after the backoff
    }
    if (mine !== epoch) return;
    try {
      const ok = b && Buffer.isBuffer(b.buf) && b.buf.length > 0 && b.buf.length <= max && /^image\/(png|jpe?g|gif|webp|bmp)\b/i.test(b.type || '');
      if (!ok) { write(file(key, 'none'), ''); if (hadPhoto) notify(key); return; }
      write(file(key, 'p.svg'), photoSvg(String(b.type).split(';')[0].trim(), b.buf));
      try { fs.unlinkSync(file(key, 'none')); } catch (_) { /* none */ }
    } catch (_) { return; }
    notify(key);
  }
  function notify(key) { for (const fn of [...listeners]) { try { fn(key); } catch (_) { /* a listener's failure is its own */ } } }

  function uriFor(key, name) {
    if (!key) {
      const p = path.join(dir, 'unknown.i.svg');
      try { if (!exists(p)) write(p, initialsSvg('')); } catch (_) { /* the path still names the disc */ }
      return p;
    }
    const photo = file(key, 'p.svg'), none = file(key, 'none');
    const pm = mtime(photo), nm = mtime(none);
    const k = lc(key);
    // a cached photo is shown whatever its age while a fresh one is fetched, unless a miss is known since it was cached
    const show = pm !== null && !(nm !== null && nm >= pm);
    if (pm === null || now() - pm > ttlMs) {
      if (!(nm !== null && now() - nm <= ttlMs) && !flying.has(k) && !((retryAt.get(k) || 0) > now())) {
        const f = fetchPhoto(key).finally(() => { if (flying.get(k) === f) flying.delete(k); });
        flying.set(k, f);
      }
    }
    if (show) return photo;
    const disc = file(key, 'i.svg');
    try { if (!exists(disc)) write(disc, initialsSvg(name)); } catch (_) { /* the path still names the disc */ }
    return disc;
  }

  return {
    uriFor,
    /** Calls fn(key) when a person's photo arrives; returns what stops it. */
    onChanged(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    /** The signed-in user's key, known after sign-in: fetched as /me. */
    setMe(key) { me = key ? String(key).toLowerCase() : null; },
    /** Forgets every picture (signing out). */
    clear() {
      epoch++; flying.clear(); retryAt.clear();
      try { for (const f of fs.readdirSync(dir)) { try { fs.rmSync(path.join(dir, f), { force: true, recursive: true }); } catch (_) { /* in use */ } } } catch (_) { /* no folder */ }
    },
  };
}

module.exports = { createFaces, initialsOf };
