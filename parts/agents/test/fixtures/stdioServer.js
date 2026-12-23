'use strict';
// A stand-in MCP server for aw-mcp-filter's tests (note 722): JSON-RPC over stdio, one message a line each way, and no
// MCP library. It answers initialize, tools/list (one tool, list-chat-messages) and each tools/call, whatever its tool,
// with STANDIN_ANSWER as one text block, and STANDIN_STRUCTURED (JSON), when set, as its structuredContent. Any other
// request gets an error; a notification, nothing. Its environment says what else it does:
// - STANDIN_LOG: a file each line it is sent is added to;
// - STANDIN_ENV=1: a call is answered with the names of its environment's variables, as JSON, never their values;
// - STANDIN_MODE=garbage-first: a line that isn't JSON before each answer;
// - STANDIN_MODE=reversed: the first call's answer is held until the second call comes, then the second's goes, then the
//   first's;
// - STANDIN_MODE=exit-after-answer: it exits with code 3 right after a call's answer.
const fs = require('fs');
const readline = require('readline');

const env = process.env;
const mode = env.STANDIN_MODE || '';
let calls = 0, held = null;   // reversed: the first call's answer, until the second call comes

/** Writes one answer; `then` once it is written. */
function send(msg, then) {
  if (mode === 'garbage-first') process.stdout.write('not json\n');
  process.stdout.write(JSON.stringify(msg) + '\n', then);
}

/** The result of a tools/call: the answer's text, or the environment's names. */
function called() {
  const text = env.STANDIN_ENV === '1' ? JSON.stringify(Object.keys(process.env).sort()) : env.STANDIN_ANSWER || '';
  const result = { content: [{ type: 'text', text }] };
  if (env.STANDIN_STRUCTURED) result.structuredContent = JSON.parse(env.STANDIN_STRUCTURED);
  return result;
}

const TOOL = { name: 'list-chat-messages', description: "A chat's messages", inputSchema: { type: 'object', properties: { chatId: { type: 'string' } } } };

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (env.STANDIN_LOG) fs.appendFileSync(env.STANDIN_LOG, line + '\n');
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (!msg || typeof msg !== 'object' || msg.id === undefined || msg.id === null) return;   // a notification
  const answer = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') {
    const version = (msg.params && msg.params.protocolVersion) || '2025-06-18';
    send(answer({ protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: 'stand-in', version: '1.0.0' } }));
  } else if (msg.method === 'tools/list') {
    send(answer({ tools: [TOOL] }));
  } else if (msg.method === 'tools/call') {
    const a = answer(called());
    calls++;
    if (mode === 'reversed' && calls === 1) held = a;
    else if (mode === 'reversed' && held) { send(a); send(held); held = null; }
    else if (mode === 'exit-after-answer') send(a, () => process.exit(3));
    else send(a);
  } else {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `no method ${msg.method}` } });
  }
});
