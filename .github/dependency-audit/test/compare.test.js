'use strict';
// compare.js over saved npm audit outputs, in audits/: what npm 11 printed for `npm audit --package-lock-only --json`
// against the public registry. base.json audits a lockfile holding cross-spawn@7.0.3; head.json adds request@2.88.2,
// form-data@2.3.3 and tough-cookie@2.5.0 to it; moderate.json adds tough-cookie@2.5.0 alone; clean.json holds two
// packages with no advisory. unreachable.json is what npm prints when the registry can't be reached, no-lockfile.json
// when the lockfile can't be read.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseAudit, findingsOf, compare, blocks, summaryOf, logOf, cell, plain } = require('../compare');

const saved = (name) => fs.readFileSync(path.join(__dirname, 'audits', `${name}.json`), 'utf8');
const LOCK = 'parts/x/package-lock.json';
const findings = (name, lockfile = LOCK) => findingsOf(parseAudit(saved(name)).report, lockfile);
const GHSA = (id) => `https://github.com/advisories/${id}`;
const BASE = 'b'.repeat(40);
const HEAD = 'h'.repeat(40);

test("an audit report is read; npm's errors, and anything that isn't a report, are not", () => {
  for (const name of ['base', 'head', 'moderate', 'clean']) {
    const read = parseAudit(saved(name));
    assert.strictEqual(read.error, undefined, name);
    assert.strictEqual(read.report.auditReportVersion, 2, name);
  }
  assert.strictEqual(parseAudit(saved('unreachable')).error,
    'request to http://127.0.0.1:9/-/npm/v1/security/advisories/bulk failed, reason: connect ECONNREFUSED 127.0.0.1:9');
  assert.strictEqual(parseAudit(saved('no-lockfile')).error, 'ENOLOCK: This command requires an existing lockfile.');
  for (const text of ['', 'npm ERR! something', '{ "auditReportVersion": 2,']) {
    assert.strictEqual(parseAudit(text).error, 'npm audit printed no JSON', JSON.stringify(text));
  }
  for (const text of ['null', '[]', '{}', '{"auditReportVersion":1,"advisories":{}}',
    '{"auditReportVersion":2,"vulnerabilities":[]}', '{"auditReportVersion":2}']) {
    assert.strictEqual(parseAudit(text).error, 'npm audit printed something other than an audit report', text);
  }
  assert.strictEqual(parseAudit(JSON.stringify({ error: {} })).error, 'npm audit failed', 'an error with no words');
  assert.strictEqual(parseAudit(JSON.stringify({ error: { summary: `${'x'.repeat(400)}\nmore` } })).error,
    'x'.repeat(300), "an error's first line, cut at 300 characters");
});

test('the findings: each advisory on each package, with its own severity; a package vulnerable only through another '
  + 'is left out', () => {
  const head = findings('head');
  assert.deepStrictEqual(head.map((f) => [f.severity, f.package, f.url]), [
    ['critical', 'cross-spawn', GHSA('GHSA-ghv9-86vm-4v8m')],
    ['critical', 'form-data', GHSA('GHSA-fjxv-7rqg-78g4')],
    ['high', 'cross-spawn', GHSA('GHSA-3xgq-45jj-v275')],
    ['high', 'cross-spawn', GHSA('GHSA-w3gc-668g-rf8f')],
    ['high', 'form-data', GHSA('GHSA-hmw2-7cc7-3qxx')],
    ['moderate', 'request', GHSA('GHSA-p8p7-x288-28g6')], // its own; its critical is form-data's
    ['moderate', 'tough-cookie', GHSA('GHSA-72xf-g2v4-qvf3')],
  ]);
  assert.ok(head.every((f) => f.lockfile === LOCK));
  assert.strictEqual(head[1].title, 'form-data uses unsafe random function in form-data for choosing boundary');
  assert.deepStrictEqual(findings('clean'), []);
});

test('the same advisory on the same package is one finding', () => {
  const report = JSON.parse(saved('base'));
  const entry = report.vulnerabilities['cross-spawn'];
  entry.via = [...entry.via, ...entry.via];
  assert.strictEqual(findingsOf(report, LOCK).length, 3);
});

test('the comparison: what the head adds, and what the base already had', () => {
  const { added, existing } = compare(findings('base'), findings('head'));
  assert.deepStrictEqual(added.map((f) => [f.severity, f.package]),
    [['critical', 'form-data'], ['high', 'form-data'], ['moderate', 'request'], ['moderate', 'tough-cookie']]);
  assert.deepStrictEqual(existing.map((f) => [f.severity, f.package]),
    [['critical', 'cross-spawn'], ['high', 'cross-spawn'], ['high', 'cross-spawn']]);
  assert.deepStrictEqual(added.filter(blocks).map((f) => [f.severity, f.package]),
    [['critical', 'form-data'], ['high', 'form-data']]);
});

test('an advisory the base has in one lockfile is still added in another', () => {
  const base = findings('base', 'a/package-lock.json');
  const { added, existing } = compare(base, [...base, ...findings('base', 'b/package-lock.json')]);
  assert.deepStrictEqual(added.map((f) => f.lockfile), Array(3).fill('b/package-lock.json'));
  assert.deepStrictEqual(existing.map((f) => f.lockfile), Array(3).fill('a/package-lock.json'));
});

test('an advisory the head fixes is in neither list', () => {
  const { added, existing } = compare(findings('head'), findings('base'));
  assert.deepStrictEqual(added, []);
  assert.deepStrictEqual(existing.map((f) => f.package), ['cross-spawn', 'cross-spawn', 'cross-spawn']);
});

test('only a high or critical advisory blocks', () => {
  const severities = ['critical', 'high', 'moderate', 'low', 'info', 'unknown'];
  assert.deepStrictEqual(severities.map((severity) => blocks({ severity })), [true, true, false, false, false, false]);
});

test("the summary: what fails the check, then what's added below high, then the base's, folded", () => {
  const { added, existing } = compare(findings('base'), findings('head'));
  const text = summaryOf({ base: BASE, head: HEAD, lockfiles: 2, added, existing, failures: [] });
  const row = (severity, pkg, id, title) =>
    `| ${severity} | ${pkg} | parts/x/package-lock.json | [${id}](${GHSA(id)}) ${title} |`;
  const header = ['| Severity | Package | Lockfile | Advisory |', '| --- | --- | --- | --- |'];
  assert.strictEqual(text, [
    '## Dependency audit',
    '',
    "npm audit of 2 package-lock.json files, at the PR's head (hhhhhhh) and at its base (bbbbbbb).",
    '',
    '### Fails: the PR adds 2 high or critical advisories',
    '',
    ...header,
    row('critical', 'form-data', 'GHSA-fjxv-7rqg-78g4',
      'form-data uses unsafe random function in form-data for choosing boundary'),
    row('high', 'form-data', 'GHSA-hmw2-7cc7-3qxx',
      'form-data: CRLF injection in form-data via unescaped multipart field names and filenames'),
    '',
    '### Added below high: 2, not failing the check',
    '',
    ...header,
    row('moderate', 'request', 'GHSA-p8p7-x288-28g6', 'Server-Side Request Forgery in Request'),
    row('moderate', 'tough-cookie', 'GHSA-72xf-g2v4-qvf3', 'tough-cookie Prototype Pollution vulnerability'),
    '',
    '<details><summary>Already in the base: 3, not failing the check</summary>',
    '',
    ...header,
    row('critical', 'cross-spawn', 'GHSA-ghv9-86vm-4v8m',
      'cross-spawn: Command injection on Windows when spawning batch files'),
    row('high', 'cross-spawn', 'GHSA-3xgq-45jj-v275', 'Regular Expression Denial of Service (ReDoS) in cross-spawn'),
    row('high', 'cross-spawn', 'GHSA-w3gc-668g-rf8f',
      'cross-spawn: Command injection on Windows when the command is not a plain program name or path'),
    '',
    '</details>',
    '',
  ].join('\n'));
});

test('the summary when the PR adds no high or critical advisory, and one lockfile', () => {
  const { added, existing } = compare(findings('base'), findings('moderate'));
  const text = summaryOf({ base: BASE, head: HEAD, lockfiles: 1, added, existing, failures: [] });
  assert.match(text, /^npm audit of 1 package-lock\.json file, at/m);
  assert.match(text, /^### Passes: the PR adds no high or critical advisory$/m);
  assert.doesNotMatch(text, /Fails/);
  assert.match(text, /^### Added below high: 1, not failing the check$/m);
  assert.match(text, /^<details><summary>Already in the base: 3, not failing the check<\/summary>$/m);
});

test('the summary leaves out the lists that are empty', () => {
  const text = summaryOf({ base: BASE, head: HEAD, lockfiles: 9, added: [], existing: [], failures: [] });
  assert.strictEqual(text.split('\n').filter((l) => l.startsWith('#')).join('\n'),
    '## Dependency audit\n### Passes: the PR adds no high or critical advisory');
  assert.doesNotMatch(text, /\|/);
});

test("the summary when an audit couldn't run: the check fails, and says to run it again", () => {
  const text = summaryOf({ base: BASE, head: HEAD, lockfiles: 2, added: [], existing: [], failures: [
    { lockfile: LOCK, side: 'head', error: 'ENOLOCK: This command requires an existing lockfile.' },
    { lockfile: 'package-lock.json', side: 'base', error: 'request to x failed' }] });
  assert.ok(text.includes([
    "### Fails: 2 audits couldn't run; run the job again",
    '',
    '- parts/x/package-lock.json at the head: ENOLOCK: This command requires an existing lockfile.',
    '- package-lock.json at the base: request to x failed',
    ''].join('\n')), text);
  assert.doesNotMatch(text, /Passes/);
});

test('the summary escapes what the PR and the registry wrote, so neither can break a row or add a link', () => {
  const lockfile = 'a|b<img src=x>[c](https://example.com)`d`*e*_f_~g~&amp;\\h\ni\tj/package-lock.json';
  assert.strictEqual(cell(lockfile),
    'a\\|b\\<img src=x\\>\\[c\\](https://example.com)\\`d\\`\\*e\\*\\_f\\_\\~g\\~\\&amp;\\\\h i j/package-lock.json');
  const finding = { lockfile, package: 'p|q', severity: 'high', title: 'T | <b>', url: 'https://example.com/x' };
  const text = summaryOf({ base: BASE, head: HEAD, lockfiles: 1, added: [finding], existing: [], failures: [
    { lockfile, side: 'head', error: 'bad\n| x |' }] });
  const rows = text.split('\n').filter((l) => l.startsWith('| high'));
  assert.strictEqual(rows.length, 1, 'one row, the newline taken out');
  assert.strictEqual(rows[0].replace(/\\\\|\\\|/g, '').split('|').length - 1, 5, 'five unescaped pipes: four cells');
  assert.ok(rows[0].endsWith('| https://example.com/x T \\| \\<b\\> |'), 'a URL not on github.com/advisories: no link');
  assert.ok(text.includes(`- ${cell(lockfile)} at the head: bad \\| x \\|\n`), text);
});

test("the log: the advisories that fail the check, then counts; no line starts with what the PR wrote", () => {
  const { added, existing } = compare(findings('base'), findings('head'));
  assert.deepStrictEqual(logOf({ base: BASE, head: HEAD, lockfiles: 2, added, existing, failures: [] }), [
    'Dependency audit of 2 package-lock.json files, the head hhhhhhh against its base bbbbbbb.',
    'Fails: the PR adds 2 high or critical advisories:',
    '  critical form-data in parts/x/package-lock.json: GHSA-fjxv-7rqg-78g4 form-data uses unsafe random function in '
      + 'form-data for choosing boundary',
    '  high form-data in parts/x/package-lock.json: GHSA-hmw2-7cc7-3qxx form-data: CRLF injection in form-data via '
      + 'unescaped multipart field names and filenames',
    'Not failing: 2 added below high, 3 already in the base. The job\'s summary lists them.',
  ]);
  const passing = logOf({ base: BASE, head: HEAD, lockfiles: 1, added: [], existing: [], failures: [] });
  assert.deepStrictEqual(passing.slice(1), ['Passes: the PR adds no high or critical advisory.',
    'Not failing: 0 added below high, 0 already in the base. The job\'s summary lists them.']);
  const lockfile = '::error::x\n::warning::y/package-lock.json';
  const failing = logOf({ base: BASE, head: HEAD, lockfiles: 1, failures: [{ lockfile, side: 'base', error: 'e\n::x' }],
    added: [{ lockfile, package: '::p', severity: 'high', title: 't\n::t', url: '\n::u' }], existing: [] });
  assert.deepStrictEqual(failing.filter((l) => /^\s*::/.test(l)), [], failing.join('\n'));
  assert.ok(failing.includes("Couldn't audit ::error::x ::warning::y/package-lock.json at the base: e ::x. "
    + 'Run the job again.'), failing.join('\n'));
});

test('plain: control characters and line separators become spaces', () => {
  assert.strictEqual(plain('a\nb\r\tc\u0000d\u007fe\u0085f\u2028g\u2029h'), 'a b  c d e f g h');
});

test("a severity npm doesn't use shows as unknown and doesn't block", () => {
  const report = JSON.parse(saved('moderate'));
  report.vulnerabilities['tough-cookie'].via[0].severity = '::error::x';
  const found = findingsOf(report, LOCK);
  assert.deepStrictEqual(found.map((f) => f.severity), ['critical', 'high', 'high', 'unknown']);
  assert.ok(!blocks(found[3]));
});
