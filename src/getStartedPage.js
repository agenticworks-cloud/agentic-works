'use strict';
// The page of Agentic Works: Get started: one column of steps, each a section with its name and a tick once done; the first
// step shown that isn't done is open, the others closed, and a click on a step's name opens or closes it. Every step's
// controls are in place: no step opens another panel. Beside the steps, the details of the current step: the one last
// opened or clicked, else the one opened for being the first not done, else the first; its name, then its longer text.
// In a narrow window nothing is beside them: each open step has its own details in it, under its controls. Each of the
// company's tools is a step, holding its row of src/toolsRows.js; once one is done, the step opened next comes into
// view, a tool's with the focus on its sign-in (moveOn).
// The host (Task 7, src/extension.js) sends the state, answers the messages
// and calls the parts' commands; the page holds no saved key or token, and empties a typed one as it sends it.
// The words (the heading, the steps' names, the company gateway's name) come from the state, never from here.
//
// Host to page: state {state}, state = { title, steps: [{ id, name, done, waiting, details, tool? }] (tool: on a
//   company tool's step, that tool's id, whose row it holds), email: { domain, value } or null,
//   claude: { companyGateway, keyCommand, keyRunning, takesCode? }, github: { logins }, teams: { rowId,
//   note, code }, jira: { rowId, site, email, form }, parts: [{ id, title, on }], companySignIn: { waiting, where,
//   text, privateOffered } or null }
//   (teams.code: { userCode, verificationUri } while the page's Teams sign-in waits on its code, else null; the
//   address is shown as text, never a link)
//   (companySignIn: the company's sign-in step's (note 821): its Sign In out, where its page opened, the last answer's
//   line, and whether Sign In in a Private Window is offered; while the code its page ends with is asked for, as only
//   with VS Code in a browser, `code` too, 'wanted' or 'checking', and the `email` to sign in as)
//   (details: HTML the host rendered from media/getstarted/, src/stepDetails.js, every word escaped there; the page
//   shows it as it is); rows {rows} (the tools rows, src/toolsRows.js); agents {replies, of}
//   (perch.connectClaude.request's replies; of: the request's type) or agents {error}; jira {error} (null once signed in);
//   email {error} (null once saved); skillPacks {packs: [{id, label, line, installed}], current, error?} or {busy: id}
//   (an install running) or {error} (no list); email {git} (after a save, once git is done: what it does with the address, ''
//   for nothing); companySignIn {of, text} (a companySignInRequest's answer, by its type: why the code isn't taken or the
//   link isn't copied, '' when it is); openStep {step} (that step opened, and its details shown, as a click on its name
//   does).
// Page to host: ready; agents {request} (a Connect Claude or renamed gateway form message: getKey runs the company's
//   key helper when there is one; cancelKey stops it; keyPage opens its key page); github; teamsCopyCode; teamsCancel;
//   notNow {step}; skillPacks (the packs, asked as the step first opens); skillPackPick {id}; codebaseOn; teamsSignIn; jiraSignIn; jiraForm {site, email, token}; emailSave {email}; part {id, on}; partsDone;
//   companySignIn {privateWindow?} (the sign-in step's Sign In; privateWindow: Sign In in a Private Window);
//   companySignInRequest {request} (while its code is asked for: {type: 'code', code}, {type: 'copyLink'} or {type:
//   'cancel'}); focusPage (then too: the keyboard, which the browser keeps from this page);
//   doneForNow (the link under the steps, there while one is left);
//   openSettings; tool {message} (a tools row's message, {type, id, ...}). No VS Code dependency. A link in the details
//   (https only: src/stepDetails.js) VS Code opens itself, as it does any link clicked in a webview, and in a trusted
//   workspace without asking; the host opening it too, with openExternal, opened it twice and asked first (2026-12-05).

const { TOOLS_ROWS_CSS, toolsRowsScript } = require('./toolsRows');
const { STEP_PAGE_CSS, pageHelpersScript, signInControlsScript, JIRA_TOKEN_PAGE } = require('./signInControls');

// Written as a real function (so it is linted and needs no escaping) and sent to the page as its source.
// The GitHub, Claude, Teams and Jira steps are the sign-in controls of src/signInControls.js.
function GetStarted(vscode, ToolsList, SignInControls, JIRA_TOKEN_PAGE) {
  const post = (m) => vscode.postMessage(m);
  const signIn = SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE);
  const { el, button, row, input, field, onEnter, toolPost } = PageHelpers(post);

  let state = null, rows = [];
  const views = new Map();     // step id → { root, body, update(state), ... }, kept across states
  const openIds = new Set();
  let auto = null;             // the step opened for being the first not done
  let chosen = null;           // the step last opened or clicked: its details are shown
  const wasDone = new Map();   // step id -> done in the last state: a step closes when it turns done

  // ---- the steps' controls
  const BUILD = {
    // the company's email step: an empty box showing your.name@<domain> in grey (or the company file's email.example
    // before the @), focused when the step opens; a bare name gets @<domain> on Save
    email(v) {
      v.box = input('email', 'email', '');
      v.box.autocomplete = 'email'; v.box.inputMode = 'email';
      v.domain = '';
      const typed = () => { const t = v.box.value.trim(); return t && v.domain && !t.includes('@') ? t + '@' + v.domain : t; };
      v.save = button('Save', '', () => post({ type: 'emailSave', email: typed() }));
      onEnter(v.box, v.save);
      v.focus = () => v.box.focus();
      v.error = el('p', 'error'); v.error.hidden = true; v.error.setAttribute('role', 'alert');
      v.prefill = '';   // what the box was last filled with
      v.body.append(field('Email', v.box), row(v.save, button('Not Now', 'secondary', () => post({ type: 'notNow', step: 'email' }))), v.error);
      // what git does with the address, from the last save: under the step's body, so that it stays in sight when the
      // step closes on turning done; always there, empty and taking no room until it has words, so that a screen
      // reader reads them out
      v.git = el('p', 'muted gitLine'); v.git.setAttribute('role', 'status');
      v.root.append(v.git);
      v.gitLine = (text) => { v.git.textContent = text || ''; };
      v.update = (s) => {
        const e = s.email || {};
        v.domain = typeof e.domain === 'string' ? e.domain : '';
        const example = typeof e.example === 'string' && e.example ? e.example : 'your.name';   // the company's own format, if it has one
        v.box.placeholder = v.domain ? example + '@' + v.domain : '';
        const value = typeof e.value === 'string' ? e.value : '';
        if (v.box.value === '' || v.box.value === v.prefill) { v.box.value = value; v.prefill = value; }
      };
      v.emailError = (text) => { v.error.textContent = text || ''; v.error.hidden = !text; };
    },

    // the company's sign-in step (note 821): the host has the Agents part sign its profile in; Sign In in a Private
    // Window only when the last answer offers it; that answer's line, read out; nothing to press while one waits. While
    // the state asks for the code its page ends with (only with VS Code in a browser, note 230), a box for it in the
    // buttons' place: a code typed goes with Continue or Enter, one pasted or dropped by itself, and the host says
    // whether it is whole
    companySignIn(v) {
      v.signInButton = button('Sign In', '', () => post({ type: 'companySignIn' }));
      v.privateButton = button('Sign In in a Private Window', 'secondary', () => post({ type: 'companySignIn', privateWindow: true }));
      v.signInNotNow = button('Not Now', 'secondary', () => post({ type: 'notNow', step: 'companySignIn' }));
      v.line = el('p', 'error'); v.line.hidden = true; v.line.setAttribute('role', 'alert');
      v.buttons = row(v.signInButton, v.privateButton, v.signInNotNow);
      const ask = (request) => post({ type: 'companySignInRequest', request });
      v.code = el('div'); v.code.hidden = true;
      v.account = el('p');
      const how = el('div'); how.id = 'signInCodeHow';   // read out with the box
      how.append(v.account, el('p', '', 'It ends with a code: copy it and paste it here.'));
      v.box = input('text', 'signInCode');
      v.box.setAttribute('aria-label', 'Code'); v.box.setAttribute('aria-describedby', how.id);
      v.goOn = button('Continue', '', () => ask({ type: 'code', code: v.box.value }));
      onEnter(v.box, v.goOn);
      v.codeError = el('p', 'error'); v.codeError.hidden = true; v.codeError.setAttribute('role', 'alert');
      v.codeNote = el('p', 'muted codeNote'); v.codeNote.setAttribute('role', 'status');   // always there, as the email step's git line
      const say = (note, error) => { v.codeNote.textContent = note; v.codeError.textContent = error; v.codeError.hidden = !error; };
      v.box.addEventListener('input', (e) => {
        say('', '');
        if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') v.goOn.click();
      });
      const links = el('p');
      links.append(button('Copy the link', 'link', () => ask({ type: 'copyLink' })), ' · ', button('Cancel', 'link', () => ask({ type: 'cancel' })));
      v.code.append(how, row(v.box, v.goOn), v.codeError, v.codeNote, links);
      v.focus = () => { if (!v.code.hidden) v.box.focus(); };
      // VS Code asks before it opens the page, and the keyboard it gives back is then on nothing here (Chrome drops what
      // had it as another frame takes it): on the box again, so that the code can be pasted straight away. No scrolling:
      // a click in the page is what may have brought the keyboard back
      window.addEventListener('focus', () => { if (!v.code.hidden && document.activeElement === document.body) v.box.focus({ preventScroll: true }); });
      // The page opens in another tab. When that comes in front just as VS Code gives the keyboard back, this page never
      // gets it (14 of 45 tries, the server 25 to 90 ms away): on the box as the person comes back, the first time only,
      // as later it is where they left it. From 158 on, Chrome lets no page in a web view take the keyboard by itself:
      // VS Code is asked for it, and gives it as above
      const free = () => document.activeElement === document.body || v.root.contains(document.activeElement);
      let comesBack = false;
      document.addEventListener('visibilitychange', () => {
        if (!comesBack || document.visibilityState !== 'visible') return;
        comesBack = false;
        if (!free()) return;
        v.focus();
        if (document.activeElement !== v.box) post({ type: 'focusPage' });
      });
      v.body.append(v.buttons, v.line, v.code);
      // the code's part goes, after Cancel or a refusal, with the keyboard in it, which is then on nothing: on Sign In,
      // once that can be pressed
      let goesBack = false;
      // the host's answer to what was asked: why a code isn't taken, its text chosen so that the next paste takes its
      // place (one taken changes nothing here: the states say how the sign-in goes on); or the link copied, the cursor
      // in the box for the code that comes next, or why not
      v.answered = (of, error) => {
        if (of === 'code' && !error) return;
        const copied = of === 'copyLink' && !error;
        say(copied ? 'The link is copied. Open it in a private window to sign in with another account.' : '', error);
        if (copied && free()) v.focus();
        if (of === 'code') { v.box.focus(); v.box.select(); }
      };
      v.update = (s) => {
        const c = s.companySignIn || {};
        const text = typeof c.text === 'string' ? c.text : '';
        v.line.textContent = text; v.line.hidden = !text;
        v.privateButton.hidden = !c.privateOffered;
        for (const b of [v.signInButton, v.privateButton, v.signInNotNow]) b.disabled = !!c.waiting;
        const checking = c.code === 'checking', asks = checking || c.code === 'wanted', begins = asks && v.code.hidden;
        goesBack = !asks && (goesBack || v.code.contains(document.activeElement));
        v.buttons.hidden = asks; v.code.hidden = !asks;
        v.account.textContent = 'Sign in on the page that opened' + (c.email ? ', as ' + c.email : '') + '.';
        if (checking !== v.box.readOnly) { say(checking ? 'Checking the code…' : '', ''); v.box.readOnly = checking; v.goOn.disabled = checking; }
        if (!asks) { v.box.value = ''; say('', ''); }   // used, or given up: none kept for the next sign-in
        if (begins) comesBack = true;
        if (begins && free()) v.focus();   // the cursor goes into the box as it comes, but not out of another step
        if (goesBack && !c.waiting) { goesBack = false; if (free() && document.hasFocus()) v.signInButton.focus(); }
      };
    },

    // one of the company's tools: its own row, without the name, which the step has
    tool(v) {
      v.list = el('div', 'tools');
      v.row = ToolsList(v.list, toolPost, { alone: true });
      v.body.append(v.list, row(button('Not Now', 'secondary', () => post({ type: 'notNow', step: v.id }))));
      v.rows = () => v.row.show(rows.filter((r) => r.id === v.tool));
    },

    // the packs in place, asked of the Agents part as the step first opens, the one new chats get now chosen; Use This
    // Pack (Install and Use for one not installed) sets it, and the step is done by what that sets; Not Now leaves the
    // default as it is
    skillPack(v) {
      v.packList = el('div', 'packs');
      v.packLine = el('p', 'muted', 'Loading the skill packs…'); v.packLine.setAttribute('role', 'status');
      v.packError = el('p', 'error'); v.packError.hidden = true; v.packError.setAttribute('role', 'alert');
      v.packs = []; v.packRadios = [];
      const chosen = () => { const r = v.packRadios.find((x) => x.checked); return r ? v.packs.find((p) => p.id === r.value) : null; };
      v.use = button('Use This Pack', '', () => { const p = chosen(); if (p) post({ type: 'skillPackPick', id: p.id }); });
      const label = () => { const p = chosen(); v.use.textContent = p && !p.installed ? 'Install and Use' : 'Use This Pack'; v.use.hidden = !p; };
      v.body.append(v.packLine, v.packList, v.packError, row(v.use, button('Not Now', 'secondary', () => post({ type: 'notNow', step: 'skillPack' }))));
      v.use.hidden = true;
      v.onFirstOpen = () => post({ type: 'skillPacks' });
      v.skillPacks = (m) => {
        if (m.busy) {
          const p = v.packs.find((x) => x.id === m.busy);
          v.packLine.textContent = 'Installing ' + (p ? p.label : m.busy) + '…'; v.packLine.hidden = false;
          for (const r of v.packRadios) r.disabled = true;
          v.use.hidden = true;
          return;
        }
        v.packError.textContent = m.error ? String(m.error) : ''; v.packError.hidden = !m.error;
        v.packLine.textContent = ''; v.packLine.hidden = true;
        if (Array.isArray(m.packs)) {
          const keep = chosen();   // a choice not yet used (a failed install) stays chosen
          v.packs = m.packs.filter((p) => p && typeof p.id === 'string');
          v.packList.textContent = '';
          v.packRadios = v.packs.map((p) => {
            const r = input('radio', 'skillPack'); r.value = p.id;
            r.addEventListener('change', label);
            const text = el('span', 'packText');
            text.append(el('strong', '', p.label || p.id), document.createTextNode(p.installed ? '' : ' · Not installed'));
            const l = el('label', 'check pack');
            l.append(r, text, el('span', 'muted packLine', p.line || ''));
            v.packList.append(l);
            return r;
          });
          const on = (m.error && keep && v.packRadios.find((r) => r.value === keep.id)) || v.packRadios.find((r) => r.value === m.current);
          if (on) on.checked = true;
        }
        for (const r of v.packRadios) r.disabled = false;
        label();
      };
    },

    codebase(v) {
      v.body.append(el('p', 'muted', 'Give Claude and Codex tabs a tool that searches the workspace. Off unless you turn it on.'),
        row(button('Turn On', '', () => post({ type: 'codebaseOn' })), button('Not Now', 'secondary', () => post({ type: 'notNow', step: 'codebase' }))));
    },

    parts(v) {
      v.list = el('div', 'parts');
      v.boxes = new Map();
      v.body.append(v.list, row(button('Done', '', () => post({ type: 'partsDone' })), button('All settings', 'secondary', () => post({ type: 'openSettings' }))));
      v.update = (s) => {
        const parts = Array.isArray(s.parts) ? s.parts : [];
        const ids = new Set(parts.map((p) => p.id));
        for (const [id, b] of v.boxes) if (!ids.has(id)) { b.label.remove(); v.boxes.delete(id); }
        for (const p of parts) {
          let b = v.boxes.get(p.id);
          if (!b) {
            b = { label: el('label', 'check'), box: input('checkbox', 'part'), text: el('span') };
            b.box.addEventListener('change', () => post({ type: 'part', id: p.id, on: b.box.checked }));
            b.label.append(b.box, b.text);
            v.boxes.set(p.id, b);
          }
          b.text.textContent = p.title || p.id;
          b.box.checked = !!p.on;
          v.list.appendChild(b.label);
        }
      };
    },
  };

  // ---- the steps
  function make(id, tool) {
    const v = { id, tool, root: el('section', 'step'), asked: false };
    v.root.dataset.id = id;
    v.root.setAttribute('role', 'group');   // by its name (showState): a screen reader says it as the keyboard comes in
    const head = el('h2', 'head');
    v.tick = el('span', 'tick', '✓');
    v.name = el('span', 'name');
    v.name.tabIndex = 0;
    v.name.setAttribute('role', 'button');
    head.append(v.tick, v.name);
    v.waiting = el('p', 'waiting');
    v.body = el('div', 'body');
    v.body.append(v.waiting);
    v.root.append(head, v.body);
    const toggle = () => { if (openIds.has(id)) openIds.delete(id); else openIds.add(id); chosen = id; paintOpen(); paintDetails(); };
    v.name.addEventListener('click', toggle);
    // a click anywhere in a step makes it the one whose details are shown
    v.root.addEventListener('click', () => { if (chosen !== id) { chosen = id; paintDetails(); } });
    v.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    const build = tool ? BUILD.tool : BUILD[id];
    if (build) build(v);
    else Object.assign(v, signIn.build(id, v.body, v.root));   // github, claude, teams, jira; what stays in sight, under the body
    v.details = el('div', 'details');   // its own, for a narrow window, last in it
    v.root.append(v.details);
    return v;
  }

  function paintOpen() {
    for (const [id, v] of views) {
      const isOpen = openIds.has(id);
      v.root.classList.toggle('open', isOpen);
      v.body.hidden = !isOpen;
      v.details.hidden = !isOpen || !v.html;
      v.name.setAttribute('aria-expanded', String(isOpen));
      if (isOpen && !v.asked) { v.asked = true; if (v.onFirstOpen) v.onFirstOpen(); }
      // a step with a box to fill (the email) puts the cursor in it each time it opens
      if (isOpen && !v.wasOpen && v.focus) v.focus();
      v.wasOpen = isOpen;
    }
  }

  // ---- the details of the current step
  const details = document.getElementById('details');
  const detailsTitle = details.querySelector('.detailsTitle');
  const detailsText = details.querySelector('.detailsText');
  let detailsShown = null;     // the HTML in place, so a state that changes nothing keeps the column's scroll
  function paintDetails() {
    const steps = state && Array.isArray(state.steps) ? state.steps.filter((x) => x && views.has(x.id)) : [];
    const pick = (id) => steps.find((x) => x.id === id);
    const cur = pick(chosen) || pick(auto) || steps[0];
    const html = cur ? views.get(cur.id).html : '';
    details.hidden = !html;
    if (!html) return;
    detailsTitle.textContent = cur.name || cur.id;
    if (detailsShown !== html) { detailsText.innerHTML = html; detailsShown = html; details.scrollTop = 0; }   // the host's HTML, escaped there
  }

  // `closed`, tools' steps, just turned done, and the page opened `next` for that: it comes into view, and a tool's
  // has the focus on its first control, so that the next sign-in is at hand. Nothing moves while the user is in another
  // step, and no focus is taken while the page hasn't it: a sign-in leaves it in a terminal or the browser. A step higher
  // than the window, its details in it, comes in by its top, where its name and that control are: `nearest` would leave
  // its end in sight where he had scrolled down to read the one before.
  function moveOn(next, closed) {
    const at = document.activeElement;
    if (at !== document.body && !closed.some((v) => v.root.contains(at))) return;
    const block = next.root.offsetHeight > window.innerHeight ? 'start' : 'nearest';
    if (typeof next.root.scrollIntoView === 'function') next.root.scrollIntoView({ block, behavior: 'smooth' });
    if (next.tool && document.hasFocus()) next.row.focus();
  }

  function showState(s) {
    const closed = [];
    state = s;
    signIn.show(s);
    document.querySelector('h1').textContent = s.title || '';
    const steps = Array.isArray(s.steps) ? s.steps.filter((x) => x && typeof x.id === 'string') : [];
    const ids = new Set(steps.map((x) => x.id));
    for (const [id, v] of views) if (!ids.has(id)) { v.root.remove(); views.delete(id); openIds.delete(id); wasDone.delete(id); if (chosen === id) chosen = null; }
    const list = document.getElementById('steps');
    let at = 0;   // where the next step belongs in the list
    for (const x of steps) {
      let v = views.get(x.id);
      if (!v) { v = make(x.id, x.tool); views.set(x.id, v); if (v.rows) v.rows(rows); }
      v.name.textContent = x.name || x.id;
      v.root.setAttribute('aria-label', v.name.textContent);
      v.root.classList.toggle('done', !!x.done);
      v.tick.hidden = !x.done;
      v.waiting.textContent = x.waiting || '';
      v.waiting.hidden = !x.waiting;
      const html = typeof x.details === 'string' ? x.details : '';
      if (v.html !== html) { v.html = html; v.details.innerHTML = html; }   // the host's HTML, escaped there
      if (v.update) v.update(s);
      // in the steps' order, moved only when out of place: moving a step takes the focus out of a box being typed in
      if (list.children[at] !== v.root) list.insertBefore(v.root, list.children[at] || null);
      at += 1;
      // a step closes when it turns done, opened by hand or not; one done from the start, or reopened, is left alone
      if (x.done && wasDone.get(x.id) === false) {
        openIds.delete(x.id);
        if (chosen === x.id) chosen = null;   // the details follow the next open step
        if (v.tool) closed.push(v);
      }
      wasDone.set(x.id, !!x.done);
    }
    // the first not done opens; the one opened for that closes once done
    const first = steps.find((x) => !x.done);
    document.getElementById('later').hidden = !first;
    const firstId = first ? first.id : null;
    const next = firstId !== auto ? views.get(firstId) : null;   // the step this state opens
    if (firstId !== auto) {
      const before = steps.find((x) => x.id === auto);
      if (before && before.done) openIds.delete(auto);
      if (firstId) openIds.add(firstId);
      auto = firstId;
    }
    paintOpen();
    paintDetails();
    if (next && closed.length) moveOn(next, closed);
  }

  // the host's word to open a step (the sign-in step's, with no email saved: the email step): opened, and its details
  // shown, as a click on its name does; an id with no step changes nothing
  function openStep(id) {
    if (!views.has(id)) return;
    openIds.add(id);
    chosen = id;
    paintOpen();
    paintDetails();
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'state' && m.state && typeof m.state === 'object') showState(m.state);
    else if (m.type === 'rows' && Array.isArray(m.rows)) { rows = m.rows; for (const v of views.values()) if (v.rows) v.rows(rows); }
    else if (m.type === 'agents') {
      const v = views.get('claude');
      if (!v) return;
      if (Array.isArray(m.replies)) { v.agentsError(''); for (const r of m.replies) v.reply(r); if (m.of === 'getKey') v.replied(); }
      else if (m.error) v.agentsError(String(m.error));
    } else if (m.type === 'jira') {
      const v = views.get('jira');
      if (v) v.jiraError(m.error ? String(m.error) : '');
    } else if (m.type === 'email') {
      const v = views.get('email');
      if (!v) return;
      if (m.error !== undefined) v.emailError(m.error ? String(m.error) : '');
      if (typeof m.git === 'string') v.gitLine(m.git);
    } else if (m.type === 'skillPacks') {
      const v = views.get('skillPack');
      if (v) v.skillPacks(m);
    } else if (m.type === 'companySignIn') {
      const v = views.get('companySignIn');
      if (v) v.answered(m.of, m.text);
    } else if (m.type === 'openStep' && typeof m.step === 'string') openStep(m.step);
  });
  document.querySelector('#later button').addEventListener('click', () => post({ type: 'doneForNow' }));
  post({ type: 'ready' });
}

function getStartedHtml({ nonce, cspSource }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Get started</title>
<style nonce="${nonce}">${TOOLS_ROWS_CSS}
${STEP_PAGE_CSS}  .gitLine:empty, .codeNote:empty { margin: 0; }
  label.pack { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; align-items: baseline; margin: 8px 0; cursor: pointer; }
  label.pack .packLine { grid-column: 2; }
  /* a narrow window has no column: each open step has its own details, under its controls */
  .step .details { display: none; margin: 12px 0 2px; padding: 4px 12px; overflow-wrap: anywhere; }
  @media (max-width: 760px) { #details { display: none; } .step .details { display: block; } }
</style></head>
<body>
  <h1>Get started</h1>
  <div class="layout">
    <div><div id="steps"></div><p id="later" hidden><button class="link">I'm done for now. I'll do the rest later.</button></p></div>
    <aside id="details" class="details" aria-live="polite" hidden><h2 class="detailsTitle"></h2><div class="detailsText"></div></aside>
  </div>
<script nonce="${nonce}">
${toolsRowsScript()}
${pageHelpersScript()}
${signInControlsScript()}
${GetStarted.toString()}
GetStarted(acquireVsCodeApi(), ToolsList, SignInControls, ${JSON.stringify(JIRA_TOKEN_PAGE)});
</script>
</body></html>`;
}

module.exports = { getStartedHtml };
