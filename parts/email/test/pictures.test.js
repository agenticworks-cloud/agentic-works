'use strict';
// The pictures of an email's box (src/pictures.js; note 320, *As it's written*): what is a picture, which web addresses
// may be fetched, which are an email's own (those the page draws from the email's tree), and the fetch of one.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { dataUri, allowedWebUrl, webPicturesOf: webOfTree, cidsOf: cidsOfTree, fetchWebPicture, createLimit } = require('../src/pictures');
const { treeOf, loadParser } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

// an email's pictures as the host finds them in the tree it makes of the email's HTML (src/htmlTree.js)
const webPicturesOf = (html) => webOfTree(treeOf(html).tree);
const cidsOf = (html) => cidsOfTree(treeOf(html).tree);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const GIF = Buffer.from('GIF89a\x01\x00', 'latin1');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);

test('a picture is known by its first bytes, whatever it is called: PNG, JPEG, GIF and WebP only', () => {
  assert.strictEqual(dataUri(PNG), 'data:image/png;base64,' + PNG.toString('base64'));
  assert.ok(dataUri(JPEG).startsWith('data:image/jpeg;base64,'));
  assert.ok(dataUri(GIF).startsWith('data:image/gif;base64,'));
  assert.ok(dataUri(WEBP).startsWith('data:image/webp;base64,'));
  for (const not of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), Buffer.from('<html>'), Buffer.alloc(0), Buffer.from('RIFF\0\0\0\0WAVEfmt '), null, 'GIF89a']) {
    assert.strictEqual(dataUri(not), null, String(not));
  }
});

test('a web picture may be fetched only from a public https address', () => {
  for (const ok of ['https://statics.teams.cdn.office.net/x.png', 'https://p.example/a.png?x=1', 'https://203.0.113.7/x.png', 'https://172.32.0.1/x.png', 'https://[2001:db8::1111]/x.png']) {
    assert.strictEqual(allowedWebUrl(ok), true, ok);
  }
  for (const no of ['http://p.example/a.png', 'https://user:pw@p.example/a.png', 'https://localhost/x', 'https://a.localhost/x', 'https://intranet/x',
    'https://127.0.0.1/x', 'https://2130706433/x', 'https://10.1.2.3/x', 'https://172.16.0.1/x', 'https://172.31.255.255/x', 'https://192.168.1.1/x',
    'https://169.254.169.254/latest', 'https://100.64.0.1/x', 'https://0.0.0.0/x', 'https://224.0.0.1/x', 'https://[::1]/x', 'https://[::]/x',
    'https://[fe80::1]/x', 'https://[fd00::1]/x', 'https://[::ffff:127.0.0.1]/x', 'https://[::ffff:a00:1]/x', 'file:///etc/passwd',
    'data:image/png;base64,AA==', '', null, 42]) {
    assert.strictEqual(allowedWebUrl(no), false, String(no));
  }
});

test("a name ending in a dot is the same name; names and addresses kept for local networks aren't public", () => {
  for (const ok of ['https://p.example./a.png', 'https://[64:ff9b::cb00:7107]/x', 'https://[2002:cb00:7107::]/x', 'https://198.20.0.1/x']) {
    assert.strictEqual(allowedWebUrl(ok), true, ok);
  }
  for (const no of ['https://localhost./x', 'https://LOCALHOST../x', 'https://a.localhost./x', 'https://intranet./x', 'https://127.0.0.1./x',
    'https://localhost.localdomain/x', 'https://printer.local/x', 'https://build.internal/x', 'https://router.home.arpa/x',
    'https://[64:ff9b::7f00:1]/x', 'https://[2002:7f00:1::]/x', 'https://[2002:a00:1::]/x', 'https://[::7f00:1]/x', 'https://[::a00:1]/x',
    'https://[::ffff:0:7f00:1]/x', 'https://[::ffff:0:10.0.0.1]/x',
    'https://[fec0::1]/x', 'https://[ff02::1]/x', 'https://198.18.0.1/x', 'https://198.19.255.255/x']) {
    assert.strictEqual(allowedWebUrl(no), false, no);
  }
});

test('a name with an empty label (two dots, or more than one at its end) is no host\'s, and nor are the IPv6 addresses that hide an IPv4', () => {
  // the URL parser reads 127.0.0.1. as an address, but 127.0.0.1.. as a name, which a resolver may still read as one
  for (const no of ['https://127.0.0.1../x', 'https://169.254.169.254../latest', 'https://0x7f.0.0.1../x', 'https://10.0.0.1.../x',
    'https://p.example../a.png', 'https://p..example/a.png',
    'https://[64:ff9b:1::a00:1]/x', 'https://[64:ff9b:1:ffff::cb00:7107]/x', 'https://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/x', 'https://[2001::1]/x']) {
    assert.strictEqual(allowedWebUrl(no), false, no);
  }
  for (const ok of ['https://p.example./a.png', 'https://[2001:db9::1]/x', 'https://[2001:db8::8888]/x']) assert.strictEqual(allowedWebUrl(ok), true, ok);
});

test("an email's web pictures are the https addresses of its img tags, read as the page reads them", () => {
  const html = '<IMG SRC="https://p.example/a.png?x=1&amp;y=2"><img alt="a > b" src=\'https://p.example/b.png\'>'
    + '<img src=https://p.example/c.png width=10><img src="  https://p.example/d.png  "><img src="https://p.example/e&#46;png&#x3f;f">'
    + '<img data-src="https://p.example/lazy.png"><img alt=" src=https://p.example/fake.png" src="https://p.example/real.png">'
    + '<img src="http://p.example/insecure.png"><img src="cid:x@y"><a href="https://p.example/link.png">l</a><img src="https://p.example/a.png?x=1&y=2">'
    + '<img src="https://p.example/first.png" src="https://p.example/second.png">';
  assert.deepStrictEqual([...webPicturesOf(html)], ['https://p.example/a.png?x=1&y=2', 'https://p.example/b.png', 'https://p.example/c.png',
    'https://p.example/d.png', 'https://p.example/e.png?f', 'https://p.example/real.png', 'https://p.example/first.png'], 'of two srcs, the first');
  assert.deepStrictEqual([...webPicturesOf(null)], []);
});

test("the pictures sent with an email that its HTML shows: the Content-IDs of its cid: img tags, read as the page reads them, in any case", () => {
  const html = '<img src="cid:ana@teams"><IMG SRC="CID:Ben@Teams"><img src=" cid:kim%40teams "><img src="cid:lee&#64;teams">'
    + '<img src="cid:bad%zz"><img data-src="cid:lazy@x"><a href="cid:link@x">l</a><img src="https://p.example/a.png"><img src="cid:Ana@Teams">';
  assert.deepStrictEqual([...cidsOf(html)], ['ana@teams', 'ben@teams', 'kim@teams', 'lee@teams', 'bad%zz']);
  assert.deepStrictEqual([...cidsOf(null)], []);
});

test("an image tag is an img tag, as the HTML parser makes it one: its picture is read too", () => {
  const html = '<image src="https://p.example/a.png"><IMAGE SRC="cid:Ana@Teams"><images src="https://p.example/no.png"><imagex src="cid:no@x">'
    + '<image-x src="cid:no2@x"><img-y src="https://p.example/no2.png"><img/src="https://p.example/b.png">'
    + '<img\tsrc="cid:tab@x"><image\nsrc="cid:line@x"><img\u00a0src="cid:no3@x"><img\u000bsrc="cid:no4@x">';
  assert.deepStrictEqual([...webPicturesOf(html)], ['https://p.example/a.png', 'https://p.example/b.png']);
  assert.deepStrictEqual([...cidsOf(html)], ['ana@teams', 'tab@x', 'line@x']);
});

test("a reference in an address is read as the HTML parser reads it: a number with or without its ;, a name only as it's spelled", () => {
  // each src, and what jsdom's parser, which follows the HTML standard, reads from it
  const cids = [
    ['cid:n1&#64x.example', 'n1@x.example'], ['cid:n2&#00064x', 'n2@x'], ['cid:n3&#X40x', 'n3@x'], ['cid:n4&#x40zz', 'n4@zz'],
    ['cid:n5&#0;x', 'n5\uFFFDx'], ['cid:n6&#x110000;x', 'n6\uFFFDx'], ['cid:n7&#xD800;x', 'n7\uFFFDx'],
    ['cid:n8&#99999999999999999999x', 'n8\uFFFDx'], ['cid:n9&#;x', 'n9&#;x'], ['cid:n10&#x;x', 'n10&#x;x'],
    ['cid:s1&amp;x', 's1&x'], ['cid:s2&AMP;x', 's2&x'], ['cid:s3&Amp;x', 's3&amp;x'], ['cid:s4&APOS;x', 's4&apos;x'],
    ['cid:s5&apos;x', "s5'x"], ['cid:s6&lt.x', 's6<.x'], ['cid:s7&amp-x', 's7&-x'], ['cid:s8&ampx', 's8&ampx'],
    ['cid:s9&amp=x', 's9&amp=x'], ['cid:s10&gt9x', 's10&gt9x'], ['cid:s11&apos-x', 's11&apos-x'], ['cid:s12&quot', 's12"'],
    ['cid:s13&AMP_x', 's13&_x'],
  ];
  const web = [['https://p.example/a.png?x=1&#x26y=2', 'https://p.example/a.png?x=1&y=2']];
  const html = [...cids, ...web].map(([src]) => `<img src="${src}">`).join('');
  assert.deepStrictEqual([...cidsOf(html)], cids.map(([, read]) => read));
  assert.deepStrictEqual([...webPicturesOf(html)], web.map(([, read]) => read));
});

// The pictures the page draws of an email (media/emailHtml.js, run in jsdom), from the tree the host made of its HTML:
// the host reads the pictures of that one tree, so it reads each the page asks for, and no other. The page finds a
// picture sent with the email by its Content-ID in any case.
const { JSDOM } = require('jsdom');
const PAGE = fs.readFileSync(path.join(__dirname, '..', 'media', 'emailHtml.js'), 'utf8');
const pageWindow = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window;
pageWindow.eval(PAGE);
function asThePageDraws(html) {
  const { cids, web } = pageWindow.pigeonEmailHtml.render(treeOf(html).tree);
  return { cids: [...new Set(cids.map((c) => c.toLowerCase()))], web: [...web] };   // as this side's arrays
}
const asTheHostReads = (html) => ({ cids: [...cidsOf(html)], web: [...webPicturesOf(html)] });

test("reading an email's pictures takes time in step with its HTML: tags left open to its end are read in a moment", () => {
  // each <img with no > after it was looked for again from each of them: 94 KB took 2.7 s, and 1 MB would take minutes
  for (const open of ['<img "', '<img a', "<img x='", '<!--<img ']) {
    const html = '<img src="cid:a@b"><img src="https://p.example/a.png">' + open.repeat(20000);
    const t = Date.now();
    assert.deepStrictEqual(asTheHostReads(html), { cids: ['a@b'], web: ['https://p.example/a.png'] }, open);
    assert.ok(Date.now() - t < 500, `${open}: ${Date.now() - t} ms`);
  }
});

test('the host reads the pictures the page draws: through attributes, comments, text that holds no tags, a template', () => {
  const cases = [
    '<img alt=a"b src="cid:k1@x">', '<img "x" src="cid:k2@x">', "<img x='y src=\"cid:no@x\">",
    '<img src=cid:a=b@x>', "<img src=cid:c'd@x>", '<img src=cid:e"f@x>', '<img src=cid:g`h@x>', '<img src=cid:i<j@x>',
    '<img src="cid:l\r\nm@x"><img src="cid:n\ro@x">', '<img src="cid:p\0q@x">', '<img src="cid:r@x" src="cid:no@x">',
    '<img SRC="cid:S@x">', '<img s\0rc="cid:no@x">', '<im\0g src="cid:no@x">', '<img src=>', '<img src',
    '<img src = "cid:sp@x" >', '<img/src="cid:sl@x"/>', '<<img src="cid:ll@x">', '<img src="cid:eof@x"',
    '<img\fsrc="cid:ff@x"><img src=cid:ff2@x\f>', '<img = src="cid:eq@x">',
    '<a href="x"<img src="cid:no@x">', '<div title="<img src=\'cid:no@x\'>"><img src="cid:after@x">',
    '<!-- <img src="cid:no@x"> --><img src="cid:cm1@x">', '<!--[if mso]><img src="cid:mso@x"><![endif]--><img src="cid:cm2@x">',
    '<!--><img src="cid:cm3@x">', '<!---><img src="cid:cm4@x">', '<!-- a --!><img src="cid:cm5@x">', '<!-- a',
    '<!DOCTYPE html PUBLIC "a>b"><img src="cid:dt@x">', '<![CDATA[<img src="cid:no@x">]]><img src="cid:cd@x">',
    '<?xml version="1.0"?><img src="cid:pi@x">', '<?x <img src="cid:no@x"><img src="cid:pi2@x">',
    '</div title=">"><img src="cid:end@x">', '</ x><img src="cid:bg@x">', '</ a="<x>"<img src="cid:bg2@x">',
    '</><img src="cid:et@x">', '<script><img src="cid:no@x"></script><img src="cid:s1@x">',
    '<SCRIPT>x</SCRIPT ><img src="cid:s2@x">', '<script>a</scriptx><img src="cid:no@x"></script><img src="cid:s3@x">',
    '<style><img src="cid:no@x"></style><img src="cid:s4@x">', '<textarea><img src="cid:no@x"></textarea>',
    '<title><img src="cid:no@x"></title><img src="cid:t1@x">', '<title>a</title\n><img src="cid:t2@x">',
    '<style>a</stylex><img src="cid:no@x"></style><img src="cid:s5@x">', '<xmp><img src="cid:no@x"></xmp>',
    '<iframe><img src="cid:no@x"></iframe>', '<noembed><img src="cid:no@x"></noembed>', '<noframes><img src="cid:no@x">',
    '<template><img src="cid:no@x"><template></template><img src="cid:no2@x"></template><img src="cid:tp@x">',
    '</template><img src="cid:tp2@x">', '<plaintext><img src="cid:no@x">',
    // a script written into the page from a script, the old way: <!-- <script> … </script> ends only that one
    '<script><!--<script></script> <!-- </script><img src="cid:e1@x">',
    '<script><!--<script></script><img src="cid:no@x">--></script><img src="cid:e2@x">',
    '<script><!--></script><img src="cid:e3@x">', '<script><!---></script><img src="cid:e4@x">',
    '<script><!--<script>--></script><img src="cid:e5@x">', '<script><!--<scriptx></script><img src="cid:e6@x">',
    '<SCRIPT><!--<Script/></sCRIPT><img src="cid:no@x"></SCRIPT><img src="cid:e7@x">',
    '<script><!--<script></script --><img src="cid:no@x"></script><img src="cid:e8@x">',
    '<script>--><!-- -- ><script>a</script>b<!--x--></script><img src="cid:e9@x">',
    '<script><!--><script></script><img src="cid:e10@x"></script>', '<script><!---><script></script><img src="cid:e11@x">',
    '<script><!-- --><script></script><img src="cid:e12@x"></script>',
    '<img src="cid:w1&#x80;x"><img src="cid:w2&#150;x"><img src="cid:w3&#x81;x"><img src="cid:w4&#x9F;x">',
    // each number from 128 to 159, as Windows-1252 reads it (or as itself where it has none)
    Array.from({ length: 32 }, (_, k) => `<img src="cid:v${k}&#${128 + k};x">`).join(''),
    '<img src="https://p.example/a.png?x=1&amp;y=2"><image src="https://p.example/b.png">',
    // an end tag's name ends at a form feed or a /, as at a space; an attribute's name at a /
    '<script>a</script\f><img src="cid:s6@x">', '<style>a</style/><img src="cid:s7@x">', '<title>a</title\f><img src="cid:t3@x">',
    '<img alt/src="cid:sl2@x">', '<img alt="a"/src="cid:sl3@x">',
    // a picture in what the page leaves out keeps its place; one in what's gone with all it holds is gone with it
    '<form><img src="cid:f1@x"></form><o:p><img src="cid:op@x"></o:p><a href="https://x.example"><img src="cid:a1@x"></a>',
    '<noscript><img src="cid:no@x"></noscript><object><img src="cid:no2@x"></object><video><img src="cid:no3@x"></video>',
    '<svg><foreignObject><img src="cid:no@x"></foreignObject></svg><svg><style><img src="cid:sv@x"></style></svg>',
  ];
  for (const html of cases) assert.deepStrictEqual(asTheHostReads(html), asThePageDraws(html), JSON.stringify(html));
});

test("a picture the parser takes out of an SVG part is drawn, and read; one in what's gone with all it holds is neither", () => {
  const html = '<svg><style><img src="cid:sv@x"></style></svg><svg><foreignObject><img src="cid:fo@x"></foreignObject></svg>'
    + '<noscript><img src="cid:ns@x"></noscript><object><img src="https://p.example/o.png"></object><p><img src="cid:P@x"></p>';
  assert.deepStrictEqual(asTheHostReads(html), { cids: ['sv@x', 'p@x'], web: [] });
  assert.deepStrictEqual(asThePageDraws(html), asTheHostReads(html));
  // htmlTree gives what's gone nothing it held; were a tree to give it some, neither would the page draw it
  // (nor a second src, nor what an img holds, which a tree could give though htmlTree's never does): the first is read,
  // as the page reads it
  const gone = { html: [], body: [], styles: [], kids: [['-video', [], [['img', ['src', 'cid:v@x'], []]]],
    ['img', ['src', 'cid:i@x', 'src', 'cid:j@x'], [['img', ['src', 'cid:k@x'], []]]]] };
  assert.deepStrictEqual([...cidsOfTree(gone)], ['i@x']);
  assert.deepStrictEqual([...pageWindow.pigeonEmailHtml.render(gone).cids], ['i@x']);
});

test('the host reads the pictures the page draws, in two thousand pieces of tag soup', () => {
  const bits = ['<', '>', '"', "'", '=', '/', ' ', '\n', '\r', '\0', 'img', 'IMG', 'image', 'src', 'SRC', 'alt', 'cid:a@x',
    'cid:B@x', 'https://p.example/c.png', '&amp;', '&#64', '&', 'x', '`', '<!--', '-->', '--!>', '<!', '<?', '</', '-',
    'script', 'style', 'title', 'textarea', 'template', 'plaintext', 'b', 'p', '<img src=', '<img src="cid:', '">', '[CDATA[',
    '<script>', '</script>', '<script ', '<style>', '</style>', '<title>', '</title>', '<template>', '</template>', '<table>',
    '<td>', '<p>', '<object>', '<noscript>', '<img src="cid:q@x">', '<svg>', '</svg>', '<foreignObject>', '<video>', '<form>',
    '<a href="https://x.example">'];
  let seed = 117;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 2000; i++) {
    let html = '';
    for (let k = 5 + next(40); k > 0; k--) html += bits[next(bits.length)];
    assert.deepStrictEqual(asTheHostReads(html), asThePageDraws(html), JSON.stringify(html));
  }
});

// a fetch that answers by address, noting how it was asked
const answer = (status, body, headers) => () => new Response(body, { status, headers });
function webFetch(routes) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const r = routes[url];
    if (!r) throw new Error('nothing at ' + url);
    return r(init);
  };
  return Object.assign(f, { calls });
}

test('a web picture: asked for with no cookies, its redirects followed to public https addresses only, three at most', async () => {
  const f = webFetch({
    'https://p.example/a.png': answer(302, null, { location: '/moved/a.png' }),
    'https://p.example/moved/a.png': answer(301, null, { location: 'https://cdn.example/a.png' }),
    'https://cdn.example/a.png': answer(200, PNG, { 'content-type': 'text/html' }),
  });
  assert.strictEqual(await fetchWebPicture('https://p.example/a.png', { fetch: f }), dataUri(PNG), 'known by its bytes, not by what it says it is');
  assert.deepStrictEqual(f.calls.map((c) => c.url), ['https://p.example/a.png', 'https://p.example/moved/a.png', 'https://cdn.example/a.png']);
  for (const c of f.calls) assert.deepStrictEqual([c.init.redirect, c.init.credentials, c.init.referrerPolicy], ['manual', 'omit', 'no-referrer']);
  const to = (location) => webFetch({ 'https://p.example/a.png': answer(302, null, { location }), [location]: answer(200, PNG) });
  for (const where of ['https://127.0.0.1/a.png', 'http://p.example/a.png', 'https://intranet/a.png']) {
    const g = to(where);
    await assert.rejects(fetchWebPicture('https://p.example/a.png', { fetch: g }), /isn't a public https address/, where);
    assert.strictEqual(g.calls.length, 1, where + ' is never asked');
  }
  const hops = webFetch(Object.fromEntries([0, 1, 2, 3].map((i) => [`https://p.example/${i}`, answer(302, null, { location: `https://p.example/${i + 1}` })])));
  await assert.rejects(fetchWebPicture('https://p.example/0', { fetch: hops }), /too many redirects/);
  assert.strictEqual(hops.calls.length, 4);
  await assert.rejects(fetchWebPicture('http://p.example/a.png', { fetch: webFetch({}) }), /isn't a public https address/);
});

test("a redirect's or a refusal's own answer is let go at once, so its connection isn't held", async () => {
  const cancelled = [];
  // an answer whose body says when it is let go
  const held = (status, headers, name) => () => new Response(new ReadableStream({
    pull(c) { c.enqueue(new TextEncoder().encode('x')); },
    cancel() { cancelled.push(name); },
  }), { status, headers });
  const f = webFetch({ 'https://p.example/a': held(302, { location: 'https://p.example/b' }, 'redirect'), 'https://p.example/b': held(500, {}, 'refusal') });
  await assert.rejects(fetchWebPicture('https://p.example/a', { fetch: f }), /500/);
  assert.deepStrictEqual(cancelled, ['redirect', 'refusal']);
});

test("a web picture that isn't one, fails, is too big or too slow, isn't shown", async () => {
  const one = (r) => webFetch({ 'https://p.example/a': r });
  await assert.rejects(fetchWebPicture('https://p.example/a', { fetch: one(answer(200, '<svg></svg>', { 'content-type': 'image/svg+xml' })) }), /not a picture/);
  await assert.rejects(fetchWebPicture('https://p.example/a', { fetch: one(answer(404, 'gone')) }), /404/);
  const big = Buffer.concat([PNG, Buffer.alloc(2000)]);
  await assert.rejects(fetchWebPicture('https://p.example/a', { fetch: one(answer(200, big)), max: 1000 }), /bigger than/);
  // one that never answers is given up when its time is up (a fetch stopped so says only that it was stopped)
  const stopped = () => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
  const never = webFetch({ 'https://p.example/a': (init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(stopped()))) });
  await assert.rejects(fetchWebPicture('https://p.example/a', { fetch: never, timeoutMs: 20 }), /took too long/);
});

test('a limit runs so many jobs at once, the next as one ends, in the order asked; a failure frees its place too', { timeout: 5000 }, async () => {
  const limit = createLimit(2);
  const started = [], ends = [];
  const job = (i) => () => { started.push(i); return new Promise((ok, no) => { ends[i] = { ok, no }; }); };
  const results = [0, 1, 2, 3].map((i) => limit.run(job(i)));
  const tick = () => new Promise((r) => setImmediate(r));
  await tick();
  assert.deepStrictEqual(started, [0, 1]);
  ends[1].no(new Error('gone'));
  await assert.rejects(results[1], /gone/);
  await tick();
  assert.deepStrictEqual(started, [0, 1, 2]);
  ends[0].ok('a');
  assert.strictEqual(await results[0], 'a');
  await tick();
  assert.deepStrictEqual(started, [0, 1, 2, 3]);
  ends[2].ok('c'); ends[3].ok('d');
  assert.deepStrictEqual(await Promise.all([results[2], results[3]]), ['c', 'd']);
  for (let i = 0; i < 2; i++) await assert.rejects(limit.run(() => { throw new Error('at once'); }), /at once/);
  assert.strictEqual(await limit.run(() => 'e'), 'e', 'one that throws frees its place: the limit goes on running them');
});

test("a limit's callers take turns: one that asked for many doesn't keep another waiting for them all", { timeout: 5000 }, async () => {
  const limit = createLimit(2);
  const started = [], ends = {};
  const job = (name) => () => { started.push(name); return new Promise((ok) => { ends[name] = ok; }); };
  const tick = () => new Promise((r) => setImmediate(r));
  const done = ['a1', 'a2', 'a3', 'a4', 'a5'].map((n) => limit.run(job(n), 'A'));
  done.push(limit.run(job('b1'), 'B'), limit.run(job('b2'), 'B'));
  await tick();
  assert.deepStrictEqual(started, ['a1', 'a2'], 'A asked first: alone, it has both places');
  ends.a1(); await tick();
  assert.deepStrictEqual(started, ['a1', 'a2', 'b1'], "B's turn as one of A's ends, not after all of A's");
  ends.a2(); await tick();
  assert.deepStrictEqual(started, ['a1', 'a2', 'b1', 'a3'], "then A's");
  ends.b1(); await tick();
  ends.a3(); await tick();
  assert.deepStrictEqual(started, ['a1', 'a2', 'b1', 'a3', 'b2', 'a4']);
  for (const n of ['b2', 'a4']) { ends[n](); await tick(); }
  ends.a5(); await Promise.all(done);
  assert.deepStrictEqual(started, ['a1', 'a2', 'b1', 'a3', 'b2', 'a4', 'a5'], 'A alone again: its own in order');
});
