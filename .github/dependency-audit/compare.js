'use strict';
// The dependency audit's comparison (note 118): npm audit's report for one package-lock.json read into findings, one
// for each advisory on each package, then the PR's head compared with its base. Only a high or critical advisory the
// head adds fails the check; the rest, and what the base already has, are listed in the job's summary. Built-ins only:
// it runs, and its tests run, without node_modules.

const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info'];
const BLOCKING = new Set(['critical', 'high']);
const ADVISORY = /^https:\/\/github\.com\/advisories\/(GHSA(?:-[0-9a-z]{4}){3})$/;

/** `text` with its control characters and line separators as spaces, so it can't start or break a line. */
const plain = (text) => String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ');

/**
 * `text` for a markdown table cell or list item: plain, and every character escaped that could end a cell, open a link,
 * an image, HTML, a code span or emphasis, or start an escape or an entity.
 */
const cell = (text) => plain(text).replace(/[\\|<>[\]`*_~&]/g, '\\$&');

/** The first line of npm's words, cut at 300 characters. */
const firstLine = (text) => String(text).split('\n')[0].slice(0, 300);

/**
 * What `npm audit --json` printed, read: `{ report }`, or `{ error }` when npm failed (it says why), or printed no JSON
 * or JSON that isn't an audit report. npm exits 1 both when it finds advisories and when it fails, so only this tells.
 */
function parseAudit(text) {
  let json;
  try { json = JSON.parse(text); } catch { return { error: 'npm audit printed no JSON' }; }
  if (json && typeof json === 'object' && 'error' in json) {
    const e = json.error;
    const words = typeof e === 'string' ? e : [e?.code, e?.summary || json.message].filter(Boolean).join(': ');
    return { error: firstLine(words) || 'npm audit failed' };
  }
  const v = json?.vulnerabilities;
  if (json?.auditReportVersion !== 2 || !v || typeof v !== 'object' || Array.isArray(v)) {
    return { error: 'npm audit printed something other than an audit report' };
  }
  return { report: json };
}

const rank = (severity) => (SEVERITIES.includes(severity) ? SEVERITIES.indexOf(severity) : SEVERITIES.length);
/** A finding is the same at the base and at the head when its lockfile, package and advisory are. */
const keyOf = (f) => JSON.stringify([f.lockfile, f.package, f.url || f.source || f.title]);
const by = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
const order = (a, b) => rank(a.severity) - rank(b.severity) || by(a.lockfile, b.lockfile) || by(a.package, b.package)
  || by(keyOf(a), keyOf(b));
const sorted = (findings) => [...findings].sort(order);

/**
 * The report's findings for `lockfile`, most severe first: each advisory on each package once, with the advisory's own
 * severity (a package's own is its worst, through its dependencies too). A `via` that is a name, a package vulnerable
 * only through another, is left out: that package's own entry has the advisory.
 */
function findingsOf(report, lockfile) {
  const seen = new Map();
  for (const entry of Object.values(report.vulnerabilities)) {
    for (const via of entry?.via ?? []) {
      if (!via || typeof via !== 'object') continue;
      const finding = {
        lockfile,
        package: String(via.dependency || via.name || entry.name),
        severity: SEVERITIES.includes(via.severity) ? via.severity : 'unknown',
        title: String(via.title ?? ''),
        url: String(via.url ?? ''),
        source: String(via.source ?? ''),
      };
      seen.set(keyOf(finding), finding);
    }
  }
  return sorted(seen.values());
}

/** The head's findings the base doesn't have (`added`), and those it does (`existing`). */
function compare(base, head) {
  const before = new Set(base.map(keyOf));
  return {
    added: sorted(head.filter((f) => !before.has(keyOf(f)))),
    existing: sorted(head.filter((f) => before.has(keyOf(f)))),
  };
}

/** Whether a finding the PR adds fails the check: a high or critical advisory. */
const blocks = (finding) => BLOCKING.has(finding.severity);

const short = (sha) => String(sha).slice(0, 7);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lockfilesOf = (n) => plural(n, 'package-lock.json file', 'package-lock.json files');
const adds = (n) => `the PR adds ${plural(n, 'high or critical advisory', 'high or critical advisories')}`;
const ghsa = (f) => ADVISORY.exec(f.url)?.[1];

/** The advisory as markdown: its GHSA id, linking to github.com/advisories, else its URL or number; its title. */
function advisory(f) {
  const id = ghsa(f);
  return `${id ? `[${id}](${f.url})` : cell(f.url || f.source)} ${cell(f.title)}`;
}

function table(findings) {
  return ['| Severity | Package | Lockfile | Advisory |', '| --- | --- | --- | --- |',
    ...findings.map((f) => `| ${cell(f.severity)} | ${cell(f.package)} | ${cell(f.lockfile)} | ${advisory(f)} |`)];
}

/**
 * The job's summary, in markdown: the audits that couldn't run, the high and critical advisories the PR adds, or that
 * it adds none; the rest it adds; the base's, folded. `failures` are `{ lockfile, side: 'base' | 'head', error }`.
 */
function summaryOf({ base, head, lockfiles, added, existing, failures }) {
  const blocking = added.filter(blocks);
  const lower = added.filter((f) => !blocks(f));
  const lines = ['## Dependency audit', '',
    `npm audit of ${lockfilesOf(lockfiles)}, at the PR's head (${short(head)}) and at its base (${short(base)}).`, ''];
  if (failures.length) {
    lines.push(`### Fails: ${plural(failures.length, "audit couldn't", "audits couldn't")} run; run the job again`, '',
      ...failures.map((f) => `- ${cell(f.lockfile)} at the ${f.side}: ${cell(f.error)}`), '');
  }
  if (blocking.length) {
    lines.push(`### Fails: ${adds(blocking.length)}`, '', ...table(blocking), '');
  } else if (!failures.length) {
    lines.push('### Passes: the PR adds no high or critical advisory', '');
  }
  if (lower.length) lines.push(`### Added below high: ${lower.length}, not failing the check`, '', ...table(lower), '');
  if (existing.length) {
    lines.push(`<details><summary>Already in the base: ${existing.length}, not failing the check</summary>`, '',
      ...table(existing), '', '</details>', '');
  }
  return lines.join('\n');
}

/**
 * The job's log, a line each: what fails the check, then counts. Every line starts with words of its own, and what the
 * PR or npm wrote is plain, so nothing they wrote can start a line, where the runner would read it as a command.
 */
function logOf({ base, head, lockfiles, added, existing, failures }) {
  const blocking = added.filter(blocks);
  const lines = [
    `Dependency audit of ${lockfilesOf(lockfiles)}, the head ${short(head)} against its base ${short(base)}.`];
  for (const f of failures) {
    const words = plain(f.error).replace(/\.$/, '');
    lines.push(`Couldn't audit ${plain(f.lockfile)} at the ${f.side}: ${words}. Run the job again.`);
  }
  if (blocking.length) {
    lines.push(`Fails: ${adds(blocking.length)}:`);
    for (const f of blocking) {
      lines.push(`  ${f.severity} ${plain(f.package)} in ${plain(f.lockfile)}: ${plain(ghsa(f) || f.url || f.source)} `
        + plain(f.title));
    }
  } else if (!failures.length) {
    lines.push('Passes: the PR adds no high or critical advisory.');
  }
  lines.push(`Not failing: ${added.length - blocking.length} added below high, ${existing.length} already in the base. `
    + "The job's summary lists them.");
  return lines;
}

module.exports = { SEVERITIES, parseAudit, findingsOf, compare, blocks, summaryOf, logOf, cell, plain };
