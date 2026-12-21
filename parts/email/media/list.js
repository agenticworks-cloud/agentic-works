// The Email sidebar page: the search box while it is open, the Needs you section (Not for you at its foot), quick
// links, an All-folders picker, the Focused/Other toggle, then a flat list of three-line rows. Everything is built with
// createElement/textContent; message data never reaches innerHTML.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const post = (m) => vscode.postMessage(m);
  const btn = (label, cls, fn) => { const b = el('button', cls || '', label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  // the side bar dragged closed (Agentic Works' note 101, 2026-12-20): the host hears when this view is at the side
  // bar's minimum width (170 px in VS Code), where a drag of its edge hides the side bar; 0 is hidden, not a width
  let atMinWidth = false;
  const saySideBarWidth = () => { const w = window.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; vscode.postMessage({ type: 'sideBarNarrow', narrow: n }); } };
  window.addEventListener('resize', saySideBarWidth); saySideBarWidth();

  // Needs you: a section above the quick links, its emails always under its line, as Teams' Needs you (Sean,
  // 2026-12-15). A click, Enter or Space on its line folds it; open at first, and folded it stays for the page's life.
  const needsSec = el('div', 'needs');
  const needsHead = el('div', 'needs-head'); needsHead.setAttribute('role', 'button'); needsHead.tabIndex = 0;
  const needsTw = el('span', 'tw'), needsName = el('span', 'ql-name', 'Needs you'), needsLine = el('span', 'ql-line');
  needsHead.append(needsTw, needsName, needsLine);
  const needsNote = el('div', 'note needs-note'); needsNote.hidden = true;
  const needsList = el('div', 'list needs-list'); needsList.setAttribute('role', 'list'); needsList.setAttribute('aria-label', 'Needs you');
  // Not for you (note 132): the threads a model is sure ask nothing of him, after Needs you's list, while there are
  // any. Its line, with their count, opens and closes them: closed at first, and as he leaves it for the page's life.
  // Open, the line has Clear all, which clears the rows shown; each row has Needs me beside its Clear
  const notForSec = el('div', 'fold'); notForSec.hidden = true;
  const notForHead = el('div', 'fold-head'); notForHead.setAttribute('role', 'button'); notForHead.tabIndex = 0;
  const notForTw = el('span', 'tw'), notForCount = el('span', 'ql-line');
  const clearAll = btn('Clear all', 'clear-all', (e) => {
    e.stopPropagation();   // the line's own click opens and closes it
    if (notForRows.length) post({ type: 'clearAll', rows: notForRows.map((r) => ({ id: r.id, emailId: r.emailId })) });
  });
  notForHead.append(notForTw, el('span', 'ql-name', 'Not for you'), notForCount, clearAll);
  const notForList = el('div', 'list fold-list'); notForList.setAttribute('role', 'list'); notForList.setAttribute('aria-label', 'Not for you');
  notForSec.append(notForHead, notForList);
  needsSec.append(needsHead, needsNote, needsList, notForSec);
  let needsOpen = true;
  const drawFold = () => {
    needsTw.textContent = needsOpen ? '▾' : '▸'; needsHead.setAttribute('aria-expanded', String(needsOpen));
    needsSec.classList.toggle('folded', !needsOpen);
  };
  const fold = () => { needsOpen = !needsOpen; drawFold(); };
  needsHead.addEventListener('click', fold);
  needsHead.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fold(); } });
  drawFold();
  let notForOpen = false;
  let notForRows = [];   // the fold's rows as the last state has them
  const drawNotFor = () => {
    notForSec.hidden = !notForRows.length;
    notForTw.textContent = notForOpen ? '▾' : '▸'; notForHead.setAttribute('aria-expanded', String(notForOpen));
    notForCount.textContent = String(notForRows.length);
    clearAll.hidden = !notForOpen; notForList.hidden = !notForOpen;
    notForList.replaceChildren(...(notForOpen ? notForRows.map(renderRow) : []));
  };
  const toggleNotFor = () => { notForOpen = !notForOpen; drawNotFor(); };
  notForHead.addEventListener('click', toggleNotFor);
  // Enter on Clear all is the button's own
  notForHead.addEventListener('keydown', (e) => { if (e.target === notForHead && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleNotFor(); } });
  const quick = el('div', 'quicklinks');
  const foldersWrap = el('div', 'folders-wrap');
  const foldersLabel = el('label', 'folders-label', 'All folders');
  const select = el('select', 'folders'); select.id = 'email-folders'; foldersLabel.htmlFor = select.id;
  select.addEventListener('change', () => post({ type: 'show', key: select.value }));
  foldersWrap.append(foldersLabel, select);
  const tabs = el('div', 'tabs'); tabs.hidden = true;
  // the search box, under the title bar's 🔍, while the extension says it is open (Sean, 2026-12-15). Enter searches;
  // Escape and its ✕ close it and the search. Built once, so what he types survives every state that follows.
  const searchBox = el('div', 'searchbox'); searchBox.hidden = true;
  const searchInput = el('input', 'search-input'); searchInput.type = 'text'; searchInput.autocomplete = 'off';
  searchInput.placeholder = 'Words, or from:ana, subject:budget'; searchInput.setAttribute('aria-label', 'Search email');
  const closeSearch = btn('✕', 'close-search', () => post({ type: 'closeSearch' }));
  closeSearch.title = 'Close search'; closeSearch.setAttribute('aria-label', 'Close search');
  searchBox.append(searchInput, closeSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;   // the Enter that ends a word being composed (Korean, say) is not a search
    if (e.key === 'Enter') {
      e.preventDefault();
      const words = searchInput.value.trim();
      if (words) post({ type: 'search', words });
    } else if (e.key === 'Escape') { e.preventDefault(); post({ type: 'closeSearch' }); }
  });
  const screen = el('div', 'screen'); screen.hidden = true;
  const note = el('div', 'note'); note.hidden = true;
  const list = el('div', 'list'); list.setAttribute('role', 'list');
  const foot = el('div', 'foot');
  const main = el('div', 'main');
  main.append(searchBox, needsSec, quick, foldersWrap, tabs, note, list, foot);
  d.body.append(screen, main);

  const SCREENS = {
    signedOut: ['Sign in to Microsoft to see your email.', 'Sign in', 'pigeon.signIn'],
    mailNotAllowed: ['Email is not allowed yet. Allow it to read your mail.', 'Allow email', 'pigeon.allowMail'],
    teamsOff: ['Email needs Teams turned on.', 'Switch Teams on', 'pigeon.switchTeamsOn'],
    mailRefused: ['Microsoft refused access to your mail.', null, null],
    cantRead: ["Couldn't read your mail.", null, null],
  };

  let lastFocus;          // the box's focus count last seen: each 🔍 adds one, and puts the cursor in the box
  function render(s) {
    const scr = SCREENS[s.view];
    screen.replaceChildren(); screen.hidden = !scr; main.hidden = !!scr;
    if (scr) {
      screen.append(el('div', 'screen-line', (s.note && s.note.text) || scr[0]));
      if (scr[1]) screen.append(btn(scr[1], 'primary', () => post({ type: 'cmd', id: scr[2] })));
      else screen.append(btn('Try again', '', () => post({ type: 'cmd', id: 'pigeon.refresh' })));
      return;
    }
    const pickKey = s.pick ? s.pick.key : null;

    const n = s.needs || {};
    needsLine.textContent = n.line || '';
    needsNote.replaceChildren(); needsNote.hidden = !n.note; needsNote.classList.toggle('loading', !!n.note && !!n.note.loading);
    if (n.note) needsNote.append(el('span', null, n.note.text));
    needsList.replaceChildren();
    for (const r of n.rows || []) needsList.append(renderRow(r));
    notForRows = Array.isArray(n.folded) ? n.folded : [];
    drawNotFor();

    quick.replaceChildren();
    for (const q of s.quickLinks || []) {
      const a = el('div', 'quicklink' + (q.key === pickKey ? ' selected' : ''));
      a.append(el('span', 'ql-name', q.name));
      a.setAttribute('role', 'button'); a.tabIndex = 0;
      a.addEventListener('click', () => post({ type: 'show', key: q.key }));
      a.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); post({ type: 'show', key: q.key }); } });
      quick.append(a);
    }

    select.replaceChildren();
    for (const f of s.folders || []) {
      const o = el('option', '', '  '.repeat(f.indent || 0) + f.name); o.value = f.key; select.append(o);
    }
    // a pick that is not in the list (a search, or a quick link) leaves the control reading "All folders"
    const inList = (s.folders || []).some((f) => f.key === pickKey);
    if (inList) select.value = pickKey; else select.selectedIndex = -1;

    tabs.replaceChildren(); tabs.hidden = !s.tab;
    if (s.tab) for (const [t, label] of [['focused', 'Focused'], ['other', 'Other']]) {
      tabs.append(btn(label, 'tab' + (s.tab === t ? ' selected' : ''), () => post({ type: 'tab', tab: t })));
    }

    // the box opens with the last search's words; while it stays open, what he types is his
    const sb = s.searchBox || { open: false };
    if (sb.open) {
      const opening = searchBox.hidden;
      searchBox.hidden = false;
      if (opening) searchInput.value = typeof sb.words === 'string' ? sb.words : '';
      if (opening || sb.focus !== lastFocus) { searchInput.focus(); searchInput.select(); }
    } else searchBox.hidden = true;
    lastFocus = sb.focus;

    // a place whose first read hasn't come back: its line pulses, and the list is busy (Sean, 2026-12-14)
    const loading = !!s.note && !!s.note.loading;
    note.replaceChildren(); note.hidden = !s.note; note.classList.toggle('loading', loading);
    if (loading) list.setAttribute('aria-busy', 'true'); else list.removeAttribute('aria-busy');
    if (s.note) {
      note.append(el('span', null, s.note.text));
      if (s.note.retry) note.append(btn('Retry', 'link', () => post({ type: 'cmd', id: 'pigeon.refresh' })));
    }

    list.replaceChildren();
    for (const r of s.rows || []) list.append(renderRow(r));
    foot.replaceChildren();
    if (s.more) foot.append(btn('More…', 'more', () => post({ type: 'more' })));
  }

  function renderRow(r) {
    const row = el('div', 'row' + (r.draft ? ' draft' : '')); row.setAttribute('role', 'listitem'); row.tabIndex = 0;
    if (r.tip) row.title = r.tip;
    const av = el('img', 'avatar'); av.alt = ''; if (r.faceSrc) av.src = r.faceSrc;
    const body = el('div', 'body');
    const top = el('div', 'line top');
    top.append(el('span', 'name', r.name), el('span', 'time', r.time));
    const sub = el('div', 'line subject-line');
    sub.append(el('span', 'subject', r.subject));
    // a row of Not for you (note 132): Needs me, beside its Clear, brings it back up for the email it was shown for
    if (r.fold) {
      const m = btn('Needs me', 'needs-me', (e) => { e.stopPropagation(); post({ type: 'needsMe', id: r.id, emailId: r.emailId }); });
      m.title = 'Needs me: back to Needs you';
      sub.append(m);
    }
    if (r.clearable) {
      const c = btn('✕', 'clear', (e) => { e.stopPropagation(); post({ type: 'clear', id: r.id }); });
      c.title = 'Clear'; c.setAttribute('aria-label', 'Clear');
      sub.append(c);
    }
    body.append(top, sub, el('div', 'preview', r.preview));
    row.append(av, body);
    const open = () => post({ type: 'open', id: r.id });
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
    return row;
  }

  // A click is a press and a release on the same row; painting a state rebuilds every row, so one painted in between
  // drops the click (Sean, 2026-12-21, in the Jira sidebar). While the main button is down a state waits; the latest one
  // is painted just after the click (a timer, so the click comes first).
  let holding = false, held = null;
  const release = () => {
    if (!holding) return;
    holding = false;
    setTimeout(() => { if (!holding && held) { const m = held; held = null; render(m); } }, 0);
  };
  document.addEventListener('pointerdown', (e) => { if (e.button === 0) holding = true; }, true);
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  window.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'state') return;
    if (holding) held = e.data; else { held = null; render(e.data); }
  });
  post({ type: 'ready' });
})();
