'use strict';
// What a chat is told of a pull request of its own that was merged, and what an older version's way of telling it has
// left behind (note 212, perch.notePrMerged). The merge is kept beside the chats, in a file for each conversation that
// made one, until a message goes there, days later maybe and from whichever window: that takes it along. So nothing
// runs in a chat for it, and a tab that is closed loses none.
const fs = require('fs');
const path = require('path');
const { tail } = require('./codexMeter');
const { dayOf } = require('./counts');
const { parsePrUrl } = require('./prSessions');

/**
 * Keeps the merge of the pull request at `url`, heard of at `at` (ms), for the next message in Claude's session `id`.
 * False where it can't be written, and `log` is told why.
 */
function keep(dir, id, { url, at }, log) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, id), `${JSON.stringify({ url, at })}\n`);
    return true;
  } catch (e) { log(e.message); return false; }
}

/** What a line of such a file says; null where it is none. */
function mergeOf(line) {
  try { const { url, at } = JSON.parse(line); return parsePrUrl(url) && Number.isFinite(at) ? { url, at } : null; } catch (_) { return null; }
}

/**
 * What is kept for the sessions `ids`, oldest first, and from now on the caller's alone to tell: [{ url, at }]. A file
 * is renamed before it is read: only one window can do that, and what is kept after it is in a new one. Where one is
 * there and can't be taken, `log` is told why.
 */
function take(dir, ids, log) {
  return ids.flatMap((id) => {
    const file = path.join(dir, id), mine = `${file}.${process.pid}`;
    let text = '';
    try { fs.renameSync(file, mine); text = fs.readFileSync(mine, 'utf8'); fs.unlinkSync(mine); }
    catch (e) { if (e.code !== 'ENOENT') log(e.message); }   // else none is kept for it, or another window has just taken it
    return text.split('\n').map(mergeOf).filter(Boolean);
  }).sort((a, b) => a.at - b.at);
}

/**
 * What is said of a merge at `now`: { line, sentence }, its line in the chat and the sentence for the agent. The time
 * has the date with it where that is another day's.
 */
function told({ url, at }, now) {
  const { ref } = parsePrUrl(url), day = dayOf(at), clock = [new Date(at).getHours(), new Date(at).getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  const time = day === dayOf(now) ? clock : `${day} ${clock}`;
  return { line: `${ref} was merged (${time})`, sentence: `For the record: PR ${ref} (${url}) was merged at ${time}.` };
}

// ---- what an older version has left behind: it told a chat that was open nowhere by a run of its own there, on
// Haiku. Claude Code goes on with the model of a conversation's last answer, and that is then the run's

/** What the run said there. Nobody else ever sent that, so it counts in whatever words it was answered. */
const OLD_NOTE = /^For the record: PR \S+ \(\S+\) was merged at \d\d:\d\d \(via kestrel\)\. Don't do anything about it now; reply only 'Noted\.'$/;
const LOOK = 1024 * 1024;   // how much of a record's end is looked at

/** What was said in the conversation of a record, the last first: no sub-agent's words, and none of Claude Code's. */
function* saidLately(file) {
  for (const line of tail(file, LOOK).split('\n').reverse()) {
    let r; try { r = JSON.parse(line); } catch (_) { continue; }
    if (!['user', 'assistant'].includes(r.type) || r.isSidechain || r.isMeta || r.isCompactSummary || r.message.model === '<synthetic>') continue;
    const { model, content } = r.message;
    yield { by: r.type, model: r.requestedModel || model, words: typeof content === 'string' ? content : content.map((b) => b.text).join('') };
  }
}

/** The model that the chat's own last answer was asked of, where its record ends on an older version's note; or ''. */
function modelBehind(file) {
  let answer = null, noted = false;
  try {
    for (const said of saidLately(file)) {
      if (said.by === 'user') {
        if (!answer) continue;   // it has had no answer yet
        if (!OLD_NOTE.test(said.words)) break;
        noted = true; answer = null;
      } else answer ||= said;   // the last one of its turn
    }
  } catch (_) { return ''; /* no file, or one that can't be read */ }
  return (noted && answer?.model) || '';
}

module.exports = { keep, take, told, modelBehind };
