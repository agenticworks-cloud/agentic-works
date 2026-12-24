'use strict';
// For trimTranscriptsLive.test.js: run inside a network namespace of its own with only loopback (`unshare -rn`), so nothing
// can leave the machine. The tab's own agent (src/claudeAgent.js) runs the bundled Claude Code, with a home of the test's, a
// made-up key and a stand-in for the Messages API on 127.0.0.1, which does what a prompt says: `DO-GROW 8` writes eight big
// files, `DO-SAY` is answered. What was seen goes to stdout.
//
// stdin: { home, cwd }
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { ClaudeAgent } = require('../src/claudeAgent');
const { claudeThread } = require('../src/handoff');
const { forkSession } = require('../src/sessionStore');
const { trim, keptOf, readLines, DAY } = require('../src/trimTranscripts');

const ip = ['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip'].find((p) => fs.existsSync(p)) || 'ip';
const ON = { enabled: true, days: 7, megabytes: 5 };
const textOf = (c) => (typeof c === 'string' ? c : (Array.isArray(c) ? c : []).map((b) => b.text || (b.type === 'tool_result' ? textOf(b.content) : '')).join(' '));

/** The stand-in. `seen.requests`: what each request of the conversation's own sent, its instructions and its messages; `seen.n`: the number of the last answer. */
async function standIn(cwd, seen) {
  const answer = (q, n) => {
    const asked = q.messages.filter((m) => m.role === 'user').map((m) => textOf(m.content));
    if (/create a detailed summary|summary of the conversation/i.test(asked[asked.length - 1])) return { type: 'text', text: `<summary>MADE-UP SUMMARY ${n}</summary>` };
    // the last prompt that says what to do, and the calls made since
    let at = q.messages.length - 1; while (at >= 0 && !(q.messages[at].role === 'user' && /DO-(GROW|SAY)/.test(textOf(q.messages[at].content)))) at--;
    const said = at < 0 ? [] : [...textOf(q.messages[at].content).matchAll(/DO-(GROW|SAY) ?(\d*)/g)].pop();
    const made = q.messages.slice(at + 1).filter((m) => m.role === 'assistant' && Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_use')).length;
    if (said[1] === 'GROW' && (q.tools || []).some((t) => t.name === 'Write') && made < Number(said[2])) return { type: 'tool_use', id: `toolu_${n}`, name: 'Write', input: { file_path: path.join(cwd, `f${n}.txt`), content: `made-up line ${n} `.repeat(30000) } };
    return { type: 'text', text: `answer ${n}` };
  };
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
      if (!/\/v1\/messages/.test(req.url) || /count_tokens/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"input_tokens":10}'); return; }
      const q = JSON.parse(body), n = ++seen.n;
      if ((q.tools || []).length) seen.requests.push([q.system, q.messages]);
      const block = answer(q, n), text = block.type === 'text';
      const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': `req_${n}` });
      send('message_start', { message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
      send('content_block_start', { index: 0, content_block: text ? { type: 'text', text: '' } : { type: 'tool_use', id: block.id, name: block.name, input: {} } });
      send('content_block_delta', { index: 0, delta: text ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: text ? 'end_turn' : 'tool_use', stop_sequence: null }, usage: { output_tokens: 20 } });
      send('message_stop', {}); res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

async function main() {
  const { home, cwd } = JSON.parse(fs.readFileSync(0, 'utf8'));
  execFileSync(ip, ['link', 'set', 'lo', 'up'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const claude = path.join(home, '.claude'), projects = path.join(claude, 'projects'), seen = { n: 0, requests: [] };
  fs.mkdirSync(claude, { recursive: true, mode: 0o700 }); process.env.CLAUDE_CONFIG_DIR = claude;   // for the Agent SDK's own reader
  const server = await standIn(cwd, seen);
  const env = { CLAUDE_CONFIG_DIR: claude, ANTHROPIC_API_KEY: 'sk-ant-made-up', ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`,
    DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1' };
  /** A tab's process, given each prompt in its turn: its session's id, what it sent, the kinds of events the tab was given, and the notes and errors among them. */
  const run = async (prompts, resume, more = {}) => {
    const notes = [], kinds = new Set(); let done = null; seen.requests = [];
    const emit = (e) => {
      kinds.add(e.kind); if (e.kind === 'note' || e.kind === 'error' || (e.kind === 'result' && !e.ok)) notes.push(`${e.kind}: ${e.text || e.error}`);
      if (e.kind === 'busy' && !e.busy && done) { const d = done; done = null; d(); }
    };
    const agent = new ClaudeAgent({ cwd, resume, env, emit, askPermission: async () => ({ decision: 'allow' }), ...more });
    for (const p of prompts) await new Promise((r) => { done = r; agent.send(p); });
    const id = agent.sessionId; agent.dispose(); await agent.done;
    return { id, notes, kinds: [...kinds].sort(), requests: seen.requests };
  };
  const rows = (text) => text.split('\n').filter(Boolean), trimming = { trim: { config: () => ON } };

  // a session compacted three times, said to be of 12, 9 and 1 days ago, with some of it since
  const { id, notes: made } = await run(['DO-SAY the very first words', 'DO-GROW 8', '/compact', 'DO-SAY the second stretch', 'DO-GROW 3', '/compact', 'DO-SAY the third', 'DO-GROW 3', '/compact', 'DO-SAY since then', 'DO-GROW 1']);
  const file = fs.readdirSync(projects).map((p) => path.join(projects, p, id + '.jsonl')).find((f) => fs.existsSync(f)), back = [12, 9, 1, 0];
  const lines = rows(fs.readFileSync(file, 'utf8')).map((l) => {
    const o = JSON.parse(l), days = back[0]; if (o.subtype === 'compact_boundary') back.shift();
    if (o.timestamp) o.timestamp = new Date(Date.parse(o.timestamp) - days * DAY).toISOString();
    return JSON.stringify(o);
  });
  const whole = lines.map((l) => l + '\n').join('');

  // gone on with from there twice, each time by a process of its own: as it is, and trimmed
  const goOn = (more) => { fs.writeFileSync(file, whole); seen.n = 1000; return run(['DO-SAY gone on with', '/compact', 'DO-SAY after one more compaction'], id, more); };
  const plain = await goOn({});
  // in a window given Claude Code's own switch, whose cut at the compaction would keep nothing of what it cuts off
  const trimmed = await goOn({ ...trimming, env: { ...env, CLAUDE_CODE_TRANSCRIPT_LOCAL_GC: '1' } });
  const parts = await keptOf(file), older = [], live = rows(fs.readFileSync(file, 'utf8'));
  for (const p of parts) for await (const line of readLines(p.file)) older.push(line);
  const kept = { parts: parts.map((p) => p.file), older: older.length, start: older.every((l, i) => l === lines[i]), rest: lines.slice(older.length).every((l) => live.includes(l)) };
  const next = await run(['DO-SAY in another process'], id, trimming);

  // what the Agent SDK reads back for the tab, from the file whole and trimmed
  const sdk = await import('@anthropic-ai/claude-agent-sdk');
  const read = async () => (await sdk.getSessionMessages(id, { dir: cwd, includeSystemMessages: true })).map((m) => JSON.stringify([m.type, m.uuid, m.message]));
  fs.writeFileSync(file, whole); for (const p of await keptOf(file)) fs.rmSync(p.file);
  /** A copy of it, gone on with in a process of its own: what that sent, and all that was said in it. */
  const copy = async () => { const of = await forkSession('claude', id, { dir: cwd }); seen.n = 2000; const { notes, requests } = await run(['DO-SAY gone on with in a copy'], of.id); return { notes, requests, said: (await claudeThread(of.id)).map((m) => JSON.stringify(m.message)) }; };
  const before = await read(), copied = [await copy()], size = await trim(file, ON), after = await read(); copied.push(await copy());
  server.close();
  process.stdout.write(JSON.stringify({ id, file, made, plain, trimmed, next, kept, size, before, after, copied }), () => process.exit(0));
}

main().catch((e) => { process.stderr.write(String((e && e.stack) || e)); process.exit(2); });
