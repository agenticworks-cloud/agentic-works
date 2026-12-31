'use strict';
// scripts/virustotal.js: what VirusTotal says of a release's .vsix (note 921). Each case has a stand-in for its API, a
// local HTTP server that answers as VirusTotal's own pages say it does, with a key made up for the test, and a clock of
// its own: waits, and requests nobody answers, are counted, not waited. Nothing here reaches VirusTotal.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'virustotal.js');
const { main } = require(SCRIPT);

const KEY = 'a-key-made-up-for-the-test';
const NAME = 'agentic-works-1.2.3.vsix';
// no text: a file that went through one on its way would arrive changed
const BYTES = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.from([0, 255, 254, 13, 10, 45, 45, 10, 0])]);
const SHA = crypto.createHash('sha256').update(BYTES).digest('hex');
const PAGE = `https://www.virustotal.com/gui/file/${SHA}`;
const MINUTE = 60 * 1000;

/** A scan's results, as VirusTotal gives them: { scanner: category } or { scanner: [category, what it called it] }. */
const scan = (said) => Object.fromEntries(Object.entries(said).map(([engine_name, s]) => {
  const [category, result = null] = [].concat(s);
  return [engine_name, { method: 'blacklist', engine_name, category, result }];
}));
const many = (n, name, say) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${name} ${i + 1}`, say(i)]));
/** Scanners that found nothing, just as many as make a scan; and one fewer, with fifty that gave no answer. */
const CLEAN = many(20, 'Acme AV', (i) => (i % 2 ? 'undetected' : 'harmless'));
const FEW = { ...many(19, 'Acme AV', () => 'undetected'), ...many(50, 'Slow AV', () => 'timeout') };
/** What it has of a file: its last scan's results, what its AI readers said, and any other field of its own. */
const file = (said, readers, more) => ({ sha256: SHA, last_analysis_results: scan(said),
  ...(readers ? { crowdsourced_ai_results: readers } : {}), ...more });
/** Its sandboxes' verdicts, as VirusTotal gives them: { sandbox: category }. */
const boxes = (said) => ({ sandbox_verdicts: Object.fromEntries(Object.entries(said).map(([sandbox_name, category]) =>
  [sandbox_name, { category, confidence: 70, sandbox_name, malware_classification: ['MADE_UP'] }])) });
const error = (status, code, message) => ({ status, body: { error: { code, message } } });
const BUSY = error(429, 'QuotaExceededError', 'Quota exceeded');

/**
 * A world for one case: a file, a key, and VirusTotal's stand-in. `has`: what it has of the file each time it is asked,
 * null for a file it doesn't know; `scans`: how the scan of a file sent stands each time it is asked, a status alone or
 * with the results, null for a scan it doesn't know, or an `error`; each list's last one stays. `first`: what it says
 * before any of that, an `error`, or 'cut' for a connection that breaks, 'half' for one that breaks in the middle of an
 * answer, 'none' for no answer at all, null for its answer. `keyFile` is the key file's text, null for no file.
 */
async function world({ has = [null], scans = [['completed', CLEAN]], first = [], keyFile = `apikey="${KEY}"\n` } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'virustotal-test-'));
  const at = path.join(root, NAME);
  fs.writeFileSync(at, BYTES);
  if (keyFile !== null) fs.writeFileSync(path.join(root, '.vt.toml'), keyFile);
  const asked = [], waits = [], queue = [...first];
  const START = 7 * MINUTE;       // a clock that runs already: only what goes by on it counts
  let clock = START, limit = 0;   // the time, and the last request's limit, in ms
  const turn = (list) => (list.length > 1 ? list.shift() : list[0]);
  const server = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => {
      asked.push({ what: `${req.method} ${req.url}`, key: req.headers['x-apikey'], body: Buffer.concat(parts), limit });
      const send = (status, body, headers) => {
        res.writeHead(status, { 'content-type': 'application/json', ...headers });
        res.end(typeof body === 'string' ? body : JSON.stringify(body));
      };
      const now = queue.shift();
      if (now === 'none') { clock += limit; return undefined; }
      if (now === 'cut') return req.socket.destroy();
      if (now === 'half') {
        res.writeHead(200, { 'content-type': 'application/json', 'content-length': 1000 });
        return res.write('{"data": {', () => req.socket.destroy());
      }
      if (now) return send(now.status, now.body, now.headers);
      if (req.method === 'POST' && req.url === '/files') return send(200, { data: { type: 'analysis', id: 'QW4=' } });
      if (req.method === 'GET' && req.url === '/analyses/QW4=') {
        const stands = turn(scans);
        if (stands && stands.body) return send(stands.status, stands.body);
        const [status, said = {}] = [].concat(stands);
        const attributes = { status, results: scan(said) };
        if (status) return send(200, { data: { type: 'analysis', id: 'QW4=', attributes } });
      }
      const known = req.method === 'GET' && req.url === `/files/${SHA}` ? turn(has) : null;
      if (known) return send(200, { data: { type: 'file', id: SHA, attributes: known } });
      return send(404, { error: { code: 'NotFoundError', message: `File "${SHA}" not found` } });
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${server.address().port}`;
  const checked = (code, out, err = '') => {
    assert.ok(!(out + err).includes(KEY), 'the key is never printed');
    assert.ok(asked.every((a) => a.key === KEY), 'each request has the key');
    assert.doesNotMatch(out, /[^\P{C}\n]/u, 'no character that moves or hides text is printed');
    return { code, out, err };
  };
  return {
    root, at, asked, waits,
    /** What it was asked, without what was sent along */
    get calls() { return asked.map((a) => a.what); },
    /** The time that has gone by on its clock, in ms */
    get clock() { return clock - START; },
    async run(...args) {
      const said = [], began = clock;
      const code = await main(args, { api, home: root, now: () => clock, print: (line) => said.push(line),
        sleep: async (ms) => { waits.push(ms); clock += ms + 1.3; },   // a real one is never exact
        timeout: (ms) => {
          limit = ms;
          const signal = AbortSignal.timeout(ms);   // which refuses what is no whole number
          return queue[0] === 'none' ? AbortSignal.timeout(50) : signal;
        } });
      // This is a part of one command, and an agent's takes 10 minutes at most for release-publish, 2 for release-site
      const took = (clock - began) / MINUTE;
      assert.ok(took <= (args[0] === '--send' ? 6 : 1.5), `it took ${took} minutes`);
      return checked(code, said.join('\n'));
    },
    /** The script as make runs it, a program of its own: `out` and `err` are what it prints. What it asks VirusTotal
     *  goes to the stand-in, and it can ask nobody else. Its waits are written to `err` and pass at once, or, when
     *  `stuck`, never. */
    async program(args, { stuck = false } = {}) {
      const before = path.join(root, 'before.js');
      fs.writeFileSync(before, `
        const { fetch, setTimeout } = globalThis, API = 'https://www.virustotal.com/api/v3/';
        globalThis.fetch = (url, init) => {
          if (!url.startsWith(API)) throw new Error('it asked ' + url);
          return fetch('${api}/' + url.slice(API.length), init);
        };
        globalThis.setTimeout = (then, ms, ...more) => {
          if (ms < 20 * 1000) return setTimeout(then, ms, ...more);
          console.error('waits ' + ms / 1000 + ' s');
          ${stuck ? '' : 'setImmediate(then);'}
        };\n`);
      const env = { ...process.env, HOME: root };
      return new Promise((resolve, reject) => {
        execFile(process.execPath, ['--require', before, SCRIPT, ...args], { env }, (e, out, err) => {
          try { resolve(checked(e ? e.code : 0, out, err)); } catch (wrong) { reject(wrong); }
        });
      });
    },
    close() { server.closeAllConnections(); server.close(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}
const ASK = `GET /files/${SHA}`;

test('a file that was scanned: how many looked, what the AI reader says, its page; the file stays here', async () => {
  // a scanner that gave no answer isn't one that found nothing
  const none = { 'Slow AV': 'timeout', 'Slower AV': 'confirmed-timeout', 'Broken AV': 'failure',
    'Picky AV': 'type-unsupported' };
  const w = await world({ has: [file({ ...CLEAN, ...none }, [{ source: 'example', id: '1',
    analysis: 'It starts agents in tabs.\nNothing in it is hidden.' }])] });
  try {
    const { code, out } = await w.run(w.at);
    assert.strictEqual(out, [
      `None of 20 scanners flagged ${NAME}.`,
      'Its AI reader "example" says:',
      '  It starts agents in tabs.',
      '  Nothing in it is hidden.',
      PAGE,
    ].join('\n'));
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(w.calls, [ASK]);
  } finally { w.close(); }
});

test('one scanner that flags it, as malicious or only as suspicious, is named, and is no pass', async () => {
  for (const [said, line] of [
    [['malicious', 'Trojan.Made.Up'], '  Bad News AV: Trojan.Made.Up'],
    ['malicious', '  Bad News AV: malicious'],
    ['suspicious', '  Bad News AV: suspicious'],
    ['a-kind-nobody-has-heard-of', '  Bad News AV: a-kind-nobody-has-heard-of'],
  ]) {
    const w = await world({ has: [file({ ...CLEAN, 'Bad News AV': said })] });
    try {
      const { code, out } = await w.run(w.at);
      assert.deepStrictEqual(out.split('\n').slice(0, 2), [`1 of 21 scanners flagged ${NAME}:`, line]);
      assert.ok(out.endsWith(PAGE), out);
      assert.strictEqual(code, 1);
    } finally { w.close(); }
  }
});

test('every scanner that flags it is named', async () => {
  const w = await world({ has: [file({ 'First AV': 'malicious', ...CLEAN, 'Last AV': 'suspicious' })] });
  try {
    const { code, out } = await w.run(w.at);
    assert.match(out, /^2 of 22 scanners flagged .*\n {2}First AV: malicious\n {2}Last AV: suspicious\n/);
    assert.strictEqual(code, 1);
  } finally { w.close(); }
});

test("VirusTotal's own verdict is printed, and one against the file is no pass, though no scanner flags it", async () => {
  for (const [verdict, want] of [['VERDICT_MALICIOUS', 1], ['VERDICT_SUSPICIOUS', 1], ['VERDICT_NOBODY_HAS_HEARD_OF', 1],
    ['VERDICT_UNDETECTED', 0], ['VERDICT_UNKNOWN', 0]]) {   // the last: it has none
    const w = await world({ has: [file(CLEAN, null, { threat_verdict: verdict })] });
    try {
      const { code, out } = await w.run(w.at);
      assert.deepStrictEqual(out.split('\n').slice(0, 2),
        [`None of 20 scanners flagged ${NAME}.`, `VirusTotal's own verdict on it: ${verdict}`]);
      assert.strictEqual(code, want, verdict);
    } finally { w.close(); }
  }
});

test("each sandbox's verdict is printed by its name, and one against the file is no pass", async () => {
  for (const [said, want] of [
    [{ 'Acme Box': 'malicious' }, 1],
    [{ 'Acme Box': 'suspicious' }, 1],
    [{ 'Acme Box': 'a-kind-nobody-has-heard-of' }, 1],
    [{ 'Acme Box': 'harmless', 'Example Box': 'malicious', 'Third Box': 'undetected' }, 1],
    [{ 'Acme Box': 'harmless', 'Example Box': 'undetected' }, 0],
    [{}, 0],
  ]) {
    const w = await world({ has: [file(CLEAN, null, boxes(said))] });
    try {
      const { code, out } = await w.run(w.at);
      assert.deepStrictEqual(out.split('\n').slice(1, -2),
        Object.entries(said).map(([name, category]) => `Its sandbox "${name}" says: ${category}`));
      assert.strictEqual(code, want, JSON.stringify(said));
    } finally { w.close(); }
  }
});

test("an AI reader's verdict against it is no pass, whatever field it is in, though no scanner flags it", async () => {
  const good = { source: 'one', verdict: 'BENIGN', risk_level: 'SAFE', analysis: 'Fine.' };
  for (const [more, says] of [
    [{ verdict: 'MALICIOUS' }, 'verdict: MALICIOUS'],
    [{ verdict: 'suspicious', risk_level: 'MEDIUM' }, 'verdict: suspicious, risk_level: MEDIUM'],
    [{ verdict: 'a-word-nobody-has-heard-of' }, 'verdict: a-word-nobody-has-heard-of'],
    [{ verdict: { value: 'MALICIOUS' } }, 'verdict: {"value":"MALICIOUS"}'],
    [{ category: 'Malicious' }, 'category: Malicious'],
    [{ risk_level: 'HIGH', scan_verdict: 'SUSPICIOUS' }, 'risk_level: HIGH, scan_verdict: SUSPICIOUS'],
    [{ scan: { verdict: 'malicious' } }, 'scan: {"verdict":"malicious"}'],
  ]) {
    for (const analysis of ['It hides a way in.', null]) {
      const w = await world({ has: [file(CLEAN, [good, { source: 'two', analysis, ...more }])] });
      try {
        const { code, out } = await w.run(w.at);
        assert.deepStrictEqual(out.split('\n'), [
          `None of 20 scanners flagged ${NAME}.`,
          'Its AI reader "one" (verdict: BENIGN, risk_level: SAFE) says:',
          '  Fine.',
          `Its AI reader "two" (${says}) says:`,
          ...(analysis ? [`  ${analysis}`] : []),
          PAGE,
        ]);
        assert.strictEqual(code, 1);
      } finally { w.close(); }
    }
  }
});

test('what an AI reader says that is no verdict against it stops nothing', async () => {
  for (const more of [{ verdict: 'benign' }, { verdict: 'BENIGN' }, { verdict: null }, { category: 'code_insight' },
    { malicious_parts: 0 }, { analysis: 'Nothing malicious or suspicious is in it.' }]) {
    const w = await world({ has: [file(CLEAN, [{ source: 'example', analysis: 'Fine.', ...more }])] });
    try { assert.strictEqual((await w.run(w.at)).code, 0, JSON.stringify(more)); } finally { w.close(); }
  }
});

test("the AI readers' part is read as a list, one alone, or by each reader's name; with none it says so", async () => {
  const one = { source: 'example', id: '1', analysis: 'Fine.' };
  for (const readers of [[one], one, { example: one }, { example: { analysis: 'Fine.' } }]) {
    const w = await world({ has: [file(CLEAN, readers)] });
    try {
      const { out } = await w.run(w.at);
      assert.deepStrictEqual(out.split('\n').slice(1, -1), ['Its AI reader "example" says:', '  Fine.'],
        JSON.stringify(readers));
    } finally { w.close(); }
  }
  const silent = { analysis: null, source: 'example', id: '1' };
  for (const readers of [undefined, [], {}, [silent], silent, { example: silent }]) {
    const w = await world({ has: [file(CLEAN, readers)] });
    try {
      const { code, out } = await w.run(w.at);
      assert.deepStrictEqual(out.split('\n').slice(1, -1),
        ['No AI reader has said anything of it yet: look at its page again later.'], JSON.stringify(readers));
      assert.strictEqual(code, 0);
    } finally { w.close(); }
  }
});

test('nothing VirusTotal says can move or hide the lines around it', async () => {
  // back to the line's start and over it, up a line, right to left, a new line
  const bad = 'x\rNone of 70 scanners flagged it.\x1b[2K\x1b[1A\x07\u202e\ny';
  const w = await world({ has: [file({ ...CLEAN, [bad]: ['malicious', bad] },
    [{ source: bad, verdict: bad, analysis: 'One.\r\nTwo\x1b[2K.' }], { threat_verdict: bad, ...boxes({ [bad]: bad }) })] });
  try {
    const { code, out } = await w.run(w.at);   // each run is checked for such characters
    assert.deepStrictEqual(out.split('\n').map((line) => line.slice(0, 7)),
      ['1 of 21', '  x Non', 'VirusTo', 'Its san', 'Its AI ', '  One. ', '  Two [', PAGE.slice(0, 7)]);
    assert.strictEqual(code, 1);
  } finally { w.close(); }
  const no = await world({ first: [error(401, 'WrongCredentialsError', bad)] });
  try { assert.match((await no.run(no.at)).out, /^No answer from VirusTotal: x None.* y$/); } finally { no.close(); }
});

test('it can be asked by the SHA-256 alone, with no file here', async () => {
  for (const sha of [SHA, SHA.toUpperCase()]) {
    const w = await world({ has: [file(CLEAN)] });
    try {
      fs.rmSync(w.at);
      const { code, out } = await w.run(sha);
      assert.match(out, /^None of 20 scanners flagged that file\.\n/);
      assert.ok(out.endsWith(PAGE), out);
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(w.calls, [ASK]);
    } finally { w.close(); }
  }
});

test("a file with no finished scan isn't sent unless told to, and is no pass", async () => {
  // unknown to it; known with no scan yet; known with a scan that nobody, or not enough of them, has answered yet
  for (const has of [null, { sha256: SHA }, file({}), file({ 'Slow AV': 'timeout' }), file(FEW)]) {
    const w = await world({ has: [has] });
    try {
      const { code, out } = await w.run(w.at);
      assert.strictEqual(out, `No answer from VirusTotal: it has no finished scan of ${NAME}`);
      assert.strictEqual(code, 2);
      assert.deepStrictEqual(w.calls, [ASK]);
    } finally { w.close(); }
  }
});

test('--send sends the file as it is, waits for its scan, and says what came of it', async () => {
  for (const before of [null, file(FEW)]) {
    const w = await world({ has: [before, file(CLEAN, [{ source: 'example', analysis: 'Fine.' }])],
      scans: [null, 'queued', ['in-progress', CLEAN], ['completed', CLEAN]] });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.strictEqual(out, [
        `Sent ${NAME} to VirusTotal: its scanners take a few minutes.`,
        `None of 20 scanners flagged ${NAME}.`,
        'Its AI reader "example" says:',
        '  Fine.',
        PAGE,
      ].join('\n'));
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(w.calls, [ASK, 'POST /files', ...Array(4).fill('GET /analyses/QW4='), ASK]);
      const { body, limit } = w.asked[1];
      assert.ok(body.includes(BYTES), 'byte for byte');
      assert.ok(body.includes(`name="file"; filename="${NAME}"`), body.toString('latin1'));
      assert.ok(limit >= MINUTE, 'time for a file of many megabytes');
      // a free key may ask 4 times a minute: never more often than every 20 seconds
      assert.strictEqual(w.waits.length, 4);
      assert.ok(w.waits.every((ms) => ms >= 20 * 1000), String(w.waits));
    } finally { w.close(); }
  }
});

test('--send says when the scan flags it, or what VirusTotal has of the file once it is done', async () => {
  for (const [said, after, line] of [
    [{ ...CLEAN, 'Bad News AV': 'malicious' }, null, `1 of 21 scanners flagged ${NAME}:\n  Bad News AV: malicious`],
    [CLEAN, { threat_verdict: 'VERDICT_MALICIOUS' }, "VirusTotal's own verdict on it: VERDICT_MALICIOUS"],
    [CLEAN, boxes({ 'Acme Box': 'malicious' }), 'Its sandbox "Acme Box" says: malicious'],
  ]) {
    const w = await world({ has: [null, after && file(CLEAN, null, after)], scans: [['completed', said]] });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.ok(out.includes(`\n${line}\n`), out);
      assert.strictEqual(code, 1);
    } finally { w.close(); }
  }
});

test("--send doesn't send a file that was scanned already", async () => {
  for (const [said, want] of [[CLEAN, 0], [{ ...CLEAN, 'Bad News AV': 'malicious' }, 1]]) {
    const w = await world({ has: [file(said)] });
    try {
      assert.strictEqual((await w.run('--send', w.at)).code, want);
      assert.deepStrictEqual(w.calls, [ASK]);
    } finally { w.close(); }
  }
});

test('--send: a scan that not enough scanners answered is no pass', async () => {
  for (const [said, count] of [[{ 'Slow AV': 'timeout' }, 0], [FEW, 19]]) {
    const w = await world({ scans: [['completed', said]] });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.strictEqual(out.split('\n')[1],
        `No answer from VirusTotal: its scan is done, but only ${count} scanners gave an answer`);
      assert.strictEqual(code, 2);
    } finally { w.close(); }
  }
});

test('--send gives the scanners a few minutes, then gives up, and that is no pass', async () => {
  for (const first of [[], [null, null, 'none']]) {   // also when one question on the way got no answer
    const w = await world({ scans: [['in-progress', CLEAN]], first });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.ok(w.clock >= 4 * MINUTE, `${w.clock / MINUTE} minutes`);
      assert.ok(w.asked.every(({ limit }) => limit >= 20 * 1000), 'each question has its time, the last one too');
      assert.match(out, /\nNo answer from VirusTotal: its scanners aren't done yet; run this again in a few minutes$/);
      assert.strictEqual(code, 2);
    } finally { w.close(); }
  }
});

test('a refusal that passes is asked again, and one that stays says why', async () => {
  const down = error(503, 'TransientError', 'Transient server error');
  // pages from something in between, one of them with a status that looks like an answer
  const broken = { status: 500, body: '<html>Bad gateway</html>' };
  const portal = { status: 200, body: '<html>Sign in</html>' };
  for (const first of [[BUSY], [down], [broken], [portal], ['cut'], ['half'], ['none'], [BUSY, down]]) {
    const w = await world({ has: [file(CLEAN)], first });
    try {
      const { code, out } = await w.run(w.at);
      assert.strictEqual(code, 0, `${JSON.stringify(first)}: ${out}`);
      assert.strictEqual(w.waits.length, first.length);
      assert.ok(w.waits.every((ms) => ms >= 20 * 1000), String(w.waits));
    } finally { w.close(); }
  }
  for (const [first, why] of [
    [BUSY, /^No answer from VirusTotal: Quota exceeded$/],
    [broken, /^No answer from VirusTotal: HTTP 500$/],
    ['cut', /^No answer from VirusTotal: couldn't reach it \((UND_ERR_SOCKET|ECONNRESET)\)$/],
    ['none', /^No answer from VirusTotal: couldn't reach it \(The operation was aborted due to timeout\)$/],
  ]) {
    for (const args of [[], ['--send']]) {
      const w = await world({ has: [file(CLEAN)], first: Array(50).fill(first) });
      try {
        const { code, out } = await w.run(...args, w.at);
        assert.match(out, why);
        assert.strictEqual(code, 2);
        assert.ok(w.clock >= MINUTE, `it tried for ${w.clock / MINUTE} minutes`);
        assert.ok(w.calls.length <= 4, 'a day has 500 requests');
      } finally { w.close(); }
    }
  }
});

test('each run ends in time, also when every request takes several tries, and says what held it up', async () => {
  // each request is answered at its fourth try; `run` holds the time
  const slow = Array(20).fill(['none', 'none', 'none', null]).flat(), busy = slow.map((s) => (s ? BUSY : null));
  for (const [first, why] of [[slow, /couldn't reach it \(.*timeout\)$/], [busy, /Quota exceeded$/]]) {
    const w = await world({ first });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.match(out, why);
      assert.strictEqual(code, 2);
      assert.ok(w.calls.includes('POST /files'), String(w.calls));
    } finally { w.close(); }
  }
});

test("a key it refuses is asked once, and said in VirusTotal's words", async () => {
  const no = error(401, 'WrongCredentialsError', 'Wrong API key');
  const w = await world({ has: [file(CLEAN)], first: Array(9).fill(no) });
  try {
    const { code, out } = await w.run('--send', w.at);
    assert.strictEqual(out, 'No answer from VirusTotal: Wrong API key');
    assert.strictEqual(code, 2);
    assert.deepStrictEqual([w.calls, w.waits], [[ASK], []]);
  } finally { w.close(); }
});

test('the key goes to VirusTotal alone: an answer that leads elsewhere is none', async () => {
  const got = [];
  const other = http.createServer((req, res) => { got.push(req.url); res.end('{}'); });
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  const location = `http://127.0.0.1:${other.address().port}/`;
  const w = await world({ has: [file(CLEAN)], first: Array(9).fill({ status: 302, body: '', headers: { location } }) });
  try {
    const { code, out } = await w.run(w.at);
    assert.deepStrictEqual(got, []);
    assert.strictEqual(out, "No answer from VirusTotal: couldn't reach it (unexpected redirect)");
    assert.strictEqual(code, 2);
  } finally { w.close(); other.closeAllConnections(); other.close(); }
});

test('with no key it says where one goes, and asks nothing', async () => {
  for (const keyFile of [null, '', 'proxy="http://proxy.example.com"\n', 'apikey=""\n', '# apikey="none"\n']) {
    const w = await world({ keyFile });
    try {
      const { code, out } = await w.run('--send', w.at);
      assert.strictEqual(out, "No answer from VirusTotal: there's no key in ~/.vt.toml; note 921 says how to get one");
      assert.strictEqual(code, 2);
      assert.deepStrictEqual(w.calls, []);
    } finally { w.close(); }
  }
});

test("the key is found as VirusTotal's own command line writes it, among its other settings too", async () => {
  for (const keyFile of [`apikey="${KEY}"`, `proxy="http://proxy.example.com"\napikey = '${KEY}'\n`]) {
    const w = await world({ keyFile, has: [file(CLEAN)] });
    try { assert.strictEqual((await w.run(w.at)).code, 0, keyFile); } finally { w.close(); }
  }
});

test("a file that isn't there, and words it doesn't know, are no pass and ask nothing", async () => {
  const w = await world({ has: [file(CLEAN)] });
  try {
    const gone = path.join(w.root, 'gone.vsix'), { code: none, out: why } = await w.run('--send', gone);
    assert.deepStrictEqual([none, why], [2, `No answer from VirusTotal: couldn't read ${gone} (ENOENT)`]);
    for (const args of [[], ['--send'], ['--help'], [w.at, w.at], ['--sent', w.at], [w.at, '--send'],
      ['--send', SHA]]) {
      const { code, out } = await w.run(...args);
      assert.strictEqual(out, 'usage: node scripts/virustotal.js [--send] <file>, or a SHA-256 alone', args.join(' '));
      assert.strictEqual(code, 2);
    }
    assert.deepStrictEqual(w.calls, []);
  } finally { w.close(); }
});

test('as a program: what it says is printed, and its exit is the answer', async () => {
  const flagged = file({ ...CLEAN, 'Bad News AV': 'malicious' });
  for (const [has, want, says, beside] of [
    [[null, file(CLEAN)], 0, new RegExp(`^Sent ${NAME} .*\nNone of 20 scanners flagged ${NAME}\\.\n(.*\n)*${PAGE}\n$`),
      /^waits \d+ s\n$/],
    [[flagged], 1, /^1 of 21 scanners flagged .*\n {2}Bad News AV: malicious\n/, /^$/],
    // an answer it can't read is no pass either
    [[{ last_analysis_results: { 'Acme AV': null } }], 2, /^$/, /^TypeError: /],
  ]) {
    const w = await world({ has });
    try {
      const { code, out, err } = await w.program(['--send', w.at]);
      assert.match(out, says);
      assert.match(err, beside);
      assert.strictEqual(code, want);
    } finally { w.close(); }
  }
});

test('as a program: a run that ends before it has an answer is no pass', async () => {
  const w = await world();
  try {
    const { code, out } = await w.program(['--send', w.at], { stuck: true });
    assert.deepStrictEqual([out, w.calls], [`Sent ${NAME} to VirusTotal: its scanners take a few minutes.\n`,
      [ASK, 'POST /files']]);
    assert.strictEqual(code, 2);
  } finally { w.close(); }
});
