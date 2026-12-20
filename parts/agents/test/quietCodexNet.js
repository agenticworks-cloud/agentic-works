'use strict';
// For quietCodexLive.test.js: run inside a network namespace of its own with only loopback (`unshare -rn`), so nothing
// the run does can leave the machine. Every address is made local to loopback (`local default dev lo`), so whatever
// the program tries to reach comes here instead, and is told: a DNS question (on port 53, to whatever name server
// /etc/resolv.conf names) and a connection on 80 or 443, to any address. The stand-in for the Responses API listens on
// 127.0.0.1 and records each request's body.
//
// stdin: { exe, args, prompt, home, runMs }, args without the provider's and without the last '-'.
// stdout: { code, signal, out, err, args, bodies, outside }, `outside` each name asked and each address reached.
const dgram = require('dgram');
const fs = require('fs');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
// the stand-in server is the product's own check's (src/codexCheck.js); the namespace parts are this test's
const { standInServer, stubArgs } = require('../src/codexCheck');

const ip = ['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip'].find((p) => fs.existsSync(p)) || 'ip';
const sh = (...a) => execFileSync(ip, a, { stdio: ['ignore', 'ignore', 'pipe'] });

/** The name a DNS question asks for. */
function qname(msg) {
  const labels = [];
  for (let i = 12; i < msg.length && msg[i] > 0 && msg[i] < 64; i += msg[i] + 1) labels.push(msg.subarray(i + 1, i + 1 + msg[i]).toString('latin1'));
  return labels.join('.');
}

const listen = (srv, ...a) => new Promise((r, j) => { srv.once('error', j); srv.listen(...a, () => r(srv)); });

async function main() {
  const o = JSON.parse(fs.readFileSync(0, 'utf8'));
  sh('link', 'set', 'lo', 'up');
  sh('route', 'add', 'local', 'default', 'dev', 'lo');
  try { sh('-6', 'route', 'add', 'local', 'default', 'dev', 'lo'); } catch (_) { /* no IPv6 here: nothing goes out on it either */ }

  const outside = [];
  // a DNS question, to any address: recorded and refused, so the program goes no further on that name
  const dns = [];
  for (const type of ['udp4', 'udp6']) {
    const s = dgram.createSocket({ type, ipv6Only: type === 'udp6' });
    s.on('message', (m, from) => {
      outside.push(`dns ${qname(m)}`);
      if (m.length >= 12) { const r = Buffer.from(m); r[2] |= 0x80; r[3] = (r[3] & 0xf0) | 5; s.send(r, from.port, from.address); }
    });
    try { await new Promise((r, j) => { s.once('error', j); s.bind(53, type === 'udp4' ? '0.0.0.0' : '::', r); }); dns.push(s); } catch (e) { if (type === 'udp4') throw e; }
  }
  // a connection to any address on 80 or 443: recorded and closed
  const catchers = [];
  for (const port of [80, 443]) catchers.push(await listen(net.createServer((c) => { outside.push(`tcp ${c.localAddress}:${port}`); c.destroy(); }), port, '::'));

  const { server, port, bodies, unread } = await standInServer();
  const args = [...o.args, ...stubArgs(port, 'STUB_KEY'), '-'];

  const run = await new Promise((resolve) => {
    const child = spawn(o.exe, args, { cwd: o.home, env: { PATH: process.env.PATH, HOME: o.home, CODEX_HOME: o.home, STUB_KEY: 'fake' }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), o.runMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, err }); });
    child.stdin.end(o.prompt);
  });
  // what the program left running after its answer (the reviewer's connection came after the turn) has a moment more
  await new Promise((r) => setTimeout(r, 1500));
  for (const s of [server, ...catchers]) s.close();
  for (const s of dns) s.close();
  if (unread.length) throw new Error('a request could not be read: ' + unread[0]);
  process.stdout.write(JSON.stringify(Object.assign(run, { args, bodies, outside })));
}

main().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(2); });
