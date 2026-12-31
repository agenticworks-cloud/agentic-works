'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { normalize, sameAdf, mentionsOf, toText, hasNamelessFile, withFileNames, fromText } = require('../src/adf');
const rich = require('./fixtures/adf-rich.json');

const para = (text, attrs) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] });
const doc = (...content) => ({ type: 'doc', version: 1, content });

test('normalize ignores localId and empty attrs', () => {
  const a = doc(para('hi', { localId: 'x1' }), { type: 'taskList', attrs: { localId: 'y' }, content: [{ type: 'taskItem', attrs: { localId: 'z', state: 'DONE' }, content: [{ type: 'text', text: 't' }] }] });
  const b = doc(para('hi'), { type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'DONE' }, content: [{ type: 'text', text: 't' }] }] });
  assert.deepStrictEqual(normalize(a), normalize(b));
  assert.ok(sameAdf(a, b));
  assert.ok(!sameAdf(a, doc(para('bye'))));
  assert.strictEqual(normalize(rich).content[1].attrs, undefined);
  assert.ok(rich.content[1].attrs.localId, 'input is not mutated');
});
test('normalize sorts marks within a text node', () => {
  const t = (marks) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'x', marks }] });
  assert.ok(sameAdf(t([{ type: 'strong' }, { type: 'em' }]), t([{ type: 'em' }, { type: 'strong' }])));
  assert.deepStrictEqual(normalize(t([{ type: 'strong' }, { type: 'em' }])).content[0].content[0].marks.map((m) => m.type), ['em', 'strong']);
});
test('sameAdf null vs empty doc', () => {
  assert.ok(sameAdf(null, doc()));
  assert.ok(sameAdf(undefined, { type: 'doc', version: 1 }));
  assert.ok(sameAdf(null, null));
  assert.ok(!sameAdf(null, doc(para('x'))));
});
test('mentionsOf dedupes', () => {
  assert.deepStrictEqual(mentionsOf(rich), ['acc-alex', 'acc-sam']);
  assert.deepStrictEqual(mentionsOf(null), []);
});
test('toText of adf-rich', () => {
  const expected = [
    '## Plan',
    'Hello bold slanted mono gone under red',
    'See the docs (https://example.atlassian.net/wiki/docs).',
    'Ping @Alex Kim and @Sam Lee and @Alex Kim',
    'Ship 🚀 on 2026-11-19 now IN REVIEW\nnext line [inlineCard]',
    '- one\n- two\n  1. a\n  2. b',
    '3. third\n4. fourth',
    '- [ ] write tests\n- [x] ship it',
    '    const a = 1;\n    return a;',
    '> Quoted wisdom',
    '---',
    '| Name | Role |\n| --- | --- |\n| Alex Kim | Owner |',
    '[panel: Heads up]',
    '[expand: More details]',
    '[image]',
    '[macro: demo]',
    '[futureNode]',
    'Tail',
  ].join('\n\n');
  assert.strictEqual(toText(rich), expected);
  assert.strictEqual(toText(null), '');
});
// Sean, 2026-12-14, at a page whose tables showed as [table]: "confluence page, atm, we do not show table?" A table is
// a Markdown table in the copy: its first row as the header line, a merged cell's text in its first cell
test('toText writes a table as a Markdown table', () => {
  const cell = (type, attrs, ...content) => ({ type, ...(attrs ? { attrs } : {}), content });
  const th = (text, attrs) => cell('tableHeader', attrs, para(text));
  const td = (...content) => cell('tableCell', {}, ...content);
  const row = (...cells) => ({ type: 'tableRow', content: cells });
  const table = (...rows) => ({ type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default' }, content: rows });
  const linked = { type: 'text', text: 'docs', marks: [{ type: 'link', attrs: { href: 'https://example.com/d' } }] };
  const ann = { type: 'mention', attrs: { id: 'acc-ann', text: '@Ann Example' } };
  // merged cells: a colspan's text in its first cell, a rowspan's in its first row, the cells they cover empty
  assert.strictEqual(toText(doc(table(
    row(th('Both', { colspan: 2 }), th('C')),
    row(cell('tableCell', { rowspan: 2 }, para('tall')), td(para('b1')), td(para('c1'))),
    row(td(para('b2')), td(para('c2'))),
  ))), '| Both |  | C |\n| --- | --- | --- |\n| tall | b1 | c1 |\n|  | b2 | c2 |');
  // a cell's lines: paragraphs, a list and a line break each its own line, joined by <br>; | escaped; links and
  // mentions as in the rest of the copy; an empty cell; a short row filled out; what the copy can't show in a cell, its
  // label
  assert.strictEqual(toText(doc(para('Before'), table(
    row(cell('tableHeader', {}, { type: 'paragraph' }), th('Quick'), th('Deep')),
    row(td(para('Found')), td(para('8 / 8'), para('all')), td({ type: 'bulletList', content: [{ type: 'listItem', content: [para('a')] }, { type: 'listItem', content: [para('b')] }] })),
    row(td(para('a|b')), td({ type: 'paragraph', content: [linked, { type: 'hardBreak' }, ann] })),
    row(td({ type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] }), td(), td(para('  padded  '))),
  ), para('After'))), [
    'Before',
    '|  | Quick | Deep |\n| --- | --- | --- |\n| Found | 8 / 8<br>all | - a<br>- b |\n| a\\|b | docs (https://example.com/d)<br>@Ann Example |  |\n| [image] |  | padded |',
    'After',
  ].join('\n\n'));
  // a rowspan past the last row adds none; a table with no rows, or rows with no cells, is still [table]
  assert.strictEqual(toText(doc(table(row(th('A')), row(cell('tableCell', { rowspan: 9 }, para('x')))))), '| A |\n| --- |\n| x |');
  assert.strictEqual(toText(doc(table())), '[table]');
  assert.strictEqual(toText(doc(table(row(), row()))), '[table]');
  assert.strictEqual(toText(doc({ type: 'table' })), '[table]');
});

// The tab shows a text's pictures (Sean, 2026-12-29: "confluence pages in the main window atm does not show pictures");
// the copy has their names
test('toText has a picture by its name, and says of another file that it is one', () => {
  const file = (type, attrs) => ({ type, attrs: { type: 'file', id: 'f1', collection: 'contentId-1', width: 1600, height: 900, ...attrs } });
  const single = (alt, ...more) => ({ type: 'mediaSingle', attrs: { layout: 'center' }, content: [file('media', { alt }), ...more] });
  const inLine = (...content) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'See ' }, ...content, { type: 'text', text: '.' }] });
  const said = (alt) => toText(doc(single(alt)));
  assert.strictEqual(said('flow.png'), '[image: flow.png]');
  assert.strictEqual(said('  Two\n lines '), '[image: Two lines]');
  for (const alt of [undefined, '', ' ', 7]) assert.strictEqual(said(alt), '[image]', `with the name ${JSON.stringify(alt)}`);
  // words its author gave it end in anything; only a name known for another kind of file is one
  for (const words of ['How a request gets to acme.com', 'The parts of Node.js', 'logo.SVG']) assert.strictEqual(said(words), `[image: ${words}]`);
  for (const name of ['Plan.PDF', 'budget.xlsx', 'study.ipynb', 'call.mp3', 'demo.mp4', 'logs.tar.gz', 'notes.md', 'server.key']) assert.strictEqual(said(name), `[file: ${name}]`);

  // a caption under it, with what the text has in one
  const caption = { type: 'caption', content: [{ type: 'text', text: 'As of ' }, { type: 'date', attrs: { timestamp: '1795131000000' } }] };
  assert.strictEqual(toText(doc(single('flow.png', caption), para('After'))), '[image: flow.png]\nAs of 2026-11-19\n\nAfter');
  assert.strictEqual(toText(doc(single('flow.png', { type: 'caption' }))), '[image: flow.png]');

  // several in one row, each on its line
  const group = (...names) => ({ type: 'mediaGroup', content: names.map((alt) => file('media', { alt })) });
  assert.strictEqual(toText(doc(group('a.png', undefined, 'c.docx'))), '[image: a.png]\n[image]\n[file: c.docx]');
  assert.strictEqual(toText(doc({ type: 'mediaGroup', content: [] }, { type: 'mediaSingle' }, file('media', { alt: 'b.png' }))), '[image]\n\n[image]\n\n[image: b.png]');

  // in a line of text: a picture, or a link to a file, which may be one of a picture
  assert.strictEqual(toText(inLine(file('mediaInline', { type: 'image', alt: 'tick' }))), 'See [image: tick].');
  assert.strictEqual(toText(inLine(file('mediaInline', { type: 'image' }), file('mediaInline', {}))), 'See [image][file].');
  assert.strictEqual(toText(inLine(file('mediaInline', { alt: 'Minutes' }), file('mediaInline', { alt: 'flow.png' }))), 'See [file: Minutes][image: flow.png].');
});

test('a file that a text has by its id alone is found, and given its name', () => {
  const file = (attrs, type = 'media') => ({ type, attrs: { type: 'file', collection: 'c', ...attrs } });
  const single = (node) => ({ type: 'mediaSingle', content: [node] }), line = (node) => ({ type: 'paragraph', content: [node] });
  for (const node of [single(file({ id: 'f1' })), line(file({ id: 'f1' }, 'mediaInline'))]) assert.strictEqual(hasNamelessFile(doc(para('Hi'), node)), true, node.type);
  for (const node of [single(file({ id: 'f1', alt: 'a.png' })), single(file({})), single({ type: 'media' }), line({ type: 'mention', attrs: { id: 'acc-1' } })]) {
    assert.strictEqual(hasNamelessFile(doc(node)), false, JSON.stringify(node));
  }
  assert.strictEqual(hasNamelessFile(null), false);

  const names = new Map([['f1', 'flow.png'], ['acc-1', 'no file']]);
  const text = (...first) => doc(para('Hi'), single(file(...first)), single(file({ id: 'f2' })), single(file({ id: 'f1', alt: 'Ours' })), line({ type: 'mention', attrs: { id: 'acc-1' } }));
  const adf = text({ id: 'f1' });
  assert.deepStrictEqual(withFileNames(adf, names), text({ id: 'f1', alt: 'flow.png' }));
  assert.deepStrictEqual(adf, text({ id: 'f1' }), 'the text itself stays as it was');
  assert.deepStrictEqual([withFileNames(adf), withFileNames(null, names)], [adf, null]);
});

test('fromText splits paragraphs on blank lines', () => {
  assert.deepStrictEqual(fromText('one\ntwo\n\n\nthree'), doc(
    { type: 'paragraph', content: [{ type: 'text', text: 'one' }, { type: 'hardBreak' }, { type: 'text', text: 'two' }] },
    para('three')));
  assert.deepStrictEqual(fromText(''), doc());
  assert.strictEqual(toText(fromText('a\nb\n\nc')), 'a\nb\n\nc');
});
test('sameAdf ignores object key order', () => {
  const a = { type: 'doc', version: 1, content: [{ type: 'heading', attrs: { level: 2, x: 1 }, content: [{ type: 'text', text: 'h' }] }] };
  const b = { content: [{ content: [{ text: 'h', type: 'text' }], attrs: { x: 1, level: 2 }, type: 'heading' }], version: 1, type: 'doc' };
  assert.ok(sameAdf(a, b));
});
test('sameAdf is false for real differences', () => {
  const task = (state) => doc({ type: 'taskList', content: [{ type: 'taskItem', attrs: { state }, content: [{ type: 'text', text: 't' }] }] });
  assert.ok(!sameAdf(task('TODO'), task('DONE')));
  const txt = (marks) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'x', ...(marks ? { marks } : {}) }] });
  const link = (href) => txt([{ type: 'link', attrs: { href } }]);
  assert.ok(!sameAdf(link('https://example.atlassian.net/a'), link('https://example.atlassian.net/b')));
  const head = (level) => doc({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'h' }] });
  assert.ok(!sameAdf(head(1), head(2)));
  const men = (id) => doc({ type: 'paragraph', content: [{ type: 'mention', attrs: { id, text: '@A' } }] });
  assert.ok(!sameAdf(men('acc-alex'), men('acc-sam')));
  assert.ok(!sameAdf(txt(), txt([{ type: 'strong' }])));
  assert.ok(!sameAdf(txt([{ type: 'strong' }]), txt([{ type: 'strong' }, { type: 'em' }])));
});
// a write is read back, or looked for, by its words: the site stores a mention with more than was sent, and with the name
// its account has by then (the pages' own comparison is media/ticketEditor.js's)
test('sameAdf takes a mention for its account, and a numbered list to start at 1 unless it says otherwise', () => {
  const men = (attrs) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'Ask ' }, { type: 'mention', attrs: { id: 'acc-alex', text: '@Alex Kim', ...attrs } }] });
  for (const more of [{ accessLevel: '' }, { accessLevel: 'CONTAINER', userType: 'DEFAULT' }, { text: '@Alex Kim (away)' }]) assert.ok(sameAdf(men(), men(more)), JSON.stringify(more));
  assert.ok(!sameAdf(men(), men({ id: 'acc-sam' })));
  assert.ok(!sameAdf(doc({ type: 'paragraph', content: [{ type: 'mention' }] }), men()), 'one of nobody');
  const list = (o) => doc({ type: 'orderedList', ...o, content: [{ type: 'listItem', content: [para('a')] }] });
  assert.ok(sameAdf(list({ attrs: { order: 1 } }), list()));
  assert.ok(!sameAdf(list({ attrs: { order: 3 } }), list()));
});
test('sameAdf takes an empty list, as the editor writes an empty line, for none', () => {
  const line = (o) => doc(para('a'), { type: 'paragraph', ...o }), marked = (marks) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'a', marks }, { type: 'text', text: 'b' }] });
  assert.ok(sameAdf(line({ content: [] }), line()));
  assert.ok(sameAdf(marked([]), doc(para('ab'))));
  assert.ok(!sameAdf(line(), doc(para('a'))), 'the empty line itself counts');
});
test('toText survives a date without a usable timestamp', () => {
  const d = (attrs) => doc({ type: 'paragraph', content: [{ type: 'text', text: 'on ' }, { type: 'date', ...(attrs ? { attrs } : {}) }] });
  assert.strictEqual(toText(d()), 'on [date]');
  assert.strictEqual(toText(d({ timestamp: 'soon' })), 'on [date]');
  assert.strictEqual(toText(d({ timestamp: '' })), 'on [date]');
  assert.strictEqual(toText(d({ timestamp: '1795131000000' })), 'on 2026-11-19');
});

test('normalize merges adjacent text with identical marks', () => {
  const p = (...content) => doc({ type: 'paragraph', content });
  const s = [{ type: 'strong' }, { type: 'em' }];
  assert.ok(sameAdf(p({ type: 'text', text: 'a' }, { type: 'text', text: 'b' }), p({ type: 'text', text: 'ab' })));
  assert.ok(sameAdf(p({ type: 'text', text: 'a', marks: s }, { type: 'text', text: 'b', marks: [s[1], s[0]] }), p({ type: 'text', text: 'ab', marks: s })));
  assert.ok(!sameAdf(p({ type: 'text', text: 'a', marks: [s[0]] }, { type: 'text', text: 'b' }), p({ type: 'text', text: 'ab' })));
  assert.ok(!sameAdf(p({ type: 'text', text: 'a', marks: [s[0]] }, { type: 'text', text: 'b', marks: [s[1]] }), p({ type: 'text', text: 'ab', marks: [s[0]] })));
  const input = p({ type: 'text', text: 'a' }, { type: 'text', text: 'b' });
  normalize(input);
  assert.strictEqual(input.content[0].content.length, 2, 'input is not mutated');
});
