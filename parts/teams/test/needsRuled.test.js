'use strict';
// A message that is let go, by a rule of his own words (note 612) or as the model is sure it asks nothing (note 610), is
// as if it hadn't come: the row is again what it was for before it. Conversations played through the check and its
// folder: polls, passes, runs, and what he does
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const { createNeedsCheck } = require('../src/needsCheck');
const { marksOf, beneath, letsGo, reasonOf, mentionOver, pageRow, rowRecord } = require('../src/needsYou');
const { decide, VERDICT_KINDS } = require('../src/ahead');

const at = (hm) => `2026-11-17T${hm}:00Z`;
const NAMES = { me: 'Sean Ahn', a: 'Ana Silva', b: 'Ben Doe', d: 'Dana Fox' };
const CALL = [{ mentioned: { user: { id: 'me' } } }];
/** What the model says of a message, by its words; his rule is that lunch never matters. */
function judged(text) {
  if (/lunch|12:30/i.test(text)) return [false, 'yourRule'];
  if (/thanks/i.test(text)) return [false, 'thanks'];
  if (/green|attached/i.test(text)) return [false, 'fyi'];
  if (/hello/i.test(text)) return [null, null];
  return [true, null];
}

/** Whether a message is let go once it is judged: an invite, or where each is an @mention any that asks nothing. */
const goes = (kind, text) => judged(text)[1] === 'yourRule' || (kind !== 'oneOnOne' && judged(text)[0] === false);

/**
 * One conversation, of a kind of record: 'oneOnOne', 'group' (each message an @mention of him unless it says not) or
 * 'channel' (each in a thread of its own unless it says which). `model` is judged unless a test puts another there: it
 * is asked with the message's text, and with what the run read.
 * With more `windows`, each has a check of its own on the one folder, polls by itself, and in a channel searches by
 * itself, so that one finds later what another had; what he does, he does in the first.
 */
function play(kind, { windows = 1 } = {}) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-ruled-')), 'needs'), store = createNeedsStore({ dir });
  let clock = Date.parse(at('08:00')), shown = null, claim = null, runs = 0, read = null, cleared = '';
  const messages = [], logged = [], lagging = new Set(), seen = new Set(), ran = new Set(), off = new Set();
  let every = false;   // every new message in a group chat counts
  const channel = kind === 'channel', key = channel ? 'channel:T/C' : 'chat:c', alive = () => true;
  const all = Array.from({ length: windows }, (_, i) => {
    const w = { found: new Set(), view: null };
    w.n = createNeedsCheck({ store: i ? createNeedsStore({ dir }) : store, now: () => clock, mentionsOnly: () => !every, off: () => off, channelsOn: () => true, channelName: () => null,
      onView: (v) => { w.view = v; }, log: (e) => logged.push(e), foldOn: () => true, tldrOn: () => true, lineShown: () => (channel ? null : shown) });
    w.n.signedIn('me');
    return w;
  });
  const { n } = all[0];
  // the folder changed: every window draws it
  const drawn = () => { if (windows > 1) for (const w of all) w.n.render(); return t; };
  const newestFirst = (list) => [...list].sort((x, y) => Date.parse(y.createdDateTime) - Date.parse(x.createdDateTime));
  const add = (from, hm, text, { thread = null, mention = true, id = `${from}${hm}` } = {}) => {
    messages.push({ id, messageType: 'message', createdDateTime: at(hm), from: { user: { id: from, displayName: NAMES[from] } },
      body: { content: text }, thread: thread || id, ...(from !== 'me' && kind !== 'oneOnOne' && mention ? { mentions: CALL } : {}) });
    clock = Math.max(clock, Date.parse(at(hm)) + 5000);
  };
  const isHis = (m) => m.from.user.id === 'me' && !m.deletedDateTime;
  const t = {
    key, store, n, logged, model: judged,
    says(from, hm, text, o) { add(from, hm, text, o); return t; },
    /** These rules are off from now, and every other one on. */
    switches(...rules) { off.clear(); for (const rule of rules) off.add(rule); for (const w of all) w.n.render(); return t; },
    everyNew() { every = true; for (const w of all) w.n.render(); return t; },
    /** He writes in Teams itself. */
    answers(hm, o) { add('me', hm, 'done', o); return t; },
    /** He writes from the part's own box: a chat's message, a reply in a thread, or a new post. */
    sends(hm, { thread = null } = {}) {
      add('me', hm, 'done', { thread });
      n.answered(channel ? { kind: thread ? 'reply' : 'channel', teamId: 'T', channelId: 'C', postId: thread } : { kind: 'chat', chatId: 'c' }, at(hm));
      return drawn();
    },
    deletes(id) { messages.find((m) => m.id === id).deletedDateTime = new Date(clock).toISOString(); return t; },
    /** A channel's search doesn't give this message yet, until it `has` it. */
    lags(id) { lagging.add(id); return t; },
    has(id) { lagging.delete(id); return t; },
    /** What a window's search of the channels finds, that it hadn't: `order` of its hits, newest first unless given. */
    finds({ window = 0, order = null } = {}) {
      const { n: check, found } = all[window], hits = newestFirst(messages.filter((m) => m.mentions && !found.has(m.id) && !lagging.has(m.id)));
      for (const m of order ? order.map((id) => hits.find((h) => h.id === id)) : hits) {
        found.add(m.id);
        check.mention({ teamId: 'T', channelId: 'C', message: m, replyToId: m.thread === m.id ? null : m.thread }, 'me', alive);
      }
      return drawn();
    },
    /** A window's poll of the chats, or its pass of the channels: what its search finds, then the check of the rows. */
    poll({ window = 0, order = null } = {}) {
      const { n: check } = all[window];
      if (!channel) {
        const last = newestFirst(messages)[0];
        const chat = { id: 'c', chatType: kind, topic: 'Ops', members: [], viewpoint: read ? { lastMessageReadDateTime: read } : {}, lastMessagePreview: last };
        shown = last && last.createdDateTime;
        for (const c of check.fromList([chat], 'me', alive)) check.judge(c, newestFirst(messages).slice(0, 20), 'me', alive);
      } else {
        t.finds({ window, order });
        const checked = new Set();
        for (let c; (c = check.channelsToCheck().find((x) => !checked.has(x.messageId)));) {   // also one that comes up as another goes
          checked.add(c.messageId);
          if (messages.find((m) => m.id === c.messageId).deletedDateTime) { check.gone(c.key, c.messageId, alive); continue; }
          const [his, post] = [(m) => m.thread === c.postId || m.thread === m.id, (m) => m.thread === m.id].map((its) => newestFirst(messages.filter((m) => isHis(m) && its(m)))[0]);
          if (his) check.channelAnswered(c.key, c.messageId, his.createdDateTime, alive, post && post.createdDateTime);
        }
      }
      check.polled();
      return drawn();
    },
    /** A window's run for the first that wants one, as the pass makes it; `late` goes between its read and its answer. */
    run({ window = 0, late = () => {} } = {}) {
      const { n: check } = all[window], item = check.tldrWanted()[0];
      if (!item || decide(claim, { through: item.through, now: clock, alive: () => true, talk: item.talk })) return t;
      claim = { through: item.through, at: clock, pid: 1, state: 'made' }; runs += 1;
      const root = channel && (item.record.mention.postId || item.record.mention.id);
      const list = newestFirst(messages.filter((m) => !root || m.thread === root)).slice(0, 50), when = new Date(clock).toISOString();
      const his = list.find(isHis), its = list.find((m) => m.id === item.reasonId);
      const theirs = list.filter((m) => !isHis(m) && !m.deletedDateTime && (!his || m.createdDateTime > his.createdDateTime));
      if (!theirs.length) { claim.state = 'failed'; return t; }   // nothing from others after his last
      const [asks, k] = t.model(its.body.content, theirs), whole = theirs.includes(its), to = theirs[0].createdDateTime;
      if (whole) ran.add(its.id);
      const verdict = whole ? Object.assign({ asks, kind: k, for: item.at, at: when, to }, marksOf(list, 'me', item, k)) : null;
      const under = letsGo(item.rule, verdict) ? beneath(list, 'me', item, store.since()) : null;
      late();
      check.keepTldr(item.key, { lines: [`about ${item.reasonId}`], count: 1, unit: 'message', to, at: when }, alive, verdict, under);
      return drawn();
    },
    /** Time passes, with polls and runs of these windows, until none is made any more. */
    settle(by = [0]) {
      for (let i = 0, had = -1; i < 20 && (had !== runs || i < 2); i++) { had = runs; clock += 16 * 60000; for (const window of by) t.poll({ window }).run({ window }); }
      return t;
    },
    /** He has read the chat that far; in a channel, its tab shows a thread. */
    reads(hm) { read = at(hm); n.read('c', read); return drawn(); },
    shows(thread) {
      for (const { id } of messages.filter((m) => m.thread === thread && all.some((w) => w.found.has(m.id)))) seen.add(id);
      n.channelShown(key, (m) => (m.postId || m.id) === thread);
      return drawn();
    },
    /** The row it has, `fold: true` for one that a sure no has taken out of Needs you: a page drawn before that came may
     *  still have it for a click. */
    row: () => { const [r] = all[0].view.drawn; return r && { ...pageRow(r), fold: r.fold }; },
    clears() { const { at: to, fold } = t.row(); if (!fold) cleared = to; n.clear(key, to); return drawn(); },
    /** Whether the row that is up has something for him yet, that he hasn't answered (in a channel, in its thread or by a
     *  post) nor cleared: its own message or an earlier one that asks, or that no run has judged of those to let go; or its
     *  own, not read yet, that a run can't tell of, or in a one-to-one any but an invite. */
    waits() {
      const { at: its } = t.row();
      return messages.some((m) => {
        const [asks] = judged(m.body.content), time = m.createdDateTime, unread = !(channel ? seen.has(m.id) : read && read >= time);
        return m.from.user.id !== 'me' && time <= its && !(cleared >= time)
          && (asks || (goes(kind, m.body.content) ? !ran.has(m.id) : time === its && unread && (asks === null || kind === 'oneOnOne')))
          && !messages.some((x) => isHis(x) && x.createdDateTime > time && (!channel || [m.thread, x.id].includes(x.thread)));
      });
    },
    /** Whether a run has judged this message. */
    judgedOne: (id) => ran.has(id),
    /** Needs me, which the row of a message let go had in the builds before 2026-12-31. */
    needsMe() { store.put({ key, held: t.row().at }); for (const w of all) w.n.render(); return t; },
    get runs() { return runs; },
    /** Where the conversation is, the same in every window: ['up', the row's text] in Needs you; ['out', the kind of the
     *  verdict that took its row out]; or null, when it has none. */
    get now() {
      const why = (w) => VERDICT_KINDS[rowRecord(w.n.record(key), off).verdict.kind];
      const [its, ...others] = all.map((w) => (w.view.rows.length ? ['up', w.view.rows[0].preview] : w.view.drawn.length ? ['out', why(w)] : null));
      for (const other of others) assert.deepStrictEqual(other, its, 'the same in every window');
      return its;
    },
    get tip() { return t.row().tooltip.split('\n')[0]; },
  };
  return t;
}
const OUT = ['out', 'by your rule'];
/** Whether a mention still gives the channel's own line its @. */
const called = (t, id) => !mentionOver(t.n.record(t.key), { id, time: at(id.slice(1)) });
const KINDS = ['oneOnOne', 'group', 'channel'], CHATS = ['oneOnOne', 'group'];
const up = (kind, from, text) => ['up', kind === 'oneOnOne' ? text : `${NAMES[from].split(' ')[0]}: ${text}`];
const NUMBERS = 'Please send me the numbers', RELEASE = 'Can you approve the release today?', LUNCH = 'Lunch at 12:30?';

test("an ask, then a lunch invite: his rule lets the invite go, and the row is the ask's again, until he answers that", () => {
  for (const kind of KINDS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().run();
    assert.deepStrictEqual(t.now, up(kind, 'a', NUMBERS), kind);
    t.says('b', '10:00', LUNCH).poll();
    assert.deepStrictEqual(t.now, up(kind, 'b', LUNCH), `${kind}: not judged yet`);
    t.settle();
    assert.deepStrictEqual([t.now, t.runs], [up(kind, 'a', NUMBERS), 2], `${kind}: judged already, so no run more`);
    assert.strictEqual(t.tip, kind === 'channel' ? 'about a09:00' : 'about b10:00', `${kind}: a channel's TL;DR is of its thread`);
    if (kind === 'channel') t.shows('a09:00').shows('b10:00'); else t.reads('10:30');
    assert.deepStrictEqual(t.settle().now, up(kind, 'a', NUMBERS), `${kind}: read, and it waits`);
    t.answers('11:00', { thread: 'a09:00' }).settle();
    // answered; the invite, read too, is over with it
    assert.strictEqual(t.now, null, kind);
    assert.deepStrictEqual(t.logged, [], kind);
  }
});

test('an ask that was never judged gets its run once the invite after it is let go', () => {
  for (const kind of KINDS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().reads('09:10').poll();
    t.says('b', '10:00', LUNCH).poll().run();
    assert.deepStrictEqual(t.now, up(kind, 'a', NUMBERS), kind);
    assert.deepStrictEqual([t.settle().now, t.runs], [up(kind, 'a', NUMBERS), 2], kind);
    assert.deepStrictEqual(t.reads('10:30').settle().now, up(kind, 'a', NUMBERS), `${kind}: it asks`);
  }
});

test('an ask whose run was out as two more came, the last an invite: it waits, whatever he reads and whatever comes after', () => {
  for (const kind of KINDS) {
    const t = play(kind), read = (id, hm) => (kind === 'channel' ? t.shows(id) : t.reads(hm)).settle().now;
    t.says('a', '09:00', NUMBERS).poll().run({ late: () => t.says('d', '09:01', 'hello').poll().says('b', '09:02', LUNCH).poll() }).settle();
    assert.deepStrictEqual(read('d09:01', '09:05'), up(kind, 'd', 'hello'), kind);
    for (const hm of ['10:00', '11:00']) {
      t.says('d', hm, 'hello').poll().settle();
      assert.deepStrictEqual(read(`d${hm}`, hm), up(kind, 'd', 'hello'), `${kind}, ${hm}: read, and the ask still waits`);
    }
  }
});

test('a message no run has judged, since an invite came right after it, is taken for an ask once the next has the row', () => {
  for (const kind of KINDS) {
    const read = (t, id, hm) => (kind === 'channel' ? t.shows(id) : t.reads(hm)).settle().now, HELLO = up(kind, 'd', 'hello');
    for (const text of [NUMBERS, 'The build is green']) {
      const two = () => play(kind).says('a', '09:00', text).says('b', '09:01', LUNCH).poll(), hello = (t) => t.says('d', '09:02', 'hello').poll();
      const after = hello(two().run()), out = two(), over = two().run().says('d', '09:02', 'hello').says('b', '09:03', LUNCH);
      out.run({ late: () => hello(out) });
      for (const [told, t] of Object.entries({ 'after the run on the invite': after, 'while that is out': out, 'with one more invite over it': over })) {
        const its = `${kind}, ${text}: the next came ${told}`;
        assert.deepStrictEqual(t.settle().now, HELLO, its);
        assert.deepStrictEqual(read(t, 'd09:02', '09:10'), HELLO, `${its}: read`);
        t.says('d', '09:20', 'hello').settle();
        assert.deepStrictEqual(read(t, 'd09:20', '09:30'), HELLO, `${its}: and the one after that`);
        const { now } = t.answers('09:40', { thread: 'd09:20' }).settle();
        assert.ok(!now || now[0] === 'out', `${its}: until he answers`);
      }
      // its own run goes once it may, and then it is what that says
      const judgedToo = two().settle();
      assert.deepStrictEqual(judgedToo.says('d', '09:02', 'hello').settle().now, HELLO, kind);
      assert.deepStrictEqual((read(judgedToo, 'd09:02', '09:10') || [])[0] === 'up', text === NUMBERS, `${kind}, ${text}: judged by itself`);
    }
    // one that no invite kept from its run is no ask, as with no rule
    const plain = play(kind).says('b', '08:00', LUNCH).settle().says('a', '09:00', 'The build is green').says('d', '09:01', 'hello').settle();
    const { now } = { now: read(plain, 'd09:01', '09:10') };
    assert.ok(!now || now[0] === 'out', `${kind}: replaced by another message`);
  }
});

test("an invite's question holds up no message that came while its run was out, once he has read that one", () => {
  for (const kind of KINDS) {
    const t = play(kind).says('b', '09:00', LUNCH).poll();
    t.run({ late: () => {
      t.says('d', '09:01', 'hello').poll();
      if (kind === 'channel') t.shows('d09:01'); else t.reads('09:01');
      t.says('b', '09:02', LUNCH).poll();
    } }).settle();
    assert.ok(!t.now || t.now[0] === 'out', `${kind}: ${t.now}`);
  }
});

test('an invite in several messages: each is let go in its turn, and the row goes', () => {
  for (const kind of KINDS) {
    for (const between of [true, false]) {   // a poll after each, or one for them all
      const told = `${kind}, ${between ? 'a poll after each' : 'one poll'}`, poll = (t) => (between ? t.poll() : t);
      const t = play(kind);
      poll(poll(t.says('b', '10:00', 'Lunch today?')).says('b', '10:01', 'At 12:30?')).says('b', '10:02', 'Or lunch tomorrow?');
      assert.deepStrictEqual([t.settle().now, t.runs], [OUT, 3], told);
      // an ask under them is still there, though no poll had it
      const u = play(kind);
      poll(poll(u.says('a', '09:00', NUMBERS)).says('b', '10:01', 'Lunch today?')).says('b', '10:02', 'At 12:30?');
      assert.deepStrictEqual([u.settle().now, u.runs], [up(kind, 'a', NUMBERS), 3], `${told}: an ask first`);
    }
  }
});

test('in a channel: two mentions found in one pass, in either order; the one that asks keeps the row', () => {
  for (const order of [['a09:00', 'b10:00'], ['b10:00', 'a09:00']]) {
    const t = play('channel');
    t.says('a', '09:00', RELEASE).says('b', '10:00', LUNCH).poll({ order }).settle();
    assert.deepStrictEqual(t.now, up('channel', 'a', RELEASE), order[0]);
    assert.deepStrictEqual(t.clears().now, OUT, `${order[0]}: cleared, and the other has no row in Needs you`);
  }
});

test("in a channel: what another window's search finds later stays what it was: let go, answered, or behind a later one", () => {
  const ask = up('channel', 'a', NUMBERS), two = () => play('channel', { windows: 2 }).says('a', '09:00', NUMBERS).poll().run();
  const invited = (t) => t.says('b', '10:00', LUNCH).poll().settle();
  for (const [told, now, t] of [
    ['two invites let go, over an ask', ask, invited(two()).says('d', '10:02', 'At 12:30?').poll().settle()],
    ['the ask answered before the invite', OUT, invited(two().answers('09:10', { thread: 'a09:00' }).poll())],
    ['the ask answered after it', OUT, invited(two()).answers('10:10', { thread: 'a09:00' }).poll()],
    ['the ask behind an FYI, let go too', ask, invited(two().says('d', '09:20', 'The build is green').poll().settle())],
    ['the ask behind another, answered', OUT, invited(two().says('d', '09:20', RELEASE).poll().settle()).answers('10:10', { thread: 'd09:20' }).poll()],
    ["the ask behind another, answered before that one's run", OUT, invited(two().says('d', '09:20', RELEASE).poll().answers('09:30', { thread: 'd09:20' }).poll())],
  ]) {
    const { runs } = t;
    assert.deepStrictEqual(t.now, now, told);
    assert.deepStrictEqual(t.finds({ window: 1 }).now, now, `${told}: found again`);
    assert.deepStrictEqual([t.settle([1, 0]).now, t.runs], [now, runs], `${told}: and no run more`);
    if (now !== OUT) assert.deepStrictEqual(t.clears().now, OUT, `${told}: cleared, and only the invites are left`);
  }
});

test('in a channel: whatever he answers, reads or clears, and the search finds late, an invite changes nothing for the others', () => {
  const FYI = 'The build is green', HELLO = up('channel', 'b', 'hello'), ASK = up('channel', 'a', RELEASE);
  // each is played with its invite and without it: what it is, what is up at its end, and what happens
  for (const [told, row, plays] of [
    ['an answer to an FYI is none to the ask before it', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().says('d', '09:20', FYI).settle().says('b', '09:30', 'hello');
      lunch('09:40').settle().sends('10:00', { thread: 'd09:20' }).settle().shows('b09:30');
    }],
    ['nor with the invite in the thread of the one after', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().says('d', '09:20', FYI).settle().says('b', '09:30', 'hello');
      lunch('09:40', { thread: 'b09:30' }).settle().sends('10:00', { thread: 'd09:20' }).settle().shows('b09:30');
    }],
    ...['d09:20', null].map((thread) => [`what he writes in Teams itself, ${thread ? "in an FYI's thread, is no" : 'as a post, is an'} answer to the ask before that`, thread ? HELLO : null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().says('d', '09:20', FYI).settle();
      lunch('09:30').settle().answers('10:00', { thread }).settle().says('b', '10:10', 'hello').settle().shows('b10:10');
    }]),
    ['an ask he answered, found again by another window, holds up none after it', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10').settle().sends('09:20', { thread: 'a09:00' }).settle().says('b', '09:30', 'hello').settle().finds({ window: 1 }).settle().shows('b09:30');
    }],
    ['also when he answered it in Teams itself', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10').settle().answers('09:20', { thread: 'a09:00' }).settle().says('b', '09:30', 'hello').settle().finds({ window: 1 }).settle().shows('b09:30');
    }],
    ["also when there is one before that he hasn't read", null, (t, lunch) => {
      t.says('d', '09:00', 'hello').settle().says('a', '09:10', RELEASE);
      lunch('09:20').sends('09:30', { thread: 'a09:10' }).settle().says('b', '09:40', 'hello').settle().finds({ window: 1 }).settle().shows('b09:40');
    }],
    ['with one more invite over the one after it', null, (t, lunch) => {
      t.says('d', '09:00', 'hello').settle().says('a', '09:10', RELEASE);
      lunch('09:20').sends('09:30', { thread: 'a09:10' }).settle().says('b', '09:40', 'hello');
      lunch('09:50').settle().finds({ window: 1 }).settle().shows('b09:40');
    }],
    ['nor, once those are over too, any later one', null, (t, lunch) => {
      t.says('d', '09:00', 'hello').settle().says('a', '09:10', RELEASE);
      lunch('09:20').sends('09:30', { thread: 'a09:10' }).settle().says('b', '09:40', 'hello').settle().shows('b09:40').settle();
      t.says('b', '09:50', 'hello').settle().finds({ window: 1 }).settle().shows('b09:50');
    }],
    ["nor one that another window's first look finds with the invite and that ask", null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().sends('09:10', { thread: 'a09:00' }).settle().says('b', '09:20', 'hello');
      lunch('09:30').settle([1]).shows('b09:20');
    }],
    ['nor one from before that answer, found after the invite', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).says('b', '09:10', 'hello').lags('b09:10').settle().sends('09:20', { thread: 'a09:00' }).settle();
      lunch('09:30').settle().has('b09:10').settle().finds({ window: 1 }).settle().shows('b09:10');
    }],
    ['or before it', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).says('b', '09:10', 'hello').lags('b09:10').settle().sends('09:20', { thread: 'a09:00' }).settle().has('b09:10').settle();
      lunch('09:30').settle().finds({ window: 1 }).settle().shows('b09:10');
    }],
    ['a question found late waits with the one after it', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).lags('a09:00').says('b', '09:30', 'hello');
      lunch('09:40').settle().has('a09:00').settle().shows('b09:30');
    }],
    ['when he had read that one, with the next', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).lags('a09:00').says('d', '09:30', 'hello').settle().shows('d09:30').settle();
      lunch('09:40').settle().has('a09:00').settle().says('b', '09:50', 'hello').settle().shows('b09:50');
    }],
    ['when that one was an FYI, with the next too', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).lags('a09:00').says('d', '09:20', FYI);
      lunch('09:30').settle().has('a09:00').settle().says('b', '09:40', 'hello').settle().shows('b09:40');
    }],
    ['one from before his answer to another, found after it, is not answered by that', up('channel', 'd', NUMBERS), (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10').settle().says('d', '09:50', NUMBERS).lags('d09:50').sends('10:00', { thread: 'a09:00' }).settle().has('d09:50');
    }],
    ['one from before what he had answered is, with that', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10').settle().says('d', '09:15', RELEASE).lags('d09:15').sends('09:20', { thread: 'a09:00' }).says('b', '09:30', 'hello').settle();
      lunch('09:40').settle().has('d09:15').settle().shows('b09:30');
    }],
    ['one found late, then an answer to it, holds up none before it', null, (t, lunch) => {
      t.says('d', '08:50', 'hello').settle().says('a', '09:00', RELEASE).lags('a09:00');
      lunch('09:10').settle().has('a09:00').settle().sends('09:30', { thread: 'a09:00' }).settle().shows('d08:50');
    }],
    ["one found late waits for no answer to what came after it", null, (t, lunch) => {
      t.says('d', '09:10', 'hello').lags('d09:10').says('b', '09:20', RELEASE).poll();
      lunch('09:30').poll().run().has('d09:10').poll().sends('10:00', { thread: 'b09:20' }).settle().shows('d09:10');
    }],
    ['nor is it kept behind two of which the older was judged', null, (t, lunch) => {
      t.says('a', '09:00', 'hello').lags('a09:00').says('d', '09:10', 'hello').settle().says('b', '09:20', RELEASE).poll();
      lunch('09:30').poll().run().has('a09:00').settle().sends('10:00', { thread: 'b09:20' }).settle().sends('10:10', { thread: 'd09:10' });
    }],
    ['he had answered it in its thread, then written in another, all before the search had it', null, (t, lunch) => {
      t.says('d', '08:10', RELEASE).settle().says('a', '09:00', RELEASE).lags('a09:00').answers('09:20', { thread: 'a09:00' });
      t.answers('09:30', { thread: 'd08:10' }).settle().has('a09:00').finds();
      lunch('09:40');
    }],
    ['an invite found again asks nothing of the one after it', null, (t, lunch) => {
      lunch('09:00').settle().says('d', '09:10', 'hello').settle();
      lunch('09:20').settle().finds({ window: 1 }).settle().shows('d09:10');
    }],
    ['nor does it hide the ask before that one', HELLO, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().says('d', '09:20', FYI).settle();
      lunch('09:25').settle().says('b', '09:30', 'hello').settle();
      lunch('09:40').settle().finds({ window: 1 }).settle().shows('b09:30');
    }],
    ["after an earlier invite, an answer in an older one's thread ends what it ends without", HELLO, (t, lunch) => {
      lunch('08:50').settle().says('a', '09:00', RELEASE).settle().says('d', '09:10', 'hello').settle();
      t.sends('09:20', { thread: 'a09:00' }).says('d', '09:30', 'hello').settle().says('b', '09:40', 'hello').settle().shows('b09:40');
    }],
    ['an ask he answered in its thread, where one more came before a pass had looked', null, (t, lunch) => {
      lunch('08:50').settle().says('a', '09:00', RELEASE).answers('09:10', { thread: 'a09:00' }).says('a', '09:20', 'hello', { thread: 'a09:00' }).settle().shows('a09:00');
    }],
    ["also in an invite's own thread, after that", null, (t, lunch) => {
      t.says('d', '08:40', 'Where shall we eat?', { mention: false, id: 'root' });
      lunch('08:50', { thread: 'root' }).settle().says('a', '09:00', RELEASE, { thread: 'root' }).answers('09:10', { thread: 'root' }).says('a', '09:20', 'hello', { thread: 'root' }).settle().shows('root');
    }],
    ['also when an invite came there once he had answered', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).answers('09:10', { thread: 'a09:00' });
      lunch('09:20', { thread: 'a09:00' }).settle().says('a', '09:30', 'hello', { thread: 'a09:00' }).settle().shows('a09:00');
    }],
    ['or elsewhere, before that pass', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).answers('09:10', { thread: 'a09:00' }).says('a', '09:20', 'hello', { thread: 'a09:00' });
      lunch('09:30').settle().shows('a09:00');
    }],
    ['nor does it wait with the next, in a thread of its own', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).answers('09:10', { thread: 'a09:00' }).says('a', '09:20', 'hello', { thread: 'a09:00' });
      lunch('09:30').settle().says('b', '09:40', 'hello').settle().shows('b09:40');
    }],
    ['also when the pass had looked before the invite came', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).answers('09:10', { thread: 'a09:00' }).says('a', '09:20', 'hello', { thread: 'a09:00' }).poll();
      lunch('09:30').settle().says('b', '09:40', 'hello').settle().shows('b09:40');
    }],
    ...['answers', 'sends'].map((how) => [`an invite between two messages of one thread, once he has answered there (${how})`, null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle().says('d', '09:10', 'hello').settle();
      lunch('09:20', { text: 'Join us for lunch' }).says('d', '09:30', 'hello', { thread: 'd09:10' });
      lunch('09:40').poll()[how]('09:50', { thread: 'd09:10' });
    }]),
    ['an invite between two asks of one thread, judged only once one reply has answered both', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10').poll().says('d', '09:20', RELEASE, { thread: 'a09:00' });
      lunch('09:30').settle().answers('09:40', { thread: 'a09:00' });
    }],
    ['an ask he answered in its thread, after an invite there, holds up none that came before a pass had looked', null, (t, lunch) => {
      t.says('a', '09:00', RELEASE).settle();
      lunch('09:10', { thread: 'a09:00' }).settle().answers('09:20', { thread: 'a09:00' }).says('d', '09:30', 'hello', { thread: 'a09:00' }).settle().shows('a09:00');
    }],
    ['an ask found late, after he had read the invite', ASK, (t, lunch) => {
      t.says('a', '09:00', RELEASE).lags('a09:00');
      lunch('09:10').settle().shows('b09:10').settle().has('a09:00');
    }],
    ['or cleared it, from a page drawn before it was let go', ASK, (t, lunch) => {
      t.says('a', '09:00', RELEASE).lags('a09:00');
      lunch('09:10').settle();
      if (t.row()) assert.strictEqual(t.clears().now, null, 'cleared');
      t.settle().has('a09:00');
    }],
  ]) {
    for (const invite of [false, true]) {
      const t = play('channel', { windows: 2 });
      plays(t, (hm, { text = LUNCH, ...o } = {}) => (invite ? t.says('b', hm, text, o) : t));
      const { now } = t.settle();
      assert.deepStrictEqual(now && now[0] === 'up' ? now : null, row, `${told}: ${invite ? 'with' : 'without'} the invite`);
      assert.deepStrictEqual(t.logged, [], told);
    }
  }
});

test('in a channel: an invite he has read is over, also with a question before it that waits only with the next message', () => {
  const t = play('channel');
  t.says('a', '09:00', RELEASE).lags('a09:00').says('d', '09:30', 'hello').settle().shows('d09:30').says('b', '09:40', LUNCH).settle();
  assert.deepStrictEqual(t.has('a09:00').settle().now, OUT);
  assert.strictEqual(t.shows('b09:40').settle().now, null);
  // or over one that is closed, as the pass finds only after the invite: he had posted in the channel before the one after
  // it, or written in that one's thread
  for (const thread of [null, 'root']) {
    const u = play('channel').says('a', '09:00', RELEASE).settle().says('d', '09:10', 'Where shall we eat?', { mention: false, id: 'root' }).answers('09:20', { thread });
    u.says('d', '09:30', 'hello', { thread: 'root' }).finds().run().says('b', '09:40', LUNCH).settle();
    assert.deepStrictEqual(u.now, up('channel', 'd', 'hello'));
    assert.deepStrictEqual(u.shows('root').settle().now, OUT, `${thread}`);
    assert.strictEqual(u.shows('b09:40').settle().now, null, `${thread}`);
  }
});

test('in a channel: a question found late waits with each that came after it, also once he has answered the newest', () => {
  const t = play('channel').says('a', '09:00', RELEASE).lags('a09:00').says('d', '09:10', 'hello').settle().says('b', '09:20', 'hello').poll();
  t.says('b', '09:30', LUNCH).poll().run().has('a09:00').poll().settle().sends('10:00', { thread: 'b09:20' }).settle().shows('d09:10').settle();
  assert.deepStrictEqual(t.now, up('channel', 'd', 'hello'));
});

test('in a channel: an ask has the row again under an invite, also once the search finds an FYI from between the two', () => {
  const FYI = 'The build is green', its = up('channel', 'a', NUMBERS);
  const t = play('channel').says('a', '09:00', NUMBERS).settle().says('d', '09:20', FYI).lags('d09:20').says('b', '10:00', LUNCH).settle();
  assert.deepStrictEqual([t.now, t.has('d09:20').settle().now], [its, its]);
});

test('in a channel: a slow pass, with what he wrote in the thread before the invite, undoes nothing that he did with it since', () => {
  for (const [told, does] of [['read', (t) => t.shows('root')], ['cleared', (t) => t.clears()], ['answered', (t) => t.sends('10:20', { thread: 'root' })]]) {
    const t = play('channel').says('b', '09:00', 'Where shall we eat?', { mention: false, id: 'root' }).answers('09:10', { thread: 'root' });
    t.says('b', '10:00', LUNCH, { thread: 'root' }).poll().settle();
    assert.deepStrictEqual(t.now, OUT, told);
    does(t).n.channelAnswered(t.key, 'b10:00', at('09:10'), () => true);
    t.n.render();
    assert.strictEqual(t.now, null, told);
  }
});

test('in a channel: Needs me on an invite holds until he answers that one, not another in its own thread', () => {
  for (const how of ['answers', 'sends']) {
    const t = play('channel').says('b', '10:00', LUNCH).poll().settle().needsMe().says('d', '10:10', 'Or lunch tomorrow?').poll().settle();
    assert.deepStrictEqual(t.now, up('channel', 'b', LUNCH), how);
    assert.deepStrictEqual(t[how]('10:20', { thread: 'd10:10' }).settle().now, up('channel', 'b', LUNCH), `${how}: in the other's thread`);
    assert.strictEqual(t[how]('10:30', { thread: 'b10:00' }).settle().now, null, `${how}: in its own, and both are answered`);
  }
});

test("in a channel: what he wrote in the invite's thread, or elsewhere before the ask was found, is no answer to the ask", () => {
  const t = play('channel');
  t.says('a', '09:00', RELEASE).poll().run();
  t.says('b', '09:10', 'Where shall we eat?', { mention: false, id: 'root' }).answers('09:20', { thread: 'root' });
  t.says('b', '10:00', LUNCH, { thread: 'root' }).poll().settle();
  assert.deepStrictEqual(t.now, up('channel', 'a', RELEASE));
  assert.deepStrictEqual(t.answers('11:00', { thread: 'root' }).settle().now, up('channel', 'a', RELEASE), 'nor after it');
  assert.deepStrictEqual(t.sends('11:10', { thread: 'root' }).now, up('channel', 'a', RELEASE), "nor from the part's own box");
  t.answers('11:30', { thread: 'a09:00' }).settle();
  assert.strictEqual(t.now, null, 'in its own thread');
  // nor with the next message, once he has read that
  const v = play('channel').says('a', '09:00', RELEASE).settle();
  v.says('b', '09:10', 'Where shall we eat?', { mention: false, id: 'root' }).answers('09:20', { thread: 'root' });
  v.says('b', '10:00', LUNCH, { thread: 'root' }).settle().says('d', '10:10', 'hello').settle().shows('d10:10').settle();
  assert.deepStrictEqual(v.now, up('channel', 'd', 'hello'), 'with the next message');
  // found late: he had written later, in a thread that the check of a mention before had read
  const u = play('channel');
  u.says('d', '08:10', 'Can you look?').poll().answers('09:30', { thread: 'd08:10' }).poll();
  assert.strictEqual(u.now, null);
  u.says('a', '09:00', RELEASE).poll().says('b', '10:00', LUNCH).poll().settle();
  assert.deepStrictEqual(u.now, up('channel', 'a', RELEASE), 'found late');
});

test("he answers from the part's own box: the ask goes at once, by a reply in its thread or a post in a channel", () => {
  for (const kind of KINDS) {
    for (const thread of kind === 'channel' ? ['a09:00', null] : [null]) {
      const t = play(kind);
      t.says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', LUNCH).poll().settle();
      t.sends('11:00', { thread });
      // the invite, in a thread of its own, isn't answered by a reply in the other
      assert.deepStrictEqual(t.now, thread ? OUT : null, `${kind}, ${thread}`);
      assert.deepStrictEqual(t.settle().now, thread ? OUT : null, `${kind}, ${thread}: and stays so`);
      if (thread) assert.strictEqual(t.shows('b10:00').settle().now, null, 'the invite, read, is over: nothing waits any more');
    }
  }
  // before the invite was judged, too
  const t = play('channel');
  t.says('a', '09:00', RELEASE).poll().run().says('b', '10:00', LUNCH).poll().sends('10:10', { thread: 'a09:00' }).settle();
  assert.deepStrictEqual(t.now, OUT);
  assert.strictEqual(t.shows('b10:00').settle().now, null);
});

test("in a chat he answers from the part's own box a message that no poll has had yet: it is answered, with all before it", () => {
  for (const kind of CHATS) {
    for (const first of [NUMBERS, 'The build is green']) {
      const t = play(kind).says('a', '09:00', first).settle().says('b', '10:00', LUNCH).settle();
      t.says('d', '11:00', RELEASE).sends('11:05');
      const { before = [] } = t.store.get(t.key);   // (an FYI that mentions him was let go itself, so it isn't kept)
      assert.deepStrictEqual(before.map((e) => e.mine), kind === 'group' && first !== NUMBERS ? [] : [undefined], `${kind}: the record has one answer for all in it`);
      assert.deepStrictEqual([t.now, t.poll().now, t.settle().now], [null, null, null], `${kind}: ${first}`);
    }
  }
});

test("in a channel: a reply in one mention's thread leaves an ask in another waiting, whatever comes after", () => {
  const t = play('channel');
  t.says('a', '09:00', NUMBERS).poll().run().says('b', '09:10', LUNCH).poll().settle();
  // the next ask isn't judged yet as another invite comes: both asks wait under it
  t.says('d', '09:20', RELEASE).poll().says('b', '09:30', LUNCH).poll().settle();
  assert.deepStrictEqual(t.now, up('channel', 'd', RELEASE));
  t.says('b', '09:40', 'hello').poll().settle().sends('09:50', { thread: 'a09:00' });
  t.says('b', '10:00', 'hello').poll().settle().shows('b10:00').settle();
  assert.deepStrictEqual(t.now, up('channel', 'b', 'hello'), 'read, and the second ask still waits');
  assert.strictEqual(t.sends('10:10').settle().now, null, 'a post in the channel answers it');
});

test("in a channel: what he writes in the invite's thread takes the invite out, and answers no ask before it, whatever comes after", () => {
  for (const how of ['answers', 'sends']) {
    for (const fyi of [false, true]) {   // with an FYI between the two, or none
      for (const thread of [null, 'b09:10']) {   // what comes after is in a thread of its own, or in the invite's
        const its = up('channel', 'a', NUMBERS), t = play('channel'), told = `${how}${fyi ? ', behind an FYI' : ''}${thread ? ", then in the invite's thread" : ''}`;
        t.says('a', '09:00', NUMBERS).poll().run();
        if (fyi) t.says('d', '09:05', 'The build is green').poll().settle();
        t.says('b', '09:10', LUNCH).poll().settle();
        assert.deepStrictEqual(t.now, its, told);
        t[how]('09:30', { thread: 'b09:10' }).settle();
        assert.deepStrictEqual(t.now, its, `${told}: the invite answered`);
        for (const hm of ['09:40', '09:50']) {
          t.says('b', hm, 'hello', { thread }).poll().settle().shows(thread || `b${hm}`).settle();
          assert.deepStrictEqual(t.now, up('channel', 'b', 'hello'), `${told}, ${hm}: read, and the ask still waits`);
        }
        assert.strictEqual(t[how]('10:00', { thread: thread || 'b09:50' }).settle().now, null, `${told}: until he answers the row's own`);
      }
    }
  }
});

test('in a channel: an ask that has the row once he has answered a later one in its thread waits on, whatever comes after', () => {
  for (const how of ['answers', 'sends']) {
    // found together, so that each has a run of its own once the invite is let go
    const t = play('channel').says('a', '09:00', NUMBERS).says('d', '09:10', RELEASE).says('b', '09:20', LUNCH).settle();
    assert.deepStrictEqual(t[how]('09:30', { thread: 'd09:10' }).settle().now, up('channel', 'a', NUMBERS), how);
    for (const hm of ['09:40', '09:50']) {
      t.says('b', hm, 'hello').settle().shows(`b${hm}`).settle();
      assert.deepStrictEqual(t.now, up('channel', 'b', 'hello'), `${how}, ${hm}: read, and the ask still waits`);
    }
    assert.strictEqual(t[how]('10:00').settle().now, null, `${how}: a post answers it`);
  }
});

test('in a channel: an ask waits on, whatever comes after, also behind an FYI in a thread he had written in after the ask', () => {
  for (const how of ['answers', 'sends']) {
    const t = play('channel').says('b', '09:00', RELEASE).settle();
    t.says('d', '09:10', 'Here is the agenda', { id: 'root', mention: false })[how]('09:20', { thread: 'root' }).settle();
    assert.deepStrictEqual(t.now, up('channel', 'b', RELEASE), `${how}: in another thread, no answer`);
    t.says('d', '09:30', 'The build is green', { thread: 'root' }).says('a', '09:40', LUNCH).settle();
    assert.deepStrictEqual(t.now, up('channel', 'b', RELEASE), `${how}: the FYI came between two polls, and holds nothing down`);
    for (const hm of ['09:50', '10:00']) {
      t.says('b', hm, 'hello').settle().shows(`b${hm}`).settle();
      assert.deepStrictEqual(t.now, up('channel', 'b', 'hello'), `${how}, ${hm}: read, and the ask still waits`);
    }
    assert.strictEqual(t[how]('10:10').settle().now, null, `${how}: a post answers it`);
  }
});

test('what he had answered before the invite came, or an ask after it, though no poll saw it, is not brought back', () => {
  for (const kind of CHATS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().answers('09:30').says('b', '10:00', LUNCH).poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [OUT, 1], kind);
    const u = play(kind).says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', LUNCH).poll().settle();
    assert.strictEqual(u.says('d', '10:10', RELEASE).answers('10:20').poll().settle().now, null, `${kind}: after it`);
  }
});

test('in a channel: a post of his in Teams, found with the next message, answers an ask from before that one', () => {
  const t = play('channel');
  t.says('b', '09:00', LUNCH).settle().says('a', '09:30', RELEASE).settle();
  t.answers('09:40').says('d', '09:50', 'hello').settle();
  assert.deepStrictEqual(t.now, up('channel', 'd', 'hello'));
  assert.strictEqual(t.shows('d09:50').settle().now, null, 'read, and nothing waits');
  // nor does it once he has answered it in its own thread, whatever came before the invite
  const u = play('channel').says('b', '08:50', 'hello').settle().says('b', '09:00', LUNCH).settle().says('a', '09:30', RELEASE).settle();
  u.sends('09:40', { thread: 'a09:30' }).says('d', '09:50', 'hello').settle();
  assert.deepStrictEqual(u.now, up('channel', 'd', 'hello'));
  assert.strictEqual(u.shows('d09:50').settle().now, null, 'in its own thread');
});

test('in a channel: as an ask goes, one from before it that he has answered in Teams too has the row for no pass', () => {
  // (found together, so that only the newest was judged)
  const two = () => play('channel').says('a', '09:00', NUMBERS).says('d', '09:10', RELEASE).says('b', '09:20', LUNCH).settle();
  const ask = up('channel', 'd', RELEASE), t = two(), u = two(), v = two();
  assert.deepStrictEqual([t.now, t.answers('09:30').poll().now], [ask, null], 'both, by a post');
  assert.deepStrictEqual(u.answers('09:30', { thread: 'a09:00' }).poll().now, ask);
  assert.deepStrictEqual(u.answers('09:40', { thread: 'd09:10' }).poll().now, OUT, 'each in its own thread');
  assert.deepStrictEqual(v.answers('09:40', { thread: 'd09:10' }).poll().now, up('channel', 'a', NUMBERS), 'only the later one');
});

test('in a channel: an ask he has answered in its own thread holds up no invite that is judged only after that', () => {
  // the first invite is found with an ask, or two, and another invite, so its run comes once those are answered too
  for (const more of [false, true]) {
    const t = play('channel').says('b', '09:00', NUMBERS).settle();
    t.says('a', '09:10', 'Join us for lunch').says('d', '09:20', RELEASE);
    if (more) t.says('b', '09:25', RELEASE);
    assert.deepStrictEqual(t.says('a', '09:30', LUNCH).settle().now, more ? up('channel', 'b', RELEASE) : up('channel', 'd', RELEASE));
    t.sends('09:40', { thread: 'b09:00' }).sends('09:50', { thread: 'd09:20' });
    if (more) t.sends('09:55', { thread: 'b09:25' });
    assert.deepStrictEqual(t.settle().now, OUT, `${more ? 'two' : 'one'} found with it`);
  }
});

test('a question that his rule let go holds nothing up, though what came after it was found with it', () => {
  for (const kind of ['group', 'channel']) {
    const t = play(kind);
    t.says('b', '09:00', LUNCH).says('b', '09:01', 'ok, thanks!').says('b', '09:02', 'Join us for lunch').settle();
    assert.deepStrictEqual([t.now, t.runs], [OUT, 3], kind);
    t.says('a', '10:00', 'hello').settle();
    assert.deepStrictEqual(t.now, up(kind, 'a', 'hello'), kind);
    assert.strictEqual((kind === 'channel' ? t.shows('a10:00') : t.reads('10:10')).settle().now, null, `${kind}: read, and nothing waits`);
  }
});

test('what the row was for before goes by its own verdict: out, or until he has read it', () => {
  for (const kind of KINDS) {
    const read = (t, thread) => (kind === 'channel' ? t.shows(thread) : t.reads('10:30')).settle().now;
    const t = play(kind);
    t.says('a', '09:00', 'The build is green').poll().run().says('b', '10:00', LUNCH).poll().settle();
    // an FYI that mentions him was let go itself; in a one-to-one it is up until he has read it
    assert.deepStrictEqual(t.now, kind === 'oneOnOne' ? ['up', 'The build is green'] : OUT, kind);
    assert.strictEqual(read(t, 'b10:00'), null, `${kind}: read, and nothing is left`);
    // unsure, judged as the invite came: its verdict finds it
    const u = play(kind);
    u.says('a', '09:00', 'hello').poll().run({ late: () => u.says('b', '09:01', LUNCH).poll() }).settle();
    assert.deepStrictEqual([u.now, u.runs], [up(kind, 'a', 'hello'), 2], `${kind}: no run more for it`);
    assert.strictEqual(u.tip, kind === 'channel' ? 'about a09:00' : 'about b09:01', kind);
    assert.deepStrictEqual(read(u, 'a09:00'), kind === 'channel' ? OUT : null, `${kind}: unsure, and read`);
  }
});

test('Needs me on an invite his rule had let go, as an older build has it, holds against what comes after it: a thanks, or another invite', () => {
  for (const kind of KINDS) {
    for (const next of ['ok, thanks!', 'Or lunch tomorrow?']) {
      const t = play(kind);
      t.says('b', '10:00', LUNCH, { id: 'root' }).poll().run();
      assert.deepStrictEqual(t.now, OUT, kind);
      assert.deepStrictEqual(t.needsMe().now, up(kind, 'b', LUNCH), kind);
      t.says('b', '10:30', next, { thread: 'root' }).poll().settle();
      // a mention's thanks is judged by itself, as after Needs me on any other no
      if (kind === 'oneOnOne' || next !== 'ok, thanks!') assert.strictEqual((t.now || [])[0], 'up', `${kind}: ${next}`);
    }
  }
});

test('a Clear of the row covers the invite after it in a chat, and nothing of before is left', () => {
  for (const kind of CHATS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', LUNCH).poll().settle();
    assert.strictEqual(t.clears().now, null, kind);
    assert.strictEqual(t.settle().now, null, `${kind}: and stays so`);
    t.says('b', '11:00', 'Or lunch tomorrow?').poll().settle();
    assert.deepStrictEqual(t.now, OUT, kind);
  }
});

test("in a channel: an FYI and an invite, each let go: what he does with the later one is for that alone, and the other has its @ on the channel's line still", () => {
  const two = () => play('channel').says('a', '09:00', 'The build is green').settle().says('b', '10:00', LUNCH).settle();
  const calls = (t) => ['a09:00', 'b10:00'].map((id) => called(t, id));
  assert.deepStrictEqual([two().now, calls(two())], [OUT, [true, true]]);
  for (const [what, does] of Object.entries({
    read: (t) => t.shows('b10:00'), 'answered in Teams': (t) => t.answers('10:10', { thread: 'b10:00' }).poll(),
    'answered here': (t) => t.sends('10:10', { thread: 'b10:00' }), 'cleared, from a page drawn before it was let go': (t) => t.clears(),
  })) {
    const t = two();
    assert.deepStrictEqual([does(t).now, t.settle().now, calls(t), t.runs], [null, null, [true, false], 2], what);
  }
});

test("in a channel: a Clear of the invite's row, as a page drawn before it was let go has it, is for no ask behind it", () => {
  // nor for another that is up again by the time of the click
  for (const text of [NUMBERS, 'hello']) {
    const u = play('channel').says('a', '09:00', text).settle().says('b', '10:00', LUNCH).settle();
    u.n.clear(u.key, at('10:00'));
    assert.deepStrictEqual([u.now, called(u, 'a09:00'), called(u, 'b10:00')], [up('channel', 'a', text), true, false]);
  }
  // nor for an ask with an FYI between the two: it has its row, and still waits with what comes next
  const ask = up('channel', 'a', NUMBERS), clears = (x) => { x.n.clear(x.key, at('10:00')); return x; };
  const v = play('channel').says('a', '09:00', NUMBERS).settle().says('d', '09:30', 'The build is green').settle().says('b', '10:00', LUNCH).settle();
  assert.deepStrictEqual([v.now, clears(v).now, called(v, 'd09:30'), called(v, 'b10:00')], [ask, ask, true, false]);
  assert.deepStrictEqual(v.says('b', '10:10', 'hello').settle().shows('b10:10').settle().now, up('channel', 'b', 'hello'), 'read, and the ask still waits');
  // nor when one more came between them, which he has answered in its thread
  const w = play('channel').says('a', '09:00', NUMBERS).settle().says('d', '09:30', 'The build is green').settle();
  w.says('d', '09:40', RELEASE).says('b', '10:00', LUNCH).settle().answers('10:05', { thread: 'd09:40' }).settle();
  assert.deepStrictEqual([w.now, clears(w).now, called(w, 'd09:30'), called(w, 'b10:00')], [ask, ask, true, false]);
  assert.deepStrictEqual(w.says('b', '10:10', 'hello').settle().shows('b10:10').settle().now, up('channel', 'b', 'hello'), 'read, and the ask still waits');
});

test('the invite deleted: the row stays what it was for before, with its verdict', () => {
  for (const kind of CHATS) {
    const t = play(kind);
    t.says('a', '09:00', 'hello').poll().run().says('b', '10:00', LUNCH).poll().settle();
    t.deletes('b10:00').poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [up(kind, 'a', 'hello'), 2], kind);
    assert.strictEqual(t.reads('10:30').settle().now, null, `${kind}: unsure, and read`);
  }
});

test('a message after the invite, deleted: the invite is still let go, and the row is what it was for before at once', () => {
  for (const kind of CHATS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', LUNCH).poll().settle().says('d', '10:10', 'hello').poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [up(kind, 'd', 'hello'), 3], kind);
    assert.deepStrictEqual(t.deletes('d10:10').poll().now, up(kind, 'a', NUMBERS), kind);
    assert.deepStrictEqual([t.settle().now, t.runs], [up(kind, 'a', NUMBERS), 3], `${kind}: and no run more`);
  }
});

test('an invite judged again, for talk after it: any sure no leaves it let go, and what else the model says is up', () => {
  for (const [again, now] of [[[false, 'passing'], ['out', 'a mention in passing']], [[true, null], up('group', 'b', LUNCH)], [[null, null], up('group', 'b', LUNCH)]]) {
    const t = play('group');
    t.says('b', '10:00', LUNCH).poll().run();
    assert.deepStrictEqual(t.now, OUT);
    t.model = () => again;
    t.says('d', '10:20', 'I could eat', { mention: false }).poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [now, 2], `${again}`);
    // and the ask before it
    const u = play('group');
    u.says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', LUNCH).poll().settle();
    // the row is the ask's now, so that is what is judged again
    u.says('d', '10:50', 'I could eat', { mention: false }).poll().settle();
    assert.deepStrictEqual([u.now, u.runs], [up('group', 'a', NUMBERS), 3]);
  }
  // one that asks after all is an ask like any other: it waits with the next message, though he has read that
  const v = play('group').says('b', '10:00', LUNCH).settle();
  v.model = (text) => (text === LUNCH ? [true, null] : judged(text));
  v.says('d', '10:20', 'And bring the numbers for the board', { mention: false }).settle();
  assert.deepStrictEqual(v.says('a', '11:00', 'hello').settle().reads('11:10').settle().now, up('group', 'a', 'hello'));
  assert.strictEqual(v.answers('11:20').settle().now, null);
});

test('one more of theirs that came as the run read the invite is judged in its turn, and holds nothing up', () => {
  for (const kind of KINDS) {
    const t = play(kind);
    t.says('b', '10:00', LUNCH, { id: 'root' }).poll().says('b', '10:01', 'Or lunch at 1?', { thread: 'root' }).run();
    assert.deepStrictEqual(t.now, OUT, kind);
    t.poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [OUT, 2], kind);
    t.says('b', '11:00', 'Lunch tomorrow, then?', { thread: 'root' }).poll().settle();
    assert.deepStrictEqual([t.now, t.runs], [OUT, 3], `${kind}: nor those after it`);
  }
});

test('while nothing is let go, what a record keeps of before changes nothing', () => {
  for (const kind of KINDS) {
    const t = play(kind);
    t.says('a', '09:00', NUMBERS).poll().run().says('b', '10:00', 'hello').poll().settle();
    const r = t.store.get(t.key), { before, ...plain } = r;
    assert.strictEqual(before.length, 1, `${kind}: kept`);
    const rules = { mentionsOnly: true, channelsOn: true };
    assert.deepStrictEqual(reasonOf(r, rules), reasonOf(plain, rules), kind);
    assert.deepStrictEqual(t.now, up(kind, 'b', 'hello'), `${kind}: the newest one's`);
  }
});

// ---- any sure no (note 610). Sean, 2026-12-31: Not for you, where an ask waited under a later FYI, is gone
const GREEN_FYI = 'The build is green', FYI_OUT = ['out', 'an FYI'], MENTIONS = ['group', 'channel'];

test("an ask, then an FYI that mentions him: the row is the ask's again, read or not, until he answers or clears it", () => {
  for (const kind of MENTIONS) {
    const two = () => play(kind).says('a', '09:00', NUMBERS).settle().says('b', '10:00', GREEN_FYI).settle();
    const t = two(), its = up(kind, 'a', NUMBERS), read = (x) => (kind === 'channel' ? x.shows('a09:00').shows('b10:00') : x.reads('10:10')).settle().now;
    assert.deepStrictEqual([t.now, read(t)], [its, its], `${kind}: not read, and read`);
    assert.strictEqual((two().clears().settle().now || ['out'])[0], 'out', `${kind}: cleared`);
    for (const how of ['answers', 'sends']) assert.strictEqual((two()[how]('10:30', { thread: 'a09:00' }).settle().now || ['out'])[0], 'out', `${kind}: he ${how}`);
    // the ask answered before the FYI came: nothing waits
    const done = play(kind).says('a', '09:00', NUMBERS).settle().answers('09:30', { thread: 'a09:00' }).poll().says('b', '10:00', GREEN_FYI).settle();
    assert.deepStrictEqual([done.now, read(done)], [FYI_OUT, null], `${kind}: answered before it`);
  }
});

test("in a one-to-one: an ask he has read, then a plain thanks: the row is the ask's again; an FYI has it till he answers", () => {
  const ask = () => play('oneOnOne').says('a', '09:00', NUMBERS).settle().reads('09:10').settle();
  const t = ask().says('a', '10:00', 'ok, thanks!').settle();
  assert.deepStrictEqual([t.now, t.reads('10:10').settle().now, t.answers('10:20').settle().now], [['up', NUMBERS], ['up', NUMBERS], null]);
  // (an FYI is no row's end before he has read it: Sean, 2026-12-24)
  const u = ask().says('a', '10:00', GREEN_FYI).settle();
  assert.deepStrictEqual([u.now, u.reads('10:10').settle().now, u.answers('10:20').settle().now], [['up', GREEN_FYI], ['up', GREEN_FYI], null]);
  // nor is a thanks while there is more that he hasn't read
  const v = play('oneOnOne').says('a', '09:00', NUMBERS).settle().says('a', '10:00', 'ok, thanks!').settle();
  assert.deepStrictEqual(v.now, ['up', 'ok, thanks!']);
});

test('an ask and an FYI of one poll: the ask, which no run had judged, has the row and gets its own run', () => {
  for (const kind of MENTIONS) {
    const t = play(kind).says('a', '09:00', NUMBERS).says('b', '09:01', GREEN_FYI).poll().run();
    assert.deepStrictEqual([t.now, t.runs], [up(kind, 'a', NUMBERS), 1], `${kind}: at once`);
    assert.deepStrictEqual([t.settle().now, t.runs], [up(kind, 'a', NUMBERS), 2], kind);
    // two FYIs: each is let go in its turn
    const u = play(kind).says('a', '09:00', GREEN_FYI).says('b', '09:01', 'The numbers are attached').poll().settle();
    assert.deepStrictEqual([u.now, u.runs], [FYI_OUT, 2], `${kind}: two FYIs`);
  }
});

test("one the model wasn't sure of, then an FYI: the first has the row again, until he has read it", () => {
  for (const kind of MENTIONS) {
    const t = play(kind).says('a', '09:00', 'hello').settle().says('b', '10:00', GREEN_FYI).settle();
    assert.deepStrictEqual(t.now, up(kind, 'a', 'hello'), kind);
    const now = (kind === 'channel' ? t.shows('a09:00') : t.reads('10:10')).settle().now;
    assert.deepStrictEqual(now, kind === 'channel' ? FYI_OUT : null, `${kind}: read`);
  }
});

test("in a channel: an answer in the FYI's thread is none to the ask before it; one in the ask's own, or a post, is", () => {
  for (const how of ['answers', 'sends']) {
    const two = () => play('channel').says('a', '09:00', NUMBERS).settle().says('b', '10:00', GREEN_FYI).settle(), its = up('channel', 'a', NUMBERS);
    assert.deepStrictEqual(two()[how]('10:30', { thread: 'b10:00' }).settle().now, its, `he ${how} the FYI`);
    assert.deepStrictEqual(two()[how]('10:30', { thread: 'a09:00' }).settle().now, FYI_OUT, `he ${how} the ask`);
    assert.strictEqual(two()[how]('10:30').settle().now, null, `he ${how} both, by a post`);
  }
});

// An ask that what came after it settles, as the model says once it has read both
const ASKED = 'Please approve the release', SETTLED = 'Ben approved it, so never mind', NOTHING_OUT = ['out', 'nothing asked of you'];
const settling = (...texts) => (text, read) => (text === ASKED && read.some((m) => texts.includes(m.body.content)) ? [false, 'nothing'] : text === SETTLED ? [false, 'fyi'] : judged(text));

test('an ask that the talk after it settled is let go, read or not', () => {
  const t = play('group').says('a', '09:00', ASKED).settle();
  t.model = settling(SETTLED);
  assert.deepStrictEqual(t.now, up('group', 'a', ASKED));
  assert.deepStrictEqual([t.says('b', '09:30', SETTLED, { mention: false }).settle().now, t.runs], [NOTHING_OUT, 2]);
  assert.strictEqual(t.reads('10:00').settle().now, null, 'read');
  // with an ask from before it: that one has the row again
  const u = play('group').says('d', '08:00', NUMBERS).settle().says('a', '09:00', ASKED).settle();
  u.model = settling(SETTLED);
  assert.deepStrictEqual(u.says('b', '09:30', SETTLED, { mention: false }).settle().now, up('group', 'd', NUMBERS));
  assert.strictEqual(u.answers('10:00').settle().now, null);
});

test('once a later message is let go, the ask that has the row again is judged once more, by a run that reads both', () => {
  for (const kind of KINDS) {
    const same = { thread: 'a09:00' }, its = up(kind, 'a', ASKED);
    const two = (text, model) => {
      const t = play(kind).says('a', '09:00', ASKED).settle();
      if (kind === 'oneOnOne') t.reads('09:10').settle();
      t.model = model;
      return t.says('b', '10:00', text, same).settle();
    };
    for (const text of kind === 'oneOnOne' ? ['ok, thanks!'] : ['ok, thanks!', SETTLED]) {
      const t = two(text, settling(text)), out = ['out', text === SETTLED ? 'an FYI' : 'a thanks or an ok'];   // (the newest one's)
      assert.deepStrictEqual([t.now, t.runs], [out, 3], `${kind}, ${text}: settled`);
      const u = two(text, settling());
      assert.deepStrictEqual([u.now, u.runs], [its, 3], `${kind}, ${text}: not settled`);
      assert.deepStrictEqual([u.settle().now, u.runs], [its, 3], `${kind}, ${text}: and no run more`);
    }
    // what a rule of his own words lets go says nothing of the ask, and costs no run
    const v = two(LUNCH, settling());
    assert.deepStrictEqual([v.now, v.runs], [its, 2], `${kind}: an invite`);
  }
  // nor, in a channel, does one in another thread
  const w = play('channel').says('a', '09:00', ASKED).settle().says('b', '10:00', GREEN_FYI).settle();
  assert.deepStrictEqual([w.now, w.runs], [up('channel', 'a', ASKED), 2]);
});

test('two asks in a group chat, the later one settled: the earlier, which that one had taken the place of, has the row again', () => {
  const t = play('group').says('d', '09:00', NUMBERS).settle().says('a', '09:10', ASKED).settle();
  t.model = settling(SETTLED);
  assert.deepStrictEqual([t.now, t.runs], [up('group', 'a', ASKED), 2]);
  assert.deepStrictEqual(t.says('b', '09:30', SETTLED).settle().now, up('group', 'd', NUMBERS));
  assert.strictEqual(t.answers('10:00').settle().now, null);
});

test('two asks of one check, the later one settled: the run that lets it go finds the earlier, which then has the row', () => {
  for (const [kind, thread] of [['group', null], ['channel', 'd09:00']]) {
    const t = play(kind).says('d', '09:00', NUMBERS).says('a', '09:10', ASKED, { thread }).settle();
    t.model = settling(SETTLED);
    assert.deepStrictEqual(t.now, up(kind, 'a', ASKED), kind);
    assert.deepStrictEqual(t.says('b', '09:30', SETTLED, { thread }).settle().now, up(kind, 'd', NUMBERS), kind);
  }
});

// Asks that were judged one by one, each of which took the place of the one before it
const BUDGET = 'Please look at the budget', DONE = { [ASKED]: SETTLED, [BUDGET]: 'The budget is done' };
const settled = (text, read) => (read.some((m) => m.body.content === DONE[text]) ? [false, 'nothing'] : Object.values(DONE).includes(text) ? [false, 'fyi'] : judged(text));
/** These said one after another, each judged before the next: [from, text, its thread's first message]. */
function said(kind, ...list) {
  const t = play(kind);
  t.model = settled;
  list.forEach(([from, text, thread = null], i) => t.says(from, `09:${i}0`, text, { thread }).settle());
  return t;
}

test('asks in several threads of a channel: once the newest is settled there, the one before it has the row again', () => {
  const two = [['d', NUMBERS], ['a', ASKED]], t = said('channel', ...two, ['b', SETTLED, 'a09:10']);
  assert.deepStrictEqual(t.now, up('channel', 'd', NUMBERS));
  assert.strictEqual(t.answers('10:00', { thread: 'd09:00' }).settle().now[0], 'out', 'until he answers that');
  // of three, each in its turn
  const u = said('channel', ['d', NUMBERS], ['b', BUDGET], ['a', ASKED], ['b', SETTLED, 'a09:20']);
  assert.deepStrictEqual(u.now, up('channel', 'b', BUDGET), 'the newest of them');
  assert.deepStrictEqual(u.says('d', '10:00', DONE[BUDGET], { thread: 'b09:10' }).settle().now, up('channel', 'd', NUMBERS), 'then the one before that');
  // he answers the newest instead: that ends those before it too, as with no message let go
  const plain = said('channel', ...two), fyi = said('channel', ...two, ['b', GREEN_FYI]), answer = (x) => x.answers('10:00', { thread: 'a09:10' }).settle().now;
  assert.deepStrictEqual([fyi.now, answer(plain), answer(fyi)], [up('channel', 'a', ASKED), null, FYI_OUT]);
  assert.deepStrictEqual(fyi.says('b', '10:10', SETTLED, { thread: 'a09:10' }).says('d', '10:20', GREEN_FYI).settle().now, FYI_OUT, 'for good');
});

test('an ask from before a later one that is settled waits on, also behind a message the model was not sure of', () => {
  const u = said('group', ['d', NUMBERS], ['b', 'hello'], ['a', ASKED]).says('b', '09:30', SETTLED).settle();
  assert.deepStrictEqual([u.now, u.reads('10:00').settle().now], [up('group', 'b', 'hello'), up('group', 'b', 'hello')]);
  assert.strictEqual(u.answers('10:10').settle().now, null, 'until he answers');
  const t = said('oneOnOne', ['a', NUMBERS], ['a', 'hello'], ['a', GREEN_FYI]).reads('09:30').settle().says('a', '09:40', 'ok, thanks!').settle();
  assert.deepStrictEqual([t.now[0], t.reads('10:00').settle().now[0], t.answers('10:10').settle().now], ['up', 'up', null]);
  const v = said('channel', ['d', NUMBERS], ['b', 'hello'], ['a', ASKED], ['b', SETTLED, 'a09:20']);
  assert.deepStrictEqual(v.now, up('channel', 'b', 'hello'));
  assert.deepStrictEqual(v.shows('b09:10').settle().now, up('channel', 'b', 'hello'), 'read');
});

test("in a channel: what he does with an ask that another has taken the place of is noted with it, and it isn't brought back", () => {
  const three = () => said('channel', ['d', NUMBERS], ['a', ASKED], ['b', GREEN_FYI]), settles = (t) => t.says('b', '10:30', SETTLED, { thread: 'a09:10' }).settle().now;
  assert.deepStrictEqual(settles(three()), up('channel', 'd', NUMBERS), 'not answered');
  const t = three().sends('10:00', { thread: 'd09:00' });
  assert.deepStrictEqual([t.now, called(t, 'd09:00')], [up('channel', 'a', ASKED), false], 'the other ask still waits');
  t.says('b', '10:30', SETTLED, { thread: 'a09:10' });
  for (let i = 0; i < 4; i++) assert.notDeepStrictEqual(t.poll().run().now, up('channel', 'd', NUMBERS), 'at no time');
  assert.deepStrictEqual(t.settle().now, FYI_OUT);
});

test('the later of two asks deleted, under a message let go: the earlier has the row again', () => {
  const t = said('channel', ['d', NUMBERS], ['a', ASKED], ['b', GREEN_FYI]);
  assert.deepStrictEqual([t.now, t.deletes('a09:10').settle().now], [up('channel', 'a', ASKED), up('channel', 'd', NUMBERS)]);
});

test('two messages let go, and the later one deleted: the one before it stays let go, read or not', () => {
  for (const kind of MENTIONS) {
    const t = play(kind).says('a', '09:00', GREEN_FYI).settle().says('b', '09:10', LUNCH).settle();
    assert.deepStrictEqual(t.now, OUT, kind);
    const now = t.deletes('b09:10').poll().now;
    assert.ok(!now || now[0] === 'out', `${kind}: at once`);
    for (const x of [t.settle(), t.reads('10:00').settle()]) assert.ok(!x.now || x.now[0] === 'out', kind);
  }
});

test('an ask the record knows only by its time, as an older window leaves it, keeps the row that an FYI would take out', () => {
  for (const kind of MENTIONS) {
    const t = play(kind).says('b', '10:00', GREEN_FYI).poll();
    t.store.put({ key: t.key, asked: at('08:30') });
    assert.deepStrictEqual(t.settle().now, up(kind, 'b', GREEN_FYI), kind);
    assert.strictEqual(t.answers('10:30', { thread: 'b10:00' }).settle().now, null, `${kind}: answered`);
  }
});

test('every new message on: a plain ask holds up what comes after it, an FYI that mentions him too, until he has read or answered it', () => {
  for (const mention of [false, true]) {
    const two = () => play('group').everyNew().says('a', '09:00', NUMBERS, { mention: false }).settle().says('b', '10:00', GREEN_FYI, { mention }).settle();
    assert.deepStrictEqual(two().now, up('group', 'b', GREEN_FYI), `${mention}`);
    assert.strictEqual(two().answers('10:30').settle().now, null, `${mention}: answered`);
    if (!mention) assert.strictEqual(two().reads('10:10').settle().now, null, 'read');
  }
});

// The rule itself, over random histories made by a seeded generator, with one to three windows on the one folder: with
// the messages that are let go (invites; and, where he is mentioned, FYIs and thanks), what is up is what would be
// without them. Where several came between two polls it may be another of them, and there, or where a channel's search has
// some late, it may be one more, which without those let go a later one hides: but only one he has yet to deal with
// (waits). In some channels what is said goes in threads there are too, the own of one let go among them, where he writes
// and reads as well: there a row may stay that an answer nobody looked for had ended, but none goes that is there without.
test('random histories: with messages that are let go, the row is up for what it would be without them', () => {
  let seed = 693;
  const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };   // mulberry32
  const pick = (list) => list[Math.floor(next() * list.length)];
  const ALL = [NUMBERS, RELEASE, 'The build is green', 'hello', 'ok, thanks!', LUNCH, 'Join us for lunch', 'At 12:30?'];
  for (let round = 0; round < 240; round++) {
    const kind = KINDS[round % 3], each = round % 2 === 0;   // a poll and its runs after each message, or not always
    const TEXTS = ALL.filter((text) => !goes(kind, text)), GOING = ALL.filter((text) => goes(kind, text));
    const all = [0, 1, 2].slice(0, 1 + Math.floor(next() * 3)), windows = all.length;
    const t = play(kind, { windows }), u = play(kind, { windows }), log = [];
    const only = (what, fn) => { log.push(what); fn(t); }, both = (what, fn) => { only(what, fn); fn(u); };
    const slow = kind === 'channel' && next() < 0.5, thready = kind === 'channel' && !slow && next() < 0.7, threads = [], late = [], posted = []; let going = [];
    // the own threads of those let go, with nothing else in them; and now and then one of all the threads there are
    const own = () => posted.filter((id) => t.judgedOne(id) && !threads.includes(id)), within = () => (thready && next() < 0.4 && pick([...threads, ...own()])) || null;
    // (one that he answers before its run has judged it isn't let go)
    const unjudged = (thread) => going.some((x) => x.thread === thread);
    for (let i = 0; i < 14; i++) {
      const hm = `${String(9 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}`, does = next();
      const lags = (id) => { if (slow && next() < 0.25) { late.push(id); both(`  the search hasn't ${id}`, (x) => x.lags(id)); } };
      if (late.length && next() < 0.4) { const id = late.shift(); both(`${hm} the search has ${id}`, (x) => x.has(id)); }
      const from = pick(['a', 'b', 'd']), id = `${from}${hm}`, thread = within(), root = thread || id;
      if (thready && own().length && next() < 0.2) {
        const its = pick(own()), how = pick(['answers', 'sends', 'shows']);
        if (how === 'shows') only(`${hm} read ${its}`, (x) => x.shows(its)); else if (!unjudged(its)) only(`${hm} he ${how} in ${its}`, (x) => x[how](hm, { thread: its }));
      } else if (thready && next() < 0.1) {
        // with no poll between: a message, his answer in its thread, and one more there
        const [first, then] = [pick(TEXTS), pick(TEXTS)], [two, four] = ['2', '4'].map((x) => hm.slice(0, 4) + x);
        if (!unjudged(root)) both(`${hm} ${from} in ${root}: ${first}; he answers there; ${from}: ${then}`, (x) => x.says(from, hm, first, { thread }).answers(two, { thread: root }).says(from, four, then, { thread: root }));
        if (!threads.includes(root)) threads.push(root);
      } else if (does < 0.35) {
        const text = pick(GOING), says = (x) => x.says(from, hm, text, { thread });
        only(`${hm} to let go, of ${from}${thread ? ` in ${thread}` : ''}: ${text}`, says); lags(id); going.push({ id, says, thread: root }); if (!thread) posted.push(id);
      } else if (does < 0.75) {
        const text = pick(TEXTS);
        both(`${hm} ${from}${thread ? ` in ${thread}` : ''}: ${text}`, (x) => x.says(from, hm, text, { thread })); lags(id); if (!threads.includes(root)) threads.push(root);
      } else if (does < 0.85) {
        // in Teams, or from the part's own box; in a channel, in a thread or as a post
        const its = kind === 'channel' ? pick([...threads, null]) : null, how = pick(['answers', 'sends']);
        if (!its || !unjudged(its)) both(`${hm} he ${how}${kind === 'channel' ? ` in ${its}` : ''}`, (x) => x[how](hm, { thread: its }));
      } else if (does < 0.95) {
        const its = threads.length ? pick(threads) : null;
        both(`${hm} read${kind === 'channel' ? ` ${its}` : ''}`, (x) => (kind === 'channel' ? x.shows(its) : x.reads(hm)));
      } else if (each && u.now && u.now[0] === 'up') both(`${hm} cleared`, (x) => x.clears());
      // from a page drawn before it was let go; in a chat that clears what came before it too, as any Clear does
      else if (kind === 'channel' && t.now && t.now[0] === 'out') only(`${hm} the one let go cleared`, (x) => x.clears());
      const settles = each || next() < 0.5, some = all.filter(() => next() < 0.6), by = some.length ? some : [0];   // some of the windows poll, in turn
      if (settles) both(`  settled by ${by}`, (x) => x.settle(by)); else continue;
      // one found so late that a later message had its place is never judged, so it isn't let go
      const found = going.filter((x) => !late.includes(x.id));
      for (const x of slow ? found.filter((y) => !t.judgedOne(y.id)) : []) { log.push(`  ${x.id} is not judged`); x.says(u).settle(by); }
      const [with_, without] = [t.now, u.now].map((x) => (x && x[0] === 'up' ? x[1] : null)), told = `${kind}, round ${round}, windows ${windows}: "${with_}" with those let go, "${without}" without\n${log.join('\n')}`;
      if (with_ !== null && without === null && (slow || !each || thready)) assert.ok(t.waits() || thready, told);
      // what an ask keeps up may be its own row, where without those let go a later message that was found late has it
      else if (each && slow && with_ !== null && with_ !== without) assert.ok(t.waits(), told);
      else if (each && !thready) assert.strictEqual(with_, without, told);
      else if (without !== null) assert.notStrictEqual(with_, null, told);
      assert.deepStrictEqual([...t.logged, ...u.logged], [], told);
      // nor is one that he answers before its run has judged it
      if (each && !thready) threads.push(...found.map((x) => x.id));
      going = going.filter((x) => late.includes(x.id));
    }
  }
});

// ---- the switches of its rules (note 613): the @mentions of a group chat off, every new message on
const SIGN = 'Can you sign this off?', TODAY = 'lunch today', GREEN = 'all green, right?';
/** The same conversation twice, every new message on: in `t` the @mentions are off, in `u` they never are. */
const twice = () => ['groupMention', null].map((rule) => play('group').everyNew().switches(...(rule ? [rule] : [])));

test("the @mentions off: the row is the newest message, not the one from before what his rule let go; on again, the ask's", () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', SIGN).poll().run().says('b', '10:00', TODAY).poll().settle();
  assert.deepStrictEqual([t.now, u.now], [OUT, up('group', 'a', SIGN)]);
  assert.deepStrictEqual(t.switches().settle().now, u.now);
  assert.deepStrictEqual(t.logged, []);
});

test('the @mentions off: an ask under an invite that came in the same poll is kept, for when they are on again', () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', SIGN).says('b', '10:00', TODAY).poll().settle();
  assert.deepStrictEqual([t.now, u.now], [OUT, up('group', 'a', SIGN)]);
  assert.deepStrictEqual(t.switches().settle().now, u.now);
});

test("the @mentions off: a mention's question keeps it up once they are on again, though the model is sure it asks nothing", () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', GREEN).poll().settle();
  const its = up('group', 'a', GREEN);
  assert.deepStrictEqual([t.now, u.now, t.switches().settle().now], [its, its, its]);
});

test('the @mentions off: no run is wanted that would not be with them on', () => {
  const t = play('group').everyNew().says('a', '09:00', SIGN).poll().run().says('b', '10:00', TODAY).poll().settle();
  assert.deepStrictEqual(t.switches('groupMention').n.tldrWanted(), []);
});

test('the @mentions off: the ask under an invite his rule has let go gets its run as with them on', () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', SIGN).poll().says('b', '10:00', TODAY).poll().run();
  const wanted = (x) => x.n.tldrWanted().map((i) => [i.reasonId, i.at, i.rule, i.through]);
  assert.deepStrictEqual(wanted(u), [['a09:00', at('09:00'), 'groupMention', 'a09:00 b10:00']]);
  assert.deepStrictEqual(wanted(t), wanted(u));
});

test('the @mentions off: a mention judged and read then, and a plain message after it, are done with when they are on again', () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', 'The build is green').poll().settle().says('b', '09:30', 'hello', { mention: false }).poll().settle().reads('10:00').settle();
  assert.strictEqual(u.now, null);
  assert.strictEqual(t.switches().settle().now, null);
});

test('the @mentions off: an ask keeps its own verdict, and waits, under an invite and a plain message of one poll', () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.says('a', '09:00', SIGN).poll().run().says('b', '10:00', TODAY).says('d', '10:05', 'hello', { mention: false }).poll().settle();
  const { now } = u;
  assert.deepStrictEqual(t.switches().settle().now, now);
});

test("Clear on the ask's row, its rule switched off just before the click: the ask is cleared, and the invite after it with it", () => {
  const [t, u] = twice();
  for (const x of [t, u]) x.switches().says('a', '09:00', SIGN).poll().run().says('b', '10:00', TODAY).poll().settle();
  assert.deepStrictEqual(t.now, up('group', 'a', SIGN));
  const { at: its } = t.row();
  t.switches('groupMention').n.clear(t.key, its);
  u.clears();
  assert.deepStrictEqual([t.switches().settle().now, u.settle().now], [u.now, u.now]);
  assert.notDeepStrictEqual(t.now, up('group', 'a', SIGN));
});

test('the @mentions off, read: a mention no run could judge is not done with for the invite let go after it', () => {
  const [t, u] = twice();
  // judged with the mentions on: the invite, then the one before it, which goes out; hello still waits
  for (const x of [t, u]) x.switches().says('a', '09:00', 'hello').poll().says('d', '09:30', 'The build is green').poll().says('b', '10:00', TODAY).poll().run().settle([]).run();
  t.switches('groupMention');
  for (const x of [t, u]) x.reads('10:30');
  assert.deepStrictEqual(u.now, up('group', 'a', 'hello'), 'it waits to be judged');
  assert.deepStrictEqual(t.switches().now, u.now);
});
