'use strict';
// SECURITY.md's "What leaves the machine" against the code (note 920), both ways: every host the shipped files name is
// in that section, and every host in its tables of what the code connects to and of names it never connects to is
// still in the shipped code, its Markdown aside, so the list can't go stale unseen. Shipped: what the .vsix holds but
// SECURITY.md itself, Agentic Works Audio and the installer. A host counts when it is written as a URL, a quoted name
// or in a regular expression; a line that is only a comment doesn't count, nor do the names kept for examples
// (example.com, .example, .invalid, .test, localhost). Hosts made at run time from settings, such as a Jira site or a
// company's gateway, are in no file: the section lists those from reading the code.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const OWN = 'What its own code connects to';
const NEVER = 'Named in the code, never connected to';

const URL_HOST = /\b(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
const TEMPLATE_HOST = /\b(?:https?|wss?):\/\/\$\{[^}]*\}((?:\.[a-z0-9-]+)+)/gi;   // https://${site}.atlassian.net
const QUOTED_HOST = /['"`]((?:[a-z0-9-]+\.)+(?:com|net|org|io|ai|cloud|dev|app|co|us|gov|edu))['"`]/gi;
const ESCAPED_HOST = /(?<![\w\\.-])((?:[a-z0-9-]+\\\.)+(?:com|net|org|io|ai|cloud|dev|app|co|us|gov|edu))(?![\w-])/gi;
const COMMENT = /^\s*(\/\/|\/\*|\*|#|<!--)/;
const EXAMPLE = /(^|\.)(example\.(com|net|org)|example|invalid|test|localhost)$|^localhost$|^127\.|^0\.0\.0\.0$/;
const SKIPPED = new RegExp([
  '(^|/)(test|docs|node_modules)/', '^(scripts|parts/[^/]+/scripts|site|\\.github|\\.superpowers)/',
  '(^|/)(Makefile|package-lock\\.json|LICENSE[^/]*|\\.gitignore|\\.vscodeignore)$', '^SECURITY\\.md$',
].join('|'));

/** The hosts `line` names, lowercased, examples left out; none when it is only a comment. */
function hostsIn(line) {
  if (COMMENT.test(line)) return [];
  const found = [
    ...[...line.matchAll(URL_HOST)].map((m) => m[1]),
    ...[...line.matchAll(TEMPLATE_HOST)].map((m) => `*${m[1]}`),
    ...[...line.matchAll(QUOTED_HOST)].map((m) => m[1]),
    ...[...line.matchAll(ESCAPED_HOST)].map((m) => m[1].replace(/\\\./g, '.')),
  ];
  return [...new Set(found.map((h) => h.toLowerCase()))].filter((h) => !EXAMPLE.test(h));
}

/** The shipped files' text, by name: tracked text files, less what no .vsix holds (tests, docs, build scripts, the site
 *  with its copy of the installer). */
function shipped() {
  const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
  const out = new Map();
  for (const f of ls.stdout.split('\0').filter((n) => n && !SKIPPED.test(n))) {
    const bytes = fs.readFileSync(path.join(root, f));
    if (!bytes.includes(0)) out.set(f, bytes.toString('utf8'));
  }
  return out;
}

/** SECURITY.md's "What leaves the machine": every host written in it as code (`host`), and the hosts in the first
 *  column of a subsection's table. */
function securityList() {
  const text = fs.readFileSync(path.join(root, 'SECURITY.md'), 'utf8');
  const section = text.split(/^## /m).find((s) => s.startsWith('What leaves the machine\n')) || '';
  const hostsOf = (s) => [...s.matchAll(/`(\*?\.?[a-z0-9-]+(?:\.[a-z0-9-]+)+)`/gi)].map((m) => m[1].toLowerCase());
  const table = (title) => {
    const sub = section.split(/^### /m).find((s) => s.startsWith(`${title}\n`)) || '';
    const rows = sub.split('\n').filter((l) => l.startsWith('|') && !/^\|\s*-/.test(l)).slice(1);
    return rows.flatMap((row) => hostsOf(row.split('|')[1]));
  };
  return { section, all: new Set(hostsOf(section)), table };
}

test('the scan finds a host however the code writes it, and skips comments and examples', () => {
  const cases = {
    "const U = 'https://api.github.com/graphql';": ['api.github.com'],
    "res = await request({ hostname: 'api.anthropic.com', path: '/x' });": ['api.anthropic.com'],
    'if (/^https:\\/\\/auth\\.openai\\.com\\//.test(u)) open(u);': ['auth.openai.com'],
    'const base = `https://${site}.atlassian.net/rest`;': ['*.atlassian.net'],
    "img-src https://github.com https://*.githubusercontent.com": ['github.com'],
    '// see https://unicode.org/reports': [],
    '   * https://prosemirror.net/docs': [],
    "const G = 'https://gateway.example.com/v1', X = 'https://x.invalid';": [],
    "const F = 'install.sh', P = 'parts/agents';": [],
  };
  for (const [line, want] of Object.entries(cases)) assert.deepStrictEqual(hostsIn(line), want, line);
});

test("every host the shipped files name is in SECURITY.md's What leaves the machine", () => {
  const files = shipped();
  assert.ok(files.has('src/extension.js') && files.has('installer/agentic-works-install.sh')
    && [...files.keys()].some((f) => f.startsWith('parts/agents/audio/')), 'the scan sees the code');
  assert.ok(![...files.keys()].some((f) => f.startsWith('test/') || f.includes('/docs/') || f.startsWith('site/')),
    'tests, docs and the site are no code');
  const { section, all } = securityList();
  assert.ok(section, 'SECURITY.md has a section "What leaves the machine"');
  const covered = (h) => all.has(h) || [...all].some((l) => l.startsWith('*.') && h.endsWith(l.slice(1)));
  const missing = new Map();
  for (const [f, text] of files) {
    text.split('\n').forEach((line, i) => {
      for (const h of hostsIn(line)) if (!covered(h) && !missing.has(h)) missing.set(h, `${f}:${i + 1}`);
    });
  }
  assert.deepStrictEqual([...missing].map(([h, at]) => `${h} (${at})`), [], "SECURITY.md's What leaves the machine "
    + `doesn't list these: add each to "${OWN}", to "${NEVER}", or where it belongs`);
});

test("every host in its tables of what the code connects to and never connects to is still in the code", () => {
  const text = [...shipped()].filter(([f]) => !f.endsWith('.md')).map(([, t]) => t).join('\n');
  const { table } = securityList();
  const named = (h) => {
    const bare = h.replace(/^\*\./, '');
    return text.includes(bare) || text.includes(bare.replace(/\./g, '\\.'));
  };
  for (const title of [OWN, NEVER]) {
    const hosts = table(title);
    assert.ok(hosts.length >= 5, `SECURITY.md has a table "${title}"`);
    assert.deepStrictEqual(hosts.filter((h) => !named(h)), [], `"${title}" lists hosts no shipped file names any more`);
  }
});
