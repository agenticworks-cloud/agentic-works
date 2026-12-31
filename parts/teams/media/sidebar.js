// The chirp sidebar: a filter box, Chats, then Teams and Channels. Rows are built with textContent only.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  // the side bar dragged closed (note 101, 2026-12-20): the host hears when this view is at the side
  // bar's minimum width (170 px in VS Code), where a drag of its edge hides the side bar; 0 is hidden, not a width
  let atMinWidth = false;
  const saySideBarWidth = () => { const w = window.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; vscode.postMessage({ type: 'sideBarNarrow', narrow: n }); } };
  window.addEventListener('resize', saySideBarWidth); saySideBarWidth();
  const saved = vscode.getState() || { expanded: {} };
  let state = { chats: [], teams: [], status: null, meName: '', connections: false };
  // the highlighted row, by what it is (a chat, a channel, a team, a person), not by its position: the list reorders
  let selectedKey = null;
  const keyOf = (r) => (r.dataset.meeting ? 'meeting:' + r.dataset.meeting : '') || (r.dataset.timeOff ? 'timeOff:' + r.dataset.timeOff : '') || (r.dataset.needs ? 'needs:' + r.dataset.needs : '') || r.dataset.ref || (r.dataset.team ? 'team:' + r.dataset.team : r.dataset.person ? 'person:' + r.dataset.person : r.dataset.more ? 'more' : '');
  // More chats… asked for: the number of chats then, until the list grows or has no more (a photo's repaint is no answer);
  // meanwhile it says Loading and isn't asked again
  let moreAsked = null;
  const refKey = (ref) => JSON.stringify(ref.kind === 'channel' ? { kind: 'channel', teamId: ref.teamId, id: ref.id } : { kind: 'chat', id: ref.id });
  const selectedIndex = () => allRows().findIndex((r) => keyOf(r) === selectedKey);

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  // Today (note 313): today's meetings, above Needs you; the heading folds it, and Calendar ↗ opens the Calendar tab
  const todayHead = el('div', 'section today-head'); todayHead.setAttribute('role', 'button'); todayHead.tabIndex = 0; todayHead.hidden = true;
  const todayTwisty = el('span', 'twisty'), todayNext = el('span', 'today-next'), todayCalendar = el('button', 'link today-calendar', 'Calendar ↗');
  todayHead.append(todayTwisty, d.createTextNode('Today'), todayNext, todayCalendar);
  const todayList = el('div', 'list today'); todayList.setAttribute('role', 'listbox'); todayList.hidden = true;
  const filter = el('input', 'filter'); filter.type = 'text'; filter.placeholder = 'Filter chats and channels'; filter.setAttribute('aria-label', 'Filter chats and channels');
  const status = el('div', 'status'); status.hidden = true;
  // Needs you: the chats and channels waiting on him, above Chats; the heading folds it while there are any (needsAny)
  const needsHead = el('div', 'section needs-head'); needsHead.hidden = true;
  const needsTwisty = el('span', 'twisty'), needsLine = el('span', 'needs-line'), needsOff = el('span', 'needs-off');
  needsHead.append(needsTwisty, d.createTextNode('Needs you'), needsLine, needsOff);
  const needsList = el('div', 'list needs'); needsList.setAttribute('role', 'listbox'); needsList.hidden = true;
  // Not for you (note 610): the rows a model is sure ask nothing of him, folded after the Needs you list. Its name says
  // the model put them there, so it reads as the model's call to check.
  const FOLD_NAME = 'Not for you — model\'s guess';
  const foldHead = el('div', 'section fold-head'); foldHead.setAttribute('role', 'button'); foldHead.tabIndex = 0; foldHead.hidden = true;
  const foldTwisty = el('span', 'twisty'), foldLine = el('span', 'needs-line'), foldClearAll = el('button', 'link clear-all', 'Clear all');
  foldHead.append(foldTwisty, d.createTextNode(FOLD_NAME), foldLine);
  const foldList = el('div', 'list fold-list'); foldList.setAttribute('role', 'listbox'); foldList.hidden = true;
  const chatsHead = el('div', 'section', 'Chats');
  const chats = el('div', 'list chats'); chats.setAttribute('role', 'listbox');
  const teamsHead = el('div', 'section', 'Teams and Channels');
  const teams = el('div', 'list teams'); teams.setAttribute('role', 'listbox');
  const account = el('div', 'account'); account.hidden = true;
  const signin = el('div', 'signin'); signin.hidden = true;
  const channelsNote = el('div', 'channels-note'); channelsNote.hidden = true;
  d.body.append(filter, account, status, signin, todayHead, todayList, needsHead, needsList, foldHead, foldList, chatsHead, chats, teamsHead, channelsNote, teams);
  const button = (label, type, cls) => { const b = el('button', cls || '', label); b.addEventListener('click', () => vscode.postMessage({ type })); return b; };
  const local = (label, fn, cls) => { const b = el('button', cls || '', label); b.addEventListener('click', fn); return b; };
  // the signed-out page: the sign-in (or its wait, or its code), then the company-app section, built once so what is
  // typed and where the focus is survive every update
  const signinMain = el('div', 'signin-main');
  const company = el('div', 'company'); company.hidden = true;
  signin.append(signinMain, company);
  const METHOD = { editor: 'editor', deviceCode: 'sign-in code', tokenFile: 'token file' };

  /** Signing in: the button, the wait, or the code. While signed out the lists are hidden. */
  function renderSignIn() {
    const si = state.signIn;
    const out = !state.account && !!si;
    for (const x of [chatsHead, chats, teamsHead, teams, channelsNote]) if (out) x.hidden = true;
    if (!out) { chatsHead.hidden = false; chats.hidden = false; teamsHead.hidden = false; teams.hidden = false; }
    signin.hidden = !si;
    if (state.account) formOpen = false;
    renderCompany(signedOutPage());
    if (!si) { signinMain.replaceChildren(); return; }
    if (si.stage === 'signedOut') {
      signinMain.replaceChildren(button('Sign in to Microsoft', 'signIn', 'primary'));
      // after a sign-in that ended without one: Microsoft may have said the app needs approval, which chirp can't see
      if (si.hint) {
        const hint = el('div', 'hint');
        hint.append(el('div', null, 'If Microsoft said Need admin approval, your company has to approve the app first:'), button('Copy admin link', 'copyAdminLink'), local('Use a company app…', openForm));
        signinMain.append(hint);
      }
      // the root's page for every connection, shown only while this one is lost
      if (state.connections) signinMain.append(button('All connections…', 'connections', 'link'));
    }
    else if (si.stage === 'waiting') signinMain.replaceChildren(el('div', 'wait', 'Waiting for sign-in in the browser…'), button('Cancel', 'cancelSignIn'));
    else if (si.stage === 'code') signinMain.replaceChildren(el('div', 'code', si.userCode || ''), button('Copy code & open', 'copyCode', 'primary'), el('div', 'where', `Enter it at ${si.verificationUri || ''}`), button('Cancel', 'cancelSignIn'));
  }

  // ---- a company's own app: the two IDs from IT (Sean, 2026-11-24: a form here, not input boxes at the top of the
  // window). Collapsed unless opened; the host checks what is typed and sends back what is wrong, by field.
  let formOpen = false;
  const companyLine = el('div', 'company-line');
  const companyText = el('span');
  const changeLink = local('Change', () => openForm(), 'link');
  changeLink.setAttribute('aria-label', "Change your company's app");
  companyLine.append(companyText, d.createTextNode(' · '), changeLink);
  const companyToggle = local("Use your company's app", () => (formOpen ? closeForm() : openForm()), 'link company-toggle');
  const form = el('div', 'app-form'); form.id = 'chirp-app-form'; form.hidden = true;
  form.setAttribute('role', 'group'); form.setAttribute('aria-label', "Use your company's app");
  companyToggle.setAttribute('aria-controls', form.id);
  function field(id, label, placeholder) {
    const l = el('label', null, label); l.htmlFor = id;
    const input = el('input', 'field'); input.type = 'text'; input.id = id; input.placeholder = placeholder;
    input.spellcheck = false; input.autocomplete = 'off';
    const err = el('div', 'field-error'); err.id = id + '-error'; err.hidden = true;
    input.setAttribute('aria-describedby', err.id + ' chirp-app-note');
    form.append(l, input, err);
    return { input, err };
  }
  const fClient = field('chirp-app-client', 'Application (client) ID', '01234567-89ab-cdef-0123-456789abcdef');
  const fTenant = field('chirp-app-tenant', 'Directory (tenant) ID or domain', 'e.g. contoso.onmicrosoft.com');
  const formNote = el('div', 'note', 'Your IT team provides both.'); formNote.id = 'chirp-app-note';
  const formError = el('div', 'form-error'); formError.hidden = true; formError.setAttribute('role', 'alert');
  const actions = el('div', 'actions');
  actions.append(local('Save and sign in', submit, 'primary'), local('Cancel', () => closeForm(), 'link'));
  form.append(formNote, formError, actions);
  company.append(companyLine, companyToggle, form);

  const signedOutPage = () => !state.account && !!state.signIn && state.signIn.stage === 'signedOut';
  function renderCompany(show) {
    company.hidden = !show;
    const id = state.companyApp;
    companyLine.hidden = !id;
    companyText.textContent = id ? `Signing in with your company's app (${String(id).slice(0, 8)}…)` : '';
    companyToggle.hidden = !!id;   // set: the line's Change opens the form instead
    companyToggle.setAttribute('aria-expanded', String(formOpen));
    form.hidden = !formOpen;
  }
  function setErrors(errors) {
    for (const [f, msg] of [[fClient, errors.clientId], [fTenant, errors.tenant]]) {
      f.err.textContent = msg || ''; f.err.hidden = !msg;
      if (msg) f.input.setAttribute('aria-invalid', 'true'); else f.input.removeAttribute('aria-invalid');
    }
    formError.textContent = errors.save || ''; formError.hidden = !errors.save;
  }
  /** Opens the form with the settings as they are, and puts the cursor in the first field. */
  function openForm() {
    const a = state.appSettings || {};
    fClient.input.value = a.clientId || ''; fTenant.input.value = a.tenant || '';
    setErrors({}); formOpen = true;
    renderCompany(signedOutPage());
    fClient.input.focus();
  }
  function closeForm() { formOpen = false; setErrors({}); renderCompany(signedOutPage()); }
  function submit() { vscode.postMessage({ type: 'useCompanyApp', clientId: fClient.input.value, tenant: fTenant.input.value }); }
  function formResult(m) {
    if (m.ok) { closeForm(); return; }
    const errors = m.errors || {};
    setErrors(errors);
    if (errors.clientId) fClient.input.focus(); else if (errors.tenant) fTenant.input.focus();
  }
  /** The account line: the address alone (Sean, 2026-12-25), and hovering it says how he is signed in. */
  function renderAccount() {
    const a = state.account, name = a && a.username;
    account.hidden = !name; account.textContent = name;
    account.title = name ? `Signed in as ${name} (${METHOD[a.method] || a.method})` : '';
  }
  /** The Teams section before channels are enabled, or when they can't be. */
  function renderChannels() {
    const c = state.channels;
    if (!state.account || c === 'enabled' || !c || (state.signIn && c === 'off')) { channelsNote.hidden = true; channelsNote.replaceChildren(); return; }
    channelsNote.hidden = false;
    if (c === 'off') channelsNote.replaceChildren(button('Enable channels', 'enableChannels'));
    else if (c === 'failed') channelsNote.replaceChildren(el('div', null, "Channels weren't enabled. If your company requires an admin to approve chirp, send them this link."), button('Copy admin link', 'copyAdminLink'), button('Try again', 'enableChannels'));
    else if (c === 'forbidden') { channelsNote.replaceChildren(); channelsNote.textContent = "Channels need permissions this login doesn't have."; }
  }

  const matches = (name) => !filter.value.trim() || String(name).toLowerCase().includes(filter.value.trim().toLowerCase());

  /** The preview, with Sean's name marked wherever it appears. */
  function preview(text) {
    const p = el('div', 'preview');
    const name = state.meName;
    if (!name) { p.textContent = text; return p; }
    const parts = String(text).split(name);
    parts.forEach((part, i) => { if (i) p.append(el('mark', null, name)); if (part) p.append(d.createTextNode(part)); });
    return p;
  }

  /** A row's picture beside its lines: one photo (a person's, or a meeting's calendar), or a group chat's two, overlapping
   * in the same space (note 330, *Group chats*). */
  function face(row, r) {
    const img = (src, cls) => { const i = el('img', cls); i.setAttribute('alt', ''); i.setAttribute('src', src); return i; };
    if (r.faceSrc) row.append(img(r.faceSrc, 'avatar'));
    else if (r.faceSrcs && r.faceSrcs.length) {
      const pair = el('span', 'avatar pair');
      for (const src of r.faceSrcs.slice(0, 2)) pair.append(img(src));
      row.append(pair);
    } else return;
    row.classList.add('face');
  }

  /** The number on a chat's line, 3 or "20+": a click on it marks the chat read, up to the newest message it counts, and opens nothing. */
  function countButton(r) {
    const b = el('button', 'count', String(r.unreadCount));
    b.type = 'button'; b.title = 'Mark as read'; b.dataset.at = r.counted;
    b.setAttribute('aria-label', `${b.textContent.replace('+', ' or more')} unread: mark as read`);
    return b;
  }
  function chatRow(r) {
    const row = el('div', 'row chat'); row.setAttribute('role', 'option');
    if (r.unread) row.classList.add('unread');
    if (r.mention) row.classList.add('mention');
    row.dataset.ref = JSON.stringify({ kind: 'chat', id: r.id });
    if (r.tooltip) row.title = r.tooltip;   // the whole last message on hover; an attribute, so plain text
    const line = el('div', 'line');
    if (r.mention) line.append(el('span', 'at', '@'));
    line.append(el('span', 'name', r.name));
    if (r.unread && r.unreadCount != null) line.append(countButton(r));
    const body = el('div', 'body');
    body.append(line);
    // no last-message preview in the chat list: just the pic and the name (Sean, 2026-12-11).
    // the whole last message is still on r.title for hover, and the Needs-you rows keep theirs.
    face(row, r);
    row.append(body);
    return row;
  }

  /** A Needs you row: like a chat's, with a Clear button, and never the pulse. */
  function needsRow(r) {
    const row = el('div', 'row needs-row'); row.setAttribute('role', 'option');
    row.dataset.needs = r.key;
    row.dataset.at = r.at;   // the message it is drawn for: what a click on it is about
    row.dataset.ref = JSON.stringify(r.ref);
    if (r.tooltip) row.title = r.tooltip;
    const line = el('div', 'line');
    if (r.mention) line.append(el('span', 'at', '@'));
    line.append(el('span', 'name', r.name));
    if (r.fold) {
      const me = el('button', 'needs-me', 'Needs me'); me.title = 'Needs me: back to Needs you';
      line.append(me);
    }
    const clear = el('button', 'clear', '✓'); clear.title = 'Clear: done, or not for me'; clear.setAttribute('aria-label', 'Clear');
    line.append(clear);
    const body = el('div', 'body');
    body.append(line);
    if (r.preview) body.append(preview(r.preview));
    // the face beside both lines, as on a chat's row
    face(row, r);
    row.append(body);
    return row;
  }

  /** Whether a row needs him, whatever the filter: with none there is nothing to fold, and the heading is a plain line
   *  with no arrow, its words under it (Sean, 2026-12-27). Not for you's rows don't count (Sean, 2026-12-28): their line
   *  shows under the plain one, and folds by itself. */
  const needsAny = () => ((state.needs && state.needs.rows) || []).length > 0;
  function renderNeeds() {
    const n = state.needs, any = needsAny();
    const show = !!n && !(!state.account && !!state.signIn);
    needsHead.hidden = !show;
    const closed = any && !!saved.needsClosed;
    needsList.hidden = !show || closed;
    needsHead.classList.toggle('plain', !any); needsHead.tabIndex = any ? 0 : -1;
    if (any) { needsHead.setAttribute('role', 'button'); needsHead.setAttribute('aria-expanded', String(!closed)); }
    else { needsHead.removeAttribute('role'); needsHead.removeAttribute('aria-expanded'); }
    needsTwisty.textContent = !any ? '' : closed ? '›' : '⌄';
    const off = show ? n.off : null;   // what is said of the rules switched off
    needsOff.hidden = !off; needsOff.textContent = off ? off.line : ''; needsOff.title = off ? off.hover : '';
    needsHead.classList.toggle('short', !!off);   // only then is the heading cut to one line (sidebar.css)
    if (!show) { needsList.replaceChildren(); renderFold(false); return; }
    const words = n.noGroups ? '' : n.mentionsOnly ? 'mentions only' : 'every new message';
    needsLine.textContent = [n.count > 0 ? n.count : '', words].filter(Boolean).join(' · ');
    needsLine.title = off ? needsLine.textContent : '';   // cut, they are whole on hover
    if (closed) { needsList.replaceChildren(); renderFold(false); return; }
    const rows = (n.rows || []).filter((r) => matches(r.name)).map(needsRow);
    if (!rows.length) {
      const says = n.checked && !filter.value.trim() ? off : null;   // the empty line names what is off
      const empty = el('div', 'empty', !n.checked ? 'Checking…' : filter.value.trim() ? 'No matches' : says ? says.empty : 'Nothing needs you.');
      if (says) empty.title = says.hover;
      rows.push(empty);
    }
    needsList.replaceChildren(...rows);
    renderFold(true);
  }
  /** Not for you: after the Needs you list, while it is open and has rows; closed at first, and kept across a reload. */
  function renderFold(open) {
    const all = (state.needs && state.needs.folded) || [];
    const show = open && all.length > 0, foldOpen = !!saved.foldOpen;
    foldHead.hidden = !show;
    foldList.hidden = !show || !foldOpen;
    foldHead.setAttribute('aria-expanded', String(foldOpen));
    foldTwisty.textContent = foldOpen ? '⌄' : '›';
    foldLine.textContent = String(all.length);
    foldClearAll.remove();
    if (!show || !foldOpen) { foldList.replaceChildren(); return; }
    foldHead.append(foldClearAll);
    foldList.replaceChildren(...all.filter((r) => matches(r.name)).map(needsRow));
  }
  function toggleFold() { saved.foldOpen = !saved.foldOpen; vscode.setState(saved); render(); }
  function toggleNeeds() { if (!needsAny()) return; saved.needsClosed = !saved.needsClosed; vscode.setState(saved); render(); }

  // ---- Today: what's past, going on and next is worked out here from the clock, and again each minute
  /** 12-hour h:mm with no AM/PM, as the design shows it: 10:00, 2:30. */
  const clock = (ms) => { const t = new Date(ms); return `${t.getHours() % 12 || 12}:${String(t.getMinutes()).padStart(2, '0')}`; };
  const ANSWER = { accepted: 'Accepted', tentative: 'Tentative', none: 'Not answered', organizer: "You're the organizer" };
  /** All-day events first, then by start; and the timed ones not yet ended (the tooltip's, and the next's). */
  function meetingsNow() {
    const now = Date.now();
    const all = [...(state.calendar.meetings || [])].sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
    return { now, all, left: all.filter((m) => !m.allDay && m.end > now) };
  }
  function meetingRow(m, now) {
    const row = el('div', 'row meeting'); row.setAttribute('role', 'option');
    row.dataset.meeting = m.id;
    if (!m.allDay && m.end <= now) row.classList.add('past');
    if (!m.allDay && m.start <= now && now < m.end) row.classList.add('now');
    if (m.response === 'tentative') row.classList.add('tentative');
    const range = m.allDay ? 'All day' : `${clock(m.start)}–${clock(m.end)}`;
    row.title = [m.title, range, m.place, m.organizer && `Organizer: ${m.organizer}`, m.online ? 'Online meeting' : 'Not an online meeting', ANSWER[m.response]].filter(Boolean).join('\n');
    const line = el('div', 'line');
    line.append(el('span', 'time', m.allDay ? 'All day' : clock(m.start)), el('span', 'name', m.title));
    if (m.place) line.append(el('span', 'place', '· ' + m.place));
    const bell = bells.bell(m, now);
    if (bell) line.append(bell);
    if (m.joinable && m.end > now) line.append(el('button', 'join', 'Join'));   // none once it has ended
    row.append(line);
    return row;
  }
  /** A time-off request (note 314): what came of it, until he has seen it (told), or that it waits. */
  const isTold = (x) => x.state !== 'waiting';
  function timeOffRow(x) {
    const row = el('div', 'row time-off' + (isTold(x) ? ' told' : '')); row.setAttribute('role', 'option');
    row.dataset.timeOff = x.id; row.title = x.tip;
    const line = el('div', 'line');
    line.append(el('span', 'name', x.text), el('span', 'place', '· ' + x.said));
    if (isTold(x)) { const b = el('button', 'seen', '×'); b.title = 'Dismiss'; b.setAttribute('aria-label', 'Dismiss'); line.append(b); }
    row.append(line);
    return row;
  }
  /** Before access: Allow calendar, its wait, a refusal with Try again, or the no-access line with nothing to click. */
  function accessNote(c) {
    const note = el('div', 'today-note');
    if (c.access === 'notAsked') note.append(button('Allow calendar', 'allowCalendar', 'primary'));
    else if (c.access === 'asking') note.textContent = 'Asking…';
    else if (c.access === 'refused') note.append(el('div', null, "Calendar wasn't allowed."), button('Try again', 'allowCalendar'));
    else note.textContent = c.noAccess || '';
    return note;
  }
  const bells = window.reminderBells({ d, el, post: (m) => vscode.postMessage(m), draw: renderToday });
  function renderToday() { bells.keep(drawToday); }
  function drawToday() {
    const c = state.calendar;
    const show = !!c && !!c.show && !(!state.account && !!state.signIn);
    todayHead.hidden = !show;
    const closed = todayFolded(c);
    todayList.hidden = !show || closed;
    todayHead.setAttribute('aria-expanded', String(!closed));
    todayTwisty.textContent = closed ? '›' : '⌄';
    todayNext.textContent = ''; todayHead.removeAttribute('title');
    const allowed = show && c.access === 'allowed';
    todayCalendar.hidden = !allowed;   // the tab has nothing to show before access
    if (!show) { todayList.replaceChildren(); return; }
    if (!allowed) { todayList.replaceChildren(...(closed ? [] : [accessNote(c)])); return; }
    const { now, all, left } = meetingsNow();
    const off = c.timeOff || [], told = off.filter(isTold).map(timeOffRow);
    if (closed) {
      const next = left[0];
      todayNext.textContent = next ? `· next ${clock(next.start)} ${next.title}` : '· nothing left';
      const pad = (ms) => clock(ms).padStart(5);
      todayHead.title = left.length
        ? left.map((m) => `${pad(m.start)}–${pad(m.end)}  ${m.title}${m.place ? ' · ' + m.place : ''}${m.start <= now ? '  (now)' : ''}`).join('\n')
        : 'Nothing left today';
      todayList.hidden = !told.length;   // folded, what he is to be told still shows
      todayList.replaceChildren(...told); mark();
      return;
    }
    const out = [...told];
    if (c.error) out.push(el('div', 'today-error', c.error));
    const rows = all.flatMap((m) => [meetingRow(m, now), ...bells.asks(m, now)]);
    // the now line, after the last meeting that has ended
    const lastPast = rows.map((r) => r.classList.contains('past')).lastIndexOf(true);
    if (lastPast >= 0) rows.splice(lastPast + 1, 0, el('div', 'now-line'));
    out.push(...rows);
    if (!all.length) out.push(el('div', 'empty', 'Nothing left today'));
    out.push(...off.filter((x) => !isTold(x)).map(timeOffRow));
    todayList.replaceChildren(...out);
    mark();
  }
  // Folded by him (todayClosed, kept across days), or by itself once nothing is left today, unless he opened it again
  // that day (todayOpenedOn, the day's date). Before calendar access it never folds by itself.
  const dayKey = (ms) => { const t = new Date(ms); return [t.getFullYear(), t.getMonth() + 1, t.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
  const nothingLeft = (c) => !!c && c.access === 'allowed' && !meetingsNow().left.length;
  function todayFolded(c) {
    if (saved.todayClosed) return true;
    return nothingLeft(c) && saved.todayOpenedOn !== dayKey(Date.now());
  }
  function toggleToday() {
    const c = state.calendar, today = dayKey(Date.now());
    if (todayFolded(c)) {
      if (saved.todayClosed) saved.todayClosed = false;
      if (todayFolded(c)) saved.todayOpenedOn = today;   // folded by itself: open for the rest of the day
    } else if (nothingLeft(c) && saved.todayOpenedOn === today) delete saved.todayOpenedOn;   // back to folded by itself
    else saved.todayClosed = true;
    vscode.setState(saved); render();
  }
  // the minute: the now line, the faded past and the next move without asking the host
  setInterval(() => { if (state.calendar) renderToday(); }, 60000);

  function render() {
    d.body.classList.toggle('reduce-motion', !!state.reduceMotion);
    status.hidden = !state.status;
    status.className = 'status' + (state.status ? ' ' + state.status.kind : '');
    status.textContent = state.status ? state.status.text : '';
    renderToday(); renderNeeds();
    chats.replaceChildren(...state.chats.filter((r) => matches(r.name)).map(chatRow));
    teams.replaceChildren(...renderTeams());
    // never just blank: loading on a first run (nothing cached yet), then a plain empty state
    const filtering = !!filter.value.trim();
    if (!chats.children.length) chats.append(el('div', 'empty', filtering ? 'No matches' : state.chatsLoaded === false ? 'Loading chats…' : 'No chats yet'));
    // the next 50, while Graph has more: also while filtering, as the filter searches only the chats loaded
    if (state.moreChats) {
      const more = el('div', 'row more');
      more.dataset.more = '1';
      more.append(el('span', 'name', moreAsked !== null ? 'Loading more chats…' : 'More chats…'));
      chats.append(more);
    }
    // no chat matches the filter: people from the directory, to start (or reopen) a 1:1 with
    const pe = state.people;
    if (filtering && pe && pe.query === filter.value.trim() && !state.chats.some((r) => matches(r.name))) {
      if (pe.error) chats.append(el('div', 'empty', pe.error));
      else if (pe.results && pe.results.length) {
        chats.append(el('div', 'people-head', 'Start a chat with:'));
        for (const x of pe.results) {
          const row = el('div', 'row person');
          row.dataset.person = JSON.stringify({ userId: x.id, name: x.name });
          row.append(el('div', 'line'), el('div', 'preview', x.mail || ''));
          row.firstChild.append(el('span', 'name', x.name));
          chats.append(row);
        }
      }
    }
    if (!teams.children.length && state.channels === 'enabled') teams.append(el('div', 'empty', filtering ? 'No matches' : state.teamsLoaded === false ? 'Loading teams…' : 'No teams'));
    renderAccount(); renderSignIn(); renderChannels();
    const rows = allRows();
    mark();
  }

  function renderTeams() {
    const out = [];
    for (const t of state.teams || []) {
      const chans = (t.channels || []).filter((c) => matches(c.name) || matches(t.name));
      if (!chans.length && !matches(t.name)) continue;
      const open = !!saved.expanded[t.id] || !!filter.value.trim();
      const head = el('div', 'row team' + (open ? ' open' : ''));
      head.dataset.team = t.id;
      head.append(el('span', 'twisty', open ? '⌄' : '›'), el('span', 'name', t.name));
      if (!open && chans.some((c) => c.mention)) { head.classList.add('mention'); head.prepend(el('span', 'at', '@')); }
      out.push(head);
      if (!open) continue;
      for (const c of chans) {
        const row = el('div', 'row channel');
        if (c.mention) row.classList.add('mention');
        row.dataset.ref = JSON.stringify({ kind: 'channel', teamId: t.id, id: c.id });
        const line = el('div', 'line');
        if (c.mention) line.append(el('span', 'at', '@'));
        line.append(el('span', 'name', c.name));
        row.append(line);
        out.push(row);
      }
    }
    return out;
  }

  const allRows = () => [...d.querySelectorAll('.list .row')];
  function mark() { allRows().forEach((r) => r.classList.toggle('selected', keyOf(r) === selectedKey)); }

  function activate(row) {
    if (!row) return;
    if (row.dataset.meeting) { vscode.postMessage({ type: 'openMeeting', id: row.dataset.meeting }); return; }
    if (row.dataset.timeOff) { vscode.postMessage({ type: 'openTimeOff', id: row.dataset.timeOff }); return; }
    if (row.dataset.person) { const x = JSON.parse(row.dataset.person); vscode.postMessage({ type: 'startChat', userId: x.userId, name: x.name }); return; }
    if (row.dataset.more) { if (moreAsked === null) { moreAsked = state.chats.length; vscode.postMessage({ type: 'moreChats' }); render(); } return; }
    if (row.dataset.team) { const id = row.dataset.team; saved.expanded[id] = !saved.expanded[id]; vscode.setState(saved); render(); return; }
    vscode.postMessage({ type: 'open', ref: JSON.parse(row.dataset.ref) });
  }

  // when no chat matches, ask the host for people, once typing pauses
  let peopleTimer = null;
  filter.addEventListener('input', () => {
    selectedKey = null; render();
    clearTimeout(peopleTimer);
    const q = filter.value.trim();
    if (q.length >= 2 && !state.chats.some((r) => matches(r.name))) peopleTimer = setTimeout(() => vscode.postMessage({ type: 'findPeople', query: q }), 300);
  });
  d.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('button.today-calendar')) { vscode.postMessage({ type: 'openCalendar' }); return; }
    if (e.target.closest && e.target.closest('.today-head')) { toggleToday(); return; }
    if (e.target.closest && e.target.closest('button.clear-all')) {
      const rows = [...foldList.querySelectorAll('.row')].map((r) => ({ key: r.dataset.needs, at: r.dataset.at }));
      if (rows.length) vscode.postMessage({ type: 'clearAll', rows });
      return;
    }
    if (e.target.closest && e.target.closest('.fold-head')) { toggleFold(); return; }
    if (e.target.closest && e.target.closest('.needs-head')) { toggleNeeds(); return; }
    const row = e.target.closest && e.target.closest('.row');
    if (!row) return;
    if (e.target.closest('button.seen')) { vscode.postMessage({ type: 'seeTimeOff', id: row.dataset.timeOff }); return; }
    if (e.target.closest('button.bell')) return;   // bell.js's own
    if (e.target.closest('button.join')) { vscode.postMessage({ type: 'joinMeeting', id: row.dataset.meeting }); return; }
    if (e.target.closest('button.needs-me')) { vscode.postMessage({ type: 'needsMe', key: row.dataset.needs, at: row.dataset.at }); return; }
    if (e.target.closest('button.clear')) { vscode.postMessage({ type: 'clear', key: row.dataset.needs, at: row.dataset.at }); return; }
    const count = e.target.closest('button.count');
    // it goes, and a double click's second would open the chat
    if (count) { bells.spend(); vscode.postMessage({ type: 'markRead', id: JSON.parse(row.dataset.ref).id, at: count.dataset.at }); return; }
    selectedKey = keyOf(row); mark(); activate(row);
  });
  d.addEventListener('keydown', (e) => {
    // in the company-app form: Enter saves, Escape cancels; the list's keys stay out of it
    if (company.contains(e.target)) {
      if (e.key === 'Enter' && (e.target === fClient.input || e.target === fTenant.input)) { e.preventDefault(); submit(); }
      else if (e.key === 'Escape' && formOpen) { e.preventDefault(); closeForm(); (state.companyApp ? changeLink : companyToggle).focus(); }
      return;
    }
    // the headings take Enter and Space themselves
    if (e.target === needsHead) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleNeeds(); } return; }
    if (e.target === foldHead) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFold(); } return; }
    if (e.target === todayHead) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleToday(); } return; }
    // Enter on a button (a chat's number, Clear, Join, Enable channels) is its click, and opens no selected row
    if (e.key === 'Enter' && e.target.tagName === 'BUTTON') return;
    const rows = allRows();
    if (e.key === 'Escape' && e.target === filter) { filter.value = ''; render(); return; }
    if (e.key === '/' && e.target !== filter) { e.preventDefault(); filter.focus(); return; }
    const at = selectedIndex();
    const go = (i) => { if (rows[i]) { selectedKey = keyOf(rows[i]); mark(); scroll(); } };
    if (e.key === 'ArrowDown') { e.preventDefault(); go(Math.min(rows.length - 1, at + 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); go(Math.max(0, at - 1)); return; }
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); activate(rows[at]); }
  });
  function scroll() { const r = allRows()[selectedIndex()]; if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }

  // A click is a press and a release on the same row; painting a state rebuilds every row, so one painted in between
  // drops the click (Sean, 2026-12-21, in the Jira sidebar). While the main button is down a state waits; the latest one
  // is painted just after the click (a timer, so the click comes first). Not the press below: the focus forgets that one.
  const applyState = (m) => { state = m; if (!state.moreChats || (moreAsked !== null && state.chats.length !== moreAsked)) moreAsked = null; render(); };
  let holding = false, held = null;
  const release = () => {
    if (!holding) return;
    holding = false;
    setTimeout(() => { if (!holding && held) { const m = held; held = null; applyState(m); } }, 0);
  };
  d.addEventListener('pointerdown', (e) => { if (e.button === 0) holding = true; }, true);
  d.addEventListener('pointerup', release, true);
  d.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'state') { if (holding) held = m; else { held = null; applyState(m); } }
    else if (m.type === 'focusFilter') filter.focus();
    else if (m.type === 'openAppForm') openForm();
    else if (m.type === 'appFormResult') formResult(m);
    else if (m.type === 'front' && m.ref) { selectedKey = refKey(m.ref); mark(); scroll(); }   // the chirp tab in front; a file in front changes nothing
  });
  // the view switched to, which is VS Code giving the page the focus: the filter takes it, while the lists show and nothing
  // else in the page has it (Sean, 2026-12-05: "for sessions and teams explorers, the search entry, can we give it focus when
  // the tab is select and switched to?")
  // A press in the page is not the view switched to (Sean, 2026-12-18: "when i scroll down on the sidebar and click a chat, the
  // sidebar just scrolls back to the top doing nothing"): a page without the focus gets it between the press and the release,
  // and the filter taking it scrolled the list to the top, so the release landed on another row and no click came. The press
  // is forgotten at its release, as the focus arrives, or as the page loses the focus (a release outside it). Taking the
  // focus, the filter leaves the list where it is.
  let pressed = false;
  d.addEventListener('mousedown', () => { pressed = true; }, true);
  d.addEventListener('mouseup', () => { pressed = false; }, true);
  window.addEventListener('blur', () => { pressed = false; });
  window.addEventListener('focus', () => {
    if (pressed) { pressed = false; return; }
    if (!chats.hidden && (!d.activeElement || d.activeElement === d.body)) filter.focus({ preventScroll: true });
  });
  vscode.postMessage({ type: 'ready' });
})();
