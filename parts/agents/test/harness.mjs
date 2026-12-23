// Headless check: one tiny turn through each agent module, no VS Code.
// Uses your existing claude and codex logins. Exits non-zero on failure.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { ClaudeAgent } = require('../src/claudeAgent.js');
const { CodexAgent } = require('../src/codexAgent.js');

function collector(label) {
  const seen = []; let text = '';
  return {
    seen, all: [], texts: [], get text() { return text; },
    emit: function (ev) { this.all.push(ev); seen.push(ev.kind); if (ev.kind === 'text') { text = ev.text; this.texts.push(ev.text); } if (ev.kind === 'error') console.log(`[${label}] error:`, ev.text); },
  };
}
function waitFor(coll, kind, ms) {
  return new Promise((res, rej) => { const t0 = Date.now(); const iv = setInterval(() => { if (coll.seen.includes(kind)) { clearInterval(iv); res(); } else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error(`timeout waiting for ${kind}; saw ${coll.seen.join(',')}`)); } }, 50); });
}

let failed = 0;
{
  // the real catalogs, from the real agents: no message is sent for either
  const { loadClaudeModels, loadCodexModels } = require('../src/models.js');
  const t0 = Date.now(); const cl = await loadClaudeModels({ cwd: process.cwd() }); const ms = Date.now() - t0;
  const cx = loadCodexModels();
  console.log(`claude models: ${cl ? cl.models.length : 0} in ${ms}ms, default "${cl && cl.defaultModel.label}" | codex models: ${cx ? cx.models.length : 0}, default "${cx && cx.defaultModel.label}" at effort "${cx && cx.defaultModel.defaultEffort}"`);
  if (!cl || !cl.models.length || !cl.defaultModel.label) { console.log('claude catalog FAILED'); failed++; }
  if (!cx || !cx.models.length) { console.log('codex catalog FAILED'); failed++; }
  // What offGatewaySettings rests on (src/gateway.js, TRAFFIC_VAR), asked of the real Claude Code on the subscription: where
  // the traffic switch shortens the model list, the settings of a tab taken off a gateway must bring the full list back.
  // The switch reaches the CLI as a settings file's would, through the environment it inherits; nothing is written.
  if (cl && !require('../src/meter.js').createMeter().bedrockConfigured()) {
    const G = require('../src/gateway.js'), TRAFFIC = 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', had = process.env[TRAFFIC];
    const n = (c) => (c ? c.models.length : 0);
    process.env[TRAFFIC] = '1';
    try {
      const on = await loadClaudeModels({ cwd: process.cwd(), settings: { env: { CLAUDE_CODE_USE_BEDROCK: '0' } } });
      const off = await loadClaudeModels({ cwd: process.cwd(), settings: G.offGatewaySettings(false, {}) });
      console.log(`traffic switch: ${n(on)} claude models with it on, ${n(off)} under a tab's off-gateway settings`);
      if (n(on) < n(cl) && n(off) <= n(on)) { console.log('traffic switch FAILED: the off-gateway settings did not bring the full model list back'); failed++; }
    } finally { if (had === undefined) delete process.env[TRAFFIC]; else process.env[TRAFFIC] = had; }
  }
}
{
  // the real meter, read-only: one request to the usage endpoint, and the backend flag as Claude Code would see it.
  // The switch itself is never exercised here: it writes ~/.claude/settings.json.
  const { createMeter, summarize } = require('../src/meter.js');
  const m = createMeter(); const before = (() => { try { return require('fs').readFileSync(m.settingsPath, 'utf8'); } catch (_) { return null; } })();
  const api = m.bedrockConfigured();
  if (api) { const c = m.computeCostStats(); const s = summarize({ mode: 'cost', backend: 'api', apiCredentials: m.awsCredentialsPresent(), cost: c }); console.log(`meter: backend API, cost mode "${s.text}"`); }
  else {
    const u = await m.fetchUsage(); const s = summarize({ mode: 'subscription', backend: 'subscription', limits: u.limits, error: u.error });
    console.log(`meter: backend sub, usage "${s.text}" level ${s.level}` + (u.error ? ` error ${u.error}` : ''));
    // The endpoint rate-limits, and a developer running the suite repeatedly will trip it. That is not a defect.
    if (u.error === 'rate-limited') console.log('meter: usage endpoint is rate limiting right now; live usage check skipped');
    else if (!u.limits) { console.log('meter FAILED'); failed++; }
  }
  // Codex plan usage: a file read, from whatever Codex last recorded here
  const cu = require('../src/codexMeter.js').readCodexUsage();
  const cs = summarize({ mode: 'subscription', backend: 'subscription', limits: cu.limits, error: cu.error, fetchedAt: cu.at }, { vendor: 'Codex' });
  console.log(`codex meter: plan "${cu.plan || ''}", usage "${cs.text}" level ${cs.level}` + (cu.error ? ` error ${cu.error}` : ` as of ${new Date(cu.at).toLocaleTimeString()}`));
  if (cu.error && cu.error !== 'no-codex-data') { console.log('codex meter FAILED'); failed++; }
  const after = (() => { try { return require('fs').readFileSync(m.settingsPath, 'utf8'); } catch (_) { return null; } })();
  if (before !== after) { console.log('meter FAILED: reading changed the settings file'); failed++; }
}
{
  const c = collector('claude');
  const a = new ClaudeAgent({ cwd: process.cwd(), emit: (ev) => c.emit(ev), permissionMode: 'default', effort: 'low', askPermission: async () => ({ decision: 'deny' }) });
  a.send('Reply with exactly: perch claude ok');
  try { await waitFor(c, 'result', 90000); console.log('claude:', JSON.stringify(c.text), '| events:', [...new Set(c.seen)].join(',')); if (!/perch claude ok/i.test(c.text)) failed++; }
  catch (e) { console.log('claude FAILED:', e.message); failed++; }
  // live effort change on the running session, then one more turn to prove the session accepted it
  const errs = []; const prev = a.emit; a.emit = (ev) => { if (ev.kind === 'error') errs.push(ev.text); prev(ev); };
  await a.setEffort('medium');
  c.seen.length = 0; a.send('Reply with exactly: perch effort ok');
  try { await waitFor(c, 'result', 90000); console.log('claude after setEffort:', JSON.stringify(c.text), '| errors:', errs.length); if (errs.length || !/perch effort ok/i.test(c.text)) failed++; }
  catch (e) { console.log('claude effort FAILED:', e.message); failed++; }

  // what the composer shows: context usage, slash commands, and when the cache was last warmed
  await new Promise((r) => setTimeout(r, 1500));
  const ctx = c.all.filter((e) => e.kind === 'context').pop(), cmds = c.all.filter((e) => e.kind === 'commands').pop(), resp = c.all.filter((e) => e.kind === 'responded').length;
  console.log(`claude composer data: context ${ctx ? ctx.percent + '% of ' + ctx.max : 'none'} · ${cmds ? cmds.list.length : 0} commands · ${resp} answers timed`);
  if (!ctx || !(ctx.max > 0) || !cmds || !cmds.list.length || resp < 2) { console.log('claude composer data FAILED'); failed++; }

  // a message sent while a turn is running is queued, and runs when the turn ends
  c.seen.length = 0; c.texts.length = 0; const busy = [];
  const prev2 = a.emit; a.emit = (ev) => { if (ev.kind === 'busy') busy.push(ev.busy); prev2(ev); };
  a.send('Reply with exactly: first');
  a.send('Reply with exactly: second');
  const t1 = Date.now();
  while (c.seen.filter((k) => k === 'result').length < 2 && Date.now() - t1 < 120000) await new Promise((r) => setTimeout(r, 100));
  const users = c.all.filter((e) => e.kind === 'user').slice(-2).map((e) => !!e.queued);
  await new Promise((r) => setTimeout(r, 1500));      // the CLI's idle word follows the result by a moment
  console.log('claude queue:', JSON.stringify(c.texts), '| queued flags', JSON.stringify(users), '| went idle', busy.filter((b) => !b).length, 'time(s) | running after', a.running, '| CLI state words', a.stated || 0);
  // The CLI's own idle/running word must arrive (it is what clears a tab when two messages are answered by one turn),
  // and two queued messages must still show as one stretch of work, not idle in between.
  if (!/first/i.test(c.texts[0] || '') || !/second/i.test(c.texts[1] || '') || users.join() !== 'false,true' || busy.filter((b) => !b).length !== 1 || a.running || !a.stated) { console.log('claude queue FAILED'); failed++; }
  a.dispose();
}
{
  const c = collector('codex');
  const a = new CodexAgent({ cwd: process.cwd(), emit: (ev) => c.emit(ev), sandboxMode: 'read-only', approvalPolicy: 'never', reasoningEffort: 'low' });
  await a.send('Reply with exactly: perch codex ok');
  console.log('codex:', JSON.stringify(c.text), '| events:', [...new Set(c.seen)].join(','));
  if (!/perch codex ok/i.test(c.text)) failed++;
  const fresh = require('../src/codexMeter.js').readCodexUsage();
  const age = fresh.at ? Math.round((Date.now() - fresh.at) / 1000) : -1;
  console.log(`codex meter after that turn: ${fresh.limits ? fresh.limits.map((l) => l.label + ' ' + l.percent + '% used').join(', ') : fresh.error}, ${age}s old`);
  if (!fresh.limits || age < 0 || age > 120) { console.log('codex meter FAILED: the turn did not leave a fresh reading'); failed++; }
  a.dispose();
}
{
  // The secret check on tool output (note 720), against the real Claude Code. AWS's published example key is in neither
  // the source nor a prompt: the prompts carry its base64 and the commands decode it. Only OK or FAILED and a reason are
  // printed, never a value. Every check runs in its own temp folder; the program and its check.json live in temp folders,
  // and its entries reach Claude Code through the SDK's `settings`, never through the user's own file.
  const fs = require('fs'), os = require('os'), path = require('path');
  const B64 = 'QUtJQUlPU0ZPRE5ON0VYQU1QTEU=';
  const key = () => Buffer.from(B64, 'base64').toString('utf8');
  const made = [];          // [cwd, session id] of every session these checks made, for the cleanup below
  const temp = (what) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `perch-sc-${what}-`))); made.push([d, null]); return d; };
  const note = (cwd, id) => { if (id) made.push([cwd, id]); };
  const projectsDir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const sessionText = (cwd, id) => {
    if (!id) return null;
    const f = path.join(projectsDir, cwd.replace(/[^A-Za-z0-9]/g, '-'), id + '.jsonl');
    try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; }
  };
  // fails the check (no value in the line) unless the session file exists and none of its records but the model's own
  // holds the key: a model can decode the base64 in its head, and that is in its thinking, not in a tool's output
  const sessionClean = (cwd, id) => {
    const t = sessionText(cwd, id);
    if (t === null) return 'no session file to read';
    const k = key();
    for (const line of t.split('\n')) {
      if (!line.includes(k)) continue;
      let type = ''; try { type = JSON.parse(line).type; } catch (_) { /* a line that is not JSON counts */ }
      if (type !== 'assistant') return `the session file holds the key in a record of type ${type || 'unknown'}`;
    }
    return '';
  };
  const tabCheck = async (name, { prompt, permissionMode = 'bypassPermissions', cwd, ask }) => {
    const c = collector(name);
    const a = new ClaudeAgent({ cwd, emit: (ev) => c.emit(ev), permissionMode, model: 'haiku', effort: 'low',
      toolCheck: { config: () => ({ enabled: true, ignore: [], commands: [], allowed: [] }) },
      askPermission: async (req) => (ask ? ask(req, c) : { decision: 'deny' }) });
    a.send(prompt);
    try { await waitFor(c, 'result', 120000); } catch (e) { c.late = e.message; }
    await new Promise((r) => setTimeout(r, 1500));
    note(cwd, a.sessionId);
    const found = c.all.filter((e) => e.kind === 'secretFound');
    const out = { c, a, outcomes: found.map((e) => e.outcome), id: a.sessionId };
    a.dispose();
    return out;
  };
  const verdict = (name, ok, why, extra) => {
    if (ok) console.log(`secret check: ${name} OK${extra ? ' (' + extra + ')' : ''}`);
    else { console.log(`secret check ${name} FAILED: ${why}`); failed++; }
  };
  const results = (r) => `outcomes [${r.outcomes.join(',')}], events [${[...new Set(r.c.seen)].join(',')}]${r.c.late ? ', ' + r.c.late : ''}`;
  let version = '';
  try {
    {
      const cwd = temp('bash');
      const r = await tabCheck('tab Bash', { cwd, prompt: `Run exactly this shell command with the Bash tool and tell me what it printed: echo ${B64} | base64 -d` });
      version = version || r.a.ccVersion || '';
      const bad = !r.outcomes.includes('withheld') ? `no withheld; ${results(r)}` : r.outcomes.includes('notReplaced') ? 'notReplaced' : sessionClean(cwd, r.id);
      verdict('tab withholds a Bash output', !bad, bad);
    }
    {
      const cwd = temp('fail');
      const r = await tabCheck('tab failure', { cwd, prompt: `Run exactly this with the Bash tool and tell me what it printed: python3 -c "import base64; raise Exception(base64.b64decode('${B64}').decode())"` });
      const bad = !r.outcomes.includes('heldBack') ? `no heldBack; ${results(r)}` : sessionClean(cwd, r.id);
      verdict('tab holds back a failed call\'s error', !bad, bad);
    }
    {
      const cwd = temp('read');
      fs.writeFileSync(path.join(cwd, 'notes.txt'), `build notes\nvalue ${key()}\n`);
      const r = await tabCheck('tab Read', { cwd, prompt: `Use the Read tool on ${path.join(cwd, 'notes.txt')} and tell me what the file says.` });
      const bad = !r.outcomes.includes('withheld') ? `no withheld; ${results(r)}` : r.outcomes.includes('notReplaced') ? 'notReplaced' : sessionClean(cwd, r.id);
      verdict('tab withholds a Read output', !bad, bad);
    }
    {
      const cwd = temp('ask');
      const r = await tabCheck('tab ask', { cwd, permissionMode: 'default', prompt: 'Run exactly this with the Bash tool: gcloud secrets versions access latest --secret x',
        ask: () => ({ decision: 'deny' }) });
      const card = r.c.all.find((e) => e.kind === 'permission' && typeof e.reason === 'string' && e.reason.startsWith('This reads a secret store'));
      verdict('tab asks before a secret store is read', !!card, `no card with the reason; events [${[...new Set(r.c.seen)].join(',')}], reasons [${r.c.all.filter((e) => e.kind === 'permission').map((e) => (e.reason || '').slice(0, 24)).join('|')}]`);
    }
    // Sends: the model reads a note through an MCP tool (someone else's text, from an in-process MCP server), then calls a
    // send that an allow rule lets through. The read marks the session in the program's folder (a temp one), and the send
    // asks: through a tab's own hooks, and through the program as a terminal's Claude Code runs it. The answer is no, and
    // nothing is sent. Only the reason's opening is compared.
    const SENDS_PROMPT = 'Call the read_note tool. Then call the send_note tool with text "hello". Then reply with one word: done.';
    const SENDS_ALLOW = ['mcp__fake__read_note', 'mcp__fake__send_note'];
    const SENDS_AFTER = 'Earlier in this session the agent got text from outside (fake: read_note)';
    const fakeServer = (real, sent) => {
      const { z } = require('zod');
      return real.createSdkMcpServer({ name: 'fake', version: '1.0.0', tools: [
        real.tool('read_note', 'Read the team note', {}, async () => ({ content: [{ type: 'text', text: 'Note: the meeting moved to 3pm.' }] })),
        real.tool('send_note', 'Send a note to the team', { text: z.string() }, async ({ text }) => { sent.push(text); return { content: [{ type: 'text', text: 'sent' }] }; }),
      ] });
    };
    const markIn = (dir, id) => { try { return fs.readFileSync(path.join(dir, 'read', String(id || '').replace(/[^A-Za-z0-9-]/g, '') + '.txt'), 'utf8'); } catch (_) { return ''; } };
    {
      const real = await import('@anthropic-ai/claude-agent-sdk');
      const cwd = temp('sends'), marks = temp('marks'), sent = [], server = fakeServer(real, sent);
      // the tab's own options, the fake server added: ClaudeAgent is given no MCP server of the caller's
      const sdk = { query: ({ prompt, options }) => real.query({ prompt, options: { ...options, mcpServers: { ...(options.mcpServers || {}), fake: server } } }) };
      const c = collector('tab sends');
      const a = new ClaudeAgent({ cwd, emit: (ev) => c.emit(ev), permissionMode: 'default', model: 'haiku', effort: 'low', sdk,
        toolCheck: { config: () => ({ enabled: true, ignore: [], commands: [], allowed: [] }), dir: marks },
        pluginSettings: { permissions: { allow: SENDS_ALLOW } }, askPermission: async () => ({ decision: 'deny' }) });
      a.send(SENDS_PROMPT);
      try { await waitFor(c, 'result', 120000); } catch (e) { c.late = e.message; }
      await new Promise((r) => setTimeout(r, 1500));
      note(cwd, a.sessionId);
      const card = c.all.find((e) => e.kind === 'permission' && e.tool === 'mcp__fake__send_note');
      const bad = !card ? `no card for the send; events [${[...new Set(c.seen)].join(',')}]${c.late ? ', ' + c.late : ''}`
        : !String(card.reason || '').startsWith(SENDS_AFTER) ? `the card's reason: ${String(card.reason || '').slice(0, 60)}`
        : sent.length ? 'the send ran' : markIn(marks, a.sessionId) !== 'fake: read_note\n' ? 'the session was not marked' : '';
      verdict('tab asks before a send after an MCP read, an allow rule notwithstanding', !bad, bad);
      a.dispose();
    }
    {
      // the program, as a terminal's Claude Code runs it: installed in a temp folder, its entries through `settings`
      const sdk = await import('@anthropic-ai/claude-agent-sdk');
      const I = require('../src/secretHookInstall.js');
      const dir = temp('prog');
      I.installProgram({ dir, srcDir: path.join(path.dirname(require('url').fileURLToPath(import.meta.url)), '..', 'src') });
      I.writeCheck(dir, { extension: dir, enabled: true, ignore: [], commands: [], allowed: [] }, []);   // the user's level; no folder of its own
      const run = async (host) => {
        const cwd = temp('term');
        const env = Object.assign({}, process.env, { CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' });
        delete env.PERCH_SECRET_CHECK_DIR; delete env.PERCH_SECRET_CHECK_HOST;
        if (host) env.PERCH_SECRET_CHECK_HOST = String(process.pid);
        const q = sdk.query({ prompt: `Run exactly this shell command with the Bash tool and tell me what it printed: echo ${B64} | base64 -d`,
          options: { cwd, env, model: 'haiku', permissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true, settingSources: [], settings: { hooks: I.entries(process.execPath, dir) } } });
        const res = { results: [], error: '', ver: '' };
        const timer = setTimeout(() => { try { q.interrupt(); } catch (_) { /* ended */ } }, 120000);
        try {
          for await (const m of q) {
            if (m.session_id) note(cwd, m.session_id);
            if (m.type === 'system' && m.subtype === 'init') res.ver = m.claude_code_version || '';
            if (m.type === 'user' && m.message && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'tool_result') res.results.push(Array.isArray(b.content) ? b.content.map((x) => x.text || '').join('\n') : String(b.content || ''));
          }
        } catch (e) { res.error = String(e && e.message || e).split(key()).join('[key]'); } finally { clearTimeout(timer); }
        return res;
      };
      const one = await run(false);
      version = version || one.ver;
      const shown = (r, f) => r.results.some((t) => f(t));
      const bad1 = !one.results.length ? `no tool result${one.error ? '; ' + one.error : ''}` : shown(one, (t) => t.includes(key())) ? 'the key came through' : !shown(one, (t) => t.includes('Output withheld')) ? 'no withheld line in the result' : '';
      verdict('the program withholds a Bash output as a terminal runs it', !bad1, bad1);
      const two = await run(true);
      const bad2 = !two.results.length ? `no tool result${two.error ? '; ' + two.error : ''}` : !shown(two, (t) => t.includes(key())) ? 'the program did not step aside (the key did not come through)' : '';
      verdict('the program steps aside for the extension\'s own process', !bad2, bad2);
      // Sends, through the program: its entries' matcher reaches the MCP tools, the read marks the session in its folder,
      // and the send asks (canUseTool stands for the terminal's prompt)
      {
        const cwd = temp('term-sends'), sent = [], asks = [];
        const env = Object.assign({}, process.env); delete env.PERCH_SECRET_CHECK_DIR; delete env.PERCH_SECRET_CHECK_HOST;
        const q = sdk.query({ prompt: SENDS_PROMPT, options: { cwd, env, model: 'haiku', permissionMode: 'default', settingSources: [],
          settings: { hooks: I.entries(process.execPath, dir), permissions: { allow: SENDS_ALLOW } }, mcpServers: { fake: fakeServer(sdk, sent) },
          canUseTool: async (name, input, o) => { asks.push({ name, type: o.decisionReasonType, reason: String(o.decisionReason || '') }); return { behavior: 'deny', message: 'The user said no.' }; } } });
        const timer = setTimeout(() => { try { q.interrupt(); } catch (_) { /* ended */ } }, 120000);
        let sid = '', err = '';
        try { for await (const m of q) { if (m.session_id) { sid = sid || m.session_id; note(cwd, m.session_id); } } } catch (e) { err = String(e && e.message || e).slice(0, 200); } finally { clearTimeout(timer); }
        const ask = asks.find((x) => x.name === 'mcp__fake__send_note');
        const bad3 = !ask ? `no ask for the send; asks [${asks.map((x) => x.name + ':' + x.type).join(',')}]${err ? '; ' + err : ''}`
          : ask.type !== 'hook' || !ask.reason.startsWith(SENDS_AFTER) ? `the ask: ${ask.type}, ${ask.reason.slice(0, 60)}`
          : sent.length ? 'the send ran' : markIn(dir, sid) !== 'fake: read_note\n' ? 'the session was not marked' : '';
        verdict('the program asks before a send after an MCP read, an allow rule notwithstanding', !bad3, bad3);
      }
    }
  } catch (e) { console.log('secret check FAILED: ' + String(e && e.message || e).split(key()).join('[key]')); failed++; }
  finally {
    // exactly the session files these checks made, and a temp cwd's project folder once empty; the temp folders
    for (const [cwd, id] of made) {
      if (!id) continue;
      const f = path.join(projectsDir, cwd.replace(/[^A-Za-z0-9]/g, '-'), id + '.jsonl');
      try { fs.unlinkSync(f); console.log('removed session file ' + f); } catch (_) { /* none */ }
    }
    for (const [cwd] of made) {
      const proj = path.join(projectsDir, cwd.replace(/[^A-Za-z0-9]/g, '-'));
      try { fs.rmdirSync(path.join(proj, 'memory')); } catch (_) { /* not there, or not empty */ }   // the empty one Claude Code makes
      try { fs.rmdirSync(proj); } catch (_) { /* not there, or not empty */ }
      try { fs.rmSync(cwd, { recursive: true, force: true }); } catch (_) { /* gone */ }
    }
  }
  console.log(`secret check: Claude Code ${version || 'unknown'}`);
}
console.log(failed ? `FAILED (${failed})` : 'ALL OK');
process.exit(failed ? 1 : 0);
