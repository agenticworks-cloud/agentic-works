'use strict';
// The proof that a session goes on the same from a trimmed transcript (note 280): how Claude Code reads one is its own
// affair, read in its program and not documented, so a newer one could do it otherwise. The bundled one is run by the tab's
// own agent, with a stand-in for the API, a made-up key and a home of the test's, in a network namespace with only loopback
// (trimTranscriptsNet.js). Skipped where that can't be had.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { sdkClaude } = require('../src/binaries');

function why() {
  if (!sdkClaude()) return 'the bundled claude program is not installed (node_modules/@anthropic-ai/claude-agent-sdk-<platform>)';
  if (spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' }).status !== 0) return 'no network namespace of its own can be made here (`unshare -rn`)';
  if (!['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip'].some((p) => fs.existsSync(p))) return 'no `ip` program to bring up loopback in it';
  return false;
}
const skip = why(), MB = 1024 * 1024;
let seen = null;

test.before(() => {
  if (skip) return;
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-trim-live-')), home = path.join(top, 'home'), cwd = path.join(top, 'proj');
  fs.mkdirSync(home, { mode: 0o700 }); fs.mkdirSync(cwd);
  // nothing of this process's environment but where programs are: no key, and no Claude folder
  const r = spawnSync('unshare', ['-rn', process.execPath, path.join(__dirname, 'trimTranscriptsNet.js')], { input: JSON.stringify({ home, cwd }), encoding: 'utf8', timeout: 150000, maxBuffer: 256 * MB, env: { PATH: process.env.PATH, HOME: home, TMPDIR: os.tmpdir() } });
  if (r.status !== 0) throw new Error(`the run failed (${r.status}${r.signal ? ` ${r.signal}` : ''}): ${r.stderr.slice(-2000)}`);
  seen = JSON.parse(r.stdout);
});

const TOLD = /(UserPromptSubmit|SessionStart) hook additional context: (Agentic Works keeps the older part of this session's transcript apart\.[^]*?: ls \S+\.jsonl\.until-\*)\n*/g;
/** A request as it would be without the word to the agent, and wherever the part of it that the API caches ends. */
const bare = ([system, messages]) => JSON.stringify([system, messages.map(({ role, content }) => ({
  role, content: (typeof content === 'string' ? [{ type: 'text', text: content }] : content).map(({ cache_control: _, ...b }) => (b.text ? { ...b, text: b.text.replace(TOLD, '') } : b)).filter((b) => b.type !== 'text' || b.text),
})).filter((m) => m.content.length)]);
/** By which hook the agent was told of its older parts in a request, and that it was of all of them. */
const toldIn = (request) => [...JSON.stringify(request).matchAll(new RegExp(TOLD.source.replaceAll('\\n', '(?:\\\\n)'), 'g'))].map((m) => [m[1], seen.kept.parts.every((p) => m[2].includes(p))]);

test('the agent is sent the same from the trimmed transcript as from the whole one: going on, compacting, and after that', { skip }, () => {
  assert.deepStrictEqual([seen.made, seen.plain.notes], [[], []], 'nothing went wrong');
  assert.strictEqual(seen.plain.requests.length, 3); assert.strictEqual(seen.trimmed.requests.length, 3);
  const text = seen.plain.requests.map((r) => JSON.stringify(r));
  assert.match(text[0], /SUMMARY.*DO-SAY since then.*DO-SAY gone on with/); assert.match(text[2], /SUMMARY 1002.*DO-SAY after one more compaction/, 'as it should be: from the summary on');
  for (const [i, r] of seen.trimmed.requests.entries()) assert.ok(bare(r) === bare(seen.plain.requests[i]), `request ${i + 1}`);
  assert.deepStrictEqual([seen.plain.id, seen.trimmed.id], [seen.id, seen.id], 'under the same id');
  assert.deepStrictEqual(seen.trimmed.kinds, [...seen.plain.kinds, 'note'].sort(), 'and the tab sees no more of it than the note');
});

test('it is told of the older part with the first message, and after the compaction', { skip }, () => {
  assert.deepStrictEqual(seen.plain.requests.flatMap(toldIn), []);
  assert.deepStrictEqual([toldIn(seen.trimmed.requests[0]), toldIn(seen.trimmed.requests[2])], [[['UserPromptSubmit', true]], [['SessionStart', true]]]);
});

test('no line is lost, and Claude Code\'s own cut stays off, though this window has its switch on', { skip }, () => {
  const { parts, older, start, rest } = seen.kept;
  assert.strictEqual(parts.length, 1); assert.ok(older > 20, `${older} lines moved`);
  assert.deepStrictEqual({ start, rest }, { start: true, rest: true }, 'the dated file is the start of it, and the session\'s own file has all that follows, after one more compaction too');
  assert.strictEqual(seen.trimmed.notes.length, 1); assert.ok(seen.trimmed.notes[0].endsWith(parts[0]), seen.trimmed.notes[0]);
  assert.ok(seen.size.was > 10 * MB && seen.size.is < 6 * MB, `from ${seen.size.was} to ${seen.size.is} bytes`);
});

test('the next process has nothing to trim, and the agent isn\'t told again', { skip }, () => {
  assert.deepStrictEqual([seen.next.id, seen.next.notes, seen.next.requests.length], [seen.id, [], 1]);
  assert.deepStrictEqual(toldIn(seen.next.requests[0]), [['SessionStart', true]], 'once, from the last compaction');
});

test('the tab reads the same conversation back', { skip }, () => {
  assert.ok(seen.before.length > 5); assert.deepStrictEqual(seen.after, seen.before);
});

test('a copy of the trimmed session goes on as one of the whole session does, and all that was said is in it', { skip }, () => {
  const [whole, trimmed] = seen.copied; assert.deepStrictEqual([whole.notes, trimmed.notes, whole.requests.length, trimmed.requests.length], [[], [], 1, 1]);
  assert.match(JSON.stringify(whole.requests), /SUMMARY.*DO-SAY since then.*DO-SAY gone on with in a copy/); assert.ok(bare(trimmed.requests[0]) === bare(whole.requests[0]), 'the agent is sent the same');
  assert.match(whole.said[0], /DO-SAY the very first words/); assert.deepStrictEqual(trimmed.said, whole.said);
});
