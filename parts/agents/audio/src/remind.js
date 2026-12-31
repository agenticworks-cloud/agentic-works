'use strict';
// The companion's desk: shows a meeting reminder on this computer, once across every window that runs this
// extension, and keeps the answer where each window's Teams part can read it. No VS Code API here: the window's
// state and its dialog come in as functions.
//   claims/<sha1('notify:'+key)>         holds the key; the window that made it shows the notification
//   claims/<sha1('dialog:'+key)>         holds the key; the window that made it shows the dialog
//   answers/<sha1(key)>.json             { key, answer, at }: the first answer to that reminder
//   answers/<sha1('meeting:'+m)>.json    { key: 'meeting:'+m, answer, at }: a Join or Dismiss for the meeting m (`id@start`),
//                                        given to any of its reminders, at once or later: it answers all of them
// The desk prunes both folders itself (prune): the Teams part's prune doesn't reach them.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
const ANSWERS = ['join', 'snooze', 'dismiss'];
const FINAL = ['join', 'dismiss'];
const LABELS = { join: 'Join', snooze: 'Snooze 5m', dismiss: 'Dismiss' };
const KEEP_MS = 2 * 86400000;   // claims and answers older than this are dropped

/** The meeting (`id@start`) of a reminder's key (`id@start:soon`, `id@start:now:k`); another key is its own. */
const meetingOf = (key) => String(key).replace(/:(soon|now:\d+)$/, '');

function createDesk({ dir, notifier, focused = () => false, modal, now = Date.now, log = () => {} }) {
  let writes = 0;
  const answersDir = path.join(dir, 'answers');
  const claimsDir = path.join(dir, 'claims');

  function ensure(d) {
    fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    try {
      const mode = fs.statSync(d).mode & 0o777;
      if (mode & 0o077) fs.chmodSync(d, mode & 0o700);
    } catch (e) { /* not ours to change */ }
  }
  const answerFile = (key) => path.join(answersDir, sha1(key) + '.json');

  function readAnswer(key) {
    try {
      const a = JSON.parse(fs.readFileSync(answerFile(key), 'utf8'));
      return a && a.key === key && ANSWERS.includes(a.answer) ? a.answer : null;
    } catch (e) { return null; }
  }
  /** Temp file renamed over the target, as the Teams part's store does. The first answer stays. */
  function writeAnswer(key, answer) {
    if (readAnswer(key)) return;
    ensure(answersDir);
    const file = answerFile(key);
    const tmp = `${file}.${process.pid}.${++writes}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify({ key, answer, at: now() }), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) { fs.rmSync(tmp, { force: true }); log(`could not write the answer: ${(e && e.message) || e}`); }
  }
  const meetingAnswer = (m) => { const a = readAnswer('meeting:' + m); return FINAL.includes(a) ? a : null; };
  /** A reminder's answer as every window reads it: the meeting's Join or Dismiss first, else the reminder's own. */
  const known = (key) => meetingAnswer(meetingOf(key)) || readAnswer(key);

  /** True for the one window that creates the file. */
  function claim(prefix, key) {
    const name = prefix + ':' + key;
    try {
      ensure(claimsDir);
      fs.writeFileSync(path.join(claimsDir, sha1(name)), String(key), { flag: 'wx', mode: 0o600 });
      return true;
    } catch (e) {
      if (e && e.code === 'EEXIST') return false;
      log(`could not claim ${name}: ${(e && e.message) || e}`);
      return false;
    }
  }

  /** The answers held to `keys`. `here`: Agentic Works knows that he is in this window, where VS Code's word can be no. */
  function answers(keys, here) {
    if (here) focus(true);
    const out = {};
    for (const k of Array.isArray(keys) ? keys : []) { const a = known(k); if (a) out[k] = a; }
    return out;
  }

  // The reminders this desk is showing, by key: { r, mk, buttons, first, resolve, surfaces: Set<{ kind, abort?, aborted }>, followers }.
  // A reminder's remind() resolves with its first answer; a surface still up after it (the dialog, which VS Code can't
  // close) may still give a Join or Dismiss, which counts for the meeting while it is on.
  const live = new Map();
  let dialogOpen = false;   // this desk's dialog is up: one at a time (Ruling 6)

  /** The meeting answered Join or Dismiss: written for every window; this desk's notifications for it come down. */
  function final(mk, answer) {
    writeAnswer('meeting:' + mk, answer);
    for (const d of live.values()) if (d.mk === mk) closeNotifications(d);
  }
  function closeNotifications(d) {
    for (const s of d.surfaces) if (s.kind === 'notify' && !s.aborted) { s.aborted = true; s.abort(); }
  }
  const dialogUp = (d) => [...d.surfaces].some((s) => s.kind === 'dialog');

  function surface(d, s, shown) {
    d.surfaces.add(s);
    shown.then((a) => a, () => null).then((a) => {
      d.surfaces.delete(s);
      got(d, s, s.aborted ? null : a);
      if (s.kind === 'dialog') { dialogOpen = false; focus(); }   // closed: the next one waiting, if any
    });
  }
  function got(d, s, a) {
    if (!d.first) {
      if (a) {
        d.first = a;
        writeAnswer(d.r.key, a);
        if (FINAL.includes(a)) final(d.mk, a);
        if (s.kind === 'dialog') closeNotifications(d);   // answered: the notification comes down
        // a Snooze from the notification with the dialog still up: its Join or Dismiss may follow (remind with follow)
        d.resolve(a === 'snooze' && dialogUp(d) ? { answer: a, open: true } : { answer: a });
      } else if (!d.surfaces.size) d.resolve({ answer: null });
    } else if (FINAL.includes(a) && !meetingAnswer(d.mk)) {
      final(d.mk, a);
      for (const f of d.followers.splice(0)) f({ answer: a });
    }
    if (!d.surfaces.size) {
      if (live.get(d.r.key) === d) live.delete(d.r.key);
      for (const f of d.followers.splice(0)) f({ answer: null });
    }
  }

  function notify(d) {
    const ctl = new AbortController();
    const s = { kind: 'notify', aborted: false, abort: () => ctl.abort() };
    surface(d, s, Promise.resolve().then(() => notifier.show({ title: d.r.title || 'Agentic Works', body: d.r.text || '', buttons: d.buttons, signal: ctl.signal }))
      .then((id) => (id && d.buttons.some((b) => b.id === id) ? id : null)));
  }
  /** The dialog for `d`, when he is in this window, it has none up, and it is the first window to claim it. */
  function dialog(d, here) {
    if (dialogOpen || !(here || focused()) || !claim('dialog', d.r.key)) return false;
    dialogOpen = true;
    const shown = Promise.resolve().then(() => modal(d.r.text || d.r.title || '', d.buttons.map((b) => b.label)));
    surface(d, { kind: 'dialog', aborted: false }, shown.then((label) => {
      if (label === undefined || label === null) return 'snooze';   // Escape
      const b = d.buttons.find((x) => x.label === label);
      return b ? b.id : 'snooze';
    }, () => 'snooze'));
    return true;
  }

  /**
   * The window came forward: a start reminder still unanswered here (its notification still out: notify-send --wait
   * runs until it is answered or closed, so the Teams part doesn't send it again) gets its dialog, one at a time.
   */
  function focus(here) {
    for (const d of live.values()) {
      if (d.r.kind !== 'now' || d.first || dialogUp(d) || known(d.r.key)) continue;
      if (dialog(d, here)) return;
    }
  }

  /** The answer a still-open surface gives later for `mk`'s meeting: Join or Dismiss, else null when it closes. */
  function follow(mk) {
    const d = [...live.values()].find((x) => x.mk === mk && x.first && dialogUp(x));
    if (!d) return Promise.resolve({ answer: null });
    return new Promise((res) => d.followers.push(res));
  }

  /**
   * @param r  { key, id, kind: 'soon'|'now', title, text, joinable, here?, follow? }: here as for answers
   * @returns  { answer, known?, open? }: known, answered before (maybe in another window): the caller only records it;
   *           open, the dialog is still up: remind({ ...r, follow: true }) waits for its Join or Dismiss
   */
  function remind(r) {
    const mk = meetingOf(r.key);
    if (r.follow) return follow(mk);
    const was = known(r.key);
    if (was) return Promise.resolve({ answer: was, known: true });
    if (live.has(r.key)) return Promise.resolve({ answer: null });   // shown here already, its answer still awaited
    const buttons = ['join', 'snooze', 'dismiss'].filter((id) => id !== 'join' || r.joinable !== false).map((id) => ({ id, label: LABELS[id] }));
    const d = { r, mk, buttons, first: null, surfaces: new Set(), followers: [] };
    const result = new Promise((res) => { d.resolve = res; });
    live.set(r.key, d);
    if (notifier && notifier.available && claim('notify', r.key)) notify(d);
    // one dialog at a time in this window: a snooze coming due while one is still open (answered from the notification,
    // say) opens no second; the Teams part sends it again later, when this one is closed
    if (r.kind === 'now') dialog(d, r.here);
    if (!d.surfaces.size) { live.delete(r.key); return Promise.resolve({ answer: null }); }
    return result;
  }

  /** Drops claims and answers older than `keep` ms (two days), by their files' times. */
  function prune(keep = KEEP_MS) {
    const t = now();
    for (const sub of [claimsDir, answersDir]) {
      let names = [];
      try { names = fs.readdirSync(sub); } catch (e) { continue; }
      for (const n of names) {
        const f = path.join(sub, n);
        try { if (t - fs.statSync(f).mtimeMs > keep) fs.rmSync(f, { force: true }); } catch (e) { /* gone already */ }
      }
    }
  }

  return { remind, answers, focus, prune };
}

module.exports = { createDesk, meetingOf, KEEP_MS };
