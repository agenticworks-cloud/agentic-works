'use strict';
// The sign-in controls of Agentic Works' pages, in Get started's look: GitHub, Claude (Connect Claude), Teams and Jira,
// each built into an element the page gives it and shown from the page's state, with a second element for what has to
// stay in sight when the first is closed (the step's or row's own). Get started builds them as its steps; another page
// can build the same. The host half is src/signInActions.js, which answers what a control sends and makes the state it
// shows (the keys github, claude, teams and jira of that state).
//
// Page to host: github, githubCopyCode, githubOpenPage, githubCancel, teamsSignIn, teamsCopyCode, teamsCancel,
// jiraSignIn, jiraForm {site, email, token}, agents {request} (the Connect Claude form's messages), tool {message}
// (a tools row's), notNow {step} (Connect Claude's Not Now, Get started's alone: a page built with { notNow: false }
// has none). A token or key typed is emptied as it is sent.
// Host to page: agents {replies, of} or agents {error} and jira {error}: the page hands them to the control it built
// (reply, replied, agentsError, jiraError of what build returns). No VS Code dependency.

const JIRA_TOKEN_PAGE = 'https://id.atlassian.com/manage-profile/security/api-tokens';

// What the controls need of a page: the CSS of Get started's look (the steps, their boxes, buttons and verdicts, and
// the details beside them) and the controls themselves, after TOOLS_ROWS_CSS and toolsRowsScript()
const STEP_PAGE_CSS = `  :root { color-scheme: light dark; }
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 16px 24px; }
  h1 { font-size: 1.2em; font-weight: 600; margin: 0 0 12px; }
  p { line-height: 1.5; margin: 6px 0; }
  .muted { color: var(--vscode-descriptionForeground); }
  .step { margin: 10px 0; padding: 10px 12px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  .step.open { border-color: var(--vscode-focusBorder); }
  .step .head { font-size: 1em; font-weight: 600; margin: 0; display: flex; gap: 8px; align-items: center; }
  .step .name { cursor: pointer; flex: 1; }
  .step .name:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  .step .tick { color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
  .step.done .name { color: var(--vscode-descriptionForeground); }
  .step .body { margin-top: 8px; }
  .fitNote:empty { margin: 0; }
  .waiting { font-style: italic; color: var(--vscode-descriptionForeground); }
  .signInCode .userCode { font-family: var(--vscode-editor-font-family, monospace); font-size: 1.8em; font-weight: 600; letter-spacing: 0.08em; margin: 8px 0 2px; user-select: all; }
  .way { margin: 10px 0; padding: 8px 10px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  .way.current { border-color: var(--vscode-focusBorder); }
  .way h3 { font-size: 1em; font-weight: 600; margin: 0 0 4px; display: flex; gap: 8px; align-items: center; }
  .inuse { font-size: 0.85em; font-weight: normal; color: var(--vscode-descriptionForeground); }
  label { display: block; margin: 8px 0 4px; }
  label.check { display: flex; gap: 6px; align-items: center; }
  input[type=text], input[type=email], input[type=password], select { width: 100%; box-sizing: border-box; padding: 4px 6px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 2px; outline: none; }
  input:focus, select:focus { border-color: var(--vscode-focusBorder); }
  button { font: inherit; cursor: pointer; padding: 4px 14px; border-radius: 2px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button.link { background: none; border: none; padding: 0; color: var(--vscode-textLink-foreground); }
  button:disabled { opacity: 0.5; cursor: default; }
  .row { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
  .verdict { margin-top: 6px; white-space: pre-wrap; color: var(--vscode-errorForeground); }
  .verdict.ok { color: var(--vscode-foreground); }
  .error { margin-top: 6px; white-space: pre-wrap; color: var(--vscode-errorForeground); }
  .box { margin-top: 12px; padding: 8px 10px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  .box ul { margin: 6px 0; padding-left: 20px; }
  a { color: var(--vscode-textLink-foreground); }
  /* the steps, about 680px, and their details beside them, up to about 560px, kept in view while the page scrolls;
     in a narrow window the details go under the steps */
  .layout { display: grid; grid-template-columns: minmax(300px, 440px) minmax(0, 640px); gap: 24px; align-items: start; }
  .details { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow-y: auto; box-sizing: border-box; margin: 10px 0; padding: 14px 18px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-textBlockQuote-background, transparent); line-height: 1.6; }
  .details .detailsTitle { font-size: 1.15em; font-weight: 600; margin: 0 0 8px; }
  .details p { line-height: 1.6; margin: 8px 0; }
  .details h3, .details h4, .details h5 { font-size: 1em; font-weight: 600; margin: 14px 0 4px; }
  .details ul, .details ol { margin: 8px 0; padding-left: 22px; }
  .details li { margin: 4px 0; }
  .details code { font-family: var(--vscode-editor-font-family); font-size: 0.95em; padding: 1px 4px; border-radius: 3px; background: var(--vscode-textCodeBlock-background); }
  @media (max-width: 760px) { .layout { grid-template-columns: minmax(0, 680px); } .details { position: static; max-height: none; overflow: visible; } }
  [hidden] { display: none !important; }
`;

// The small helpers every page of this look builds its elements with: written as a real function and sent to the page as
// its source (pageHelpersScript), ahead of the page's own function and SignInControls, which each take them from it.
// `post(m)`: a message to the host; toolPost is what a tools row (src/toolsRows.js) posts with.
function PageHelpers(post) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (text, cls, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const row = (...kids) => { const r = el('div', 'row'); r.append(...kids); return r; };
  const input = (type, name, placeholder) => {
    const i = el('input'); i.type = type; i.name = name; i.spellcheck = false; i.autocomplete = 'off';
    if (placeholder) i.placeholder = placeholder;
    return i;
  };
  const field = (label, inp) => { const l = el('label', '', label); const f = el('div', 'field'); f.append(l, inp); return f; };
  const onEnter = (inp, btn) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
  const toolPost = (type, id, extra) => post({ type: 'tool', message: Object.assign({ type, id }, extra || {}) });
  return { el, button, row, input, field, onEnter, toolPost };
}

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
// `post(m)`: a message to the host; `ToolsList` (src/toolsRows.js): a tools row's list; `JIRA_TOKEN_PAGE`: where to create a token.
// `notNow`: Connect Claude's Not Now, which puts Get started's step aside; false on a page with no steps to put aside.
// Returns { build(id, body), show(state) }: build puts the control `id` (github, claude, teams or jira) into the element
// `body` and returns what the page calls on it ({ rows, onFirstOpen, reply, replied, agentsError, jiraError }, those it
// has; null for another id); show gives every control built the state, and a control built later at once.
function SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE, { notNow = true } = {}) {
  const agents = (request) => post({ type: 'agents', request });
  const { el, button, row, input, field, onEnter, toolPost } = PageHelpers(post);

  let state = null, rows = [];
  const built = new Map();   // id -> the control, kept to show it each state

  // ---- the controls
  const BUILD = {
    // GitHub's own device sign-in, with no terminal: while it runs no Sign In but its code, in place, with Copy code &
    // open and Cancel (as Teams'); a sign-in that didn't finish leaves its reason
    github(v) {
      v.signedIn = el('p', '');
      v.signIn = button('Sign In to GitHub', '', () => post({ type: 'github' }));
      v.another = button('Add Another Account', 'secondary', () => post({ type: 'github' }));
      v.buttons = row(v.signIn, v.another);
      v.code = el('div', 'signInCode'); v.code.hidden = true;
      v.codeText = el('p', 'userCode');
      v.codeUrl = el('p', 'muted');
      v.code.append(v.codeText, v.codeUrl,
        row(button('Copy code & open', '', () => post({ type: 'githubCopyCode' })), button('Cancel', 'secondary', () => post({ type: 'githubCancel' }))));
      // no code on the page: Cancel while gh starts (1.1.14), and once gh waits on a code the page couldn't read
      // (phase nocode) GitHub's page too, to paste the code on if gh copied it
      v.openPage = button('Open GitHub', '', () => post({ type: 'githubOpenPage' }));
      v.wait = row(v.openPage, button('Cancel', 'secondary', () => post({ type: 'githubCancel' }))); v.wait.hidden = true;
      v.note = el('p', 'muted note'); v.note.hidden = true;
      v.body.append(v.signedIn, v.buttons, v.code, v.wait, v.note);
      v.update = (s) => {
        const g = s.github || {};
        const logins = Array.isArray(g.logins) ? g.logins : [];
        v.signedIn.textContent = logins.length ? 'Signed in as ' + logins.join(', ') + '.' : '';
        v.signedIn.hidden = !logins.length;
        v.signIn.hidden = logins.length > 0;
        v.another.hidden = !logins.length;
        v.buttons.hidden = !!g.running;
        const c = g.code && typeof g.code.userCode === 'string' && g.code.userCode ? g.code : null;
        v.wait.hidden = !(g.running && !c && (g.phase === 'starting' || g.phase === 'nocode'));
        v.openPage.hidden = g.phase !== 'nocode';
        v.code.hidden = !c;
        v.codeText.textContent = c ? c.userCode : '';
        v.codeUrl.textContent = c && typeof c.verificationUri === 'string' ? 'Enter it at ' + c.verificationUri : '';
        v.note.textContent = typeof g.note === 'string' ? g.note : '';
        v.note.hidden = !v.note.textContent;
      };
    },

    teams(v) {
      v.list = el('div', 'tools');
      v.tools = ToolsList(v.list, toolPost);
      v.signIn = button('Sign In to Teams', '', () => post({ type: 'teamsSignIn' }));
      v.signInRow = row(v.signIn);
      v.note = el('p', 'muted note'); v.note.hidden = true;   // a sign-in that didn't finish
      // the code of the page's own sign-in, in place: copied (and the page opened) by Teams' own Copy code
      v.code = el('div', 'signInCode'); v.code.hidden = true;
      v.codeText = el('p', 'userCode');
      v.codeUrl = el('p', 'muted');
      v.code.append(v.codeText, v.codeUrl,
        row(button('Copy code & open', '', () => post({ type: 'teamsCopyCode' })), button('Cancel', 'secondary', () => post({ type: 'teamsCancel' }))));
      v.body.append(v.list, v.signInRow, v.code, v.note);
      v.rows = () => { const id = state && state.teams ? state.teams.rowId : ''; v.tools.show(id ? rows.filter((r) => r.id === id) : []); };
      v.update = (s) => {
        const t = s.teams || {};
        v.signInRow.hidden = !!t.rowId;
        v.note.textContent = typeof t.note === 'string' ? t.note : '';
        v.note.hidden = !v.note.textContent;
        const c = t.code && typeof t.code.userCode === 'string' && t.code.userCode ? t.code : null;
        v.code.hidden = !c;
        if (c) v.signInRow.hidden = true;   // signing in already: the code is what to use
        v.codeText.textContent = c ? c.userCode : '';
        v.codeUrl.textContent = c && typeof c.verificationUri === 'string' ? 'Enter it at ' + c.verificationUri : '';
        v.rows();
      };
    },

    jira(v) {
      v.list = el('div', 'tools');
      v.tools = ToolsList(v.list, toolPost);
      v.site = input('text', 'site', 'https://your-site.atlassian.net');
      v.email = input('text', 'email', 'you@example.com');
      v.token = input('password', 'token', 'The API token');
      const create = el('a', 'create', 'Create one'); create.href = JIRA_TOKEN_PAGE;
      const tokenField = field('API token', v.token);
      tokenField.querySelector('label').append(' ', create);
      v.submit = button('Sign in', '', () => {
        post({ type: 'jiraForm', site: v.site.value.trim(), email: v.email.value.trim(), token: v.token.value.trim() });
        v.token.value = '';
      });
      for (const i of [v.site, v.email, v.token]) onEnter(i, v.submit);
      v.error = el('p', 'error'); v.error.hidden = true; v.error.setAttribute('role', 'alert');
      v.form = el('div', 'form');
      v.form.append(field('Site URL', v.site), field('Email', v.email), tokenField, row(v.submit), v.error);
      v.signIn = button('Sign In', '', () => post({ type: 'jiraSignIn' }));
      v.signInRow = row(v.signIn);
      v.prefill = { site: '', email: '' };   // what each field was last filled with
      v.body.append(v.list, v.form, v.signInRow);
      v.rows = () => { const id = state && state.jira ? state.jira.rowId : ''; v.tools.show(id ? rows.filter((r) => r.id === id) : []); };
      v.update = (s) => {
        const j = s.jira || {};
        v.form.hidden = !!j.rowId || !j.form;
        v.signInRow.hidden = !!j.rowId || !!j.form;
        // the site and email from the state, each unless the user has typed another
        for (const k of ['site', 'email']) {
          const value = typeof j[k] === 'string' ? j[k] : '';
          if (v[k].value === '' || v[k].value === v.prefill[k]) { v[k].value = value; v.prefill[k] = value; }
        }
        v.rows();
      };
      v.jiraError = (text) => { v.error.textContent = text || ''; v.error.hidden = !text; };
    },

    claude(v) { buildClaude(v); },
  };

  // ---- Connect Claude, in place: the company gateway's form, or every way as the panel offers them
  function buildClaude(v) {
    let connect = {}, gateway = {}, conflictKeys = [], held = '';   // held: the gateway token while Save anyway is offered
    const verdicts = [];
    const verdict = (way) => { const d = el('div', 'verdict'); d.dataset.way = way; verdicts.push(d); return d; };
    // every reply clears the verdicts, and with them Save anyway and the token it would send
    const clearVerdicts = () => { for (const d of verdicts) { d.textContent = ''; d.className = 'verdict'; } v.gwForce.hidden = true; v.bdForce.hidden = true; v.logInPrivate.hidden = true; held = ''; };
    const way = (id, name, about) => {
      const s = el('section', 'way'); s.dataset.way = id;
      const h = el('h3'); const n = el('span', 'wayName', name); const inUse = el('span', 'inuse', 'in use'); inUse.hidden = true;
      h.append(n, inUse);
      s.append(h, el('p', 'muted', about));
      return s;
    };

    // the company's gateway: its name, Get a key, the Key. With its key helper (state.claude.keyCommand) Get a key runs
    // it in the Agents part, which checks and saves the key it prints; the manual way (Open the key page, the Key,
    // Check and save) is shown once it can't, or by Paste a key instead
    let keyRunning = false, keyFailed = false, manual = false;
    const helper = () => !!(state && state.claude && state.claude.keyCommand);
    v.company = el('div', 'company');
    v.companyAbout = el('p', 'muted');
    v.refused = el('p', 'error refused'); v.refused.setAttribute('role', 'alert');   // the gateway refused the saved key (state.claude.refused)
    v.companyKeySet = el('p', '', 'A key is saved. Paste another to replace it.');
    v.companyKey = input('password', 'companyKey');
    v.companySave = button('Check and save', '', () => {
      clearVerdicts(); noteOff(); v.saved.hidden = true;
      agents({ type: 'gatewaySave', baseUrl: '', token: v.companyKey.value.trim(), models: {}, force: false });
      v.companyKey.value = '';
    });
    onEnter(v.companyKey, v.companySave);
    v.companyVerdict = verdict('gateway');
    // a key saved with the models it has in place of the company's says which (gatewaySaved's note); not a verdict, so
    // the replies after it (the way saved) leave it, until the next run or save starts or fails. In the page's place
    // that stays in sight, so that the step closing on turning done leaves it there; always there, empty and taking no
    // room until it has words, so that a screen reader reads them out
    v.fitNote = el('p', 'muted fitNote'); v.fitNote.setAttribute('role', 'status');
    v.lasting.append(v.fitNote);
    const noteOff = () => { v.fitNote.textContent = ''; };
    v.getKey = button('Get a key', 'secondary', () => {
      noteOff();
      if (helper()) {
        if (keyRunning) return;
        keyRunning = true; clearVerdicts(); v.saved.hidden = true;
      }
      agents({ type: 'getKey' });
      show();
    });
    v.cancelKey = button('Cancel', 'secondary', () => agents({ type: 'cancelKey' }));
    v.keyPage = button('Open the key page', 'secondary', () => agents({ type: 'keyPage' }));
    v.paste = button('Paste a key instead', 'link', () => { manual = true; show(); v.companyKey.focus(); });
    v.companyManual = el('div', 'manual');
    v.companyManual.append(v.companyKeySet, field('Key', v.companyKey), row(v.companySave));
    v.company.append(v.refused, v.companyAbout, row(v.getKey, v.cancelKey, v.keyPage, v.paste), v.companyManual, v.companyVerdict);
    // the helper's run has ended: a reason (or a verdict on its key) leaves Try again and the manual way
    const helperEnded = (failed) => { if (!keyRunning) return; keyRunning = false; if (failed) { keyFailed = true; manual = true; } else keyFailed = false; };

    // every way
    v.ways = el('div', 'ways');
    v.connected = el('p', '', 'Claude is connected. You can choose another way at any time.'); v.connected.hidden = true;
    const gw = way('gateway', 'An LLM gateway', 'An Anthropic-compatible endpoint, such as a company\'s LLM proxy: its address and a key.');
    v.baseUrl = input('text', 'baseUrl', 'https://llm-gateway.example.com');
    v.gwToken = input('password', 'gatewayToken', 'The gateway\'s token');
    const gwSave = (force) => {
      const token = force ? held : v.gwToken.value.trim();
      clearVerdicts(); v.saved.hidden = true;
      held = force ? '' : token;
      agents({ type: 'gatewaySave', baseUrl: v.baseUrl.value.trim(), token, models: {}, force: !!force });
      v.gwToken.value = '';
    };
    v.gwSave = button('Check and save', '', () => gwSave(false));
    v.gwForce = button('Save anyway', 'secondary', () => gwSave(true)); v.gwForce.hidden = true;
    onEnter(v.gwToken, v.gwSave);
    // anything typed after an unexpected answer is unchecked: Save anyway goes, and the held token with it
    gw.addEventListener('input', () => { v.gwForce.hidden = true; held = ''; });
    gw.append(field('Base URL', v.baseUrl), field('Token', v.gwToken), row(v.gwSave, v.gwForce), verdict('gateway'));

    const sub = way('subscription', 'Claude subscription', 'Your Claude plan, with Claude Code\'s own sign-in in a terminal.');
    v.logIn = button('Log In', '', () => { clearVerdicts(); v.saved.hidden = true; agents({ type: 'subscription' }); });
    // offered by Agents with a refused login, where a private window can be opened (note 230): that sign-in again, its
    // page in a private window
    v.logInPrivate = button('Log In in a Private Window', 'secondary', () => { clearVerdicts(); v.saved.hidden = true; agents({ type: 'subscription', privateWindow: true }); });
    v.logInPrivate.hidden = true;
    sub.append(row(v.logIn, v.logInPrivate), verdict('subscription'));

    const ak = way('apiKey', 'Anthropic API key', 'Billed per token. The key is checked with Anthropic before it is saved.');
    v.apiKeySet = el('p', '', 'A key is saved. Paste another to replace it.'); v.apiKeySet.hidden = true;
    v.apiKey = input('password', 'apiKey', 'sk-ant-…');
    const akSave = button('Check and save', '', () => {
      clearVerdicts(); v.saved.hidden = true;
      agents({ type: 'apiKey', key: v.apiKey.value.trim() });
      v.apiKey.value = '';
    });
    onEnter(v.apiKey, akSave);
    ak.append(v.apiKeySet, field('Key', v.apiKey), row(akSave), verdict('apiKey'));

    const bd = way('bedrock', 'AWS Bedrock', 'Claude through Amazon Bedrock, in a region you choose.');
    v.bdPick = button('Use Bedrock…', '', () => { clearVerdicts(); agents({ type: 'bedrockPick' }); });
    v.bdPickRow = row(v.bdPick);
    v.profile = el('select'); v.profile.name = 'profile';
    v.region = input('text', 'region');
    let profiles = [], defaultRegion = 'us-east-1';
    v.profile.addEventListener('change', () => { const p = profiles.find((x) => x.name === v.profile.value); v.region.value = (p && p.region) || defaultRegion; });
    const bdSave = (force) => { clearVerdicts(); v.saved.hidden = true; agents({ type: 'bedrock', profile: v.profile.value, region: v.region.value.trim(), force: !!force }); };
    v.bdForce = button('Save anyway', 'secondary', () => bdSave(true)); v.bdForce.hidden = true;
    v.bdForm = el('div', 'bedrockForm'); v.bdForm.hidden = true;
    v.bdForm.append(el('p', 'muted', 'An AWS profile or SSO sign-in already on this machine, and a region.'),
      field('Profile', v.profile), field('Region', v.region), row(button('Check and save', '', () => bdSave(false)), v.bdForce));
    bd.append(v.bdPickRow, v.bdForm, verdict('bedrock'));
    v.ways.append(v.connected, gw, sub, ak, bd);

    // the terminal box, the user's own values to replace or keep, saved, a part not running, Not Now (Get started's)
    v.terminal = input('checkbox', 'terminal');
    v.terminal.addEventListener('change', () => agents({ type: 'terminal', on: v.terminal.checked }));
    const term = el('label', 'check'); term.append(v.terminal, el('span', '', 'Use for claude in the terminal too (writes ~/.claude/settings.json)'));
    v.conflicts = el('div', 'box'); v.conflicts.hidden = true;
    v.conflictList = el('ul');
    v.conflicts.append(el('p', '', '~/.claude/settings.json already holds values of yours:'), v.conflictList,
      row(button('Replace', '', () => { v.conflicts.hidden = true; agents({ type: 'replace', keys: conflictKeys.slice() }); }),
        button('Keep Mine', 'secondary', () => { v.conflicts.hidden = true; agents({ type: 'keep' }); })));
    v.saved = el('div', 'box'); v.saved.hidden = true;
    v.savedNote = el('span');
    const strong = el('strong', '', 'Saved.');
    const savedP = el('p'); savedP.append(strong, ' ', v.savedNote); v.saved.append(savedP);
    v.error = el('p', 'error'); v.error.hidden = true; v.error.setAttribute('role', 'alert');
    v.body.append(v.company, v.ways, term, v.conflicts, v.saved, v.error);
    if (notNow) v.body.append(row(button('Not Now', 'secondary', () => post({ type: 'notNow', step: 'claude' }))));

    const companyName = () => (state && state.claude && state.claude.companyGateway) || '';
    function show() {
      const name = companyName();
      v.company.hidden = !name; v.ways.hidden = !!name;
      const h = helper();
      v.companyAbout.textContent = !name ? '' : h ? 'Get a key signs you in to ' + name + ' and gets your key; it is checked with the gateway before it is saved.'
        : 'Get a key from ' + name + '\'s page, paste it below, and it is checked with the gateway before it is saved.';
      const refused = state && state.claude && state.claude.refused;
      v.refused.hidden = !(name && refused);
      v.refused.textContent = name && refused ? name + ' refused your saved key' + (refused.reason ? ' (' + refused.reason + ')' : '') + '. Get a key to replace it.' : '';
      v.getKey.textContent = h && keyRunning ? 'Getting a key…' : h && keyFailed ? 'Try again' : 'Get a key';
      v.getKey.disabled = h && keyRunning;
      v.cancelKey.hidden = !(h && keyRunning);
      v.keyPage.hidden = !h || !manual;
      v.paste.hidden = !h || manual;
      v.companyManual.hidden = h && !manual;
      v.companyKeySet.hidden = !gateway.tokenSet;
      v.gwToken.placeholder = gateway.tokenSet ? 'A token is set: leave empty to keep it' : 'The gateway\'s token';
      v.connected.hidden = !connect.connected;
      for (const s of v.ways.querySelectorAll('.way')) {
        const cur = s.dataset.way === connect.connection;
        s.classList.toggle('current', cur);
        s.querySelector('.inuse').hidden = !cur;
      }
      v.logIn.textContent = connect.loggedIn ? 'Use the Subscription' : 'Log In';
      v.apiKeySet.hidden = !connect.apiKeySet;
      v.bdForm.hidden = !connect.bedrockOpen;
      v.bdPickRow.hidden = !!connect.bedrockOpen;
      v.terminal.checked = !!(connect.terminal && connect.terminal.on);
    }
    function setConnect(s) {
      connect = s || {};
      profiles = Array.isArray(connect.profiles) ? connect.profiles : [];
      const b = connect.bedrock || {};
      defaultRegion = b.region || 'us-east-1';
      v.profile.textContent = '';
      const opt = (value, text) => { const o = el('option', '', text); o.value = value; v.profile.append(o); };
      opt('', 'default credentials');
      for (const p of profiles) opt(p.name, p.name);
      v.profile.value = profiles.some((p) => p.name === b.profile) ? b.profile : '';
      v.region.value = defaultRegion;
      v.conflicts.hidden = true;
      show();
    }
    function setGateway(s) {
      const before = gateway.baseUrl || '';
      gateway = s || {};
      if (v.baseUrl.value === '' || v.baseUrl.value === before) v.baseUrl.value = gateway.baseUrl || '';
      show();
    }
    const gatewayText = (text, ok) => { for (const d of verdicts) if (d.dataset.way === 'gateway') { d.textContent = text || ''; d.className = 'verdict' + (ok ? ' ok' : ''); } };

    v.reply = (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'state') setConnect(m.state);
      else if (m.type === 'verdict') {
        clearVerdicts();
        const d = verdicts.find((x) => x.dataset.way === m.way);
        if (m.way === 'gateway') gatewayText(m.text, m.ok);   // the company's form and the gateway way both
        else if (d) { d.textContent = m.text || ''; d.className = 'verdict' + (m.ok ? ' ok' : ''); }
        v.bdForce.hidden = !(m.way === 'bedrock' && m.canForce);
        v.logInPrivate.hidden = !(m.way === 'subscription' && m.privateRetry);
        v.saved.hidden = true;
      } else if (m.type === 'conflicts') {
        const list = Array.isArray(m.list) ? m.list : [];
        conflictKeys = list.map((x) => x.key);
        v.conflictList.textContent = '';
        const val = (x, none) => (x === undefined || x === null ? none : String(x));
        for (const x of list) v.conflictList.append(el('li', '', x.key + ': ' + val(x.from, '') + ' → ' + val(x.to, '(removed)')));
        v.conflicts.hidden = false; v.saved.hidden = true;
      } else if (m.type === 'saved') {
        clearVerdicts(); v.conflicts.hidden = true;
        v.savedNote.textContent = m.terminalNote || '';
        v.saved.hidden = false;
      } else if (m.type === 'gatewayState') setGateway(m.state);
      else if (m.type === 'gatewayKeyFailed') { helperEnded(true); clearVerdicts(); noteOff(); gatewayText(m.text, false); v.saved.hidden = true; show(); }
      else if (m.type === 'gatewayError') { helperEnded(true); clearVerdicts(); noteOff(); held = ''; gatewayText(m.text, false); v.saved.hidden = true; show(); }
      else if (m.type === 'gatewayVerdict') {
        helperEnded(true); noteOff(); show();
        const keep = held;   // Save anyway is offered: the token checked is held for it
        clearVerdicts(); gatewayText(m.text, false); v.saved.hidden = true;
        v.gwForce.hidden = !m.canForce || !!companyName();
        held = v.gwForce.hidden ? '' : keep;
      } else if (m.type === 'gatewaySaved') {
        helperEnded(false); clearVerdicts(); held = '';
        v.fitNote.textContent = m.note || '';
        setGateway(m.state);
      }
    };
    // the answer to Get a key ends the helper's run (one that saved nothing and said nothing included)
    v.replied = () => { if (keyRunning) { helperEnded(false); show(); } };
    // an error (Agents isn't running) drops Save anyway and the held token too
    v.agentsError = (text) => { v.error.textContent = text || ''; v.error.hidden = !text; if (text) { held = ''; v.gwForce.hidden = true; helperEnded(true); show(); } };
    // a page opened (or reloaded) while a key is being fetched learns it from the host; only running is taken from
    // it: a run this page started ends with its answer, not with a state sent before that answer
    v.update = () => { if (helper() && state.claude.keyRunning) keyRunning = true; show(); };
    v.onFirstOpen = () => { agents({ type: 'gatewayReady' }); agents({ type: 'ready' }); };
  }

  // ---- the page's calls
  return {
    // body: where the control goes; lasting: where what stays in sight when body is closed goes (after it)
    build(id, body, lasting) {
      if (!BUILD[id]) return null;
      const v = { body, lasting };
      BUILD[id](v);
      built.set(id, v);
      if (state && v.update) v.update(state);
      return {
        rows: (list) => { rows = Array.isArray(list) ? list : []; if (v.rows) v.rows(); },
        onFirstOpen: v.onFirstOpen, reply: v.reply, replied: v.replied, agentsError: v.agentsError, jiraError: v.jiraError,
      };
    },
    show(s) {
      state = s;
      for (const v of built.values()) if (v.update) v.update(s);
    },
  };
}

function pageHelpersScript() {
  return PageHelpers.toString();
}

function signInControlsScript() {
  return SignInControls.toString();
}

module.exports = { STEP_PAGE_CSS, pageHelpersScript, signInControlsScript, JIRA_TOKEN_PAGE };
