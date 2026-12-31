'use strict';
// Each VS Code window's secret values (note 721). The parts hide what the secret rules find in the copies they write
// for agents, and tell this service the values each copy hid; the window keeps them in memory only, and serves them on
// window-<pid>.sock, in a folder only the user can open, one JSON line each way: `any`, `holds` and `look` (where held
// values are in an output, never the values) for the output check and aw-secret, and `value` for aw-secret, which the
// window reads the agent's shell for itself: a value goes only to a command whose own text names its handle, once the
// user allows that command. Nothing here sends a value anywhere but in that reply. Nothing of it runs on Windows.
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { readProc: procOf, readStarts: startsOf, readAgentShell, namesHandle, MAX_COMMAND } = require('./agentCommand');
const { socketDir, windowsDir, privateFolder } = require('./secretWindows');
const { hideTexts, MAX_HELD_VALUE } = require('./secretHide');
const { answerNotice } = require('./mcpAnswers');
const { knownOf } = require('./mcpOutput');
const { FILTER_NAME } = require('./mcpFiltered');

const KEY_FILE = 'handles.key';
const KEY_BYTES = 32;
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
const MAX_HITS = 100;
const MAX_REQUEST = 32 * 1024 * 1024;   // characters before a request's newline; a look's texts are 2,000,000 at most
const MAX_HIDE_CHARS = 2000000;         // the texts of one hide request, in all
const MAX_HOLDER_VALUES = 1000;         // the newest values an MCP answer's hide holds under one key (a process's, a tab's)
const MAX_WINDOW_VALUES = 10000;        // the values a window holds under all its keys; past it, the oldest go (note 721)
const MAX_WINDOW_CHARS = 512 * 1024;    // their characters, 1 MiB at two bytes each, past which the oldest go: the look's
                                        // search is built from them, 0.35 s and 11 MB at this many (16 MB took 11 s)
const SWEEP_MS = 60000;                 // how often the holders whose process has gone are dropped
const WAIT_MS = 90000;                  // how long an ask waits for the user (aw-secret waits 5 s more)

/**
 * The handles' key in dir: 32 random bytes in handles.key (0600, the folder 0700), made by whichever window comes first,
 * so that every window gives a value the same handle. A file there that is not a key is replaced.
 */
function loadKey(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  const file = path.join(dir, KEY_FILE);
  const read = () => {
    try { const k = fs.readFileSync(file); return k.length === KEY_BYTES ? k : null; } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  let key = read();
  if (!key) {
    const tmp = path.join(dir, `.${KEY_FILE}.${process.pid}.${crypto.randomBytes(6).toString('hex')}`);
    fs.writeFileSync(tmp, crypto.randomBytes(KEY_BYTES), { mode: 0o600, flag: 'wx' });
    try {
      // linked rather than renamed: when two windows start at once, the key the first one made stands
      try { fs.linkSync(tmp, file); } catch (e) { if (e.code !== 'EEXIST' || !read()) fs.renameSync(tmp, file); }
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    key = read();
    if (!key) throw new Error(`${file} holds no key`);
  }
  fs.chmodSync(file, 0o600);
  return key;
}

/** A value's handle: the first 30 bits of HMAC-SHA256 of the value under key, as six characters of base32 (a-z, 2-7). */
function handleOf(key, value) {
  const n = crypto.createHmac('sha256', key).update(String(value), 'utf8').digest().readUInt32BE(0) >>> 2;
  let h = '';
  for (let shift = 25; shift >= 0; shift -= 5) h += BASE32[(n >>> shift) & 31];
  return h;
}

/** Whether a held value is looked for in output: 12 characters or more, or 8 or more holding a letter and a digit. */
function lookedFor(value) {
  const n = [...value].length;
  return n >= 12 || (n >= 8 && /\p{L}/u.test(value) && /\p{N}/u.test(value));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// the characters secretHide.js's hiding also finds written as HTML's entities (&amp; and the like)
const AS_HTML = /[&<>"']/;

/**
 * s as a string of its own, the same code units; anything else as it is. V8 keeps a string cut from a longer one (a
 * value found in an answer of 2,000,000 characters) as a pointer into that one, so holding the cut keeps the whole
 * answer in memory: 50 such answers kept 101 MB of heap, against 6 MB held as copies (note 721). To UTF-16 and back
 * keeps every code unit, a lone surrogate too.
 */
const own = (s) => (typeof s === 'string' ? Buffer.from(s, 'utf16le').toString('utf16le') : s);

const charsIn = (list) => list.reduce((n, x) => n + x.value.length, 0);

/**
 * The values this window's copies hid, by the key a part holds them under (a tab's copy, say): `hold` replaces what a key
 * held (an empty list leaves it holding nothing), so the same value held under two keys stays while either holds it.
 * What it keeps is bounded, for a window that stays open (note 721, How much a window holds): each string a copy of its
 * own, so a value cut from a long answer keeps none of the answer; no value over 4,096 characters; and at most
 * `maxValues` values, of `maxChars` characters in all, under all the keys, past which the oldest go, whatever their key.
 * A value's age is when its key first held it, kept while that key holds it again.
 */
function createHeldValues({ maxValues = MAX_WINDOW_VALUES, maxChars = MAX_WINDOW_CHARS } = {}) {
  const byKey = new Map();       // key -> [{ handle, value, rule, where }]
  const ageOf = new WeakMap();   // entry -> its age: the lower, the older
  let next = 0, count = 0, chars = 0;   // the next age; the values held under all the keys, and their characters
  let search = null;             // the look's expression, and the value each match is; made again after a change
  /** Drops the oldest values, under any key, while there are more than maxValues of them or of maxChars characters. */
  function trim() {
    if (count <= maxValues && chars <= maxChars) return;
    const all = [];
    for (const list of byKey.values()) for (const x of list) all.push(x);
    all.sort((a, b) => ageOf.get(a) - ageOf.get(b));
    const gone = new Set();
    for (const x of all) {
      if (count <= maxValues && chars <= maxChars) break;
      gone.add(x); count--; chars -= x.value.length;
    }
    for (const [key, list] of [...byKey]) {
      const left = list.filter((x) => !gone.has(x));
      if (left.length === list.length) continue;
      if (left.length) byKey.set(key, left); else byKey.delete(key);
    }
  }
  function searchNow() {
    if (search) return search;
    const byValue = new Map();
    for (const list of byKey.values()) for (const x of list) if (!byValue.has(x.value) && lookedFor(x.value)) byValue.set(x.value, x);
    // the whole-occurrence search secretHide.js makes in a copy: longest first, no letter or digit right before or after
    const sorted = [...byValue.keys()].sort((a, b) => b.length - a.length);
    const re = sorted.length ? new RegExp('(?<![\\p{L}\\p{N}])(?:' + sorted.map(escapeRe).join('|') + ')(?![\\p{L}\\p{N}])', 'gu') : null;
    search = { re, byValue };
    return search;
  }
  return {
    hold(key, held) {
      const before = byKey.get(key) || [];
      const prior = new Map(before.map((x) => [x.value, x]));   // a value held again keeps its copy and its age
      const list = (Array.isArray(held) ? held : []).filter((x) => x && typeof x.value === 'string' && x.value && x.value.length <= MAX_HELD_VALUE)
        .map((x) => {
          const p = prior.get(x.value);
          const mine = (s, had) => (p && s === had ? had : own(s));   // what the key held already is a copy of its own
          const where = {};
          if (x.where && typeof x.where === 'object') for (const [k, v] of Object.entries(x.where)) where[k] = mine(v, p && p.where[k]);
          const y = { handle: mine(x.handle, p && p.handle), value: p ? p.value : own(x.value), rule: mine(x.rule, p && p.rule), where };
          ageOf.set(y, p ? ageOf.get(p) : next++);
          return y;
        });
      count += list.length - before.length;
      chars += charsIn(list) - charsIn(before);
      if (list.length) byKey.set(key, list); else byKey.delete(key);
      trim();
      search = null;
    },
    release(key) {
      const list = byKey.get(key);
      if (!list) return;
      byKey.delete(key);
      count -= list.length;
      chars -= charsIn(list);
      search = null;
    },
    byHandle(h) {
      if (typeof h !== 'string' || !h) return null;
      for (const list of byKey.values()) for (const x of list) if (x.handle === h) return x;
      return null;
    },
    any() { return byKey.size > 0; },
    /** What a key holds, as a copy: [{ handle, value, rule, where }], [] for nothing. */
    list(key) { return (byKey.get(key) || []).map((x) => ({ ...x, where: { ...x.where } })); },
    keys() { return [...byKey.keys()]; },
    /** Each value held, once: [{ handle, value, rule }]. */
    values() {
      const seen = new Map();
      for (const list of byKey.values()) for (const x of list) if (!seen.has(x.value)) seen.set(x.value, { handle: x.handle, value: x.value, rule: x.rule });
      return [...seen.values()];
    },
    /**
     * Where held values are in texts, as a whole: [{ index (which text), start, end, rule, handle }], one per value (where
     * it first stands), at most 100: the hide needs each value once.
     */
    look(texts) {
      const hits = [];
      const { re, byValue } = searchNow();
      if (!re || !Array.isArray(texts)) return hits;
      const seen = new Set();
      for (let index = 0; index < texts.length && hits.length < MAX_HITS; index++) {
        if (typeof texts[index] !== 'string') continue;
        for (const m of texts[index].matchAll(re)) {
          if (seen.has(m[0])) continue;
          seen.add(m[0]);
          const x = byValue.get(m[0]);
          hits.push({ index, start: m.index, end: m.index + m[0].length, rule: x.rule, handle: x.handle });
          if (hits.length >= MAX_HITS) break;
        }
      }
      return hits;
    },
  };
}

const refused = (why) => ({ refused: why });
/** What the ask is told of where a value was: the item, and from whom and when, as the part said them. */
function whereOf(w) {
  const out = {};
  for (const k of ['item', 'from', 'time']) if (w && w[k] !== undefined && w[k] !== null && w[k] !== '') out[k] = w[k];
  return out;
}

/**
 * The window's one hide of an MCP answer (note 723): the socket's `hide`, for a filter or a terminal's hook program,
 * and `service.hideAnswer`, for a tab, in this process. The texts are hidden as one unit, ids kept, with the user's
 * exceptions and the handles (`hiding`), and what was hidden is held under `key`, with where it came from and when, the
 * newest 1,000; a value over 4,096 characters is hidden with no handle, and not held. A value known to be held is
 * hidden wherever it stands whole, unless the exceptions cover it: one the
 * look found in another window (each of `hits` that fits its text, with this window's handle for it, never the hit's),
 * and one this window holds and looks for that some text holds, or that has a character HTML writes as an entity, with
 * its held handle. Fields of another length, or not strings and nulls, count as none; an item that is no string is '',
 * and one over 200 characters is cut.
 * @param {{ held: object, hiding: { exceptions: () => object, handleOf: (value: string) => string, shim: string|null },
 *   now?: () => Date }} o
 * @returns {(key: string, texts: string[], o?: { fields?: Array<string|null>, where?: { item?: string }, hits?: * }) =>
 *   { texts: string[], notice: string|null, held: Array<{ handle: string, value: string, rule: string }> }}
 */
function answerHider({ held, hiding, now = () => new Date() }) {
  return (key, texts, { fields, where, hits } = {}) => {
    const given = Array.isArray(fields) && fields.length === texts.length && fields.every((f) => f === null || typeof f === 'string') ? fields : undefined;
    const item = (where && typeof where === 'object' && typeof where.item === 'string' ? where.item : '').slice(0, 200);
    // of the values held, those the texts may hold: one some text holds as it is, or one with a character HTML writes
    // as an entity, which the hiding also finds so written. The hiding's cost is the values it is given times the texts
    const mine = held.values().filter((x) => lookedFor(x.value) && (AS_HTML.test(x.value) || texts.some((t) => String(t).includes(x.value))));
    const holds = new Set(mine.map((x) => x.value));
    // a value this window holds keeps its held handle, a hit naming it or not: hideTexts takes the last of a value the
    // rules find, but the first of one only `known` names
    const known = [...knownOf(texts, hits, hiding.handleOf).filter((x) => !holds.has(x.value)), ...mine];
    const out = hideTexts(texts, { exceptions: hiding.exceptions(), handleOf: hiding.handleOf, keepIds: true, fields: given, known });
    if (out.held.length) {
      const d = now();
      const time = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const merged = held.list(key);
      const have = new Set(merged.map((x) => x.value));
      for (const x of out.held) {
        if (x.value.length <= MAX_HELD_VALUE && !have.has(x.value)) merged.push({ handle: x.handle, value: x.value, rule: x.rule, where: { item, time } });
      }
      held.hold(key, merged.slice(-MAX_HOLDER_VALUES));
    }
    return { texts: out.texts, notice: out.held.length ? answerNotice({ shim: hiding.shim }) : null, held: out.held };
  };
}

/**
 * This window's server, on <dir>/window-<pid>.sock (0600, the folder made 0700). One request a connection, one JSON line
 * back: `any` → { any }, `holds` (a handle) → { holds }, `look` (texts) → { hits }, `value` → { value } or { refused },
 * `hide` (an MCP answer's texts, a filter's or a terminal's hook program's, with `hiding`) → { texts, notice } or
 * { refused }, anything else → {}. `ask({ values, command, waits })` asks the user, true for Allow: `waits()` says
 * whether the command waits for the answer still, as one that comes later allows nothing. `readProc` reads one process
 * (a hide's holder at its key's first hide only, note 723), and `readStarts` the starts of many at once, for the
 * timer's sweep, as agentCommand's do.
 * @returns {Promise<{ path: string, close: () => Promise<void> }>}
 */
function startSecretServer({ dir, held, ask, readProc = procOf, readStarts = startsOf, waitMs = WAIT_MS, pid = process.pid, hiding, now = () => new Date(),
  sweepMs = SWEEP_MS }) {
  const sock = path.join(dir, `window-${pid}.sock`);
  const conns = new Set();
  // the asks of each command, by its shell, '<pid>:<start>' -> [{ key, pid, start, handles, state, waiters, timer }],
  // state 'pending', 'allowed' or 'denied'. An ask that dies (no answer in time, the last request waiting on it gone,
  // its shell gone) leaves the list: the next request asks again, and its late answer finds nothing to allow
  const asks = new Map();
  let closing = null;

  /** The ask dies: each request still waiting on it gets r (null: nothing, its connection is gone or going). */
  function end(a, r) {
    if (a.state !== 'pending') return;
    a.state = 'dead';
    clearTimeout(a.timer);
    const list = asks.get(a.key) || [];
    if (list.includes(a)) list.splice(list.indexOf(a), 1);
    if (!list.length) asks.delete(a.key);
    for (const w of a.waiters) w.resolve(r);
    a.waiters.clear();
  }
  /** The value as held now: one whose tab has closed meanwhile is not given. */
  const given = (handle) => { const x = held.byHandle(handle); return x ? { value: x.value } : refused('not-held'); };
  /** The user's answer, to the requests waiting; an ask that has died allows nothing. */
  function decide(a, yes) {
    if (a.state !== 'pending') return;
    clearTimeout(a.timer);
    a.state = yes ? 'allowed' : 'denied';
    for (const w of a.waiters) w.resolve(yes ? given(w.handle) : refused('no'));
    a.waiters.clear();
  }
  /** Drops the asks of every command whose shell has gone: no such process, or another one with its pid. */
  function sweep() {
    for (const [key, list] of [...asks]) {
      const p = readProc(list[0].pid);
      if (p && p.start === list[0].start) continue;
      asks.delete(key);
      for (const a of [...list]) end(a, refused('not-agent'));
    }
  }
  /** A new ask for the command: every handle its text names that this window holds, but those its asks have named. */
  function newAsk(found, key) {
    const list = asks.get(key) || [];
    const named = new Set(list.flatMap((a) => [...a.handles]));
    const handles = [];
    for (const run of new Set(found.command.match(/[a-z2-7]+/g) || [])) {
      if (run.length === 6 && !named.has(run) && namesHandle(found.command, run) && held.byHandle(run)) handles.push(run);
    }
    const a = { key, pid: found.pid, start: found.start, handles: new Set(handles), state: 'pending', waiters: new Set(), timer: null };
    list.push(a);
    asks.set(key, list);
    // each value by its rule, and where it was: never the value
    const values = handles.map((h) => held.byHandle(h)).map((x) => ({ rule: x.rule, where: whereOf(x.where) }));
    a.timer = setTimeout(() => end(a, refused('time')), waitMs);   // the time runs from when the ask is shown
    const waits = () => a.state === 'pending';
    new Promise((r) => r(ask({ values, command: found.command, waits }))).then((yes) => decide(a, yes === true), () => decide(a, false));
    return a;
  }
  /** Waits for the ask's answer. A request whose connection closes first gets nothing; the last one to go ends the ask. */
  function wait(a, handle, c) {
    return new Promise((resolve) => {
      const w = { handle, resolve };
      a.waiters.add(w);
      c.gone = () => {
        if (!a.waiters.delete(w)) return;
        resolve(null);
        if (!a.waiters.size) end(a, null);
      };
      if (c.closed) c.gone();
    });
  }
  /** { op: 'value', handle, shell: { pid, start } }: the shell is read here again, whatever the client found. */
  function value(msg, c) {
    sweep();
    const sh = msg.shell && typeof msg.shell === 'object' ? msg.shell : {};
    const known = Number.isInteger(sh.pid) && sh.pid > 0 && sh.start !== undefined && sh.start !== null && sh.start !== '';
    const found = known ? readAgentShell(sh.pid, { readProc, start: sh.start }) : null;
    if (!found) return refused('not-agent');
    if (found.command.length > MAX_COMMAND) return refused('too-long');
    const handle = typeof msg.handle === 'string' ? msg.handle : '';
    if (!namesHandle(found.command, handle)) return refused('not-named');
    if (!held.byHandle(handle)) return refused('not-held');
    const key = found.pid + ':' + found.start;
    const a = (asks.get(key) || []).find((x) => x.handles.has(handle));
    if (a && a.state === 'allowed') return given(handle);   // allowed for this command: no ask
    if (a && a.state === 'denied') return refused('no');
    return wait(a || newAsk(found, key), handle, c);        // a pending ask is shared
  }
  // the holders' keys whose process a hide has read running: a holder is read at its key's first hide only (note 723),
  // and again once its key is dropped
  const read = new Set();
  const hideAnswer = answerHider({ held, hiding, now });
  /** Whether the process with this pid runs, with the start it had. */
  const runs = (pid, start) => { const p = readProc(pid); return !!p && p.start === start; };
  /** A holder whose process has gone: its values dropped, and its read. */
  function drop(key) { held.release(key); read.delete(key); }
  /**
   * The timer's sweep: drops what the holders that have gone held, and their reads, a holder that holds nothing among
   * them. The key is 'process:<pid>:<start>', its process no longer there; all the holders' starts are read at once
   * (one ps on macOS). A hide reads its holder at the key's first hide only (note 723), so a gone holder's values stay
   * up to a sweep longer.
   */
  function sweepHolders() {
    const holders = [];
    for (const key of new Set([...held.keys(), ...read])) {
      const m = /^process:(\d+):(.*)$/s.exec(key);
      if (m) holders.push({ key, pid: Number(m[1]), start: m[2] });
    }
    if (!holders.length) return;
    let starts;
    try { starts = readStarts(holders.map((h) => h.pid)); } catch { return; }   // read nothing: drop nothing
    for (const h of holders) if (starts.get(h.pid) !== h.start) drop(h.key);
  }
  /**
   * { op: 'hide', texts, fields, holder: { pid, start }, where: { item }, hits }: the texts hidden by the window's one
   * hide (answerHider), given the first 100 hits (as many as a look gives), and held under the holder's key
   * 'process:<pid>:<start>' while its process runs: a filter's, or the Claude Code a terminal's hook program runs under.
   * That process is read at the key's first hide only (note 723): one not running then is refused, and what was held
   * under its key dropped; one that goes later is left to the sweep, and its hides are answered until then. Any other
   * member is not read.
   */
  function hide(msg) {
    const texts = msg.texts;
    const h = msg.holder && typeof msg.holder === 'object' ? msg.holder : {};
    if (!Array.isArray(texts) || !texts.every((t) => typeof t === 'string')) return refused('bad-request');
    if (!Number.isInteger(h.pid) || h.pid <= 0 || typeof h.start !== 'string' || !h.start) return refused('bad-request');
    if (texts.reduce((n, t) => n + t.length, 0) > MAX_HIDE_CHARS) return refused('too-long');
    const key = 'process:' + h.pid + ':' + h.start;
    if (!read.has(key)) {
      if (!runs(h.pid, h.start)) { drop(key); return refused('not-running'); }
      read.add(key);
    }
    const out = hideAnswer(key, texts, { fields: msg.fields, where: msg.where, hits: Array.isArray(msg.hits) ? msg.hits.slice(0, MAX_HITS) : msg.hits });
    return { texts: out.texts, notice: out.notice };
  }
  function answer(msg, c) {
    const op = msg && typeof msg === 'object' ? msg.op : undefined;
    if (op === 'any') return { any: held.any() };
    if (op === 'holds') return { holds: !!held.byHandle(msg.handle) };
    if (op === 'look') return { hits: held.look(msg.texts) };
    if (op === 'value') return value(msg, c);
    if (op === 'hide' && hiding) return hide(msg);
    return {};
  }
  function serve(conn) {
    if (closing) { conn.destroy(); return; }
    conns.add(conn);
    const c = { closed: false, gone: null };
    conn.on('close', () => { conns.delete(conn); c.closed = true; if (c.gone) c.gone(); });
    conn.on('error', () => {});
    conn.setEncoding('utf8');
    let parts = [], size = 0;
    const onData = (d) => {
      const nl = d.indexOf('\n');
      if (nl < 0) { parts.push(d); size += d.length; if (size > MAX_REQUEST) conn.destroy(); return; }
      conn.removeListener('data', onData);   // one request a connection
      parts.push(d.slice(0, nl));
      let msg = null;
      try { msg = JSON.parse(parts.join('')); } catch { /* not JSON: answered {} */ }
      parts = null;
      Promise.resolve().then(() => answer(msg, c)).catch(() => ({}))
        .then((r) => { if (r && !c.closed) conn.end(JSON.stringify(r) + '\n'); });
    };
    conn.on('data', onData);
  }
  const server = net.createServer(serve);
  const timer = setInterval(sweepHolders, sweepMs);
  timer.unref();
  /** Stops serving: the requests still waiting get nothing. Closing the server removes its socket file at once. */
  function close() {
    if (closing) return closing;
    clearInterval(timer);
    closing = new Promise((resolve) => server.close(() => resolve()));
    for (const list of [...asks.values()]) for (const a of [...list]) end(a, null);
    asks.clear();
    for (const conn of conns) conn.destroy();
    return closing;
  }
  return new Promise((resolve, reject) => {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      // this user's own folder, made before with a looser mode, is made theirs alone; a link or another user's folder is
      // left as it is. Then the clients' own check: a folder that fails it gets no server
      const st = fs.lstatSync(dir);
      if (st.isDirectory() && process.getuid && st.uid === process.getuid()) fs.chmodSync(dir, 0o700);
      if (!privateFolder(dir)) throw new Error(`${dir} is not a folder only this user can open`);
      fs.rmSync(sock, { force: true });   // left by an earlier process that had this pid
    } catch (e) { reject(e); return; }
    server.once('error', reject);
    server.listen(sock, () => {
      server.removeListener('error', reject);
      server.on('error', () => {});
      try { fs.chmodSync(sock, 0o600); } catch (e) { close(); reject(e); return; }
      resolve({ path: sock, close });
    });
  });
}

/**
 * Text as the ask shows it: a control character (not a line's end or a tab), a format one (U+202E turns text around,
 * U+200B has no width) and a line or paragraph separator written as <U+XXXX>, so what an agent's command does cannot be
 * hidden or reordered in the modal.
 */
const visible = (s) => String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch
  : '<U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '>'));

/**
 * The ask's words: the message, and the detail naming each value (rule, from, time, item) and the command whole, both
 * made visible; a run of blank lines in the command shows as one, so its end cannot be pushed out of sight.
 */
function askText({ values, command }) {
  const n = values.length;
  const lines = values.map((v) => {
    const w = v.where || {};
    return visible([v.rule, w.from && 'from ' + w.from, w.time, w.item && 'in ' + w.item].filter(Boolean).join(', '));
  });
  return {
    message: `Let an agent's command use ${n === 1 ? 'a value' : `${n} values`} kept from the agent?`,
    detail: [...lines, '', 'The command:', visible(command).replace(/\n(?:[^\S\n]*\n){2,}/g, '\n\n')].join('\n'),
  };
}

/** s in single quotes for sh, a ' in it written '\''. */
const shQuote = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

const SHIM_ABOUT = "Agentic Works' aw-secret (note 721): gives an agent's command a value hidden in a copy, once the user allows it.";

/**
 * Writes <dir>/<name> (0700), a command that is this VS Code's own Node running `script`, told the windows' socket
 * folder: by default aw-secret, the command a copy's notice names, running bin/aw-secret.js. `about` is its comment
 * line. Written whole (a temp file renamed over it), on every start, so it follows updates.
 * @returns {string} the shim's path
 */
function writeShim({ dir, execPath, script, socketDir: sockets, name = 'aw-secret', about = SHIM_ABOUT }) {
  fs.mkdirSync(dir, { recursive: true });
  const shim = path.join(dir, name);
  const text = [
    '#!/bin/sh',
    `# ${about}`,
    `AW_SECRET_SOCKET_DIR=${shQuote(sockets)} ELECTRON_RUN_AS_NODE=1 exec ${shQuote(execPath)} ${shQuote(script)} "$@"`,
    '',
  ].join('\n');
  const tmp = path.join(dir, `.${name}.${process.pid}.${crypto.randomBytes(6).toString('hex')}`);
  try {
    fs.writeFileSync(tmp, text, { mode: 0o700, flag: 'wx' });
    fs.chmodSync(tmp, 0o700);
    fs.renameSync(tmp, shim);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* nothing to remove */ }
    throw e;
  }
  return shim;
}

/**
 * The secretValues service the other parts use, and this window's server for it. service: the shim's path, the handle
 * function (under the user's key), the user's exceptions, hold/release for what a copy hid, and hideAnswer for a tab's
 * MCP answer (note 723): the window's one hide (answerHider), what it hid held under the key given until that key is
 * released, null once the service is disposed. On Windows, or when the key or the shims cannot be written, no shim, no
 * handles and no hideAnswer, and nothing is held: the copies get the short placeholder. `ready` settles once the server
 * listens, and rejects, saying why, when there is no server. The server hides an MCP answer's texts with the same hide
 * for aw-mcp-filter (note 722), whose shim, beside aw-secret's, is `filterShim` (null when there is none), and for a
 * terminal's hook program.
 */
function startSecretValues({ globalStorage, extensionPath, execPath, exceptions, ask, platform = process.platform, home = os.homedir() }) {
  const off = { shim: null, handleOf: null, exceptions, hold() {}, release() {} };
  if (platform === 'win32') return { service: off, ready: Promise.resolve(), dispose() {}, filterShim: null };
  // no global storage (a host that gives none): no shim, never one in a folder others share, as agents are told to run
  // it; and no handles, which nothing could fetch. The copies show the short placeholder, as when no service runs
  if (!globalStorage) return { service: off, ready: Promise.reject(new Error("no handles in this window's copies: no global storage to write aw-secret in")), dispose() {}, filterShim: null };
  const sockets = socketDir({ home });
  let key, shim, filterShim;
  try {
    // the key in the sockets' own folder even when they fall back to the temp folder: one key for every window and install
    key = loadKey(windowsDir(home));
    shim = writeShim({ dir: globalStorage, execPath, script: path.join(extensionPath, 'bin', 'aw-secret.js'), socketDir: sockets });
    filterShim = writeShim({ dir: globalStorage, execPath, script: path.join(extensionPath, 'bin', `${FILTER_NAME}.js`), socketDir: sockets,
      name: FILTER_NAME, about: `Agentic Works' ${FILTER_NAME} (note 722): an MCP server in front of another, hiding secrets in its answers.` });
  } catch (e) {
    return { service: off, ready: Promise.reject(new Error(`no handles in this window's copies: ${(e && e.message) || e}`)), dispose() {}, filterShim: null };
  }
  const held = createHeldValues();
  const keys = new Set();
  let server = null, disposed = false;
  // an MCP answer is hidden as a copy is: the user's exceptions, the handles, and a notice naming aw-secret. One hide
  // (answerHider) for a tab's, here, and for a filter's or a terminal's hook program's, on the socket
  const hiding = { exceptions: exceptions || (() => ({})), handleOf: (value) => handleOf(key, value), shim };
  const hideAnswer = answerHider({ held, hiding });
  const service = {
    shim,
    handleOf: hiding.handleOf,
    exceptions,
    hold: (k, list) => { if (disposed) return; keys.add(k); held.hold(k, list); },
    release: (k) => { keys.delete(k); held.release(k); },
    hideAnswer: (k, texts, o) => { if (disposed) return null; keys.add(k); return hideAnswer(k, texts, o); },
  };
  const ready = startSecretServer({ dir: sockets, held, ask, hiding }).then(
    (s) => { if (disposed) return s.close(); server = s; return undefined; },
    (e) => { throw new Error(`this window's secret server did not start: ${(e && e.message) || e}`); });
  return {
    service,
    ready,
    filterShim,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const k of keys) held.release(k);   // no value kept past the part
      keys.clear();
      if (server) server.close();
    },
  };
}

module.exports = { loadKey, handleOf, createHeldValues, startSecretServer, askText, writeShim, startSecretValues, MAX_HIDE_CHARS };
