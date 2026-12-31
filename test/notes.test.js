'use strict';
// The notes (docs/notes, whose index is note 000): one folder for the whole repo, a number each, a hundred to an area.
// Every number a tracked file gives for a note is a note's, and every link between the repo's Markdown files leads to
// a file and a heading that are there. So a note that was moved or renumbered, or a branch from before one was, fails
// here and not in front of a reader.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const REPO = 'https://github.com/agenticworks-cloud/agentic-works/blob/main/';

// Paths under docs/notes that are made up, a test's own repo's or a drawing's, or in Sean's words from before the notes
// were renumbered (the two "102"): none is a note of this repo's today
const MADE_UP = {
  'parts/agents/test/codeindex_test.py': ['101-relay.md'],
  'parts/agents/test/codeindex_util.py': ['101-relay.md'],
  'parts/agents/test/page.test.js': ['604-deployment-notes.md'],
  'parts/agents/test/secretCheck.test.js': ['110-features.md'],
  'parts/agents/test/sessionStore.test.js': ['129.md', '658.md', '821.md'],
  'parts/repos/test/gitStatus.test.js': ['203.md'],
  'docs/notes/215-agents.changes.md': ['102'],
  'docs/notes/510-repos.design.md': ['203.md'],
  'docs/notes/810-install.installer.md': ['102'],
  'test/verifyRelease.test.js': ['101.md'],
};

const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
// a file deleted or moved and not yet staged is still listed
const FILES = ls.stdout.split('\0').filter((f) => f && fs.existsSync(path.join(root, f)));
const TEXT = new Map();
for (const f of FILES) {
  // the site's installer is a release's own, byte for byte (note 930): the notes it names have that release's numbers
  if (/(^|\/)package-lock\.json$/.test(f) || f === 'site/install') continue;
  const bytes = fs.readFileSync(path.join(root, f));
  if (!bytes.includes(0)) TEXT.set(f, bytes.toString('utf8'));
}
const NOTES = FILES.filter((f) => /^docs\/notes\/[^/]+\.md$/.test(f)).map((f) => path.basename(f));
const NUMBERS = new Set(NOTES.map((n) => n.slice(0, 3)));
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

// ---- the numbers a text gives for notes: "note 210", "notes 210, [211](…) and 212", "(design 410, …)", with a line
// break and a comment's mark between the words or not
const GAP = '(?:[ \\t]*\\n[ \\t]*(?:\\/\\/|\\*|#|>)?[ \\t]*|[ \\t]+)';
const LINK = '(?:\\]\\([^)\\s]*\\))?';
const NUM = `(\\d{3})(?![\\w%])${LINK}(?:'s)?`;
const AND = `(?:,|${GAP}(?:and|or|to|with)|,${GAP}(?:and|or)|${GAP}&|\\/)${GAP}?`;
const NAMED = new RegExp(`\\b(?:notes?|design)${GAP}(?:\\[(?:notes?${GAP})?)?${NUM}`
  + `((?:${AND}\\[?(?:note${GAP})?${NUM.replace('(\\d', '(?:\\d')})*)`, 'gi');
// docs/notes/210, notes/210 or docs/notes/210-agents.purpose.md; <commit>:docs/notes/… is a path of that commit's
const FILE = /(?:(?<![0-9a-f]{7}:)\bdocs\/|(?<![\w./-]))notes\/(\d{3})(?!\d)([a-z0-9.-]*\.md)?/g;

/** The notes `text` names by number: [{ num, at }], and by file: [{ num, at, name }]. */
function named(text) {
  const out = [];
  for (const m of text.matchAll(NAMED)) {
    const more = m[2].replace(/\]\([^)\s]*\)/g, '').match(/(?<!\d)\d{3}(?!\d)/g) || [];
    for (const num of [m[1], ...more]) out.push({ num, at: m.index });
  }
  for (const m of text.matchAll(FILE)) out.push({ num: m[1], at: m.index, name: m[2] ? m[1] + m[2] : null });
  return out;
}

// ---- Markdown: its headings' anchors as GitHub makes them, and its links
/** `text` with its fenced blocks and, unless `ticks`, its `code` blanked, each character for a space. A `code` span
 *  ends in its own paragraph, item or row, so a lone backtick (Ctrl+`) hides nothing after it. */
function prose(text, ticks) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  const blocks = ['']; let fence = null;
  for (const line of text.split(/(?<=\n)/)) {
    const f = line.match(/^\s*(?:>\s*)?(`{3,}|~{3,})/);
    if (fence || f || /^\s*($|[|#>]|([-+*]|\d+[.)])\s)/.test(line)) blocks.push('');
    blocks[blocks.length - 1] += fence || f ? blank(line) : line;
    if (!fence) fence = f && f[1]; else if (f && f[1].startsWith(fence)) fence = null;
  }
  return blocks.map((b) => (ticks ? b : b.replace(/(?<!`)(`+)(?!`)[^]*?(?<!`)\1(?!`)/g, blank))).join('');
}

function anchorsOf(text) {
  const seen = new Map(), out = new Set();
  const body = prose(text, true);
  for (const m of body.matchAll(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*$/gm)) {
    const slug = m[1].replace(/!?\[((?:[^\[\]]|\[[^\]]*\])*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
    const n = seen.get(slug) || 0; seen.set(slug, n + 1);
    out.add(n ? `${slug}-${n}` : slug);
  }
  for (const m of body.matchAll(/<a (?:id|name)="([^"]+)"/g)) out.add(m[1]);
  return out;
}

const ANCHORS = new Map();
const anchors = (f) => { if (!ANCHORS.has(f)) ANCHORS.set(f, anchorsOf(TEXT.get(f))); return ANCHORS.get(f); };

/** What is wrong with a link in `file` to `url`, or null. Only links into this repo are looked at. */
function wrong(file, url) {
  const ours = url.startsWith(REPO);
  if (!ours && /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return null;
  const from = ours ? '.' : path.posix.dirname(file);
  const [p, anchor] = (ours ? url.slice(REPO.length) : url).split('#');
  const to = p ? path.posix.normalize(path.posix.join(from, decodeURIComponent(p))).replace(/\/$/, '') : file;
  if (!FILES.includes(to) && !FILES.some((f) => f.startsWith(`${to}/`))) return 'no such file';
  if (anchor && /\.md$/.test(to) && !anchors(to).has(anchor)) return 'no such heading';
  return null;
}

test('the patterns find what they are meant to', () => {
  const nums = (...lines) => named(lines.join('\n')).map((x) => x.num);
  assert.deepStrictEqual(nums('see note 210, "Purpose"'), ['210']);
  assert.deepStrictEqual(nums('Notes 210, 211 and [212](212-x.md#a) say so; note 220\'s list'),
    ['210', '211', '212', '220']);
  assert.deepStrictEqual(nums('// in front (design', '  // 410, "The ticket tab"), and [note 411](411-x.md)'),
    ['410', '411']);
  assert.deepStrictEqual(nums('(docs/notes/101, 2026-12-20), docs/notes/720-secrets.tool-output.md'), ['101', '720']);
  assert.deepStrictEqual(nums('(design: notes/530), "notes/420"; release-notes/123, a/notes/456'), ['530', '420']);
  assert.deepStrictEqual(nums('git show 1a2b3c4d:docs/notes/111-open-chat.md', 'a note 200px wide; 401 rows'), []);
  const page = ['# 210 — Agents: `x_y` & [more](z.md)', '## A?', '## A', '```', '## B', '```', '<a id="c"></a>', ''];
  assert.deepStrictEqual([...anchorsOf(page.join('\n'))], ['210--agents-x_y--more', 'a', 'a-1', 'c']);
  const links = (...lines) => (prose(lines.join('\n')).match(/\]\([^)]*\)/g) || []).join('');
  assert.strictEqual(links('```', '[a](b.md)', '```', 'and `[c](d.md)`, `` ` [e](f.md)``, [g](h.md)'), '](h.md)');
  assert.strictEqual(links('Ctrl+` once', '- [a](b.md)', '', 'Ctrl+`', '', '[c](d.md) and `x`'), '](b.md)](d.md)');
});

test('every note is in docs/notes, named for its topic, with a number of its own that its heading has', () => {
  const elsewhere = FILES.filter((f) => /(^|\/)docs\/notes\//.test(f) && !f.startsWith('docs/notes/'));
  assert.deepStrictEqual(elsewhere, [], 'a part\'s notes are in docs/notes too, in its area (note 000)');
  const badNames = NOTES.filter((n) => !/^\d{3}-[a-z0-9-]+(\.[a-z0-9-]+)?\.md$/.test(n));
  assert.deepStrictEqual(badNames, [], 'NNN-category.topic.md');
  const shared = NOTES.filter((n) => NOTES.some((o) => o !== n && o.slice(0, 3) === n.slice(0, 3)));
  assert.deepStrictEqual(shared, [], 'two notes with one number');
  const heads = NOTES.filter((n) => !TEXT.get(`docs/notes/${n}`).startsWith(`# ${n.slice(0, 3)} — `));
  assert.deepStrictEqual(heads, [], 'a note starts with "# NNN — Title"');
});

test('the index lists the areas, and each area\'s overview its notes', () => {
  const linked = (n) => new Set([...prose(TEXT.get(`docs/notes/${n}`) || '')
    .matchAll(/\]\((\d{3}-[a-z0-9.-]+\.md)[)#]/g)].map((m) => m[1]));
  const index = linked('000-notes.md');
  const overviews = NOTES.filter((n) => /^[1-9]00-/.test(n));
  assert.ok(overviews.length > 1, 'the areas have overviews');
  assert.deepStrictEqual(overviews.filter((n) => !index.has(n)), [], 'an overview the index (note 000) doesn\'t list');
  const missing = [];
  for (const n of NOTES.filter((x) => !/^\d00-/.test(x))) {
    const over = overviews.find((o) => o[0] === n[0]);
    if (!over || !linked(over).has(n)) missing.push(`${n}: not in ${over || `an overview of the ${n[0]}xx`}`);
  }
  assert.deepStrictEqual(missing, [], 'a note its area\'s overview doesn\'t list');
});

test('no new note has a number that was another note\'s before 2026-12-22', () => {
  // the four that kept theirs that day, and the two given to new notes before this was checked
  const AGAIN = ['101', '105', '110', '131', '115', '116'];
  const old = new Set();
  const table = TEXT.get('docs/notes/000-notes.md').split('\n## Numbers before 2026-12-22\n')[1] || '';
  // "101 to 103, 117 and 118 → 210, 201 → 240": the numbers before each arrow
  for (const [, was] of table.matchAll(/([^→|]*)→ \d{3}/g)) {
    for (const [, from, to] of was.matchAll(/(\d{3})(?: to (\d{3}))?/g)) {
      for (let n = +from; n <= +(to || from); n++) old.add(String(n));
    }
  }
  assert.strictEqual(old.size, 49, 'the table in note 000 was read');
  assert.deepStrictEqual([...NUMBERS].filter((n) => old.has(n) && !AGAIN.includes(n)), [],
    'an old number, by the table in note 000: take one that no note has had');
});

test('every note a tracked file names is there', () => {
  const found = [];
  for (const [f, text] of TEXT) {
    const madeUp = MADE_UP[f] || [];
    for (const { num, at, name } of named(text)) {
      const said = text.slice(at, at + 40).replace(/^docs\//, '');
      if (madeUp.some((n) => (name ? n === name : said.startsWith(`notes/${n}`)))) continue;
      if (name ? !NOTES.includes(name) : !NUMBERS.has(num)) found.push(`${f}:${lineOf(text, at)}: ${name || num}`);
    }
  }
  assert.deepStrictEqual(found, [], 'no note has this number or name (note 000 says what each number was before '
    + '2026-12-22)');
});

test('every link between the repo\'s Markdown files leads somewhere', () => {
  const found = []; let n = 0;
  for (const [f, text] of TEXT) {
    if (!/\.md$/.test(f)) continue;
    for (const m of prose(text).matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
      n++;
      const why = wrong(f, m[1]);
      if (why) found.push(`${f}:${lineOf(text, m.index)}: ${m[1]} (${why})`);
    }
  }
  assert.ok(n > 1000, `the links were read (${n})`);
  assert.deepStrictEqual(found, [], 'a link that leads nowhere');
});
