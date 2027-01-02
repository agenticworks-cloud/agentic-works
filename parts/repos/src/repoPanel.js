'use strict';
// A repo's tab (note 520, "The buttons and the panel"): one per repo, where a file would open and never among the
// chats. It is on a branch (note 521, "The tab's branch"), settled as it opens (repoBranch.js) and kept per repo once
// picked (branchStore.js). It reads the open PRs into that branch and one PR's page from the PRs part, through that
// part's commands, cleans GitHub's text (clean.js) and draws them with media/repo.js. On a repo with a copy here, while
// the Agents part's switch is on, it also shows the chosen copy's switches (note 710, "In the repo's tab"), read and
// changed through switches.js with no account. Beside that copy's branch, while GitHub has newer commits, is the ↓ that
// pulls them (behind.js; note 510). The page says what was clicked; the host acts on the PR it last drew, picks only a
// branch it offered and changes only a copy of the repo's. After a reload VS Code hands back what the page
// saved: the host takes the repo's name and a PR's number, a commit's hash or a copy's path from it, each checked to be
// just that, and reads with the account it kept for the repo. Nothing else is used. A tab left in the window as the
// extensions restarted comes back in the same way, by what the host kept of it (leftTabs.js). A PR's or a commit's
// page, once drawn, is written to a file for the chat (pageFiles.js; note 521, "What the chat is told"), named while
// its tab is the one last in front, on screen and on that page; the Agents part is told whenever that changes.
const crypto = require('crypto');
const fs = require('fs');
const nodePath = require('path');
const { cleanHtml } = require('./clean');
const { branchOf } = require('./localRepos');
const { wordsOf, encodePath } = require('./github');
const { readCommits, readCommit, isSha } = require('./repoCommits');
const { CURRENT, pageName, commitText, pullText } = require('./pageFiles');
const { hideCopy, hideText, holderFor } = require('./secretHide');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { pickColumn } = require('./column');   // where a repo's tab opens, and the Agents part's Permissions tab
const repoBranch = require('./repoBranch');
const { NO_RULES, ASK_EVERY_MS, ASK_SOON_MS, askJira, sameRules, openThroughJira, openKey } = require('./jiraLinks');
const { follow } = require('./chatIcon');
const { LOOKING_MS, LOOKING, chatWords } = require('./chatWords');
const { isOf, tabsOf, closeTabs, followLeft } = require('./leftTabs');

// which links are the Jira part's (note 411), and what draws the icon on the button of a page's chat (note 224): these
// files' source is written into the page, which gets `self.jiraLinks` and `self.chatIcon`
const LINKS_SOURCE = fs.readFileSync(nodePath.join(__dirname, 'jiraLinks.js'), 'utf8');
const ICON_SOURCE = fs.readFileSync(nodePath.join(__dirname, 'chatIcon.js'), 'utf8');

const VIEW_TYPE = 'gannet.repo';
const KEY = 'gannet.repoTabs.v1';   // { [repo in lower case]: account }, for the tabs that come back after a reload
const PAGES = 'gannet.repoPages.v1';   // { [repo in lower case]: what its tab shows (savedOf) }, for one left in the window
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;   // as the PRs part checks them
const ACCOUNT = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const MAX_NUMBER = 2147483647;
const FRESH_MS = 60 * 1000;   // ← PRs reads the list again when the last reading is older than this, and so does a tab what it shows
const SETTLE_MS = 10 * 1000;   // ← how soon a tab reads again what is about to change (settleNext)
const SETTLE_TRIES = 3;        // ← how many times running; then it is read by the minute
const LIST = Object.freeze({ kind: 'list' });
const COMMITS = Object.freeze({ kind: 'commits' });
const PERMISSIONS = Object.freeze({ kind: 'permissions' });
const SEARCH = Object.freeze({ kind: 'search' });
const READING = Object.freeze({ kind: 'reading' });
const NOT_RUNNING = Object.freeze({ kind: 'notRunning', message: 'The PRs part is not running.' });
const NO_ACCOUNT = Object.freeze({ kind: 'other', message: "Open this repo's panel again from Repos or the PRs panel." });
const GONE = Object.freeze({ ok: false, notRunning: true, error: NOT_RUNNING });
// what an answer of the PRs part's holds for the tab to read it
const HAS_PULLS = (r) => Array.isArray(r.pulls);
const HAS_PAGE = (r) => !!r.page && typeof r.page === 'object';
const HAS_BASES = (r) => Array.isArray(r.bases);
// what the row of links names as shown, for each want that is a list or a copy's switches; a page has its own back link
// instead
const SHOWN = Object.freeze({ list: 'prs', commits: 'commits', permissions: 'permissions', search: 'search' });
const HERE = 'tab';   // where a ↓ was clicked, as behind.js keeps it: a tab's, and no row of the sidebar's has this id

const isRepo = (r) => typeof r === 'string' && REPO.test(r);
const isAccount = (a) => typeof a === 'string' && ACCOUNT.test(a);
const isNumber = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER;
const sameWant = (a, b) => a.kind === b.kind && a.number === b.number && a.sha === b.sha;
const nameOf = (repo) => repo.slice(repo.indexOf('/') + 1);   // widgets, of acme/widgets

/**
 * Whether what an answer shows is about to change: a PR whose merge state GitHub has not yet worked out (the PRs part's
 * `settling`), or that the PRs part is merging or updating (its `busy`: updating… until GitHub shows the branch's new
 * head). Of a PR's page, the line it shows: the PRs panel's, for a PR the panel tracks.
 */
function settlingIn(r, pull) {
  if (!r.ok) return false;
  if (pull) { const shown = r.page.tracked || r.page.line; return !!shown && (shown.settling === true || shown.busy === true); }
  return r.pulls.some((p) => p && typeof p === 'object' && p.state && p.state.settling === true);
}

/** A PR's page as the tab may draw it: every piece of GitHub's HTML cleaned (clean.js); the page escapes the rest. */
function cleanPage(page) {
  const objects = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : []);
  return {
    ...page,
    bodyHtml: cleanHtml(page.bodyHtml),
    timeline: objects(page.timeline).map((it) => ({
      ...it, bodyHtml: cleanHtml(it.bodyHtml), lines: objects(it.lines).map((l) => ({ ...l, bodyHtml: cleanHtml(l.bodyHtml) })),
    })),
  };
}

/** What went wrong, in the PRs part's words, as plain strings. */
function errorOf(e) {
  const out = { kind: typeof e.kind === 'string' ? e.kind : 'other', message: typeof e.message === 'string' ? e.message : '' };
  if (typeof e.url === 'string') out.url = e.url;
  return out;
}

/**
 * All a tab needs to come back on what it shows: the repo, and a PR's number, a commit's hash or another list's name,
 * with the copy whose switches or search it shows. Its page saves it for after a reload, and the host keeps it for a
 * tab left in the window.
 */
function savedOf({ header: { repo, copy }, want: { kind, number, sha } }) {
  if (kind === 'pull') return { repo, number };
  if (kind === 'commit') return { repo, sha };
  if (kind === 'list') return { repo };
  return { repo, view: kind, ...(copy && kind !== 'commits' ? { copy } : {}) };
}

/** What savedOf gave, each thing in it checked to be just that: { repo, want, copy }, or null for anything else. */
function savedIn(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const { repo, number, sha, view, copy } = s;
  const given = [number, sha, view].filter((x) => x !== undefined).length;
  const odd = Object.keys(s).some((k) => !['repo', 'number', 'sha', 'view', 'copy'].includes(k));
  // a copy's path only with Permissions or Search, which keep their copy across a reload (note 710, "After a reload");
  // PRs and Commits start on the first copy
  if (!isRepo(repo) || odd || given > 1 || (number !== undefined && !isNumber(number)) || (sha !== undefined && !isSha(sha))
    || (view !== undefined && view !== 'commits' && view !== 'permissions' && view !== 'search') || (copy !== undefined && ((view !== 'permissions' && view !== 'search') || typeof copy !== 'string'))) return null;
  const want = number !== undefined ? { kind: 'pull', number } : sha !== undefined ? { kind: 'commit', sha } : view === 'commits' ? COMMITS
    : view === 'permissions' ? PERMISSIONS : view === 'search' ? SEARCH : LIST;
  return { repo, want, copy };
}

/**
 * @param o.vscode          the vscode module
 * @param o.extensionUri    the Repos part's folder, for media/
 * @param o.workspaceState  where the account each tab reads with is kept, for after a reload, and what each shows
 * @param o.local           the checkouts (createLocalRepos), for the header's place and the copy chooser
 * @param o.clientFor       login → the Repos part's GitHub client (github.js): the repo's branches, read for the tab
 * @param o.branches        the branch kept for each repo (createBranchStore): { get(repo), set(repo, branch) }
 * @param o.pages           the pages' files for the chat (createPageFiles): { write, read, remove }; without it, none
 * @param o.lists           the PR lists last read, kept on disk (createPullLists): { get, last, set }; without it, none
 *                          is kept, and a tab with no list it may show says reading…
 * @param o.switches        a copy's switches, asked of the Agents part (createSwitches): { read, set, back,
 *                          openCentral }; without it, no Permissions
 * @param o.rowActions      what a copy's row in the sidebar does for it, which the tab does in its place: {
 *                          pinned(login, repo, path), whether the copy is in Recent, undefined for a repo with no row
 *                          under the account; pin(login, repo, path, on); checkOut(login, repo); adding(path), for a
 *                          copy the window hasn't, what Add to Window asks first ({ title, lines }, with no lines
 *                          nothing), else null; addToWindow(path) }; without it, neither the pin nor Check Out Another
 *                          Copy nor Add to Window
 * @param o.behind          how far each copy is behind GitHub, and the pull that gets the rest (createBehind; note 510,
 *                          "The arrow that pulls"), for the ↓ in the header; without it, none
 * @param o.services        the part's context's, for the icon of the button that opens a chat (chatIcon.js); without
 *                          them, the button has its words
 * @param o.now             the time, for the copies' time line
 * @param o.isFocused       whether the window has the focus
 * @param o.restoreWaitMs   how long a tab brought back after a reload waits for the PRs part, or the Agents part, to
 *                          start
 * @param o.pollMs          how often the tabs in view are looked at, to read again what has gone stale
 * @param o.settleMs        how soon what is about to change is read again (settleNext)
 * @param o.lookingMs       how long an Ask goes unanswered before its page says the chat is being looked for
 * @param o.reloading       whether the window is about to be loaded again (addedFolder.js): its tabs come back then
 */
function createRepoPanels({ vscode, extensionUri, workspaceState, local, clientFor, branches, pages = null, lists = null, switches = null, rowActions = null, behind = null, services, now = Date.now, isFocused = () => !!(vscode.window.state && vscode.window.state.focused), restoreWaitMs = 10000, pollMs = FRESH_MS, settleMs = SETTLE_MS, lookingMs = LOOKING_MS, reloading = false, holder = holderFor(undefined), copiesOpen = null, log = () => {} }) {
  const media = vscode.Uri.joinPath(extensionUri, 'media');
  const icon = { light: vscode.Uri.joinPath(media, 'cat-light.svg'), dark: vscode.Uri.joinPath(media, 'cat-dark.svg') };
  const step = Math.min(1000, Math.max(1, Math.floor(restoreWaitMs / 10)));   // a try a second through the 10 s wait
  const tabs = new Map();   // repo in lower case → its tab
  let stopped = false;
  // the Jira part's link rules (its site, whether it shows pages, its projects): asked at the start, 2, 5, 15 and 45 s after
  // it (ASK_SOON_MS: the Jira part, starting with the window, signs in and checks Confluence), every ASK_EVERY_MS and when a
  // tab comes into view; the tabs are told when they change, a tab when it is ready (note 411)
  let linkRules = NO_RULES;
  async function refreshLinkRules() {
    const next = await askJira(vscode);
    if (stopped || sameRules(next, linkRules)) return;
    linkRules = next;
    for (const tab of tabs.values()) tab.panel.webview.postMessage({ type: 'linkRules', rules: next });
  }
  const askRules = () => refreshLinkRules().catch((e) => log(e));
  const chatIcon = follow(services, (next) => { for (const tab of tabs.values()) tab.panel.webview.postMessage({ type: 'chatIcon', icon: next }); });
  // what the secret rules find is hidden in a page and in the commit Ask's first sentence (note 721); a window with no
  // list of the copies it shows (a test of its own) is the only one
  const hideShort = (t) => hideText(t, { exceptions: holder.hiding().exceptions });
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  const lastToClose = (file) => (copiesOpen ? trace(() => copiesOpen.closed(file)) === true : true);
  let front = null;   // the tab last in front (note 521, call 25), until it closes
  let told = null;    // the path the Agents part was last told of, or null for none
  let off = false;    // switched off: no copy is made again
  // the PRs part's switch: while it is off, where open PRs go is neither asked nor waited for (note 521, call 17)
  const prsOn = () => vscode.workspace.getConfiguration('agenticWorks').get('pullRequests.enabled', true) !== false;
  // the Agents part's switch, on unless set off: while it is off, no copy's switches are offered (note 710, "The tab")
  const agentsOn = () => vscode.workspace.getConfiguration('agenticWorks').get('agents.enabled', true) !== false;
  // what a tab shows when it shows neither a page nor the switches: PRs, or Commits with the PRs part off
  const prsOrCommits = () => (prsOn() ? LIST : COMMITS);

  // what is kept of the repos' tabs: under KEY the account of each, under PAGES what it shows
  const kept = (k) => { const v = workspaceState && workspaceState.get(k); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const save = (k, all) => { if (workspaceState) Promise.resolve(workspaceState.update(k, Object.keys(all).length ? all : undefined)).catch(() => {}); };
  const keep = (k, key, what) => save(k, { ...kept(k), [key]: what });
  const forget = (key) => { for (const k of [KEY, PAGES]) { const { [key]: its, ...others } = kept(k); if (its !== undefined) save(k, others); } };
  const keptAccount = (key) => { const a = kept(KEY)[key]; return isAccount(a) ? a : null; };

  // the repos with a tab here, open or kept for after a reload, in lower case
  const withTabs = () => [...new Set([...[KEY, PAGES].flatMap((k) => Object.keys(kept(k))), ...tabs.keys()])];
  /**
   * The tab's name: the repo's name alone (Sean, 2026-11-29: "show just the repo name"), or with its owner while
   * another repo of that name has a tab here, a fork and its own say, as VS Code names two files of the same name.
   */
  function titleOf(repo) {
    const key = repo.toLowerCase();
    return withTabs().some((k) => k !== key && nameOf(k) === nameOf(key)) ? repo : nameOf(repo);
  }
  const retitle = () => { for (const tab of tabs.values()) if (!tab.disposed) tab.panel.title = titleOf(tab.repo); };
  /** The repo, in lower case, a tab of ours is named for: by its owner and name, or by its name when one repo here has
   *  it, or one alone whose tab isn't named by its owner too: a tab with no page here keeps the name it had. */
  function keyOfTitle(label) {
    if (typeof label !== 'string') return null;
    const l = label.toLowerCase();
    if (l.includes('/')) return l;   // as tabs were named before
    const labels = tabsOf(vscode, VIEW_TYPE).map(({ tab }) => String(tab.label).toLowerCase());
    const found = withTabs().filter((k) => nameOf(k) === l && !labels.includes(k));
    return found.length === 1 ? found[0] : null;
  }

  function copiesOf(repo) {
    try { return local.checkoutsOf(repo).map((c) => c && c.path).filter((p) => typeof p === 'string' && p !== ''); } catch (_) { return []; }
  }
  /**
   * The copy the tab is for, by its path (note 710, "The copies change"): the one chosen while it is still one of the
   * repo's copies, so that whose switches show never changes under the user's hand; else the first, or null with none.
   */
  function chosenCopy(tab, copies = copiesOf(tab.repo)) {
    if (!copies.includes(tab.copyPath)) tab.copyPath = copies.length ? copies[0] : null;
    return tab.copyPath;
  }
  /** A copy named by its path (a pick, a row, a reload) chosen while one of the repo's: whether the choice moved. */
  function takeCopy(tab, path) {
    const copies = copiesOf(tab.repo);
    if (typeof path !== 'string' || !copies.includes(path) || path === chosenCopy(tab, copies)) return false;
    tab.copyPath = path;
    return true;
  }
  /**
   * Whether the tab offers Permissions (note 710, "The tab"): with switches to ask, the Agents part's switch on and a
   * copy here.
   */
  const offered = (tab) => !!switches && agentsOn() && copiesOf(tab.repo).length > 0;
  /** Whether a message may change the switches of `path`: one of the repo's copies, while Permissions is offered. */
  const switchable = (tab, path) => offered(tab) && copiesOf(tab.repo).includes(path);

  /**
   * Whether a copy of the tab's repo is in Recent for the tab's account. Undefined for one with no row to say it (not a
   * copy of the repo's, no account, a repo the account's list lacks, no tree yet): the tab then has neither the copy's
   * pin nor Check Out Another Copy, and a click for either does nothing.
   */
  function pinnedOf(tab, path) {
    if (!rowActions || !tab.account || !copiesOf(tab.repo).includes(path)) return undefined;
    return trace(() => rowActions.pinned(tab.account, tab.repo, path));
  }

  /**
   * What the header's ↓ says of a copy (note 510, "The arrow that pulls"), or null for none: while the copy is on the
   * branch that was counted, and why it could not be pulled only when the ↓ clicked was a tab's.
   */
  function behindOf(copy, branch) {
    const b = behind && behind.last(copy);
    return b && b.branch === branch ? { text: b.text, pulling: b.pulling, why: b.at === HERE ? b.why : null } : null;
  }
  /** The tab in view: its copy looked at for GitHub's newer commits, which behind.js asks for when it is time. */
  function look(tab) {
    const copy = behind && tab.panel.visible ? chosenCopy(tab) : null;
    if (copy) behind.look(copy, tab.account);
  }

  /** The header: the chosen copy's path and branch, as the tree's checkout line shows them, or only on GitHub; whether
   *  that copy is in Recent, when its row can say (pinnedOf); how far behind GitHub it is, when it is (behindOf); and
   *  what Add to Window asks first of it, when the window hasn't it (note 510). */
  function headerOf(tab) {
    const copies = copiesOf(tab.repo);
    const copy = chosenCopy(tab, copies);
    const branch = copy ? branchOf(copy) : '';
    const pinned = pinnedOf(tab, copy), b = behindOf(copy, branch);
    const add = rowActions && copy ? trace(() => rowActions.adding(copy)) : null;
    return { repo: tab.repo, place: copy ? [copy, branch].filter(Boolean).join(' · ') : 'only on GitHub', copies, copy,
      ...(pinned === undefined ? {} : { pinned }), ...(b ? { behind: b } : {}), ...(add ? { add } : {}) };
  }

  /** The page for the chat: the file of the tab last in front, while it is open, on screen and on a page with its file. */
  function activePageFile() {
    const tab = front;
    if (!tab || tab.disposed || !tab.panel.visible || !tab.pageFile) return null;
    return { path: tab.pageFile.path, label: tab.pageFile.label };
  }

  /**
   * The tab's page, brought to the front (note 250): its file copied to current-pr.md or current-commit.md with the time
   * line, when the window has the focus, the tab was just made active (`made`) or the user picked this page, and the
   * pick spent by a copy written. A read or a write that fails leaves the old copy, and the pick.
   */
  function copyFront(tab, made = false) {
    const file = tab && tab.pageFile;
    const picked = !!(tab && tab.picked && sameWant(tab.picked, tab.want));
    // VS Code makes a panel active only for the user's own move in this window, so its focus needs no check then, as
    // for a ticket's tab (the Jira part's ticket.js)
    if (off || !file || !pages || typeof pages.read !== 'function' || !(made || isFocused() || picked)) return;
    try {
      const text = pages.read(file.name);
      if (typeof text !== 'string') return;
      if (typeof pages.write(CURRENT[file.label], withTime(text, timeLine(now()))) === 'string') tab.picked = null;
    } catch (_) { /* no copy */ }
  }

  /**
   * The Agents part told (perch.frontChanged) when what activePageFile() answers has changed; a refusal is ignored. A page
   * that has come to the front, by changing or with `bring` (its tab made active, the window's focus back, its picked
   * page written), is copied; not when it only changed back to the file the tab last had for what it wants (`kept`: the
   * page after a read or a write that failed). `made`: its tab was made active, so the copy needs no focus.
   */
  function tell(bring = false, kept = false, made = false) {
    const shown = activePageFile();
    const file = shown ? shown.path : null;
    const changed = file !== told;
    if (!changed && !bring) return;
    told = file;
    if (file && (bring || !kept)) copyFront(front, made);
    if (!changed) return;
    try { Promise.resolve(vscode.commands.executeCommand('perch.frontChanged')).catch(() => {}); } catch (_) { /* no one to tell */ }
  }

  /**
   * What the tab wants, and on a list the row of links with the tab's branch and what it offers, over `body`. The row
   * has Permissions while it is offered, and on Permissions no branch (note 710, "The tab"). What is no page drops the
   * page's file: a move draws reading… or a list at once, so leaving a page drops it then.
   */
  function draw(tab, body) {
    if (tab.disposed) return;
    if (body.kind !== 'pull' && body.kind !== 'commit') tab.pageFile = null;
    const want = { ...tab.want };
    const shown = SHOWN[want.kind];
    const links = !shown ? null : shown === 'permissions' || shown === 'search' ? { shown, permissions: true, search: true }
      : { shown, branch: tab.branch || tab.keptBranch, choices: tab.choices, ...(offered(tab) ? { permissions: true, search: true } : {}) };
    tab.view = { header: headerOf(tab), links, want, body };
    const saved = savedOf(tab.view);
    if (JSON.stringify(saved) !== JSON.stringify(kept(PAGES)[tab.key])) keep(PAGES, tab.key, saved);
    try { Promise.resolve(tab.panel.webview.postMessage({ type: 'draw', view: tab.view, saved })).catch(() => {}); } catch (_) { /* closing */ }
    tab.note = '';   // a page drawn has nothing beside its chat's button, but that its chat is still looked for
    if (tab.asking && tab.asking.slow && sameWant(tab.asking.want, want)) chatNote(tab, LOOKING);
    tell();
  }

  /**
   * The copy of the same item written again from the page read again, keeping its time line (note 250): only when its
   * first line up to the colon after the repo (`# PR #12 in acme/widgets:`), which says which page it holds, is the new
   * text's; a retitled page is the same page. Another item's copy, from this window or another, is left as it is, and a
   * read that fails writes nothing.
   */
  function keepTime(label, text) {
    if (off || !pages || typeof pages.read !== 'function') return;
    const old = pages.read(CURRENT[label]);
    const item = (t) => (/^# (?:PR #\d+|Commit [0-9a-f]+) in [^:\n]*:/.exec(t) || [null])[0];
    if (typeof old === 'string' && item(old) && item(old) === item(text)) pages.write(CURRENT[label], withTime(text, timeLineOf(old)));
  }

  /**
   * A page just drawn, written for the chat from what was drawn (pageFiles.js), so nothing is asked again; past the
   * reading's live(). A commit's file is named from the hash GitHub gave, not the one asked for, which may be short,
   * and only for what is a hash. A file that cannot be written leaves no page named.
   */
  function writePage(tab, want, body) {
    const commit = body.kind === 'commit';
    const label = commit ? 'commit' : 'PR';
    const page = commit ? { kind: 'commit', sha: body.commit && body.commit.sha } : want;
    const name = pages && (!commit || isSha(page.sha)) ? pageName(tab.repo, page) : null;
    let file = null;
    if (name) {
      try {
        const hiding = holder.hiding();
        const { text, held } = hideCopy((hide) => (commit
          ? commitText({ repo: tab.repo, branch: body.branch, commit: body.commit, pr: body.pr, hide })
          : pullText({ repo: tab.repo, page: body.page, hide })), { ...hiding, markdown: true });
        file = pages.write(name, text);
        if (typeof file === 'string') {
          const key = 'repos:' + name.replace(/\.md$/, '');
          const subject = commit ? body.commit && body.commit.headline : body.page && body.page.title;
          holder.hold(key, hideText(String(subject == null ? '' : subject).replace(/[\r\n\u2028\u2029]+/g, ' '), hiding), held);
          if (!tab.shown.has(file)) { tab.shown.set(file, { key, name }); if (copiesOpen) trace(() => copiesOpen.opened(file)); }
          keepTime(label, text);
        }
      } catch (_) { /* no file */ }
    }
    tab.pageFile = typeof file === 'string' ? { path: file, label, name } : null;
    const kept = typeof file === 'string' && !!tab.last && tab.last.path === file && sameWant(tab.last.want, want);
    if (typeof file === 'string') tab.last = { path: file, want: { ...want } };
    // the page the user picked arriving in the tab in front is brought to the front, though its path is the same
    tell(front === tab && !!tab.picked && sameWant(tab.picked, want), kept);
  }

  /** Whether Perch can open an item's chat, asked on each draw. */
  async function hasChat() {
    try { return (await vscode.commands.getCommands(true)).includes('perch.openItemChat'); } catch (_) { return false; }
  }

  /** The PRs part's answer, or GONE when the part is not there. An answer the tab cannot read (`shape` says) is as good as none. */
  async function ask(id, spec, shape) {
    let r;
    try { r = await vscode.commands.executeCommand(id, spec); } catch (e) {
      const message = String((e && e.message) || e);
      return message.includes(`command '${id}' not found`) ? GONE : { ok: false, error: { kind: 'other', message } };
    }
    if (r && r.ok === false && r.error && typeof r.error === 'object') return { ok: false, error: errorOf(r.error) };
    if (r && r.ok === true && shape(r)) return r;
    return GONE;
  }

  /** The busy words for a PR while its reason link runs. */
  const busyFor = (tab, number) => (tab.acting && tab.acting.number === number ? tab.acting.words : null);

  /**
   * The tab's branch settled for a reading (repoBranch.js): where open PRs go, asked of the PRs part while it is
   * switched on, then what GitHub says of the repo's branches. `askWaiting` is the reading's own ask, waiting for the PRs
   * part within the reading's one wait; `live`, whether the reading is still the tab's latest. False once it is not,
   * and then nothing is kept.
   */
  async function settleBranch(tab, askWaiting, live) {
    let bases = null;   // unread: the PRs part switched off, not running, or failing
    if (prsOn()) {
      const r = await askWaiting('kestrel.repoBases', { repo: tab.repo, account: tab.account }, HAS_BASES);
      if (!live()) return false;
      if (r.ok) bases = r.bases;
    }
    const s = await repoBranch.settle({
      client: clientFor(tab.account), repo: tab.repo, account: tab.account, kept: branches.get(tab.repo), current: tab.branch, bases,
    });
    if (!live()) return false;
    tab.branch = s.branch;
    tab.missing = s.missing;
    tab.choices = s.choices;
    tab.branchError = s.branch ? null : s.error || wordsOf(null, { repo: tab.repo, account: tab.account });
    tab.settled = true;
    tab.owed = false;
    tab.keptBranch = null;
    if (tab.missing) tab.list = tab.commits = null;   // the PRs and commits of a branch GitHub no longer has
    return true;
  }

  /**
   * The list to draw in place of reading… (note 520, "The PR list"): the one last read, with when it was read, while
   * the tab reads it again. The tab's own while it is of the branch the tab is on, its titles as GitHub gave them; else
   * the one kept on disk for the account, repo and branch (pullLists.js), its titles' secrets hidden. A tab whose branch
   * is not settled yet takes the branch it will most likely settle on: the one picked last for the repo, else the one
   * whose list was kept last; that branch and the chooser's branches as they were stand with the list until the
   * settling says which (settleBranch). Null when there is none, or nothing is kept (no `lists`).
   */
  function keptList(tab) {
    if (!lists) return null;
    const own = tab.list;
    if (own && own.body.branch === tab.branch) return { ...own.body, kept: { at: new Date(own.at).toISOString() } };
    const branch = tab.branch || (tab.settled ? null : branches.get(tab.repo) || lists.last(tab.account, tab.repo));
    const k = branch ? lists.get(tab.account, tab.repo, branch) : undefined;
    if (!k) return null;
    if (!tab.branch) { tab.keptBranch = branch; tab.choices = k.choices; }
    return { kind: 'list', pulls: k.pulls, total: k.total, login: tab.account, branch, kept: { at: k.at } };
  }

  /** The list just read, kept on disk for the next tab with none to show; the secrets in its titles hidden (note 721). */
  function keepList(tab) {
    if (!lists) return;
    const { body, at } = tab.list;
    trace(() => lists.set(tab.account, tab.repo, body.branch, {
      pulls: body.pulls.map((p) => (typeof p.title === 'string' ? { ...p, title: hideShort(p.title) } : p)),
      total: body.total, at: new Date(at).toISOString(), choices: tab.choices,
    }));
  }

  /**
   * Reads what `want` names and draws it, unless a later request came first. `reading…` stands while the tab changes
   * what it shows, or on the list the list kept when there is one (keptList); reading what it shows keeps that until
   * the answer. With `settle`, as on a tab's first reading, the tab's branch is settled first (settleBranch). The list
   * is the open PRs into the branch, kept once read (keepList); with none, the reason; with one GitHub no longer has,
   * that, and nothing read. Permissions is the chosen copy's switches (readSwitches), which need no account; not
   * offered, it is PRs, or Commits with the PRs part off. waitMs: how long to wait for the part asked, one wait for
   * the whole reading.
   */
  async function read(tab, want, { waitMs = 0, settle = false } = {}) {
    if ((want.kind === 'permissions' || want.kind === 'search') && !offered(tab)) want = prsOrCommits();
    tab.reading++;
    try {
      const seq = ++tab.seq;
      const moved = !sameWant(tab.want, want);
      tab.want = want;
      if (moved) {
        tab.settles = 0;
        tab.last = null;
        if (tab.picked && !sameWant(tab.picked, want)) tab.picked = null;
      }
      const live = () => seq === tab.seq && !tab.disposed && !stopped;
      let left = waitMs;
      // an answer asked again while `again` says so (the part asked not running), for as long as the reading's wait
      // has left
      const waiting = async (asking, again) => {
        let r = await asking();
        for (; again(r) && left > 0 && live(); left -= step) {
          await new Promise((resolve) => { const t = setTimeout(resolve, step); if (t.unref) t.unref(); });
          if (live() && again(r)) r = await asking();
        }
        return r;
      };
      // the copy read gone from the repo's copies meanwhile: read again, the copy chosen by then or, with none left,
      // PRs or Commits, within the wait left
      if (want.kind === 'permissions' || want.kind === 'search') {
        if (await readSwitches(tab, live, waiting)) await read(tab, want, { waitMs: left, settle });
        return;
      }
      if (!tab.account) { draw(tab, { kind: 'error', error: NO_ACCOUNT }); return; }
      if (moved || !tab.view) draw(tab, (want.kind === 'list' && keptList(tab)) || READING);
      const askWaiting = (id, spec, shape) => waiting(() => ask(id, spec, shape), (r) => r.notRunning);
      const pull = want.kind === 'pull';
      const commit = want.kind === 'commit';
      const page = pull || commit;   // of no branch's list
      // a ⟳ or a pick cut short here leaves its settling to the next list or commits; a page read meanwhile doesn't wait
      // for that
      if (settle) tab.owed = true;
      if ((settle || !tab.settled || (tab.owed && !page)) && !(await settleBranch(tab, askWaiting, live))) return;
      const branch = tab.branch;
      let body;
      let settling = false;
      if (!page && !branch) body = { kind: 'error', error: tab.branchError };
      else if (!page && tab.missing) body = { kind: 'missing', branch };
      else if (commit) {
        const r = await readCommit({ client: clientFor(tab.account), repo: tab.repo, account: tab.account, branch, sha: want.sha });
        const chat = await hasChat();
        if (!live()) return;
        body = r.ok ? { kind: 'commit', commit: r.commit, pr: r.pr, branch, login: tab.account, chat } : { kind: 'error', error: r.error, sha: want.sha };
      } else if (want.kind === 'commits') {
        // read by this part, with the tab's account: it works with the PRs part off
        const r = await readCommits({ client: clientFor(tab.account), repo: tab.repo, account: tab.account, branch });
        if (!live()) return;
        if (r.ok) {
          body = { kind: 'commits', commits: r.commits, full: r.full, login: tab.account, branch };
          tab.commits = { body, at: Date.now() };
        } else if (r.missing) {   // as settling a missing branch: both views say so
          tab.missing = true;
          tab.list = tab.commits = null;
          body = { kind: 'missing', branch };
        } else body = { kind: 'error', error: r.error };
      } else {
        const r = pull
          ? await askWaiting('kestrel.pullPage', { repo: tab.repo, number: want.number, account: tab.account }, HAS_PAGE)
          : await askWaiting('kestrel.repoPulls', { repo: tab.repo, account: tab.account, base: branch }, HAS_PULLS);
        if (!live()) return;
        settling = settlingIn(r, pull);
        if (!r.ok) body = pull ? { kind: 'error', error: r.error, number: want.number } : { kind: 'error', error: r.error };
        else if (pull) body = { kind: 'pull', page: cleanPage(r.page), login: tab.account, busy: busyFor(tab, want.number) };
        else {
          const pulls = r.pulls.filter((x) => x && typeof x === 'object');
          body = { kind: 'list', pulls, total: Number.isFinite(r.total) ? r.total : pulls.length, login: tab.account, branch };
          tab.list = { body, at: Date.now(), settling };
        }
      }
      tab.readAt = Date.now();
      draw(tab, body);
      if (body.kind === 'pull' || body.kind === 'commit') writePage(tab, want, body);
      else if (body.kind === 'list') keepList(tab);
      settleNext(tab, settling, !page && early(tab, tab.readAt));
    } catch (_) { /* a reading never breaks the tab */ } finally { tab.reading--; }
  }

  /** A copy's switches as the page draws them (switches.js): the Agents part's view, or null when it did not answer. */
  /** A copy's Search view as the page draws it: the Agents part's view, or null when it did not answer. */
  const searchBody = (path, view) => ({ kind: 'search', path, label: typeof switches.labelOf === 'function' ? switches.labelOf(path) : path, view: view || null });
  const readSearch = (path) => switches.readCopySearch(path);

  const switchesBody = (path, a) => ({ kind: 'permissions', of: a.kind, path, label: a.label, home: a.home === true, view: a.type === 'view' ? a.view : null });

  /**
   * Permissions (note 710, "In the repo's tab"): the chosen copy's switches, asked of the Agents part through
   * `switches` and of nothing else. reading… whenever the copy read is not the one drawn, so that the switches on
   * screen are always the copy's the header names. The Agents part, which after a reload may start after this part, is
   * asked again while it does not answer and the copy is still the chosen one, for as long as the reading's wait
   * lasts; `live`, whether the reading is still the tab's latest. True when the copy is no longer the chosen one once
   * answered, its folder gone before the tree told of it: nothing is drawn, and the reading is to be made again.
   */
  async function readSwitches(tab, live, waiting) {
    const path = chosenCopy(tab);
    tab.switchesOf = path;
    const drawn = tab.view && tab.view.body;
    const kind = tab.want.kind;
    if (!drawn || drawn.kind !== kind || drawn.path !== path) draw(tab, READING);
    const a = kind === 'search'
      ? await waiting(() => readSearch(path), (r) => !r && chosenCopy(tab) === path)
      : await waiting(() => switches.read(path), (r) => (!r || r.type !== 'view') && chosenCopy(tab) === path);
    if (!live()) return false;
    if (chosenCopy(tab) !== path) return true;
    tab.readAt = Date.now();
    draw(tab, kind === 'search' ? searchBody(path, a) : switchesBody(path, a));
    settleNext(tab, false);
    return false;
  }

  /**
   * A switch changed (`set`) or a copy's own value dropped (`back`), for the copy whose page was clicked (note 710,
   * "The copy shown is the copy changed"). While that copy's switches are what the tab shows, the change counts as the
   * tab's latest reading, and its answer is drawn while it still is, on Permissions, that copy chosen. A click on a
   * page not yet drawn again since the tab moved on, to another copy or view, cuts short no reading of what the tab
   * moved to. `back`'s null (a listed workspace's: nothing to go back to) draws nothing.
   */
  async function change(tab, path, asking) {
    const kind = tab.want.kind === 'search' ? 'search' : 'permissions';
    const shown = tab.want.kind === kind && chosenCopy(tab) === path;
    const seq = shown ? ++tab.seq : null;
    if (shown) tab.switchesOf = path;
    tab.reading++;
    try {
      const a = await asking();
      if (seq !== tab.seq || tab.disposed || stopped || (kind === 'permissions' && !a) || tab.want.kind !== kind || chosenCopy(tab) !== path) return;
      tab.readAt = Date.now();
      draw(tab, kind === 'search' ? searchBody(path, a) : switchesBody(path, a));
    } catch (_) { /* a change never breaks the tab */ } finally { tab.reading--; }
  }

  /** A copy's .codebaseignore opened, an empty one made first when there is none ('wx': never over one there). */
  async function openIgnore(dir) {
    const file = nodePath.join(dir, '.codebaseignore');
    try { fs.writeFileSync(file, '', { flag: 'wx' }); } catch (e) { if (!e || e.code !== 'EEXIST') return; }
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file));
  }

  /**
   * A branch picked, on the chooser or by Another branch…: kept for the repo, and the PRs into it read with the branch
   * settled again. A file that cannot be written leaves the pick to this tab alone, and nothing is shown for it. At
   * once, reading… under the pick's name, or the list kept for the branch (keptList), and the pick joins what the
   * chooser offers so that it shows the pick: the other branch's PRs never stand under it. Nothing is awaited before
   * the reading, whose seq drops any reading out.
   */
  function pickBranch(tab, name) {
    tab.branch = name;
    tab.missing = false;
    tab.branchError = null;
    tab.list = tab.commits = null;
    tab.settles = 0;
    if (!tab.choices.some((c) => c.name === name)) tab.choices = [...tab.choices, { name, count: 0 }];
    branches.set(tab.repo, name);
    const want = tab.want.kind === 'commits' ? COMMITS : LIST;
    tab.want = want;
    draw(tab, (want === LIST && keptList(tab)) || READING);
    return read(tab, want, { settle: true });
  }

  /**
   * Another branch…: VS Code's quick pick over the repo's branches on GitHub, busy while they are read. When they
   * cannot be read it holds one line saying why, and picking that changes nothing; nor does picking none.
   */
  async function otherBranch(tab) {
    if (!tab.account) return;
    const { repo, account } = tab;
    const [owner, name] = repo.split('/');
    const failed = { label: `Couldn't read ${repo}'s branches` };
    const items = (async () => {
      try { return (await clientFor(account).listBranches(owner, name)).map((b) => ({ label: b })); } catch (e) {
        failed.detail = wordsOf(e, { repo, account }).message;
        return [failed];
      }
    })();
    const picked = await vscode.window.showQuickPick(items, { placeHolder: `Which branch of ${repo}?` });
    if (stopped || tab.disposed || !picked || picked === failed) return;
    await pickBranch(tab, picked.label);   // a name listBranches gave, so a branch
  }

  /**
   * After a reading: what is about to change is read again 10 s on, three times running at most, then left to the
   * minute. That is what shows a PR whose merge state GitHub has not yet worked out (it says UNKNOWN for a while after
   * the base branch moves; Sean, 2026-11-29: #451's spinner, with no check running) or one still updating…
   * (settlingIn). A reading of nothing such counts from nought again, and so does another view. A list read `soon` after
   * a merge or an update (early) is read again whatever it shows, and not counted: that ends by the clock, however often
   * ⟳ is pressed meanwhile. The time may come with the tab hidden or busy: it is then read once it can be.
   */
  function settleNext(tab, settling, soon = false) {
    clearTimeout(tab.settleTimer);
    tab.settleTimer = null;
    tab.settleDue = false;
    tab.settles = settling && !soon ? tab.settles + 1 : 0;
    if (!soon && (!settling || tab.settles > SETTLE_TRIES)) return;
    tab.settleTimer = setTimeout(() => { tab.settleTimer = null; tab.settleDue = true; refreshIfStale(tab); }, settleMs);
    if (tab.settleTimer.unref) tab.settleTimer.unref();
  }

  /**
   * What the tab shows is read again once it is over a minute old and the tab is in view (Sean, 2026-11-29: a merged PR
   * stayed in the list): when the tab is shown again, when its repo's button is clicked, and by the minute; and once
   * settleNext's time has come. Not while a reading or a reason link is under way, and not before a first reading has
   * drawn.
   */
  function refreshIfStale(tab) {
    if (stopped || tab.disposed || !tab.panel.visible || tab.acting || tab.reading || tab.readAt === null) return;
    if (tab.settleDue || Date.now() - tab.readAt > FRESH_MS) read(tab, tab.want);
  }

  /**
   * Whether the PR list or the commits, read at `at`, may say what was before a merge or an update made here (act), or a
   * change in the PRs panel (pullChanged): read before it was over, or in the half minute after, since GitHub shows each a
   * moment late (the updated branch's new head, whether the PRs left can still be merged, who is asked for a review).
   */
  const early = (tab, at) => at < tab.actedAt + SETTLE_TRIES * settleMs;

  /**
   * A list read before, when it may be drawn in place of a reading: under a minute old and not early, with no PR on it
   * GitHub was still working out, and of the branch the tab is on, which GitHub still has and which no ⟳ or pick cut
   * short left to be settled. Whatever moves the tab off a branch drops it as well, as a pick does; it checks for itself
   * all the same.
   */
  const fresh = (tab, cached) => !!cached && !cached.settling && Date.now() - cached.at <= FRESH_MS && !early(tab, cached.at)
    && cached.body.branch === tab.branch && !tab.owed && !tab.missing;

  /** The commit on screen, by the hash GitHub gave: the one drawn, never one a message names. */
  const shownCommit = (tab) => {
    const b = tab.view && tab.view.body;
    return b && b.kind === 'commit' && b.commit && isSha(b.commit.sha) ? b.commit.sha : null;
  };

  /** A command's answer; a command that is missing or throws is `none`, never an error in the panel. */
  async function run(id, spec) {
    try { const r = await vscode.commands.executeCommand(id, spec); return r && typeof r === 'object' ? r : { result: 'none' }; } catch (_) { return { result: 'none' }; }
  }
  /** What the page says beside the button, until it is drawn again; '' takes that back, and is sent only when something stands. */
  function chatNote(tab, text) {
    if (tab.disposed || (!text && !tab.note)) return;
    tab.note = text;
    try { Promise.resolve(tab.panel.webview.postMessage({ type: 'chatNote', text })).catch(() => {}); } catch (_) { /* closing */ }
  }
  /**
   * Ask: the chat of the PR or commit on screen, opened by another part's command (`id`, `spec`). An answer slow to come
   * (the first search for the chat that made a PR reads every chat of a month) has the page say so until it does, also
   * when it is drawn again meanwhile (draw); then what came of it, while it is still the page shown. A click on the button
   * while it is out is the same Ask.
   */
  async function openChat(tab, id, spec) {
    const { want } = tab;
    if (tab.asking && sameWant(tab.asking.want, want)) return;
    const asking = tab.asking = { want, slow: false };
    const shown = () => !stopped && sameWant(tab.want, want);
    const timer = setTimeout(() => { asking.slow = true; if (shown()) chatNote(tab, LOOKING); }, lookingMs);
    if (timer.unref) timer.unref();
    const r = await run(id, spec);
    clearTimeout(timer);
    if (tab.asking === asking) tab.asking = null;
    if (shown()) chatNote(tab, chatWords(r));
  }

  /** The PR on screen, for the reason link and its chat: the one drawn, never one a message names. */
  const shownPull = (tab) => (tab.view && tab.view.body.kind === 'pull' && tab.want.kind === 'pull' ? tab.want.number : null);

  /**
   * The reason link (`action`) or the second link (`extra`), as the PRs panel's own; then the PR is read again. A merge
   * or an update changes the lists too, the repo's other PRs with it: the tab keeps when it was over (early), and what
   * it has moved on to meanwhile is read again, but for a copy's switches or its Search, which come from this computer,
   * and where a reading would cut short a change. What the tab drew goes with the click, from this side's memory, never
   * the message's: the PRs part runs the link only while its row still shows it (note 520, call 52).
   */
  async function act(tab, which) {
    const number = shownPull(tab);
    if (!number || tab.acting || (which !== 'action' && which !== 'extra')) return;
    const tracked = tab.view.body.page.tracked;
    const kind = which === 'action' && tracked ? tracked.actionKind : null;
    const expect = !tracked ? null : which === 'action' ? { kind: tracked.actionKind, text: tracked.text } : { text: tracked.extraText };
    const words = kind === 'merge' ? 'merging…' : kind === 'update' ? 'updating…' : null;
    tab.acting = { number, words };
    if (words) draw(tab, { ...tab.view.body, busy: words });
    try { await vscode.commands.executeCommand('kestrel.pullAct', { repo: tab.repo, number, which, expect }); } catch (_) { /* the page read again says how it went */ }
    tab.acting = null;
    if (words) tab.actedAt = Date.now();
    const { want } = tab;
    const changed = words ? want.kind !== 'permissions' && want.kind !== 'search' : want.number === number;
    if (!stopped && !tab.disposed && changed) await read(tab, want);
  }

  /** The repo, the PR on screen, or the open PRs into the tab's branch, on GitHub. */
  function githubUrl(tab, what) {
    const base = `https://github.com/${tab.repo}`;
    if (what === 'repo') return base;
    if (what === 'pulls') return tab.branch ? `${base}/pulls?q=${encodeURIComponent(`is:pr is:open base:${tab.branch}`)}` : `${base}/pulls`;
    if (what === 'commits' && tab.branch) return `${base}/commits/${encodePath(tab.branch)}`;
    if (what === 'pull' && tab.want.kind === 'pull') return `${base}/pull/${tab.want.number}`;
    if (what === 'commit' && tab.want.kind === 'commit' && isSha(tab.want.sha)) return `${base}/commit/${tab.want.sha}`;
    return null;
  }

  /** The list or the commits as last read while it is fresh (← PRs, Commits), else read again. */
  async function show(tab, want, cached) {
    if (fresh(tab, cached)) { tab.seq++; tab.want = want; tab.readAt = cached.at; settleNext(tab, false); draw(tab, cached.body); } else await read(tab, want);
  }

  async function onMessage(tab, m) {
    if (stopped || tab.disposed || !m || typeof m !== 'object') return;
    try {
      switch (m.type) {
        case 'ready':
          tab.panel.webview.postMessage({ type: 'linkRules', rules: linkRules });
          if (chatIcon.icon()) tab.panel.webview.postMessage({ type: 'chatIcon', icon: chatIcon.icon() });   // with none, the page has its words
          if (tab.view) draw(tab, tab.view.body); else await read(tab, tab.want);
          return;
        // a link or key the page took a click on: the Jira part's when it is, else the browser. A link's address is used
        // only when it is https; anything else is ignored. The browser is given the address as a string, which VS Code
        // opens as it is: a Uri's query it decodes and encodes again (note 320)
        case 'openTicket':
          if (m.url === undefined) { if (typeof m.key === 'string') await openKey(vscode, m.key); return; }
          // falls through
        case 'openPage':
          if (typeof m.url === 'string' && /^https:\/\//i.test(m.url)) await openThroughJira(vscode, m.url, (u) => vscode.env.openExternal(u));
          return;
        case 'refresh':   // on Permissions: the switches
          if (behind) { behind.refresh(); look(tab); }
          await read(tab, tab.want, { settle: true });
          return;
        // a click from a page drawn while Permissions was offered, and no longer is, does nothing (note 710)
        case 'permissions': if (offered(tab)) await read(tab, PERMISSIONS); return;
        case 'search': if (offered(tab)) await read(tab, SEARCH); return;
        case 'branch':   // only a branch the tab offered
          if (typeof m.name === 'string' && tab.choices.some((c) => c.name === m.name)) await pickBranch(tab, m.name);
          return;
        case 'otherBranch': await otherBranch(tab); return;
        case 'list': await show(tab, LIST, tab.list); return;
        case 'commits': await show(tab, COMMITS, tab.commits); return;
        case 'pull': if (isNumber(m.number)) { tab.picked = { kind: 'pull', number: m.number }; await read(tab, tab.picked); } return;
        case 'commit': if (isSha(m.sha)) { tab.picked = { kind: 'commit', sha: m.sha }; await read(tab, tab.picked); } return;
        case 'act': await act(tab, m.which); return;
        case 'chat': {
          const number = shownPull(tab);
          if (number) await openChat(tab, 'kestrel.openPullChat', { repo: tab.repo, number, dir: copiesOf(tab.repo)[0] });
          return;
        }
        case 'commitChat': {
          const sha = shownCommit(tab);
          if (!sha) return;
          const c = tab.view.body.commit;
          const title = typeof c.headline === 'string' ? c.headline : '';
          const name = tab.repo + '@' + sha;
          // the key lower-cases the repo (the tab's spelling can differ from GitHub's); the words keep it as given
          await openChat(tab, 'perch.openItemChat', {
            key: 'commit:' + tab.repo.toLowerCase() + '@' + sha, name: sha.slice(0, 7),
            tooltip: name + (title ? ' ' + hideShort(title) : ''),
            about: `This chat is about the commit ${sha} in ${tab.repo}${title ? ': ' + hideShort(title) : ''}.`,
            dir: copiesOf(tab.repo)[0],
          });
          return;
        }
        case 'github': {
          const url = githubUrl(tab, m.what);
          // as a string, which VS Code opens as it is: a Uri is decoded and encoded again on its way to the browser,
          // which a branch's &, + or # in the search would not survive
          if (url) await vscode.env.openExternal(url);
          return;
        }
        // one of the repo's copies, by its path: on Permissions its switches read, elsewhere the view drawn under it
        case 'copy':
          if (!tab.view || !takeCopy(tab, m.path)) return;
          look(tab);
          if (tab.want.kind === 'permissions' || tab.want.kind === 'search') await read(tab, tab.want); else draw(tab, tab.view.body);
          return;
        // the ↓ of the copy whose page was clicked, and the × of the box saying why it could not pull
        case 'pullBranch': case 'closePull':
          if (!copiesOf(tab.repo).includes(m.path)) return;
          if (m.type === 'closePull') behind.close(m.path); else await behind.pull(m.path, { login: tab.account, at: HERE });
          return;
        // the pin of the copy whose page was clicked, and Check Out Another Copy, both for the tab's account
        case 'addRecent': case 'removeRecent':
          if (pinnedOf(tab, m.path) !== undefined) await rowActions.pin(tab.account, tab.repo, m.path, m.type === 'addRecent');
          return;
        case 'checkout':
          if (pinnedOf(tab, chosenCopy(tab)) !== undefined) await rowActions.checkOut(tab.account, tab.repo);
          return;
        // the copy whose page was clicked, the page having asked first
        case 'addToWindow':
          if (rowActions && copiesOf(tab.repo).includes(m.path)) await rowActions.addToWindow(m.path);
          return;
        // a switch, of the copy whose page was clicked: one of the repo's, by its path as it is
        case 'set':
          if (typeof m.row === 'string' && typeof m.value === 'boolean' && switchable(tab, m.path)) await change(tab, m.path, () => switches.set(m.path, m.row, m.value));
          return;
        case 'back':
          if (typeof m.row === 'string' && switchable(tab, m.path)) await change(tab, m.path, () => switches.back(m.path, m.row));
          return;
        // a copy's Search (note 241): each acts for one of the repo's copies only, and the view is read again after
        case 'searchSet':
          if (typeof m.value === 'boolean' && switchable(tab, m.path)) await change(tab, m.path, async () => { await switches.setCopySearch(m.path, m.value); return switches.readCopySearch(m.path); });
          return;
        case 'searchBack':
          if (switchable(tab, m.path)) await change(tab, m.path, async () => { await switches.backCopySearch(m.path); return switches.readCopySearch(m.path); });
          return;
        case 'build':
          if (switchable(tab, m.path)) await change(tab, m.path, async () => { await switches.buildCopy(m.path); return switches.readCopySearch(m.path); });
          return;
        case 'ignore':
          if (switchable(tab, m.path)) { await openIgnore(m.path); await change(tab, m.path, () => switches.readCopySearch(m.path)); }
          return;
        case 'central': if (offered(tab)) await switches.openCentral(); return;   // the line linking the central tab
        default:
      }
    } catch (_) { /* a message never breaks the tab */ }
  }

  // the page: the switches' code, shared with a workspace's tab (note 710), that of the box it asks in, shared with the
  // Repos view (note 510), then the tab's own, each with its styles
  function htmlFor(webview) {
    const nonce = crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, '');
    const file = (f) => webview.asWebviewUri(vscode.Uri.joinPath(media, f));
    const csp = `default-src 'none'; style-src ${webview.cspSource}; img-src ${webview.cspSource} data: https://github.com https://*.githubusercontent.com; script-src 'nonce-${nonce}'`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${file('switches.css')}">
<link rel="stylesheet" href="${file('deletebox.css')}">
<link rel="stylesheet" href="${file('repo.css')}">
</head>
<body><script nonce="${nonce}">${LINKS_SOURCE}</script><script nonce="${nonce}">${ICON_SOURCE}</script><script nonce="${nonce}" src="${file('switches.js')}"></script><script nonce="${nonce}" src="${file('deletebox.js')}"></script><script nonce="${nonce}" src="${file('repo.js')}"></script></body>
</html>`;
  }

  /** The panel becomes the repo's tab. `active`: whether it is the active one; VS Code says so at first of any made. */
  function attach(panel, repo, account, active = !!panel.active) {
    const tab = {
      key: repo.toLowerCase(), repo, account, panel, view: null, want: LIST, seq: 0, list: null, commits: null, acting: null, disposed: false,
      reading: 0, readAt: null, settles: 0, settleTimer: null, settleDue: false,
      actedAt: -Infinity,   // when the last merge or update made here was over, or a PR changed in the PRs panel (early)
      note: '', asking: null,   // what stands beside the button of the page's chat, and the Ask not answered yet: { want, slow }
      // the chosen copy, by its path (chosenCopy), and the copy whose switches the tab shows or is reading
      copyPath: null, switchesOf: null,
      // its branch, once settled: what the chooser offers, whether GitHub no longer has it, and with none, why
      branch: null, choices: [], missing: false, branchError: null, settled: false,
      owed: false,   // whether a ⟳ or a pick was cut short before it had settled the branch (read)
      keptBranch: null,   // until then, the branch of the list kept that the tab shows (keptList)
      shown: new Map(),   // the page files this tab wrote: file → { key, name }, held until it closes
      pageFile: null,   // the page drawn, as a file for the chat: { path, label, name }
      // the page the user picked (a pull or commit message, a command, the tab made active before it was there): copied
      // once, focus or not
      picked: null,
      last: null,       // { path, want }: the file last written for what it wants, so that a page back after a failed read is no new one
      wasActive: active,
    };
    tabs.set(tab.key, tab);
    if (active) { front = tab; tell(); }
    retitle();
    panel.iconPath = icon;
    panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
    panel.webview.html = htmlFor(panel.webview);
    panel.webview.onDidReceiveMessage((m) => onMessage(tab, m));
    panel.onDidChangeViewState(() => {
      const made = !!panel.active && !tab.wasActive;   // the tab made active: its page is brought to the front
      tab.wasActive = !!panel.active;
      if (panel.active) front = tab;
      // made active before its page is there: the page is picked, so copied once written, as a ticket's tab is
      if (made && !tab.pageFile && (tab.want.kind === 'pull' || tab.want.kind === 'commit')) tab.picked = { ...tab.want };
      tell(made, false, made);
      if (panel.visible) { askRules(); refreshIfStale(tab); look(tab); }
    });
    panel.onDidDispose(() => {
      tab.disposed = true;
      clearTimeout(tab.settleTimer);
      if (tabs.get(tab.key) === tab) tabs.delete(tab.key);
      if (front === tab) front = null;
      // its pages are no longer held; a page goes unless another window's tab shows it (current-*.md stay)
      for (const [file, e] of tab.shown) {
        trace(() => holder.release(e.key));
        if (lastToClose(file)) trace(() => pages.remove(e.name));
      }
      tab.shown.clear();
      tell();
      if (!stopped) { forget(tab.key); retitle(); }   // closed by hand; a tab that goes with the window comes back after a reload
    });
    return tab;
  }

  const groups = () => {
    const tg = vscode.window.tabGroups;
    return ((tg && tg.all) || []).map((g) => ({
      viewColumn: g.viewColumn, isActive: !!g.isActive,
      viewTypes: (g.tabs || []).map((t) => (t && t.input && typeof t.input.viewType === 'string' ? t.input.viewType : '')),
    }));
  };

  /** The repo's tabs in the editor, by title, while it has no page here: VS Code brought them back after a reload but
   *  has not shown them, or they were left as the extensions restarted. */
  const unshown = (key) => tabsOf(vscode, VIEW_TYPE).filter(({ tab }) => keyOfTitle(tab.label) === key);

  const newPanel = (repo, where) => vscode.window.createWebviewPanel(VIEW_TYPE, titleOf(repo), where, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });

  /**
   * Opens the repo's tab, or shows it; `number` shows that PR, `view: 'permissions'` the switches (note 710, "The
   * rows"). `copy`, a path, is chosen when it is one of the repo's copies. Only Permissions opens with no account: it
   * needs none. 'shown', or undefined for a spec that is not one. A tab of the repo's not shown since a reload would
   * close itself once clicked (one tab per repo), so the new tab takes its place in its group and it is closed (note
   * 520, call 51).
   */
  async function open(spec) {
    if (stopped || !spec || typeof spec !== 'object' || !isRepo(spec.repo)) return undefined;
    const search = spec.view === 'search';
    const permissions = spec.view === 'permissions' || search;
    if ((spec.view !== undefined && !permissions) || (spec.number !== undefined && (permissions || !isNumber(spec.number)))
      || (spec.account === undefined ? !permissions : !isAccount(spec.account))) return undefined;
    const key = spec.repo.toLowerCase();
    const account = spec.account === undefined ? null : spec.account;
    const want = spec.number === undefined ? null : { kind: 'pull', number: spec.number };
    const tab = tabs.get(key);
    if (tab) {
      // another account: kept, GitHub read again with it, and the branch settled again with it at the next reading of
      // PRs or Commits (Permissions reads none)
      const changed = account !== null && tab.account !== account;
      if (changed) { tab.account = account; tab.list = tab.commits = null; tab.settled = false; keep(KEY, key, account); }
      const moved = takeCopy(tab, spec.copy);
      if (want) { tab.picked = want; read(tab, want); }
      else if (permissions) read(tab, search ? SEARCH : PERMISSIONS);   // off a PR's or a commit's page too
      else if (changed || (moved && (tab.want.kind === 'permissions' || tab.want.kind === 'search'))) read(tab, tab.want);
      else if (moved && tab.view) draw(tab, tab.view.body);   // the chooser on the row's copy, where the tab is
      tab.panel.reveal();
      refreshIfStale(tab); look(tab);   // VS Code may say nothing of a reveal of the tab in view
      return 'shown';
    }
    const old = unshown(key);
    const column = old.length ? old[0].column : pickColumn(groups());
    const panel = newPanel(spec.repo, column === 'beside' ? vscode.ViewColumn.Beside : column);
    if (account) keep(KEY, key, account);
    const made = attach(panel, spec.repo, account);
    takeCopy(made, spec.copy);
    if (want) made.picked = want;
    look(made);
    read(made, want || (search ? SEARCH : permissions ? PERMISSIONS : prsOrCommits()), { settle: true });
    await closeTabs(vscode, old);   // the new tab has a page by now, so the old one's closing keeps the account
    return 'shown';
  }

  /**
   * A copy's switches by its path alone (note 710, "Opened by a path"): its repo's tab on Permissions with that copy
   * chosen. The account is the one kept for the repo's tab, else the caller's `login`, else none: PRs and Commits then
   * say to open the tab again from Repos, while Permissions needs none. `c`: { path, repo, login? }, where the caller
   * gives as `login` the account the sidebar lists the repo under when it lists one, else the copy's own.
   */
  async function openCopy(c) {
    if (!c || typeof c !== 'object' || !isRepo(c.repo)) return undefined;
    const account = keptAccount(c.repo.toLowerCase()) || (isAccount(c.login) ? c.login : null);
    return open({ repo: c.repo, ...(account ? { account } : {}), copy: c.path, view: 'permissions' });
  }

  /** The panel becomes the repo's tab again, on what it showed (`was`, from savedIn), read with the account kept. */
  function restore(panel, was, active) {
    const tab = attach(panel, was.repo, keptAccount(was.repo.toLowerCase()), active);
    takeCopy(tab, was.copy);   // while it is still one of the repo's copies; else the chooser starts on the first
    look(tab);
    read(tab, was.want, { waitMs: restoreWaitMs, settle: true });
  }

  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, saved) {
      const was = savedIn(saved);
      if (stopped || !was || tabs.has(was.repo.toLowerCase())) panel.dispose(); else restore(panel, was);
    },
  });

  /**
   * A tab left in the window as the extensions restarted: a new one takes its place, on what it showed. Of an earlier
   * version's only the account was kept: with its title that tells the repo, and it comes back on PRs. Only that one
   * tab closes: nothing may be known here of another with its name.
   */
  function bringBack(key, old) {
    const { tab: { label }, column, active } = old;
    const was = savedIn(kept(PAGES)[key]) || { repo: label.includes('/') ? label : key.slice(0, key.indexOf('/') + 1) + label, want: prsOrCommits() };
    restore(newPanel(was.repo, { viewColumn: column, preserveFocus: true }), was, active);
    closeTabs(vscode, [old]);
  }
  const left = reloading ? null : followLeft({
    vscode, viewType: VIEW_TYPE, back: bringBack,
    of: (label) => { const key = keyOfTitle(label); return withTabs().includes(key) && !tabs.has(key) ? key : null; },
  });

  // A tab VS Code brings back after a reload has no page until it is shown, so no dispose of its own tells of its
  // closing: the tab groups do, by its title, and the account kept for it goes (savedTabs.js in the Jira part does the
  // same). A tab whose repo has a page open is a second one, closed by the serializer, and the account stays.
  const tabGroups = vscode.window.tabGroups;
  const watch = tabGroups && typeof tabGroups.onDidChangeTabs === 'function' ? tabGroups.onDidChangeTabs((ev) => {
    if (stopped) return;
    let forgot = false;
    for (const t of (ev && Array.isArray(ev.closed) && ev.closed) || []) {
      const key = isOf(t, VIEW_TYPE) ? keyOfTitle(t.label) : null;
      if (key && !tabs.has(key) && withTabs().includes(key)) { forget(key); forgot = true; }
    }
    if (forgot) retitle();
  }) : null;

  // the window's focus back: the page in front of the tab being used is brought to the front again
  const windowWatch = vscode.window && typeof vscode.window.onDidChangeWindowState === 'function'
    ? vscode.window.onDidChangeWindowState((w) => { if (!stopped && w && w.focused && front && front.panel.active) tell(true); }) : null;

  /**
   * Each tab looked at again when what it offers may have changed (note 710, "Settled while planning"): at once on the
   * Agents part's switch, on the repo's copies whenever Repos' tree changes, and on how far behind GitHub a copy is
   * whenever that does (note 510, "The arrow that pulls"). A tab on Permissions no longer offered
   * reads PRs (or Commits); one whose copy is no longer the chosen one reads the chosen one's switches; any other is
   * drawn again when its header, or whether its row of links has Permissions, would now differ from what it drew. A
   * page has no row of links to differ.
   */
  function recheck() {
    if (stopped) return;
    for (const tab of tabs.values()) {
      if (tab.disposed || !tab.view) continue;
      const was = tab.view;
      if ((tab.want.kind === 'permissions' || tab.want.kind === 'search') && (!offered(tab) || tab.switchesOf !== chosenCopy(tab))) read(tab, tab.want);
      else if (JSON.stringify(headerOf(tab)) !== JSON.stringify(was.header) || (was.links && (!!was.links.permissions !== offered(tab) || !!was.links.search !== offered(tab)))) draw(tab, was.body);
    }
  }
  /**
   * A PR, { repo, number }, changed in the PRs panel, as when a review is asked for there (note 530, "Asking for a
   * review"): its page or the PR list, where the tab shows one of them, is read again, at once or as soon as it can be.
   * GitHub's list may have it a moment late, as after a merge (early).
   */
  function pullChanged(spec) {
    const tab = !stopped && spec && isRepo(spec.repo) && isNumber(spec.number) ? tabs.get(spec.repo.toLowerCase()) : null;
    if (!tab) return;
    tab.actedAt = Date.now();
    const { want } = tab;
    if (want.kind !== 'list' && !(want.kind === 'pull' && want.number === spec.number)) return;
    if (tab.panel.visible && !tab.acting) read(tab, want); else tab.settleDue = true;
  }
  const ws = vscode.workspace;
  const switchWatch = ws && typeof ws.onDidChangeConfiguration === 'function' ? ws.onDidChangeConfiguration((e) => {
    if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration('agenticWorks.agents.enabled')) recheck();
  }) : null;
  const behindWatch = behind ? behind.onChange(() => recheck()) : null;

  const poll = setInterval(() => { for (const tab of tabs.values()) { refreshIfStale(tab); look(tab); } }, pollMs);
  if (poll.unref) poll.unref();
  const askTimer = setInterval(askRules, ASK_EVERY_MS);
  if (askTimer.unref) askTimer.unref();
  const askSoon = ASK_SOON_MS.map((ms) => { const t = setTimeout(askRules, ms); if (t.unref) t.unref(); return t; });
  askRules();

  let switchingOff = false;
  return {
    open,
    /** For gannet.openPermissions with a copy's path (note 710): its repo's tab on Permissions, that copy chosen. */
    openCopy,
    /** Run when Repos' tree changes, its copies with it; the Agents part's switch and behind.js are watched here. */
    recheck,
    /** For gannet.pullChanged: { repo, number }, a PR changed in the PRs panel. */
    pullChanged,
    /** For gannet.activeRepoPageFile: { path, label: 'commit' | 'PR' } for the page in front, or null. */
    activePageFile,
    /** Switched off with the window open (the part's confirmStop said yes): the stop that follows closes the tabs. */
    switchOff() {
      switchingOff = true;
      off = true;
      if (pages && typeof pages.remove === 'function') for (const name of Object.values(CURRENT)) pages.remove(name);
    },
    /**
     * The part stops. Switched off, its tabs close and are forgotten, as if closed by hand; otherwise the window is
     * closing, and they are left to VS Code and kept, so that they come back after a reload.
     */
    dispose() {
      if (switchingOff) for (const tab of [...tabs.values()]) tab.panel.dispose();
      stopped = true;
      clearInterval(poll);
      clearInterval(askTimer); for (const t of askSoon) clearTimeout(t);
      chatIcon.dispose();
      for (const tab of tabs.values()) clearTimeout(tab.settleTimer);
      registration.dispose();
      if (left) left.dispose();
      if (watch) watch.dispose();
      if (windowWatch) windowWatch.dispose();
      if (switchWatch) switchWatch.dispose();
      if (behindWatch) behindWatch.dispose();
    },
  };
}

module.exports = { createRepoPanels, pickColumn, VIEW_TYPE, TABS_KEY: KEY };
