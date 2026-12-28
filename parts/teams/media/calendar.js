// The Calendar tab (note 313): a bar (‹ Today ›, the range, Week | Month), then the week or the month, drawn from the
// meetings the host reads for the range shown. Built with textContent only. Times are the machine's, 12-hour h:mm with
// no AM/PM; "today" and the now line follow the clock each minute, without asking the host.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const HOUR = 48;          // the week view's pixels an hour (calendar.css: .cols is 24 of them)
  const SHORT = 20;         // a week block shorter than this (minutes) gets one small line that fits it
  const SLOT_MS = 1800000;  // a click in the week, and a new meeting's first time, fall on the half hour
  const HIDE_MS = 200;      // the card waits this long after the mouse leaves, so it can move onto the card
  const REST_MS = 500;      // after a pick, a meeting's card waits this long under the mouse (`picked`)
  const MONTH_LINES = 3;    // a month day's lines: all its meetings when they fit, else one less and +N more
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ANSWER = { accepted: 'Accepted', tentative: 'Tentative', none: 'Not answered', organizer: "You're the organizer" };

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const pad2 = (n) => String(n).padStart(2, '0');
  const iso = (t) => `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`;
  const dayOf = (s) => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); };
  const plus = (t, days) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + days);
  const sunday = (t) => plus(t, -t.getDay());
  const firstOf = (t) => new Date(t.getFullYear(), t.getMonth(), 1);
  const today = () => { const n = new Date(Date.now()); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const clock = (ms) => { const t = new Date(ms); return `${t.getHours() % 12 || 12}:${pad2(t.getMinutes())}`; };
  const short = (t) => `${MONTHS[t.getMonth()].slice(0, 3)} ${t.getDate()}`;
  /** The meetings on a local day: timed ones overlapping it, all-day ones covering it; all-day first, then by start. */
  const onDay = (list, day) => {
    const from = day.getTime(), to = plus(day, 1).getTime();
    return list.filter((m) => m.start < to && m.end > from).sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
  };
  const details = (m) => [m.title, m.allDay ? 'All day' : `${clock(m.start)}–${clock(m.end)}`, m.place, m.organizer && `Organizer: ${m.organizer}`,
    m.online ? 'Online meeting' : 'Not an online meeting', ANSWER[m.response],
    ...(m.rooms || []).filter((r) => r.answer !== 'accepted').map((r) => (r.answer === 'declined' ? `${r.name} declined` : `Waiting for ${r.name}`))].filter(Boolean).join('\n');

  // what's shown, kept across reloads and a restart of the extensions (keptPage.js), with nothing he typed in it; the
  // first time, this week
  const kept = self.keepPage(vscode, () => false);
  const valid = (s) => !!s && (s.view === 'week' || s.view === 'month') && /^\d{4}-\d{2}-\d{2}$/.test(String(s.start));
  /** The week or month holding a day, by its first: a week's Sunday (a Monday until 2026-12-27, as a tab may have kept). */
  const showing = (view, day) => ({ view, start: iso(view === 'month' ? firstOf(day) : sunday(day)) });
  let saved = valid(kept.state) ? showing(kept.state.view, dayOf(kept.state.start)) : showing('week', today());
  // create: 'here' (the form), 'outlook' (its own, on the web, for a sign-in that can't create meetings) or null (neither)
  let state = { meetings: [], error: null, signedIn: true, create: null };
  // the form for a new meeting (newMeeting.js), its words kept with the range, so a reload brings them back
  const form = self.newMeetingForm({ d, el, post: (m) => vscode.postMessage(m), changed: () => { keep(); fronts(); if (saved.view === 'week') renderWeek(); }, kept: valid(kept.state) ? kept.state.draft : null });
  // his days off, the holidays, and the form that asks for days off (timeOff.js, note 314), kept likewise
  const off = self.timeOffForm({ d, el, post: (m) => vscode.postMessage(m), changed: () => { keep(); render(); }, kept: valid(kept.state) ? kept.state.off : null,
    years: () => { const s = dayOf(saved.start); return [...new Set([s, saved.view === 'month' ? s : plus(s, 6)].map((x) => x.getFullYear()))]; } });
  let front = off.isOpen() && !form.isOpen() ? 'off' : 'meeting';   // the form shown when both are open: the one asked for last
  const keep = () => kept.keep({ ...saved, ...(form.held() ? { draft: form.held() } : {}), ...(off.held() ? { off: off.held() } : {}) });
  keep();
  let scrollPending = true;   // a new week shown opens at 8 AM, or now when that's later today

  const bar = el('div', 'bar');
  const prev = el('button', 'prev', '‹'), todayBtn = el('button', 'today', 'Today'), next = el('button', 'next', '›');
  const range = el('span', 'range'), error = el('span', 'error');
  const refresh = el('button', 'refresh', '↻'); refresh.title = 'Refresh';
  const weekBtn = el('button', 'week word', 'Week'), monthBtn = el('button', 'month word', 'Month');
  const toggle = el('span', 'toggle'); toggle.append(weekBtn, monthBtn);
  prev.title = 'Back'; next.title = 'Forward';
  const create = el('button', 'create word', 'New meeting'); create.hidden = true;
  bar.append(prev, todayBtn, next, range, error, off.bar, create, refresh, toggle);
  const signedOut = el('div', 'signed-out', 'Sign in to Teams to see the calendar.');
  const weekView = el('div', 'week-view'), monthView = el('div', 'month-view');
  const main = el('div', 'main'), views = el('div', 'views'); views.append(weekView, monthView);
  d.body.append(bar, signedOut, main);
  const card = el('div', 'card'); card.hidden = true; card.setAttribute('role', 'dialog'); d.body.append(card);

  /** Shows a view and range, keeps it, and asks the host for its meetings. */
  function go(view, start) {
    saved = showing(view, dayOf(start));
    keep();
    scrollPending = true;
    render();
    vscode.postMessage({ type: 'show', view: saved.view, start: saved.start });
  }
  /** The week or month holding today when the range shown holds it, else the one of its second day: the first, a week's
   *  Sunday or a Saturday the 1st, can be alone in its month or its week. */
  function toView(view) {
    const s = dayOf(saved.start), t = today();
    const holds = saved.view === 'month' ? t.getFullYear() === s.getFullYear() && t.getMonth() === s.getMonth() : t >= s && t < plus(s, 7);
    go(view, iso(holds ? t : plus(s, 1)));
  }
  function step(n) {
    const s = dayOf(saved.start);
    go(saved.view, iso(saved.view === 'month' ? new Date(s.getFullYear(), s.getMonth() + n, 1) : plus(s, 7 * n)));
  }

  function rangeText(a, b) {
    if (a.getFullYear() !== b.getFullYear()) return `${short(a)}, ${a.getFullYear()} – ${short(b)}, ${b.getFullYear()}`;
    if (a.getMonth() !== b.getMonth()) return `${short(a)} – ${short(b)}, ${b.getFullYear()}`;
    return `${short(a)} – ${b.getDate()}, ${b.getFullYear()}`;
  }

  /** The next half hour when the range shown holds today, else 9 AM of its first weekday. A range that is over gives way
   *  to today's. */
  function firstSlot() {
    const s = dayOf(saved.start), t = today(), to = saved.view === 'month' ? new Date(s.getFullYear(), s.getMonth() + 1, 1) : plus(s, 7);
    if (t >= to) go(saved.view, iso(t));
    const weekday = plus(s, { 0: 1, 6: 2 }[s.getDay()] || 0);   // the Monday, from a Sunday or a Saturday
    if (t < s) return new Date(weekday.getFullYear(), weekday.getMonth(), weekday.getDate(), 9).getTime();
    return (Math.floor(Date.now() / SLOT_MS) + 1) * SLOT_MS;
  }

  /** Overlapping meetings side by side: each gets a column in its group of overlaps, and the group's column count. */
  function sideBySide(items) {
    let group = [], ends = [], groupEnd = -Infinity;
    const close = () => { for (const x of group) x.cols = ends.length; group = []; ends = []; };
    for (const x of items) {
      if (x.top >= groupEnd) close();
      let c = ends.findIndex((e) => e <= x.top);
      if (c < 0) { c = ends.length; ends.push(0); }
      ends[c] = x.bottom; x.col = c; group.push(x); groupEnd = Math.max(groupEnd, x.bottom);
    }
    close();
    return items;
  }

  /** A day off or a holiday of a day: its card on hover, focus or a click. */
  function offItem(e, x) {
    e.classList.add(...x.kind.split(' ')); e.dataset.off = x.key; e.tabIndex = 0; e.setAttribute('aria-label', x.lines.join('\n'));
    return e;
  }

  /** A meeting's block, all-day event or month line: its card on hover or focus, Enter opens it. */
  function item(e, m) {
    e.dataset.meeting = m.id; e.tabIndex = 0; e.setAttribute('aria-label', details(m));
    return e;
  }

  // its title only: the hours down the left say when, and the card says it again
  function block(m, short) {
    const b = item(el('div', 'block' + (m.response === 'tentative' ? ' tentative' : '') + (short ? ' short' : '')), m);
    b.append(el('span', 'title', m.title));
    return b;
  }

  // ---- the card: a meeting's details, Join while it hasn't ended, and Open chat (Open in Outlook when not online).
  // It goes right after the item it's for, so Tab reaches its buttons next, and is drawn fixed over the grid. The location
  // whose holidays the calendar shows has one too: those still to come (timeOff.js).
  const ITEM = '[data-meeting], [data-off], .off-bar .place';
  const idOf = (e) => (e === off.place ? 'the location' : e.dataset.off !== undefined ? `off ${e.dataset.off}` : e.dataset.meeting);
  let cardId = null, hideTimer = 0;
  // A location was just picked, { at, on }: where its menu left the mouse, and the item there. Its card stays until the
  // mouse has been on it or on the location. A meeting takes its place only when the mouse goes to it and rests: the menu
  // can leave the mouse on one, and the way to the card can cross some.
  let picked = null, rest = 0;
  const meetingById = (id) => state.meetings.find((m) => m.id === id);
  const offByKey = (key) => off.on(key.slice(key.lastIndexOf('@') + 1)).find((x) => x.key === key);
  function showCard(target) {
    const list = target === off.place ? off.list() : null, x = target.dataset.off !== undefined ? offByKey(target.dataset.off) : null, m = list || x ? null : meetingById(target.dataset.meeting);
    if (!m && !x && !list) return hideCard();
    clearTimeout(hideTimer); hideTimer = 0;
    if (cardId !== idOf(target)) picked = null;
    cardId = idOf(target);
    const lines = (list ? [list.title] : x ? x.lines : details(m).split('\n')).map((text, i) => el('div', 'card-line' + (i === 0 ? ' head' : ''), text));
    const actions = el('div', 'actions');
    if (x) {
      if (x.cancel) { const b = el('button', 'cancel-off', 'Cancel request'); b.dataset.request = x.id; actions.append(b); }
      if (x.page) actions.append(el('button', 'page-off', `Open ${x.page}`));
      if (x.drop) { const b = el('button', 'drop-off', 'Dismiss'); b.title = 'Take it off the calendar'; b.dataset.request = x.id; actions.append(b); }
    } else if (m) {
      const bell = window.reminderBell(d, el, m, Date.now());
      if (bell) actions.append(bell);
      if (m.joinable && m.end > Date.now()) actions.append(el('button', 'join', 'Join'));
      actions.append(el('button', 'open', m.online ? 'Open chat' : 'Open in Outlook'));
    }
    const title = (list || x || m).title, read = card.getAttribute('aria-label') === title ? card.scrollTop : 0;   // a redraw leaves a list where he is in it
    card.setAttribute('aria-label', title);
    card.replaceChildren(...lines, ...(list ? [list.days] : []), ...(actions.childNodes.length ? [actions] : []));
    target.after(card); card.hidden = false;
    // below the item, or above it when there's no room; inside the window. The location's gets no taller than the room
    // below, and scrolls: above, it would cover the location
    const r = target.getBoundingClientRect(), below = r.bottom + 2;
    card.style.maxHeight = list ? `${window.innerHeight - below - 4}px` : '';
    const w = card.offsetWidth, h = card.offsetHeight;
    const left = Math.max(4, Math.min(r.left, window.innerWidth - w - 4));
    const top = below + h > window.innerHeight ? Math.max(4, r.top - h - 2) : below;
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` }); card.scrollTop = read;
  }
  function hideCard() {
    clearTimeout(hideTimer); clearTimeout(rest); hideTimer = 0; picked = null;
    cardId = null; card.hidden = true; d.body.append(card);   // parked, hidden, at the page's end
  }
  const hideSoon = () => { if (cardId && !hideTimer) hideTimer = setTimeout(hideCard, HIDE_MS); };
  /** After a redraw: the card back on its meeting, with Join gone once it has ended; gone with its meeting. */
  function keepCard() {
    if (!cardId) return;
    const view = saved.view === 'week' ? weekView : monthView;
    const target = [off.place, ...view.querySelectorAll(ITEM)].find((e) => idOf(e) === cardId);
    if (target) showCard(target); else hideCard();
  }

  /** Saturdays, Sundays and the holidays of the location picked are red (Sean, 2026-12-27). */
  const red = (day) => (off.free(iso(day)) ? ' red' : '');

  function renderWeek() {
    const first = dayOf(saved.start), now = Date.now(), t = today();
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => plus(first, i));
    range.textContent = rangeText(days[0], days[6]);
    const isToday = (day) => day.getTime() === t.getTime();
    const head = el('div', 'week-head'); head.append(el('div', 'gutter'));
    const strip = el('div', 'allday-row'); strip.append(el('div', 'gutter'));
    const hours = el('div', 'hours');
    for (let h = 0; h < 24; h++) hours.append(el('div', 'hour-label', `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`));
    const cols = el('div', 'cols'); cols.append(hours);
    let anyAllDay = false;
    for (const day of days) {
      const mark = isToday(day) ? ' today' : '';
      const h = el('div', 'day-head' + mark + red(day)); h.append(el('span', 'name', `${DAYS[day.getDay()]} ${day.getDate()}`)); head.append(h);
      const list = onDay(state.meetings, day);
      const cell = el('div', 'allday-cell' + mark); cell.dataset.day = iso(day); strip.append(cell);
      for (const x of off.on(iso(day))) { anyAllDay = true; cell.append(offItem(el('div', 'event allday', x.title), x)); }
      for (const m of list.filter((x) => x.allDay)) {
        anyAllDay = true;
        cell.append(item(el('div', 'event allday' + (m.response === 'tentative' ? ' tentative' : ''), m.title), m));
      }
      const col = el('div', 'col' + mark); col.dataset.day = iso(day);
      const from = day.getTime();
      // minutes into the day, a meeting from the day before starting at 0; a short one drawn a quarter hour tall
      const items = list.filter((x) => !x.allDay).map((m) => {
        const top = Math.max(0, (m.start - from) / 60000), bottom = Math.min(1440, (m.end - from) / 60000);
        return { m, top, bottom: Math.max(bottom, top + 15) };
      });
      for (const x of sideBySide(items)) {
        const b = block(x.m, x.bottom - x.top < SHORT);
        Object.assign(b.style, { top: `${(x.top / 60) * HOUR}px`, height: `${((x.bottom - x.top) / 60) * HOUR}px`, left: `${(x.col / x.cols) * 100}%`, width: `${100 / x.cols}%` });
        col.append(b);
      }
      const slot = state.create === 'here' && form.slot();
      if (slot && slot.start >= from && slot.start < plus(day, 1).getTime()) {
        const b = el('div', 'block draft'); b.append(el('span', 'title', slot.title));
        Object.assign(b.style, { top: `${((slot.start - from) / 3600000) * HOUR}px`, height: `${(Math.max(slot.end - slot.start, 900000) / 3600000) * HOUR}px` });
        col.append(b);
      }
      if (isToday(day)) { const line = el('div', 'now-line'); line.style.top = `${((now - from) / 3600000) * HOUR}px`; col.append(line); }
      cols.append(col);
    }
    strip.hidden = !anyAllDay && !off.here();   // with days off to ask for, it is there to click
    // the hours keep their scroll across redraws; a new week opens at 8 AM, or now when that's later today
    const body = weekView.querySelector('.week-body') || el('div', 'week-body');
    const top = body.scrollTop;
    body.replaceChildren(cols);
    weekView.replaceChildren(head, strip, body);
    if (scrollPending) {
      const shownToday = days.some(isToday), minutes = (now - t.getTime()) / 60000;
      body.scrollTop = ((shownToday && minutes > 480 ? minutes - 30 : 480) / 60) * HOUR;
      scrollPending = false;
    } else body.scrollTop = top;
  }

  function renderMonth() {
    const first = dayOf(saved.start), last = new Date(first.getFullYear(), first.getMonth() + 1, 0), t = today();
    range.textContent = `${MONTHS[first.getMonth()]} ${first.getFullYear()}`;
    const head = el('div', 'month-head');
    DAYS.forEach((name, i) => head.append(el('span', i % 6 ? '' : 'red', name)));
    const weeks = el('div', 'weeks');
    for (let from = sunday(first); from <= last; from = plus(from, 7)) {
      const week = el('div', 'mweek');
      for (let i = 0; i < 7; i++) {
        const day = plus(from, i);
        const cell = el('div', 'mday' + (day.getMonth() !== first.getMonth() ? ' other' : '') + (day.getTime() === t.getTime() ? ' today' : '') + red(day));
        cell.dataset.day = iso(day);
        cell.append(el('div', 'date', day.getDate() === 1 ? short(day) : String(day.getDate())));
        const list = [...off.on(iso(day)), ...onDay(state.meetings, day)];
        const fits = list.length <= MONTH_LINES ? list.length : MONTH_LINES - 1;
        for (const m of list.slice(0, fits)) {
          if (m.key) cell.append(offItem(el('div', 'mline', m.title), m));
          else cell.append(item(el('div', 'mline' + (m.response === 'tentative' ? ' tentative' : ''), m.allDay ? m.title : `${clock(m.start)} ${m.title}`), m));
        }
        if (list.length > fits) cell.append(el('div', 'more', `+${list.length - fits} more`));
        week.append(cell);
      }
      weeks.append(week);
    }
    monthView.replaceChildren(head, weeks);
  }

  /** One form shows at a time, the one asked for last; the other keeps its words. */
  function fronts() {
    const here = form.isOpen() && state.create === 'here', one = off.isOpen() && (front === 'off' || !here);
    form.root.classList.toggle('away', state.create !== 'here' || one); off.root.classList.toggle('away', !one);
    d.body.classList.toggle('forming', one || here);   // in a narrow tab it has the tab to itself (calendar.css)
    // its word in the bar has the line under it; none to show where the form is Outlook's, or the company's own page
    if (off.here()) off.ask.setAttribute('aria-expanded', String(one));
    if (state.create === 'here') create.setAttribute('aria-expanded', String(here && !one)); else create.removeAttribute('aria-expanded');
  }

  function render() {
    const inView = state.signedIn;
    signedOut.hidden = inView; bar.hidden = !inView; main.hidden = !inView;
    create.hidden = !state.create; create.title = state.create === 'outlook' ? "In Outlook on the web: this sign-in can't create meetings" : '';
    off.drawBar(); weekView.classList.toggle('offs', off.here());
    fronts(); weekView.classList.toggle('slots', state.create === 'here');
    weekView.hidden = !inView || saved.view !== 'week'; monthView.hidden = !inView || saved.view !== 'month';
    weekBtn.setAttribute('aria-pressed', String(saved.view === 'week')); monthBtn.setAttribute('aria-pressed', String(saved.view === 'month'));
    error.textContent = state.error || '';
    if (saved.view === 'week') renderWeek(); else renderMonth();
    if (inView) keepCard(); else hideCard();
  }

  d.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t === prev) return step(-1);
    if (t === next) return step(1);
    if (t === todayBtn) return go(saved.view, iso(today()));
    if (t === refresh) return vscode.postMessage({ type: 'refresh' });
    if (t === off.ask) { front = 'off'; hideCard(); return off.open(); }
    if (t === create) {
      front = 'meeting'; fronts();
      const at = firstSlot();
      return state.create === 'here' ? form.open(at) : vscode.postMessage({ type: 'newInOutlook', start: at, end: at + SLOT_MS });
    }
    if (t === weekBtn) return toView('week');
    if (t === monthBtn) return toView('month');
    if (t.closest('.card')) {   // its buttons post; the rest of it opens nothing
      const b = t.closest('button'), id = cardId;
      if (!b || !id) return;
      if (b.classList.contains('cancel-off')) { hideCard(); return vscode.postMessage({ type: 'timeOffCancel', id: b.dataset.request }); }
      if (b.classList.contains('drop-off')) { hideCard(); return vscode.postMessage({ type: 'timeOffDrop', id: b.dataset.request }); }
      if (b.classList.contains('page-off')) { hideCard(); return off.open(); }
      if (b.classList.contains('bell')) return vscode.postMessage({ type: 'bell', id });   // the card stays; the redraw brings the new bell
      hideCard();
      return vscode.postMessage({ type: b.classList.contains('join') ? 'joinMeeting' : 'openMeeting', id });
    }
    const hit = t.closest('[data-meeting]');
    if (hit) return vscode.postMessage({ type: 'openMeeting', id: hit.dataset.meeting });
    const mine = t.closest('[data-off]');
    if (mine) return showCard(mine);
    const strip = t.closest('.allday-cell');
    if (strip) { if (off.here()) { front = 'off'; off.open(strip.dataset.day); } return; }
    const day = t.closest('.mday');
    if (day) return go('week', day.dataset.day);
    // an empty slot of the week: a new meeting there, or the one being made moves there
    if (t.classList.contains('col') && state.create === 'here') {
      const s = dayOf(t.dataset.day), half = Math.max(0, Math.min(47, Math.floor((e.clientY - t.getBoundingClientRect().top) / (HOUR / 2))));
      const at = new Date(s.getFullYear(), s.getMonth(), s.getDate(), Math.floor(half / 2), (half % 2) * 30).getTime();
      front = 'meeting';
      return form.isOpen() ? form.moveTo(at) : form.open(at);
    }
  });
  d.addEventListener('mouseover', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const hit = t.closest(ITEM), onCard = !!t.closest('.card');
    clearTimeout(rest);
    if (onCard || hit === off.place) picked = null;
    if (picked) {
      const at = `${e.screenX} ${e.screenY}`, on = hit ? idOf(hit) : '';
      if (!picked.at || at === picked.at) picked = { at, on };
      else if (on !== picked.on) { picked.on = ''; if (hit) rest = setTimeout(() => { if (hit.isConnected) showCard(hit); }, REST_MS); }
      return;
    }
    if (onCard) { clearTimeout(hideTimer); hideTimer = 0; return; }
    if (hit && (idOf(hit) !== cardId || card.previousElementSibling !== hit)) return showCard(hit);
    if (hit) { clearTimeout(hideTimer); hideTimer = 0; return; }
    if (!card.contains(d.activeElement)) hideSoon();
  });
  // gone from the page straight from an item, to the tabs above for one: no mouseover says so
  d.documentElement.addEventListener('mouseleave', () => { clearTimeout(rest); if (!picked && !card.contains(d.activeElement)) hideSoon(); });
  // a location picked: what its holidays are, at once
  d.addEventListener('change', (e) => { if (e.target === off.place) { showCard(off.place); picked = cardId && {}; } });
  d.addEventListener('focusin', (e) => {
    const hit = e.target && e.target.closest && !e.target.closest('.card') && e.target.closest(ITEM);
    if (hit && idOf(hit) !== cardId) showCard(hit);
  });
  d.addEventListener('focusout', (e) => {
    const to = e.relatedTarget;
    // to nothing with the mouse on the card: a click on its words, which must not close it
    if (to ? !to.closest || !(to.closest('.card') || to.closest(ITEM)) : !card.matches(':hover')) hideSoon();
  });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cardId) {
      const back = card.contains(d.activeElement) && card.previousElementSibling;
      if (back) back.focus();   // first: the meeting's focusin finds its card still open, and leaves it to close
      hideCard();
      return;
    }
    const t = e.target;
    if (e.key === 'Enter' && t && t.dataset && t.dataset.meeting) vscode.postMessage({ type: 'openMeeting', id: t.dataset.meeting });
  });

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'goTo') return /^\d{4}-\d{2}-\d{2}$/.test(String(m.day)) ? go(saved.view, m.day) : undefined;   // a line of Today's was clicked
    if (m.type !== 'meetings') return off.receive(m) || form.receive(m);
    state = { meetings: Array.isArray(m.meetings) ? m.meetings : [], error: m.error || null, signedIn: m.signedIn !== false, create: m.create === 'here' || m.create === 'outlook' ? m.create : null };
    render();
    if (state.create === 'here') form.ready();
  });
  // the minute: the now line, and at midnight today's mark, move without asking the host
  setInterval(render, 60000);

  main.append(views, form.root, off.root);
  render();
  vscode.postMessage({ type: 'ready' });
  vscode.postMessage({ type: 'show', view: saved.view, start: saved.start });
}());
