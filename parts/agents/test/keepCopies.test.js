'use strict';
// The copies of a repo's skills and commands on disk (note 253, src/keepCopies.js): made once, then kept right, also by
// two windows at once, and deleted once the repo is gone. On real files, in a temp folder.
// a run that stops before it prints 'KEEPCOPIES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-copies-home-'));
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { MAX_BYTES, skillCopy, agentCopy } = require('../src/repoCopies');
const { NOT_READ, folderFor, repoOf, takenText, readCopy, keepCopies, sweepCopies } = require('../src/keepCopies');
process.umask(0o022);      // so that a file's mode is seen to be ours

const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-copies-')));
const ROOT = path.join(T, 'c', 'skills');
const WHEN = new Date('2026-12-24T09:00:00Z'), LATER = new Date('2026-12-24T09:00:01Z'), MINUTE = 60000;
const REVIEW = 'skills/review/SKILL.md', RELEASE = 'skills/release/SKILL.md', TRIAGE = 'skills/triage/SKILL.md', SHIP = 'commands/ship.md';
const RELS = [SHIP, RELEASE, REVIEW, TRIAGE];      // by name, as they are told

function write(file, text, when = WHEN) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.utimesSync(file, when, when);
}
const textOf = (file) => fs.readFileSync(file, 'utf8');
const isThere = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false });
/** All that is in a folder, by its path from there; a folder ends in `/`. */
const listOf = (dir) => fs.readdirSync(dir, { withFileTypes: true, recursive: true })
  .map((e) => path.relative(dir, path.join(e.parentPath ?? e.path, e.name)) + (e.isDirectory() ? '/' : '')).sort();
const COPIED = ['commands/', SHIP, 'skills/', ...[RELEASE, REVIEW, TRIAGE].flatMap((rel) => [path.dirname(rel) + '/', rel])];

/** The disk with some calls of it changed: each stand-in gets the real call, then what the call was given. */
const disk = (changed) => ({ ...fs.promises, ...Object.fromEntries(Object.entries(changed).map(([name, f]) => [name, (...a) => f(fs.promises[name], ...a)])) });
/** One where a call, or each of some, fails for the paths that `is` picks; it gets them without a `/` at the end. */
const failing = (code, names, is = () => true) => disk(Object.fromEntries([names].flat().map((name) => [name,
  async (call, p, ...a) => { if (is(path.resolve(p))) throw Object.assign(new Error(code), { code }); return call(p, ...a); }])));
/** The disk, watched: which calls there were, and how many at most at one time. */
function watched() {
  const seen = { calls: [], most: 0, of: (...names) => seen.calls.filter(([name]) => names.includes(name)).map(([, p]) => p) };
  let now = 0;
  seen.io = Object.fromEntries(Object.entries(fs.promises).filter(([, f]) => typeof f === 'function').map(([name, f]) => [name, async (...a) => {
    seen.calls.push([name, a[0]]);
    seen.most = Math.max(seen.most, ++now);
    try { return await f(...a); } finally { now--; }
  }]));
  return seen;
}
const WRITES = ['writeFile', 'utimes', 'rename', 'unlink', 'rmdir', 'rm'];
const link = (to, at) => { fs.rmSync(at, { recursive: true, force: true }); fs.symlinkSync(to, at); };

let count = 0;
/** A clone of its own, `widgets`, with three skills and a command, and our folder for it. */
function widgets(name = `git${++count}/widgets`) {
  const repo = path.join(T, name), folder = folderFor(ROOT, repo);
  const fileOf = (rel) => path.join(repo, '.claude', rel);
  const wanted = [REVIEW, RELEASE, TRIAGE, SHIP].map((rel) => ({ rel, file: fileOf(rel), kind: rel === SHIP ? 'command' : 'skill' }));
  for (const { rel, file } of wanted) write(file, `---\ndescription: For ${rel}.\n---\nThe words of ${rel}.`);
  return {
    repo, folder, wanted, fileOf,
    copyOf: (rel) => path.join(folder, '.claude', rel),
    made: path.join(folder, '.made.json'),
    keep: (o, want = wanted) => keepCopies(folder, want, { repo, ...o }),
    /** Whether each copy but those of `none` is what its file makes now. */
    right(none = []) {
      for (const { rel, file, kind } of wanted) {
        if (none.includes(rel)) assert(!isThere(path.join(folder, '.claude', rel)), rel);
        else assert.strictEqual(textOf(path.join(folder, '.claude', rel)), skillCopy(textOf(file), { kind, repo, file }).text);
      }
    },
  };
}

(async () => {
  // ---- our folder for a repo, and back. None ends in a slash, also where the repo is a whole disk
  assert.strictEqual(folderFor('/c/skills', '/git/widgets', path.posix), '/c/skills/git/widgets');
  assert.strictEqual(folderFor('/c/skills', '/', path.posix), '/c/skills');
  assert.strictEqual(folderFor('C:\\c\\skills', 'D:\\git\\widgets', path.win32), 'C:\\c\\skills\\D\\git\\widgets');
  assert.strictEqual(folderFor('C:\\c\\skills', 'D:\\', path.win32), 'C:\\c\\skills\\D');
  // only a folder of that very name is another there
  assert.strictEqual(folderFor('/c/skills', '/git/x.claude/.claude-old', path.posix), '/c/skills/git/x.claude/.claude-old');
  // one in a folder with the name of ours for the copies isn't among those of the repo above it
  assert.strictEqual(folderFor('/c/skills', '/git/widgets/.claude/worktrees/x', path.posix), '/c/skills/git/widgets/.claude~/worktrees/x');
  assert.strictEqual(folderFor('C:\\c\\skills', 'D:\\git\\.Claude\\x', path.win32), 'C:\\c\\skills\\D\\git\\.Claude~\\x', 'nor on a disk that takes capitals for small letters');
  for (const [p, root, ...repos] of [[path.posix, '/c/skills', '/git/widgets', '/D:/x', '/d/git', '/', '/git/widgets/.claude/worktrees/x', '/home/kim/.claude', '/.claude', '/git/.claude~/.claude~~/x', '/git/x.claude'],
    [path.win32, 'C:\\c\\skills', 'D:\\git\\widgets', 'd:\\git', 'D:\\', '\\\\server\\share\\git\\widgets', 'D:\\git\\.Claude\\x']])
    for (const repo of repos) assert.strictEqual(repoOf(root, folderFor(root, repo, p), p), repo);

  // ---- made once
  {
    const { repo, folder, made, keep, right, copyOf, fileOf, wanted } = widgets();
    write(fileOf(TRIAGE), textOf(fileOf(TRIAGE)), new Date(0));      // also one with no time, as some archives give
    const making = watched(), first = await keep({ io: making.io });
    assert.deepStrictEqual(first, { stamp: first.stamp, made: RELS, gone: [], failed: {} });
    assert.strictEqual(making.most, 1, 'one call at a time');
    assert.strictEqual(making.of('lstat').length, new Set(making.of('lstat')).size, 'and at each folder of ours once');
    right();
    assert(textOf(copyOf(SHIP)).includes(`This command is from the repository at ${repo}.`) && textOf(copyOf(REVIEW)).includes(`This skill is from the repository at ${repo}.`));
    assert.deepStrictEqual(listOf(folder), ['.claude/', ...COPIED.map((p) => '.claude/' + p), '.made.json'].sort());
    const files = Object.fromEntries(RELS.map((rel) => [rel, [fileOf(rel), copyOf(rel)].map((f) => fs.statSync(f)).flatMap((s) => [s.size, s.mtimeMs])]));
    assert.deepStrictEqual(JSON.parse(textOf(made)), { files });
    for (const [rel, [, time, , copyTime]] of Object.entries(files)) assert.strictEqual(copyTime, time, `${rel}: its file's time, so that two windows' copies are alike`);
    if (process.platform !== 'win32') for (const p of ['', ...listOf(folder)])
      assert.strictEqual(fs.statSync(path.join(folder, p)).mode & 0o777, !p || p.endsWith('/') ? 0o700 : 0o600, p);

    // a second call makes none, reads only what it noted, and writes nothing. Of our folders it looks at one alone
    const seen = watched();
    assert.deepStrictEqual(await keep({ io: seen.io }), { ...first, made: [] });
    assert.deepStrictEqual([seen.of('readFile'), seen.of(...WRITES), seen.most], [[made], [], 1]);
    assert.deepStrictEqual([seen.of('lstat'), seen.of('stat')], [[folder, ...RELS.map(copyOf)], RELS.map(fileOf)]);
    assert.deepStrictEqual(await keep({}, [...wanted].reverse()), { ...first, made: [] }, 'whatever their order');
  }

  // ---- a changed one, by its size or by its time alone
  {
    const { keep, right, fileOf } = widgets(), first = await keep();
    write(fileOf(REVIEW), textOf(fileOf(REVIEW)) + ' More.');
    const second = await keep();
    assert.deepStrictEqual([second.made, second.gone, second.failed], [[REVIEW], [], {}]);
    right();
    fs.utimesSync(fileOf(SHIP), LATER, LATER);
    const third = await keep();
    assert.deepStrictEqual([third.made, third.gone, third.failed], [[SHIP], [], {}]);
    assert.strictEqual(new Set([first, second, third].map((r) => r.stamp)).size, 3);
    assert.deepStrictEqual(await keep(), { ...third, made: [] });
  }

  // ---- made again where the disk failed once at the question whether its file has changed: it comes out as it was, so
  // it isn't told as made, and no chat reads its skills again for it
  {
    const { keep, right, fileOf } = widgets(), first = await keep();
    let asked = 0;
    const io = disk({ stat: async (call, p) => { if (p === fileOf(REVIEW) && !asked++) throw Object.assign(new Error('EIO'), { code: 'EIO' }); return call(p); } });
    assert.deepStrictEqual(await keep({ io }), { ...first, made: [] });
    assert.strictEqual(asked, 2, 'it was made again');
    right();
    assert.deepStrictEqual(await keep(), { ...first, made: [] });
  }

  // ---- a copy that something else changed: our words again. A link in its place is none, and what it leads to stays
  {
    const { keep, right, copyOf } = widgets(), first = await keep(), at = copyOf(REVIEW), words = textOf(at), aside = path.join(T, 'aside.md');
    for (const [how, change] of [
      ['another size', () => write(at, words + '!')], ['another time', () => write(at, words.replace('The', 'All'), LATER)], ['deleted', () => fs.rmSync(at)],
      ['a link', () => { fs.renameSync(at, aside); fs.symlinkSync(aside, at); }],
    ]) {
      change();
      assert.deepStrictEqual(await keep(), { ...first, made: [REVIEW] }, how);
      right();
      assert(fs.lstatSync(at).isFile());
    }
    assert.strictEqual(textOf(aside), words);
  }

  // ---- one that is gone, then all
  {
    const { folder, keep, right, wanted, repo, copyOf } = widgets(), first = await keep();
    fs.rmSync(path.join(repo, '.claude/skills/review'), { recursive: true });
    const second = await keep({}, wanted.filter(({ rel }) => rel !== REVIEW));
    assert.deepStrictEqual([second.made, second.gone, second.failed], [[], [REVIEW], {}]);
    assert.deepStrictEqual(listOf(path.join(folder, '.claude')), COPIED.filter((p) => !p.startsWith('skills/review')));
    wanted.shift(); right();
    const none = await keep({}, []);
    assert.deepStrictEqual([none.made, none.gone.sort(), none.failed], [[], [SHIP, RELEASE, TRIAGE], {}]);
    assert.deepStrictEqual(listOf(folder), ['.claude/', '.made.json']);
    assert.strictEqual(new Set([first, second, none].map((r) => r.stamp)).size, 3);
    // the empty folder stays as it is, however old: a chat was given it
    const seen = watched();
    assert.deepStrictEqual(await keep({ io: seen.io, now: Date.now() + 100 * MINUTE }, []), { ...none, gone: [] });
    assert.deepStrictEqual(seen.of(...WRITES), []);
    assert(!isThere(copyOf(SHIP)));
    // a repo that never had any gets one too
    const other = widgets();
    assert.deepStrictEqual(await other.keep({}, []), { ...none, gone: [] });
    assert.deepStrictEqual(listOf(other.folder), ['.claude/', '.made.json']);
  }

  // ---- a repo that is a whole disk: made, looked at, emptied and swept, also if our folder is given with a slash
  for (const end of ['', path.sep]) {
    const { wanted } = widgets(), repo = path.parse(T).root, root = path.join(T, `disk${++count}`), folder = folderFor(root, repo);
    const keep = (want) => keepCopies(folder + end, want, { repo }), first = await keep(wanted);
    assert.deepStrictEqual(first, { stamp: first.stamp, made: RELS, gone: [], failed: {} });
    assert.deepStrictEqual(await keep(wanted), { ...first, made: [] });
    const none = await keep([]);
    assert.deepStrictEqual([none.made, none.gone.sort(), none.failed], [[], RELS, {}]);
    assert.deepStrictEqual(listOf(folder), ['.claude/', '.made.json']);
    await keep(wanted);
    assert.deepStrictEqual([await sweepCopies(root + end), await sweepCopies(root + end, { all: true }), isThere(root)], [[], [repo], false]);
  }

  // ---- a .made.json that isn't one: all are made anew. No name in it leads anywhere
  {
    const { folder, made, keep, right } = widgets(), first = await keep(), said = textOf(made), { files } = JSON.parse(said);
    const outside = path.join(T, 'outside.md'), { size, mtimeMs } = (write(outside, 'mine'), fs.statSync(outside));
    const names = [path.relative(path.join(folder, '.claude'), outside), outside];
    for (const text of ['{', '', 'null', '7', '[]', '{}', ...[null, 'x', [], 5].map((f) => JSON.stringify({ files: f })),
      ...[null, 'x', 5, [], [1, 2], {}].map((f) => JSON.stringify({ files: Object.fromEntries(RELS.map((rel) => [rel, f])) })),
      JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([rel, sizes]) => [rel, sizes.map(String)])) }),
      JSON.stringify({ files: Object.fromEntries(names.map((name) => [name, [size, mtimeMs, size, mtimeMs]])) })]) {
      write(made, text);
      assert.deepStrictEqual(await keep(), { ...first, made: RELS }, text);
      assert.strictEqual(textOf(made), said);
    }
    // what fits is right, whatever else is in it
    write(made, JSON.stringify({ rules: 0, files: { ...files, [names[0]]: [size, mtimeMs, size, mtimeMs], [REVIEW]: [...files[REVIEW], 1] } }));
    assert.deepStrictEqual([await keep(), textOf(made)], [{ ...first, made: [] }, said]);
    right();
    assert.strictEqual(textOf(outside), 'mine');
    fs.rmSync(made);
    assert.deepStrictEqual(await keep(), { ...first, made: RELS });
  }

  // ---- gone meanwhile: a pull under way. It is no failure, and has no copy
  {
    const { keep, right, repo, fileOf, copyOf } = widgets(), at = path.join(repo, '.claude/skills/review'), aside = path.join(repo, 'aside');
    fs.renameSync(at, aside);
    const first = await keep();
    assert.deepStrictEqual([first.made, first.gone, first.failed], [RELS.filter((rel) => rel !== REVIEW), [], {}]);
    fs.renameSync(aside, at);
    assert.deepStrictEqual((await keep()).made, [REVIEW]);
    fs.renameSync(at, aside);
    write(at, 'a file where its folder was');
    const third = await keep();
    assert.deepStrictEqual(third, { ...first, made: [], gone: [REVIEW] });
    assert(!isThere(path.dirname(copyOf(REVIEW))));
    fs.rmSync(at); fs.renameSync(aside, at);
    // written to while it is read: found by the next call
    fs.utimesSync(fileOf(REVIEW), LATER, LATER);
    const io = disk({ readFile: async (call, p, ...a) => { const text = await call(p, ...a); if (p === fileOf(REVIEW)) fs.appendFileSync(p, ' More.'); return text; } });
    assert.deepStrictEqual((await keep({ io })).made, [REVIEW]);
    assert(!textOf(copyOf(REVIEW)).endsWith('More.'));
    assert.deepStrictEqual((await keep()).made, [REVIEW]);
    right();
    assert.deepStrictEqual((await keep()).made, []);
    // nor is a link in a circle a file, or one that leads nowhere
    for (const to of ['SKILL.md', 'none.md']) {
      const words = textOf(fileOf(REVIEW));
      link(to, fileOf(REVIEW));
      assert.deepStrictEqual(await keep(), { ...first, made: [], gone: [REVIEW] }, to);
      fs.rmSync(fileOf(REVIEW)); write(fileOf(REVIEW), words);
      await keep();
    }
  }

  // ---- not taken: it says why, and has no copy, also where it had one
  const OUT = 'a link in it leads out of the repository', KIND = 'a link in it leads to another kind of file', LARGE = 'larger than 1 MB';
  for (const [why, change, those = [REVIEW]] of [
    [LARGE, ({ file }) => write(file, 'a'.repeat(MAX_BYTES + 1))],
    [LARGE, ({ file }) => write(file, 'a'.repeat(MAX_BYTES))],      // with our line in it
    ['its top has no end', ({ file }) => write(file, '---\nname: review')],
    ['not a file', ({ file }) => { fs.rmSync(file); fs.mkdirSync(file); }],
    [OUT, ({ file, out }) => link(path.join(out, 'review/SKILL.md'), file)],
    [OUT, ({ file, out }) => link(path.relative(path.dirname(file), path.join(out, 'review/SKILL.md')), file)],
    [OUT, ({ skills, out }) => link(path.join(out, 'review'), path.join(skills, 'review'))],
    [OUT, ({ skills, out }) => link(out, skills), [RELEASE, REVIEW, TRIAGE]],
    [OUT, ({ file }) => link('../../../..', file)],      // to the folder right above the repo
    // what lies in the repo's folder, but git doesn't have
    [KIND, ({ file, skills }) => { write(path.join(skills, '../../.env'), 'KEY=made-up'); link('../../../.env', file); }],
    [KIND, ({ file, skills }) => { write(path.join(skills, '../settings.local.json'), '{}'); link('../../settings.local.json', file); }],
  ]) {
    const { repo, keep, right, fileOf, copyOf } = widgets(), first = await keep();
    const out = repo + '-old/skills';      // its name begins as the repo's does
    for (const rel of [REVIEW, RELEASE, TRIAGE]) write(path.join(out, '..', rel), 'Words from elsewhere.');
    change({ file: fileOf(REVIEW), skills: path.join(repo, '.claude/skills'), out });
    const second = await keep(), failed = Object.fromEntries(those.map((rel) => [fileOf(rel), why]));
    assert.deepStrictEqual(second, { stamp: second.stamp, made: [], gone: those, failed }, why);
    assert.notStrictEqual(second.stamp, first.stamp);
    right(those);
    assert(!isThere(path.dirname(copyOf(REVIEW))));
    assert.deepStrictEqual(await keep(), { ...second, gone: [] }, 'and again');
    // the size and the time are told with it, so that it isn't read again. Not of a link that isn't taken: the file it
    // leads to can be moved or renamed, and has the same ones then, so it would be left out for good
    const { size, mtimeMs } = fs.statSync(fileOf(REVIEW));
    assert.deepStrictEqual(await readCopy(fileOf(REVIEW), { repo, kind: 'skill' }), [OUT, KIND].includes(why) ? { why } : { why, size, mtimeMs });
  }
  // a link that stays in the repo, to a file with the same ending, is taken, and the copy tells of the file as it was
  // named; so is a repo behind a link
  {
    const { repo, folder, keep, fileOf, copyOf, wanted } = widgets(), docs = path.join(repo, '..docs/review');
    fs.mkdirSync(path.dirname(docs)); fs.renameSync(path.dirname(fileOf(REVIEW)), docs);
    link(docs, path.dirname(fileOf(REVIEW)));
    link('ship.md', path.join(repo, '.claude/commands/send.md'));
    const send = { rel: 'commands/send.md', file: fileOf('commands/send.md'), kind: 'command' };
    assert.deepStrictEqual((await keep({}, [...wanted, send])).made, [send.rel, ...RELS]);
    for (const [rel, file] of [[REVIEW, fileOf(REVIEW)], [send.rel, send.file]]) assert(textOf(copyOf(rel)).includes(`It is a copy of ${file} that`));
    assert(textOf(copyOf(send.rel)).endsWith(`The words of ${SHIP}.`));
    const by = path.join(T, 'by-a-link'), there = wanted.map((one) => ({ ...one, file: one.file.replace(repo, by) }));
    fs.symlinkSync(repo, by);
    fs.rmSync(folder, { recursive: true });
    assert.deepStrictEqual((await keepCopies(folder, there, { repo: by })).made, RELS);
    assert(textOf(copyOf(REVIEW)).includes(`This skill is from the repository at ${by}. It is a copy of ${path.join(by, '.claude', REVIEW)} that`));
    assert.deepStrictEqual((await keepCopies(folder, wanted, { repo })).made, [], 'and either way it is one file');
  }

  // ---- a file's text, and a copy that isn't kept on disk
  {
    const { repo, fileOf } = widgets(), file = fileOf(REVIEW), agent = path.join(repo, '.claude/agents/reviewer.md'), { size, mtimeMs } = fs.statSync(file);
    assert.deepStrictEqual(await takenText(file, repo), { text: textOf(file), size, mtimeMs });
    assert.deepStrictEqual(await readCopy(file, { repo, kind: 'skill' }), { ...skillCopy(textOf(file), { kind: 'skill', repo, file }), size, mtimeMs });
    write(agent, '---\ndescription: Reviews.\n---\nLook.');
    assert.deepStrictEqual(await readCopy(agent, { repo, kind: 'agent', called: 'reviewer' }),
      { ...agentCopy(textOf(agent), { repo, file: agent, called: 'reviewer' }), size: fs.statSync(agent).size, mtimeMs });
    // the ending is the link's own, whatever that is, in small letters or large ones
    write(path.join(repo, 'mcp/servers.json'), '{}');
    for (const [to, at] of [['mcp/servers.json', '.mcp.json'], ['mcp/LOUD.JSON', '.mcp.json'], ['mcp/servers.json', 'mcp.JSON']]) {
      write(path.join(repo, 'mcp/LOUD.JSON'), '{}');
      link(to, path.join(repo, at));
      assert.strictEqual((await takenText(path.join(repo, at), repo)).text, '{}', `${at} to ${to}`);
    }
    link('.claude/agents/reviewer.md', path.join(repo, '.mcp.json'));
    assert.deepStrictEqual(await takenText(path.join(repo, '.mcp.json'), repo), { why: KIND });
    for (const no of [path.join(repo, 'none'), path.join(file, 'none')]) assert.deepStrictEqual([await takenText(no, repo), await readCopy(no, { repo, kind: 'skill' })], [null, null]);
    write(file, 'a'.repeat(MAX_BYTES));
    assert.strictEqual((await takenText(file, repo)).text.length, MAX_BYTES);
    // a larger one isn't read at all, nor one that is no file: a pipe would never end
    const seen = watched();
    write(file, 'a'.repeat(MAX_BYTES + 1));
    for (const [p, why] of [[file, LARGE], [path.dirname(file), 'not a file']]) {
      const s = fs.statSync(p);
      assert.deepStrictEqual(await takenText(p, repo, seen.io), { why, size: s.size, mtimeMs: s.mtimeMs });
    }
    assert.deepStrictEqual(seen.of('readFile'), []);
  }

  // ---- swapped for a link while it is looked at, itself or its folder, after each call of the disk: the words of
  // another file don't get in, nor does anything hide the link from the next look
  for (const [why, isFolder] of [[KIND, false], [OUT, true]]) for (let n = 1; n <= 5; n++) {
    const { repo, keep, fileOf, copyOf } = widgets(), file = fileOf(REVIEW), out = repo + '-old/review';
    write(path.join(repo, '.env'), 'KEY=made-up'); write(path.join(out, 'SKILL.md'), 'KEY=made-up');
    let calls = 0;
    const io = disk(Object.fromEntries(['realpath', 'stat', 'readFile'].map((name) => [name, async (call, p, ...a) => {
      const got = await call(p, ...a);
      if ((p === file || (calls && p === repo)) && ++calls === n) link(isFolder ? out : path.join(repo, '.env'), isFolder ? path.dirname(file) : file);
      return got;
    }])));
    await keep({ io });
    assert(calls >= n, 'it was swapped');
    assert(!isThere(copyOf(REVIEW)) || !textOf(copyOf(REVIEW)).includes('made-up'), `${why}, after call ${n}`);
    assert.deepStrictEqual((await keep()).failed, { [file]: why }, `${why}, after call ${n}`);
    assert(!isThere(copyOf(REVIEW)));
  }

  // ---- what can't be read or written is told, the others are made, and the next call tries again
  assert.strictEqual(NOT_READ, "it can't be read");
  const NOT_WRITTEN = "its copy can't be written", isReview = (p) => p.includes('/skills/review/');
  for (const [why, code, name, is] of [
    [NOT_READ, 'EACCES', 'realpath', isReview], [NOT_READ, 'EIO', 'stat', isReview], [NOT_READ, 'EACCES', 'readFile', isReview],
    [NOT_WRITTEN, 'ENOSPC', 'writeFile', isReview], [NOT_WRITTEN, 'EPERM', 'rename', isReview],
    [NOT_WRITTEN, 'EPERM', 'utimes', isReview], [NOT_WRITTEN, 'EACCES', 'mkdir', (p) => p.endsWith('/skills/review')],
    [NOT_WRITTEN, 'EIO', 'lstat', (p) => p.endsWith('/skills/review')],      // so it may be a link
  ]) {
    const { repo, folder, made, keep, right, copyOf, fileOf } = widgets(), io = failing(code, name, is), failed = { [fileOf(REVIEW)]: why };
    const first = await keep({ io });
    assert.deepStrictEqual(first, { stamp: first.stamp, made: RELS.filter((rel) => rel !== REVIEW), gone: [], failed }, `${code} of ${name}`);
    right([REVIEW]);
    assert.deepStrictEqual(listOf(folder).filter((p) => /\d$/.test(p)), [], 'no half-written file is left');
    const second = await keep();
    assert.deepStrictEqual([second.made, second.failed], [[REVIEW], {}]);
    right();
    // an older copy stays as it is, and what is noted of it too: a chat keeps the skill, and each call tries again
    const words = textOf(copyOf(REVIEW)), said = textOf(made);
    write(fileOf(REVIEW), 'Other words.');
    for (const time of ['once', 'again'])
      assert.deepStrictEqual([await keep({ io }), textOf(copyOf(REVIEW)), textOf(made)], [{ ...second, made: [], failed }, words, said], `${code} of ${name}, ${time}`);
    assert.deepStrictEqual((await keep()).made, [REVIEW]);
    right();
    // so does one that something else has changed, or that has no line, until the disk answers: then it is made anew
    for (const [change, others] of [[() => write(copyOf(REVIEW), 'Not a copy.'), []], [() => fs.rmSync(made), first.made]]) {
      write(fileOf(REVIEW), 'Other words.');
      await keep();
      write(fileOf(REVIEW), 'Still others.');
      change();
      const there = textOf(copyOf(REVIEW)), third = await keep({ io });
      assert.deepStrictEqual([third.made, third.gone, third.failed, textOf(copyOf(REVIEW))], [others, [], failed, there]);
      assert.deepStrictEqual(await keep({ io }), { ...third, made: [] }, 'an error that lasts gives the same stamp');
      assert.deepStrictEqual((await keep()).made, [REVIEW]);
      right();
    }
    if (name === 'readFile') assert.deepStrictEqual(await readCopy(fileOf(REVIEW), { repo, kind: 'skill', io }), { why }, 'with no size: it is tried again at each look');
  }
  // ---- one that somebody has to judge first is copied only as it was judged. Where its file couldn't be read whole it
  // isn't even opened, and one that has other words by now is left for the next time; an older copy of it stays
  {
    const { keep, right, copyOf, fileOf, wanted } = widgets(), now = () => { const { size, mtimeMs } = fs.statSync(fileOf(REVIEW)); return { size, mtimeMs }; };
    const { size, mtimeMs } = now(), failed = { [fileOf(REVIEW)]: NOT_READ }, isIts = ([, p]) => `${p}`.startsWith(path.dirname(fileOf(REVIEW)));
    const looks = async (judged) => { const seen = watched(), its = await keep({ io: seen.io }, wanted.map((it) => (it.rel === REVIEW ? { ...it, judged } : it))); return [its.made, its.gone, its.failed, seen.calls.some(isIts)]; };
    const LESS = RELS.filter((rel) => rel !== REVIEW);
    assert.deepStrictEqual(await looks(null), [LESS, [], failed, false]); right([REVIEW]);
    for (const judged of [{ size: size + 1, mtimeMs }, { size, mtimeMs: mtimeMs + 1 }]) { assert.deepStrictEqual(await looks(judged), [[], [], failed, true]); right([REVIEW]); }
    assert.deepStrictEqual(await looks(now()), [[REVIEW], [], {}, true]); right();
    const was = textOf(copyOf(REVIEW)); write(fileOf(REVIEW), 'Other words.');
    for (const judged of [null, { size, mtimeMs }]) assert.deepStrictEqual([await looks(judged), textOf(copyOf(REVIEW))], [[[], [], failed, !!judged], was]);
    assert.deepStrictEqual(await looks(now()), [[REVIEW], [], {}, true]); right();
  }
  // ---- the files may be in another checkout than the one that the copies tell of, and a link has to stay in that one.
  // Where a copy is of another file from now on, though with the same size and time, it is made anew, as it names its
  // file; and if that one can't be read, the old one goes, as nobody has judged the new one
  {
    const { repo, folder, copyOf, fileOf, wanted } = widgets(), tree = path.join(T, `tree${count}`), theirs = () => keepCopies(folder, wanted, { repo: tree, within: repo });
    write(path.join(repo, 'docs/ship.md'), 'Ship it.'); link(path.join(repo, 'docs/ship.md'), fileOf(SHIP));
    const isRight = (all) => { for (const { rel, file, kind } of all) assert.strictEqual(textOf(copyOf(rel)), skillCopy(textOf(file), { kind, repo: tree, file }).text); };
    assert.deepStrictEqual([(await theirs()).made, (await theirs()).made, (await theirs()).made], [RELS, [], []]); isRight(wanted);
    fs.cpSync(path.join(repo, '.claude'), path.join(tree, '.claude'), { recursive: true, preserveTimestamps: true, dereference: true });
    const own = wanted.map((it) => ({ ...it, file: path.join(tree, path.relative(repo, it.file)) })), ours = () => keepCopies(folder, own, { repo: tree });
    assert.deepStrictEqual([(await ours()).made, (await ours()).made], [RELS, []]); isRight(own);
    assert.deepStrictEqual([(await theirs()).made, (await theirs()).made], [RELS, []]); isRight(wanted);
    const { made, gone, failed } = await keepCopies(folder, own.map((it) => (it.rel === REVIEW ? { ...it, judged: null } : it)), { repo: tree });
    assert.deepStrictEqual([made, gone, failed], [RELS.filter((rel) => rel !== REVIEW), [REVIEW], { [own[0].file]: NOT_READ }]);
    // whatever stands in a line, it is no error
    for (const line of [null, 7, 'x', {}, [1, 2, 3, 4, 5]]) { write(path.join(folder, '.made.json'), JSON.stringify({ files: { [REVIEW]: line } })); assert((await ours()).made.includes(REVIEW)); isRight(own); }
  }
  // too many open files, or a drive that gives nothing: .made.json can't be read either, so no copy has a line
  for (const names of [['readFile', 'readdir', 'writeFile'], ['readFile', 'readdir'], ['readFile']]) {
    const { keep, right, wanted } = widgets(), first = await keep(), second = await keep({ io: failing('EMFILE', names) });
    assert.deepStrictEqual([second.made, second.gone, second.failed], [[], [], Object.fromEntries(wanted.map(({ file }) => [file, NOT_READ]))]);
    right();
    assert.deepStrictEqual(await keep(), { ...first, made: names.length > 2 ? [] : RELS }, 'and all is as it was');
    // a chat that looked meanwhile found them there: it is told once they go
    const third = await keep({ io: failing('EMFILE', names) }), off = await keep({}, []);
    assert.strictEqual(off.gone.length, 4);
    assert.notStrictEqual(off.stamp, third.stamp);
  }
  // a full disk: a copy was made, but its line couldn't be written any more
  {
    const { keep, right, fileOf } = widgets();
    await keep();
    write(fileOf(REVIEW), 'Other words.');
    assert.deepStrictEqual((await keep({ io: failing('ENOSPC', 'writeFile', (p) => p.includes('.made.json')) })).made, [REVIEW]);
    for (const time of ['once', 'again']) {
      const { made, gone, failed } = await keep({ io: failing('ENOSPC', 'writeFile') });
      assert.deepStrictEqual([made, gone, failed], [[], [], { [fileOf(REVIEW)]: NOT_WRITTEN }], time);
      right();
    }
    assert.deepStrictEqual((await keep()).made, [REVIEW]);
    right();
  }
  // what can't be deleted, or is in a folder that can't be listed: a chat finds it there, and is told once it is gone
  for (const io of [failing('EBUSY', 'unlink', isReview), failing('EMFILE', 'readdir', (p) => p.endsWith('/skills/review'))]) {
    const { keep, copyOf } = widgets(), first = await keep(), off = await keep({ io }, []);
    assert.deepStrictEqual([off.gone.sort(), isThere(copyOf(REVIEW))], [[SHIP, RELEASE, TRIAGE], true]);
    assert.deepStrictEqual(await keep({ io }, []), { ...off, gone: [] }, 'the same as long as it is there');
    const last = await keep({}, []);
    assert.deepStrictEqual(last.gone, [REVIEW]);
    assert.strictEqual(new Set([first, off, last].map((r) => r.stamp)).size, 3);
  }
  {
    // the copy of a file that is gone is one too
    const { keep, fileOf } = widgets(), first = await keep(), io = failing('EBUSY', 'unlink', isReview);
    fs.rmSync(fileOf(REVIEW));
    const second = await keep({ io }), third = await keep();
    assert.deepStrictEqual([second.gone, second.failed, third.gone], [[], {}, [REVIEW]]);
    assert.strictEqual(new Set([first, second, third].map((r) => r.stamp)).size, 3);
    // in whatever order the disk lists them
    const stuck = failing('EBUSY', 'unlink'), turned = { ...stuck, readdir: async (...a) => (await fs.promises.readdir(...a)).reverse() };
    assert.deepStrictEqual(await keep({ io: turned }, []), await keep({ io: stuck }, []));
  }
  {
    // each of them counts, by its name: of two, one goes, and then of two others the other one
    const two = [REVIEW, TRIAGE], stamps = [];
    for (const last of two) {
      const { keep, copyOf } = widgets(), left = (rels) => keep({ io: failing('EBUSY', 'unlink', (p) => rels.map(copyOf).includes(p)) }, []);
      await keep();
      stamps.push((await left(two)).stamp, (await left([last])).stamp);
    }
    assert.strictEqual(stamps[2], stamps[0], 'the same two');
    assert.strictEqual(new Set(stamps).size, 3);
  }
  {
    // a copy without a line that goes while the disk still fails: the stamp tells it then, not once the disk answers
    const { folder, keep } = widgets(), io = failing('EMFILE', 'readFile');
    await keep();
    const there = await keep({ io });
    // one that can't be looked at may be there
    assert.deepStrictEqual(await keep({ io: failing('EIO', ['readFile', 'lstat'], (p) => /\.(?:md|json)$/.test(p)) }), there);
    fs.rmSync(path.join(folder, '.claude'), { recursive: true });
    const second = await keep({ io });
    assert.notStrictEqual(second.stamp, there.stamp);
    assert.strictEqual(second.stamp, (await keep({}, [])).stamp, 'as that of an empty folder');
  }
  {
    // a place that is no folder, and a .made.json that can't be written
    const { repo, keep, right, fileOf } = widgets(), file = path.join(T, 'no-folder');
    write(file, '');
    const none = await keepCopies(path.join(file, 'x'), [{ rel: REVIEW, file: fileOf(REVIEW), kind: 'skill' }], { repo });
    assert.deepStrictEqual([none.made, none.gone, none.failed], [[], [], { [fileOf(REVIEW)]: NOT_WRITTEN }]);
    const first = await keep({ io: failing('ENOSPC', 'rename', (p) => p.includes('.made.json')) });
    assert.deepStrictEqual([first.made, first.failed], [RELS, {}]);
    right();
    assert.deepStrictEqual(await keep(), first);
    assert.deepStrictEqual(await keep(), { ...first, made: [] });
  }

  // ---- what else is there: what another window has begun stays until it is a minute old, all else in .claude goes at
  // once, and nothing outside it
  {
    const { folder, keep, right, copyOf } = widgets(), first = await keep(), hour = 60 * MINUTE;
    // written first, so that they are the oldest
    const others = ['notes.txt', '.other.7.3', '..made.json.old', 'below/.made.json', 'below/.claude/skills/x/SKILL.md'].map((p) => path.join(folder, p));
    for (const p of others) write(p, 'Not ours to delete.');
    const halves = [copyOf('skills/review/.SKILL.md.7.1'), path.join(folder, '..made.json.7.2')], empty = copyOf('skills/new'), begun = [...halves, empty];
    for (const half of halves) write(half, '---\nna');      // with its file's time already: that one says nothing
    fs.mkdirSync(empty);
    const times = begun.map((p) => fs.statSync(p).ctimeMs);
    for (const [now, left] of [[undefined, 3], [Math.min(...times) + MINUTE - 1, 3], [Math.max(...times) + MINUTE, 0]]) {
      assert.deepStrictEqual(await keep({ now }), { ...first, made: [] });
      assert.strictEqual(begun.filter(isThere).length, left);
      assert.deepStrictEqual(others.filter((p) => !isThere(p)), []);
    }

    // a stranger's file, at once; a link, but not what it leads to
    const theirs = path.join(T, 'theirs');
    write(path.join(theirs, 'x/SKILL.md'), 'theirs');
    write(copyOf('skills/evil/SKILL.md'), 'Not a copy.'); write(copyOf('skills/review/more.md'), 'Not a copy.');
    fs.symlinkSync(theirs, copyOf('agents'));
    const second = await keep();
    assert.deepStrictEqual({ ...second, gone: second.gone.sort() }, { ...first, made: [], gone: ['agents', 'skills/evil/SKILL.md', 'skills/review/more.md'] });
    assert.deepStrictEqual(listOf(path.join(folder, '.claude')), COPIED);
    // a name with one number is no half-written file, which has two: it goes at once too
    write(copyOf('skills/review/.more.1'), 'Not a copy.');
    await keep();
    assert(!isThere(copyOf('skills/review/.more.1')));
    fs.rmSync(copyOf('skills'), { recursive: true }); fs.symlinkSync(theirs, copyOf('skills'));
    assert.deepStrictEqual(await keep(), { ...first, made: RELS.slice(1), gone: ['skills'] });
    fs.rmSync(path.join(folder, '.claude'), { recursive: true }); fs.symlinkSync(theirs, path.join(folder, '.claude'));
    assert.deepStrictEqual(await keep({ now: Date.now() + hour }), { ...first, made: RELS });
    right();
    assert.deepStrictEqual([listOf(theirs), textOf(path.join(theirs, 'x/SKILL.md'))], [['x/', 'x/SKILL.md'], 'theirs']);

    // what can't be deleted or looked at is no failure, and is tried again
    write(copyOf('skills/evil/SKILL.md'), 'Not a copy.');
    const third = await keep({ io: failing('EBUSY', 'unlink') });
    assert.deepStrictEqual(third, { ...first, stamp: third.stamp, made: [] });
    assert.deepStrictEqual((await keep()).gone, ['skills/evil/SKILL.md']);
    // of what isn't whole a chat finds nothing: the stamp stays
    write(halves[0], '---\nna');
    for (const io of [failing('EIO', 'lstat', (p) => p === halves[0]), failing('EBUSY', 'unlink', (p) => p === halves[0])]) {
      assert.deepStrictEqual(await keep({ io, now: Date.now() + hour }), { ...first, made: [] });
      assert(isThere(halves[0]), "its age isn't known, or it can't be deleted");
    }
    // a folder that can't be listed, or is gone meanwhile, keeps nothing else from being deleted
    write(copyOf('skills/evil/SKILL.md'), 'Not a copy.');
    const fourth = await keep({ io: failing('EACCES', 'readdir', (p) => p === copyOf('skills/review')), now: Date.now() + hour });
    assert.deepStrictEqual(fourth, { ...first, stamp: fourth.stamp, made: [], gone: ['skills/evil/SKILL.md'] });
    const isGone = failing('ENOENT', 'readdir', (p) => p === copyOf('skills/review'));
    assert.deepStrictEqual(await keep({ io: isGone }), { ...first, made: [] }, 'one that is gone has nothing in it');
    right();
    // a folder in a copy's place
    fs.rmSync(copyOf(SHIP)); write(path.join(copyOf(SHIP), 'x.md'), '');
    assert.deepStrictEqual(await keep(), { ...first, made: [SHIP], gone: [SHIP + '/x.md'] });
    right();
  }

  // ---- behind a link in the place of a folder of ours nothing is written or deleted, whatever keeps the link there
  const wholeOf = (dir) => listOf(dir).map((p) => [p, p.endsWith('/') ? '' : textOf(path.join(dir, p))]);
  for (const place of ['.claude/skills', '.claude', '']) for (const names of [[], ['unlink'], ['readdir']]) {
    const { folder, keep, right, fileOf, copyOf } = widgets(), at = path.join(folder, place), theirs = path.join(T, `theirs${++count}`);
    await keep();
    fs.renameSync(at, theirs); fs.symlinkSync(theirs, at);      // it was ours, so what is in it fits its line
    write(copyOf('skills/x/SKILL.md'), 'Not ours.');
    write(fileOf(REVIEW), 'Other words.'); fs.rmSync(fileOf(TRIAGE));      // one to write, and one to delete
    const before = wholeOf(theirs), stuck = await keep({ io: failing('EACCES', names) });
    assert.deepStrictEqual(wholeOf(theirs), before, `${place || 'our folder'}, ${names}`);
    // one in the place of our folder itself goes without a listing
    if (names[0] === 'unlink' || (names.length && place)) assert.deepStrictEqual([stuck.made, stuck.gone, stuck.failed], [[], [], { [fileOf(REVIEW)]: NOT_WRITTEN }]);
    // once the disk lets it, the link goes, and what it leads to stays
    const last = names.length ? await keep() : stuck;
    assert(fs.lstatSync(at).isDirectory());
    right([TRIAGE]);
    assert.deepStrictEqual(wholeOf(theirs), before);
    assert.deepStrictEqual(await keep(), { ...last, made: [], gone: [] });
    if (names.length) assert.notStrictEqual(last.stamp, stuck.stamp);
  }
  {
    // what is behind one isn't taken for ours, even if all of it fits: ours is made whole
    const { folder, keep, right } = widgets(), first = await keep(), theirs = path.join(T, `theirs${++count}`);
    fs.renameSync(folder, theirs); fs.symlinkSync(theirs, folder);
    assert.deepStrictEqual([await keep(), await keep()], [{ ...first, made: RELS }, { ...first, made: [] }]);
    right();
  }
  {
    // not even a `.claude` is made there
    const { folder, keep, wanted } = widgets(), theirs = path.join(T, 'theirs');
    fs.rmSync(theirs, { recursive: true, force: true }); fs.mkdirSync(theirs);
    fs.mkdirSync(path.dirname(folder), { recursive: true }); fs.symlinkSync(theirs, folder);
    for (const want of [wanted, []]) await keep({ io: failing('EACCES', 'unlink') }, want);
    assert.deepStrictEqual(listOf(theirs), []);
  }
  {
    // one above our folder is left as it is: ~/.cache may well be one
    const { folder, keep, right } = widgets(), above = path.dirname(folder), elsewhere = path.join(T, 'elsewhere');
    fs.mkdirSync(elsewhere); fs.mkdirSync(path.dirname(above), { recursive: true }); fs.symlinkSync(elsewhere, above);
    assert.deepStrictEqual((await keep()).made, RELS);
    right();
    assert(fs.lstatSync(above).isSymbolicLink());
  }
  {
    // nor does a half-written file go through a link by its name. What is there by it may be another window's: it stays
    const { keep, right, fileOf } = widgets(), aside = path.join(T, 'aside.txt');
    await keep();
    write(aside, 'Not ours.'); write(fileOf(REVIEW), 'Other words.');
    let at;
    const io = disk({ writeFile: async (call, p, ...a) => { if (isReview(p)) fs.symlinkSync(aside, at = p); return call(p, ...a); } });
    const { made, failed } = await keep({ io });
    assert.deepStrictEqual([made, failed, textOf(aside)], [[], { [fileOf(REVIEW)]: NOT_WRITTEN }, 'Not ours.']);
    assert(isThere(at));
    assert.deepStrictEqual((await keep()).made, [REVIEW]);
    right();
  }

  // ---- a repo, and one that is its `.claude`, as a home may have: ours for the second is in the first's `.claude`
  {
    const both = [widgets('home/kim'), widgets('home/kim/.claude')], [home] = both, look = async () => [await both[0].keep(), await both[1].keep()];
    const firsts = await look();
    assert.deepStrictEqual(firsts.map(({ made }) => made), [RELS, RELS]);
    for (const time of ['once', 'again']) assert.deepStrictEqual(await look(), firsts.map((first) => ({ ...first, made: [] })), time);
    for (const { right } of both) right();
    // all else there goes, also by these names further in
    const others = ['other/.claude/x.md', 'skills/.made.json'];
    for (const p of others) write(home.copyOf(p), 'Not a copy.');
    assert.deepStrictEqual((await home.keep()).gone.sort(), others);
    for (const { right } of both) right();
  }

  // ---- two windows at once, while a reader opens every copy again and again
  {
    const { folder, keep, copyOf, fileOf } = widgets(), names = [];
    const lines = (rel, round) => `${`A line of ${rel}, round ${round}.\n`.repeat(20 + round)}The end of ${rel}.`;
    const change = (round) => { for (const rel of RELS) write(fileOf(rel), lines(rel, round)); };
    change(0);
    await keep();
    let reads = true, tours = 0;
    const reader = (async () => {
      for (; reads; tours++) for (const rel of RELS) {
        const text = await fs.promises.readFile(copyOf(rel), 'utf8'), round = Number(/round (\d+)\.\n/.exec(text)?.[1]);
        assert(text.startsWith('---\ndescription: ') && text.endsWith(`not this copy.\n\n${lines(rel, round)}`), `not whole: ${rel}, ${text.length} letters`);
      }
    })();
    // a slow disk: each file is half written for as long as the reader needs to go round once
    const io = disk({ writeFile: async (call, p, text, o) => {
      names.push(path.basename(p));
      await call(p, text.slice(0, text.length / 2), o);
      for (const since = tours; tours < since + 2;) await new Promise(setImmediate);
      await fs.promises.appendFile(p, text.slice(text.length / 2));
    } });
    for (let round = 1; round <= 10; round++) {
      change(round);
      const both = await Promise.all([keep({ io }), keep({ io })]), after = await keep();
      for (const one of both) assert.deepStrictEqual(one, { ...after, made: RELS }, 'each made all: they were at it together');
      assert.deepStrictEqual([after.made, after.gone, after.failed], [[], [], {}]);
      assert(RELS.every((rel) => textOf(copyOf(rel)).includes(`round ${round}.`)));
    }
    reads = false;
    await reader;
    assert.deepStrictEqual(listOf(folder), ['.claude/', ...COPIED.map((p) => '.claude/' + p), '.made.json'].sort());
    assert.strictEqual(new Set(names.filter((name) => name.startsWith('.SKILL'))).size, 60);
    for (const name of names) assert.match(name, new RegExp(`^\\.(?:SKILL\\.md|ship\\.md|\\.made\\.json)\\.${process.pid}\\.\\d+$`));
  }

  // ---- swept: the copies of a repo that is gone, and only those
  {
    const root = path.join(T, 'swept/skills'), all = ['git/widgets', 'git/old', 'git/old/tools', 'work/.claude/server', 'home', 'home/.claude']
      .map((name) => widgets(`swept/${name}`)).map(({ repo, wanted }) => ({ repo, wanted, folder: folderFor(root, repo) }));
    // tools is below old, server in a folder that is named as ours for the copies, and inner is home's own `.claude`
    const [WIDGETS, OLD, TOOLS, SERVER, HOME, INNER] = all;
    for (const { folder, wanted, repo } of all) assert.deepStrictEqual((await keepCopies(folder, wanted, { repo })).made, RELS);
    const isKept = ({ folder }) => isThere(path.join(folder, '.made.json')) && COPIED.every((p) => isThere(path.join(folder, '.claude', p)));
    const none = folderFor(root, path.join(T, 'swept/git/none'));      // without a .made.json: not one of ours
    const others = [path.join(root, 'notes.txt'), path.join(OLD.folder, 'notes.txt'), path.join(none, '.claude/skills/x/SKILL.md')];
    for (const p of others) write(p, 'Not ours.');
    let seen = watched();
    assert.deepStrictEqual(await sweepCopies(root, { io: seen.io }), [], 'all are there');
    assert.deepStrictEqual(all.filter(({ folder }) => seen.of('readdir').includes(path.join(folder, '.claude'))), [], 'nor are the copies looked through');
    // one that can't be looked at may be there
    for (const code of ['EACCES', 'EIO', 'ETIMEDOUT']) assert.deepStrictEqual(await sweepCopies(root, { io: failing(code, 'stat', () => true) }), []);
    assert(all.every(isKept));

    // one that is gone as it is looked at, though the one below it is there
    const asked = [], io = disk({ stat: async (call, p) => { asked.push(p); if (p === OLD.repo) throw Object.assign(new Error('gone'), { code: 'ENOENT' }); return call(p); } });
    assert.deepStrictEqual(await sweepCopies(root, { io }), [OLD.repo]);
    assert.deepStrictEqual(asked.sort(), all.map(({ repo }) => repo).sort(), 'each is asked for once, by its path');
    assert.deepStrictEqual(listOf(OLD.folder).filter((p) => !p.startsWith('tools/')), ['notes.txt']);
    assert([WIDGETS, TOOLS, SERVER, HOME, INNER].every(isKept) && others.every(isThere));

    // what another window has begun stays for a minute, and the folder is known until then
    fs.rmSync(OLD.repo, { recursive: true });
    const half = path.join(TOOLS.folder, '.claude/skills/review/.SKILL.md.7.1');
    write(half, '---\nna');
    assert.deepStrictEqual(await sweepCopies(root), []);
    assert.deepStrictEqual(listOf(TOOLS.folder), ['.claude/', '.claude/skills/', '.claude/skills/review/', '.claude/skills/review/.SKILL.md.7.1', '.made.json']);
    seen = watched();
    assert.deepStrictEqual(await sweepCopies(root, { io: seen.io, now: fs.statSync(half).ctimeMs + MINUTE }), [TOOLS.repo]);
    assert.strictEqual(seen.most, 1);
    assert.deepStrictEqual(listOf(OLD.folder), ['notes.txt'], 'the folder went with it');

    // one with a file where a folder on its way was, after a sweep that was cut short
    for (const p of [others[0], OLD.folder, none]) fs.rmSync(p, { recursive: true });
    fs.rmSync(path.join(WIDGETS.folder, '.claude'), { recursive: true });
    fs.rmSync(path.join(T, 'swept/git'), { recursive: true }); write(path.join(T, 'swept/git'), '');
    // also what was begun beside .made.json: without that one, nothing would find it again
    const begun = path.join(WIDGETS.folder, '..made.json.7.2');
    write(begun, '{');
    assert.deepStrictEqual([await sweepCopies(root), listOf(WIDGETS.folder)], [[], ['..made.json.7.2', '.made.json']]);
    assert.deepStrictEqual(await sweepCopies(root, { now: fs.statSync(begun).ctimeMs + MINUTE }), [WIDGETS.repo]);
    // the one that is another's `.claude`, and then that other
    fs.rmSync(INNER.repo, { recursive: true });
    assert.deepStrictEqual(await sweepCopies(root), [INNER.repo]);
    assert(isKept(HOME) && !isKept(INNER));
    assert.deepStrictEqual(listOf(HOME.folder), ['.claude/', ...COPIED.map((p) => '.claude/' + p), '.made.json'].sort());
    fs.rmSync(HOME.repo, { recursive: true });
    assert.deepStrictEqual([await sweepCopies(root), isThere(HOME.folder)], [[HOME.repo], false]);
    assert(isKept(SERVER));
    // the last one: every folder that is empty then goes, but not the root. One that can't go yet goes the next time
    fs.rmSync(SERVER.repo, { recursive: true });
    assert.deepStrictEqual(await sweepCopies(root, { io: failing('EBUSY', 'rmdir', (p) => p === path.join(SERVER.folder, '.claude')) }), []);
    // nor is it told as gone while its .made.json can't be deleted
    assert.deepStrictEqual(await sweepCopies(root, { io: failing('EBUSY', 'unlink', (p) => p.endsWith('.made.json')) }), []);
    assert.deepStrictEqual([await sweepCopies(root), listOf(root)], [[SERVER.repo], []]);
    assert.deepStrictEqual([await sweepCopies(root), await sweepCopies(path.join(T, 'none'))], [[], []]);
  }

  // ---- all of them, as of another version, though their repos are there: as carefully, and then the root
  {
    const root = path.join(T, 'other/skills'), its = ['git/widgets', 'git/widgets/tools', 'home', 'home/.claude'].map((name) => widgets(`other/${name}`));
    const repos = its.map(({ repo }) => repo), folder = folderFor(root, repos[0]);
    const make = async () => { for (const { repo, wanted } of its) await keepCopies(folderFor(root, repo), wanted, { repo }); };
    await make();
    const note = path.join(root, 'notes.txt'), half = path.join(folder, '.claude/skills/review/.SKILL.md.7.1');
    write(note, 'Not ours.');
    write(half, '---\nna');
    assert.deepStrictEqual((await sweepCopies(root, { all: true })).sort(), repos.slice(1).sort(), 'a window has begun something in the first');
    assert(isThere(half));
    assert.deepStrictEqual(await sweepCopies(root, { all: true, now: fs.statSync(half).ctimeMs + MINUTE }), [repos[0]]);
    assert.deepStrictEqual(listOf(root), ['notes.txt']);
    fs.rmSync(note);
    await make();
    assert.deepStrictEqual((await sweepCopies(root, { all: true })).sort(), [...repos].sort());
    assert.deepStrictEqual([isThere(root), isThere(path.dirname(root))], [false, true]);
    assert.deepStrictEqual(await sweepCopies(root, { all: true }), []);
  }

  console.log('KEEPCOPIES OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error('KEEPCOPIES FAILED:', e.stack || e.message); process.exit(1); });
