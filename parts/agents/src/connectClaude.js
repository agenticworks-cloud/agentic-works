'use strict';
// The page of Agents: Connect Claude…: the ways Claude can run, one section each, in order: an LLM gateway, the Claude
// subscription, an Anthropic API key, AWS Bedrock; then a line for Codex alone (Not Now, then a Codex tab's footer).
// No Codex-only way: it did nothing Not Now doesn't (Sean, 2026-11-24, 0.4.3). With a company gateway (state.company)
// the page offers that gateway only, and a line on switching a tab's backend in its footer instead, Codex's too.
// Bedrock's form, and anything about AWS, shows only once Bedrock is picked (state.bedrockOpen). The host does each
// way's work (the gateway form, the login, the checks, the saves) and answers; the page never holds a saved key, only
// whether there is one. The terminal box asks for terminal claude's settings too.
// Messages, page to host: ready; gateway; subscription {privateWindow?}; apiKey {key}; bedrockPick; bedrock {profile,
// region, force}; terminal {on}; replace {keys}; keep; newTab. Host to page: state {state} (its takesCode: with VS Code
// in a browser, whose Claude sign-in opens there and not in a terminal, in the page's words); verdict {way, text, ok,
// canForce, privateRetry?}: a refused Log In's offers Log In in a Private Window (note 230, "Where a sign-in opens");
// conflicts {way, list: [{key, from, to}]} (masked); saved {way, terminalNote}. No VS Code dependency. (Sean, 2026-11-24)
// Add a Profile (note 230) is the same panel in add mode (state.add): a name first, then Claude's ways, then Codex's,
// each with its form (a gateway's with today's optional model names); the host checks and saves. The page checks the
// name against state.add.names, as profiles.js nameError does, and posts nothing for a name that is missing or taken.
// ChatGPT's sign-in shows while no profile has it (add.chatgpt). The Claude sign-in offers ~/.claude's login while no
// profile has ~/.claude (add.claudeLogin, add.claudeDirFree); any other sign-in is in a folder of its own, which Windows
// doesn't get (add.ownFolders). Sign In… sends the Account email typed beside it (`account`), which the host checks.
// The Label box (note 232) shows where the host says a label can be had, by sending one (add.label, edit.label): in the
// Claude sign-in's section as a profile is added, under the name and icon on Change…. `label` is posted only then.
// Change… is add mode on one profile (state.add.edit {id, name, section, keySet?, baseUrl?, models?}, or {id, gone}):
// its way's section alone, its name and settings filled in, never a key (keySet says one is saved, kept when the key is
// left empty); every post carries `edit`, the profile's id. A Bedrock profile's form comes open, with its own AWS
// profile and region (state.bedrock).
// Page to host: addProfile {name, vendor, way, edit?, icon?, label?, key?, baseUrl?, models?, force?, profile?,
// region?, useLogin?, account?}; bedrockPick; privateSignIn {id}, Sign In in a Private Window under a refused sign-in
// whose verdict named the profile (privateRetry). Host to page: state; verdict {way, ...}, `way` a section's
// (codexBedrock for Codex's Bedrock) or 'name';
// added {way, text}, which clears the form (Change…: its keys, and the icon picked). Change… also gets state.add.icons
// ({id, name, light, dark, own}) and .icon, and a line form (edit.section 'line', edit.line) in place of a form.

const { MODEL_VARS } = require('./gateway');
const { MODEL_LABELS } = require('./gatewayForm');

function getConnectClaudeHtml({ nonce, cspSource, newTab = true }) {
  const models = MODEL_VARS.map((k) => `<label for="add-${k}">${MODEL_LABELS[k]}</label><input id="add-${k}" type="text" spellcheck="false" autocomplete="off">`).join('\n        ');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src ${cspSource};">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style nonce="${nonce}">
  :root { color-scheme: light dark; }
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 16px 24px; max-width: 600px; }
  h1 { font-size: 1.4em; font-weight: 600; margin: 0 0 6px; }
  h2 { font-size: 1.05em; font-weight: 600; margin: 0 0 4px; display: flex; gap: 8px; align-items: center; }
  p { line-height: 1.5; margin: 6px 0; }
  .muted { color: var(--vscode-descriptionForeground); }
  .way { margin: 12px 0; padding: 10px 12px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  .way.current { border-color: var(--vscode-focusBorder); }
  .badge { font-size: 0.8em; font-weight: normal; padding: 1px 6px; border-radius: 8px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .inuse { font-size: 0.85em; font-weight: normal; color: var(--vscode-descriptionForeground); }
  label { display: block; margin: 8px 0 4px; }
  input[type=text], input[type=email], input[type=password], select { width: 100%; box-sizing: border-box; padding: 4px 6px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 2px; outline: none; }
  input:focus, select:focus { border-color: var(--vscode-focusBorder); }
  #terminalRow { display: flex; gap: 6px; align-items: center; margin: 14px 0 0; }
  button { font: inherit; cursor: pointer; padding: 4px 14px; border-radius: 2px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .row { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
  #addIcons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  #addIcons button { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 76px; padding: 8px 6px; background: transparent; color: var(--vscode-foreground); border: 1px solid var(--vscode-widget-border, var(--vscode-contrastBorder, transparent)); }
  #addIcons button[aria-checked="true"] { border-color: var(--vscode-focusBorder); background: var(--vscode-list-activeSelectionBackground); }
  #addIcons img { width: 24px; height: 24px; }
  #addIcons img.dark { display: none; }
  body.vscode-dark #addIcons img.light, body.vscode-high-contrast:not(.vscode-high-contrast-light) #addIcons img.light { display: none; }
  body.vscode-dark #addIcons img.dark, body.vscode-high-contrast:not(.vscode-high-contrast-light) #addIcons img.dark { display: inline; }
  #addIcons .td { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .verdict { margin-top: 6px; white-space: pre-wrap; color: var(--vscode-errorForeground); }
  .verdict.ok { color: var(--vscode-foreground); }
  #conflicts, #saved { margin-top: 16px; padding: 10px 12px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  #conflictList { margin: 6px 0; padding-left: 20px; }
  h2.vendor { font-size: 1.15em; margin: 20px 0 0; }
  details { margin-top: 10px; } summary { cursor: pointer; }
  [hidden] { display: none !important; }
  code { font-family: var(--vscode-editor-font-family); }
</style></head>
<body>
  <h1 id="title">Connect Claude</h1>
  <div id="normal">
  <p class="muted">Choose how Claude tabs run. Only Claude tabs use the choice, unless the terminal box below is ticked.</p>
  <p id="connected" hidden><strong>Claude is connected.</strong> <span class="muted">You can choose another way at any time.</span></p>

  <section class="way" data-way="gateway">
    <h2><span class="name">An LLM gateway</span><span class="badge" id="recommended" hidden>Recommended</span><span class="inuse" hidden>in use</span></h2>
    <p class="muted" id="gatewayAbout">An Anthropic-compatible endpoint, such as a company's LLM proxy: its address and a key, in a short form.</p>
    <div class="row"><button type="button" id="gatewayBtn">Set Up…</button></div>
    <div class="verdict" id="verdict-gateway"></div>
  </section>

  <section class="way" data-way="subscription">
    <h2><span class="name">Claude subscription</span><span class="inuse" hidden>in use</span></h2>
    <p class="muted" id="subscriptionAbout">Your Claude plan, with Claude Code's own sign-in in a terminal.</p>
    <div class="row"><button type="button" id="subscriptionBtn">Log In</button><button type="button" class="secondary" id="subscriptionPrivate" hidden>Log In in a Private Window</button></div>
    <div class="verdict" id="verdict-subscription"></div>
  </section>

  <section class="way" data-way="apiKey">
    <h2><span class="name">Anthropic API key</span><span class="inuse" hidden>in use</span></h2>
    <p class="muted">Billed per token. The key is checked with Anthropic, then kept in <code>~/.config/agentic-works/anthropic-key</code>, readable by you alone.</p>
    <p id="apiKeySet" hidden>A key is saved. Paste another to replace it.</p>
    <label for="apiKey">Key</label>
    <input id="apiKey" type="password" placeholder="sk-ant-…" spellcheck="false" autocomplete="off">
    <div class="row"><button type="button" id="apiKeyBtn">Check and save</button></div>
    <div class="verdict" id="verdict-apiKey"></div>
  </section>

  <section class="way" data-way="bedrock">
    <h2><span class="name">AWS Bedrock</span><span class="inuse" hidden>in use</span></h2>
    <p class="muted">Claude through Amazon Bedrock, in a region you choose.</p>
    <div class="row" id="bedrockPickRow"><button type="button" id="bedrockPick">Use Bedrock…</button></div>
    <div id="bedrockForm" hidden>
      <p class="muted">An AWS profile or SSO sign-in already on this machine, and a region. Checked with the AWS CLI's model list.</p>
      <label for="profile">Profile</label>
      <select id="profile"></select>
      <label for="region">Region</label>
      <input id="region" type="text" spellcheck="false" autocomplete="off">
      <div class="row"><button type="button" id="bedrockBtn">Check and save</button><button type="button" class="secondary" id="bedrockForce" hidden>Save anyway</button></div>
    </div>
    <div class="verdict" id="verdict-bedrock"></div>
  </section>

  <p class="muted" id="codexNote">Only using Codex? Click Not Now, then open a Codex tab: its profile pill adds a ChatGPT sign-in, an OpenAI API key or Bedrock.</p>
  <p class="muted" id="switchNote" hidden>Using your own Claude subscription, an API key or Bedrock, or Codex? Click the profile pill in any tab's footer, then ＋ Add a profile…; a Codex tab's list adds a ChatGPT sign-in, an OpenAI API key or Bedrock.</p>

  <label id="terminalRow"><input type="checkbox" id="terminal"> <span>Use for <code>claude</code> in the terminal too (writes <code>~/.claude/settings.json</code>)</span></label>

  <div id="conflicts" hidden>
    <p><code>~/.claude/settings.json</code> already holds values of yours:</p>
    <ul id="conflictList"></ul>
    <div class="row"><button type="button" id="replace">Replace</button><button type="button" class="secondary" id="keep">Keep Mine</button></div>
  </div>

  <div id="saved" hidden>
    <p><strong>Saved.</strong> <span id="terminalNote"></span></p>
    ${newTab ? '<div class="row"><button type="button" id="newTab">New Claude Tab</button></div>' : ''}
  </div>
  </div>

  <div id="add" hidden>
    <p class="muted" id="addAbout"></p>
    <div id="addNameBox">
    <label for="addName">Name</label>
    <input id="addName" type="text" maxlength="200" placeholder="Work, Personal, …" spellcheck="false" autocomplete="off">
    <div class="verdict" id="verdict-add-name"></div>
    </div>
    <div id="addIconBox">
    <label id="addIconLabel">Icon</label>
    <div id="addIcons" role="radiogroup" aria-labelledby="addIconLabel"></div>
    </div>
    <div id="addLabelBox" hidden>
    <label for="addLabel">Label</label>
    <input id="addLabel" type="text" maxlength="40" spellcheck="false" autocomplete="off" aria-describedby="addLabelAbout">
    <p class="muted" id="addLabelAbout">Accounts with the same label make a group. Leave it empty for none.</p>
    </div>

    <h2 class="vendor">Claude</h2>
    <section class="way" data-way="signIn">
      <h2><span class="name">Claude sign-in</span></h2>
      <p class="muted" id="addSignInAbout"></p>
      <div id="addAccountBox">
      <label for="addAccount">Account email</label>
      <input id="addAccount" type="email" maxlength="320" placeholder="you@example.com" spellcheck="false" autocomplete="off">
      </div>
      <div class="row"><button type="button" id="addUseLogin" hidden>Use This Login</button><button type="button" id="addSignIn">Sign In…</button><button type="button" class="secondary" id="addPrivateSignIn" hidden>Sign In in a Private Window</button></div>
      <div class="verdict" id="verdict-add-signIn"></div>
    </section>
    <section class="way" data-way="gateway">
      <h2><span class="name">AI gateway</span></h2>
      <p class="muted">An Anthropic-compatible endpoint, such as a company's LLM proxy: its address and a key, checked with it, then kept in a file of the profile's own.</p>
      <label for="addBaseUrl">Base URL</label>
      <input id="addBaseUrl" type="text" placeholder="https://…" spellcheck="false" autocomplete="off">
      <label for="addGatewayKey">Key</label>
      <p class="muted" id="addGatewayKeySet" hidden>A key is saved: leave Key empty to keep it, or paste another.</p>
      <input id="addGatewayKey" type="password" spellcheck="false" autocomplete="off">
      <details id="addModels">
        <summary>Model names (optional)</summary>
        <p class="muted">The gateway's names for Claude Code's models, if they differ. Leave empty for Claude Code's own.</p>
        ${models}
      </details>
      <div class="row"><button type="button" id="addGatewayBtn">Check and save</button><button type="button" class="secondary" id="addGatewayForce" hidden>Save anyway</button></div>
      <div class="verdict" id="verdict-add-gateway"></div>
    </section>
    <section class="way" data-way="apiKey">
      <h2><span class="name">Anthropic API key</span></h2>
      <p class="muted">Billed per token. The key is checked with Anthropic, then kept in a file of the profile's own, readable by you alone.</p>
      <label for="addApiKey">Key</label>
      <p class="muted" id="addApiKeySet" hidden>A key is saved: leave Key empty to keep it, or paste another.</p>
      <input id="addApiKey" type="password" placeholder="sk-ant-…" spellcheck="false" autocomplete="off">
      <div class="row"><button type="button" id="addApiKeyBtn">Check and save</button></div>
      <div class="verdict" id="verdict-add-apiKey"></div>
    </section>
    <section class="way" data-way="bedrock">
      <h2><span class="name">Bedrock</span></h2>
      <p class="muted">Claude through Amazon Bedrock, in a region you choose.</p>
      <div class="row" id="addBedrockPickRow"><button type="button" id="addBedrockPick">Use Bedrock…</button></div>
      <div id="addBedrockForm" hidden>
        <p class="muted">An AWS profile or SSO sign-in already on this machine, and a region. Checked with the AWS CLI's model list.</p>
        <label for="addAwsProfile">Profile</label>
        <select id="addAwsProfile"></select>
        <label for="addRegion">Region</label>
        <input id="addRegion" type="text" spellcheck="false" autocomplete="off">
        <div class="row"><button type="button" id="addBedrockBtn">Check and save</button><button type="button" class="secondary" id="addBedrockForce" hidden>Save anyway</button></div>
      </div>
      <div class="verdict" id="verdict-add-bedrock"></div>
    </section>

    <h2 class="vendor">Codex</h2>
    <section class="way" data-way="chatgpt">
      <h2><span class="name">ChatGPT sign-in</span></h2>
      <p class="muted" id="addChatgptAbout"></p>
      <div class="row"><button type="button" id="addChatgptBtn">Log In…</button></div>
      <div class="verdict" id="verdict-add-chatgpt"></div>
    </section>
    <section class="way" data-way="openaiKey">
      <h2><span class="name">OpenAI API key</span></h2>
      <p class="muted">Billed per token. The key is checked with OpenAI, then kept in a file of the profile's own, readable by you alone.</p>
      <label for="addOpenaiKey">Key</label>
      <p class="muted" id="addOpenaiKeySet" hidden>A key is saved: leave Key empty to keep it, or paste another.</p>
      <input id="addOpenaiKey" type="password" placeholder="sk-…" spellcheck="false" autocomplete="off">
      <div class="row"><button type="button" id="addOpenaiKeyBtn">Check and save</button></div>
      <div class="verdict" id="verdict-add-openaiKey"></div>
    </section>
    <section class="way" data-way="line">
      <p id="addLine"></p>
      <div class="row"><button type="button" id="addLineBtn">Save</button></div>
      <div class="verdict" id="verdict-add-line"></div>
    </section>
    <section class="way" data-way="codexBedrock">
      <h2><span class="name">Bedrock</span></h2>
      <p class="muted">Codex through Amazon Bedrock, with this machine's AWS settings for Codex.</p>
      <div class="row"><button type="button" id="addCodexBedrockBtn">Check and save</button><button type="button" class="secondary" id="addCodexBedrockForce" hidden>Save anyway</button></div>
      <div class="verdict" id="verdict-add-codexBedrock"></div>
    </section>
  </div>
<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const WAYS = ['gateway', 'subscription', 'apiKey', 'bedrock'], COMPANY_WAYS = ['gateway'];
  let profiles = [], defaultRegion = 'us-east-1', conflictKeys = [];
  // add mode: whether the page is in it, the names taken (as profiles.js compares them), and Bedrock's AWS profiles;
  // Change… (editing: the profile, as the host describes it), and the id of the one the form was last filled for
  const ADD_WAYS = ['name', 'signIn', 'gateway', 'apiKey', 'bedrock', 'chatgpt', 'openaiKey', 'codexBedrock', 'line'];
  const FORCE = { gateway: 'addGatewayForce', bedrock: 'addBedrockForce', codexBedrock: 'addCodexBedrockForce' };
  const MODELS = ${JSON.stringify(MODEL_VARS)};
  const KEY_FIELDS = ['addGatewayKey', 'addApiKey', 'addOpenaiKey'];
  const FORM_FIELDS = ['addName', 'addAccount', 'addLabel', 'addBaseUrl'].concat(KEY_FIELDS, MODELS.map((k) => 'add-' + k));
  const KEY_SET = { gateway: 'addGatewayKeySet', apiKey: 'addApiKeySet', openaiKey: 'addOpenaiKeySet' };
  const ADD_ABOUT = 'A profile is one way to run Claude or Codex, under a name of yours. A tab is put on a profile in its footer.';
  let adding = false, editing = null, filledFor = '', picked = '', shownIcon = '', taken = [], addAws = [], addRegion = 'us-east-1';
  // the profile whose refused sign-in Sign In in a Private Window would sign in again, as the host named it (note 230)
  let privateFor = '';
  // what Change… filled the Label box with, trimmed; null as a profile is added
  let filledLabel = null;
  const post = (m) => vscode.postMessage(m);
  function clearVerdicts() { for (const w of WAYS) { $('verdict-' + w).textContent = ''; $('verdict-' + w).className = 'verdict'; } $('bedrockForce').hidden = true; $('subscriptionPrivate').hidden = true; }
  function clearAddVerdicts() { for (const w of ADD_WAYS) { $('verdict-add-' + w).textContent = ''; $('verdict-add-' + w).className = 'verdict'; } for (const id of Object.values(FORCE)) $(id).hidden = true; $('addPrivateSignIn').hidden = true; }
  function show(st) {
    adding = !!(st.add && typeof st.add === 'object');
    editing = adding && st.add.edit && typeof st.add.edit === 'object' ? st.add.edit : null;
    $('title').textContent = editing ? 'Change a Profile' : adding ? 'Add a Profile' : 'Connect Claude';
    $('normal').hidden = adding; $('add').hidden = !adding;
    if (adding) showAdd(st); else showNormal(st);
  }
  /** Where a Claude sign-in runs: in a terminal or, with VS Code in a browser, in that browser (note 230). */
  const signInIn = (st) => (st.takesCode ? 'your browser' : 'a terminal');
  /** A Bedrock form's AWS profile list: default credentials, then each profile; the one chosen picked when it is listed. */
  function fillAws(sel, list, chosen) {
    sel.textContent = '';
    const opt = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.append(o); };
    opt('', 'default credentials');
    for (const p of list) opt(p.name, p.name);
    sel.value = list.some((p) => p.name === chosen) ? chosen : '';
  }
  function showAdd(st) {
    const a = st.add;
    taken = (Array.isArray(a.names) ? a.names : []).map((n) => String(n).trim().toLowerCase());
    // the Claude sign-in: ~/.claude's login, to use, while no profile has ~/.claude; a Sign In there while it is free and
    // signed out; any other in a folder of the profile's own, so that ~/.claude's login is never replaced
    const login = a.claudeDirFree && a.claudeLogin ? String(a.claudeLogin) : '';
    const own = !(a.claudeDirFree && !a.claudeLogin);
    $('addUseLogin').hidden = !login;
    $('addSignIn').hidden = own && !a.ownFolders;
    $('addAccountBox').hidden = $('addSignIn').hidden;   // Sign In…'s alone: Use This Login takes ~/.claude's account
    const SHARES = 'a folder of the profile\\'s own, which shares ~/.claude\\'s settings, skills and conversations';
    $('addSignInAbout').textContent = login ? '~/.claude is signed in as ' + login + '. Use This Login' + (a.ownFolders ? ', or sign in another account in ' + SHARES + '.' : '.')
      : !own ? 'Your Claude plan, or your company\\'s: Claude Code\\'s own sign-in, in ' + signInIn(st) + ', into ~/.claude.'
        : a.ownFolders ? 'Your Claude plan, or your company\\'s: Claude Code\\'s own sign-in, in ' + signInIn(st) + ', into ' + SHARES + '.'
          : '~/.claude is another profile\\'s, and a sign-in in a folder of its own isn\\'t offered on Windows.';
    // ChatGPT's sign-in, while no profile has it: ~/.codex's login, or Log In
    $('addChatgptBtn').textContent = a.codexLogin ? 'Use This Login' : 'Log In…';
    $('addChatgptAbout').textContent = a.codexLogin ? 'Codex is logged in to ChatGPT on this machine (~/.codex): the profile uses that login.' : 'Your ChatGPT plan: Log In opens ChatGPT\\'s sign-in page in your browser.';
    // Sign In in a Private Window, while the host still offers it: a panel turned to another form drops it (note 230)
    privateFor = a.privateRetry ? String(a.privateRetry) : '';
    $('addPrivateSignIn').hidden = !privateFor;
    $('addBedrockForm').hidden = !st.bedrockOpen;
    $('addBedrockPickRow').hidden = !!st.bedrockOpen;
    addAws = Array.isArray(st.profiles) ? st.profiles : [];
    const b = st.bedrock || {};
    addRegion = b.region || 'us-east-1';
    fillAws($('addAwsProfile'), addAws, b.profile);
    $('addRegion').value = addRegion;
    // Change…: one profile's way alone, its name and settings filled in, never a key; Add: every way. The form starts
    // empty for another profile, or for Add after a change
    const e = editing, gone = !!(e && e.gone), id = e ? String(e.id) : '';
    if (id !== filledFor) { picked = ''; for (const f of FORM_FIELDS) $(f).value = ''; $('addModels').open = false; filledFor = id; }
    $('addAbout').textContent = !e ? ADD_ABOUT : gone ? 'This profile is no longer listed: it was removed, in another window say.'
      : e.section === 'line' ? (typeof e.label === 'string' ? 'Change its name, its icon or its label.' : 'Change its name, or its icon.') : 'Change its name, its icon, or its settings. Its way stays: for another way, add a profile.';
    $('addNameBox').hidden = gone;
    $('addIconBox').hidden = !e || gone;
    shownIcon = e && !gone ? String(a.icon || '') : '';
    fillIcons(e && !gone && Array.isArray(a.icons) ? a.icons : []);
    for (const h of document.querySelectorAll('#add h2.vendor')) h.hidden = !!e;
    for (const sec of document.querySelectorAll('#add .way')) sec.hidden = e ? gone || sec.dataset.way !== e.section : sec.dataset.way === 'line' || (sec.dataset.way === 'chatgpt' && !a.chatgpt);
    for (const [section, box] of Object.entries(KEY_SET)) $(box).hidden = !(e && !gone && e.section === section && e.keySet);
    // the Label box, moved to where this form has it; moved only then, as a box that is moved loses the focus
    const above = $(e ? 'addIconBox' : 'addAccountBox');
    if (above.nextElementSibling !== $('addLabelBox')) above.after($('addLabelBox'));
    $('addLabelBox').hidden = e ? typeof e.label !== 'string' : typeof a.label !== 'string' || ($('addSignIn').hidden && $('addUseLogin').hidden);
    filledLabel = null;
    if (!e || gone) return;
    $('addName').value = String(e.name || '');
    $('addLabel').value = String(e.label || '');
    filledLabel = $('addLabel').value.trim();
    if (e.section === 'line') $('addLine').textContent = String(e.line || '');
    if (e.section === 'gateway') {
      $('addBaseUrl').value = String(e.baseUrl || '');
      const m = e.models && typeof e.models === 'object' ? e.models : {};
      for (const k of MODELS) $('add-' + k).value = String(m[k] || '');
      $('addModels').open = MODELS.some((k) => m[k]);
    }
  }
  /** Change…'s Icon row: a tile for each icon offered, the pick (or, with none, the profile's icon) checked. */
  function fillIcons(tiles) {
    const row = $('addIcons');
    row.textContent = '';
    for (const t of tiles) {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.icon = String(t.id);
      for (const theme of ['light', 'dark']) { const img = document.createElement('img'); img.className = theme; img.alt = ''; img.setAttribute('src', String(t[theme] || '')); b.append(img); }
      const name = document.createElement('span'); name.className = 'tn'; name.textContent = String(t.name || ''); b.append(name);
      if (t.own) { const d = document.createElement('span'); d.className = 'td'; d.textContent = 'default'; b.append(d); }
      b.addEventListener('click', () => pick(b));
      row.append(b);
    }
    markIcon();
  }
  const iconTiles = () => [...$('addIcons').querySelectorAll('[role=radio]')];
  /**
   * The tile checked is the pick, else the profile's icon; it alone is in the tab order. With none checked (the
   * profile's icon isn't offered here), the first is, unchecked until it is picked, as in any radio group.
   */
  function markIcon() {
    const now = picked || shownIcon, all = iconTiles();
    for (const b of all) { const on = b.dataset.icon === now; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
    if (all.length && !all.some((b) => b.tabIndex === 0)) all[0].tabIndex = 0;
  }
  function pick(b) { picked = b.dataset.icon; markIcon(); b.focus(); }
  $('addIcons').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = iconTiles(), at = all.indexOf(e.target.closest('[role=radio]'));
    if (!step || at < 0) return;
    e.preventDefault();
    pick(all[(at + step + all.length) % all.length]);
  });
  /** The name typed, trimmed, when it is one a profile can take; else null, and why said by the name box. */
  function addName() {
    const n = $('addName').value.trim();
    clearAddVerdicts();
    const why = !n ? 'A profile needs a name.' : taken.includes(n.toLowerCase()) ? '"' + n + '" is taken.' : '';
    if (why) { $('verdict-add-name').textContent = why; return null; }
    return n;
  }
  // Change…'s posts name the profile changed (edit)
  // the label goes with a Claude sign-in alone, while its box is shown, and on Change… only once the box says something
  // else than it was filled with: it may have been changed elsewhere since. With none, the profile's stays
  const labelOf = (vendor, way) => {
    const label = $('addLabel').value.trim();
    return vendor === 'claude' && way === 'signIn' && !$('addLabelBox').hidden && label !== filledLabel ? { label } : {};
  };
  const add = (vendor, way, more) => { const name = addName(); if (name !== null) post(Object.assign({ type: 'addProfile', name, vendor, way }, more, labelOf(vendor, way), editing ? { edit: String(editing.id) } : {}, picked ? { icon: picked } : {})); };
  function showNormal(st) {
    const company = st.company || null;
    document.querySelector('#normal .way[data-way="gateway"] .name').textContent = company ? company.gatewayName : 'An LLM gateway';
    $('recommended').hidden = !company;
    $('gatewayAbout').textContent = company ? 'Your company\\'s gateway: get a key from its page, and it is checked before it is saved.' : 'An Anthropic-compatible endpoint, such as a company\\'s LLM proxy: its address and a key, in a short form.';
    // a company gateway: that gateway only; the other ways, Codex's too, are a tab footer's
    for (const sec of document.querySelectorAll('#normal .way')) sec.hidden = !!company && !COMPANY_WAYS.includes(sec.dataset.way);
    $('switchNote').hidden = !company;
    $('codexNote').hidden = !!company;   // the company's line names Codex's footer too
    $('bedrockForm').hidden = !st.bedrockOpen;
    $('bedrockPickRow').hidden = !!st.bedrockOpen;
    for (const sec of document.querySelectorAll('#normal .way')) {
      const cur = sec.dataset.way === st.connection;
      sec.classList.toggle('current', cur);
      sec.querySelector('.inuse').hidden = !cur;
    }
    $('connected').hidden = !st.connected;
    $('subscriptionAbout').textContent = 'Your Claude plan, with Claude Code\\'s own sign-in in ' + signInIn(st) + '.';
    $('subscriptionBtn').textContent = st.loggedIn ? 'Use the Subscription' : 'Log In';
    $('apiKeySet').hidden = !st.apiKeySet;
    $('apiKey').value = '';
    profiles = Array.isArray(st.profiles) ? st.profiles : [];
    const b = st.bedrock || {};
    defaultRegion = b.region || 'us-east-1';
    fillAws($('profile'), profiles, b.profile);
    $('region').value = defaultRegion;
    $('terminal').checked = !!(st.terminal && st.terminal.on);
  }
  $('profile').addEventListener('change', () => {
    const p = profiles.find((x) => x.name === $('profile').value);
    $('region').value = (p && p.region) || defaultRegion;
  });
  // add mode's buttons: each posts the name with its way's fields, trimmed; a key is never kept on the page
  $('addSignIn').addEventListener('click', () => add('claude', 'signIn', { account: $('addAccount').value.trim() }));
  $('addUseLogin').addEventListener('click', () => add('claude', 'signIn', { useLogin: true }));
  $('addPrivateSignIn').addEventListener('click', () => { clearAddVerdicts(); post({ type: 'privateSignIn', id: privateFor }); });
  const addModels = () => { const o = {}; for (const k of MODELS) o[k] = $('add-' + k).value.trim(); return o; };
  const gatewayAdd = (force) => add('claude', 'gateway', { baseUrl: $('addBaseUrl').value.trim(), key: $('addGatewayKey').value.trim(), models: addModels(), force: !!force });
  $('addGatewayBtn').addEventListener('click', () => gatewayAdd(false));
  $('addGatewayForce').addEventListener('click', () => gatewayAdd(true));
  $('addApiKeyBtn').addEventListener('click', () => add('claude', 'apiKey', { key: $('addApiKey').value.trim() }));
  $('addBedrockPick').addEventListener('click', () => { clearAddVerdicts(); post({ type: 'bedrockPick' }); });
  $('addAwsProfile').addEventListener('change', () => {
    const p = addAws.find((x) => x.name === $('addAwsProfile').value);
    $('addRegion').value = (p && p.region) || addRegion;
  });
  const bedrockAdd = (force) => add('claude', 'bedrock', { profile: $('addAwsProfile').value, region: $('addRegion').value.trim(), force: !!force });
  $('addBedrockBtn').addEventListener('click', () => bedrockAdd(false));
  $('addBedrockForce').addEventListener('click', () => bedrockAdd(true));
  $('addLineBtn').addEventListener('click', () => add(editing.vendor, editing.way));
  $('addChatgptBtn').addEventListener('click', () => add('codex', 'chatgpt'));
  $('addOpenaiKeyBtn').addEventListener('click', () => add('codex', 'openaiKey', { key: $('addOpenaiKey').value.trim() }));
  $('addCodexBedrockBtn').addEventListener('click', () => add('codex', 'bedrock', { force: false }));
  $('addCodexBedrockForce').addEventListener('click', () => add('codex', 'bedrock', { force: true }));
  $('terminal').addEventListener('change', () => post({ type: 'terminal', on: $('terminal').checked }));
  $('gatewayBtn').addEventListener('click', () => { clearVerdicts(); post({ type: 'gateway' }); });
  $('subscriptionBtn').addEventListener('click', () => { clearVerdicts(); post({ type: 'subscription' }); });
  $('subscriptionPrivate').addEventListener('click', () => { clearVerdicts(); post({ type: 'subscription', privateWindow: true }); });
  $('bedrockPick').addEventListener('click', () => { clearVerdicts(); post({ type: 'bedrockPick' }); });
  $('apiKeyBtn').addEventListener('click', () => { clearVerdicts(); $('saved').hidden = true; post({ type: 'apiKey', key: $('apiKey').value.trim() }); });
  const bedrock = (force) => { clearVerdicts(); $('saved').hidden = true; post({ type: 'bedrock', profile: $('profile').value, region: $('region').value.trim(), force: !!force }); };
  $('bedrockBtn').addEventListener('click', () => bedrock(false));
  $('bedrockForce').addEventListener('click', () => bedrock(true));
  $('replace').addEventListener('click', () => { $('conflicts').hidden = true; post({ type: 'replace', keys: conflictKeys.slice() }); });
  $('keep').addEventListener('click', () => { $('conflicts').hidden = true; post({ type: 'keep' }); });
  if ($('newTab')) $('newTab').addEventListener('click', () => post({ type: 'newTab' }));
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'state') { show(m.state || {}); $('conflicts').hidden = true; }
    else if (m.type === 'verdict' && adding) {
      clearAddVerdicts();
      const v = $('verdict-add-' + m.way);
      if (v) { v.textContent = m.text || ''; v.className = 'verdict' + (m.ok ? ' ok' : ''); }
      if (FORCE[m.way]) $(FORCE[m.way]).hidden = !m.canForce;
      privateFor = m.privateRetry ? String(m.privateRetry) : '';
      $('addPrivateSignIn').hidden = !privateFor;
    } else if (m.type === 'added') {
      if (!adding) return;
      clearAddVerdicts();
      const v = $('verdict-add-' + m.way);
      if (v) { v.textContent = m.text || ''; v.className = 'verdict ok'; }
      picked = ''; markIcon();   // saved: its icon is the profile's now
      for (const id of editing ? KEY_FIELDS : FORM_FIELDS) $(id).value = '';   // Change… keeps the profile's name and settings shown
    } else if (m.type === 'verdict') {
      clearVerdicts();
      const v = $('verdict-' + m.way);
      if (v) { v.textContent = m.text || ''; v.className = 'verdict' + (m.ok ? ' ok' : ''); }
      $('bedrockForce').hidden = !(m.way === 'bedrock' && m.canForce);
      $('subscriptionPrivate').hidden = !m.privateRetry;
      $('saved').hidden = true;
    } else if (m.type === 'conflicts') {
      const list = Array.isArray(m.list) ? m.list : [];
      conflictKeys = list.map((c) => c.key);
      const ul = $('conflictList'); ul.textContent = '';
      for (const c of list) { const li = document.createElement('li'); li.textContent = c.key + ': ' + (c.from === undefined || c.from === null ? '' : c.from) + ' \\u2192 ' + (c.to === undefined || c.to === null ? '(removed)' : c.to); ul.append(li); }
      $('conflicts').hidden = false; $('saved').hidden = true;
    } else if (m.type === 'saved') {
      clearVerdicts();
      $('conflicts').hidden = true;
      $('terminalNote').textContent = m.terminalNote || '';
      $('saved').hidden = false;
    }
  });
  post({ type: 'ready' });
})();
</script>
</body></html>`;
}

module.exports = { getConnectClaudeHtml };
