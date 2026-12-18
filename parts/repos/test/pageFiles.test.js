'use strict';
// The page a repo's tab shows, as a file for the chat (note 109, calls 24 and 25): its name, how it is written, and
// what it holds for a commit and for a PR.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_DIR, CURRENT, pageName, createPageFiles, commitText, pullText, specOfPageFile } = require('../src/pageFiles.js');
const { cleanHtml } = require('../src/clean.js');

// specOfPageFile: a page's file gives the spec its Ask would send (note 111, *A tab that read an item*): the key with the
// repo in lower case, the PR's address for the Agents part's search for the chat that made it; anything else, none
{
  const SHA0 = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
  const c = commitText({ repo: 'Acme/Widgets', commit: { sha: SHA0, headline: 'Fix the <b>login</b>' } });
  assert.deepStrictEqual(specOfPageFile(c), {
    key: 'commit:acme/widgets@' + SHA0, name: '4e2f9a1', tooltip: 'Acme/Widgets@' + SHA0 + ' Fix the <b>login</b>',
    about: `This chat is about the commit ${SHA0} in Acme/Widgets: Fix the <b>login</b>.`,
  });
  const p = pullText({ repo: 'Acme/Widgets', page: { number: 45, title: 'Add <SSO> & more', state: 'OPEN' } });
  assert.deepStrictEqual(specOfPageFile(p), {
    key: 'pr:acme/widgets#45', name: 'PR-45', tooltip: 'Acme/Widgets#45 Add <SSO> & more',
    about: 'This chat is about Acme/Widgets#45 Add <SSO> & more.', pr: { url: 'https://github.com/Acme/Widgets/pull/45' },
  });
  // current-pr.md: the time line under the title changes nothing
  const cur = p.replace('\n', '\n# Brought to the front: 2026-12-13T16:23:44Z\n');
  assert.deepStrictEqual(specOfPageFile(cur), specOfPageFile(p));
  assert.strictEqual(specOfPageFile('# Commit abc in Acme/Widgets: x\n\n- Address: y\n'), null, 'no full hash');
  // a heading's 7 characters are not the commit: its Hash line must give all 40
  assert.strictEqual(specOfPageFile('# Commit 4e2f9a1 in Acme/Widgets: x\n\n- Hash: 4e2f9a1\n'), null, 'a short Hash line');
  assert.strictEqual(specOfPageFile('# Commit 4e2f9a1 in Acme/Widgets: x\n\n- Address: y\n'), null, 'no Hash line');
  assert.strictEqual(specOfPageFile('# PR #x in Acme/Widgets: y\n'), null);
  assert.strictEqual(specOfPageFile('hello'), null);
  assert.strictEqual(specOfPageFile(''), null);
}

const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
assert.strictEqual(DEFAULT_DIR, path.join(os.homedir(), '.cache', 'agentic-works', 'copies', 'repos'));

// the name: the repo in lower case, then the first 12 of the hash, or the PR's number
assert.strictEqual(pageName('Acme/Widgets', { kind: 'commit', sha: SHA }), 'acme/widgets/commit-4e2f9a1b2c3d.md');
assert.strictEqual(pageName('Acme/Widgets', { kind: 'pull', number: 45 }), 'acme/widgets/pr-45.md');

// written under the folder: the folders made 0700, the file 0600, no temporary file left; again, over the last
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'page-files-'));
const dir = path.join(root, 'cache', 'repo-pages');
const pages = createPageFiles({ dir });
const file = pages.write('acme/widgets/pr-45.md', 'one');
assert.strictEqual(file, path.join(dir, 'acme', 'widgets', 'pr-45.md'));
assert.strictEqual(fs.readFileSync(file, 'utf8'), 'one');
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
for (const d of [path.join(root, 'cache'), dir, path.join(dir, 'acme'), path.join(dir, 'acme', 'widgets')]) {
  assert.strictEqual(fs.statSync(d).mode & 0o777, 0o700, d);
}
assert.strictEqual(pages.write('acme/widgets/pr-45.md', 'two'), file);
assert.strictEqual(fs.readFileSync(file, 'utf8'), 'two');
assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['pr-45.md'], 'no temporary file left');
// the folder opened to others since: the user's alone again
fs.chmodSync(dir, 0o755);
pages.write('acme/widgets/pr-45.md', 'three');
assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
// a stale temporary file from a crashed process with this pid, left loose: the file written is still 0600
const stale = `${file}.${process.pid}.tmp`;
fs.writeFileSync(stale, 'stale');
fs.chmodSync(stale, 0o644);
assert.strictEqual(pages.write('acme/widgets/pr-45.md', 'four'), file);
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600, 'a stale temporary file does not lend its mode');
assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['pr-45.md']);

// a name that would land outside the folder is refused, one beside it too
for (const name of ['acme/../../x.md', '../x.md', '../repo-pages-evil/x.md', path.join(root, 'x.md'), '', 'acme/..']) {
  assert.strictEqual(pages.write(name, 't'), null, name);
}
assert.deepStrictEqual(fs.readdirSync(root), ['cache']);
assert.deepStrictEqual(fs.readdirSync(path.join(root, 'cache')), ['repo-pages']);
// a folder under a plain file: null, nothing thrown; a file that cannot be renamed over: null, no temporary file left
fs.writeFileSync(path.join(root, 'plain'), '');
assert.strictEqual(createPageFiles({ dir: path.join(root, 'plain', 'repo-pages') }).write('acme/widgets/pr-45.md', 't'), null);
fs.mkdirSync(path.join(dir, 'acme', 'widgets', 'pr-46.md'));
assert.strictEqual(pages.write('acme/widgets/pr-46.md', 't'), null);
assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'acme', 'widgets')).sort(), ['pr-45.md', 'pr-46.md']);
fs.rmSync(root, { recursive: true, force: true });

// read and remove, inside the folder only, and never throwing
{
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'page-files-read-'));
  const d = path.join(top, 'repo-pages');
  const own = createPageFiles({ dir: d });
  assert.deepStrictEqual(CURRENT, { PR: 'current-pr.md', commit: 'current-commit.md' });
  own.write('current-pr.md', 'one\ntwo\n');
  assert.strictEqual(own.read('current-pr.md'), 'one\ntwo\n');
  assert.strictEqual(own.read('current-commit.md'), null, 'none there');
  fs.writeFileSync(path.join(top, 'outside.md'), 'secret');
  fs.mkdirSync(path.join(d, 'adir'));
  for (const name of ['../outside.md', path.join(top, 'outside.md'), '../repo-pages-evil/x.md', '', 'adir', 'x\0y']) {
    assert.strictEqual(own.read(name), null, name);
  }
  for (const name of ['../outside.md', path.join(top, 'outside.md')]) {
    assert.doesNotThrow(() => own.remove(name), name);
    assert.strictEqual(fs.readFileSync(path.join(top, 'outside.md'), 'utf8'), 'secret', 'not removed');
  }
  assert.doesNotThrow(() => own.remove('current-commit.md'), 'none there');
  assert.doesNotThrow(() => own.remove('adir'), 'a folder is not removed');
  assert.ok(fs.existsSync(path.join(d, 'adir')));
  assert.strictEqual(own.remove('current-pr.md'), undefined);
  assert.strictEqual(fs.existsSync(path.join(d, 'current-pr.md')), false);
  assert.strictEqual(own.read('current-pr.md'), null);
  fs.rmSync(top, { recursive: true, force: true });
}

// currentDir: the two current files are written there, whole and 0600, the pages stay under dir; the rest of currentDir
// is not the part's to read or remove
{
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'page-files-current-'));
  const d = path.join(top, 'copies', 'repos');
  const cur = path.join(top, 'shared');
  fs.mkdirSync(cur);
  fs.writeFileSync(path.join(cur, 'current.teams'), 'teams');
  const own = createPageFiles({ dir: d, currentDir: cur });
  assert.strictEqual(own.write('current-pr.md', 'one'), path.join(cur, 'current-pr.md'));
  assert.strictEqual(own.write('acme/widgets/pr-1.md', 'page'), path.join(d, 'acme', 'widgets', 'pr-1.md'));
  assert.strictEqual(fs.statSync(path.join(cur, 'current-pr.md')).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(path.join(d, 'current-pr.md')), 'not beside the pages');
  assert.deepStrictEqual(fs.readdirSync(cur).sort(), ['current-pr.md', 'current.teams'], 'no temporary file left');
  assert.strictEqual(own.read('current-pr.md'), 'one');
  assert.strictEqual(own.read('current.teams'), null, 'a sibling in the shared folder is not read');
  own.remove('current.teams');
  assert.strictEqual(fs.readFileSync(path.join(cur, 'current.teams'), 'utf8'), 'teams', 'nor removed');
  own.remove('current-pr.md');
  assert.ok(!fs.existsSync(path.join(cur, 'current-pr.md')));
  // by default they are beside the pages, as before
  const plain = createPageFiles({ dir: d });
  assert.strictEqual(plain.write('current-commit.md', 'c'), path.join(d, 'current-commit.md'));
  fs.rmSync(top, { recursive: true, force: true });
}

// a commit's text: its title, a line for each thing its page shows, its whole message and its files
const COMMIT = {
  sha: SHA, headline: 'Cache the token per account (#47)',
  rest: 'Each account keeps its own token, read once and kept until it runs out, rather than one\nread for every call.',
  login: 'lee', name: 'Lee', at: '2026-11-29T08:00:00Z', url: `https://github.com/acme/widgets/commit/${SHA}`, additions: 84, deletions: 12,
  files: [{ path: 'src/token.js', additions: 60, deletions: 8 }, { path: 'src/accounts.js', additions: 12, deletions: 4 }, { path: 'test/token.test.js', additions: 12, deletions: 0 }],
  filesTotal: 3, filesMore: false,
};
const text = commitText({ repo: 'acme/widgets', branch: 'develop', commit: COMMIT, pr: { number: 47 } });
assert.ok(text.startsWith('# Commit 4e2f9a1 in acme/widgets: Cache the token per account (#47)\n'), text);
for (const line of ['- Branch: develop', '- PR: #47, https://github.com/acme/widgets/pull/47', '- src/token.js +60 −8']) {
  assert.ok(text.split('\n').includes(line), line);
}
assert.ok(text.includes(`\n${COMMIT.headline}\n\n${COMMIT.rest}\n`), 'the whole message');
assert.strictEqual(text, [
  '# Commit 4e2f9a1 in acme/widgets: Cache the token per account (#47)',
  '',
  `- Address: https://github.com/acme/widgets/commit/${SHA}`,
  `- Hash: ${SHA}`,
  '- Branch: develop',
  '- By: lee, 2026-11-29T08:00:00Z',
  '- PR: #47, https://github.com/acme/widgets/pull/47',
  '- Size: +84 −12 in 3 files',
  '',
  '## Message',
  '',
  'Cache the token per account (#47)',
  '',
  'Each account keeps its own token, read once and kept until it runs out, rather than one',
  'read for every call.',
  '',
  '## Files',
  '',
  '- src/token.js +60 −8',
  '- src/accounts.js +12 −4',
  '- test/token.test.js +12 −0',
  '',
].join('\n'));
// an author with no GitHub login: the commit's name, never ghost; the file is read by an agent, so never "you". No PR,
// no branch: no line for either. More files than drawn: how many more, and the size says so
{
  const t = commitText({ repo: 'acme/widgets', branch: null, pr: null,
    commit: { ...COMMIT, login: null, name: 'Lee Ann', rest: '', filesTotal: 62, filesMore: true } });
  const lines = t.split('\n');
  assert.ok(lines.includes('- By: Lee Ann, 2026-11-29T08:00:00Z'), t);
  assert.ok(!/ghost|\byou\b/.test(t), t);
  assert.ok(!lines.some((l) => l.startsWith('- PR:') || l.startsWith('- Branch:')), t);
  assert.ok(lines.includes('- Size: +84 −12 in 62+ files'), t);
  assert.ok(t.endsWith('- test/token.test.js +12 −0\n- and 59+ more files on GitHub\n'), t);
  assert.ok(t.includes('## Message\n\nCache the token per account (#47)\n\n## Files'), 'a message of one line');
}
// the files cut at the page's 50: with one page of them on GitHub, how many more, exactly; with more pages, that many
// and more, as the size says (note 109, call 41)
{
  const fifty = Array.from({ length: 50 }, (_, i) => ({ path: `f${i}.js`, additions: 1, deletions: 0 }));
  const cut = (o) => commitText({ repo: 'acme/widgets', branch: 'develop', pr: null, commit: { ...COMMIT, files: fifty, ...o } }).split('\n');
  const one = cut({ filesTotal: 62, filesMore: false });
  assert.ok(one.includes('- Size: +84 −12 in 62 files') && one.includes('- and 12 more files on GitHub'), one.join('\n'));
  const pages = cut({ filesTotal: 300, filesMore: true });
  assert.ok(pages.includes('- Size: +84 −12 in 300+ files') && pages.includes('- and 250+ more files on GitHub'), pages.join('\n'));
}
// what comes from GitHub on one line stays on one line
assert.ok(commitText({ repo: 'acme/widgets', branch: 'develop', pr: null, commit: { ...COMMIT, files: [{ path: 'a\nb.js', additions: 1, deletions: 0 }], filesTotal: 1 } })
  .includes('\n- a b.js +1 −0\n'));

// a PR's text, from the page as the tab draws it (its HTML cleaned): its title, a line for each thing its page shows,
// the description, then each comment and review, with its comments on lines
const PAGE = {
  number: 45, title: 'Cache the token per account', url: 'https://github.com/acme/widgets/pull/45',
  state: 'OPEN', isDraft: false, author: 'lee', mergedBy: null, createdAt: '2026-11-27T09:00:00Z', updatedAt: '2026-11-29T05:00:00Z',
  base: 'main', head: 'token-cache', additions: 84, deletions: 12, changedFiles: 5, commits: { headlines: ['Cache it', 'Test it'], total: 2 },
  bodyHtml: '<p>Caches the token.</p><script>alert(1)</script>',
  timeline: [
    { kind: 'comment', login: 'mina', at: '2026-11-28T10:00:00Z', state: null, bodyHtml: '<p>Looks right.</p>', lines: [] },
    { kind: 'review', login: 'mina', at: '2026-11-29T05:00:00Z', state: 'CHANGES_REQUESTED', bodyHtml: '<p>One thing.</p><script>alert(2)</script>',
      lines: [{ path: 'src/token.js', line: 42, bodyHtml: '<p>Here.</p><script>alert(3)</script>' }] },
  ],
  earlier: 0, checks: { total: 6, passed: 6, failed: 0, running: 0 }, reviewers: [{ login: 'mina', state: 'CHANGES_REQUESTED' }],
  line: { text: 'changes requested', dot: 'red' }, tracked: null, chat: true,
};
const cleaned = (page) => ({
  ...page, bodyHtml: cleanHtml(page.bodyHtml),
  timeline: page.timeline.map((it) => ({ ...it, bodyHtml: cleanHtml(it.bodyHtml), lines: it.lines.map((l) => ({ ...l, bodyHtml: cleanHtml(l.bodyHtml) })) })),
});
const pr = pullText({ repo: 'acme/widgets', page: cleaned(PAGE) });
assert.ok(pr.startsWith('# PR #45 in acme/widgets: Cache the token per account\n'), pr);
assert.ok(pr.includes('<p>Caches the token.</p>'), pr);
assert.ok(!/<script/i.test(pr), pr);
assert.strictEqual(pr, [
  '# PR #45 in acme/widgets: Cache the token per account',
  '',
  '- Address: https://github.com/acme/widgets/pull/45',
  '- State: Open',
  '- By: lee, into main from token-cache',
  '- Opened: 2026-11-27T09:00:00Z',
  '- Updated: 2026-11-29T05:00:00Z',
  '- Size: +84 −12 in 5 files',
  '- Commits: 2 (Cache it · Test it)',
  '- Status: changes requested',
  '- Checks: 6 of 6 passed',
  '- Reviews: changes requested by mina',
  '',
  '## Description',
  '',
  '<p>Caches the token.</p>',
  '',
  '## mina commented 2026-11-28T10:00:00Z',
  '',
  '<p>Looks right.</p>',
  '',
  '## mina requested changes 2026-11-29T05:00:00Z',
  '',
  '<p>One thing.</p>',
  '',
  '### src/token.js line 42',
  '',
  '<p>Here.</p>',
  '',
].join('\n'));
// its state as the page's badge says it; more commits than the page names; no description. The text beside the HTML is
// escaped, as the page escapes it, so that only the cleaned HTML is markup: a title cannot carry a script in
{
  const page = (o) => pullText({ repo: 'acme/widgets', page: { ...cleaned(PAGE), ...o } }).split('\n');
  assert.ok(page({ state: 'MERGED', mergedBy: 'mina' }).includes('- State: Merged'));
  assert.ok(page({ state: 'CLOSED' }).includes('- State: Closed'));
  assert.ok(page({ isDraft: true }).includes('- State: Draft'));
  assert.ok(page({ commits: { headlines: ['Cache it', 'Test it', 'Fix it'], total: 5 } }).includes('- Commits: 5 (Cache it · Test it · Fix it · and 2 more)'));
  assert.ok(page({ commits: { headlines: [], total: 0 } }).includes('- Commits: 0'));
  assert.ok(page({ bodyHtml: '' }).join('\n').includes('## Description\n\n(none)\n'));
  const odd = page({
    title: 'Drop <script>alert(1)</script> & co', head: 'fix/"q"&<x>', mergedBy: '<script>', line: { text: 'CI failed: <script>' },
    reviewers: [{ login: '<script>', state: 'APPROVED' }],
  }).join('\n');
  assert.ok(odd.startsWith('# PR #45 in acme/widgets: Drop &lt;script&gt;alert(1)&lt;/script&gt; &amp; co\n'), odd);
  assert.ok(odd.includes('\n- By: lee, into main from fix/"q"&amp;&lt;x&gt;\n'), odd);
  assert.ok(odd.includes('\n- Status: CI failed: &lt;script&gt;\n'), odd);
  assert.ok(!/<script/i.test(odd), odd);
}
// a line for each other thing its page shows, and only when the page shows it (note 109, call 24): who merged it; when
// it was opened and last updated; the PRs panel's line, in plain words, with the extra its row shows for a PR it
// tracks; the checks; who asked for changes and who approved; and, the timeline being cut, how many earlier comments
// are on GitHub alone
{
  const named = (o, name) => pullText({ repo: 'acme/widgets', page: { ...cleaned(PAGE), ...o } }).split('\n').filter((l) => l.startsWith(`- ${name}: `));
  assert.deepStrictEqual(named({ state: 'MERGED', mergedBy: 'mina', line: null }, 'Merged by'), ['- Merged by: mina']);
  assert.deepStrictEqual(named({}, 'Merged by'), [], 'open: nobody merged it');
  assert.deepStrictEqual([named({}, 'Opened'), named({}, 'Updated')], [['- Opened: 2026-11-27T09:00:00Z'], ['- Updated: 2026-11-29T05:00:00Z']]);
  assert.deepStrictEqual([named({ createdAt: null }, 'Opened'), named({ updatedAt: 'later' }, 'Updated')], [[], []], 'no time, no line');
  assert.deepStrictEqual(named({ line: { text: 'can merge', dot: 'green' } }, 'Status'), ['- Status: can merge']);
  assert.deepStrictEqual(named({
    line: { text: 'can merge', dot: 'green' },
    tracked: { text: 'merge', dot: 'green', actionKind: 'merge', extraText: '2 unresolved comments', busy: false, busyText: null, error: null },
  }, 'Status'), ['- Status: can merge · 2 unresolved comments'], 'tracked by the PRs panel: its words as plain text, and its extra');
  assert.deepStrictEqual(named({ state: 'MERGED', line: null }, 'Status'), [], 'merged or closed: the panel has no line for it');
  assert.deepStrictEqual(named({ checks: { total: 6, passed: 3, failed: 1, running: 2 } }, 'Checks'), ['- Checks: 3 of 6 passed, 1 failed, 2 running']);
  assert.deepStrictEqual([named({ checks: { total: 0, passed: 0, failed: 0, running: 0 } }, 'Checks'), named({ checks: null }, 'Checks')], [[], []], 'no checks');
  assert.deepStrictEqual(named({ reviewers: [{ login: 'mina', state: 'CHANGES_REQUESTED' }, { login: 'lee', state: 'APPROVED' }] }, 'Reviews'),
    ['- Reviews: changes requested by mina · lee approved']);
  assert.deepStrictEqual(named({ reviewers: [{ login: 'mina', state: 'APPROVED' }, { login: 'lee', state: 'APPROVED' }] }, 'Reviews'), ['- Reviews: mina and lee approved']);
  assert.deepStrictEqual([named({ reviewers: [] }, 'Reviews'), named({ reviewers: [{ login: 'mina', state: 'COMMENTED' }] }, 'Reviews')], [[], []],
    'only a request for changes or an approval');
  assert.deepStrictEqual(named({ earlier: 12 }, 'Earlier comments'), ['- Earlier comments: 12 on GitHub, not in this file']);
  assert.deepStrictEqual(named({ earlier: 0 }, 'Earlier comments'), [], 'the whole timeline');
}

// a key in a commit's message and in a PR's title, description and comments is hidden before esc() turns what it
// holds into entities; where each unit came from goes along
{
  const { hideCopy } = require('../src/secretHide.js');
  const j = (...a) => a.join('');
  const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
  const ph = '[secret ' + 'hidden: AWS access key]';
  const seen = [];
  const make = (format) => hideCopy(format, { markdown: true, shim: null });
  const c = { sha: SHA, headline: `Use ${K}`, rest: `The <key> is ${K}.`, login: 'lee', at: '2026-11-27T09:00:00Z', files: [], additions: 1, deletions: 0 };
  const { text: ct, held } = make((hide) => commitText({ repo: 'acme/widgets', branch: 'main', commit: c, pr: null, hide: (u, w) => { seen.push(w); return hide(u, w); } }));
  assert.ok(!ct.includes(K), ct);
  assert.ok(ct.startsWith(`# Commit 4e2f9a1 in acme/widgets: Use ${ph.slice(0, 20)}`), ct);
  assert.ok(ct.includes('The &lt;key&gt; is') === false && ct.includes('The <key> is'), 'the message is as written, with no escaping');
  assert.ok(held.length === 1 && held[0].where.from === 'lee' && held[0].where.time === '2026-11-27T09:00:00Z', JSON.stringify(held));
  assert.ok(seen.every((w) => w && w.from === 'lee'), JSON.stringify(seen));
  // commitText with no hide is as before
  assert.ok(commitText({ repo: 'acme/widgets', commit: c }).includes(K));
  // a PR
  const page = { number: 7, title: `Rotate ${K}`, author: 'mina', createdAt: '2026-11-27T09:00:00Z', bodyHtml: `<p>${K}</p>`,
    commits: { total: 1, headlines: [`Add ${K}`] },
    timeline: [{ kind: 'comment', login: 'lee', at: '2026-11-28T09:00:00Z', bodyHtml: `<p>${K}</p>`, lines: [{ path: 'a.js', line: 2, bodyHtml: `<p>${K}</p>` }] }] };
  const r = make((hide) => pullText({ repo: 'acme/widgets', page, hide }));
  assert.ok(!r.text.includes(K), r.text);
  assert.ok(r.text.startsWith('# PR #7 in acme/widgets: Rotate '), r.text);
  assert.strictEqual(r.text.split(ph).length - 1 >= 5, true, r.text);
  assert.ok(r.text.split('\n')[1] === '' && r.text.split('\n')[2].startsWith('> '), 'the notice follows the title');
  assert.strictEqual(r.held.length, 1);
  assert.strictEqual(r.held[0].where.from, 'mina', 'the first place it was found: the title, by the author');

  // a PR's bodies are HTML, cleaned as the tab draws them: they are read as the page shows them, tags off and entities
  // decoded. A value in a code span is hidden; a quoted one, or one with & in it, is held as it reads, and hidden where
  // the HTML writes it with entities
  const PW = j('hunter', '2abc'), AMP = j('pa&', 'ss99');
  const PHH = (name) => '[secret ' + 'hidden: ' + name + ', handle k7q2xm]';
  const pr = (o) => hideCopy((hide) => pullText({ repo: 'acme/widgets', page: cleaned({ ...PAGE, ...o }), hide }), { markdown: true, shim: '/s/aw-secret', handleOf: () => 'k7q2xm' });
  const comment = (bodyHtml) => ({ timeline: [{ kind: 'comment', login: 'lee', at: '2026-11-28T09:00:00Z', bodyHtml, lines: [] }] });
  let x = pr(comment('<p>password: <code>' + PW + '</code></p>'));
  assert.ok(!x.text.includes(PW) && x.text.includes('<p>password: <code>' + PHH('Secret assignment') + '</code></p>'), x.text);
  assert.deepStrictEqual(x.held.map((v) => [v.value, v.where.from]), [[PW, 'lee']]);
  x = pr({ bodyHtml: '<p>password: "' + PW + '"</p>' });
  assert.ok(x.text.includes('<p>password: &quot;' + PHH('Secret assignment') + '&quot;</p>'), x.text);
  assert.deepStrictEqual(x.held.map((v) => v.value), [PW], 'held as it reads, not with its entities');
  x = pr(comment('<p>the db: https://app:' + AMP.replace('&', '&amp;') + '@db.example.com/x</p>'));
  assert.deepStrictEqual(x.held.map((v) => v.value), [AMP]);
  assert.ok(!x.text.includes(AMP.replace('&', '&amp;')) && x.text.includes('https://app:' + PHH('Password in a URL') + '@db.example.com/x'), x.text);
  // the same value written in the title (escaped beside the HTML) and in another comment's code: hidden there too
  x = pr({ title: 'Move ' + AMP, bodyHtml: '<p>https://app:' + AMP.replace('&', '&amp;') + '@db.example.com/x</p><p><code>' + AMP.replace('&', '&amp;') + '</code></p>' });
  assert.ok(!x.text.includes(AMP.replace('&', '&amp;')) && !x.text.includes(AMP), x.text);
  // the Markdown cases are as they were: a commit's message and a PR's title are hidden as written
  const md = 'password: `' + PW + '`';
  x = hideCopy((hide) => commitText({ repo: 'acme/widgets', branch: 'main', commit: { ...c, headline: 'Set it', rest: md }, pr: null, hide }), { markdown: true, handleOf: () => 'k7q2xm' });
  assert.ok(x.text.includes('password: `' + PHH('Secret assignment') + '`') && !x.text.includes(PW), x.text);
  x = pr({ title: md });
  assert.ok(x.text.startsWith('# PR #45 in acme/widgets: password: `' + PHH('Secret assignment') + '`\n'), x.text);
}

// a hidden page's head still gives the spec (notes 111 and 123): specOfPageFile reads a page's first 12 lines, and the
// notice goes after the title as '>' lines. Here it is its longest, four lines (with a shim): a commit's "- Hash:" line
// is then the 9th of the 12, so a notice four lines longer would push it out, and this fails
{
  const { hideCopy } = require('../src/secretHide.js');
  const j = (...a) => a.join('');
  const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), S = j('wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYEXAMPLEKEY');
  const pair = `aws_access_key_id = ${K}\naws_secret_access_key = ${S}`;
  const opts = { markdown: true, handleOf: () => 'k7q2xm', shim: '/opt/aw/aw-secret' };
  const commit = (headline, rest) => ({ sha: SHA, headline, rest, login: 'kimlee', at: '2026-12-02T10:00:00Z', additions: 3, deletions: 1, files: [] });
  const pr = (title, body) => ({ number: 7, title, state: 'OPEN', author: 'kimlee', createdAt: '2026-12-02T10:00:00Z',
    bodyHtml: '<p>' + body.replace(/\n/g, '<br>') + '</p>', commits: { total: 1, headlines: ['One'] }, items: [] });
  const kinds = [
    ['commit', (title, body, hide) => commitText({ repo: 'example/widgets', branch: 'main', commit: commit(title, body), pr: null, hide })],
    ['PR', (title, body, hide) => pullText({ repo: 'example/widgets', page: pr(title, body), hide })],
  ];
  for (const [kind, format] of kinds) {
    // the pair in the body: the spec the plain page gives
    let r = hideCopy((hide) => format('Rotate the deploy keys', pair, hide), opts);
    assert.ok(!r.text.includes(K) && !r.text.includes(S) && r.text.includes('Values shown as [secret ' + 'hidden'), kind);
    const want = specOfPageFile(format('Rotate the deploy keys', pair, (t) => t));
    assert.ok(want, kind);
    assert.deepStrictEqual(specOfPageFile(r.text), want, kind);
    // the key in the title: the same key, with the placeholder in what it says, never the value
    r = hideCopy((hide) => format('deploy key ' + K, 'hello', hide), opts);
    const plain = specOfPageFile(format('deploy key ' + K, 'hello', (t) => t)), hidden = specOfPageFile(r.text);
    assert.ok(plain && hidden && hidden.key === plain.key, kind);
    assert.ok(!JSON.stringify(hidden).includes(K) && hidden.about.includes('[secret ' + 'hidden: '), kind);
  }
}
console.log('PAGE FILES OK');
