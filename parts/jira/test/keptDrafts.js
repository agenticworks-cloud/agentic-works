'use strict';
// What he has typed in an item tab outlasts the tab's page: a reload of the window, or a restart of the extensions, which
// has another page take its place (note 320, "After the extensions restart"). The same stories for the ticket's page and
// the Confluence page's (notes 410 and 420).
const test = require('node:test'); const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
/** What VS Code keeps for its pages: each page made with it has the same. */
const store = () => new JSDOM('', { url: 'https://example.com/' }).window.sessionStorage;
/** Sends a page the host's messages. What a listener of the page's own throws, jsdom would only print: it is thrown here. */
function sendTo(w) {
  const threw = []; w.addEventListener('error', (e) => threw.push(e.error));
  return (data) => { w.dispatchEvent(new w.MessageEvent('message', { data })); if (threw.length) throw threw[0]; };
}
const shown = (el) => { for (let n = el; n; n = n.parentElement) if (n.hidden) return false; return !!el; };
/** All there is to read in an element, in its boxes too. */
const read = (el) => (el.hidden ? '' : (el.value || '') + [...el.childNodes].map((n) => (n.nodeType === 1 ? read(n) : n.data || '')).join('\n'));
const says = (x) => [...x.d.querySelectorAll('.status-msg')].filter((el) => !el.hidden).map((el) => el.textContent);
/** How many comments and replies the page lists. */
const listed = (x) => x.d.querySelectorAll('.comment').length;
/** What the host was told last: whether an editor is open, and whether there is text he typed. */
const told = (x) => ['editing', 'unsent'].map((type) => (x.of(type).at(-1) || { on: false }).on);
const WAITS = [{ type: 'waiting', message: 'Waiting for sign-in…' }, { type: 'loadError', message: 'Offline' }];

/**
 * @param o.page({ state, storage, shared, tab })  a page, as its test file makes it: x.posted, x.of(type), x.send(m),
 *                         x.saved(), x.scrolled (what was brought into view)
 * @param o.render(more)   the host's render of the item, `more` its test file's own options
 * @param o.bare           those options, for the item without a comment
 * @param o.item           what the page keeps of the item itself
 * @param o.viewType       the tab's
 * @param o.theirs         the selector of what shows the site's text beside a draft, and `line`, what is said of it there
 * @param o.kinds          by name, each text he can have open here:
 *   op                    its write's
 *   start(x)              opens it; none for a box that is always there
 *   box(x)                the element it is typed in, or null
 *   type(x, text)         he has it say `text`
 *   said(x)               what it says
 *   close(x)              he is done with it: Cancel, or nothing left in the box
 *   kept(text)            what the page keeps of it
 *   button(x)             its Save, Comment or Reply
 *   sent(text, over)      what goes to the host when he presses that; `over`: in place of this text, not the one it was
 *                         opened on
 *   blank                 it can be saved with nothing in it
 *   trimmed               it is saved without the spaces around it
 *   has(text)             the render's options with the site having this text in its place; none for what is new
 *   gone                  the render's options without the comment it is on; none for what is on the item itself
 *   landed(o)             for what is new: the render's options with one more comment there, { text, by, at }, or `adf` for
 *                         its text as the site gives it. `by`: his, unless 'other' or 'nobody'
 *   elsewhere(o)          those with that comment in another thread, where there are any
 *   atTop                 it is where a page starts, so nothing has to be brought into view
 *   apart                 it shares what is kept with another of them, which has the cursor, so it can't be open beside it
 */
function keptDrafts({ page, render, bare, item, viewType, theirs, kinds }) {
  const back = (state, more) => { const x = page({ state: { ...item, ...state } }); x.send(render(more)); return x; };
  const inView = (x, k) => x.scrolled.map((el) => el.contains(k.box(x)) || k.box(x).contains(el));
  const press = (k, x) => x.click(k.button(x));
  const answer = (k, x, kind, message) => x.send({ type: 'result', op: k.op, result: { ok: false, kind, message } });
  const offline = (k, x) => answer(k, x, 'failed', 'Offline');
  /** What is shown of the site's text, and whether it is with the button that saves `k`. */
  const beside = (x, k) => [...x.d.querySelectorAll(theirs.block)].filter(shown).map((el) => [el.open && read(el), el.parentElement.contains(k.button(x))]);

  for (const [name, k] of Object.entries(kinds)) {
    test(`${name}: kept as he types, with what it started from, until he is done with it`, () => {
      const x = page(); x.send(render());
      assert.deepStrictEqual([plain(x.saved()), told(x)], [item, [false, false]]);
      const half = () => {
        if (k.start) {
          k.start(x);
          assert.deepStrictEqual([plain(x.saved()), told(x)], [item, [true, false]], 'open, with nothing typed yet: nothing to keep');
          if (!k.apart) assert.ok(k.box(x).contains(x.d.activeElement), 'the cursor in it');
        }
        k.type(x, 'Half a se');
        assert.deepStrictEqual(plain(x.saved()), { ...item, ...k.kept('Half a se') });
        k.type(x, 'Half a sentence');
        assert.deepStrictEqual([plain(x.saved()), told(x)], [{ ...item, ...k.kept('Half a sentence') }, [true, true]]);
      };
      half();
      assert.deepStrictEqual([x.of('editing').length, x.of('unsent').length], [1, 1], 'each told once');
      k.close(x);
      assert.deepStrictEqual([plain(x.saved()), told(x)], [item, [false, false]]);
      half(); press(k, x);
      x.send({ type: 'result', op: k.op, result: { ok: true, value: {} } });
      assert.deepStrictEqual([plain(x.saved()), told(x)], [item, [false, false]], 'or it went through');
    });

    test(`${name}: a page that comes back has it open again, in its place, and saves it from where it started`, () => {
      const kept = { ...item, ...k.kept('Half a sentence') }, x = page({ state: kept });
      assert.deepStrictEqual(x.posted, [{ type: 'editing', on: true }, { type: 'unsent', on: true }, { type: 'ready' }], 'the host hears of it before there is anything to show');
      assert.deepStrictEqual(plain(x.saved()), kept);
      x.send(render());
      assert.deepStrictEqual([shown(k.box(x)), listed(x)], [true, listed(back())]);
      assert.deepStrictEqual([k.said(x), beside(x, k), says(x)], ['Half a sentence', [], []]);
      assert.strictEqual(x.d.activeElement, x.d.body, "the focus isn't taken");
      assert.deepStrictEqual([plain(x.saved()), x.of('editing').length, x.of('unsent').length], [kept, 1, 1]);
      assert.deepStrictEqual(inView(x, k), k.atTop ? [] : [true], 'brought into view');
      x.send(render());
      assert.deepStrictEqual([k.said(x), x.scrolled.length], ['Half a sentence', k.atTop ? 0 : 1], 'once');
      press(k, x);
      assert.deepStrictEqual(x.posted.at(-1), k.sent('Half a sentence'));
    });

    test(`${name}: its button is on while there is something to send that isn't on its way`, () => {
      const x = page(); x.send(render());
      const on = (y = x) => !k.button(y).disabled, typed = (text) => { k.type(x, text); return on(); };
      const open = () => { if (k.start) k.start(x); return on(); };
      assert.deepStrictEqual([open(), typed('Half a sentence'), typed('')], [!!k.has, true, !!k.blank]);
      if (k.has) assert.strictEqual(on(back(plain(x.saved()))), !!k.blank, 'emptied, in a page that comes back');
      else assert.deepStrictEqual([plain(x.saved()), told(x)[1]], [item, false], 'emptied: nothing to keep');
      if (k.start) { k.close(x); assert.strictEqual(open(), !!k.has, 'opened again'); }
      typed('Half a sentence'); press(k, x);
      assert.deepStrictEqual([on(), typed('Half a sentence and')], [false, false], 'on its way');
      offline(k, x);
      assert.strictEqual(on(), true);
    });

    if (k.has) {
      test(`${name}: not open again when it says what is there by now: its save went through`, () => {
        for (const text of ['Half a sentence', ...(k.trimmed ? ['Half a sentence '] : [])]) {
          const x = back(k.kept(text), k.has('Half a sentence'));
          assert.deepStrictEqual([shown(k.box(x)), plain(x.saved()), told(x), x.scrolled, says(x), x.d.querySelectorAll(theirs.block + ':not([hidden])').length], [false, item, [false, false], [], [], 0]);
        }
      });

      // A Save is refused while the site has another text than the one his started from, so that he writes over nobody's
      // words unseen. He sees them by the Reload it offers; a page that comes back shows them to him again
      test(`${name}: another text there by now is shown beside it, as he reloads after a refused save and in a page that comes back`, () => {
        const since = k.has('Changed there since'), kept = { ...item, ...k.kept('Half a sentence') };
        const x = page(); x.send(render()); k.start(x); k.type(x, 'Half a sentence'); press(k, x);
        answer(k, x, 'conflict', 'Changed since you opened it');
        x.click(x.d.querySelector('.status-msg .reload')); x.send(render(since));
        for (const [when, y] of [['after the Reload', x], ['in a page that comes back', back(plain(x.saved()), since)]]) {
          const [[text, near], ...more] = beside(y, k);
          assert.deepStrictEqual([k.said(y), /Changed there since/.test(text), near, more, says(y)], ['Half a sentence', true, true, [], [theirs.line]], when);
          assert.deepStrictEqual(plain(y.saved()), kept, `${when}: kept with where it started, so that the next page shows them too`);
          y.send(render(k.has('Changed once more')));
          assert.match(beside(y, k)[0][0], /Changed there since/, `${when}: what comes after isn't taken for seen`);
          press(k, y);
          assert.deepStrictEqual(y.posted.at(-1), k.sent('Half a sentence', 'Changed there since'), `${when}: he has seen them, and saves in their place`);
          offline(k, y); k.close(y); k.start(y);
          assert.deepStrictEqual(beside(y, k), [], `${when}: nothing beside it once he is done with it and opens it again`);
        }
      });

      test(`${name}: a Reload that fails after a refused save shows nothing once the item can be read again, and the save goes from where it started`, () => {
        const x = page(); x.send(render()); k.start(x); k.type(x, 'Half a sentence'); press(k, x);
        answer(k, x, 'conflict', 'Changed since you opened it');
        x.click(x.d.querySelector('.status-msg .reload'));
        x.send({ type: 'loadError', message: 'Offline' }); x.send(render(k.has('Changed there since')));
        assert.deepStrictEqual(beside(x, k), []);
        press(k, x);
        assert.deepStrictEqual(x.posted.at(-1), k.sent('Half a sentence'));
      });
    }

    if (k.gone) {
      test(`${name}: still there when the comment it is on is not`, () => {
        const x = back(k.kept('Half a sentence'), k.gone);
        assert.deepStrictEqual([shown(k.box(x)), listed(x)], [true, listed(back({}, k.gone)) + 1]);
        assert.deepStrictEqual([k.said(x), plain(x.saved()), beside(x, k), says(x)], ['Half a sentence', { ...item, ...k.kept('Half a sentence') }, [], []]);
        press(k, x);
        assert.deepStrictEqual(x.posted.at(-1), k.sent('Half a sentence'));
      });
    }

    test(`${name}: an answer to another page's save offers no Retry`, () => {
      const x = back(k.kept('Half a sentence'));
      offline(k, x);
      assert.deepStrictEqual([says(x), k.said(x)], [['Offline'], 'Half a sentence']);
      press(k, x);
      assert.deepStrictEqual(x.posted.at(-1), k.sent('Half a sentence'), 'its button sends it');
      offline(k, x);
      assert.deepStrictEqual(says(x), ['OfflineRetry'], 'and then there is one');
      if (k.landed) return;   // a new one is sent again with the time of its first try, below
      const before = x.posted.length; x.click(x.d.querySelector('.status-msg .retry'));
      assert.deepStrictEqual(x.posted.slice(before), [k.sent('Half a sentence')], 'which sends the same');
    });

    // Signed out, offline, deleted, or no longer his to see: the tab whose place this one takes had the text on it
    test(`${name}: there to be copied while its item can't be read, and in its place alone once it can`, () => {
      const x = page({ state: { ...item, ...k.kept('Half a sentence') } }), times = () => read(x.d.body).split('Half a sentence').length - 1;
      assert.strictEqual(times(), 1, 'from the start');
      for (const m of WAITS) { x.send(m); assert.strictEqual(times(), 1, m.message); }
      x.send(render());
      assert.deepStrictEqual([times(), k.said(x)], [1, 'Half a sentence']);
    });

    if (k.landed) sentUnanswered(name, k);
  }

  /** A new comment or reply he sent as the extensions went, or the network: nobody can say whether it went out. */
  function sentUnanswered(name, k) {
    const T0 = Date.parse('2026-11-20T10:00:00.000Z');   // the newest comment there is when he sends it
    const there = (after, { how = k.landed, ...more } = {}) => how({ text: 'On it', at: new Date(T0 + after).toISOString(), ...more });
    /** The page he has sent it from. */
    function sent() {
      const x = page(); x.send(render(there(0, { text: 'The newest', by: 'other' })));
      if (k.start) k.start(x);
      k.type(x, 'On it'); press(k, x);
      assert.deepStrictEqual(x.posted.at(-1), k.sent('On it'));
      return x;
    }
    /** The page that comes back after `x`, whose item has `more` by then. */
    const after = (x, more) => { const y = page({ state: plain(x.saved()) }); y.send(render(more)); return y; };
    const outcome = (x) => [shown(k.box(x)) ? k.said(x) : null, says(x)];
    const NOT_SENT = ['On it', ['Not sent']], SENT = [k.start ? null : '', []];
    const retry = (x) => x.click(x.d.querySelector('.status-msg .retry'));
    /** What goes to the host when he sends it again. The host looks for the first try before it sends another: his, with
     *  these words, newer than the newest comment there was at that try. */
    const AGAIN = { ...k.sent('On it'), since: T0 };

    test(`${name}, sent and not answered: done with once it is there, else kept and said not to be sent`, () => {
      const x = sent();
      for (const [what, more, want] of [
        ['his, with these words, since he sent it', there(5000), SENT],
        ['none', undefined, NOT_SENT],
        ['his with these words, from before', there(0), NOT_SENT],
        ["another's with these words", there(5000, { by: 'other' }), NOT_SENT],
        ["nobody's with these words", there(5000, { by: 'nobody' }), NOT_SENT],
        ['his with other words', there(5000, { text: 'On it now' }), NOT_SENT],
        ["his, which can't be read", there(5000, { adf: { type: 'text' } }), NOT_SENT],
        ...(k.elsewhere ? [['his with these words, in another thread', there(5000, { how: k.elsewhere }), NOT_SENT]] : []),
        ...(k.gone ? [['the comment it is under is gone', k.gone, NOT_SENT]] : []),
      ]) {
        const y = after(x, more), open = want === NOT_SENT;
        assert.deepStrictEqual([outcome(y), told(y)], [want, [open, open]], what);
      }
      const unnamed = page({ state: plain(x.saved()) }); unnamed.send({ ...render(there(5000, { by: 'other' })), me: { accountId: null } });
      assert.deepStrictEqual(outcome(unnamed), SENT, "while whose it is can't be told");
    });

    // The site may have it all the same: a time out, or a network that went before the answer came, is told as a failure
    test(`${name}, sent, and told that it failed: looked for as well, in this page and in one that comes back`, () => {
      const x = sent(); offline(k, x);
      assert.deepStrictEqual([outcome(after(x, there(5000))), outcome(after(x))], [SENT, NOT_SENT]);
      x.send(render());
      assert.deepStrictEqual(outcome(x), ['On it', ['OfflineRetry']], 'not there: he can still send it again from what he was told');
      x.send(render(there(5000)));
      assert.deepStrictEqual(outcome(x), SENT);
    });

    test(`${name}, sent again by Retry and not answered: looked for as well`, () => {
      const x = sent(); offline(k, x); retry(x);
      assert.deepStrictEqual(x.posted.at(-1), AGAIN);
      assert.deepStrictEqual([outcome(after(x, there(5000))), outcome(after(x))], [SENT, NOT_SENT]);
    });

    test(`${name}, said not to be sent: he can send it again, and a later look that finds it is done with it`, () => {
      const x = sent(), again = after(x);
      press(k, again);
      assert.deepStrictEqual(again.posted.at(-1), AGAIN);
      again.send(render(there(5000)));
      assert.strictEqual(k.said(again), 'On it', 'not while that one is on its way');
      const later = after(x); later.send(render(there(5000)));
      assert.deepStrictEqual(outcome(later), SENT);
    });

    test(`${name}, sent again: with the time of its first try each time; another text is a new one`, () => {
      const since = there(5000, { text: 'Since then', by: 'other' }), x = sent();
      offline(k, x); x.send(render(since)); press(k, x);
      assert.deepStrictEqual(x.posted.at(-1), AGAIN, 'by its button');
      offline(k, x); retry(x);
      assert.deepStrictEqual(x.posted.at(-1), AGAIN, 'by Retry');
      offline(k, x);
      const y = after(x, since); press(k, y);
      assert.deepStrictEqual(y.posted.at(-1), AGAIN, 'in a page that comes back');
      offline(k, y); k.type(y, 'On it now'); retry(y);
      assert.deepStrictEqual(y.posted.at(-1), AGAIN, 'Retry sends the first, and with its time, though the box says something else by now');
      offline(k, y); k.type(y, 'On it now too'); press(k, y);
      assert.deepStrictEqual(y.posted.at(-1), k.sent('On it now too'), 'which its button sends');
      if (k.start) return;
      const first = page(); first.send(render(bare)); k.type(first, 'On it'); press(k, first); offline(k, first); first.send(render(since));
      for (const time of ['once', 'twice']) {
        press(k, first);
        assert.deepStrictEqual(first.posted.at(-1), { ...k.sent('On it'), since: 0 }, `there was none at its first try: ${time}`);
        offline(k, first);
      }
    });

    test(`${name}, sent and typed in since: another text, of which a page that comes back says nothing`, () => {
      for (const answered of [() => {}, offline]) {
        const x = sent(); answered(k, x); k.type(x, 'On it now');
        assert.deepStrictEqual(plain(x.saved()), { ...item, ...k.kept('On it now') });
        assert.deepStrictEqual(outcome(after(x, there(5000))), ['On it now', []]);
      }
    });
  }

  test('all he has typed at once comes back, and the lowest is brought into view, also with every comment gone', () => {
    const all = Object.values(kinds).filter((k) => !k.apart), merged = {};
    for (const k of all) for (const [part, held] of Object.entries(k.kept(`of ${k.op}`))) merged[part] = part === 'edits' || part === 'replies' ? { ...merged[part], ...held } : held;
    for (const x of [back(merged), back(merged, bare)]) {
      assert.deepStrictEqual(all.map((k) => shown(k.box(x)) && k.said(x)), all.map((k) => `of ${k.op}`));
      assert.deepStrictEqual(plain(x.saved()), { ...item, ...merged });
      assert.deepStrictEqual(inView(x, all.at(-1)), [true]);
    }
  });

  test('all he had sent at once, and got no answer to: each is looked for', () => {
    const all = Object.values(kinds).filter((k) => k.landed), x = page(); x.send(render());
    for (const k of all) { if (k.start) k.start(x); k.type(x, `of ${k.op}`); press(k, x); }
    assert.deepStrictEqual(says(back(plain(x.saved()))), all.map(() => 'Not sent'));
  });

  test('a page that comes back with nothing typed says so, whatever its tab was left saying, and is as a new one', () => {
    const x = page({ state: item });
    assert.deepStrictEqual(x.posted, [{ type: 'editing', on: false }, { type: 'unsent', on: false }, { type: 'ready' }]);
    assert.strictEqual(read(x.d.body), read(page().d.body));
    x.send(render());
    assert.deepStrictEqual([x.of('editing').length, x.of('unsent').length, x.scrolled], [1, 1, []]);
  });

  test('what he typed is written down in the window under its tab, marked for every window, and told to a host that asks', () => {
    const [k] = Object.values(kinds), storage = store(), shared = store(), typed = page({ storage, shared, tab: 'one' });
    typed.send(render());
    if (k.start) k.start(typed);
    k.type(typed, 'Half a sentence');
    assert.deepStrictEqual([JSON.parse(storage.getItem(`${viewType}:one`)), shared.getItem('jay.unsent:w1:one')], [{ ...item, ...k.kept('Half a sentence') }, '1']);
    const other = page({ storage, shared, tab: 'two' });
    assert.deepStrictEqual(other.posted, [{ type: 'ready', typed: ['one'] }]);
    k.close(typed);
    other.send({ type: 'typed' });
    assert.deepStrictEqual(other.of('typed'), [{ type: 'typed', typed: [] }]);
  });

  test('a page whose item has not loaded keeps what the one before it held; a new one, which item it is', () => {
    const [k] = Object.values(kinds), kept = { ...item, ...k.kept('Half a sentence') }, x = page({ state: kept }), fresh = page();
    for (const y of [x, fresh]) for (const m of WAITS) y.send(m);
    assert.deepStrictEqual([plain(x.saved()), plain(fresh.saved())], [kept, item]);
    x.send(render());
    assert.strictEqual(k.said(x), 'Half a sentence');
  });
}

module.exports = { keptDrafts, shown, sendTo };
