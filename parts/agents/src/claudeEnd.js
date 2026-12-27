'use strict';
// What a Claude tab shows of its conversation, from the end of the session's file (note 281). Claude Code only adds to that
// file, and it runs to hundreds of megabytes; the Agent SDK shows what follows the last compaction, a few megabytes at its
// end, and reads all of it for that. Here the end alone is read and given to the SDK's own reader, as a store of its own.
// Where the end doesn't hold the whole of what the SDK would show, more is read, and in the end all.
//
// No VS Code dependency.
const crypto = require('crypto');
const fs = require('fs');

const MB = 1024 * 1024;
const ENDS = [4 * MB, 16 * MB, 64 * MB];   // how much of a file's end is tried, one after the other, before all of it

/** The last `bytes` of a file, and whether that is all of it. */
async function endOf(file, bytes) {
  const h = await fs.promises.open(file, 'r');
  try {
    const { size } = await h.stat(), from = Math.max(0, size - bytes), buf = Buffer.alloc(size - from);
    let got = 0;
    while (got < buf.length) { const { bytesRead } = await h.read(buf, got, buf.length - got, from + got); if (!bytesRead) break; got += bytesRead; }
    return { buf: buf.subarray(0, got), all: !from };
  } finally { await h.close(); }
}

/** The records of a part of a file. A line that can't be read is passed over: half of one, say, where the part begins or where Claude Code is still writing. */
function recordsOf(buf) {
  const out = [];
  for (let at = 0; at < buf.length;) {
    const nl = buf.indexOf(10, at), end = nl < 0 ? buf.length : nl;
    if (end > at) { try { const o = JSON.parse(buf.toString('utf8', at, end)); if (o && typeof o === 'object') out.push(o); } catch (_) { /* no record */ } }
    at = end + 1;
  }
  return out;
}

/**
 * The messages from before a compaction that it kept, by uuid: the SDK shows them after it. An older one names its first
 * and its last; the first is enough, as the ones between lead back to it.
 */
function keptBy(compaction) {
  const { preservedMessages: m, preservedSegment: s } = compaction.compactMetadata || {};
  return [...((m && Array.isArray(m.uuids) && m.uuids) || []), s && s.headUuid].filter((x) => typeof x === 'string');
}

/**
 * Whether what the SDK made of a file's end is what it would make of the whole file: the conversation begins at a record
 * that nothing comes before, a compaction nearly always, and all that the compaction kept is there. The first message kept
 * may be one part of an answer that has others, which the SDK adds: so another answer before it must be there too.
 * Otherwise the conversation goes on to before the end that was read: it was not compacted in it, or was taken back.
 */
function isWhole(messages, records) {
  const first = messages && messages[0];
  const begin = first && records.findLast((r) => r.uuid === first.uuid);
  if (!begin || begin.parentUuid) return false;
  const kept = new Set(keptBy(begin));
  if (!kept.size) return true;
  let earliest = -1;
  records.forEach((r, i) => { if (kept.delete(r.uuid) && earliest < 0) earliest = i; });
  if (kept.size) return false;
  const answer = (r) => (r.type === 'assistant' && r.message ? r.message.id : undefined), own = answer(records[earliest]);
  return records.slice(0, earliest).some((r) => answer(r) && answer(r) !== own);
}

/**
 * What the SDK shows of the session `id`, whose file is `file`, and the records it was made from. Null when not even the
 * longest end was enough: the caller asks the SDK for the whole file then.
 * @returns {Promise<{ messages: object[], records: object[] }|null>}
 */
async function readEnd(api, id, file, { ends = ENDS } = {}) {
  for (const bytes of ends) {
    const { buf, all } = await endOf(file, bytes), records = recordsOf(buf);
    const messages = await api.getSessionMessages(id, { includeSystemMessages: true, sessionStore: { load: async () => records, append: async () => {} } });
    if (all || isWhole(messages, records)) return { messages, records };
  }
  return null;
}

const PIECE = 4 * MB;
/**
 * A file from `from` on, a piece at a time, each of whole lines, with where in the file it begins: what has much to look
 * through neither holds all of it nor keeps the window waiting. A last line with no end yet is left out.
 */
async function* piecesOf(file, from = 0, { piece = PIECE } = {}) {
  const h = await fs.promises.open(file, 'r');
  try {
    let at = from, rest = Buffer.alloc(0);
    for (;;) {
      const more = Buffer.allocUnsafe(piece), { bytesRead } = await h.read(more, 0, piece, at + rest.length);
      if (!bytesRead) return;
      const buf = Buffer.concat([rest, more.subarray(0, bytesRead)]), end = buf.lastIndexOf(10) + 1;
      if (end) yield { buf: buf.subarray(0, end), at };
      at += end; rest = buf.subarray(end);
    }
  } finally { await h.close(); }
}

const TRACE = 1024;
/** What a file holds just before `at`, as a hash: the same later when the file was only added to, and not when it was cut. */
async function traceAt(file, at) {
  const from = Math.max(0, at - TRACE), buf = Buffer.alloc(at - from), h = await fs.promises.open(file, 'r');
  try { const { bytesRead } = await h.read(buf, 0, buf.length, from); return crypto.createHash('sha256').update(buf.subarray(0, bytesRead)).digest('hex'); } finally { await h.close(); }
}

module.exports = { readEnd, piecesOf, traceAt, ENDS, PIECE };
