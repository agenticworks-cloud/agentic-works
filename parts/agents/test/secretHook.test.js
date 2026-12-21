'use strict';
// The program Claude Code runs on each tool call outside the tabs (note 112): what it asks, withholds, hides and says,
// when it steps aside, and which settings it reads. The samples and placeholders are joined from pieces, so the source
// holds no whole key and no whole placeholder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { respond, heldFor, answer, configFor, versionOf, markOutside } = require('../src/secretHook');
const { MAX_CHECK_CHARS, text } = require('../src/toolSecrets');
const { writeCheck, folderFile } = require('../src/secretHookInstall');
const { answerNotice } = require('../src/mcpAnswers');
const { shortTmp } = require('./shortTmp');
const j = (...p) => p.join('');

const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), RAND = j('Zq8vN2kLp4Rt', 'X7wYb1Hc9Ue3', 'Jm5Gd0Fs6Ka8', 'Qx2T');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-'));
process.env.HOME = dir;   // never this machine's: an older version's windows are asked too (note 131)
const putCheck = (obj) => fs.writeFileSync(path.join(dir, 'check.json'), typeof obj === 'string' ? obj : JSON.stringify(obj));
const tr = path.join(dir, 'new.jsonl'), oldTr = path.join(dir, 'old.jsonl');
fs.writeFileSync(tr, '{"type":"user","version":"2.1.300"}\n{"type":"assistant","version":"2.1.333"}\n');
fs.writeFileSync(oldTr, '{"type":"assistant","version":"2.1.300"}\n');
putCheck({ enabled: true });   // the check is off unless turned on: these calls are made with it on

const pre = (cmd, x) => Object.assign({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: cmd }, tool_use_id: 'u1', transcript_path: tr }, x);
const post = (out, x) => Object.assign({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u2', transcript_path: tr, tool_response: { stdout: out, stderr: '', interrupted: false, isImage: false } }, x);
const fail = (err, x) => Object.assign({ hook_event_name: 'PostToolUseFailure', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u3', transcript_path: tr, error: err }, x);
const mcpPost = (tool, out, x) => post('', Object.assign({ tool_name: tool, tool_input: { issue_key: 'A-1' }, tool_response: [{ type: 'text', text: out }] }, x));
const send = (x) => pre('', Object.assign({ tool_name: 'mcp__ms365__send-chat-message', tool_input: { chatId: '19:abc', message: 'hello' } }, x));
const o = { dir, env: {} };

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
  fs.writeFileSync(path.join(blocked, 'check.json'), JSON.stringify({ enabled: true }));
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
  // is not that folder's is ignored; `allowed` is always check.json's; no file or a broken one: the defaults, which are off
  const off = { enabled: false, ignore: [], commands: [], allowed: [] };
  assert.deepStrictEqual(configFor(null, '/w/a', dir), off);
  assert.deepStrictEqual(configFor({ ignore: [] }, '/w/a', dir).enabled, false, 'a check.json that does not say: off');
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
  assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'a broken file: the defaults, off');
  fs.unlinkSync(path.join(dir, 'check.json'));
  assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'no file: off');
  putCheck({ enabled: true });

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
  // carries a named rule's value. Neither ask is remembered: the call's output is checked whatever the user said (an MCP
  // answer's, through answer, below)
  const H = { dir, env: { HOME: '/h' } };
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
  // off: nothing marked, nothing asked
  putCheck({ enabled: false });
  respond(mcpPost('mcp__jira__jira_get_issue', 't', { session_id: 'r10' }), H);
  assert.ok(!fs.existsSync(markOf('r10')));
  assert.strictEqual(respond(keySend({ session_id: 'r1' }), H), null);
  putCheck({ enabled: true });

  // through the real program (PERCH_SECRET_CHECK_DIR=dir): the ask's JSON on stdout, exit 0; garbage in: nothing out, exit 0.
  // Its HOME is the test's folder
  const env = Object.assign({}, process.env, { PERCH_SECRET_CHECK_DIR: dir, AW_SECRET_SOCKET_DIR: path.join(dir, 'no-windows'), HOME: dir });
  delete env.PERCH_SECRET_CHECK_HOST;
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
  // an MCP answer holding a key (note 126): hidden by the program itself, as its parent, this process, is no Claude Code
  // to hold the values: no handles, and the turn goes on
  p = run(JSON.stringify(mcpPost('mcp__jira__jira_get_issue', `x ${AKIA}`, { session_id: 'p2' })));
  assert.deepStrictEqual([p.status, p.stderr, JSON.parse(p.stdout)], [0, '', { systemMessage: 'Hidden from the agent: an AWS access key, in the output of mcp__jira__jira_get_issue.',
    hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text', text: answerNotice({ shim: null }) + '\n\nx ' + PH('AWS access key') }] } }]);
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
}
console.log('secretHook OK');

// a value a window holds (note 123): respond takes the hits given; heldFor asks the windows, and only when the output is
// looked at. Then an MCP server's answer (note 126), through answer
(async () => {
  const net = require('net');
  const S = j('Zq8vN2kLp4', 'Rt');
  // the windows' folder short, as a socket's path must be, whatever TMPDIR is (shortTmp.js)
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-held-')), socks = require('./shortTmp').shortTmp('secrethook-win-');
  const got = [], tr = path.join(d, 'new.jsonl');   // the ops the window got
  fs.writeFileSync(tr, '{"type":"assistant","version":"2.1.333"}\n');
  fs.writeFileSync(path.join(d, 'check.json'), JSON.stringify({ enabled: true }));   // on: the check is off unless turned on
  const hit = { index: 0, start: 2, end: 2 + S.length, rule: 'AWS access key', handle: 'k7q2xm' };
  const answerOps = (c) => {
    let buf = '';
    c.on('error', () => {});
    c.on('data', (x) => {
      buf += x; const nl = buf.indexOf('\n'); if (nl < 0) return;
      const msg = JSON.parse(buf.slice(0, nl)); buf = ''; got.push(msg.op);
      c.end(JSON.stringify(msg.op === 'any' ? { any: true } : { hits: [hit] }) + '\n');
    });
  };
  const server = net.createServer(answerOps);
  const closing = [];   // what the MCP answers' tests start: closed, or removed, at the end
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
    assert.deepStrictEqual(await heldFor(post('x ' + S), { dir: d, env: { AW_SECRET_SOCKET_DIR: path.join(socks, 'none') } }), [], 'no window');
    // an older version's window (note 131), in its folder under the home: asked too. A short home, as a socket's path
    // must be
    {
      const keepHome = process.env.HOME, home = require('./shortTmp').shortTmp('secrethook-home-');
      const oldDir = path.join(home, '.local', 'share', 'perch', 'secret-windows');
      fs.mkdirSync(oldDir, { recursive: true, mode: 0o700 });
      const older = net.createServer(answerOps);
      await new Promise((res) => older.listen(path.join(oldDir, 'window-2.sock'), res));
      try {
        process.env.HOME = home;
        assert.deepStrictEqual(await heldFor(post('x ' + S), { dir: d, env: { AW_SECRET_SOCKET_DIR: path.join(socks, 'none') } }), [hit], "an older version's window");
        assert.deepStrictEqual(got, ['any', 'look']);
      } finally {
        process.env.HOME = keepHome;
        await new Promise((res) => older.close(res));
        fs.rmSync(home, { recursive: true, force: true });
      }
    }
    // as a program, in a home of its own (spawned, not spawnSync: this process is the window and must answer): the
    // windows' answer reaches Claude Code
    const program = (input) => new Promise((res) => {
      const c = require('child_process').spawn(process.execPath, [path.join(__dirname, '..', 'src', 'secretHook.js')], {
        env: { PATH: process.env.PATH, HOME: d, AW_SECRET_SOCKET_DIR: socks, PERCH_SECRET_CHECK_DIR: d } });
      let o = '', e = '';
      c.stdout.on('data', (x) => { o += x; }); c.stderr.on('data', (x) => { e += x; });
      c.on('close', (code) => res({ code, o, e }));
      c.stdin.end(JSON.stringify(input));
    });
    const out = await program(post('x ' + S, { transcript_path: tr }));
    assert.deepStrictEqual([out.code, out.e], [0, '']);
    assert.strictEqual(JSON.parse(out.o).hookSpecificOutput.updatedToolOutput.stdout, withheld);

    // an MCP server's answer (note 126), through answer: hidden as aw-mcp-filter hides one, as one unit, ids kept, the
    // notice first, and the turn goes on. A window hides it (the one AW_SECRET_WINDOW names first; here in a socket
    // folder of the answers' own) and holds its values for the hook's parent, the Claude Code that runs the hook, each
    // under its handle. With no window, none that answers in time, a reply that isn't one, or a parent that isn't
    // Claude Code, the program hides it itself, without handles, by the user's exceptions (check.json's). Where nothing
    // can be replaced, no window is asked
    {
      const { startSecretServer, createHeldValues } = require('../src/secretServer');
      const { sha256Hex } = require('../src/secretCheck');
      const K = AKIA, S = RAND, R = j('Hw7mXk5Bd9', 'TyFj6sGa1K', 'e5RuLp0QvN', '2kLp4Rt8Zq');   // R: an id's value here
      const LIST = 'mcp__ms365__list-chat-messages', RANDOM = 'Random-looking string', ITEM = "ms365's list-chat-messages";
      const PHH = (n, handle) => PH(n + ', handle ' + handle);
      const OUT = [{ type: 'text', text: `key ${K}\n${S}\nmessageId: ${R}` }];
      const BOTH = 'Hidden from the agent: an AWS access key and a random-looking string, in the output of mcp__ms365__list-chat-messages.';
      // the program hiding it itself: the notice for no window and a blank line first, no handles, the id kept
      const ALONE = answerNotice({ shim: null }) + '\n\n';
      const BY_ITSELF = { systemMessage: BOTH, hookSpecificOutput: { hookEventName: 'PostToolUse',
        updatedToolOutput: [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + PH(RANDOM) + '\nmessageId: ' + R }] } };
      const list = (response, x) => post('', Object.assign({ tool_name: LIST, tool_input: { chatId: 'c1' }, tool_response: response, transcript_path: tr }, x));
      // the window, in this process, as secretServer.test.js's: 4242 at s1 runs; its handles are kkkkkk for K and ssssss
      // for any other value
      const msocks = shortTmp('secrethook-mcp-'), winPid = 5151, winHeld = createHeldValues(), HOLDER = 'process:4242:s1';
      closing.push(async () => fs.rmSync(msocks, { recursive: true, force: true }));
      const hiding = { exceptions: () => ({ ignore: [], allowed: [] }), handleOf: (v) => (v === K ? 'kkkkkk' : 'ssssss'), shim: '/g/aw-secret' };
      const win = await startSecretServer({ dir: msocks, held: winHeld, ask: () => false, pid: winPid, hiding,
        readProc: (pid) => (pid === 4242 ? { pid: 4242, start: 's1' } : null) });
      closing.unshift(() => win.close());
      // the hook's parent, Claude Code, as the hook reads it. Each call has an o of its own: answer reads the settings
      // into the one it is given
      const claude = { pid: 4242, ppid: 1, start: 's1', exe: '/usr/local/bin/claude', argv: ['claude'] };
      const readProc = (pid) => (pid === 4242 ? claude : null);
      const mo = (socketDir = msocks, more) => Object.assign({ dir: d, env: { AW_SECRET_SOCKET_DIR: socketDir, AW_SECRET_WINDOW: String(winPid) },
        ppid: 4242, readProc }, more);
      // a stand-in window, in a socket folder of its own: the requests it gets, and its reply to each, or none (it takes
      // the connection and says nothing)
      const standIn = async (reply) => {
        const folder = shortTmp('secrethook-sw-'), requests = [], conns = new Set();
        const srv = net.createServer((c) => {
          conns.add(c); c.on('close', () => conns.delete(c)); c.on('error', () => {});
          let buf = '';
          c.on('data', (x) => {
            buf += x; const nl = buf.indexOf('\n'); if (nl < 0) return;
            const msg = JSON.parse(buf.slice(0, nl)); requests.push(msg);
            const r = reply(msg);
            if (r !== undefined) c.end(JSON.stringify(r) + '\n');
          });
        });
        await new Promise((res) => srv.listen(path.join(folder, 'window-7.sock'), res));
        let closed = null;
        const close = () => closed || (closed = new Promise((res) => {
          for (const c of conns) c.destroy();
          srv.close(() => { fs.rmSync(folder, { recursive: true, force: true }); res(); });
        }));
        closing.push(close);
        return { folder, requests, close };
      };
      const empty = shortTmp('secrethook-none-');   // a socket folder with no window in it
      closing.push(async () => fs.rmSync(empty, { recursive: true, force: true }));

      // the window: each value with its handle, the id kept, its notice first; no continue, no additionalContext. It
      // holds what it hid for the hook's Claude Code, with where it came from
      let r = await answer(list(OUT), mo());
      assert.deepStrictEqual(r, { systemMessage: BOTH, hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text',
        text: answerNotice({ shim: '/g/aw-secret' }) + '\n\nkey ' + PHH('AWS access key', 'kkkkkk') + '\n' + PHH(RANDOM, 'ssssss') + '\nmessageId: ' + R }] } }, 'the window');
      assert.deepStrictEqual(winHeld.list(HOLDER).map((x) => [x.handle, x.rule, x.where.item]), [['kkkkkk', 'AWS access key', ITEM], ['ssssss', RANDOM, ITEM]]);
      assert.strictEqual(winHeld.byHandle('kkkkkk').value, K, 'the window holds the key for 4242');
      winHeld.release(HOLDER);

      // no window, one that answers {} (as a window from before the hide does), one that refuses: the program hides it
      // itself, and says the same. Each window is asked the look's `any`, then the hide: the texts, each one's field, the
      // holder, where they came from and the look's finds
      const answersNothing = await standIn(() => ({})), refuses = await standIn(() => ({ refused: 'not-running' }));
      for (const [label, socketDir] of [['no window', empty], ['{}', answersNothing.folder], ['a refusal', refuses.folder]]) {
        assert.deepStrictEqual(await answer(list(OUT), mo(socketDir)), BY_ITSELF, label);
      }
      const HIDE = { op: 'hide', texts: ['text', OUT[0].text], fields: ['type', 'text'], holder: { pid: 4242, start: 's1' }, where: { item: ITEM }, hits: [] };
      assert.deepStrictEqual([answersNothing.requests, refuses.requests], [[{ op: 'any' }, HIDE], [{ op: 'any' }, HIDE]]);
      // Review Focus 2: a window that takes the connection and says nothing, to the look or to the hide alone: the
      // program hides it itself once windowsMs is spent, well inside Claude Code's 10 s. What it was asked first: the
      // look's `any`, and then, given an answer to it, the hide
      for (const [label, reply, ops] of [['silent', () => undefined, ['any']], ['silent to the hide', (m) => (m.op === 'any' ? { any: false } : undefined), ['any', 'hide']]]) {
        const silent = await standIn(reply), start = Date.now();
        assert.deepStrictEqual(await answer(list(OUT), mo(silent.folder, { windowsMs: 300 })), BY_ITSELF, label);
        const took = Date.now() - start;
        assert.ok(took < 2000, `${label}: settled in ${took} ms`);
        assert.deepStrictEqual(silent.requests.map((m) => m.op).slice(0, ops.length), ops, label);
        await silent.close();
      }
      // a parent that isn't Claude Code (a shell that didn't exec the program would exit at once, and its values with
      // it), one that can't be read, or one with no start: no holder, and no window asked at all, not even for the look
      const recorder = await standIn(() => ({}));
      for (const [label, proc] of [['a shell', { ...claude, exe: '/bin/sh', argv: ['sh'] }], ['unread', null], ['no start', { ...claude, start: '' }]]) {
        assert.deepStrictEqual(await answer(list(OUT), mo(recorder.folder, { readProc: () => proc })), BY_ITSELF, label);
      }
      assert.deepStrictEqual(recorder.requests, [], 'no request');

      // the look's finds join the hide: R, which only another window holds (B, its handle rrrrrr), is hidden by the one
      // AW_SECRET_WINDOW names with its own handle for it, never B's, and held by it after
      const bHeld = createHeldValues();
      bHeld.hold('tab:b', [{ handle: 'rrrrrr', value: R, rule: RANDOM, where: {} }]);
      const b = await startSecretServer({ dir: msocks, held: bHeld, ask: () => false, pid: 5252 });
      closing.unshift(() => b.close());
      r = await answer(list([{ type: 'text', text: `see ${R}` }]), mo());
      await b.close();
      assert.deepStrictEqual(r, { systemMessage: 'Hidden from the agent: a random-looking string, in the output of mcp__ms365__list-chat-messages.',
        hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text', text: answerNotice({ shim: '/g/aw-secret' }) + '\n\nsee ' + PHH(RANDOM, 'ssssss') }] } }, 'the look\'s find');
      assert.strictEqual(winHeld.byHandle('ssssss').value, R, 'held by the window that hid it');
      winHeld.release(HOLDER);

      // a window's reply that still holds, whole, a value the look found (one the exceptions don't cover) is no reply,
      // and the program hides the answer itself with the look's finds, without handles: a window on an extension from
      // before those finds joined the hide hides the rules' finds alone. A reply in which the value stands only inside
      // a longer word is one, as the hiding leaves it there. R, held by B alone, is an id's value here: the rules keep it
      {
        const { hideTexts } = require('../src/secretHide');
        const IDS = [{ type: 'text', text: `key ${K}\nmessageId: ${R}` }];
        // the older window, named by AW_SECRET_WINDOW: it holds nothing, and hides the rules' finds with its handles
        const older = await standIn((m) => (m.op === 'any' ? { any: false } : m.op === 'hide'
          ? { texts: hideTexts(m.texts, { keepIds: true, fields: m.fields, handleOf: () => 'oooooo' }).texts, notice: answerNotice({ shim: '/old/aw-secret' }) } : {}));
        const holdsR = createHeldValues();
        holdsR.hold('tab:b', [{ handle: 'rrrrrr', value: R, rule: RANDOM, where: {} }]);
        const b2 = await startSecretServer({ dir: older.folder, held: holdsR, ask: () => false, pid: 5252 });
        closing.unshift(() => b2.close());
        const skewed = (env) => mo(older.folder, { env: { AW_SECRET_SOCKET_DIR: older.folder, ...env } });
        r = await answer(list(IDS), skewed({ AW_SECRET_WINDOW: '7' }));
        assert.deepStrictEqual(r, { systemMessage: BOTH, hookSpecificOutput: { hookEventName: 'PostToolUse',
          updatedToolOutput: [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\nmessageId: ' + PH(RANDOM) }] } }, 'an older window: hidden by the program');
        assert.strictEqual(older.requests.filter((m) => m.op === 'hide').length, 1, 'the older window was asked');
        // this branch's window, beside them and named: its reply, with its handles
        const current = await startSecretServer({ dir: older.folder, held: createHeldValues(), ask: () => false, pid: 5555, hiding,
          readProc: (pid) => (pid === 4242 ? { pid: 4242, start: 's1' } : null) });
        closing.unshift(() => current.close());
        const BY_WINDOW = answerNotice({ shim: '/g/aw-secret' }) + '\n\nkey ' + PHH('AWS access key', 'kkkkkk') + '\nmessageId: ' + PHH(RANDOM, 'ssssss');
        r = await answer(list(IDS), skewed({ AW_SECRET_WINDOW: '5555' }));
        assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, [{ type: 'text', text: BY_WINDOW }], "this branch's window: its reply");
        // (no named find here: beside one, the longer word would be a random-looking find of its own, and hidden)
        r = await answer(list([{ type: 'text', text: `see ${R}\nand x${R}y` }]), skewed({ AW_SECRET_WINDOW: '5555' }));
        assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, [{ type: 'text', text: answerNotice({ shim: '/g/aw-secret' }) + '\n\nsee ' + PHH(RANDOM, 'ssssss')
          + `\nand x${R}y` }], 'R also inside a longer word: its reply');
        await current.close();
        await b2.close();
        await older.close();
      }

      // nothing can be replaced, and no window is asked: a failed call's error (a key there has been seen; the id's value
      // is never reported), and any output of a Claude Code too old to take a replacement, or whose version can't be read
      // (a key may have been seen). Random-looking strings alone are said not hidden; nothing found, nothing said
      r = await answer(fail(`denied: key ${K} for id: ${S}`, { tool_name: LIST, tool_input: { chatId: 'c1' } }), mo(recorder.folder));
      assert.deepStrictEqual(r, { systemMessage: 'The agent has seen an AWS access key, in the output of mcp__ms365__list-chat-messages, which failed. Treat it as exposed: rotate it.',
        hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: text.agentSeen({ found: [{ rule: 'aws-key' }] }) } }, 'a failed call');
      const oldTr = path.join(d, 'old.jsonl');
      fs.writeFileSync(oldTr, '{"type":"assistant","version":"2.1.119"}\n');
      const found = [{ rule: 'aws-key' }, { rule: 'random' }];
      for (const [why, transcript] of [['version', oldTr], ['unknown', undefined]]) {
        assert.deepStrictEqual(await answer(list(OUT, { transcript_path: transcript }), mo(recorder.folder)), { systemMessage: text.mayHaveSeen({ found, tool: LIST, why }),
          hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text.agentSeen({ found }) } }, why);
      }
      assert.deepStrictEqual(await answer(list([{ type: 'text', text: `token ${S}` }], { transcript_path: oldTr }), mo(recorder.folder)),
        { systemMessage: 'The output of mcp__ms365__list-chat-messages held a random-looking string that the secret check could not hide; if it is a key, treat it as exposed.' }, 'unhidden');
      assert.strictEqual(await answer(list([{ type: 'text', text: `build ${S}` }], { transcript_path: oldTr }), mo(recorder.folder)), null, 'nothing found');
      // ... and there too the user's exceptions count (check.json's): a key its ignore covers, or one marked Not a
      // secret, is not reported, in a failed call's error or in an old Claude Code's answer
      const excusing = [['ignore', { ignore: [K], allowed: [] }], ['Not a secret', { ignore: [], allowed: [sha256Hex(K)] }]];
      for (const [name, exceptions] of excusing) {
        fs.writeFileSync(path.join(d, 'check.json'), JSON.stringify({ enabled: true, commands: [], ...exceptions }));
        const failedCall = fail(`denied: key ${K}`, { tool_name: LIST, tool_input: { chatId: 'c1' } });
        assert.strictEqual(await answer(failedCall, mo(recorder.folder)), null, 'a failed call, ' + name);
        const oldAnswer = list([{ type: 'text', text: `key ${K}` }], { transcript_path: oldTr });
        assert.strictEqual(await answer(oldAnswer, mo(recorder.folder)), null, 'an old Claude Code, ' + name);
      }
      fs.rmSync(path.join(d, 'check.json'));
      assert.deepStrictEqual(recorder.requests, [], 'no request');

      // the exceptions are the user's, check.json's top level, not a folder's own (the window's are its own: the user's,
      // secretServer.test.js). With no window, a value marked Not a secret is kept, and one only the folder's ignore
      // excuses is hidden; that ignore still counts for a command's output
      fs.writeFileSync(path.join(d, 'check.json'), JSON.stringify({ enabled: true, ignore: [], commands: [], allowed: [sha256Hex(S)] }));
      assert.deepStrictEqual(await answer(list(OUT), mo(empty)), { systemMessage: 'Hidden from the agent: an AWS access key, in the output of mcp__ms365__list-chat-messages.',
        hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + S + '\nmessageId: ' + R }] } }, 'Not a secret');
      // ... and kept while a window holds S: through that window's hide (its exceptions the user's, as check.json's), and
      // through the program's own, given the look's find of S by a window that answers the hide {}
      {
        const okSocks = shortTmp('secrethook-ok-'), byHit = shortTmp('secrethook-hit-');
        closing.push(async () => { fs.rmSync(okSocks, { recursive: true, force: true }); fs.rmSync(byHit, { recursive: true, force: true }); });
        const holding = () => { const h = createHeldValues(); h.hold('tab:a', [{ handle: 'ssssss', value: S, rule: RANDOM, where: {} }]); return h; };
        const ok = await startSecretServer({ dir: okSocks, held: holding(), ask: () => false, pid: 5353, readProc: (pid) => (pid === 4242 ? { pid: 4242, start: 's1' } : null),
          hiding: { ...hiding, exceptions: () => ({ ignore: [], allowed: [sha256Hex(S)] }) } });
        closing.unshift(() => ok.close());
        const old = await startSecretServer({ dir: byHit, held: holding(), ask: () => false, pid: 5454 });
        closing.unshift(() => old.close());
        r = await answer(list(OUT), mo(okSocks, { env: { AW_SECRET_SOCKET_DIR: okSocks, AW_SECRET_WINDOW: '5353' } }));
        assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, [{ type: 'text', text: answerNotice({ shim: '/g/aw-secret' }) + '\n\nkey ' + PHH('AWS access key', 'kkkkkk')
          + '\n' + S + '\nmessageId: ' + R }], 'Not a secret, through the window that holds it');
        r = await answer(list(OUT), mo(byHit, { env: { AW_SECRET_SOCKET_DIR: byHit, AW_SECRET_WINDOW: '5454' } }));
        assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + S + '\nmessageId: ' + R }],
          'Not a secret, through the program, given the look\'s find');
        await ok.close();
        await old.close();
      }
      fs.writeFileSync(path.join(d, 'check.json'), JSON.stringify({ enabled: true }));   // on, with no exceptions of its own
      fs.mkdirSync(path.join(d, 'folders'));
      fs.writeFileSync(folderFile(d, '/w/a'), JSON.stringify({ path: '/w/a', ignore: [S] }));
      assert.deepStrictEqual(await answer(list(OUT), mo(empty)), BY_ITSELF, 'the folder\'s own ignore');
      assert.strictEqual(await answer(post(`b ${S}`, { transcript_path: tr }), mo(empty)), null, 'a command\'s output: the folder\'s ignore counts');
      fs.rmSync(path.join(d, 'folders'), { recursive: true });

      // Review Focus 5: the user's own servers are checked as Read is: a key in the codebase search's output withholds
      // it and stops the turn
      r = await answer(list([{ type: 'text', text: `key ${K}` }], { tool_name: 'mcp__codebase__codebase_search', tool_input: { query: 'aws keys' } }), mo());
      assert.deepStrictEqual([r.continue, r.systemMessage], [false, 'Kept from the agent: an AWS access key, in the output of mcp__codebase__codebase_search.']);
      // an answer that can't be read (a getter that throws): said not checked, no window asked
      const unread = list([{ type: 'text', text: 'x' }]);
      Object.defineProperty(unread.tool_response[0], 'text', { enumerable: true, get() { throw new Error('boom'); } });
      assert.deepStrictEqual(await answer(unread, mo(recorder.folder)), { systemMessage: 'The secret check could not check the output of mcp__ms365__list-chat-messages: the check failed.' });
      // too long to check, in all its strings: said, passed as it came, no window asked. A random-looking string alone,
      // with the window: nothing hidden, nothing said
      r = await answer(list([{ type: 'text', text: 'y'.repeat(MAX_CHECK_CHARS - 3) }]), mo(recorder.folder));   // with its type, 2,000,001 characters
      assert.deepStrictEqual([r, recorder.requests], [{ systemMessage: 'The secret check could not check the output of mcp__ms365__list-chat-messages: it is over 2,000,000 characters.' }, []]);
      assert.strictEqual(await answer(list([{ type: 'text', text: `build ${S}` }]), mo()), null, 'a random-looking string alone');
      assert.deepStrictEqual(winHeld.keys(), [], 'nothing held');

      // respond, given an MCP answer, only marks the session (Sends): answer hides it
      assert.strictEqual(respond(list(OUT, { session_id: 'm1' }), mo()), null);
      assert.strictEqual(fs.readFileSync(path.join(d, 'read', 'm1.txt'), 'utf8'), 'ms365: list-chat-messages\n');
      // a send's answer, after its ask (which is not remembered), and an answer whose session can't be marked (read/ a
      // file, not a folder): hidden, the turn going on. Nothing was marked then: a send after it asks nothing
      assert.strictEqual(respond(send({ session_id: 'm2', tool_use_id: 's-1', tool_input: { chatId: '19:abc', message: `key ${K}` } }), mo())
        .hookSpecificOutput.permissionDecision, 'ask');
      r = await answer(mcpPost('mcp__ms365__send-chat-message', `x ${K}`, { session_id: 'm2', tool_use_id: 's-1', transcript_path: tr }), mo(empty));
      assert.deepStrictEqual(r, { systemMessage: 'Hidden from the agent: an AWS access key, in the output of mcp__ms365__send-chat-message.',
        hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text', text: ALONE + 'x ' + PH('AWS access key') }] } }, 'a send\'s answer');
      const noMarks = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-blocked-'));
      closing.push(async () => fs.rmSync(noMarks, { recursive: true, force: true }));
      fs.writeFileSync(path.join(noMarks, 'read'), 'a file, not a folder');
      fs.writeFileSync(path.join(noMarks, 'check.json'), JSON.stringify({ enabled: true }));
      r = await answer(mcpPost('mcp__jira__jira_get_issue', `x ${K}`, { session_id: 'b1', transcript_path: tr }), { dir: noMarks, env: { AW_SECRET_SOCKET_DIR: empty } });
      assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput[0].text], [undefined, ALONE + 'x ' + PH('AWS access key')], 'its session not marked');
      assert.strictEqual(respond(send({ session_id: 'b1' }), { dir: noMarks, env: {} }), null, 'nothing marked');
    }
  } finally {
    server.close();
    for (const close of closing) await close();
    fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(socks, { recursive: true, force: true });
  }
  console.log('secretHook held OK');
})().catch((e) => { console.error(e); process.exit(1); });
