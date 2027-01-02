'use strict';
// The button that opens an item's chat shows the icon a new chat would open with (note 224, "The button is an icon"):
// src/chatIcon.js, followed in a part's host as the Agents part offers it, and drawn in its pages, here in a DOM (jsdom
// from parts/agents) with each page's own styles; and its copies in the parts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { JSDOM } = require(require.resolve('jsdom', { paths: [path.join(ROOT, 'parts', 'agents')] }));
const { Services } = require('../src/services');
const { follow, draw } = require('../src/chatIcon');
const { SPLASH, CUBE, offering } = require('./chatIconOffer');

test('a host is told the icon as the Agents part starts, changes it and starts again; as that part stops, nothing', () => {
  const services = new Services({ log: assert.fail }), told = [];
  const chat = follow(services.forPart('teams'), (icon) => told.push(icon));
  assert.deepStrictEqual([chat.icon(), told], [null, []], 'no Agents part yet');
  const a = offering(SPLASH);
  services.offer('agents', 'newChatIcon', a.value);
  assert.deepStrictEqual([chat.icon(), told], [SPLASH, [SPLASH]]);
  a.change(CUBE);
  assert.deepStrictEqual([chat.icon(), told], [CUBE, [SPLASH, CUBE]]);
  services.withdraw('agents');
  assert.deepStrictEqual([chat.icon(), told], [null, [SPLASH, CUBE]], 'every part stops as the extensions restart: the open pages keep the icon');
  a.change(SPLASH);
  assert.deepStrictEqual([told.length, a.listening.size], [2, 0], 'a part that has stopped is listened to no more');
  const b = offering(SPLASH);
  services.offer('agents', 'newChatIcon', b.value);
  b.change(CUBE);
  assert.deepStrictEqual(told.slice(2), [SPLASH, CUBE]);
  // the part that follows stops: nothing of it is left on what the Agents part offers
  chat.dispose();
  b.change(SPLASH); services.withdraw('agents');
  assert.deepStrictEqual([told.length, b.listening.size, chat.icon()], [4, 0, null]);
});

test('a side bar, in sight as long as its window, hears of that part going too, and can ask whether it is there', () => {
  const services = new Services({ log: assert.fail }), told = [];
  const chat = follow(services.forPart('teams'), (icon) => told.push(icon), () => told.push('gone'));
  assert.strictEqual(chat.there(), false);
  const a = offering(null);
  services.offer('agents', 'newChatIcon', a.value);
  assert.deepStrictEqual([chat.there(), told], [true, [null]], 'there, with no icon to show');
  a.change(CUBE);
  services.withdraw('agents');
  assert.deepStrictEqual([chat.there(), told], [false, [null, CUBE, 'gone']]);
  services.offer('agents', 'newChatIcon', offering(SPLASH).value);
  assert.deepStrictEqual([chat.there(), told.slice(3)], [true, [SPLASH]]);
  chat.dispose(); services.withdraw('agents');
  assert.deepStrictEqual([chat.there(), told.length], [false, 4]);
  assert.strictEqual(follow(undefined, assert.fail, assert.fail).there(), false, 'without services');
});

test('an Agents part that was there first is followed from the start; without services there is never an icon', () => {
  const services = new Services({ log: assert.fail }), a = offering(SPLASH), told = [];
  services.offer('agents', 'newChatIcon', a.value);
  const chat = follow(services.forPart('email'), (icon) => told.push(icon));
  assert.deepStrictEqual([chat.icon(), told], [SPLASH, []]);
  a.change(CUBE);
  assert.deepStrictEqual(told, [CUBE]);
  const alone = follow(undefined, assert.fail);
  assert.strictEqual(alone.icon(), null);
  alone.dispose();
});

test('the button is the icon, its two pictures with no words; with no icon, a pill that says Claude chat', () => {
  const { document: d } = new JSDOM('<a class="link" role="button" tabindex="0" title="Open this ticket\'s Claude chat"></a>').window;
  const link = d.querySelector('a');
  const now = () => [link.className, link.textContent, [...link.children].map((x) => [x.tagName, x.className, x.getAttribute('src'), x.getAttribute('alt')])];
  const words = ['link pill', 'Claude chat', []];
  draw(link, null);
  assert.deepStrictEqual(now(), words);
  draw(link, CUBE);
  assert.deepStrictEqual(now(), ['link chaticon', '', [['IMG', 'light', CUBE.light, ''], ['IMG', 'dark', CUBE.dark, '']]]);
  draw(link, SPLASH);
  assert.deepStrictEqual(now(), ['link chaticon', '', [['IMG', 'light', SPLASH.light, ''], ['IMG', 'dark', SPLASH.dark, '']]], 'the new one in place of the old');
  draw(link, null);
  assert.deepStrictEqual(now(), words);
  assert.strictEqual(link.title, "Open this ticket's Claude chat", 'its hover, which is also its name to a screen reader, stays');
});

test("a picture that can't be drawn, a company's mark that isn't one say, gives way to the words; one replaced already changes nothing", () => {
  const { window: w } = new JSDOM('<a class="link"></a>'), link = w.document.querySelector('a');
  const fails = (img) => img.dispatchEvent(new w.Event('error')), now = () => [link.className, link.textContent, link.children.length];
  draw(link, CUBE);
  const [light, dark] = link.children;
  draw(link, SPLASH);
  fails(light); fails(dark);
  assert.deepStrictEqual(now(), ['link chaticon', '', 2], 'the pictures of the icon before');
  fails(link.children[1]);
  assert.deepStrictEqual(now(), ['link pill', 'Claude chat', 0]);
});

// a page's stylesheets, and the class of its footer
const PAGES = {
  'a conversation': ['footer', 'teams/media/conversation.css'],
  'an email thread': ['ask-footer', 'email/media/thread.css'],
  'a ticket': ['footer', 'jira/media/ticket.css'],
  'a Confluence page': ['footer', 'jira/media/ticket.css', 'jira/media/page.css'],
  "a PR's or a commit's page": ['footer', 'repos/media/repo.css'],
};
// what VS Code puts on a page's body: a light high contrast theme is also marked as a high contrast one
const THEMES = { 'vscode-light': 'light', 'vscode-dark': 'dark', 'vscode-high-contrast': 'dark', 'vscode-high-contrast vscode-high-contrast-light': 'light' };

for (const [page, [footer, ...sheets]] of Object.entries(PAGES)) {
  test(`on ${page}, the picture shown is the theme's, 16 pixels wide and high`, () => {
    const css = sheets.map((f) => `<style>${fs.readFileSync(path.join(ROOT, 'parts', f), 'utf8')}</style>`).join('');
    for (const [theme, shown] of Object.entries(THEMES)) {
      const { window: w } = new JSDOM(`${css}<body class="${theme}"><div class="${footer}"><a class="link"></a></div></body>`);
      draw(w.document.querySelector('a'), CUBE);
      const styles = [...w.document.querySelectorAll('img')].map((img) => [img.className, w.getComputedStyle(img)]);
      assert.deepStrictEqual(styles.filter(([, s]) => s.display !== 'none').map(([of]) => of), [shown], theme);
      for (const [, s] of styles) assert.deepStrictEqual([s.width, s.height], ['16px', '16px'], theme);
    }
  });
}

test('each part whose pages or side bar have the button has the same file, byte for byte, and it can be written into a page', () => {
  const own = fs.readFileSync(path.join(ROOT, 'src', 'chatIcon.js'), 'utf8');
  for (const part of ['teams', 'email', 'jira', 'repos', 'pull-requests']) {
    assert.ok(fs.readFileSync(path.join(ROOT, 'parts', part, 'src', 'chatIcon.js'), 'utf8') === own, `${part}'s copy`);
  }
  assert.ok(!own.includes('</script'));
});
