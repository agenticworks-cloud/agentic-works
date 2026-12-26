'use strict';
// The Teams endpoints chirp uses (design 310, "Polling and mentions" and "Sending"). Each takes the graph from graph.js.
const e = encodeURIComponent;
/** A message to send: its html, and each list of `more` (mentions, attachments, hostedContents) that has something in it. */
const html = (content, more = {}) => Object.assign({ body: { contentType: 'html', content } }, Object.fromEntries(Object.entries(more).filter(([, list]) => list && list.length)));
const chan = (teamId, channelId) => `/teams/${e(teamId)}/channels/${e(channelId)}`;

/** Who is signed in: the id, the display name, the first name (null when Graph has none) and the address (the principal name when there is no mail). */
async function me(g) {
  const m = await g.get('/me');
  return { id: m.id, displayName: m.displayName, givenName: m.givenName || null, mail: m.mail || m.userPrincipalName || null };
}

/** The chats, newest first, `pages` pages of 50 through Graph's next links; `more`: Graph has more after them. */
async function listChats(g, pages = 1) {
  const chats = [], seen = new Set();
  let next = '/me/chats?$expand=lastMessagePreview,members&$orderby=lastMessagePreview/createdDateTime desc&$top=50';
  for (let i = 0; i < pages && next; i++) {
    const r = await g.get(next);
    // a chat that moved up between two pages' reads is listed on both: it counts once
    for (const c of (r && r.value) || []) if (!seen.has(c.id)) { seen.add(c.id); chats.push(c); }
    next = (r && r['@odata.nextLink']) || null;
  }
  return { chats, more: !!next };
}

/** Newest first. `next` is the nextLink of the previous page, for older messages. */
async function chatMessages(g, chatId, { top = 50, next } = {}) {
  const r = await g.get(next || `/chats/${e(chatId)}/messages?$top=${top}`);
  return { messages: (r && r.value) || [], next: (r && r['@odata.nextLink']) || null };
}

const markChatRead = (g, chatId, meId, tenantId) => g.post(`/chats/${e(chatId)}/markChatReadForUser`, { user: { id: meId, tenantId } });
/** In each of the four that send, `hostedContents` are the images in the message (sentImages.js), when it has any. */
const sendChatMessage = (g, chatId, content, mentions, hostedContents) => g.post(`/chats/${e(chatId)}/messages`, html(content, { mentions, hostedContents }));

async function joinedTeams(g) { const r = await g.get('/me/joinedTeams'); return (r && r.value) || []; }
async function channels(g, teamId) { const r = await g.get(`/teams/${e(teamId)}/channels`); return (r && r.value) || []; }

/** Posts newest first, each with its replies. */
async function channelMessages(g, teamId, channelId, { top = 20, next } = {}) {
  const r = await g.get(next || `${chan(teamId, channelId)}/messages?$top=${top}&$expand=replies`);
  return { posts: (r && r.value) || [], next: (r && r['@odata.nextLink']) || null };
}

const postChannelMessage = (g, teamId, channelId, content, hostedContents) => g.post(`${chan(teamId, channelId)}/messages`, html(content, { hostedContents }));
/** A reply with attachments (a message reference, for a quote) goes in the body only when given. */
const replyToPost = (g, teamId, channelId, postId, content, attachments, hostedContents) => g.post(`${chan(teamId, channelId)}/messages/${e(postId)}/replies`, html(content, { attachments, hostedContents }));

/** One chat message, by id. */
const chatMessage = (g, chatId, id) => g.get(`/chats/${e(chatId)}/messages/${e(id)}`);

/** A chat reply that quotes `quotedId`. Mentions go in only when given. */
const replyWithQuote = (g, chatId, quotedId, content, mentions, hostedContents) => g.post(`/chats/${e(chatId)}/messages/replyWithQuote`, { messageIds: [quotedId], replyMessage: html(content, { mentions, hostedContents }) });

/** Soft-deletes a message, or restores it with `undo`. A chat message is deleted through its user; a channel post or reply through its team channel. */
function softDelete(g, ref, { undo = false } = {}) {
  const verb = undo ? 'undoSoftDelete' : 'softDelete';
  const base = ref.kind === 'chat' ? `/users/${e(ref.userId)}/chats/${e(ref.chatId)}/messages/${e(ref.id)}`
    : `${chan(ref.teamId, ref.channelId)}/messages/${e(ref.postId || ref.id)}` + (ref.postId ? `/replies/${e(ref.id)}` : '');
  return g.action(`${base}/${verb}`);
}

/** Set or remove a reaction on a chat message, channel post, or channel reply. */
function react(g, target, reactionType, on) {
  const base = target.kind === 'chat' ? `/chats/${e(target.chatId)}/messages/${e(target.id)}`
    : `${chan(target.teamId, target.channelId)}/messages/${e(target.postId || target.id)}` + (target.postId ? `/replies/${e(target.id)}` : '');
  return g.post(`${base}/${on ? 'setReaction' : 'unsetReaction'}`, { reactionType });
}

/** One post, or, with replyToId, one reply. Graph refuses $expand=replies here: a post's replies come from postReplies. */
function channelMessage(g, teamId, channelId, messageId, replyToId) {
  return replyToId
    ? g.get(`${chan(teamId, channelId)}/messages/${e(replyToId)}/replies/${e(messageId)}`)
    : g.get(`${chan(teamId, channelId)}/messages/${e(messageId)}`);
}

/** A post's replies, newest first. */
async function postReplies(g, teamId, channelId, postId, { top = 20 } = {}) {
  const r = await g.get(`${chan(teamId, channelId)}/messages/${e(postId)}/replies?$top=${top}`);
  return (r && r.value) || [];
}

async function searchMessages(g, queryString, size = 25) {
  const r = await g.post('/search/query', { requests: [{ entityTypes: ['chatMessage'], query: { queryString }, from: 0, size }] });
  const containers = ((r && r.value && r.value[0]) || {}).hitsContainers || [];
  return containers.flatMap((c) => c.hits || []);
}

/** People in the directory whose name or mail starts with `text` (User.ReadBasic.All). */
async function findPeople(g, text, top = 8) {
  const q = String(text).replace(/'/g, "''");
  const filter = `startswith(displayName,'${q}') or startswith(givenName,'${q}') or startswith(surname,'${q}') or startswith(mail,'${q}')`;
  const r = await g.get(`/users?$filter=${e(filter)}&$select=id,displayName,mail&$top=${top}`);
  return (r && r.value) || [];
}

/** Opens a 1:1 with someone (Chat.Create). Graph hands back the existing 1:1 if there is one. */
function startChat(g, meId, userId) {
  const member = (id) => ({ '@odata.type': '#microsoft.graph.aadUserConversationMember', roles: ['owner'], 'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${id}')` });
  return g.post('/chats', { chatType: 'oneOnOne', members: [member(meId), member(userId)] });
}

module.exports = { findPeople, startChat, me, listChats, chatMessages, markChatRead, sendChatMessage, joinedTeams, channels, channelMessages, postChannelMessage, replyToPost, channelMessage, postReplies, searchMessages, react, softDelete, chatMessage, replyWithQuote };
