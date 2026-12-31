'use strict';
// Whether the user is in a chat's tab, as far as VS Code tells (note 221, "The keyboard in a new tab"): its box has the
// keyboard only then. He is from when he opens the tab, or it is shown to him, until another tab is in front. VS Code also
// brings a tab to the front by itself, for a page that took the focus late: one that he has left is his again by that only
// once its page has said that it is without the focus ("The keyboard in a chat he comes back to").
const assert = require('assert');
const { createStays } = require('../src/stay');

const PAGE = { input: { viewType: 'mainThreadWebview-agenticWorks.getStarted' } }, TICKET = { input: { viewType: 'mainThreadWebview-jay.issue' } };
const CHAT = { input: { viewType: 'mainThreadWebview-perch.session' } };
const FILE = { input: { uri: {} } }, DRAWING = { input: { viewType: 'acme.drawing', uri: {} } }, DIFF = { input: { original: {}, modified: {} } }, TERMINAL = { input: {} };

/** A window with chats' tabs, its clock standing still. As VS Code does, it tells of every change among its tabs, and then
 *  a tab itself only what is new of that one: its first word where the tab was asked for beside, as its column is known
 *  then. A closed one has no `active` any more. `gives`: whether VS Code gives a page that has just loaded its focus only
 *  where he is still in the tab, as since 1.150. */
function aWindow({ gives = true } = {}) {
  let on = 0; const tabGroups = {}, stays = createStays({ vscode: { window: { tabGroups } }, now: () => 1e12 + on, givesFocus: () => gives, isChat: (t) => t === CHAT });
  const open = (inFront, { column = false } = {}) => {
    let told, closed = () => {}, known = column; const panel = { visible: true, active: inFront, onDidChangeViewState: (f) => { told = f; }, onDidDispose: (f) => { closed = f; } }, said = [], stay = stays.stayIn(panel, inFront, (m) => said.push(m));
    const is = (visible, active, tab) => {
      tabGroups.activeTabGroup = tab && { activeTab: tab }; stays.tabsChanged();
      if (known && panel.visible === visible && panel.active === active) return;
      known = true; Object.assign(panel, { visible, active }); told();
    };
    const close = () => { Object.defineProperty(panel, 'active', { get() { throw new Error('Webview is disposed'); } }); closed(); };
    return { stay, said, is, close, front: () => is(true, true, CHAT), behind: (tab, visible = true) => is(visible, false, tab) };
  };
  return { stays, open, opened: (...tabs) => stays.tabsChanged({ opened: tabs }), wait: (ms) => { on += ms; } };
}

/** What the steps do, with the chat's tab `t`: another tab in front, beside it or over it; and so on. A number: so many ms go by. */
const STEP = {
  file: ({ t }) => t.behind(FILE), 'file over it': ({ t }) => t.behind(FILE, false), drawing: ({ t }) => t.behind(DRAWING), diff: ({ t }) => t.behind(DIFF), terminal: ({ t }) => t.behind(TERMINAL),
  unknown: ({ t }) => t.behind(undefined), empty: ({ t }) => t.behind({}),
  page: ({ t }) => t.behind(PAGE), ticket: ({ t }) => t.behind(TICKET), 'page over it': ({ t }) => t.behind(PAGE, false), chat: ({ t }) => t.behind(CHAT),
  back: ({ t }) => t.front(), 'in front': ({ t }) => t.front(), shown: ({ t }) => { t.stay.shown(); t.front(); }, asked: ({ t }) => t.stay.shown(),
  'new chat': ({ w }) => { w.open(true); }, 'chat behind': ({ w }) => { w.open(false); }, 'chat asked': ({ w }) => { w.open(false).stay.shown(); }, opened: ({ w }) => w.opened(FILE, CHAT, PAGE), 'file opened': ({ w }) => w.opened(FILE),
  ready: ({ t }) => t.stay.ready(), focus: ({ t }) => { t.stay.focused(); },
  // its page: without the focus since the last word to it that he has left, or since the one before; and clicked in by him
  away: ({ t }) => t.stay.heard({ away: t.said.at(-1).left }), 'away before': ({ t }) => t.stay.heard({ away: t.said.at(-2).left }), clicked: ({ t }) => t.stay.heard({ clicked: true }),
};
// inFront: the tab opens with the focus. there: whether he is in it (null: he hasn't come yet); his: whether he is taken to
// be in a chat's tab now, and not in a terminal, say; yes: what its page is told, asking whether the focus it has is his
const go = ({ w, t }, steps) => { for (const s of steps) if (typeof s === 'number') w.wait(s); else STEP[s]({ w, t }); };
const is = ({ w, t }, why, steps, there, his, yes) => assert.deepStrictEqual([t.stay.there, w.stays.inChat(), t.stay.focused()], [there, his, yes], `${why}: ${steps.join(', ')}`);
const check = (why, inFront, steps, there, his, yes = there === true, o) => {
  const w = aWindow(o), at = { w, t: w.open(inFront) };
  go(at, steps); is(at, why, steps, there, his, yes);
};

check('just opened', true, [], true, true);
check('opened behind what he is in', false, [], null, false);
check('and he comes to it', false, [60000, 'back'], true, true);
for (const tab of ['file', 'file over it', 'page over it']) {
  check('left', true, [60000, tab], false, false);
  check('left, and in front again', true, [60000, tab, 'back'], false, false);
}
check('nothing is said of one that he hasn\'t come to', false, ['file'], null, false);
// VS Code says nothing more of a tab that is closed while it is in front, nor has it a page to be told anything
for (const [inFront, there] of [[true, false], [false, null]]) { const w = aWindow(), t = w.open(inFront); t.close(); assert.deepStrictEqual([t.stay.there, w.stays.inChat(), t.said], [there, false, []]); }

// Once its page is without VS Code's focus, and all of that which was on its way there has come, only he can bring the tab to
// the front. He may be quicker there and back than its page says so. Each time that he leaves it, the page has to say so anew
for (const tab of ['file', 'file over it', 'page over it', 'chat']) {
  check('left, and its page without the focus', true, [60000, tab, 'away'], false, false);
  check('left, its page without the focus, and in front again', true, [60000, tab, 'away', 60000, 'back'], true, true);
  check('left again, and in front again', true, [60000, tab, 'away', 'back', 60000, tab, 'back'], false, false);
  check('left again, its page without the focus, and in front again', true, [60000, tab, 'away', 'back', 60000, tab, 'away', 'back'], true, true);
}
check('the same for one that he came to only later', false, [60000, 'back', 60000, 'file', 'away', 'back'], true, true);
check('and from a page in front of it on to a file', true, [100, 'page', 'file', 'away', 'back'], true, true);
check('in front again before its page is without the focus', true, [60000, 'file', 'back', 'away'], true, false);
check('that page has had the focus since', true, [60000, 'file', 'back', 'away', 'focus', 999], true, true);
check('and a second ago', true, [60000, 'file', 'back', 'away', 'focus', 1000], true, false);
// it was in front by itself, and he has left it once more: what the page says of the time before is too old
check('an old word of its page', true, [60000, 'file', 'back', 'file', 'away before', 'back'], false, false);
check('and the new one', true, [60000, 'file', 'back', 'file', 'away before', 'away', 'back'], true, true);
check('shown to him before its page is without the focus', true, [60000, 'file', 'shown', 'away', 499, 'page'], true, true);
// back in it he is taken to be there as in one just opened, and no longer: a page beside it is his going there, however he
// opened the chat
check('back in it, and then a page', true, [60000, 'file', 'away', 'back', 499, 'page'], true, true);
check('back in it, and then a page, later', true, [60000, 'file', 'away', 'back', 500, 'page'], false, false);
check('back in it for five seconds', true, [60000, 'file', 'away', 'back', 4999], true, true);
check('back in it for longer', true, [60000, 'file', 'away', 'back', 5000], true, false);
// He clicks in its page: he is there, whatever brought the tab to the front, and also where VS Code says so only later
check('in front by itself, and clicked in', true, [60000, 'file', 'back', 'clicked'], true, false);
check('clicked in, and then in front', true, [60000, 'file', 'clicked', 'back'], true, true);
check('clicked in, and left again', true, [60000, 'file', 'back', 'clicked', 'file'], false, false);
check('clicked in before he came to it, by VS Code\'s word', false, ['clicked'], null, false);

// Its page is told each time that he leaves the tab, by the next number, till it has said that it is without the focus. Not
// of one that he hasn't come to, nor of one that is still his, or in front
const OLD = { gives: false };
for (const [inFront, steps, said, o] of [
  [true, [60000], []], [true, [60000, 'file'], [1]], [true, [60000, 'file', 'back'], [1]], [true, [60000, 'file', 'back', 'file'], [1, 2]],
  [true, [60000, 'file', 'away', 'file over it'], [1]], [true, [60000, 'file', 'away', 'back', 'file'], [1, 2]], [true, [60000, 'file', 'shown', 'file'], [1, 2]],
  [true, [100, 'page'], []], [true, [100, 'page', 'asked'], []], [true, [100, 'page', 'file'], [1]], [false, ['file'], []],
  ...['new chat', 'chat asked'].flatMap((other) => [[true, [100, 'page', other], [1]], [true, [100, other, 'page'], [1]], [true, [100, other], []]]),
  [true, [60000, 'file', 'asked', 'file over it'], [1]], [true, [5000, 'ready'], [], OLD],
]) { const w = aWindow(o), t = w.open(inFront); go({ w, t }, steps); assert.deepStrictEqual(t.said, said.map((left) => ({ left })), steps.join(', ')); }

// Shown to him on purpose it is his again: at once where it is in front, else once VS Code says that it is
check('shown again', true, [60000, 'file', 'back', 'asked'], true, true);
check('shown again, and not in front yet', true, [60000, 'file', 'asked'], null, false);
check('shown again, and then in front', true, [60000, 'file', 'asked', 'back'], true, true);
check('shown again, and left again', true, [60000, 'file', 'shown', 'file'], false, false);

// As he opens a chat by a click in a page VS Code can put that page in front once more, by itself, for some 0.3 s: the chat
// is his all the same. For half a second, with a web page in front and the chat in sight beside it. Not a file, nor a
// drawing's editor, nor what can't be told, and not once another chat has come to the front since
check('a page in front of it', true, [499, 'page'], true, true);
check('a page in front of it, and it again', true, [100, 'page', 200, 'back'], true, true);
check('a page in front of it, later', true, [500, 'page'], false, false);
check('shown just now', true, [60000, 'shown', 499, 'page'], true, true);
check('shown before', true, [60000, 'shown', 500, 'page'], false, false);
for (const tab of ['file', 'drawing', 'diff', 'terminal', 'unknown', 'empty', 'page over it', 'chat']) check('no page beside it', true, [100, tab], false, false);
check('another chat opened since', true, [100, 'new chat', 'page'], false, true);
check('one opened behind it', true, [100, 'chat behind', 'page'], true, true);
check('shown again meanwhile', true, [100, 'page', 'asked'], true, true);
// From that page he goes on to a file, and VS Code says nothing of it to the chat's tab: he has left it, though the page,
// or the tab, is in front again after that. Not as another page is, nor while it says of no tab that it is in front
for (const tab of ['file', 'drawing', 'diff', 'terminal', 'empty']) for (const then of [[], ['page'], ['back']]) check('from the page on to another tab', true, [100, 'page', tab, ...then], false, false);
for (const tab of ['ticket', 'unknown']) for (const then of [[], ['page'], ['back']]) check('from the page to no such tab', true, [100, 'page', tab, ...then], true, true);
check('from the page on to another chat', true, [100, 'page', 'new chat'], false, true);
// a page left in front so longer than he is taken to be in the chat: he has gone to it
check('the page still in front', true, [100, 'page', 4899], true, true);
check('the page still in front, five seconds after he came', true, [100, 'page', 4900], true, false, false);

// On a busy machine VS Code brings the tab to the front seconds after it was asked for, and says so then: till its page is
// there, his time in it counts from that word
check('in front only now', true, [3000, 'in front', 4999], true, true);
check('in front for five seconds', true, [3000, 'in front', 5000], true, false);
check('in front only now, and then a page', true, [3000, 'in front', 499, 'page'], true, true);
check('in front only now, and then a page, later', true, [3000, 'in front', 500, 'page'], false, false);
check('in front once more, its page there', true, [3000, 'ready', 500, 'in front', 500], true, false);
// It says nothing to a tab that opens in a group it knows, as a second chat's does beside the first: only that one opened
check('opened only now', true, [3000, 'opened', 4999], true, true);
check('opened five seconds ago', true, [3000, 'opened', 5000], true, false);
check('opened only now, and then a page', true, [3000, 'opened', 499, 'page'], true, true);
check('opened only now, and then a page, later', true, [3000, 'opened', 500, 'page'], false, false);
// It may say only later that this one is in front. The half second starts with that, once, and his five seconds don't
check('opened, in front only later, and then a page', true, [3000, 'opened', 600, 'in front', 499, 'page'], true, true);
check('opened, in front only later, and then a page, later', true, [3000, 'opened', 600, 'in front', 500, 'page'], false, false);
check('opened, its page there, in front only later, and then a page', true, [3000, 'opened', 300, 'ready', 300, 'in front', 499, 'page'], true, true);
check('opened five seconds ago, in front since', true, [3000, 'opened', 600, 'in front', 4399], true, true);
check('opened five seconds ago, in front since, and longer', true, [3000, 'opened', 600, 'in front', 4400], true, false);
check('in front once more by itself, and then a page', true, ['in front', 100, 'page', 300, 'back', 100, 'page'], false, false);
check('asked for once more, in front only later, and then a page', true, ['in front', 100, 'page', 'asked', 3000, 'opened', 600, 'back', 499, 'page'], true, true);
check('asked for once more, in front only later, and then a page, later', true, ['in front', 100, 'page', 'asked', 3000, 'opened', 600, 'back', 500, 'page'], false, false);
check('asked for while in front, in front once more by itself, and then a page', true, ['in front', 1000, 'asked', 100, 'page', 300, 'back', 100, 'page'], false, false);
check('another opened, its page there', true, [3000, 'ready', 500, 'opened', 500], true, false);
check('a file opened behind it', true, [3000, 'file opened', 2000], true, false);
check('left, and a chat opened behind the file', true, [60000, 'file', 'opened'], false, false);
// Only its first word on the tab says that he is there. Another chat's tab that opens after it, or this one in front once
// more by itself, says nothing of him: he may be in a terminal by then
for (const first of ['in front', 'opened']) {
  check('there, and another opened', true, [3000, first, 3000, 'opened', 1999], true, true);
  check('there, and another opened, five seconds later', true, [3000, first, 3000, 'opened', 2000], true, false);
  check('there, and another opened, and then a page', true, [3000, first, 400, 'opened', 100, 'page'], false, false);
}
check('there, and in front once more', true, [3000, 'in front', 100, 'page', 2900, 'back', 2000], true, false);
check('he came to it, and another opened', false, [60000, 'back', 3000, 'opened', 2000], true, false);
// Its first word since it was last asked for, that is, where one is to come: not of a tab that is in front already
check('asked for once more before it is there', true, [100, 'asked', 2900, 'in front', 4999], true, true);
check('asked for once more behind a page', true, ['in front', 100, 'page', 'asked', 3000, 'back', 4999], true, true);
check('asked for once more, there, and another opened', true, ['in front', 1000, 'asked', 3000, 'opened', 2000], true, false);
check('shown again, in front only now', true, [60000, 'file', 'asked', 3000, 'back', 4999], true, true);
check('shown again, and another opened', true, [60000, 'file', 'asked', 3000, 'back', 3000, 'opened', 2000], true, false);

// He is taken to be in it, and not in a terminal, say, for five seconds after he came, but only for one once its page is
// there, and for one after that page had VS Code's focus
check('its page not there yet', true, [4999], true, true);
check('its page not there yet, five seconds after he opened it', true, [5000], true, false);
check('came to it just now', false, [60000, 'back', 4999], true, true);
check('shown five seconds ago', true, [60000, 'shown', 5000], true, false);
check('its page there', true, [3000, 'ready', 999], true, true);
check('its page there for a second', true, [3000, 'ready', 1000], true, false);
check('its page there, five seconds after he opened it', true, [4500, 'ready', 500], true, false);
check('its page has had the focus', true, [3000, 'ready', 9000, 'focus', 999], true, true);
check('its page has had the focus, a second ago', true, [3000, 'ready', 500, 'focus', 1000], true, false);
check('its page has had the focus a second ago, and not said yet that it is there', true, [100, 'focus', 1000], true, false);

// A page long in coming has VS Code's focus only where he is still there, since 1.150. Before, it has it wherever he is by
// then: the tab is as one that he has left. Not where the page was there in time, and has the focus again later
for (const first of ['ready', 'focus']) {
  check('its page there after five seconds', true, [5000, first], true, first === 'focus');
  check('in an older version', true, [5000, first], false, false, false, OLD);
  check('in an older version, in time', true, [4999, first, 60000], true, false, true, OLD);
}
check('in an older version, in front only now', true, [3000, 'in front', 4999, 'ready'], true, true, true, OLD);
check('in an older version, another opened meanwhile', true, [3000, 'in front', 3000, 'opened', 2000, 'ready'], false, false, false, OLD);
check('its page asks first of all', true, [5000], true, false, false, OLD);
check('the same, and shown again', true, [5000, 'ready', 'shown'], true, true, true, OLD);
// it is in front all the time, so its page can say nothing yet; he clicks in it, or goes to a file and back
check('the same, and clicked in', true, [5000, 'ready', 'clicked'], true, false, true, OLD);
check('the same, and back in it', true, [5000, 'ready', 'file', 'away', 'back'], true, true, true, OLD);

// of two, he is in the one that he came to last, whichever is older
{
  const w = aWindow(), [a, b] = [w.open(true), w.open(true)]; a.behind(FILE, false); assert.deepStrictEqual([a.stay.there, b.stay.there, w.stays.inChat()], [false, true, true]);
  w.wait(60000); b.behind(FILE, false); a.stay.shown(); a.front(); assert.deepStrictEqual([a.stay.there, b.stay.there, w.stays.inChat()], [true, false, true]);
}
// two opened at once, the second beside the first, of which VS Code says only then that it was in front
{ const w = aWindow(), [a, b] = [w.open(true), w.open(true)]; a.front(); b.behind(PAGE); assert.strictEqual(b.stay.there, true); }
// one shown to him that isn't in front yet: he is on his way there, so a page in front of the first is his leaving that,
// before it is shown or after
{ const w = aWindow(), [a, b] = [w.open(true), w.open(false)]; b.stay.shown(); a.behind(PAGE); assert.strictEqual(a.stay.there, false); }
{ const w = aWindow(), [a, b] = [w.open(true), w.open(false)]; a.behind(PAGE); b.stay.shown(); assert.deepStrictEqual([a.stay.there, b.stay.there], [false, null]); }
// from the page in front of the second on to the first, in another group: one that he had left, and one he hadn't come to
for (const [first, there] of [[true, false], [false, true]]) {
  const w = aWindow(), [a, b] = [w.open(first), w.open(true)]; a.behind(CHAT); b.behind(PAGE); assert.strictEqual(b.stay.there, true);
  a.front(); assert.deepStrictEqual([a.stay.there, b.stay.there, w.stays.inChat()], [there, false, there]);
}
// from one to the other and back, by their titles
{
  const w = aWindow(), [a, b] = [w.open(true), w.open(false)], away = (t) => t.stay.heard({ away: t.said.at(-1).left }), are = () => [a.stay.there, b.stay.there, w.stays.inChat()];
  w.wait(60000); a.behind(CHAT, false); b.front(); away(a); assert.deepStrictEqual([are(), a.said, b.said], [[false, true, true], [{ left: 1 }], []]);
  b.behind(CHAT, false); a.front(); away(b); assert.deepStrictEqual([are(), b.said], [[true, false, true], [{ left: 1 }]]);
  // the page of the first said it only now that the other is in front again: that one stays his
  a.behind(CHAT, false); b.front(); away(a); assert.deepStrictEqual(are(), [false, true, true]);
}
assert.strictEqual(aWindow().stays.inChat(), false, 'no chat at all');

// A chat that he opened, or was shown, by a click in a page (Get started's, a ticket's): on a busy machine VS Code puts that
// page in front of it by itself seconds later still. It is his for as long as he is taken to be in it
const byClick = async (why, steps, there, his, yes = there === true, o) => {
  const w = aWindow(o), at = { w, t: await w.stays.fromPage(() => w.open(true)) };
  go(at, steps); is(at, `${why}, by a click in a page`, steps, there, his, yes);
};
(async () => {
  await byClick('a page in front of it', [4999, 'page'], true, true);
  await byClick('a page in front of it, five seconds after he opened it', [5000, 'page'], false, false);
  await byClick('in front only now, and then a page', [3000, 'in front', 4999, 'page'], true, true);
  await byClick('its page there, and then a page', ['ready', 999, 'page'], true, true);
  await byClick('its page there for a second, and then a page', ['ready', 1000, 'page'], false, false);
  await byClick('its page has had the focus, and then a page', ['ready', 500, 'focus', 999, 'page'], true, true);
  for (const tab of ['file', 'drawing', 'page over it', 'chat']) await byClick('no page beside it', [100, tab], false, false);
  for (const then of [[], ['page'], ['back']]) await byClick('from the page on to a file', [3000, 'page', 'file', ...then], false, false);
  await byClick('another chat opened since', [100, 'new chat', 'page'], false, true);

  // back in it, by its title: no longer by that click
  await byClick('back in it, and then a page', [60000, 'file', 'away', 'back', 499, 'page'], true, true);
  await byClick('back in it, and then a page, later', [60000, 'file', 'away', 'back', 500, 'page'], false, false);

  // shown again so, the word of VS Code that it is in front coming after all is done; and then in another way
  const w = aWindow(), t = w.open(true), at = { w, t };
  go(at, [60000, 'file']); await w.stays.fromPage(async () => t.stay.shown()); go(at, ['back', 4999, 'page']); is(at, 'shown again, by a click in a page', [], true, true, true);
  go(at, [60000, 'shown', 500, 'page']); is(at, 'and then in another way', [], false, false, false);
  // the same where its page says only then that it has been without the focus since he left
  go(at, [60000, 'shown', 60000, 'file']); await w.stays.fromPage(async () => t.stay.shown()); go(at, ['away', 'back', 4999, 'page']); is(at, 'shown again, by a click in a page, before its page', [], true, true, true);

  // it gives what opens the chat gives, or fails as that does, and is over with it: a chat opened then isn't one of these
  assert.strictEqual(await w.stays.fromPage(async () => 'opened'), 'opened');
  await assert.rejects(w.stays.fromPage(async () => { throw new Error('no'); }), /^Error: no$/);
  await assert.rejects(w.stays.fromPage(() => { throw new Error('none'); }), /^Error: none$/);
  const after = { w, t: w.open(true) }; go(after, [500, 'page']); is(after, 'opened after them', [], false, false, false);
  // two at a time, the first of them done before the chat is there
  let first, second; const done = [w.stays.fromPage(() => new Promise((r) => { first = r; })), w.stays.fromPage(() => new Promise((r) => { second = r; }))];
  first(); await done[0]; const late = { w, t: w.open(true) }; second(); await done[1]; go(late, [500, 'page']); is(late, 'opened by the second', [], true, true, true);

  // Whether VS Code is to be asked for its focus though it gives that by itself: for such a chat, while he is taken to be in it
  for (const [steps, asks] of [[[], true], [[4999], true], [[5000], false], [[100, 'file'], false], [['ready', 999], true], [['ready', 1000], false]]) {
    const its = { w, t: await w.stays.fromPage(() => w.open(true)) }; go(its, steps); assert.strictEqual(its.t.stay.fromPage(), asks, steps.join(', '));
    const other = { w, t: w.open(true) }; go(other, steps); assert.strictEqual(other.t.stay.fromPage(), false, steps.join(', '));
  }
  console.log('stay tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
