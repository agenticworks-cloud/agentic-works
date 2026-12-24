'use strict';
// Which conversations mention Sean, kept across restarts in the extension's global state: flags until the conversation
// is opened, the search hits already looked at (by the flags, and by Needs you, note 620), and the time chirp first ran
// (older hits never flag).
const { mentionsUser } = require('./model');

const KEY = 'chirp.mentions';
const SEARCH_SIZE = 25;
const SEEN_CAP = 500;
const FLAGS_CAP = 50;   // of one conversation

function createMentionState(memento, now = Date.now) {
  // a state kept before Needs you existed has no needsSeen: its hits are looked at once more, for Needs you. One kept
  // before the list's look-back start was recorded has no needsSince: the next pass records one. flags holds every
  // mention a conversation is flagged for, beside `flagged`, which has the id of one, as an older build in another
  // window reads and writes it
  const s = Object.assign({ flagged: {}, flags: {}, seen: [], needsSeen: [], needsSince: null, baseline: null }, memento.get(KEY) || {});
  if (!s.baseline) s.baseline = now();
  const save = () => { memento.update(KEY, s); };
  save();
  // the newest SEEN_CAP ids of a seen list
  const remember = (list, messageId) => {
    if (s[list].includes(messageId)) return;
    s[list].push(messageId);
    if (s[list].length > SEEN_CAP) s[list] = s[list].slice(-SEEN_CAP);
    save();
  };
  /** The mentions a conversation is flagged for: { id, time } each, and `late` as flag has it; the time of one an older
   *  build flagged is null. */
  const flagsOf = (convId) => {
    if (!(convId in s.flagged)) return [];
    const id = s.flagged[convId], kept = s.flags[convId] || [];
    return kept.some((f) => f.id === id) ? kept : [{ id, time: null }];
  };
  const setFlags = (convId, list) => {
    if (list.length) { s.flagged[convId] = list.at(-1).id; s.flags[convId] = list; } else { delete s.flagged[convId]; delete s.flags[convId]; }
  };
  return {
    /** `time`: when the message was sent. `late`: how far he had cleared the conversation when an older one was found
     *  there (needsYou.js's lateBy). */
    flag(convId, id, time = null, late = null) {
      const had = flagsOf(convId);
      if (had.some((f) => f.id === id && (f.time || !time))) return;
      setFlags(convId, had.filter((f) => f.id !== id).concat(Object.assign({ id, time }, late ? { late } : null)).slice(-FLAGS_CAP));
      save();
    },
    clear(convId) { if (!(convId in s.flagged)) return; setFlags(convId, []); save(); },
    /** Drops each mention for which `over(convId, flag)` holds; a conversation with none left isn't flagged any more. */
    settle(over) {
      let any = false;
      for (const convId of Object.keys(s.flagged)) {
        const had = flagsOf(convId), left = had.filter((f) => !over(convId, f));
        if (left.length < had.length) { setFlags(convId, left); any = true; }
      }
      if (any) save();
    },
    flagsOf,
    flagged: () => Object.keys(s.flagged),
    seen: (messageId) => s.seen.includes(messageId),
    markSeen: (messageId) => remember('seen', messageId),
    seenNeeds: (messageId) => s.needsSeen.includes(messageId),
    markSeenNeeds: (messageId) => remember('needsSeen', messageId),
    /**
     * Needs you's seen list holds under the look-back start it was made under. Another start (the shared folder emptied
     * by another window and claimed again) empties it, so the hits within the new look-back are looked at once more.
     */
    needsSeenFor(since) { if (s.needsSince === since) return; s.needsSince = since; s.needsSeen = []; save(); },
    baseline: () => s.baseline,
    /** Forget everything: flags, seen hits (both lists) and the baseline (signing out, or another account). */
    reset() { s.flagged = {}; s.flags = {}; s.seen = []; s.needsSeen = []; s.needsSince = null; s.baseline = now(); save(); },
  };
}

/** Search hits that are channel messages, with what it takes to fetch each, the sender and the message's link. */
function channelHits(hits) {
  return (hits || []).map((h) => h && h.resource).filter((r) => r && r.channelIdentity && r.channelIdentity.teamId && r.channelIdentity.channelId)
    .map((r) => ({ teamId: r.channelIdentity.teamId, channelId: r.channelIdentity.channelId, messageId: r.id, replyToId: r.replyToId || null, created: r.createdDateTime, link: r.webUrl || r.webLink || null, from: r.from || null }));
}

/**
 * The name the search looks for, in quotes: his first name (`givenName`, else the first word of the display name, a
 * comma after it dropped), since a mention Teams shortened to the first name carries only that in the message; null
 * without a name. The full name as a phrase missed those (2026-12-21).
 */
function nameQuery(me) {
  const given = me && typeof me.givenName === 'string' ? me.givenName.trim() : '';
  const first = given || String((me && me.displayName) || '').trim().split(/\s+/)[0].replace(/[,;]+$/, '');
  return first ? `"${first}"` : null;
}

/** The search for messages that mention the signed-in user, Microsoft's own KQL term; tried beside the name (an experiment, design 310). */
const MENTIONED_QUERY = 'IsMentioned:true';

/** Whether a search hit was written by him: by the sender's user id, or by its address and his; a name alone says nothing. */
function fromMe(hit, me) {
  const f = (hit && hit.from) || {};
  if (f.user && f.user.id && me.id) return f.user.id === me.id;
  const address = f.emailAddress && f.emailAddress.address;
  return !!(address && me.mail && String(address).toLowerCase() === String(me.mail).toLowerCase());
}

/** The thread's root from a Teams message link (…/l/message/<channel>/<id>?…&parentMessageId=<root>) when it is another message, else null. */
function parentFromLink(link, messageId) {
  if (!link) return null;
  try {
    const u = new URL(String(link));
    if (!/\/l\/message\//.test(u.pathname)) return null;
    const parent = u.searchParams.get('parentMessageId');
    return parent && parent !== String(messageId) ? parent : null;
  } catch (_) { return null; }
}

const NEWEST_POSTS = 20;

/**
 * A hit Graph has no post for is a reply: fetched through its thread's root from the link, else looked for among the
 * replies of the channel's newest posts (one read). The reply and its root, or null when it is nowhere; a read that
 * fails throws, so the pass tries the hit again.
 */
async function findReply(api, g, h) {
  const parent = parentFromLink(h.link, h.messageId);
  if (parent) {
    try {
      const message = await api.channelMessage(g, h.teamId, h.channelId, h.messageId, parent);
      if (message) return { message, replyToId: parent };
    } catch (e) { if (!(e && e.status === 404)) throw e; }
  }
  const { posts } = await api.channelMessages(g, h.teamId, h.channelId, { top: NEWEST_POSTS });
  for (const post of posts || []) {
    const message = (post.replies || []).find((r) => r && String(r.id) === String(h.messageId));
    if (message) return { message, replyToId: post.id };
  }
  return null;
}

/**
 * The channel hits of a pass's searches, each once, `by` saying which found it: 'name', 'mentioned' or 'both'. The name
 * search's failure throws as before; the IsMentioned search's is logged once a session and skips it for the pass, or for
 * the session when it was refused (400). The two flags live on the state object for the session, unsaved.
 */
async function searchHits({ api, g, me, state, log }) {
  const found = new Map();
  const add = (hits, by) => {
    for (const h of channelHits(hits)) {
      const had = found.get(h.messageId);
      if (had) had.by = had.by === by ? by : 'both';
      else found.set(h.messageId, Object.assign(h, { by }));
    }
  };
  const name = nameQuery(me);
  if (name) add(await api.searchMessages(g, name, SEARCH_SIZE), 'name');
  if (!state.mentionedOff) {
    try { add(await api.searchMessages(g, MENTIONED_QUERY, SEARCH_SIZE), 'mentioned'); } catch (e) {
      const refused = !!(e && e.status === 400);
      if (refused) state.mentionedOff = true;
      if (refused || !state.mentionedSaid) {
        state.mentionedSaid = true;
        log(`channel mentions: the IsMentioned search failed (${[e && e.status, e && e.message].filter(Boolean).join(' ')}); ${refused ? 'not asked again this session' : 'skipped this pass'}`);
      }
    }
  }
  return [...found.values()];
}

/**
 * One pass of the channel mention check (design 310, "Polling and mentions"; note 620): search recent messages for
 * Sean's first name and for mentions of him, then fetch each channel hit that is new to the flags (not seen, and not
 * older than the baseline) or, with `since` and `onMention` given, new to Needs you (not seen by it, and not older than
 * `since`). One fetch serves both; a hit he wrote himself is not fetched. When the message's mentions really include
 * him, its channel is flagged and `onMention` is told, each only for what the hit was new to. A hit that fails to fetch
 * stays unseen, so the next pass tries it again; one that is gone (404) is a reply, found through its thread
 * (findReply), or set aside when it is nowhere. A `since` other than the last one looks at the hits within it once more,
 * for Needs you. `lateBy(convId, { id, time })` is asked as a channel is flagged, for the flag's `late`. `log` gets a line
 * per hit looked at, saying which search found it.
 */
async function scanChannelMentions({ api, g, me, state, since = null, onMention = null, lateBy = () => null, log = () => {} }) {
  const hits = await searchHits({ api, g, me, state, log });
  const needsToo = since !== null && !!onMention;
  if (needsToo) state.needsSeenFor(since);
  for (const h of hits) {
    const created = Date.parse(h.created);
    const forFlags = !state.seen(h.messageId) && created >= state.baseline();
    const forNeeds = needsToo && !state.seenNeeds(h.messageId) && created >= since;
    if (!forFlags && !forNeeds) continue;
    const looked = () => { if (forFlags) state.markSeen(h.messageId); if (forNeeds) state.markSeenNeeds(h.messageId); };
    const where = `channel mention ${h.messageId} in ${h.teamId}/${h.channelId}: found by ${h.by}`;
    if (fromMe(h, me)) { looked(); log(`${where}, his own`); continue; }
    let message, replyToId = h.replyToId;
    try { message = await api.channelMessage(g, h.teamId, h.channelId, h.messageId, replyToId); } catch (e) {
      if (!(e && e.status === 404)) continue;
      if (replyToId) { looked(); continue; }
      let found;
      try { found = await findReply(api, g, h); } catch (_) { continue; }
      if (!found) { looked(); log(`${where}, not a post and not among the newest threads`); continue; }
      ({ message, replyToId } = found);
    }
    looked();
    const him = !!(message && mentionsUser(message, me.id));
    log(`${where}, ${replyToId ? `a reply in ${replyToId}` : 'a post'}, mentions him: ${him ? 'yes' : 'no'}`);
    if (!him) continue;
    const conv = `channel:${h.teamId}/${h.channelId}`, time = message.createdDateTime;
    if (forFlags) state.flag(conv, h.messageId, time, lateBy(conv, { id: h.messageId, time }));
    if (forNeeds) onMention({ teamId: h.teamId, channelId: h.channelId, message, replyToId });
  }
}

module.exports = { createMentionState, channelHits, nameQuery, MENTIONED_QUERY, fromMe, parentFromLink, findReply, scanChannelMentions, SEEN_CAP, FLAGS_CAP, SEARCH_SIZE, NEWEST_POSTS, KEY };
