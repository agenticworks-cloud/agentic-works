'use strict';
// A Claude sign-in that ends with a code, run without a terminal (note 230, "A sign-in in a browser window"): `claude
// auth login` writes the address of a page that gives a code at its end, instead of coming back to this machine, and
// reads that code from its input. It is run with no shell, in a process group of its own, so stopping it takes along
// what it started: Linux and macOS, as meterHost's takesCode. The code is used once: it goes to the program's input
// alone, and nothing here logs it, puts it on a command line or gives it back. No VS Code here: the window's half is in
// meterHost.
const childProcess = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const { isSignInPage } = require('./signInBrowser');
const { callbackOf } = require('./signInProgram');

const TEXT_MAX = 64 * 1024;     // what it writes on a stream, kept at most: the newest
const SAID_MAX = 600;           // what it said that is passed on, at most
const PAGE_WAIT_MS = 15000;     // how long it has to write the page's address
const ANSWER_WAIT_MS = 1500;    // still running this long after it said something about a code: it waits for another
const KILL_GRACE_MS = 2000;     // from SIGTERM to SIGKILL
const DRAIN_MS = 200;           // after the program exits, how long its output may still arrive

// a terminal's colours and other sequences, whole
const SEQUENCE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|[@-Z\\-_])/g;

/**
 * `text` as the whole code a sign-in's page gives, the space around it trimmed: two parts with one # between them.
 * Else '', as for a part of one, or a page's address.
 */
function wholeCode(text) {
  const t = typeof text === 'string' ? text.trim() : '';
  return /^[^\s#]+#[^\s#]+$/.test(t) && !t.includes('://') ? t : '';
}

/**
 * The first address in `text`, its end there too, of a sign-in page that ends with a code: where Anthropic's sign-ins
 * begin (no other page of its sites), and not one that comes back to this machine. '' for none.
 */
function codePage(text) {
  for (const [url] of text.matchAll(/https:\/\/[^\s\x00-\x1f\x7f]+(?=[\s\x00-\x1f\x7f])/g)) {
    if (isSignInPage(url) && new URL(url).pathname.endsWith('/oauth/authorize') && !callbackOf(url)) return url;
  }
  return '';
}

/** The lines of `text` with words in them, as one, without colours; '. ' between two sentences whose line end is all that parts them. */
function plain(text) {
  const lines = text.replace(SEQUENCE, '').split('\n').map((s) => s.replace(/[\x00-\x1f\x7f]/g, '').trim()).filter(Boolean);
  return lines.join('\n').replace(/(?<=[\p{L}\p{N}])\n(?=\p{Lu})/gu, '. ').replace(/\n/g, ' ');
}

/**
 * Start argv (the program, absolute, then its arguments), as given. Nothing it returns rejects.
 * `page` resolves the address of the page to open, once the program has written it whole; '' when it ends first, can't
 * be started, or `pageWaitMs` pass.
 * `give(code)` sends it a whole code (wholeCode) and resolves { over, said }: over true once it has ended, false when it
 * said something and still waits for a code (answerWaitMs later). While it says nothing, as when the exchange takes a
 * while, neither.
 * `done` resolves { code, signal, error, stopped, said } when it ends (error: the spawn error's code; stopped: by stop).
 * said: what it wrote since the last code, as one line of SAID_MAX at most, for the user, when it ended badly or still
 * waits: why a login was refused may take it several lines. '' for nothing, or with part of a code in it.
 * @param {string[]} argv
 * @param {{ env?: object, spawn?: Function, pageWaitMs?: number, answerWaitMs?: number, killGraceMs?: number }} [o]
 * @returns {{ page: Promise<string>,
 *   done: Promise<{ code: number|null, signal: string|null, error: string, stopped: boolean, said: string }>,
 *   give: (code: string) => Promise<{ over: boolean, said: string }>, stop: () => void }}
 */
function startCodeSignIn(argv, { env, spawn = childProcess.spawn, pageWaitMs = PAGE_WAIT_MS, answerWaitMs = ANSWER_WAIT_MS, killGraceMs = KILL_GRACE_MS } = {}) {
  let child = null, stopped = false, over = false, resolveDone, resolvePage, heard = () => {};
  const text = { stdout: '', stderr: '' };   // what it wrote on each since the last code
  const parts = [];                          // the two parts of each code it was given
  // the first answer of each stands, `give`'s too: a later one, as when a wait below runs out after it, changes nothing
  const done = new Promise((r) => { resolveDone = r; });
  const page = new Promise((r) => { resolvePage = r; });
  const later = (f, ms) => { setTimeout(f, ms).unref(); };
  // before a code, its output is the page's words and its question: nothing to pass on
  const words = () => plain(text.stderr) || (parts.length ? plain(text.stdout) : '');
  const said = () => {
    const w = words();
    if (parts.some((p) => w.includes(p))) return '';   // looked for in all of it: cut, it may hold half of one
    return w.length > SAID_MAX ? w.slice(0, SAID_MAX - 1) + '…' : w;
  };
  // its whole process group (it runs detached, a group of its own)
  const group = (sig) => { try { process.kill(-child.pid, sig); } catch (_) { /* gone, or never started */ } };
  const stop = () => {
    if (over || stopped) return;
    stopped = true;
    group('SIGTERM');
    later(() => group('SIGKILL'), killGraceMs);
  };
  const finish = (r) => {
    over = true;
    // its pipes let go: something it left running may hold them open
    if (child && child.stdout) for (const s of [child.stdin, child.stdout, child.stderr]) s.destroy();
    resolvePage('');
    resolveDone({ code: null, signal: null, error: '', ...r, stopped, said: r.code ? said() : '' });
  };
  const failed = (e) => finish({ error: e.code || 'failed' });
  const give = (code) => new Promise((resolve) => {
    parts.push(...code.split('#'));
    text.stdout = ''; text.stderr = '';
    heard = () => { if (words()) later(() => resolve({ over: false, said: said() }), answerWaitMs); };
    done.then((r) => resolve({ over: true, said: r.said }));
    try { child.stdin.write(code + '\n'); } catch (_) { /* never started: done says so */ }
  });
  const run = { page, done, give, stop };
  try {
    child = spawn(argv[0], argv.slice(1), { shell: false, detached: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  } catch (e) {
    failed(e);
    return run;
  }
  child.on('error', failed);
  if (!child.stdout) return run;   // no pipes to be had (EMFILE): 'error' follows
  child.on('exit', (code, signal) => later(() => finish({ code, signal }), DRAIN_MS));
  child.on('close', (code, signal) => finish({ code, signal }));
  child.stdin.on('error', () => { /* it ended before it read this: done says so */ });
  for (const name of ['stdout', 'stderr']) {
    const decoder = new StringDecoder('utf8');
    child[name].on('data', (b) => {
      text[name] = (text[name] + decoder.write(b)).slice(-TEXT_MAX);
      const url = codePage(text[name]);
      if (url) resolvePage(url);
      heard();
    });
  }
  later(() => resolvePage(''), pageWaitMs);
  return run;
}

module.exports = { wholeCode, startCodeSignIn };
