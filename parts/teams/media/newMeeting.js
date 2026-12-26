// The Calendar tab's form for a new meeting (note 313, "A new meeting"), beside the week: a title, a day and times, people,
// a room and a Teams link. Loaded before calendar.js, which shows it, draws its time in the week and gives it the slots he
// clicks. Built with textContent only. What the host answers comes in through receive().
(function () {
  'use strict';
  const MAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
  const HALF = 30 * 60000;
  const ASK_MS = 400;       // the time and people settle this long before the host is asked who is free
  const TYPE_MS = 250;
  const FIRST_ROOMS = 20;   // the rooms asked about before he looks at the list: those he uses most
  const TAKEN = { busy: 'busy', out: 'out of office', tentative: 'maybe busy' };
  const pad2 = (n) => String(n).padStart(2, '0');

  /**
   * @param o.d, o.el      the page's document and its element maker
   * @param o.post(m)      to the host
   * @param o.changed()    what the form holds, or its time, changed
   * @param o.kept         what a reload kept of it (held()), or null
   */
  window.newMeetingForm = function ({ d, el, post, changed, kept }) {
    let f = null;           // { title, date, from, to, people, room, online, key }, null: closed
    let rooms = null;       // null: none to choose from, once they came
    let roomsAsked = false, roomsCame = false, roomsError = '', prefix = '', allRooms = false;
    let states = {}, statesFor = '', asked = 0, askTimer = 0, typeTimer = 0;
    let sending = false;

    const input = (cls, type, label) => { const i = el('input', cls); i.type = type; i.setAttribute('aria-label', label); return i; };
    const field = (label, ...of) => { const r = el('div', 'field'); r.append(el('span', 'label', label), ...of); return r; };
    const root = el('fieldset', 'new-meeting');   // a fieldset: all of it is off while it is sent
    root.hidden = true; root.setAttribute('aria-label', 'New meeting');
    const close = el('button', 'close', '×'); close.title = 'Close without sending'; close.setAttribute('aria-label', close.title);
    const head = el('div', 'form-head'); head.append(el('span', '', 'New meeting'), close);
    const title = input('title-in', 'text', 'Title'); title.placeholder = 'Title';
    const date = input('date', 'date', 'Day'), from = input('from', 'time', 'Starts'), to = input('to', 'time', 'Ends');
    const times = el('div', 'times'); times.append(date, from, el('span', '', '–'), to);
    const chips = el('div', 'chips'), who = input('who', 'text', 'Add people'); who.placeholder = 'Name or email address';
    const where = input('where', 'text', 'Room'); where.placeholder = 'Find a room';
    const roomChip = el('div', 'chips'), roomNote = el('div', 'hint');
    const online = input('online', 'checkbox', 'Teams link'), link = el('label', 'check'); link.append(online, d.createTextNode(' Teams link'));
    const send = el('button', 'send', 'Save'), error = el('div', 'form-error'); error.setAttribute('role', 'alert');

    /** A box with a list under it: items() gives { text, note, off, pick }; the arrows, Enter, Escape and a click choose. */
    function picker(box, items) {
      const list = el('div', 'list'), wrap = el('div', 'picker'); let at = -1, shown = [], over = false;
      list.hidden = true; list.setAttribute('role', 'listbox'); list.id = 'list-' + box.className;
      box.setAttribute('role', 'combobox'); box.setAttribute('aria-expanded', 'false'); box.setAttribute('aria-controls', list.id); box.autocomplete = 'off';
      wrap.append(box, list);
      const usable = () => shown.map((x, i) => (x.off ? -1 : i)).filter((i) => i >= 0);
      function hide() { list.hidden = true; over = false; at = -1; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); }
      function show() {
        const was = at >= 0 && shown[at] ? shown[at].text : null;
        shown = items(); at = was === null ? -1 : shown.findIndex((x) => x.text === was && !x.off);
        if (!shown.length) return hide();
        const top = list.scrollTop;
        list.replaceChildren(...shown.map((x, i) => {
          const row = el('div', 'row' + (x.off ? ' off' : '') + (i === at ? ' at' : '')); row.id = `${list.id}-${i}`;
          row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(i === at)); if (x.off) row.setAttribute('aria-disabled', 'true');
          row.append(el('span', 'text', x.text)); if (x.note) row.append(el('span', 'note', x.note));
          return row;
        }));
        list.hidden = false; list.scrollTop = top; box.setAttribute('aria-expanded', 'true');
        if (at >= 0) box.setAttribute('aria-activedescendant', `${list.id}-${at}`); else box.removeAttribute('aria-activedescendant');
      }
      /** An answer came in: the list again, but not under the mouse, where another row could move in as he clicks. */
      function update() { if (list.hidden || !over) show(); }
      function pick(i) { const x = shown[i]; if (!x || x.off) return; hide(); x.pick(); }
      list.addEventListener('mousedown', (e) => e.preventDefault());   // the box keeps the focus
      list.addEventListener('click', (e) => { const row = e.target.closest('.row'); if (row) pick([...list.children].indexOf(row)); });
      list.addEventListener('mouseenter', () => { over = true; });
      list.addEventListener('mouseleave', () => { over = false; if (!list.hidden) show(); });
      box.addEventListener('blur', hide);
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); return hide(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); if (list.hidden) return show();
          const u = usable(); if (!u.length) return;
          const k = u.indexOf(at); at = e.key === 'ArrowDown' ? u[(k + 1) % u.length] : u[(k <= 0 ? u.length : k) - 1];
          show(); const row = list.children[at]; if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
        }
        if (e.key === 'Enter' && !list.hidden && at >= 0) { e.preventDefault(); pick(at); }
      });
      return { wrap, show, update, hide };
    }

    let found = [];   // the people the host found for what is typed
    const addPerson = (p) => { if (!f.people.some((x) => x.mail.toLowerCase() === p.mail.toLowerCase())) f.people.push({ name: p.name, mail: p.mail }); who.value = ''; found = []; edited(); };
    const people = picker(who, () => found.filter((p) => !f.people.some((x) => x.mail.toLowerCase() === p.mail.toLowerCase())).map((p) => ({ text: p.name, note: p.mail, pick: () => addPerson(p) })));
    const shortName = (r) => (prefix && r.name.startsWith(prefix) && r.name.length > prefix.length ? r.name.slice(prefix.length) : r.name);
    const taken = (mail) => TAKEN[states[mail]] || '';
    /** The rooms he can have first, then those not known yet, then those taken; the ones he uses most first in each. */
    const roomRows = () => {
      const q = where.value.trim().toLowerCase(), rank = (r) => (states[r.mail] === 'free' ? 0 : taken(r.mail) ? 2 : 1);
      return (rooms || []).filter((r) => r.name.toLowerCase().includes(q)).map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
        .map(({ r }) => ({ text: shortName(r), note: taken(r.mail) || (states[r.mail] === 'free' ? 'free' : states[r.mail] === 'unknown' ? "can't tell" : length() < 5 * 60000 ? '' : 'checking…'), off: !!taken(r.mail), pick: () => { f.room = { name: r.name, mail: r.mail }; where.value = ''; edited(); } }));
    };
    const roomPicker = picker(where, roomRows);
    const roomField = field('Room', roomChip, roomPicker.wrap, roomNote);
    root.append(head, field('Title', title), field('When', times), field('People', chips, people.wrap), roomField, link, error, send);

    // ---- its time, on this computer's clocks
    const ms = (time) => { const [y, m, dd] = f.date.split('-').map(Number), [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
    const start = () => ms(f.from), end = () => ms(f.to);
    const whole = () => /^\d{4}-\d{2}-\d{2}$/.test(f.date) && /^\d{2}:\d{2}/.test(f.from) && /^\d{2}:\d{2}/.test(f.to);
    const length = () => (whole() ? end() - start() : 0);
    const hm = (t) => `${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
    /** The meeting at `at`, `long` ms of it, but no further than its day. */
    function setTime(at, long) {
      const s = new Date(at), last = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 23, 59).getTime();
      Object.assign(f, { date: `${s.getFullYear()}-${pad2(s.getMonth() + 1)}-${pad2(s.getDate())}`, from: hm(s), to: hm(new Date(Math.min(at + long, last))) });
    }

    // ---- who is free, asked once what he changes has settled: all of them for a new time, else those not known yet
    function ask() {
      clearTimeout(askTimer); askTimer = 0; asked++;
      const time = f ? `${f.date} ${f.from} ${f.to}` : '';
      if (time !== statesFor) { states = {}; statesFor = time; }
      if (!f || length() < 5 * 60000) return;
      const n = asked;
      askTimer = setTimeout(() => {
        askTimer = 0;
        const list = rooms || [], mails = [...f.people.map((p) => p.mail), ...(f.room ? [f.room.mail] : []), ...(allRooms ? list : list.slice(0, FIRST_ROOMS)).map((r) => r.mail)];
        const missing = [...new Set(mails)].filter((m) => !(m in states));
        if (missing.length) post({ type: 'busy', n, start: start(), end: end(), mails: missing });
      }, ASK_MS);
    }
    /** The rest of the rooms, the first time he looks at the list. */
    function wantAll() { if (!allRooms && rooms && rooms.length > FIRST_ROOMS) { allRooms = true; ask(); } roomPicker.show(); }

    function chip(text, note, off, remove) {
      const c = el('span', 'chip' + (off ? ' taken' : '')); c.append(el('span', '', text)); if (note) c.append(el('span', 'note', note));
      const x = el('button', 'remove', '×'); x.title = `Remove ${text}`; x.setAttribute('aria-label', x.title); x.addEventListener('click', remove); c.append(x);
      return c;
    }
    function draw() {
      root.hidden = !f;
      if (!f) return;
      for (const [box, v] of [[title, f.title], [date, f.date], [from, f.from], [to, f.to]]) if (box.value !== v) box.value = v;
      online.checked = f.online;
      chips.replaceChildren(...f.people.map((p) => { const c = chip(p.name, taken(p.mail), !!taken(p.mail), () => { f.people = f.people.filter((x) => x !== p); edited(); who.focus(); }); c.title = p.mail; return c; }));
      roomChip.replaceChildren(...(f.room ? [chip(shortName(f.room), taken(f.room.mail), !!taken(f.room.mail), () => { f.room = null; edited(); where.focus(); })] : []));
      roomPicker.wrap.hidden = !!f.room; roomField.hidden = roomsCame && rooms === null;
      roomNote.textContent = roomsError || (!roomsCame ? 'Reading the rooms…' : rooms && !rooms.length ? `No room's name starts with “${prefix}”.` : ''); roomNote.hidden = !roomNote.textContent;
      send.textContent = sending ? 'Sending…' : f.people.length || f.room ? 'Send' : 'Save';
      root.disabled = sending;
    }
    /** He changed it: a new key, since Graph would take the same one for the meeting as it was. */
    function edited(again = true) {
      f.key = key(); error.textContent = '';
      if (again) ask();
      draw(); changed();
    }
    const key = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

    function askRooms() { if (!roomsAsked) { roomsAsked = true; roomsError = ''; post({ type: 'rooms' }); } }
    function open(at) {
      if (!f) {
        f = { title: '', date: '', from: '', to: '', people: [], room: null, online: true, key: key() };
        sending = allRooms = roomsAsked = false; who.value = where.value = ''; found = [];
        setTime(at, HALF); error.textContent = ''; askRooms(); ask(); draw(); changed();
      }
      title.focus();
    }
    function shut() { f = null; statesFor = ''; sending = false; clearTimeout(askTimer); clearTimeout(typeTimer); people.hide(); roomPicker.hide(); draw(); changed(); }

    /** Why it can't be sent, with the box it is about; null when it can. */
    function wrong() {
      if (!f.title.trim()) return ['It needs a title.', title];
      if (!whole()) return ['It needs a day, a start and an end.', from];
      if (end() <= start()) return ['It ends before it starts.', to];
      if (end() <= Date.now()) return ['That time has passed.', from];
      if (who.value.trim()) return [`“${who.value.trim()}” isn't added: pick a person from the list, or type a whole email address.`, who];
      if (rooms && where.value.trim() && !f.room) return [`“${where.value.trim()}” isn't a room picked from the list.`, where];
      if (f.room && taken(f.room.mail)) return [`${shortName(f.room)} is taken at that time: pick another room or time.`, from];
      return null;
    }
    function submit() {
      if (MAIL.test(who.value.trim())) addPerson({ name: who.value.trim(), mail: who.value.trim() });
      const no = wrong();
      if (no) { error.textContent = no[0]; no[1].focus(); return; }
      sending = true; error.textContent = ''; draw();
      post({ type: 'send', meeting: { title: f.title, start: start(), end: end(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, people: f.people, room: f.room, online: f.online, key: f.key } });
    }

    title.addEventListener('input', () => { f.title = title.value; edited(false); });
    date.addEventListener('change', () => { f.date = date.value; edited(); });
    // the end moves with the start, as long as before
    from.addEventListener('change', () => { const long = length(); f.from = from.value; if (long > 0 && whole()) setTime(start(), long); edited(); });
    to.addEventListener('change', () => { f.to = to.value; edited(); });
    online.addEventListener('change', () => { f.online = online.checked; edited(false); });
    who.addEventListener('input', () => {
      error.textContent = ''; clearTimeout(typeTimer); const q = who.value.trim();
      if (q.length < 2) { found = []; return people.hide(); }
      typeTimer = setTimeout(() => post({ type: 'findPeople', query: q }), TYPE_MS);
    });
    who.addEventListener('keydown', (e) => {
      const v = who.value.trim();
      if (['Enter', ',', ';'].includes(e.key) && MAIL.test(v)) { e.preventDefault(); people.hide(); addPerson({ name: v, mail: v }); }
      if (e.key === 'Backspace' && !who.value && f.people.length) { f.people.pop(); edited(); }
    });
    where.addEventListener('focus', wantAll); where.addEventListener('click', wantAll);
    where.addEventListener('input', () => { error.textContent = ''; wantAll(); });
    close.addEventListener('click', shut); send.addEventListener('click', submit);

    function receive(m) {
      if (m.type === 'rooms') {
        roomsCame = true; rooms = Array.isArray(m.rooms) ? m.rooms : null; prefix = m.prefix || ''; roomsError = m.error || '';
        if (f) { if (rooms) ask(); draw(); if (d.activeElement === where) wantAll(); }
      } else if (m.type === 'busy') {
        if (m.n !== asked || !f) return;
        Object.assign(states, m.states); draw(); if (d.activeElement === where && !f.room) roomPicker.update();
      } else if (m.type === 'people') {
        if (!f || m.query !== who.value.trim()) return;
        found = m.people || []; if (d.activeElement === who) people.show();
      } else if (m.type === 'sent') {
        if (!f || !sending || m.key !== f.key) return;
        sending = false;
        if (m.error) { error.textContent = m.error; draw(); } else shut();
      }
    }

    // what a reload kept: his words back in the form
    const str = (x) => typeof x === 'string', person = (p) => !!p && str(p.name) && str(p.mail);
    if (kept && str(kept.title) && str(kept.date) && str(kept.from) && str(kept.to) && Array.isArray(kept.people) && kept.people.every(person) && (kept.room === null || person(kept.room)) && str(kept.key)) {
      f = { title: kept.title, date: kept.date, from: kept.from, to: kept.to, people: kept.people, room: kept.room, online: kept.online !== false, key: kept.key };
      draw();
    }
    return {
      root, open, receive,
      /** The host can be asked now: what a form brought back by a reload needs. */
      ready() { if (f && !roomsAsked) { askRooms(); ask(); } },
      /** A slot clicked in the week: the meeting moves there, as long as it was. */
      moveTo(at) { if (sending) return; const long = length(); setTime(at, long > 0 ? long : HALF); edited(); },
      isOpen: () => !!f,
      /** What to keep of it over a reload; null: closed. */
      held: () => f,
      /** Its time and title, for the week to draw; null: none. */
      slot: () => (f && length() > 0 ? { start: start(), end: end(), title: f.title.trim() || 'New meeting' } : null),
    };
  };
}());
