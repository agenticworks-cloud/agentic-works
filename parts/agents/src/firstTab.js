'use strict';
// Which tab an installer's first start opens (agents.firstStart.openClaudeTab): on the profile of the agent that can
// answer at once (design 230). No VS Code dependency. (Sean, 2026-11-24)

/**
 * The profile each vendor's new tab starts on, `{ id, ready }`, or null for none. Claude's, when it is ready: a Claude
 * tab on it. Else Codex's, when that is: a Codex tab on it. Else a Claude tab with no profile (null), whose list opens
 * on Add.
 * @param {{ claude?: { id: string, ready: boolean }|null, codex?: { id: string, ready: boolean }|null }} o
 * @returns {{ kind: 'claude'|'codex', profile: string|null }}
 */
function chooseFirstTab({ claude, codex } = {}) {
  if (claude && claude.ready) return { kind: 'claude', profile: claude.id };
  if (codex && codex.ready) return { kind: 'codex', profile: codex.id };
  return { kind: 'claude', profile: null };
}

module.exports = { chooseFirstTab };
