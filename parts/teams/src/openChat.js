'use strict';
// Open chat (design note 111): what a Teams chat or channel tab sends to Perch's perch.openItemChat, and the line to
// show when the chat did not open in this window. Perch makes or finds the chat and sends the prompt; this file only
// words the conversation.
const { chatName, chatTabName, shortName } = require('./model');
const COMMAND = 'perch.openItemChat';
const ASK = 'Read only its newest few messages and tell me in one line the latest thing in it: who said what, or asked for what. If nothing is new since you last looked, say so in one line.';

/**
 * The spec for a conversation's chat.
 * @param ref   the tab's { kind, id, teamId? }
 * @param conv  what Conversations.conv gives: { kind, id, name, members } or { kind, id, teamId, team, name }
 * @param chat  a chat's Graph record, if the chat list has it yet
 */
function conversationSpec(ref, conv, chat, meId) {
  const isChannel = ref.kind === 'channel';
  // the full name is the chat's own; before the list has the chat, the tab's name stands in
  const full = isChannel ? conv.name : (chat ? chatName(chat, meId) : conv.name) || '';
  const members = (conv.members || []).join(', ');
  return {
    key: isChannel ? `teams:channel:${ref.teamId}/${ref.id}` : `teams:chat:${ref.id}`,
    name: isChannel ? shortName(conv.name) : chat ? chatTabName(chat, meId) : shortName(conv.name),
    tooltip: isChannel ? [conv.team, conv.name].filter(Boolean).join(' › ') : [full, members].filter(Boolean).join(': '),
    prompt: isChannel
      ? `This chat is about the Teams channel ${[conv.team, conv.name].filter(Boolean).join(' › ')} (team id ${ref.teamId}, channel id ${ref.id}). ${ASK}`
      : `This chat is about the Teams chat ${full} (chat id ${ref.id}). ${ASK}`,
  };
}

/** Whether Perch can open a chat: its command is there. */
async function canOpen(vscode) {
  try { return (await vscode.commands.getCommands(true)).includes(COMMAND); } catch (_) { return false; }
}

/** Opens the chat; returns the line to show under the footer when it did not open here, else null. */
async function open(vscode, spec) {
  let r;
  try { r = await vscode.commands.executeCommand(COMMAND, spec); } catch (_) { r = null; }
  if (!r || typeof r !== 'object') r = { result: 'none' };
  const where = typeof r.window === 'string' && r.window ? `the ${r.window} window` : 'another window';
  if (r.result === 'elsewhere') return `Its chat is open in ${where}.`;
  if (r.result === 'pending') return `Its chat is being opened in ${where}.`;
  if (r.result === 'none') return "Couldn't open its chat; see the Agents output.";
  return null;
}

module.exports = { shortName, conversationSpec, canOpen, open, COMMAND };
