// The PRs panel page (design 530, "A row"): notes, then one line per PR. Everything is built with textContent.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const SEEN_MS = 4000;
  let state = { visible: true, notes: [], connections: false, multiAccount: false, rows: [] };
  let selectedUrl = null;
  let showHidden = false; // page-local: draw hidden rows, dimmed
  const timers = new Map(); // url -> pending "seen" timer

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const post = (type, url) => vscode.postMessage({ type, url });
  const link = (cls, text, onClick) => {
    const b = el('button', 'link ' + cls, text); b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  };
  const named = (e, label) => { e.setAttribute('title', label); e.setAttribute('aria-label', label); return e; };
  // The icons: inline SVG in the theme's text colour; the page loads no icon font.
  const SVG = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const e = d.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  function icon(cls, label, shapes, onClick) {
    const b = named(link(cls, undefined, onClick), label);
    const svg = svgEl('svg', { viewBox: '0 0 16 16', width: '14', height: '14', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', 'aria-hidden': 'true', focusable: 'false' });
    svg.append(...shapes.map(([tag, attrs]) => svgEl(tag, attrs)));
    b.append(svg);
    return b;
  }
  // The hide control: an eye (hide this PR), or on a hidden row an eye with a slash (show it again).
  const EYE = [['path', { d: 'M1.5 8C 3 5 5.3 3.5 8 3.5S13 5 14.5 8C13 11 10.7 12.5 8 12.5S3 11 1.5 8Z' }], ['circle', { cx: '8', cy: '8', r: '2.2' }]];
  const SLASH = ['line', { x1: '2.5', y1: '13.5', x2: '13.5', y2: '2.5' }];
  const eye = (hidden, onClick) => (hidden ? icon('eye unhide', 'Show this PR again', [...EYE, SLASH], onClick) : icon('eye hide', 'Hide this PR', EYE, onClick));
  // A person and a plus: ask for a review.
  const PERSON = [['circle', { cx: '6', cy: '5', r: '2.6' }], ['path', { d: 'M1.4 13.5C1.4 11 3.4 9.6 6 9.6S10.6 11 10.6 13.5M12.6 4.4V8.8M10.4 6.6H14.8' }]];

  const root = el('div', 'root'); root.setAttribute('role', 'listbox');
  d.body.append(root);

  // The button on a row that opens its PR's Claude chat (rowChat.js, note 224): the PR's page in its repo's tab stays shut,
  // and the row isn't selected.
  const rowChat = window.rowChat({ d, post: (m) => vscode.postMessage(m), change: steady });

  // Asking for a review (design 530, "Asking for a review"): one line, under the row it was opened on. It is one element for
  // the page's life, and a render leaves it where it is, so its box keeps the words, the caret and the focus.
  const OFFERED = 5, ON_ROW = 2, SEARCH_MS = 250;
  const CALM_MS = 400;          // for so long, a click or an Enter may still be meant for what was there before
  let askUrl = null;            // the PR whose line is open
  let closedAt = -Infinity;     // when it last closed
  const since = new Map();      // what can be clicked -> when a draw put it where it is
  const offers = new Map();     // url -> whom he asked before in its repo
  const search = { n: 0, timer: null, running: false, found: null };   // `n` tells the answer to what is typed now
  const box = el('input'); box.setAttribute('aria-label', 'Search a name or team');
  box.type = 'text'; box.placeholder = 'search a name or team…'; box.maxLength = 100; box.spellcheck = false; box.autocomplete = 'off';
  const offered = el('span', 'names'), results = el('span', 'names'), drawn = new Map();   // part -> what it shows
  results.setAttribute('aria-live', 'polite');
  const askLine = el('div', 'ask'); askLine.setAttribute('role', 'group'); askLine.setAttribute('aria-label', 'Ask for a review');
  askLine.append(el('span', 'ask-label', 'Ask for a review:'), offered, box, results);

  const now = () => performance.now();   // the computer's clock may be set back
  const rowOf = (url) => state.rows.find((r) => r.url === url);
  const touch = () => window.matchMedia('(hover: none)').matches;
  const inSight = () => askLine.scrollIntoView({ block: 'nearest' });

  /** The PR a part of the list is about: its row's, or the open line's. */
  const urlOf = (n) => { const r = n.closest('.row'); return r ? r.dataset.url : askLine.contains(n) ? askUrl : ''; };
  /** What a click on it does, in words that are the same in the next draw. */
  const idOf = (n) => (n.matches('.row') ? n.dataset.url : `${urlOf(n)} ${n.className} ${n.dataset.key || n.textContent}`);
  /** Where in the window each thing stands that can be clicked. */
  const places = () => new Map([...root.querySelectorAll('.row, button')].map((n) => {
    const { left, top } = n.getBoundingClientRect();
    return [idOf(n), `${Math.round(left)} ${Math.round(top)}`];
  }));
  const settled = (n) => !(now() - since.get(idOf(n)) < CALM_MS);
  // One click asks a person, or updates a branch. So it counts only on what has been where it is for a moment, and the second
  // of a double click never does. The eye takes each: what it hides can be shown again. One by the keyboard has the number 0.
  root.addEventListener('click', (e) => {
    const n = e.target.closest('.row, button');
    if (n && !e.target.closest('.eye') && (e.detail > 1 || (e.detail && !settled(n)))) e.stopPropagation();
  }, true);

  /**
   * Draws, or scrolls. What has come or moved by it takes no click for a moment, and the keyboard stays on what it was on.
   * It never falls to the list, whose Enter would run the row's action: with a name or a ✕ gone, it is on the row's icon.
   */
  function steady(change) {
    const before = places(), on = d.hasFocus() && root.contains(d.activeElement) ? d.activeElement : null;
    const id = on && idOf(on), url = on && urlOf(on), asking = on && on.closest('.ask, .asked');
    change();
    const after = places();
    for (const k of [...since.keys()]) if (!after.has(k)) since.delete(k);
    if (before.size) for (const [k, place] of after) if (before.get(k) !== place) since.set(k, now());
    if (!on || root.contains(on)) return;
    const links = [...root.querySelectorAll('button')];
    const next = links.find((b) => idOf(b) === id) || (asking && links.find((b) => b.matches('.askfor') && urlOf(b) === url));
    if (next) next.focus({ preventScroll: true });
  }

  function endSearch() {
    clearTimeout(search.timer);
    search.n++; search.running = false; search.found = null;
  }
  function openAsk(url) {
    const r = rowOf(url);
    if (!r || !r.canAsk) return;
    steady(() => {
      if (r.hidden) showHidden = true;
      if (askUrl !== url) { endSearch(); box.value = ''; askUrl = url; }
      selectedUrl = url;
      post('askOffer', url);
      draw();
      inSight();
    });
    if (!touch()) box.focus();   // there the keyboard would come up, over the names
  }
  const closeAsk = () => steady(() => { endSearch(); askUrl = null; closedAt = now(); draw(); });
  const toggleAsk = (url) => (askUrl === url ? closeAsk() : openAsk(url));
  /** The pointer on what opens the line has whom to offer looked up, so the names are there as it opens. */
  const lookUp = (b, url) => { b.addEventListener('mouseenter', () => { if (!offers.has(url)) post('askOffer', url); }); return b; };
  const act = (r) => (r.actionKind === 'ask' ? toggleAsk(r.url) : post('action', r.url));

  /** Names in one part of the line, and a word after them. One who is asked already is words, not a link. */
  function drawNames(part, list, word, bad) {
    const asked = new Set(rowOf(askUrl).asked.map((a) => a.key));
    const names = JSON.stringify(list.map((r) => [r.key, r.label, asked.has(r.key)])), was = drawn.get(part) || {};
    if (was.names === names && was.word === word) return false;
    drawn.set(part, { names, word });
    part.replaceChildren(...list.map((r) => {
      if (asked.has(r.key)) return el('span', 'said', `${r.label}, asked`);
      const b = link('name', r.label, () => { const url = askUrl; closeAsk(); vscode.postMessage({ type: 'ask', url, key: r.key }); });
      b.setAttribute('title', r.title); b.dataset.key = r.key;
      return b;
    }), ...(word ? [el('span', bad ? 'said bad' : 'said', word)] : []));
    return true;
  }
  function drawAsk() {
    const asked = new Set(rowOf(askUrl).asked.map((a) => a.key));
    drawNames(offered, (offers.get(askUrl) || []).filter((r) => !asked.has(r.key)).slice(0, OFFERED));
    const { found, running } = search, list = found ? found.list : [];
    const answer = !found ? null : found.error || (!list.length ? 'nobody found' : found.more ? `+${found.more} more` : null);
    if (drawNames(results, list, running ? 'searching…' : answer, !running && !!found && !!found.error)) inSight();
  }

  box.addEventListener('input', () => {
    clearTimeout(search.timer);
    const text = box.value.trim().replace(/^@/, ''), url = askUrl, n = ++search.n;
    search.running = !!text;
    if (text) search.timer = setTimeout(() => vscode.postMessage({ type: 'askFind', url, text, n }), SEARCH_MS);
    else search.found = null;
    steady(drawAsk);
  });
  /** Enter in the box: asks the one found by what is typed now, once the name has been there for a moment. */
  function askTheOne() {
    const { found, running } = search, one = results.querySelector('button');
    if (one && !running && !found.more && found.list.length === 1 && settled(one)) one.click();
  }

  /** Who is asked, on the row, each with a ✕ where he may take the request back: two, and all with the line open. */
  function askedNames(r) {
    const some = r.url === askUrl ? r.asked : r.asked.slice(0, ON_ROW), rest = r.asked.slice(some.length);
    const nodes = some.map((a) => {
      const who = el('span', 'who'), name = el('span', 'name', a.label);
      name.setAttribute('title', a.title);
      who.append(name);
      if (r.canAsk && !r.askText) {
        const x = named(link('back', '✕', () => vscode.postMessage({ type: 'takeBack', url: r.url, key: a.key })), `Take back the request to ${a.label}`);
        x.dataset.key = a.key;
        who.append(x);
      }
      return who;
    });
    if (rest.length) {
      const more = r.canAsk ? link('more', `+${rest.length}`, () => openAsk(r.url)) : el('span', 'more', `+${rest.length}`);
      more.setAttribute('title', rest.map((a) => a.label).join(', '));
      nodes.push(more);
    }
    return nodes;
  }

  function syncSeen() {
    const want = new Set(state.visible ? state.rows.filter((r) => r.highlight).map((r) => r.url) : []);
    for (const [url, id] of [...timers]) if (!want.has(url)) { clearTimeout(id); timers.delete(url); }
    for (const url of want) {
      if (timers.has(url)) continue;
      timers.set(url, setTimeout(() => { timers.delete(url); post('seen', url); }, SEEN_MS));
    }
  }

  const hiddenCount = () => state.rows.filter((r) => r.hidden).length;
  const shown = () => state.rows.filter((r) => showHidden || !r.hidden);

  const render = () => steady(draw);
  function draw() {
    const nodes = [];
    const list = shown();
    for (const n of state.notes) nodes.push(el('div', 'note', n));
    if (state.connections && state.notes.length) nodes.push(link('conn-link', 'All connections…', () => post('connections')));
    if (!list.length) nodes.push(el('div', 'empty', 'No open pull requests.'));
    for (const r of list) {
      const line = el('div', 'row' + (r.ready ? ' ready' : '') + (r.highlight ? ' fresh' : '') + (r.hidden ? ' hidden' : '') + (r.url === selectedUrl ? ' selected' : ''));
      line.setAttribute('role', 'option'); line.dataset.url = r.url;
      line.setAttribute('title', [r.title, ...(r.origin || [])].join('\n'));   // the title in full, and where the PR was made
      const main = el('div', 'line');
      main.append(eye(r.hidden, () => post(r.hidden ? 'unhide' : 'hide', r.url)));
      main.append(el('span', 'dot ' + r.dot), el('span', 'ref', r.ref), el('span', 'title', r.title));
      main.append(rowChat.button("Open this PR's Claude chat", r.url, { url: r.url }));
      if (state.multiAccount) main.append(el('span', 'account', r.account));
      // its words say whom it waits for; where he may ask, the names stand after them, each with its ✕
      const told = r.waits && !r.busy, waitsFor = told && r.actionKind === 'ask';
      const label = r.busy ? r.busyText || 'merging…' : waitsFor ? 'waiting for' : r.text;
      const action = r.actionKind && !r.busy ? link('action', label, () => act(r)) : el('span', 'action', label);
      if (r.actionKind === 'ask') lookUp(action, r.url);
      const who = el('span', 'asked');   // one group: a narrow panel puts it under the rest
      if (waitsFor) who.append(action, ...askedNames(r));
      main.append(waitsFor ? who : action);
      if (r.extraText) main.append(link('extra', r.extraText, () => post('extra', r.url)));
      if (!told && r.asked.length) { who.append(el('span', 'asked-label', 'asked'), ...askedNames(r)); main.append(who); }
      if (r.askText) main.append(el('span', 'ask-text', r.askText));
      if (r.canAsk) {
        const b = lookUp(icon('askfor', 'Ask for a review', PERSON, () => toggleAsk(r.url)), r.url);
        b.setAttribute('aria-expanded', String(r.url === askUrl));
        main.append(b);
      }
      main.append(link('open', '↗', () => post('open', r.url)));
      line.append(main);
      if (r.error) line.append(el('div', 'error', r.error));
      line.addEventListener('mouseenter', () => { if (!state.visible && r.highlight) post('seen', r.url); });
      line.addEventListener('click', () => { selectedUrl = r.url; mark(); post('pull', r.url); });   // links stop their clicks; the rest of the line opens the PR's page in its repo's tab (↗ is GitHub)
      nodes.push(line);
      if (r.url === askUrl) nodes.push(askLine);
    }
    const n = hiddenCount();
    if (n > 0) nodes.push(link('toggle-hidden', `${showHidden ? 'Hide' : 'Show'} ${n} hidden`, () => {
      showHidden = !showHidden;
      if (!showHidden && state.rows.some((r) => r.url === selectedUrl && r.hidden)) selectedUrl = null;
      render();
    }));
    place(nodes);
    rowChat.place();   // the line under a row, before steady looks at what has moved
    syncSeen();
  }

  /** Puts these in the page in place of what was there. The open line isn't taken out: that would end the typing in it. */
  function place(nodes) {
    const at = nodes.indexOf(askLine);
    if (at < 0) { root.replaceChildren(...nodes); return; }
    for (const n of [...root.childNodes]) if (n !== askLine) n.remove();
    if (askLine.parentNode !== root) root.append(askLine);
    askLine.before(...nodes.slice(0, at));
    askLine.after(...nodes.slice(at + 1));
    drawAsk();
  }

  function mark() {
    for (const n of root.querySelectorAll('.row')) n.classList.toggle('selected', n.dataset.url === selectedUrl);
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || rowChat.heard(m)) return;
    if (m.type === 'askOffers') { offers.set(m.url, m.list); if (m.url === askUrl) steady(drawAsk); }
    if (m.type === 'askFound' && m.url === askUrl && m.n === search.n) { search.running = false; search.found = { list: m.list, more: m.more, error: m.error }; steady(drawAsk); }
    if (m.type === 'askOpen') openAsk(m.url);
    if (m.type !== 'render') return;
    state = { visible: !!m.visible, notes: m.notes || [], connections: !!m.connections, multiAccount: !!m.multiAccount, rows: (m.rows || []).map((r) => ({ asked: [], ...r })) };
    if (selectedUrl && !shown().some((r) => r.url === selectedUrl)) selectedUrl = null;
    if (askUrl && !shown().some((r) => r.url === askUrl && r.canAsk)) {
      selectedUrl = null;   // he may be typing in the line: the list's keys have no row to act on
      closeAsk();
    } else render();
  });

  d.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.keyCode === 229) return;   // 229: in Safari, the Enter that ends a composed word
    const enter = e.key === 'Enter', on = e.target.closest ? e.target.closest('button') : null;
    // one held down, or a second one just after the line has closed: the first did it all
    if (enter && (e.repeat || now() - closedAt < CALM_MS)) { e.preventDefault(); return; }
    if (askUrl && e.key === 'Escape') { closeAsk(); e.preventDefault(); return; }
    if (e.target === box) {
      if (enter) { askTheOne(); e.preventDefault(); }   // else the same press goes on to the icon, which has the keyboard by now
      return;
    }
    if (on && (enter || e.key === ' ')) return;   // a link handles its own, as a click
    // what is typed while the line is open is for its box, also with the keyboard elsewhere
    if (askUrl && askUrl === selectedUrl && (enter || e.key.length === 1)) {
      box.focus();
      if (enter) e.preventDefault();
      return;
    }
    if (askLine.contains(e.target)) return;
    const list = shown();
    const i = list.findIndex((r) => r.url === selectedUrl);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!list.length) return;
      if (on) on.blur();   // from now on Enter is for the row selected
      const next = e.key === 'ArrowDown' ? Math.min(i + 1, list.length - 1) : Math.max(i - 1, 0);
      selectedUrl = list[next].url; mark();
      const n = root.querySelector('.row.selected'); if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
      e.preventDefault();
    } else if (i >= 0 && enter) {
      const r = list[i];
      if (r.actionKind === 'ask' && !r.busy) openAsk(r.url);
      else if (r.actionKind && !r.busy) post('action', r.url);
      e.preventDefault();
    } else if (i >= 0 && e.key === 'r') {
      openAsk(list[i].url);
      e.preventDefault();   // else the letter lands in the box
    } else if (i >= 0 && e.key === 'o') {
      post('open', list[i].url);
    } else if (i >= 0 && e.key === 'h') {
      post(list[i].hidden ? 'unhide' : 'hide', list[i].url);
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
