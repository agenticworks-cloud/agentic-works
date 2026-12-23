'use strict';
// The company's file from a location: a path or an https address, kept whole, the last good copy kept (note 822).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pack, MAX_UNPACKED } = require('../src/companyArchive');
const { companyFile, readCompany } = require('../src/company');
const { syncCompany, syncAtStart, meetsRequired } = require('../src/companySource');

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-source-'));
process.on('exit', () => fs.rmSync(top, { recursive: true, force: true }));
let n = 0;
const tmp = () => { const d = path.join(top, String(n++)); fs.mkdirSync(d, { recursive: true }); return d; };
const aw = (home) => path.join(home, '.config', 'agentic-works');
const archive = (version, extra = {}) => pack([
  { name: 'company.json', data: Buffer.from(JSON.stringify({ name: 'Acme', version, icons: { claude: 'icons/c.svg' }, ...extra })) },
  { name: 'icons/c.svg', data: Buffer.from('<svg/>') },
]);
const put = (dir, version, extra) => { const f = path.join(dir, `acme-${version}.agenticworks`); fs.writeFileSync(f, archive(version, extra)); return f; };
const copyVersion = (home) => { const r = readCompany(companyFile({ env: {}, home }), { home }); return r.ok ? r.company.version : null; };
const versionDirs = (home) => fs.readdirSync(path.join(aw(home), 'company.d')).filter((x) => x !== 'source.json').sort();
const old = () => Date.now() + 3600e3;   // `now` an hour on: every folder but the current and previous is old enough to go

// A fetch that answers as told, and records what it was asked.
function fakeFetch(answer) {
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url, headers: { ...(opts.headers || {}) }, signal: opts.signal });
    const a = typeof answer === 'function' ? await answer(url, opts, calls.length) : answer;
    const res = new Response(a.status === 304 ? null : a.body, { status: a.status || 200, headers: a.headers || {} });
    Object.defineProperty(res, 'url', { value: a.url || url });
    return res;
  };
  f.calls = calls;
  return f;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('takes a newer file', async () => {
  const home = tmp(); const src = tmp();
  const r1 = await syncCompany({ source: put(src, 1), home });
  assert.deepStrictEqual([r1.state, r1.version], ['updated', 1]);
  const r2 = await syncCompany({ source: put(src, 2), home });
  assert.deepStrictEqual([r2.state, r2.version], ['updated', 2]);
  assert.strictEqual(copyVersion(home), 2);
  const link = path.join(aw(home), 'company');
  assert.ok(fs.lstatSync(link).isSymbolicLink(), 'company is a link to its version folder');
  assert.match(fs.readlinkSync(link), /^company\.d[/\\]2-[0-9a-f]+$/);
  assert.ok(fs.existsSync(path.join(link, 'icons', 'c.svg')), 'the files beside company.json come too');
  assert.strictEqual(fs.statSync(path.join(aw(home), 'company.d')).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(link).mode & 0o777, 0o700);
});

test('keeps the copy when not newer', async () => {
  const home = tmp(); const src = tmp();
  await syncCompany({ source: put(src, 2), home });
  const before = versionDirs(home);
  for (const v of [2, 1]) {
    const r = await syncCompany({ source: put(src, v), home });
    assert.deepStrictEqual([r.state, r.version], ['current', 2]);
  }
  assert.deepStrictEqual(versionDirs(home), before, 'nothing written');
});

test('html answer is not a company file', async () => {
  const home = tmp(); const src = tmp();
  await syncCompany({ source: put(src, 1), home });
  const fetch = fakeFetch({ body: '<!doctype html><html><body>Sign in</body></html>', headers: { 'content-type': 'text/html' } });
  const r = await syncCompany({ source: 'https://files.example.com/acme.agenticworks', home, fetch });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /web page/);
  assert.strictEqual(copyVersion(home), 1, 'the last good copy stays');
});

test('unreachable keeps the last good copy', async () => {
  const home = tmp(); const src = tmp();
  await syncCompany({ source: put(src, 1), home });
  const r = await syncCompany({ source: path.join(src, 'gone.agenticworks'), home });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /gone\.agenticworks/);
  assert.strictEqual(r.version, 1, 'the version of the copy in use');
  assert.strictEqual(copyVersion(home), 1);
});

test('no copy and unreachable is individual mode', async () => {
  const home = tmp();
  const r = await syncCompany({ source: path.join(home, 'gone.agenticworks'), home });
  assert.strictEqual(r.state, 'unreachable');
  assert.strictEqual(companyFile({ env: {}, home }), path.join(aw(home), 'company.json'));
  assert.strictEqual(readCompany(companyFile({ env: {}, home }), { home }).missing, true, 'no company file: individual mode');
});

test('no source is none', async () => {
  const home = tmp();
  assert.strictEqual((await syncCompany({ source: '', home })).state, 'none');
  assert.strictEqual((await syncCompany({ source: '   ', home })).state, 'none');
  assert.ok(!fs.existsSync(aw(home)), 'nothing written');
});

test('two unpacks at once leave one whole copy', async () => {
  const home = tmp(); const src = tmp();
  const file = put(src, 4);
  const rs = await Promise.all([syncCompany({ source: file, home }), syncCompany({ source: file, home })]);
  assert.deepStrictEqual(rs.map((r) => r.state).sort(), ['current', 'updated']);
  assert.strictEqual(copyVersion(home), 4);
  assert.strictEqual(versionDirs(home).length, 1, `one folder: ${versionDirs(home)}`);
  assert.ok(!versionDirs(home).some((d) => d.startsWith('new-')), 'no half-made folder left');
});

test('a file that is not whole is passed over for the last good copy', async () => {
  const home = tmp(); const src = tmp();
  await syncCompany({ source: put(src, 1), home });
  const cases = [
    ['not-a-zip.agenticworks', Buffer.from('just some text'), /not a \.agenticworks file/],
    ['no-company.agenticworks', pack([{ name: 'other.txt', data: Buffer.from('x') }]), /no readable company\.json/],
    ['invalid.agenticworks', pack([{ name: 'company.json', data: Buffer.from('{"version":7}') }]), /not a valid company file.*name/],
  ];
  for (const [name, data, reason] of cases) {
    const f = path.join(src, name); fs.writeFileSync(f, data);
    const r = await syncCompany({ source: f, home });
    assert.strictEqual(r.state, 'unreachable', name);
    assert.match(r.reason, reason);
    assert.strictEqual(copyVersion(home), 1);
    assert.ok(!versionDirs(home).some((d) => d.startsWith('new-')), 'the half-made folder is gone');
  }
});

test('a company.json path is not a company source', async () => {
  const home = tmp(); const src = tmp();
  const f = path.join(src, 'company.json'); fs.writeFileSync(f, JSON.stringify({ name: 'Acme', version: 1 }));
  const r = await syncCompany({ source: f, home });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /\.agenticworks/);
});

test('the previous version is kept, older ones go', async () => {
  const home = tmp(); const src = tmp();
  for (const v of [1, 2, 3]) await syncCompany({ source: put(src, v), home, now: old });
  const dirs = versionDirs(home);
  assert.deepStrictEqual(dirs.map((d) => d.split('-')[0]), ['2', '3'], `${dirs}`);
  assert.match(fs.readlinkSync(path.join(aw(home), 'company')), /^company\.d[/\\]3-/);
  // a folder made a moment ago (another window's, about to be linked) is not taken
  const home2 = tmp();
  for (const v of [1, 2, 3]) await syncCompany({ source: put(src, v), home: home2 });
  assert.deepStrictEqual(versionDirs(home2).map((d) => d.split('-')[0]), ['1', '2', '3']);
});

test('where a link cannot be made, the folder is renamed in', async () => {
  const home = tmp(); const src = tmp();
  const symlink = () => { const e = new Error('operation not permitted'); e.code = 'EPERM'; throw e; };
  for (const v of [1, 2]) {
    const r = await syncCompany({ source: put(src, v), home, symlink, now: old });
    assert.strictEqual(r.state, 'updated');
  }
  const dir = path.join(aw(home), 'company');
  assert.ok(fs.lstatSync(dir).isDirectory() && !fs.lstatSync(dir).isSymbolicLink());
  assert.strictEqual(copyVersion(home), 2);
  assert.strictEqual((await syncCompany({ source: put(src, 2), home, symlink })).state, 'current');
  // and a link can be made again later
  assert.strictEqual((await syncCompany({ source: put(src, 3), home })).state, 'updated');
  assert.ok(fs.lstatSync(dir).isSymbolicLink());
  assert.strictEqual(copyVersion(home), 3);
});

test('where a link cannot be renamed over the old one (Windows), the folder is renamed in', async () => {
  const home = tmp(); const src = tmp();
  await syncCompany({ source: put(src, 1), home });
  const renameLink = () => { const e = new Error('operation not permitted, rename'); e.code = 'EPERM'; throw e; };
  const r = await syncCompany({ source: put(src, 2), home, renameLink });
  assert.deepStrictEqual([r.state, r.version], ['updated', 2]);
  const dir = path.join(aw(home), 'company');
  assert.ok(fs.lstatSync(dir).isDirectory() && !fs.lstatSync(dir).isSymbolicLink(), 'the folder itself');
  assert.strictEqual(copyVersion(home), 2);
  assert.ok(fs.existsSync(path.join(dir, 'icons', 'c.svg')), 'whole');
  assert.deepStrictEqual(fs.readdirSync(aw(home)).filter((x) => x.startsWith('.company-')), [], 'no temp link left');
  assert.deepStrictEqual(versionDirs(home).map((d) => d.split('-')[0]), ['1'], 'the last good copy kept');
  // and the next newer file is taken too
  assert.strictEqual((await syncCompany({ source: put(src, 3), home, renameLink })).state, 'updated');
  assert.strictEqual(copyVersion(home), 3);
});

test('https: takes a newer file and keeps its ETag', async () => {
  const home = tmp();
  const url = 'https://files.example.com/acme.agenticworks';
  const fetch = fakeFetch({ body: archive(5), headers: { etag: '"v5"' } });
  const r = await syncCompany({ source: url, home, fetch });
  assert.deepStrictEqual([r.state, r.version], ['updated', 5]);
  assert.strictEqual(fetch.calls[0].url, url);
  assert.strictEqual(fetch.calls[0].headers['If-None-Match'], undefined, 'no ETag yet');
  assert.ok(fetch.calls[0].signal, 'a timeout signal');
  const kept = path.join(aw(home), 'company.d', 'source.json');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(kept, 'utf8')), { source: url, etag: '"v5"' });
  assert.strictEqual(fs.statSync(kept).mode & 0o777, 0o600);
});

test('https: 304 is current', async () => {
  const home = tmp();
  const url = 'https://files.example.com/acme.agenticworks';
  await syncCompany({ source: url, home, fetch: fakeFetch({ body: archive(5), headers: { etag: '"v5"' } }) });
  const fetch = fakeFetch({ status: 304 });
  const r = await syncCompany({ source: url, home, fetch });
  assert.deepStrictEqual([r.state, r.version], ['current', 5]);
  assert.strictEqual(fetch.calls[0].headers['If-None-Match'], '"v5"');
  // a changed source forgets the ETag
  const other = fakeFetch({ body: archive(5) });
  await syncCompany({ source: 'https://files.example.com/other.agenticworks', home, fetch: other });
  assert.strictEqual(other.calls[0].headers['If-None-Match'], undefined);
});

test('https: an error status is unreachable', async () => {
  const home = tmp();
  const r = await syncCompany({ source: 'https://files.example.com/a.agenticworks', home, fetch: fakeFetch({ status: 500, body: 'oops' }) });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /500/);
  assert.strictEqual(r.version, undefined, 'no copy');
});

test('http:// and other addresses are refused without a request', async () => {
  const home = tmp();
  for (const source of ['http://files.example.com/a.agenticworks', 'ftp://files.example.com/a.agenticworks']) {
    const fetch = fakeFetch({ body: archive(1) });
    const r = await syncCompany({ source, home, fetch });
    assert.strictEqual(r.state, 'unreachable');
    assert.match(r.reason, /https/);
    assert.strictEqual(fetch.calls.length, 0);
  }
});

test('https: a redirect to http is refused', async () => {
  const home = tmp();
  const fetch = fakeFetch({ body: archive(1), url: 'http://files.example.com/a.agenticworks' });
  const r = await syncCompany({ source: 'https://files.example.com/a.agenticworks', home, fetch });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /http:/);
  assert.strictEqual(copyVersion(home), null);
});

test('https: no answer in time is unreachable', async () => {
  const home = tmp();
  const fetch = (url, opts) => new Promise((resolve, reject) => {
    opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const r = await syncCompany({ source: 'https://files.example.com/a.agenticworks', home, fetch, timeoutMs: 30 });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /no answer/);
});

test('https: a download past the cap is unreachable', async () => {
  const home = tmp();
  const big = Buffer.alloc(4096, 1);
  const r = await syncCompany({ source: 'https://files.example.com/a.agenticworks', home, fetch: fakeFetch({ body: big }), maxBytes: 1024 });
  assert.strictEqual(r.state, 'unreachable');
  assert.match(r.reason, /too large/);
  assert.strictEqual(MAX_UNPACKED, 50 * 1024 * 1024, 'the real cap');
});

test('at start: waits so long, then goes on and the sync finishes behind', async () => {
  const home = tmp(); const src = tmp();
  const quick = await syncAtStart({ source: put(src, 1), home, wait: 1000 });
  assert.strictEqual(quick.result.state, 'updated');
  let release;
  const fetch = fakeFetch(() => new Promise((resolve) => { release = () => resolve({ body: archive(2) }); }));
  const slow = await syncAtStart({ source: 'https://files.example.com/a.agenticworks', home, fetch, wait: 20 });
  assert.strictEqual(slow.result.state, 'pending');
  assert.strictEqual(copyVersion(home), 1, 'the copy there is, for this start');
  release();
  assert.strictEqual((await slow.done).state, 'updated');
  assert.strictEqual(copyVersion(home), 2, 'the newer file, for the next start');
  const none = await syncAtStart({ source: '', home });
  assert.strictEqual(none.result.state, 'none');
  // a throw is an answer too
  const thrown = await syncAtStart({ source: 'https://files.example.com/a.agenticworks', home, fetch: () => { throw new Error('boom'); } });
  assert.strictEqual(thrown.result.state, 'unreachable');
  assert.match(thrown.result.reason, /boom/);
});

test('meetsRequired', () => {
  assert.strictEqual(meetsRequired(3, '3'), true);
  assert.strictEqual(meetsRequired(4, '>=3'), true);
  assert.strictEqual(meetsRequired(3, '>=3'), true);
  assert.strictEqual(meetsRequired(4, '3'), false);
  assert.strictEqual(meetsRequired(2, '>=3'), false);
  assert.strictEqual(meetsRequired(2, ''), true);
  assert.strictEqual(meetsRequired(2, 'soon'), true, 'unparsable: no requirement');
  assert.strictEqual(meetsRequired(null, '3'), false, 'no copy does not meet one');
  assert.strictEqual(meetsRequired(5, ' >= 3 '), true);
});

test('companyFile prefers the unpacked copy', async () => {
  const home = tmp(); const src = tmp();
  fs.mkdirSync(aw(home), { recursive: true });
  fs.writeFileSync(path.join(aw(home), 'company.json'), JSON.stringify({ name: 'Plain', version: 9 }));
  assert.strictEqual(companyFile({ env: {}, home }), path.join(aw(home), 'company.json'));
  await syncCompany({ source: put(src, 1), home });
  assert.strictEqual(companyFile({ env: {}, home }), path.join(aw(home), 'company', 'company.json'));
  assert.strictEqual(companyFile({ env: { AGENTIC_WORKS_COMPANY_FILE: '/x/c.json' }, home }), '/x/c.json', 'the variable still wins');
});

let finished = false;
process.on('exit', (code) => { if (!finished && !code) { console.error('companySource: the tests did not all run'); process.exitCode = 1; } });
(async () => {
  for (const t of tests) {
    try {
      await t.fn();
    } catch (err) {
      console.error(`FAIL ${t.name}`);
      throw err;
    }
  }
  finished = true;
  console.log('companySource ok');
})().catch((err) => { console.error(err); process.exit(1); });
