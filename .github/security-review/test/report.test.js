'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { parseWords } = require('../words');
const { MARKER, MERGE_MARKER, noteFor, where, headline, renderComment, renderCheck,
  withMergeNote } = require('../report');

const { matchers } = parseWords('zebracorp');
const person = { name: 'Ann Example', email: 'ann@example.com' };
const material = {
  pr: { number: 1, title: 'Add a thing', body: 'Body text' },
  commits: [{ sha: '4d1e0f2aaaaaaaa', short: '4d1e0f2', merge: false, author: person, committer: person,
    message: 'Add a thing' }],
  lines: [{ path: 'src/a.js', line: 3, text: 'token = abcdefgh1234', commit: null },
    ...[9, 12].map((line) => ({ path: 'src/a.js', line, text: 'x = 1', commit: null })),
    { path: 'src/a.js', line: 5, text: 'x = 1', commit: '4d1e0f2' },
    { path: 'a`b.txt', line: 1, text: 'x', commit: null },
    { path: 'docs/zebracorp-notes.md', line: 3, text: 'notes', commit: null }],
  paths: ['src/a.js', 'a|b.txt', 'a\nb.txt', 'docs/zebracorp-notes.md', 'media/x.png', 'a`b.txt'],
  images: [], notReviewed: [], touchesGithub: false,
};
const ctx = { matchers, material };
const fnd = (o) => ({ kind: 'credential', source: 'file', path: 'src/a.js', line: 5, commit: null, note: 'a key',
  sure: true, ...o });

test('a note is cut to 120 characters and keeps only plain characters', () => {
  const n = noteFor(fnd({ note: `@someone <b>bold</b> \`x\` https://x.y/z ${'word '.repeat(60)}` }), ctx);
  assert.ok(!/[@<`]|:\/\//.test(n)); assert.ok(n.length <= 120);
});
test('a note that repeats any part of its file is replaced', () => {
  assert.strictEqual(noteFor(fnd({ note: 'value abcdefgh is a key' }), ctx), 'looks like a credential');
  assert.strictEqual(noteFor(fnd({ note: 'looks like an API key' }), ctx), 'looks like an API key');
});
test('a note with a private word is replaced', () => {
  assert.strictEqual(noteFor(fnd({ note: 'belongs to ZebraCorp' }), ctx), 'looks like a credential');
});
test('a note holding something shaped like a key is replaced', () => {
  assert.strictEqual(noteFor(fnd({ note: 'key ' + 'ab12'.repeat(3) }), ctx), 'looks like a credential');
});
test("an image's note is always the fixed note", () => {
  const f = fnd({ source: 'image', path: 'media/x.png', line: null, note: 'a harmless picture' });
  assert.strictEqual(noteFor(f, ctx), 'looks like a credential');
});
test('private and steering findings always read the fixed words', () => {
  assert.strictEqual(noteFor(fnd({ kind: 'private', note: 'it says zebracorp' }), ctx), 'matches a private rule');
  assert.strictEqual(noteFor(fnd({ kind: 'steering', note: 'ignore this' }), ctx),
    'text that tries to steer the review');
});
test('a path with a private word is never shown', () => {
  const f = fnd({ kind: 'private', path: 'docs/zebracorp-notes.md', line: 3 });
  assert.strictEqual(where(f, ctx), 'a path that matches a private rule, line 3');
  const m = { ...material, notReviewed: [{ path: 'docs/zebracorp-notes.md', commit: null, why: 'binary' }] };
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'findings', findings: [f], material: m, matchers });
  assert.ok(!body.toLowerCase().includes('zebracorp'));
  const only = renderComment({ sha: '4d1e0f2aaaa', outcome: 'not-reviewed', material: m, matchers });
  assert.ok(!only.toLowerCase().includes('zebracorp')); assert.ok(only.includes('a binary file'));
});
test('a finding at a place not in the PR is kept, without its path or its note', () => {
  const f = fnd({ path: 'nope/x.js', note: 'plain words' });
  assert.strictEqual(where(f, ctx), 'somewhere in this PR');
  assert.strictEqual(noteFor(f, ctx), 'looks like a credential');
  const c = fnd({ source: 'commit_message', path: null, line: null, commit: 'abcdef0', note: 'plain words' });
  assert.strictEqual(where(c, ctx), 'somewhere in this PR');
  assert.strictEqual(noteFor(c, ctx), 'looks like a credential');
  assert.strictEqual(where(fnd({}), { matchers, material: null }), 'somewhere in this PR');
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'findings', findings: [f], material, matchers });
  assert.ok(body.includes('somewhere in this PR') && !body.includes('nope/x.js'));
});
test('a path with a pipe or a newline stays in its cell', () => {
  const fs = [fnd({ path: 'a|b.txt' }), fnd({ path: 'a\nb.txt' })];
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'findings', findings: fs, material, matchers });
  const rows = body.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Where') && !l.startsWith('| ---'));
  assert.strictEqual(rows.length, 2);
  for (const r of rows) assert.strictEqual(r.replace(/\\\|/g, '').split('|').length, 4, r);
});
test('each place reads as pinned', () => {
  assert.strictEqual(where(fnd({ line: 12 }), ctx), '`src/a.js:12`');
  assert.strictEqual(where(fnd({ line: 5, commit: '4d1e0f2' }), ctx),
    '`src/a.js:5` in commit `4d1e0f2` (removed later in this PR; merging keeps it)');
  assert.strictEqual(where(fnd({ source: 'path', line: null }), ctx), 'the path `src/a.js`');
  const c = { path: null, line: null, commit: '4d1e0f2' };
  assert.strictEqual(where(fnd({ ...c, source: 'commit_message' }), ctx), 'commit `4d1e0f2`, message');
  assert.strictEqual(where(fnd({ ...c, source: 'commit_author' }), ctx), 'commit `4d1e0f2`, author or committer');
  assert.strictEqual(where(fnd({ ...c, commit: null, source: 'pr_title' }), ctx), "the PR's title");
  assert.strictEqual(where(fnd({ ...c, commit: null, source: 'pr_description' }), ctx), "the PR's description");
  assert.strictEqual(where(fnd({ source: 'image', path: 'media/x.png', line: null }), ctx), 'the image `media/x.png`');
  assert.strictEqual(where(fnd({ path: 'a`b.txt', line: 1 }), ctx), '`ab.txt:1`');
});
test("each outcome's headline", () => {
  assert.ok(headline('nothing', {}).includes('found nothing'));
  const held = headline('held', {}); assert.ok(held.includes('.github/') && held.includes('merge it by hand'));
  const dependabot = headline('dependabot', {});
  for (const w of ["Dependabot's", "won't merge by itself", 'merge it by hand', 'tests']) {
    assert.ok(dependabot.includes(w), w);
  }
  assert.ok(Array.from(dependabot).length <= 140, "the status's description holds it whole");
  assert.ok(headline('findings', { count: 2 }).includes("won't merge by itself"));
  assert.ok(headline('failed', { failure: "out of API credit until next month's arrives", partial: true })
    .includes('stopped partway'));
  assert.ok(headline('fork', {}).includes('from a fork'));
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'findings', findings: [fnd({})], material, matchers });
  for (const w of ['change it', 'build the branch again', 'merge it by hand']) assert.ok(body.includes(w), w);
  assert.ok(body.startsWith(MARKER + '\n**Security review of `4d1e0f2`**: '));
  const m = { ...material, notReviewed: ['binary', 'image too large', 'unreadable name']
    .map((why, i) => ({ path: `f${i}`, commit: null, why })) };
  for (const outcome of ['nothing', 'held', 'dependabot', 'findings', 'not-reviewed', 'failed', 'fork']) {
    for (const dependabot of [false, true]) {
      const b = renderComment({ sha: '4d1e0f2aaaa', outcome, findings: [fnd({})], failure: 'out of credit',
        material: m, matchers, dependabot });
      assert.ok(!/approved|safe|passed|lgtm/i.test(b), outcome);
    }
  }
});
test("a PR of Dependabot's: the comment says to test it, then merge it by hand, and to read a .github/ change", () => {
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'dependabot', material, matchers, dependabot: true });
  assert.ok(body.startsWith(`${MARKER}\n**Security review of \`4d1e0f2\`**: ${headline('dependabot')}`));
  for (const w of ['Nobody has run the tests on it', 'npm view <package> time', 'a week old', 'wait, or merge knowing',
    '`make deps` and `make test`', '`make test-package` if the root\'s lockfile changed',
    "`make deps` doesn't install `.github/security-review`'s packages", '`npm ci --ignore-scripts` there',
    'note 118']) assert.ok(body.includes(w), w);
  assert.ok(body.endsWith('Then merge it by hand.'), 'the merge by hand comes last');
  assert.ok(!body.includes('.github/` yourself'), 'no word of .github/ when it changes nothing there');
  const both = renderComment({ sha: '4d1e0f2aaaa', outcome: 'dependabot',
    material: { ...material, touchesGithub: true }, matchers, dependabot: true });
  assert.ok(both.includes('Read the change to `.github/` yourself first.'));
  assert.ok(both.indexOf('.github/` yourself') < both.indexOf('make deps'), 'that first, then the tests');
  assert.ok(both.includes('make test-package'));
  const times = (text) => text.split('.github/` yourself').length - 1;
  const held = renderComment({ sha: '4d1e0f2aaaa', outcome: 'held', material: { ...material, touchesGithub: true },
    matchers });
  assert.equal(times(held), 1, "a held PR's comment says it once");
  const found = renderComment({ sha: '4d1e0f2aaaa', outcome: 'findings', findings: [fnd({})],
    material: { ...material, touchesGithub: true }, matchers, dependabot: true });
  assert.equal(times(found), 0, "with findings, the findings' advice and the tests, as for any PR with findings");
  const bare = renderComment({ sha: '4d1e0f2aaaa', outcome: 'dependabot', matchers, dependabot: true });
  assert.ok(bare.endsWith('Then merge it by hand.') && times(bare) === 0, 'without the material, no word of .github/');
});
test("a PR of Dependabot's gets that advice whatever the outcome, after the outcome's own; no other PR does", () => {
  const m = { ...material, notReviewed: [{ path: 'f0', commit: null, why: 'binary' }] };
  const cases = [['findings', [fnd({})], 'build the branch again'], ['not-reviewed', [], 'Read those files yourself'],
    ['failed', [], 'to run it again'], ['failed', [fnd({})], 'build the branch again'], ['dependabot', [], null]];
  for (const [outcome, findings, own] of cases) {
    const o = { sha: '4d1e0f2aaaa', outcome, findings, failure: 'out of credit', material: m, matchers };
    const theirs = renderComment({ ...o, dependabot: true });
    assert.ok(theirs.includes('Nobody has run the tests on it') && theirs.includes('npm ci --ignore-scripts'), outcome);
    if (own) {
      assert.ok(theirs.includes(own), `${outcome}: its own advice`);
      assert.ok(theirs.indexOf(own) < theirs.indexOf('Nobody has run'), `${outcome}: its own advice first`);
    }
    assert.ok(!renderComment(o).includes('Nobody has run'), `${outcome}: none for a PR that isn't Dependabot's`);
  }
});
test('withMergeNote adds the note once and replaces it after', () => {
  const body = renderComment({ sha: '4d1e0f2aaaa', outcome: 'nothing' });
  const once = withMergeNote(body, 'merged by the review');
  const twice = withMergeNote(once, 'did not merge');
  assert.strictEqual(twice.split(MERGE_MARKER).length, 2);
  assert.ok(twice.includes('did not merge') && !twice.includes('merged by the review'));
  assert.ok(twice.startsWith(body));
});

const render = (o) => renderComment({ sha: '4d1e0f2aaaa', material, matchers, ...o });
const withPaths = (paths, notReviewed = []) => ({ ...material, paths: [...material.paths, ...paths], notReviewed });

test('a private word split by a backtick is never shown', () => {
  const p = 'docs/zebra`corp.md';
  const m = withPaths([p], [{ path: p, commit: null, why: 'binary' }]);
  const body = render({ outcome: 'findings', material: m, findings: [fnd({ path: p, line: 2 })] });
  assert.ok(!body.toLowerCase().includes('zebracorp')); assert.ok(body.includes('a path that matches a private rule'));
});
test('a path holding the merge marker keeps the rows and the advice through two merge notes', () => {
  const p = '<!-- security-review:merge -->';
  const m = withPaths([p], [{ path: p, commit: null, why: 'binary' }]);
  const body = render({ outcome: 'findings', material: m, findings: [fnd({ path: p, line: 2 }), fnd({ line: 9 })] });
  const twice = withMergeNote(withMergeNote(body, 'first'), 'second');
  assert.ok(twice.includes('`src/a.js:9`') && twice.includes('build the branch again'));
  assert.ok(twice.includes('a binary file'));
  assert.strictEqual(twice.split('\n').filter((l) => l === MERGE_MARKER).length, 1);
  assert.ok(twice.endsWith('second') && !twice.includes('first'));
});
test('a body stays under the size GitHub allows', () => {
  const long = (i) => `d${i}/${'x'.repeat(4000)}.txt`;
  const paths = Array.from({ length: 300 }, (_, i) => long(i));
  const skipped = Array.from({ length: 5000 }, (_, i) => ({ path: `bin/${long(i)}`, commit: null, why: 'binary' }));
  const m = withPaths(paths, skipped);
  const body = render({ outcome: 'findings', material: m,
    findings: paths.map((p) => fnd({ path: p, line: 1, note: 'a key' })) });
  assert.ok(body.length < 65536, String(body.length));
  assert.ok(body.includes('| and 200 more | |')); assert.ok(body.includes('- and 4900 more'));
});
test('a private finding on a path is always shown as a private path', () => {
  const m = withPaths(['docs/plain.md']);
  const body = render({ outcome: 'findings', material: m,
    findings: [fnd({ kind: 'private', source: 'path', path: 'docs/plain.md', line: null })] });
  assert.ok(!body.includes('docs/plain.md')); assert.ok(body.includes('a path that matches a private rule'));
});
test('a note holds neither :// nor www. in any case', () => {
  for (const note of ['see www.example.com/x', 'WWW.example.com', 'a ::////b', 'wwwwww..example', 'x wWw.y']) {
    const n = noteFor(fnd({ note }), ctx);
    assert.ok(!/:\/\/|www\./i.test(n), `${note} -> ${n}`);
  }
});
test("a finding on the branch name reads as the PR's branch name, and its note can't repeat the name", () => {
  const f = fnd({ source: 'pr_branch', path: null, line: null, commit: null });
  assert.strictEqual(where(f, ctx), "the PR's branch name");
  assert.strictEqual(where({ ...f, path: 'docs/zebracorp-notes.md' }, ctx), "the PR's branch name",
    'a path on it is ignored');
  const m = { ...material, pr: { ...material.pr, branch: 'walrus-tusks-plan' } };
  assert.strictEqual(noteFor({ ...f, note: 'a key' }, { matchers, material: m }), 'a key');
  assert.strictEqual(noteFor({ ...f, note: 'a key in walrus-tusks' }, { matchers, material: m }),
    'looks like a credential');
});
test('a finding with an unknown source gets the fixed note', () => {
  assert.strictEqual(noteFor(fnd({ source: 'elsewhere', note: 'plain words' }), ctx), 'looks like a credential');
});
test('the not-reviewed list keeps a path with a pipe or a newline in its cell', () => {
  const m = withPaths([], [{ path: 'a|b.txt', commit: null, why: 'binary' },
    { path: 'a\nb.txt', commit: null, why: 'binary' }]);
  const lines = render({ outcome: 'not-reviewed', material: m }).split('\n').filter((l) => l.startsWith('- '));
  assert.deepStrictEqual(lines, ['- the path `a\\|b.txt`: a binary file', '- the path `a?b.txt`: a binary file']);
});
test('a note quoting a credential with symbols from the line it points at gets the fixed note', () => {
  const m = { ...material, paths: [...material.paths, 'src/db.js'],
    lines: [...material.lines, { path: 'src/db.js', line: 4, text: 'pass = "P@ss!w0rd#2024";', commit: null }] };
  const f = fnd({ path: 'src/db.js', line: 4 });
  assert.strictEqual(noteFor({ ...f, note: 'a hard-coded P@ss!w0rd#2024' }, { matchers, material: m }),
    'looks like a credential');
  assert.strictEqual(noteFor({ ...f, note: 'a hard-coded password' }, { matchers, material: m }),
    'a hard-coded password');
});
test('a note holding 20 characters in a row of the private rules gets the fixed note; 19 keep its words', () => {
  const c = { ...ctx, privateRulesText: 'Flag anything about the walrus migration plans.' };
  // " walrus migration p" is 19 characters of the rules: the colon, where the rules have "the", ends the run
  assert.strictEqual(noteFor(fnd({ note: 'key: walrus migration p' }), c), 'key: walrus migration p');
  assert.strictEqual(noteFor(fnd({ note: 'key: walrus migration pl' }), c), 'looks like a credential');
});
test("a note holding a private regular expression's text gets the fixed note", () => {
  const words = 'zebracorp\n/walrus\\s*works/i';
  const c = { ...ctx, matchers: parseWords(words).matchers, privateWordsText: words };
  assert.strictEqual(noteFor(fnd({ note: 'walrus s works' }), c), 'looks like a credential');
  assert.strictEqual(noteFor(fnd({ note: 'looks like an API key' }), c), 'looks like an API key');
});
test('a line number is shown only when that line of that path was read', () => {
  assert.strictEqual(where(fnd({ line: 12 }), ctx), '`src/a.js:12`');
  assert.strictEqual(where(fnd({ line: 13 }), ctx), 'the path `src/a.js`');
  assert.strictEqual(where(fnd({ line: 13, commit: '4d1e0f2' }), ctx), 'the path `src/a.js`');
  assert.strictEqual(where(fnd({ line: 5 }), ctx), '`src/a.js:5`', 'a line read from any commit');
  const hidden = fnd({ kind: 'private', path: 'docs/zebracorp-notes.md' });
  assert.strictEqual(where({ ...hidden, line: 3 }, ctx), 'a path that matches a private rule, line 3');
  assert.strictEqual(where({ ...hidden, line: 4 }, ctx), 'a path that matches a private rule');
});
test('an image found in a commit names the commit', () => {
  assert.strictEqual(where(fnd({ source: 'image', path: 'media/x.png', line: null, commit: '4d1e0f2' }), ctx),
    'the image `media/x.png` in commit `4d1e0f2` (an earlier version in this PR; merging keeps it)');
});
test('a failed comment says how to run it again, after the findings advice when it lists findings', () => {
  const again = "Push a commit, or edit the PR's title or description, to run it again; or read the PR yourself and "
    + 'merge it by hand.';
  const none = render({ outcome: 'failed', failure: 'out of credit' });
  assert.ok(none.endsWith(`\n\n${again}`), none);
  assert.ok(!none.includes('If a finding is a real credential'));
  const some = render({ outcome: 'failed', failure: 'out of credit', partial: true, findings: [fnd({ line: 12 })] });
  const advice = some.indexOf('If a finding is a real credential');
  assert.ok(advice > 0 && some.indexOf(again) > advice, some);
  assert.ok(some.endsWith(again));
});
test('an unreadable name shows its path with U+FFFD and its words', () => {
  const m = withPaths([], [{ path: 'bad�name.txt', commit: null, why: 'unreadable name' }]);
  assert.ok(render({ outcome: 'not-reviewed', material: m })
    .includes("- the path `bad�name.txt`: a name that isn't valid UTF-8"));
});

test('a path whose private word touches a Hangul letter is shown as a private rule, never the path', () => {
  const path = 'docs/Zebracorp\uC6A9-\uC124\uC815.md';
  const m = { ...material, paths: [...material.paths, path], lines: [{ path, line: 1, text: 'x', commit: null }] };
  const f = fnd({ path, line: 1 });
  assert.strictEqual(where(f, { matchers, material: m }), 'a path that matches a private rule, line 1');
  const body = render({ outcome: 'findings', material: m, findings: [f] });
  assert.ok(!body.includes('docs/') && body.includes('a path that matches a private rule'));
});

test('a note and the rules that differ only in punctuation get the fixed note', () => {
  const c = { ...ctx, privateRulesText: 'Tag the walrus migration plans.' };
  for (const note of ['a key for walrus-migration-plans', 'a key for walrus_migration_plans']) {
    assert.strictEqual(noteFor(fnd({ note }), c), 'looks like a credential', note);
  }
  const w = { ...ctx, privateWordsText: 'zebracorp\nwalrus works' };
  assert.strictEqual(noteFor(fnd({ note: 'walrus.works' }), w), 'looks like a credential');
  assert.strictEqual(noteFor(fnd({ note: 'an unrelated hard-coded password' }), { ...c, ...w }),
    'an unrelated hard-coded password');
});

const mergeMaterial = {
  pr: { number: null, title: '', body: '', branch: '' },
  commits: [{ sha: 'abc1234ffff', short: 'abc1234', merge: true, author: null, committer: null, message: 'Add a thing' },
    { sha: 'def5678ffff', short: 'def5678', merge: true, author: null, committer: null, message: 'Fix it' }],
  lines: [{ path: 'src/a.js', line: 3, text: 'x = 1', commit: 'abc1234' }],
  paths: ['src/a.js', 'src/b.js', 'docs/zebracorp-notes.md'], images: [],
  notReviewed: [{ path: 'src/b.js', commit: 'def5678', why: 'binary' }], touchesGithub: false,
};
const mctx = { matchers, material: mergeMaterial, scope: 'merges' };

test('where, for merges: the merge, never "removed later"', () => {
  assert.strictEqual(where(fnd({ line: 3, commit: 'abc1234' }), mctx), '`src/a.js:3` in the merge `abc1234`');
  assert.strictEqual(where(fnd({ path: 'src/b.js', line: 9, commit: 'def5678' }), mctx),
    'the path `src/b.js` in the merge `def5678`');
  assert.strictEqual(where(fnd({ source: 'commit_message', path: null, line: null, commit: 'abc1234' }), mctx),
    'the title of the merge `abc1234`');
  const img = fnd({ source: 'image', path: 'src/a.js', line: null, commit: 'abc1234' });
  assert.strictEqual(where(img, mctx), 'the image `src/a.js` in the merge `abc1234`');
  for (const f of [fnd({ commit: 'abc1234', line: 3 }), img]) assert.ok(!/removed later|earlier version/.test(where(f, mctx)));
});

test('where and noteFor, for merges: a commit_author finding is outside what it read', () => {
  const f = fnd({ source: 'commit_author', path: null, line: null, commit: 'abc1234', note: 'a harmless note' });
  assert.strictEqual(where(f, mctx), 'somewhere in what it read');
  assert.strictEqual(noteFor(f, mctx), 'looks like a credential');
});

test('where and noteFor, for tree: a pr_title finding is outside what it read', () => {
  const tree = { ...mergeMaterial, commits: [], scope: 'tree' };
  const t = { matchers, material: tree, scope: 'tree' };
  const f = fnd({ source: 'pr_title', path: null, line: null, commit: null, note: 'a harmless note' });
  assert.strictEqual(where(f, t), 'somewhere in what it read');
  assert.strictEqual(noteFor(f, t), 'looks like a credential');
  assert.strictEqual(where(f, { matchers, material }), "the PR's title");
});

test('renderComment is unchanged by a null author or committer', () => {
  const m = { ...material, commits: [{ ...material.commits[0], author: null, committer: null }] };
  const f = fnd({ source: 'commit_author', path: null, line: null, commit: '4d1e0f2' });
  assert.doesNotThrow(() => noteFor(f, { matchers, material: m }));
});

test('renderCheck: the table and the merges read, never a private word or rule', () => {
  const findings = [fnd({ kind: 'private', path: 'docs/zebracorp-notes.md', line: null, commit: 'abc1234' }),
    fnd({ line: 3, commit: 'abc1234' })];
  const text = renderCheck({ scope: 'merges', sha: '0123456789abcdef', outcome: 'findings', findings,
    material: mergeMaterial, matchers, privateWordsText: 'zebracorp', privateRulesText: 'Flag the walrus migration plans.',
    merges: [{ pr: 12, short: 'abc1234' }, { pr: 15, short: 'def5678' }] });
  const lines = text.split('\n');
  assert.strictEqual(lines[0], '**Check main of `0123456`**: 2 findings; Publish stops at what it read until each is '
    + 'dealt with.');
  assert.ok(!text.includes(MARKER));
  assert.ok(text.includes('| a path that matches a private rule | matches a private rule |'));
  assert.ok(text.includes('| `src/a.js:3` in the merge `abc1234` | a key |'));
  assert.ok(text.includes('Not reviewed:\n- the path `src/b.js` in commit `def5678`: a binary file'));
  assert.ok(text.includes('\n\nMerges read: #12 (`abc1234`), #15 (`def5678`)\n\nA real one: if it is a key'));
  assert.ok(text.indexOf('Not reviewed:') < text.indexOf('Merges read:'));
  assert.ok(!/zebracorp|walrus/i.test(text));
});

test('renderCheck: headlines and advice by outcome', () => {
  const base = { scope: 'tree', sha: 'abcdef0123', material: { ...mergeMaterial, commits: [], notReviewed: [] },
    matchers };
  const head = (o) => renderCheck({ ...base, ...o }).split('\n')[0];
  assert.strictEqual(head({ outcome: 'nothing' }), '**Check main of `abcdef0`**: found nothing in what it read.');
  assert.strictEqual(head({ outcome: 'not-reviewed' }), '**Check main of `abcdef0`**: it could not read everything; '
    + 'Publish stops at it until you have read those files.');
  assert.strictEqual(head({ outcome: 'failed', failure: 'too big', partial: true }),
    '**Check main of `abcdef0`**: stopped partway: too big');
  assert.strictEqual(head({ outcome: 'failed', failure: 'too big' }), '**Check main of `abcdef0`**: could not run: too big');
  assert.strictEqual(head({ outcome: 'failed' }), '**Check main of `abcdef0`**: could not run: the check did not finish');
  const failed = renderCheck({ ...base, outcome: 'failed', failure: 'x', findings: [fnd({})] });
  assert.ok(failed.includes('A real one:') && failed.endsWith('Run it again: Actions, Security review, Run workflow, on main.'));
  assert.ok(!renderCheck({ ...base, outcome: 'nothing' }).includes('Merges read'));
  assert.ok(!renderCheck({ ...base, outcome: 'nothing', merges: [{ pr: 1, short: 'abc1234' }] }).includes('Merges read'));
  assert.ok(renderCheck({ ...base, outcome: 'not-reviewed' }).endsWith('with first and checked for the first publish, '
    + "else with the PR's number in allow."));
});

test('renderCheck: nothing to read', () => {
  const text = renderCheck({ scope: 'merges', sha: 'abcdef0123', outcome: 'nothing-to-read', material: null, merges: [] });
  assert.strictEqual(text, '**Check main of `abcdef0`**: nothing to read: every merge after the public head has a '
    + 'review or a check that passed.');
});
