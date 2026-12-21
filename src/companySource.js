'use strict';
// The company's file from a location (note 137): agenticWorks.companySource names the company's published file, a
// .agenticworks archive, by a local path or an https:// address. At start an install reads it and, when its company.json
// is newer than the copy it has, unpacks it whole beside that copy and swaps it in:
//
//   ~/.config/agentic-works/company            -> company.d/<version>-<random>   (a link, renamed over atomically)
//   ~/.config/agentic-works/company.d/<version>-<random>/company.json ...       (this copy, and the one before it)
//   ~/.config/agentic-works/company.d/source.json                                ({ source, etag }: the last 200's ETag)
//
// companyFile() (src/company.js) prefers company/company.json when it is there. A location that can't be reached, answers
// with an error or a web page, or holds a file that isn't whole leaves the copy there is (the last good one); with none,
// the install runs in individual mode. A bare company.json stays where the installer puts it: it is no source here.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { unpack, readCompanyJson, ARCHIVE_EXT, MAX_UNPACKED } = require('./companyArchive');
const { readCompany } = require('./company');

const TIMEOUT_MS = 10 * 1000;
const START_WAIT_MS = 3 * 1000;
const GRACE_MS = 60 * 1000;   // a folder younger than this may be another window's, about to be linked: not deleted
const VERSION_DIR = /^(\d+|new)-[0-9a-f]+$/;

const rand = () => crypto.randomBytes(6).toString('hex');
const places = (home) => {
  const base = path.join(home, '.config', 'agentic-works');
  return { base, link: path.join(base, 'company'), store: path.join(base, 'company.d'), kept: path.join(base, 'company.d', 'source.json') };
};
const errText = (err) => (err && err.message) || String(err);

// The version of the unpacked copy in use, null when there is none (or it isn't valid).
function copyVersion(home) {
  const r = readCompany(path.join(places(home).link, 'company.json'), { home });
  return r.ok ? r.company.version : null;
}

function ensureStore(home) {
  const { store } = places(home);
  fs.mkdirSync(store, { recursive: true, mode: 0o700 });
  fs.chmodSync(store, 0o700);
  return store;
}

function readKept(home) {
  try {
    const k = JSON.parse(fs.readFileSync(places(home).kept, 'utf8'));
    return k && typeof k === 'object' ? k : {};
  } catch {
    return {};
  }
}

function writeKept(home, value) {
  const store = ensureStore(home);
  const tmp = path.join(store, `.source.json.${rand()}`);
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, places(home).kept);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// required: '' (none), 'N' (exactly N) or '>=N' (N or later); anything else is no requirement.
function meetsRequired(version, required) {
  const m = /^\s*(>=)?\s*(\d+)\s*$/.exec(typeof required === 'string' ? required : String(required ?? ''));
  if (!m) return true;
  if (!Number.isInteger(version)) return false;
  const n = Number(m[2]);
  return m[1] ? version >= n : version === n;
}

const expand = (p, home) => (p === '~' ? home : p.startsWith('~/') ? path.join(home, p.slice(2)) : p);

async function readLocal(file, home, maxBytes) {
  const p = expand(file, home);
  if (!path.isAbsolute(p)) return { reason: `${file} is not an absolute path` };
  if (path.basename(p).toLowerCase().endsWith('.json')) {
    return { reason: `${p} is a company.json: agenticWorks.companySource takes a published ${ARCHIVE_EXT} file (a company.json goes at ~/.config/agentic-works/company.json)` };
  }
  try {
    const st = await fs.promises.stat(p);
    if (!st.isFile()) return { reason: `${p} is not a file` };
    if (st.size > maxBytes) return { reason: `${p} is too large (over ${Math.round(maxBytes / 1024 / 1024)} MB)` };
    return { buf: await fs.promises.readFile(p) };
  } catch (err) {
    return { reason: err && err.code === 'ENOENT' ? `${p} does not exist` : `${p} cannot be read: ${errText(err)}` };
  }
}

// The body, read up to maxBytes; throws Error('too large') past it.
async function readBody(res, maxBytes) {
  const len = Number(res.headers && res.headers.get && res.headers.get('content-length'));
  if (Number.isFinite(len) && len > maxBytes) throw new Error('too large');
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('too large');
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      reader.cancel().catch(() => {});
      throw new Error('too large');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function readHttps(source, { home, fetch, timeoutMs, maxBytes, hasCopy }) {
  const host = new URL(source).host;
  const kept = readKept(home);
  const headers = {};
  if (hasCopy && kept.source === source && typeof kept.etag === 'string' && kept.etag) headers['If-None-Match'] = kept.etag;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const late = () => ({ reason: `no answer from ${host} in ${Math.round(timeoutMs / 1000)} s` });
  try {
    let res;
    try {
      res = await fetch(source, { headers, redirect: 'follow', signal: controller.signal });
    } catch (err) {
      if (controller.signal.aborted) return late();
      const cause = err && err.cause && (err.cause.code || err.cause.message);
      return { reason: `${host} could not be reached: ${errText(err)}${cause ? ` (${cause})` : ''}` };
    }
    if (res.url && !/^https:/i.test(res.url)) return { reason: `${source} led to ${res.url}, which is not an https address` };
    if (res.status === 304) return { notModified: true };
    if (!res.ok) return { reason: `${host} answered ${res.status}${res.statusText ? ` ${res.statusText}` : ''}` };
    let buf;
    try {
      buf = await readBody(res, maxBytes);
    } catch (err) {
      if (controller.signal.aborted) return late();
      if (errText(err) === 'too large') return { reason: `the file at ${source} is too large (over ${Math.round(maxBytes / 1024 / 1024)} MB)` };
      return { reason: `the file at ${source} could not be read: ${errText(err)}` };
    }
    const type = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
    return { buf, etag: (res.headers && res.headers.get && res.headers.get('etag')) || null, html: /html/i.test(type) };
  } finally {
    clearTimeout(timer);
  }
}

// Why buf is not a company file, for the Connections page.
function notCompanyReason(buf, source, html) {
  if (html || /^\s*</.test(buf.subarray(0, 512).toString('utf8'))) {
    return `${source} answered with a web page (a sign-in page?), not a ${ARCHIVE_EXT} file`;
  }
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return `${source} has no readable company.json`;
  return `${source} is not a ${ARCHIVE_EXT} file`;
}

// Deletes the version folders but `keep`, those old enough (another window's may be on its way in).
function cleanUp(store, keep, now) {
  for (const name of fs.readdirSync(store)) {
    if (keep.has(name) || !VERSION_DIR.test(name)) continue;
    const p = path.join(store, name);
    try {
      if (now() - fs.lstatSync(p).mtimeMs < GRACE_MS) continue;
      fs.rmSync(p, { recursive: true, force: true });
    } catch { /* gone already, or not ours to take */ }
  }
}

// Puts the checked folder store/name in as `company`: a link renamed over the old one (atomic), else, where no link can
// be made or put over the old one (Windows refuses to rename onto an existing folder link), the folder itself renamed
// in. Returns the name of the folder kept as the last good copy before it.
function swapIn({ base, link, store }, name, prevVersion, { symlink, renameLink }) {
  let st = null;
  try { st = fs.lstatSync(link); } catch { /* none yet */ }
  const isLink = !!st && st.isSymbolicLink();
  const prev = isLink ? path.basename(fs.readlinkSync(link)) : null;
  const tmpLink = path.join(base, `.company-${rand()}`);
  let linked = true;
  try {
    symlink(path.join('company.d', name), tmpLink, 'dir');
  } catch (err) {
    if (!err || !['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EACCES'].includes(err.code)) throw err;
    linked = false;
  }
  // a folder there (put in where no link could be made): moved aside into the store, as the last good copy
  let aside = null;
  if (st && !isLink) {
    aside = `${Number.isInteger(prevVersion) ? prevVersion : 0}-${rand()}`;
    fs.renameSync(link, path.join(store, aside));
  }
  if (linked) {
    try {
      renameLink(tmpLink, link);
      return prev || aside;
    } catch {
      try { fs.unlinkSync(tmpLink); } catch { /* gone */ }   // and the folder renamed in instead, below
    }
  }
  if (isLink) fs.unlinkSync(link);
  fs.renameSync(path.join(store, name), link);
  return prev || aside;
}

// Unpacks buf into a new folder, checks it whole, and swaps it in. Synchronous from start to end, so two syncs in one
// process never interleave here; between windows each step is a rename, and the version is checked again first.
function install(buf, version, { home, symlink, renameLink, now }) {
  const pl = places(home);
  const store = ensureStore(home);
  const fresh = path.join(store, `new-${rand()}`);
  fs.mkdirSync(fresh, { mode: 0o700 });
  fs.chmodSync(fresh, 0o700);
  try {
    const u = unpack(buf, fresh);
    if (!u.ok) return { reason: `the file could not be unpacked: ${u.error}` };
    const check = readCompany(path.join(fresh, 'company.json'), { home });
    if (!check.ok) return { reason: `the file's company.json is not a valid company file: ${check.error}` };
    const have = copyVersion(home);
    if (have !== null && have >= version) return { current: have };   // another sync put it in meanwhile
    const name = `${version}-${rand()}`;
    fs.renameSync(fresh, path.join(store, name));
    const prev = swapIn(pl, name, have, { symlink, renameLink });
    cleanUp(store, new Set([name, prev].filter(Boolean)), now);
    return { updated: version };
  } finally {
    fs.rmSync(fresh, { recursive: true, force: true });
  }
}

/**
 * Reads the company's file from `source` and takes it when newer than the copy there is.
 * Resolves { state: 'none' | 'current' | 'updated' | 'unreachable', version?, reason? }: version is the copy's in use
 * afterwards (absent with none); reason says why a location was passed over. Never rejects for a location's fault.
 */
async function syncCompany({ source, home = os.homedir(), fetch = globalThis.fetch, now = Date.now, timeoutMs = TIMEOUT_MS,
  maxBytes = MAX_UNPACKED, symlink = fs.symlinkSync, renameLink = fs.renameSync } = {}) {
  const src = typeof source === 'string' ? source.trim() : '';
  if (!src) return { state: 'none' };
  const have = copyVersion(home);
  const withCopy = (o) => (have === null ? o : { ...o, version: have });
  const unreachable = (reason) => withCopy({ state: 'unreachable', reason });
  let got;
  if (/^https:\/\//i.test(src)) {
    if (typeof fetch !== 'function') return unreachable('this VS Code has no fetch to read an https address with');
    got = await readHttps(src, { home, fetch, timeoutMs, maxBytes, hasCopy: have !== null });
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^[a-z]:[\\/]/i.test(src)) {
    return unreachable(`${src} is not an https address or a path: only https:// addresses are read`);
  } else {
    got = await readLocal(src, home, maxBytes);
  }
  if (got.reason) return unreachable(got.reason);
  if (got.notModified) return withCopy({ state: 'current' });
  const meta = readCompanyJson(got.buf);
  if (!meta) return unreachable(notCompanyReason(got.buf, src, got.html));
  const version = Number.isInteger(meta.version) && meta.version >= 0 ? meta.version : 0;
  const keepEtag = () => {
    if (got.etag === undefined) return;   // a path: nothing to keep
    try { writeKept(home, { source: src, etag: got.etag }); } catch { /* the next start fetches it whole: no harm */ }
  };
  if (have !== null && version <= have) {
    keepEtag();
    return withCopy({ state: 'current' });
  }
  const done = install(got.buf, version, { home, symlink, renameLink, now });
  if (done.reason) return unreachable(done.reason);
  keepEtag();
  if (done.current !== undefined) return { state: 'current', version: done.current };
  return { state: 'updated', version: done.updated };
}

// A web address in `t` without its query and fragment (they may carry a key): for the Connections page and the
// output channel alike.
const plainUrls = (t) => String(t || '').replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1');

// At start with agenticWorks.companySource empty: the copy taken from a location before goes (the link, or the folder
// put in where no link could be made), so the installer's company.json is read again; company.d stays (the next
// location set starts from it). Returns the line to log, or null when there was nothing to remove.
function forgetCopy({ home = os.homedir() } = {}) {
  const { link } = places(home);
  let st;
  try { st = fs.lstatSync(link); } catch { return null; }
  if (st.isSymbolicLink()) fs.unlinkSync(link);
  else if (st.isDirectory()) fs.rmSync(link, { recursive: true, force: true });
  else return null;
  return `agenticWorks.companySource is not set: the company file's copy at ${link} was removed, so company.json is read again`;
}

// At start: syncCompany, waited on for at most `wait`; past that, { state: 'pending' } and the sync goes on behind
// (`done`): the parts read a newer file it takes as they next look, all of it from the next start. `done` never rejects.
async function syncAtStart({ source, home = os.homedir(), wait = START_WAIT_MS, ...rest } = {}) {
  const done = Promise.resolve()
    .then(() => syncCompany({ source, home, ...rest }))
    .catch((err) => {
      let version = null;
      try { version = copyVersion(home); } catch { /* none */ }
      return { state: 'unreachable', reason: `the company file could not be read: ${errText(err)}`, ...(version === null ? {} : { version }) };
    });
  let timer;
  const pending = new Promise((resolve) => {
    timer = setTimeout(() => {
      const version = copyVersion(home);
      resolve({ state: 'pending', reason: 'the company file\'s location had not answered at start; a newer file is taken when it does',
        ...(version === null ? {} : { version }) });
    }, wait);
  });
  try {
    return { result: await Promise.race([done, pending]), done };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { syncCompany, syncAtStart, forgetCopy, plainUrls, meetsRequired, copyVersion, TIMEOUT_MS, START_WAIT_MS };
