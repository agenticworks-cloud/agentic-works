'use strict';
// Where a tab that is not a chat opens: where a file would open, never among the chats (note 520). One file, copied
// byte for byte into the Repos part (a repo's tab, a workspace's Permissions tab) and the Agents part (the central
// Permissions tab), so the three open alike (test/column.test.js).

/**
 * Where a repo's tab opens: the active group's column when it is not for chats; else the lowest column that is not;
 * else 'beside'. A group is for chats when it has a tab and every tab is a chat (VS Code reports a Perch tab's view
 * type as mainThreadWebview-perch.session, and that of a tab on another window's chat as …-perch.shared).
 * @param groups [{ viewColumn, isActive, viewTypes: string[] }]
 */
function pickColumn(groups) {
  const list = (Array.isArray(groups) ? groups : []).filter((g) => g && Number.isInteger(g.viewColumn) && g.viewColumn > 0);
  const forChats = (g) => Array.isArray(g.viewTypes) && g.viewTypes.length > 0
    && g.viewTypes.every((t) => typeof t === 'string' && /perch\.(session|shared)$/.test(t));
  const active = list.find((g) => g.isActive);
  if (active && !forChats(active)) return active.viewColumn;
  const free = list.filter((g) => !forChats(g)).sort((a, b) => a.viewColumn - b.viewColumn);
  return free.length ? free[0].viewColumn : 'beside';
}

module.exports = { pickColumn };
