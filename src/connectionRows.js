'use strict';
// The rows of Agentic Works: Connections (note 110): what a part's answer may carry onto the page (cleanAnswer), and the
// page's rows made from the parts' answers, the Tools rows and the company file (pageRows). Pure: no vscode, and no clock
// but `now`. A part answers { rows: [Row] }; the page's host collects the answers, and anything a part sends that is not
// a field of Row (a token, a key, a code, file contents) stops here. Agents answers a row per profile (note 230),
// `profile:<id>`, which the page puts in Claude's place (an older Agents part's `claude` and `codex` rows show as before).
// With them it answers the groups of profiles (note 232), whose rows stand together.
const path = require('node:path');
const { meetsRequired, plainUrls } = require('./companySource');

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
const NAMES = { github: 'Sign in to GitHub', teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence', codex: 'Codex', claude: 'Connect Claude', tools: 'Connect your tools', companyFile: 'Company file' };
const PART_NAMES = { agents: 'Agents', jira: 'Jira', teams: 'Teams', pullRequests: 'Pull Requests', repos: 'Repos' };
// Get started's order (note 110, call 25): with a company file GitHub comes after Claude (note 821); the company
// file's own row, when a location is set, first (note 822)
const ORDER_COMPANY = ['companyFile', 'claude', 'github', 'tools', 'teams', 'jira', 'codex'];
const ORDER_AGENTIC_WORKS = ['companyFile', 'claude', 'teams', 'jira', 'github', 'codex'];
const PART_OF = { claude: 'agents', codex: 'agents', teams: 'teams', jira: 'jira' };
const STOPPED = {
  teams: "The Teams view's chats and channels.",
  jira: 'The Jira and Confluence views, and the tickets and pages open in tabs.',
  pullRequests: 'The Pull Requests list.',
  repos: "Repos' GitHub rows.",
  claude: 'New messages in Claude tabs.',
  codex: 'New messages in Codex tabs.',
  tools: "Claude's use of these tools.",
  companyFile: "The company's file this install reads its settings, tools and rules from.",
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
const GH_TOO_OLD = 'gh here is too old for Repos and the PRs tab, which need 2.40 or later. Update it.';
const TOOL_STATES = { connected: 'connected', notConnected: 'signedOut', connecting: 'waiting', checking: 'checking', unknown: 'unchecked' };
const PROFILE = 'profile:';   // a profile's row (note 230): `profile:<id>`
// what a profile row's button does, by its way: a sign-in's Sign In, ChatGPT's Log In (DOES.codex), and the others'
// Change… (under its own label, R65); the row with Connect Claude's control says what that does (DOES.claude)
const signInDoes = (where) => `Runs Claude Code's sign-in for this profile, in ${where}.`;
const NAME_ICON_DOES = "Opens this profile's name and icon, to change them.";
const LABELLED_DOES = "Opens this profile's name, icon and label, to change them.";   // a Claude sign-in's (note 232)
const CHANGE_DOES = "Opens this profile's form, to change it and check it.";
// a part's own sign-in (note 140): after the service has refused it, its file has no token
const KEPT = "Kept in VS Code's storage; the file has the next hour's token at most.";

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isProfile = (id) => typeof id === 'string' && id.startsWith(PROFILE);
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
  for (const k of ['who', 'reason', 'stopped', 'name', 'vendor', 'way']) if (text(r[k])) out[k] = text(r[k]);
  for (const k of ['company', 'walkthrough', 'removable']) if (typeof r[k] === 'boolean') out[k] = r[k];   // a profile's (note 230)
  for (const k of ['since', 'asOf']) if (cleanTime(r[k], now) !== undefined) out[k] = r[k];
  if (Array.isArray(r.notes)) out.notes = r.notes.map(text).filter(Boolean).slice(0, MAX_NOTES);
  if (Array.isArray(r.accounts)) out.accounts = r.accounts.map(cleanAccount).filter(Boolean).slice(0, MAX_ACCOUNTS);
  // what a group's account says of its use (note 232)
  if (isObject(r.use) && text(r.use.text)) out.use = { text: text(r.use.text), tone: r.use.tone === 'green' || r.use.tone === 'yellow' ? r.use.tone : '' };
  // and whether its Due date is on, and when its week resets, in words
  if (isObject(r.due)) out.due = { on: r.due.on === true, resets: text(r.due.resets) };
  return out;
}

// The groups of `raw` that can be drawn around `rows`: each of two or more of them, a row in the first group that names
// it. A key is never cut: a cut one names no group
function cleanGroups(raw, rows) {
  const ids = new Set(rows.map((r) => r.id)), keys = new Set(), taken = new Set(), out = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    if (!isObject(g) || typeof g.key !== 'string' || !g.key || g.key.length > MAX_REASON || keys.has(g.key) || !Array.isArray(g.ids)) continue;
    const own = dedupe(g.ids.filter((id) => ids.has(id) && !taken.has(id)));
    if (own.length < 2) continue;
    keys.add(g.key);
    for (const id of own) taken.add(id);
    out.push({ key: g.key, name: text(g.name), ids: own });
  }
  return out;
}

/** A part's answer, `{ rows, groups }`, each cut to its fields and sizes; anything but { rows: [...] } gives none. */
function cleanAnswer(raw, now) {
  if (!isObject(raw) || !Array.isArray(raw.rows)) return { rows: [], groups: [] };
  const rows = raw.rows.map((r) => cleanRow(r, now)).filter(Boolean);
  return { rows, groups: cleanGroups(raw.groups, rows) };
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
  return [...byKey.values()];
}

// The accounts to draw, from what the parts say of them (`told`) and those gh lists (`held`, by login; note 110, "GitHub
// accounts"): gh's in its own order, one no part has named yet as gh's check of it went, then the others. Where gh holds
// several, `role` tells the one it uses, its default, from those added to it
function accountLines(told, held) {
  const tells = held.size > 1 && [...held.values()].some((a) => a.active);
  const own = [...held.values()].map((a) => ({
    // gh says the same of a token GitHub refused and of a network that is down, so one it couldn't check isn't called signed out
    ...(told.find((t) => t.via === 'gh' && t.login === a.login) || { login: a.login, via: 'gh', state: a.signedIn ? 'connected' : 'unchecked' }),
    ...(tells && { role: a.active ? 'default' : 'added' }),
  }));
  return [...own, ...told.filter((t) => t.via !== 'gh' || !held.has(t.login))].slice(0, MAX_ACCOUNTS);
}

// What a row shows, from the answers it is fed by. Each of the three builders returns
// { state, who?, reason?, since?, asOf?, stopped?, notes?, accounts? }.

function viewOf(id, answer, name) {
  if (!answer || answer.error === 'notRunning') return { state: 'notRunning', name };
  if (answer.error === 'timeout' || !answer.rows) return { state: 'unchecked', reason: `${name} didn't answer in time.` };
  return answer.rows.find((r) => r.id === id) || { state: 'unchecked' };
}

function githubView(answers, titles, ghAccounts) {
  const parts = ['pullRequests', 'repos'].filter((p) => answers[p] !== undefined);
  const nameOf = (p) => titles[p] || PART_NAMES[p];
  const answered = parts.map((p) => answers[p].rows).filter(Boolean);
  const stopped = (parts.length ? parts : ['pullRequests', 'repos']).map((p) => STOPPED[p]).join(' ');
  // the one account of a gh from before 2.40 is none to draw: the parts can't read it, nor have its token by name
  const old = (ghAccounts || []).some((a) => a.old), held = new Map(old ? [] : (ghAccounts || []).map((a) => [a.login, a]));
  if (!answered.length) {
    // the worse of the two errors (not running before a timeout), named by the first part that has it
    const bad = parts.find((p) => answers[p].error !== 'timeout') || parts[0] || 'repos';
    const name = nameOf(bad);
    if (!parts.length || answers[bad].error !== 'timeout') return { state: 'notRunning', name, stopped };
    return { state: 'unchecked', reason: `${name} didn't answer in time.`, stopped, accounts: accountLines([], held) };
  }
  const rows = answered.flatMap((list) => list.filter((r) => r.id === 'github'));
  // While gh lists any account, one it doesn't list is gone, whatever a part that read gh before still says of it; and with
  // it the part's own state, where that was this account's (Repos' is its worst account's). gh not read, or with none: the
  // parts' word stands
  const gone = (a) => a.via === 'gh' && held.size > 0 && !held.has(a.login);
  const told = joinAccounts(rows.map((r) => r.accounts || [])).filter((a) => !gone(a));
  const accounts = accountLines(told, held);
  const w = worst([...rows.filter((r) => !(r.accounts || []).some((a) => gone(a) && a.state === r.state)), ...told]);
  const unseen = old && rows.some((r) => r.state === 'signedOut' && !(r.accounts || []).length);   // by a part, though gh has one
  const own = dedupe(rows.map((r) => r.stopped).filter(Boolean)).join(' ');
  const times = rows.map((r) => r.asOf).filter(finite);
  return {
    state: w ? w.state : 'unchecked',
    who: dedupe(accounts.filter((a) => a.state === 'connected').map((a) => a.login)).join(', ') || (rows.find((r) => r.who) || {}).who || '',
    reason: unseen ? GH_TOO_OLD : w ? w.reason || '' : '',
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

// "Connected with" a way in (today's claude and codex rows, and a profile's but a sign-in's or ChatGPT's), "Signed in
// with" ChatGPT (its who is the service: Agents knows no account there, R65), else "Signed in as" an account
function lineOf(id, v) {
  if (id === 'companyFile' && v.line) return v.line;   // its line says its version, or why not (companyFileView)
  if (v.state === 'notRunning') return `${v.name} isn't running.`;
  if (v.state !== 'connected' || !v.who) return LINES[v.state];
  if (isProfile(id) && v.way === 'chatgpt') return `Signed in with ${v.who}`;
  const connectedWith = isProfile(id) ? v.way !== 'signIn' : id === 'claude' || id === 'codex';
  return connectedWith ? `Connected with ${v.who}` : `Signed in as ${v.who}`;
}

// the company's file (note 822): `sync` is Agentic Works' companySync ({ state, version, reason, required }), `source` the
// agenticWorks.companySource location. A web address shows without its query and fragment (they may carry a key:
// plainUrls, src/companySource.js, which the output channel's lines go through too).
function placeOf(source) {
  const s = String(source || '').trim();
  if (/^https?:\/\//i.test(s)) {
    try { return new URL(s).host; } catch (_) { return plainUrls(s); }
  }
  return path.basename(s.replace(/[?#].*$/, '')) || s;
}
function companyFileView(source, sync) {
  const x = isObject(sync) ? sync : {};
  const version = Number.isInteger(x.version) ? x.version : null;
  const reason = cut(plainUrls(x.reason));
  const required = typeof x.required === 'string' ? x.required.trim() : '';
  const behind = version !== null && !!required && !meetsRequired(version, required);
  const notes = behind ? [`version ${version}; the company asks for ${required}`] : [];
  const stopped = "The company's file isn't read from its location; the copy there is, if any, stays in use.";
  if (x.state === 'pending') return { state: 'checking', line: `checking ${placeOf(source)}`, notes };
  if (x.state === 'unreachable') {
    return { state: 'unreachable', line: `${reason || "can't reach it"}; ${version !== null ? `using version ${version}` : 'individual mode'}`, stopped, notes };
  }
  if ((x.state === 'current' || x.state === 'updated') && version !== null) return { state: 'connected', line: `version ${version}`, notes };
  return { state: 'unchecked', notes };
}

// Claude's place, by Agents' answer (R64): its profiles' rows, in its order, once it has answered with no row of today's
// (`claude`, `codex`), and none at all included; else null, and the place shows today's claude and codex rows: Agents
// not running, not answered yet or not in time, or an older Agents part
function profileRows(answer) {
  if (!answer || !answer.rows || answer.pending || answer.rows.some((r) => r.id === 'claude' || r.id === 'codex')) return null;
  return answer.rows.filter((r) => isProfile(r.id));
}

// the profiles' rows with each group's together, in the order of its `ids`, where the topmost of them stood
function together(profiles, groups) {
  const byId = new Map(profiles.map((r) => [r.id, r]));
  const groupOf = new Map(groups.flatMap((g) => g.ids.map((id) => [id, g]))), placed = new Set();
  return profiles.flatMap((r) => {
    const g = groupOf.get(r.id);
    if (!g) return [r];
    if (placed.has(g)) return [];
    placed.add(g);
    return g.ids.map((id) => byId.get(id));
  });
}

/**
 * The groups the page draws a box for, `[{ key, name, ids }]`: those of Agents' answer whose rows are among
 * `rows` (pageRows'), so none while Claude's place shows today's rows or isn't shown.
 */
function pageGroups(rows, answer) {
  return cleanGroups(answer && answer.groups, rows.filter((r) => isProfile(r.id)));
}

/**
 * The page's rows, in Get started's order, for the rows `shown`. `answers` maps a part id to its answer as the host got
 * it: { rows }, { error: 'notRunning' } or { error: 'timeout' }, or { rows: [], pending: true } while it hasn't answered
 * yet (rows are cleaned here). `tools` are the Tools rows, `tokenFiles` the parts' signIn.tokenFile, and `keptFiles`
 * the tools' files whose sign-in is in VS Code's storage: the row of a part that reads one says so (note 140).
 * `ghAccounts` are gh's (src/ghAccounts.js), with `old` on that of a gh from before 2.40, null while they aren't known:
 * the GitHub row's accounts go by them. Claude's place holds Agents' profile rows when it answers them, and Codex's
 * place then goes (note 230). The one row with Connect Claude's control is marked here (connectClaude), for the page and
 * the host's gate alike. `takesCode`: a Claude sign-in runs in the browser VS Code is in, not in a terminal
 * (signInActions.js, note 230).
 */
function pageRows({ company, shown, titles = {}, answers = {}, tools = [], tokenFiles = {}, keptFiles = [], companyFile = null, takesCode = false, ghAccounts = null, now }) {
  const clean = {};
  for (const [part, a] of Object.entries(answers || {})) {
    clean[part] = isObject(a) && Array.isArray(a.rows) ? { ...cleanAnswer(a, now), pending: a.pending === true } : { error: isObject(a) && a.error === 'timeout' ? 'timeout' : 'notRunning' };
  }
  const names = { ...NAMES, claude: (company && company.steps && company.steps.gateway) || NAMES.claude, tools: (company && company.steps && company.steps.tools) || NAMES.tools };
  const title = (part) => (titles && titles[part]) || PART_NAMES[part];
  // Claude's place: Agents' profile rows, else today's claude row (R64); and the row with Connect Claude's control: the
  // first profile marked as the walkthrough's, none while none is, or today's claude row whenever that shows
  const profiles = shown && shown.claude ? profileRows(clean.agents) : null;
  const marked = profiles && profiles.find((r) => r.walkthrough === true);
  const holder = profiles ? (marked ? marked.id : null) : 'claude';

  // a row as the page has it, from what it shows (v) and what its button does (`what`: { does }, or a Change… row's
  // { change })
  const pageRow = (id, name, v, what, tool = null) => {
    const line = lineOf(id, v);
    return {
      id,
      name,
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
      connectClaude: id === holder,
      details: { now: finite(v.since) ? `${line}, since ${clock(v.since, now)}` : line, why: v.reason || '', stopped: lost(v.state) ? v.stopped || '' : '', ...what },
    };
  };

  // one of Get started's rows
  const stepRow = (id) => {
    let v;
    let tool = null;
    if (id === 'companyFile') {
      v = companyFileView(companyFile && companyFile.source, companyFile && companyFile.sync);
    } else if (id === 'github') {
      v = githubView(clean, { pullRequests: title('pullRequests'), repos: title('repos') }, ghAccounts);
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
    const isKept = tool && keptFiles.some((f) => sameFile(f, tool.doneWhen.file));
    return pageRow(id, names[id], v, { does, ...(isKept && { kept: KEPT }) }, tool);
  };

  // a profile's row (note 230): its own name, its way's state as Agents says it, and what it stopped, else its vendor's
  // tabs; and the profile's vendor and way, and whether it is the company's, the walkthrough's and removable. The
  // company's sign-in profile is locked (note 821): its Sign In, and no Change…
  const profileRow = (r) => {
    const vendor = r.vendor === 'claude' || r.vendor === 'codex' ? r.vendor : '';
    const v = { ...r, stopped: r.stopped || (vendor && STOPPED[vendor]) || '' };
    const named = r.way === 'signIn' ? LABELLED_DOES : NAME_ICON_DOES;
    const what = r.id === holder ? { does: DOES.claude, ...(r.company === true ? {} : { change: named }) }
      : r.way === 'signIn' ? { does: signInDoes(takesCode ? 'your browser' : 'a terminal'), ...(r.company === true ? {} : { change: named }) }
        : r.way === 'chatgpt' ? { does: DOES.codex, change: NAME_ICON_DOES } : { change: CHANGE_DOES };
    return { ...pageRow(r.id, r.name || r.id, v, what), vendor: r.vendor || '', way: r.way || '', company: r.company === true, walkthrough: r.walkthrough === true, removable: r.removable === true, use: r.use || null, due: r.due || null };
  };
  const ordered = profiles && together(profiles, cleanGroups(clean.agents.groups, profiles));

  return (company ? ORDER_COMPANY : ORDER_AGENTIC_WORKS)
    .filter((id) => shown && shown[id] && !(profiles && id === 'codex'))
    .flatMap((id) => (id === 'claude' && profiles ? ordered.map((r) => profileRow(r)) : [stepRow(id)]));
}

/**
 * Where the page puts "＋ Add a profile…" among `rows` (pageRows', for the same company file and rows shown): after the
 * last profile row or, while Agents answers none yet, in Claude's place; null while Claude's place shows today's claude
 * row (Agents not running, not answered yet or not in time, an older part) or isn't shown (Agents off).
 */
function addAt(rows, { company, shown }) {
  const last = rows.map((r) => isProfile(r.id)).lastIndexOf(true);
  if (last >= 0) return last + 1;
  if (!shown || !shown.claude || rows.some((r) => r.id === 'claude')) return null;
  const order = company ? ORDER_COMPANY : ORDER_AGENTIC_WORKS;
  const before = order.slice(0, order.indexOf('claude'));
  return rows.filter((r) => before.includes(r.id)).length;
}

module.exports = { STATES, LINES, ACCOUNT_DOES, PROFILE, cleanAnswer, pageRows, pageGroups, addAt, asOfText, clock, lineOf };
