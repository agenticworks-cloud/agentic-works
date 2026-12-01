'use strict';
// Open chat (design note 111): what a ticket or page sends to Perch's perch.openItemChat, and the line to show when the
// chat did not open in this window. Perch makes or finds the chat and sends the prompt; this file only words the item.
const COMMAND = 'perch.openItemChat';

/** A tab name of at most `max` characters: cut at a word and ended with an ellipsis; a short text is unchanged. */
function shortName(text, max = 24) {
  const s = String(text == null ? '' : text).trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  // mid-word: back to the last space, unless the text is one long word
  if (s[max - 1] !== ' ' && cut.includes(' ')) cut = cut.slice(0, cut.lastIndexOf(' '));
  return cut.trimEnd() + '…';
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');
// a part that is empty leaves out its separator too, so no stray spaces
const join = (sep, ...parts) => parts.filter(Boolean).join(sep);

/** The spec for a Jira ticket's chat. */
function ticketSpec(issue) {
  const key = String(issue.key);
  const about = join(' ', key, text(issue.summary));
  return {
    key: 'jira:' + key, name: key, tooltip: about,
    prompt: `This chat is about ${about}. Read only its newest comment and status change and tell me in one line where it stands now. If nothing is new since you last looked, say so in one line.`,
  };
}

/** The spec for a Confluence page's chat; `space` is the page's space, `{ name }`. */
function pageSpec(page, space) {
  const id = String(page.id);
  const title = text(page.title);
  return {
    key: 'confluence:' + id, name: shortName(title) || id, tooltip: join(' · ', title, text(space && space.name)),
    prompt: `This chat is about the Confluence page ${title ? title + ' ' : ''}(page id ${id}). Read only its latest change or comment and tell me in one line what it is. If nothing is new since you last looked, say so in one line.`,
  };
}

/** Whether Perch can open an item's chat: its command is there. */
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

module.exports = { shortName, ticketSpec, pageSpec, canOpen, open, COMMAND };
