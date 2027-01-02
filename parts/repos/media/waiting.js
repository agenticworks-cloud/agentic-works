// Needs you and Review requests at the top of the Repos sidebar (note 512): their HTML, and what a click or a key on them
// does. Under Node (tests) it only exports its pure parts.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const CHEVRON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
  // what is open until he folds it: his own rows; the teams' and the bots', often many, wait for a click
  const OPEN_AT_FIRST = { needs: true, requests: false, you: true, teams: false, bots: false };
  const isOpen = (folds, key) => (folds && typeof folds[key] === 'boolean' ? folds[key] : OPEN_AT_FIRST[key]);

  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  /** How long ago, short: now, 5m, 3h, 2d, 6w; '' for no time. */
  function ago(at, now) {
    const t = Date.parse(at);
    if (!Number.isFinite(t)) return '';
    const d = Math.max(0, now - t);
    return d < MIN ? 'now' : d < HOUR ? `${Math.floor(d / MIN)}m` : d < DAY ? `${Math.floor(d / HOUR)}h`
      : d < 14 * DAY ? `${Math.floor(d / DAY)}d` : `${Math.floor(d / (7 * DAY))}w`;
  }

  /** A row's line on hover: `Opened Nov 4, 2025, 2:05 PM (18w ago)`, on his own clock; '' for no time. */
  function whenText(word, at, now) {
    const age = ago(at, now);
    if (!age) return '';
    const t = new Date(at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    return `${word} ${t} (${age === 'now' ? 'just now' : `${age} ago`})`;
  }

  const plainMenu = esc(JSON.stringify({ webviewSection: 'waiting', preventDefaultContextMenuItems: true }));

  const offHtml = (off) => (off ? `<span class="woff" title="${esc(off.hover)}">${esc(off.line)}</span>` : '');

  /** A folder's line: its arrow, its name, what is said of the rules switched off (`off`, note 613), and its count. */
  function headHtml(key, name, count, folds, indent = 0, off = null) {
    const open = isOpen(folds, key);
    return `<div class="${indent ? 'wfold' : 'sec wsec'}" role="button" tabindex="0" aria-expanded="${open}" data-fold="${key}" data-key="fold:${key}"${indent ? ` style="padding-left: ${indent}px"` : ''} data-vscode-context='${plainMenu}'>`
      + `<span class="tw"><span class="chev${open ? ' open' : ''}">${CHEVRON}</span></span><span class="wname">${name}</span>`
      + `${offHtml(off)}${count ? `<span class="wcount">${count}</span>` : ''}</div>`;
  }

  /** Needs you's line with no PR under it (Sean, 2026-12-27): nothing to fold, so no arrow, no click and no focus. */
  const plainHeadHtml = (name, off) => `<div class="sec wsec plain" data-vscode-context='${plainMenu}'><span class="wname">${name}</span>${offHtml(off)}</div>`;

  /** One PR: its title, with Clear on a row of Needs you; then why it is there, where it is, whose, and how old. */
  function rowHtml(r, list, now, indent) {
    const where = `${esc(r.repo)} #${esc(r.number)}`, by = r.author == null ? 'yours' : `<bdi>${esc(r.author)}</bdi>`, when = ago(r.at, now);
    const tip = [r.title, r.why, `${r.repo} #${r.number}`, whenText('Opened', r.opened, now), whenText('Updated', r.at, now)].filter(Boolean).join('\n');
    return `<div class="wrow" role="button" tabindex="0" data-url="${esc(r.url)}"${r.mark ? ` data-mark="${esc(r.mark)}"` : ''} data-key="${esc(`${list}:${r.url}`)}" title="${esc(tip)}" style="padding-left: ${indent}px" data-vscode-context='${plainMenu}'>`
      + `<div class="wline"><bdi class="wtitle">${esc(r.title)}</bdi>`
      + `${r.mark ? '<button class="act wclear" type="button" title="Clear: done, or not for me" aria-label="Clear">✓</button>' : ''}</div>`
      + `<div class="wsub">${[r.why ? `<span class="wwhy ${esc(r.dot)}">${esc(r.why)}</span>` : '', where, by, r.isDraft ? 'draft' : '', when].filter(Boolean).join(' · ')}</div></div>`;
  }

  const lineHtml = (text, hover = '') => `<div class="wempty"${hover ? ` title="${esc(hover)}"` : ''} style="padding-left: 20px">${esc(text)}</div>`;

  /** Both folders, or '' while the PRs part has nothing to say (it is off, or gh has no account). */
  function waitingHtml(view, folds, now) {
    if (!view) return '';
    const { needsYou, off, requests: { you, teams, bots, more }, checked, notes } = view;
    const rows = (list, key, indent) => list.map((r) => rowHtml(r, key, now, indent)).join('');
    const total = you.length + teams.length + bots.length + more;
    const asked = teams.length + bots.length;
    let out = needsYou.length ? headHtml('needs', 'Needs you', needsYou.length, folds, 0, off) : plainHeadHtml('Needs you', off);
    if (!needsYou.length || isOpen(folds, 'needs')) {
      out += needsYou.length ? rows(needsYou, 'needs', 20) : !checked ? lineHtml('Checking…') : off ? lineHtml(off.empty, off.hover) : lineHtml('Nothing needs you.');
      out += notes.map((n) => `<div class="wnote">${esc(n)}</div>`).join('');
    }
    out += headHtml('requests', 'Review requests', total, folds);
    if (!isOpen(folds, 'requests')) return out;
    if (!total) return out + lineHtml(checked ? 'No review requests.' : 'Checking…');
    if (you.length) out += headHtml('you', 'You', you.length, folds, 12) + (isOpen(folds, 'you') ? rows(you, 'you', 32) : '');
    if (asked) {
      out += headHtml('teams', 'Your teams', asked, folds, 12);
      if (isOpen(folds, 'teams')) {
        out += rows(teams, 'teams', 32);
        if (bots.length) out += headHtml('bots', 'Opened by bots', bots.length, folds, 24) + (isOpen(folds, 'bots') ? rows(bots, 'bots', 44) : '');
      }
    }
    if (more) out += `<div class="wmore" role="button" tabindex="0" data-more="1" data-key="more">${esc(more)} more on GitHub</div>`;
    return out;
  }

  /** What a click or Enter on `el` asks for: { fold }, { clear: { url, mark } }, { open: url }, { more: true }, or null. */
  function askedBy(el) {
    const fold = el.closest('[data-fold]');
    if (fold) return { fold: fold.dataset.fold };
    if (el.closest('[data-more]')) return { more: true };
    const row = el.closest('.wrow');
    if (!row) return null;
    return el.closest('.wclear') ? { clear: { url: row.dataset.url, mark: row.dataset.mark } } : { open: row.dataset.url };
  }

  /**
   * The folders in the page: draws them in `root`, keeps the focus where it was across a redraw, and tells the host.
   * `folds`: what is folded, saved by `save`. `drawn`: told after each draw, as what is under it moves. `chat`: given a
   * row's { key, url }, the button that opens its PR's Claude chat (rowChat.js), which stands after the title.
   * Returns { show(view) }.
   */
  function attach({ root, folds, save, post, chat, drawn = () => {}, now = Date.now, active = () => document.activeElement, every = (fn, ms) => setInterval(fn, ms) }) {
    let view = null;
    const byKey = (key) => [...root.querySelectorAll('[data-key]')].find((el) => el.dataset.key === key);
    function draw() {
      const at = root.contains(active()) && active().closest('[data-key]');
      const order = at ? [...root.querySelectorAll('[data-key]')].map((el) => el.dataset.key) : [];
      const from = at ? order.indexOf(at.dataset.key) : -1;
      root.innerHTML = waitingHtml(view, folds, now());
      for (const row of root.querySelectorAll('.wrow')) row.querySelector('.wtitle').after(chat(row.dataset));
      root.hidden = !view;
      drawn();
      if (!at) return;
      // a row that went leaves the focus to the next one that is still there, else the one before
      const next = [...order.slice(from), ...order.slice(0, from).reverse()].map(byKey).find(Boolean);
      if (next) next.focus({ preventScroll: true });
    }
    function act(what) {
      if (!what) return;
      if (what.fold) { folds[what.fold] = !isOpen(folds, what.fold); save(); draw(); }
      else if (what.clear) post({ type: 'waitingClear', ...what.clear });
      else if (what.more) post({ type: 'waitingMore' });
      else post({ type: 'waitingOpen', url: what.open });
    }
    root.addEventListener('click', (e) => act(askedBy(e.target)));
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(askedBy(e.target)); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const all = [...root.querySelectorAll('[data-key]')], i = all.indexOf(e.target.closest('[data-key]'));
      const to = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
      e.preventDefault();
      if (to) to.focus();
    });
    every(() => { if (view) draw(); }, MIN);   // the ages
    return { show(v) { view = v || null; draw(); } };
  }

  const api = { OPEN_AT_FIRST, ago, waitingHtml, askedBy, attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.GannetWaiting = api;
})();
