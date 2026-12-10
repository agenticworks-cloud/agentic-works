'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { MAX_MATCHES, ripgrepPath, searchFiles } = require('../src/fileSearch');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-file-search-'));
const checkout = path.join(tmp, 'checked out');

function hit(relative, text, submatches, lineNumber = 1) {
  return JSON.stringify({ type: 'match', data: {
    path: { text: path.resolve(checkout, relative) }, lines: { text }, submatches, line_number: lineNumber,
  } }) + '\n';
}

function fakeRipgrep({ output, code = 0, stderr = '' }, inspect = () => {}) {
  return (cmd, args, options) => {
    inspect(cmd, args, options);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    const close = (exit) => {
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => child.emit('close', exit));
    };
    child.kill = () => close(null);
    if (output !== undefined) setImmediate(() => {
      child.stdout.write(output);
      if (!child.stderr.writableEnded) {
        child.stderr.write(stderr);
        close(code);
      }
    });
    return child;
  };
}

function write(relative, contents) {
  const file = path.join(checkout, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

(async () => {
  try {
    const bundled = path.join(tmp, 'node_modules.asar.unpacked', '@vscode', 'ripgrep-universal', 'bin',
      `${process.platform}-${process.arch}`, process.platform === 'win32' ? 'rg.exe' : 'rg');
    fs.mkdirSync(path.dirname(bundled), { recursive: true });
    fs.writeFileSync(bundled, '', { mode: 0o755 });
    assert.equal(ripgrepPath(tmp), bundled);

    const common = { query: '--needle', roots: [path.join(checkout, 'src'), checkout] };
    const text = '🚀 needle, needle\r\n';
    const first = { start: 5, end: 11 }, second = { start: 13, end: 19 };
    const output = hit('src/file.md', text, [first, second], 3) + hit('test/example.md', text, [first]) +
      hit('src/file.txt', text, [first]) + hit('.git/config.md', text, [first]) + hit('../outside.md', text, [first]);
    const result = await searchFiles({ ...common, include: '*.{md,json}, !test/**' }, {
      appRoot: tmp,
      spawnProcess: fakeRipgrep({ output }, (cmd, args, options) => {
        assert.equal(cmd, bundled);
        assert.deepEqual(args.slice(-4), ['--regexp', '--needle', '--', checkout]);
        for (const arg of ['--no-config', '--no-require-git', '--ignore-case', '--fixed-strings']) {
          assert.ok(args.includes(arg));
        }
        assert.ok(!options.shell);
      }),
    });
    assert.deepEqual(result, { count: 2, limited: false, files: [{
      path: path.join(checkout, 'src', 'file.md'), root: checkout,
      matches: [{ line: 2, text: text.trimEnd(), column: 3, count: 2, ranges: [{ start: 3, end: 9 }, { start: 11, end: 17 }] }],
    }] });

    const filtered = await searchFiles({ query: '#needle', wholeWord: true,
      roots: [checkout, path.join(checkout, 'project')], include: './src/**', exclude: 'test/**' }, {
      spawnProcess: fakeRipgrep({ output: ['src/a.md', 'project/src/a.md', 'src/other/test/a.md', 'other/src/a.md']
        .map((file) => hit(file, text, [first])).join('') }, (_cmd, args) => {
        assert.deepEqual(args.slice(-4), ['--regexp', '#needle\\b', '--', checkout]);
      }),
    });
    assert.deepEqual(filtered.files.map((f) => f.path), [path.join(checkout, 'src', 'a.md'), path.join(checkout, 'project', 'src', 'a.md')]);

    // Hidden files and folders are searched in git checkouts only: rg runs without --hidden, from the drive's root, with
    // an ignore file allowing `<checkout>/**/.*`, for each walked folder in a checkout and each checkout found up to four
    // folders below one in none, not inside a hidden folder or node_modules, nor through a symlink
    const sorted = (list) => [...list].sort();
    const mkdirs = (...dirs) => { for (const dir of dirs) fs.mkdirSync(dir, { recursive: true }); };
    const allow = (dir) => `!${dir.split(path.sep).join('/')}/**/.*`;
    let seen;
    const capture = (_cmd, args, options) => {
      const at = args.indexOf('--ignore-file');
      seen = { args, cwd: options.cwd, searched: args.slice(args.indexOf('--') + 1),
        rules: at < 0 ? null : fs.readFileSync(args[at + 1], 'utf8').split('\n').filter(Boolean) };
    };
    const ws = path.join(tmp, 'ws');
    const inWs = (...p) => path.join(ws, ...p);
    mkdirs(inWs('repo1', '.git'), inWs('repo1', 'src'), inWs('group', 'repo2'), inWs('a', 'b', 'c', 'repo3', '.git'),
      inWs('a', 'b', 'c', 'd', 'repo4', '.git'), inWs('node_modules', 'pkg', '.git'), inWs('.hidden', 'repo5', '.git'),
      inWs('odd [1] {x}*', '.git'), inWs('plain'));
    fs.writeFileSync(inWs('group', 'repo2', '.git'), 'gitdir: elsewhere\n');   // a worktree's .git is a file
    fs.symlinkSync(inWs('repo1'), inWs('link'));
    await searchFiles({ query: 'needle', roots: [ws] }, { spawnProcess: fakeRipgrep({ output: '' }, capture) });
    assert.ok(!seen.args.includes('--hidden'));
    assert.equal(seen.cwd, path.parse(ws).root);
    assert.deepEqual(seen.searched, [ws]);
    assert.deepEqual(seen.rules, sorted([allow(inWs('repo1')), allow(inWs('group', 'repo2')), allow(inWs('a', 'b', 'c', 'repo3')),
      `!${ws}/odd \\[1\\] \\{x\\}\\*/**/.*`]), 'glob characters in a name are escaped');
    await searchFiles({ query: 'needle', roots: [inWs('repo1', 'src')] }, { spawnProcess: fakeRipgrep({ output: '' }, capture) });
    assert.deepEqual(seen.rules, [allow(inWs('repo1', 'src'))], 'a folder in a checkout has its hidden files searched');
    await searchFiles({ query: 'needle', roots: [inWs('plain')] }, { spawnProcess: fakeRipgrep({ output: '' }, capture) });
    assert.equal(seen.rules, null, 'with no checkout, no hidden file is searched');
    // a scope past a hidden folder is walked on its own, as rg skips hidden folders; a line two walks reach shows once
    const twice = hit(inWs('repo1', '.github', 'ci.yml'), text, [first]);
    const once = await searchFiles({ query: 'needle', roots: [inWs('repo1'), inWs('repo1', '.github'), inWs('repo1', 'src')] },
      { spawnProcess: fakeRipgrep({ output: twice + twice }, capture) });
    assert.deepEqual(seen.searched, [inWs('repo1'), inWs('repo1', '.github')]);
    assert.equal(once.count, 1);

    // The home folder: what is hidden at its top (keys, tokens, caches) is neither searched nor shown, unless a scope is
    // inside it; a .git in it (a home kept in git, for dotfiles) or above it makes no checkout, and the home folder's
    // hidden entries are left out again after the checkouts' rules
    const home = path.join(tmp, 'home');
    const at = (...p) => path.join(home, ...p);
    mkdirs(at('.git'), at('.jira'), at('.config', 'tool'), at('code', 'app', '.git'), at('Documents'));
    for (const file of ['.netrc', 'notes.md']) fs.writeFileSync(at(file), 'needle');
    const homeHits = [at('.jira', 'credentials.json'), at('.netrc'), at('Documents', 'a.md'), at('notes.md'), at('.config', 'tool', 'b.md')]
      .map((file) => hit(file, text, [first])).join('');
    const atHome = await searchFiles({ query: 'needle', roots: [home, at('code'), at('.config', 'tool')], home },
      { spawnProcess: fakeRipgrep({ output: homeHits }, capture) });
    assert.deepEqual(seen.searched, [home, at('.config', 'tool')]);
    assert.deepEqual(seen.rules, [allow(at('code', 'app')), `${home.split(path.sep).join('/')}/.*`]);
    assert.deepEqual(sorted(atHome.files.map((f) => f.path)), sorted([at('.config', 'tool', 'b.md'), at('Documents', 'a.md'), at('notes.md')]));
    assert.ok(atHome.files.every((f) => f.root === home), 'each file is reported under the scope the user chose');
    const above = await searchFiles({ query: 'needle', roots: [tmp], home }, { spawnProcess: fakeRipgrep({ output: homeHits }, capture) });
    assert.deepEqual(seen.searched, [tmp], 'a folder above the home folder is walked whole');
    assert.ok(seen.rules.includes(allow(at('code', 'app'))) && !seen.rules.includes(allow(home)), 'the home folder is no checkout');
    assert.deepEqual(sorted(above.files.map((f) => f.path)), sorted([at('Documents', 'a.md'), at('notes.md')]), 'but what is hidden in the home folder is not shown');

    // VS Code's files.exclude and search.exclude, as the host hands them over: `**/name` anywhere, and rg skips it;
    // the rest at each scope's root, as VS Code anchors them
    let globs;
    const settingsHits = ['node_modules/x.md', 'src/node_modules/y.md', 'build/x.md', 'src/build/x.md', 'a.code-search', 'src/a.md']
      .map((file) => hit(file, text, [first])).join('');
    const excluded = await searchFiles({ query: 'needle', roots: [checkout], settingsExclude: ['**/node_modules', 'build', '**/*.code-search'] }, {
      spawnProcess: fakeRipgrep({ output: settingsHits }, (_cmd, args) => { globs = args.filter((_arg, i) => args[i - 1] === '--glob'); }),
    });
    assert.deepEqual(globs, ['!node_modules', '!*.code-search', '!.git']);
    assert.deepEqual(sorted(excluded.files.map((f) => path.relative(checkout, f.path).split(path.sep).join('/'))), ['src/a.md', 'src/build/x.md']);

    const prefix = 'é'.repeat(600);
    const source = `${prefix}${'x'.repeat(MAX_MATCHES + 4)}\n`;
    const submatches = Array.from({ length: MAX_MATCHES + 4 }, (_, i) => ({ start: 1200 + i, end: 1201 + i }));
    const capped = await searchFiles(common, { spawnProcess: fakeRipgrep({ output: hit('long', source, submatches) }) });
    assert.equal(capped.count, MAX_MATCHES);
    assert.equal(capped.limited, true);
    const preview = capped.files[0].matches[0];
    assert.equal(preview.column, 600);
    assert.equal(preview.count, MAX_MATCHES);
    assert.ok(preview.text.startsWith('…') && preview.text.endsWith('…'));
    assert.ok(preview.text.length <= 502);
    assert.equal(preview.text.slice(preview.ranges[0].start, preview.ranges[0].end), 'x');

    const controller = new AbortController();
    const pending = searchFiles(common, { signal: controller.signal, spawnProcess: fakeRipgrep({}) });
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    await assert.rejects(searchFiles({ ...common, regex: true }, {
      spawnProcess: fakeRipgrep({ output: '', code: 2, stderr: 'regex parse error: unclosed group' }),
    }), /unclosed group/);

    // If rg isn't on PATH, point REPOS_TEST_APP_ROOT at a VS Code install to exercise its bundled binary.
    const appRoot = process.env.REPOS_TEST_APP_ROOT;
    if (spawnSync(ripgrepPath(appRoot), ['--version']).status === 0) {
      write('.gitignore', 'ignored.md\n!keep.txt\nblocked/\n');
      write('.git/config.md', 'Needle');
      write('.github/issue.md', 'needle');
      write('blocked/file.md', 'Needle');
      write('ignored.md', 'Needle');
      write('keep.txt', 'needle');
      write('src/dir/test.md', 'matching needle\r\n');
      write('src/readme.md', 'Needle needle_2\r\nneedle\r\n');
      write('test/skip.md', 'needle');
      write('subproject/test/skip.md', 'needle');
      const live = await searchFiles({ ...common, query: 'needle$', regex: true, matchCase: true,
        include: '*.md, !test/**', exclude: 'src/dir/**' }, { appRoot });
      assert.equal(live.count, 2);
      assert.deepEqual(live.files.map((f) => path.relative(checkout, f.path).split(path.sep).join('/')).sort(),
        ['.github/issue.md', 'src/readme.md']);
      assert.equal(live.files.find((f) => f.path.endsWith('readme.md')).matches[0].line, 1);
      write('src/punctuation.md', '#needle2\na#needle\n');
      const word = await searchFiles({ ...common, query: '#needle', wholeWord: true }, { appRoot });
      assert.equal(word.count, 1);
      assert.equal(word.files[0].matches[0].line, 1);
      // a real home folder: what is hidden at its top is neither searched nor shown; VS Code's excludes apply
      const liveHome = path.join(tmp, 'live-home');
      for (const file of ['.secret/creds.md', '.hidden.md', 'visible/a.md', 'top.md', 'visible/node_modules/m.md']) {
        fs.mkdirSync(path.dirname(path.join(liveHome, file)), { recursive: true });
        fs.writeFileSync(path.join(liveHome, file), 'needle');
      }
      const homeLive = await searchFiles({ query: 'needle', roots: [liveHome], home: liveHome, settingsExclude: ['**/node_modules'] }, { appRoot });
      assert.deepEqual(homeLive.files.map((f) => path.relative(liveHome, f.path).split(path.sep).join('/')).sort(), ['top.md', 'visible/a.md']);
      // hidden files only inside checkouts, a checkout's .gitignore still winning (.worktrees/), glob characters in a
      // checkout's name; a scope picked past a hidden folder is searched
      const lw = path.join(tmp, 'live-ws');
      const put = (relative, contents = 'needle') => {
        fs.mkdirSync(path.dirname(path.join(lw, relative)), { recursive: true });
        fs.writeFileSync(path.join(lw, relative), contents);
      };
      for (const file of ['repo/.github/a.md', 'repo/src/.cfg/b.md', 'repo/.env.example', 'repo/.worktrees/w1/c.md', 'repo/visible.md',
        'odd [1] {x}*/.github/d.md', 'sandbox-home/.claude/creds.md', 'sandbox-home/notes.md', 'plain/.hidden.md']) put(file);
      put('repo/.gitignore', '.worktrees/\n');
      for (const repo of ['repo', 'odd [1] {x}*']) fs.mkdirSync(path.join(lw, repo, '.git'));
      const found = async (roots) => (await searchFiles({ query: 'needle', roots }, { appRoot })).files
        .map((f) => path.relative(lw, f.path).split(path.sep).join('/')).sort();
      assert.deepEqual(await found([lw]), ['odd [1] {x}*/.github/d.md', 'repo/.env.example', 'repo/.github/a.md', 'repo/src/.cfg/b.md',
        'repo/visible.md', 'sandbox-home/notes.md']);
      assert.deepEqual(await found([lw, path.join(lw, 'sandbox-home', '.claude'), path.join(lw, 'repo', '.worktrees', 'w1')]),
        ['odd [1] {x}*/.github/d.md', 'repo/.env.example', 'repo/.github/a.md', 'repo/.worktrees/w1/c.md', 'repo/src/.cfg/b.md',
          'repo/visible.md', 'sandbox-home/.claude/creds.md', 'sandbox-home/notes.md']);
    } else {
      console.log('file search: native ripgrep fixture skipped (rg unavailable)');
    }
    console.log('FILE SEARCH OK');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
