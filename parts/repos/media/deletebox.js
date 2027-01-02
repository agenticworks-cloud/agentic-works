// The Delete… box (note 510): drawn under the row it is about in the Repos view (media/page.js), and under Delete
// Recursively… in a workspace's tab (media/permissions.js, note 710), which is where a workspace's own is. Add to Window
// asks in it too, under the row, or under its button in a repo's tab (media/repo.js). The host decides what it says
// (src/deleteBox.js); this draws what it is sent, everything escaped. Under Node (tests) it exports its parts; in a
// page, `window.GannetDeleteBox`.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  // the spinner, drawn as the Repos view's other icons are
  const LOADING = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2a6 6 0 106 6"/></svg>';

  const NAME_ROWS = 10;   // the names listed in the box over several rows at first
  const BOX_ROWS = 5;   // the repos listed under a heading of the Delete… box at first; "N more" opens the rest
  /** Whether the Delete… box's Delete is on: checking done, every repo answered or out of time, the name typed where asked.
   *  Another question's own button always is. */
  const canDelete = (box, typed) => !!box && (box.state === 'asks' || (box.state === 'checking' && !!box.ready && (!box.name || typed === box.name)));
  /**
   * The Delete… box, under the line it is about (Sean, 2026-12-02: "it takes forever to generate the list on what's not
   * pushed, then it shows this giant ugly confirmation dialog"): what Delete does and what is in it, the repos with work
   * on no remote and those git couldn't answer for (BOX_ROWS of each, then how many more), how far the check has got,
   * the name to type when something is at stake, Delete and Cancel; after Delete, that it is under way, or what went
   * wrong. Another question ('asks') has its words, its own button and Cancel. `box`: as the host sends it (deleteBox.js);
   * `typed`: the name typed so far; `more`: the lists opened in full; `indent`: px, under its line's icon, or null for
   * none (a workspace's or a repo's tab, whose CSP allows no inline style).
   */
  function deleteBoxHtml(box, { typed = '', more = {}, indent = 38 } = {}) {
    const head = `<div class="delbox" data-token="${esc(box.token)}" tabindex="-1"${indent == null ? '' : ` style="margin-left: ${indent}px"`}>`;
    const close = '<div class="dbtns"><button class="dbtn" data-del="cancel">Close</button></div></div>';
    const choice = (yes) => `<div class="dbtns"><button class="dbtn primary" data-del="go"${canDelete(box, typed) ? '' : ' disabled'}>${esc(yes)}</button>`
      + '<button class="dbtn" data-del="cancel">Cancel</button></div></div>';
    if (box.state === 'refused') return head + `<div class="hint error">${esc(box.error)}</div>` + close;
    if (box.state === 'report') {
      const failed = box.failed || [];
      return head + `<div class="dtitle">${esc(box.went)} of ${esc(box.count)} ${box.forGood ? 'were deleted for good.' : 'went to the Trash.'}</div>`
        + (failed.length ? `<div class="dhead warn">${esc(`Couldn't delete ${failed.length}:`)}</div>`
          + failed.map((r) => `<div class="drepo" title="${esc(r.dir)}"><span class="dname">${esc(r.name)}</span><span class="dwhat">${esc(r.why)}</span></div>`).join('') : '') + close;
    }
    let h = head + `<div class="dtitle">${esc(box.title)}</div>` + (box.lines || []).map((l) => `<div class="dline">${esc(l)}</div>`).join('')
      + (box.facts ? `<div class="dfacts">${esc(box.facts)}</div>` : '');
    if (box.state === 'asks') return h + choice(box.yes);
    if (box.state === 'deleting') {
      const what = box.many ? (box.forGood ? `Deleting ${esc(box.doing)} of ${esc(box.count)}…` : `Moving ${esc(box.doing)} of ${esc(box.count)} to the Trash…`)
        : (box.forGood ? 'Deleting…' : 'Moving to the Trash…');
      return h + `<div class="dline busy"><span class="spin">${LOADING}</span>${what}</div></div>`;
    }
    if (box.state === 'failed') return h + `<div class="hint error">${esc(box.error)}</div>` + close;
    const list = (key, items, what, max = BOX_ROWS) => items.slice(0, more[key] ? items.length : max)
      .map((r) => `<div class="drepo" title="${esc(r.dir)}"><span class="dname">${esc(r.name)}</span>${what ? `<span class="dwhat">${esc(what(r))}</span>` : ''}</div>`).join('')
      + (!more[key] && items.length > max ? `<div class="dmore" data-del="more" data-list="${key}" role="button" tabindex="0">${items.length - max} more</div>` : '');
    if (box.unsaved) h += `<div class="dline warn">${esc(box.unsaved)}</div>`;
    if (box.many) h += list('names', box.names || [], null, NAME_ROWS);
    const stake = box.atStake || [], unread = box.unread || [];
    if (stake.length) h += `<div class="dhead warn">⚠ ${stake.length} ${stake.length === 1 ? 'repo has' : 'repos have'} work on no remote</div>` + list('stake', stake, (r) => r.what);
    if (unread.length) {
      const late = unread.filter((r) => r.late).length, read = unread.length - late;
      h += `<div class="dhead">${esc(`? ${[read ? `${read} git couldn't read` : '', late ? `${late} not checked` : ''].filter(Boolean).join(' · ')}`)}</div>`
        + list('unread', unread, (r) => r.why);
    }
    if (box.clean) h += `<div class="dline">${esc(box.clean)}</div>`;
    if (!box.ready) h += `<div class="dline dprog"><span class="spin">${LOADING}</span>Checking ${esc(box.checked)} of ${esc(box.total)}…</div>`;
    if (box.name) {
      const it = box.many ? 'them' : 'it';
      h += `<div class="dask">Type <span class="dkey">${esc(box.name)}</span> to delete ${it}:</div>`
        + `<input class="delname" type="text" spellcheck="false" value="${esc(typed)}" aria-label="Type ${esc(box.name)} to delete ${it}">`;
    }
    return h + choice('Delete');
  }

  /**
   * A click that closes the box brings what is under it up to the mouse, and the rest of a double click isn't for that:
   * it is kept from the page `d`. Returns what the page calls when a click has answered the box.
   */
  function oneClick(d) {
    let answered = false;
    const rest = (e) => { if (answered && e.detail > 1) { e.stopPropagation(); e.preventDefault(); } else answered = false; };
    d.addEventListener('mousedown', rest, true);
    d.addEventListener('click', rest, true);
    return () => { answered = true; };
  }

  /**
   * A workspace tab's Delete section, last, as a GitHub repo's settings have it (Sean, 2026-12-13: "can we move the
   * trash icon function into the permissions panel?"): what Delete does, Delete Recursively…, and the box under it while
   * one is open, `del` being { box, typed, more }. `forGood`: a remote window, which has no Trash.
   */
  function sectionHtml(label, { forGood = false, del = null } = {}) {
    const l = esc(label);
    return '<div class="del"><h2>Delete</h2>'
      + `<p>${forGood ? `Deletes ${l} and everything in it for good` : `Moves ${l} and everything in it to the Trash`}, and takes it off the Workspaces list.</p>`
      + '<p><button type="button" class="dbtn" data-act="delete">Delete Recursively…</button></p>'
      + (del && del.box ? deleteBoxHtml(del.box, { typed: del.typed, more: del.more, indent: null }) : '') + '</div>';
  }

  const api = { esc, LOADING, NAME_ROWS, BOX_ROWS, canDelete, deleteBoxHtml, oneClick, sectionHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GannetDeleteBox = api;
})();
