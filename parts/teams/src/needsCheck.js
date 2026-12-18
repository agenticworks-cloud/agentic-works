'use strict';
// "Needs you" (design note 121): between the folder of records every window shares (needsStore.js), the rules that make
// rows of them (needsYou.js), and this window's view (the sidebar's section and the Teams icon's badge). The rows show
// only for the account this window shows, and only while the folder is that account's.
const { listFacts, messageFacts, needsRead, merge, rowsOf, pageRow, badgeOf, clearedAt, isDeleted, fromPerson, factOf, reasonOf, LOOK_BACK_MS } = require('./needsYou');

/**
 * @param o.store        the shared folder (needsStore.js)
 * @param o.now          the clock, in ms
 * @param o.mentionsOnly () → whether only mentions count in group chats, asked at each render
 * @param o.channelsOn   () → whether channels are on, asked at each render
 * @param o.channelName  (teamId, channelId) → "Team › Channel" from the teams list, or null
 * @param o.onView       told { rows, count, mentionsOnly, checked, badge, drawn } at each render. `drawn` is the rows
 *                       as made, before the page's shape, for the list of what needs him (note 129); null while the
 *                       rows can't show (no account shown, or the folder another account's)
 * @param o.hideSecrets (text) → the text with its secrets hidden: every text and name a record keeps goes through it
 * @param o.tldrOn       () → whether the rows show their TL;DRs (note 129), asked at each render
 * @param o.log          told what a write to the folder, or any other step of Needs you, threw
 */
function createNeedsCheck({ store, now, mentionsOnly, channelsOn, channelName, onView, log, hideSecrets = (t) => t, tldrOn = () => false }) {
  let shown = null;        // the account whose rows show; null while none do (signed out, or not known yet)
  let pollOver = false;    // this window's first chat poll is over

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

  /** Run at the part's start, at each poll and at each change of the folder: a throw leaves the view as it is. */
  function render() {
    safely(() => {
      const records = store.records();
      const only = mentionsOnly();
      const shows = ours();
      const rows = shows ? rowsOf(records, { mentionsOnly: only, channelsOn: channelsOn(), channelName, tldr: tldrOn() }) : [];
      onView({ rows: rows.map(pageRow), count: rows.length, mentionsOnly: only, checked: pollOver || records.length > 0, badge: badgeOf(rows),
        drawn: shows ? rows : null });
    });
  }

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
      // fact by fact, as the folder merges them, so a fact the list has and the messages lack is kept
      write(() => store.put(merge(facts, messageFacts(messages, meId, since, hideSecrets))));
    });
  }

  function polled() { pollOver = true; render(); }

  const channelKey = (teamId, channelId) => `channel:${teamId}/${channelId}`;

  /**
   * The channel pass's search found a message that @mentions him: recorded while `alive()`, unless it is his own, not a
   * person's, or older than the look-back. The channel's name goes in only when the teams list knows it; one left out
   * keeps the stored name, and the rows ask the teams list again when drawn.
   */
  function mention(hit, meId, alive) {
    safely(() => {
      const { teamId, channelId, message, replyToId } = hit;
      const since = store.since();
      if (since === null || !fromPerson(message) || message.from.user.id === meId) return;
      if (!(Date.parse(message.createdDateTime) >= since) || !alive()) return;
      const record = { key: channelKey(teamId, channelId), kind: 'channel', id: channelId, teamId, mention: factOf(message, { postId: replyToId || message.id }, hideSecrets) };
      const name = channelName(teamId, channelId);
      if (name) record.name = hideSecrets(name);
      write(() => store.put(record));
    });
  }

  /**
   * The channel rows the channel pass checks, each with the message that keeps it there and the post of its thread.
   * After a throw there are none, so the pass ends after its scan.
   */
  function channelsToCheck() {
    return safely(() => {
      const out = [];
      for (const r of store.records()) {
        // whether channels are on is the pass's to ask: it runs only while they are
        const why = r.kind === 'channel' && reasonOf(r, { channelsOn: true });
        if (!why) continue;
        const m = why.message;
        const postId = m.postId || m.id;
        out.push({ key: r.key, teamId: r.teamId, channelId: r.id, messageId: m.id, replyToId: postId !== m.id ? postId : null, postId, time: m.time });
      }
      return out;
    }) || [];
  }

  /** His newest reply in the mention's thread, or post in the channel, as the channel pass read it. */
  function channelAnswered(key, iso, alive) {
    if (alive()) write(() => store.put({ key, mine: iso }));
  }

  /** The message that kept a channel's row is deleted, gone, or in a team he has left: never a fact again. */
  function gone(key, messageId, alive) {
    if (alive()) write(() => store.put({ key, gone: [messageId] }));
  }

  /** The part marked the chat read: with the switch off, a group chat's new messages go at once. */
  function read(chatId, iso) {
    const key = 'chat:' + chatId;
    if (store.get(key) && ours()) write(() => store.put({ key, read: iso }));
    render();
  }

  /**
   * He answered from the part's own box: the row goes at once, before a poll confirms it. In a channel, a new post
   * answers its mention, and a reply does only in the mention's own thread.
   */
  function answered(target, iso) {
    const key = target.kind === 'chat' ? 'chat:' + target.chatId : channelKey(target.teamId, target.channelId);
    const stored = store.get(key);
    const answers = !!stored && (target.kind !== 'reply' || (!!stored.mention && stored.mention.postId === target.postId));
    if (answers && ours()) write(() => store.put({ key, mine: iso }));
    render();
  }

  /** Clear covers the newest message the record knows of: only a newer one brings the row back. */
  function clear(key) {
    const stored = store.get(key);
    if (stored && ours()) write(() => store.put({ key, cleared: clearedAt(stored) }));
    render();
  }

  /**
   * The rows a TL;DR is wanted for (note 129): this account's, with none that reaches their newest message, newest
   * message first. Each has that message's id (`through`), its name hidden (a channel's comes from the teams list), its
   * kind as the run names it, and its record. Read as if the switch were on, so a fresh TL;DR is never wanted: whether
   * a run may go is the pass's to ask, before each claim.
   */
  function tldrWanted() {
    return safely(() => {
      if (!ours()) return [];
      const records = store.records();
      const byKey = new Map(records.map((r) => [r.key, r]));
      return rowsOf(records, { mentionsOnly: mentionsOnly(), channelsOn: channelsOn(), channelName, tldr: true })
        .filter((row) => !row.tldr)
        .sort((a, b) => Date.parse(b.newest.time) - Date.parse(a.newest.time))
        .map((row) => ({ key: row.key, through: row.newest.id, name: hideSecrets(row.name || ''),
          kind: row.kind === 'channel' ? 'channel' : 'chat', record: byKey.get(row.key) }));
    }) || [];
  }

  /**
   * A run's TL;DR (note 129), kept while `alive()` (the run is still the window's, and the folder still its account's)
   * and the folder is the account shown: its lines hidden as every text a record keeps is, and the row drawn at once.
   * Returns whether it was kept: a write the folder refuses keeps nothing either.
   */
  function keepTldr(key, tldr, alive) {
    if (!alive() || !ours()) return false;
    const { lines, count, unit, to, at } = tldr;
    const kept = write(() => {
      store.put({ key, tldr: { lines: lines.map((l) => hideSecrets(l)), count, unit, to, at } });
      return true;
    }) === true;
    render();
    return kept;
  }

  // another window's writes, and this one's, show within a second
  const listening = store.onDidChange(() => render());

  return { show, signedIn, hide, signedOut, claim, fromList, judge, polled, mention, channelsToCheck, channelAnswered, gone, read, answered, clear, tldrWanted, keepTldr, render, dispose: () => listening.dispose() };
}

module.exports = { createNeedsCheck };
