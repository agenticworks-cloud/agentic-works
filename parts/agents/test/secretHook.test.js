'use strict';
// The program Claude Code runs on each tool call outside the tabs (note 112): what it asks, withholds, hides and says,
// when it steps aside, and which settings it reads. The samples and placeholders are joined from pieces, so the source
// holds no whole key and no whole placeholder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { respond, configFor, versionOf } = require('../src/secretHook');
const { MAX_CHECK_CHARS } = require('../src/toolSecrets');
const { writeCheck, folderFile } = require('../src/secretHookInstall');
const j = (...p) => p.join('');

const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), RAND = j('Zq8vN2kLp4Rt', 'X7wYb1Hc9Ue3', 'Jm5Gd0Fs6Ka8', 'Qx2T');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secrethook-'));
const putCheck = (obj) => fs.writeFileSync(path.join(dir, 'check.json'), typeof obj === 'string' ? obj : JSON.stringify(obj));
const tr = path.join(dir, 'new.jsonl'), oldTr = path.join(dir, 'old.jsonl');
fs.writeFileSync(tr, '{"type":"user","version":"2.1.300"}\n{"type":"assistant","version":"2.1.333"}\n');
fs.writeFileSync(oldTr, '{"type":"assistant","version":"2.1.300"}\n');

const pre = (cmd, x) => Object.assign({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: cmd }, tool_use_id: 'u1', transcript_path: tr }, x);
const post = (out, x) => Object.assign({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u2', transcript_path: tr, tool_response: { stdout: out, stderr: '', interrupted: false, isImage: false } }, x);
const fail = (err, x) => Object.assign({ hook_event_name: 'PostToolUseFailure', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u3', transcript_path: tr, error: err }, x);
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

  // through the real program (PERCH_SECRET_CHECK_DIR=dir): the ask's JSON on stdout, exit 0; garbage in: nothing out, exit 0
  const env = Object.assign({}, process.env, { PERCH_SECRET_CHECK_DIR: dir }); delete env.PERCH_SECRET_CHECK_HOST;
  const run = (input) => spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'secretHook.js')], { input, env, encoding: 'utf8' });
  let p = run(JSON.stringify(pre('vault read secret/x', { session_id: 's6' })));
  assert.strictEqual(p.status, 0);
  assert.deepStrictEqual(JSON.parse(p.stdout).hookSpecificOutput.permissionDecision, 'ask');
  assert.ok(fs.existsSync(path.join(dir, 'asked', 's6.txt')));
  p = run(JSON.stringify(post('fine')));
  assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  p = run('not json {'); assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
  p = run(''); assert.strictEqual(p.status, 0); assert.strictEqual(p.stdout, '');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('secretHook OK');
