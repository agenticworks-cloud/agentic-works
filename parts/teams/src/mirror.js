'use strict';
// Each open conversation as a plain-text file under ~/.chirp, so the agent beside chirp can read it, and current.teams as
// a copy of the one most recently in front (design 101, "How the agent knows the open conversation").
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { htmlToText } = require('./html');
const { quoteOf } = require('./quotes');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { hideCopy, hideText, holderFor } = require('./secretHide');

const HISTORY_CAP = 300;
const SHORT_ID_LEN = 6;
const NAME_MAX = 80;

/** A few hex characters of a hash of the whole id: meeting ids all start 'meeting_', and 1:1 ids often start with Sean's own id. */
function shortId(id) {
  return crypto.createHash('sha1').update(String(id || '')).digest('hex').slice(0, SHORT_ID_LEN);
}
function safe(name) {
  return String(name || '').replace(/\p{Cf}/gu, '').replace(/[/\\\u0000-\u001f\u007f]/g, '_').replace(/^\.+/, '_').slice(0, NAME_MAX);
}
/** The copy's file name; `hide` (default none) is passed the chat's name, so a secret in it stays out of the name. */
function fileName(conv, hide = (t) => t) {
  return conv.kind === 'channel'
    ? path.join('channels', `${safe(hide(`${conv.team} › ${conv.name}`))} ${shortId(conv.id)}.teams`)
    : path.join('chats', `${safe(hide(String(conv.name || '')))} ${shortId(conv.id)}.teams`);
}
/** The key a conversation is held under, as conversation.js keys its tabs. */
const keyOf = (conv) => (conv.kind === 'channel' ? `channel:${conv.teamId}/${conv.id}` : `chat:${conv.id}`);

const pad = (n) => String(n).padStart(2, '0');
function stamp(iso) { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
const oneLine = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ');
const sender = (m) => (m.from && m.from.user && m.from.user.displayName) || (m.from && m.from.application && m.from.application.displayName) || 'Unknown';
/** Real messages only: no system events. The tab decides which deleted ones it holds. */
const shown = (m) => m && (m.messageType || 'message') === 'message';

function block(m, indent, hide = (t) => t) {
  // the text is indented under its header line, so a message can't pass for a header or for another sender's message
  const where = { from: oneLine(sender(m)), time: stamp(m.createdDateTime) };
  const lines = [`[${where.time}] ${where.from} (id ${m.id}):`];
  if (m.deletedDateTime) return [...lines, '  [deleted]'].map((l) => indent + l).join('\n');
  if (m.subject) lines.push(`  Subject: ${oneLine(hide(String(m.subject), where))}`);
  const q = quoteOf(m);
  if (q) lines.push(`  > ${oneLine(q.from)} (id ${oneLine(q.id)}): ${oneLine(hide(String(q.text), where))}`);
  const text = hide(htmlToText(m.body && m.body.content), where);
  if (text) lines.push(...text.split('\n').map((l) => '  ' + l));
  return lines.map((l) => indent + l).join('\n');
}

function formatChat(conv, messages, hide = (t) => t) {
  const head = [`# Teams chat: ${oneLine(hide(String(conv.name || '')))}`, `# chat id: ${conv.id}`, `# members: ${(conv.members || []).map(oneLine).join(', ')}`,
    '# Written by chirp; mirrors the latest messages. Older messages, and replies:',
    '# use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the chat id above.'];
  const body = messages.filter(shown).slice(-HISTORY_CAP).map((m) => block(m, '', hide));
  return head.join('\n') + '\n' + (body.length ? '\n' + body.join('\n\n') + '\n' : '');
}
function formatChannel(conv, posts, hide = (t) => t) {
  const head = [`# Teams channel: ${oneLine(hide(`${conv.team} › ${conv.name}`))}`, `# team id: ${conv.teamId}`, `# channel id: ${conv.id}`,
    '# Written by chirp; mirrors the latest posts, each with its id and its replies indented beneath it.',
    '# Older posts, and replies: use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the ids above.'];
  const body = posts.filter(shown).slice(-HISTORY_CAP).map((p) => [block(p, '', hide), ...(p.replies || []).filter(shown).map((r) => block(r, '    ', hide))].join('\n'));
  return head.join('\n') + '\n' + (body.length ? '\n' + body.join('\n\n') + '\n' : '');
}

/** @param enabled() whether files are written at all (setting teams.agentFiles)
 *  @param now() the time for current.teams's time line (when its conversation was brought to the front)
 *  @param holder secretHide's holderFor(): what is hidden, and what the copies hold (none: the short placeholder)
 *  @param open copiesOpen's list of the copies this window shows (none: this window is the only one)
 *  @param log told what the list could not do */
function createMirror({ dir, enabled = () => true, now = Date.now, holder = holderFor(undefined), open = null, log = () => {} }) {
  const entries = new Map();   // conversation id -> { path, open, key }
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  // whether no other window shows the file any more; a list that can't be read or written counts as another window's
  const lastToClose = (file) => (open ? trace(() => open.closed(file)) === true : true);
  let current = null;

  function ensureDir(d) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }
  function atomic(file, text) {
    ensureDir(dir); ensureDir(path.dirname(file));
    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  }

  /** Writes the conversation's file and returns its path. A renamed conversation keeps its file until closed(). */
  function write(conv, items) {
    if (!enabled()) return null;
    const hiding = holder.hiding();
    const desired = path.join(dir, fileName(conv, (t) => hideText(t, { exceptions: hiding.exceptions })));
    let e = entries.get(conv.id);
    if (e && !e.open && e.path !== desired) {
      if (lastToClose(e.path)) { try { fs.unlinkSync(e.path); } catch (_) { /* gone */ } }
      if (current === e.path) current = desired;
      e = null;
    }
    const fresh = !e || !e.open;
    if (!e) { e = { path: desired, open: true, key: 'teams:' + keyOf(conv) }; entries.set(conv.id, e); }
    e.open = true;
    const header = conv.kind === 'channel' ? `${conv.team} › ${conv.name}` : String(conv.name || '');
    const { text, held } = hideCopy((hide) => (conv.kind === 'channel' ? formatChannel(conv, items, hide) : formatChat(conv, items, hide)), hiding);
    atomic(e.path, text);
    holder.hold(e.key, hideText(oneLine(header), hiding), held);
    if (fresh && open) trace(() => open.opened(e.path));
    if (current === e.path) {
      // current.teams is rewritten only while it still shows this conversation (another window may have taken it since),
      // and keeps the time line it has: the conversation was brought to the front then, not now
      let was = null; try { was = fs.readFileSync(path.join(dir, 'current.teams'), 'utf8'); } catch (_) { /* none */ }
      if (was === null || shows(was, conv)) atomic(path.join(dir, 'current.teams'), withTime(fs.readFileSync(e.path, 'utf8'), timeLineOf(was || '')));
    }
    return e.path;
  }

  /** Whether the copy's text is this conversation's. */
  function shows(text, conv) {
    return text.split('\n', 4).join('\n').includes(`# ${conv.kind === 'channel' ? 'channel' : 'chat'} id: ${conv.id}\n`);
  }

  /** The conversation's file becomes current.teams, with the time line of now: it was just brought to the front. */
  function setCurrent(file) {
    if (!file || !enabled()) return;
    current = file;
    atomic(path.join(dir, 'current.teams'), withTime(fs.readFileSync(file, 'utf8'), timeLine(now())));
  }

  return {
    write, setCurrent,
    /** Deletes current.teams (Teams switched off) and forgets which conversation was in front. Never throws. */
    dropCurrent() { current = null; try { fs.unlinkSync(path.join(dir, 'current.teams')); } catch (_) { /* none */ } },
    /** This tab is closed: its values are released, and the copy goes unless another window's tab shows it. */
    closed(convId) {
      const e = entries.get(convId);
      if (!e) return;
      e.open = false;
      holder.release(e.key);
      if (lastToClose(e.path)) { try { fs.unlinkSync(e.path); } catch (_) { /* gone */ } }
    },
    pathFor(convId) { const e = enabled() && entries.get(convId); return e && e.open ? e.path : null; },
    /** Deletes every file this mirror wrote, and current.teams (signing out). Other files in the directory stay. */
    clearAll() {
      for (const e of entries.values()) { try { fs.unlinkSync(e.path); } catch (_) { /* already gone */ } }
      // and those from earlier sessions or other windows: every .teams file under chats/ and channels/
      for (const sub of ['chats', 'channels']) {
        let names = []; try { names = fs.readdirSync(path.join(dir, sub)); } catch (_) { /* none */ }
        for (const n of names) if (n.endsWith('.teams')) { try { fs.unlinkSync(path.join(dir, sub, n)); } catch (_) { /* gone */ } }
      }
      try { fs.unlinkSync(path.join(dir, 'current.teams')); } catch (_) { /* none */ }
      entries.clear(); current = null;
      holder.releaseAll();
      if (open) trace(() => open.dispose());
    },
  };
}

module.exports = { createMirror, shortId, fileName, formatChat, formatChannel, stamp, sender, oneLine, HISTORY_CAP, SHORT_ID_LEN };
