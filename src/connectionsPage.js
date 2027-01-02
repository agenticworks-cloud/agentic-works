'use strict';
// The page of Agentic Works: Connections (note 110), in Get started's look: one column of rows, one for each connection,
// and beside them the details of the row last selected; in a narrow window nothing is beside them, and each open row has
// its own details in it, last. A row has its mark, its name and, on the right, its line with the time it is as of,
// dimmed. A row not connected is open, a connected one closed, and a click on a name opens or closes it; what was toggled
// by hand stands across states. An open row shows its reason and notes as text, and its controls: GitHub, Claude, Teams
// and Jira build the sign-in controls of src/signInControls.js, the tools
// row its list (src/toolsRows.js), Codex its Log In and Device Code, and GitHub its accounts, a line each with its Sign In;
// of several of gh's, the one it uses is marked default, and those added to it have Make Default and Remove. ＋ Add a GitHub
// account… is under GitHub's row, in sight with the row closed too, and the sign-in it starts runs in its place (note 110).
// A profile's row (note 230) has its way's own buttons, and Rename and Remove when the user added it; the one row marked
// connectClaude (the walkthrough's profile, or today's claude row) has Connect Claude's control in place of its way's
// buttons; ＋ Add a profile… follows the profile rows. The rows of a group of profiles (note 232) stand in a box, with
// its name, Rename and Remove Group; each says what keeps its account from being used, or how many tabs are on it, and
// has its Due date's switch, with when its week resets. A row for a part that isn't running has no buttons. This page
// draws only the page; the host (Task 11) sends the state, answers the messages and holds no page code. Every word of
// a part (a reason, a note, a name, a login) is drawn as text, never as HTML and never as a link; the one link the page
// holds is the Jira form's, which goes to the host.
//
// Host to page: state {state}, state = { title, checkedAt, checkedText, checking, rows: [PageRow] (src/connectionRows.js),
//   groups: [{ key, name, ids }] (the boxes), addAt (where ＋ Add a profile… goes among the rows, or null), pick
//   (the row the page was opened at, which starts open) and pickSeq (a number that goes up with each new open at a row:
//   when it changes, pick is selected and opened, whatever the user did before), controls: { claude, github, teams,
//   jira } (what src/signInActions.js shows), tools: [tools rows] }; agents {replies, of} or agents {error} and jira
//   {error}, handed to the Claude and Jira controls as Get started hands them.
// Page to host: ready; checkAll; publish (Publish Company File…, note 822); select {row}; codexLogin {device};
//   profile {action, id} (a profile row's button, id the profile's own; Add's with no id); groupAction {action, group,
//   id, on} (a group box's button, or the Due date of an account in it, group its key; id, the profile's own, and on
//   with due only); githubAccount {login, via, action} (a button of an account's line: Sign In with no action, Make
//   Default with default, Remove with remove); the sign-in controls' messages (src/signInControls.js); tool {message} (a
//   tools row's). No VS Code dependency. Its one link, the Jira form's Create one, VS Code opens itself, as it does any
//   link clicked in a webview, and in a trusted workspace without asking; the host opening it too, with openExternal,
//   opened it twice and asked first (2026-12-05).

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
  .step .use { font-weight: normal; }
  .step.address .head { flex-wrap: wrap; justify-content: flex-end; }
  .step.address .name { flex: 1 0 auto; max-width: calc(100% - 1.2em - 8px); }
  .step.address .line { min-width: 0; overflow-wrap: anywhere; }
  .use.green { color: var(--vscode-charts-green); }
  .use.yellow { color: var(--vscode-charts-yellow); }
  .group { margin: 10px 0; padding: 10px 8px 0; border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border)); border-radius: 6px; }
  .groupHead { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 0 4px; }
  .groupHead h3 { flex: 1; min-width: 6em; margin: 0; font-size: 1.1em; overflow-wrap: anywhere; }
  .groupUse { margin: 6px 0 0; padding: 0 4px; }
  .due { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; justify-content: flex-end; margin-top: 4px; font-size: 0.9em; color: var(--vscode-descriptionForeground); }
  .due .when { flex: 1; margin-left: calc(1.2em + 8px); }
  .due label { cursor: pointer; }
  .groupRows .step { margin: 8px 0; }
  .groupRows .row { flex-wrap: wrap; }
  .addProfile, .addAccount { margin: 10px 0; }
  .accounts { margin-top: 8px; }
  .account { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin-top: 6px; }
  .details h3 { margin: 12px 0 2px; }
  .details h3 + p { margin: 2px 0; }
  .step .details h3:first-child { margin-top: 6px; }
  .step .details p:last-child { margin-bottom: 8px; }
  /* the switch: the same in every part, which test/switch.test.js checks (note 101, One switch for every tab) */
  button.sw[role="switch"] { position: relative; display: inline-block; flex: none; align-self: center; box-sizing: border-box; width: 28px; height: 14px; margin: 0; padding: 0;
    vertical-align: middle; border-radius: 2px; border: 1px solid var(--vscode-checkbox-border, var(--vscode-contrastBorder, rgba(128, 128, 128, 0.6)));
    background: var(--vscode-checkbox-background, transparent); cursor: pointer; }
  button.sw[role="switch"] .knob { position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; border-radius: 1px; background: var(--vscode-descriptionForeground); }
  button.sw[role="switch"].on { background: var(--vscode-button-background); border-color: var(--vscode-button-background); }
  button.sw[role="switch"].on .knob { left: 16px; background: var(--vscode-button-foreground); }
  button.sw[role="switch"].mixed { border-style: dashed; background: var(--vscode-inputOption-activeBackground, transparent); }
  button.sw[role="switch"].mixed .knob { left: 9px; background: var(--vscode-foreground); }
  button.sw[role="switch"]:hover { border-color: var(--vscode-focusBorder); }
  button.sw[role="switch"]:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  button.sw[role="switch"]:disabled { opacity: 0.5; cursor: default; }
  /* the switch's end */
`;

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
// ACCOUNT_DOES, LINES and PROFILE come from src/connectionRows.js: what each way in's Sign In does, the line of each
// state, and how a profile's row id starts (profile:<id>).
function Connections(vscode, ToolsList, SignInControls, JIRA_TOKEN_PAGE, ACCOUNT_DOES, LINES, PROFILE) {
  const post = (m) => vscode.postMessage(m);
  const { el, button, row, toolPost } = PageHelpers(post);
  // no steps to put aside (call 50); and GitHub's accounts are listed here, and added in a place of their own
  const signIn = SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE, { notNow: false, another: false });
  const CONTROLS = ['github', 'teams', 'jira'];   // the rows built from SignInControls; Claude's is built once (claudeControl)
  // the details, by their key in a row's: a Change… row says what Change… does (change), the others what Sign In does;
  // and one whose sign-in is in VS Code's storage says so (kept, note 140)
  const WHY = 'Why';
  const LABELS = [['now', 'Now'], ['why', WHY], ['stopped', 'What it stopped'], ['does', 'What Sign In does'], ['change', 'What Change… does'], ['kept', 'Its sign-in']];

  let state = null, rows = [], selected = null, checking = false, pickSeq;
  let claude = null;           // Connect Claude's control, once a row has had it: { control, lasting, ctl }
  const views = new Map();     // row id → { root, body, ... }, kept across states
  const toggled = new Map();   // row id → open, for a row the user opened or closed
  const text = (v) => (typeof v === 'string' ? v : '');
  // a row's details, [label, words] each, those with no words left out; and as they are drawn
  const detailsOf = (r) => LABELS.map(([key, label]) => [label, text((r.details || {})[key])]).filter(([, words]) => words);
  const drawn = (list) => list.flatMap(([label, words]) => [el('h3', '', label), el('p', '', words)]);
  const isOpen = (r) => (toggled.has(r.id) ? toggled.get(r.id) : !!r.open || r.id === state.pick);
  const isProfile = (id) => id.startsWith(PROFILE);
  const ADDRESS = /^[^@\s]+@[^@\s]+$/;   // a name that is an address: its row's line wraps before it breaks
  const boxes = new Map();     // group key → its box, kept across states as the rows are
  let dueCount = 0;            // for an id of each switch's own
  // ＋ Add a profile…, after the profile rows, or in Claude's place while there are none (state.addAt)
  const addProfile = el('div', 'addProfile');
  addProfile.append(button('＋ Add a profile…', 'secondary', () => post({ type: 'profile', action: 'add' })));
  // ＋ Add a GitHub account…, under GitHub's row; and how far its sign-in was when last drawn
  const addAccount = el('div', 'addAccount');
  signIn.build('githubAdd', addAccount);
  let addingPhase;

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
    const v = { id, root: el('section', 'step'), asked: false, shape: '', notesKey: '', accountsKey: '', detailsKey: '[]' };
    v.root.dataset.id = id;
    v.root.setAttribute('role', 'group');   // by its name (update): a screen reader says it as the keyboard comes in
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
    v.details = el('div', 'details');   // its own, for a narrow window, last in it
    v.root.append(v.details);
    const toggle = () => { toggled.set(id, !isOpen(views.get(id).row)); selected = id; post({ type: 'select', row: id }); paintOpen(); paintDetails(); };
    v.name.addEventListener('click', toggle);
    v.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    return v;
  }

  // an account's Due date, under its row's head in its group's box (note 232), closed or open: when its week resets, and
  // the switch, which posts { type: 'groupAction', action: 'due', group, id, on }. What it shows is the last state's
  function makeDue(v) {
    const d = { root: el('div', 'due'), when: el('span', 'when'), words: el('label', '', 'Due date'), sw: el('button', 'sw'), on: false, group: '' };
    d.sw.type = 'button';
    d.sw.id = d.words.htmlFor = 'due' + (++dueCount);
    d.sw.setAttribute('role', 'switch');
    d.sw.append(el('span', 'knob'));
    d.sw.addEventListener('click', () => post({ type: 'groupAction', action: 'due', group: d.group, id: v.id.slice(PROFILE.length), on: !d.on }));
    d.root.append(d.when, d.words, d.sw);
    return d;
  }
  // `g`: the group whose box the row is in, if any
  function paintDue(v, r, g) {
    const due = g && r.due && typeof r.due === 'object' ? r.due : null;
    if (!due) { if (v.due) v.due.root.remove(); return; }
    if (!v.due) v.due = makeDue(v);
    const d = v.due;
    if (d.root.parentNode !== v.root) v.body.before(d.root);
    d.group = g.key;
    d.on = due.on === true;
    d.when.textContent = text(due.resets) ? 'week resets ' + due.resets : '';
    d.sw.classList.toggle('on', d.on);
    d.sw.setAttribute('aria-checked', String(d.on));
    d.sw.setAttribute('aria-label', 'Due date, ' + v.name.textContent);
    d.sw.title = (d.on ? 'On: click to turn off' : 'Off: click to turn on') + '. Neighbours in the group with Due date on: the one whose week resets first is used first.';
  }

  // the box of a group of profiles (note 232): its name, Rename and Remove Group, and its accounts' rows. Its buttons
  // post { type: 'groupAction', action, group }
  function makeBox(key) {
    const b = { key, root: el('section', 'group'), name: el('h3'), rows: el('div', 'groupRows') };
    b.root.dataset.key = key;
    const act = (action) => () => post({ type: 'groupAction', action, group: b.key });
    const head = el('div', 'groupHead');
    head.append(b.name, button('Rename', 'secondary', act('rename')), button('Remove Group', 'secondary', act('remove')));
    const use = el('p', 'muted groupUse', 'The first that has room is used; of neighbours with Due date on, the one whose week resets first.');
    b.root.append(head, use, b.rows);
    return b;
  }

  function paintBox(b, g) {
    b.ids = JSON.stringify(g.ids);
    b.name.textContent = text(g.name);
  }

  // a group's box: its own; else, renamed to another key, the one that had the very same accounts, so that the focus in
  // it stays; else a new one. `keys`: those of the state's groups
  function boxFor(g, keys) {
    let b = boxes.get(g.key);
    if (b) return b;
    const ids = JSON.stringify(g.ids), had = [...boxes].find(([key, x]) => !keys.has(key) && x.ids === ids);
    if (had) {
      b = had[1];
      boxes.delete(had[0]);
      b.key = b.root.dataset.key = g.key;
    } else b = makeBox(g.key);
    boxes.set(g.key, b);
    return b;
  }

  // One of GitHub's accounts: who, how it is, which of several gh uses, and its buttons, each with its own action. `used`:
  // the one gh uses, of several. Those that gh runs are kept in v.ghButtons, to turn off while it is busy
  function accountLine(v, a, used) {
    const line = el('div', 'account'), gh = a.via === 'gh';
    line.append(el('span', 'who', [text(a.login) + ' · ' + (gh ? 'gh' : 'VS Code'), LINES[a.state], text(a.reason)].filter(Boolean).join(' · ')));
    if (a.role === 'default') {
      const mark = el('span', 'inuse', 'default');
      mark.title = "gh's commands use this account, and git does in a repo that names none of its own.";
      line.append(mark);
    }
    const add = (words, title, more) => {
      const b = button(words, 'secondary', () => post({ type: 'githubAccount', login: a.login, via: a.via, ...more }));
      b.title = title;
      line.append(b);
      if (gh) v.ghButtons.push(b);
    };
    add('Sign In', ACCOUNT_DOES[a.via]);
    if (a.role === 'added') {
      add('Make Default', 'gh and git use ' + a.login + ' from then on, in place of ' + used.login + '.', { action: 'default' });
      add('Remove', 'Signs ' + a.login + ' out of gh on this computer. Nothing is deleted on GitHub.', { action: 'remove' });
    }
    return line;
  }

  // `nodes` in `parent`, in order, each moved only when out of place: a move takes the focus out of what is typed in.
  // So the one with the focus, if it is there already, stays, and the others are put round it
  function place(parent, nodes) {
    const held = nodes.findIndex((n) => n.parentNode === parent && n.contains(document.activeElement));
    if (held < 0) {
      nodes.forEach((node, at) => { if (parent.children[at] !== node) parent.insertBefore(node, parent.children[at] || null); });
      return;
    }
    for (let i = held - 1; i >= 0; i--) if (nodes[i].nextSibling !== nodes[i + 1]) parent.insertBefore(nodes[i], nodes[i + 1]);
    for (let i = held + 1; i < nodes.length; i++) if (nodes[i].previousSibling !== nodes[i - 1]) parent.insertBefore(nodes[i], nodes[i - 1].nextSibling);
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
      v.details.before(c.lasting);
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
    v.root.setAttribute('aria-label', v.name.textContent);
    v.root.classList.toggle('address', ADDRESS.test(v.name.textContent));
    v.mark.textContent = text(r.mark);
    v.mark.className = 'mark ' + text(r.state);
    v.line.textContent = text(r.line);
    v.asOf.textContent = text(r.asOfText);
    // what a group's account says of its use (note 232): in place of a connected row's line and time, else before them
    const use = r.use && typeof r.use === 'object' && text(r.use.text) ? r.use : null;
    if (use) {
      if (!v.use) v.use = el('span');
      if (v.use.nextSibling !== v.line) v.line.before(v.use);
      v.use.textContent = use.text;
      v.use.className = 'use ' + text(use.tone);
      v.use.title = use.tone === 'green' ? 'Tabs open in this window.' : '';
    } else if (v.use) { v.use.remove(); v.use = null; }
    const instead = !!use && r.state === 'connected';
    v.line.hidden = instead;
    v.asOf.hidden = instead || !v.asOf.textContent;
    v.reason.textContent = text(r.reason);
    v.reason.hidden = !v.reason.textContent;
    // the notes and the accounts are drawn again only when they changed: a box being typed in keeps its place
    const notes = (Array.isArray(r.notes) ? r.notes : []).filter((n) => typeof n === 'string' && n);
    if (JSON.stringify(notes) !== v.notesKey) {
      v.notesKey = JSON.stringify(notes);
      v.notes.replaceChildren(...notes.map((n) => el('p', 'muted', n)));
    }
    const accounts = r.id === 'github' && Array.isArray(r.accounts) ? r.accounts.filter((a) => a && typeof a === 'object') : [];
    if (JSON.stringify(accounts) !== v.accountsKey) {
      v.accountsKey = JSON.stringify(accounts);
      v.ghButtons = [];
      const used = accounts.find((a) => a.role === 'default');
      v.accounts.replaceChildren(...accounts.map((a) => accountLine(v, a, used)));
    }
    for (const b of v.ghButtons) b.disabled = !!github().running || !!github().changing;
    // what the body holds, in its order: a row that isn't running has no control and no Sign In (nor any account)
    const withControl = running && !!v.control;
    const shape = `${withControl}/${accounts.length > 0}`;
    if (shape !== v.shape) {
      v.shape = shape;
      v.body.replaceChildren(...[v.reason, v.notes, withControl && v.control, accounts.length > 0 && v.accounts].filter(Boolean));
    }
    // its own details, without a Why that is the reason: that stands in the row, right above
    const own = detailsOf(r).filter(([label, words]) => label !== WHY || words !== v.reason.textContent);
    const key = JSON.stringify(own);
    if (key !== v.detailsKey) { v.detailsKey = key; v.details.replaceChildren(...drawn(own)); }
  }

  function paintOpen() {
    for (const v of views.values()) {
      const open = isOpen(v.row);
      v.root.classList.toggle('open', open);
      v.body.hidden = !open;
      v.details.hidden = !open || !v.details.firstChild;
      v.name.setAttribute('aria-expanded', String(open));
      if (open && v.row.state !== 'notRunning' && !v.asked) { v.asked = true; if (v.ctl && v.ctl.onFirstOpen) v.ctl.onFirstOpen(); }
    }
  }

  // GitHub's control, as the state has it; and whether ＋ Add a GitHub account… has its place: beside an account, on a row
  // that runs. Without one the row's own Sign In to GitHub is it, but what a sign-in for another says is shown all the same
  const github = () => (state.controls || {}).github || {};
  const adds = (r) => !!github().adding || (r.state !== 'notRunning' && (views.get(r.id).accounts.childElementCount > 0 || !!text(github().addNote)));
  // into view, with the least scrolling, but one higher than the window by its top, where its name and buttons are (jsdom
  // has no scrolling)
  const reveal = (node) => { if (node.scrollIntoView) node.scrollIntoView({ block: node.offsetHeight > window.innerHeight ? 'start' : 'nearest' }); };

  // ---- the column's details: of the row last selected; else the one picked; else the first open; else the first
  const details = document.getElementById('details');
  const detailsTitle = details.querySelector('.detailsTitle');
  const detailsText = details.querySelector('.detailsText');
  let detailsKey = '';   // what is in place, so a state that changes nothing keeps the column's scroll
  function paintDetails() {
    const at = (id) => rows.find((r) => r.id === id);
    const cur = at(selected) || at(state.pick) || rows.find((r) => isOpen(r)) || rows[0];
    details.hidden = !cur;
    if (!cur) return;
    const name = text(cur.name) || cur.id;
    const shown = detailsOf(cur);
    const key = JSON.stringify([name, shown]);
    if (key === detailsKey) return;
    detailsKey = key;
    detailsTitle.textContent = name;
    detailsText.replaceChildren(...drawn(shown));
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
    const opened = typeof s.pickSeq === 'number' && s.pickSeq !== pickSeq && typeof s.pick === 'string';
    if (opened) { selected = s.pick; toggled.delete(s.pick); }
    if (typeof s.pickSeq === 'number') pickSeq = s.pickSeq;
    const list = document.getElementById('rows');
    const tools = Array.isArray(s.tools) ? s.tools : [];
    // the row with Connect Claude's control (R64), as src/connectionRows.js marks it: the walkthrough's profile, or today's
    // claude row; the first, if a state marked two
    const claudeAt = rows.find((r) => r.connectClaude === true);
    const groups = Array.isArray(s.groups) ? s.groups.filter((g) => g && typeof g.key === 'string' && Array.isArray(g.ids)) : [];
    const groupOf = new Map(groups.flatMap((g) => g.ids.map((id) => [id, g])));
    for (const r of rows) {
      let v = views.get(r.id);
      if (!v) { v = make(r.id); views.set(r.id, v); }
      update(v, r, r === claudeAt);
      paintDue(v, r, groupOf.get(r.id));
      if (v.tools) v.tools.show(tools);
      if (v.ctl) v.ctl.rows(tools);
    }
    // in the rows' order, with ＋ Add a profile… in its place, and a group's rows in its box, where its first row is
    const keys = new Set(groups.map((g) => g.key));
    const nodes = [], boxed = new Map();   // a box → its rows, in order
    rows.forEach((r, at) => {
      if (at === s.addAt) nodes.push(addProfile);
      const root = views.get(r.id).root, g = groupOf.get(r.id);
      if (!g) { nodes.push(root, ...(r.id === 'github' && adds(r) ? [addAccount] : [])); return; }
      const b = boxFor(g, keys);
      if (!boxed.has(b)) { boxed.set(b, []); nodes.push(b.root); paintBox(b, g); }
      boxed.get(b).push(root);
    });
    if (s.addAt === rows.length) nodes.push(addProfile);
    for (const node of [addProfile, addAccount]) if (!nodes.includes(node)) node.remove();
    // a box whose group went goes first, so that no other row has to move; its rows are put back in the list below
    for (const [key, b] of boxes) if (!boxed.has(b)) { b.root.remove(); boxes.delete(key); }
    for (const [b, own] of boxed) {
      // one that left the box goes out first, so that those that stay don't move
      for (const node of [...b.rows.children]) if (!own.includes(node)) node.remove();
      place(b.rows, own);
    }
    place(list, nodes);
    paintOpen();
    paintDetails();
    // the row the page was opened at, which may be out of sight; then a sign-in for another account, as its code comes
    if (opened && views.has(s.pick)) reveal(views.get(s.pick).root);
    const phase = github().adding ? text(github().phase) : '';
    if (phase && phase !== addingPhase) reveal(addAccount);
    addingPhase = phase;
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
