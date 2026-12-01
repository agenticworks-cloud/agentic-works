'use strict';
// The rows of Agentic Works: Connections (note 110): what a part's answer may carry onto the page (cleanAnswer), and the
// page's rows made from the parts' answers, the Tools rows and the company file (pageRows). Pure: no vscode, and no clock
// but `now`. A part answers { rows: [Row] }; the page's host collects the answers, and anything a part sends that is not
// a field of Row (a token, a key, a code, file contents) stops here.
const path = require('node:path');

const STATES = ['connected', 'signedOut', 'offline', 'throttled', 'refused', 'unreachable', 'unchecked', 'checking', 'waiting'];
const LINES = {
  connected: 'Connected', signedOut: 'Signed out', offline: 'Offline, retrying', throttled: 'Throttled, retrying', refused: 'Refused',
  unreachable: "Can't reach", unchecked: 'Not checked yet', checking: 'Checking…', waiting: 'Waiting for a sign-in',
};
const MARKS = {
  connected: '✓', signedOut: '✗', refused: '✗', unreachable: '✗', notRunning: '✗',
  offline: '!', throttled: '!', unchecked: '!', waiting: '!', checking: '…',
};
const MARK_ORDER = ['✗', '!', '…', '✓'];   // worst first
const MAX_REASON = 300;
const MAX_ACCOUNTS = 20;
const MAX_NOTES = 5;
const AHEAD_MS = 60000;   // a time no later than a minute from now
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NAMES = { github: 'Sign in to GitHub', teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence', codex: 'Codex', claude: 'Connect Claude', tools: 'Connect your tools' };
const PART_NAMES = { agents: 'Agents', jira: 'Jira', teams: 'Teams', pullRequests: 'Pull Requests', repos: 'Repos' };
const ORDER_COMPANY = ['github', 'claude', 'tools', 'teams', 'jira', 'codex'];
const ORDER_AGENTIC_WORKS = ['claude', 'teams', 'jira', 'github', 'codex'];
const PART_OF = { claude: 'agents', codex: 'agents', teams: 'teams', jira: 'jira' };
const STOPPED = {
  teams: "The Teams view's chats and channels.",
  jira: 'The Jira and Confluence views, and the tickets and pages open in tabs.',
  pullRequests: 'The Pull Requests list.',
  repos: "Repos' GitHub rows.",
  claude: 'New messages in Claude tabs.',
  codex: 'New messages in Codex tabs.',
  tools: "Claude's use of these tools.",
};
const DOES = {
  github: 'Signs in with gh in your browser, then refreshes Pull Requests and Repos.',
  claude: "Connect Claude's ways in, as on Get started.",
  codex: "Runs Codex's login: Log In in your browser, or Device Code with a code.",
  tools: "Each tool's own button signs it in.",
  teams: "Opens Microsoft's sign-in in your browser. The row ticks once Teams is back.",
  jira: 'Signs in with your site, email and API token.',
};
// a GitHub account's own Sign In, by the way in
const ACCOUNT_DOES = { gh: DOES.github, vscode: "Opens VS Code's GitHub sign-in." };
const TOOL_STATES = { connected: 'connected', notConnected: 'signedOut', connecting: 'waiting', checking: 'checking', unknown: 'unchecked' };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// a row that says what it stopped: one neither connected nor unchecked (a working connection stopped nothing, and one
// not checked yet isn't known to have; note 110, call 40)
const lost = (state) => state !== 'connected' && state !== 'unchecked';
const cut = (s) => (s.length > MAX_REASON ? s.slice(0, MAX_REASON - 1) + '…' : s);
const text = (v) => (typeof v === 'string' && v ? cut(v) : '');
const known = (s) => (STATES.includes(s) ? s : 'unchecked');

// ---- a part's answer

function cleanTime(v, now) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= now + AHEAD_MS ? v : undefined;
}

function cleanAccount(a) {
  if (!isObject(a) || typeof a.login !== 'string' || !a.login || (a.via !== 'gh' && a.via !== 'vscode')) return null;
  const out = { login: cut(a.login), via: a.via, state: known(a.state) };
  if (text(a.reason)) out.reason = text(a.reason);
  return out;
}

function cleanRow(r, now) {
  if (!isObject(r) || typeof r.id !== 'string' || !r.id) return null;
  const out = { id: cut(r.id), state: known(r.state) };
  for (const k of ['who', 'reason', 'stopped']) if (text(r[k])) out[k] = text(r[k]);
  for (const k of ['since', 'asOf']) if (cleanTime(r[k], now) !== undefined) out[k] = r[k];
  if (Array.isArray(r.notes)) out.notes = r.notes.map(text).filter(Boolean).slice(0, MAX_NOTES);
  if (Array.isArray(r.accounts)) out.accounts = r.accounts.map(cleanAccount).filter(Boolean).slice(0, MAX_ACCOUNTS);
  return out;
}

/** The rows of a part's answer, each cut to Row's fields and sizes; anything but { rows: [...] } gives []. */
function cleanAnswer(raw, now) {
  if (!isObject(raw) || !Array.isArray(raw.rows)) return [];
  return raw.rows.map((r) => cleanRow(r, now)).filter(Boolean);
}

// ---- states, worst first

const rank = (state) => {
  const i = STATES.indexOf(state);
  return MARK_ORDER.indexOf(MARKS[state]) * 100 + (i < 0 ? 99 : i);
};
/** The worse of two states: by mark (✗, !, …, ✓), then the earlier in STATES. */
const worse = (a, b) => (rank(b) < rank(a) ? b : a);
const worst = (items) => items.reduce((w, x) => (w === null || rank(x.state) < rank(w.state) ? x : w), null);

// ---- times

const pad = (n) => String(n).padStart(2, '0');
/** `09:12`, or `28 Nov 09:12` on another day than `now`'s: 24-hour, local time. */
function clock(ms, now) {
  const d = new Date(ms);
  const t = new Date(now);
  const same = d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
  return `${same ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} `}${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const finite = (ms) => typeof ms === 'number' && Number.isFinite(ms);
/** `as of 09:12`, or `as of 28 Nov 09:12` on another day; '' with no time. */
const asOfText = (ms, now) => (finite(ms) ? `as of ${clock(ms, now)}` : '');

// ---- the page's rows

const sameFile = (a, b) => !!a && !!b && path.resolve(a) === path.resolve(b);
const dedupe = (list) => [...new Set(list)];

function joinAccounts(lists) {
  const byKey = new Map();
  for (const a of lists.flat()) {
    const key = `${a.via}\n${a.login}`;
    const had = byKey.get(key);
    if (!had || worse(had.state, a.state) !== had.state) byKey.set(key, a);
  }
  return [...byKey.values()].slice(0, MAX_ACCOUNTS);
}

// What a row shows, from the answers it is fed by. Each of the three builders returns
// { state, who?, reason?, since?, asOf?, stopped?, notes?, accounts? }.

function viewOf(id, answer, name) {
  if (!answer || answer.error === 'notRunning') return { state: 'notRunning', name };
  if (answer.error === 'timeout' || !answer.rows) return { state: 'unchecked', reason: `${name} didn't answer in time.` };
  return answer.rows.find((r) => r.id === id) || { state: 'unchecked' };
}

function githubView(answers, titles) {
  const parts = ['pullRequests', 'repos'].filter((p) => answers[p] !== undefined);
  const nameOf = (p) => titles[p] || PART_NAMES[p];
  const answered = parts.map((p) => answers[p].rows).filter(Boolean);
  const stopped = (parts.length ? parts : ['pullRequests', 'repos']).map((p) => STOPPED[p]).join(' ');
  if (!answered.length) {
    // the worse of the two errors (not running before a timeout), named by the first part that has it
    const bad = parts.find((p) => answers[p].error !== 'timeout') || parts[0] || 'repos';
    const name = nameOf(bad);
    if (!parts.length || answers[bad].error !== 'timeout') return { state: 'notRunning', name, stopped };
    return { state: 'unchecked', reason: `${name} didn't answer in time.`, stopped };
  }
  const rows = answered.flatMap((list) => list.filter((r) => r.id === 'github'));
  const accounts = joinAccounts(rows.map((r) => r.accounts || []));
  const sources = [...rows, ...accounts];
  const w = worst(sources);
  const own = dedupe(rows.map((r) => r.stopped).filter(Boolean)).join(' ');
  const times = rows.map((r) => r.asOf).filter(finite);
  return {
    state: w ? w.state : 'unchecked',
    who: dedupe(accounts.map((a) => a.login)).join(', ') || (rows.find((r) => r.who) || {}).who || '',
    reason: w ? w.reason || '' : '',
    since: (rows.find((r) => w && r.state === w.state && finite(r.since)) || {}).since,
    asOf: times.length ? Math.min(...times) : undefined,
    stopped: own || stopped,
    notes: dedupe(rows.flatMap((r) => r.notes || [])),
    accounts,
  };
}

function toolsView(tools) {
  const rows = (Array.isArray(tools) ? tools : []).filter(isObject).map((t) => ({ ...t, state: TOOL_STATES[t.state] || 'unchecked' }));
  const w = worst(rows);
  const times = rows.map((t) => t.checkedAt).filter(finite);
  return { state: w ? w.state : 'unchecked', reason: w ? text(w.reason) : '', asOf: times.length ? Math.min(...times) : undefined };
}

function lineOf(id, v) {
  if (v.state === 'notRunning') return `${v.name} isn't running.`;
  if (v.state === 'connected' && v.who) return id === 'claude' || id === 'codex' ? `Connected with ${v.who}` : `Signed in as ${v.who}`;
  return LINES[v.state];
}

/**
 * The page's rows, in Get started's order, for the rows `shown`. `answers` maps a part id to its answer as the host got
 * it: { rows }, { error: 'notRunning' } or { error: 'timeout' } (rows are cleaned here). `tools` are the Tools rows,
 * `tokenFiles` the parts' signIn.tokenFile.
 */
function pageRows({ company, shown, titles = {}, answers = {}, tools = [], tokenFiles = {}, now }) {
  const clean = {};
  for (const [part, a] of Object.entries(answers || {})) {
    clean[part] = isObject(a) && Array.isArray(a.rows) ? { rows: cleanAnswer(a, now) } : { error: isObject(a) && a.error === 'timeout' ? 'timeout' : 'notRunning' };
  }
  const names = { ...NAMES, claude: (company && company.steps && company.steps.gateway) || NAMES.claude, tools: (company && company.steps && company.steps.tools) || NAMES.tools };
  const title = (part) => (titles && titles[part]) || PART_NAMES[part];
  return (company ? ORDER_COMPANY : ORDER_AGENTIC_WORKS).filter((id) => shown && shown[id]).map((id) => {
    let v;
    let tool = null;
    if (id === 'github') {
      v = githubView(clean, { pullRequests: title('pullRequests'), repos: title('repos') });
    } else if (id === 'tools') {
      v = { ...toolsView(tools), stopped: STOPPED.tools };
    } else {
      const part = PART_OF[id];
      v = { ...viewOf(id, clean[part], title(part)) };
      if (!v.stopped) v.stopped = STOPPED[id];
      const file = tokenFiles && tokenFiles[id];
      tool = file ? (tools || []).find((t) => t && t.doneWhen && sameFile(t.doneWhen.file, file)) || null : null;
      if (tool) {
        const toolState = TOOL_STATES[tool.state] || 'unchecked';
        if (toolState !== v.state && v.state !== 'notRunning') v.notes = [...(v.notes || []).slice(0, MAX_NOTES - 1), `${tool.name}: ${LINES[toolState]}`];
      }
    }
    const does = id === 'teams' && tool
      ? `Refreshes Teams, then runs ${tool.name}'s sign-in if Teams is still signed out. Teams comes back once it has written its file.`
      : id === 'jira' && tool ? `Refreshes Jira, then runs ${tool.name}'s sign-in if Jira is still signed out.` : DOES[id];
    const line = lineOf(id, v);
    return {
      id,
      name: names[id],
      state: v.state,
      line,
      mark: MARKS[v.state],
      asOf: finite(v.asOf) ? v.asOf : null,
      asOfText: asOfText(v.asOf, now),
      since: finite(v.since) ? v.since : null,
      open: v.state !== 'connected',
      reason: v.reason || '',
      notes: v.notes || [],
      accounts: v.accounts || [],
      tool,
      details: { now: finite(v.since) ? `${line}, since ${clock(v.since, now)}` : line, why: v.reason || '', stopped: lost(v.state) ? v.stopped || '' : '', does },
    };
  });
}

module.exports = { STATES, LINES, ACCOUNT_DOES, cleanAnswer, pageRows, asOfText, clock };
