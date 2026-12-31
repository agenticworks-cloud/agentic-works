#!/usr/bin/env node
'use strict';
// What VirusTotal says of a file: which of its scanners flag it, its own verdict and its sandboxes', and what its AI
// readers say of it (note 921).
//   node scripts/virustotal.js <file>          asks by the file's SHA-256, or by a SHA-256 alone: the file stays here
//   node scripts/virustotal.js --send <file>   sends the file first when it has no finished scan, and waits for one
// Send only what is public already: a file's page there is open to anybody, VirusTotal shares the file with its
// customers, and nothing sent can be counted on to go away again. make release-publish sends a release's .vsix once its
// files are public and before the release goes out; make release-site asks about the one it links the site to.
// Exit 0: scanned, and nothing flags it; 1: something does; 2: no answer, and why.
// It needs the key of a free VirusTotal account, in ~/.vt.toml, where VirusTotal's own command line keeps it (note 921
// says how to put it there). The key is never printed.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const API = 'https://www.virustotal.com/api/v3';
const PAGE = 'https://www.virustotal.com/gui/file/';
const USAGE = 'usage: node scripts/virustotal.js [--send] <file>, or a SHA-256 alone';

const EVERY_MS = 30 * 1000;           // between two requests: a free key may ask 4 times a minute
const TRIES = 4;                      // for one request
const ASK_MS = 20 * 1000;             // for one try
const UPLOAD_MS = 2 * 60 * 1000;      // for one try that sends the file
// For a whole run, its requests and its waits. It is a part of one command, and an agent's may take 10 minutes at most
// for release-publish, which sends, and 2 for release-site, which asks.
const SEND_RUN_MS = 6 * 60 * 1000;
const ASK_RUN_MS = 90 * 1000;

// What a scanner may say of a file (VirusTotal's `category`): that it found nothing, or nothing at all. Any other word
// flags the file, one VirusTotal adds later too. A sandbox has the first two, and words that flag the file.
const FOUND_NOTHING = ['undetected', 'harmless'];
const NO_ANSWER = ['timeout', 'confirmed-timeout', 'failure', 'type-unsupported'];
// The same of VirusTotal's own verdict on the file: it found nothing, or has no verdict.
const OWN_FINE = ['VERDICT_UNDETECTED', 'VERDICT_UNKNOWN'];
// With fewer answers than this it isn't a finished scan. 1.1.62's .vsix had 53.
const LEAST = 20;

/** Why there is no answer: exit 2. */
class NoAnswer extends Error {}

/** Prints one line, which may hold VirusTotal's words: any character that moves the cursor or hides text is a blank. */
const tell = (o, line) => o.print(line.replace(/\p{C}/gu, ' '));

/** The key in VirusTotal's own key file; a NoAnswer when there is none. */
function keyIn(home) {
  let text = '';
  try { text = fs.readFileSync(path.join(home, '.vt.toml'), 'utf8'); } catch { /* no such file: no key */ }
  const key = (text.match(/^\s*apikey\s*=\s*["']([\w-]+)["']/m) || [])[1];
  if (!key) throw new NoAnswer("there's no key in ~/.vt.toml; note 921 says how to get one");
  return key;
}

/** Waits before the next request; when the run has no time left for both, a NoAnswer that says `why`. */
async function wait(o, why) {
  if (o.now() + EVERY_MS + ASK_MS > o.end) throw new NoAnswer(why);
  await o.sleep(EVERY_MS);
}

/** The `data` of what VirusTotal's API answers at `at`; null when it doesn't know what is asked for. What may pass
 *  (too many requests, trouble of its own, a broken connection) is asked again; a refusal is a NoAnswer. */
async function ask(o, at, sent) {
  for (let tries = 1; ; tries++) {
    let why;
    try {
      const res = await fetch(o.api + at, {
        ...sent,
        headers: { 'x-apikey': o.key },
        redirect: 'error',   // the key would go along to another host
        signal: o.timeout(Math.min(sent ? UPLOAD_MS : ASK_MS, Math.floor(o.end - o.now()))),
      });
      const text = await res.text();
      let said = {};
      try { said = JSON.parse(text); } catch { /* not its own words: a page from something in between */ }
      if (said.data) return said.data;
      if (res.status === 404) return null;
      why = (said.error && said.error.message) || `HTTP ${res.status}`;
      if (!res.ok && res.status !== 429 && res.status < 500) throw new NoAnswer(why);
    } catch (e) {
      if (e instanceof NoAnswer) throw e;
      why = `couldn't reach it (${(e.cause && (e.cause.code || e.cause.message)) || e.message})`;
    }
    if (tries === TRIES) throw new NoAnswer(why);
    await wait(o, why);
  }
}

/** A scan's results as { count, flags }: how many scanners gave an answer, and a line for each that flags the file. */
function scanIn(results) {
  const answers = Object.entries(results || {}).filter(([, r]) => !NO_ANSWER.includes(r.category));
  const flags = answers.filter(([, r]) => !FOUND_NOTHING.includes(r.category));
  return { count: answers.length, flags: flags.map(([name, r]) => `${name}: ${r.result || r.category}`) };
}

/** What the AI readers said, one entry each: the reader's name, its text, and in `more` all else VirusTotal has of it.
 *  Its pages call this part a dictionary with a text, a source and an id, and show none: so a list, one reader alone
 *  and one by each reader's name are all read. */
function readersIn(part) {
  const alone = part && typeof part.source === 'string';
  return Object.entries(alone ? [part] : part || {})
    .map(([name, { source = name, analysis, id, ...more }]) => ({ source, analysis, more }))
    .filter(({ analysis, more }) => analysis || Object.keys(more).length);
}

/** Whether a reader's verdict is against the file. VirusTotal's pages don't say which field has it. In `verdict` it is
 *  any word but "benign", the one good word they name; in another field, "malicious" or "suspicious". */
function against({ more: { verdict, ...others } }) {
  return Boolean(verdict && !/^benign$/i.test(verdict))
    || Object.values(others).some((said) => /malicious|suspicious/i.test(JSON.stringify(said)));
}

/** Sends the file and waits for its scan: the scan's results. */
async function send(o, name, bytes) {
  const body = new FormData();
  body.append('file', new Blob([bytes]), name);
  const { id } = await ask(o, '/files', { method: 'POST', body });
  tell(o, `Sent ${name} to VirusTotal: its scanners take a few minutes.`);
  for (;;) {
    await wait(o, "its scanners aren't done yet; run this again in a few minutes");
    const scan = await ask(o, `/analyses/${id}`);
    if (scan && scan.attributes.status === 'completed') return scan.attributes.results;
  }
}

/** The answer, in lines; whether something flags the file. */
async function answer(o, what, { sending, isSha }) {
  o.key = keyIn(o.home);
  let bytes = null;
  if (!isSha) {
    try { bytes = fs.readFileSync(what); } catch (e) { throw new NoAnswer(`couldn't read ${what} (${e.code})`); }
  }
  const name = isSha ? 'that file' : path.basename(what);
  const sha = isSha ? what.toLowerCase() : crypto.createHash('sha256').update(bytes).digest('hex');
  const known = async () => ((await ask(o, `/files/${sha}`)) || { attributes: {} }).attributes;
  let file = await known();
  let scan = scanIn(file.last_analysis_results);
  if (scan.count < LEAST) {
    if (!sending) throw new NoAnswer(`it has no finished scan of ${name}`);
    scan = scanIn(await send(o, name, bytes));
    if (scan.count < LEAST) throw new NoAnswer(`its scan is done, but only ${scan.count} scanners gave an answer`);
    file = await known();   // again, for all else VirusTotal says of it
  }
  const { count, flags } = scan, own = file.threat_verdict, boxes = Object.entries(file.sandbox_verdicts || {});
  tell(o, `${flags.length || 'None'} of ${count} scanners flagged ${name}${flags.length ? ':' : '.'}`);
  for (const flag of flags) tell(o, `  ${flag}`);
  if (own) tell(o, `VirusTotal's own verdict on it: ${own}`);
  for (const [box, { category }] of boxes) tell(o, `Its sandbox "${box}" says: ${category}`);
  const readers = readersIn(file.crowdsourced_ai_results);
  if (!readers.length) tell(o, 'No AI reader has said anything of it yet: look at its page again later.');
  for (const { source, analysis, more } of readers) {
    const beside = Object.entries(more).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
    tell(o, `Its AI reader "${source}"${beside.length ? ` (${beside.join(', ')})` : ''} says:`);
    for (const line of analysis ? analysis.split('\n') : []) tell(o, `  ${line}`);
  }
  tell(o, PAGE + sha);
  return flags.length > 0 || (own && !OWN_FINE.includes(own))
    || boxes.some(([, { category }]) => !FOUND_NOTHING.includes(category)) || readers.some(against);
}

/** `given` replaces what a run uses, for the tests: the API's address, the home folder, the clock, the sleep, what ends
 *  a try, and the printing. */
async function main(argv, given) {
  const o = { api: API, home: os.homedir(), now: () => performance.now(), print: (line) => console.log(line),
    sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }), timeout: (ms) => AbortSignal.timeout(ms),
    ...given };
  const sending = argv[0] === '--send';
  const [what, ...more] = argv.slice(sending ? 1 : 0);
  const isSha = /^[0-9a-f]{64}$/i.test(what);
  if (!what || what.startsWith('-') || more.length || (sending && isSha)) { tell(o, USAGE); return 2; }
  o.end = o.now() + (sending ? SEND_RUN_MS : ASK_RUN_MS);
  try {
    return await answer(o, what, { sending, isSha }) ? 1 : 0;
  } catch (e) {
    if (!(e instanceof NoAnswer)) throw e;
    tell(o, `No answer from VirusTotal: ${e.message}`);
    return 2;
  }
}

module.exports = { main };

if (require.main === module) {
  process.exitCode = 2;   // until there is an answer, however the run ends
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => console.error(e));
}
