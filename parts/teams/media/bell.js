// The reminder bells (note 313), shared by the sidebar's Today rows and the Calendar tab's card, and what the bell of a
// meeting in a series asks: loaded before their scripts. The pages load no icon font, so the bell is drawn as an inline
// SVG; the class names are the codicons'.
(function () {
  'use strict';
  /** A bell for on, a crossed one for off; none when m.bell is null or the meeting has ended or lasts all day. */
  const hasBell = (m, now) => !!m.bell && !m.allDay && m.end > now;
  /** What m's bell asks, each answer as [what it does, its words]; null when there is nothing to ask. */
  const answersOf = (m) => (m.bell === 'seriesOff' ? [['unsilenceSeries', 'Turn the series back on']]
    : m.bell === 'on' && m.seriesId ? [['silence', 'This one'], ['silenceSeries', 'The whole series']] : null);

  /** A page's bells. `d` is its document, `el` its element maker, `post` its way to the host, and `draw` draws its meetings
   *  again. One bell asks at a time, in a line the page puts under the meeting ("Asked in place" in the note). The bell
   *  again, Escape, a click elsewhere or the keyboard leaving the page takes the line away, and nothing is done. `spend`:
   *  another button that goes as it is clicked has been, so a double click's second does nothing there either. */
  window.reminderBells = function ({ d, el, post, draw }) {
    let asked = null;    // the meeting whose bell asks, as it was then: silenced elsewhere since, it asks no more
    let spent = false;   // the last click was on a bell, an answer or another button that goes (spend)
    let keys = false;    // the last press was a key's, not the mouse's
    const asking = (m) => !!asked && asked.id === m.id && asked.bell === m.bell;
    const ask = (m) => { asked = m; draw(); };

    /** The button before Join, or null. */
    function bell(m, now) {
      if (!hasBell(m, now)) return null;
      const on = m.bell === 'on', words = on ? 'Remind me' : 'No reminders', asks = !!answersOf(m);
      const b = el('button', 'bell ' + (on ? 'codicon-bell' : 'codicon-bell-slash'));
      b.type = 'button'; b.dataset.bell = m.id; b.setAttribute('aria-label', words);
      b.title = asking(m) ? '' : words;   // it would lie over the answers; with no title at all, the row's own would
      if (asks) b.setAttribute('aria-expanded', String(asking(m)));
      b.addEventListener('click', () => {
        spent = true;
        if (!asks) { post({ type: 'bell', id: m.id, does: on ? 'silence' : 'unsilence' }); return; }
        ask(asking(m) ? null : m);
        const first = d.querySelector('.bell-asks button'); if (first) first.focus();
      });
      const NS = 'http://www.w3.org/2000/svg', svg = d.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '14'); svg.setAttribute('height', '14'); svg.setAttribute('aria-hidden', 'true');
      const path = d.createElementNS(NS, 'path');
      path.setAttribute('d', 'M8 1.5a4 4 0 0 0-4 4v2.6L2.8 10.5V12h10.4v-1.5L12 8.1V5.5a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0z');
      path.setAttribute('fill', 'currentColor'); svg.append(path);
      if (!on) { const slash = d.createElementNS(NS, 'path'); slash.setAttribute('d', 'M2 2l12 12'); slash.setAttribute('stroke', 'currentColor'); slash.setAttribute('stroke-width', '1.5'); svg.append(slash); }
      b.append(svg);
      return b;
    }

    /** The line that asks, while m's bell does: [line], else []. Its word says which way the answers go, as the bell over
     *  it, still on, says "Remind me"; a short one, so that the line fits a side bar of some 260 px. */
    function asks(m, now) {
      const answers = asking(m) && hasBell(m, now) && answersOf(m);
      if (!answers) return [];
      const words = answers.length > 1 ? 'Silence' : '';
      const line = el('div', 'bell-asks'), buttons = el('span', 'answers');
      line.dataset.bell = m.id; line.setAttribute('role', 'group'); line.setAttribute('aria-label', `${words} ${m.title}`.trim());
      for (const [does, text] of answers) {
        const b = el('button', '', text); b.type = 'button'; b.dataset.does = does;
        b.addEventListener('click', () => { spent = true; ask(null); post({ type: 'bell', id: m.id, does }); });
        buttons.append(b);
      }
      if (words) line.append(el('span', '', words));
      line.append(buttons);
      return [line];
    }

    /** Draws by `drawAll`, with the keyboard left on the answer it was on, or on its meeting's bell once that is gone. Not
     *  after the mouse: a hover's card with the keyboard in it wouldn't go with the mouse. Nor when the page hasn't the
     *  keyboard: it would take it from where he works. A question not drawn again is over. */
    function keep(drawAll) {
      const on = d.hasFocus() && d.activeElement.closest('[data-bell]'), id = on && on.dataset.bell, does = on && d.activeElement.dataset.does;
      drawAll();
      const line = d.querySelector('.bell-asks'), same = line && does && line.querySelector(`[data-does="${does}"]`);
      if (!line) asked = null;
      const to = same || (keys && [...d.querySelectorAll('button.bell')].find((b) => b.dataset.bell === id));
      if (to) to.focus({ preventScroll: true });
    }

    // A click on a bell or an answer changes what is under the mouse: the line goes, and the next meeting comes; or a card
    // over its meeting grows, and an answer comes. A double click's second press and click aren't for that.
    const second = (e) => { if (spent && e.detail > 1) { e.stopPropagation(); e.preventDefault(); } else spent = false; };
    d.addEventListener('mousedown', (e) => { keys = false; second(e); }, true);
    d.addEventListener('click', second, true);
    // on the window, after the page's own click: drawing before it would take away what was clicked
    window.addEventListener('click', (e) => {
      const on = e.target.closest && e.target.closest('[data-bell]');
      if (asked && !(on && on.dataset.bell === asked.id)) ask(null);
    });
    // before the page's own keys: the card's Escape is the next one. A box he types in, as the filter, has its own as well
    d.addEventListener('keydown', (e) => {
      keys = true;
      if (e.key !== 'Escape' || !asked) return;
      if (!d.activeElement.matches('input, textarea, select')) e.stopPropagation();
      ask(null);
    }, true);
    window.addEventListener('blur', () => { if (asked) ask(null); });

    return { bell, asks, keep, spend: () => { spent = true; }, forget: () => { asked = null; } };
  };
})();
