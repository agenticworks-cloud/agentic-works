'use strict';
// One of a company's skills got for a Codex tab (src/skillFetch.js, note 823), from made-up servers on this computer; and
// the zip's reader, which the part has a copy of.
require('../../../test/ownTemp');
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pack, unpack } = require('../src/companyArchive');
const { fetchSkill, sweepSkills, isSkillName } = require('../src/skillFetch');

const TOKEN = 'made-up-token-1234567890', HEADERS = { Authorization: `Bearer ${TOKEN}`, 'X-Acme-Key': TOKEN };
const open = new Set();
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-skill-'));

async function serve(answer) {
  const seen = [];
  const s = http.createServer((req, res) => {
    seen.push({ url: req.url, method: req.method, auth: req.headers.authorization, key: req.headers['x-acme-key'] });
    const { status = 200, type = 'text/plain', headers = {}, body = '' } = answer(req.url, req) || { status: 404, body: 'no such skill' };
    res.writeHead(status, { ...(type ? { 'Content-Type': type } : {}), ...headers });
    res.end(body);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  open.add(s);
  const at = `http://127.0.0.1:${s.address().port}`;
  return { at, from: `${at}/get/\${name}`, seen };
}
/** A zip as pack makes it, but with a `/` before each name, as some servers' have. */
function slashed(entries) {
  const buf = pack(entries.map((e) => ({ ...e, name: '\u0001' + e.name })));
  for (let i = buf.indexOf(1); i !== -1; i = buf.indexOf(1, i + 1)) if (entries.some((e) => buf.subarray(i + 1, i + 1 + e.name.length).toString() === e.name)) buf[i] = 0x2f;
  return buf;
}
const file = (name, text, mode) => ({ name, data: Buffer.from(text), mode });
const SKILL = [file('seed-data/SKILL.md', '# Seed data\n\nRun scripts/load.sh.\n'), file('seed-data/scripts/load.sh', '#!/bin/sh\necho hi\n', 0o755), file('seed-data/notes/more.md', 'more')];
const zipped = { type: 'application/zip', body: pack(SKILL) };
const get = (s, opts = {}) => fetchSkill({ name: 'seed-data', from: s.from, headers: HEADERS, dir: tmp(), who: 'Acme Docs', ...opts });
const says = async (p, message) => { const e = await p.then(() => null, (x) => x); assert.ok(e, 'it fails'); assert.strictEqual(e.message, message); assert.ok(!e.message.includes(TOKEN)); };

test('the zip\'s reader is the root\'s, byte for byte', () => {
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'companyArchive.js')).equals(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'companyArchive.js'))));
});

test('the zip at once: unpacked in a folder of its own, its SKILL.md and files said', async () => {
  const s = await serve((u) => (u === '/get/seed-data' ? zipped : null)), dir = tmp();
  const k = await get(s, { dir });
  assert.match(path.relative(dir, k.folder), /^seed-data\/[0-9a-f]{12}\/seed-data$/);
  assert.deepStrictEqual([k.files, k.text, k.cut], [['SKILL.md', 'notes/more.md', 'scripts/load.sh'], '# Seed data\n\nRun scripts/load.sh.\n', 0]);
  assert.strictEqual(fs.readFileSync(path.join(k.folder, 'notes/more.md'), 'utf8'), 'more');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(path.join(k.folder, 'scripts/load.sh')).mode & 0o777, 0o755);
    assert.strictEqual(fs.statSync(path.join(dir, 'seed-data')).mode & 0o777, 0o700, 'the user\'s alone');
  }
  assert.deepStrictEqual(s.seen, [{ url: '/get/seed-data', method: 'GET', auth: `Bearer ${TOKEN}`, key: TOKEN }]);
});

test('names that begin with / are taken as if they didn\'t; in a company\'s archive they are still refused', async () => {
  const body = slashed(SKILL), s = await serve(() => ({ type: '', body }));
  assert.deepStrictEqual((await get(s)).files, ['SKILL.md', 'notes/more.md', 'scripts/load.sh']);
  const d = tmp();
  assert.deepStrictEqual(unpack(body, d), { ok: false, error: 'entry name is absolute: /seed-data/SKILL.md' });
  assert.deepStrictEqual(fs.readdirSync(d), []);
  for (const bad of ['../x', '/x', 'C:/x']) {   // one / off the front, and the rest is judged as ever
    const z = slashed([...SKILL, file('a', 'b')]);
    const named = Buffer.from(z.toString('latin1').split('/seed-data/notes/more.md').join('/' + bad.padEnd('seed-data/notes/more.md'.length, 'y')), 'latin1');
    const t = tmp(), r = unpack(named, path.join(t, 'in'), { slash: true });
    assert.strictEqual(r.ok, false, bad);
    assert.deepStrictEqual(fs.readdirSync(t), [], 'nothing written');
  }
});

test('the zip\'s address, plain or as a JSON string: the headers go to the first host only', async () => {
  const far = await serve((u) => (u === '/zips/1?sig=x' ? zipped : null));
  for (const form of [(a) => a, (a) => `  ${a}\n`, (a) => JSON.stringify(a)]) {
    far.seen.length = 0;
    const near = await serve((u) => (u === '/get/seed-data' ? { body: form(`${far.at}/zips/1?sig=x`) } : null));
    assert.strictEqual((await get(near)).files.length, 3);
    assert.deepStrictEqual(far.seen, [{ url: '/zips/1?sig=x', method: 'GET', auth: undefined, key: undefined }]);
  }
  // what it is counts, not what it is said to be: some servers call every text a web page
  const said = await serve((u) => ({ ...(u === '/get/seed-data' ? { body: `${said.at}/zips/1` } : zipped), type: 'text/html; charset=utf-8' }));
  assert.strictEqual((await get(said)).files.length, 3);
  const same = await serve((u) => (u === '/get/seed-data' ? { body: `${same.at}/zips/1` } : u === '/zips/1' ? zipped : null));
  await get(same);
  assert.deepStrictEqual(same.seen.map((x) => [x.url, x.auth, x.key]), [['/get/seed-data', `Bearer ${TOKEN}`, TOKEN], ['/zips/1', `Bearer ${TOKEN}`, TOKEN]]);
  const round = await serve((u) => ({ body: `${round.at}/again` }));   // an address that answers with an address
  await says(get(round), 'Acme Docs gave no zip for the skill seed-data.');
  assert.strictEqual(round.seen.length, 2);
});

test('redirects: five at most, and no header to another host', async () => {
  const far = await serve(() => zipped);
  const near = await serve(() => ({ status: 302, headers: { Location: `${far.at}/z` } }));
  await get(near);
  assert.deepStrictEqual(far.seen, [{ url: '/z', method: 'GET', auth: undefined, key: undefined }]);
  for (const [n, ok] of [[5, true], [6, false]]) {
    const s = await serve((u) => { const i = u === '/get/seed-data' ? 0 : Number(u.slice(1)); return i < n ? { status: 307, headers: { Location: `/${i + 1}` } } : zipped; });
    if (ok) assert.strictEqual((await get(s)).files.length, 3); else await says(get(s), 'Acme Docs gave no zip for the skill seed-data.');
  }
  const nowhere = await serve(() => ({ status: 302 }));
  await says(get(nowhere), 'Acme Docs gave no zip for the skill seed-data.');
  assert.strictEqual(nowhere.seen.length, 1);
});

test('from an https address, never on to one that isn\'t', async () => {
  const asked = [], answer = (body) => new Response(body, { headers: { 'Content-Type': 'text/plain' } });
  const fetch = async (u) => { asked.push(String(u)); return answer('http://files.acme.example/z'); };
  await says(fetchSkill({ name: 'seed-data', from: 'https://tools.acme.example/get/${name}', headers: HEADERS, dir: tmp(), who: 'Acme Docs', fetch }), 'Acme Docs gave no zip for the skill seed-data.');
  assert.deepStrictEqual(asked, ['https://tools.acme.example/get/seed-data']);
});

test('what goes wrong, in words', async () => {
  for (const [a, said] of [
    [{ status: 401 }, 'Acme Docs refused the sign-in (401). Sign in to it again in Agentic Works, in Connect your tools, then ask again.'], [{ status: 403, body: 'no' }, 'Acme Docs didn\'t give the skill seed-data (403).'],
    [{ type: 'text/html', body: '<html>Sign in</html>' }, 'Acme Docs sent a web page in place of the skill seed-data, maybe its sign-in page. Sign in to it again in Agentic Works, in Connect your tools, then ask again.'],
    [{ status: 404, body: 'No skill seed-data' }, 'Acme Docs didn\'t give the skill seed-data: No skill seed-data'],
    [{ status: 500, type: 'application/json', body: JSON.stringify({ message: 'Missing: seed-data' }) }, 'Acme Docs didn\'t give the skill seed-data: Missing: seed-data'],
    [{ status: 500, body: `x ${TOKEN} y` }, 'Acme Docs didn\'t give the skill seed-data: x \u2026 y'],
    [{ status: 500, body: 'See https://files.acme.example/z?sig=x for it' }, 'Acme Docs didn\'t give the skill seed-data: See an address for it'],
    [{ status: 502, type: 'text/html', body: '<html>' }, 'Acme Docs didn\'t give the skill seed-data: HTTP 502'],
    [{ body: 'here you are' }, 'Acme Docs gave no zip for the skill seed-data.'], [{ body: '' }, 'Acme Docs gave no zip for the skill seed-data.'],
    [{ body: Buffer.from('PK\u0003\u0004 and nothing') }, 'The skill seed-data couldn\'t be unpacked: not a zip file'],
    [{ body: pack([file('seed-data/README.md', 'x')]) }, 'The skill seed-data has no SKILL.md.'],
  ]) {
    const s = await serve(() => a), dir = tmp();
    await says(get(s, { dir }), said);
    assert.deepStrictEqual(fs.existsSync(path.join(dir, 'seed-data')) ? fs.readdirSync(path.join(dir, 'seed-data')) : [], [], 'nothing of it is left');
  }
  const far = await serve(() => ({ status: 403 })), near = await serve(() => ({ body: `${far.at}/z?sig=secret` }));
  await says(get(near), 'Acme Docs didn\'t give the skill seed-data (403).');
  const away = await serve(() => ({ status: 401 })), here = await serve(() => ({ body: `${away.at}/z?sig=old` }));   // no sign-in went there
  await says(get(here), 'Acme Docs didn\'t give the skill seed-data (401).');
  const gone = await serve(() => null); for (const x of open) if (`http://127.0.0.1:${x.address() && x.address().port}` === gone.at) { x.close(); open.delete(x); }
  await assert.rejects(get(gone), (e) => /^Acme Docs couldn't be reached: .*(ECONNREFUSED|refused)/.test(e.message));
  const silent = await serve((u, req) => { req.socket.pause(); return { headers: { 'Content-Length': '10' }, body: '' }; });
  const t0 = Date.now();
  await says(get(silent, { ms: 80, signal: new AbortController().signal }), 'Acme Docs couldn\'t be reached: no answer in 0.08 s.');
  assert.ok(Date.now() - t0 < 3000, 'then, not when the server lets go');
  const big = await serve(() => ({ body: Buffer.concat([Buffer.from('PK'), Buffer.alloc(3000)]) }));
  await says(get(big, { maxZip: 3001 }), 'The skill seed-data is over 0 MB.');
  assert.ok(await get(await serve(() => zipped), { maxZip: zipped.body.length }));
  // with no other limit given, 20 MiB
  const max = 20 * 1024 * 1024, sized = (n) => serve(() => ({ body: Buffer.concat([Buffer.from('PK'), Buffer.alloc(n - 2)]) }));
  await says(get(await sized(max + 1)), 'The skill seed-data is over 20 MB.');
  await says(get(await sized(max)), 'The skill seed-data couldn\'t be unpacked: not a zip file');
});

test('a name that is none is never asked for; a version is', async () => {
  const s = await serve((u) => (decodeURIComponent(u) === '/get/seed-data@1.2.0' ? zipped : null));
  for (const name of ['', '../x', 'a/b', 'a b', '.hidden', 'a@', '@1', 'a@1/2', 'x'.repeat(101), 5, null, 'a?b', 'a%2e']) {
    assert.strictEqual(isSkillName(name), false, String(name));
    await says(get(s, { name }), 'That is no skill\'s name.');
  }
  assert.strictEqual(s.seen.length, 0);
  const k = await get(s, { name: 'seed-data@1.2.0' });
  assert.match(k.folder, /\/seed-data\/[0-9a-f]{12}\/seed-data$/);
  assert.strictEqual(s.seen[0].url, '/get/seed-data%401.2.0');
});

test('the SKILL.md of its own folder first, else the one nearest the top; a flat zip too', async () => {
  const pick = async (entries) => { const k = await get(await serve(() => ({ body: pack(entries) }))); return [path.basename(k.folder), k.text, k.files]; };
  assert.deepStrictEqual(await pick([file('a/SKILL.md', 'a'), file('z/seed-data/SKILL.md', 'mine'), file('z/seed-data/x.md', '')]), ['seed-data', 'mine', ['SKILL.md', 'x.md']]);
  assert.deepStrictEqual((await pick([file('b/c/SKILL.md', 'deep'), file('b/SKILL.md', 'near'), file('OLD-SKILL.md', 'none')])).slice(0, 2), ['b', 'near']);
  const [folder, text, files] = await pick([file('SKILL.md', 'flat'), file('x/y.md', '')]);
  assert.match(folder, /^[0-9a-f]{12}$/);
  assert.deepStrictEqual([text, files], ['flat', ['SKILL.md', 'x/y.md']]);
});

test('a long SKILL.md is cut at a line, and says which comes next', async () => {
  const line = 'x'.repeat(99), body = Array.from({ length: 400 }, (_, i) => `${i + 1} ${line}`).join('\n');
  const k = await get(await serve(() => ({ body: pack([file('seed-data/SKILL.md', body)]) })));
  assert.ok(Buffer.byteLength(k.text) <= 30 * 1024 && Buffer.byteLength(k.text) > 29 * 1024, String(k.text.length));
  assert.strictEqual(k.text, body.split('\n').slice(0, k.cut - 1).join('\n') + '\n');
  const one = await get(await serve(() => ({ body: pack([file('seed-data/SKILL.md', 'x' + '\u00e9'.repeat(20000))]) })));   // one line, too long: cut in it, at a whole character
  assert.deepStrictEqual([one.cut, one.text === 'x' + '\u00e9'.repeat(15359)], [1, true]);
});

test('the same zip again uses the copy there; two at once make one; a copy with no SKILL.md left is made again', async () => {
  const s = await serve(() => zipped), dir = tmp();
  const [a, b] = await Promise.all([get(s, { dir }), get(s, { dir })]);
  assert.strictEqual(a.folder, b.folder);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'seed-data')), [path.basename(path.dirname(a.folder))], 'one copy, and nothing half made');
  const old = new Date(Date.now() - 20 * 86400e3), copy = path.dirname(a.folder);
  fs.utimesSync(copy, old, old);
  fs.writeFileSync(path.join(a.folder, 'mark'), '');
  assert.deepStrictEqual((await get(s, { dir })).files, ['SKILL.md', 'mark', 'notes/more.md', 'scripts/load.sh'], 'not unpacked again');
  fs.chmodSync(path.dirname(copy), 0o500); await get(s, { dir }); fs.chmodSync(path.dirname(copy), 0o700);   // nor a half of one made for nothing
  assert.ok(Date.now() - fs.statSync(copy).mtimeMs < 60e3, 'and used just now');
  fs.rmSync(path.join(a.folder, 'SKILL.md'));
  assert.deepStrictEqual((await get(s, { dir })).files, ['SKILL.md', 'notes/more.md', 'scripts/load.sh']);
});

test('another tab has the same copy made meanwhile: that one stays, and is used', async (t) => {
  const s = await serve(() => zipped), sha = path.basename(path.dirname((await get(s)).folder)), { mkdirSync, renameSync } = fs;
  const theirs = (dir) => {   // with a file more, to know it by
    const d = path.join(dir, 'seed-data', sha, 'seed-data'); mkdirSync(d, { recursive: true });
    for (const f of ['SKILL.md', 'theirs']) fs.writeFileSync(path.join(d, f), f);
  };
  const half = (p) => path.basename(p).startsWith('.');
  // while this one unpacks
  const a = tmp(), making = t.mock.method(fs, 'mkdirSync', (p, ...o) => { if (half(p)) theirs(a); return mkdirSync(p, ...o); });
  assert.deepStrictEqual((await get(s, { dir: a })).files, ['SKILL.md', 'theirs']); assert.ok(making.mock.callCount()); making.mock.restore();
  // just before this one's is moved into place
  const b = tmp(), moving = t.mock.method(fs, 'renameSync', (from, to) => { theirs(b); return renameSync(from, to); });
  assert.deepStrictEqual((await get(s, { dir: b })).files, ['SKILL.md', 'theirs']); assert.strictEqual(moving.mock.callCount(), 1); moving.mock.restore();
  // and a move that fails with none there says so
  t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('EACCES: no, for /home/x'), { code: 'EACCES' }); }); const c = tmp();
  await says(get(s, { dir: c }), 'The skill seed-data couldn\'t be put in its place: EACCES');
  for (const d of [a, b]) assert.deepStrictEqual(fs.readdirSync(path.join(d, 'seed-data')), [sha], 'and nothing half made');
  assert.deepStrictEqual(fs.readdirSync(path.join(c, 'seed-data')), []);
});

test('the sweep: copies not used for 30 days go, and what a stopped one left behind', () => {
  const root = tmp(), day = 86400e3, now = Date.now();
  const make = (p, days) => { fs.mkdirSync(path.join(root, p, 'in'), { recursive: true }); const t = new Date(now - days * day); fs.utimesSync(path.join(root, p), t, t); };
  make('acme-docs/a/111111111111', 31); make('acme-docs/a/222222222222', 29); make('acme-docs/b/333333333333', 40);
  make('acme-docs/c/.444444444444-1-x', 2); make('acme-docs/c/.555555555555-1-x', 0);
  sweepSkills(root, { now });
  const left = (d) => { try { return fs.readdirSync(path.join(root, d)).sort(); } catch { return null; } };
  assert.deepStrictEqual([left('acme-docs'), left('acme-docs/a'), left('acme-docs/c')], [['a', 'c'], ['222222222222'], ['.555555555555-1-x']]);
  sweepSkills(path.join(root, 'none'), { now });   // no folder yet: nothing to do
});
