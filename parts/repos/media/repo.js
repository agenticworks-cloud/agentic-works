// The repo tab's page (note 520, "The buttons and the panel", "The PR list", "The PR page"; note 521, "The links"): a
// header, the row of links and under it the tab's branch, then the open PRs into it or one PR's page. The host sends
// what to draw; the page says what was clicked, never which PR to act on. Everything from GitHub is escaped here
// except PR text, which the host has cleaned (src/clean.js) and which is drawn as given. Under Node (tests) it only
// exports its pure parts.
(function () {
  'use strict';

  // the shared switches drawing (media/switches.js) and the box it asks in, the Repos view's (media/deletebox.js):
  // required under Node, the window's in the webview
  const switches = typeof module !== 'undefined' && module.exports ? require('./switches.js') : window.gannetSwitches;
  const DB = typeof module !== 'undefined' && module.exports ? require('./deletebox.js') : window.GannetDeleteBox;
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  // a login as the page says it: "you" for the account the tab reads with (GitHub's logins have no case); escaped
  const who = (login, me) => (same(login, me) ? 'you' : esc(login || 'ghost'));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
  const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  const text = (h) => (typeof h === 'string' && h.trim() ? h : '');   // PR text, cleaned by the host
  const button = (attrs, label) => `<button type="button" class="link" ${attrs}>${label}</button>`;
  // a button of the header drawn as an icon, named by its tooltip; the pins, Check Out's cloud and the ↓ as the sidebar
  // draws them (media/page.js, which this page doesn't load: test/repoPage.test.js keeps the two alike)
  const icon = (attrs, title, drawn) => `<button type="button" class="link icon" ${attrs} title="${title}" aria-label="${title}">${drawn}</button>`;
  const svg = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const PIN = svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5"/>');
  const UNPIN = svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5M2.5 2.5l11 11"/>');
  const CLOUD = svg('<path d="M4.5 12.5a3 3 0 01-.3-6 4 4 0 017.6-.4 2.8 2.8 0 01.2 5.6"/><path d="M8 8v6M5.8 11.8L8 14l2.2-2.2"/>');
  const DOWN = svg('<path d="M8 3v9.5M4.5 9L8 12.5 11.5 9"/>');

  /** When, as GitHub says it: "3 hours ago", "yesterday", "last week", then the date, with the year when not this one. */
  function ago(iso, now) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (now - t) / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return m === 1 ? 'a minute ago' : `${m} minutes ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return h === 1 ? 'an hour ago' : `${h} hours ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return d === 1 ? 'yesterday' : `${d} days ago`;
    if (d < 30) { const w = Math.floor(d / 7); return w === 1 ? 'last week' : `${w} weeks ago`; }
    const date = new Date(t);
    const shape = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== new Date(now).getFullYear()) shape.year = 'numeric';
    return date.toLocaleDateString('en-US', shape);
  }
  // after a verb: "commented 3 hours ago", "commented on Oct 19"
  const when = (iso, now) => { const a = ago(iso, now); return /^[A-Z]/.test(a) ? `on ${a}` : a; };

  /** The ↓ of a copy GitHub has newer commits for, with how far behind it is; pulling… while it gets them. */
  const pullLink = (b, copy) => (b.pulling ? '· pulling…' : button(`data-act="pullBranch" data-path="${esc(copy)}" title="Click to pull"`, DOWN + esc(b.text)));
  /** Why the ↓ could not pull: the host's words, and the commits or files in the way, as the sidebar's box says it. */
  function pullBox({ text, items, more, last }, copy) {
    const each = [...items, ...(more ? [`and ${more} more`] : [])];
    return `<div class="pullbox">${icon(`data-act="closePull" data-path="${esc(copy)}"`, 'Close', '×')}<div>${esc(text)}</div>`
      + each.map((item) => `<div class="each">${esc(item)}</div>`).join('') + (last ? `<div>${esc(last)}</div>` : '') + '</div>';
  }

  /**
   * The repo, where it is checked out, with the ↓ that pulls after its branch when GitHub has newer commits (note 510,
   * "The arrow that pulls"), and at the right its buttons: the chosen copy's pin and Check Out Another Copy, which its
   * row in the sidebar had until they hid its branch (Sean, 2026-12-22), when the host says whether that copy is in
   * Recent; then the refresh button, Add to Window for a copy the window hasn't (note 510), and the repo on GitHub (not
   * on a PR). Under them, what Add to Window asks first, while it does of the chosen copy (`asking`), and why the ↓ could
   * not pull.
   */
  function headerHtml(header, onPr, asking = null) {
    const h = header || {};
    const copies = Array.isArray(h.copies) ? h.copies : [];
    const place = String(h.place == null ? '' : h.place);
    const pull = h.behind ? ` ${pullLink(h.behind, h.copy)}` : '';
    let where = `<span class="place">${esc(place)}${pull}</span>`;
    if (copies.length >= 2) {   // the chooser stands where the chosen copy's path was
      const chosen = copies.includes(h.copy) ? h.copy : null;
      const select = `<select class="copy" data-act="copy" title="Which copy" aria-label="Which copy">${copies.map((c) =>
        `<option value="${esc(c)}"${c === h.copy ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
      where = typeof chosen === 'string' && chosen && place.startsWith(chosen)
        ? `<span class="place">${select}${esc(place.slice(chosen.length))}${pull}</span>` : where + select;
    }
    // the pin names its copy, as a switch does: a click on a page not drawn again yet is still that copy's
    const pin = h.pinned === true ? icon(`data-act="removeRecent" data-path="${esc(h.copy)}"`, 'Remove from Recent', UNPIN)
      : icon(`data-act="addRecent" data-path="${esc(h.copy)}"`, 'Add to Recent', PIN);
    // the path and branch on a line of their own, under the name (Sean, 2026-11-29: side by side "looks very cramped")
    return `<header class="head"><div class="name"><span class="repo">${esc(h.repo)}</span>${where}</div><div class="acts">`
      + (typeof h.pinned === 'boolean' ? pin + icon('data-act="checkout"', 'Check Out Another Copy', CLOUD) : '')
      + icon('data-act="refresh"', 'Read again', '⟳')
      + (h.add ? button(`data-act="addToWindow" data-path="${esc(h.copy)}"`, 'Add to Window') : '')
      + (onPr ? '' : button('data-act="github" data-what="repo"', 'Open on GitHub ↗')) + '</div>'
      + (asksOf(h, asking) ? `<div class="asks">${DB.deleteBoxHtml({ token: 0, state: 'asks', ...h.add, yes: 'Add to Window' }, { indent: null })}</div>` : '')
      + (h.behind && h.behind.why ? pullBox(h.behind.why, h.copy) : '') + '</header>';
  }
  /** Whether Add to Window has something to ask first of this copy: the chosen one, which the window hasn't. */
  const asksOf = (header, copy) => typeof copy === 'string' && copy === header.copy && !!header.add && header.add.lines.length > 0;

  /**
   * Under the header: what the tab shows, then on a line of its own the branch it is shown for (Sean, 2026-12-15: "show
   * the into and the dropdown branch name as the next line"), a chooser of the branches the tab offers, each with the
   * open PRs into it; the branch shown reads as its name alone. With no branch, no chooser.
   */
  function linksHtml(links) {
    const l = links || {};
    const commits = l.shown === 'commits';
    const permissions = l.shown === 'permissions';
    const search = l.shown === 'search';
    const view = (on, label, act) => (on ? `<span class="on">${label}</span>` : button(`data-act="${act}"`, label));
    const row = `${view(!commits && !permissions && !search, 'PRs', 'list')}<span class="sep">·</span>${view(commits, 'Commits', 'commits')}`
      + (l.permissions === true ? `<span class="sep">·</span>${view(permissions, 'Permissions', 'permissions')}` : '')
      + (l.search === true ? `<span class="sep">·</span>${view(search, 'Search', 'search')}` : '');
    if (permissions || search || typeof l.branch !== 'string' || !l.branch) return `<nav class="links">${row}</nav>`;
    const options = (Array.isArray(l.choices) ? l.choices : []).filter((c) => c && typeof c.name === 'string').map((c) => {
      const shown = c.name === l.branch;
      const n = count(c.count);
      const label = shown || !n ? esc(c.name) : `${esc(c.name)} · ${plural(n, 'PR', 'PRs')}`;
      return `<option value="${esc(c.name)}"${shown ? ' selected' : ''}>${label}</option>`;
    });
    return `<nav class="links">${row}</nav>`
      + `<div class="branchline">${commits ? 'on' : 'into'} <select class="branch" data-act="branch">${options.join('')}`
      + '<option value="">Another branch…</option></select></div>';
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (n) => String(n).padStart(2, '0');
  /** A time as the Email part says it, in the machine's own zone: '09:12' on the day of `now`, else 'Dec 5, 09:12'. */
  function dayClock(t, now) {
    const d = new Date(t);
    const n = new Date(now);
    const clock = `${two(d.getHours())}:${two(d.getMinutes())}`;
    const today = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    return today ? clock : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${clock}`;
  }

  /** The open PRs into the tab's branch, a line each; a click anywhere on a line opens the PR. */
  function listHtml(body, now) {
    const b = body || {};
    const pulls = (Array.isArray(b.pulls) ? b.pulls : []).filter(Boolean);
    // a list kept from an earlier read, drawn while the tab reads it again: when it was read
    const t = b.kept ? Date.parse(b.kept.at) : NaN;
    const asOf = !b.kept ? '' : `<div class="asof">${Number.isFinite(t) ? `as of ${dayClock(t, now)} · ` : ''}checking…</div>`;
    if (!pulls.length) {
      return `${asOf}<div class="empty">${typeof b.branch === 'string' && b.branch ? `No open PRs into ${esc(b.branch)}.` : 'No open PRs.'}</div>`;
    }
    // as GitHub lists them (Sean, 2026-12-16: "the github's shape"): the state's dot, the title, then a grey line with
    // who opened it and when it last changed, by anyone
    const lines = pulls.map((p) => {
      const s = p.state || {};
      const w = when(p.updatedAt, now);
      const state = esc(s.text);
      const by = `${who(p.author, b.login)}${w ? ` · updated ${esc(w)}` : ''}`;
      return `<div class="line" data-act="pull" data-number="${esc(p.number)}" role="button" tabindex="0">`
        + `<span class="dot ${esc(s.dot)}"></span><span class="title">${esc(p.title)}</span>`
        + `<span class="meta">#${esc(p.number)} · ${by}${state ? ` · ${state}` : ''}</span></div>`;
    });
    const more = count(b.total) - pulls.length;
    if (more > 0) {
      lines.push(`<div class="line more" data-act="github" data-what="pulls" role="button" tabindex="0">`
        + `${more} more open ${more === 1 ? 'PR' : 'PRs'} on GitHub ↗</div>`);
    }
    return `${asOf}<div class="list">${lines.join('')}</div>`;
  }

  // a commit's author: the login (you, for the tab's); without one, the commit's own name, never ghost: the email is not
  // linked to a GitHub account
  const author = (c, me) => (c.login ? who(c.login, me) : esc(c.name || 'unknown'));

  /** The branch's commits, newest first, a line each; a click anywhere on a line opens the commit. */
  function commitsHtml(body, now) {
    const b = body || {};
    const commits = (Array.isArray(b.commits) ? b.commits : []).filter(Boolean);
    if (!commits.length) return `<div class="empty">${typeof b.branch === 'string' && b.branch ? `No commits on ${esc(b.branch)}.` : 'No commits.'}</div>`;
    // as GitHub lists them: the message's first line, then who and when, with the short hash at the right
    const lines = commits.map((c) => {
      const w = when(c.at, now);
      const by = `${author(c, b.login)}${w ? ` committed ${esc(w)}` : ''}`;
      return `<div class="line commit" data-act="commit" data-sha="${esc(c.sha)}" role="button" tabindex="0">`
        + `<span class="title">${esc(c.headline)}</span><span class="meta">${by}</span>`
        + `<span class="sha">${esc(String(c.sha || '').slice(0, 7))}</span></div>`;
    });
    if (b.full) lines.push('<div class="line more" data-act="github" data-what="commits" role="button" tabindex="0">More commits on GitHub ↗</div>');
    return `<div class="list">${lines.join('')}</div>`;
  }

  /** A branch GitHub no longer has, in the list's place: the tab stays on it, and the chooser picks another. */
  const missingHtml = (body) => `<div class="empty">${esc((body || {}).branch)} isn't on GitHub.</div>`;

  // a PR's top row: back to the list, the PR on GitHub
  const topRow = () => '<div class="top">' + button('data-act="list"', '← PRs') + '<span class="fill"></span>'
    + button('data-act="github" data-what="pull"', 'Open on GitHub ↗') + '</div>';

  /**
   * The page's last line: the button that opens the PR's chat (act 'chat') or the commit's ('commitChat'), empty until
   * drawIcon, and beside it room for sayChat's words.
   */
  // pinned to the bottom of the tab, the host's note beside the button (Sean, 2026-12-01: "Ask", pinned, no rule above); on
  // hover, what a click does (Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip")
  const CHAT_TIPS = { chat: "Open this PR's Claude chat", commitChat: "Open this commit's Claude chat" };
  const footerHtml = (on, act) => !on ? '' : '<div class="footer"><span class="fill"></span><span class="chatnote"></span>'
    + `<a class="link" data-act="${act}" role="button" tabindex="0"${CHAT_TIPS[act] ? ` title="${CHAT_TIPS[act]}"` : ''}></a></div>`;

  /**
   * Reviews and checks in one line. A PR the PRs panel tracks begins with what its line in the panel says, its links
   * included; one it does not track, with the same words as plain text; a merged or closed PR, with its checks.
   */
  function reviewLine(page, me, busy) {
    const p = page || {};
    const t = p.tracked || null;
    const state = t || p.line || null;
    const reviewers = (Array.isArray(p.reviewers) ? p.reviewers : []).filter(Boolean);
    const by = (s) => reviewers.filter((r) => r.state === s).map((r) => who(r.login, me));
    const asked = by('CHANGES_REQUESTED');
    const approved = by('APPROVED');
    const running = busy || (t && t.busy ? t.busyText || 'merging…' : null);   // what a click started, where the links were
    const dot = state && state.dot ? `<span class="dot ${esc(state.dot)}"></span>` : '';
    const parts = [];
    let askedSaid = false;
    if (running) parts.push(`${dot}<span class="busy">${esc(running)}</span>`);
    else if (state) {
      askedSaid = state.text === 'changes requested' && asked.length > 0;
      const words = t && t.actionKind ? button('data-act="act" data-which="action"', esc(state.text)) : esc(state.text);
      parts.push(`${dot}${words}${askedSaid ? ` by ${names(asked)}` : ''}`);
      if (t && t.extraText) parts.push(button('data-act="act" data-which="extra"', esc(t.extraText)));
    }
    const c = p.checks || {};
    const saysChecks = !running && state && /^checks\b/.test(state.text);   // "checks 3/5" is the checks already
    if (count(c.total) && !saysChecks) {
      let s = `checks: ${count(c.passed)} of ${count(c.total)} passed`;
      if (count(c.failed)) s += `, ${count(c.failed)} failed`;
      if (count(c.running)) s += `, ${count(c.running)} running`;
      parts.push(s);
    }
    if (asked.length && !askedSaid) parts.push(`changes requested by ${names(asked)}`);
    if (approved.length) parts.push(`${names(approved)} approved`);
    return (parts.length ? `<div class="reviews">${parts.join(' · ')}</div>` : '')
      + (t && t.error ? `<div class="error">${esc(t.error)}</div>` : '');
  }

  const BADGE = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' };
  const DID = { APPROVED: 'approved', CHANGES_REQUESTED: 'requested changes', COMMENTED: 'reviewed', DISMISSED: 'reviewed' };

  /** A comment or a review: who and when, over its text, then its comments on lines of code. */
  function itemHtml(it, me, now) {
    const did = it.kind === 'comment' ? 'commented' : DID[it.state] || 'reviewed';
    const lines = (Array.isArray(it.lines) ? it.lines : []).filter(Boolean).map((l) => '<div class="code">'
      + `<div class="where">${esc(l.path)}${l.line != null ? ` line ${esc(l.line)}` : ''}</div>`
      + (text(l.bodyHtml) ? `<div class="md">${l.bodyHtml}</div>` : '') + '</div>').join('');
    return `<section class="item"><div class="by">${who(it.login, me)} ${did} ${esc(when(it.at, now))}</div>`
      + (text(it.bodyHtml) ? `<div class="md">${it.bodyHtml}</div>` : '') + lines + '</section>';
  }

  /** One PR, GitHub's page of it simplified: for reading, with the reason link, its chat and GitHub to click. */
  function pullHtml(body, now) {
    const b = body || {};
    const p = b.page || {};
    const me = b.login;
    const kind = p.state === 'MERGED' ? 'merged' : p.state === 'CLOSED' ? 'closed' : p.isDraft ? 'draft' : 'open';
    const commits = count(p.commits && p.commits.total);
    const verb = p.mergedBy ? `${who(p.mergedBy, me)} merged` : `${who(p.author, me)} ${same(p.author, me) ? 'want' : 'wants'} to merge`;
    const meta = `${verb} ${plural(commits, 'commit', 'commits')} into ${esc(p.base)} from ${esc(p.head)} · ${esc(ago(p.updatedAt, now))}`
      + ` · +${count(p.additions)} −${count(p.deletions)} in ${plural(count(p.changedFiles), 'file', 'files')}`;
    const heads = (Array.isArray(p.commits && p.commits.headlines) ? p.commits.headlines : []).slice(0, 3);
    const rest = commits - heads.length;
    const commitLine = !commits ? '' : `<div class="commits">○ ${plural(commits, 'commit', 'commits')}`
      + (heads.length ? `: ${heads.map((h) => esc(h)).join(' · ')}${rest > 0 ? ` · and ${rest} more` : ''}` : '') + '</div>';
    const description = text(p.bodyHtml) ? `<div class="md">${p.bodyHtml}</div>` : '<div class="md none">No description.</div>';
    const earlier = count(p.earlier)
      ? `<div class="earlier">${plural(count(p.earlier), 'earlier comment', 'earlier comments')} on GitHub</div>` : '';
    const timeline = (Array.isArray(p.timeline) ? p.timeline : []).filter(Boolean).map((it) => itemHtml(it, me, now)).join('');
    return topRow()
      + `<h1 class="ptitle">${esc(p.title)} <span class="num">#${esc(p.number)}</span></h1>`
      + `<div class="meta"><span class="badge ${kind}">${BADGE[kind]}</span> ${meta}</div>`
      + reviewLine(p, me, b.busy) + '<hr>'
      + `<section class="item"><div class="by">${who(p.author, me)} opened this ${esc(when(p.createdAt, now))}</div>${description}</section>`
      + commitLine + earlier + timeline + footerHtml(p.chat === true, 'chat');
  }

  const commitsTop = (rest) => '<div class="top">' + button('data-act="commits"', '← Commits') + (rest || '') + '</div>';

  /** One commit, GitHub's page of it simplified: its message, and its files with what each changed. */
  function commitHtml(body, now) {
    const b = body || {};
    const c = b.commit || {};
    const files = (Array.isArray(c.files) ? c.files : []).filter(Boolean);
    const total = Math.max(count(c.filesTotal), files.length);
    const rows = files.map((f) => `<div class="file"><span class="path">${esc(f.path)}</span>`
      + `<span class="counts">+${count(f.additions)} −${count(f.deletions)}</span></div>`);
    const left = total - files.length;   // with more pages of files on GitHub, that many and more, as the size says
    if (left > 0) rows.push(`<div class="line more" data-act="github" data-what="commit" role="button" tabindex="0">and ${left}${c.filesMore ? '+' : ''} more ${left === 1 ? 'file' : 'files'} on GitHub ↗</div>`);
    const top = commitsTop('<span class="fill"></span>'
      + (b.pr && Number.isInteger(b.pr.number) ? button(`data-act="pull" data-number="${esc(b.pr.number)}"`, `#${esc(b.pr.number)}`) + '<span class="sep">·</span>' : '')
      + button('data-act="github" data-what="commit"', 'Open on GitHub ↗'));
    return top + `<h1 class="ptitle">${esc(c.headline)} <span class="num">${esc(String(c.sha || '').slice(0, 7))}</span></h1>`
      + `<div class="meta">${author(c, b.login)} committed${b.branch ? ` to ${esc(b.branch)}` : ''} ${esc(ago(c.at, now))}`
      + ` · +${count(c.additions)} −${count(c.deletions)} in ${total}${c.filesMore ? '+' : ''} ${total === 1 ? 'file' : 'files'}</div>`
      + (c.rest ? `<pre class="message">${esc(c.rest)}</pre>` : '') + (rows.length ? `<div class="files">${rows.join('')}</div>` : '')
      + footerHtml(b.chat === true, 'commitChat');
  }

  /** What could not be read, in the list's place, with Try again; on a PR's or a commit's page, under its top row. */
  function errorHtml(error, number, sha) {
    const e = error || {};
    const message = esc(e.message || 'Something went wrong.').replace(/`([^`]+)`/g, '<code>$1</code>');
    const github = e.kind === 'sso' && typeof e.url === 'string' && /^https:\/\//i.test(e.url)
      ? ` <a class="link" href="${esc(e.url)}">Open on GitHub ↗</a>` : '';
    const top = typeof sha === 'string' ? commitsTop() : Number.isInteger(number) ? topRow() : '';
    return top + `<div class="problem"><span>${message}</span> ${button('data-act="refresh"', 'Try again')}${github}</div>`;
  }

  const WHICH = ['action', 'extra'];
  const WHAT = ['repo', 'pull', 'pulls', 'commits', 'commit'];
  const PLAIN = ['refresh', 'list', 'commits', 'chat', 'commitChat', 'permissions', 'search', 'central', 'checkout'];
  const COPYS = ['copy', 'addRecent', 'removeRecent', 'addToWindow', 'pullBranch', 'closePull'];   // of one copy, by its path
  const SHA = /^[0-9a-f]{7,40}$/;   // a commit's hash, as src/repoCommits.js's isSha
  const whole = (v) => (typeof v === 'string' && /^\d{1,10}$/.test(v) && Number(v) <= 2147483647 ? Number(v) : NaN);

  /**
   * What a click on an element with these data- attributes means to the host. A chooser speaks with its value: a branch
   * by name, or '' for Another branch…. A link (with an href, and no data-act) means nothing to it: VS Code opens it.
   */
  function clickMessage(dataset) {
    const d = dataset || {};
    const act = d.act;
    if (act === 'pull') { const n = whole(d.number); return n >= 1 ? { type: 'pull', number: n } : null; }
    if (act === 'commit') return typeof d.sha === 'string' && SHA.test(d.sha) ? { type: 'commit', sha: d.sha } : null;
    if (COPYS.includes(act)) return typeof d.path === 'string' && d.path ? { type: act, path: d.path } : null;
    if (act === 'branch') return typeof d.name !== 'string' ? null : d.name ? { type: 'branch', name: d.name } : { type: 'otherBranch' };
    if (act === 'act') return WHICH.includes(d.which) ? { type: 'act', which: d.which } : null;
    if (act === 'github') return WHAT.includes(d.what) ? { type: 'github', what: d.what } : null;
    if (act === 'retry') return { type: 'refresh' };   // the switches' Retry reads again, as the header's ⟳ does
    if (PLAIN.includes(act)) return { type: act };
    return null;
  }

  /** A switch or a Back on a Permissions page: the host sets or clears that row of the copy drawn (body.path). */
  function switchMessage(body, dataset) {
    const b = body || {};
    const d = dataset || {};
    if (b.kind === 'search' && b.view) {
      if (d.act === 'searchSet') return { type: 'searchSet', path: b.path, value: b.view.value !== true };
      if (d.act === 'searchBack' || d.act === 'build' || d.act === 'ignore') return { type: d.act, path: b.path };
      return null;
    }
    if (b.kind !== 'permissions' || !b.view) return null;
    if (typeof d.row === 'string' && d.row) {
      const s = switches.setMessage(b.view, d.row);   // null for a row the view does not have
      return s ? { ...s, path: b.path } : null;
    }
    if (typeof d.back === 'string' && d.back) return { type: 'back', row: d.back, path: b.path };
    return null;
  }

  // a copy's switches, or that the Agents part did not answer
  const permissionsHtml = (b) => (b.view ? switches.viewHtml(b.view, b.label, b.home === true, b.of, true)
    : switches.notRunningHtml(b.label, b.home === true, b.of, true));

  /**
   * The copy's index with Build again: the footer panel's columns when the Agents part gives its row (Sean, 2026-12-11:
   * "can we have sections and vectors, etc, on the main window tab?"), else its line, as an older Agents part sends.
   */
  function indexHtml(ix) {
    const again = button('data-act="build"', 'Build again');
    const r = ix && ix.row;
    if (!r || typeof r !== 'object') return `<div class="searchrow"><span>${esc(ix && ix.text)}</span> ${again}</div>`;
    const n = (x) => (typeof x === 'number' ? x.toLocaleString('en-US') : '—');
    const cols = [['files', n(r.files)], ['sections', n(r.sections)], ['with vectors', n(r.vectors)], ['search', esc(r.search)], ['state', esc(r.state)]];
    return `<div class="searchrow"><table><tr>${cols.map(([h]) => `<th>${h}</th>`).join('')}</tr>`
      + `<tr>${cols.map(([, c], i) => `<td${i < 3 ? ' class="n"' : ''}>${c}</td>`).join('')}</tr></table> ${again}</div>`;
  }

  /**
   * A copy's Search view (note 241): its switch with where the value comes from, the index line with Build again, and
   * what .codebaseignore leaves out. The Agents part not answering draws what Permissions does, with Retry.
   */
  function searchHtml(b) {
    const v = b.view;
    if (!v) return switches.notRunningHtml(b.label, false, 'copy', true);
    const own = v.from === 'copy';
    const where = own ? `this copy ${button('data-act="searchBack"', typeof v.back === 'string' && v.back ? `Back to ${esc(v.back)}` : 'Back')}`
      : (typeof v.place === 'string' && v.place ? `<span class="dim">from ${esc(v.place)}</span>` : '');
    const ig = v.ignore || {};
    const pats = Array.isArray(ig.patterns) ? ig.patterns : [];
    const left = pats.length === 1 && pats[0] === '*' ? 'everything (*)' : pats.length ? plural(pats.length, 'pattern', 'patterns') : 'none';
    return '<div class="switches search">'
      + (v.machine === false ? '<p class="dim">Codebase search is off on this machine: these settings are kept until it is on.</p>' : '')
      + `<div class="searchrow"><span>Search this copy</span><button type="button" class="sw ${v.value === true ? 'on' : 'off'}" role="switch" data-act="searchSet" aria-checked="${v.value === true ? 'true' : 'false'}" aria-label="Search this copy"><span class="knob"></span></button> ${where}</div>`
      + indexHtml(v.index)
      + `<div class="searchrow"><span>Left out by .codebaseignore: ${left}</span> ${button('data-act="ignore"', ig.exists === true ? 'Open' : 'Create')}</div></div>`;
  }

  function viewHtml(view, now, asking = null) {
    const b = view.body || {};
    const onPr = b.kind === 'pull' || b.kind === 'commit' || (b.kind === 'error' && (Number.isInteger(b.number) || typeof b.sha === 'string'));
    const main = b.kind === 'list' ? listHtml(b, now) : b.kind === 'pull' ? pullHtml(b, now) : b.kind === 'commits' ? commitsHtml(b, now)
      : b.kind === 'commit' ? commitHtml(b, now) : b.kind === 'error' ? errorHtml(b.error, b.number, b.sha) : b.kind === 'missing' ? missingHtml(b)
      : b.kind === 'permissions' ? permissionsHtml(b) : b.kind === 'search' ? searchHtml(b) : '<div class="empty">reading…</div>';
    return headerHtml(view.header, onPr, asking) + (view.links ? linksHtml(view.links) : '') + `<main>${main}</main>`;
  }

  const api = { footerHtml, esc, ago, headerHtml, linksHtml, listHtml, commitsHtml, missingHtml, pullHtml, commitHtml, reviewLine, errorHtml, clickMessage, switchMessage, viewHtml };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- in the webview ----
  const vscode = acquireVsCodeApi();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  const post = (m) => { if (m) vscode.postMessage(m); };

  // The view drawn last is drawn again when the branch chooser is left on Another branch….
  let last = null;
  let drawn = null;   // its HTML
  let asking = null;   // the copy Add to Window asks about, by its path, while its box is open

  // The Jira part's link rules, from the host (note 411): its projects' ticket keys in what GitHub's people wrote open the
  // ticket there, and a plain click on a link to its site's tickets (and pages, while it shows them) opens it there too,
  // going no further than the document. The helpers are the host's jiraLinks.js, written into the page.
  const jiraLinks = window.jiraLinks;
  let linkRules = { site: null, pages: false, projects: [] };
  jiraLinks.takeJiraClicks(document, () => linkRules, (m) => post(m));
  /** Link the keys in the title, the description and each comment (.md), and a commit's message (a pre, so its own root). */
  function linkKeys() {
    for (const el of root.querySelectorAll('.ptitle, .md, pre.message')) jiraLinks.linkTicketKeys(el, linkRules.projects, document, (key) => post({ type: 'openTicket', key }));
  }
  // The icon a new chat would open with, once the host says it (note 224; Sean, 2026-12-28), on the button of the page's
  // chat. The helper is the host's chatIcon.js, written into the page.
  let newChatIcon = null;
  function drawIcon() { const link = root.querySelector('.footer .link'); if (link) window.chatIcon.draw(link, newChatIcon); }
  /**
   * The folds of a PR's text (a bot's release notes, say), each with a name that the same fold has when the PR is read
   * again: its words, and which it is of those with the same words. They come shut (src/clean.js).
   */
  function folds() {
    const seen = new Map();
    return [...root.querySelectorAll('details')].map((el) => {
      const words = (el.querySelector('summary') || {}).textContent;
      seen.set(words, (seen.get(words) || 0) + 1);
      return { el, name: `${seen.get(words)} ${words}` };
    });
  }
  /**
   * What the host sends as the tab moves on, or reads again what it shows. A view with nothing changed is left as it
   * stands, unless `anew`, so that an open chooser, a selection and the focus stay; else what he unfolded in a PR's page
   * stays unfolded, and nothing of another page's, which comes after reading…. What Add to Window asks goes once the tab
   * shows another page, or has nothing to ask of that copy any more.
   */
  function draw(view, anew = false) {
    if (!view || !view.header || !view.body) return;
    if (!asksOf(view.header, asking) || JSON.stringify(view.want) !== JSON.stringify(last.want)) asking = null;
    last = view;
    const html = viewHtml(view, Date.now(), asking);
    if (html === drawn && !anew) { sayChat(''); return; }
    drawn = html;
    const had = focusIn(document.activeElement);
    const unfolded = folds().filter((f) => f.el.open).map((f) => f.name);
    root.innerHTML = html;
    for (const { el, name } of folds()) if (unfolded.includes(name)) el.open = true;
    linkKeys();
    drawIcon();
    focusOn(had);   // a redraw keeps the focus where it was
  }
  const ASKS = '.asks .delbox';
  /** What has the focus, to find it again: a switch, a button of the box Add to Window asks in, or that box. */
  function focusIn(el) {
    if (!el || !el.dataset) return null;
    if (el.dataset.row) return `[data-row="${CSS.escape(el.dataset.row)}"]`;
    return el.closest && el.closest('.delbox') ? (el.dataset.del ? `.asks [data-del="${el.dataset.del}"]` : ASKS) : null;
  }
  const focusOn = (sel) => { const el = sel && root.querySelector(sel); if (el) el.focus(); };

  // Add to Window asks in its box, which takes the focus; the box's button tells the host, and Cancel and Escape don't.
  // The box goes, the focus is on the button that opened it, and what was under it comes up under the mouse
  const answered = DB.oneClick(document);
  function ask(copy) { asking = copy; draw(last); focusOn(ASKS); }
  function answer(yes) {
    const copy = asking;
    asking = null;
    draw(last);
    focusOn('[data-act="addToWindow"]');
    if (yes) post({ type: 'addToWindow', path: copy });
  }

  /**
   * What the host says of the chat, beside its button until the next draw: put in its place alone, so that the page keeps
   * what he unfolded or selected in it.
   */
  function sayChat(text) { const note = root.querySelector('.chatnote'); if (note) note.textContent = text; }

  // what the host says with a view that the tab needs to come back on it (saved) is kept for after a reload
  window.addEventListener('message', (e) => { const m = e.data; if (m && m.type === 'draw') { vscode.setState(m.saved); draw(m.view); } else if (m && m.type === 'chatNote' && typeof m.text === 'string') sayChat(m.text);
    else if (m && m.type === 'linkRules' && m.rules && Array.isArray(m.rules.projects)) { linkRules = m.rules; linkKeys(); }
    else if (m && m.type === 'chatIcon') { newChatIcon = m.icon; drawIcon(); }
  });
  // What was clicked: an element with a data-act, or a link, which means nothing to the host (clickMessage). A link (in
  // PR text, https only: src/clean.js; or Open on GitHub ↗) is VS Code's to open: it opens any link clicked in a
  // webview, on the window, whether or not the page prevents the default, and in a trusted workspace without asking.
  // The host opening it too, with openExternal, opened it twice and asked first (2026-12-05).
  root.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('[data-act], [data-row], [data-back], [data-del], a[href]');
    if (!t || !root.contains(t)) return;
    if (t.tagName === 'SELECT') return;   // the chooser speaks on change
    if (t.dataset.del) { answered(); answer(t.dataset.del === 'go'); return; }
    if (t.dataset.act === 'addToWindow' && asksOf(last.header, t.dataset.path)) { ask(t.dataset.path); return; }
    post(switchMessage(last && last.body, t.dataset) || clickMessage(t.dataset));
  });
  root.addEventListener('change', (e) => {
    const s = e.target && e.target.closest && e.target.closest('select[data-act]');
    if (!s || !s.dataset) return;
    if (s.dataset.act === 'copy') post(clickMessage({ act: 'copy', path: s.value }));
    else if (s.dataset.act === 'branch') {
      post(clickMessage({ act: 'branch', name: s.value }));
      if (s.value === '') draw(last, true);   // Another branch…: the chooser shows the tab's branch until the host draws
    }
  });
  // a line is a button to the keyboard too; Escape is Cancel while Add to Window asks
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && asking !== null) { e.preventDefault(); answer(false); return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (!t || !t.matches || !t.matches('[role="button"][data-act]')) return;
    e.preventDefault();
    t.click();
  });
  post({ type: 'ready' });
})();
