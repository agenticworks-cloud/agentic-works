'use strict';
// The page of Agentic Works: Connections (note 110), in Get started's look: one column of rows, one for each connection,
// and beside them (under them in a narrow window) the details of the row last selected. A row has its mark, its name and,
// on the right, its line with the time it is as of, dimmed. A row not connected is open, a connected one closed, and a click
// on a name opens or closes it; what was toggled by hand stands across states. An open row shows its reason and notes
// as text, and its controls: GitHub, Claude, Teams and Jira build the sign-in controls of src/signInControls.js, the tools
// row its list (src/toolsRows.js), Codex its Log In and Device Code, and GitHub its accounts, a line each with its Sign In.
// A row for a part that isn't running has no buttons. This page draws only the page; the host (Task 11) sends the state,
// answers the messages and holds no page code. Every word of a part (a reason, a note, a name, a login) is drawn as text,
// never as HTML and never as a link; the one link the page holds is the Jira form's, which goes to the host.
//
// Host to page: state {state}, state = { title, checkedAt, checkedText, checking, rows: [PageRow] (src/connectionRows.js),
//   pick (the row the page was opened at, which starts open) and pickSeq (a number that goes up with each new open at a
//   row: when it changes, pick is selected and opened, whatever the user did before), controls: { claude, github, teams, jira } (what
//   src/signInActions.js shows), tools: [tools rows] }; agents {replies, of} or agents {error} and jira {error}, handed to
//   the Claude and Jira controls as Get started hands them.
// Page to host: ready; checkAll; select {row}; codexLogin {device}; githubAccount {login, via}; openLink {url}; the
//   sign-in controls' messages (src/signInControls.js); tool {message} (a tools row's). No VS Code dependency.

const { TOOLS_ROWS_CSS, toolsRowsScript } = require('./toolsRows');
const { STEP_PAGE_CSS, pageHelpersScript, signInControlsScript, JIRA_TOKEN_PAGE } = require('./signInControls');
const { ACCOUNT_DOES, LINES } = require('./connectionRows');

const PAGE_CSS = `  .top { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; margin: 0 0 12px; }
  .top h1 { margin: 0; }
  .step .mark { width: 1.2em; text-align: center; }
  .step .mark.connected { color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
  .step .mark.signedOut, .step .mark.refused, .step .mark.unreachable, .step .mark.notRunning { color: var(--vscode-errorForeground); }
  .step .line { font-weight: normal; }
  .step .asOf { font-size: 0.85em; font-weight: normal; color: var(--vscode-descriptionForeground); }
  .accounts { margin-top: 8px; }
  .account { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin-top: 6px; }
  .details h3 { margin: 12px 0 2px; }
  .details .detailsText p { margin: 2px 0; }
`;

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
// ACCOUNT_DOES and LINES come from src/connectionRows.js: what each way in's Sign In does, and the line of each state.
function Connections(vscode, ToolsList, SignInControls, JIRA_TOKEN_PAGE, ACCOUNT_DOES, LINES) {
  const post = (m) => vscode.postMessage(m);
  const { el, button, row, toolPost } = PageHelpers(post);
  const signIn = SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE, { notNow: false });   // no steps to put aside (call 50)
  const CONTROLS = ['github', 'claude', 'teams', 'jira'];   // the rows built from SignInControls
  const LABELS = [['now', 'Now'], ['why', 'Why'], ['stopped', 'What it stopped'], ['does', 'What Sign In does']];

  let state = null, rows = [], selected = null, checking = false, pickSeq;
  const views = new Map();     // row id → { root, body, ... }, kept across states
  const toggled = new Map();   // row id → open, for a row the user opened or closed
  const text = (v) => (typeof v === 'string' ? v : '');
  const isOpen = (r) => (toggled.has(r.id) ? toggled.get(r.id) : !!r.open || r.id === state.pick);

  // ---- the header
  const title = document.querySelector('h1');
  const checked = document.getElementById('checked');
  const checkAll = button('Check all', '', () => { checking = true; paintCheck(); post({ type: 'checkAll' }); });
  document.getElementById('top').appendChild(checkAll);
  function paintCheck() { checkAll.textContent = checking ? 'Checking all…' : 'Check all'; checkAll.disabled = checking; }

  // ---- the rows
  function make(id) {
    const v = { id, root: el('section', 'step'), asked: false, shape: '', notesKey: '', accountsKey: '' };
    v.root.dataset.id = id;
    const head = el('h2', 'head');
    v.mark = el('span', 'mark');
    v.name = el('span', 'name');
    v.name.tabIndex = 0;
    v.name.setAttribute('role', 'button');
    v.line = el('span', 'line');
    v.asOf = el('span', 'asOf');
    head.append(v.mark, v.name, v.line, v.asOf);
    v.body = el('div', 'body');
    v.root.append(head, v.body);
    v.reason = el('p');
    v.notes = el('div');
    v.accounts = el('div', 'accounts');
    if (CONTROLS.includes(id)) { v.control = el('div'); v.ctl = signIn.build(id, v.control); }
    if (id === 'tools') { v.control = el('div', 'tools'); v.tools = ToolsList(v.control, toolPost); }
    if (id === 'codex') {
      v.control = row(button('Log In', '', () => post({ type: 'codexLogin', device: false })),
        button('Device Code', 'secondary', () => post({ type: 'codexLogin', device: true })));
    }
    const toggle = () => { toggled.set(id, !isOpen(views.get(id).row)); selected = id; post({ type: 'select', row: id }); paintOpen(); paintDetails(); };
    v.name.addEventListener('click', toggle);
    v.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    return v;
  }

  function update(v, r) {
    v.row = r;
    const running = r.state !== 'notRunning';
    v.name.textContent = text(r.name) || r.id;
    v.mark.textContent = text(r.mark);
    v.mark.className = 'mark ' + text(r.state);
    v.line.textContent = text(r.line);
    v.asOf.textContent = text(r.asOfText);
    v.asOf.hidden = !v.asOf.textContent;
    v.reason.textContent = text(r.reason);
    v.reason.hidden = !v.reason.textContent;
    // the notes and the accounts are drawn again only when they changed: a box being typed in keeps its place
    const notes = (Array.isArray(r.notes) ? r.notes : []).filter((n) => typeof n === 'string' && n);
    if (JSON.stringify(notes) !== v.notesKey) {
      v.notesKey = JSON.stringify(notes);
      v.notes.replaceChildren(...notes.map((n) => el('p', 'muted', n)));
    }
    const accounts = r.id === 'github' && Array.isArray(r.accounts) ? r.accounts.filter((a) => a && typeof a === 'object') : [];
    if (JSON.stringify([accounts, running]) !== v.accountsKey) {
      v.accountsKey = JSON.stringify([accounts, running]);
      v.accounts.replaceChildren(...accounts.map((a) => {
        const line = el('div', 'account');
        line.append(el('span', 'who', [text(a.login) + ' · ' + (a.via === 'gh' ? 'gh' : 'VS Code'), LINES[a.state] || '', text(a.reason)].filter(Boolean).join(' · ')));
        if (running) {
          const b = button('Sign In', 'secondary', () => post({ type: 'githubAccount', login: a.login, via: a.via }));
          b.title = ACCOUNT_DOES[a.via] || '';
          line.append(b);
        }
        return line;
      }));
    }
    // what the body holds, in its order: a row that isn't running has no control and no Sign In
    const withControl = running && !!v.control;
    const shape = `${withControl}/${accounts.length > 0}`;
    if (shape !== v.shape) {
      v.shape = shape;
      v.body.replaceChildren(...[v.reason, v.notes, withControl && v.control, accounts.length > 0 && v.accounts].filter(Boolean));
    }
  }

  function paintOpen() {
    for (const v of views.values()) {
      const open = isOpen(v.row);
      v.root.classList.toggle('open', open);
      v.body.hidden = !open;
      v.name.setAttribute('aria-expanded', String(open));
      if (open && v.row.state !== 'notRunning' && !v.asked) { v.asked = true; if (v.ctl && v.ctl.onFirstOpen) v.ctl.onFirstOpen(); }
    }
  }

  // ---- the details of the row last selected; else the one picked; else the first open; else the first
  const details = document.getElementById('details');
  const detailsTitle = details.querySelector('.detailsTitle');
  const detailsText = details.querySelector('.detailsText');
  let detailsKey = '';   // what is in place, so a state that changes nothing keeps the column's scroll
  function paintDetails() {
    const at = (id) => rows.find((r) => r.id === id);
    const cur = at(selected) || at(state.pick) || rows.find((r) => isOpen(r)) || rows[0];
    details.hidden = !cur;
    if (!cur) return;
    const d = cur.details && typeof cur.details === 'object' ? cur.details : {};
    const name = text(cur.name) || cur.id;
    const shown = LABELS.filter(([key]) => text(d[key]));
    const key = JSON.stringify([name, shown.map(([k, label]) => [label, d[k]])]);
    if (key === detailsKey) return;
    detailsKey = key;
    detailsTitle.textContent = name;
    detailsText.replaceChildren(...shown.flatMap(([k, label]) => [el('h3', '', label), el('p', '', d[k])]));
    details.scrollTop = 0;
  }

  // a link clicked, in the Jira form: the host opens it (https only), never the page
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    post({ type: 'openLink', url: a.getAttribute('href') || '' });
  });

  function showState(s) {
    state = s;
    checking = !!s.checking;
    paintCheck();
    title.textContent = text(s.title) ? 'Connections for ' + s.title : 'Connections';
    checked.textContent = text(s.checkedText);
    signIn.show(s.controls && typeof s.controls === 'object' ? s.controls : {});
    rows = Array.isArray(s.rows) ? s.rows.filter((r) => r && typeof r.id === 'string') : [];
    const ids = new Set(rows.map((r) => r.id));
    for (const [id, v] of views) if (!ids.has(id)) { v.root.remove(); views.delete(id); toggled.delete(id); if (selected === id) selected = null; }
    // a new open at a row (the host's pickSeq goes up) selects it, and opens it even if the user closed it
    if (typeof s.pickSeq === 'number' && s.pickSeq !== pickSeq && typeof s.pick === 'string') { selected = s.pick; toggled.delete(s.pick); }
    if (typeof s.pickSeq === 'number') pickSeq = s.pickSeq;
    const list = document.getElementById('rows');
    const tools = Array.isArray(s.tools) ? s.tools : [];
    let at = 0;   // where the next row belongs in the list
    for (const r of rows) {
      let v = views.get(r.id);
      if (!v) { v = make(r.id); views.set(r.id, v); }
      update(v, r);
      if (v.tools) v.tools.show(tools);
      if (v.ctl) v.ctl.rows(tools);
      // in the rows' order, moved only when out of place: moving a row takes the focus out of a box being typed in
      if (list.children[at] !== v.root) list.insertBefore(v.root, list.children[at] || null);
      at += 1;
    }
    paintOpen();
    paintDetails();
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'state' && m.state && typeof m.state === 'object') showState(m.state);
    else if (m.type === 'agents') {
      const v = views.get('claude');
      if (!v || !v.ctl) return;
      if (Array.isArray(m.replies)) { v.ctl.agentsError(''); for (const r of m.replies) v.ctl.reply(r); if (m.of === 'getKey') v.ctl.replied(); }
      else if (m.error) v.ctl.agentsError(String(m.error));
    } else if (m.type === 'jira') {
      const v = views.get('jira');
      if (v && v.ctl) v.ctl.jiraError(m.error ? String(m.error) : '');
    }
  });
  post({ type: 'ready' });
}

function connectionsHtml({ nonce, cspSource }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Connections</title>
<style nonce="${nonce}">${TOOLS_ROWS_CSS}
${STEP_PAGE_CSS}
${PAGE_CSS}</style></head>
<body>
  <div class="top" id="top"><h1>Connections</h1><span id="checked" class="muted"></span></div>
  <div class="layout">
    <div id="rows"></div>
    <aside id="details" class="details" aria-live="polite" hidden><h2 class="detailsTitle"></h2><div class="detailsText"></div></aside>
  </div>
<script nonce="${nonce}">
${toolsRowsScript()}
${pageHelpersScript()}
${signInControlsScript()}
${Connections.toString()}
Connections(acquireVsCodeApi(), ToolsList, SignInControls, ${JSON.stringify(JIRA_TOKEN_PAGE)}, ${JSON.stringify(ACCOUNT_DOES)}, ${JSON.stringify(LINES)});
</script>
</body></html>`;
}

module.exports = { connectionsHtml };
