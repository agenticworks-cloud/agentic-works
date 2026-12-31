'use strict';
// The ticket page's ProseMirror side: read-only rendering of ADF, and the editor used for the description and comments
// (history, keymap, lists, input rules, @-mentions; atoms as labeled chips, but a table drawn, read-only, and a picture
// where it can be shown). Loaded after prosemirror.js and adfPm.js, before ticket.js or page.js (the Confluence page), as
// window.jayEditor. Jira text reaches the DOM only through ProseMirror's serializer and textContent.
(function () {
  const PM = window.PM;
  const { schema, fromAdf, toAdf } = window.makeAdfPm(PM.model);
  const { EditorState, Plugin } = PM.state;
  const { EditorView } = PM.view;
  const { DOMSerializer } = PM.model;
  const { undo, redo, history } = PM.history;
  const { keymap } = PM.keymap;
  const { baseKeymap, toggleMark } = PM.commands;
  const { splitListItem, liftListItem, sinkListItem } = PM.schemaList;
  const { inputRules, wrappingInputRule, textblockTypeInputRule } = PM.inputrules;
  const MEDIA = new Set(['media', 'mediaSingle', 'mediaGroup', 'mediaInline']);
  const CARDS = new Set(['inlineCard', 'blockCard', 'embedCard']);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---- atoms and mentions ----
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const typeOf = (adf) => (isObj(adf) && typeof adf.type === 'string' ? adf.type : 'unknown');
  function textOf(n) {
    if (!isObj(n)) return '';
    if (typeof n.text === 'string') return n.text;
    return Array.isArray(n.content) ? n.content.map(textOf).join('') : '';
  }
  /** The first non-empty line of text inside an ADF node, shortened. */
  function firstLine(adf) {
    const blocks = isObj(adf) && Array.isArray(adf.content) ? adf.content : [];
    for (const b of blocks) {
      const s = textOf(b).trim().split('\n')[0];
      if (s) return s.length > 60 ? s.slice(0, 59) + '…' : s;
    }
    return '';
  }
  const MACROS = new Set(['extension', 'bodiedExtension', 'inlineExtension']);
  const spanOf = (v) => Math.min(1000, Math.max(1, Math.floor(Number(v)) || 1));
  /** A table, drawn and read-only (Sean, 2026-12-14: "confluence page, atm, we do not show table?"): header cells
   *  as th, merged cells merged, and each cell's content through renderAdf, so what the tab can't draw in it stays a
   *  label. Its ADF is still the atom's, saved back as it was. Null for a table with no row that has a cell: it stays
   *  [table]. */
  function tableDom(adf, opts) {
    const rows = (Array.isArray(adf.content) ? adf.content : []).filter((r) => typeOf(r) === 'tableRow' && Array.isArray(r.content) && r.content.length);
    if (!rows.length) return null;
    const table = el('table', 'jay-table');
    const body = el('tbody');
    for (const r of rows) {
      const tr = el('tr');
      for (const c of r.content) {
        const cell = el(typeOf(c) === 'tableHeader' ? 'th' : 'td');
        const a = isObj(c) && isObj(c.attrs) ? c.attrs : {};
        if (a.colspan != null) cell.colSpan = spanOf(a.colspan);
        if (a.rowspan != null) cell.rowSpan = spanOf(a.rowspan);
        const inner = renderAdf({ type: 'doc', version: 1, content: isObj(c) && Array.isArray(c.content) ? c.content : [] }, opts);
        cell.append(...inner.childNodes);
        tr.appendChild(cell);
      }
      body.appendChild(tr);
    }
    table.appendChild(body);
    return table;
  }
  /** Fills the element of a picture, a row of files or a file in a line (note 410, "Pictures"): each file, as
   *  `opts.pictures` draws it (pictures.js); a button to see them in Jira (openLabel: another product); and the words under
   *  a picture. */
  function drawMedia(dom, adf, opts) {
    const { filesIn, captionIn } = self.mediaLabel;
    dom.classList.add('jay-atom-media');
    if (isObj(adf.attrs) && typeof adf.attrs.layout === 'string') dom.dataset.layout = adf.attrs.layout;
    for (const file of filesIn(adf)) {
      const e = el('span');
      dom.append(e, ' ');
      opts.pictures.add(e, file, adf);
    }
    const b = el('button', 'open-jira', opts.openLabel || 'Open in Jira');
    b.type = 'button';
    b.addEventListener('click', () => opts.onOpenJira());
    dom.appendChild(b);
    const caption = captionIn(adf);
    if (!caption) return;
    const words = el('div', 'jay-caption');
    words.append(...renderAdf({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: caption.content }] }, opts).childNodes);
    dom.appendChild(words);
  }
  /** A chip (inline) or box (block) labeling an atom. A table is drawn instead (tableDom), and so is a picture
   *  (drawMedia). `opts`: renderAdf's, for what is drawn in those. */
  function atomDom(adf, inline, opts) {
    const { linkRules } = opts;
    const type = typeOf(adf);
    const dom = el(inline ? 'span' : 'div', 'jay-atom ' + (inline ? 'jay-atom-inline' : 'jay-atom-block'));
    dom.setAttribute('data-type', type);
    dom.setAttribute('contenteditable', 'false');
    const grid = type === 'table' && !inline ? tableDom(adf, opts) : null;
    const url = linkRules && CARDS.has(type) && adf.attrs && typeof adf.attrs.url === 'string' && /^https:\/\//i.test(adf.attrs.url) ? adf.attrs.url : null;
    if (url) {
      // a card is a link where the tab reads (the reading view gives linkRules; an editor's chip stays a chip, so saving keeps the card)
      const found = self.jiraLinks.classify(url, linkRules);
      const a = el('a', 'jay-card', found && found.kind === 'ticket' ? found.key : url);
      a.setAttribute('href', url);
      dom.appendChild(a);
    } else if (grid) {
      dom.classList.add('jay-atom-table');
      dom.appendChild(grid);
    } else if (MEDIA.has(type)) drawMedia(dom, adf, opts);
    else if (type === 'panel') {
      const line = firstLine(adf);
      dom.textContent = line ? `[panel: ${line}]` : '[panel]';
    } else if (MACROS.has(type)) dom.textContent = `[macro: ${(adf.attrs && adf.attrs.extensionKey) || ''}]`;
    else if (type === 'layoutSection') dom.textContent = '[layout]';
    else dom.textContent = `[${type}]`;
    return dom;
  }
  function mentionDom(node, meId) {
    const dom = el('span', 'jay-mention' + (meId && node.attrs.id === meId ? ' me' : ''), node.attrs.text == null ? '@' : String(node.attrs.text));
    dom.setAttribute('contenteditable', 'false');
    return dom;
  }

  // ---- read-only rendering ----
  /**
   * ADF as DOM, through ProseMirror's serializer; never an HTML string.
   * @param opts.meId       the account whose mentions stand out     @param opts.linkRules  what its cards may open (note 411)
   * @param opts.pictures, opts.onOpenJira(), opts.openLabel         as createEditor's
   */
  function renderAdf(adf, opts) {
    let doc;
    try { doc = fromAdf(adf); } catch (_) { return el('div', 'jay-unreadable', `[content jay cannot show: ${opts.openLabel || 'Open in Jira'}]`); }
    const base = DOMSerializer.fromSchema(schema);
    const nodes = Object.assign({}, base.nodes, {
      atomBlock: (n) => atomDom(n.attrs.adf, false, opts),
      atomInline: (n) => atomDom(n.attrs.adf, true, opts),
      mention: (n) => mentionDom(n, opts.meId),
    });
    const ser = new DOMSerializer(nodes, base.marks);
    const out = el('div', 'jay-doc');
    out.appendChild(ser.serializeFragment(doc.content, { document }));
    return out;
  }

  // ---- the editor ----
  const isBlank = (doc) => doc.childCount === 1 && doc.firstChild.type === schema.nodes.paragraph && doc.firstChild.content.size === 0;
  function isEmptyDoc(doc) {
    let empty = true;
    doc.descendants((n) => {
      if (!empty) return false;
      if (n.isText) { if (n.text.trim()) empty = false; } else if (n.isLeaf && n.type !== schema.nodes.hardBreak) empty = false;
      return true;
    });
    return empty;
  }

  // Marks never apply to atomInline nodes: their own ADF is emitted unchanged, so a mark on one would be a lie.
  const atomMarks = new Plugin({
    appendTransaction(trs, _old, state) {
      if (!trs.some((t) => t.docChanged || t.steps.length)) return null;
      let tr = null;
      state.doc.descendants((n, pos) => {
        if (n.type === schema.nodes.atomInline && n.marks.length) { tr = tr || state.tr; tr.removeMark(pos, pos + n.nodeSize, null); }
      });
      return tr;
    },
  });

  function rules() {
    const n = schema.nodes;
    return inputRules({ rules: [
      wrappingInputRule(/^\s*([-+*])\s$/, n.bulletList),
      wrappingInputRule(/^(\d+)\.\s$/, n.orderedList, (m) => ({ order: Number(m[1]) === 1 ? null : Number(m[1]) }), (m, node) => node.childCount + (node.attrs.order || 1) === Number(m[1])),
      wrappingInputRule(/^\s*>\s$/, n.blockquote),
      textblockTypeInputRule(/^(#{1,6})\s$/, n.heading, (m) => ({ level: m[1].length })),
      textblockTypeInputRule(/^```$/, n.codeBlock),
    ] });
  }

  /** Typing @ (after a space or at the start) opens a user list; picking one inserts a mention node. */
  function mentionPlugin(wrap, searchUsers) {
    let open = null; let list = null; let users = []; let hi = 0; let dismissed = null;
    function close() { open = null; users = []; if (list) { list.remove(); list = null; } }
    function draw(view) {
      if (!list) { list = el('div', 'mention-list'); wrap.appendChild(list); }
      while (list.firstChild) list.removeChild(list.firstChild);
      if (!users.length) { list.appendChild(el('div', 'mention-empty', open && open.searching ? 'Searching…' : 'No one found')); return; }
      users.forEach((u, i) => {
        const b = el('button', i === hi ? 'hi' : '', u.displayName || '');
        b.type = 'button';
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', (e) => { e.preventDefault(); pick(view, u); });
        list.appendChild(b);
      });
    }
    function pick(view, u) {
      if (!open) return;
      const { from } = open; const to = view.state.selection.from;
      const node = schema.nodes.mention.create({ id: u.accountId, text: '@' + (u.displayName || '') });
      close();
      view.dispatch(view.state.tr.replaceWith(from, to, [node, schema.text(' ')]).scrollIntoView());
      view.focus();
    }
    function check(view) {
      const sel = view.state.selection;
      if (!sel.empty) { close(); return; }
      const $f = sel.$from;
      if (!$f.parent.inlineContent || $f.parent.type.spec.code) { close(); return; }
      const before = $f.parent.textBetween(Math.max(0, $f.parentOffset - 40), $f.parentOffset, null, '￼');
      const m = /(^|\s)@([^\s@￼]{0,30})$/.exec(before);
      if (!m) { close(); dismissed = null; return; }
      const from = $f.pos - m[2].length - 1; const query = m[2];
      if (dismissed === from) return;
      if (open && open.from === from && open.query === query) return;
      open = { from, query, searching: true }; users = []; hi = 0;
      draw(view);
      const mine = open;
      searchUsers(query, (found) => {
        if (open !== mine) return;
        open.searching = false; users = (found || []).filter((u) => u && u.accountId); hi = 0;
        draw(view);
      });
    }
    return new Plugin({
      view: (view) => ({ update: (v) => check(v), destroy: close }),
      props: {
        handleKeyDown(view, e) {
          if (!open) return false;
          if (e.key === 'Escape') { dismissed = open.from; close(); return true; }
          if (!users.length) return false;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { hi = (hi + (e.key === 'ArrowDown' ? 1 : users.length - 1)) % users.length; draw(view); return true; }
          if (e.key === 'Enter' || e.key === 'Tab') { pick(view, users[hi]); return true; }
          return false;
        },
      },
    });
  }

  /**
   * An editor in `mount` holding `adf` (null: empty).
   * @param o.onSubmit()  Mod-Enter     @param o.onCancel()  Escape     @param o.onChange()  after each change
   * @param o.searchUsers(query, cb)    for @-mentions     @param o.onOpenJira()  a media chip's button (labeled o.openLabel)
   * @param o.pictures                  the tab's (pictures.js)
   * @returns { view, toAdf(), isEmpty(), destroy() }
   */
  function createEditor(mount, adf, o = {}) {
    let doc = fromAdf(adf);
    if (doc.childCount === 0) doc = doc.type.create(doc.attrs, schema.nodes.paragraph.create());
    const wrap = el('div', 'jay-editor');
    mount.appendChild(wrap);
    const run = (fn) => () => { if (fn) fn(); return true; };
    const n = schema.nodes;
    const state = EditorState.create({
      doc,
      plugins: [
        mentionPlugin(wrap, o.searchUsers || ((q, cb) => cb([]))),
        rules(),
        keymap({
          'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo,
          'Mod-b': toggleMark(schema.marks.strong), 'Mod-i': toggleMark(schema.marks.em),
          'Mod-Enter': run(o.onSubmit), Escape: run(o.onCancel),
          Enter: splitListItem(n.listItem), 'Mod-[': liftListItem(n.listItem), 'Mod-]': sinkListItem(n.listItem),
        }),
        keymap(baseKeymap),
        history(), PM.dropcursor.dropCursor(), PM.gapcursor.gapCursor(), atomMarks,
      ],
    });
    const atomView = (inline) => (node) => {
      const dom = atomDom(node.attrs.adf, inline, { onOpenJira: o.onOpenJira, openLabel: o.openLabel, pictures: o.pictures });
      return { dom, ignoreMutation: () => true, stopEvent: (e) => !!(e.target && e.target.closest && e.target.closest('.open-jira')) };
    };
    const view = new EditorView(wrap, {
      state,
      nodeViews: {
        atomBlock: atomView(false), atomInline: atomView(true),
        mention: (node) => ({ dom: mentionDom(node, null), ignoreMutation: () => true }),
      },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr));
        if (tr.docChanged && o.onChange) o.onChange();
      },
    });
    wrap.pmView = view;
    return {
      view,
      toAdf() {
        const out = toAdf(view.state.doc);
        if (isBlank(view.state.doc)) out.content = [];
        return out;
      },
      isEmpty: () => isEmptyDoc(view.state.doc),
      destroy() { view.destroy(); wrap.remove(); },
    };
  }

  /** What an ADF says, whatever the site adds to one it stores (localIds, what it knows of an account mentioned, that a
   *  numbered list starts at 1), leaves out (an empty list) or puts in another order. */
  const said = (adf) => JSON.stringify(toAdf(fromAdf(adf)), (_, v) => {
    if (Array.isArray(v)) return v.length ? v : undefined;
    if (!isObj(v)) return v;
    if (v.type === 'mention') return `mention of ${v.attrs.id}`;
    const names = Object.keys(v).filter((name) => name !== 'localId' && !(name === 'order' && v.order === 1)).sort();
    return names.length ? Object.fromEntries(names.map((name) => [name, v[name]])) : undefined;
  });
  /** Whether two texts say the same. */
  const sameAdf = (a, b) => { try { return said(a) === said(b); } catch (_) { return false; /* one of them isn't ADF */ } };

  window.jayEditor = { renderAdf, createEditor, sameAdf, el };
})();
