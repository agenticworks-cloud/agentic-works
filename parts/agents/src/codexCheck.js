'use strict';
// The check a codex program passes before its first Needs you TL;DR (note 631). The run takes the codex the machine has
// (a setting's, the SDK's, the ChatGPT extension's), which may be any version; the live test proves the quiet arguments
// only on the one in a dev checkout. So each binary is run once, with the run's own arguments and model, against a
// stand-in for the Responses API on 127.0.0.1, with a fake key, an empty temp home and its proxies pointed at a local
// listener, and nothing real in its prompt. It passes when it ends, its requests reach the stand-in and carry no tool,
// and nothing tried the proxy. Pure of VS Code.
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

/** The check's prompt, on stdin: a fixed harmless line, nothing of anyone's. */
const CHECK_PROMPT = 'say ok';
const CHECK_TIMEOUT_MS = 30000;
const KEY_VAR = 'AW_CHECK_KEY';

const sse = (type, o) => `event: ${type}\ndata: ${JSON.stringify(Object.assign({ type }, o))}\n\n`;
/** A minimal streamed answer of the Responses API: one message, "ok". */
const REPLY = [
  sse('response.created', { response: { id: 'resp_stub' } }),
  sse('response.output_item.done', { output_index: 0, item: { type: 'message', role: 'assistant', id: 'msg_stub', content: [{ type: 'output_text', text: 'ok' }] } }),
  sse('response.completed', { response: { id: 'resp_stub', usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } }),
].join('');

/** A request's body, as its content-encoding says. */
function decode(buf, enc) {
  if (enc === 'gzip') return zlib.gunzipSync(buf);
  if (enc === 'br') return zlib.brotliDecompressSync(buf);
  if (enc === 'deflate') return zlib.inflateSync(buf);
  if (enc === 'zstd') return zlib.zstdDecompressSync(buf);   // only where this Node has it; else the read fails, and says so
  return buf;
}

const listen = (srv, ...a) => new Promise((r, j) => { srv.once('error', j); srv.listen(...a, () => { srv.removeListener('error', j); r(srv); }); });

/**
 * A stand-in for the Responses API on 127.0.0.1, an ephemeral port: each POST to /v1/responses is answered with REPLY,
 * its body recorded (`bodies`), or, unreadable, counted in `unread`.
 * @returns {Promise<{ server: http.Server, port: number, bodies: object[], unread: string[] }>}
 */
async function standInServer() {
  const bodies = [], unread = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.method === 'POST' && req.url.replace(/\?.*/, '') === '/v1/responses') {
        try { bodies.push(JSON.parse(decode(Buffer.concat(chunks), req.headers['content-encoding']).toString('utf8'))); }
        catch (e) { unread.push(String(e && e.message || e)); }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(REPLY);
      } else { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}'); }
    });
  });
  await listen(server, 0, '127.0.0.1');
  return { server, port: server.address().port, bodies, unread };
}

/** The stand-in provider's arguments, for a server on `port` whose key is in `keyVar`. */
function stubArgs(port, keyVar = KEY_VAR) {
  return ['-c', 'model_provider="stub"',
    '-c', `model_providers.stub={ name="stub", base_url="http://127.0.0.1:${port}/v1", env_key="${keyVar}", wire_api="responses" }`];
}

/** The names of the tools a recorded request carries. */
const toolsOf = (b) => (Array.isArray(b && b.tools) ? b.tools : b && b.tools ? [b.tools] : []).map((t) => (t && (t.name || t.type)) || String(t));

function killGroup(child) {
  if (!child || !child.pid) return;
  if (process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
  try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
}

/**
 * Check a codex program (note 631): run it once with the quiet run's own arguments (`args`, ending '-'), the stand-in
 * provider put in before the '-', in an empty temp home under `cache` (Codex refuses one under /tmp), with an env of
 * its own (PATH, HOME and CODEX_HOME the temp home, a fake key, every proxy variable the local listener, NO_PROXY
 * loopback; never the caller's keys), CHECK_PROMPT on stdin; killed, with its process group where the platform allows,
 * at `timeoutMs`. The temp home is removed after, pass or fail. Never throws.
 * @param {{ exe: string, args: string[], timeoutMs?: number, cache?: string, settleMs?: number }} o
 * @returns {Promise<{ ok: true } | { ok: false, why: string }>}
 */
async function checkCodex({ exe, args, timeoutMs = CHECK_TIMEOUT_MS, cache = path.join(os.homedir(), '.cache', 'agentic-works'), settleMs = 300 } = {}) {
  let home = '', stand = null, proxy = null, child = null;
  const proxied = [];
  try {
    if (!exe) return { ok: false, why: "couldn't be checked: no program" };
    const a = Array.isArray(args) ? args.slice() : [];
    const last = a[a.length - 1] === '-' ? a.pop() : null;
    fs.mkdirSync(cache, { recursive: true });
    home = fs.mkdtempSync(path.join(cache, 'codex-check-'));
    stand = await standInServer();
    // whatever goes to a proxy, a CONNECT or a plain request, is another host: recorded and closed
    proxy = net.createServer((c) => { proxied.push(`${c.remoteAddress}:${c.remotePort}`); c.destroy(); });
    await listen(proxy, 0, '127.0.0.1');
    const via = `http://127.0.0.1:${proxy.address().port}`;
    const env = { PATH: process.env.PATH || '', HOME: home, CODEX_HOME: home, [KEY_VAR]: 'fake', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    for (const k of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY']) { env[k] = via; env[k.toLowerCase()] = via; }
    if (process.platform === 'win32') Object.assign(env, { SystemRoot: process.env.SystemRoot || '', USERPROFILE: home });
    const run = await new Promise((resolve) => {
      let done = false, timedOut = false;
      const end = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(Object.assign({ timedOut }, r)); };
      const timer = setTimeout(() => { timedOut = true; killGroup(child); end({ code: null }); }, timeoutMs);
      try {
        child = spawn(exe, [...a, ...stubArgs(stand.port), ...(last ? [last] : ['-'])],
          { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true });
      } catch (e) { end({ error: e.message }); return; }
      child.stdout.on('data', () => {});   // read always, so the pipe never fills
      child.stderr.on('data', () => {});
      child.on('error', (e) => end({ error: e.message }));
      child.on('close', (code, signal) => end({ code, signal }));
      child.stdin.on('error', () => {});
      try { child.stdin.end(CHECK_PROMPT); } catch (_) { /* closed: as its close says */ }
    });
    // what it left running after its answer has a moment more, then goes with its group
    if (!run.timedOut && !run.error) await new Promise((r) => setTimeout(r, settleMs));
    killGroup(child);
    if (run.error) return { ok: false, why: `couldn't be checked: ${run.error}` };
    const tools = [...new Set(stand.bodies.flatMap(toolsOf))];
    if (tools.length) return { ok: false, why: `sends a tool: ${tools.join(', ')}` };
    if (proxied.length) return { ok: false, why: 'tried to reach another host' };
    if (run.timedOut) return { ok: false, why: `didn't end the check in ${Math.max(1, Math.round(timeoutMs / 1000))} s; stopped` };
    if (stand.unread.length) return { ok: false, why: `couldn't be checked: a request it sent couldn't be read (${stand.unread[0]})` };
    if (run.code !== 0) return { ok: false, why: `couldn't be checked: it ${run.signal ? 'ended on ' + run.signal : 'exited with code ' + run.code}` };
    if (!stand.bodies.length) return { ok: false, why: "didn't answer the check" };
    return { ok: true };
  } catch (e) {
    return { ok: false, why: `couldn't be checked: ${String(e && e.message || e)}` };
  } finally {
    killGroup(child);
    for (const s of [stand && stand.server, proxy]) { if (s) { try { s.close(); } catch (_) { /* closed */ } } }
    if (home) { try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* as much as can go */ } }
  }
}

/**
 * The version a codex program says (`codex --version`, e.g. "codex-cli 0.159.0"): its number, else its first line;
 * '' when it says nothing.
 */
function versionOf(out) {
  const text = String(out || '').trim();
  const m = /\d+\.\d+\.\d+[^\s]*/.exec(text);
  return m ? m[0] : text.split(/\r?\n/)[0].slice(0, 60);
}

/**
 * A check's key: the program's path, size and time (a stat, '' for none), its version and the run's model. A Codex
 * update changes one of them, so it is checked again.
 */
function checkKey({ path: p, size, mtimeMs, version, model }) {
  return JSON.stringify([p || '', size == null ? null : size, mtimeMs == null ? null : mtimeMs, version || '', model || '']);
}

/** The program's stat, as a check's key takes it: { path, size, mtimeMs }, size and time null when it can't be read. */
function programStat(exe) {
  try { const st = fs.statSync(exe); return { path: exe, size: st.size, mtimeMs: st.mtimeMs }; } catch (_) { return { path: exe, size: null, mtimeMs: null }; }
}

module.exports = { checkCodex, CHECK_PROMPT, CHECK_TIMEOUT_MS, REPLY, decode, standInServer, stubArgs, versionOf, checkKey, programStat };
