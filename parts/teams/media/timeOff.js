// The Calendar tab's days off and holidays (note 314): what each day shows of them, the location whose holidays they are,
// and the form that asks for days off, beside the week as a new meeting's is. Loaded before calendar.js, which draws the
// days and gives it the clicks. Built with textContent only. All it knows comes from the host, through receive().
(function () {
  'use strict';
  const DAY = /^\d{4}-\d{2}-\d{2}$/, MOST_HOURS = 8;
  const pad2 = (n) => String(n).padStart(2, '0');
  const iso = (x) => `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
  const dayOf = (s) => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const short = (s) => { const x = dayOf(s); return `${MONTHS[x.getMonth()]} ${x.getDate()}`; };
  const span = (a, b) => (a === b ? short(a) : `${short(a)} – ${a.slice(0, 7) === b.slice(0, 7) ? dayOf(b).getDate() : short(b)}`);
  const weekend = (s) => [0, 6].includes(dayOf(s).getDay());
  const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
  const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
  /** Every day from a to b. */
  function daysIn(a, b) { const out = []; for (const x = dayOf(a), to = dayOf(b); x <= to && out.length < 400; x.setDate(x.getDate() + 1)) out.push(iso(x)); return out; }
  /** What is left of a type, as its list says it: days to a tenth, rounded down. */
  const left = (t) => { const m = /^([\d.]+) days? available$/i.exec(t); return m ? `${some(Math.floor(Number(m[1]) * 10 + 1e-6) / 10, 'day')} left` : t; };
  const hasSome = (t) => { const m = /^([\d.]+) /.exec(t.left); return !!m && Number(m[1]) > 0; };

  /**
   * @param o.d, o.el     the page's document and its element maker
   * @param o.post(m)     to the host
   * @param o.changed()   what is shown of a day, or what the form holds, changed
   * @param o.kept        what a reload kept of the form (held()), or null
   * @param o.years()     the years the week or month shown touches
   */
  window.timeOffForm = function ({ d, el, post, changed, kept, years }) {
    // what the host last said. page: time off is asked for on the company's own page, in his browser; no form here (note 314)
    let s = { name: null, place: '', holidays: [], requests: [], cancelling: [], connect: false, note: '', busy: '', canBlock: false, lastType: '' };
    let f = null;            // { from, to, part, hours, at, type, message, block }, null: closed
    let types = null, typesError = '', typesAsked = false, typesMore = false;
    // of the form: stage is 'edit', 'asking' (the review is on its way), 'line' (to say yes to) or 'filing'; n: the newest question
    let stage = 'edit', line = '', already = [], error = '', n = Date.now();   // past any number an answer to the page before a reload can carry
    const today = () => iso(new Date(Date.now()));

    // ---- the holidays of the location picked, and what a day shows
    const holidays = () => (s.place ? s.holidays.flatMap((y) => y.locations.filter((l) => l.name === s.place).flatMap((l) => l.days)) : []);
    const holidaysOn = (day) => holidays().filter((h) => h.day === day);
    /** A holiday with a note ("Rome only") may not be his, so it isn't counted as a day he has off anyway. */
    const free = (day) => weekend(day) || holidaysOn(day).some((h) => !h.note);
    const placeNote = () => { const l = s.holidays.flatMap((y) => y.locations).find((x) => x.name === s.place && x.note); return l ? `${s.place} (${l.note})` : s.place; };
    const named = (h) => (h.note ? `${h.name} (${h.note})` : h.name);
    /** Those still to come, today's too, in the order of their days. */
    const coming = () => holidays().filter((h) => h.day >= today()).sort((a, b) => (a.day < b.day ? -1 : 1));
    /** The location's card (calendar.js): { title, days }, `days` every holiday of its still to come, under its year. Null
     *  with no location picked. */
    function list() {
      if (!s.place || !s.holidays.length) return null;
      const days = el('div', 'days'), all = coming(), unread = s.holidays.filter((y) => y.problem).map((y) => String(y.year)).filter((y) => y >= today().slice(0, 4));
      for (const year of [...new Set([...all.map((h) => h.day.slice(0, 4)), ...unread])].sort()) {
        days.append(el('div', 'year', year));
        for (const h of all) if (h.day.startsWith(year)) days.append(el('span', 'when', `${DAYS[dayOf(h.day).getDay()]}, ${short(h.day)}`), el('span', '', named(h)));
        if (unread.includes(year)) days.append(el('div', '', "Couldn't be read."));
      }
      if (!days.childNodes.length) days.append(el('div', '', 'No more are published yet.'));
      return { title: `Holidays, ${placeNote()}`, days };
    }
    /** What a day shows: [{ key, kind, title, lines, cancel, page, drop }], `page` the program's name where a request is
     *  cancelled on its page. A run of days off isn't drawn on the days in it he has off anyway. */
    function on(day) {
      if (!s.name) return [];
      const out = holidaysOn(day).map((h, i) => ({ key: `h${i}@${day}`, kind: 'holiday', title: named(h), lines: [h.name, short(day), ...(h.note ? [h.note] : []), `Holiday, ${placeNote()}`] }));
      for (const r of s.requests) {
        if (day < r.from || day > r.to || (r.from !== r.to && free(day))) continue;
        const gone = s.cancelling.includes(r.id), no = r.status === 'refused', state = no ? `Not approved: rejected, or cancelled in ${s.name}` : gone ? 'Cancelling…' : r.status === 'pending' ? 'Waiting for approval' : r.status === 'approved' ? 'Approved' : r.said;
        const his = !gone && !no && r.to >= today();   // to cancel
        out.push({ key: `r${r.id}@${day}`, id: r.id, kind: no ? 'off refused' : r.status === 'approved' ? 'off' : 'off waiting', title: `Time off${r.hours ? `, ${some(r.hours, 'hour')}` : ''}${no ? ', not approved' : r.status === 'pending' ? ' (waiting)' : ''}`,
          lines: [r.type, `${span(r.from, r.to)}${r.hours ? `, ${some(r.hours, 'hour')}` : ''}`, ...(state ? [state] : [])], cancel: his && !s.page, page: his && s.page ? s.name : '', drop: no });
      }
      return out;
    }

    // ---- in the bar
    const bar = el('span', 'off-bar'), place = el('select', 'place'), connect = el('button', 'connect word'), noted = el('span', 'off-note'), ask = el('button', 'ask-off word', 'Time off');
    place.setAttribute('aria-label', 'Location for holidays');
    bar.append(noted, connect, place, ask); bar.hidden = true;
    /** What there is to say of the holidays in the years shown: { text, year } (year: its document can be opened). */
    function about() {
      if (s.busy) return { text: s.busy };
      if (s.place && s.holidays.length) for (const year of years()) {
        const y = s.holidays.find((x) => x.year === year);
        if (y && y.problem) return { text: `Couldn't read the ${year} holidays`, tip: y.problem, year: y.link ? year : 0 };
        if (!y || !y.locations.some((l) => l.name === s.place)) return { text: `No ${year} holidays for ${s.place} published yet` };
      }
      return { text: s.note, tip: s.note };
    }
    function drawBar() {
      bar.hidden = !s.name;
      if (!s.name) return;
      ask.title = s.page ? `Opens ${s.name} in your browser` : '';
      const names = [...new Set(s.holidays.flatMap((y) => y.locations.map((l) => l.name)))].sort();
      if (s.place && !names.includes(s.place)) names.push(s.place);
      const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
      if ([...place.options].map((o) => o.value).join('\n') !== ['', ...names].join('\n')) place.replaceChildren(option('', 'No holidays'), ...names.map((x) => option(x, x)));
      place.value = s.place; place.hidden = !s.holidays.length; place.title = s.place ? '' : 'Whose holidays the calendar shows';   // with one picked, its card says so
      connect.textContent = `Connect ${s.name}`; connect.hidden = !s.connect || !!s.busy; connect.title = `Sign in to ${s.name}, for your days off and the holidays`;
      const a = about();
      noted.replaceChildren(a.year ? el('button', 'document', `${a.text} ↗`) : a.text || ''); noted.title = a.tip || ''; noted.hidden = !a.text;
      if (a.year) noted.firstChild.dataset.year = String(a.year);
    }

    // ---- the form
    const input = (cls, type, label) => { const i = el('input', cls); i.type = type; i.setAttribute('aria-label', label); return i; };
    const field = (label, ...of) => { const r = el('div', 'field'); r.append(el('span', 'label', label), ...of); return r; };
    const check = (box, text) => { const l = el('label', 'check'); l.append(box, d.createTextNode(` ${text}`)); return l; };
    const root = el('div', 'new-meeting time-off'); root.hidden = true; root.setAttribute('role', 'form'); root.setAttribute('aria-label', 'Time off');
    const close = el('button', 'close', '×'); close.title = 'Close without asking'; close.setAttribute('aria-label', close.title);
    const head = el('div', 'form-head'); head.append(el('span', '', 'Time off'), close);
    const body = el('fieldset', 'off-fields');
    const first = input('first', 'date', 'First day'), last = input('last', 'date', 'Last day');
    const dates = el('div', 'times'); dates.append(first, el('span', '', '–'), last);
    const part = input('part', 'checkbox', 'Part of the day'), partOf = check(part, 'Part of the day');
    const hours = input('off-hours', 'number', 'Hours'); Object.assign(hours, { min: '0.25', max: String(MOST_HOURS), step: '0.25' });
    const some_ = el('div', 'times part-of'); some_.append(hours, el('span', '', 'hours'));
    const count = el('div', 'count'), ahead = el('div', 'hint ahead');
    const type = el('select', 'type'); type.setAttribute('aria-label', 'Type'); const typeNote = el('div', 'hint');
    const message = input('message', 'text', 'Message to the approver'); message.maxLength = 400; message.placeholder = 'Optional';
    const block = input('in-outlook', 'checkbox', 'Out of office in Outlook'), blockOf = check(block, 'Also show me as out of office in Outlook');
    // Outlook's alone, so under its box: what is asked for has hours, and no time they start at
    const at = input('at', 'time', 'Out of office from'), from = el('div', 'times from-time'); from.append(el('span', '', 'from'), at);
    const outlook = el('div', 'field'); outlook.append(blockOf, from);
    body.append(field('Days', dates, partOf, some_, count), field('Type', type, typeNote), field('Message to the approver', message), outlook, ahead);
    const said = el('div', 'said'), wrongNote = el('div', 'form-error'); wrongNote.setAttribute('role', 'alert'); said.setAttribute('aria-live', 'polite');
    const go = el('button', 'send'), change = el('button', 'change', 'Change');
    root.append(head, body, said, wrongNote, go, change);

    const whole = () => DAY.test(f.from) && DAY.test(f.to);
    const partly = () => f.part && f.from === f.to;
    /** Whether Outlook has to be told a time: for some hours of a day. */
    const timed = () => partly() && Number(f.hours) < MOST_HOURS && f.block && s.canBlock;
    /** The days asked for: from the first he works to the last. */
    const working = () => (whole() ? daysIn(f.from, f.to).filter((x) => !free(x)) : []);
    function counted() {
      if (!whole() || f.to < f.from) return '';
      const w = working(), hits = daysIn(f.from, f.to).filter((x) => !weekend(x)).flatMap(holidaysOn), firm = hits.filter((h) => !h.note), maybe = hits.filter((h) => h.note);
      const n_ = partly() ? some(Number(f.hours) || 0, 'hour') + ' off' : `${some(w.length, 'day')} off`;
      return `${w.length || firm.length ? n_ : 'Only a weekend'}${firm.length ? `: ${and(firm.map((h) => `${h.name} (${short(h.day)})`))} ${firm.length === 1 ? 'is a holiday' : 'are holidays'}` : ''}.`
        + maybe.map((h) => ` ${short(h.day)} is ${h.name} (${h.note}).`).join('');
    }
    function draw() {
      root.hidden = !f;
      if (!f) return;
      for (const [box, v] of [[first, f.from], [last, f.to], [hours, f.hours], [at, f.at], [message, f.message]]) if (box.value !== v) box.value = v;
      last.min = f.from; part.checked = f.part; partOf.hidden = f.from !== f.to; some_.hidden = !partly();
      block.checked = f.block; outlook.hidden = !s.canBlock; from.hidden = !timed();
      count.textContent = counted();
      const next = coming().slice(0, 3);
      ahead.replaceChildren(...(next.length ? [el('div', '', `Next holidays, ${placeNote()}:`), ...next.map((h) => el('div', '', `${short(h.day)}  ${named(h)}`))] : !s.place && s.holidays.length ? ['Pick your location above to see its holidays.'] : []));
      const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
      type.replaceChildren(...(f.type ? [] : [option('', types ? 'Pick one' : '')]), ...(types || (f.type ? [{ name: f.type, left: '' }] : [])).map((t) => option(t.name, t.left ? `${t.name}, ${left(t.left)}` : t.name)));
      type.value = f.type;
      typeNote.textContent = typesError || (types && !typesMore ? '' : `Asking ${s.name}…`); typeNote.hidden = !typeNote.textContent;
      body.disabled = stage !== 'edit';
      said.replaceChildren(...(stage === 'line' ? [el('div', 'line', line), ...already.map((x) => el('div', 'already', `You already asked for: ${x}`))] : []));
      wrongNote.textContent = error;
      go.textContent = stage === 'edit' ? 'Review' : stage === 'asking' ? `Asking ${s.name}…` : stage === 'line' ? 'Submit' : 'Submitting…';
      go.disabled = stage === 'asking' || stage === 'filing'; change.hidden = stage !== 'line'; close.disabled = stage === 'filing';
    }
    function edited() { error = ''; draw(); changed(); }
    function askTypes() { typesAsked = true; typesError = ''; typesMore = true; post({ type: 'timeOffTypes' }); }
    function open(day) {
      if (s.page) return post({ type: 'timeOffPage' });
      const at_ = day || today();
      if (!f) {
        f = { from: at_, to: at_, part: false, hours: '4', at: '13:00', type: '', message: '', block: true };
        stage = 'edit'; error = ''; askTypes(); pickType();
      } else if (day && stage === 'edit') { const long = whole() && f.to >= f.from ? daysIn(f.from, f.to).length : 1; const e = dayOf(day); e.setDate(e.getDate() + long - 1); f.from = day; f.to = iso(e); error = ''; }
      if (typesError && !typesMore) askTypes();
      draw(); changed(); if (stage === 'edit') first.focus();
    }
    function shut() { f = null; n++; stage = 'edit'; error = ''; draw(); changed(); }
    /** The type used last, else the first he has any of. */
    function pickType() {
      if (!f || !types || types.some((t) => t.name === f.type)) return;
      const t = types.find((x) => x.name === s.lastType) || types.find(hasSome);
      f.type = t ? t.name : '';
    }
    /** Why it can't be asked for, with the box it is about; null when it can. */
    function wrong() {
      if (!whole()) return ['It needs a first and a last day.', DAY.test(f.from) ? last : first];
      if (f.to < f.from) return ['It ends before it starts.', last];
      if (!working().length) return ['There is no working day in it.', first];
      if (partly() && !(Number(f.hours) > 0 && Number(f.hours) <= MOST_HOURS && Number(f.hours) % 0.25 === 0)) return [`Hours are from 0.25 to ${MOST_HOURS}, in quarters.`, hours];
      if (timed() && !blockTime()) return ['Those hours go past the end of the day.', at];
      if (!f.type) return ['It needs a type.', type];
      return null;
    }
    /** The hours to show as out of office: { start, end }, or null. */
    function blockTime() {
      if (!/^\d{2}:\d{2}/.test(f.at)) return null;
      const x = dayOf(f.from), [h, m] = f.at.split(':').map(Number), start = new Date(x.getFullYear(), x.getMonth(), x.getDate(), h, m).getTime(), end = start + Number(f.hours) * 3600000;
      return end <= new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1).getTime() ? { start, end } : null;
    }
    function request() { const w = working(); return { from: w[0], to: w.at(-1), kind: f.type, message: f.message, hours: partly() && Number(f.hours) < MOST_HOURS ? Number(f.hours) : null }; }
    function press() {
      if (stage === 'asking' || stage === 'filing') return undefined;   // one question at a time
      if (stage === 'line') {
        stage = 'filing'; draw();
        const q = request();
        return post({ type: 'timeOffSubmit', n: ++n, request: q, confirm: line, block: f.block && s.canBlock ? { zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(q.hours ? blockTime() : {}) } : null });
      }
      const no = wrong();
      if (no) { error = no[0]; draw(); no[1].focus(); return undefined; }
      error = ''; stage = 'asking'; go.blur(); draw();
      return post({ type: 'timeOffReview', n: ++n, request: request() });
    }

    first.addEventListener('change', () => { const long = whole() && f.to >= f.from ? daysIn(f.from, f.to).length : 1; f.from = first.value; if (DAY.test(f.from)) { const x = dayOf(f.from); x.setDate(x.getDate() + long - 1); f.to = iso(x); } edited(); });
    last.addEventListener('change', () => { f.to = last.value; edited(); });
    part.addEventListener('change', () => { f.part = part.checked; edited(); });
    hours.addEventListener('input', () => { f.hours = hours.value; error = ''; count.textContent = counted(); from.hidden = !timed(); wrongNote.textContent = ''; changed(); });
    at.addEventListener('change', () => { f.at = at.value; edited(); });
    type.addEventListener('change', () => { f.type = type.value; edited(); });
    message.addEventListener('input', () => { f.message = message.value; error = ''; wrongNote.textContent = ''; changed(); });
    block.addEventListener('change', () => { f.block = block.checked; edited(); });
    close.addEventListener('click', shut); go.addEventListener('click', press);
    change.addEventListener('click', () => { stage = 'edit'; draw(); first.focus(); });
    place.addEventListener('change', () => { s.place = place.value; post({ type: 'timeOffPlace', place: place.value }); drawBar(); if (stage === 'edit') draw(); changed(); });
    connect.addEventListener('click', () => post({ type: 'timeOffConnect' }));
    noted.addEventListener('click', (e) => { const b = e.target.closest('.document'); if (b) post({ type: 'holidayDocument', year: Number(b.dataset.year) }); });

    /** A message of the host's; false: not one of these. */
    function receive(m) {
      if (m.type === 'timeOff') {
        const was = s;
        s = { ...s, ...m, holidays: m.holidays || [], requests: m.requests || [], cancelling: m.cancelling || [] };
        if (!s.name || s.page) f = null;
        if (f && (!typesAsked || (typesError && was.connect && !s.connect))) askTypes();   // a form a reload brought back, or he has signed in
        // what was reviewed stays as it was put to him; the days drawn change
        drawBar(); draw(); changed();
      } else if (m.type === 'timeOffTypes') {
        types = m.types && (m.types.length || !m.error) ? m.types : types; typesError = m.error || ''; typesMore = !!m.more;
        if (stage === 'edit') pickType();
        draw();
      } else if (m.type === 'timeOffLine') {
        if (m.n !== n || stage !== 'asking') return true;
        stage = m.error ? 'edit' : 'line'; error = m.error || ''; line = m.line || ''; already = m.already || []; draw();   // the focus stays where it is: a key meant for elsewhere must not press Submit
      } else if (m.type === 'timeOffFiled') {
        if (m.n !== n || stage !== 'filing') return true;
        if (!m.error) { shut(); return true; }
        stage = 'edit'; error = m.error; draw();   // back to Review, which says what is asked for already
      } else return false;
      return true;
    }

    // what a reload kept: his words back in the form, to review again
    if (kept && ['from', 'to', 'hours', 'at', 'type', 'message'].every((k) => typeof kept[k] === 'string')) { f = { from: kept.from, to: kept.to, part: kept.part === true, hours: kept.hours, at: kept.at, type: kept.type, message: kept.message, block: kept.block !== false }; }
    return { root, bar, place, ask, on, free, list, open, receive, drawBar, isOpen: () => !!f, here: () => !!s.name && !s.page, held: () => f };
  };
}());
