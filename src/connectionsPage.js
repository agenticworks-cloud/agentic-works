'use strict';
// The page of Agentic Works: Connections (note 110), in Get started's look: one column of rows, one for each connection,
// and beside them (under them in a narrow window) the details of the row last selected. A row has its mark, its name and,
// on the right, its line with the time it is as of, dimmed. A row not connected is open, a connected one closed, and a click
// on a name opens or closes it; what was toggled by hand stands across states. An open row shows its reason and notes
// as text, and its controls: GitHub, Claude, Teams and Jira build the sign-in controls of src/signInControls.js, the tools
// row its list (src/toolsRows.js), Codex its Log In and Device Code, and GitHub its accounts, a line each with its Sign In.
// A profile's row (note 230) has its way's own buttons, and Rename and Remove when the user added it; the one row marked
// connectClaude (the walkthrough's profile, or today's claude row) has Connect Claude's control in place of its way's
// buttons; ＋ Add a profile… follows the profile rows. A row for a part that isn't running has no buttons. This page
// draws only the page; the host (Task 11) sends the state, answers the messages and holds no page code. Every word of
// a part (a reason, a note, a name, a login) is drawn as text, never as HTML and never as a link; the one link the page
// holds is the Jira form's, which goes to the host.
//
// Host to page: state {state}, state = { title, checkedAt, checkedText, checking, rows: [PageRow] (src/connectionRows.js),
//   addAt (where ＋ Add a profile… goes among the rows, or null), pick (the row the page was opened at, which starts open)
//   and pickSeq (a number that goes up with each new open at a row: when it changes, pick is selected and opened,
//   whatever the user did before), controls: { claude, github, teams, jira } (what src/signInActions.js shows), tools:
//   [tools rows] }; agents {replies, of} or agents {error} and jira {error}, handed to the Claude and Jira controls as
//   Get started hands them.
// Page to host: ready; checkAll; publish (Publish Company File…, note 822); select {row}; codexLogin {device};
//   profile {action, id} (a profile row's button, id the profile's own; Add's with no id); githubAccount {login,
//   via}; the sign-in controls' messages (src/signInControls.js); tool {message} (a tools row's). No VS Code
//   dependency. Its one link, the Jira form's Create one, VS Code opens itself, as it does any link clicked in a
//   webview, and in a trusted workspace without asking; the host opening it too, with openExternal, opened it twice
//   and asked first (2026-12-05).

const { TOOLS_ROWS_CSS, toolsRowsScript } = require('./toolsRows');
const { STEP_PAGE_CSS, pageHelpersScript, signInControlsScript, JIRA_TOKEN_PAGE } = require('./signInControls');
const { ACCOUNT_DOES, LINES, PROFILE } = require('./connectionRows');

const PAGE_CSS = `  .top { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; margin: 0 0 12px; }
  .top h1 { margin: 0; }
  .step .mark { width: 1.2em; text-align: center; }
  .step .mark.connected { color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
  .step .mark.signedOut, .step .mark.refused, .step .mark.unreachable, .step .mark.notRunning { color: var(--vscode-errorForeground); }
  .step .name { min-width: 6em; overflow-wrap: anywhere; }
  .details .detailsTitle { overflow-wrap: anywhere; }
  .step .line { font-weight: normal; }
  .step .asOf { font-size: 0.85em; font-weight: normal; color: var(--vscode-descriptionForeground); }
  .addProfile { margin: 10px 0; }
  .accounts { margin-top: 8px; }
  .account { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin-top: 6px; }
  .details h3 { margin: 12px 0 2px; }
  .details .detailsText p { margin: 2px 0; }
`;

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
// ACCOUNT_DOES, LINES and PROFILE come from src/connectionRows.js: what each way in's Sign In does, the line of each
// state, and how a profile's row id starts (profile:<id>).
function Connections(vscode, ToolsList, SignInControls, JIRA_TOKEN_PAGE, ACCOUNT_DOES, LINES, PROFILE) {
  const post = (m) => vscode.postMessage(m);
  const { el, button, row, toolPost } = PageHelpers(post);
  const signIn = SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE, { notNow: false });   // no steps to put aside (call 50)
  const CONTROLS = ['github', 'teams', 'jira'];   // the rows built from SignInControls; Claude's is built once (claudeControl)
  // the details, by their key in a row's: a Change… row says what Change… does (change), the others what Sign In does
  const LABELS = [['now', 'Now'], ['why', 'Why'], ['stopped', 'What it stopped'], ['does', 'What Sign In does'], ['change', 'What Change… does']];

  let state = null, rows = [], selected = null, checking = false, pickSeq;
  let claude = null;           // Connect Claude's control, once a row has had it: { control, lasting, ctl }
  const views = new Map();     // row id → { root, body, ... }, kept across states
  const toggled = new Map();   // row id → open, for a row the user opened or closed
  const text = (v) => (typeof v === 'string' ? v : '');
  const isOpen = (r) => (toggled.has(r.id) ? toggled.get(r.id) : !!r.open || r.id === state.pick);
  const isProfile = (id) => id.startsWith(PROFILE);
  // ＋ Add a profile…, after the profile rows, or in Claude's place while there are none (state.addAt)
  const addProfile = el('div', 'addProfile');
  addProfile.append(button('＋ Add a profile…', 'secondary', () => post({ type: 'profile', action: 'add' })));

  // ---- the header
  const title = document.querySelector('h1');
  const checked = document.getElementById('checked');
  const checkAll = button('Check all', '', () => { checking = true; paintCheck(); post({ type: 'checkAll' }); });
  // always there, not on the Company file row: that row needs a location set, and who publishes first has none (note 822)
  const publish = button('Publish Company File…', 'secondary', () => post({ type: 'publish' }));
  publish.title = 'Makes one file of your setup, to give everyone at your company.';
  document.getElementById('top').append(checkAll, publish);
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
    if (CONTROLS.includes(id)) { v.control = el('div'); v.ctl = signIn.build(id, v.control, v.root); }   // what stays in sight: under the body
    if (id === 'claude' || isProfile(id)) v.control = el('div');   // Connect Claude's control, or a profile's buttons (rowControl)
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

  // Connect Claude's control, built when a row first has it. The one control goes to whichever row has it, so that what
  // it holds (a key being fetched, the note of a key saved) stays with it; its note stays in sight under that row (lasting)
  function claudeControl() {
    if (!claude) {
      const control = el('div'), lasting = el('div');
      claude = { control, lasting, ctl: signIn.build('claude', control, lasting) };
    }
    return claude;
  }

  // The controls of today's claude row and of a profile's row, made again only when what they show changes: Connect
  // Claude's control on the row that has it; a profile's way's own on the others (Sign In for a Claude sign-in, Log
  // In and Device Code for ChatGPT, Change… for the rest, and after those and Connect Claude's control, but the
  // company's: its sign-in profile, locked, has Sign In alone, note 821); and Rename and Remove on a profile the user
  // added (removable). A profile's buttons post { type: 'profile', action, id }, with its own id.
  function rowControl(v, r, withClaude) {
    const profile = isProfile(r.id), removable = profile && r.removable === true;
    const key = JSON.stringify([withClaude, profile && !withClaude ? text(r.way) : '', removable, r.company === true]);
    if (key === v.controlKey) return;
    v.controlKey = key;
    const act = (action) => () => post({ type: 'profile', action, id: r.id.slice(PROFILE.length) });
    const buttons = [];
    if (profile && !withClaude) {
      if (r.way === 'signIn') buttons.push(button('Sign In', '', act('signIn')), ...(r.company === true ? [] : [button('Change…', 'secondary', act('change'))]));
      else if (r.way === 'chatgpt') buttons.push(button('Log In', '', act('signIn')), button('Device Code', 'secondary', act('deviceCode')), button('Change…', 'secondary', act('change')));
      else buttons.push(button('Change…', '', act('change')));
    } else if (profile && r.company !== true) buttons.push(button('Change…', 'secondary', act('change')));   // after Connect Claude's control
    if (removable) buttons.push(button('Rename', 'secondary', act('rename')), button('Remove', 'secondary', act('remove')));
    const own = buttons.length ? [row(...buttons)] : [];
    if (withClaude) {
      const c = claudeControl();
      v.control.replaceChildren(c.control, ...own);
      v.root.append(c.lasting);
      v.ctl = c.ctl;
      v.asked = false;   // asks for its state when this row next opens
    } else {
      if (claude && claude.lasting.parentNode === v.root) claude.lasting.remove();
      v.control.replaceChildren(...own);
      v.ctl = null;
    }
  }

  function update(v, r, withClaude) {
    v.row = r;
    const running = r.state !== 'notRunning';
    if (r.id === 'claude' || isProfile(r.id)) rowControl(v, r, withClaude);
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
    // the row with Connect Claude's control (R64), as src/connectionRows.js marks it: the walkthrough's profile, or today's
    // claude row; the first, if a state marked two
    const claudeAt = rows.find((r) => r.connectClaude === true);
    for (const r of rows) {
      let v = views.get(r.id);
      if (!v) { v = make(r.id); views.set(r.id, v); }
      update(v, r, r === claudeAt);
      if (v.tools) v.tools.show(tools);
      if (v.ctl) v.ctl.rows(tools);
    }
    // in the rows' order, with ＋ Add a profile… in its place, each moved only when out of place: moving a row takes the
    // focus out of a box being typed in
    const nodes = rows.map((r) => views.get(r.id).root);
    if (Number.isInteger(s.addAt) && s.addAt >= 0 && s.addAt <= rows.length) nodes.splice(s.addAt, 0, addProfile);
    else addProfile.remove();
    nodes.forEach((node, at) => { if (list.children[at] !== node) list.insertBefore(node, list.children[at] || null); });
    paintOpen();
    paintDetails();
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'state' && m.state && typeof m.state === 'object') showState(m.state);
    else if (m.type === 'agents') {
      // to Connect Claude's control, on the row marked as having it (or wherever it last was, so a key's run still ends)
      const ctl = claude && claude.ctl;
      if (!ctl) return;
      if (Array.isArray(m.replies)) { ctl.agentsError(''); for (const r of m.replies) ctl.reply(r); if (m.of === 'getKey') ctl.replied(); }
      else if (m.error) ctl.agentsError(String(m.error));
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
Connections(acquireVsCodeApi(), ToolsList, SignInControls, ${JSON.stringify(JIRA_TOKEN_PAGE)}, ${JSON.stringify(ACCOUNT_DOES)}, ${JSON.stringify(LINES)}, ${JSON.stringify(PROFILE)});
</script>
</body></html>`;
}

module.exports = { connectionsHtml };
