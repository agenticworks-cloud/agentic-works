'use strict';
// Open chat (design note 111): what a ticket or page sends to Perch's perch.openItemChat, and the line to show when the
// chat did not open in this window. Perch finds the chat and shows it, or makes it with TL;DR in its box and this
// sentence naming the item kept for its first message; this file only words the item.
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

/** The spec for a Jira ticket's chat. `hide` (default none) is passed the summary: the chat's first sentence is kept in clear. */
function ticketSpec(issue, { hide = (t) => t } = {}) {
  const key = String(issue.key);
  const named = join(' ', key, hide(text(issue.summary)));
  return {
    key: 'jira:' + key, name: key, tooltip: named,
    about: `This chat is about ${named}.`,
  };
}

/** The spec for a Confluence page's chat; `space` is the page's space, `{ name }`. `hide` is passed the title and the space's name. */
function pageSpec(page, space, { hide = (t) => t } = {}) {
  const id = String(page.id);
  const title = hide(text(page.title));
  return {
    key: 'confluence:' + id, name: shortName(title) || id, tooltip: join(' · ', title, hide(text(space && space.name))),
    about: `This chat is about the Confluence page ${title ? title + ' ' : ''}(page id ${id}).`,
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

/**
 * The spec for the ticket or page a copy of jay's holds (mirror.js's and pageMirror.js's heads), as its Ask would send
 * it; null for any other text. For a tab whose first turn read the copy (note 111, *A tab that read an item*).
 */
function specOfFile(content) {
  const lines = String(content || '').split('\n', 12);
  const t = /^# Jira .+? ([A-Z][A-Z0-9_]+-\d+): (.*)$/.exec(lines[0] || '');
  if (t) return ticketSpec({ key: t[1], summary: t[2] });
  const p = /^# Confluence page (\d+): (.*)$/.exec(lines[0] || '');
  if (!p) return null;
  const space = lines.map((l) => /^Space: \S+ \((.*?)\) · /.exec(l)).find(Boolean);
  return pageSpec({ id: p[1], title: p[2] }, { name: space ? space[1] : '' });
}

module.exports = { shortName, ticketSpec, pageSpec, canOpen, open, specOfFile, COMMAND };
