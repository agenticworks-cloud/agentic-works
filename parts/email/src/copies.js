'use strict';
// Each open email thread as a plain-text file under ~/.cache/agentic-works/email, so an agent can read it, and
// current.email as a copy of the one most recently in front (note 117, "What agents read"). The Teams part's mirror,
// adapted: folders mode 700, files mode 600, each written to a temp file and renamed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { copyTime } = require('./time');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { hideCopy, hideText, holderFor } = require('./secretHide');

const HISTORY_CAP = 300;
const SHORT_ID_LEN = 6;
const NAME_MAX = 80;
const CURRENT = 'current.email';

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

/** The thread as text: `{ conversationId, subject, messages }`, messages oldest first. */
function formatThread(thread, hide = (t) => t) {
  const messages = (thread.messages || []).slice(-HISTORY_CAP);
  const people = [];
  for (const m of thread.messages || []) {
    for (const p of [personOf(m.from), ...listOf(m.toRecipients), ...listOf(m.ccRecipients)]) if (p && !people.includes(p)) people.push(p);
  }
  const head = [`# Email thread: ${oneLine(hide(String(thread.subject == null ? '' : thread.subject)))}`, `# conversation id: ${oneLine(thread.conversationId)}`, `# people: ${people.join(', ')}`];
  return head.join('\n') + '\n' + (messages.length ? '\n' + messages.map((m) => block(m, hide)).join('\n\n') + '\n' : '');
}

/** @param enabled() whether files are written at all (setting email.agentFiles)
 *  @param now() the time for current.email's time line (when its thread was brought to the front)
 *  @param holder secretHide's holderFor(): what is hidden, and what the copies hold (none: the short placeholder)
 *  @param open copiesOpen's list of the copies this window shows (none: this window is the only one)
 *  @param log told what the list could not do */
function createCopies({ dir, enabled = () => true, now = Date.now, holder = holderFor(undefined), open = null, log = () => {} }) {
  const entries = new Map();   // conversation id -> { path, key }
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  // whether no other window shows the file any more; a list that can't be read or written counts as another window's
  const lastToClose = (file) => (open ? trace(() => open.closed(file)) === true : true);
  let current = null;
  const currentFile = path.join(dir, CURRENT);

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
    if (!e) { e = { path: desired, key: 'email:' + thread.conversationId }; entries.set(thread.conversationId, e); }
    const { text, held } = hideCopy((hide) => formatThread(thread, hide), hiding);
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

  return {
    write,
    /** The thread's file becomes current.email, with the time line of now: it was just brought to the front. */
    setCurrent(file) {
      if (!file || !enabled()) return;
      current = file;
      atomic(currentFile, withTime(fs.readFileSync(file, 'utf8'), timeLine(now())));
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
    /** Deletes every copy, this window's and those of earlier sessions or other windows, and current.email. */
    clearAll() {
      for (const e of entries.values()) drop(e.path);
      let names = []; try { names = fs.readdirSync(path.join(dir, 'threads')); } catch (_) { /* none */ }
      for (const n of names) if (n.endsWith('.email')) drop(path.join(dir, 'threads', n));
      drop(currentFile);
      entries.clear(); current = null;
      holder.releaseAll();
      if (open) trace(() => open.dispose());
    },
  };
}

module.exports = { createCopies, shortId, safe, formatThread, HISTORY_CAP };
