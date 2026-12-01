'use strict';
// Hand-off to the agent (design 101, "Handing a prompt to the agent"): put the prompt into the perch agent tab's
// input via the optional perch.insertText command, else on the clipboard. It never sends the prompt.
// After a merge, perch.notePrMerged (if present) records the merge in the session that created the PR
// (design 101, "Telling the session a PR merged"). perch.findPrSession and perch.openPrSession find and open the
// chat that made a PR (design 101, "Where a PR was made").
function createHandoff(vscode) {
  let commands = null;
  const has = async (id) => {
    if (commands === null) {
      try { commands = new Set(await vscode.commands.getCommands(true)); } catch { commands = new Set(); }
    }
    return commands.has(id);
  };
  vscode.extensions.onDidChange(() => { commands = null; });

  async function send(prompt) {
    if (await has('perch.insertText')) {
      try {
        if ((await vscode.commands.executeCommand('perch.insertText', prompt)) === true) return 'perch';
      } catch { /* fall back to the clipboard */ }
    }
    await vscode.env.clipboard.writeText(prompt);
    vscode.window.setStatusBarMessage('Prompt copied. Paste it into your agent.', 4000);
    return 'clipboard';
  }

  /** perch's answer ({ result, sessionId }), null when perch can't take it, never a throw. */
  async function noteMerged(url) {
    if (!(await has('perch.notePrMerged'))) return null;
    try {
      return (await vscode.commands.executeCommand('perch.notePrMerged', url)) || null;
    } catch (e) {
      return { result: 'failed', error: (e && e.message) || String(e) };
    }
  }

  /** perch's local answer to "which chat made this PR?" ({ session, cwd, transcript, host, created }), or null. */
  async function findSession(url) {
    if (!(await has('perch.findPrSession'))) return null;
    try { return (await vscode.commands.executeCommand('perch.findPrSession', url)) || null; } catch { return null; }
  }

  /** Open the chat that made the PR: 'tab' (switched to it), 'resumed' (a new tab), or 'none' (no chat here). */
  async function openSession(spec) {
    if (!(await has('perch.openPrSession'))) return 'none';
    try { return (await vscode.commands.executeCommand('perch.openPrSession', spec)) || 'none'; } catch { return 'none'; }
  }

  /** Whether perch can open a PR's chat (and fill its box), so a reason link can go there. */
  const canOpenSessions = () => has('perch.openPrSession');

  /**
   * Open the item's one chat in the Agents part and send it the prompt (note 111). Its answer ({ result, window? }),
   * `{ result: 'none' }` when the command is missing or fails, never a throw.
   */
  async function openItemChat(spec) {
    if (!(await has('perch.openItemChat'))) return { result: 'none' };
    try {
      const r = await vscode.commands.executeCommand('perch.openItemChat', spec);
      return r && typeof r.result === 'string' ? r : { result: 'none' };
    } catch { return { result: 'none' }; }
  }

  /** Whether the Agents part can open an item's chat, so a PR's page shows its Open chat link. */
  const canOpenItemChats = () => has('perch.openItemChat');

  return { has, send, noteMerged, findSession, openSession, canOpenSessions, openItemChat, canOpenItemChats };
}

/**
 * What the Agents part is asked for a PR's chat (note 111, "The prompt"). The Agents part does the search for the chat
 * that made the PR, from `origin` (the PR's own record) first.
 */
function prChatSpec({ repo, number, title, url, origin, dir }) {
  const ref = `${repo}#${number}`;
  const pr = { url };
  if (origin) for (const k of ['session', 'cwd', 'transcript']) if (origin[k]) pr[k] = origin[k];
  const named = title ? `${ref} ${title}` : ref;
  const spec = {
    // GitHub and the Repos tab may spell the repo differently, and the Agents part compares keys exactly
    key: `pr:${repo.toLowerCase()}#${number}`,
    name: `PR-${number}`,
    tooltip: named,
    prompt: `This chat is about ${named}. Read only its newest review, comment or check and tell me in one line where it stands now. If nothing is new since you last looked, say so in one line.`,
    pr,
  };
  if (dir) spec.dir = dir;
  return spec;
}

module.exports = { createHandoff, prChatSpec };
