'use strict';
// Agentic Works' own lines in its parts' pages (src/pageScript.js, note 150), run here as a page of VS Code's would run
// them (test/webviewPage.js).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { addToPages } = require('../src/pageScript');
const { Webview, PAGE, openPage } = require('./webviewPage');

const settle = () => new Promise((r) => setTimeout(r, 5));

test('the lines run before the page\'s own scripts, in every page set, and what was set reads back as it was', () => {
  const webview = new Webview(), heard = [];
  addToPages(webview, 'aw.first', (say) => say(window.marks.length), (v) => heard.push(v));
  for (const html of [PAGE, PAGE.replace('second()', 'third()')]) {
    webview.html = html;
    assert.strictEqual(webview.html, html);
    const at = html.indexOf('<script'), set = webview.set[webview.set.length - 1];
    assert.strictEqual(set.slice(0, at), html.slice(0, at));
    assert.strictEqual(set.slice(at).replace(/^<script nonce="abc">[\s\S]*?<\/script>/, ''), html.slice(at), 'one script more, and nothing else');
    const page = openPage(webview, { marks: [], second() {}, third() {} });
    assert.deepStrictEqual(page.sent, [{ type: 'aw.first', value: 0 }, { type: 'ready' }], 'the page has its own acquireVsCodeApi all the same');
  }
  assert.deepStrictEqual(heard, [0, 0]);
});

test('the part never hears what they say, and everything else as VS Code gives it', () => {
  const webview = new Webview(), part = { got: [] }, subs = [], said = [];
  addToPages(webview, 'aw.first', () => {}, (v) => said.push(v));
  const sub = webview.onDidReceiveMessage(function (m) { this.got.push(m); return `answer to ${m && m.type}`; }, part, subs);
  assert.deepStrictEqual(subs, [sub], 'among the disposables it named');
  const answers = [{ type: 'aw.first', value: true }, { type: 'ready' }, null, undefined, 'text', { type: 'aw.other' }].map((m) => webview.receive(m));
  assert.deepStrictEqual(part.got, [{ type: 'ready' }, null, undefined, 'text', { type: 'aw.other' }]);
  assert.deepStrictEqual(said, [true]);
  assert.ok(answers[1].includes('answer to ready'), 'its answer goes back');
  sub.dispose();
  webview.receive({ type: 'ready' });
  assert.strictEqual(part.got.length, 5, 'no more once it has let go');
});

test('two of them go in the same page, each with a word of its own, whichever is added first', () => {
  const webview = new Webview(), one = [], two = [], part = [];
  addToPages(webview, 'aw.one', (say) => say('1'), (v) => one.push(v));
  webview.onDidReceiveMessage((m) => part.push(m.type));
  addToPages(webview, 'aw.two', (say) => { say('2'); say('3'); }, (v) => two.push(v));
  webview.html = PAGE;
  openPage(webview, { second() {} });
  assert.deepStrictEqual([one, two, part], [['1'], ['2', '3'], ['ready']]);
  assert.strictEqual(webview.set[0].match(/<script nonce="abc">/g).length, 3, 'one script of ours, before the page\'s two');
});

test('lines of ours that fail leave the page and the other lines as they are', async () => {
  const webview = new Webview(), two = [];
  addToPages(webview, 'aw.one', () => { throw new Error('no'); }, () => {});
  addToPages(webview, 'aw.two', (say) => say('2'), (v) => two.push(v));
  webview.html = PAGE;
  const page = openPage(webview, { second() {} });
  await settle();
  assert.deepStrictEqual([page.sent, two], [[{ type: 'aw.two', value: '2' }, { type: 'ready' }], ['2']]);
});

test('in every page there is, Agentic Works\' own and its parts\', the lines have a script to go before', () => {
  const root = path.join(__dirname, '..'), parts = path.join(root, 'parts'), pages = [], without = [];
  for (const dir of [path.join(root, 'src'), ...fs.readdirSync(parts).map((part) => path.join(parts, part, 'src'))]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
      const source = fs.readFileSync(path.join(dir, name), 'utf8').replaceAll('${nonce}', 'abc');
      if (/<!doctype html>/i.test(source)) pages.push([path.relative(root, path.join(dir, name)), source]);
    }
  }
  for (const [file, source] of pages) {
    const scripts = [...source.matchAll(/<script\b/g)].map((m) => source.slice(m.index));
    const taken = scripts.every((from) => {   // whichever of its scripts comes first
      const webview = new Webview();
      addToPages(webview, 'aw.first', () => {}, () => {});
      webview.html = from;
      return webview.set[0].startsWith('<script nonce="abc">(function first(');
    });
    if (!scripts.length || !taken) without.push(file);
  }
  assert.deepStrictEqual(without, []);
  assert.ok(pages.length >= 20, `${pages.length} pages`);
});

test('a page that lets no script run is set as it is', () => {
  const webview = new Webview(), html = '<html><body>Not signed in</body></html>';
  addToPages(webview, 'aw.first', () => {}, () => {});
  webview.html = html;
  assert.deepStrictEqual([webview.set, webview.html], [[html], html]);
});
