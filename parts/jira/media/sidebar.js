// The jay sidebar: controls on top, the epic tree below. Everything is built with textContent only.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  // the side bar dragged closed (note 101, 2026-12-20): the host hears when this view is at the side
  // bar's minimum width (170 px in VS Code), where a drag of its edge hides the side bar; 0 is hidden, not a width
  let atMinWidth = false;
  const saySideBarWidth = () => { const w = window.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; vscode.postMessage({ type: 'sideBarNarrow', narrow: n }); } };
  window.addEventListener('resize', saySideBarWidth); saySideBarWidth();
  const saved = vscode.getState() || {};
  // the tree shows one path at a time: the keys from an epic down to the ticket whose children are shown
  if (!Array.isArray(saved.path)) saved.path = [];
  delete saved.expanded;   // the branches opened before there was a path
  let state = { groups: [], events: {}, projects: [], quarters: [] };

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const post = (m) => vscode.postMessage(m);

  // The button that opens the Claude chat of a row's ticket or page, after the row's title (rowChat.js, note 224): it
  // opens no tab, and nothing counts as seen or cleared by it. `list` is where the row is, as one ticket can be in two.
  const rowChat = window.rowChat({ d, post, rows: '.row, .crumbs' });
  const ticketChat = (list, { key, summary }) => rowChat.button("Open this ticket's Claude chat", `${list}:${key}`, { key, summary });
  const pageChat = (row, page) => rowChat.button("Open this page's Claude chat", row, page);

  // the top line, the same on both sides: Jira | Confluence, while Confluence is on, then the account
  const account = el('div', 'account'); account.hidden = true;
  const topLine = el('div', 'top-line'); topLine.hidden = true; topLine.append(account);
  const error = el('div', 'error'); error.hidden = true;
  const signin = el('button', 'signin primary', 'Sign In'); signin.hidden = true;
  signin.addEventListener('click', () => post({ type: 'signIn' }));
  const note = el('div', 'note'); note.hidden = true;
  // the root's page for every connection: shown only while this view shows a lost connection, and only with the root there
  const connLink = el('button', 'conn-link link', 'All connections…'); connLink.type = 'button'; connLink.hidden = true;
  connLink.addEventListener('click', () => post({ type: 'connections' }));

  // the sign-in form (an API token; with a token file the Sign In button above is shown instead). The token stays in its
  // field: the host answers with signInResult, never with the token.
  const form = el('form', 'signin-form'); form.hidden = true; form.noValidate = true; form.setAttribute('aria-label', 'Sign in to Jira');
  const field = (id, label, type, placeholder, autocomplete) => {
    const wrap = el('div', 'field');
    const l = el('label', '', label); l.htmlFor = id;
    const i = el('input'); i.id = id; i.name = id; i.type = type; i.placeholder = placeholder; i.autocomplete = autocomplete; i.spellcheck = false;
    wrap.append(l, i);
    return { wrap, label: l, input: i };
  };
  const siteF = field('signin-site', 'Site URL', 'url', 'https://yourcompany.atlassian.net', 'url');
  const emailF = field('signin-email', 'Atlassian account email', 'email', 'you@yourcompany.com', 'email');
  const tokenF = field('signin-token', 'API token', 'password', 'Paste your API token', 'off');
  const TOKEN_PAGE = 'https://id.atlassian.com/manage-profile/security/api-tokens';
  // VS Code opens it, as it does any link clicked in a webview, and in a trusted workspace without asking; the host
  // opening it too, with openExternal, opened it twice and asked first (2026-12-05)
  const create = el('a', 'create-token', 'Create one'); create.href = TOKEN_PAGE;
  tokenF.label.after(d.createTextNode(' '), create);
  const formError = el('div', 'signin-error'); formError.hidden = true; formError.id = 'signin-error'; formError.setAttribute('role', 'alert');
  const submitBtn = el('button', 'primary signin-submit', 'Sign in'); submitBtn.type = 'submit';
  const cancelBtn = el('button', 'signin-cancel', 'Cancel'); cancelBtn.type = 'button'; cancelBtn.hidden = true;
  cancelBtn.addEventListener('click', () => post({ type: 'signInCancel' }));
  const buttons = el('div', 'buttons'); buttons.append(submitBtn, cancelBtn);
  form.append(siteF.wrap, emailF.wrap, tokenF.wrap, formError, buttons);
  const inputs = [siteF.input, emailF.input, tokenF.input];
  let busy = false, siteTouched = false;
  function setBusy(b) {
    busy = b;
    submitBtn.disabled = b; submitBtn.textContent = b ? 'Checking…' : 'Sign in';
    form.setAttribute('aria-busy', String(b));
  }
  function showFormError(t) {
    formError.hidden = !t; formError.textContent = t || '';
    for (const i of inputs) { if (t) i.setAttribute('aria-describedby', 'signin-error'); else i.removeAttribute('aria-describedby'); }
  }
  function submit() {
    if (busy) return;
    showFormError(null); setBusy(true);
    post({ type: 'signInForm', site: siteF.input.value, email: emailF.input.value, token: tokenF.input.value });
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  for (const i of inputs) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  siteF.input.addEventListener('input', () => { siteTouched = true; });
  function signInResult(m) {
    setBusy(false);
    if (m.ok) { tokenF.input.value = ''; siteTouched = false; showFormError(null); }
    else showFormError(String(m.error || "Couldn't sign in"));
  }
  function focusSignIn() {
    if (form.hidden) return;
    (inputs.find((i) => !i.value.trim()) || submitBtn).focus();
  }
  // shown with no token file: while signed out, or above the tree once Jira: Sign In asked for it (then with Cancel)
  function renderSignIn(out) {
    const withForm = !!state.signInForm;
    signin.hidden = !out || withForm;
    form.hidden = !withForm || !(out || state.formOpen);
    cancelBtn.hidden = out;
    if (!siteTouched && d.activeElement !== siteF.input) siteF.input.value = state.site || '';
  }

  const controls = el('div', 'controls');
  const PICK_MAX = 50;
  const labelOf = (p) => (p.name ? `${p.key} — ${p.name}` : p.key);   // a project's or a space's: its key, then its name
  // a type-to-filter combobox (input + listbox), Recent first; typed text lives in the input, which a refresh never overwrites while it is open.
  // o: { noun, nouns, label, placeholder, items() -> [{ key, name }], recent() -> [key], current() -> key, choose(key) },
  // and closed(byKey), for a box that shows only while its list is open: the list has closed, by a key press or not
  function combobox(o) {
    const wrap = el('div', 'picker');
    const input = el('input', o.noun); input.type = 'text'; input.placeholder = o.placeholder; input.autocomplete = 'off';
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-label', o.label); input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', o.noun + '-list'); input.setAttribute('aria-autocomplete', 'list');
    const list = el('div', o.noun + '-list'); list.id = o.noun + '-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', o.nouns[0].toUpperCase() + o.nouns.slice(1)); list.hidden = true;
    wrap.append(input, list);
    let open = false, text = '', hi = null, keys = [];   // text: the filter ('' on a fresh focus); hi: the highlighted key
    const currentLabel = () => { const k = o.current(), p = (o.items() || []).find((x) => x.key === k); return p ? labelOf(p) : k || ''; };
    function matches() {
      const all = (o.items() || []).slice().sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const q = text.trim().toLowerCase();
      if (!q) {
        const recent = [];
        for (const k of o.recent() || []) { const p = all.find((x) => x.key === k); if (p && !recent.includes(p)) recent.push(p); }
        return { recent, rest: all.filter((p) => !recent.includes(p)) };
      }
      const byKey = all.filter((p) => p.key.toLowerCase().startsWith(q));
      return { recent: [], rest: [...byKey, ...all.filter((p) => !byKey.includes(p) && String(p.name || '').toLowerCase().includes(q))] };
    }
    const info = (cls, t) => { const e = el('div', cls, t); e.setAttribute('role', 'presentation'); return e; };
    function paintList() {
      input.setAttribute('aria-expanded', String(open)); list.hidden = !open;
      if (!open) { list.replaceChildren(); keys = []; input.removeAttribute('aria-activedescendant'); return; }
      const { recent, rest } = matches();
      const total = recent.length + rest.length;
      const shownRecent = recent.slice(0, PICK_MAX), shownRest = rest.slice(0, PICK_MAX - shownRecent.length);
      keys = [...shownRecent, ...shownRest].map((p) => p.key);
      if (!keys.includes(hi)) hi = keys.length ? keys[0] : null;
      const opt = (p) => {
        const e = el('div', 'option', labelOf(p)); e.id = o.noun + '-opt-' + p.key; e.dataset.key = p.key; e.setAttribute('role', 'option');
        e.setAttribute('aria-selected', String(p.key === hi)); if (p.key === hi) e.classList.add('active');
        return e;
      };
      const out = [];
      if (shownRecent.length) { out.push(info('section', 'Recent')); out.push(...shownRecent.map(opt)); }
      if (shownRecent.length && shownRest.length) out.push(info('section', 'All ' + o.nouns));
      out.push(...shownRest.map(opt));
      if (!keys.length) out.push(info('empty', 'No matching ' + o.nouns));
      if (total > shownRecent.length + shownRest.length) out.push(info('empty more', 'Type to narrow the list'));
      list.replaceChildren(...out);
      if (hi) input.setAttribute('aria-activedescendant', o.noun + '-opt-' + hi); else input.removeAttribute('aria-activedescendant');
    }
    const closed = (byKey) => { if (o.closed) o.closed(byKey); };
    function close(byKey) { open = false; text = ''; input.value = currentLabel(); paintList(); closed(byKey); }
    function choose(key, byKey) {
      if (!key) return;
      open = false; text = ''; const p = (o.items() || []).find((x) => x.key === key); input.value = p ? labelOf(p) : key; paintList();
      o.choose(key); closed(byKey);
    }
    input.addEventListener('focus', () => { open = true; text = ''; hi = null; input.select(); paintList(); });
    input.addEventListener('input', () => { open = true; text = input.value; hi = null; paintList(); });
    input.addEventListener('blur', () => { if (open) close(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) { open = true; text = ''; hi = null; paintList(); return; }   // reopening shows row 1 without moving
        if (!keys.length) return;
        const i = keys.indexOf(hi), n = e.key === 'ArrowDown' ? Math.min(i + 1, keys.length - 1) : Math.max(i - 1, 0);
        hi = keys[n]; paintList();
        const a = list.querySelector('.option.active'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && open) { e.preventDefault(); choose(hi, true); }
    });
    list.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus in the box so a click is not preceded by a blur
    list.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('.option'); if (t) choose(t.dataset.key); });
    // refresh from state: while open, only the options refresh; the typed text stays
    return { el: wrap, input, close, refresh() { if (!open) input.value = currentLabel(); else paintList(); } };
  }

  // the project picker
  const projectBox = combobox({ noun: 'project', nouns: 'projects', label: 'Project', placeholder: 'Pick a project', items: () => state.projects, recent: () => state.recentProjects,
    current: () => state.project, choose: (key) => post({ type: 'setProject', key }) });
  // the period picker: quarters and the current sprints, sprints, or fix versions (state.quarters / state.quarter hold its
  // choices and value)
  const quarterSel = el('select', 'quarter'); quarterSel.setAttribute('aria-label', 'Quarter');
  quarterSel.addEventListener('change', () => post({ type: 'setPeriod', id: quarterSel.value }));
  const periodNote = el('div', 'period-note'); periodNote.hidden = true;
  const PERIOD_LABELS = { quarter: 'Quarter', sprint: 'Sprint', fixVersion: 'Fix version' };
  // Mine | All, in the period picker's row: it too changes only the list below (Sean, 2026-12-23). The one shown is words,
  // the other a button that goes to it; both stay in the page, so a press or the focus on it isn't lost
  const modeNow = el('span', 'mode-current'), modeOther = el('button', 'mode-other link'); modeOther.type = 'button';
  modeOther.addEventListener('click', () => post({ type: 'setMode', mode: state.mode === 'mine' ? 'all' : 'mine' }));
  const modeBox = el('div', 'mode'); modeBox.append(modeNow, d.createTextNode(' | '), modeOther);
  const periodRow = el('div', 'period'); periodRow.append(quarterSel, modeBox);
  const searchBox = el('input', 'search'); searchBox.type = 'text'; searchBox.placeholder = 'Search key or title'; searchBox.setAttribute('aria-label', 'Search key or title');
  const searchWrap = el('div', 'search-wrap'); searchWrap.append(searchBox);   // the Recent drop-down hangs under the box
  // Assigned to me and Filed by me (Sean, 2026-12-23: "can we have 2 new folders?"), above the pickers, which don't change
  // them. The host sends a folder's tickets only while it is open. The headings stay in the page, so the focus on one
  // isn't lost when a state comes
  const foldersBox = el('div', 'folders');
  const folders = [['assigned', 'Assigned to me'], ['filed', 'Filed by me']].map(([name, label]) => {
    const head = sectionHead(name, label, false, false), list = el('div', 'folder');
    list.setAttribute('role', 'tree'); list.setAttribute('aria-label', label);
    const toggle = () => post({ type: 'setFolder', name, open: head.getAttribute('aria-expanded') !== 'true' });
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    list.addEventListener('click', (e) => {
      const r = e.target.closest('.row');
      if (r) post(r.dataset.more ? { type: 'moreFolder', name } : { type: 'open', key: r.dataset.key });
    });
    foldersBox.append(head, list);
    return { name, head, list };
  });
  controls.append(searchWrap, foldersBox, projectBox.el, periodRow, periodNote);

  const tree = el('div', 'tree jira-tree'); tree.setAttribute('role', 'tree');
  d.body.append(topLine, error, signin, form, note, connLink, controls, tree);

  // site-wide search (Jira's and Confluence's): asked after 3+ chars and a 400 ms pause; only the answer to the latest request is shown
  const SEARCH_MIN = 3, SEARCH_MS = 400;
  function searcher(box, type, failText, skip) {
    const s = { found: null, reqId: 0, timer: null };   // found: { items } or { error } for id === reqId
    s.input = () => {
      if (s.timer !== null) { clearTimeout(s.timer); s.timer = null; }
      const q = box.value.trim();
      if (q.length < SEARCH_MIN || (skip && skip(q))) { s.reqId++; s.found = null; return; }   // bumping the id drops any answer still on its way
      s.timer = setTimeout(() => { s.timer = null; s.found = null; post({ type, id: ++s.reqId, query: q }); paint(); }, SEARCH_MS);
    };
    s.answer = (m) => {
      if (m.id !== s.reqId) return;
      s.found = m.error ? { error: failText } : { items: Array.isArray(m.items) ? m.items : [] };
      paint();
    };
    return s;
  }
  const jiraSearch = searcher(searchBox, 'search', 'Jira search failed');

  const query = () => searchBox.value.trim().toLowerCase();
  // a copy of KEY_RE in src/ticket.js (the page loads nothing from the host): keep the two the same
  const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

  // the picker's choices; the current sprints among the quarters' go last, under a heading of their own
  function fillPeriods() {
    const all = state.quarters || [], sprints = all.filter((x) => x.sprint);
    const option = (x) => { const o = el('option', '', x.label); o.value = x.id; return o; };
    quarterSel.replaceChildren(...all.filter((x) => !x.sprint).map(option));
    if (sprints.length) {
      const g = el('optgroup'); g.label = sprints.length > 1 ? 'Current sprints' : 'Current sprint';
      g.append(...sprints.map(option)); quarterSel.append(g);
    }
    quarterSel.value = state.quarter || '';
    quarterSel.setAttribute('aria-label', sprints.length ? 'Quarter or sprint' : PERIOD_LABELS[state.periodKind] || 'Quarter');
  }

  const matches = (n, q) => n.key.toLowerCase().includes(q) || String(n.summary).toLowerCase().includes(q);
  // The saved path's tickets as they are in the tree now: it stops before the first one gone, or with no children left,
  // so the view is the nearest one still there.
  function pathNodes() {
    const out = [];
    let level = (state.groups || []).flatMap((g) => g.nodes);
    for (const key of saved.path) {
      const n = level.find((x) => x.key === key);
      if (!n || !n.children.length) break;
      out.push(n); level = n.children;
    }
    return out;
  }
  function goTo(keys) { saved.path = keys; vscode.setState(saved); render(); }

  function allKeys(nodes, out) { for (const n of nodes) { out.add(n.key.toLowerCase()); allKeys(n.children, out); } return out; }

  const DEFAULT_COLUMNS = ['key', 'summary', 'status'];
  const columnList = () => (Array.isArray(state.columns) && state.columns.length ? state.columns : DEFAULT_COLUMNS);
  const orDash = (v) => (v === undefined || v === null || v === '' ? '-' : String(v));
  // "Label: rest" -> "Label:" when the colon ends the title or is followed by whitespace and the label is 1-60 chars
  function titleLabel(title) {
    const m = /^([^:]*:)(?=\s|$)/.exec(String(title || ''));
    return m && m[1].length > 1 && m[1].length <= 60 ? m[1] : '';
  }
  // a child title minus its parent's shared label (parent's FULL title); the full title if nothing would remain
  function stripLabel(title, parentTitle) {
    const label = titleLabel(parentTitle), t = String(title === undefined || title === null ? '' : title);
    if (!label || t.slice(0, label.length).toLowerCase() !== label.toLowerCase()) return t;
    return t.slice(label.length).replace(/^\s+/, '') || t;
  }
  function cellText(n, c, parentTitle) {
    switch (c) {
      case 'key': return n.key;   // whole, the chosen project's too (Sean, 2026-12-24)
      case 'summary': return orDash(parentTitle === undefined ? n.summary : stripLabel(n.summary, parentTitle));
      case 'assignee': return n.mine ? 'me' : orDash(n.who);
      case 'status': return n.status && n.status !== 'To Do' ? n.status : '';   // To Do stays empty
      case 'type': return orDash(n.type);
      case 'priority': return orDash(n.priority);
      case 'due': return orDash(n.due);
      case 'labels': return orDash(Array.isArray(n.labels) ? n.labels.join(', ') : '');
      case 'estimate': return orDash(n.estimate);
      default: return '';
    }
  }

  function tooltip(n) {
    const lines = [n.key + ' · ' + orDash(n.type), orDash(n.summary), 'Assignee: ' + (n.assignee || 'Unassigned'), 'Status: ' + orDash(n.statusName)];
    if (n.priority) lines.push('Priority: ' + n.priority);
    if (n.due) lines.push('Due: ' + n.due);
    if (n.estimate) lines.push('Estimate: ' + n.estimate);
    if (Array.isArray(n.labels) && n.labels.length) lines.push('Labels: ' + n.labels.join(', '));
    return lines.join('\n');
  }
  const OWNERS = ['me', 'other', 'none'];

  // A ticket's row: its columns, from the row's start, with nothing before them (Sean, 2026-12-18: "use the space the
  // best"), in the tree, in Jira's results and in a folder (`list`) alike.
  function rowFor(n, parentTitle, list = 'tree') {
    const ev = (state.events || {})[n.key] || {};
    const row = el('div', 'row');
    row.classList.add(n.mine ? 'mine' : 'other');
    if (n.done) row.classList.add('done');
    if (ev.bold) row.classList.add('bold');
    if (ev.mention) row.classList.add('pulse');
    if (ev.newEpic) row.classList.add('new');
    row.dataset.key = n.key; row.setAttribute('role', 'treeitem'); row.setAttribute('title', tooltip(n));
    for (const c of columnList()) row.append(el('span', 'col-' + c + (c === 'assignee' && n.mine ? ' me' : '') + (c === 'key' ? ' owner-' + (OWNERS.includes(n.owner) ? n.owner : 'none') : ''), cellText(n, c, parentTitle)));
    if (ev.newEpic) row.append(el('span', 'newmark', 'new'));
    const chat = ticketChat(list, n), title = row.querySelector('.col-summary');
    if (title) title.after(chat); else row.append(chat);
    return row;
  }

  // One glyph in a fixed-width box; open is a class (rotated in CSS), so the box never changes. A leaf is the empty box.
  function setTwisty(tw, has, open) { tw.textContent = has ? '›' : ''; tw.classList.toggle('open', !!(has && open)); }
  function twistyEl(has, open) { const tw = el('span', 'twisty', ''); setTwisty(tw, has, open); return tw; }

  // A ticket's row in the tree. Where it has children its key is a chip, › before the key (drawn by the style
  // sheet), that goes down into it (Sean, 2026-12-21: "can we do background if one can drill down? … maybe having >
  // before each ticket number will be more intuitive??"); the rest of the row opens the ticket. On a list with a chip
  // (`room`) a plain key keeps the same ›, unseen, so the keys line up. Without a key column a cell of its own at
  // the row's start takes the chip or the room. Ancestors are the tickets above it. Under the path row the row isn't
  // indented: it starts where the path row starts (Sean, 2026-12-18). In search the row also shows them, quietly,
  // before its key, and they go there too; a chip's › ends them. There the row's own cells are one box, which goes
  // under the path whole where the two don't fit on a line: whole keys (Sean, 2026-12-24) are long.
  function treeRow(n, parentTitle, ancestors, showPath, room) {
    const row = rowFor(n, parentTitle), up = ancestors.map((a) => a.key), has = n.children.length > 0;
    if (has || room) {
      const cell = row.querySelector('.col-key') || row.insertBefore(el('span', 'lead'), row.firstChild);
      if (has) { cell.classList.add('drill'); cell.dataset.toggle = [...up, n.key].join(','); cell.title = 'Show the tickets under ' + n.key; }
      else cell.classList.add('room');
    }
    if (showPath && up.length) {
      const p = el('span', 'path', up.join(' › ') + (has ? '' : ' ›')), own = el('span', 'ticket');
      p.dataset.path = up.join(','); own.append(...row.childNodes); row.append(p, own); row.classList.add('with-path');
    }
    return row;
  }
  // every match anywhere in the tree, in tree order
  function searchRows(nodes, q, ancestors, parentTitle, out) {
    for (const n of nodes) {
      if (matches(n, q)) out.push(treeRow(n, parentTitle, ancestors, true));
      searchRows(n.children, q, [...ancestors, n], n.summary, out);
    }
  }
  // The path row above the children shown (Sean, 2026-12-15; note 410): "All › DEMO-12 › DEMO-14 Build the widget".
  // Each step is a chip of its own (Sean, 2026-12-21): the view's own name goes back to the top and a key back to it,
  // in blue; the key you're in is grey and does nothing ("should not be clickable as it does not change anything"). Its
  // title after it opens that ticket, as a row's does (Sean, 2026-12-22: "[the key]'s subject line is not clickable
  // on the jira sidebar"): a button, so a key press reaches it too, in the row's text colour ("let's not do grey
  // subject line links, only the ticket number is grey"), with its words cut short inside it. That key and its title
  // are one box, which goes to a second line whole where it doesn't fit.
  function crumbRow(path) {
    const r = el('div', 'crumbs'); r.setAttribute('role', 'navigation'); r.setAttribute('aria-label', 'Path');
    const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
    const back = (text, up) => { const b = btn('crumb', text); b.dataset.up = String(up); return b; };
    r.append(back(state.mode === 'mine' ? 'Mine' : 'All', 0));
    path.forEach((n, i) => {
      r.append(el('span', 'sep', '›'));
      if (i < path.length - 1) { r.append(back(n.key, i + 1)); return; }
      const here = el('span', 'here', n.key); here.setAttribute('aria-current', 'location'); here.title = tooltip(n);
      const name = btn('name'); name.dataset.open = n.key; name.title = here.title;
      name.append(el('span', 'title', i ? stripLabel(n.summary, path[i - 1].summary) : String(n.summary)));
      const own = el('span', 'ticket'); own.append(here, name, ticketChat('path', n)); r.append(own);
    });
    return r;
  }
  // Mine, where only others have tickets (a sprint with none of his): it says so, with the way to theirs
  function noneOfMine() {
    const r = el('div', 'empty', 'Nothing of yours here. '), all = el('button', 'link', 'Show all');
    all.type = 'button'; all.dataset.mode = 'all'; r.append(all);
    return r;
  }

  // an open folder's rows: its tickets, then More, or why there are none
  function folderRows(name, f) {
    const rows = f.items.map((i) => rowFor(i, undefined, name));
    if (f.loading) rows.push(quiet('Loading…'));
    else if (f.more) rows.push(moreRow(name, 0));
    else if (!rows.length) rows.push(quiet(f.failed ? 'Couldn\'t load, retrying' : 'Nothing here'));
    return rows;
  }
  // away while he searches, so the results stay at the top
  function renderFolders(out) {
    foldersBox.hidden = !!query();
    for (const { name, head, list } of folders) {
      const f = (!out && state.folders && state.folders[name]) || { open: false };
      head.setAttribute('aria-expanded', String(f.open)); setTwisty(head.querySelector('.twisty'), true, f.open);
      list.hidden = !f.open; list.replaceChildren(...(f.open ? folderRows(name, f) : []));
    }
  }

  function render() {
    const out = !state.signedIn;
    error.hidden = !state.error; error.textContent = state.error || '';
    renderSignIn(out);
    note.hidden = !state.note; note.textContent = state.note || '';
    connLink.hidden = !(state.connections && (out || state.note));
    controls.hidden = out; tree.hidden = out;
    renderFolders(out);
    if (out) { tree.replaceChildren(); return; }
    projectBox.refresh();
    fillPeriods();
    const mine = state.mode === 'mine';
    modeNow.textContent = mine ? 'Mine' : 'All'; modeOther.textContent = mine ? 'All' : 'Mine';
    periodNote.hidden = !state.periodNote; periodNote.textContent = state.periodNote || '';

    const q = query();
    const rows = [];
    if (!state.project) rows.push(el('div', 'empty', 'Pick a project'));
    else {
      const items = [];
      const path = q ? [] : pathNodes();
      if (path.length) {
        const last = path[path.length - 1], room = last.children.some((c) => c.children.length);
        items.push(crumbRow(path), ...last.children.map((c) => treeRow(c, last.summary, path, false, room)));
      } else {
        // the top level is one list under its group headings: a chip in any group keeps the room in all
        const room = (state.groups || []).some((g) => g.nodes.some((n) => n.children.length));
        for (const g of state.groups || []) {
          const sub = [];
          if (q) searchRows(g.nodes, q, [], undefined, sub);
          else for (const n of g.nodes) sub.push(treeRow(n, undefined, [], false, room));
          const titled = g.title && ((state.groups || []).length > 1 || g.id === 'noepic');
          if (sub.length) { if (titled) items.push(el('div', 'section', g.title)); items.push(...sub); }
        }
      }
      rows.push(...items);
      if (!items.length) {
        rows.push(!q && state.others ? noneOfMine()
          : el('div', 'empty', q ? 'No matches' : state.loading ? 'Loading…' : state.treeLoading ? 'Loading tickets…' : 'Nothing here'));
      }
      const asKey = searchBox.value.trim().toUpperCase();
      if (KEY_RE.test(asKey) && !allKeys(state.groups.flatMap((g) => g.nodes), new Set()).has(asKey.toLowerCase())) {
        const r = el('div', 'row open-key', `Open ${asKey}`); r.dataset.open = asKey; r.append(ticketChat('open', { key: asKey })); rows.unshift(r);
      }
    }
    const found = jiraSearch.found;
    if (found) {
      rows.push(el('div', 'section', 'Jira results'));
      if (found.error) rows.push(el('div', 'empty', found.error));
      else {
        const shown = new Set(rows.filter((r) => r.dataset && r.dataset.key).map((r) => r.dataset.key));
        const extra = found.items.filter((i) => !shown.has(i.key));
        if (!extra.length) rows.push(el('div', 'empty', 'No other matches'));
        for (const i of extra) rows.push(rowFor({ ...i, mine: !!i.mine, done: false, children: [] }));
      }
    }
    tree.replaceChildren(...rows);
  }

  tree.addEventListener('click', (e) => {
    const t = e.target;
    const at = (sel) => (t.closest ? t.closest(sel) : null);
    // going down a row's chip or a search row's path leaves the search, to show where it went
    const leaveSearch = () => { if (searchBox.value) { searchBox.value = ''; jiraSearch.input(); } };
    if (t.dataset && t.dataset.toggle) { leaveSearch(); goTo(t.dataset.toggle.split(',')); return; }
    const path = at('.row .path');
    if (path) { leaveSearch(); goTo(path.dataset.path.split(',')); return; }
    // the path row's blue chips go back up; the key you're in does nothing; its title opens that ticket
    const up = at('.crumbs [data-up]');
    if (up) { goTo(pathNodes().slice(0, Number(up.dataset.up)).map((n) => n.key)); return; }
    const name = at('.crumbs [data-open]');
    if (name) { post({ type: 'open', key: name.dataset.open }); return; }
    const mode = at('.empty [data-mode]');
    if (mode) { post({ type: 'setMode', mode: mode.dataset.mode }); return; }
    const row = at('.row');
    if (!row) return;
    const key = row.dataset.open || row.dataset.key;
    if (key) post({ type: 'open', key });
  });

  searchBox.addEventListener('input', () => { jiraSearch.input(); render(); });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target === searchBox) { searchBox.value = ''; jiraSearch.input(); render(); } });

  // A click is a press and a release on the same row; painting a state rebuilds every row, so one painted in between
  // drops the click (Sean, 2026-12-21: the first click after picking a project did nothing). While the main button is
  // down a state waits; the latest one is painted just after the click (a timer, so the click comes first).
  let pressed = false, held = null;
  const release = () => {
    if (!pressed) return;
    pressed = false;
    setTimeout(() => { if (!pressed && held) { state = held; held = null; paint(); } }, 0);
  };
  d.addEventListener('pointerdown', (e) => { if (e.button === 0) pressed = true; }, true);
  d.addEventListener('pointerup', release, true);
  d.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (rowChat.heard(m)) return;
    if (m.type === 'state') { if (pressed) held = m; else { held = null; state = m; paint(); } }
    else if (m.type === 'searchResults') jiraSearch.answer(m);
    else if (m.type === 'confSearchResults') confSearch.answer(m);
    else if (m.type === 'signInResult') signInResult(m);
    else if (m.type === 'focusSignIn') focusSignIn();
    else if (m.type === 'focusSearch') (shownSide === 'confluence' ? confSearchBox : searchBox).focus();
  });
  // ---- the Confluence side (note 420, "The sidebar"): the switch, then account, search, Mentions, My pages and the space's folder
  if (!saved.confExpanded) saved.confExpanded = {};
  const sideSwitch = el('div', 'side-switch'); sideSwitch.setAttribute('role', 'group'); sideSwitch.setAttribute('aria-label', 'Jira or Confluence');
  let shownSide = 'jira';
  const sideBtn = (side, label) => {
    const b = el('button', 'side-' + side, label); b.type = 'button';
    b.addEventListener('click', () => { if (shownSide !== side) post({ type: 'setSide', side }); });
    return b;
  };
  const jiraBtn = sideBtn('jira', 'Jira'), confBtn = sideBtn('confluence', 'Confluence');
  sideSwitch.append(jiraBtn, confBtn);
  const conf = () => state.conf || {};
  const confControls = el('div', 'controls conf-controls');
  const confSearchBox = el('input', 'search conf-search'); confSearchBox.type = 'text'; confSearchBox.placeholder = 'Search pages'; confSearchBox.setAttribute('aria-label', 'Search pages');
  const confSearchWrap = el('div', 'search-wrap'); confSearchWrap.append(confSearchBox);
  confControls.append(confSearchWrap);
  const confTree = el('div', 'tree conf-tree'); confTree.setAttribute('role', 'tree');
  // The space's folder (Sean, 2026-12-25: "don't we want to move the dropdown to the folder, combining them together?"):
  // its heading picks the space too. The arrow folds the folder, and so does the rest of the heading; the name, with its
  // ▾, opens the list of spaces in its place. The heading stays in the page: taken out for a state, it would lose the
  // focus, and an open list with what is typed in it
  const button = (cls) => { const b = el('button', cls); b.type = 'button'; return b; };
  const spaceHead = el('div', 'section toggle space-head'); spaceHead.dataset.section = 'tree';
  const spaceFold = button('space-fold'), spaceTwisty = twistyEl(false, false); spaceFold.append(spaceTwisty);
  const spaceName = button('space-name'), spaceLabel = el('span', 'space-label'), spaceCaret = el('span', 'caret', '▾');
  spaceName.setAttribute('aria-haspopup', 'listbox'); spaceCaret.setAttribute('aria-hidden', 'true'); spaceName.append(spaceLabel, spaceCaret);
  const spaceBox = combobox({ noun: 'space', nouns: 'spaces', label: 'Space', placeholder: 'Pick a space', items: () => conf().spaces, recent: () => conf().recentSpaces,
    current: () => (conf().space ? conf().space.key : null), choose: (key) => post({ type: 'setSpace', key }), closed: spacesClosed });
  const spaceLoading = el('span', 'loading', 'Loading…');
  spaceHead.append(spaceFold, spaceName, spaceBox.el, spaceLoading);
  let picking = false;   // the list of spaces is open
  function paintSpaceHead() {
    const c = conf(), open = (c.open || {}).tree !== false, busy = !!(c.loading || {}).tree;
    // until the space itself has come, its name is the one the list has
    const sp = c.space && { key: c.space.key, name: c.space.name || (c.spaces.find((x) => x.key === c.space.key) || {}).name };
    spaceLabel.textContent = sp ? sp.name || sp.key : 'Pick a space';
    spaceName.title = sp ? labelOf(sp) + '\nPick another space' : '';
    spaceFold.disabled = !sp; setTwisty(spaceTwisty, !!sp, open);
    spaceFold.setAttribute('aria-expanded', String(open)); spaceFold.setAttribute('aria-label', 'Pages in ' + spaceLabel.textContent);
    spaceName.hidden = picking; spaceBox.el.hidden = !picking; spaceLoading.hidden = picking || !busy;
    if (busy) spaceHead.setAttribute('aria-busy', 'true'); else spaceHead.removeAttribute('aria-busy');
  }
  function pickSpace() {
    picking = true; paintSpaceHead();
    spaceBox.input.focus();   // which opens the list
    if (spaceBox.el.scrollIntoView) spaceBox.el.scrollIntoView({ block: 'nearest' });   // under My pages' rows it can be past the end of the view
  }
  // closed by a key, the focus goes to the name; by a click, or as the focus goes elsewhere, it isn't taken
  function spacesClosed(byKey) {
    picking = false; paintSpaceHead();
    if (byKey) spaceName.focus(); else spaceBox.input.blur();
  }
  // their clicks aren't the folder's
  spaceName.addEventListener('click', (e) => { e.stopPropagation(); pickSpace(); });
  spaceBox.el.addEventListener('click', (e) => e.stopPropagation());
  // a page URL or short link: the host checks it against the site (parsePageUrl); this only decides whether to offer "Open this page"
  const PAGE_URL_RE = /^https:\/\/[^\s/]+\/wiki\/(spaces\/[^/\s]+\/pages\/|pages\/viewpage\.action\?|x\/)\S*$/i;
  const confSearch = searcher(confSearchBox, 'confSearch', 'Confluence search failed', (q) => PAGE_URL_RE.test(q));
  const asked = new Set();   // ids whose children were asked for from this page

  const citems = () => conf().items || {};
  const kidsOf = (it) => (it.children || []).map((id) => citems()[id]).filter(Boolean);
  const expandable = (it) => !it.childrenLoaded || (it.children || []).length > 0;
  const confOpen = (it) => !!saved.confExpanded[it.id] && (it.childrenLoaded || asked.has(it.id));
  const cHas = (it, q) => String(it.title).toLowerCase().includes(q) || kidsOf(it).some((k) => cHas(k, q));
  function pathOf(it) {
    const t = []; let p = citems()[it.parentId];
    while (p && t.length < 50) { t.unshift(String(p.title)); p = citems()[p.parentId]; }
    return t;
  }
  // `space` is the key of a listed page's space; a row of the tree shows none, and only a page there has a chat
  function pageRow(cls, id, title, space, tip, chat = true) {
    const r = el('div', 'row ' + cls); r.dataset.id = id; r.setAttribute('role', 'treeitem'); r.setAttribute('title', tip);
    r.append(el('span', 'twisty', ''), el('span', 'col-title', String(title)));
    if (chat) r.append(pageChat(`${cls.split(' ')[0]}:${id}`, { id, title, space }));
    if (space !== undefined) r.append(el('span', 'col-space', String(space)));
    return r;
  }
  const moreRow = (key, depth) => { const r = el('div', 'row more depth' + Math.min(depth, 2), 'More'); r.dataset.more = key; return r; };
  const quiet = (t) => el('div', 'empty', t);
  function sectionHead(name, label, open, loading) {
    const h = el('div', 'section toggle'); h.dataset.section = name; h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', String(open));
    h.append(twistyEl(true, open), d.createTextNode(label));
    if (loading) { h.append(el('span', 'loading', 'Loading…')); h.setAttribute('aria-busy', 'true'); }
    return h;
  }
  function confWalk(ids, depth, q, out) {
    for (const id of ids || []) {
      const it = citems()[id];
      if (!it || (q && !cHas(it, q))) continue;
      const r = pageRow('page depth' + Math.min(depth, 2), it.id, it.title, undefined, [...pathOf(it), String(it.title)].join(' › ') + (it.kind && it.kind !== 'page' ? '\n' + it.kind : ''), it.kind === 'page');
      r.dataset.kind = String(it.kind || '');
      const open = expandable(it) && ((!!q && kidsOf(it).some((k) => cHas(k, q))) || confOpen(it));
      if (expandable(it)) { const tw = r.querySelector('.twisty'); setTwisty(tw, true, open); tw.dataset.toggle = it.id; }
      out.push(r);
      if (!open) continue;
      if (!it.childrenLoaded) { out.push(quiet('Loading…')); continue; }
      confWalk(it.children, depth + 1, q, out);
      if (it.hasMore && !q) out.push(moreRow(it.id, depth + 1));
    }
  }
  const when = (at) => { const t = at ? new Date(at) : null; return t && !isNaN(t) ? t.toLocaleString() : ''; };

  function renderConfluence() {
    const c = conf(), out = !state.signedIn;
    error.hidden = !state.error; error.textContent = state.error || '';
    renderSignIn(out);
    note.hidden = !c.note; note.textContent = c.note || '';
    connLink.hidden = !(state.connections && (out || c.note));
    controls.hidden = true; tree.hidden = true;
    confControls.hidden = out; confTree.hidden = out;
    if (out) { confTree.replaceChildren(); return; }
    spaceBox.refresh();
    const raw = confSearchBox.value.trim(), isUrl = PAGE_URL_RE.test(raw), q = isUrl ? '' : raw.toLowerCase();
    const rows = [], under = [];   // above the space's heading, and under it
    if (isUrl) { const r = el('div', 'row open-url', 'Open this page'); r.dataset.url = raw; rows.push(r); }
    const mentions = Array.isArray(c.mentions) ? c.mentions : [];
    if (mentions.length) {
      rows.push(el('div', 'section', 'Mentions'));
      for (const m of mentions) {
        const r = el('div', 'row mention pulse'); r.dataset.mention = m.id;
        r.setAttribute('title', [String(m.title), 'Mentioned by ' + String(m.byName || 'someone'), when(m.at)].filter(Boolean).join('\n'));
        r.append(el('span', 'twisty', ''), el('span', 'col-title', String(m.title)));
        // the page's own title: a comment's is "Re: " and its page's; a blog post opens in the browser, and has no chat
        if (m.pageId && !m.blog) r.append(pageChat('mention:' + m.id, { id: m.pageId, title: m.id === m.pageId ? String(m.title) : String(m.title).replace(/^Re: /, '') }));
        r.append(el('span', 'col-by', String(m.byName || '')));
        rows.push(r);
      }
    }
    const open = c.open || { mine: false, tree: true }, mine = c.mine || { items: [] }, loading = c.loading || {};
    rows.push(sectionHead('mine', 'My pages', !!open.mine, !!loading.mine));
    if (open.mine) {
      for (const x of mine.items || []) rows.push(pageRow('my-page', x.id, x.title, x.spaceKey, String(x.title) + '\nSpace: ' + String(x.spaceKey)));
      if (!(mine.items || []).length) rows.push(quiet(loading.mine ? 'Loading…' : 'Nothing here'));
      else if (mine.hasMore) rows.push(moreRow('mine', 0));
    }
    paintSpaceHead();
    if (c.space && open.tree !== false) {
      confWalk(c.roots, 0, q, under);
      if (c.rootsHasMore && !q) under.push(moreRow('root', 0));
      if (!under.length) under.push(quiet(q ? 'No matches' : loading.tree ? 'Loading…' : 'Nothing here'));
    }
    const found = confSearch.found;
    if (found) {
      under.push(el('div', 'section', 'Confluence results'));
      if (found.error) under.push(quiet(found.error));
      else {
        const shown = new Set([...rows, ...under].filter((r) => r.dataset.id).map((r) => r.dataset.id));
        const extra = found.items.filter((i) => !shown.has(String(i.id)));
        if (!extra.length) under.push(quiet('No other matches'));
        for (const i of extra) under.push(pageRow('result', i.id, i.title, i.spaceKey, String(i.title) + '\nSpace: ' + String(i.spaceKey)));
      }
    }
    if (spaceHead.parentNode !== confTree) confTree.append(spaceHead);
    for (const e of [...confTree.children]) if (e !== spaceHead) e.remove();
    confTree.prepend(...rows); confTree.append(...under);
  }

  function toggleConf(id) {
    const it = citems()[id];
    if (!it || !expandable(it)) return;
    const open = confOpen(it);
    if (!open && !it.childrenLoaded && !asked.has(it.id)) { asked.add(it.id); post({ type: 'expandPage', id: it.id }); }
    if (open && !it.childrenLoaded) asked.delete(it.id);   // collapsed before its children came: reopening asks again
    saved.confExpanded[it.id] = !open; vscode.setState(saved); paint();
  }
  confTree.addEventListener('click', (e) => {
    const t = e.target;
    const head = t.closest && t.closest('.section.toggle');
    if (head === spaceHead && !conf().space) { pickSpace(); return; }   // with no space there is nothing to fold
    if (head) { post({ type: 'toggleSection', name: head.dataset.section }); return; }
    if (t.dataset && t.dataset.toggle) { toggleConf(t.dataset.toggle); return; }
    const r = t.closest && t.closest('.row');
    if (!r) return;
    if (r.dataset.url) post({ type: 'openPage', url: r.dataset.url });
    else if (r.dataset.mention) post({ type: 'openMention', id: r.dataset.mention });
    else if (r.dataset.more === 'mine') post({ type: 'moreMine' });
    else if (r.dataset.more) post({ type: 'morePages', id: r.dataset.more === 'root' ? null : r.dataset.more });
    else if (r.dataset.kind === 'folder') toggleConf(r.dataset.id);   // folders have no tab
    else if (r.dataset.id) post({ type: 'openPage', id: r.dataset.id });
  });
  // on a heading itself, My pages': the buttons and the box in the space's heading have keys of their own
  confTree.addEventListener('keydown', (e) => {
    if (e.target.matches('.section.toggle') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); post({ type: 'toggleSection', name: e.target.dataset.section }); }
  });
  confSearchBox.addEventListener('input', () => { confSearch.input(); paint(); });
  confSearchBox.addEventListener('keydown', (e) => { if (e.key === 'Escape') { confSearchBox.value = ''; confSearch.input(); paint(); } });

  // ---- Needs you: the whole site's, above the switch on both sides; the search box and the pickers don't narrow it
  const needsHead = el('div', 'section needs-head'); needsHead.hidden = true;
  const needsTwisty = el('span', 'twisty'), needsCount = el('span', 'needs-line'), needsOff = el('span', 'needs-off');
  needsHead.append(needsTwisty, d.createTextNode('Needs you'), needsCount, needsOff);
  const needsList = el('div', 'list needs'); needsList.setAttribute('role', 'listbox'); needsList.hidden = true;
  const initialsOf = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('') || '?';
  const firstLines = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ');
  function needsWhy(r) {
    const by = r.by || 'Someone', text = firstLines(r.text);
    if (r.why === 'assigned') return 'Assigned to you by ' + by + (text ? ': ' + text : '');
    if (r.why === 'comment') return by + ' commented' + (text ? ': ' + text : '');
    if (r.why === 'closed') return by + ' closed it' + (r.status ? ' as ' + r.status : '') + (text ? ': ' + text : '');
    if (r.where === 'description') return by + ' mentioned you in the description';
    return by + ' mentioned you' + (text ? ': ' + text : '');
  }
  function needsRow(r) {
    const row = el('div', 'row needs-row'); row.setAttribute('role', 'option'); row.tabIndex = 0;
    row.dataset.needs = r.key; row.dataset.at = r.upTo || r.time || '';
    const t = r.time ? new Date(r.time) : null;
    row.title = [r.by, firstLines(r.text), t && !isNaN(t) ? t.toLocaleString() : ''].filter(Boolean).join('\n');
    const face = el('span', 'avatar'); const ini = el('span', 'initials', initialsOf(r.by)); face.append(ini);
    if (typeof r.avatar === 'string' && /^https:/i.test(r.avatar)) {
      const img = el('img', 'photo'); img.setAttribute('alt', ''); img.setAttribute('src', r.avatar);
      ini.hidden = true;
      img.addEventListener('error', () => { img.remove(); ini.hidden = false; });
      face.append(img);
    }
    const body = el('div', 'body'); const line = el('div', 'line');
    if (r.kind === 'conf') line.append(el('span', 'name', r.title || ''), pageChat('needs:' + r.id, { id: r.id, title: r.title }));
    else { line.append(el('span', 'needs-id', r.id || ''), el('span', 'name', r.title || ''), ticketChat('needs', { key: r.id, summary: r.title })); }
    if (r.kind === 'conf') { const pg = el('span', 'page-mark', '\u{1F4C4}'); pg.setAttribute('aria-label', 'Confluence page'); pg.title = 'Confluence page'; line.append(pg); }
    const clear = el('button', 'clear', '\u2713'); clear.type = 'button'; clear.title = 'Clear: done, or not for me'; clear.setAttribute('aria-label', 'Clear');
    line.append(clear);
    body.append(line, el('div', 'why', needsWhy(r)));
    row.append(face, body);
    return row;
  }
  /** Whether there is a row under Needs you: with none there is nothing to fold, and its heading is a plain line with no
   *  arrow, its words under it (Sean, 2026-12-27). It still takes the focus of a last row cleared, though not Tab's. */
  const needsAny = () => ((state.needs && state.needs.rows) || []).length > 0;
  function renderNeeds() {
    const n = state.needs, any = needsAny();
    const show = !!n && n.signedIn !== false && state.signedIn !== false;
    needsHead.hidden = !show;
    const closed = any && !!saved.needsClosed;
    needsList.hidden = !show || closed;
    needsHead.classList.toggle('plain', !any); needsHead.tabIndex = any ? 0 : -1;
    if (any) { needsHead.setAttribute('role', 'button'); needsHead.setAttribute('aria-expanded', String(!closed)); }
    else { needsHead.removeAttribute('role'); needsHead.removeAttribute('aria-expanded'); }
    setTwisty(needsTwisty, any, !closed);
    const off = show ? n.off : null;   // what is said of the rules switched off
    needsOff.hidden = !off; needsOff.textContent = off ? off.line : ''; needsOff.title = off ? off.hover : '';
    if (!show) { needsList.replaceChildren(); needsCount.textContent = ''; return; }
    const rowsOf = n.rows || [];
    needsCount.textContent = n.count > 0 ? String(n.count) : '';
    if (closed) { needsList.replaceChildren(); return; }
    const kids = rowsOf.map(needsRow);
    if (!kids.length) {
      const empty = el('div', 'empty', !n.checked ? 'Checking\u2026' : off ? off.empty : 'Nothing needs you.');
      if (n.checked && off) empty.title = off.hover;
      kids.push(empty);
    }
    needsList.replaceChildren(...kids);
  }
  function toggleNeeds() { if (!needsAny()) return; saved.needsClosed = !saved.needsClosed; vscode.setState(saved); renderNeeds(); }
  needsHead.addEventListener('click', toggleNeeds);
  needsHead.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleNeeds(); } });
  /** Clear names the time of the last thing the row shows: it covers what he saw, not what came in since it was drawn. */
  const clearNeeds = (row) => post({ type: 'needsClear', key: row.dataset.needs, at: row.dataset.at });
  needsList.addEventListener('click', (e) => {
    const row = e.target.closest && e.target.closest('.needs-row');
    if (!row) return;
    if (e.target.closest('button.clear')) clearNeeds(row);
    else post({ type: 'needsOpen', key: row.dataset.needs });
  });
  needsList.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest && e.target.closest('.needs-row');
    if (!row) return;
    e.preventDefault();
    if (e.target.classList && e.target.classList.contains('clear')) clearNeeds(row);
    else post({ type: 'needsOpen', key: row.dataset.needs });
  });

  /** The account: its address alone (Sean, 2026-12-25), and hovering it says which sign-in it is. */
  function renderAccount() {
    const name = (state.signedIn && state.account) || '';
    account.hidden = !name; account.textContent = name; account.title = (name && state.accountTip) || '';
  }

  // Confluence off: always Jira, no switch, and the Confluence parts are not in the page at all
  function paint() {
    const on = !!state.confluenceEnabled;
    shownSide = on && state.side === 'confluence' ? 'confluence' : 'jira';
    renderAccount(); topLine.hidden = !on && account.hidden;
    if (on) {
      if (!sideSwitch.parentNode) topLine.prepend(sideSwitch);
      jiraBtn.setAttribute('aria-pressed', String(shownSide === 'jira')); confBtn.setAttribute('aria-pressed', String(shownSide === 'confluence'));
    } else sideSwitch.remove();
    if (picking && (shownSide !== 'confluence' || !state.signedIn)) spaceBox.close();   // the list goes with the folder it is in
    if (shownSide === 'confluence') { if (confTree.parentNode !== d.body) d.body.append(confControls, confTree); renderConfluence(); }
    else { confControls.remove(); confTree.remove(); render(); }
    const at = d.activeElement, keep = at && needsList.contains(at) ? at : null;
    const keepKey = keep && keep.closest('.needs-row') ? keep.closest('.needs-row').dataset.needs : null, keepClear = !!(keep && keep.classList.contains('clear'));
    const headHad = at === needsHead;
    renderNeeds();
    if (d.body.firstElementChild !== needsHead || needsHead.nextElementSibling !== needsList) d.body.prepend(needsHead, needsList);   // first, above the switch, whichever side
    if (keepKey !== null) {   // the rows were rebuilt: focus goes to the same row (or its Clear), else the heading
      const row = [...needsList.querySelectorAll('.needs-row')].find((r) => r.dataset.needs === keepKey), target = row || needsHead;
      if (!target.hidden) target.focus();
      if (row && keepClear) row.querySelector('.clear').focus();   // hidden until its row has it
    } else if (headHad && d.activeElement !== needsHead) needsHead.focus();
  }

  // ---- Recent: focusing an empty search box drops down what Sean viewed last (Jira's tickets, Confluence's pages), anywhere.
  // Asked fresh at each focus; the last list stays in memory meanwhile. The drop-down floats over the tree, which is not touched.
  const agoText = (at, now) => {
    if (!Number.isFinite(at)) return '';
    const s = Math.max(0, (now - at) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + ' m';
    if (s < 86400) return Math.floor(s / 3600) + ' h';
    if (s < 7 * 86400) return Math.floor(s / 86400) + ' d';
    return Math.floor(s / (7 * 86400)) + ' w';
  };
  // box: the search input; ask: the message to post; row(item) → the row's parts; open(item) → the message that opens it; noun: for the note
  function recentList({ box, ask, row, open, source }) {
    const list = el('div', 'recent'); list.setAttribute('role', 'listbox'); list.hidden = true;
    box.parentNode.append(list);
    const r = { items: null, fallback: false, reqId: 0, active: -1, shown: false };
    const paintList = () => {
      // its heading, with a × that closes it: a tablet has no Esc (2026-12-15)
      const head = el('div', 'section', 'Recent');
      const x = el('button', 'close', '×'); x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', 'Close Recent');
      head.append(x);
      const kids = [head];
      if (r.fallback) kids.push(el('div', 'recent-note', 'From VS Code only: ' + source + " couldn't be read."));
      if (r.items === null) kids.push(el('div', 'empty', 'Loading…'));
      else if (!r.items.length) kids.push(el('div', 'empty', 'Nothing yet'));
      else r.items.forEach((it, n) => {
        const x = el('div', 'row recent-row' + (n === r.active ? ' active' : '')); x.setAttribute('role', 'option');
        x.dataset.n = String(n); if (it.key) x.dataset.key = String(it.key);
        x.append(...row(it, Date.now()));
        kids.push(x);
      });
      list.replaceChildren(...kids);
    };
    const show = () => { r.shown = true; list.hidden = false; paintList(); };
    const hide = () => { r.shown = false; list.hidden = true; r.active = -1; };
    const pick = (it) => { hide(); post(open(it)); };
    const opened = () => {
      if (box.value.trim() !== '') return;
      r.active = -1; show(); post({ type: ask, id: ++r.reqId });
    };
    box.addEventListener('focus', opened);
    box.addEventListener('click', () => { if (!r.shown) opened(); });   // the box kept focus after Esc or a pick: clicking it asks again
    box.addEventListener('blur', hide);   // a click on a row doesn't blur the box (mousedown below), so this is "away"
    box.addEventListener('input', () => { if (box.value.trim() === '') { if (!r.shown) show(); } else hide(); });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { hide(); return; }
      if (!r.shown || !r.items || !r.items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        r.active = e.key === 'ArrowDown' ? Math.min(r.items.length - 1, r.active + 1) : Math.max(0, r.active - 1);
        paintList();
      } else if (e.key === 'Enter' && r.active >= 0) { e.preventDefault(); pick(r.items[r.active]); }
    });
    // closed too by a tap or click anywhere but the box and the list, and by the sidebar losing focus: Esc isn't the only
    // way out, and a tablet has none (2026-12-15)
    d.addEventListener('pointerdown', (e) => {
      if (r.shown && !(e.target && (box.contains(e.target) || list.contains(e.target)))) hide();
    });
    window.addEventListener('blur', () => { if (r.shown) hide(); });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('.close')) { hide(); return; }
      const x = e.target.closest && e.target.closest('.recent-row');
      if (x && r.items && r.items[Number(x.dataset.n)]) pick(r.items[Number(x.dataset.n)]);
    });
    r.answer = (m) => {
      if (m.id !== r.reqId) return;
      r.items = Array.isArray(m.items) ? m.items : []; r.fallback = !!m.fallback;
      if (r.active >= r.items.length) r.active = -1;
      if (r.shown) paintList();
    };
    return r;
  }
  const jiraRecent = recentList({ box: searchBox, ask: 'recent', source: 'Jira', open: (it) => ({ type: 'open', key: it.key }),
    row: (it, now) => [el('span', 'col-key', String(it.key)), el('span', 'col-summary', String(it.summary || '')), ticketChat('recent', it), el('span', 'col-ago', agoText(it.at, now))] });
  const confRecent = recentList({ box: confSearchBox, ask: 'confRecent', source: 'Confluence', open: (it) => ({ type: 'openPage', id: it.id }),
    row: (it, now) => [el('span', 'col-title', String(it.title || '')), pageChat('recent:' + it.id, { id: it.id, title: it.title, space: it.spaceKey }), el('span', 'col-ago', agoText(it.at, now))] });
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'recentResults') jiraRecent.answer(m);
    else if (m.type === 'confRecentResults') confRecent.answer(m);
  });
  post({ type: 'ready' });
})();
