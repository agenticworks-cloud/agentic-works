'use strict';
// One of a company's skills, got for a Codex tab (note 823), whose commands have no network to get it with. Its zip comes
// from the address the company file gives (codex.skills.from), by way of another address or of redirects; the sign-in's
// headers go to the first one's host alone. It is unpacked under ~/.cache/agentic-works/codex-skills, where the tab's
// commands can read it, and its SKILL.md is read. Every error is a sentence for the agent, with no header's value in it
// and no address.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { unpack } = require('./companyArchive');
const { readBody, wordsOf, isPage, isRedirect, drop, noSecrets } = require('./mcpHttp');

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(@[A-Za-z0-9][A-Za-z0-9.+-]{0,63})?$/;
const REDIRECTS = 5;
const MAX_ZIP = 20 * 1024 * 1024;
const MAX_TEXT = 30 * 1024;        // of SKILL.md: Codex gives the model about 40 KB of one answer, its middle cut out
const TIME_MS = 120000;            // for the zip, by however many steps
const DAY = 86400e3;
const SIGN_IN_AGAIN = 'Sign in to it again in Agentic Works, in Connect your tools, then ask again.';

/** Whether `name` is a skill's name, with `@` and a version or without. */
const isSkillName = (name) => typeof name === 'string' && NAME.test(name);

/** An error's text with none of the headers' values, and no address: one may hold a key of its own. */
const clean = (text, headers) => noSecrets(text, headers).replace(/\bhttps?:\/\/\S+/g, 'an address').slice(0, 500);

/** The address in a text that is nothing else, plain or as a JSON string; null for none. */
function addressIn(text) {
  let t = text.trim();
  try { const j = JSON.parse(t); if (typeof j === 'string') t = j.trim(); } catch { /* plain */ }
  try { return new URL(t); } catch { return null; }
}

/** The skill's zip, as a buffer. */
async function getZip({ name, from, headers, who, fetch, signal, maxZip }) {
  const first = new URL(from.split('${name}').join(encodeURIComponent(name)));
  const none = () => new Error(`${who} gave no zip for the skill ${name}.`);
  let at = first, redirects = 0, sentOn = false;
  for (;;) {
    // from https only on to https: the company file's address always is
    if (at.protocol !== 'https:' && at.protocol !== first.protocol) throw none();
    const res = await fetch(at, { redirect: 'manual', headers: at.origin === first.origin ? headers : {}, signal });
    if (isRedirect(res)) {
      const to = res.headers.get('location');
      drop(res);
      if (!to || ++redirects > REDIRECTS) throw none();
      at = new URL(to, at);
      continue;
    }
    if (res.status === 401 && at.origin === first.origin) { drop(res); throw new Error(`${who} refused the sign-in (401). ${SIGN_IN_AGAIN}`); }
    if (res.status === 401 || res.status === 403) { drop(res); throw new Error(`${who} didn't give the skill ${name} (${res.status}).`); }
    if (res.status < 200 || res.status >= 300) throw new Error(`${who} didn't give the skill ${name}: ${clean((await wordsOf(res)) || `HTTP ${res.status}`, headers)}`);
    const body = await readBody(res, maxZip);
    if (!body) throw new Error(`The skill ${name} is over ${Math.floor(maxZip / 1024 / 1024)} MB.`);
    if (body.subarray(0, 2).toString('latin1') === 'PK') return body;
    at = sentOn ? null : addressIn(body.subarray(0, 8192).toString('utf8'));
    if (!at) throw isPage(res) ? new Error(`${who} sent a web page in place of the skill ${name}, maybe its sign-in page. ${SIGN_IN_AGAIN}`) : none();
    sentOn = true;
  }
}

/** The files under a folder, as paths from it with `/`, in order. */
function filesIn(folder) {
  const out = [];
  const walk = (d, under) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), under + e.name + '/'); else out.push(under + e.name);
    }
  };
  walk(folder, '');
  return out.sort();
}

/** Which of the files is the skill's SKILL.md: the one in a folder of its name, else the one nearest the top; '' for none. */
function headOf(files, name) {
  const heads = files.filter((f) => /(^|\/)SKILL\.md$/.test(f));
  const depth = (f) => f.split('/').length;
  return heads.find((f) => f.split('/').at(-2) === name) || heads.sort((a, b) => depth(a) - depth(b))[0] || '';
}

/** The text of a SKILL.md, whole or to the last line that fits; `cut`: the line that comes next, 0 for none. */
function textOf(file) {
  const all = fs.readFileSync(file);
  if (all.length <= MAX_TEXT) return { text: all.toString('utf8'), cut: 0 };
  const end = all.lastIndexOf(10, MAX_TEXT - 1) + 1;
  if (end) { const text = all.subarray(0, end).toString('utf8'); return { text, cut: text.split('\n').length }; }
  // its first line is longer than that: cut in it, before a character that would be split
  let to = MAX_TEXT;
  while (to > 0 && (all[to] & 0xc0) === 0x80) to--;
  return { text: all.subarray(0, to).toString('utf8'), cut: 1 };
}

/**
 * Get a skill: its folder, the files in it, and its SKILL.md's text.
 * @param {{ name: string, from: string, headers: object, dir: string, who: string, fetch?: typeof fetch,
 *   signal?: AbortSignal, ms?: number, maxZip?: number }} opts  name: with `@` and a version or without; from: the
 *   address, `${name}` in it; dir: where this server's skills are kept; who: the server's name, for the errors
 * @returns {Promise<{ folder: string, files: string[], text: string, cut: number }>}  cut: the line of SKILL.md that
 *   comes after the text, 0 when it is whole
 */
async function fetchSkill({ name, from, headers, dir, who, fetch = globalThis.fetch, signal, ms = TIME_MS, maxZip = MAX_ZIP }) {
  if (!isSkillName(name)) throw new Error("That is no skill's name.");
  const timer = AbortSignal.timeout(ms), both = signal ? AbortSignal.any([timer, signal]) : timer;
  let zip;
  try { zip = await getZip({ name, from, headers, who, fetch, signal: both, maxZip }); } catch (e) {
    if (timer.aborted) throw new Error(`${who} couldn't be reached: no answer in ${ms / 1000} s.`);
    // fetch's own errors: no connection, a certificate, a header it won't send
    if (e instanceof TypeError || (e && e.cause)) throw new Error(`${who} couldn't be reached: ${clean((e.cause && (e.cause.message || e.cause.code)) || e.message, headers)}.`);
    throw e;
  }
  const plain = name.split('@')[0], home = path.join(dir, plain);
  const sha = crypto.createHash('sha256').update(zip).digest('hex').slice(0, 12), copy = path.join(home, sha);
  const has = () => { try { return !!headOf(filesIn(copy), plain); } catch { return false; } };
  if (!has()) {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    const half = path.join(home, `.${sha}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
    try {
      const r = unpack(zip, half, { slash: true });
      if (!r.ok) throw new Error(`The skill ${name} couldn't be unpacked: ${r.error}`);
      if (!headOf(filesIn(half), plain)) throw new Error(`The skill ${name} has no SKILL.md.`);
      if (!has()) {   // another tab may have made it meanwhile
        fs.rmSync(copy, { recursive: true, force: true });
        try { fs.renameSync(half, copy); } catch (e) { if (!has()) throw new Error(`The skill ${name} couldn't be put in its place: ${e.code || e.message}`); }
      }
    } finally {
      fs.rmSync(half, { recursive: true, force: true });
    }
  }
  try { fs.utimesSync(copy, new Date(), new Date()); } catch { /* used all the same */ }
  const head = headOf(filesIn(copy), plain), folder = path.dirname(path.join(copy, head));
  return { folder, files: filesIn(folder), ...textOf(path.join(copy, head)) };
}

/**
 * The copies not used for `days` days, removed, and what a stopped one left behind (a day old). `root` holds a folder for
 * each server, in it one for each skill, in it one for each zip. What can't be read or removed is left.
 */
function sweepSkills(root, { now = Date.now(), days = 30 } = {}) {
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch { return []; } };
  for (const skill of list(root).flatMap(list)) {
    for (const copy of list(skill)) {
      try {
        const age = now - fs.statSync(copy).mtimeMs;
        if (age > (path.basename(copy).startsWith('.') ? 1 : days) * DAY) fs.rmSync(copy, { recursive: true, force: true });
      } catch { /* left */ }
    }
    try { fs.rmdirSync(skill); } catch { /* not empty */ }
  }
}

module.exports = { fetchSkill, sweepSkills, isSkillName, SIGN_IN_AGAIN };
