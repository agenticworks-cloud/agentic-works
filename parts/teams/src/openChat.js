'use strict';
// Open chat (design note 111): what a Teams chat or channel tab sends to Perch's perch.openItemChat, and the line to
// show when the chat did not open in this window. Perch finds the chat and shows it, or makes it with TL;DR in its box
// and this sentence naming the conversation kept for its first message; this file only words the conversation. A
// message's Ask sends the same, with a line naming the message for the chat's box (messageLine).
const { chatName, chatTabName, shortName } = require('./model');
const { stamp, sender, oneLine } = require('./mirror');
const COMMAND = 'perch.openItemChat';

/**
 * The spec for a conversation's chat.
 * @param ref   the tab's { kind, id, teamId? }
 * @param conv  what Conversations.conv gives: { kind, id, name, members } or { kind, id, teamId, team, name }
 * @param chat  a chat's Graph record, if the chat list has it yet
 * @param o.hide  (text) → the text with its secrets hidden (note 123): the names in the spec go through it
 * @param o.tldr  the conversation's TL;DR made ahead (note 129), which Ask draws at the end of the chat; none, no key
 */
function conversationSpec(ref, conv, chat, meId, { hide = (t) => t, tldr = null } = {}) {
  const isChannel = ref.kind === 'channel';
  // the full name is the chat's own; before the list has the chat, the tab's name stands in
  const full = hide(isChannel ? conv.name : (chat ? chatName(chat, meId) : conv.name) || '');
  const members = (conv.members || []).join(', ');
  const channelPath = hide([conv.team, conv.name].filter(Boolean).join(' › '));
  return Object.assign({
    key: isChannel ? `teams:channel:${ref.teamId}/${ref.id}` : `teams:chat:${ref.id}`,
    name: hide(isChannel ? shortName(conv.name) : chat ? chatTabName(chat, meId) : shortName(conv.name)),
    tooltip: isChannel ? channelPath : [full, members].filter(Boolean).join(': '),
    about: isChannel
      ? `This chat is about the Teams channel ${channelPath} (team id ${ref.teamId}, channel id ${ref.id}).`
      : `This chat is about the Teams chat ${full} (chat id ${ref.id}).`,
  }, tldr ? { tldr } : null);
}

/**
 * A message's Ask: the line naming the message, for the chat's box, ending in a space for the question; the chat's first
 * message names the conversation (conversationSpec's about). Its sender as the mirror writes them ("my" for mine, "the"
 * for none known), its time as the mirror does (today's without its date), and its id, as the mirror has it.
 * @param kind     the tab's 'chat' or 'channel'
 * @param message  the Graph message: a chat message, a post, or a reply
 * @param o        { meId, post: the post a reply is under, now: a Date for "today" }
 */
function messageLine(kind, message, { meId, post, now = new Date() } = {}) {
  const whose = (m) => {
    if (m.from && m.from.user && m.from.user.id === meId) return 'my';
    const name = oneLine(sender(m));
    return name === 'Unknown' ? 'the' : `${name}'s`;
  };
  const at = (iso) => {
    if (!Number.isFinite(Date.parse(iso))) return '';
    const s = stamp(iso);
    return ' at ' + (s.slice(0, 10) === stamp(now.toISOString()).slice(0, 10) ? s.slice(11) : s);
  };
  const what = kind !== 'channel' ? 'message' : post ? 'reply' : 'post';
  const under = post ? ` to ${whose(post)} post (id ${post.id})` : '';
  return `About ${whose(message)} ${what}${at(message.createdDateTime)} (id ${message.id})${under}: `;
}

/** Whether Perch can open a chat: its command is there. */
async function canOpen(vscode) {
  try { return (await vscode.commands.getCommands(true)).includes(COMMAND); } catch (_) { return false; }
}

/** perch.openItemChat's answer, a failure as 'none'. */
async function run(vscode, spec) {
  let r;
  try { r = await vscode.commands.executeCommand(COMMAND, spec); } catch (_) { r = null; }
  return r && typeof r === 'object' ? r : { result: 'none' };
}

/** The line to show when the chat did not open in this window, else null. */
function noteOf(r) {
  const where = typeof r.window === 'string' && r.window ? `the ${r.window} window` : 'another window';
  if (r.result === 'elsewhere') return `Its chat is open in ${where}.`;
  if (r.result === 'pending') return `Its chat is being opened in ${where}.`;
  if (r.result === 'none') return "Couldn't open its chat; see the Agents output.";
  return null;
}

/** Opens the chat; returns the line to show under the footer when it did not open here, else null. */
async function open(vscode, spec) { return noteOf(await run(vscode, spec)); }

/**
 * A message's Ask: opens the chat with `spec.fill` for its box. { filled: true } when the line went in; else { filled:
 * false, note }, `note` as open's (null when the chat opened here but took no line: an Agents part from before `fill`).
 */
async function ask(vscode, spec) {
  const r = await run(vscode, spec);
  return r.filled === true ? { filled: true, note: null } : { filled: false, note: noteOf(r) };
}

/**
 * The spec for the conversation a copy of chirp's holds (mirror.js's head: its name and ids), as its Ask would send it;
 * null for any other text. For a tab whose first turn read the copy (note 111, *A tab that read an item*).
 * @param text  the file's text, or its start
 * @param o     { getChat(id), meId }
 */
function specOfFile(text, { getChat, meId } = {}) {
  const head = String(text || '').split('\n', 8);
  const field = (name) => { const l = head.find((x) => x.startsWith(`# ${name}: `)); return l ? l.slice(name.length + 4).trim() : ''; };
  if (head[0] && head[0].startsWith('# Teams chat: ')) {
    const id = field('chat id');
    if (!id) return null;
    const members = field('members');
    const conv = { kind: 'chat', id, name: field('Teams chat'), members: members ? members.split(', ') : [] };
    return conversationSpec({ kind: 'chat', id }, conv, getChat ? getChat(id) : undefined, meId);
  }
  if (head[0] && head[0].startsWith('# Teams channel: ')) {
    const teamId = field('team id'), id = field('channel id');
    if (!teamId || !id) return null;
    const [team, ...rest] = field('Teams channel').split(' › ');
    const conv = { kind: 'channel', id, teamId, team, name: rest.join(' › ') };
    return conversationSpec({ kind: 'channel', teamId, id }, conv, undefined, meId);
  }
  return null;
}

module.exports = { shortName, conversationSpec, messageLine, canOpen, open, ask, specOfFile, COMMAND };
