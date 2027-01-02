'use strict';
// The PRs part's answers for a repo's tab (note 520, "The list" and "The PR page"): a repo's open PRs and one PR's
// page, read with the account the Repos part names, with the panel's own line and link for a PR the panel tracks.
// Each answer is plain data, checked before anything is read, and none of them throws. The text in a page is GitHub's,
// handed over as data: the Repos part cleans it before any of it is drawn.
const { rowState } = require('./model');
const { prChatSpec } = require('./handoff');

const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const ACCOUNT = /^[A-Za-z0-9][A-Za-z0-9-]*$/;   // a GitHub login, which never begins with "-" (nor reads as an option to gh)
const MAX_NUMBER = 2147483647;
const KEPT_READ = 200;   // what GitHub said of the PRs read in this window, for their chats

/**
 * A branch name git accepts, by the rule the Repos part keeps too, in parts/repos/src/branchStore.js (the same rule:
 * parts share no code).
 */
function isBranch(b) {
  if (typeof b !== 'string' || b.length < 1 || b.length > 255) return false;
  if (/[ \x00-\x1f\x7f~^:?*[\\]/.test(b) || b.includes('..') || b.includes('@{') || b.includes('//')) return false;
  if (b.startsWith('-') || b.startsWith('/') || b.endsWith('/') || b.endsWith('.')) return false;
  return b.split('/').every((part) => !part.startsWith('.') && !part.endsWith('.lock'));
}

const isRepo = (r) => typeof r === 'string' && REPO.test(r);
const isAccount = (a) => typeof a === 'string' && ACCOUNT.test(a);
const isNumber = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER;
const badSpec = () => ({ ok: false, error: { kind: 'other', message: 'That repo, PR number or account cannot be on GitHub.' } });
const failed = (e) => ({ ok: false, error: { kind: 'other', message: String((e && e.message) || e) } });
const noLogin = (account) => ({ kind: 'noLogin', message: `PRs are read with gh. Sign in with \`gh auth login\` as ${account}.` });

/**
 * GitHub works out whether a PR can merge in the background, and says UNKNOWN until it has: for a while after the
 * base branch moves, say. What the line says then is about to change (note 520, "When it is read").
 */
const unsettled = (pr) => pr.mergeable === 'UNKNOWN' || pr.mergeState === 'UNKNOWN';

/** A PR's line as plain words: the panel's, with its `merge` link read as `can merge`; `settling` while GitHub works. */
function lineOf(pr) {
  const s = rowState(pr);
  const line = { text: s.rule === 9 ? 'can merge' : s.text, dot: s.dot };
  if (unsettled(pr)) line.settling = true;
  return line;
}

/** What went wrong, in the words the tab shows (note 520, "The list"). */
function errorOf(e, account, now) {
  const kind = e && e.kind;
  const message = String((e && e.message) || e);
  if (kind === 'auth') return noLogin(account);
  if (kind === 'sso' && e.ssoUrl) return { kind: 'sso', message, url: e.ssoUrl };
  if (kind === 'rate' || kind === 'throttle') {
    if (!(Number.isFinite(e.retryAfterMs) && e.retryAfterMs >= 0)) return { kind: 'rate', message: 'GitHub\'s limit is used up; try again later.' };
    const at = new Date(now() + e.retryAfterMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return { kind: 'rate', message: `GitHub's limit is used up; it resets at ${at}.` };
  }
  if (kind === 'offline') return { kind: 'other', message: `GitHub could not be reached (${message}).` };
  return { kind: 'other', message };
}

function countChecks(list) {
  const checks = Array.isArray(list) ? list.filter(Boolean) : [];
  const n = (state) => checks.filter((c) => c.state === state).length;
  return { total: checks.length, passed: n('success'), failed: n('failure'), running: n('pending') };
}

/** Who approved or asked for changes: each login's latest such review, in the order of those reviews. */
function reviewersOf(states) {
  const latest = new Map();
  for (const s of Array.isArray(states) ? states : []) {
    if (!s || (s.state !== 'APPROVED' && s.state !== 'CHANGES_REQUESTED')) continue;
    latest.delete(s.login);
    latest.set(s.login, s.state);
  }
  return [...latest].map(([login, state]) => ({ login, state }));
}

function createRepoView({ client, tokenFor, tracker, panel, handoff, origins = null, logins = () => [], now = Date.now, hide = (t) => t }) {
  // 'owner/name#n' in lower case -> what GitHub said when the PR was last read: its address, as Perch finds a chat by the
  // address as GitHub writes it, which a repo's own spelling of its name may not match; the title its chat's words name;
  // its author, and the account that read it, for whose it is
  const seen = new Map();
  const keyOf = (repo, number) => `${repo.toLowerCase()}#${number}`;
  function remember(repo, number, { url, title, author }, account) {
    const k = keyOf(repo, number);
    seen.delete(k);   // read again, it is the newest
    seen.set(k, { url, title, author, account });
    if (seen.size > KEPT_READ) seen.delete(seen.keys().next().value);
  }
  /** Whether a PR read here is the user's own: its author is a login of gh's, or the account that read it. */
  const isHis = ({ author, account }) => typeof author === 'string' && [account, ...logins()].some((l) => l.toLowerCase() === author.toLowerCase());

  /** The panel's row for this PR, its address matched without case, or null. */
  function rowOf(repo, number) {
    const want = `https://github.com/${repo}/pull/${number}`.toLowerCase();
    return tracker.rows().find((r) => typeof r.pr.url === 'string' && r.pr.url.toLowerCase() === want) || null;
  }

  async function canOpenChats() {
    try { return !!(handoff.canOpenItemChats && (await handoff.canOpenItemChats())); } catch (_) { return false; }
  }

  /** `fn(token)`'s answer as { ok, value }, or what went wrong; without a token from gh nothing is read. */
  async function read(account, fn) {
    let token = null;
    try { token = await tokenFor(account); } catch (_) { token = null; }
    if (!token) return { ok: false, error: noLogin(account) };
    try { return { ok: true, value: await fn(token) }; } catch (e) { return { ok: false, error: errorOf(e, account, now) }; }
  }

  async function repoPulls(spec) {
    try {
      if (!spec || !isRepo(spec.repo) || !isAccount(spec.account)) return badSpec();
      if (spec.base !== undefined && !isBranch(spec.base)) return badSpec();
      const [owner, name] = spec.repo.split('/');
      const asked = spec.base === undefined ? { owner, name } : { owner, name, base: spec.base };
      const r = await read(spec.account, (token) => client.repoPulls(token, asked));
      if (!r.ok) return r;
      const prs = r.value && Array.isArray(r.value.prs) ? r.value.prs.filter(Boolean) : [];
      return {
        ok: true,
        pulls: prs.map((p) => ({ number: p.number, title: p.title, author: p.author, updatedAt: p.updatedAt, url: p.url, state: lineOf(p) })),
        total: (r.value && Number.isFinite(r.value.total) && r.value.total) || prs.length,
      };
    } catch (e) { return failed(e); }
  }

  async function repoBases(spec) {
    try {
      if (!spec || !isRepo(spec.repo) || !isAccount(spec.account)) return badSpec();
      const [owner, name] = spec.repo.split('/');
      const r = await read(spec.account, (token) => client.repoBases(token, { owner, name }));
      if (!r.ok) return r;
      const all = r.value && Array.isArray(r.value.bases) ? r.value.bases : [];
      const bases = all.filter((b) => b && isBranch(b.name)).map((b) => ({ name: b.name, count: b.count }));
      return { ok: true, bases, total: (r.value && Number.isFinite(r.value.total) && r.value.total) || 0 };
    } catch (e) { return failed(e); }
  }

  async function pullPage(spec) {
    try {
      if (!spec || !isRepo(spec.repo) || !isNumber(spec.number) || !isAccount(spec.account)) return badSpec();
      const { repo, number, account } = spec;
      const [owner, name] = repo.split('/');
      const r = await read(account, (token) => client.pullPage(token, { owner, name, number }));
      if (!r.ok) return r;
      const raw = r.value;
      if (!raw) return { ok: false, error: { kind: 'other', message: `${repo} has no PR #${number}.` } };
      remember(repo, number, raw, account);
      const open = raw.state === 'OPEN';
      const row = open ? rowOf(repo, number) : null;
      const tracked = row ? panel.renderRow(row) : null;
      // the raw lists are counted here; the PR's own record of its chat stays here: the tab asks Perch whether there is one
      const { checks, reviews, reviewStates, origin, ...rest } = raw;
      return {
        ok: true,
        page: {
          ...rest,
          checks: countChecks(checks),
          reviewers: reviewersOf(reviewStates),
          line: open ? lineOf(raw) : null,
          tracked: tracked && {
            text: tracked.text, dot: tracked.dot, actionKind: tracked.actionKind, extraText: tracked.extraText,
            busy: tracked.busy, busyText: tracked.busyText, error: tracked.error, ...(unsettled(row.pr) ? { settling: true } : {}),
          },
          chat: await canOpenChats(),
        },
      };
    } catch (e) { return failed(e); }
  }

  /**
   * The panel's own link for a PR it tracks (`action` or `extra`), run only while the panel's row still shows what the
   * tab drew: `expect` is the reason link's kind and words, or the second link's words (note 520, call 52). The row may
   * have moved on since the tab was drawn, and a click never runs a link nobody saw. False for any other PR, a link
   * that has changed, or nothing to do.
   */
  async function pullAct(spec) {
    try {
      if (!spec || !isRepo(spec.repo) || !isNumber(spec.number) || (spec.which !== 'action' && spec.which !== 'extra')) return false;
      const e = spec.expect;
      if (!e || typeof e !== 'object') return false;
      const row = rowOf(spec.repo, spec.number);
      if (!row) return false;
      const now = panel.renderRow(row);
      const same = spec.which === 'action' ? now.actionKind === e.kind && now.text === e.text : now.extraText === e.text;
      if (!same) return false;
      return (await panel.act(row.pr.url, spec.which)) === true;
    } catch (_) { return false; }
  }

  /**
   * The PR's one chat, through the Agents part, which also finds the chat that made it. The row's own record of that
   * chat goes along. A PR another person or a bot opened is said to be theirs: no chat of his made it, so Perch looks for
   * none (its search reads every chat of the last 30 days). Who asks may know more of a PR that neither the panel nor a
   * page here has read, as the Repos side bar's rows do (note 512): its `title`, and `mine` false for another's. Perch's
   * answer ({ result, window?, inFront? }), or { result: 'none' }. Never the browser.
   */
  async function openPullChat(spec) {
    try {
      if (!spec || !isRepo(spec.repo) || !isNumber(spec.number) || !handoff.openItemChat) return { result: 'none' };
      const row = rowOf(spec.repo, spec.number), was = seen.get(keyOf(spec.repo, spec.number));
      const url = row ? row.pr.url : was ? was.url : `https://github.com/${spec.repo}/pull/${spec.number}`;
      const origin = row ? row.pr.origin || (origins && origins.get(url)) || null : null;
      const title = row ? row.pr.title : was ? was.title : typeof spec.title === 'string' ? spec.title : '';
      const r = await handoff.openItemChat(prChatSpec({
        repo: spec.repo, number: spec.number, title: title || '', url, origin, hide, dir: typeof spec.dir === 'string' ? spec.dir : undefined,
        mine: !!row || (was ? isHis(was) : spec.mine !== false),   // the panel's rows are his, by whatever name; one not read here may be
      }));
      return r && typeof r.result === 'string' ? r : { result: 'none' };
    } catch (_) { return { result: 'none' }; }
  }

  return { repoPulls, repoBases, pullPage, pullAct, openPullChat };
}

module.exports = { createRepoView };
