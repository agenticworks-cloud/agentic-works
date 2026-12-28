'use strict';
// Which Claude Code session made a PR (src/prSessions.js), against made-up records in a throwaway projects folder. No real ~/.claude.
// a run that stops before it prints 'PR SESSIONS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib');
const P = require('../src/prSessions');

const URL = 'https://github.com/seanahn/kestrel/pull/12';
const DAY = 86400000;
const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'perch-prsessions-'));
/** A session's record: one JSON entry a line, as Claude Code writes them; `ageDays` sets how long ago it was last written. */
function record(root, project, id, entries, ageDays = 0) {
  const dir = path.join(root, project); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, id + '.jsonl');
  fs.writeFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  const t = (Date.now() - ageDays * DAY) / 1000; fs.utimesSync(file, t, t);
  return file;
}
const at = (m) => new Date(Date.UTC(2026, 10, 19, 10, m)).toISOString();
const say = (m, text, cwd = '/w/kestrel') => ({ type: 'user', timestamp: at(m), cwd, message: { role: 'user', content: text } });
const told = (m, text, cwd = '/w/kestrel') => ({ type: 'assistant', timestamp: at(m), cwd, message: { role: 'assistant', content: [{ type: 'text', text }] } });
const call = (m, id, command, name = 'Bash') => ({ type: 'assistant', timestamp: at(m), cwd: '/w/kestrel', message: { content: [{ type: 'tool_use', id, name, input: { command } }] } });
const result = (m, id, content, cwd = '/w/kestrel') => ({ type: 'user', timestamp: at(m), cwd, message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, toolUseResult: { stdout: typeof content === 'string' ? content : '' } });
/** Claude Code's own note that a session worked on a PR (made it, pushed to it, commented on it): it names no folder. */
const link = (m, url = URL) => ({ type: 'pr-link', sessionId: 'x', prNumber: Number(url.split('/').pop()), prUrl: url, prRepository: 'seanahn/kestrel', timestamp: at(m) });

(async () => {
  // ---- the URL, taken apart; nothing else is a PR
  assert.deepStrictEqual(P.parsePrUrl(URL), { url: URL, owner: 'seanahn', repo: 'kestrel', n: 12, ref: 'seanahn/kestrel#12' });
  assert.deepStrictEqual(P.parsePrUrl('https://github.com/example-org/example-repo/pull/4501').ref, 'example-org/example-repo#4501');
  for (const bad of [undefined, 42, '', 'http://github.com/a/b/pull/1', 'https://github.com/a/b/pull/1/files', 'https://github.com/a/b/pull/1#x', 'https://github.com/a/b/issues/1', 'https://gitlab.com/a/b/pull/1', 'https://github.com/a/b/pull/0', ' https://github.com/a/b/pull/1', 'https://github.com/a/pull/1'])
    assert.strictEqual(P.parsePrUrl(bad), null, String(bad));
  // a mention of …/pull/12 is not one of …/pull/123
  assert.strictEqual(P.mentions('see https://github.com/seanahn/kestrel/pull/123 now', URL), false);
  assert.strictEqual(P.mentions('x https://github.com/seanahn/kestrel/pull/123 and https://github.com/seanahn/kestrel/pull/12.', URL), true);

  // ---- the session whose `gh pr create` printed it wins, though another mentioned it, or was linked to it, earlier
  {
    const root = mk();
    record(root, '-w-other', 'aaaa1111-early-link', [say(1, 'look at ' + URL), told(2, 'ok'), link(2)], 1);
    record(root, '-w-kestrel', 'bbbb2222-maker', [
      say(3, 'open a PR'),
      told(3, 'A push, then gh pr create.'),
      call(4, 'toolu_1', 'git push -u origin feat && gh pr create --title x --body y'),
      result(5, 'toolu_1', 'remote: ...\n' + URL + '\n'),
      told(6, 'Opened ' + URL),
    ], 2);
    // a Bash call that only lists PRs does not make one; nor does a tool other than Bash running the words
    record(root, '-w-kestrel', 'cccc3333-viewer', [call(0, 'toolu_2', 'gh pr list'), result(0, 'toolu_2', URL), call(0, 'toolu_3', 'gh pr create', 'Task'), result(0, 'toolu_3', [{ type: 'text', text: URL }])], 0);
    assert.deepStrictEqual(await P.findPrSession(URL, { root }), { id: 'bbbb2222-maker', cwd: '/w/kestrel', file: path.join(root, '-w-kestrel', 'bbbb2222-maker.jsonl'), created: true });
  }

  // ---- two that made it, a session and a copy of it that went on, say: by when each first made it (asked again, gh gives
  // the address there is), not by when it was linked; at one time, the one written to last, whichever is read first
  {
    const root = mk(), made = (m, id) => [call(m - 1, id, 'gh pr create'), result(m, id, URL)];
    const first = [...made(5, 'toolu_1'), ...made(8, 'toolu_3'), link(9)];
    record(root, '-w', 'made-first', first, 2);
    record(root, '-w', 'made-next', made(6, 'toolu_2'), 0);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'made-first');
    record(root, '-w', 'the-copy', made(5, 'toolu_1'), 1);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'the-copy');
    record(root, '-w', 'made-first', first, 0);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'made-first');
  }

  // ---- a mention is not a making (Sean, 2026-12-27: Ask on another's PR opened the chat that had first named it): said,
  // read, or listed by a tool, by one session or several, it finds none
  {
    const root = mk();
    record(root, '-w-a', 'named-it', [say(1, 'merged? ' + URL), told(2, 'not yet: ' + URL)]);
    record(root, '-w-b', 'read-it', [call(3, 'toolu_4', 'gh pr view 12 --json url'), result(4, 'toolu_4', URL), call(5, 'toolu_5', 'gh pr create --help'), result(6, 'toolu_5', 'usage: gh pr create'), told(7, 'see ' + URL)]);
    // read by a call in the very message that speaks of making one
    const both = call(8, 'toolu_8', 'gh pr view 12 --json url'); both.message.content.unshift({ type: 'text', text: 'If there is none yet, gh pr create is next.' });
    record(root, '-w-c', 'spoke-of-it', [both, result(9, 'toolu_8', URL)]);
    assert.strictEqual(await P.findPrSession(URL, { root }), null);
  }

  // ---- with none that made it seen here, the session Claude Code linked to it first, by the link's time, not the file's
  {
    const root = mk();
    record(root, '-w-a', 'late', [say(20, 'hi', '/w/a'), link(30)], 0);
    record(root, '-w-b', 'early', [say(0, 'hello', '/w/b'), link(10), link(11), say(12, 'and on', '/w/b2'), link(40)], 5);   // written again and again while the session goes on
    record(root, '-w-c', 'mention', [say(1, 'see ' + URL)]);
    record(root, '-w-d', 'other-pr', [say(1, 'see ' + URL), link(2, URL + '3')]);   // …/pull/123
    record(root, '-w-e', 'quoted', [say(1, JSON.stringify(link(1)))]);   // a link's words in a message are no link
    assert.deepStrictEqual(await P.findPrSession(URL, { root }), { id: 'early', cwd: '/w/b', file: path.join(root, '-w-b', 'early.jsonl'), created: false }, 'a link names no folder: the one the session began in');
    // a result given as blocks of text counts as the result, as Claude Code keeps some
    record(root, '-w-c', 'blocks', [call(40, 'toolu_9', 'gh pr create --fill'), { type: 'user', timestamp: at(41), cwd: '/w/c', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_9', content: [{ type: 'text', text: URL }] }] } }], 0);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'blocks');
    // and so does one too long for the message, which then says where it is: the whole of it is kept beside the message
    record(root, '-w-c', 'long-answer', [call(38, 'toolu_10', 'gh pr create --fill'), { ...result(39, 'toolu_10', 'Output too large. Full output saved to a file.'), toolUseResult: { stdout: 'remote: ...\n' + URL } }], 0);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'long-answer');
  }

  // ---- made with a GitHub tool instead of gh: its answer names the PR
  {
    const root = mk();
    record(root, '-w-a', 'linked', [link(0)]);
    record(root, '-w-b', 'by-tool', [call(3, 'toolu_6', undefined, 'mcp__github__create_pull_request'), result(4, 'toolu_6', [{ type: 'text', text: JSON.stringify({ number: 12, html_url: URL }) }])]);
    record(root, '-w-c', 'read-by-tool', [call(1, 'toolu_7', undefined, 'mcp__github__get_pull_request'), result(2, 'toolu_7', [{ type: 'text', text: JSON.stringify({ number: 12, html_url: URL }) }])]);
    record(root, '-w-d', 'reviewed-by-tool', [call(1, 'toolu_8', undefined, 'mcp__github__create_pull_request_review'), result(2, 'toolu_8', [{ type: 'text', text: JSON.stringify({ html_url: URL + '#pullrequestreview-7' }) }])]);
    const r = await P.findPrSession(URL, { root });
    assert.deepStrictEqual([r.id, r.created], ['by-tool', true]);
  }

  // ---- records last written more than 30 days ago are passed over
  {
    const root = mk();
    record(root, '-w', 'old-maker', [call(1, 't', 'gh pr create'), result(2, 't', URL)], 31);
    assert.strictEqual(await P.findPrSession(URL, { root }), null, 'only an old record has it');
    record(root, '-w', 'recent', [link(50)], 29);
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'recent');
  }

  // ---- no match; nothing to search; not a PR URL; lines that are not JSON; a sub-agent's record is not a session
  {
    const root = mk();
    record(root, '-w', 'unrelated', [link(1, 'https://github.com/seanahn/kestrel/pull/120')]);
    fs.appendFileSync(path.join(root, '-w', 'unrelated.jsonl'), 'not json ' + URL + '\n');
    fs.mkdirSync(path.join(root, '-w', 'unrelated', 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(root, '-w', 'unrelated', 'subagents', 'agent-x.jsonl'), JSON.stringify(link(1)) + '\n');
    assert.strictEqual(await P.findPrSession(URL, { root }), null);
    assert.strictEqual(await P.findPrSession(URL, { root: path.join(root, 'missing') }), null);
    assert.strictEqual(await P.findPrSession('https://example.com/x', { root }), null);
    fs.appendFileSync(path.join(root, '-w', 'unrelated.jsonl'), JSON.stringify(link(2)) + '\n');
    assert.strictEqual(((await P.findPrSession(URL, { root })) || {}).id, 'unrelated', 'what comes after a line that is not JSON is read');
  }

  // ---- a long record is read a line at a time: the URL far down a large file is found
  {
    const root = mk(), dir = path.join(root, '-w'); fs.mkdirSync(dir);
    const filler = JSON.stringify(say(0, 'x'.repeat(4000))) + '\n';
    fs.writeFileSync(path.join(dir, 'big.jsonl'), filler.repeat(3000) + JSON.stringify(link(5)) + '\n');   // ~12 MB
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'big');
  }

  // ---- a session's record by its id (perch.openPrSession): the file given, when it is that session's, else found by name
  {
    const root = mk(), elsewhere = mk();
    const file = record(root, '-w-kestrel', 'dddd4444-origin', [{ type: 'summary', summary: 'x' }, { type: 'system', cwd: '' }, { type: 'system', cwd: 7 }, say(1, 'hi', '/w/origin'), say(2, 'again', '/w/later')]);
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root }), file, 'found under a project folder');
    const copy = path.join(elsewhere, 'dddd4444-origin.jsonl'); fs.copyFileSync(file, copy);
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root, given: copy }), copy, 'the file given, when it exists');
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root, given: path.join(elsewhere, 'missing.jsonl') }), file, 'a missing file: found by name');
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root, given: path.join(elsewhere, 'other.jsonl') }), file, "another session's file is not this one's");
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root, given: 'dddd4444-origin.jsonl' }), file, 'a relative path is not taken');
    for (const bad of [undefined, '', 'nope', '../-w-kestrel/dddd4444-origin', '-w-kestrel/dddd4444-origin', '.'])
      assert.strictEqual(P.sessionFile(bad, { root }), null, String(bad));
    assert.strictEqual(P.sessionFile('dddd4444-origin', { root: path.join(root, 'missing') }), null);
    // the folder it runs in: the one its record is filed under, however far into it that is first named, as Claude Code
    // moves the record of a session that moves into a worktree. Filed under none of those it names (a long path's
    // folder has a name cut short): the first
    assert.strictEqual(await P.recordedCwd(file), '/w/origin');
    const wentTo = (...cwds) => cwds.map((cwd, i) => say(i, 'hi', cwd));
    assert.strictEqual(await P.recordedCwd(record(root, '-w-origin', 'elsewhere', wentTo('/w/origin', '/w/later'))), '/w/origin');
    assert.strictEqual(await P.recordedCwd(record(root, '-w-repo--trees-a-b', 'moved', wentTo('/w/origin', '/w/later', '/w/repo/.trees/a_b', '/w/later'))), '/w/repo/.trees/a_b');
    assert.strictEqual(await P.recordedCwd(record(root, '-w', 'nocwd', [{ type: 'summary', summary: 'x' }])), '');
    assert.strictEqual(await P.recordedCwd(path.join(root, 'missing.jsonl')), '', 'unreadable: no folder');
    // and when it began: the time of its first entry that has one
    assert.strictEqual(await P.sessionBegan(file), Date.parse(at(1)));
    assert.strictEqual(await P.sessionBegan(record(root, '-w', 'odd-times', [{ timestamp: 'soon' }, { timestamp: 7 }, { note: 'the "timestamp" of nothing' }, say(9, 'hi')])), Date.parse(at(9)));
    assert.strictEqual(await P.sessionBegan(record(root, '-w', 'notime', [{ type: 'summary', summary: 'x' }])), null);
    assert.strictEqual(await P.sessionBegan(path.join(root, 'missing.jsonl')), null, 'unreadable: not known');
  }

  // ---- a trimmed record (note 280): its older parts, in dated files in whichever project's folder, are read with it, and the
  // answer is the record itself
  {
    const root = path.join(mk(), 'projects'), older = path.join(root, '-w-kestrel'), moved = path.join(root, '-w-before'); fs.mkdirSync(moved, { recursive: true });
    const ID = 'eeeeeeee-5555-4222-8333-444444444444', gone = 'dddddddd-7777-4222-8333-444444444444';
    const part = (name, entries) => { const text = entries.map((e) => JSON.stringify(e)).join('\n') + '\n', f = path.join(name.includes('-17') ? moved : older, name); fs.writeFileSync(f, name.endsWith('.gz') ? zlib.gzipSync(text) : text); return f; };
    const file = record(root, '-w-kestrel', ID, [say(30, 'was ' + URL + ' merged?', '/w/kestrel/sub')], 1);
    record(root, '-w-other', 'ffff6666-early', [link(3)]);
    const zipped = [part(ID + '.jsonl.until-2026-11-17.gz', [{ type: 'summary', summary: 'x' }, say(1, 'open a PR', '/w/began')]), part(ID + '.jsonl.until-2026-11-18.gz', [call(4, 't', 'gh pr create'), result(5, 't', URL)])];
    part(ID + '.jsonl.until-2026-11-19', [say(10, 'and then', '/w/later')]);
    part(gone + '.jsonl.until-2026-11-19', [call(0, 't', 'gh pr create'), result(0, 't', URL)]);   // of a session that has no record any more
    assert.deepStrictEqual(await P.findPrSession(URL, { root }), { id: ID, cwd: '/w/kestrel', file, created: true });
    assert.strictEqual(await P.recordedCwd(file), '/w/kestrel', 'its own folder is named in a part trimmed off it alone');
    assert.strictEqual(await P.sessionBegan(file), Date.parse(at(1)), 'and when');
    for (const f of zipped) fs.writeFileSync(f, zlib.gzipSync('x'.repeat(100000)).subarray(0, 60));   // a zip cut short
    assert.strictEqual((await P.findPrSession(URL, { root })).id, 'ffff6666-early', 'a part that can\'t be read is as if it said nothing');
    assert.strictEqual(await P.recordedCwd(file), '/w/later');
    fs.utimesSync(file, (Date.now() - 31 * DAY) / 1000, (Date.now() - 31 * DAY) / 1000); fs.rmSync(path.join(root, '-w-other'), { recursive: true }); part(ID + '.jsonl.until-2026-11-20', [call(4, 't', 'gh pr create'), result(5, 't', URL)]);
    assert.strictEqual(await P.findPrSession(URL, { root }), null, 'a record passed over is passed over whole');
  }

  // ---- whether a session's record shows it to be a chat of the PR: a call of its own made the PR, Claude Code linked it to
  // the PR, or it has had the PR's name, whatever it is called now. What was trimmed off it is read too
  {
    const root = path.join(mk(), 'projects'), pr = { url: URL, name: 'PR-12' }, named = (customTitle) => ({ type: 'custom-title', customTitle, sessionId: 'x' });
    const is = (id, entries) => P.isPrsChat(record(root, '-w', id, entries), pr);
    assert.strictEqual(await is('made', [say(1, 'open a PR'), call(2, 't', 'gh pr create'), result(3, 't', URL), named('Release work'), say(4, 'and on')]), true);
    assert.strictEqual(await is('linked', [say(1, 'hi'), named('Release work'), link(2), say(3, 'and on')]), true);
    assert.strictEqual(await is('named', [say(1, 'hi'), named('PR-12'), say(2, 'and on'), named('Bump review'), named('Bump review')]), true);
    // after a line cut short, too, as a crash leaves one
    const torn = record(root, '-w', 'torn', [say(1, 'hi')]); fs.appendFileSync(torn, '{"type":"custom-title","customTitle":"Rel\n' + JSON.stringify(named('PR-12')) + '\n');
    assert.strictEqual(await P.isPrsChat(torn, pr), true);
    // a mention, by whatever words, and another PR's call, link or name do not
    assert.strictEqual(await is('mentioned', [say(1, 'see ' + URL), told(2, 'PR-12 is ' + URL), say(3, JSON.stringify(named('PR-12'))), named('Release work'), { note: 'its "customTitle" is PR-12' }]), false);
    assert.strictEqual(await is('other-pr', [call(1, 't', 'gh pr create'), result(2, 't', URL + '3'), link(2, URL + '3'), named('PR-123')]), false);
    // in a part trimmed off it
    const ID = 'eeeeeeee-6666-4222-8333-444444444444', file = record(root, '-w', ID, [say(30, 'and on ' + URL), named('Release work')]);
    assert.strictEqual(await P.isPrsChat(file, pr), false);
    fs.writeFileSync(path.join(root, '-w', ID + '.jsonl.until-2026-11-18.gz'), zlib.gzipSync([say(1, 'hi'), named('PR-12')].map((e) => JSON.stringify(e)).join('\n') + '\n'));
    assert.strictEqual(await P.isPrsChat(file, pr), true);
    await assert.rejects(P.isPrsChat(path.join(root, '-w', 'missing.jsonl'), pr), { code: 'ENOENT' }, 'one that can\'t be read says nothing either way');
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('PR SESSIONS OK');
})().catch((e) => { console.error(e); process.exit(1); });
