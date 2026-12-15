'use strict';
// Note 123's chain end to end, with no Claude in it. A chat message sends a key pair, as the one that started the note
// did. The Teams part's mirror writes the chat's copy; a real window holds what the copy hid (startSecretValues, as
// each VS Code window runs it); the agent's command runs in a real bash under a stand-in Claude Code
// (fixtures/claude-code/cli.js), with aw-secret asking the window and a stand-in aws recording what it got. What the
// agent is given back then goes through the tab's secret check (claudeAgent.js's hooks), on and off. The last test
// reads the same message the other way, through the Microsoft 365 MCP server, which the copies do not cover.
// With the check off, a value reaches the agent in each of them: a known gap. Those legs assert what should happen,
// the value kept from the agent, and are marked todo: node:test runs them and reports them failing, without failing
// the run. When one passes, its gap is closed: take its todo off. The last test's last leg reads the message through
// aw-mcp-filter (note 124), in front of a stand-in for the server: there, with the check off, the agent is given a
// handle, not the key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');

const { shortTmp } = require('../parts/agents/test/shortTmp');
const { startSecretValues, askText } = require('../parts/agents/src/secretServer');
const { secretHooks } = require('../parts/agents/src/claudeAgent');
const programHook = require('../parts/agents/src/secretHook');
const { filterEntry } = require('../parts/agents/src/mcpFiltered');
const { createMirror } = require('../parts/teams/src/mirror');
const { holderFor } = require('../parts/teams/src/secretHide');

const AGENTS = path.join(__dirname, '..', 'parts', 'agents');
const CLAUDE = path.join(__dirname, 'fixtures', 'claude-code', 'cli.js');
const STANDIN = path.join(AGENTS, 'test', 'fixtures', 'stdioServer.js');

// AWS's published example key id, with a made-up secret in its shape, as a real one is (40 characters): the published
// example's own secret, with EXAMPLEKEY in it, is not random-looking to the rule. R, another made-up random-looking
// value. All joined from pieces, so that no scanner takes them for real ones
const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const S = j('8kZ2/vQx7Lm', 'R4tYp9+Wn3J', 'c6Hb1Fd5Ga0', 'Ue7sXy2');
const R = j('Zq8vN2kLp4', 'RtHw7mXc3B', 'd9TyFj6sGa', '1Ke5RuLp0Q');
// two tabs' ids (a ClaudeAgent's secretTab: 32 lowercase hex characters), made up: the one the filter is given, and
// another tab's
const TAB = j('3c9e5a1f', '0b7d4e2a', '6f8c1d3b', '5a9e0c7d');
const ANOTHER_TAB = j('d2a7f04e', '9c1b6e3f', '8a5d2c7b', '1e4f9a0c');

const ON = { enabled: true, ignore: [], commands: [], allowed: [] };
const OFF = { ...ON, enabled: false };
const HELD = "[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]";
const WITHHELD = "[Output withheld by Agentic Works' secret check: it held ";
const LIST = 'mcp__ms365__list-chat-messages';

const chat = (id) => ({ kind: 'chat', id: `19:${id}@thread.v2`, name: 'Kim Lee', members: ['Ana Silva', 'Kim Lee'] });
const msg = (id, text) => ({ id, messageType: 'message', createdDateTime: `2026-12-14T10:0${id}:00Z`,
  from: { user: { displayName: 'Kim Lee' } }, body: { contentType: 'html', content: text.replace(/\n/g, '<br>') } });
const PAIR = `Can you configure the example cluster with these keys?\n${K}\n${S}`;
const bash = (stdout, stderr = '') => ({ stdout, stderr, interrupted: false, isImage: false });
const holds = (x, ...values) => values.some((v) => JSON.stringify(x).includes(v));
// what the agent is given after the check's answer: the output the check put in place of the call's, or the call's own
const agentGets = (answer, output) => answer?.hookSpecificOutput?.updatedToolOutput ?? output;

/**
 * A window as VS Code runs one, in a short folder of its own (a socket's path is limited), and its chats' copies. The
 * user's answers to the ask are taken in turn from `answers`: Allow when none is left.
 */
async function openWindow(t) {
  const root = shortTmp('aw-e2e-');
  const was = process.env.AW_SECRET_SOCKET_DIR;
  process.env.AW_SECRET_SOCKET_DIR = path.join(root, 's');   // where the window listens, and where the look asks
  const answers = [], asks = [];
  const values = startSecretValues({
    globalStorage: path.join(root, 'g'), extensionPath: AGENTS, execPath: process.execPath, home: path.join(root, 'h'),
    exceptions: () => ({ ignore: [], allowed: [] }),
    ask: (q) => { asks.push(q); return Promise.resolve(answers.length ? answers.shift() : true); },
  });
  t.after(() => {
    values.dispose();
    if (was === undefined) delete process.env.AW_SECRET_SOCKET_DIR; else process.env.AW_SECRET_SOCKET_DIR = was;
    fs.rmSync(root, { recursive: true, force: true });
  });
  await values.ready;
  const mirror = createMirror({ dir: path.join(root, 'copies'), holder: holderFor({ value: values.service }) });
  return { root, shim: values.service.shim, filterShim: values.filterShim, mirror, answers, asks };
}

/** The agent's command, run as Claude Code runs a Bash call, with the stand-in aws first on the PATH. */
function asAgent(w, command) {
  const bin = path.join(w.root, 'bin');
  if (!fs.existsSync(bin)) {
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'aws'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${path.join(w.root, 'aws-got')}'\n`, { mode: 0o700 });
    // the shell's snapshot, read after anything BASH_ENV does, as Claude Code's is: the stand-in first on the PATH, no
    // aws function, and AWS's own files in the temp folder, so that an aws on this machine never gets the values or
    // writes to ~/.aws
    fs.writeFileSync(path.join(w.root, 'snapshot.sh'), [
      `export PATH='${bin}':"$PATH"`,
      'unset -f aws 2>/dev/null',
      `export AWS_CONFIG_FILE='${path.join(w.root, 'aws-config')}' AWS_SHARED_CREDENTIALS_FILE='${path.join(w.root, 'aws-credentials')}'`,
      '',
    ].join('\n'));
  }
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [CLAUDE, command, path.join(w.root, 'snapshot.sh'), path.join(w.root, 'cwd')],
      { env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** What the stand-in aws was run with, one call to a line. */
function awsGot(w) {
  try { return fs.readFileSync(path.join(w.root, 'aws-got'), 'utf8').split('\n').filter(Boolean); } catch { return []; }
}

/**
 * The tab's secret check on one call's output (claudeAgent.js's hooks), as Claude Code calls it after the call, in the
 * session `session`. ccVersion: the tab's Claude Code, as its start message says; the tabs run their own, recent enough
 * to take a replacement. tab: the tab's id (the agent's secretTab), which its Claude Code passes on to the servers it
 * starts; by default one of its own, as each ClaudeAgent makes.
 */
function tabCheck(cfg, ccVersion = '2.1.333', session = 'tab-1', tab = randomBytes(16).toString('hex')) {
  const seen = [], stops = [];
  const agent = { opts: { toolCheck: { config: () => cfg } }, emit: (ev) => seen.push(ev), _stop: async () => { stops.push('stop'); },
    ccVersion, secretTab: tab, pendingAsks: new Set(), asked: new Set(), replaced: new Map(), waiting: [] };
  const after = secretHooks(agent).PostToolUse[0].hooks[0];
  let n = 0;
  const check = (tool, input, response) => {
    const id = 'call-' + (++n);
    return after({ hook_event_name: 'PostToolUse', session_id: session, tool_name: tool, tool_input: input, tool_response: response, tool_use_id: id },
      id, { signal: new AbortController().signal });
  };
  return { check, seen, stops };
}

/**
 * aw-mcp-filter run from the window's shim in front of the stand-in server (parts/agents/test/fixtures/stdioServer.js),
 * under the name ms365, as a client starts it: under a stand-in for Claude Code, a shell that stays the filter's parent
 * and is a child of this process, the window (AW_SECRET_WINDOW), as a tab's Claude Code is; with a home of its own, the
 * tab's id TAB (AW_SECRET_TAB), and `env`. `request(msg)` resolves the answer with the message's id; none within 10 s
 * fails the test. `claudeCode` is the stand-in's pid. After the test its input closes, as when the client goes, and it
 * ends with the server. One still running 10 s later is killed, with the stand-in and the server, and the test fails:
 * the stand-in leads a process group of its own, which the filter and the server are in too, and the group is killed.
 */
function startFilter(t, w, env) {
  const home = path.join(w.root, 'filter-home');
  fs.mkdirSync(home);
  // `; exit $?` keeps sh from exec'ing the shim: sh stays, as the filter's parent. Detached, it leads a process group
  const p = spawn('/bin/sh', ['-c', '"$@"; exit $?', 'claude-code', w.filterShim, '--name', 'ms365', '--', process.execPath, STANDIN],
    { detached: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, HOME: home, AW_SECRET_SOCKET_DIR: process.env.AW_SECRET_SOCKET_DIR,
      AW_SECRET_WINDOW: String(process.pid), AW_SECRET_TAB: TAB, ...env } });
  const answers = new Map(), waiting = new Map();   // the answers by id; by id, the request waiting for each
  let rest = '', stderr = '';                       // a line not ended yet; what the filter wrote on stderr
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      try { const m = JSON.parse(line); answers.set(m.id, m); waiting.get(m.id)?.(); } catch { /* not an answer */ }
    }
  });
  p.stderr.setEncoding('utf8');
  p.stderr.on('data', (d) => { stderr += d; });
  p.stdin.on('error', () => {});   // written to after it has gone
  const exited = new Promise((resolve) => { p.on('close', resolve); p.on('error', resolve); });
  t.after(async () => {
    p.stdin.end();
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(resolve, 10000, 'late'); });
    const end = await Promise.race([exited, late]);
    clearTimeout(timer);
    if (end === 'late') {
      // the stand-in's group: the stand-in, the filter and the server, none left holding this process's pipes
      try { process.kill(-p.pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
      throw new Error(`aw-mcp-filter did not end in 10 s. ${stderr}`);
    }
  });
  return {
    request: (msg) => new Promise((resolve, reject) => {
      const late = () => reject(new Error(`aw-mcp-filter gave no answer to ${msg.method} in 10 s. ${stderr}`));
      const timer = setTimeout(late, 10000);
      waiting.set(msg.id, () => { clearTimeout(timer); resolve(answers.get(msg.id)); });
      p.stdin.write(JSON.stringify(msg) + '\n');
    }),
    claudeCode: p.pid,
  };
}

test("a key pair sent in a chat: hidden in the copy, used by handle in a command, kept from the agent's output", async (t) => {
  const w = await openWindow(t);
  const copy = fs.readFileSync(w.mirror.write(chat('pair'), [msg('1', PAIR)]), 'utf8');

  // the copy: neither value, a handle for each, and how to use one
  assert.ok(!holds(copy, K, S), 'the copy holds neither value');
  const handle = Object.fromEntries([...copy.matchAll(/\[secret hidden: ([^,\]]+), handle ([a-z2-7]{6})\]/g)].map((m) => [m[1], m[2]]));
  assert.deepStrictEqual(Object.keys(handle).sort(), ['AWS access key', 'Random-looking string'], 'the id by its rule, the secret beside it');
  assert.ok(copy.includes(`v="$('${w.shim}' <h>)" || exit 1`), 'the copy says how to use one');

  // the agent's command, written as the copy says: the handles, never the values
  const configure = [
    `k="$('${w.shim}' ${handle['AWS access key']})" || exit 1`,
    `s="$('${w.shim}' ${handle['Random-looking string']})" || exit 1`,
    'aws configure set aws_access_key_id "$k" --profile throwaway && aws configure set aws_secret_access_key "$s" --profile throwaway',
  ].join('; ');
  let r = await asAgent(w, configure);
  assert.deepStrictEqual(r, { code: 0, stdout: '', stderr: '' }, 'nothing printed, nothing for the agent to see');
  assert.deepStrictEqual(awsGot(w), [`configure set aws_access_key_id ${K} --profile throwaway`,
    `configure set aws_secret_access_key ${S} --profile throwaway`], 'aws got both values');
  // the user was asked once, for every value the command names: each by its rule and chat, never the value, and the
  // command whole
  assert.strictEqual(w.asks.length, 1);
  const [q] = w.asks;
  assert.deepStrictEqual([q.command, q.values.map((v) => v.rule).sort()], [configure, ['AWS access key', 'Random-looking string']]);
  const shown = askText(q);
  assert.ok(!holds(shown, K, S) && shown.detail.includes('in Kim Lee'), shown.detail);

  // a command that prints a value: its output holds it. The check on withholds the output, finding the value the window
  // holds; off, it reaches the agent, a known gap. Neither the copy nor aw-secret reads the switch: with it off, both
  // work as above
  const echo = `v="$('${w.shim}' ${handle['Random-looking string']})" || exit 1; echo "$v"`;
  r = await asAgent(w, echo);
  assert.deepStrictEqual(r, { code: 0, stdout: S + '\n', stderr: '' });
  const printed = r.stdout;
  const kept = await tabCheck(ON).check('Bash', { command: echo }, bash(printed));
  assert.deepStrictEqual([kept.continue, kept.hookSpecificOutput.updatedToolOutput.stdout], [false, HELD]);
  assert.ok(!holds(kept, S), 'nothing the agent is given holds the value');
  await t.test('the check off: the value is kept from the agent all the same',
    { todo: 'known gap: with the check off, a value a command prints reaches the agent' }, async () => {
      const output = bash(printed);
      const off = await tabCheck(OFF).check('Bash', { command: echo }, output);
      assert.ok(!holds(agentGets(off, output), S), 'the agent is given the value');
    });

  // Deny, for the command naming both values: it stops, and aws is never run. This alone can't show that a No gives
  // nothing: once the ask is answered No, the second value is refused, whatever was done with the first
  w.answers.push(false);
  fs.rmSync(path.join(w.root, 'aws-got'));
  r = await asAgent(w, configure);
  assert.notStrictEqual(r.code, 0);
  assert.match(r.stderr, /aw-secret: the user said no/);
  assert.deepStrictEqual(awsGot(w), []);
  // Deny, for a command naming one value and printing it: a No gives nothing, so the command stops and prints nothing
  w.answers.push(false);
  r = await asAgent(w, echo);
  assert.notStrictEqual(r.code, 0);
  assert.strictEqual(r.stdout, '', 'nothing printed');
  assert.match(r.stderr, /aw-secret: the user said no/);
  assert.ok(!holds(r, S), 'the value is nowhere in what the command gave');
});

test('the shapes a copy keeps as written: the check on hides them where they stand when the agent reads the copy', async (t) => {
  const w = await openWindow(t);
  // the id in one message and the secret alone in the next; then the secret under its label, on the line below it
  const file = w.mirror.write(chat('shapes'), [msg('1', `The key id is ${K}`), msg('2', R), msg('3', `Secret key:\n${R}`)]);
  const copy = fs.readFileSync(file, 'utf8');
  assert.ok(!holds(copy, K), 'the id is hidden');
  assert.strictEqual(copy.split(R).length - 1, 2, 'the secret stays as written, both times (note 123, Best effort)');

  const lines = copy.split('\n').length;
  const read = () => ({ type: 'text',
    file: { filePath: file, content: copy, numLines: lines, startLine: 1, totalLines: lines } });
  const r = await tabCheck(ON).check('Read', { file_path: file }, read());
  assert.notStrictEqual(r.continue, false, 'random-looking strings alone are hidden, not withheld');
  const given = r.hookSpecificOutput.updatedToolOutput.file.content;
  // each line the secret stood on is that line with the secret hidden in its place. Not a count over the whole copy:
  // under a temp folder of 20 characters or fewer, the helper's path in the notice can hold a random-looking run too
  const copyLines = copy.split('\n'), givenLines = given.split('\n');
  assert.strictEqual(givenLines.length, copyLines.length, 'hidden in place, line for line');
  copyLines.forEach((l, i) => {
    if (l.includes(R)) assert.strictEqual(givenLines[i], l.split(R).join('[secret hidden: Random-looking string]'));
  });
  assert.ok(!holds(given, R), given);
  await t.test('the check off: they are kept from the agent all the same',
    { todo: 'known gap: with the check off, the agent reads them as written' }, async () => {
      const output = read();
      const off = await tabCheck(OFF).check('Read', { file_path: file }, output);
      assert.ok(!holds(agentGets(off, output), R), 'the agent is given the secret');
    });
});

test('the same message read through the Microsoft 365 MCP server: the copies do not cover it; the check does, when on', async (t) => {
  const w = await openWindow(t);
  const conv = chat('pair');
  const copy = fs.readFileSync(w.mirror.write(conv, [msg('1', PAIR)]), 'utf8');   // the chat's tab is open
  assert.ok(copy.includes('Do not read the message again through another tool to see a value.'), 'the copy asks the agent not to');
  // the server's answer: the message as it was sent (how it fences a body is left out; it hides nothing)
  const answer = (body) => [{ type: 'text', text: `Messages in chat ${conv.id}:\n[2026-12-14 10:01] Kim Lee:\n${body}` }];
  const input = { chatId: conv.id };
  // a terminal session, through the program's hook (secretHook.js): it reads Claude Code's version from the session's
  // file, and asks the windows for the values they hold. The call's output is the server's answer holding body, or the
  // output given
  let calls = 0;
  const terminal = async (cfg, version, body, output = answer(body)) => {
    const transcript = path.join(w.root, `session-${version}.jsonl`);
    fs.writeFileSync(transcript, JSON.stringify({ type: 'user', version }) + '\n');
    const call = { hook_event_name: 'PostToolUse', session_id: 'terminal-1', transcript_path: transcript, cwd: w.root,
      tool_name: LIST, tool_input: input, tool_response: output, tool_use_id: 'call-' + (++calls) };
    const o = { dir: path.join(w.root, 'program'), gated: cfg.enabled ? cfg : null,
      env: { AW_SECRET_SOCKET_DIR: process.env.AW_SECRET_SOCKET_DIR } };
    return programHook.respond(call, { ...o, held: await programHook.heldFor(call, o) });
  };
  const given = (r) => r.hookSpecificOutput.updatedToolOutput[0].text;

  // the check on, in a tab: withheld whole, and the turn ends at the call
  let r = await tabCheck(ON).check(LIST, input, answer(PAIR));
  assert.strictEqual(r.continue, false);
  assert.match(r.stopReason, new RegExp(`^Kept from the agent: .+, in the output of ${LIST}\\.$`));
  assert.ok(given(r).startsWith(WITHHELD), given(r));
  assert.ok(!holds(r, K, S), 'nothing the agent is given holds a value');

  // the secret alone in the answer (the id in a message the call did not return): while the chat's tab is open, the
  // window holds it, and the answer is withheld as a value hidden in a copy, in a tab and in a terminal; once the tab
  // closes, the random-looking rule alone hides it where it stands
  r = await tabCheck(ON).check(LIST, input, answer(S));
  assert.deepStrictEqual([r.continue, given(r)], [false, HELD]);
  r = await terminal(ON, '2.1.333', S);
  assert.deepStrictEqual([r.continue, given(r)], [false, HELD]);
  w.mirror.closed(conv.id);
  r = await tabCheck(ON).check(LIST, input, answer(S));
  assert.notStrictEqual(r.continue, false);
  assert.ok(!holds(r, S) && given(r).includes('[secret hidden: Random-looking string]'), given(r));

  // a Claude Code too old to take a replacement (before 2.1.321): the tab stops the turn before the agent goes on
  const old = tabCheck(ON, '2.1.119');
  assert.deepStrictEqual(await old.check(LIST, input, answer(PAIR)), {});
  assert.deepStrictEqual([old.stops, old.seen[old.seen.length - 1].outcome], [['stop'], 'heldBack']);

  // in a terminal: withheld by a Claude Code from 2.1.321; an older one can't take a replacement, so the user is told
  // the agent may have seen the values, and the answer goes on
  r = await terminal(ON, '2.1.333', PAIR);
  assert.deepStrictEqual([r.continue, given(r).startsWith(WITHHELD), holds(r, K, S)], [false, true, false]);
  r = await terminal(ON, '2.1.119', PAIR);
  assert.ok(r.continue === undefined && !('updatedToolOutput' in r.hookSpecificOutput), 'not replaced');
  assert.match(r.systemMessage, /^The agent may have seen .+\. Treat it as exposed: rotate it\.$/);

  // the check off: the answer reaches the agent whole, in a tab and in a terminal. Known gaps: the server's weakness,
  // accepted in note 123
  await t.test('the check off, in a tab: the values are kept from the agent all the same',
    { todo: 'known gap: with the check off, the answer reaches the agent whole' }, async () => {
      const output = answer(PAIR);
      const off = await tabCheck(OFF).check(LIST, input, output);
      assert.ok(!holds(agentGets(off, output), K, S), 'the agent is given the values');
    });
  await t.test('the check off, in a terminal: the values are kept from the agent all the same',
    { todo: 'known gap: with the check off, the answer reaches the agent whole' }, async () => {
      const off = await terminal(OFF, '2.1.333', PAIR);
      assert.ok(!holds(agentGets(off, answer(PAIR)), K, S), 'the agent is given the values');
    });

  // through aw-mcp-filter (note 124), in front of a stand-in for the server: the filter hides the values before the
  // client reads the answer, whatever the check's switch says, and the window holds them while the filter runs. The
  // chat's tab closed above: the window holds them for the filter alone. Claude Code, here a stand-in that stays the
  // filter's parent, gives the filter its session's id (CLAUDE_CODE_SESSION_ID) and, a tab's, the tab's id
  // (AW_SECRET_TAB); the answer's last line is an id the filter keeps, R, which the check would hide
  await t.test('through aw-mcp-filter, the check off: the agent gets a handle, not the key', async (leg) => {
    const SESSION = 'terminal-1';
    const f = startFilter(leg, w, { STANDIN_ANSWER: `${answer(PAIR)[0].text}\nmessageId: ${R}`, CLAUDE_CODE_SESSION_ID: SESSION });
    await f.request({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    const read = await f.request({ jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'list-chat-messages', arguments: input } });
    const output = read.result.content;   // the output of LIST: the result's blocks, as `answer` gives the server's

    // the check off, in a tab and in a terminal: the agent gets the answer as the filter gave it. Neither value, a
    // handle in place of the key, and first, the notice naming aw-secret
    const gets = agentGets(await tabCheck(OFF).check(LIST, input, output), output);
    assert.deepStrictEqual(agentGets(await terminal(OFF, '2.1.333', null, output), output), gets);
    assert.ok(!holds(gets, K, S), 'the agent is given a value');
    const said = gets.map((b) => b.text).join('\n');
    const handle = Object.fromEntries([...said.matchAll(/\[secret hidden: ([^,\]]+), handle ([a-z2-7]{6})\]/g)]
      .map((m) => [m[1], m[2]]));
    assert.ok(handle['AWS access key'], said);
    assert.ok(gets[0].text.includes(`v="$('${w.shim}' <h>)" || exit 1`), gets[0].text);

    assert.ok(holds(gets, R), 'the id kept');

    // the check on leaves a filtered server's answers to the filter when the files allow it and the window holds a live
    // filter of the session that the asking Claude Code started (Ruling 41's fix): a terminal's hook names its parent,
    // its Claude Code; a tab names its id, and its window, whose child the tab's Claude Code is. The agent gets this one
    // as the filter gave it. In a terminal, through the program's own gate and proof (answer), with a home and a managed
    // settings folder of its own, the hook's parent given (ppid); in a tab, its files' answer given
    const home = path.join(w.root, 'claude-home'), cwd = path.join(w.root, 'work');
    fs.mkdirSync(home); fs.mkdirSync(cwd);
    const own = { type: 'stdio', command: process.execPath, args: [STANDIN] };
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { ms365: filterEntry(own, { name: 'ms365', shim: w.filterShim }) } }));
    const transcript = path.join(w.root, 'session-filtered.jsonl');
    fs.writeFileSync(transcript, JSON.stringify({ type: 'user', version: '2.1.333' }) + '\n');
    const gated = (session, ppid) => programHook.answer({ hook_event_name: 'PostToolUse', session_id: session, transcript_path: transcript, cwd,
      tool_name: LIST, tool_input: input, tool_response: output, tool_use_id: 'call-' + (++calls) },
    { dir: path.join(w.root, 'program'), env: { AW_SECRET_SOCKET_DIR: process.env.AW_SECRET_SOCKET_DIR }, home, managedDir: path.join(w.root, 'managed'), ppid });
    const filesSay = { ...ON, filtered: (s) => s === 'ms365' };
    assert.strictEqual(await gated(SESSION, f.claudeCode), null, 'in a terminal: nothing replaced');
    assert.deepStrictEqual(await tabCheck(filesSay, '2.1.333', SESSION, TAB).check(LIST, input, output), {}, 'in a tab: nothing replaced');
    // it can fail: in another session (one started before the entry moved, or after a /clear) no live filter holds it,
    // so the check runs, and acts: the id the filter kept is hidden. So it does in the filter's session run by another
    // Claude Code (Ruling 41's case: a session resumed in a second process keeps its id): a terminal's hook whose
    // parent isn't the filter's (this process, which runs), a tab whose id isn't the one the filter was given
    for (const [where, r2] of [
      ['terminal, another session', await gated('terminal-0', f.claudeCode)],
      ['tab, another session', await tabCheck(filesSay, '2.1.333', 'tab-0', TAB).check(LIST, input, output)],
      ['terminal, another Claude Code', await gated(SESSION, process.pid)],
      ['tab, another Claude Code', await tabCheck(filesSay, '2.1.333', SESSION, ANOTHER_TAB).check(LIST, input, output)],
    ]) {
      const replaced = r2 && r2.hookSpecificOutput && r2.hookSpecificOutput.updatedToolOutput;
      assert.ok(replaced && !holds(replaced, R, K, S), `in a ${where}: checked, the id hidden`);
      assert.ok(replaced.some((b) => b.text.includes('[secret hidden: Random-looking string]')), JSON.stringify(replaced));
    }
    // ... and so does a filter entry the files don't allow: the server's own entry beside it, in the managed settings
    fs.mkdirSync(path.join(w.root, 'managed', 'managed-settings.d'), { recursive: true });
    fs.writeFileSync(path.join(w.root, 'managed', 'managed-settings.d', '50-mcp.json'), JSON.stringify({ managedMcpServers: { ms365: own } }));
    assert.ok((await gated(SESSION, f.claudeCode)).hookSpecificOutput.updatedToolOutput, 'the managed settings run it as itself: checked');
    fs.rmSync(path.join(w.root, 'managed'), { recursive: true });

    // the agent uses the key by its handle, as a copy's, while the filter runs: aws gets it once the user allows the
    // command, asked once, for the key by its rule
    const configure = [`k="$('${w.shim}' ${handle['AWS access key']})" || exit 1`,
      'aws configure set aws_access_key_id "$k" --profile throwaway'].join('; ');
    assert.deepStrictEqual(await asAgent(w, configure), { code: 0, stdout: '', stderr: '' }, 'nothing printed');
    assert.deepStrictEqual(awsGot(w), [`configure set aws_access_key_id ${K} --profile throwaway`], 'aws got the key');
    assert.deepStrictEqual(w.asks.map((q) => [q.command, q.values.map((v) => v.rule)]),
      [[configure, ['AWS access key']]]);
  });
});
