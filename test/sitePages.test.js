'use strict';
// The site's pages (site/, which agenticworks.cloud serves): every picture and every link to a file of the site's own
// leads to one that is there, and each picture says in words what it shows. The pages are written by hand and nothing
// builds them, so a name mistyped or a picture left out fails here and not in front of a reader. So does a link to the
// malware scan of another release than the one the site installs (note 921), and a button laid over the install command
// (note 930).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const HOST = 'agenticworks.cloud';
const site = path.join(__dirname, '..', 'site');
const pages = fs.readdirSync(site, { recursive: true }).map((f) => f.split(path.sep).join('/'))
  .filter((f) => f.endsWith('.html')).sort();
/** The page's tags of these names, each with its attributes */
const tagsOf = (page, names) => [...fs.readFileSync(path.join(site, page), 'utf8').matchAll(new RegExp(`<(${names})\\s([^>]*)>`, 'g'))]
  .map(([, name, rest]) => ({ name, ...Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])) }));

/** The file the site serves at `address`, as `page` gives it: a folder's is its index.html; null for another site's. */
function served(page, address) {
  const url = new URL(address, `https://${HOST}/${page}`);
  if (url.host !== HOST) return null;
  return path.join(site, decodeURIComponent(url.pathname), url.pathname.endsWith('/') ? 'index.html' : '');
}
const isFile = (f) => fs.existsSync(f) && fs.statSync(f).isFile();

test("every picture and link to a file of the site's own leads to one that is there", () => {
  const given = pages.flatMap((page) => tagsOf(page, 'a|img|link').map((t) => ({ page, address: t.name === 'img' ? t.src : t.href })));
  assert.ok(pages.includes('blog/index.html') && given.length > pages.length, 'the pages were read');
  assert.deepStrictEqual(given.filter(({ page, address }) => { const f = served(page, address); return f && !isFile(f); }), []);
});

test("the page's link to VirusTotal is for the release that the site's installer installs", () => {
  const [, sha] = fs.readFileSync(path.join(site, 'install'), 'utf8').match(/^AGENTIC_WORKS_SHA256="([0-9a-f]{64})"$/m);
  const links = tagsOf('index.html', 'a').map((t) => new URL(t.href, `https://${HOST}/`))
    .filter((url) => url.host.endsWith('virustotal.com')).map((url) => url.href);
  assert.deepStrictEqual(links, [`https://www.virustotal.com/gui/file/${sha}`]);
});

test('on the front page nothing lies over the install command', () => {
  // The Copy button did, and hid the command's end on a phone.
  const [, style] = fs.readFileSync(path.join(site, 'index.html'), 'utf8').match(/<style>([\s\S]*?)<\/style>/);
  assert.doesNotMatch(style, /position\s*:\s*(absolute|fixed|sticky)/);
});

test('each picture says in words what it shows', () => {
  const pictures = pages.flatMap((page) => tagsOf(page, 'img').map((t) => ({ page, src: t.src, alt: t.alt })));
  assert.ok(pictures.length, 'there are some');
  assert.deepStrictEqual(pictures.filter((p) => !(p.alt || '').trim()), []);
});
