'use strict';
// The program Claude Code runs on each tool call outside the tabs (note 112): what it asks, withholds, hides and says,
// when it steps aside, and which settings it reads. The samples and placeholders are joined from pieces, so the source
// holds no whole key and no whole placeholder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { respond, heldFor, filteringFor, answer, configFor, versionOf, markOutside } = require('../src/secretHook');
const { MAX_CHECK_CHARS } = require('../src/toolSecrets');
const { writeCheck, folderFile } = require('../src/secretHookInstall');
const { filterEntry } = require('../src/mcpFiltered');
const { shortTmp } = require('./shortTmp');
const j = (...p) => p.join('');

const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), RAND = j('Zq8vN2kLp4Rt', 'X7wYb1Hc9Ue3', 'Jm5Gd0Fs6Ka8', 'Qx2T');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-'));
// a home of its own for Claude Code's config (.claude.json), which the check reads to know a server with aw-mcp-filter
// in front of it (note 124): each call that reads it is given this one (o.home), never the user's, and a managed
// settings folder of its own (o.managedDir, its files missing; PERCH_CLAUDE_MANAGED_DIR for the program), never the
// system's
const home = shortTmp('secrethook-home-'), managedDir = path.join(home, 'managed'), managed = path.join(managedDir, 'managed-mcp.json');
fs.mkdirSync(managedDir);
const putCheck = (obj) => fs.writeFileSync(path.join(dir, 'check.json'), typeof obj === 'string' ? obj : JSON.stringify(obj));
const tr = path.join(dir, 'new.jsonl'), oldTr = path.join(dir, 'old.jsonl');
fs.writeFileSync(tr, '{"type":"user","version":"2.1.300"}\n{"type":"assistant","version":"2.1.333"}\n');
fs.writeFileSync(oldTr, '{"type":"assistant","version":"2.1.300"}\n');

const pre = (cmd, x) => Object.assign({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: cmd }, tool_use_id: 'u1', transcript_path: tr }, x);
const post = (out, x) => Object.assign({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u2', transcript_path: tr, tool_response: { stdout: out, stderr: '', interrupted: false, isImage: false } }, x);
const fail = (err, x) => Object.assign({ hook_event_name: 'PostToolUseFailure', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u3', transcript_path: tr, error: err }, x);
const o = { dir, env: {}, home, managedDir };

try {
  let r = respond(pre('gcloud secrets versions access latest --secret X'), o);
  assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'This reads a secret store (gcloud secrets versions access). If you allow it, the agent will see the secret.' });
  assert.strictEqual(respond(post(`x ${AKIA}`, { tool_use_id: 'u1' }), o), null, 'the output of an allowed ask passes');
  assert.strictEqual(respond(post(`x ${AKIA}`, { tool_use_id: 'u1', session_id: 's2' }), o).continue, false, 'another session did not ask');
  r = respond(post(`x ${AKIA}`), o);
  assert.strictEqual(r.continue, false); assert.strictEqual(r.systemMessage, 'Kept from the agent: an AWS access key, in the output of Bash.');
  assert.strictEqual(r.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.strictEqual(r.hookSpecificOutput.updatedToolOutput.stdout, "[Output withheld by Agentic Works' secret check: it held an AWS access key.]");
  r = respond(post(`b ${RAND}`), o);
  assert.strictEqual(r.continue, undefined); assert.strictEqual(r.hookSpecificOutput.updatedToolOutput.stdout, 'b ' + PH('Random-looking string'));
  assert.ok(r.systemMessage.startsWith('Hidden from the agent'));
  r = respond(post(`x ${AKIA}`, { transcript_path: oldTr }), o);
  assert.strictEqual(r.systemMessage, 'The agent may have seen an AWS access key, in the output of Bash: this Claude Code is older than 2.1.321. Treat it as exposed: rotate it.');
  assert.strictEqual(r.hookSpecificOutput.updatedToolOutput, undefined);
  // no session file (claude -p --no-session-persistence, an SDK program that keeps none), or one with no version in it:
  // the version can't be read, so nothing is replaced, and the user is told that, not that the version is old
  const noVersion = path.join(dir, 'no-version.jsonl'); fs.writeFileSync(noVersion, '{"type":"user"}\n');
  for (const x of [{ transcript_path: undefined }, { transcript_path: path.join(dir, 'missing.jsonl') }, { transcript_path: noVersion }]) {
    r = respond(post(`x ${AKIA}`, x), o);
    assert.strictEqual(r.systemMessage, "The agent may have seen an AWS access key, in the output of Bash: the secret check could not read this Claude Code's version, so it did not replace the output. Treat it as exposed: rotate it.", JSON.stringify(x));
    assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput, r.hookSpecificOutput.additionalContext], [undefined, undefined, 'This output held an AWS access key, which the user will rotate. Do not repeat it, use it, or write it anywhere.']);
  }
  r = respond(post(`b ${RAND}`, { transcript_path: oldTr }), o);
  assert.ok(r.systemMessage.startsWith('The output of Bash held')); assert.strictEqual(r.hookSpecificOutput, undefined);
  assert.strictEqual(respond(post('nothing here'), o), null);
  r = respond(fail(`Exit code 1\nValueError: '${AKIA}'`), o);
  assert.strictEqual(r.systemMessage, 'The agent has seen an AWS access key, in the output of a Bash command that failed. Treat it as exposed: rotate it.');
  assert.strictEqual(r.hookSpecificOutput.hookEventName, 'PostToolUseFailure');
  assert.strictEqual(r.hookSpecificOutput.additionalContext, 'This output held an AWS access key, which the user will rotate. Do not repeat it, use it, or write it anywhere.');
  r = respond(fail(`Exit code 1\n${RAND}`), o);
  assert.ok(r.systemMessage.startsWith('The output of Bash held')); assert.strictEqual(r.hookSpecificOutput, undefined);
  assert.strictEqual(respond(fail('Exit code 1'), o), null);
  // a failed call's error is checked as an output is: a failed write's error repeats the agent's own input and is left
  // alone; one too long is not checked; a value counts once, as its named rule's
  assert.strictEqual(respond(fail(`String to replace not found in file.\nString: k = ${AKIA}`, { tool_name: 'Edit', tool_input: { file_path: '/w/a/f' } }), o), null, 'a failed Edit');
  assert.deepStrictEqual(respond(fail('x'.repeat(MAX_CHECK_CHARS + 1)), o), { systemMessage: 'The secret check could not check the output of Bash: it is over 2,000,000 characters.' });
  r = respond(fail(`Exit code 1\nid ${RAND}\npassword: ${RAND}`), o);
  assert.deepStrictEqual([r.systemMessage, r.hookSpecificOutput.additionalContext], ['The agent has seen a secret assignment, in the output of a Bash command that failed. Treat it as exposed: rotate it.',
    'This output held a secret assignment, which the user will rotate. Do not repeat it, use it, or write it anywhere.'], 'named in one place, random-looking in another');
  // a write of a placeholder is denied, and its id is not remembered as an ask
  r = respond({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Write', tool_input: { file_path: '/w/a/f', content: PH('AWS access key') }, tool_use_id: 'u9' }, o);
  assert.strictEqual(r.hookSpecificOutput.permissionDecision, 'deny');
  assert.notStrictEqual(respond(post(`x ${AKIA}`, { tool_use_id: 'u9' }), o), null);

  // the asked registry: a file per session id reduced to [A-Za-z0-9-], ids exact, old files removed
  respond(pre('vault read secret/x', { session_id: '../e/s-3', tool_use_id: 'u7\nu8' }), o);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'asked', 'es-3.txt'), 'utf8'), 'u7u8\n');
  assert.strictEqual(respond(post(`x ${AKIA}`, { session_id: '../e/s-3', tool_use_id: 'u7' }), o).continue, false, 'ids compare exactly');
  assert.strictEqual(respond(post(`x ${AKIA}`, { session_id: '../e/s-3', tool_use_id: 'u7\nu8' }), o), null);
  respond(pre('vault read secret/x', { session_id: '///', tool_use_id: 'u1' }), o);
  assert.ok(fs.existsSync(path.join(dir, 'asked', 'none.txt')));
  const stale = path.join(dir, 'asked', 'stale.txt'), old = new Date(Date.now() - 8 * 24 * 3600 * 1000);
  fs.writeFileSync(stale, 'u1\n'); fs.utimesSync(stale, old, old);
  respond(pre('vault read secret/x', { session_id: 's4', tool_use_id: 'u1' }), o);
  assert.ok(!fs.existsSync(stale), 'files older than 7 days are removed when an ask is written');
  assert.ok(fs.existsSync(path.join(dir, 'asked', 's4.txt')));
  // a mode in which Claude Code may settle the ask with nobody's yes (bypassPermissions allows it, auto mode's classifier
  // may, dontAsk refuses it, and plan may be auto mode's still): the ask is not remembered, so the call's output, if it
  // runs, is checked
  for (const mode of ['bypassPermissions', 'auto', 'dontAsk', 'plan']) {
    r = respond(pre('gcloud secrets versions access latest --secret X', { session_id: 's6', tool_use_id: 'm-' + mode, permission_mode: mode }), o);
    assert.strictEqual(r.hookSpecificOutput.permissionDecision, 'ask', mode + ': it still asks');
    assert.strictEqual((respond(post(`x ${AKIA}`, { session_id: 's6', tool_use_id: 'm-' + mode }), o) || {}).continue, false, mode + ': its output is withheld');
  }
  // a mode in which a person answers: their yes lets the output through, as before
  for (const mode of ['default', 'acceptEdits']) {
    respond(pre('gcloud secrets versions access latest --secret X', { session_id: 's6', tool_use_id: 'm-' + mode, permission_mode: mode }), o);
    assert.strictEqual(respond(post(`x ${AKIA}`, { session_id: 's6', tool_use_id: 'm-' + mode }), o), null, mode);
  }

  // an asked/ that can't be written loses nothing: the ask is still answered; a call with no id writes no line
  const blocked = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-blocked-'));
  fs.writeFileSync(path.join(blocked, 'asked'), 'a file, not a folder');
  r = respond(pre('gcloud secrets versions access latest --secret X'), { dir: blocked, env: {} });
  assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'This reads a secret store (gcloud secrets versions access). If you allow it, the agent will see the secret.' });
  fs.rmSync(blocked, { recursive: true, force: true });
  respond(pre('vault read secret/x', { session_id: 's8', tool_use_id: undefined }), o);
  assert.ok(!fs.existsSync(path.join(dir, 'asked', 's8.txt')), 'no id: no line');

  // a tab's own Claude Code steps aside; a claude its commands start, and a terminal, are checked
  const tab = { dir, env: { PERCH_SECRET_CHECK_HOST: '4242' }, ppid: 777, parentOf: (p) => (p === 777 ? 4242 : 1) };
  assert.strictEqual(respond(post(`x ${AKIA}`), tab), null);
  assert.strictEqual(respond(pre('vault read secret/x'), tab), null);
  assert.notStrictEqual(respond(post(`x ${AKIA}`), Object.assign({}, tab, { parentOf: () => 999 })), null, 'a nested claude');
  assert.notStrictEqual(respond(post(`x ${AKIA}`), Object.assign({}, tab, { parentOf: () => null })), null, 'parent unknown: checked');
  assert.notStrictEqual(respond(post(`x ${AKIA}`), { dir, env: {}, ppid: 777, parentOf: () => 4242 }), null, 'no host named: checked');
  // the default parentOf reads /proc or ps: this process's parent is not a host that is not there
  assert.notStrictEqual(respond(post(`x ${AKIA}`), { dir, env: { PERCH_SECRET_CHECK_HOST: '1999999999' }, ppid: process.pid }), null);
  assert.strictEqual(respond(post(`x ${AKIA}`), { dir, env: { PERCH_SECRET_CHECK_HOST: String(process.ppid) }, ppid: process.pid }), null, 'the default parentOf');

  // settings: check.json's (the user's level), each key overridden by the innermost folder's own file, looked up from the
  // call's cwd up to the root (folders/<SHA-256 of the folder's path>.json, as writeCheck writes them); a file whose path
  // is not that folder's is ignored; `allowed` is always check.json's; no file or a broken one: the defaults
  const on = { enabled: true, ignore: [], commands: [], allowed: [] };
  assert.deepStrictEqual(configFor(null, '/w/a', dir), on);
  const readTop = () => JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8'));
  const top = { extension: dir, enabled: true, ignore: ['i0'], commands: ['c0'], allowed: ['h'] };
  writeCheck(dir, top, [{ path: '/w/a', enabled: false, ignore: ['i1'] }, { path: '/w/a/b', commands: ['c2'] }]);
  assert.deepStrictEqual(configFor(readTop(), '/w/a', dir), { enabled: false, ignore: ['i1'], commands: ['c0'], allowed: ['h'] }, 'the folder\'s own keys, the rest the user\'s');
  assert.deepStrictEqual(configFor(readTop(), '/w/a/x/y', dir), { enabled: false, ignore: ['i1'], commands: ['c0'], allowed: ['h'] }, 'inside it');
  assert.deepStrictEqual(configFor(readTop(), '/w/a/b/c', dir), { enabled: true, ignore: ['i0'], commands: ['c2'], allowed: ['h'] }, 'the innermost folder');
  assert.deepStrictEqual(configFor(readTop(), '/w/ab', dir), { enabled: true, ignore: ['i0'], commands: ['c0'], allowed: ['h'] }, '/w/ab is not inside /w/a');
  writeCheck(dir, { ...top, ignore: [], commands: ['c9'], allowed: ['h', 'h2'] }, []);   // another window: the user's level changed
  assert.deepStrictEqual(configFor(readTop(), '/w/a', dir), { enabled: false, ignore: ['i1'], commands: ['c9'], allowed: ['h', 'h2'] }, 'a user-level change reaches a folder that doesn\'t set that key');
  fs.writeFileSync(folderFile(dir, '/w/z'), JSON.stringify({ path: '/w/other', enabled: false }));
  fs.writeFileSync(folderFile(dir, '/w/y'), '{ not json');
  assert.deepStrictEqual([configFor(readTop(), '/w/z/q', dir).enabled, configFor(readTop(), '/w/y', dir).enabled], [true, true], 'another folder\'s file, a broken one: ignored');
  assert.deepStrictEqual(configFor(readTop(), 'relative/w/a', dir).enabled, true, 'a cwd that is not absolute: the user\'s level');
  assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'off for the folder');
  assert.strictEqual(respond(pre('vault read secret/x', { session_id: 's5' }), o), null, 'no asks when off');
  assert.notStrictEqual(respond(post(`x ${AKIA}`, { cwd: '/w/b' }), o), null, 'another folder: the user\'s level');
  fs.rmSync(path.join(dir, 'folders'), { recursive: true, force: true });
  putCheck({ enabled: true, extension: path.join(dir, 'gone') });
  assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'the extension is gone: nothing done');
  putCheck({ enabled: true, extension: dir });
  assert.notStrictEqual(respond(post(`x ${AKIA}`), o), null, 'the extension is there');
  putCheck('{ not json');
  assert.strictEqual(respond(post(`x ${AKIA}`), o).continue, false, 'a broken file: the defaults');
  fs.unlinkSync(path.join(dir, 'check.json'));

  // an exception is said, not silent
  const bad = post('x'); Object.defineProperty(bad.tool_response, 'stdout', { enumerable: true, get() { throw new Error('boom'); } });
  assert.deepStrictEqual(respond(bad, o), { systemMessage: 'The secret check could not check the output of Bash: the check failed.' });
  assert.strictEqual(versionOf(tr), '2.1.333');
  assert.strictEqual(versionOf(oldTr), '2.1.300');
  assert.strictEqual(versionOf(path.join(dir, 'missing')), undefined);
  const big = path.join(dir, 'big.jsonl');
  fs.writeFileSync(big, '{"version":"2.1.5"}\n' + 'x'.repeat(300 * 1024) + '\n');
  assert.strictEqual(versionOf(big), '2.1.5', 'the first 64 KB when the last 256 KB hold none');

  // Sends (note 112): an MCP tool's answer, a WebFetch, a WebSearch, and a Read or a Grep of the copies mark the session
  // (read/<session>.txt, mode 600, where the text first came from); an MCP change after it asks, and so does one that
  // carries a named rule's value. Neither ask is remembered: the call's output is checked whatever the user said
  const H = { dir, env: { HOME: '/h' }, home, managedDir };
  const mcpPost = (tool, out, x) => post('', Object.assign({ tool_name: tool, tool_input: { issue_key: 'A-1' }, tool_response: [{ type: 'text', text: out }] }, x));
  const send = (x) => pre('', Object.assign({ tool_name: 'mcp__ms365__send-chat-message', tool_input: { chatId: '19:abc', message: 'hello' } }, x));
  const markOf = (s) => path.join(dir, 'read', s + '.txt');
  const AFTER = (src) => `Earlier in this session the agent got text from outside (${src}), and text like that can tell it what to do. Allow this only if you asked for it.`;
  const SENDS = 'This sends what looks like an AWS access key (ms365: send-chat-message). If you allow it, whoever gets it will have it.';
  assert.strictEqual(respond(send({ session_id: 'r1' }), H), null, 'nothing read yet: a send goes ahead');
  assert.strictEqual(respond(mcpPost('mcp__jira__jira_get_issue', 'a ticket', { session_id: 'r1' }), H), null, 'a clean answer: nothing said');
  assert.strictEqual(fs.readFileSync(markOf('r1'), 'utf8'), 'jira: jira_get_issue\n');
  assert.strictEqual(fs.statSync(markOf('r1')).mode & 0o777, 0o600);
  r = respond(send({ session_id: 'r1', tool_use_id: 's-1' }), H);
  assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: AFTER('jira: jira_get_issue') });
  assert.strictEqual(respond(send({ session_id: 'r2' }), H), null, 'another session read nothing');
  assert.strictEqual(respond(pre('', { session_id: 'r1', tool_name: 'mcp__jira__jira_search', tool_input: { jql: 'x' } }), H), null, 'a read never asks');
  assert.strictEqual(respond(mcpPost('mcp__ms365__send-chat-message', `x ${AKIA}`, { session_id: 'r1', tool_use_id: 's-1' }), H).continue, false, 'a send\'s answer is checked');
  assert.ok(!fs.existsSync(path.join(dir, 'asked', 'r1.txt')), 'a send\'s ask is not remembered');
  // the first source is kept; a later one renews the file's time
  const sixDays = new Date(Date.now() - 6 * 24 * 3600 * 1000);
  fs.utimesSync(markOf('r1'), sixDays, sixDays);
  respond(post('', { session_id: 'r1', tool_name: 'WebSearch', tool_input: { query: 'q' }, tool_response: { results: [] } }), H);
  assert.strictEqual(fs.readFileSync(markOf('r1'), 'utf8'), 'jira: jira_get_issue\n');
  assert.ok(Date.now() - fs.statSync(markOf('r1')).mtimeMs < 60000, 'renewed');
  // what marks: any MCP answer but the codebase search's, a change's too; WebFetch by its host; WebSearch; a Read of the
  // copies under home, or a Grep of them that answers with lines (a Grep naming no path searches its working folder)
  for (const [input, label] of [
    [mcpPost('mcp__ms365__send-chat-message', 'sent', { session_id: 'r3' }), 'ms365: send-chat-message'],
    [post('', { session_id: 'r4', tool_name: 'WebFetch', tool_input: { url: 'https://example.com/a', prompt: 'p' }, tool_response: { result: 'page' } }), 'WebFetch example.com'],
    [post('', { session_id: 'r5', tool_name: 'Read', tool_input: { file_path: '/h/.chirp/current.teams' }, tool_response: { type: 'text', file: { content: 'chat' } } }), 'Read ~/.chirp/current.teams'],
    [post('', { session_id: 'r6', cwd: '/h/.cache/agentic-works/email', tool_name: 'Grep', tool_input: { pattern: 'x', output_mode: 'content' }, tool_response: { mode: 'content', content: 'x' } }), 'Grep ~/.cache/agentic-works/email'],
  ]) {
    respond(input, H);
    assert.strictEqual(fs.readFileSync(markOf(input.session_id), 'utf8'), label + '\n', label);
  }
  // what doesn't: the codebase search, a repository's file, a command's output, a Grep's file names, a failed call
  for (const input of [
    mcpPost('mcp__codebase__codebase_search', 'code', { session_id: 'r7' }),
    post('', { session_id: 'r7', cwd: '/h/.chirp', tool_name: 'Grep', tool_input: { pattern: 'x' }, tool_response: { mode: 'files_with_matches', filenames: ['/h/.chirp/a.teams'] } }),
    post('', { session_id: 'r7', tool_name: 'Read', tool_input: { file_path: '/w/a/README.md' }, tool_response: { type: 'text', file: { content: 'x' } } }),
    post('a ticket', { session_id: 'r7', tool_input: { command: 'gh issue view 1' } }),
    fail('Exit code 1', { session_id: 'r7', tool_name: 'mcp__jira__jira_get_issue', tool_input: { issue_key: 'A-1' } }),
  ]) respond(input, H);
  assert.ok(!fs.existsSync(markOf('r7')), 'none of these marks');
  // two calls that both find no mark, a race made certain here: the exclusive create keeps the first source
  const realUtimes = fs.utimesSync;
  fs.utimesSync = () => { const e = new Error('no such file'); e.code = 'ENOENT'; throw e; };
  try { markOutside(dir, 'race', 'first: get_a'); markOutside(dir, 'race', 'second: get_b'); } finally { fs.utimesSync = realUtimes; }
  assert.strictEqual(fs.readFileSync(markOf('race'), 'utf8'), 'first: get_a\n');
  fs.unlinkSync(markOf('race'));
  // a session with no id is never marked; an id is reduced to [A-Za-z0-9-], as asked/'s is
  for (const s of [undefined, '', '///']) respond(mcpPost('mcp__jira__jira_get_issue', 't', { session_id: s }), H);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'read')).sort(), ['r1.txt', 'r3.txt', 'r4.txt', 'r5.txt', 'r6.txt']);
  respond(mcpPost('mcp__jira__jira_get_issue', 't', { session_id: '../e/r-8' }), H);
  assert.ok(fs.existsSync(path.join(dir, 'read', 'er-8.txt')));
  // marks not renewed for 30 days are removed when a new one is written (asked/'s go after 7)
  const daysAgo = (n) => new Date(Date.now() - n * 24 * 3600 * 1000);
  const staleMark = markOf('stale'), weekOld = markOf('week');
  fs.writeFileSync(staleMark, 'x\n'); fs.utimesSync(staleMark, daysAgo(31), daysAgo(31));
  fs.writeFileSync(weekOld, 'jira: jira_get_issue\n'); fs.utimesSync(weekOld, daysAgo(8), daysAgo(8));
  respond(mcpPost('mcp__jira__jira_get_issue', 't', { session_id: 'r9' }), H);
  assert.ok(!fs.existsSync(staleMark));
  assert.ok(fs.existsSync(weekOld), 'a week-old mark is kept');
  // a change renews the mark it finds: a session that only sends keeps it
  fs.utimesSync(weekOld, daysAgo(20), daysAgo(20));
  assert.strictEqual(respond(send({ session_id: 'week' }), H).hookSpecificOutput.permissionDecisionReason, AFTER('jira: jira_get_issue'));
  assert.ok(Date.now() - fs.statSync(weekOld).mtimeMs < 60000, 'renewed by the send');
  // a mark with no source in it still asks
  fs.writeFileSync(markOf('r11'), '');
  assert.strictEqual(respond(send({ session_id: 'r11' }), H).hookSpecificOutput.permissionDecisionReason, AFTER('source not recorded'));
  // a change that carries a named rule's value asks, before anything was read; both reasons in one ask when both hold
  const keySend = (x) => send(Object.assign({ tool_input: { chatId: '19:abc', message: `key ${AKIA}` } }, x));
  assert.strictEqual(respond(keySend({ session_id: 'r2' }), H).hookSpecificOutput.permissionDecisionReason, SENDS);
  assert.strictEqual(respond(keySend({ session_id: 'r1' }), H).hookSpecificOutput.permissionDecisionReason, SENDS + ' ' + AFTER('jira: jira_get_issue'));
  // a read/ that can't be written loses nothing: the output is still checked, and nothing is marked
  const noMarks = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-blocked-'));
  fs.writeFileSync(path.join(noMarks, 'read'), 'a file, not a folder');
  assert.strictEqual(respond(mcpPost('mcp__jira__jira_get_issue', `x ${AKIA}`, { session_id: 'b1' }), { dir: noMarks, env: H.env, home, managedDir }).continue, false);
  assert.strictEqual(respond(send({ session_id: 'b1' }), { dir: noMarks, env: H.env, home, managedDir }), null);
  fs.rmSync(noMarks, { recursive: true, force: true });
  // off: nothing marked, nothing asked
  putCheck({ enabled: false });
  respond(mcpPost('mcp__jira__jira_get_issue', 't', { session_id: 'r10' }), H);
  assert.ok(!fs.existsSync(markOf('r10')));
  assert.strictEqual(respond(keySend({ session_id: 'r1' }), H), null);
  fs.unlinkSync(path.join(dir, 'check.json'));

  // aw-mcp-filter in front of a server (note 124): its answers are the filter's to hide, so a filtered server's output
  // gets no answer, whatever it holds, when a live filter of the session is proven in front of it (o.filtering, which
  // filteringFor finds, below) and the files allow it; else it is checked as before. What is read is the call's config:
  // .claude.json in the home (o.home here; the program's own in main), and each .mcp.json from the call's cwd up
  const fwork = path.join(home, 'w', 'a'), fother = path.join(home, 'w', 'b');   // folders a call works in
  for (const d of [fwork, fother]) fs.mkdirSync(d, { recursive: true });
  const own = { type: 'stdio', command: 'node', args: ['/s.js'] }, wrapped = filterEntry(own, { name: 'ms365', shim: '/gs/aw-mcp-filter' });
  const userConfig = (servers) => fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: servers }));
  const list = (x) => mcpPost('mcp__ms365__list-chat-messages', `x ${AKIA}`, Object.assign({ cwd: fwork, session_id: 'f1' }, x));
  const KEPT = "[Output withheld by Agentic Works' secret check: it held an AWS access key.]";
  const of = Object.assign({}, o, { filtering: 'ms365' });   // a live filter of the session, in front of ms365
  userConfig({ ms365: wrapped });
  assert.strictEqual(respond(list(), of), null, 'filtered, and proven: left to the filter');
  assert.strictEqual(respond(fail(`x ${AKIA}`, { tool_name: 'mcp__ms365__list-chat-messages', cwd: fwork }), of), null, 'a failed call\'s error too');
  // the files say filtered, but no live filter is proven for the session (one started before its entry moved): checked
  r = respond(list(), o);
  assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput[0].text], [false, KEPT], 'not proven: checked');
  assert.strictEqual(respond(list(), Object.assign({}, o, { filtering: 'jira' })).continue, false, 'proven for another server: checked');
  r = respond(list({ tool_name: 'mcp__jira__jira_get_issue' }), of);
  assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput[0].text], [false, KEPT], 'another server: checked');
  r = respond(send({ session_id: 'f1', tool_input: { chatId: '19:abc', message: `key ${AKIA}` } }), of);
  assert.strictEqual(r.hookSpecificOutput.permissionDecision, 'ask', 'a send through the filter still asks');
  userConfig({ ms365: own });
  r = respond(list(), of);
  assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput[0].text], [false, KEPT], 'proven, but its own entry: checked as before');
  // the cwd's config: the filter in its .mcp.json, nothing at user scope; in another folder, no entry
  userConfig({});
  fs.writeFileSync(path.join(fwork, '.mcp.json'), JSON.stringify({ mcpServers: { ms365: wrapped } }));
  assert.strictEqual(respond(list(), of), null, 'the filter in the cwd\'s .mcp.json');
  assert.strictEqual(respond(list({ cwd: fother }), of).continue, false, 'another cwd: checked');
  userConfig({ ms365: own });
  assert.strictEqual(respond(list(), of).continue, false, 'its own entry at user scope too: checked');
  fs.rmSync(path.join(fwork, '.mcp.json'));
  // the folder Claude Code loaded its servers for (CLAUDE_PROJECT_DIR, which Claude Code gives a hook) is asked about
  // too: the call's cwd moves with the agent's cd, into a folder below with a project of its own, or out of the project
  const P = path.join(home, 'p'), psub = path.join(P, 'sub'), pout = path.join(home, 'out');
  for (const d of [psub, pout]) fs.mkdirSync(d, { recursive: true });
  const projectConfig = (servers) => fs.writeFileSync(path.join(home, '.claude.json'),
    JSON.stringify({ mcpServers: { ms365: wrapped }, projects: { [P]: { mcpServers: servers }, [psub]: { allowedTools: [] } } }));
  const op = Object.assign({}, of, { env: { CLAUDE_PROJECT_DIR: P } });
  projectConfig({ ms365: own });
  for (const cwd of [psub, pout]) {
    r = respond(list({ cwd }), op);
    assert.ok(r && r.continue === false, `the project runs it as itself: checked, from ${cwd}`);
  }
  projectConfig({});
  for (const cwd of [psub, pout]) assert.strictEqual(respond(list({ cwd }), op), null, `no own entry: left to the filter, from ${cwd}`);
  // the managed settings folder it is given (o.managedDir; the system's in main): its entries count too
  userConfig({ ms365: wrapped });
  fs.writeFileSync(managed, JSON.stringify({ mcpServers: { ms365: own } }));
  r = respond(list(), of);
  assert.ok(r && r.continue === false, 'the managed file runs it as itself: checked');
  fs.rmSync(managed);
  fs.mkdirSync(path.join(managedDir, 'managed-settings.d'));
  fs.writeFileSync(path.join(managedDir, 'managed-settings.d', '50-mcp.json'), JSON.stringify({ managedMcpServers: { ms365: own } }));
  assert.strictEqual(respond(list(), of).continue, false, 'a managed-settings.d file runs it as itself: checked');
  fs.rmSync(path.join(managedDir, 'managed-settings.d'), { recursive: true });
  assert.strictEqual(respond(list(), of), null, 'no managed entry: left to the filter');

  // through the real program (PERCH_SECRET_CHECK_DIR=dir): the ask's JSON on stdout, exit 0; garbage in: nothing out, exit 0.
  // Its HOME and managed settings folder are the test's, and there is no CLAUDE_CONFIG_DIR or CLAUDE_PROJECT_DIR
  const env = Object.assign({}, process.env, { PERCH_SECRET_CHECK_DIR: dir, AW_SECRET_SOCKET_DIR: path.join(dir, 'no-windows'), HOME: home,
    PERCH_CLAUDE_MANAGED_DIR: managedDir });
  delete env.PERCH_SECRET_CHECK_HOST; delete env.CLAUDE_CONFIG_DIR; delete env.CLAUDE_PROJECT_DIR;
  const run = (input, more) => spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'secretHook.js')], { input, env: Object.assign({}, env, more), encoding: 'utf8' });
  let p = run(JSON.stringify(pre('vault read secret/x', { session_id: 's6' })));
  assert.strictEqual(p.status, 0);
  assert.deepStrictEqual(JSON.parse(p.stdout).hookSpecificOutput.permissionDecision, 'ask');
  assert.ok(fs.existsSync(path.join(dir, 'asked', 's6.txt')));
  p = run(JSON.stringify(post('fine')));
  assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  p = run('not json {'); assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  p = run(''); assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  // Sends: an MCP answer marks the session, and a send after it asks
  p = run(JSON.stringify(mcpPost('mcp__jira__jira_get_issue', 'a ticket', { session_id: 'p1' })));
  assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  p = run(JSON.stringify(send({ session_id: 'p1' })));
  assert.strictEqual(p.status, 0);
  assert.strictEqual(JSON.parse(p.stdout).hookSpecificOutput.permissionDecisionReason, AFTER('jira: jira_get_issue'));
  // a filtered server, the files saying so, and no window to prove a live filter of the session: checked. The program
  // with a window that proves one is below (this process must answer it)
  userConfig({ ms365: wrapped });
  p = run(JSON.stringify(list({ session_id: 'p2' })));
  assert.deepStrictEqual([p.status, JSON.parse(p.stdout).continue, p.stderr], [0, false, ''], 'no window: checked');
  fs.rmSync(path.join(home, '.claude.json'));
  // eight copies marking one session at once (parallel tool calls): one mark, one source, mode 600; each exits 0, silent
  const together = `const { spawn } = require('child_process'); const [prog, ...inputs] = process.argv.slice(1); const out = [];
    for (const input of inputs) { const c = spawn(process.execPath, [prog]); let o = '', e = '';
      c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { e += d; });
      c.on('close', (code) => { out.push({ code, o, e }); if (out.length === inputs.length) console.log(JSON.stringify(out)); }); c.stdin.end(input); }`;
  const labels = Array.from({ length: 8 }, (_, i) => `s${i}: get_item`);
  const inputs = labels.map((_, i) => JSON.stringify(mcpPost(`mcp__s${i}__get_item`, 'an item', { session_id: 'c1' })));
  p = spawnSync(process.execPath, ['-e', together, path.join(__dirname, '..', 'src', 'secretHook.js'), ...inputs], { env, encoding: 'utf8' });
  assert.strictEqual(p.status, 0, p.stderr);
  assert.deepStrictEqual(JSON.parse(p.stdout), labels.map(() => ({ code: 0, o: '', e: '' })));
  const together1 = fs.readFileSync(markOf('c1'), 'utf8');
  assert.ok(labels.some((l) => together1 === l + '\n'), JSON.stringify(together1));
  assert.strictEqual(fs.statSync(markOf('c1')).mode & 0o777, 0o600);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
console.log('secretHook OK');

// a value a window holds (note 123): respond takes the hits given; heldFor asks the windows, and only when the output is looked at
(async () => {
  const net = require('net');
  const S = j('Zq8vN2kLp4', 'Rt');
  // the windows' folder short, as a socket's path must be, whatever TMPDIR is (shortTmp.js)
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-held-')), socks = require('./shortTmp').shortTmp('secrethook-win-');
  const got = [], asked = [], tr = path.join(d, 'new.jsonl');   // the ops the window got; its filteredFor requests whole
  fs.writeFileSync(tr, '{"type":"assistant","version":"2.1.333"}\n');
  const hit = { index: 0, start: 2, end: 2 + S.length, rule: 'AWS access key', handle: 'k7q2xm' };
  // the Claude Code whose filter is in front of ms365 for the session f9: a made-up pid, then, for the program, this
  // process, its parent
  let filterParent = 4321;
  const server = net.createServer((c) => {
    let buf = '';
    c.on('error', () => {});
    c.on('data', (x) => {
      buf += x; const nl = buf.indexOf('\n'); if (nl < 0) return;
      const msg = JSON.parse(buf.slice(0, nl)); buf = ''; got.push(msg.op);
      if (msg.op === 'filteredFor') asked.push(msg);
      // a live filter in front of ms365 for the session f9 alone, started by filterParent (note 124, Ruling 41's fix)
      const filtered = { filtered: msg.name === 'ms365' && msg.session === 'f9' && msg.agent === filterParent };
      c.end(JSON.stringify(msg.op === 'any' ? { any: true } : msg.op === 'filteredFor' ? filtered : { hits: [hit] }) + '\n');
    });
  });
  try {
    await new Promise((res) => server.listen(path.join(socks, 'window-1.sock'), res));
    const env = { AW_SECRET_SOCKET_DIR: socks }, oo = { dir: d, env };
    const withheld = "[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]";
    let r = respond(post('x ' + S, { transcript_path: tr }), Object.assign({ held: [hit] }, oo));
    assert.strictEqual(r.hookSpecificOutput.updatedToolOutput.stdout, withheld);
    assert.strictEqual(respond(post('x ' + S), oo), null, 'no hits given: as before');
    assert.deepStrictEqual(await heldFor(post('x ' + S), oo), [hit], 'a look at the windows');
    assert.deepStrictEqual(got, ['any', 'look']);
    assert.deepStrictEqual(await heldFor(fail('Exit code 1 ' + S), oo), [hit], 'an error is looked at too');
    r = respond(post('x ' + S), Object.assign({ held: [hit] }, oo, { env: { AW_SECRET_SOCKET_DIR: socks, PERCH_SECRET_CHECK_HOST: '4242' }, parentOf: () => 4242 }));
    assert.strictEqual(r, null, 'a tab\'s own call: stepped aside');
    got.length = 0;
    assert.deepStrictEqual(await heldFor(post('x ' + S), { dir: d, env: { AW_SECRET_SOCKET_DIR: socks, PERCH_SECRET_CHECK_HOST: '4242' }, parentOf: () => 4242 }), [], 'stepping aside');
    assert.deepStrictEqual(await heldFor(pre('ls'), oo), [], 'not an output');
    assert.deepStrictEqual(await heldFor(post('x', { tool_name: 'Write' }), oo), [], 'a write');
    assert.deepStrictEqual(await heldFor(post('x'.repeat(MAX_CHECK_CHARS + 1)), oo), [], 'too long');
    fs.mkdirSync(path.join(d, 'asked'), { recursive: true });
    fs.writeFileSync(path.join(d, 'asked', 's1.txt'), 'asked1\n');
    assert.deepStrictEqual(await heldFor(post('x ' + S, { tool_use_id: 'asked1' }), oo), [], 'a call that was asked');
    assert.deepStrictEqual(got, [], 'nothing was sent to a window');
    // a filtered server's output (note 124), a live filter of the session proven (o.filtering): the filter looks for
    // what the windows hold itself. Not proven, the windows are asked, as for any output
    const fhome = path.join(d, 'home'), fmanaged = path.join(d, 'managed'), fwork = path.join(fhome, 'w');
    const fown = { command: 'node', args: ['/s.js'] }, fwrapped = filterEntry(fown, { name: 'ms365', shim: '/gs/aw-mcp-filter' });
    fs.mkdirSync(fwork, { recursive: true });
    fs.mkdirSync(fmanaged);
    fs.writeFileSync(path.join(fhome, '.claude.json'), JSON.stringify({ mcpServers: { ms365: fwrapped } }));
    const fo = Object.assign({ home: fhome, managedDir: fmanaged, ppid: 4321 }, oo);   // the hook's parent: the filter's
    const LIST = 'mcp__ms365__list-chat-messages';
    const fpost = (tool, x) => post('', Object.assign({ tool_name: tool, cwd: fwork, session_id: 'f9', tool_input: { chatId: 'c' }, tool_response: [{ type: 'text', text: 'x ' + S }] }, x));
    assert.deepStrictEqual(await heldFor(fpost(LIST), Object.assign({ filtering: 'ms365' }, fo)), [], 'a filtered server, proven: nothing looked for');
    assert.deepStrictEqual(got, [], 'no window asked');
    assert.deepStrictEqual(await heldFor(fpost(LIST), fo), [hit], 'not proven: looked for');
    got.length = 0;
    assert.deepStrictEqual(await heldFor(fpost('mcp__jira__jira_get_issue'), Object.assign({ filtering: 'ms365' }, fo)), [hit], 'another server: looked for');
    got.length = 0;
    assert.deepStrictEqual(await heldFor(post('x ' + S), { dir: d, env: { AW_SECRET_SOCKET_DIR: path.join(socks, 'none') } }), [], 'no window');

    // filteringFor (note 124's proof at run time): when the files allow it, every window is asked about the hook's
    // session_id and its own Claude Code, the hook program's parent (o.ppid; Ruling 41's fix); the one here holds a live
    // filter in front of ms365 for the session f9 alone, started by the Claude Code 4321
    assert.strictEqual(await filteringFor(fpost(LIST), fo), 'ms365', "a live filter of the session, its Claude Code's");
    assert.strictEqual(await filteringFor(fail('x', { tool_name: LIST, cwd: fwork, session_id: 'f9' }), fo), 'ms365', 'a failed call\'s too');
    assert.deepStrictEqual(got, ['filteredFor', 'filteredFor']);
    assert.deepStrictEqual(asked, [1, 2].map(() => ({ op: 'filteredFor', name: 'ms365', session: 'f9', agent: 4321 })), "asked with the hook's parent");
    got.length = 0; asked.length = 0;
    // a session started before its entry moved, or one after a /clear, has another id, and no live filter holds it. No
    // session id: no window asked
    assert.strictEqual(await filteringFor(fpost(LIST, { session_id: 'f8' }), fo), null, 'another session');
    for (const s of [undefined, '', 7]) assert.strictEqual(await filteringFor(fpost(LIST, { session_id: s }), fo), null, `session ${s}`);
    assert.deepStrictEqual(got, ['filteredFor'], 'asked about f8 alone');
    got.length = 0; asked.length = 0;
    // a resumed session keeps its id (Ruling 41's case), and the filter's parent tells the two processes apart: the
    // session in another Claude Code, whose hooks' parent is another, isn't proven by this one's filter. With no parent
    // known (none, or not a positive integer), null, and no window asked
    assert.strictEqual(await filteringFor(fpost(LIST), Object.assign({}, fo, { ppid: 4322 })), null, 'another Claude Code');
    assert.deepStrictEqual(asked.map((m) => m.agent), [4322]);
    got.length = 0; asked.length = 0;
    for (const ppid of [undefined, null, 0, -4321, 4321.5, '4321']) {
      assert.strictEqual(await filteringFor(fpost(LIST), Object.assign({}, fo, { ppid })), null, `ppid ${ppid}`);
    }
    assert.deepStrictEqual(got, [], 'none asked with no parent');
    // nor is filterRunning called: the hook asks nothing without its parent, whatever filterRunning would make of such
    // an asker (it refuses one too). A stand-in here, on the module the hook calls it through, that would say yes
    {
      const Wm = require('../src/secretWindows'), real = Wm.filterRunning, calls = [];
      Wm.filterRunning = async (...a) => { calls.push(a); return true; };
      try {
        for (const ppid of [undefined, null, 0, -4321, 4321.5, '4321']) {
          assert.strictEqual(await filteringFor(fpost(LIST), Object.assign({}, fo, { ppid })), null, `ppid ${ppid}, filterRunning stood in for`);
        }
        assert.deepStrictEqual(calls, [], 'filterRunning not called with no parent');
        assert.strictEqual(await filteringFor(fpost(LIST), fo), 'ms365', 'with its parent, the stand-in is asked');
        assert.deepStrictEqual(calls.map((a) => a.slice(0, 3)), [['ms365', 'f9', { agent: 4321 }]]);
      } finally {
        Wm.filterRunning = real;
      }
    }
    // the files say no (its own entry, another server, a name whose server can't be told), not an output, the check
    // off: no window asked
    assert.strictEqual(await filteringFor(fpost('mcp__jira__jira_get_issue'), fo), null, 'another server');
    assert.strictEqual(await filteringFor(fpost('mcp__ms365__a__b'), fo), null, 'a server that can\'t be told');
    assert.strictEqual(await filteringFor(pre('ls', { session_id: 'f9' }), fo), null, 'not an output');
    fs.writeFileSync(path.join(d, 'check.json'), JSON.stringify({ enabled: false }));
    assert.strictEqual(await filteringFor(fpost(LIST), fo), null, 'the check off');
    fs.rmSync(path.join(d, 'check.json'));
    fs.writeFileSync(path.join(fhome, '.claude.json'), JSON.stringify({ mcpServers: { ms365: fown } }));
    assert.strictEqual(await filteringFor(fpost(LIST), fo), null, 'its own entry');
    fs.writeFileSync(path.join(fhome, '.claude.json'), JSON.stringify({ mcpServers: { ms365: fwrapped } }));
    assert.deepStrictEqual(got, [], 'none asked');
    assert.strictEqual(await filteringFor(fpost(LIST), Object.assign({}, fo, { env: { AW_SECRET_SOCKET_DIR: path.join(socks, 'none') } })), null, 'no window');

    // answer, as the program gives it: a live filter of the session, its own Claude Code's, left to the filter; another
    // session (one started before its entry moved), or the session in another Claude Code, checked, the windows' values
    // looked for as well
    const KEY = 'x ' + AKIA, keyPost = (x) => fpost(LIST, Object.assign({ transcript_path: tr, tool_response: [{ type: 'text', text: KEY }] }, x));
    assert.strictEqual(await answer(keyPost(), Object.assign({}, fo)), null, 'left to the filter');
    got.length = 0;
    r = await answer(keyPost({ session_id: 'f8' }), Object.assign({}, fo));
    assert.strictEqual(r.continue, false, 'another session: checked');
    assert.deepStrictEqual(got, ['filteredFor', 'any', 'look']);
    got.length = 0;
    r = await answer(keyPost(), Object.assign({}, fo, { ppid: 4322 }));
    assert.strictEqual(r.continue, false, 'another Claude Code: checked');
    assert.deepStrictEqual(got, ['filteredFor', 'any', 'look']);
    // as a program, in a home and with a managed settings folder of its own: the same, its parent (process.ppid, this
    // process) the Claude Code it asks for, and the CLAUDE_CONFIG_DIR and the CLAUDE_PROJECT_DIR Claude Code gives it
    // are read (spawned, not spawnSync: this process is the window and must answer)
    const program = (input, more) => new Promise((res) => {
      const c = require('child_process').spawn(process.execPath, [path.join(__dirname, '..', 'src', 'secretHook.js')], {
        env: Object.assign({ PATH: process.env.PATH, HOME: fhome, AW_SECRET_SOCKET_DIR: socks, PERCH_SECRET_CHECK_DIR: d, PERCH_CLAUDE_MANAGED_DIR: fmanaged }, more) });
      let o = '', e = '';
      c.stdout.on('data', (x) => { o += x; }); c.stderr.on('data', (x) => { e += x; });
      c.on('close', (code) => res({ code, o, e }));
      c.stdin.end(JSON.stringify(input));
    });
    let pr = await program(keyPost());
    assert.deepStrictEqual([pr.code, JSON.parse(pr.o).continue, pr.e], [0, false, ''], "the program, the filter another Claude Code's: checked");
    filterParent = process.pid;   // the filter's parent is the program's
    asked.length = 0;
    pr = await program(keyPost());
    assert.deepStrictEqual([pr.code, pr.o, pr.e], [0, '', ''], 'the program: left to the filter');
    assert.deepStrictEqual(asked.map((m) => m.agent), [process.pid], "the program asks with its parent");
    pr = await program(keyPost({ session_id: 'f8' }));
    assert.deepStrictEqual([pr.code, JSON.parse(pr.o).continue, pr.e], [0, false, ''], 'the program, another session: checked');
    const cc = path.join(d, 'cc');
    fs.mkdirSync(cc); fs.writeFileSync(path.join(cc, '.claude.json'), JSON.stringify({ mcpServers: { ms365: fown } }));
    pr = await program(keyPost(), { CLAUDE_CONFIG_DIR: cc });
    assert.deepStrictEqual([pr.code, JSON.parse(pr.o).continue], [0, false], 'its CLAUDE_CONFIG_DIR runs it as itself: checked');
    const P = path.join(d, 'p'), pout = path.join(d, 'out');
    for (const x of [P, pout]) fs.mkdirSync(x);
    fs.writeFileSync(path.join(fhome, '.claude.json'), JSON.stringify({ mcpServers: { ms365: fwrapped }, projects: { [P]: { mcpServers: { ms365: fown } } } }));
    pr = await program(keyPost({ cwd: pout }), { CLAUDE_PROJECT_DIR: P });
    assert.deepStrictEqual([pr.code, pr.o && JSON.parse(pr.o).continue], [0, false], 'CLAUDE_PROJECT_DIR\'s project runs it as itself: checked');
    pr = await program(keyPost({ cwd: pout }));
    assert.deepStrictEqual([pr.code, pr.o], [0, ''], 'without it, nothing names the project');
    fs.mkdirSync(path.join(fmanaged, 'managed-settings.d'));
    fs.writeFileSync(path.join(fmanaged, 'managed-settings.d', '50-mcp.json'), JSON.stringify({ managedMcpServers: { ms365: fown } }));
    pr = await program(keyPost({ cwd: pout }));
    assert.deepStrictEqual([pr.code, pr.o && JSON.parse(pr.o).continue], [0, false], 'PERCH_CLAUDE_MANAGED_DIR\'s managed-settings.d runs it as itself: checked');
    // as a program: the windows' answer reaches Claude Code
    const out = await program(post('x ' + S, { transcript_path: tr }));
    assert.deepStrictEqual([out.code, out.e], [0, '']);
    assert.strictEqual(JSON.parse(out.o).hookSpecificOutput.updatedToolOutput.stdout, withheld);
  } finally {
    server.close(); fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(socks, { recursive: true, force: true });
  }
  console.log('secretHook held OK');
})().catch((e) => { console.error(e); process.exit(1); });
