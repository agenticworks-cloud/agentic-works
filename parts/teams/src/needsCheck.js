'use strict';
// "Needs you" (design note 620): between the folder of records every window shares (needsStore.js), the rules that make
// rows of them (needsYou.js), and this window's view (the sidebar's section and the Teams icon's badge). The rows show
// only for the account this window shows, and only while the folder is that account's.
const { listFacts, messageFacts, needsRead, merge, rowsOf, pageRow, badgeOf, clearedAt, isDeleted, fromPerson, factOf, askedAt, reasonOf, doneAt, ruleOf, rowPlace, rowRecord, recordBefore, clearedUnder, asideFor, threadOf, maybeToLetGo, letGo, newestOf, tldrOf, countsOf, missedUnder, later, LOOK_BACK_MS } = require('./needsYou');
const { verdictShape } = require('./ahead');
const { dayOf } = require('./counts');

/**
 * @param o.store        the shared folder (needsStore.js)
 * @param o.now          the clock, in ms
 * @param o.mentionsOnly () → whether only mentions count in group chats, asked at each render
 * @param o.channelsOn   () → whether channels are on, asked at each render
 * @param o.off          () → the rules switched off (note 613), as reasonOf takes them, asked at each render. It takes
 *                       rows out of what shows and what comes of it; the records are read and written as with none off
 * @param o.channelName  (teamId, channelId) → "Team › Channel" from the teams list, or null
 * @param o.lineShown    (key) → the time of the last message the chat's own line shows in this window, or null: how far
 *                       Clear may go past the message the row shows
 * @param o.onView       told { rows, count, mentionsOnly, checked, badge, drawn, moved } at each render. `drawn` is the
 *                       rows as made, before the page's shape, for the list of what needs him (note 630); null while the
 *                       rows can't show (no account shown, or the folder another account's). `moved` is the records read
 *                       further since the last render, as { key, read }: another window learned it, or marked it so
 * @param o.hideSecrets (text) → the text with its secrets hidden: every text and name a record keeps goes through it
 * @param o.tldrOn       () → whether the rows show their TL;DRs (note 630), asked at each render
 * @param o.foldOn       () → whether a sure no goes to the fold (note 610), asked at each render. `onView` is told the
 *                       fold's rows as `folded`; `rows`, `count` and `badge` are the up rows only. On, a row he has read
 *                       is over unless it asks him something (note 620, "One alert"). tldrWanted asks it too: on, a row
 *                       with no verdict on its message wants a run
 * @param o.counts       a counts object (counts.js) the render adds what it drew and what left to, or null: none counted
 * @param o.log          told what a write to the folder, or any other step of Needs you, threw
 */
function createNeedsCheck({ store, now, mentionsOnly, channelsOn, channelName, onView, log, hideSecrets = (t) => t, tldrOn = () => false,
  foldOn = () => false, counts = null, lineShown = () => null, off = () => new Set() }) {
  let shown = null;        // the account whose rows show; null while none do (signed out, or not known yet)
  let pollOver = false;    // this window's first chat poll is over
  let lastDrawn = null;    // the rows drawn at the last render (null: none shown), for the counts of rows that left
  let known = new Map();   // the last render's records, by key; none while the folder isn't the account's shown

  // Needs you never breaks Chats, the channel mentions, a send or the part's start: what it throws (a record another
  // build wrote, a message shape the rules don't expect) is logged, and the caller goes on
  function safely(fn) {
    try { return fn(); } catch (e) { log(e); return undefined; }
  }
  // a write the folder refuses (a full disk, its rights changed) is logged, and the poll and the lists go on
  const write = safely;
  // the folder is this account's from now: another account's records go, and the look-back starts unless it has
  function own(meId) {
    store.account(meId);
    store.start(now() - LOOK_BACK_MS);
  }
  // the folder names the account shown: only then do its rows show, and only then does a user action write to it
  const ours = () => shown !== null && store.accountId() === shown;
  // the record a conversation's row goes by: with the filter on, what it was for before the messages that a rule of his
  // own words let go (note 612). Its own line in the lists goes by the record itself (`known`). `without`: the rules
  // off, for what shows; none for what works on the records, whatever shows
  const byRow = (r, without) => (foldOn() ? rowRecord(r, without) : r);

  /** Run at the part's start, at each poll and at each change of the folder: a throw leaves the view as it is. */
  function render() {
    safely(() => {
      let records = store.records();
      const only = mentionsOnly();
      const shows = ours();
      const on = foldOn();
      const rules = { mentionsOnly: only, channelsOn: channelsOn() }, without = off();
      const rowsFrom = (list) => (shows ? rowsOf(list.map((r) => byRow(r, without)), Object.assign({ channelName, tldr: tldrOn(), fold: on, off: without }, rules)) : []);
      let rows = rowsFrom(records);
      // what he has read is over, unless it asks him something. The rows are counted as they were first: one read before
      // its verdict came leaves in the render that first has it
      const settled = shows && on ? settle(records, rules) : null;
      if (settled) { tally(rows, records, on); records = settled; rows = rowsFrom(records); }
      const was = known;
      known = new Map(shows ? records.map((r) => [r.key, r]) : []);
      const up = rows.filter((r) => !r.fold);
      onView({ rows: up.map(pageRow), folded: rows.filter((r) => r.fold).map(pageRow), count: up.length, mentionsOnly: only,
        checked: pollOver || records.length > 0, badge: badgeOf(up), drawn: shows ? rows : null, moved: movedOn(was, known) });
      if (shows) tally(rows, records, on); else lastDrawn = null;
    });
  }

  /** The counts of the rows drawn and of those that left since they were last (note 610). */
  function tally(rows, records, on) {
    const before = lastDrawn;
    lastDrawn = rows;
    if (!counts) return;
    const byKey = new Map(records.map((r) => [r.key, r]));
    // a verdict is counted on the day it was made, on the clock the counts keep their days by (Ruling 14)
    for (const [name, key] of countsOf(before, rows, byKey, { on, today: dayOf(now()) })) counts.add(name, key);
  }

  /** The records with what he has read and is done with (doneAt) written as `done`, for every window; out of this view
   *  also when the folder refuses the write. Null when there is none. */
  function settle(records, rules) {
    let any = false;
    const out = records.map((stored) => {
      let r = stored;
      // when his own rule let messages go, one after another: what the row was for before them, the newest of them, and
      // what is in the fold again after that
      for (let i = 0; i <= (stored.before || []).length; i++) {
        const row = byRow(r), at = doneAt(row, reasonOf(row, rules));
        if (!at) break;
        any = true;
        const done = asideFor(r, at, { done: at });
        r = write(() => store.put(Object.assign({ key: r.key }, done))) || Object.assign({}, r, done);
      }
      return r;
    });
    return any ? out : null;
  }

  /** The records read further than at the last render, among those it had: { key, read }. */
  function movedOn(was, records) {
    const out = [];
    for (const [key, { read }] of records) {
      const before = was.get(key);
      if (read && before && (!before.read || Date.parse(read) > Date.parse(before.read))) out.push({ key, read });
    }
    return out;
  }

  /** A conversation's record as the last render had it, for its own line in the lists (note 620, "One alert"); null
   *  with none, or while the folder isn't the account's shown. */
  const record = (key) => known.get(key) || null;

  /** The folder's rows show for `meId`, while account.json names it. Writes nothing. */
  function show(meId) { shown = meId; render(); }
  function signedIn(meId) { write(() => own(meId)); show(meId); }
  /** A lost sign-in: nothing shows, and the records stay for when it is back. "Checking…" shows again, until the next
   *  sign-in's first chat poll ends or the folder holds a record. */
  function hide() { shown = null; pollOver = false; render(); }
  /** Sign Out: the folder is emptied for every window. */
  function signedOut() { write(() => store.wipe()); hide(); }

  /** At a poll's start: whether the folder is `meId`'s. One that names no account (another window signed out) is
   *  claimed, since this window is still signed in; one that names another account is left alone. */
  function claim(meId) {
    const id = store.accountId();
    if (id !== null) return id === meId;
    write(() => own(meId));
    return true;
  }

  /**
   * A chat poll's list: what it says of each chat is recorded, for a chat with a record or a message within the
   * look-back, while `alive()` (the poll is still the window's, and the folder still its account's). Returns the chats
   * whose messages must be read to judge them; none until the look-back has started.
   */
  function fromList(chats, meId, alive) {
    const since = safely(() => store.since());
    if (since == null) return [];
    const toRead = [];
    for (const chat of chats) {
      // each chat on its own: one that throws is logged, and the others are still recorded and read
      safely(() => {
        const stored = store.get('chat:' + chat.id);
        const p = chat.lastMessagePreview;
        if ((stored || (p && Date.parse(p.createdDateTime) >= since)) && alive()) write(() => store.put(listFacts(chat, meId, since, hideSecrets)));
        if (needsRead(chat, stored, since)) toRead.push(chat);
      });
    }
    return toRead;
  }

  /** A chat's messages, just read: what they and the list say is recorded, unless Teams hides the chat for him. */
  function judge(chat, messages, meId, alive) {
    safely(() => {
      const since = store.since();
      if (since === null) return;   // a folder whose look-back hasn't started: nothing would limit what counts
      const facts = listFacts(chat, meId, since, hideSecrets);
      if (facts.hidden || !alive()) return;
      // a deleted last message is gone also when the messages read leave it out, so the row takes the next older
      // message that counts, or goes
      const p = chat.lastMessagePreview;
      if (p && isDeleted(p)) facts.gone = [p.id];
      // fact by fact, as the folder merges them, so a fact the list has and the messages lack is kept; what the row was
      // for before is the stored record's to say
      write(() => store.put(Object.assign(merge(facts, messageFacts(messages, meId, since, hideSecrets)), { before: undefined })));
    });
  }

  function polled() { pollOver = true; render(); }

  const channelKey = (teamId, channelId) => `channel:${teamId}/${channelId}`;

  /**
   * The channel pass's search found a message that @mentions him: recorded while `alive()`, unless it is his own, not a
   * person's, or older than the look-back. The channel's name goes in only when the teams list knows it; one left out
   * keeps the stored name, and the rows ask the teams list again when drawn. One found only after he wrote later in the
   * channel keeps how far he had (`missed`), so that isn't taken for his answer to it, unless it was in its thread;
   * the pass's check that follows finds an answer he gave it (channelAnswered).
   */
  function mention(hit, meId, alive) {
    safely(() => {
      const { teamId, channelId, message, replyToId } = hit;
      const since = store.since(), sent = Date.parse(message.createdDateTime);
      if (since === null || !fromPerson(message) || message.from.user.id === meId) return;
      if (!(sent >= since) || !alive()) return;
      const key = channelKey(teamId, channelId), postId = replyToId || message.id;
      const { mine, mention: had, missed: was } = store.get(key) || {};
      const record = { key, kind: 'channel', id: channelId, teamId, mention: factOf(message, { postId }, hideSecrets), asked: askedAt(message) };
      if (!had || sent >= Date.parse(had.time)) {   // an older one doesn't take the record's place
        const by = had && had.postId === postId ? was && was.id === had.id && was.mine : mine && Date.parse(mine) >= sent && mine;
        if (by || was) record.missed = by ? { id: message.id, mine: by } : null;
      }
      const name = channelName(teamId, channelId);
      if (name) record.name = hideSecrets(name);
      write(() => store.put(record));
    });
  }

  /**
   * The channel rows the channel pass checks, each with the message that keeps it there and the post of its thread. With
   * one in the fold by a rule of his own words goes the one before it, whose row it would be without that. After a throw
   * there are none, so the pass ends after its scan.
   */
  function channelsToCheck() {
    return safely(() => {
      const out = [], rules = { channelsOn: true };   // whether channels are on is the pass's to ask: it runs only while they are
      for (const r of store.records().map((x) => byRow(x))) {
        const why = r.kind === 'channel' && reasonOf(r, rules), was = why && recordBefore(r);
        for (const m of [why && why.message, was && was.mention].filter(Boolean)) {
          const postId = m.postId || m.id;
          out.push({ key: r.key, teamId: r.teamId, channelId: r.id, messageId: m.id, replyToId: postId !== m.id ? postId : null, postId, time: m.time });
        }
      }
      return out;
    }) || [];
  }

  /** A channel's mentions from before the one its record goes by, those that `its` holds for changed: each has its own
   *  thread's answer and read time. Null when none is. */
  function beforeWith(stored, its, change) {
    const list = stored.before || [];
    return list.some((e) => its(e.mention)) ? { before: list.map((e) => (its(e.mention) ? Object.assign({}, e, change(e)) : e)) } : null;
  }

  /** His newest reply in the mention's thread, or post in the channel, as the channel pass read it: his answer to it when
   *  it came after, also when he had written later still elsewhere by the time the search found the mention; and to that
   *  one alone (`aside`) when a rule of his own words let it go. It is noted for each from before in that thread too, and
   *  `post`, his newest post, for those in any. What he wrote in the thread before a mention answers those from before it
   *  as well, unless it may be his answer to one there that his rule had let go (maybeToLetGo). Another mention the record
   *  has by now is checked on its own. */
  function channelAnswered(key, messageId, iso, alive, post = null) {
    if (!alive()) return;
    write(() => {
      const stored = store.get(key) || {}, { mention: had, missed } = stored, top = !!had && had.id === messageId;
      const to = (m) => (maybeToLetGo(stored, m, iso) ? post : iso), mine = top ? to(had) : null;
      const its = [had, ...(stored.before || []).map((e) => e.mention)].find((m) => m && m.id === messageId), there = (m) => !!its && threadOf(m) === threadOf(its);
      const before = beforeWith(stored, (m) => !!post || there(m), (e) => ({ mine: later(e.mine, there(e.mention) ? to(e.mention) : post) }));
      if (mine || before) store.put(Object.assign({ key }, mine && asideFor(stored, had.time, { mine }), top && missed && Date.parse(iso) >= Date.parse(had.time) ? { missed: null } : null, before));
    });
  }

  /** The message that kept a channel's row is deleted, gone, or in a team he has left: never a fact again. */
  function gone(key, messageId, alive) {
    if (alive()) write(() => store.put({ key, gone: [messageId] }));
  }

  /** The part marked the chat read: its row goes at once unless it asks him something (the render's settle), as do a
   *  group chat's new messages, with the switch off. */
  function read(chatId, iso) {
    const key = 'chat:' + chatId;
    if (store.get(key) && ours()) write(() => store.put({ key, read: iso }));
    render();
  }

  /**
   * A channel's tab is in front of him (Teams keeps no read time for a channel): its mention is read when the tab shows
   * it, which `has(mention)` answers from the messages the tab holds.
   */
  function channelShown(key, has) {
    const stored = store.get(key);
    const mn = stored && stored.mention;
    if (!mn || !ours()) return;
    const sees = (r) => !(r.read && Date.parse(r.read) >= Date.parse(r.mention.time)) && has(r.mention);
    const top = sees(stored), before = (stored.before || []).filter(sees).map((e) => e.mention.id);
    if (!top && !before.length) return;
    write(() => store.put(Object.assign({ key }, top ? { read: mn.time } : null, beforeWith(stored, (m) => before.includes(m.id), (e) => ({ read: e.mention.time })))));
    render();
  }

  /**
   * He answered from the part's own box: the row goes at once, before a poll confirms it. In a channel, a new post
   * answers its mention, and a reply does only in the mention's own thread: that one alone (`aside`) when a rule of his
   * own words let it go.
   */
  function answered(target, iso) {
    const chat = target.kind === 'chat', key = chat ? 'chat:' + target.chatId : channelKey(target.teamId, target.channelId);
    const stored = store.get(key);
    const its = (m) => target.kind !== 'reply' || (!!m && m.postId === target.postId);
    // a chat's record has one answer for all in it; in a channel each has its own
    const before = stored && !chat ? beforeWith(stored, its, () => ({ mine: iso })) : null;
    const top = !!stored && its(stored.mention), answer = !top ? null : target.kind === 'reply' ? asideFor(stored, stored.mention.time, { mine: iso }) : { mine: iso };
    if ((top || before) && ours()) write(() => store.put(Object.assign({ key }, answer, before)));
    render();
  }

  // the instant of a time; two spellings of one instant are the same
  const instant = (iso) => Date.parse(iso);
  // the message a record's row goes by, as reasonOf gives it, with the record it goes by (`row`: byRow), while it is the
  // one at `at`, else null: a row the page drew is still what it was
  function reasonAt(stored, at, without = off()) {
    const row = byRow(stored, without), why = reasonOf(row, { mentionsOnly: mentionsOnly(), channelsOn: channelsOn(), off: without });
    return why && instant(why.message.time) === instant(at) ? Object.assign({ row }, why) : null;
  }
  // a row drawn for the message at `at`, cleared: as far as he has seen it (clearedAt), so a message that came since,
  // not drawn yet, is a row of its own. A mention missed before is seen now. A channel's that a rule of his own words let
  // go is cleared alone (asideFor), with those from before it when none of them waits (clearedUnder). Whether it was
  // written. A row whose rule has just gone off is cleared as it would have been a moment before (note 613)
  function clearTo(stored, at) {
    const its = reasonAt(stored, at) || reasonAt(stored, at, new Set());
    const cleared = clearedAt(stored, at, its ? lineShown(stored.key) : null);
    const seen = !its || !its.row.missed ? null
      : its.row === stored ? { missed: null } : beforeWith(stored, (m) => m.id === its.message.id, () => ({ missed: null }));
    return !!write(() => store.put(Object.assign({ key: stored.key, cleared: clearedUnder(stored) }, asideFor(stored, at, { cleared }), seen)));
  }

  /** Clear on the row drawn for the message at `at`. Whether it cleared, so the chat can be marked read in Teams too
   *  (note 620, "One alert"). */
  function clear(key, at) {
    const stored = store.get(key);
    const cleared = !!stored && ours() && !Number.isNaN(instant(at)) && clearTo(stored, at);
    render();
    return cleared;
  }

  /** Whether a Clear of the row for the message at `at` had covered an @mention that no read here had, as a later read of
   *  the chat's messages shows: that mention is the row then, and waits for him. */
  function missed(key, at, messages, meId, alive) {
    const stored = store.get(key);
    // one that a rule of his own words let go, after the row's message, was known
    const known = stored && letGo(stored) ? later(at, stored.mention && stored.mention.time) : at;
    const m = stored && stored.kind === 'group' && stored.cleared && missedUnder(messages, meId, known, stored.cleared);
    if (!m || !alive() || !ours()) return false;
    write(() => store.put({ key, mention: factOf(m, undefined, hideSecrets), asked: askedAt(m), missed: { id: m.id, cleared: stored.cleared } }));
    render();
    return true;
  }

  /** A chat he cleared is marked read in Teams, up to the last message its line showed at the click: an event or an app's
   *  message after what its row had is cleared with it now, for every window, whatever its list says. */
  function marked(key, iso) {
    if (ours()) write(() => store.put({ key, cleared: iso }));
  }

  /**
   * Needs me (note 610): the fold's row for the message at `at` is up again, and stays so. Written only while that is
   * still the record's reason message; `back` is counted.
   */
  function needsMe(key, at) {
    safely(() => {
      const stored = store.get(key);
      const why = stored && ours() && reasonAt(stored, at);
      if (!why) return;
      write(() => store.put({ key, held: at }));
      const { verdict } = why.row;
      if (counts) counts.add(`teams.${ruleOf(stored, why)}${verdict && verdict.by === 'codex' ? '.codex' : ''}.back`, `${key}|${at}`);
    });
    render();
  }

  /**
   * Clear all (note 610): each of `rows` ({ key, at }, as the fold showed them) whose reason message is still at `at`
   * and is in the fold now is cleared as `clear` does; then one render. The keys cleared.
   */
  function clearAll(rows) {
    const cleared = [];
    for (const { key, at } of ours() ? rows : []) {
      safely(() => {
        const stored = store.get(key);
        const why = stored && reasonAt(stored, at);
        if (why && rowPlace(ruleOf(stored, why), { on: foldOn(), verdict: why.row.verdict, held: stored.held, at: why.message.time }) === 'fold' && clearTo(stored, at)) cleared.push(key);
      });
    }
    render();
    return cleared;
  }

  /**
   * The rows a TL;DR is wanted for (note 630): this account's, with none that reaches their newest message; and with
   * the filter on (note 610), those with no verdict on the message that put them there, also when their TL;DR reaches
   * the newest: a message that came while the run before was out, which that run read but wasn't asked to judge. Those
   * with `talk` false (none reaches even the message that put the row there, or only a verdict is wanted) come first,
   * then those with `talk` true, each newest message first. Each has that message's id (`through`), its name hidden (a
   * channel's comes from the teams list), its kind (`oneOnOne|group|meeting|channel`), its record, and the reason
   * message's id and time (`reasonId`, `at`) and the `rule`. Read as if the switch were on, so a fresh TL;DR is never
   * wanted: whether a run may go is the pass's to ask, before each claim; and the claims make one run a newest message,
   * so one whose run kept no verdict ('not read', say) isn't run again until a newer message comes. A row that is again
   * what it was for before a message his own rule let go (byRow) has its own message in `through` too: a run of its own.
   * The switches (note 613) say which conversations have a row, so what one hides costs no run. Which run a
   * conversation gets, for which message, is as with none off: its record is every window's and holds one verdict, so a
   * run for another message would take the verdict of the one that waits once its rule is on again.
   */
  function tldrWanted() {
    return safely(() => {
      if (!ours()) return [];
      const rules = { mentionsOnly: mentionsOnly(), channelsOn: channelsOn() }, without = off();
      const stored = store.records().filter((r) => reasonOf(byRow(r, without), Object.assign({ off: without }, rules)));
      const records = stored.map((r) => byRow(r));
      const byKey = new Map(records.map((r) => [r.key, r]));
      const through = new Map(stored.map((r, i) => [r.key, (row) => (records[i] === r ? row.newest.id : `${row.message.id} ${newestOf(r).id}`)]));
      const on = foldOn();
      const kindOf = (row) => (row.rule === 'oneOnOne' ? 'oneOnOne' : row.ref.kind === 'channel' ? 'channel' : row.meeting ? 'meeting' : 'group');
      // a verdict on the row's message, compared as placeOf compares them: as instants
      const judged = (r, at) => verdictShape(r.verdict) && Date.parse(r.verdict.for) === Date.parse(at);
      return rowsOf(records, Object.assign({ channelName, tldr: true }, rules))
        .map((row) => ({ row, fresh: !!tldrOf(byKey.get(row.key)) }))   // a TL;DR that reaches the newest message
        .filter(({ row, fresh }) => !fresh || (on && !judged(byKey.get(row.key), row.at)))
        .map(({ row, fresh }) => ({ row, talk: !fresh && !!row.tldr }))
        .sort((a, b) => (a.talk - b.talk) || (Date.parse(b.row.newest.time) - Date.parse(a.row.newest.time)))
        .map(({ row, talk }) => ({ key: row.key, through: through.get(row.key)(row), name: hideSecrets(row.name || ''), kind: kindOf(row), talk,
          reasonId: row.message.id, at: row.at, rule: row.rule, record: byKey.get(row.key) }));
    }) || [];
  }

  /**
   * A run's TL;DR (note 630), kept while `alive()` (the run is still the window's, and the folder still its account's)
   * and the folder is the account shown: its lines hidden as every text a record keeps is, and the row drawn at once.
   * A `verdict` (note 610) goes in the same put, as does what the run found under a message his own rule let go
   * (needsYou.js's beneath). Returns whether it was kept: a write the folder refuses keeps nothing either.
   */
  function keepTldr(key, tldr, alive, verdict = null, under = null) {
    if (!alive() || !ours()) return false;
    const { lines, count, unit, to, at } = tldr;
    const kept = write(() => {
      const put = { key, tldr: { lines: lines.map((l) => hideSecrets(l)), count, unit, to, at } };
      if (verdict) put.verdict = verdict;
      store.put(Object.assign(put, under));
      return true;
    }) === true;
    render();
    return kept;
  }

  // another window's writes, and this one's, show within a second
  const listening = store.onDidChange(() => render());

  return { show, signedIn, hide, signedOut, claim, fromList, judge, polled, mention, channelsToCheck, channelAnswered, gone, read, channelShown, answered, clear, clearAll, missed, marked, needsMe, tldrWanted, keepTldr, record, render, dispose: () => listening.dispose() };
}

module.exports = { createNeedsCheck };
