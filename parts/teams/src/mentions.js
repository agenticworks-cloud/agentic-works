'use strict';
// Which conversations mention Sean, kept across restarts in the extension's global state: flags until the conversation
// is opened, the search hits already looked at (by the flags, and by Needs you, note 121), and the time chirp first ran
// (older hits never flag).
const { mentionsUser } = require('./model');

const KEY = 'chirp.mentions';
const SEARCH_SIZE = 25;
const SEEN_CAP = 500;

function createMentionState(memento, now = Date.now) {
  // a state kept before Needs you existed has no needsSeen: its hits are looked at once more, for Needs you. One kept
  // before the list's look-back start was recorded has no needsSince: the next pass records one
  const s = Object.assign({ flagged: {}, seen: [], needsSeen: [], needsSince: null, baseline: null }, memento.get(KEY) || {});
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
  return {
    flag(convId, messageId) { if (s.flagged[convId] === messageId) return; s.flagged[convId] = messageId; save(); },
    clear(convId) { if (!(convId in s.flagged)) return; delete s.flagged[convId]; save(); },
    isFlagged: (convId) => convId in s.flagged,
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
    reset() { s.flagged = {}; s.seen = []; s.needsSeen = []; s.needsSince = null; s.baseline = now(); save(); },
  };
}

/** Search hits that are channel messages, with what it takes to fetch each. */
function channelHits(hits) {
  return (hits || []).map((h) => h && h.resource).filter((r) => r && r.channelIdentity && r.channelIdentity.teamId && r.channelIdentity.channelId)
    .map((r) => ({ teamId: r.channelIdentity.teamId, channelId: r.channelIdentity.channelId, messageId: r.id, replyToId: r.replyToId || null, created: r.createdDateTime }));
}

/**
 * One pass of the channel mention check (design 101, "Polling and mentions"; note 121): search recent messages for
 * Sean's name, then fetch each channel hit that is new to the flags (not seen, and not older than the baseline) or, with
 * `since` and `onMention` given, new to Needs you (not seen by it, and not older than `since`). One fetch serves both.
 * When the message's mentions really include him, its channel is flagged and `onMention` is told, each only for what
 * the hit was new to. A hit that fails to fetch stays unseen, so the next pass tries it again; one that is gone (404)
 * does not. A `since` other than the last one looks at the hits within it once more, for Needs you.
 */
async function scanChannelMentions({ api, g, me, state, since = null, onMention = null }) {
  const hits = channelHits(await api.searchMessages(g, `"${me.displayName}"`, SEARCH_SIZE));
  const needsToo = since !== null && !!onMention;
  if (needsToo) state.needsSeenFor(since);
  for (const h of hits) {
    const created = Date.parse(h.created);
    const forFlags = !state.seen(h.messageId) && created >= state.baseline();
    const forNeeds = needsToo && !state.seenNeeds(h.messageId) && created >= since;
    if (!forFlags && !forNeeds) continue;
    const looked = () => { if (forFlags) state.markSeen(h.messageId); if (forNeeds) state.markSeenNeeds(h.messageId); };
    let message;
    try { message = await api.channelMessage(g, h.teamId, h.channelId, h.messageId, h.replyToId); } catch (e) { if (e && e.status === 404) looked(); continue; }
    looked();
    if (!message || !mentionsUser(message, me.id)) continue;
    if (forFlags) state.flag(`channel:${h.teamId}/${h.channelId}`, h.messageId);
    if (forNeeds) onMention({ teamId: h.teamId, channelId: h.channelId, message, replyToId: h.replyToId });
  }
}

module.exports = { createMentionState, channelHits, scanChannelMentions, SEEN_CAP, SEARCH_SIZE, KEY };
