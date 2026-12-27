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
  // the side bar dragged closed (note 101, 2026-12-20): the host hears when this view is at the side
  // bar's minimum width (170 px in VS Code), where a drag of its edge hides the side bar; 0 is hidden, not a width
  let atMinWidth = false;
  const saySideBarWidth = () => { const w = window.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; vscode.postMessage({ type: 'sideBarNarrow', narrow: n }); } };
  window.addEventListener('resize', saySideBarWidth); saySideBarWidth();

  // Needs you: a section above the quick links, its emails always under its line, as Teams' Needs you (Sean,
  // 2026-12-15). A click, Enter or Space on its line folds it; open at first, and folded it stays for the page's life.
  // With no email under it there is nothing to fold: a plain line, with no arrow (Sean, 2026-12-27).
  const needsSec = el('div', 'needs');
  const needsHead = el('div', 'needs-head');
  const needsTw = el('span', 'tw'), needsName = el('span', 'ql-name', 'Needs you'), needsLine = el('span', 'ql-line');
  const needsOff = el('span', 'needs-off'); needsOff.hidden = true;   // how many of its rules are off (note 613)
  needsHead.append(needsTw, needsName, needsLine, needsOff);
  const needsNote = el('div', 'note needs-note'); needsNote.hidden = true;
  const needsList = el('div', 'list needs-list'); needsList.setAttribute('role', 'list'); needsList.setAttribute('aria-label', 'Needs you');
  // Not for you (note 610): the threads a model is sure ask nothing of him, after Needs you's list, while there are
  // any. Its line, with their count, opens and closes them: closed at first, and as he leaves it for the page's life.
  // Its name says the model put them there, so it reads as the model's call to check.
  const FOLD_NAME = 'Not for you — model\'s guess';
  // Open, the line has Clear all, which clears the rows shown; each row has Needs me beside its Clear
  const notForSec = el('div', 'fold'); notForSec.hidden = true;
  const notForHead = el('div', 'fold-head'); notForHead.setAttribute('role', 'button'); notForHead.tabIndex = 0;
  const notForTw = el('span', 'tw'), notForCount = el('span', 'ql-line');
  const clearAll = btn('Clear all', 'clear-all', (e) => {
    e.stopPropagation();   // the line's own click opens and closes it
    if (notForRows.length) post({ type: 'clearAll', rows: notForRows.map((r) => ({ id: r.id, emailId: r.emailId })) });
  });
  notForHead.append(notForTw, el('span', 'ql-name', FOLD_NAME), notForCount, clearAll);
  const notForList = el('div', 'list fold-list'); notForList.setAttribute('role', 'list'); notForList.setAttribute('aria-label', FOLD_NAME);
  notForSec.append(notForHead, notForList);
  needsSec.append(needsHead, needsNote, needsList, notForSec);
  let needsOpen = true, needsAny = false;   // as he left it; whether there is an email under it, Not for you's too
  const drawFold = () => {
    needsHead.classList.toggle('plain', !needsAny); needsHead.tabIndex = needsAny ? 0 : -1;
    if (needsAny) { needsHead.setAttribute('role', 'button'); needsHead.setAttribute('aria-expanded', String(needsOpen)); }
    else { needsHead.removeAttribute('role'); needsHead.removeAttribute('aria-expanded'); }
    needsTw.textContent = !needsAny ? '' : needsOpen ? '▾' : '▸';
    needsSec.classList.toggle('folded', needsAny && !needsOpen);
  };
  const fold = () => { if (!needsAny) return; needsOpen = !needsOpen; drawFold(); };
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
    notForList.replaceChildren(...(notForOpen ? notForRows.map((r) => renderRow(r)) : []));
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

  // Your own rules (note 611). The line under a row's subject that the page opened: Add rule's ({ add: the email's id })
  // or a rule's ({ rule: the thread's id }), one at a time, kept through every state while its row can still have it.
  // The extension's line (state.ruleLine, how Add rule went) is drawn on its row while none of these is open
  let openLine = null;
  let last = null;        // the state drawn, drawn again when a line opens or closes
  // The line drawn ({ el, key, opener }) and each row's button that opens one, by the key of its line. A line with the
  // focus keeps it on its button of the same name as it is drawn again; once it's gone (Cancel, Escape, OK), the focus
  // goes back to the button that opened it, while its row is drawn
  let drawn = null;
  const openers = new Map();
  const named = (line, label) => [...line.querySelectorAll('button')].find((b) => b.textContent === label);
  // Needs me is hidden but on a row hovered or with the focus in it (list.css), and a hidden button can't take the
  // focus: its row takes it first
  const focusOn = (b) => { b.closest('.row').focus(); b.focus(); };
  const drawRows = () => {
    const f = d.activeElement;
    const was = drawn && drawn.el.contains(f) ? { key: drawn.key, opener: drawn.opener, label: f.textContent } : null;
    drawn = null; openers.clear();
    const n = last.needs || {};
    needsList.replaceChildren(...(n.rows || []).map((r) => renderRow(r)));
    notForRows = Array.isArray(n.folded) ? n.folded : [];
    needsAny = needsList.childElementCount + notForRows.length > 0;
    drawFold(); drawNotFor();
    list.replaceChildren(...(last.rows || []).map((r) => renderRow(r, last.ruleLine)));
    if (!was) return;
    if (drawn && drawn.key === was.key) { const b = named(drawn.el, was.label); if (b) b.focus(); }
    else if (openers.has(was.opener)) focusOn(openers.get(was.opener));
  };
  const openRuleLine = (which) => {
    openLine = which;
    drawRows();
    // a rule's line opens on its Cancel: a held or a second Enter on "your rule" mustn't remove the rule
    named(drawn.el, which.rule ? 'Cancel' : 'Add rule').focus();
  };
  const closeOpenLine = () => { openLine = null; drawRows(); };
  // Cancel's work, for Escape and a click outside. "Adding the rule…" has no Cancel and stays: how it went would be lost
  const closeLines = () => {
    if (openLine) closeOpenLine();
    else if (d.querySelector('.rule-line.closable')) post({ type: 'closeRuleLine' });
  };
  // in the capture phase: a row's buttons stop their click from going further
  d.addEventListener('click', (e) => { if (!e.target.closest('.rule-line')) closeLines(); }, true);
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) closeLines(); });
  const stillOpen = (s) => !!openLine && (openLine.add
    ? (s.rows || []).some((r) => r.emailId === openLine.add && r.needsMe)
    : ((s.needs && s.needs.rows) || []).some((r) => r.id === openLine.rule && r.rule));

  const ruleText = (lead, of) => `${lead} from ${of.address}, with the subject "${of.subject}"`;
  const ruleLineEl = (text, ...buttons) => {
    const line = el('div', 'rule-line'); line.append(el('span', 'rule-text', text), ...buttons);
    line.addEventListener('click', (e) => e.stopPropagation());   // not the row's click, which opens the email
    return line;
  };
  const lineButton = (label, cls, fn) => btn(label, cls, (e) => { e.stopPropagation(); fn(); });
  const shown = (key, line, opener = key) => { drawn = { key, el: line, opener }; return line; };
  // the line of one row, or null: `ext` is the extension's, for the list's rows only, opened by its row's Needs me. The
  // page's line is Add rule's on the row with Needs me for its email, a rule's on the row with the rule of its thread
  function lineOf(r, ext) {
    if (openLine && r.needsMe && r.emailId === openLine.add) {
      return shown(`add:${r.emailId}`, ruleLineEl(ruleText('In Needs you from now on:', r.ruleOf),
        lineButton('Add rule', 'do', () => { post({ type: 'addRule', emailId: r.emailId }); closeOpenLine(); }),
        lineButton('Cancel', '', closeOpenLine)));
    }
    if (openLine && r.rule && r.id === openLine.rule) {
      return shown(`rule:${r.id}`, ruleLineEl(ruleText('Your rule:', r.rule),
        lineButton('Remove rule', 'do', () => post({ type: 'removeRule', key: r.rule.key })),
        lineButton('Cancel', '', closeOpenLine)));
    }
    if (openLine || !ext || ext.emailId !== r.emailId) return null;
    const close = (label) => lineButton(label, '', () => post({ type: 'closeRuleLine' }));
    // only a line saying no rule was added has retry: one that may work another time
    const buttons = ext.kind === 'adding' ? []
      : ext.retry ? [lineButton('Try again', 'do', () => post({ type: 'addRule', emailId: r.emailId })), close('Cancel')]
        : [close('OK')];
    const line = ruleLineEl(ext.text, ...buttons);
    if (buttons.length) line.classList.add('closable');
    return shown(`ext:${r.emailId}`, line, `add:${r.emailId}`);
  }

  let lastFocus;          // the box's focus count last seen: each 🔍 adds one, and puts the cursor in the box
  function render(s) {
    const scr = SCREENS[s.view];
    screen.replaceChildren(); screen.hidden = !scr; main.hidden = !!scr;
    if (scr) {
      openLine = null;
      screen.append(el('div', 'screen-line', (s.note && s.note.text) || scr[0]));
      if (scr[1]) screen.append(btn(scr[1], 'primary', () => post({ type: 'cmd', id: scr[2] })));
      else screen.append(btn('Try again', '', () => post({ type: 'cmd', id: 'pigeon.refresh' })));
      return;
    }
    const pickKey = s.pick ? s.pick.key : null;

    const n = s.needs || {};
    needsLine.textContent = n.line || '';
    needsOff.hidden = !n.off; needsOff.textContent = n.off ? n.off.line : ''; needsOff.title = n.off ? n.off.hover : '';
    // cut, with the words whole on hover, only while "1 rule off" shows, and never while they say a rule can't be read
    const short = !!n.off && !n.unreadable;
    needsHead.classList.toggle('short', short); needsLine.title = short ? n.line || '' : '';
    needsNote.title = (n.note && n.note.title) || '';   // the empty line's, while it names what is off
    needsNote.replaceChildren(); needsNote.hidden = !n.note; needsNote.classList.toggle('loading', !!n.note && !!n.note.loading);
    if (n.note) needsNote.append(el('span', null, n.note.text));
    last = s;
    if (!stillOpen(s)) openLine = null;
    drawRows();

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

    foot.replaceChildren();
    if (s.more) foot.append(btn('More…', 'more', () => post({ type: 'more' })));
  }

  function renderRow(r, ext) {
    const row = el('div', 'row' + (r.draft ? ' draft' : '')); row.setAttribute('role', 'listitem'); row.tabIndex = 0;
    if (r.tip) row.title = r.tip;
    const av = el('img', 'avatar'); av.alt = ''; if (r.faceSrc) av.src = r.faceSrc;
    const body = el('div', 'body');
    const top = el('div', 'line top');
    top.append(el('span', 'name', r.name));
    // a row his rule let in (note 611): "· your rule" after the name, and the mark when its sender wasn't confirmed
    if (r.rule) {
      const mine = lineButton('your rule', 'your-rule', () => openRuleLine({ rule: r.id }));
      mine.title = ruleText('Your rule:', r.rule);
      top.append(el('span', 'sep', '·'), mine);
      openers.set(`rule:${r.id}`, mine);
    }
    if (r.unconfirmed) {
      const mark = el('span', 'unconfirmed', 'sender not confirmed');
      mark.title = "Microsoft didn't confirm this sender: it may not be who it says.";
      top.append(el('span', 'sep', '·'), mark);
    }
    top.append(el('span', 'time', r.time));
    const sub = el('div', 'line subject-line');
    sub.append(el('span', 'subject', r.subject));
    // a row of Not for you (note 610): Needs me, beside its Clear, brings it back up for the email it was shown for
    if (r.fold) {
      const m = btn('Needs me', 'needs-me', (e) => { e.stopPropagation(); post({ type: 'needsMe', id: r.id, emailId: r.emailId }); });
      m.title = 'Needs me: back to Needs you';
      sub.append(m);
    }
    // an Inbox row that can have a rule (note 611): Needs me opens Add rule's line
    if (r.needsMe) {
      const m = btn('Needs me', 'needs-me', (e) => { e.stopPropagation(); openRuleLine({ add: r.emailId }); });
      m.title = 'Needs me: emails like this one in Needs you';
      sub.append(m);
      openers.set(`add:${r.emailId}`, m);
    }
    if (r.clearable) {
      // a check mark, as on the thread tab and in Teams' and Jira's Needs you
      const c = btn('✓', 'clear', (e) => { e.stopPropagation(); post({ type: 'clear', id: r.id, emailId: r.emailId }); });
      c.title = 'Clear: done, or not for me'; c.setAttribute('aria-label', 'Clear');
      sub.append(c);
    }
    const line = lineOf(r, ext);
    body.append(top, sub, ...(line ? [line] : []), el('div', 'preview', r.preview));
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
