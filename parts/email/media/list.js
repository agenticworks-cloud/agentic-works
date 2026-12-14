// The Email sidebar page: quick links, an All-folders picker, the Focused/Other toggle, then a flat list of
// three-line rows. Everything is built with createElement/textContent; message data never reaches innerHTML.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const post = (m) => vscode.postMessage(m);
  const btn = (label, cls, fn) => { const b = el('button', cls || '', label); b.type = 'button'; b.addEventListener('click', fn); return b; };

  const quick = el('div', 'quicklinks');
  const foldersWrap = el('div', 'folders-wrap');
  const foldersLabel = el('label', 'folders-label', 'All folders');
  const select = el('select', 'folders'); select.id = 'email-folders'; foldersLabel.htmlFor = select.id;
  select.addEventListener('change', () => post({ type: 'show', key: select.value }));
  foldersWrap.append(foldersLabel, select);
  const tabs = el('div', 'tabs'); tabs.hidden = true;
  const searchBar = el('div', 'searchbar'); searchBar.hidden = true;
  const screen = el('div', 'screen'); screen.hidden = true;
  const note = el('div', 'note'); note.hidden = true;
  const list = el('div', 'list'); list.setAttribute('role', 'list');
  const foot = el('div', 'foot');
  const main = el('div', 'main');
  main.append(quick, foldersWrap, tabs, searchBar, note, list, foot);
  d.body.append(screen, main);

  const SCREENS = {
    signedOut: ['Sign in to Microsoft to see your email.', 'Sign in', 'pigeon.signIn'],
    mailNotAllowed: ['Email is not allowed yet. Allow it to read your mail.', 'Allow email', 'pigeon.allowMail'],
    teamsOff: ['Email needs Teams turned on.', 'Switch Teams on', 'pigeon.switchTeamsOn'],
    mailRefused: ['Microsoft refused access to your mail.', null, null],
    cantRead: ["Couldn't read your mail.", null, null],
  };

  let lastFlash = null;   // the flash last shown, so a new one plays once and a repeat of the same state does not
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

    quick.replaceChildren();
    for (const q of s.quickLinks || []) {
      // Needs you with nothing in it can't be clicked into: dimmed, no handlers (Sean, 2026-12-11)
      const disabled = q.key === 'needs' && !!s.needs && s.needs.count === 0;
      const a = el('div', 'quicklink' + (q.key === pickKey ? ' selected' : '') + (disabled ? ' disabled' : ''));
      a.append(el('span', 'ql-name', q.name));
      if (q.key === 'needs' && s.needs) a.append(el('span', 'ql-line', s.needs.line));
      if (disabled) { a.setAttribute('aria-disabled', 'true'); quick.append(a); continue; }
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

    searchBar.replaceChildren(); const searching = !!s.pick && s.pick.kind === 'search'; searchBar.hidden = !searching;
    if (searching) searchBar.append(el('span', 'search-name', 'Search: ' + s.pick.name), btn('✕', 'close-search', () => post({ type: 'closeSearch' })));
    searchBar.querySelector('.close-search')?.setAttribute('aria-label', 'Close search');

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

    // the move off an emptied Needs you: the list fades in once so he notices. The class lives on the list (which
    // survives re-renders, only its rows are replaced), and is cleared when the animation ends — so the fast follow-up
    // state that fills the Inbox in does not cut it short (Sean, 2026-12-11).
    if (s.flash && s.flash !== lastFlash) {
      list.classList.add('flash-move');
      const done = () => { list.classList.remove('flash-move'); list.removeEventListener('animationend', done); };
      list.addEventListener('animationend', done);
    }
    lastFlash = s.flash || null;
  }

  function renderRow(r) {
    const row = el('div', 'row' + (r.draft ? ' draft' : '')); row.setAttribute('role', 'listitem'); row.tabIndex = 0;
    const av = el('img', 'avatar'); av.alt = ''; if (r.faceSrc) av.src = r.faceSrc;
    const body = el('div', 'body');
    const top = el('div', 'line top');
    top.append(el('span', 'name', r.name), el('span', 'time', r.time));
    const sub = el('div', 'line subject-line');
    sub.append(el('span', 'subject', r.subject));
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

  window.addEventListener('message', (e) => { if (e.data && e.data.type === 'state') render(e.data); });
  post({ type: 'ready' });
})();
