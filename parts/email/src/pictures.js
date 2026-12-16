'use strict';
// The pictures of an email's box (note 117, *As it's written*). The page shows a picture only as a data URI the host
// gives it (its security policy allows no other), so the host reads each one: those sent with the email from the
// mailbox, and those on the web, after Show pictures, from public https addresses only. A picture is known by its first
// bytes, never by its name or by what a server says it is, and is shown only when it is a PNG, JPEG, GIF or WebP.
const net = require('node:net');
const { GONE } = require('./htmlTree');

const WEB_MAX = 5 * 1024 * 1024;
const WEB_TIMEOUT_MS = 15000;
const REDIRECTS = 3;

/** What a picture is by its first bytes: 'png', 'jpeg', 'gif', 'webp', or null. */
function pictureKind(b) {
  if (!Buffer.isBuffer(b)) return null;
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** A picture's bytes as the page may show them, or null when they aren't a picture it shows. */
function dataUri(bytes) {
  const kind = pictureKind(bytes);
  return kind ? `data:image/${kind};base64,${bytes.toString('base64')}` : null;
}

/** An IPv6 address's eight 16-bit groups (net.isIPv6 has passed it), a dotted IPv4 at its end read as two. */
function v6Groups(ip) {
  let s = ip.toLowerCase();
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number);
    s = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = s.split('::');
  const front = head ? head.split(':') : [], back = tail ? tail.split(':') : [];
  const groups = tail === undefined ? front : [...front, ...Array(8 - front.length - back.length).fill('0'), ...back];
  return groups.map((g) => parseInt(g, 16));
}
const v4Of = (hi, lo) => [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');

/** Whether an IP address is one on the public internet: not this machine's, a private network's, a link's own (the
 *  cloud's metadata address among them), or one that isn't for a host. An IPv6 address with an IPv4 inside it (mapped,
 *  the old compatible form, NAT64, 6to4) is judged by that IPv4; one that may hide an IPv4 where it can't be read
 *  (a network's own NAT64 prefix, Teredo) is refused. */
function publicIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)));
  }
  if (!net.isIPv6(ip)) return false;
  const g = v6Groups(ip);
  if (g.slice(0, 5).every((x) => x === 0)) {
    if (g[5] === 0xffff) return publicIp(v4Of(g[6], g[7]));   // ::ffff:a.b.c.d
    if (g[5] === 0) return false;                              // ::, ::1, and the old ::a.b.c.d
  }
  if (g.slice(0, 4).every((x) => x === 0) && g[4] === 0xffff && g[5] === 0) return publicIp(v4Of(g[6], g[7]));   // ::ffff:0:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return publicIp(v4Of(g[6], g[7]));   // NAT64
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return false;   // a network's own NAT64 (64:ff9b:1::/48), its IPv4 anywhere
  if (g[0] === 0x2001 && g[1] === 0) return false;   // Teredo (2001::/32): its IPv4s hidden
  if (g[0] === 0x2002) return publicIp(v4Of(g[1], g[2]));   // 6to4
  return !((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00);
}

// names kept for this machine or a local network: localhost's, mDNS's (.local), a home network's, and .internal
const LOCAL_NAMES = /(^|\.)(localhost|localdomain|local|internal|home\.arpa)$/;

/** Whether a web picture may be fetched from `u`: an https address, with no name and password in it, of a host on the
 *  public internet as far as its address shows; a name with no dot (an intranet's), or one kept for this machine or a
 *  local network, is refused, with or without the one dot DNS allows at its end. A name with an empty label (two dots
 *  together, or more than one at its end) is no host's, and is refused: the URL parser reads 127.0.0.1. as an address
 *  but 127.0.0.1.. as a name, which a resolver may still read as the address. Where a public name's DNS points is not
 *  looked at (note 117's limits). */
function allowedWebUrl(u) {
  let url;
  try { url = new URL(u); } catch (_) { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return publicIp(host);
  if (/\.\.|^\./.test(host)) return false;
  const name = host.replace(/\.$/, '');
  return name.includes('.') && !LOCAL_NAMES.test(name);
}

/** The src of each img the page draws of an email's tree (htmlTree.js), in the order it draws them: its first src,
 *  trimmed, as the page reads it (media/emailHtml.js draws each img of the tree, but those in what's gone with all it
 *  holds, which the tree gives none of). The host reads the pictures of the very tree the page is given, so it reads
 *  each picture the page asks for, and no other. */
function* imgSrcsOf(tree) {
  const isElement = (k) => Array.isArray(k) && typeof k[0] === 'string' && Array.isArray(k[1]) && Array.isArray(k[2]);
  const steps = [{ kids: tree && Array.isArray(tree.kids) ? tree.kids : [], at: 0 }];
  while (steps.length) {
    const step = steps[steps.length - 1];
    if (step.at >= step.kids.length) { steps.pop(); continue; }
    const k = step.kids[step.at++];
    if (!isElement(k) || k[0][0] === GONE) continue;
    if (k[0] !== 'img') { steps.push({ kids: k[2], at: 0 }); continue; }
    const at = k[1];
    let src = '';
    for (let i = 0; i + 1 < at.length; i += 2) if (at[i] === 'src') { src = String(at[i + 1]); break; }
    yield src.trim();
  }
}

/** The https addresses of an email's pictures on the web, from its tree. */
function webPicturesOf(tree) {
  const found = new Set();
  for (const src of imgSrcsOf(tree)) if (/^https:\/\//i.test(src)) found.add(src);
  return found;
}

const decoded = (s) => { try { return decodeURIComponent(s); } catch (_) { return s; } };

/** The Content-IDs of the pictures sent with an email that its tree shows, cid: and its %-escapes taken off as the page
 *  takes them off, in lower case: the page finds a picture by its Content-ID in any case. */
function cidsOf(tree) {
  const found = new Set();
  for (const src of imgSrcsOf(tree)) if (/^cid:/i.test(src)) found.add(decoded(src.slice(4)).toLowerCase());
  return found;
}

/** Its body, read up to `max` bytes. */
async function bodyOf(res, max) {
  const chunks = [];
  let size = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > max) throw new Error(`The picture is bigger than ${max} bytes`);
      chunks.push(Buffer.from(chunk));
    }
  }
  return Buffer.concat(chunks);
}

/**
 * A picture on the web, as a data URI: asked for with no cookies and no referrer, following at most three redirects,
 * each to an address allowedWebUrl allows, read up to `max` bytes within `timeoutMs`. It rejects when the address isn't
 * allowed, the answer isn't a picture, or it is too big or too slow.
 */
async function fetchWebPicture(url, { fetch = globalThis.fetch, max = WEB_MAX, timeoutMs = WEB_TIMEOUT_MS } = {}) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(new Error('The picture took too long')), timeoutMs);
  try {
    let at = url;
    for (let hop = 0; ; hop++) {
      if (!allowedWebUrl(at)) throw new Error("The picture's address isn't a public https address");
      const res = await fetch(at, { redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { accept: 'image/*' }, signal: stop.signal });
      // a redirect's or a refusal's own body is never read: let go of it, and of its connection
      const letGo = () => { if (res.body) res.body.cancel().catch(() => {}); };
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        letGo();
        if (hop === REDIRECTS) throw new Error('The picture has too many redirects');
        at = new URL(res.headers.get('location'), at).href;
        continue;
      }
      if (!res.ok) { letGo(); throw new Error(`The picture's server answered ${res.status}`); }
      const uri = dataUri(await bodyOf(res, max));
      if (!uri) throw new Error('The answer is not a picture');
      return uri;
    }
  } catch (e) {
    if (stop.signal.aborted) throw stop.signal.reason;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** A limit on how many jobs run at once: run(fn, caller) starts fn when fewer than `most` are running, else when one
 *  ends; its result or failure goes to that caller only. Callers take turns: as a place frees, the caller waiting whose
 *  last job started longest ago (or never) starts its next, so one that asked for many keeps no other waiting for them
 *  all. A caller's own jobs start in the order it asked; with no caller named, all are one caller's. */
function createLimit(most) {
  let running = 0, started = 0;
  const callers = new Map();   // caller -> { jobs: waiting, last: when its last job started, running }
  const next = () => {
    while (running < most) {
      let who, c;
      for (const [k, x] of callers) if (x.jobs.length && (!c || x.last < c.last)) { who = k; c = x; }
      if (!c) return;
      const { fn, ok, no } = c.jobs.shift();
      c.last = started++; c.running++; running++;
      Promise.resolve().then(fn).then(ok, no).finally(() => {
        running--; c.running--;
        if (!c.running && !c.jobs.length && callers.get(who) === c) callers.delete(who);
        next();
      });
    }
  };
  return {
    run(fn, caller) {
      return new Promise((ok, no) => {
        let c = callers.get(caller);
        if (!c) { c = { jobs: [], last: -1, running: 0 }; callers.set(caller, c); }
        c.jobs.push({ fn, ok, no });
        next();
      });
    },
  };
}

module.exports = { dataUri, allowedWebUrl, webPicturesOf, cidsOf, fetchWebPicture, createLimit };
