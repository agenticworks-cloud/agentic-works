'use strict';
// Each open email thread as a plain-text file under ~/.cache/agentic-works/copies/email, so an agent can read it; and
// at the top of ~/.cache/agentic-works, current.email as a copy of the one most recently in front (note 117, "What
// agents read"), and needs-you.email, the list of what needs him, with each thread's TL;DR (note 129). The Teams
// part's mirror, adapted: folders mode 700, files mode 600, each written to a temp file and renamed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { copyTime } = require('./time');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { hideCopy, hideText, holderFor } = require('./secretHide');
const { headerLines } = require('./ahead');

const HISTORY_CAP = 300;
const SHORT_ID_LEN = 6;
const NAME_MAX = 80;
const CURRENT = 'current.email';
const LIST = 'needs-you.email';

/** A few hex characters of a hash of the whole id: a conversation id is long and its start is the same for many. */
function shortId(id) {
  return crypto.createHash('sha1').update(String(id || '')).digest('hex').slice(0, SHORT_ID_LEN);
}
/** A subject as a file name, at most 80 characters, counted by code point: an emoji at the cut is kept whole, never
 *  halved into a lone surrogate, which the disk would show as a replacement character. */
function safe(name) {
  const s = String(name || '').replace(/\p{Cf}/gu, '').replace(/[/\\\u0000-\u001f\u007f]/g, '_').replace(/^\.+/, '_');
  return Array.from(s).slice(0, NAME_MAX).join('');
}
/** The copy's file name; `hide` (default none) is passed the subject, so a secret in it stays out of the name. */
const fileName = (thread, hide = (t) => t) => path.join('threads', `${safe(hide(String(thread.subject || '')))} ${shortId(thread.conversationId)}.email`);

const oneLine = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ');
const nameOf = (r) => (r && r.emailAddress && (r.emailAddress.name || r.emailAddress.address)) || '';
const personOf = (r) => {
  const a = r && r.emailAddress;
  if (!a) return '';
  if (a.name && a.address) return `${oneLine(a.name)} <${oneLine(a.address)}>`;
  return oneLine(a.name || a.address || '');
};
const listOf = (list) => (Array.isArray(list) ? list : []).map(personOf).filter(Boolean);

function block(m, hide = (t) => t) {
  const from = oneLine(nameOf(m.from) || 'Unknown'); const when = copyTime(m.receivedDateTime || m.sentDateTime);
  const lines = [`## ${from}, ${when}${m.folder === 'deleted' || m.folder === 'junk' ? ` (${m.folder})` : ''}`, `id: ${oneLine(m.id)}`];
  const to = listOf(m.toRecipients); const cc = listOf(m.ccRecipients);
  if (to.length) lines.push(`To: ${to.join(', ')}`);
  if (cc.length) lines.push(`CC: ${cc.join(', ')}`);
  const text = hide(String((m.uniqueBody && m.uniqueBody.content) || '').replace(/\r\n?/g, '\n'), { from, time: when }).trim();
  // the text is indented under its header, so a message can't pass for a header or for another sender's message
  if (text) lines.push('', ...text.split('\n').map((l) => (l ? '  ' + l : l)));
  return lines.join('\n');
}

/**
 * The header lines of the thread's TL;DR (note 129), after the three that name it: its lines are hidden already, and
 * each is kept to one line, as the names above are. None without one, or with lines that are no list (a record another
 * build wrote).
 */
function tldrHead(tldr) {
  if (!tldr || !Array.isArray(tldr.lines)) return [];
  return headerLines(Object.assign({}, tldr, { lines: tldr.lines.map(oneLine) }), '# ');
}

/** The thread as text: `{ conversationId, subject, messages }`, messages oldest first; `tldr` its TL;DR (note 129). */
function formatThread(thread, hide = (t) => t, tldr = null) {
  const messages = (thread.messages || []).slice(-HISTORY_CAP);
  const people = [];
  for (const m of thread.messages || []) {
    for (const p of [personOf(m.from), ...listOf(m.toRecipients), ...listOf(m.ccRecipients)]) if (p && !people.includes(p)) people.push(p);
  }
  const head = [`# Email thread: ${oneLine(hide(String(thread.subject == null ? '' : thread.subject)))}`, `# conversation id: ${oneLine(thread.conversationId)}`, `# people: ${people.join(', ')}`,
    ...tldrHead(tldr)];
  return head.join('\n') + '\n' + (messages.length ? '\n' + messages.map((m) => block(m, hide)).join('\n\n') + '\n' : '');
}

/** @param dir the copies' folder (~/.cache/agentic-works/copies/email)
 *  @param currentFile where current.email goes (~/.cache/agentic-works/current.email; none: in `dir`)
 *  @param listFile where needs-you.email goes (~/.cache/agentic-works/needs-you.email; none: beside currentFile)
 *  @param enabled() whether files are written at all (setting email.agentFiles)
 *  @param now() the time for current.email's time line (when its thread was brought to the front)
 *  @param holder secretHide's holderFor(): what is hidden, and what the copies hold (none: the short placeholder)
 *  @param open copiesOpen's list of the copies this window shows (none: this window is the only one)
 *  @param log told what the list could not do, and a needs-you.email that could not be written
 *  @param tldrOf(conversationId) the thread's TL;DR (note 129), or null: a copy's header carries it */
function createCopies({ dir, currentFile = path.join(dir, CURRENT), listFile = path.join(path.dirname(currentFile), LIST), enabled = () => true, now = Date.now, holder = holderFor(undefined), open = null, log = () => {}, tldrOf = () => null }) {
  // conversation id -> { path, key, tldrAt: the `at` of the TL;DR the copy was last written with, or null }
  const entries = new Map();
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  // whether no other window shows the file any more; a list that can't be read or written counts as another window's
  const lastToClose = (file) => (open ? trace(() => open.closed(file)) === true : true);
  let current = null;
  let listed = null;   // the text of needs-you.email as this window last wrote it
  let listFailing = false;   // its last write failed, and was logged: the next failures aren't, till one works

  function ensureDir(d) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }
  function atomic(file, text) {
    ensureDir(dir); ensureDir(path.dirname(file));
    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  }
  const drop = (file) => { try { fs.unlinkSync(file); } catch (_) { /* already gone */ } };

  /** Writes the thread's file and returns its path; null while copies are off. */
  function write(thread) {
    if (!enabled()) return null;
    const hiding = holder.hiding();
    const desired = path.join(dir, fileName(thread, (t) => hideText(t, { exceptions: hiding.exceptions })));
    let e = entries.get(thread.conversationId);
    if (e && e.path !== desired) {   // the subject changed: the file takes its new name, and the old one goes when no other window shows it
      if (lastToClose(e.path)) drop(e.path);
      if (current === e.path) current = desired;
      e = null;
    }
    const fresh = !e;
    if (!e) { e = { path: desired, key: 'email:' + thread.conversationId, tldrAt: null }; entries.set(thread.conversationId, e); }
    // the TL;DR as it is now (note 129); one that can't be had is none, and the copy is written all the same. Its `at`
    // is kept before the write: a copy that can't be written is tried again at its tab's next read, not at each refresh
    const tldr = trace(() => tldrOf(thread.conversationId)) || null;
    e.tldrAt = tldr ? tldr.at : null;
    const { text, held } = hideCopy((hide) => formatThread(thread, hide, tldr), hiding);
    atomic(desired, text);
    holder.hold(e.key, hideText(oneLine(thread.subject), hiding), held);
    if (fresh && open) trace(() => open.opened(desired));
    if (current === desired) {
      // current.email is rewritten only while it still shows this thread (another window may have taken it since), and
      // keeps the time line it has: the thread was brought to the front then, not now
      let had = null; try { had = fs.readFileSync(currentFile, 'utf8'); } catch (_) { /* none */ }
      if (had === null || had.split('\n', 3).includes(`# conversation id: ${oneLine(thread.conversationId)}`)) {
        atomic(currentFile, withTime(fs.readFileSync(desired, 'utf8'), timeLineOf(had || '')));
      }
    }
    return desired;
  }

  /** Deletes needs-you.email, and forgets its text, so the next list is written whatever it says, and a write of it
   *  that fails is logged again. Never throws. */
  function dropList() {
    listed = null;
    listFailing = false;
    drop(listFile);
  }

  return {
    write, dropList,
    /** The thread's file becomes current.email, with the time line of now: it was just brought to the front. */
    setCurrent(file) {
      if (!file || !enabled()) return;
      current = file;
      atomic(currentFile, withTime(fs.readFileSync(file, 'utf8'), timeLine(now())));
    },
    /** Whether an open copy's TL;DR is no longer the one it was last written with (another `at`), or came, or went. It
     *  goes over the copies Threads.recopy() writes again, so once they are, it says no till a TL;DR changes again;
     *  while copies are off, none is written, and it says no. `lookup(conversationId)`: the TL;DRs as one refresh has
     *  them, so the folder isn't read again for each copy; tldrOf without one. */
    tldrChanged(lookup = tldrOf) {
      if (!enabled()) return false;
      for (const [conversationId, e] of entries) {
        const tldr = trace(() => lookup(conversationId)) || null;
        if ((tldr ? tldr.at : null) !== e.tldrAt) return true;
      }
      return false;
    },
    /** Writes needs-you.email, the list of what needs him (note 129), unless its text is the one last written and the
     *  file is still there: one removed from outside (another window's Sign Out or switch, or by hand) comes back. A
     *  write that fails is tried again at the next call, and logged once: again only after one has worked, or the list
     *  was dropped. Never throws. */
    writeList(text) {
      if (!enabled() || (text === listed && fs.existsSync(listFile))) return;
      try { atomic(listFile, text); } catch (e) {
        if (!listFailing) log(`Writing needs-you.email failed: ${(e && e.name) || 'Error'}: ${(e && e.message) || e}`);
        listFailing = true;
        return;
      }
      listed = text;
      listFailing = false;
    },
    /** This tab is closed: its values are released, and the copy goes unless another window's tab shows it. */
    closed(conversationId) {
      const e = entries.get(conversationId);
      if (!e) return;
      entries.delete(conversationId);
      holder.release(e.key);
      if (lastToClose(e.path)) drop(e.path);
    },
    pathFor(conversationId) { const e = enabled() && entries.get(conversationId); return e ? e.path : null; },
    /** Deletes every copy, this window's and those of earlier sessions or other windows, current.email and
     *  needs-you.email. */
    clearAll() {
      for (const e of entries.values()) drop(e.path);
      let names = []; try { names = fs.readdirSync(path.join(dir, 'threads')); } catch (_) { /* none */ }
      for (const n of names) if (n.endsWith('.email')) drop(path.join(dir, 'threads', n));
      drop(currentFile);
      dropList();
      entries.clear(); current = null;
      holder.releaseAll();
      if (open) trace(() => open.dispose());
    },
  };
}

module.exports = { createCopies, shortId, safe, formatThread, oneLine, HISTORY_CAP };
