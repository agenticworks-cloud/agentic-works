'use strict';
// Reads a PR as git objects, never checked out, as its merge would make it public: the lines the end result adds, the
// lines each commit adds that the end result doesn't (for a merge, its combined diff, so a conflict's resolution is
// read), the paths, each commit's message, author and committer, and the images as bytes. What can't be read is listed
// as not reviewed: another binary, an image over 5 MB, a file whose name isn't UTF-8. Why:
// docs/notes/911-repo.security-review.md, "What it reads" and "Decided for the build".
const { execFileSync } = require('child_process');
const path = require('path');

const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp' };
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const PATCH = ['--no-color', '--no-ext-diff', '--no-textconv', '--unified=0'];

/**
 * Runs git in `cwd`, core.quotePath off: `git(args)` gives its output as text, `git(args, { buffer: true })` bytes.
 * git's stderr is caught, never passed on, and a failure throws an error that says only "git <subcommand> failed (exit
 * <status>)": the command line and git's message can hold a path, which is PR content, and the job's log goes public
 * with the repo.
 */
function makeGit(cwd) {
  return (args, { buffer = false } = {}) => {
    let out;
    try {
      out = execFileSync('git', ['-c', 'core.quotePath=false', ...args],
        { cwd, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      throw new Error(`git ${args[0]} failed (exit ${err.status})`);
    }
    return buffer ? out : out.toString();
  };
}

/**
 * The fields of git's -z output, read as bytes, each ended by a NUL. Each is kept as a latin1 string, one character
 * per byte, so a name whose bytes aren't UTF-8 stays exactly as git gave it.
 */
const fields = (bytes) => bytes.toString('latin1').split('\0').slice(0, -1);

/** A name from fields() as text, or null when its bytes aren't UTF-8: such a name can't be given back to git. */
function utf8(name) {
  const bytes = Buffer.from(name, 'latin1'); const text = bytes.toString();
  return Buffer.from(text).equals(bytes) ? text : null;
}

/** A file's pathspec, taken literally; with a rename's old path too, so only its changes show. */
const spec = (name, old) => (old ? [old, name] : [name]).map((p) => `:(literal)${p}`);

/**
 * The files of `--numstat -z`, read as fields(): "added<TAB>deleted<TAB>path<NUL>", or for a rename
 * "added<TAB>deleted<TAB><NUL>" and then the old and the new path, each ended by a NUL. Counts of `-` mean binary.
 */
function numstat(bytes) {
  const t = fields(bytes); const files = [];
  for (let i = 0; i < t.length; i++) {
    const binary = t[i].startsWith('-\t');
    const name = t[i].slice(t[i].indexOf('\t', t[i].indexOf('\t') + 1) + 1);
    if (name) files.push({ path: name, old: null, binary });
    else { files.push({ path: t[i + 2], old: t[i + 1], binary }); i += 2; }
  }
  return files;
}

/**
 * The lines a --unified=0 patch adds, numbered in the new version from each hunk header's last range. With `parents`
 * P (a merge's combined diff), a line is added when all of its first P characters are `+`: it is new in the merge. A
 * space there means a parent has the line, and a parent's lines are on main or read through their own commits. A line
 * with no `-` there is in the new version, so it moves the count on. `binary` when git shows a binary file instead,
 * which is how a merge's binaries are known: its file list doesn't say.
 */
function addedLines(patch, parents) {
  const lines = []; let binary = false; let n = null;
  for (const l of patch.split('\n')) {
    const hunk = /^@+ (?:-\d+(?:,\d+)? )+\+(\d+)/.exec(l);
    if (hunk) n = Number(hunk[1]);
    else if (l.startsWith('diff ')) n = null;   // the next file's header
    else if (n === null) binary ||= l.startsWith('Binary files ');
    else {
      const mark = l.slice(0, parents);
      if (mark.length < parents || /[^ +]/.test(mark)) continue;   // a removed line, or "\ No newline at end of file"
      if (mark === '+'.repeat(parents)) lines.push({ line: n, text: l.slice(parents) });
      n++;
    }
  }
  return { lines, binary };
}

/**
 * @typedef {object} Material
 * @property {'pr' | 'tree' | 'merges'} scope  a PR's commits; every file of one commit of main; a run of merges into main
 * @property {{ number: number, title: string, body: string, branch: string }} pr  from GitHub's API: body '' when the
 *   API gives null; branch, the PR's branch name (getPull's headRef), '' when there is none
 * @property {{ sha: string, short: string, merge: boolean, author: { name: string, email: string },
 *   committer: { name: string, email: string }, message: string }[]} commits  short: the SHA's first 7 characters
 * @property {{ path: string, line: number, text: string, commit: string | null }[]} lines  commit null: the end result
 *   adds it, numbered in the head's version; else no file in the end result adds that text: from the first commit that
 *   adds it, numbered in its version
 * @property {string[]} paths  every path the end result or a commit adds, renames to or changes
 * @property {{ path: string, commit: string | null, mediaType: string, data: Buffer }[]} images  commit null for the
 *   head's version
 * @property {{ path: string, commit: string | null, why: 'binary' | 'image too large' | 'unreadable name' }[]}
 *   notReviewed  'unreadable name': a name whose bytes aren't UTF-8, its path shown with U+FFFD for those bytes
 * @property {boolean} touchesGithub  a path under .github/ is added, changed, renamed or deleted
 */

/**
 * The reader the three collectors share, over `material` (its notReviewed and images get what can't be read as text, its
 * touchesGithub is set): `readFiles` reads one file list at a time and keeps the paths, in `paths`, and what it has
 * already listed or read, so a binary or an unreadable name shows once however many lists name it.
 */
function makeReader(git, material) {
  const paths = new Set(); const blobs = new Set(); const binaries = new Set(); const unreadable = new Set();

  // A binary's version at `rev`: an image read once per blob, any other binary listed once per path.
  function readBinary(file, rev, commit) {
    const mediaType = IMAGE_TYPES[path.posix.extname(file).toLowerCase()];
    if (!mediaType) {
      if (!binaries.has(file)) material.notReviewed.push({ path: file, commit, why: 'binary' });
      binaries.add(file);
      return;
    }
    const blob = git(['rev-parse', `${rev}:${file}`]).trim();
    if (blobs.has(blob)) return;
    blobs.add(blob);
    const data = git(['cat-file', 'blob', blob], { buffer: true });
    if (data.length > MAX_IMAGE_BYTES) material.notReviewed.push({ path: file, commit, why: 'image too large' });
    else material.images.push({ path: file, commit, mediaType, data });
  }

  // One file list, the end result's or a commit's, and the paths it deletes, their names as fields() gives them: any
  // path under .github/ noticed, a deletion's too; a deletion has nothing else to read. A name that isn't UTF-8 can't
  // be given back to git, so its file is listed as not reviewed, once per name. The other paths are kept and a binary's
  // bytes read; gives back the lines the files add. A rename's old name that isn't UTF-8 is left out of its pathspec,
  // so the file reads in full.
  function readFiles(files, deleted, { rev, commit, patch, parents }) {
    const gone = new Set(deleted); const added = [];
    for (const file of files) {
      if ([file.old, file.path].some((p) => p && p.startsWith('.github/'))) material.touchesGithub = true;
      if (gone.has(file.path)) continue;
      const name = utf8(file.path);
      if (name === null) {
        const shown = Buffer.from(file.path, 'latin1').toString();
        if (!unreadable.has(file.path)) material.notReviewed.push({ path: shown, commit, why: 'unreadable name' });
        unreadable.add(file.path);
        continue;
      }
      paths.add(name);
      const diff = file.binary ? { lines: [], binary: true }
        : addedLines(git([...patch, '--', ...spec(name, file.old && utf8(file.old))]), parents);
      if (diff.binary) readBinary(name, rev, commit);
      for (const { line, text } of diff.lines) added.push({ path: name, line, text, commit });
    }
    return added;
  }

  return { readFiles, paths };
}

/**
 * Reads the PR's commits from `baseSha`, main's last commit when the run started (so main's commits merged into the
 * branch are never read), to `headSha`, with a runner from makeGit. @returns {Material}
 */
function collect({ git, baseSha, headSha, pr }) {
  const material = { scope: 'pr', pr: { number: pr.number, title: pr.title, body: pr.body ?? '', branch: pr.headRef ?? '' },
    commits: [], lines: [], paths: [], images: [], notReviewed: [], touchesGithub: false };
  const { readFiles, paths } = makeReader(git, material);
  const names = (args) => fields(git(args, { buffer: true }));

  const range = `${baseSha}...${headSha}`;
  material.lines = readFiles(numstat(git(['diff', '--numstat', '-z', '-M', range], { buffer: true })),
    names(['diff', '--name-only', '-z', '-M', '--diff-filter=D', range]),
    { rev: headSha, commit: null, patch: ['diff', '-M', ...PATCH, range], parents: 1 });
  const texts = new Set(material.lines.map((l) => l.text));

  for (const sha of git(['rev-list', '--reverse', `${baseSha}..${headSha}`]).split('\n').filter(Boolean)) {
    const [full, parentShas, an, ae, cn, ce, ...message] =
      git(['show', '-s', '--format=%H%x00%P%x00%an%x00%ae%x00%cn%x00%ce%x00%B', sha]).split('\0');
    const parents = parentShas.split(' ').filter(Boolean).length;
    const short = full.slice(0, 7);
    material.commits.push({ sha: full, short, merge: parents > 1, author: { name: an, email: ae },
      committer: { name: cn, email: ce }, message: message.join('\0').replace(/\n+$/, '') });
    const added = parents > 1
      ? readFiles(names(['show', '--cc', '--format=', '--name-only', '-z', sha]).map((p) => ({ path: p, old: null })),
        names(['show', '--cc', '--format=', '--name-only', '-z', '--diff-filter=D', sha]),
        { rev: sha, commit: short, patch: ['show', '--cc', '--format=', ...PATCH, sha], parents })
      : readFiles(numstat(git(['show', '--numstat', '-z', '-M', '--format=', sha], { buffer: true })),
        names(['show', '--name-only', '-z', '-M', '--diff-filter=D', '--format=', sha]),
        { rev: sha, commit: short, patch: ['show', '--format=', ...PATCH, '-M', sha], parents: 1 });
    for (const line of added) {   // one entry per text the end result doesn't add, from the first commit adding it
      if (!texts.has(line.text)) material.lines.push(line);
      texts.add(line.text);
    }
  }
  material.paths = [...paths].sort();
  return material;
}

const NO_PR = () => ({ number: null, title: '', body: '', branch: '' });

/**
 * Reads every file of `sha` as the end result has it, for Check main: the diff from the empty tree lists each as added.
 * Its lines are numbered from 1 with commit null. @returns {Material}
 */
function collectTree({ git, sha }) {
  const material = { scope: 'tree', pr: NO_PR(), commits: [], lines: [], paths: [], images: [], notReviewed: [],
    touchesGithub: false };
  const { readFiles, paths } = makeReader(git, material);
  const empty = git(['hash-object', '-t', 'tree', '/dev/null']).trim();
  material.lines = readFiles(numstat(git(['diff', '--numstat', '-z', '-M', empty, sha], { buffer: true })), [],
    { rev: sha, commit: null, patch: ['diff', '-M', ...PATCH, empty, sha], parents: 1 });
  material.paths = [...paths].sort();
  return material;
}

/**
 * Reads what each merge into main changed, for Check main: `git diff -M <sha>^1 <sha>`, against its first parent. Each
 * merge's added lines are kept, none dropped as a repeat of another's, tagged with its short SHA and numbered in its
 * version; `title` stands for its message. Each merge gets its own reader, so a binary or an image shows under every
 * merge that changes it: each merge has its own status, and must not pass with its version unread. @returns {Material}
 */
function collectMerges({ git, merges }) {
  const material = { scope: 'merges', pr: NO_PR(), commits: [], lines: [], paths: [], images: [], notReviewed: [],
    touchesGithub: false };
  const paths = new Set();
  const names = (args) => fields(git(args, { buffer: true }));
  for (const { sha, title } of merges) {
    const reader = makeReader(git, material);
    const short = sha.slice(0, 7); const range = [`${sha}^1`, sha];
    material.commits.push({ sha, short, merge: true, author: null, committer: null, message: title });
    material.lines.push(...reader.readFiles(numstat(git(['diff', '--numstat', '-z', '-M', ...range], { buffer: true })),
      names(['diff', '--name-only', '-z', '-M', '--diff-filter=D', ...range]),
      { rev: sha, commit: short, patch: ['diff', '-M', ...PATCH, ...range], parents: 1 }));
    for (const p of reader.paths) paths.add(p);
  }
  material.paths = [...paths].sort();
  return material;
}

module.exports = { makeGit, collect, collectTree, collectMerges };
