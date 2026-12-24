'use strict';
// The names of the chats he is in, one a line, in ~/.cache/agentic-works/chat-names.teams, for the search skill (note
// 242): Microsoft Graph has no search of chat names, so a tool that looks one up reads the chats page by page each time.
// A slow walk of them all writes the file every few hours; the chat list's own poll keeps its newest right in between.
const fs = require('fs'); const path = require('path');
const { chatName } = require('./model');

const FRESH_MS = 6 * 60 * 60 * 1000;   // how long a walk's list is good for
const WALK_PAGES = 20;                 // of 50 chats
const TITLE = '# Teams chats, by name: ';
const HELP = '# Written by Agentic Works. Each line: the name | the day of its last message | the chat id.';
const MORE = '# There are more chats than these: the newest are here.';

/** One line, with no | of its own, and never one that starts with #. */
const plain = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\|/g, '/').replace(/^#/, ' #');
const dayOf = (chat) => { const d = chat.lastMessagePreview && chat.lastMessagePreview.createdDateTime; return typeof d === 'string' && /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(0, 10) : '-'; };

/**
 * @param file chat-names.teams
 * @param list(pages) the chats, newest first: { chats, more }
 * @param hide(text) a chat's name with its secrets hidden
 * @param enabled() whether files for agents are written at all (setting teams.agentFiles)
 * @param log told of a write that failed, with no chat's name in it
 */
function createChatNames({ file, list, hide = (t) => t, enabled = () => true, now = Date.now, log = () => {} }) {
  /** The file as { account, walked, more, rows: Map id -> { name, day } }, or null: none, or not this format. */
  function read() {
    let text; try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
    if (!text.startsWith(TITLE)) return null;
    const account = (/^# account: (.+)$/m.exec(text) || [])[1], walked = Date.parse((/^# read: (.+)$/m.exec(text) || [])[1]);
    if (!account || !Number.isFinite(walked)) return null;
    const rows = new Map();
    for (const l of text.split('\n')) {
      const m = !l.startsWith('#') && /^(.*) \| (\S+) \| (\S+)$/.exec(l);
      if (m) rows.set(m[3], { name: m[1], day: m[2] });
    }
    return { account, walked, more: text.includes(`\n${MORE}\n`), rows };
  }

  function write({ account, walked, more, rows }) {
    // newest day first; within a day, as they came. '-' (no message yet) comes before every digit, so it goes last
    const sorted = [...rows].sort(([, a], [, b]) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1));
    const head = [TITLE + rows.size, HELP, `# account: ${account}`, `# read: ${new Date(walked).toISOString()}`, ...(more ? [MORE] : [])];
    const text = [...head, '', ...sorted.map(([id, r]) => `${r.name} | ${r.day} | ${id}`)].join('\n') + '\n';
    const dir = path.dirname(file), tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.tmp`);
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, text, { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) { log(`Writing chat-names.teams failed: ${(e && e.code) || (e && e.name) || 'Error'}`); }
  }

  const rowsOf = (chats, meId) => chats.filter((c) => c && c.id).map((c) => [c.id, { name: plain(hide(chatName(c, meId))), day: dayOf(c) }]);

  return {
    /** Whether the list is to be read again: none, another account's, or one too old. */
    due(meId) {
      if (!enabled()) return false;
      const was = read(), age = was ? now() - was.walked : 0;
      return !was || was.account !== meId || age < 0 || age >= FRESH_MS;
    },
    /** Reads every chat and writes the list, unless `alive` says the account went, or Teams stopped, meanwhile. A failed
     *  read is thrown. */
    async walk(meId, alive = () => true) {
      if (!enabled()) return;
      const { chats, more } = await list(WALK_PAGES);
      if (!enabled() || !alive()) return;
      write({ account: meId, walked: now(), more, rows: new Map(rowsOf(chats, meId)) });
    },
    /** The chats a poll just read, put into the list there is: a new one, a new name, a newer day. */
    merge(chats, meId) {
      if (!enabled()) return;
      const was = read();
      if (!was || was.account !== meId) return;
      const news = rowsOf(chats, meId).filter(([id, r]) => { const w = was.rows.get(id); return !w || w.name !== r.name || w.day !== r.day; });
      if (!news.length) return;
      write(Object.assign(was, { rows: new Map([...news, ...[...was.rows].filter(([id]) => !news.some(([n]) => n === id))]) }));
    },
    /** Deletes the list (Sign Out, the files for agents or Teams switched off). Never throws. */
    drop() { try { fs.unlinkSync(file); } catch (_) { /* none */ } },
  };
}

module.exports = { createChatNames, FRESH_MS, WALK_PAGES };
