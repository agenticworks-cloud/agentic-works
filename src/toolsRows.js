'use strict';
// The rows of Connect Your Tools, as page-side source shared by every page that shows them (the tools page and the
// Get started page). toolsRowsScript() defines `function ToolsList(container, post, { alone })` returning { show(rows),
// focus() }; each row is drawn once and kept in its place across updates, so a token being typed survives, and the
// cursor with it. post(type, id, extra) sends a row's message: connect, token {token}, openPage, copyAndOpen, replace,
// githubSignIn. The rows never hold a token.
// Over the rows, with more than one, how many are connected. A connected row is folded to its name and state; a click
// on its name opens or folds it. A row that turns connected takes the view, and the focus, to the next row not
// connected (after it, else the first before it), so that the next one is in front without a scroll.
// `alone`: one tool's row under a heading that names the tool (Get started's step for it): without the row's own name
// or the space that parts rows, and never folded. focus() puts the focus on the first row's first control that can be
// used.
// No VS Code dependency.

const TOOLS_ROWS_CSS = `
  .tool h2 { font-size: 1.05em; font-weight: 600; margin: 0 0 4px; }
  .tool p { line-height: 1.5; margin: 6px 0; }
  .about { color: var(--vscode-descriptionForeground); }
  .tool { margin: 0; padding: 10px 0; }
  .tool + .tool { border-top: 1px solid var(--vscode-panel-border); }
  .tool.alone { padding: 0; }
  .state { margin: 6px 0; white-space: pre-wrap; }
  .state.bad { color: var(--vscode-errorForeground); }
  .promptLine { margin: 8px 0; }
  .promptLine b { font-family: var(--vscode-editor-font-family); }
  .promptDetails { margin: 4px 0; color: var(--vscode-descriptionForeground); }
  .promptDetails summary { cursor: pointer; }
  .prompt { margin: 8px 0; padding: 6px 8px; white-space: pre-wrap; font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); border-radius: 2px; }
  .tool input[type=password] { flex: 1; box-sizing: border-box; padding: 4px 6px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 2px; outline: none; }
  .tool input:focus { border-color: var(--vscode-focusBorder); }
  .tool button { font: inherit; cursor: pointer; padding: 4px 14px; border-radius: 2px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .tool button:hover { background: var(--vscode-button-hoverBackground); }
  .tool button:disabled { opacity: 0.5; cursor: default; }
  .tool button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .tool .row { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
  .conflict { margin-top: 8px; }
  .tool [hidden] { display: none !important; }
  .tool[hidden] { display: none !important; }
  .count { margin: 6px 0; color: var(--vscode-descriptionForeground); }
  .tool.connected .name { cursor: pointer; }
  .tool.folded { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; padding: 6px 0; }
  .tool.folded > * { display: none; }
  .tool.folded > .name, .tool.folded > .state { display: block; margin: 0; }
`;

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
function ToolsList(container, post, { alone = false } = {}) {
  const views = new Map();   // id → the row's elements, kept across updates
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (text, cls, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const count = el('p', 'count');
  count.setAttribute('role', 'status');
  count.hidden = true;
  container.prepend(count);

  function stateText(r) {
    if (r.state === 'connected') return /^Signed in\. Off\b/.test(r.reason) ? r.reason : 'Connected';   // the skill catalog, off (tools.js CATALOG_OFF)
    if (r.state === 'checking') return 'Checking…';
    if (r.state === 'connecting') return r.reason ? 'Connecting… ' + r.reason : 'Connecting…';
    if (r.state === 'unknown') return 'Not checked yet';
    if (r.signedIn) {
      // signed in, but Claude Code wasn't given the server: Tools' reasons for that already start "Signed in, but"
      if (/^Signed in\b/.test(r.reason)) return r.reason;
      return 'Signed in, but couldn\'t register' + (r.reason ? ': ' + r.reason : '');
    }
    if (r.notYet && r.reason) return r.reason;   // nothing tried yet: no fault to report
    return r.reason ? 'Not connected: ' + r.reason : 'Not connected';
  }

  // A sign-in tool's prompt as one line from its link and code: its own text is often written for an agent (what to
  // call next), so with a link or a code that text waits, closed, under Details; with neither, it is the only guide
  const where = (url) => String(url).replace(/^https?:\/\//, '').replace(/\/$/, '');
  function promptLine(pr) {
    if (pr.url && pr.code) return ['Enter the code ', pr.code, ' at ' + where(pr.url)];
    if (pr.code) return ['Enter the code ', pr.code, ''];
    if (pr.url) return ['Open ' + where(pr.url) + ' to sign in'];
    return null;
  }

  function saveable(v) { if (v.save) v.save.disabled = !!v.busy || !v.token.value.trim(); }

  function make(r) {
    const v = { id: r.id, root: el('section', 'tool') };
    v.root.dataset.id = r.id;
    v.name = el('h2', 'name');
    v.name.hidden = alone;
    v.opened = false;   // a connected row opened by a click on its name
    const toggle = () => { if (v.connected) { v.opened = !v.opened; fold(v); } };
    v.name.addEventListener('click', toggle);
    v.name.addEventListener('keydown', (e) => { if (v.connected && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } });
    v.about = el('p', 'about');
    v.state = el('p', 'state');
    v.root.append(v.name, v.about, v.state);
    v.buttons = [];
    if (r.kind === 'tokenPage') {
      v.open = button('Open the page', 'secondary', () => post('openPage', r.id));
      v.token = el('input');
      v.token.type = 'password';
      v.token.placeholder = 'Paste the token';
      v.token.spellcheck = false;
      v.token.autocomplete = 'off';
      v.save = button('Check and save', '', () => {
        post('token', r.id, { token: v.token.value.trim() });
        v.token.value = '';
        saveable(v);
      });
      // Check and save waits for a token: with an empty box it has nothing to check (a disabled button ignores click())
      v.token.addEventListener('input', () => saveable(v));
      v.token.addEventListener('keydown', (e) => { if (e.key === 'Enter') v.save.click(); });
      const a = el('div', 'row'); a.append(v.open);
      const b = el('div', 'row'); b.append(v.token, v.save);
      v.root.append(a, b);
      v.buttons.push(v.open, v.save);
    } else {
      v.connect = button(r.button || 'Connect', '', () => post('connect', r.id));
      const a = el('div', 'row'); a.append(v.connect);
      v.root.append(a);
      v.buttons.push(v.connect);
    }
    v.prompt = el('div');
    v.promptLine = el('p', 'promptLine');
    v.promptDetails = el('details', 'promptDetails');
    v.promptText = el('div', 'prompt');
    v.promptDetails.append(el('summary', '', 'Details'), v.promptText);
    v.promptAlone = el('div', 'prompt promptAlone');
    v.copy = button('Copy code and open', '', () => post('copyAndOpen', r.id));
    const p = el('div', 'row'); p.append(v.copy);
    v.prompt.append(v.promptLine, v.promptAlone, p, v.promptDetails);
    v.github = button('Sign In to GitHub', '', () => post('githubSignIn', r.id));
    v.githubRow = el('div', 'row'); v.githubRow.append(v.github);
    v.conflict = el('div', 'conflict');
    v.conflictText = el('p');
    v.replace = button('Replace', '', () => post('replace', r.id));
    v.conflict.append(v.conflictText, v.replace);
    v.root.append(v.githubRow, v.prompt, v.conflict);
    return v;
  }

  function fold(v) {
    if (alone) return;
    const folded = v.connected && !v.opened;
    v.root.classList.toggle('folded', folded);
    if (v.connected) { v.name.tabIndex = 0; v.name.setAttribute('role', 'button'); v.name.setAttribute('aria-expanded', String(!folded)); }
    else { v.name.removeAttribute('tabindex'); v.name.removeAttribute('role'); v.name.removeAttribute('aria-expanded'); }
  }

  function update(v, r) {
    v.name.textContent = r.name || r.id;
    v.about.textContent = r.about || '';
    v.about.hidden = !r.about;
    v.state.textContent = stateText(r);
    v.state.className = 'state' + (r.state === 'notConnected' && !r.notYet ? ' bad' : '');
    v.root.className = 'tool' + (alone ? ' alone' : '') + (r.state === 'connected' ? ' connected' : '');
    v.connected = r.state === 'connected';
    if (!v.connected) v.opened = false;
    fold(v);
    const busy = r.state === 'checking' || r.state === 'connecting';
    for (const b of v.buttons) b.disabled = busy;
    v.busy = busy;
    saveable(v);
    const pr = r.prompt;
    v.prompt.hidden = !pr;
    if (pr) {
      const line = promptLine(pr);
      v.promptLine.hidden = !line;
      v.promptDetails.hidden = !line || !pr.text;
      v.promptAlone.hidden = !!line;
      v.promptText.textContent = line ? pr.text || '' : '';
      v.promptAlone.textContent = line ? '' : pr.text || '';
      if (line) {
        v.promptLine.replaceChildren(...line.map((t, i) => (i === 1 ? el('b', '', t) : document.createTextNode(t))));
      }
      v.copy.textContent = pr.url && pr.code ? 'Copy code and open' : pr.url ? 'Open' : 'Copy code';
      v.copy.hidden = !pr.url && !pr.code;
    }
    v.githubRow.hidden = r.action !== 'githubSignIn';
    v.github.disabled = busy;
    v.conflict.hidden = !r.conflict;
    v.conflictText.textContent = 'Claude Code already has a server named ' + r.id + '. Replace it with this one?';
    v.replace.disabled = busy;
  }

  // the next row not connected after the one at i, else the first before it
  function nextNotConnected(list, i) {
    for (const j of [...list.keys()].slice(i + 1).concat([...list.keys()].slice(0, i))) if (!list[j].connected) return list[j];
    return null;
  }

  function focusRow(v) {
    const first = [...v.root.querySelectorAll('button, input')].find((e) => !e.disabled && !e.closest('[hidden]'));
    if (first) first.focus({ preventScroll: true });
  }

  function show(rows) {
    const ids = new Set(rows.map((r) => r.id));
    const was = new Map([...views].map(([id, v]) => [id, v.connected]));
    for (const [id, v] of views) if (!ids.has(id)) { v.root.remove(); views.delete(id); }
    let last = count;
    for (const r of rows) {
      let v = views.get(r.id);
      if (!v || v.kind !== r.kind) {
        if (v) v.root.remove();
        v = make(r);
        v.kind = r.kind;
        views.set(r.id, v);
      }
      update(v, r);
      // in the rows' order, moved only when out of place: moving a row takes the focus out of a box being typed in
      if (last.nextElementSibling !== v.root) last.after(v.root);
      last = v.root;
    }
    const list = rows.map((r) => views.get(r.id));
    const n = list.filter((v) => v.connected).length;
    count.textContent = n + ' of ' + list.length + ' connected';
    count.hidden = list.length < 2;
    const turned = list.findIndex((v) => v.connected && was.get(v.id) === false);
    const next = turned < 0 ? null : nextNotConnected(list, turned);
    if (next) {
      if (typeof next.root.scrollIntoView === 'function') next.root.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      focusRow(next);
    }
  }

  return { show, focus() { const [first] = views.values(); if (first) focusRow(first); } };
}

const toolsRowsScript = () => ToolsList.toString();

module.exports = { TOOLS_ROWS_CSS, toolsRowsScript };
