// The button on a side bar's row that opens the row's item in its Claude chat, without its page in the middle (note 224,
// "From a row of a side bar"), and the line under the row that says where the chat is when it didn't open here. The page
// puts the button in its rows, and its host opens the chat as the button at the foot of the item's page does. Loaded
// before the page's own script, with rowChat.css after the page's own styles; the same two files, byte for byte, are in
// media/ of each part whose side bar has the button.
(function () {
  'use strict';
  /**
   * `d` is the page's document and `post` its way to the host; `rows` is what the page calls a row, which the line goes
   * under; `change` runs what moves the rows, for a page that minds (the PRs window takes no click for a moment on what
   * has just moved).
   */
  window.rowChat = function ({ d, post, rows = '.row', change = (fn) => fn() }) {
    let icon = null;   // the one shown, as the host gave it
    let note = null;   // the line there is, { row, text }, also while its row isn't drawn
    let held = null;   // the button that has the keyboard
    const line = d.createElement('div'), told = d.createElement('div');
    line.className = 'rowchat-note';
    // for a screen reader alone: it reads out what comes into an element that is there, not one that comes with its words
    told.className = 'rowchat-told'; told.setAttribute('role', 'status');
    const buttonOf = (row) => [...d.querySelectorAll('.rowchat')].find((b) => b.dataset.row === row);

    /**
     * A row's button. `words`: what a click does; `row`: the row's own name in the page, by which the host's word on it
     * finds it again; `item`: what the host needs to open the chat, sent along with a click.
     */
    function button(words, row, item) {
      const b = d.createElement('button');
      b.type = 'button'; b.className = 'rowchat'; b.title = words; b.setAttribute('aria-label', words); b.dataset.row = row;
      b.append(...['light', 'dark', 'plain'].map((is) => { const s = d.createElement('span'); s.className = is; return s; }));
      // the row, which opens the item's page, hears nothing of it; a double click's second would only ask again
      b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail < 2) post({ ...item, type: 'claudeChat', row }); });
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
      b.addEventListener('focus', () => { held = b; });
      // looked at once the script that runs is through: a browser may say this as the rows are drawn anew (keep)
      b.addEventListener('blur', () => queueMicrotask(() => { if (held === b && b.isConnected) held = null; }));
      return b;
    }

    /**
     * The icon a new chat would open with now, { light, dark }, two pictures as data, or null for none to show, as for
     * one that can't be drawn: then the button is a plain bubble. Without the Agents part (`on` false) no row has one.
     */
    function show(on, next) {
      const { classList, style } = d.body, has = (is) => classList.toggle('rowchat-icon', is);
      icon = next;
      if (!told.isConnected) d.body.append(told);   // by now after all that the page has built
      classList.toggle('rowchat-on', on); has(!!next);
      if (next) for (const theme of ['light', 'dark']) {
        style.setProperty(`--rowchat-${theme}`, `url("${next[theme]}")`);
        const img = new Image();
        img.onerror = () => { if (icon === next) has(false); };   // unless another icon has come since
        img.src = next[theme];
      }
    }

    /** The line under its row, where it already is or after the rows were drawn anew; nowhere while its row isn't there. */
    function place() {
      const b = note && buttonOf(note.row), row = b && b.closest(rows);
      if (!row) line.remove();
      else if (row.nextSibling !== line) row.after(line);
    }
    /**
     * The button that had the keyboard as the rows were drawn anew has it again, if its row is still there: what comes next
     * may be Enter, which a page may take for its selected row. Not from where the page has put it since, but for the row
     * itself, nor from another part of the window, where he may be typing.
     */
    function keep() {
      if (!held || held.isConnected) return;
      const b = buttonOf(held.dataset.row), at = d.activeElement;
      held = null;
      if (!b || !d.hasFocus() || (at !== d.body && at !== b.closest(rows))) return;
      b.style.display = 'inline-flex';   // what is hidden can't have it, and with it the button is there by the styles
      b.focus({ preventScroll: true }); b.style.display = '';
    }
    new MutationObserver(() => { place(); keep(); }).observe(d.body, { childList: true, subtree: true });
    function say(next) {
      const text = next ? next.text : '';
      note = next; told.textContent = text;
      change(() => { line.textContent = text; place(); });
    }
    // A click is a press and a release on the same thing, and a line that comes or goes moves the rows: while the main button
    // is down the host's words on a click wait, for just after this one
    let down = false;
    const waiting = [];
    const release = () => {
      down = false;
      setTimeout(() => { if (!down) for (const word of waiting.splice(0)) word(); }, 0);
    };
    d.addEventListener('pointerdown', (e) => { if (e.button === 0) down = true; }, true);
    d.addEventListener('pointerup', release, true);
    d.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    // the next click or key takes the line away, just after it: with the line the rows move, and what was clicked with them
    for (const act of ['click', 'keydown']) {
      d.addEventListener(act, () => { const was = note; if (was) setTimeout(() => { if (note === was) say(null); }, 0); }, true);
    }

    /** Whether `m` was one of the host's two words for this file, which are seen to here. */
    function heard(m) {
      if (m.type === 'claudeChatIcon') { show(!!m.on, m.icon || null); return true; }
      if (m.type !== 'claudeChatNote') return false;
      // with no text the row's line goes; another row's has nothing to do with it
      const word = () => { if (m.text) say({ row: m.row, text: m.text }); else if (note && note.row === m.row) say(null); };
      if (down || waiting.length) waiting.push(word); else word();
      return true;
    }

    return { button, heard, place };
  };
})();
