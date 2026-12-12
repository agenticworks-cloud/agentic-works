'use strict';
// The dependency audit (note 118), run by .github/workflows/dependency-audit.yml on every PR into main: npm audit for
// each package-lock.json at the PR's head and at its base, compared by compare.js. It fails only on a high or critical
// advisory the PR adds, or when an audit can't run; the rest goes in the job's summary.
//
// The head is HEAD: on a PR, the merge commit GitHub makes, which the checkout fetches with its two parents. The base
// is its first parent, main as the PR would merge into it, unless AUDIT_BASE names another commit. Each lockfile, and
// the package.json beside it, are read from git and written to a folder of their own outside the repo, and npm audits
// them from the lockfile alone, so nothing is installed, no script runs, and no .npmrc the PR adds steers npm.
//
// By hand, from a checkout: AUDIT_BASE=main node .github/dependency-audit/audit.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { parseAudit, findingsOf, compare, blocks, summaryOf, logOf, plain } = require('./compare');

const REGISTRY = 'https://registry.npmjs.org/';
const LOCKFILE = /(?:^|\/)package-lock\.json$/;

/** git in `cwd`: what it printed, as a Buffer; it throws when git fails. */
const gitIn = (cwd) => (args) => execFileSync('git', args,
  { cwd, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });

/**
 * What `npm audit --json` printed for the lockfile in `dir`, from the lockfile alone. The registry and the dependency
 * types are on the command line and `dir` is npm's prefix, so no config but the runner's own reaches it. npm exits 1
 * both when it finds advisories and when it fails, so its exit isn't read; two minutes, then it's stopped.
 */
function npmAudit(dir) {
  const r = spawnSync('npm', ['audit', '--package-lock-only', '--json', `--registry=${REGISTRY}`, `--prefix=${dir}`,
    '--include=dev', '--include=optional', '--include=peer'], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28,
    timeout: 120000 });
  return r.stdout || '';
}

/** Each file at `rev`, its path to its blob. */
function filesAt(git, rev) {
  const files = new Map();
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', rev]).toString('utf8').split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const [, type, sha] = entry.slice(0, tab).split(' ');
    if (type === 'blob') files.set(entry.slice(tab + 1), sha);
  }
  return files;
}

/** npm's output for `lock` and `pkg` (blobs; `pkg` may be absent), in a folder of their own, removed after. */
function auditBlobs(git, npm, lock, pkg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-audit-'));
  try {
    fs.writeFileSync(path.join(dir, 'package-lock.json'), git(['cat-file', 'blob', lock]));
    if (pkg) fs.writeFileSync(path.join(dir, 'package.json'), git(['cat-file', 'blob', pkg]));
    return npm(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The commit to compare HEAD with: AUDIT_BASE's, or HEAD's first parent when HEAD is a merge commit. */
function baseOf(git, env) {
  if (env.AUDIT_BASE) {
    try {
      const rev = `${env.AUDIT_BASE}^{commit}`;
      return { base: git(['rev-parse', '--verify', '--end-of-options', rev]).toString().trim() };
    } catch {
      return { error: `AUDIT_BASE, ${plain(env.AUDIT_BASE)}, isn't a commit here.` };
    }
  }
  const parents = git(['rev-list', '--parents', '-n', '1', 'HEAD']).toString().trim().split(' ').slice(1);
  if (parents.length === 2) return { base: parents[0] };
  return { error: `HEAD has ${parents.length} parent${parents.length === 1 ? '' : 's'}, where a PR's merge commit has `
    + '2. Set AUDIT_BASE to the commit to compare it with.' };
}

/**
 * The audit: each package-lock.json at HEAD, audited there and at the base, compared. Logs a line each, appends the
 * summary to GITHUB_STEP_SUMMARY when it's set, and returns { exitCode }: 1 when the PR adds a high or critical
 * advisory or an audit couldn't run, else 0. A lockfile the PR leaves alone, package.json and all, is audited once.
 */
function runAudit(env = process.env,
  { cwd = process.cwd(), git = gitIn(cwd), npm = npmAudit, log = console.log } = {}) {
  const { base, error } = baseOf(git, env);
  if (error) {
    log(`Dependency audit can't run: ${error}`);
    return { exitCode: 1 };
  }
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']).toString().trim();
  const atHead = filesAt(git, head);
  const atBase = filesAt(git, base);
  const lockfiles = [...atHead.keys()].filter((file) => LOCKFILE.test(file)).sort();
  const results = new Map();
  const audit = (files, file) => {
    const lock = files.get(file);
    const pkg = files.get(path.posix.join(path.posix.dirname(file), 'package.json'));
    const key = `${lock} ${pkg ?? ''}`;
    if (!results.has(key)) results.set(key, parseAudit(auditBlobs(git, npm, lock, pkg)));
    return results.get(key);
  };
  const found = { base: [], head: [] };
  const failures = [];
  const audited = [];
  for (const file of lockfiles) {
    const sides = { head: audit(atHead, file), base: atBase.has(file) ? audit(atBase, file) : null };
    const failed = ['head', 'base'].filter((side) => sides[side]?.error);
    for (const side of failed) failures.push({ lockfile: file, side, error: sides[side].error });
    if (failed.length) continue;
    const headFindings = findingsOf(sides.head.report, file);
    const baseFindings = sides.base ? findingsOf(sides.base.report, file) : [];
    found.head.push(...headFindings);
    found.base.push(...baseFindings);
    audited.push(`Audited ${plain(file)}: ${headFindings.length} at the head, `
      + `${sides.base ? `${baseFindings.length} at the base` : 'not at the base'}.`);
  }
  const { added, existing } = compare(found.base, found.head);
  const facts = { base, head, lockfiles: lockfiles.length, added, existing, failures };
  const [first, ...rest] = logOf(facts);
  for (const line of [first, ...audited, ...rest]) log(line);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, summaryOf(facts));
  return { exitCode: failures.length || added.some(blocks) ? 1 : 0 };
}

function main() {
  try {
    process.exitCode = runAudit().exitCode;
  } catch (err) {
    console.log(`Dependency audit failed: ${plain(err.message)}`);
    process.exitCode = 1;
  }
}

module.exports = { runAudit };

if (require.main === module) main();
