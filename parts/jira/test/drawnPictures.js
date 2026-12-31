'use strict';
// The pictures in the texts of an item's tab (note 410, "Pictures"): the same stories for the ticket's page and the
// Confluence page's (note 420).
const test = require('node:test'); const assert = require('node:assert');

const PNG = 'data:image/png;base64,iVBORw0KGgo=', JPEG = 'data:image/jpeg;base64,/9j/';
const doc = (...content) => ({ type: 'doc', version: 1, content });
const p = (...content) => ({ type: 'paragraph', content });
const t = (text) => ({ type: 'text', text });
/** A file as a text has it: 800 by 600, unless `attrs` says otherwise. */
const media = (id, attrs) => ({ type: 'media', attrs: { id, type: 'file', collection: 'contentId-1001', width: 800, height: 600, ...attrs } });
const single = (attrs, ...content) => ({ type: 'mediaSingle', attrs: { layout: 'center', ...attrs }, content });
const chip = (id, attrs) => ({ type: 'mediaInline', attrs: { id, type: 'file', collection: 'contentId-1001', ...attrs } });
const FLOW = single({}, media('m1', { alt: 'flow.png' }));

/** What tells a page which of its elements are in view, as a browser does (jsdom doesn't): none is, until `see` says so.
 *  It tells of several at once, and of one that is in view already as its watching begins. */
function views() {
  const made = [], inView = new Set();
  class IntersectionObserver {
    constructor(said, options) { Object.assign(this, { said, options, of: new Set() }); made.push(this); }
    observe(el) { if (this.of.has(el)) return; this.of.add(el); if (inView.has(el)) this.said([{ target: el, isIntersecting: true }], this); }
    unobserve(el) { this.of.delete(el); }
  }
  const say = (els, isIntersecting) => {
    for (const el of els) inView[isIntersecting ? 'add' : 'delete'](el);
    for (const io of made) io.said(els.filter((el) => io.of.has(el)).map((target) => ({ target, isIntersecting })), io);
  };
  return { IntersectionObserver, made, see: (...els) => say(els, true), leave: (...els) => say(els, false) };
}

/**
 * @param o.page(more)        a page, as its test file makes it: x.d, x.w, x.send(m), x.click(el), x.of(type), x.saved()
 * @param o.render(adf, more) the host's render of the item with `adf` as its text, whose pictures can be read
 * @param o.site              the product's name
 * @param o.text              the selector of the item's text as it is read, and `editor`, of the one it is edited in
 * @param o.edit(x)           opens that
 * @param o.saved(x)          saves it: what goes to the host
 * @param o.places            by name, everywhere else a text is drawn: (adf) → { x, at }, a page with it, and the element
 */
function drawnPictures({ page, render, site, text, editor, edit, saved, places }) {
  const open = `Open in ${site}`;
  const files = (el) => [...el.querySelectorAll('.jay-file')];
  const imgs = (el) => [...el.querySelectorAll('.jay-file img')];
  const atoms = (el) => [...el.querySelectorAll('.jay-atom')];
  /** A page with `adf` as the item's text, and where it is read. */
  const drawn = (adf, more, made) => { const x = page(made); x.send(render(adf, more)); return { x, at: x.d.querySelector(text) }; };
  /** The host's answer to what the page asked last of the file `id`; with `nameOnly`, to what it asked of its name alone. */
  const answer = (x, id, { nameOnly = false, ...more } = {}) => x.send({ type: 'picture', key: x.of('picture').findLast((m) => m.id === id && m.nameOnly === nameOnly).key, uri: PNG, ...more });
  const asked = (x) => x.of('picture').map(({ type, key, ...m }) => m);

  test(`${site}: a picture shows where it is in the text, in the place kept for it, without a box or a button`, () => {
    const { x, at } = drawn(doc(p(t('Before')), FLOW, p(t('After'))));
    assert.deepStrictEqual(asked(x), [{ id: 'm1', name: 'flow.png', collection: 'contentId-1001', nameOnly: false }]);
    const [frame] = files(at), [empty] = imgs(at);
    assert.strictEqual(decodeURIComponent(empty.src), 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>', 'an empty picture, of its size, until it is there');
    assert.deepStrictEqual([empty.width, empty.height, frame.className], [800, 600, 'jay-file tag pic waiting']);
    const said = x.posted.length;
    answer(x, 'm1', { name: 'flow.png' });
    const [img] = imgs(at);
    assert.deepStrictEqual([img.src, img.alt, img.title, img.width, img.height], [PNG, 'flow.png', 'flow.png', 800, 600]);
    assert.strictEqual(frame.className, 'jay-file tag pic');
    assert.deepStrictEqual([...at.querySelector('.jay-doc').children].map((e) => e.textContent.replace(open, '').trim()), ['Before', '', 'After']);
    assert.ok(atoms(at)[0].matches('.jay-atom-media.drawn'), 'ticket.css has neither its box nor its button then');
    assert.strictEqual(x.posted.length, said, 'the host hears no more of it');
  });

  test(`${site}: a picture has the size the text gives it, and never more than there is room for`, () => {
    const size = (attrs, more) => { const { at } = drawn(doc(single(attrs, media('m1', more)))); const { width, maxWidth } = imgs(at)[0].style; return [width, maxWidth]; };
    assert.deepStrictEqual(size({ width: 320, widthType: 'pixel' }), ['320px', '']);
    assert.deepStrictEqual(size({ width: 50 }), ['50%', '800px'], "a share of the text's width, and no more than the file's own");
    assert.deepStrictEqual(size({ width: 33.33, widthType: 'percentage' }), ['33.33%', '800px']);
    assert.deepStrictEqual(size({ width: 140 }), ['100%', '800px']);
    assert.deepStrictEqual(size({}), ['800px', ''], "with none, the file's own");
    for (const width of [0, -50, '50']) assert.deepStrictEqual(size({ width }), ['800px', ''], `nor is ${JSON.stringify(width)} one`);
    assert.deepStrictEqual(size(undefined, { width: 2400.4, height: 1200 }), ['2400px', '']);
    // the text doesn't say the file's, or half of it: no place can be kept for it, and it has its own once it is there
    const none = { width: undefined, height: undefined }, of = [[{ width: 50 }, none], [{}, { height: null }], [{}, { width: null }], [{ width: 320, widthType: 'pixel' }, none]];
    const { x, at } = drawn(doc(...of.map(([attrs, more], i) => single(attrs, media(`m${i}`, more)))));
    assert.deepStrictEqual(imgs(at), []);
    of.forEach((_, i) => answer(x, `m${i}`));
    assert.deepStrictEqual(imgs(at).map((i) => [i.style.width, i.style.maxWidth, i.getAttribute('width'), i.getAttribute('height')]),
      [['50%', '', null, null], ['800px', '', null, null], ['', '', null, null], ['320px', '', null, null]]);
  });

  test(`${site}: a picture stands left, right or in the middle, as in ${site}`, () => {
    const layouts = ['center', 'wide', 'align-start', 'wrap-right', undefined];
    const { at } = drawn(doc(...layouts.map((layout) => single({ layout }, media('m1')))));
    assert.deepStrictEqual(atoms(at).map((a) => a.dataset.layout), layouts);
  });

  test(`${site}: a picture is asked for as it comes into view, once, wherever it is`, () => {
    const view = views(), adf = doc(FLOW, single({}, media('m2')), FLOW, single({}, media('m3')));
    const { x, at } = drawn(adf, {}, view), watched = () => [...view.made[0].of];
    const [one, two, again, three] = files(at);
    assert.deepStrictEqual(asked(x), [], 'nothing before that');
    assert.deepStrictEqual(view.made.map((io) => [io.options.root, io.options.rootMargin]), [[x.d, '200px']], 'a little ahead');
    view.see(one); view.leave(one); view.see(one); view.see(again);
    assert.deepStrictEqual(asked(x).map((m) => m.id), ['m1']);
    answer(x, 'm1');
    assert.deepStrictEqual(files(at).map((f) => f.querySelector('img').src === PNG), [true, false, true, false], 'both are drawn');
    assert.deepStrictEqual(watched(), [two, three], 'one that is drawn is not watched any more');
    view.see(one, two, three);
    assert.deepStrictEqual(asked(x).map((m) => m.id), ['m1', 'm2', 'm3']);
    answer(x, 'm2'); answer(x, 'm3'); x.send(render(adf));
    assert.deepStrictEqual([asked(x).length, watched()], [3, []], 'nor one that is there from the start');
  });

  test(`${site}: a picture whose text was drawn anew before the browser told of it isn't asked for`, () => {
    const view = views(), { x, at } = drawn(doc(FLOW), {}, view), [frame] = files(at);
    x.send(render(doc(p(t('No picture any more')))));
    view.see(frame);
    assert.deepStrictEqual([asked(x), view.made[0].of.size], [[], 0], 'nor is it watched any more');
  });

  test(`${site}: a click shows a picture full size, and another has it fit again`, () => {
    const { x, at } = drawn(doc(FLOW)), [frame] = files(at);
    x.click(imgs(at)[0]);
    assert.ok(!frame.classList.contains('full'), 'there is none yet');
    answer(x, 'm1');
    x.click(imgs(at)[0]);
    assert.ok(frame.classList.contains('full'));
    x.click(imgs(at)[0]);
    assert.ok(!frame.classList.contains('full'));
    edit(x);
    const [inEditor] = files(x.d.querySelector(editor));
    x.click(inEditor.querySelector('img'));
    assert.ok(!inEditor.classList.contains('full'), 'in an editor a click selects it');
  });

  test(`${site}: a picture in the editor is the same block as before: moved, deleted or left alone, it is saved as it was`, () => {
    const odd = single({ layout: 'wrap-left', width: 41.7, localId: 'x9' }, { ...media('m1', { alt: 'flow.png', __fileName: 'flow.png' }), marks: [{ type: 'border', attrs: { size: 2, color: '#091E4224' } }] }, { type: 'caption', content: [t('The flow')] });
    const { x } = drawn(doc(p(t('Before')), odd, p(t('After'))));
    answer(x, 'm1', { name: 'flow.png' });
    edit(x);
    assert.deepStrictEqual(asked(x).length, 1, 'not asked for again');
    const box = x.d.querySelector(editor), view = box.parentElement.pmView;
    assert.strictEqual(imgs(box)[0].src, PNG);
    assert.strictEqual(imgs(box)[0].draggable, false, 'dragged, the block goes, not the picture');
    view.dispatch(view.state.tr.insertText('Well before', 1, 7));
    const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
    same(saved(x), doc(p(t('Well before')), odd, p(t('After'))));
    x.send({ type: 'result', op: x.of('save').at(-1).field || 'page', result: { ok: false, kind: 'rejected', message: 'no' } });
    // moved to the end
    const at = view.state.doc.child(0).nodeSize, node = view.state.doc.child(1);
    const tr = view.state.tr.delete(at, at + node.nodeSize); view.dispatch(tr.insert(tr.doc.content.size, node));
    assert.strictEqual(imgs(box)[0].src, PNG, 'still drawn');
    same(saved(x), doc(p(t('Well before')), p(t('After')), odd));
    x.send({ type: 'result', op: x.of('save').at(-1).field || 'page', result: { ok: false, kind: 'rejected', message: 'no' } });
    view.dispatch(view.state.tr.delete(view.state.doc.content.size - node.nodeSize, view.state.doc.content.size));
    same(saved(x), doc(p(t('Well before')), p(t('After'))));
    assert.strictEqual(asked(x).length, 1);
  });

  test(`${site}: what the page keeps of a text he types in has no picture in it`, () => {
    const { x } = drawn(doc(p(t('Before')), FLOW));
    answer(x, 'm1'); edit(x);
    const view = x.d.querySelector(editor).parentElement.pmView;
    view.dispatch(view.state.tr.insertText('Well before', 1, 7));
    const kept = JSON.stringify(x.saved());
    assert.ok(kept.includes('Well before') && kept.includes('m1'), kept);
    assert.ok(!kept.includes('base64'), kept);
  });

  test(`${site}: a file the tab can't show stays a label, by its name, with the way to ${site}`, () => {
    const { x, at } = drawn(doc(FLOW, single({}, media('m2')), single({}, media('m3', { alt: 'Our budget' })), single({}, media('m4'))));
    const words = () => atoms(at).map((a) => (a.classList.contains('drawn') ? 'drawn' : a.textContent));
    assert.deepStrictEqual(words(), ['drawn', 'drawn', 'drawn', 'drawn']);
    answer(x, 'm1', { uri: null }); answer(x, 'm2', { uri: null, name: 'flow.svg' }); answer(x, 'm3', { uri: null, name: 'Budget 2027.xlsx' }); answer(x, 'm4', { uri: null, again: true });
    assert.deepStrictEqual(words(), [`[image: flow.png] ${open}`, `[image: flow.svg] ${open}`, `[file: Budget 2027.xlsx] ${open}`, `[image] ${open}`]);
    assert.deepStrictEqual(imgs(at), []);
    x.click(atoms(at)[1].querySelector('.open-jira'));
    edit(x); x.click(atoms(x.d.querySelector(editor))[1].querySelector('.open-jira'));
    assert.strictEqual(x.of('openExternal').length, 2, 'in the editor too');
    // one whose name says so has no place kept for a picture meanwhile; it is asked for all the same, as its name may be wrong
    const y = drawn(doc(single({}, media('m5', { alt: 'Budget.xlsx' }))));
    assert.deepStrictEqual([asked(y.x).length, y.at.querySelector('.jay-atom').textContent], [1, `[file: Budget.xlsx] ${open}`]);
    answer(y.x, 'm5');
    assert.strictEqual(imgs(y.at)[0].src, PNG);
  });

  test(`${site}: only a picture is ever put in the text, and one that can't be drawn is a label again`, () => {
    for (const uri of ['https://example.com/x.png', 'data:text/html;base64,aGk=', 'data:image/svg+xml;base64,aGk=', `${PNG}" onerror="x`, `x${PNG}`, 7, undefined]) {
      const { x, at } = drawn(doc(FLOW));
      answer(x, 'm1', { uri });
      assert.deepStrictEqual([imgs(at), at.textContent], [[], `[image: flow.png] ${open}`], String(uri));
    }
    const { x, at } = drawn(doc(FLOW, FLOW));
    answer(x, 'm1', { uri: JPEG, name: 'flow.jpg' });
    imgs(at)[0].dispatchEvent(new x.w.Event('error'));
    assert.deepStrictEqual(atoms(at).map((a) => a.textContent), [`[image: flow.jpg] ${open}`, `[image: flow.jpg] ${open}`]);
    assert.strictEqual(asked(x).length, 1);
  });

  test(`${site}: a copy of a picture's element, as a browser may make one while he types, does no harm`, () => {
    const { x, at } = drawn(doc(FLOW));
    at.append(files(at)[0].cloneNode(true));
    answer(x, 'm1');
    assert.deepStrictEqual(imgs(at).map((i) => i.src === PNG), [true, false]);
  });

  test(`${site}: one that couldn't be read for now is asked for again once it has been out of view, or is drawn anew`, () => {
    const view = views(), adf = doc(FLOW);
    const { x, at } = drawn(adf, {}, view), [frame] = files(at);
    view.see(frame); answer(x, 'm1', { uri: null, name: 'flow.png', again: true });
    assert.deepStrictEqual([imgs(at).length, at.textContent], [0, `[image: flow.png] ${open}`]);
    view.see(frame);
    assert.strictEqual(asked(x).length, 1, 'not as long as it is in view');
    view.leave(frame); view.see(frame);
    assert.deepStrictEqual([asked(x).length, imgs(at).length], [2, 1], 'with its place kept again');
    answer(x, 'm1', { uri: null, again: true });
    x.send(render(adf));
    view.leave(frame);
    assert.ok(!view.made[0].of.has(frame), 'the one of before is not watched any more');
    const [anew] = files(at);
    assert.deepStrictEqual([asked(x).length, imgs(at).length], [2, 1]);
    view.see(anew); answer(x, 'm1');
    assert.deepStrictEqual([asked(x).length, imgs(at)[0].src], [3, PNG]);
  });

  test(`${site}: one that failed out of his sight is asked for again as it comes into view, not only the time after`, () => {
    const view = views(), { x, at } = drawn(doc(FLOW, FLOW), {}, view), [one, two] = files(at);
    const now = () => [asked(x).length, one.classList.contains('waiting'), two.classList.contains('waiting')], fails = () => answer(x, 'm1', { uri: null, again: true });
    view.see(one); view.leave(one); fails();
    assert.deepStrictEqual(now(), [1, true, true], 'he has scrolled on, and the second was never in view: their places are kept');
    view.see(two);
    assert.deepStrictEqual(now(), [2, true, true]);
    fails();
    assert.deepStrictEqual(now(), [2, true, false], 'a label where he sees it');
    view.see(one);
    assert.deepStrictEqual(now(), [3, true, false]);
    answer(x, 'm1');
    assert.deepStrictEqual(imgs(at).map((i) => i.src), [PNG, PNG]);
  });

  test(`${site}: pictures with one id, as all have whose file the site didn't know, are each asked for and drawn by their own names`, () => {
    const id = 'UNKNOWN_MEDIA_ID', { x, at } = drawn(doc(...[{ alt: 'a.png' }, { alt: 'b.png' }, { alt: 'b.png', collection: 'contentId-8' }].map((attrs) => single({}, media(id, attrs)))));
    assert.deepStrictEqual(asked(x).map((m) => [m.id, m.name, m.collection]), [[id, 'a.png', 'contentId-1001'], [id, 'b.png', 'contentId-1001'], [id, 'b.png', 'contentId-8']]);
    const [a, b] = x.of('picture').map((m) => m.key);
    x.send({ type: 'picture', key: b, uri: PNG, name: 'b.png' }); x.send({ type: 'picture', key: a, uri: null });
    assert.deepStrictEqual(files(at).map((f) => (f.querySelector('img') || {}).src === PNG), [false, true, false]);
    assert.deepStrictEqual(files(at).map((f) => [f.textContent, f.classList.contains('waiting')]), [['[image: a.png]', false], ['', false], ['', true]]);
  });

  test(`${site}: a text drawn anew has its pictures at once, and asks again only for what wasn't one`, () => {
    const adf = doc(FLOW, single({}, media('m2', { alt: 'b.svg' })));
    const { x, at } = drawn(adf);
    answer(x, 'm1'); answer(x, 'm2', { uri: null });
    x.send(render(adf));
    assert.strictEqual(imgs(at)[0].src, PNG);
    assert.deepStrictEqual(asked(x).map((m) => m.id), ['m1', 'm2', 'm2']);
  });

  test(`${site}: a row of files, a file in a line, one on another web site`, () => {
    const adf = doc(
      { type: 'mediaGroup', content: [media('g1', { alt: 'a.png' }), media('g2', { alt: 'b.pdf' })] },
      p(t('See '), chip('c1', { alt: 'Report.pdf' }), t(' and '), chip('c2', { width: 64, height: 64 })),
      p(t('An icon '), chip('i1', { type: 'image', width: 64, height: 32, alt: 'ok.png' })),
      single({}, { type: 'media', attrs: { type: 'external', url: 'https://example.com/x.png', alt: 'x.png' } }),
      single({}, { type: 'media', attrs: { type: 'file', collection: 'c' } }),
    );
    const { x, at } = drawn(adf);
    assert.deepStrictEqual(asked(x).map((m) => [m.id, m.nameOnly]), [['g1', false], ['g2', false], ['c2', true], ['i1', false]], 'nothing of a file whose name is all there is to it, or that is not one of the site\'s');
    assert.deepStrictEqual(files(at).map((f) => f.classList.contains('waiting')), [true, false, false, false, true, false, false], 'a place is kept for what may be a picture');
    answer(x, 'g1'); answer(x, 'g2', { uri: null, name: 'b.pdf' }); answer(x, 'i1'); answer(x, 'c2', { nameOnly: true, uri: null, name: 'Notes.docx' });
    assert.deepStrictEqual(atoms(at).map((a) => [a.dataset.type, a.textContent, imgs(a).length, a.classList.contains('drawn')]), [
      ['mediaGroup', ` [file: b.pdf] ${open}`, 1, false], ['mediaInline', `[file: Report.pdf] ${open}`, 0, false], ['mediaInline', `[file: Notes.docx] ${open}`, 0, false],
      ['mediaInline', ` ${open}`, 1, true], ['mediaSingle', `[image: x.png] ${open}`, 0, false], ['mediaSingle', `[image] ${open}`, 0, false],
    ]);
    assert.deepStrictEqual(imgs(at).map((i) => i.style.width), ['', ''], 'their size is ticket.css\'s');
    edit(x);
    for (const text of [at, x.d.querySelector(editor)]) assert.ok(atoms(text)[3].matches('p span.jay-atom-inline'), 'in its line');
  });

  test(`${site}: a file that is in the text both as a picture and as a link, without its name`, () => {
    const { x, at } = drawn(doc(single({}, media('m1')), p(chip('m1'))));
    assert.deepStrictEqual(asked(x).map((m) => [m.id, m.nameOnly]), [['m1', false], ['m1', true]], 'each asks its own question');
    answer(x, 'm1', { nameOnly: true, uri: null, name: 'flow.png' });
    assert.deepStrictEqual(files(at).map((f) => [f.classList.contains('waiting'), f.textContent]), [[true, ''], [false, '[image: flow.png]']]);
    answer(x, 'm1');
    assert.deepStrictEqual(files(at).map((f) => f.querySelectorAll('img').length), [1, 0]);
  });

  test(`${site}: the words under a picture are there, with or without it`, () => {
    const spec = 'https://example.com/spec', words = [t('The '), { type: 'text', text: 'new', marks: [{ type: 'strong' }] }, t(' flow, as in '), { type: 'inlineCard', attrs: { url: spec } }];
    const { x, at } = drawn(doc(single({}, media('m1'), { type: 'caption', content: words }), single({}, media('m2'), { type: 'caption' })));
    const captions = () => [...at.querySelectorAll('.jay-atom .jay-caption')].map((c) => c.textContent);
    assert.deepStrictEqual(captions(), [`The new flow, as in ${spec}`, '']);
    assert.deepStrictEqual([at.querySelector('.jay-caption strong').textContent, at.querySelector('.jay-caption a').href], ['new', spec], 'as in the rest of the text');
    answer(x, 'm1');
    assert.deepStrictEqual([imgs(at)[0].src, captions()[0]], [PNG, `The new flow, as in ${spec}`]);
  });

  test(`${site}: a text that can't be drawn says so, with the way to ${site}`, () => {
    assert.strictEqual(drawn({ type: 'x' }).at.textContent, `[content jay cannot show: ${open}]`);
  });

  test(`${site}: a picture in a table's cell`, () => {
    const cell = (...content) => ({ type: 'tableCell', attrs: {}, content });
    const { x, at } = drawn(doc({ type: 'table', content: [{ type: 'tableRow', content: [cell(p(t('Now'))), cell(FLOW)] }] }));
    answer(x, 'm1');
    assert.strictEqual(at.querySelector('td:nth-child(2) img').src, PNG);
  });

  test(`${site}: a ticket's key in a file's name is no link`, () => {
    const { at } = drawn(doc(p(t('PLAT-7')), single({}, { type: 'media', attrs: { type: 'external', url: 'https://example.com/x', alt: 'PLAT-12.png' } }, { type: 'caption', content: [t('As in PLAT-9')] })));
    assert.deepStrictEqual([...at.querySelectorAll('a.jira-key')].map((a) => a.textContent), ['PLAT-7', 'PLAT-9']);
  });

  test(`${site}: with a sign-in that can't read them, labels alone, until it can`, () => {
    const { x, at } = drawn(doc(FLOW, p(chip('c2'))), { pictures: false });
    assert.deepStrictEqual([asked(x), atoms(at).map((a) => a.textContent)], [[], [`[image: flow.png] ${open}`, `[file] ${open}`]]);
    edit(x);
    x.send(render(doc(FLOW)));
    assert.deepStrictEqual(asked(x).map((m) => m.id), ['m1', 'c2'], 'those of the open editor too');
    answer(x, 'm1');
    assert.deepStrictEqual([at, x.d.querySelector(editor)].map((el) => imgs(el).map((i) => i.src)), [[PNG], [PNG]]);
  });

  test(`${site}: one in view that failed is asked for at once when the sign-in can read them again, and not for less`, () => {
    const view = views(), adf = doc(FLOW, single({}, media('m2'))), { x } = drawn(adf, {}, view);
    edit(x);   // an open editor stays as it is as the text is drawn anew
    const [one, two] = files(x.d.querySelector(editor)), now = () => [asked(x).length, ...[one, two].map((f) => f.classList.contains('waiting'))];
    view.see(one); answer(x, 'm1', { uri: null, again: true });
    x.send(render(adf));
    assert.deepStrictEqual(now(), [1, false, true]);
    x.send(render(adf, { pictures: false }));
    assert.deepStrictEqual(now(), [1, false, false], 'labels alone');
    x.send(render(adf));
    assert.deepStrictEqual(now(), [2, true, true], 'with a place for the one out of view too');
  });

  for (const [name, draw] of Object.entries(places)) {
    test(`${site}: a picture shows in ${name}, and one that can't has the way to ${site} there`, () => {
      const { x, at } = draw(doc(p(t('See')), FLOW, single({}, media('m2', { alt: 'plan.svg' }))));
      assert.deepStrictEqual(asked(x).map((m) => m.id), ['m1', 'm2']);
      answer(x, 'm1'); answer(x, 'm2', { uri: null });
      assert.deepStrictEqual([imgs(at).map((i) => i.src), atoms(at)[1].textContent], [[PNG], `[image: plan.svg] ${open}`]);
      x.click(atoms(at)[1].querySelector('button.open-jira'));
      assert.strictEqual(x.of('openExternal').length, 1);
    });
  }
}

module.exports = { drawnPictures, FLOW, PNG };
