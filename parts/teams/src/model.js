'use strict';
// What a chat row shows: its name, preview, unread state and count, and whether it mentions Sean (design 310, "Row states";
// the rules are in "Builder's decisions from the plan").
const { htmlToText } = require('./html');
const { quoteOf } = require('./quotes');

const PREVIEW_CHARS = 80;
const TOOLTIP_CHARS = 1000;
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
// sorted by name: Teams lists a chat's members in no fixed order, and a chat's name (and file) must not change with it
const others = (chat, meId) => (chat.members || []).filter((m) => m.userId !== meId && m.displayName).sort((x, y) => x.displayName.localeCompare(y.displayName));
const fromId = (m) => m && m.from && m.from.user && m.from.user.id;

/** The topic; for a 1:1, the other person; otherwise the others' first names, three then +N, as Teams shows them. */
function chatName(chat, meId) {
  if (chat.topic) return chat.topic;
  const o = others(chat, meId);
  if (!o.length) return '(you)';
  if (chat.chatType === 'oneOnOne' || o.length === 1) return o[0].displayName;
  const names = o.slice(0, 3).map((m) => first(m.displayName));
  return o.length > 3 ? `${names.join(', ')}, +${o.length - 3}` : names.join(', ');
}

/** The other person of a chat of two, for the status on his photo (note 331): { id, mail, tenantId }, or null. */
function personOf(chat, meId) {
  const id = faceOf(chat, meId), m = id && others(chat, meId).find((x) => x.userId === id);
  return m ? { id, mail: m.email || null, tenantId: m.tenantId || null } : null;
}

/** A tab name of at most `max` characters: cut at a word and ended with an ellipsis; a short text is unchanged. */
function shortName(text, max = 24) {
  const s = String(text == null ? '' : text).trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  // mid-word: back to the last space, unless the text is one long word
  if (s[max - 1] !== ' ' && cut.includes(' ')) cut = cut.slice(0, cut.lastIndexOf(' '));
  return cut.trimEnd() + '…';
}

/** The short name of a chat for its Claude tab (design note 224): the topic shortened, or the first names, `Ana +2`. */
function chatTabName(chat, meId) {
  if (chat.topic) return shortName(chat.topic);
  const o = others(chat, meId);
  if (!o.length) return '(you)';
  return o.length === 1 || chat.chatType === 'oneOnOne' ? first(o[0].displayName) : `${first(o[0].displayName)} +${o.length - 1}`;
}

/** Teams' own read time for a chat, as its list gives it. */
const readTime = (chat) => (chat.viewpoint ? chat.viewpoint.lastMessageReadDateTime : undefined);

/** The last message is someone else's and newer than Sean's read time: Teams' own, or the one given. */
function isUnread(chat, meId, read = readTime(chat)) {
  const last = chat.lastMessagePreview;
  if (!last || !last.createdDateTime) return false;
  if (fromId(last) === meId) return false;
  return !read || Date.parse(last.createdDateTime) > Date.parse(read);
}

// what the list's look at a chat brings (extension.js, pollChats): from there on its line has "20+", whatever a longer look
// finds, so that one after the other they say the same
const MOST = 20;
/**
 * How many messages of others he hasn't read, among those loaded (in any order), as the chat's line shows it: 3; "20+"
 * from 20 on; "17+" where 3 of the 20 are his own, and they don't reach back to the read time. Null with none loaded.
 */
function unreadCount(messages, readTime, meId, more) {
  if (!messages.length) return null;
  const read = readTime ? Date.parse(readTime) : -Infinity;   // none: he has never read it
  const n = messages.filter((m) => Date.parse(m.createdDateTime) > read && fromId(m) !== meId).length;
  if (n >= MOST) return `${MOST}+`;
  const all = !more || messages.some((m) => Date.parse(m.createdDateTime) <= read);
  return all || !n ? n : `${n}+`;
}

const DELETED_TEXT = 'This message has been deleted.';

function previewLine(chat, meId, hide = (t) => t) {
  const last = chat.lastMessagePreview;
  if (!last) return '';
  const text = hide(last.isDeleted ? DELETED_TEXT : htmlToText(last.body && last.body.content)).replace(/\s+/g, ' ').slice(0, PREVIEW_CHARS);
  const u = last.from && last.from.user;
  if (!u) return text;
  return `${u.id === meId ? 'You' : first(u.displayName)}: ${text}`;
}

/** The whole last message, for the row's tooltip: the sender's full name, then the text with its line breaks. */
function tooltipText(chat, meId, hide = (t) => t) {
  const last = chat.lastMessagePreview;
  if (!last) return '';
  const text = hide(last.isDeleted ? DELETED_TEXT : htmlToText(last.body && last.body.content)).slice(0, TOOLTIP_CHARS);
  const u = last.from && last.from.user;
  if (!u) return text;
  return `${u.id === meId ? 'You' : u.displayName}: ${text}`;
}

/**
 * Whether a message calls on Sean: it @mentions him, or it is someone else's reply that quotes one of his messages,
 * which Teams keeps with no mention (note 620, "A reply that quotes him").
 */
function mentionsUser(message, meId) {
  const him = (m) => m && m.mentioned && m.mentioned.user && m.mentioned.user.id === meId;
  if ((message.mentions || []).some(him)) return true;
  const q = fromId(message) !== meId && quoteOf(message);
  return !!(q && q.fromId === meId);
}

const isMeeting = (chat) => chat.chatType === 'meeting';
const withId = (chat, meId) => others(chat, meId).filter((m) => m.userId);

/**
 * Whose photo a row shows (design 330): a 1:1's other member, or a group's only other member. A group of more has its
 * pair (facesOf), and a meeting chat its calendar.
 */
function faceOf(chat, meId) {
  if (isMeeting(chat)) return null;
  const o = others(chat, meId);
  return o.length === 1 && o[0].userId ? o[0].userId : null;
}

/** A group chat's two photos (note 330, *Group chats*): the first two others in its name's order; null for any other chat. */
function facesOf(chat, meId) {
  if (isMeeting(chat) || chat.chatType === 'oneOnOne' || others(chat, meId).length < 2) return null;
  const o = withId(chat, meId);
  if (o.length < 2) return null;
  return o.slice(0, 2).map((m) => ({ id: m.userId, name: m.displayName }));
}

/** `read`: the read time its line goes by, when not Teams' own (note 620, "One alert"). */
function chatRow(chat, meId, { mention = false, unreadCount: count = null, counted = null, hide, read } = {}) {
  const unread = isUnread(chat, meId, read);
  return { kind: 'chat', id: chat.id, name: chatName(chat, meId), preview: previewLine(chat, meId, hide), tooltip: tooltipText(chat, meId, hide), unread, unreadCount: unread ? count : null, counted, mention, time: (chat.lastMessagePreview && chat.lastMessagePreview.createdDateTime) || null, face: faceOf(chat, meId), faces: facesOf(chat, meId), meeting: isMeeting(chat) };
}

/** The chat's last message is a system event (a chat made, people added, a call): it may be one nobody wrote in (note 310). */
function lastIsEvent(chat) {
  const p = chat.lastMessagePreview;
  if (!p) return false;
  if (p.messageType) return p.messageType !== 'message';
  return !p.from && /^\s*<systemEventMessage\/>\s*$/.test(String((p.body && p.body.content) || ''));
}

/** Its newest messages hold none anybody wrote (a person or an app, deleted since or not) and no call: Teams doesn't list it. */
function unwritten(messages) {
  return !messages.some((m) => (m.messageType || 'message') === 'message'
    || /call/i.test(String((m.eventDetail && m.eventDetail['@odata.type']) || '')));
}

module.exports = { chatName, chatTabName, shortName, readTime, isUnread, unreadCount, previewLine, mentionsUser, chatRow, faceOf, personOf, facesOf, isMeeting, first, lastIsEvent, unwritten, PREVIEW_CHARS };
