'use strict';
// A big old transcript, trimmed to its last days (src/trimTranscripts.js, note 280): made-up sessions, their lines as
// Claude Code writes them, in a temporary folder.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
delete process.env.CLAUDE_CODE_TRANSCRIPT_LOCAL_GC;   // a tab that trims has it (claudeAgent.js), and so has what its agent runs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { Readable } = require('node:stream');
const T = require('../src/trimTranscripts');
const S = require('../src/sessionStore');
const H = require('../src/handoff');
const { ClaudeAgent } = require('../src/claudeAgent');

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-trim-'));
const DAY = 86400000, MB = 1024 * 1024;
const NOW = new Date(2026, 11, 23, 15, 0, 0).getTime();   // Wed Dec 23 2026, 15:00 here
const ID = 'aaaaaaaa-1111-4222-8333-444444444444', ID2 = 'bbbbbbbb-1111-4222-8333-444444444444', ID3 = 'cccccccc-1111-4222-8333-444444444444';
const ON = { enabled: true, days: 7, megabytes: 20 };

let made = 0;
/** One Claude folder: its projects folder, a project's folder in it, and where a session's file is. */
function home() {
  const claude = path.join(top, `claude-${++made}`), projects = path.join(claude, 'projects'), dir = path.join(projects, '-work');
  fs.mkdirSync(dir, { recursive: true });
  return { claude, projects, dir, live: (id = ID, project = '-work') => path.join(projects, project, id + '.jsonl') };
}
const write = (file, lines, at = NOW) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, lines.map((l) => l + '\n').join(''), { mode: 0o600 }); fs.utimesSync(file, at / 1000, at / 1000); };
const linesOf = (file) => (file.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(file)).toString('utf8') : fs.readFileSync(file, 'utf8')).split('\n').filter(Boolean);
/** What is in a project's folder but the sessions' own files. */
const names = (dir) => { try { return fs.readdirSync(dir).filter((n) => !n.endsWith('.jsonl')).sort(); } catch (_) { return []; } };
/** Files put in a project's folder: [name, days since it was written, text]. */
function kept(h, files, { dir = h.dir, now = NOW } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, days, text = `${name}\n`] of files) { const f = path.join(dir, name); fs.writeFileSync(f, name.endsWith('.gz') ? zlib.gzipSync(text) : text, { mode: 0o600 }); fs.utimesSync(f, (now - days * DAY) / 1000, (now - days * DAY) / 1000); }
}
/** All that an async iterable gives. */
async function all(it) { const out = []; for await (const x of it) out.push(x); return out; }
/** Runs `fn` with a function of fs's, or of fs.promises's, stood in for, given the real one. */
async function standIn(name, by, fn, of = fs) { const real = of[name]; of[name] = (...a) => by(real, ...a); try { return await fn(); } finally { of[name] = real; } }
const failing = (code) => Object.assign(new Error(`${code}: made up`), { code });

let ids = 0;
/** A session as Claude Code writes one, line by line: each message hangs on the one before (`parentUuid`), times in days before `now`. */
class Session {
  constructor(id = ID, now = NOW) { this.id = id; this.now = now; this.lines = []; this.last = null; }
  row(o) { this.lines.push(JSON.stringify(o)); return this.lines.length - 1; }
  /** A message; `pad` MB of text makes it long. Returns its uuid. */
  say(text, days, { pad = 0, type = 'user', parent = this.last, side = false } = {}) {
    const uuid = `m${++ids}`;
    this.row({ parentUuid: parent, isSidechain: side, type, message: { role: type, content: text + 'x'.repeat(pad * MB), ...(type === 'assistant' ? { id: `msg_${uuid}`, model: 'claude-made-up', usage: { input_tokens: 10, output_tokens: ids } } : {}) }, uuid, timestamp: new Date(this.now - days * DAY).toISOString(), sessionId: this.id });
    if (!side) this.last = uuid;
    return uuid;
  }
  /** A stretch of the conversation: `pad` MB of it, and a short answer, the message the next compaction keeps. */
  work(text, days, pad) { this.say(text, days, { pad }); return this.say('done', days, { type: 'assistant' }); }
  /** A compaction and the summary after it. `keeps`: how its record names the messages it keeps word for word. */
  compact(days, { keeps = { preservedMessages: { uuids: [this.last], allUuids: [this.last] } }, side = false } = {}) {
    const uuid = `c${++ids}`;
    const at = this.row({ parentUuid: null, logicalParentUuid: this.last, isSidechain: side, type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', timestamp: new Date(this.now - days * DAY).toISOString(), uuid, sessionId: this.id, compactMetadata: { trigger: 'auto', ...keeps } });
    this.say('This session is being continued from a previous conversation.', days, { parent: uuid, side });
    return at;
  }
  /** A line about the session itself: a title, a mode, a saved request. */
  said(type, more = {}) { return this.row({ type, sessionId: this.id, ...more }); }
}
/** A session over both limits, with compactions 20, 9 and 2 days ago. `cut`: the line of the one 9 days ago. */
function big({ pads = [8, 6, 5, 4], id = ID, now = NOW } = {}) {
  const s = new Session(id, now);
  s.work('the first words', 30, pads[0]); s.compact(20);
  s.work('the second stretch', 15, pads[1]); s.cut = s.compact(9);
  s.work('the third', 8, pads[2]); s.compact(2);
  s.work('since yesterday', 1, pads[3]);
  return s;
}
const trim = (h, config = {}, id = ID) => T.trim(h.live(id), { ...ON, ...config }, { now: NOW });
/** What is left of a session after a trim: the lines of its dated files, and its own file's. */
const after = (h, id = ID) => ({ parts: names(h.dir).filter((n) => n.startsWith(id)).map((n) => linesOf(path.join(h.dir, n))), live: linesOf(h.live(id)) });

test('the settings: on only when they say so, and never less than what is needed', () => {
  const of = (o) => T.trimConfig((k) => o[k]);
  assert.deepStrictEqual(of({}), { enabled: false, days: 7, megabytes: 20 });
  assert.deepStrictEqual(of({ 'trimTranscripts.enabled': true, 'trimTranscripts.days': 14, 'trimTranscripts.megabytes': 50 }), { enabled: true, days: 14, megabytes: 50 });
  assert.deepStrictEqual(of({ 'trimTranscripts.enabled': 'yes', 'trimTranscripts.days': 6, 'trimTranscripts.megabytes': 4 }), { enabled: false, days: 7, megabytes: 20 }, 'not a yes, under the least of each');
  assert.deepStrictEqual(of({ 'trimTranscripts.days': '14', 'trimTranscripts.megabytes': NaN }), { enabled: false, days: 7, megabytes: 20 });
  assert.deepStrictEqual(of({ 'trimTranscripts.days': 7, 'trimTranscripts.megabytes': 5 }), { enabled: false, days: 7, megabytes: 5 }, 'the least of each');
  // the same as the settings page has them
  const { properties } = require('../package.json').contributes.configuration, at = (k) => properties['agents.trimTranscripts.' + k];
  assert.deepStrictEqual(of({}), { enabled: at('enabled').default, days: at('days').default, megabytes: at('megabytes').default });
  for (const k of ['days', 'megabytes']) assert.deepStrictEqual([0, 1].map((under) => of({ ['trimTranscripts.' + k]: at(k).minimum - under })[k]), [at(k).minimum, at(k).default], k);
});

// ---- the cut
test('what came before the newest compaction over 7 days old moves, and the rest stays byte for byte', async () => {
  const h = home(), s = big(); write(h.live(), s.lines, NOW - DAY); fs.chmodSync(h.live(), 0o640);
  const whole = fs.readFileSync(h.live()), cutAt = Buffer.byteLength(s.lines.slice(0, s.cut).map((l) => l + '\n').join(''));
  const mask = process.umask(0o077); let got; try { got = await trim(h); } finally { process.umask(mask); }
  const part = h.live() + '.until-2026-12-08';   // beside it, named for the last day in it, 15 days ago, not the compaction's
  assert.deepStrictEqual([fs.readdirSync(h.dir).sort(), fs.readdirSync(h.projects), fs.readdirSync(h.claude)], [[path.basename(h.live()), path.basename(part)], ['-work'], ['projects']], 'one dated file, and nothing left of the work');
  assert.ok(fs.readFileSync(part).equals(whole.subarray(0, cutAt)), 'every byte before the compaction');
  const live = fs.readFileSync(h.live()), kept = live.length - (whole.length - cutAt);
  assert.ok(live.subarray(kept).equals(whole.subarray(cutAt)), 'every byte from the compaction on');
  assert.deepStrictEqual(got, { part, day: '2026-12-08', was: whole.length, is: live.length });
  // as old as they were: the sessions list goes by it, and Claude Code's own cleanup
  assert.strictEqual(fs.statSync(h.live()).mtimeMs, NOW - DAY);
  assert.strictEqual(fs.statSync(part).mtimeMs, NOW - 15 * DAY);
  assert.deepStrictEqual([h.live(), part].map((f) => fs.statSync(f).mode & 0o777), [0o640, 0o640], 'read by whom it was');
});

test('it is cut when all of it holds: on, over the size, a compaction over the days, and enough before that', async () => {
  const h = home(), s = big(), whole = s.lines.map((l) => l + '\n').join('');
  const left = async (config, lines = s.lines) => { write(h.live(), lines); const got = await trim(h, config); assert.strictEqual(got, null); assert.strictEqual(fs.readFileSync(h.live(), 'utf8'), lines.map((l) => l + '\n').join('')); assert.deepStrictEqual(names(h.dir), []); };
  await left({ enabled: false });
  await left({ megabytes: whole.length / MB });                          // as big as the limit, not over it
  await left({ days: 20 });                                              // a compaction exactly that old
  await left({}, big({ pads: [1, 1, 17, 4] }).lines);                    // 2 MB before it
  const recent = new Session(); recent.work('old', 30, 15); recent.work('older than the compaction', 8, 6); recent.compact(6); recent.say('now', 0);
  await left({}, recent.lines);                                          // old content, and no old compaction to cut at
  fs.rmSync(h.live()); assert.strictEqual(await trim(h), null, 'no file');
  write(h.live(), s.lines); assert.ok(await trim(h, { megabytes: whole.length / MB - 0.001 }), 'a little over the size');
  write(h.live(ID2), big({ id: ID2 }).lines); assert.strictEqual((await trim(h, { days: 19.99 }, ID2)).day, '2026-11-23', 'a compaction a little older: the first one');
});

test('a session last compacted long ago is cut there, and keeps all it has said since', async () => {
  const h = home(), s = new Session(); s.work('old', 40, 18); const cut = s.compact(30); s.work('ten days ago', 10, 3); s.say('now', 0);
  write(h.live(), s.lines); assert.strictEqual((await trim(h)).day, '2026-11-13');
  assert.deepStrictEqual(after(h).parts, [s.lines.slice(0, cut)]);
  assert.deepStrictEqual(after(h).live.slice(-(s.lines.length - cut)), s.lines.slice(cut));
});

test('5 MB at least must go: less waits', async () => {
  const h = home();
  write(h.live(), big({ pads: [2.5, 2.4, 14, 4] }).lines); assert.strictEqual(await trim(h), null);
  write(h.live(), big({ pads: [2.6, 2.5, 14, 4] }).lines); assert.ok(await trim(h));
  // what stays in the session's file doesn't count: lines kept for good would be moved again and again
  const s = new Session(ID2); s.said('content-replacement', { replacements: ['x'.repeat(6 * MB)] }); s.work('old', 30, 2); s.compact(9); s.work('now', 0, 14);
  write(h.live(ID2), s.lines); assert.strictEqual(await trim(h, {}, ID2), null);
});

test('the messages a compaction keeps word for word stay, whichever later one names them, and however', async () => {
  const h = home(), s = new Session(); s.say('old', 30, { pad: 8 });
  const a = s.say('a', 29), b = s.say('b', 28, { type: 'assistant' }), c = s.say('c', 27), d = s.say('d', 26), e = s.say('e', 25), f = s.say('f', 24);
  s.said('file-history-snapshot', { messageId: c }); s.said('file-history-delta', { messageId: d }); s.said('file-history-snapshot', { messageId: a });
  const cut = s.compact(9, { keeps: { preservedMessages: { uuids: [c], allUuids: [c, d] } } });
  s.compact(6, { keeps: { preservedMessages: { uuids: [b] } } }); s.work('later', 5, 14);
  s.compact(2, { keeps: { preservedSegment: { headUuid: e, tailUuid: f } } });   // as an older Claude Code said it: the first and the last
  s.say('now', 0);
  write(h.live(), s.lines); await trim(h);
  const kept = after(h).live.slice(0, -(s.lines.length - cut)).map((l) => JSON.parse(l));
  assert.deepStrictEqual(kept.map((o) => o.uuid || `${o.type} of ${o.messageId}`), [b, c, d, e, f, `file-history-snapshot of ${c}`, `file-history-delta of ${d}`], 'in the order they were in');
  assert.deepStrictEqual(after(h).parts[0], s.lines.slice(0, cut), 'and the dated file has them all the same');
});

test('a compaction that keeps no message word for word leaves none of them', async () => {
  for (const bare of [(o) => { o.compactMetadata = { trigger: 'auto' }; }, (o) => { delete o.compactMetadata; }]) {
    const h = home(), s = new Session(); s.work('old', 30, 12); const cut = s.compact(9); s.work('now', 0, 10);
    const o = JSON.parse(s.lines[cut]); bare(o); s.lines[cut] = JSON.stringify(o);
    write(h.live(), s.lines); assert.ok(await trim(h)); assert.deepStrictEqual(after(h), { parts: [s.lines.slice(0, cut)], live: s.lines.slice(cut) });
  }
});

test('a message that a kept line hangs on stays', async () => {
  const h = home(), s = new Session(); s.say('old', 30, { pad: 10 }); const late = s.say('its answer comes late', 10); s.say('said meanwhile', 10);
  const cut = s.compact(9), on = s.last; s.say('the late answer', 8, { type: 'assistant', parent: late }); s.last = on; s.say('now', 0, { pad: 12 });
  write(h.live(), s.lines); await trim(h);
  assert.deepStrictEqual(after(h).live.slice(0, -(s.lines.length - cut)).map((l) => JSON.parse(l).message.content), ['its answer comes late', 'said meanwhile'], 'the one hung on, and the one the compaction keeps');
});

test('a conversation that goes back before the compaction is not cut there: an earlier one is taken, or none', async () => {
  const h = home(), s = new Session(); s.work('old', 30, 8); const first = s.compact(20); const back = s.say('rewound to', 15, { pad: 3 }); s.say('left', 14); s.compact(9);
  s.work('left too', 8, 10); s.last = back; s.say('since the rewind', 1);   // the conversation now runs: this, `back`, the compaction 20 days ago
  write(h.live(), s.lines); await trim(h);
  assert.deepStrictEqual(after(h).parts, [s.lines.slice(0, first)]);
  const none = new Session(ID2); const start = none.work('old', 30, 8); none.say('left', 10); none.compact(9); none.work('left too', 8, 13); none.last = start; none.say('since the rewind', 1);
  write(h.live(ID2), none.lines); assert.strictEqual(await trim(h, {}, ID2), null);
});

test('one that goes back to a message the compaction keeps is cut there all the same', async () => {
  const h = home(), s = new Session(), back = s.work('old', 30, 12), cut = s.compact(9); s.work('left', 8, 10); s.last = back; s.say('since the rewind', 1);
  write(h.live(), s.lines); assert.ok(await trim(h));
  assert.deepStrictEqual(after(h).parts, [s.lines.slice(0, cut)]); assert.strictEqual(JSON.parse(after(h).live[0]).uuid, back);
});

test('of the lines about the session, the last of each kind stays, unless a later one is there', async () => {
  const h = home(), s = new Session();
  s.said('custom-title', { is: 'first' }); s.said('tag', { is: 'the only one' }); s.said('mode', { is: 'said again later' });
  s.work('old', 30, 8); s.say('a file\'s text', 30, { type: 'attachment' }); s.say('a command', 30, { type: 'system' }); s.say('kept', 30, { type: 'assistant' });
  s.said('summary', { is: 'older', leafUuid: 'l1' }); s.said('summary', { is: 'of one leaf', leafUuid: 'l1' }); s.said('summary', { is: 'of another', leafUuid: 'l2' });
  s.said('custom-title', { is: 'second' }); s.said('custom-title', { is: 'third' }); s.said('custom-title', { is: 'of another session', sessionId: ID2 }); s.said('mode', { is: 'said again later' });
  for (const type of ['progress', 'file-history-snapshot', 'file-history-delta', 'last-prompt', 'continued-in', 'resume-head-vouch', 'api-request-shape', 'api-request-blob', 'api-request']) s.said(type, { is: 'of no use after a compaction' });
  s.said('content-replacement', { is: 'one of several' }); s.said('content-replacement', { is: 'and one more' }); s.said('of-a-later-claude-code', { is: 'not known here' });
  s.lines.push('{"torn', '[]', 'null');
  const cut = s.compact(9); s.said('mode', { is: 'later' }); s.work('now', 0, 13);
  write(h.live(), s.lines); await trim(h);
  const kept = after(h).live.slice(0, -(s.lines.length - cut)).map((l) => { let o = null; try { o = JSON.parse(l); } catch (_) { /* torn */ } return o && o.uuid ? o.message.content : o && o.type ? `${o.type}: ${o.is}` : l; });
  assert.deepStrictEqual(kept, ['tag: the only one', 'kept', 'summary: of one leaf', 'summary: of another', 'custom-title: third', 'custom-title: of another session',
    'content-replacement: one of several', 'content-replacement: and one more', 'of-a-later-claude-code: not known here', '{"torn', '[]', 'null']);
});

test('each kind of line whose last is what counts, as Claude Code has them', async () => {
  const h = home(), s = new Session(), kinds = ['summary', 'custom-title', 'ended-by-model', 'ai-title', 'tag', 'relocated', 'agent-name', 'agent-color', 'agent-setting', 'pr-link', 'bridge-session', 'history-suppression', 'attribution-snapshot',
    'mode', 'permission-mode', 'isolation-latch', 'session-owner', 'dev-mods', 'atis-latch', 'tools-used', 'worktree-state', 'cost-state', 'queue-operation', 'observer-ref', 'repl-mode'];
  for (const is of ['superseded', 'last']) for (const type of kinds) s.said(type, { is });
  s.work('old', 30, 8); s.compact(9); s.work('now', 0, 13);
  write(h.live(), s.lines); await trim(h);
  assert.deepStrictEqual(after(h).live.slice(0, kinds.length).map((l) => JSON.parse(l)).map((o) => [o.type, o.is]), kinds.map((k) => [k, 'last']));
});

test('only the conversation\'s own lines count: not a sub-agent\'s, nor words that look like a compaction', async () => {
  const h = home(), s = new Session(); const start = s.work('old', 30, 10); s.compact(9, { side: true });
  s.row({ parentUuid: s.last, type: 'user', uuid: s.last = 'result', timestamp: new Date(NOW - 8 * DAY).toISOString(), sessionId: ID, message: { role: 'user', content: 'x' }, toolUseResult: { type: 'system', subtype: 'compact_boundary' } });
  s.say('now', 0, { pad: 12 });
  write(h.live(), s.lines); assert.strictEqual(await trim(h), null);
  // with one of its own after them, it is cut there, wherever a sub-agent's last line hangs
  s.say('and', 8.5); const cut = s.compact(8); s.say('since', 0); s.say('a sub-agent\'s', 0, { side: true, parent: start });
  write(h.live(), s.lines); assert.ok(await trim(h)); assert.deepStrictEqual(after(h).parts, [s.lines.slice(0, cut)]);
});

test('trimmed again and again, its files in order are the whole session', async () => {
  const h = home(), s = big(); write(h.live(), s.lines); await trim(h);
  const at = (now) => T.trim(h.live(), { ...ON, megabytes: 5 }, { now });
  assert.strictEqual(await at(NOW), null, 'nothing more to move');
  // ten days on, with more said and one more compaction since
  const n = s.lines.length; s.work('more', -4, 6); s.compact(-5); s.work('later', -9, 6);
  fs.appendFileSync(h.live(), s.lines.slice(n).map((l) => l + '\n').join(''));
  assert.strictEqual((await at(NOW + 10 * DAY)).day, '2026-12-15');
  assert.strictEqual((await at(NOW + 13 * DAY)).day, '2026-12-27');
  assert.deepStrictEqual(names(h.dir).map((x) => x.slice(ID.length)), ['.jsonl.until-2026-12-08', '.jsonl.until-2026-12-15', '.jsonl.until-2026-12-27']);
  const { parts, live } = after(h), all = [...new Set([...parts.flat(), ...live])];   // a line kept for a compaction is in two of them
  assert.deepStrictEqual(all, s.lines);
});

// Sean, 2026-12-23: "how do we control frequence of rolling over?"
test('a session with a dated file is trimmed again once the next one has 7 days in it, so it leaves one a week at most', async () => {
  const until = (day, id = ID) => `${id}.jsonl.until-${day}`, linesAt = (now) => big({ pads: [3, 2.5, 0.1, 0.1], now }).lines;
  /** What a session that has these dated files is trimmed up to now, or '' when it waits: a first trim would be up to the 8th. */
  const next = async (files, { days = 7, project = '-work', now = NOW } = {}) => {
    const h = home(), dir = path.join(h.projects, project), lines = linesAt(now); write(h.live(), lines); kept(h, files.map((n) => [n, 20]), { dir });
    const got = await T.trim(h.live(), { ...ON, days, megabytes: 5 }, { now }); if (got) return got.day;
    assert.deepStrictEqual([linesOf(h.live()).length, names(dir)], [lines.length, [...files].sort()], 'all as it was'); return '';
  };
  assert.deepStrictEqual([await next([]), await next([until('2026-12-01')]), await next([until('2026-12-02')])], ['2026-12-08', '2026-12-08', ''], 'at once with none, 7 days after the last one, and not 6');
  assert.deepStrictEqual([await next([until('2026-11-30')], { days: 8 }), await next([until('2026-12-01')], { days: 8 })], ['2026-12-08', ''], 'as many days as the setting says');
  assert.strictEqual(await next([until('2026-11-01'), until('2026-12-02.gz')], { project: '-before' }), '', 'its newest one counts, zipped or not, whichever project\'s folder it is in');
  assert.strictEqual(await next([until('2026-12-07', ID2)]), '2026-12-08', 'another session\'s doesn\'t');
  // the days in their names count, not the hours between: 20:00 on the 8th in Los Angeles is the 9th in UTC
  const here = process.env.TZ; process.env.TZ = 'America/Los_Angeles';
  try { assert.strictEqual(await next([until('2026-12-02')], { now: new Date(2026, 11, 23, 20).getTime() }), ''); } finally { if (here === undefined) delete process.env.TZ; else process.env.TZ = here; }
  // while no cut can be far enough from it, its names say so, and the session's file isn't read
  const h = home(); write(h.live(), linesAt(NOW)); kept(h, [[until('2026-12-10'), 13]]);
  await standIn('createReadStream', () => { throw new Error('read'); }, async () => assert.strictEqual(await trim(h, { megabytes: 5 }), null));
});

test('no name is taken over: one that is there, zipped or not, in a folder that can\'t be read just then is passed by', async () => {
  const h = home(), mine = `${ID}.jsonl.until-2026-12-08`; write(h.live(), big().lines); kept(h, [[mine, 15, 'one\n'], [mine + '-2.gz', 15, 'two\n']]);
  const { part } = await standIn('readdir', async (real, d, ...a) => { if (d === h.dir) throw failing('EACCES'); return real(d, ...a); }, () => trim(h), fs.promises);
  assert.deepStrictEqual([path.basename(part), names(h.dir), linesOf(path.join(h.dir, mine))], [mine + '-3', [mine, mine + '-2.gz', mine + '-3'], ['one']]);
});

test('a torn last line stays the last, as it was', async () => {
  const h = home(), s = big(); write(h.live(), s.lines); fs.appendFileSync(h.live(), '{"parentUuid":"torn');
  assert.ok(await trim(h)); assert.ok(fs.readFileSync(h.live(), 'utf8').endsWith('\n{"parentUuid":"torn'));
});

test('a transcript that is a link is left alone; one in a project\'s folder that is a link is not', async () => {
  const h = home(), there = path.join(top, 'elsewhere'), s = big(); write(path.join(there, 'one.jsonl'), s.lines); fs.symlinkSync(path.join(there, 'one.jsonl'), h.live());
  assert.strictEqual(await trim(h), null); assert.deepStrictEqual([fs.lstatSync(h.live()).isSymbolicLink(), names(h.dir)], [true, []]);
  fs.symlinkSync(there, path.join(h.projects, '-linked')); write(h.live(ID, '-linked'), s.lines);
  assert.strictEqual((await T.trim(h.live(ID, '-linked'), ON, { now: NOW })).part, h.live(ID, '-linked') + '.until-2026-12-08'); assert.deepStrictEqual(names(there), [ID + '.jsonl.until-2026-12-08']);
});

test('a file written to while it is read is left for another time', async () => {
  const s = big(), at = (f) => fs.statSync(f, { bigint: true }).mtimeNs;
  const during = {
    'a line more': (f) => fs.appendFileSync(f, '{"type":"mode"}\n'),
    'a line more, in the same instant': (f) => { fs.appendFileSync(f, '{"type":"mode"}\n'); fs.utimesSync(f, NOW / 1000, NOW / 1000); },
    'as long as it was': (f) => { const fd = fs.openSync(f, 'r+'); fs.writeSync(fd, ' ', fs.fstatSync(fd).size - 1); fs.closeSync(fd); },
    'in its place, as long and as old': (f) => { const fd = fs.openSync(f, 'r+'); fs.writeSync(fd, ' ', fs.fstatSync(fd).size - 1); fs.closeSync(fd); fs.utimesSync(f, NOW / 1000, NOW / 1000); },
    'another file in its place, as long and as old': (f) => { const text = fs.readFileSync(f, 'utf8'); fs.rmSync(f); fs.writeFileSync(f, text.replace('since yesterday', 'since Yesterday')); fs.utimesSync(f, NOW / 1000, NOW / 1000); },
  };
  for (const [what, write1] of Object.entries(during)) {
    const h = home(); write(h.live(), s.lines); const was = at(h.live()); let then = '';
    const more = setInterval(() => { if (names(h.dir).length && !then) { write1(h.live()); then = fs.readFileSync(h.live(), 'utf8'); } }, 0);
    const got = await trim(h); clearInterval(more);
    assert.ok(then, `${what}: it was written to on the way`); assert.strictEqual(got, null, what);
    assert.ok(fs.readFileSync(h.live(), 'utf8') === then, `${what}: and is as that left it`); assert.deepStrictEqual(names(h.dir), [], what);
    if (/instant|as old/.test(what)) assert.strictEqual(at(h.live()), was, what);
  }
});

const LATE = '{"type":"mode","mode":"late"}';
/** A trim in which another process writes a line just as the files change places. */
const withLate = (h) => standIn('renameSync', (real, from, to) => { if (to === h.live()) fs.appendFileSync(h.live(), LATE + '\n'); real(from, to); }, () => trim(h));

test('a line written as the files change places is not lost', async () => {
  const h = home(), s = big(); write(h.live(), s.lines); await withLate(h);
  assert.strictEqual(linesOf(h.live()).at(-1), LATE); assert.strictEqual(linesOf(h.live()).at(-2), s.lines.at(-1));
  assert.strictEqual(names(h.dir).length, 1);
});

test('no file stays open after a trim', async () => {
  const h = home(), open = () => fs.readdirSync('/dev/fd').length; write(h.live(), big().lines); const before = open(); await withLate(h);
  for (let i = 0; i < 100 && open() > before; i++) await new Promise((r) => { setTimeout(r, 10); });   // a stream closes its file a moment later
  assert.ok(open() <= before, `${open()} open, ${before} before`);
});

test('when it can\'t be done it says so, and the session\'s file is as it was', async () => {
  const s = big(), whole = s.lines.map((l) => l + '\n').join(''), h = home(); write(h.live(), s.lines);
  const cant = async (name, which, code) => {
    await assert.rejects(standIn(name, (real, ...a) => { if (which(...a)) throw failing(code); return real(...a); }, () => trim(h)), { code });
    assert.ok(fs.readFileSync(h.live(), 'utf8') === whole, code); assert.deepStrictEqual(names(h.dir), [], `${code}: no dated file of what is still there`);
  };
  await cant('openSync', (f) => f.endsWith('.trim.tmp'), 'EACCES');   // a folder that can't be written to
  for (const code of ['EACCES', 'EPERM', 'EROFS', 'EXDEV', 'EBUSY']) await cant('renameSync', (_, to) => to === h.live(), code);
  assert.ok(await trim(h), 'and the next time it goes');
});

test('a rename that was done though an error came back for it, as on a network disk, loses nothing', async () => {
  for (const done of [true, false]) {
    const h = home(), s = big(); write(h.live(), s.lines);
    await assert.rejects(standIn('renameSync', (real, from, to) => { if (done || to !== h.live()) real(from, to); if (to === h.live()) throw failing('EIO'); }, () => trim(h)), /EIO/);
    const { parts, live } = after(h); assert.deepStrictEqual([parts, live.length < s.lines.length], [[s.lines.slice(0, s.cut)], done], 'the dated file stays, whether or not it was done');
    assert.deepStrictEqual([...new Set([...parts.flat(), ...live])], s.lines);
  }
});

test('a session another window is trimming is left to it', async () => {
  const h = home(), s = big(); write(h.live(), s.lines);
  const [a, b] = await Promise.all([trim(h), trim(h)]);
  assert.deepStrictEqual([a, b].filter(Boolean).length, 1); assert.strictEqual(names(h.dir).length, 1);
  assert.deepStrictEqual([...new Set([...after(h).parts.flat(), ...after(h).live])], s.lines);
  // the lock alone says so, and is that window's to take away
  const busy = home(), lock = ID + '.jsonl.trim.tmp'; write(busy.live(), s.lines); kept(busy, [[lock, 0]]);
  assert.deepStrictEqual([await trim(busy), names(busy.dir), linesOf(busy.live())], [null, [lock], s.lines]);
});

test('one that another window trimmed while it was read here is left as that window made it', async () => {
  const h = home(); write(h.live(), big().lines); let other = '';
  await standIn('openSync', (real, f, ...a) => {   // as this one takes its turn, the other has just finished
    if (f.endsWith('.trim.tmp') && !other) { other = '{"type":"mode"}\n'; const next = path.join(top, 'next'); fs.writeFileSync(next, other); fs.renameSync(next, h.live()); }
    return real(f, ...a);
  }, async () => assert.strictEqual(await trim(h), null, 'and that is no failure to speak of'));
  assert.strictEqual(fs.readFileSync(h.live(), 'utf8'), other); assert.deepStrictEqual(names(h.dir), []);
});

// ---- the dated files
test('the parts of a session, oldest first, read zipped or not', async () => {
  const h = home(); write(h.live(), ['{}']);
  kept(h, [[ID + '.jsonl.until-2026-12-11.gz', 12], [ID + '.jsonl.until-2026-12-10', 13], [ID + '.jsonl.until-2026-12-10-10', 13], [ID + '.jsonl.until-2026-12-10-2', 13], [ID2 + '.jsonl.until-2026-12-01', 22],
    [ID + '.jsonl.until-2026-12-12.gz.tmp', 0], [ID + '.jsonl.part.tmp', 0], [ID + '.jsonl.no-session', 0], ['notes.txt', 0], [ID + '.jsonl.bak', 0], [ID + '.jsonl.superseded-1766500000000', 0]]);
  const parts = await T.keptOf(h.live());
  assert.deepStrictEqual(parts.map((p) => path.basename(p.file).slice(ID.length)), ['.jsonl.until-2026-12-10', '.jsonl.until-2026-12-10-2', '.jsonl.until-2026-12-10-10', '.jsonl.until-2026-12-11.gz']);
  for (const p of parts) assert.deepStrictEqual(await all(T.readLines(p.file)), [path.basename(p.file)]);
  assert.deepStrictEqual([await T.keptOf(h.live(ID3)), await T.keptOf(path.join(top, 'none', 'projects', 'p', ID + '.jsonl'))], [[], []]);
  const by = await T.keptBySession(h.projects);
  assert.deepStrictEqual([[...by.keys()].sort(), by.get(ID).length, by.get(ID2).map((p) => p.day)], [[ID, ID2], 4, ['2026-12-01']]);
});

test('what the person made of a session is none of its parts, and stays as it is', async () => {
  const h = home(), s = big(), ends = ['.2026-12-23', '.2026-12-23-2.gz', '.gone', '.gz', '.bak', '~', '.until-2026-12-08.bak'];
  // and what would be ours but for the session's id, which none of ours is without
  const noId = ['', '.gz', '-2.gz.tmp'].map((end) => `notes.jsonl.until-2026-12-08${end}`).concat('notes.jsonl.no-session', 'export.2026.jsonl.next.tmp', 'export.jsonl.part.tmp', `${ID}-2.jsonl.trim.tmp`, `my-${ID}.jsonl.next.tmp`), mine = [ID, ID3].flatMap((id) => ends.map((end) => `${id}.jsonl${end}`)).concat(noId).sort();
  write(h.live(), s.lines); for (const n of mine) fs.writeFileSync(path.join(h.dir, n), n);
  assert.deepStrictEqual([await T.keptOf(h.live()), await T.leadTrimmed(h.live(), JSON.parse(s.lines[0]).uuid)], [[], ''], 'nothing was trimmed off it');
  const part = path.basename((await trim(h)).part); for (const n of [0, 8, 16]) await T.tidy(h.projects, { now: Date.now() + n * DAY });
  assert.deepStrictEqual((await T.keptOf(h.live())).map((p) => path.basename(p.file)), [part + '.gz']);
  fs.rmSync(h.live()); await T.removeKept(h.projects, ID); assert.deepStrictEqual(names(h.dir), [...mine, part + '.gz'].sort(), 'its parts stay with a copy of it');
  for (const n of mine) assert.strictEqual(fs.readFileSync(path.join(h.dir, n), 'utf8'), n);
  // nor is a file trimmed that isn't named for a session: nothing would know its dated file again
  const other = path.join(h.dir, 'notes.jsonl'); write(other, s.lines); assert.strictEqual(await T.trim(other, ON, { now: NOW }), null);
});

test('they are found by its id in every project\'s folder, whichever profile\'s link leads there', async () => {
  // Claude Code moves a session's own file as the session moves to another folder, and leaves its dated ones where they are
  const h = home(), profile = path.join(top, 'profile'), moved = path.join(h.projects, '-moved-to'); write(h.live(ID, '-moved-to'), ['{}']);
  kept(h, [[ID + '.jsonl.until-2026-12-09', 14], [ID + '.jsonl.until-2026-12-11', 12]]); kept(h, [[ID + '.jsonl.until-2026-12-10', 13]], { dir: moved });
  fs.mkdirSync(profile); fs.symlinkSync(h.projects, path.join(profile, 'projects')); fs.writeFileSync(path.join(h.projects, 'a-file'), '');
  for (const projects of [h.projects, path.join(profile, 'projects')]) {
    const parts = await T.keptOf(path.join(projects, '-moved-to', ID + '.jsonl'));
    assert.deepStrictEqual(parts.map((p) => path.relative(projects, p.file)), [`-work/${ID}.jsonl.until-2026-12-09`, `-moved-to/${ID}.jsonl.until-2026-12-10`, `-work/${ID}.jsonl.until-2026-12-11`]);
  }
  // a project's folder that is a link to another one, as after the project was moved: each file counts once
  fs.symlinkSync(h.dir, path.join(h.projects, '-work-as-it-was')); assert.strictEqual((await T.keptOf(h.live())).length, 3);
  await T.copyKept(await T.keptOf(h.live()), ID2); assert.strictEqual((await T.keptOf(h.live(ID2))).length, 3);
});

test('a session read whole: its parts, oldest first, then its own file, a line at a time', async () => {
  const h = home(), long = 'é'.repeat(3 * MB), plain = path.join(h.dir, ID + '.jsonl.until-2026-12-11'); write(h.live(), ['live', 'last']);
  kept(h, [[ID + '.jsonl.until-2026-12-10.gz', 13, `zipped\n${long}\nend of it\n`], [ID + '.jsonl.until-2026-12-11', 12, 'plain\n\nand no newline'], [ID2 + '.jsonl.until-2026-12-10', 13]]);
  const whole = ['zipped', long, 'end of it', 'plain', '', 'and no newline', 'live', 'last']; assert.deepStrictEqual(await all(T.readSession(h.live())), whole);
  // a part zipped since they were listed is read all the same
  const zipThen = async (real, d, ...a) => { const list = await real(d, ...a); if (d === h.dir) { fs.writeFileSync(plain + '.gz', zlib.gzipSync(fs.readFileSync(plain))); fs.rmSync(plain); } return list; };
  assert.deepStrictEqual(await standIn('readdir', zipThen, () => all(T.readSession(h.live())), fs.promises), whole); assert.strictEqual(fs.existsSync(plain), false);
  // one that can't be read is passed over; the session's own file isn't
  fs.writeFileSync(path.join(h.dir, ID + '.jsonl.until-2026-12-10.gz'), 'no zip'); assert.deepStrictEqual((await all(T.readSession(h.live())))[0], 'plain');
  await assert.rejects(all(T.readSession(h.live(ID2))), (err) => err.code === 'ENOENT' && err.path === h.live(ID2));
  // a reader that has what it wants stops there
  for await (const line of T.readSession(h.live())) { assert.strictEqual(line, 'plain'); break; }
});

test('a copy of a session has its parts too, which stay when the first one is deleted', async () => {
  const texts = async (h, id) => { const out = []; for (const p of await T.keptOf(h.live(id))) out.push([path.relative(h.projects, p.file).replace(id, ''), await all(T.readLines(p.file))]); return out; };
  /** A session with parts in two projects' folders, and a copy of it. */
  const pair = () => {
    const h = home(); write(h.live(), ['{}']); write(h.live(ID2), ['{}']);
    kept(h, [[ID + '.jsonl.until-2026-12-10.gz', 13, 'one\n'], [ID + '.jsonl.until-2026-12-11-2', 12, 'three\n'], [ID3 + '.jsonl.until-2026-12-10', 13]]); kept(h, [[ID + '.jsonl.until-2026-12-11', 12, 'two\n']], { dir: path.join(h.projects, '-before') });
    return h;
  };
  const want = [['-work/.jsonl.until-2026-12-10.gz', ['one']], ['-before/.jsonl.until-2026-12-11', ['two']], ['-work/.jsonl.until-2026-12-11-2', ['three']]], links = (h) => fs.statSync(path.join(h.dir, ID + '.jsonl.until-2026-12-10.gz')).nlink;
  const give = async (h, id = ID, to = ID2) => T.copyKept(await T.keptOf(h.live(id)), to), linked = pair(); await give(linked);
  assert.deepStrictEqual([await texts(linked, ID2), links(linked)], [want, 2], 'the same files, under its own id');
  fs.rmSync(linked.live()); await T.removeKept(linked.projects, ID); assert.deepStrictEqual([await texts(linked, ID), await texts(linked, ID2)], [[], want]);
  // where the disk has no links, copies of them
  const noLink = (fn) => standIn('link', async () => { throw failing('EPERM'); }, fn, fs.promises), copied = pair(); await noLink(() => give(copied));
  assert.deepStrictEqual([await texts(copied, ID2), links(copied)], [want, 1]);
  // one zipped since they were listed
  const late = pair(), plain = path.join(late.dir, ID + '.jsonl.until-2026-12-11-2');
  const zipThen = async (real, d, ...a) => { const list = await real(d, ...a); if (d === late.dir) { fs.writeFileSync(plain + '.gz', zlib.gzipSync('three\n')); fs.rmSync(plain); } return list; };
  await standIn('readdir', zipThen, () => give(late), fs.promises); assert.deepStrictEqual(await texts(late, ID2), [want[0], want[1], ['-work/.jsonl.until-2026-12-11-2.gz', ['three']]]);
  // all of them or none: one that can't be had is an error
  const full = pair(); let n = 0; const room = async (real, ...a) => { if (++n === 3) throw failing('ENOSPC'); return real(...a); };
  await assert.rejects(noLink(() => standIn('copyFile', room, () => give(full), fs.promises)), { code: 'ENOSPC' }); assert.deepStrictEqual([await texts(full, ID2), (await texts(full, ID)).length], [[], 3]);
  await give(full, ID2, 'dddd'); assert.deepStrictEqual(await texts(full, 'dddd'), [], 'none to give: nothing');
  // and no file that is there is written over
  const taken = pair(); kept(taken, [[ID2 + '.jsonl.until-2026-12-11-2', 1, 'not a copy\n']]);
  await assert.rejects(give(taken), { code: 'EEXIST' }); assert.deepStrictEqual(await texts(taken, ID2), [['-work/.jsonl.until-2026-12-11-2', ['not a copy']]]);
});

test('the file that has what led to a message, when that went with a trim', async () => {
  const h = home(), s = big(), at = (i) => JSON.parse(s.lines[i]).uuid, ids = [s.cut - 1, s.cut, s.cut + 1, s.cut + 3, s.lines.length - 1, 0].map(at).concat('none');
  const said = async () => { const out = []; for (const id of ids) out.push(await T.leadTrimmed(h.live(), id)); return out; };
  write(h.live(), s.lines); assert.deepStrictEqual(await said(), ids.map(() => ''), 'all of it is there');
  const { part } = await trim(h), kept1 = [part, ...ids.slice(1).map(() => '')];
  assert.deepStrictEqual(await said(), kept1, 'the message the compaction keeps; not the compaction, what came after it, nor one that isn\'t in the session\'s own file');
  kept(h, [[ID + '.jsonl.until-2026-12-01', 22]]); assert.deepStrictEqual(await said(), kept1, 'the newest of its files has it');
  // in a copy a kept message hangs on nothing, and a sub-agent's compaction is none of the conversation's
  const lines = linesOf(h.live()), first = JSON.parse(lines[0]); first.parentUuid = null; const side = { type: 'system', subtype: 'compact_boundary', isSidechain: true, uuid: 'side', compactMetadata: {} };
  write(h.live(), [JSON.stringify(side), JSON.stringify(first), ...lines.slice(1)]); assert.deepStrictEqual(await said(), kept1);
});

test('a deleted session\'s parts go with it, unless a project has a session of its id still, or a copy of its file', async () => {
  const h = home(), before = path.join(h.projects, '-before'), others = [ID2 + '.jsonl.until-2026-12-10', 'notes.txt'];
  kept(h, [[ID + '.jsonl.until-2026-12-10', 13], [ID + '.jsonl.until-2026-12-11.gz', 12], [ID2 + '.jsonl.until-2026-12-10', 13], ['notes.txt', 0]]); kept(h, [[ID + '.jsonl.until-2026-12-01', 22]], { dir: before });
  const all3 = [names(h.dir), names(before)], away = path.join(h.projects, '-away');
  write(h.live(ID, '-copied'), ['{}']); await T.removeKept(h.projects, ID); assert.deepStrictEqual([names(h.dir), names(before)], all3, 'a copied project\'s: they are its parts too');
  const copied = path.join(h.projects, '-copied'); let made1 = ID + '.jsonl';
  fs.mkdirSync(path.join(copied, 'old', '2026'), { recursive: true });
  for (const as of [ID + '.jsonl.bak', ID + '.zip', ID + '-old.jsonl', `Copy of ${ID}.jsonl`, path.join('old', '2026', ID + '.jsonl')]) { fs.renameSync(path.join(copied, made1), path.join(copied, as)); made1 = as; await T.removeKept(h.projects, ID); assert.deepStrictEqual([names(h.dir), names(before)], all3, as); }
  // no project or folder that can't be read, where its own parts would be, nothing that Claude Code left of it and no stopped trim's file keeps them
  const leftOver = [ID, ...['.cast', '.ccr-tip.json', '.ccr-tip.json.tmp', '.ccr-tip.json.tmp.17', '.jsonl.next.tmp', '.precompact.json'].map((end) => ID + end)];
  fs.rmSync(path.join(h.projects, '-copied'), { recursive: true }); fs.symlinkSync(path.join(top, 'not-mounted'), away); fs.mkdirSync(path.join(before, ID)); for (const n of leftOver.slice(1)) fs.writeFileSync(path.join(before, n), '');
  await standIn('readdir', async (real, d, ...a) => { if (d === path.join(before, ID)) throw failing('EACCES'); return real(d, ...a); }, () => T.removeKept(h.projects, ID), fs.promises);
  assert.deepStrictEqual([names(h.dir), names(before)], [others, leftOver]); fs.unlinkSync(away);
  for (const [projects, id] of [[h.projects, '../' + ID2], [h.projects, ''], [path.join(top, 'none', 'projects'), ID2]]) await T.removeKept(projects, id);
  assert.deepStrictEqual(names(h.dir), others);
});

test('how big a session is, and what was trimmed off it, in words', () => {
  assert.deepStrictEqual([0, 1, 12 * 1024, 0.1 * MB - 1, 0.1 * MB + 1, 3.2 * MB, 10 * MB, 84.4 * MB, 1024 * MB].map((n) => T.sizeText(n)), ['0 KB', '1 KB', '12 KB', '103 KB', '0.1 MB', '3.2 MB', '10 MB', '84 MB', '1024 MB']);
  const [one, two] = [{ day: '2026-12-01' }, { day: '2026-12-08' }];
  assert.deepStrictEqual([[], [one], [one, two]].map((parts) => T.sizeText(21 * MB, parts)), ['21 MB', '21 MB, and 1 dated file up to 2026-12-01', '21 MB, and 2 dated files up to 2026-12-08']);
  assert.strictEqual(T.sizeText(undefined, [one]), '', 'no size told, nothing said');
});

test('tidying zips every part, once what is in the zip was read back', async () => {
  const h = home(), text = Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n') + '\n', other = path.join(h.projects, '-other'); write(h.live(), ['{}']); write(h.live(ID2), ['{}']); write(h.live(ID, '-other'), ['{}']);
  kept(h, [[ID + '.jsonl.until-2026-12-10', 13, text], [ID + '.jsonl.until-2026-12-11-2', 12], [ID2 + '.jsonl.until-2026-12-11', 12]]); kept(h, [[ID + '.jsonl.until-2026-12-09', 14]], { dir: other }); fs.chmodSync(path.join(h.dir, ID + '.jsonl.until-2026-12-10'), 0o640);
  const mask = process.umask(0o077); try { await T.tidy(h.projects); } finally { process.umask(mask); }
  assert.deepStrictEqual([names(h.dir), names(other)], [[ID + '.jsonl.until-2026-12-10.gz', ID + '.jsonl.until-2026-12-11-2.gz', ID2 + '.jsonl.until-2026-12-11.gz'], [ID + '.jsonl.until-2026-12-09.gz']]);
  const zip = path.join(h.dir, ID + '.jsonl.until-2026-12-10.gz');
  assert.strictEqual(zlib.gunzipSync(fs.readFileSync(zip)).toString('utf8'), text);
  assert.deepStrictEqual([fs.statSync(zip).mode & 0o777, fs.statSync(zip).mtimeMs], [0o640, NOW - 13 * DAY], 'read by whom it was, and as old');
  await T.tidy(h.projects); assert.strictEqual(names(h.dir).length, 3, 'and again changes nothing');
});

test('a zip that doesn\'t hold what the part does is thrown away', async () => {
  const h = home(), name = ID + '.jsonl.until-2026-12-10'; write(h.live(), ['{}']); kept(h, [[name, 13]]);
  await standIn('createReadStream', (real, f, ...a) => (f.endsWith('.gz.tmp') ? Readable.from([zlib.gzipSync('something else\n')]) : real(f, ...a)), () => T.tidy(h.projects));
  assert.deepStrictEqual(names(h.dir), [name]); assert.strictEqual(fs.readFileSync(path.join(h.dir, name), 'utf8'), name + '\n');
  // nor does one that stops half way leave anything
  await standIn('createReadStream', () => Readable.from((async function* () { yield Buffer.from(name); throw failing('EIO'); })()), () => T.tidy(h.projects)); assert.deepStrictEqual(names(h.dir), [name]);
});

test('a zip that is there already, as after two folders were put together by hand, is not written over', async () => {
  const h = home(), name = ID + '.jsonl.until-2026-12-10'; write(h.live(), ['{}']); kept(h, [[name, 13, 'one\n'], [name + '.gz', 13, 'another\n']]);
  await T.tidy(h.projects); assert.deepStrictEqual(names(h.dir).map((n) => [n, ...linesOf(path.join(h.dir, n))]), [[name, 'one'], [name + '.gz', 'another']]);
});

test('a part that changes while it is zipped, one another window is zipping and a link are left as they are', async () => {
  const h = home(), name = ID + '.jsonl.until-2026-12-10', part = path.join(h.dir, name); write(h.live(), ['{}']);
  kept(h, [[name, 13, Array.from({ length: 150000 }, (_, i) => `made-up line ${i} ${(i * 7919) % 10007}`).join('\n') + '\n']]);
  const more = setInterval(() => { if (fs.existsSync(part + '.gz.tmp')) { clearInterval(more); fs.appendFileSync(part, 'one more line\n'); } }, 1);
  await T.tidy(h.projects); clearInterval(more);
  assert.strictEqual(linesOf(part).at(-1), 'one more line', 'it was changed on the way');
  assert.deepStrictEqual(names(h.dir), [name], 'no zip, and nothing left of the try');
  const two = home(), link = path.join(two.dir, ID + '.jsonl.until-2026-12-01'), there = path.join(top, 'a-part'); write(two.live(), ['{}']); fs.writeFileSync(there, 'x\n'); fs.symlinkSync(there, link);
  kept(two, [[name, 13], [name + '.gz.tmp', 0, 'another window\'s']]); const was = names(two.dir); let tries = 0;
  await standIn('createWriteStream', (real, ...a) => { tries++; return real(...a); }, () => T.tidy(two.projects));
  assert.deepStrictEqual([names(two.dir), fs.readFileSync(path.join(two.dir, name + '.gz.tmp'), 'utf8'), tries], [was, 'another window\'s', 1], 'the link not even read');
});

test('parts whose session went on in another project\'s folder are put beside its file again', async () => {
  const h = home(), there = path.join(h.projects, '-tree'), part = (day) => `${ID}.jsonl.until-${day}`, texts = (dir) => Object.fromEntries(names(dir).map((n) => [n.slice(ID.length + 13), [linesOf(path.join(dir, n)).join(), (NOW - fs.statSync(path.join(dir, n)).mtimeMs) / DAY]]));
  write(h.live(ID, '-tree'), ['{}']); kept(h, [[part('2026-12-01.gz'), 22, 'one\n'], [part('2026-12-08'), 15, 'two\n'], [part('2026-12-08-2'), 15, 'three\n']]); kept(h, [[part('2026-12-10'), 13, 'four\n']], { dir: there });
  const four = { '2026-12-01.gz': ['one', 22], '2026-12-08.gz': ['two', 15], '2026-12-08-2.gz': ['three', 15], '2026-12-10.gz': ['four', 13] };
  await T.tidy(h.projects); assert.deepStrictEqual([names(h.dir), texts(there)], [[], four], 'under the names they had, as old as they were, and nothing left of the work');
  fs.renameSync(h.live(ID, '-tree'), h.live()); await T.tidy(h.projects); assert.deepStrictEqual([texts(h.dir), names(there)], [four, []], 'and back, as it leaves a worktree');
  // where its own file is in more than one, a copied project's say, or may be, as a project's folder can't be read, each stays where it is
  const off = path.join(h.projects, '-elsewhere'); fs.renameSync(h.live(), h.live(ID, '-tree')); fs.symlinkSync(path.join(top, 'not-mounted'), off); await T.tidy(h.projects); assert.deepStrictEqual([texts(h.dir), names(there)], [four, []]); fs.unlinkSync(off); fs.renameSync(h.live(ID, '-tree'), h.live());
  write(h.live(ID, '-tree'), ['{}']); write(h.live(ID, '-third'), ['{}']); fs.rmSync(h.live()); await T.tidy(h.projects); assert.deepStrictEqual([texts(h.dir), names(there)], [four, []]);
  fs.rmSync(h.live(ID, '-third')); write(h.live(), ['{}']); await T.tidy(h.projects); assert.deepStrictEqual([texts(h.dir), names(there)], [four, []]);
});

// 1.1.56 made more than one of a day, where a session wrote enough in it
test('of two that end on one day the number says which came first, also once one of them is put beside its session\'s file', async () => {
  const mine = `${ID}.jsonl.until-2026-12-08`;
  // the first one can't be put there: a link, say
  const apart = home(), linked = path.join(apart.dir, mine); write(apart.live(ID, '-tree'), ['{}']); kept(apart, [[mine + '-2', 15, 'two\n']]); fs.writeFileSync(path.join(top, 'one'), 'one\n'); fs.symlinkSync(path.join(top, 'one'), linked);
  await T.tidy(apart.projects); assert.deepStrictEqual([names(apart.dir), names(path.join(apart.projects, '-tree'))], [[mine], [mine + '-2.gz']]);
  assert.deepStrictEqual((await T.keptOf(apart.live(ID, '-tree'))).map((p) => linesOf(p.file).join()), ['one', 'two']);
});

test('a part that can\'t be put beside its session\'s file stays where it is, and none is written over', async () => {
  const name = `${ID}.jsonl.until-2026-12-08`, lock = `${ID}.jsonl.trim.tmp`;
  /** A session in one project's folder, and a part of it in another's. */
  const apart = (other = '-tree') => { const h = home(); h.there = path.join(h.projects, other); write(h.live(ID, other), ['{}']); kept(h, [[name, 15, 'one\n']]); return h; };
  // its name is taken there, zipped or not, whichever folder comes first: the next one
  for (const other of ['-tree', '-ztree']) for (const end of ['', '.gz']) {
    const h = apart(other); kept(h, [[name + end, 15, 'another\n']], { dir: h.there }); await T.tidy(h.projects);
    assert.deepStrictEqual([names(h.dir), names(h.there).map((n) => [n, ...linesOf(path.join(h.there, n))])], [[], [[name + '-2.gz', 'one'], [name + '.gz', 'another']]]);
  }
  // another window trims the session just then; the folder is on another disk
  const busy = apart(); kept(busy, [[lock, 0]], { dir: busy.there }); await T.tidy(busy.projects); assert.deepStrictEqual([names(busy.dir), names(busy.there)], [[name + '.gz'], [lock]]);
  const disk = apart(); await standIn('renameSync', (real, from, to) => { if (path.dirname(from) !== path.dirname(to)) throw failing('EXDEV'); real(from, to); }, () => T.tidy(disk.projects)); assert.deepStrictEqual([names(disk.dir), names(disk.there)], [[name + '.gz'], []]);
  // a link is the person's own arrangement
  const link = apart(), file = path.join(link.dir, name); fs.renameSync(file, path.join(top, 'linked-part')); fs.symlinkSync(path.join(top, 'linked-part'), file); await T.tidy(link.projects); assert.deepStrictEqual([names(link.dir), names(link.there)], [[name], []]);
});

test('the parts of a session that is gone from every project go a week after it was missed, and no others', async () => {
  const h = home(), before = path.join(h.projects, '-before'), gone = ID3 + '.jsonl.no-session'; for (const [id, project] of [[ID, '-a'], [ID, '-b'], [ID2, '-y'], [ID2, '-z']]) write(h.live(id, project), ['{}']);
  kept(h, [[ID + '.jsonl.until-2026-12-10.gz', 13], [ID2 + '.jsonl.until-2026-12-10.gz', 13], [ID3 + '.jsonl.until-2026-11-20.gz', 33], [ID3 + '.jsonl.until-2026-12-10.gz', 13]]); kept(h, [[ID3 + '.jsonl.until-2026-11-02.gz', 51]], { dir: before });
  const days = (n, more) => T.tidy(h.projects, { now: Date.now() + n * DAY, ...more }), all4 = names(h.dir), of = (id) => names(h.dir).filter((n) => n.startsWith(id));
  await days(0); assert.deepStrictEqual([names(h.dir), names(before)], [[...all4, gone].sort(), [gone, ID3 + '.jsonl.until-2026-11-02.gz']], 'missed today');
  await days(6.9); assert.strictEqual(of(ID3).length, 3, 'not yet');
  const back = ['-b', '-c'].map((p) => h.live(ID3, p)); for (const f of back) write(f, ['{}']); await days(8); assert.deepStrictEqual([names(h.dir), names(before)], [all4, [ID3 + '.jsonl.until-2026-11-02.gz']], 'it was back in time');
  for (const f of back) fs.rmSync(f); await days(9); assert.strictEqual(of(ID3).length, 3, 'missed again, from now');
  // one that the Agent SDK still knows is somewhere a later Claude Code keeps it; one that can't be asked about may be
  const asked = []; await days(16.1, { known: async (id) => { asked.push(id); return true; } }); await days(16.1, { known: async () => { throw new Error('no SDK'); } });
  assert.deepStrictEqual([of(ID3).length, [...new Set(asked)]], [3, [ID3]], 'and only of one missed for a week is it asked');
  await days(16.1, { known: async () => false }); assert.deepStrictEqual([names(h.dir), names(before)], [[ID + '.jsonl.until-2026-12-10.gz', ID2 + '.jsonl.until-2026-12-10.gz'], []], 'one session in the first projects, one in the last');
  kept(h, [[gone, 0]]); await days(0); assert.deepStrictEqual(names(h.dir), [ID + '.jsonl.until-2026-12-10.gz', ID2 + '.jsonl.until-2026-12-10.gz'], 'the word that one is gone goes too, once nothing is kept of it');
});

test('nor do they while anything else of the session is left: its folder, or a zip or a backup someone made of it', async () => {
  const h = home(), part = ID3 + '.jsonl.until-2026-12-10.gz', gone = ID3 + '.jsonl.no-session', weeks = async () => { for (const n of [0, 8, 16]) await T.tidy(h.projects, { now: Date.now() + n * DAY }); }; write(h.live(), ['{}']);
  for (const as of [...['.jsonl.gz', '.jsonl.2026-12-23', '.jsonl~', '.zip', '-old.jsonl', ' (copy).jsonl', '.precompact.json', ''].map((end) => ID3 + end), `Copy of ${ID3}.jsonl`]) for (const where of ['-work', '-other']) {
    const left = path.join(h.projects, where, as), folder = as === ID3; kept(h, [[part, 13]]); fs.mkdirSync(folder ? left : path.dirname(left), { recursive: true }); if (!folder) fs.writeFileSync(left, 'x');
    await weeks(); assert.deepStrictEqual(names(h.dir).filter((n) => n !== as), [part], `${as}, in ${where}`); fs.rmSync(left, { recursive: true });
  }
  // its file put away in a folder of the project's, however deep; and it may be in one that can't be read
  for (const [project, away] of [['-work', 'old'], ['-other', path.join('old', '2026')]]) {
    const old = path.join(h.projects, project, 'old'); kept(h, [[part, 13]]); kept(h, [[ID3 + '.jsonl', 13, '{}\n']], { dir: path.join(h.projects, project, away) });
    await weeks(); assert.deepStrictEqual(names(h.dir).filter((n) => n !== 'old'), [part], away); fs.rmSync(old, { recursive: true });
  }
  const old = path.join(h.dir, 'old'); fs.mkdirSync(old);
  await standIn('readdir', async (real, d, ...a) => { if (d === old || (a[0] && a[0].recursive)) throw failing('EACCES'); return real(d, ...a); }, weeks, fs.promises); assert.deepStrictEqual(names(h.dir), [part, 'old']); fs.rmdirSync(old);
  // the week is from when nothing was left of it, wherever it was till then
  await T.tidy(h.projects); assert.deepStrictEqual(names(h.dir), [gone, part]); await weeks(); assert.deepStrictEqual(names(h.dir), [], 'they go once nothing is');
});

test('no session is missed when the projects can\'t be read whole, or hold none', async () => {
  const part = ID3 + '.jsonl.until-2026-12-10.gz', gone = ID3 + '.jsonl.no-session', none = home(); kept(none, [[part, 13]]); await T.tidy(none.projects);
  fs.mkdirSync(path.join(none.dir, 'memory')); await T.tidy(none.projects); assert.deepStrictEqual(names(none.dir), [part, 'memory'], 'no session at all: a folder not mounted, say');
  const h = home(); write(h.live(), ['{}']); kept(h, [[part, 13]]);
  fs.symlinkSync(path.join(top, 'not-mounted'), path.join(h.projects, '-elsewhere')); await T.tidy(h.projects);
  assert.deepStrictEqual(names(h.dir), [part], 'a project kept on a disk that isn\'t there may hold it');
  fs.unlinkSync(path.join(h.projects, '-elsewhere')); fs.writeFileSync(path.join(h.projects, 'a-file'), ''); for (const empty of ['-a', '-z']) fs.mkdirSync(path.join(h.projects, empty));
  await T.tidy(h.projects); assert.deepStrictEqual(names(h.dir), [gone, part], 'a file among the projects is none, and one of them with a session is enough');
  await T.tidy(path.join(top, 'none', 'projects'));   // and no projects folder is no error
});

test('projects with nothing of ours in them are not looked through', async () => {
  const h = home(), read = []; write(h.live(), ['{}']); fs.mkdirSync(path.join(h.dir, ID)); kept(h, [['notes.until-2026-12-10', 13]]);
  const tidied = () => standIn('readdir', async (real, d, ...a) => { read.push(d); return real(d, ...a); }, () => T.tidy(h.projects), fs.promises);
  await tidied(); assert.deepStrictEqual(read, [h.projects, h.dir]);
  kept(h, [[ID + '.jsonl.until-2026-12-10.gz', 13]]); await tidied(); assert.ok(read.includes(path.join(h.dir, ID)));
});

test('a project deleted while the projects are read is no disk that is away', async () => {
  const h = home(), going = path.join(h.projects, '-going'), part = ID3 + '.jsonl.until-2026-12-10.gz'; write(h.live(), ['{}']); kept(h, [[part, 13]]);
  const goes = (what) => { fs.mkdirSync(going); return standIn('readdir', async (real, d, ...a) => { if (d === going) fs.rmSync(what, { recursive: true }); return real(d, ...a); }, () => T.tidy(h.projects), fs.promises); };
  await goes(going); assert.deepStrictEqual(names(h.dir), [ID3 + '.jsonl.no-session', part], 'the others say who is missing');
  await goes(h.projects); assert.strictEqual(fs.existsSync(h.projects), false, 'all of them gone, and no error');
});

test('what a stopped trim or zip left is cleared a day later, and nothing else', async () => {
  const h = home(), left = [ID + '.jsonl.trim.tmp', ID + '.jsonl.part.tmp', ID + '.jsonl.next.tmp', ID + '.jsonl.until-2026-12-10.gz.tmp', ID + '.jsonl.until-2026-12-10-2.gz.tmp'], others = [ID + '.jsonl.compact.tmp.17', ID + '.precompact.json.tmp', 'notes.tmp', 'notes.txt']; write(h.live(), ['{}']);
  kept(h, [...left, ...others].map((n) => [n, 40]));   // whatever date they were given: what counts is when they were
  await T.tidy(h.projects, { now: Date.now() + 0.9 * DAY }); assert.deepStrictEqual(names(h.dir), [...left, ...others].sort(), 'another window\'s, under way');
  await T.tidy(h.projects, { now: Date.now() + 1.1 * DAY }); assert.deepStrictEqual(names(h.dir), others.sort(), 'Claude Code\'s own, and the person\'s, are theirs');
});

test('the agent is told where the older parts are, when there are some', async () => {
  const h = home(), input = { session_id: ID, transcript_path: h.live(), source: 'compact' }; write(h.live(), ['{}']);
  assert.strictEqual(await T.told(input), '');
  kept(h, [[ID + '.jsonl.until-2026-12-10.gz', 13], [ID + '.jsonl.until-2026-12-14', 9]]);
  const text = await T.told(input);
  // the plain one is zipped within a day, while the agent goes by what it was told; and `gzip -dc` reads one on macOS too, where zcat doesn't
  for (const s of [h.live(), path.join(h.dir, ID + '.jsonl.until-2026-12-10.gz'), path.join(h.dir, ID + '.jsonl.until-2026-12-14'), 'within a day', 'gzip -dc', `ls ${h.projects}/*/${ID}.jsonl.until-*`]) assert.ok(text.includes(s), `${s} in: ${text}`);
  assert.ok(text.indexOf('2026-12-10') < text.indexOf('2026-12-14'), 'oldest first');
  for (const bad of [undefined, {}, { ...input, agent_id: 'a1' }, { ...input, session_id: ID2 }, { session_id: ID }, { transcript_path: h.live() }]) assert.strictEqual(await T.told(bad), '');
  // up to four are all named; of more, the first and the last
  const listed = async () => (await T.told(input)).split('\n').slice(1, -1), at = (day) => path.join(h.dir, `${ID}.jsonl.until-${day}`);
  kept(h, [[ID + '.jsonl.until-2026-12-02', 9], [ID + '.jsonl.until-2026-12-05', 9]]);
  assert.deepStrictEqual(await listed(), [at('2026-12-02'), at('2026-12-05'), at('2026-12-10.gz'), at('2026-12-14')]);
  kept(h, [[ID + '.jsonl.until-2026-12-01', 9]]);
  assert.deepStrictEqual(await listed(), [at('2026-12-01'), '(3 more)', at('2026-12-14')]);
});

// ---- a copy of a trimmed session, as the Agent SDK itself makes one (sessionStore.js), and what reads it
/** Runs `fn` with this Claude folder, and no other, the Agent SDK's. */
async function withSdk(h, fn) {
  const { CLAUDE_CONFIG_DIR: was } = process.env; process.env.CLAUDE_CONFIG_DIR = h.claude;
  try { return await fn(); } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; }
}
/** What was said in a session, as the hand-over to another agent has it, and what it used, as its token table does. */
const readBack = async (h, id) => ({ said: (await H.claudeThread(id, { claudeDir: h.claude })).map((m) => m.message.content.slice(0, 40)), used: { ...(await S.claudeSessionUsage(id, { claudeDir: h.claude })).main, thread: '' } });
/**
 * A session over both limits, whose compaction 9 days ago keeps a question and its answer (`kept`), or 'none', or, as Claude
 * Code's "Summarize from here" does, 'all' from the compaction before it up to them, with what came after in its summary.
 */
function withAnswer(keeps = 'answer') {
  const s = new Session(); s.work('the first words', 30, 8); const first = s.compact(20); s.work('the second stretch', 15, 6);
  s.kept = [s.say('a question', 14), s.say('its answer', 14, { type: 'assistant' })]; const { last } = s, uuids = { answer: s.kept, none: [], all: s.lines.slice(first).map((l) => JSON.parse(l).uuid) }[keeps];
  if (keeps === 'all') { s.work('in the summary', 12, 1); s.last = last; }
  s.cut = s.compact(9, { keeps: uuids.length ? { preservedMessages: { uuids, allUuids: uuids } } : {} }); s.work('since', 1, 8); return s;
}

test('a copy of a trimmed session is all of it, one of the copy too, and stays so when the first one is deleted', async () => {
  for (const [keeps, turns, day] of [['answer', 6, '2026-12-09'], ['none', 6, '2026-12-09'], ['all', 7, '2026-12-11']]) {
    const h = home(), s = withAnswer(keeps); write(h.live(), s.lines); const whole = await readBack(h, ID);
    assert.deepStrictEqual([whole.said.length, whole.used.turns], [10, turns], keeps); assert.ok(await trim(h)); assert.deepStrictEqual(await readBack(h, ID), whole, keeps);
    await withSdk(h, async () => {
      const { id: one } = await S.forkSession('claude', ID, { dir: '/work' }), { id: two } = await S.forkSession('claude', one, { dir: '/work' });
      assert.strictEqual(new Set([ID, one, two]).size, 3);
      for (const id of [one, two]) assert.deepStrictEqual(await readBack(h, id), whole, keeps);
      await S.deleteSession('claude', ID, { dir: '/work' }); assert.deepStrictEqual(fs.readdirSync(h.dir).sort(), [one, two].flatMap((id) => [`${id}.jsonl`, `${id}.jsonl.until-${day}`]).sort());
      for (const id of [one, two]) assert.deepStrictEqual(await readBack(h, id), whole);
    });
  }
});

test('a fork from an answer whose lead was trimmed off is refused, with where that is; from a later one it is as it was', async () => {
  const h = home(), s = withAnswer(), at = s.kept[1], fork = (upTo, id = ID) => S.forkSession('claude', id, { dir: '/work', upTo }); write(h.live(), s.lines);
  await withSdk(h, async () => {
    const early = (await fork(at)).id; assert.deepStrictEqual((await readBack(h, early)).said.slice(-2), ['a question', 'its answer'], 'before the trim');
    fs.rmSync(h.live(early)); const { part } = await trim(h), was = fs.readdirSync(h.dir);
    const words = (file) => ({ message: `What led to that answer was trimmed off this session's own file, and is in ${file}. Fork from a later answer, or fork the whole session in the Sessions list.` });
    await assert.rejects(fork(at), words(part)); assert.deepStrictEqual(fs.readdirSync(h.dir), was, 'and nothing was made');
    const { id } = await fork(s.last); assert.strictEqual((await readBack(h, id)).said.length, 10);
    // nor from the same answer in that copy, where it has an id of its own
    const copy = linesOf(h.live(id)).map((l) => JSON.parse(l)).find((o) => o.message && o.message.content === 'its answer').uuid;
    assert.notStrictEqual(copy, at); await assert.rejects(fork(copy, id), words(part.replace(ID, id)));
  });
});

test('a copy that can\'t be given what was trimmed off is not made', async () => {
  const h = home(), s = withAnswer(); write(h.live(), s.lines); await trim(h); const was = fs.readdirSync(h.dir), full = async () => { throw failing('ENOSPC'); };
  await withSdk(h, () => standIn('link', full, () => standIn('copyFile', full, () => assert.rejects(S.forkSession('claude', ID, { dir: '/work' }), { message: 'The copy could not be given what was trimmed off the session, so there is none: ENOSPC: made up' }), fs.promises), fs.promises));
  assert.deepStrictEqual(fs.readdirSync(h.dir), was);
  // deleted by another window while the copy is made, its dated files with it: what it had is known from before
  const other = home(); write(other.live(), withAnswer().lines); await T.trim(other.live(), ON, { now: NOW });
  const deleted = { getSessionInfo: async () => ({}), forkSession: async () => { for (const n of fs.readdirSync(other.dir)) fs.rmSync(path.join(other.dir, n)); write(other.live(ID2), ['{}']); return { sessionId: ID2 }; }, deleteSession: async (id) => fs.rmSync(other.live(id)) };
  await assert.rejects(S.forkSession('claude', ID, { dir: '/work', claudeDir: other.claude, sdk: deleted }), /so there is none: ENOENT/); assert.deepStrictEqual(fs.readdirSync(other.dir), []);
  // trimmed by another window while the copy is made, or put beside its file again: they are looked for once more after it
  const late = home(), tree = path.join(late.projects, '-tree'), days = async (id) => (await T.keptOf(late.live(id))).map((p) => [p.day, path.dirname(p.file)]); write(late.live(), withAnswer().lines); kept(late, [[ID + '.jsonl.until-2026-12-01.gz', 22]], { dir: tree });
  const under = { getSessionInfo: async () => ({}), forkSession: async () => { await trim(late); fs.renameSync(path.join(tree, ID + '.jsonl.until-2026-12-01.gz'), path.join(late.dir, ID + '.jsonl.until-2026-12-01.gz')); fs.copyFileSync(late.live(), late.live(ID2)); return { sessionId: ID2 }; } };
  await S.forkSession('claude', ID, { dir: '/work', claudeDir: late.claude, sdk: under }); assert.deepStrictEqual([await days(ID), await days(ID2)], [ID, ID2].map(() => [['2026-12-01', late.dir], ['2026-12-09', late.dir]]));
  // one of them gone by then, whichever it is: no copy
  kept(late, [[ID + '.jsonl.until-2026-12-09-2', 14]]); fs.rmSync(late.live(ID2)); await T.removeKept(late.projects, ID2); const had = fs.readdirSync(late.dir);
  for (const day of ['01.gz', '09-2']) {
    const part = path.join(late.dir, `${ID}.jsonl.until-2026-12-${day}`), text = fs.readFileSync(part), without = { getSessionInfo: async () => ({}), forkSession: async () => { fs.rmSync(part); write(late.live(ID2), ['{}']); return { sessionId: ID2 }; }, deleteSession: async (id) => fs.rmSync(late.live(id)) };
    await assert.rejects(S.forkSession('claude', ID, { dir: '/work', claudeDir: late.claude, sdk: without }), /so there is none: ENOENT/, day); fs.writeFileSync(part, text); assert.deepStrictEqual(fs.readdirSync(late.dir), had);
  }
  const none = { getSessionInfo: async () => undefined, forkSession: async () => undefined };
  assert.deepStrictEqual(await S.forkSession('claude', ID, { dir: '/work', claudeDir: h.claude, sdk: none }), { id: undefined, title: '' }); assert.deepStrictEqual(fs.readdirSync(h.dir), was, 'nor are parts for a copy there isn\'t');
});

// ---- a tab's process (claudeAgent.js)
/** A tab's agent going on with the made-up session, with a stand-in for the Agent SDK that starts no claude: the options it was given, and what the session's file was then. */
async function tab(h, opts = {}) {
  const seen = { options: null, size: 0, events: [] }, size = () => { try { return fs.statSync(h.live(opts.resume || ID)).size; } catch (_) { return 0; } };
  const query = (q) => { seen.options = q.options; seen.size = size(); return { async* [Symbol.asyncIterator]() { /* it ends at once */ } }; };
  const agent = new ClaudeAgent({ cwd: '/work', resume: ID, env: { CLAUDE_CONFIG_DIR: h.claude }, emit: (e) => seen.events.push(e), askPermission: async () => ({ decision: 'deny' }), trim: { config: () => ON }, sdk: { query }, ...opts });
  await agent.done;
  const { env, hooks = {} } = seen.options || { env: {} };
  return { ...seen, gc: env.CLAUDE_CODE_TRANSCRIPT_LOCAL_GC, hooks, notes: seen.events.filter((e) => e.kind === 'note' || e.kind === 'error') };
}
const recent = (id = ID) => big({ id, now: Date.now() }).lines;   // dated from this computer's clock, as the tab goes by it

test('a tab going on with an old big session has it trimmed before its process starts, and says so', async () => {
  const h = home(); write(h.live(), recent()); const was = fs.statSync(h.live()).size;
  const t = await tab(h), [part] = names(h.dir);
  assert.strictEqual(names(h.dir).length, 1); assert.ok(t.size > 0 && t.size < was - 5 * MB, 'small already as the process starts');
  assert.strictEqual(t.gc, '0', 'Claude Code\'s own cut, which keeps nothing, is off');
  assert.strictEqual(t.notes.length, 1); assert.strictEqual(t.notes[0].level, undefined);
  assert.strictEqual(t.notes[0].text, `This session's transcript was ${Math.round(was / MB)} MB and is now ${Math.round(t.size / MB)} MB. What was said up to ${part.slice(-10)} is in ${path.join(h.dir, part)}`);
});

test('its agent is told where the older part is: with the first message after the trim, and after each compaction', async () => {
  const h = home(); write(h.live(), recent()); const t = await tab(h), [part] = names(h.dir), input = { session_id: ID, transcript_path: h.live() };
  assert.deepStrictEqual(Object.keys(t.hooks).sort(), ['SessionStart', 'UserPromptSubmit']);
  const [{ matcher, hooks: [compacted] }] = t.hooks.SessionStart, [{ hooks: [sent] }] = t.hooks.UserPromptSubmit;
  assert.strictEqual(matcher, 'compact');
  const of = (r) => r.hookSpecificOutput && [r.hookSpecificOutput.hookEventName, r.hookSpecificOutput.additionalContext.includes(path.join(h.dir, part))];
  assert.deepStrictEqual(of(await sent(input)), ['UserPromptSubmit', true]);
  assert.deepStrictEqual(await sent(input), {}, 'and not with the next one');
  for (let i = 0; i < 2; i++) assert.deepStrictEqual(of(await compacted(input)), ['SessionStart', true]);
  assert.deepStrictEqual(await compacted({ ...input, agent_id: 'a1' }), {}, 'a sub-agent is told nothing');
});

test('the next process on it has nothing to trim: its agent is told after a compaction only', async () => {
  const h = home(); write(h.live(), recent()); await tab(h); const { size } = fs.statSync(h.live());
  const t = await tab(h);
  assert.deepStrictEqual([t.size, t.notes, Object.keys(t.hooks), t.gc], [size, [], ['SessionStart'], '0']);
  const off = await tab(h, { trim: { config: () => ({ ...ON, enabled: false }) } });
  assert.deepStrictEqual([Object.keys(off.hooks), off.gc], [['SessionStart'], undefined], 'nor does switching it off hide what was moved');
});

test('a tab whose session is new, a copy, under the size or in no file starts as before', async () => {
  const h = home(); write(h.live(), recent()); write(h.live(ID2), big({ id: ID2, now: Date.now(), pads: [8, 1, 1, 1] }).lines);
  const { size } = fs.statSync(h.live());
  for (const [opts, gc, why] of [[{ trim: undefined }, undefined, 'not asked for'], [{ trim: { config: () => ({ ...ON, enabled: false }) } }, undefined, 'switched off'],
    [{ resume: undefined }, '0', 'a new session'], [{ fork: true }, '0', 'a copy, under an id of its own'], [{ resume: ID2 }, '0', 'under the size'], [{ resume: ID3 }, '0', 'in no file']]) {
    const t = await tab(h, opts); assert.deepStrictEqual([t.gc, t.hooks, t.notes], [gc, {}, []], why);
  }
  assert.strictEqual(fs.statSync(h.live()).size, size); assert.deepStrictEqual(names(h.dir), []);
});

test('Claude Code\'s own switch, if this window was given it, counts for nothing while this is on', async () => {
  const h = home(), env = { CLAUDE_CONFIG_DIR: h.claude, CLAUDE_CODE_TRANSCRIPT_LOCAL_GC: '1' };
  assert.strictEqual((await tab(h, { env, resume: undefined })).gc, '0');
  assert.strictEqual((await tab(h, { env, resume: undefined, trim: { config: () => ({ ...ON, enabled: false }) } })).gc, '1', 'with this off it is the person\'s own');
});

test('the session is found in whichever project has it, in the Claude folder the tab\'s process uses', async () => {
  const h = home(), other = home(); write(h.live(ID, '-somewhere-else'), recent()); write(other.live(), recent());
  await tab(h, { cwd: h.claude, env: { CLAUDE_CONFIG_DIR: path.join('..', path.basename(h.claude)) } });   // from the tab's own folder
  assert.deepStrictEqual([names(path.join(h.projects, '-somewhere-else')).length, names(h.dir), names(other.dir)], [1, [], []]);
});

test('its hooks go beside the secret check\'s', async () => {
  const h = home(); write(h.live(), recent());
  const toolCheck = { config: () => ({ enabled: false }), held: async () => [] }, alone = await tab(h, { trim: undefined, toolCheck }), t = await tab(h, { toolCheck });
  const many = (hooks, k) => (hooks[k] || []).length;
  assert.ok(many(alone.hooks, 'PreToolUse')); assert.strictEqual(many(t.hooks, 'SessionStart'), many(alone.hooks, 'SessionStart') + 1);
  for (const k of Object.keys(alone.hooks)) if (!/^(SessionStart|UserPromptSubmit)$/.test(k)) assert.strictEqual(many(t.hooks, k), many(alone.hooks, k), k);
});

test('a transcript that can\'t be trimmed is said in the tab, which goes on all the same', async () => {
  const h = home(); write(h.live(), recent()); const { size } = fs.statSync(h.live());
  const t = await standIn('openSync', (real, f, ...a) => { if (String(f).endsWith('.trim.tmp')) throw failing('EACCES'); return real(f, ...a); }, () => tab(h));
  assert.deepStrictEqual([t.size, t.notes.length, t.notes[0].level, t.hooks], [size, 1, 'warn', {}]);
  assert.strictEqual(t.notes[0].text, 'This session\'s transcript could not be trimmed: EACCES: made up. Nothing in it is lost.');
});

test('a mode, a model, an effort or a Stop picked while the transcript is trimmed counts for the process that starts', async () => {
  /** A tab's agent, given what `during` does to it before there is a process, and Claude Code's word on its turns after. */
  const go = async (during, said = [], first = 'go on') => {
    const h = home(); write(h.live(), recent()); const seen = { stops: 0 };
    const query = ({ options }) => {
      seen.options = options;
      return { interrupt: async () => { seen.stops++; }, async* [Symbol.asyncIterator]() { for (const state of said) { yield { type: 'system', subtype: 'session_state_changed', state }; await new Promise(setImmediate); } } };
    };
    const agent = new ClaudeAgent({ cwd: '/work', resume: ID, permissionMode: 'bypassPermissions', model: 'opus', effort: 'high', env: { CLAUDE_CONFIG_DIR: h.claude }, emit: () => {}, askPermission: async () => ({}), trim: { config: () => ON }, sdk: { query } });
    if (first) agent.send(first); await new Promise(setImmediate); assert.strictEqual(seen.options, undefined, 'no process yet'); during(agent); await agent.done;
    return { mode: seen.options.permissionMode, model: seen.options.model, effort: seen.options.effort, bypass: !!seen.options.allowDangerouslySkipPermissions, stops: seen.stops };
  };
  const was = { mode: 'bypassPermissions', model: 'opus', effort: 'high', bypass: true, stops: 0 };
  assert.deepStrictEqual(await go(() => {}, ['running', 'idle']), was);
  assert.deepStrictEqual(await go((a) => { a.setPermissionMode('plan'); a.setModel('sonnet'); a.setEffort('low'); }), { mode: 'plan', model: 'sonnet', effort: 'low', bypass: false, stops: 0 });
  assert.deepStrictEqual(await go((a) => { a.setModel(''); a.setEffort(''); }), { ...was, model: undefined, effort: undefined }, 'back to the default');
  // Stop: the turn it was for is stopped as it starts, and only that one; with nothing sent there is none to stop
  assert.deepStrictEqual(await go((a) => { a.interrupt(); }, ['running', 'idle', 'running', 'idle']), { ...was, stops: 1 });
  assert.deepStrictEqual(await go((a) => { a.interrupt(); a.send('go on'); }, ['running', 'idle'], ''), was);
});

test('a tab closed while its transcript is trimmed starts no process', async () => {
  const h = home(); write(h.live(), recent()); const seen = [];
  const agent = new ClaudeAgent({ cwd: '/work', resume: ID, env: { CLAUDE_CONFIG_DIR: h.claude }, emit: (e) => seen.push(e.kind), askPermission: async () => ({}), trim: { config: () => ON }, sdk: { query: () => { throw new Error('started'); } } });
  agent.dispose(); await agent.done;
  assert.deepStrictEqual(seen.filter((k) => k !== 'note'), ['busy']);
});
