'use strict';
// The GitHub REST client: paging, folder listings, raw files, and how GitHub's errors are told apart.
const assert = require('assert');
const { createClient, GitHubError, encodePath, wordsOf } = require('../src/github.js');

const TOKEN = 'ghp_secret_test_token';

function response(status, body, headers = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: (k) => (h.has(k.toLowerCase()) ? h.get(k.toLowerCase()) : null) },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    arrayBuffer: async () => new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)).buffer,
  };
}
function fakeFetch(answer) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return answer(url, opts, calls.length); };
  f.calls = calls;
  return f;
}
const apiRepo = (i) => ({ full_name: `o${i}/r${i}`, owner: { login: `o${i}` }, name: `r${i}`, private: i % 2 === 0, archived: false, default_branch: 'main', html_url: `https://github.com/o${i}/r${i}`, clone_url: `https://github.com/o${i}/r${i}.git` });

async function rejects(p) { try { await p; } catch (e) { return e; } throw new Error('expected a rejection'); }
process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed

(async () => {
  // listRepos follows Link: rel="next" over two pages
  {
    const fetch = fakeFetch((url) => url.includes('page=2')
      ? response(200, Array.from({ length: 50 }, (_, i) => apiRepo(100 + i)))
      : response(200, Array.from({ length: 100 }, (_, i) => apiRepo(i)), { Link: '<https://api.github.com/user/repos?per_page=100&page=2>; rel="next", <https://api.github.com/user/repos?per_page=100&page=2>; rel="last"' }));
    const gh = createClient({ fetch, token: async () => TOKEN });
    const repos = await gh.listRepos({ sort: 'pushed' });
    assert.strictEqual(repos.length, 150);
    assert.strictEqual(fetch.calls.length, 2);
    assert.deepStrictEqual(repos[1], { fullName: 'o1/r1', owner: 'o1', name: 'r1', private: false, archived: false, defaultBranch: 'main', htmlUrl: 'https://github.com/o1/r1', cloneUrl: 'https://github.com/o1/r1.git' });
    const first = fetch.calls[0];
    assert.ok(first.url.startsWith('https://api.github.com/user/repos?'), first.url);
    assert.ok(first.url.includes('affiliation=owner,collaborator,organization_member'));
    assert.ok(first.url.includes('per_page=100'));
    assert.ok(first.url.includes('sort=pushed'));
    assert.deepStrictEqual(first.opts.headers, { Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'gannet' });
  }
  // max stops after the first page
  {
    const fetch = fakeFetch(() => response(200, Array.from({ length: 100 }, (_, i) => apiRepo(i)), { Link: '<https://api.github.com/user/repos?page=2>; rel="next"' }));
    const repos = await createClient({ fetch, token: async () => TOKEN }).listRepos({ sort: 'pushed', max: 10 });
    assert.strictEqual(repos.length, 10);
    assert.strictEqual(fetch.calls.length, 1);
  }
  // listDir: path segments encoded, dirs first then by name, truncated at 1000
  {
    assert.strictEqual(encodePath('a b/#c/?%/€'), 'a%20b/%23c/%3F%25/%E2%82%AC');
    const entry = (name, type, size = 1) => ({ name, path: 'x/' + name, type, size, html_url: 'https://github.com/o/r/blob/main/x/' + name });
    const fetch = fakeFetch(() => response(200, [entry('b.js', 'file', 10), entry('z', 'dir', 0), entry('a.js', 'file', 5), entry('lib', 'submodule', 0), entry('a', 'dir', 0)]));
    const gh = createClient({ fetch, token: async () => TOKEN });
    const { entries, truncated } = await gh.listDir('o', 'r', 'a b/#c');
    assert.strictEqual(fetch.calls[0].url, 'https://api.github.com/repos/o/r/contents/a%20b/%23c');
    assert.deepStrictEqual(entries.map((e) => e.name), ['a', 'z', 'a.js', 'b.js', 'lib']);
    assert.deepStrictEqual(entries[2], { name: 'a.js', path: 'x/a.js', type: 'file', size: 5, htmlUrl: 'https://github.com/o/r/blob/main/x/a.js' });
    assert.strictEqual(truncated, false);
    const root = fakeFetch(() => response(200, []));
    await createClient({ fetch: root, token: async () => TOKEN }).listDir('o', 'r', '');
    assert.strictEqual(root.calls[0].url, 'https://api.github.com/repos/o/r/contents/');
    const many = (n) => fakeFetch(() => response(200, Array.from({ length: n }, (_, i) => entry('f' + i, 'file'))));
    assert.strictEqual((await createClient({ fetch: many(1000), token: async () => TOKEN }).listDir('o', 'r', '')).truncated, true);
    assert.strictEqual((await createClient({ fetch: many(999), token: async () => TOKEN }).listDir('o', 'r', '')).truncated, false);
  }
  // readFile asks for the raw content and returns bytes
  {
    const fetch = fakeFetch(() => response(200, 'hello'));
    const bytes = await createClient({ fetch, token: async () => TOKEN }).readFile('o', 'r', 'src/a b.js');
    assert.strictEqual(fetch.calls[0].url, 'https://api.github.com/repos/o/r/contents/src/a%20b.js');
    assert.strictEqual(fetch.calls[0].opts.headers.Accept, 'application/vnd.github.raw');
    assert.ok(bytes instanceof Uint8Array);
    assert.strictEqual(new TextDecoder().decode(bytes), 'hello');
  }
  // errors are told apart, and never carry the token
  {
    const kindOf = async (status, headers = {}, message = 'Bad credentials ' + TOKEN) => {
      const gh = createClient({ fetch: fakeFetch(() => response(status, { message }, headers)), token: async () => TOKEN });
      const e = await rejects(gh.listDir('o', 'r', ''));
      assert.ok(e instanceof GitHubError, String(e));
      assert.ok(!e.message.includes(TOKEN), 'no token in ' + e.message);
      assert.strictEqual(e.status, status);
      return e;
    };
    assert.strictEqual((await kindOf(401)).kind, 'auth');
    const sso = await kindOf(403, { 'X-GitHub-SSO': 'required; url=https://github.com/orgs/x/sso?authorization_request=1' });
    assert.strictEqual(sso.kind, 'sso');
    assert.strictEqual(sso.ssoUrl, 'https://github.com/orgs/x/sso?authorization_request=1');
    const rate = await kindOf(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' });
    assert.strictEqual(rate.kind, 'rate');
    assert.strictEqual(rate.retryAt.getTime(), 1700000000 * 1000);
    assert.strictEqual((await kindOf(429)).kind, 'rate');
    assert.strictEqual((await kindOf(404)).kind, 'notFound');
    assert.strictEqual((await kindOf(409)).kind, 'empty');
    assert.strictEqual((await kindOf(500)).kind, 'other');
    const both = await kindOf(403, { 'X-GitHub-SSO': 'required; url=https://github.com/orgs/y/sso', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' });
    assert.strictEqual(both.kind, 'sso', 'SSO wins over rate');
    // the secondary limit (too much at once) may be a 403 too, with calls left in the hour: its words, or a time to come
    // back, tell it from a refusal, and the hour's reset is not that time
    const left = { 'x-ratelimit-remaining': '4990', 'x-ratelimit-reset': '1700000000' };
    for (const status of [403, 429]) {
      const soon = await kindOf(status, { ...left, 'retry-after': '90' });
      assert.strictEqual(soon.kind, 'rate');
      assert.ok(Math.abs(soon.retryAt - Date.now() - 90e3) < 10e3, `${status}: in 90 seconds, not ${soon.retryAt}`);
      for (const words of ['You have exceeded a secondary rate limit. Please wait a few minutes before you try again.', 'Secondary rate limit exceeded']) {
        const some = await kindOf(status, left, words);
        assert.deepStrictEqual([some.kind, some.retryAt], ['rate', undefined], `${status}: no time given, none said`);
      }
      const spent = await kindOf(status, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000', 'retry-after': '90' });
      assert.strictEqual(spent.retryAt.getTime(), 1700000000 * 1000, `${status}: no calls left, so not before the hour's reset`);
    }
    const refused = await kindOf(403, left, 'You need at least read:org scope or user scope to list your organizations.');
    assert.deepStrictEqual([refused.kind, refused.status], ['other', 403], 'a scope the token lacks is no limit');
  }
  // a token GitHub refuses may have run out, and gh have another by then: it is asked for once more, told which was
  // refused, and the call sent again with the one that comes, all else as it was
  {
    const HAVE = 'a'.repeat(40);
    // GitHub, which takes the token `good` alone; and gh, whose token is `now` once `old` has been refused
    const taking = (good, answer) => fakeFetch((url, o, n) => (o.headers.Authorization === 'Bearer ' + good ? answer(url, n) : response(401, { message: 'Bad credentials ' + o.headers.Authorization })));
    const holding = (now) => { const f = async (refused) => { f.asked.push(refused); return refused === undefined ? 'old' : now; }; f.asked = []; return f; };
    const sent = (f) => f.calls.map((c) => c.opts.headers.Authorization.replace('Bearer ', ''));
    const f = taking('new', () => response(304, '')), token = holding('new');
    assert.strictEqual(await createClient({ fetch: f, token }).branchTip('acme', 'widgets', 'develop', HAVE), HAVE);
    assert.deepStrictEqual([token.asked, sent(f)], [[undefined, 'old'], ['old', 'new']]);
    const [first, second] = f.calls;
    assert.deepStrictEqual({ url: second.url, ...second.opts.headers }, { url: first.url, ...first.opts.headers, Authorization: 'Bearer new' });
    // gh has no other, or that one is refused too: refused it is, with no token in what is said, and not asked for ever
    for (const [now, calls] of [['old', ['old']], ['new', ['old', 'new']]]) {
      const no = taking('neither', null), gh = holding(now);
      const e = await rejects(createClient({ fetch: no, token: gh }).listOrgs());
      assert.deepStrictEqual([e.kind, e.status, e.message, gh.asked, sent(no)], ['auth', 401, 'Bad credentials Bearer ***', [undefined, 'old'], calls]);
    }
    // gh has none any more: what it says
    const none = new GitHubError('auth', 401, 'gh has no token for lee'), out = taking('new', null);
    assert.strictEqual(await rejects(createClient({ fetch: out, token: async (refused) => { if (refused) throw none; return 'old'; } }).listOrgs()), none);
    assert.deepStrictEqual(sent(out), ['old']);
    // whatever else goes wrong has nothing to do with the token
    for (const status of [403, 404, 429, 500, 0]) {
      const gh = holding('new'), bad = fakeFetch(() => { if (!status) throw new Error('offline'); return response(status, { message: 'x' }); });
      assert.strictEqual((await rejects(createClient({ fetch: bad, token: gh }).listOrgs())).status, status);
      assert.deepStrictEqual([gh.asked, bad.calls.length], [[undefined], 1], String(status));
    }
  }
  // review fixes: an empty repo's root is a 404 "This repository is empty."; a submodule is listed as a file
  {
    const gh = createClient({ fetch: fakeFetch(() => response(404, { message: 'This repository is empty.' })), token: async () => TOKEN });
    assert.strictEqual((await rejects(gh.listDir('o', 'r', ''))).kind, 'empty');
    const gone = createClient({ fetch: fakeFetch(() => response(404, { message: 'Not Found' })), token: async () => TOKEN });
    assert.strictEqual((await rejects(gone.listDir('o', 'r', ''))).kind, 'notFound');
    const sub = createClient({ fetch: fakeFetch(() => response(200, [{ name: 'abseil-cpp', path: 'third_party/abseil-cpp', type: 'file', size: 0, download_url: null, html_url: 'https://github.com/abseil/abseil-cpp/tree/5650e9c', git_url: 'https://api.github.com/repos/abseil/abseil-cpp/git/trees/5650e9c' }, { name: 'a.c', path: 'a.c', type: 'file', size: 2, download_url: 'https://raw.githubusercontent.com/o/r/main/a.c', html_url: 'https://github.com/o/r/blob/main/a.c' }])), token: async () => TOKEN });
    const { entries } = await sub.listDir('o', 'r', 'third_party');
    assert.deepStrictEqual(entries.map((e) => [e.name, e.type]), [['a.c', 'file'], ['abseil-cpp', 'submodule']]);
  }
  // 0.3.0: the account's organizations, every page
  {
    const fetch = fakeFetch((url) => url.includes('page=2')
      ? response(200, [{ login: 'other' }])
      : response(200, [{ login: 'contoso' }], { Link: '<https://api.github.com/user/orgs?per_page=100&page=2>; rel="next"' }));
    const orgs = await createClient({ fetch, token: async () => TOKEN }).listOrgs();
    assert.deepStrictEqual(orgs, ['contoso', 'other']);
    assert.ok(fetch.calls[0].url.startsWith('https://api.github.com/user/orgs?per_page=100'), fetch.calls[0].url);
    const e = await rejects(createClient({ fetch: fakeFetch(() => response(401, { message: 'Bad credentials' })), token: async () => TOKEN }).listOrgs());
    assert.strictEqual(e.kind, 'auth');
  }
  {
    const f = fakeFetch(() => response(200, apiRepo(1)));
    assert.strictEqual((await createClient({ fetch: f, token: async () => TOKEN }).getRepo('acme', 'widgets')).defaultBranch, 'main');
    assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets');
  }
  {
    const f = fakeFetch((url) => (url.endsWith('/branches/release/2026.1') ? response(200, { name: 'release/2026.1' })
      : url.endsWith('/branches/old') ? response(200, { name: 'trunk' }) : response(404, { message: 'Branch not found' })));
    const c = createClient({ fetch: f, token: async () => TOKEN });
    assert.strictEqual(await c.hasBranch('acme', 'widgets', 'release/2026.1'), true);
    assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets/branches/release/2026.1', 'the slash kept');
    assert.strictEqual(await c.hasBranch('acme', 'widgets', 'gone'), false);
    assert.strictEqual(await c.hasBranch('acme', 'widgets', 'old'), false, 'renamed: GitHub answered with another branch');
    assert.strictEqual((await rejects(createClient({ fetch: fakeFetch(() => response(500, { message: 'boom' })), token: async () => TOKEN })
      .hasBranch('acme', 'widgets', 'main'))).kind, 'other');
  }
  // branchTip, for the ↓ on a repo's row: the branch's newest commit, asked with the one had here, so that nothing new is
  // a 304 (which GitHub doesn't count); null for a branch GitHub hasn't, or a repo it hasn't
  {
    const HAVE = 'a'.repeat(40), NEW = 'b'.repeat(40);
    const f = fakeFetch(() => response(304, ''));
    const tip = (fetch, name, have) => createClient({ fetch, token: async () => TOKEN }).branchTip('acme', 'widgets', name, have);
    assert.strictEqual(await tip(f, 'release/2026.1', HAVE), HAVE, '304: the one had here is still the newest');
    assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets/commits/heads/release/2026.1', 'by its ref, the slash kept: a tag of the name is another');
    const h = f.calls[0].opts.headers;
    assert.deepStrictEqual([h.Accept, h['If-None-Match'], h.Authorization], ['application/vnd.github.sha', `"${HAVE}"`, 'Bearer ' + TOKEN]);
    assert.strictEqual(await tip(fakeFetch(() => response(200, NEW + '\n')), 'develop', HAVE), NEW);
    await tip(f, 'feat/#12', HAVE);
    assert.ok(f.calls[1].url.endsWith('/commits/heads/feat/%2312'), 'a # in its name is not the end of the address');
    // with none had here, it is asked with no condition, and a 304 nothing asked for is an error, never an answer
    const plain = fakeFetch(() => response(200, NEW));
    assert.strictEqual(await tip(plain, 'develop'), NEW);
    assert.ok(!('If-None-Match' in plain.calls[0].opts.headers));
    assert.strictEqual((await rejects(tip(fakeFetch(() => response(304, '')), 'develop'))).status, 304);
    // no such branch is a 422, no such repo a 404, an empty one a 409
    for (const [status, message] of [[422, 'No commit found for SHA: heads/gone'], [404, 'Not Found'], [409, 'Git Repository is empty.']]) {
      assert.strictEqual(await tip(fakeFetch(() => response(status, { message })), 'gone', HAVE), null, String(status));
    }
    // anything else is an error of its kind; an answer that is no commit is none
    for (const [status, kind] of [[401, 'auth'], [429, 'rate'], [500, 'other']]) assert.strictEqual((await rejects(tip(fakeFetch(() => response(status, { message: 'x' })), 'develop', HAVE))).kind, kind);
    const odd = await rejects(tip(fakeFetch(() => response(200, '<html>sign in</html>')), 'develop', HAVE));
    assert.deepStrictEqual([odd.kind, odd.status], ['other', 200]);
  }
  // commitsAhead: how many commits `head` has that `base` hasn't, as GitHub counts them, asked with no files or commits of
  // theirs (its second page); null when it doesn't know one of them
  {
    const A = 'a'.repeat(40), B = 'b'.repeat(40);
    const ahead = (fetch) => createClient({ fetch, token: async () => TOKEN }).commitsAhead('acme', 'widgets', A, B);
    const f = fakeFetch(() => response(200, { status: 'ahead', ahead_by: 117, behind_by: 0, total_commits: 117, commits: [] }));
    assert.strictEqual(await ahead(f), 117);
    assert.strictEqual(f.calls[0].url, `https://api.github.com/repos/acme/widgets/compare/${A}...${B}?per_page=1&page=2`);
    assert.strictEqual(await ahead(fakeFetch(() => response(404, { message: 'Not Found' }))), null, 'a commit GitHub has never seen');
    assert.strictEqual(await ahead(fakeFetch(() => response(200, {}))), null, 'an answer with no count');
    assert.strictEqual((await rejects(ahead(fakeFetch(() => response(500, { message: 'boom' }))))).kind, 'other');
  }
  // listBranches, behind Another branch…: every page, in GitHub's order, the names git accepts only, at most max
  {
    const page2 = 'https://api.github.com/repos/acme/widgets/branches?per_page=100&page=2';
    const f = fakeFetch((url) => (url === page2 ? response(200, [{ name: 'release/2026.1' }, { name: 'trunk' }])
      : response(200, [{ name: 'develop' }, { name: 'a b' }, { name: 'main' }], { Link: `<${page2}>; rel="next", <${page2}>; rel="last"` })));
    assert.deepStrictEqual(await createClient({ fetch: f, token: async () => TOKEN }).listBranches('acme', 'widgets'),
      ['develop', 'main', 'release/2026.1', 'trunk'], 'the slash kept; a name that is no branch dropped');
    assert.deepStrictEqual(f.calls.map((c) => c.url), ['https://api.github.com/repos/acme/widgets/branches?per_page=100', page2]);
    const capped = fakeFetch(() => response(200, [{ name: 'develop' }, { name: 'main' }, { name: 'release/2026.1' }], { Link: `<${page2}>; rel="next"` }));
    assert.deepStrictEqual(await createClient({ fetch: capped, token: async () => TOKEN }).listBranches('acme', 'widgets', { max: 2 }), ['develop', 'main']);
    assert.strictEqual(capped.calls.length, 1, 'no page read past max');
    // with no max given, 1000: ten full pages, and not the eleventh
    const endless = fakeFetch((url, opts, n) => response(200, Array.from({ length: 100 }, (_, i) => ({ name: `b${n}-${i}` })), { Link: `<${page2}>; rel="next"` }));
    const all = await createClient({ fetch: endless, token: async () => TOKEN }).listBranches('acme', 'widgets');
    assert.deepStrictEqual([all.length, all[999], endless.calls.length], [1000, 'b10-99', 10]);
  }
  // listCommits: the branch's newest commits, the first line of each message, the author's login or none
  {
    const api = (sha, message, author) => ({ sha, html_url: `https://github.com/acme/widgets/commit/${sha}`, author, commit: { message, author: { name: 'Lee Kim' }, committer: { date: '2026-11-29T10:00:00Z' } } });
    const f = fakeFetch(() => response(200, [api('4e2f9a1b', 'Cache the token\n\nEach account keeps its own.', { login: 'lee' }), api('9c8b7a6d', 'Plain', null)]));
    const out = await createClient({ fetch: f, token: async () => TOKEN }).listCommits('acme', 'widgets', 'release/2026.1');
    assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets/commits?sha=release%2F2026.1&per_page=30');
    assert.deepStrictEqual(out[0], { sha: '4e2f9a1b', headline: 'Cache the token', login: 'lee', name: 'Lee Kim', at: '2026-11-29T10:00:00Z', url: 'https://github.com/acme/widgets/commit/4e2f9a1b' });
    assert.deepStrictEqual([out[1].login, out[1].name, out[1].headline], [null, 'Lee Kim', 'Plain']);
    await createClient({ fetch: f, token: async () => TOKEN }).listCommits('acme', 'widgets', 'develop', { perPage: 5 });
    assert.strictEqual(f.calls[1].url, 'https://api.github.com/repos/acme/widgets/commits?sha=develop&per_page=5');
    // an empty repo: GitHub answers its commits 409 "Git Repository is empty.", the kind the tab words as empty
    const empty = fakeFetch(() => response(409, { message: 'Git Repository is empty.' }));
    const e = await rejects(createClient({ fetch: empty, token: async () => TOKEN }).listCommits('acme', 'widgets', 'main'));
    assert.deepStrictEqual([e.kind, e.status, e.message], ['empty', 409, 'Git Repository is empty.']);
    assert.deepStrictEqual(wordsOf(e, { repo: 'acme/widgets', account: 'lee' }), { kind: 'empty', message: 'acme/widgets has no commits yet.' });
  }
  // getCommit: one commit with its message split, its stats and the files of GitHub's first page
  {
    const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
    const api = { sha: SHA, html_url: `https://github.com/acme/widgets/commit/${SHA}`, author: { login: 'lee' },
      commit: { message: 'Cache the token per account (#47)\n\nEach account keeps its own token.\nRead once.\n\n', author: { name: 'Lee Kim' }, committer: { date: '2026-11-29T10:00:00Z' } },
      stats: { additions: 84, deletions: 12 }, files: [{ filename: 'src/token.js', additions: 60, deletions: 8, patch: 'x' }, { filename: 'a.js', additions: 24, deletions: 4 }] };
    const f = fakeFetch(() => response(200, api));
    const c = await createClient({ fetch: f, token: async () => TOKEN }).getCommit('acme', 'widgets', SHA);
    assert.strictEqual(f.calls[0].url, `https://api.github.com/repos/acme/widgets/commits/${SHA}`);
    assert.deepStrictEqual(c, { sha: SHA, headline: 'Cache the token per account (#47)', rest: 'Each account keeps its own token.\nRead once.', login: 'lee', name: 'Lee Kim',
      at: '2026-11-29T10:00:00Z', url: `https://github.com/acme/widgets/commit/${SHA}`, additions: 84, deletions: 12,
      files: [{ path: 'src/token.js', additions: 60, deletions: 8 }, { path: 'a.js', additions: 24, deletions: 4 }], filesMore: false });
    const g = fakeFetch(() => response(200, { ...api, author: null, commit: { ...api.commit, message: 'Only' }, files: undefined, stats: undefined },
      { Link: `<https://api.github.com/repos/acme/widgets/commits/${SHA}?page=2>; rel="next"` }));
    const d = await createClient({ fetch: g, token: async () => TOKEN }).getCommit('acme', 'widgets', SHA);
    assert.deepStrictEqual([d.filesMore, d.rest, d.login, d.files, d.additions, d.deletions], [true, '', null, [], 0, 0]);
    const crlf = fakeFetch(() => response(200, { ...api, commit: { ...api.commit, message: 'Head\r\n\r\nBody one\r\nBody two\r\n' } }));
    const cc = await createClient({ fetch: crlf, token: async () => TOKEN }).getCommit('acme', 'widgets', SHA);
    assert.deepStrictEqual([cc.headline, cc.rest.replace(/\r/g, '')], ['Head', 'Body one\nBody two']);
    const crlfList = fakeFetch(() => response(200, [{ sha: SHA, commit: { message: 'Head\r\nmore' } }]));
    assert.strictEqual((await createClient({ fetch: crlfList, token: async () => TOKEN }).listCommits('acme', 'widgets', 'develop'))[0].headline, 'Head');
    const h = fakeFetch(() => response(200, [{ number: 47, html_url: 'https://github.com/acme/widgets/pull/47', merged_at: '2026-11-29T11:00:00Z', base: { ref: 'develop' } }, { number: 52, html_url: 'u', merged_at: null, base: { ref: 'main' } }]));
    const pulls = await createClient({ fetch: h, token: async () => TOKEN }).commitPulls('acme', 'widgets', SHA);
    assert.strictEqual(h.calls[0].url, `https://api.github.com/repos/acme/widgets/commits/${SHA}/pulls`);
    assert.deepStrictEqual(pulls, [{ number: 47, url: 'https://github.com/acme/widgets/pull/47', merged: true, base: 'develop' }, { number: 52, url: 'u', merged: false, base: 'main' }]);
  }
  {
    const W = (e) => wordsOf(e, { repo: 'acme/widgets', account: 'lee' });
    assert.deepStrictEqual(W(new GitHubError('auth', 401, 'x')), { kind: 'noLogin', message: 'This tab reads GitHub with gh. Sign in with `gh auth login` as lee.' });
    const sso = 'https://github.com/orgs/acme/sso?authorization_request=1';
    assert.deepStrictEqual(W(new GitHubError('sso', 403, 'x', { ssoUrl: sso })), { kind: 'sso', message: 'acme needs SSO authorization.', url: sso });
    assert.match(W(new GitHubError('rate', 403, 'x', { retryAt: new Date(Date.now() + 3600e3) })).message, /^GitHub's limit is used up; it resets at \d{1,2}:\d{2}/);
    assert.deepStrictEqual(W(new GitHubError('rate', 429, 'x')), { kind: 'rate', message: "GitHub's limit is used up; try again later." });
    assert.deepStrictEqual(W(new GitHubError('empty', 409, 'x')), { kind: 'empty', message: 'acme/widgets has no commits yet.' });
    assert.deepStrictEqual(W(new GitHubError('notFound', 404, 'x')), { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' });
    assert.deepStrictEqual(W(new GitHubError('other', 0, 'Could not reach GitHub: down')), { kind: 'other', message: 'Could not reach GitHub: down' });
  }
  console.log('GITHUB OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error(e); process.exit(1); });
