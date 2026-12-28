#!/usr/bin/env node
'use strict';
// aw-company-server (note 823): the bridge between a Codex tab and the company's docs and skills server. Codex starts it
// with each message as an MCP server over stdio, with its settings in AW_COMPANY_SERVER (src/companyServer.js entryFor),
// and it runs under VS Code's Electron as plain Node: only Node's own modules and this part's. It ends when Codex says
// so, whatever is under way: Codex closes its input, sends SIGTERM at once, and kills it after 2 s, the end of the tab's
// turn waiting until it is gone. The company's server is told first, which takes one request, a second at most.
const { splitLines } = require('../src/splitLines');
const { Bridge, VARIABLE } = require('../src/companyServer');

const USAGE = `aw-company-server: Agentic Works starts this for a Codex tab, with its settings in ${VARIABLE}`;

/** The settings in the environment, or null for none. */
function settingsIn(env) { try { const s = JSON.parse(env[VARIABLE]); return s && s.codex ? s : null; } catch { return null; } }

/** Runs the bridge until Codex ends it. Resolves its exit code: 0, or 2 with no settings. */
function main({ env = process.env, stdin = process.stdin, stdout = process.stdout, stderr = process.stderr } = {}) {
  const settings = settingsIn(env);
  for (const s of [stdout, stderr]) s.on('error', () => {});   // Codex gone: nobody is left to tell
  if (!settings) return new Promise((resolve) => stderr.write(USAGE + '\n', () => resolve(2)));
  const bridge = new Bridge({ settings, write: (line) => stdout.write(line + '\n') });
  const lines = splitLines();
  return new Promise((resolve) => {
    let ending;
    const end = () => { ending = ending || bridge.client.close().then(() => resolve(0)); };
    stdin.on('data', (d) => { for (const line of lines.push(d)) bridge.line(line); });
    for (const e of ['end', 'error']) stdin.on(e, end);   // an input that fails has ended too
    process.on('SIGTERM', end);
  });
}

module.exports = { main };

if (require.main === module) main().then((code) => process.exit(code));
