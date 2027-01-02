'use strict';
// Needs you and Review requests, above Workspaces in the sidebar (note 512): what the PRs part says waits on him, kept as
// it last said it, with the count on the cat. The PRs part asks GitHub; with it off, or with no account, there is neither.
const { LOOKING_MS, LOOKING, chatWords } = require('./chatWords.js');
const IN_TOOLTIP = 5;

/** The cat's badge: how many PRs need him, and the first few by name; none, no badge. */
function badgeOf(rows) {
  if (!rows.length) return undefined;
  const names = rows.slice(0, IN_TOOLTIP).map((r) => `${r.repo}#${r.number} ${r.title}`).join('; ');
  const more = rows.length > IN_TOOLTIP ? `; and ${rows.length - IN_TOOLTIP} more` : '';
  return { value: rows.length, tooltip: `${rows.length === 1 ? '1 PR needs you' : `${rows.length} PRs need you`}: ${names}${more}` };
}

/**
 * @param o.isOn     () → whether the PRs part is switched on
 * @param o.badge    the view that carries the cat's count (a hidden tree view, so that it shows before the sidebar opens)
 * @param o.post     (message) to the sidebar's page
 * @param o.copyOf   (repo) → the folder of its copy on this computer, where a PR's new chat starts; undefined: none
 */
function createWaiting({ vscode, isOn, badge, post, copyOf, lookingMs = LOOKING_MS }) {
  let view = null, asked = 0;
  const run = (id, ...args) => vscode.commands.executeCommand(id, ...args);

  const tell = () => post({ type: 'waiting', view });

  /** Asks the PRs part again and draws its answer; an older answer coming late is dropped. */
  async function ask() {
    const mine = ++asked;
    let v = null;
    if (isOn()) { try { v = await run('kestrel.waiting'); } catch (_) { v = null; } }   // it isn't running
    if (mine !== asked) return;
    view = v && v.signedIn && Array.isArray(v.needsYou) && v.requests ? v : null;
    badge.badge = badgeOf(view ? view.needsYou : []);
    tell();
  }

  const rowOf = (url) => (!view ? null : [...view.needsYou, ...view.requests.you, ...view.requests.teams, ...view.requests.bots].find((r) => r.url === url) || null);

  /** A row clicked: the PR's page in its repo's tab, else the PR on GitHub. Only a PR in the lists opens. */
  async function open(url) {
    const r = rowOf(url);
    if (!r) return;
    let shown = null;
    try { shown = await run('gannet.openRepoPanel', { repo: r.repo, number: r.number, account: r.account }); } catch (_) { shown = null; }
    if (shown !== 'shown') await vscode.env.openExternal(vscode.Uri.parse(r.url));
  }

  /**
   * The button on a row that opens its PR's Claude chat as the one in the repo's tab does (note 224, "From a row of a
   * side bar"). `say` is given what goes under the row: that the chat is looked for, once that takes a while, and then
   * what came of it, '' for nothing. The PRs part may never have read a PR it only lists, so the row's title goes along,
   * and whether the PR is his: no chat here made another's.
   */
  async function openChat(url, say) {
    const r = rowOf(url);
    if (!r) return;
    const looking = setTimeout(() => say(LOOKING), lookingMs);
    let got = null;
    try { got = await run('kestrel.openPullChat', { repo: r.repo, number: r.number, title: r.title, mine: r.author == null, dir: copyOf(r.repo) }); } catch (_) { /* it isn't running */ }
    clearTimeout(looking);
    say(chatWords(got || { result: 'none' }));
  }

  /** The rows GitHub has and the lists don't. */
  const openMore = () => vscode.env.openExternal(vscode.Uri.parse('https://github.com/pulls/review-requested'));

  /** Clear, for the PR as its row showed it (`mark`): the PRs part keeps it, and says so when the row is gone. */
  async function clear(url, mark) {
    if (typeof url !== 'string' || typeof mark !== 'string') return;
    try { await run('kestrel.clearWaiting', { url, mark }); } catch (_) { /* it isn't running */ }
    await ask();
  }

  return { ask, tell, open, openChat, openMore, clear };
}

module.exports = { createWaiting, badgeOf };
