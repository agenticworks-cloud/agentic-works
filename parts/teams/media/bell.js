// The reminder bell (note 313), shared by the sidebar's Today rows and the Calendar tab's card: loaded before their scripts.
// The pages load no icon font, so the bell is drawn as an inline SVG; the class names are the codicons'.
(function () {
  'use strict';
  /** A button before Join: a bell for on, a crossed one for off. null when m.bell is null or the meeting has ended or lasts
   *  all day. `d` is the page's document, `el` its element maker. */
  window.reminderBell = function (d, el, m, now) {
    if (!m.bell || m.allDay || m.end <= now) return null;
    const on = m.bell === 'on', b = el('button', 'bell ' + (on ? 'codicon-bell' : 'codicon-bell-slash'));
    b.type = 'button'; b.setAttribute('aria-label', on ? 'Remind me' : 'No reminders'); b.title = on ? 'Remind me' : 'No reminders';
    const NS = 'http://www.w3.org/2000/svg', svg = d.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '14'); svg.setAttribute('height', '14'); svg.setAttribute('aria-hidden', 'true');
    const path = d.createElementNS(NS, 'path');
    path.setAttribute('d', 'M8 1.5a4 4 0 0 0-4 4v2.6L2.8 10.5V12h10.4v-1.5L12 8.1V5.5a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0z');
    path.setAttribute('fill', 'currentColor'); svg.append(path);
    if (!on) { const slash = d.createElementNS(NS, 'path'); slash.setAttribute('d', 'M2 2l12 12'); slash.setAttribute('stroke', 'currentColor'); slash.setAttribute('stroke-width', '1.5'); svg.append(slash); }
    b.append(svg);
    return b;
  };
})();
