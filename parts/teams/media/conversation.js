// A chirp conversation tab: a chat's messages, or a channel's posts with their replies. Message bodies are Teams HTML,
// rebuilt here through an allowlist; everything else is set with textContent.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const CLAMP_LINES = 6;
  const ALLOWED = new Set(['p', 'br', 'b', 'i', 'u', 's', 'strong', 'em', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'span', 'div', 'at']);
  const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math']);

  // the Jira part's link rules, from the host (note 130)
  let linkRules = { site: null, pages: false, projects: [] };
  const ticketed = (node) => jiraLinks.linkTicketKeys(node, linkRules.projects, d, (key) => vscode.postMessage({ type: 'openTicket', key }));
  jiraLinks.takeJiraClicks(d, () => linkRules, (x) => vscode.postMessage(x));

  let info = null, more = false, loadingOlder = false;
  const byId = new Map();

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const header = el('div', 'header');
  const title = el('div', 'title'), members = el('div', 'members');
  header.append(title, members);
  const list = el('div', 'messages');
  const composer = el('div', 'composer');
  // ---- Open chat: the page's last line, when Perch can open the conversation's chat (design note 111) ----
  const chatLink = el('a', 'link pill', 'Ask');   // Sean, 2026-12-01: "Ask"
  chatLink.setAttribute('role', 'button'); chatLink.tabIndex = 0;
  // what a click does, on hover (Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip");
  // a channel's says channel, once init says which this is
  const askTip = (kind) => `Open this ${kind === 'channel' ? 'channel' : 'conversation'}'s Claude chat`;
  chatLink.title = askTip();
  const openChat = () => vscode.postMessage({ type: 'openChat' });
  chatLink.addEventListener('click', (e) => { e.preventDefault(); openChat(); });
  chatLink.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChat(); } });
  const chatFooter = el('div', 'footer'); chatFooter.hidden = true;
  // the host's word on where the chat is, in the footer beside the link; cleared on the next init
  const chatNote = el('span', 'chatnote'); chatNote.hidden = true;
  chatFooter.append(el('span', 'fill'), chatNote, chatLink);
  // a message's Ask (Sean, 2026-12-06) is on each message's hover bar while the footer's Ask is there (reactBar)
  let canAsk = false;
  const showChat = (on) => {
    chatFooter.hidden = !on; canAsk = on;
    for (const b of d.querySelectorAll('.react-bar button.ask')) b.hidden = !on;
  };
  const sayChat = (t) => { chatNote.textContent = t || ''; chatNote.hidden = !t; };
  // A finger can't hover (Agentic Works' note 101, Buttons a finger can reach): a tap on a message shows its hover bar as
  // a hover does, until a tap elsewhere, and a redrawn message keeps it (messageEl). A finger's or a pen's tap, not a
  // mouse's click: its hover shows the bar. A scroll ends in a pointercancel, with no pointerup, so it changes nothing;
  // a finger dragged where nothing scrolls ends in a pointerup, but one more than TAP_SLOP_PX from where it went down is
  // no tap.
  const TAP_SLOP_PX = 10;
  // the message tapped, as tapKey names it (a reply's post and its own id), and where the last pointer went down
  let tapped = null, down = null;
  const tapKey = (box) => `${box.dataset.replyTo || ''}/${box.dataset.id}`;
  d.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, true);
  d.addEventListener('pointerup', (e) => {
    const from = down; down = null;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP_SLOP_PX) return;
    const box = e.target && e.target.closest ? e.target.closest('.messages .msg') : null;
    const key = box && (e.pointerType === 'touch' || e.pointerType === 'pen' || tapKey(box) === tapped) ? tapKey(box) : null;
    if (key === tapped) return;
    tapped = key;
    for (const x of list.querySelectorAll('.msg')) x.classList.toggle('tapped', tapKey(x) === tapped);
  }, true);
  d.body.append(header, list, composer, chatFooter);

  /** Teams HTML parsed into a document of its own, where nothing in it runs or loads. */
  const inert = (html) => new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html').body;
  /** Teams HTML as safe DOM: allowlisted tags only, no attributes but an https href, mentions as span.mention; a pasted
   * image whose src is one of `images` (the host's list) is a slot for it (see watchMedia), else text. */
  const sanitize = (html, images) => rebuild(inert(html), images);
  /** An inert copy of Teams HTML (see inert) rebuilt as sanitize says. */
  function rebuild(src, images) {
    const frag = d.createDocumentFragment();
    (function walk(from, to) {
      for (const n of [...from.childNodes]) {
        if (n.nodeType === 3) { to.append(d.createTextNode(n.textContent)); continue; }
        if (n.nodeType !== 1) continue;
        const tag = n.tagName.toLowerCase();
        if (DROP.has(tag)) continue;
        // Teams sends emoji as <emoji alt="🙂"> or as an <img> of item type Emoji: the character is the alt text
        if (tag === 'emoji' || (tag === 'img' && /Emoji/.test(n.getAttribute('itemtype') || ''))) { to.append(d.createTextNode(n.getAttribute('alt') || '')); continue; }
        if (tag === 'img') {
          const alt = n.getAttribute('alt') || '', text = alt ? `[image: ${alt}]` : '[image]';
          const i = images ? images.indexOf(n.getAttribute('src')) : -1;
          if (i < 0) { to.append(d.createTextNode(text)); continue; }
          // the text stays until the host sends the image, and if it can't
          const slot = el('span', 'media', text);
          Object.assign(slot.dataset, { kind: 'image', index: String(i), alt });
          to.append(slot);
          continue;
        }
        if (!ALLOWED.has(tag)) { walk(n, to); continue; }
        const out = d.createElement(tag === 'at' ? 'span' : tag);
        if (tag === 'at') out.className = 'mention';
        if (tag === 'a') { const href = n.getAttribute('href') || ''; if (/^https:\/\//i.test(href)) out.setAttribute('href', href); }
        walk(n, out);
        to.append(out);
      }
    })(src, frag);
    return frag;
  }

  function when(iso) {
    const t = new Date(iso);
    if (isNaN(t)) return '';
    const today = new Date();
    const time = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return t.toDateString() === today.toDateString() ? time : `${t.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
  }

  function body(m) {
    const b = el('div', 'body');
    b.append(sanitize(m.html, m.images || []));
    // Its links, https only (sanitize), are VS Code's to open: it opens a link clicked in a webview, the page's
    // preventDefault or not, without asking in a trusted workspace. Asked to as well, the host opened it a second time,
    // with openExternal, which asks first for a domain VS Code doesn't trust (2026-12-05). The exception is a link to the
    // Jira part's site: takeJiraClicks (above) takes a plain click on it for the Jira part and stops it at the document,
    // so VS Code never sees it. And its projects' ticket keys in the text become links, which open there (note 130).
    ticketed(b);
    const lines = (b.textContent.match(/\n/g) || []).length + b.querySelectorAll('br, p, li, div').length;
    if (lines > CLAMP_LINES || b.textContent.length > 600) b.classList.add('clamped');
    return b;
  }

  const QUOTE_CHARS = 120;
  const cut = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, QUOTE_CHARS);
  /** A person's round photo; the src is the host's (a webview resource), set as an attribute. */
  function avatar(src) { const i = d.createElement('img'); i.className = 'avatar'; i.setAttribute('src', src); i.setAttribute('alt', ''); return i; }

  /** A quote card, in a message or above a box; `onDrop` adds the × (only in a box). */
  function quoteCard(q, onDrop) {
    const card = el('div', 'quote');
    const meta = el('div', 'quote-meta');
    if (q.faceSrc) meta.append(avatar(q.faceSrc));
    meta.append(el('span', 'sender', q.from || ''), el('span', 'time', q.time ? when(q.time) : ''));
    card.append(meta, el('div', 'quote-text', cut(q.text)));
    // in a message, a click goes to the quoted message when the tab has it, as in Teams; put() says which do
    if (!onDrop) {
      card.dataset.quoteId = q.id;
      card.addEventListener('click', () => {
        const to = quoted(q.id);
        if (!to) return;
        if (to.scrollIntoView) to.scrollIntoView({ block: 'center' });
        to.classList.add('found');
        setTimeout(() => to.classList.remove('found'), 1500);
      });
    }
    if (onDrop) {
      const drop = el('button', 'drop', '\u00D7'); drop.title = 'Remove quote';
      drop.addEventListener('click', () => { card.remove(); onDrop(); });
      card.append(drop);
    }
    return card;
  }

  /** The message a quote names, if the tab has it (not one still being sent). */
  const quoted = (id) => [...d.querySelectorAll('.msg:not(.pending)')].find((x) => x.dataset.id === String(id)) || null;

  /** Each quote in a message is offered as a way to its message only while the tab has that message. */
  function markQuotes() {
    for (const card of d.querySelectorAll('.msg .quote[data-quote-id]')) {
      const goes = !!quoted(card.dataset.quoteId);
      card.classList.toggle('goes', goes);
      if (goes) card.title = 'Go to the quoted message'; else card.removeAttribute('title');
    }
  }

  function messageEl(m, replyTo) {
    const box = el('div', 'msg' + (m.mine ? ' mine' : '') + (m.deleted ? ' deleted' : '') + (m.pending ? ' pending' : ''));
    box.dataset.id = m.id;
    if (replyTo) box.dataset.replyTo = replyTo;
    if (tapKey(box) === tapped) box.classList.add('tapped');
    const meta = el('div', 'meta');
    if (m.faceSrc && !m.mine) meta.append(avatar(m.faceSrc));
    meta.append(el('span', 'sender', m.from || ''), el('span', 'time', when(m.time)));
    if (m.edited && !m.deleted) meta.append(el('span', 'edited', 'Edited'));
    box.append(meta);
    if (m.deleted) {
      const b = el('div', 'body');
      if (m.mine && m.restoring) b.append('Restoring…');
      else {
        b.append('This message has been deleted.');
        if (m.mine) {
          const undo = el('a', 'undo', 'Undo'); undo.href = '#';
          undo.addEventListener('click', (e) => {
            e.preventDefault();
            update(m.id, replyTo, (v) => { v.restoring = true; });
            vscode.postMessage(Object.assign({ type: 'undoDelete', id: m.id }, replyTo ? { replyTo } : {}));
          });
          b.append(' ', undo);
        }
      }
      box.append(b);
      return box;
    }
    if (m.subject) box.append(el('div', 'subject', m.subject));
    if (m.quote) box.append(quoteCard(m.quote));
    const b = body(m);
    box.append(b);
    if (b.classList.contains('clamped')) {
      const moreLink = el('a', 'more', 'Show more'); moreLink.href = '#';
      moreLink.addEventListener('click', (e) => { e.preventDefault(); b.classList.remove('clamped'); moreLink.remove(); });
      box.append(moreLink);
    }
    if (m.attachments && m.attachments.length) {
      const at = el('div', 'attachments');
      m.attachments.forEach((f, i) => {
        // the link stays until the host sends an image or a card, and if it can't (a sign-in without file access)
        const slot = el('div', 'media');
        Object.assign(slot.dataset, { kind: 'file', index: String(i), alt: f.name || '' });
        // its link is VS Code's to open, as a body's are (see body), and the host only says what SharePoint does with a
        // file it can't show. An address not https is no link, as in a body (2026-12-05)
        const a = el('a', null, f.name || 'Attachment');
        if (/^https:\/\//i.test(String(f.url || ''))) {
          a.href = f.url;
          a.addEventListener('click', () => vscode.postMessage({ type: 'opening', attachment: f.name || 'the attachment' }));
        }
        slot.append(a);
        at.append(slot);
      });
      box.append(at);
    }
    for (const slot of box.querySelectorAll('.media')) watchMedia(slot, m.id, replyTo);
    if (!m.pending) {
      reactionsOf.set(box, (m.reactions || []).map((x) => Object.assign({}, x)));
      drawReactions(box);
      box.append(reactBar(box));
    }
    return box;
  }

  // ---- images and files (design 101, "Images and files"). The page asks the host for each as it scrolls into view,
  // naming it only by its message and index; the host fetches it and answers with a data URI or a card, kept here so a
  // redrawn message shows it at once.
  const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]*$/;
  const got = new Map(), asked = new Set();
  const slotOf = new WeakMap();   // .media -> { id, replyTo, kind, index }
  const io = typeof window.IntersectionObserver === 'function'
    ? new window.IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) ask(e.target); }, { root: list, rootMargin: '200px' })
    : null;
  const withReplyTo = (x) => (x.replyTo ? { replyTo: x.replyTo } : {});
  function watchMedia(slot, id, replyTo) {
    const x = { id, replyTo, kind: slot.dataset.kind, index: Number(slot.dataset.index) };
    slotOf.set(slot, x);
    slot.dataset.key = [replyTo || '', id, x.kind, x.index].join('/');
    if (got.has(slot.dataset.key)) drawMedia(slot, got.get(slot.dataset.key));
    else if (io) io.observe(slot);
    else ask(slot);
  }
  function ask(slot) {
    if (io) io.unobserve(slot);
    const x = slotOf.get(slot), key = slot.dataset.key;
    if (!x || asked.has(key)) return;
    asked.add(key);
    vscode.postMessage(Object.assign({ type: 'media', id: x.id }, withReplyTo(x), { kind: x.kind, index: x.index }));
  }
  /** Download, and Open when the host offers it: an image, or a document whose app shows it rather than runs it. */
  function mediaActions(slot, canOpen) {
    const bar = el('span', 'media-actions');
    for (const [cls, label, tip, open] of [['download', 'Download', 'Save to Downloads', false], ['open', 'Open', 'Open it', true]]) {
      if (open && !canOpen) continue;
      const b = el('button', cls, label); b.title = tip;
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const x = slotOf.get(slot);
        vscode.postMessage(Object.assign({ type: 'saveMedia', id: x.id }, withReplyTo(x), { kind: x.kind, index: x.index }, open ? { open: true } : {}));
      });
      bar.append(b);
    }
    return bar;
  }
  function formatSize(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return i ? `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}` : `${n} B`;
  }
  /** The host's answer in a slot: an image fitted to the chat (a click shows it full size), or a file card; on a
   * failure, or anything but a png, jpeg, gif or webp data URI, the slot keeps its link or text. */
  function drawMedia(slot, r) {
    if (r.image && DATA_IMAGE.test(r.image)) {
      const img = el('img', 'inline'); img.src = r.image; img.alt = slot.dataset.alt || r.name || '';
      img.title = slot.dataset.alt || r.name || '';
      img.addEventListener('click', () => img.classList.toggle('full'));
      slot.replaceChildren(img, mediaActions(slot, r.open === true));
    } else if (r.card && typeof r.card === 'object') {
      const c = r.card, card = el('div', 'file-card');
      if (c.thumb && DATA_IMAGE.test(c.thumb)) { const t = el('img', 'thumb'); t.src = c.thumb; t.alt = ''; card.append(t); }
      else { const ext = /\.([a-z0-9]{1,5})$/i.exec(String(c.name || '')); card.append(el('div', 'file-type', ext ? ext[1].toUpperCase() : 'FILE')); }
      const meta = el('div', 'file-info');
      meta.append(el('div', 'file-name', String(c.name || slot.dataset.alt || 'File')), el('div', 'file-size', formatSize(c.size)));
      card.append(meta, mediaActions(slot, r.open === true));
      slot.replaceChildren(card);
    } else return;
    slot.classList.add('loaded');
  }

  // ---- channel cards: a post, its last two replies ("N more replies" shows the rest), and later a reply box
  const expanded = new Set();
  const REPLIES_SHOWN = 2;
  function cardEl(p, into) {
    // redrawn in place: the reply box (with whatever is being typed, and its focus) and any pending replies are kept
    const card = into || el('div', 'card');
    const keptReply = into ? into.querySelector(':scope > .reply') : null;
    const pending = into ? [...into.querySelectorAll('.replies .msg.pending')] : [];
    card.replaceChildren();
    card.dataset.id = p.id;
    const post = messageEl(p); post.classList.add('post');
    card.append(post);
    const replies = el('div', 'replies');
    const all = p.replies || [];
    const hidden = expanded.has(p.id) ? 0 : Math.max(0, all.length - REPLIES_SHOWN);
    if (hidden) {
      const more = el('a', 'show-replies', `${hidden} more ${hidden === 1 ? 'reply' : 'replies'}`); more.href = '#';
      more.addEventListener('click', (e) => { e.preventDefault(); expanded.add(p.id); cardEl(p, card); });
      replies.append(more);
    }
    for (const r of all.slice(hidden)) replies.append(messageEl(r, p.id));
    replies.append(...pending);
    card.append(replies);
    let reply = keptReply;
    if (!reply) { reply = el('div', 'reply'); reply.append(composerBox({ postId: p.id }, () => card.querySelector(':scope > .replies'), 'Reply')); }
    card.append(reply);
    return card;
  }
  const nodeFor = (m) => (info && info.kind === 'channel' ? cardEl(m) : messageEl(m));

  const atBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 40;

  // the last view of each chat message or channel post (a post carries its replies)
  const views = new Map();
  function viewFor(id, replyTo) {
    const post = views.get(replyTo || id);
    if (!replyTo) return post;
    return post && (post.replies || []).find((r) => r.id === id);
  }
  /** Applies `change` to a copy of the view and redraws it. */
  function update(id, replyTo, change) {
    const old = viewFor(id, replyTo);
    if (!old) return;
    const v = Object.assign({}, old);
    change(v);
    if (!replyTo) { put([v], 'replace'); return; }
    const post = views.get(replyTo);
    put([Object.assign({}, post, { replies: post.replies.map((r) => (r.id === id ? v : r)) })], 'replace');
  }

  function put(messages, where) {
    const stick = where === 'append' && atBottom();
    const before = list.scrollHeight;
    const fresh = [];
    for (const m of messages) {
      views.set(m.id, m);
      const old = byId.get(m.id);
      if (old && old.isConnected && info && info.kind === 'channel' && old.classList.contains('card')) { cardEl(m, old); continue; }
      const node = nodeFor(m);
      byId.set(m.id, node);
      if (old) old.replaceWith(node); else fresh.push(node);
    }
    if (where === 'prepend') { list.prepend(...fresh); list.scrollTop += list.scrollHeight - before; }
    else { list.append(...fresh); if (stick) list.scrollTop = list.scrollHeight; }
    markQuotes();
  }

  list.addEventListener('scroll', () => {
    if (list.scrollTop > 0 || !more || loadingOlder) return;
    loadingOlder = true;
    vscode.postMessage({ type: 'older' });
  });

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'linkRules') {
      const r = m.rules && typeof m.rules === 'object' ? m.rules : {};
      linkRules = { site: typeof r.site === 'string' ? r.site : null, pages: r.pages === true, projects: Array.isArray(r.projects) ? r.projects : [] };
      list.querySelectorAll('.body').forEach(ticketed);
    } else if (m.type === 'init') {
      info = m;
      showChat(m.chat === true); sayChat(''); chatLink.title = askTip(m.kind);
      title.textContent = m.title;
      members.textContent = (m.members || []).join(', ');
      vscode.setState({ ref: m.ref });
      d.title = m.title;
    } else if (m.type === 'chat') {
      showChat(m.chat === true);
    } else if (m.type === 'chatNote') {
      if (typeof m.text === 'string') sayChat(m.text);
    } else if (m.type === 'header') {
      title.textContent = m.title; d.title = m.title;
      members.textContent = (m.members || []).join(', ');
      people = (m.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    } else if (m.type === 'error') {
      let e2 = d.querySelector('.load-error');
      if (!e2) { e2 = el('div', 'load-error'); header.after(e2); }
      e2.textContent = m.text;
    } else if (m.type === 'messages') {
      const le = d.querySelector('.load-error'); if (le) le.remove();
      if (m.reset) { list.replaceChildren(); byId.clear(); }
      if ('more' in m) more = !!m.more;
      put(m.messages || [], 'append');
      if (m.reset) list.scrollTop = list.scrollHeight;
    } else if (m.type === 'older') {
      loadingOlder = false; more = !!m.more;
      put(m.messages || [], 'prepend');
    } else if (m.type === 'media') {
      const key = [m.replyTo || '', m.id, m.kind, m.index].join('/');
      got.set(key, m);
      for (const slot of d.querySelectorAll('.media')) if (slot.dataset.key === key) drawMedia(slot, m);
    }
  });

  // ---- sending
  const escapeHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
  let pendingSeq = 0, canSend = false, readOnly = false;
  // ---- @mentions: the chat's other members, offered after @; what was picked rides along with the message
  let people = [];
  const picksOf = new WeakMap();   // textarea -> [{ name, userId }]
  let popup = null;                // { ta, start, items, sel, node }
  function closePopup() { if (popup) { popup.node.remove(); popup = null; } }
  function drawPopup() {
    popup.node.replaceChildren(...popup.items.map((p, i) => {
      const row = el('div', 'person' + (i === popup.sel ? ' selected' : ''), p.name);
      row.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      return row;
    }));
  }
  /** After each keystroke: is the caret just after "@something" that matches a member? */
  function lookForMention(ta) {
    if (!people.length) return closePopup();
    const before = ta.value.slice(0, ta.selectionStart);
    const m = /(^|\s)@([^@\n]{0,40})$/.exec(before);
    const items = m ? people.filter((p) => p.name.toLowerCase().includes(m[2].toLowerCase())) : [];
    if (!items.length) return closePopup();
    if (!popup || popup.ta !== ta) { closePopup(); popup = { ta, node: el('div', 'mention-list') }; ta.after(popup.node); }
    popup.start = before.length - m[2].length - 1; popup.items = items; popup.sel = 0;
    drawPopup();
  }
  function pick(i) {
    const { ta, start } = popup, person = popup.items[i];
    const end = ta.selectionStart, text = '@' + person.name + ' ';
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    ta.selectionStart = ta.selectionEnd = start + text.length;
    const picks = picksOf.get(ta) || []; picks.push({ name: person.name, userId: person.id }); picksOf.set(ta, picks);
    closePopup(); ta.focus();
  }
  /** Picked names still in the text, once each. */
  function mentionsIn(ta, text) {
    const seen = new Set();
    return (picksOf.get(ta) || []).filter((p) => text.includes('@' + p.name) && !seen.has(p.userId) && seen.add(p.userId));
  }
  const pendingText = new Map();   // pendingId -> { text, target, mentions, quote }
  const quoteOf = new WeakMap();   // quote card in a box -> the quote

  // the host keeps one conversation tab per kind, closing clean ones; typed, unsent text in any box keeps this tab open.
  // A message already sent reaches Teams and comes back on reopen, so only what is still being typed holds the tab.
  let reportedDirty = false;
  function reportDirty() {
    const dirty = [...d.querySelectorAll('textarea')].some((t) => t.value.trim() !== '');
    if (dirty !== reportedDirty) { reportedDirty = dirty; vscode.postMessage({ type: 'dirty', on: dirty }); }
  }

  function sendNow(pendingId) {
    const p = pendingText.get(pendingId);
    vscode.postMessage(Object.assign({ type: 'send', text: p.text, pendingId, mentions: p.mentions || [] }, p.quote ? { quoteId: p.quote.id } : {}, p.target ? { target: p.target } : {}));
  }
  /** Shows the message at once, pending, and asks the host to send it. `target` names a channel post to reply to. */
  function submit(textarea, target, where) {
    const text = textarea.value;
    if (!text.trim()) return;
    const mentions = mentionsIn(textarea, text);
    const card = textarea.previousElementSibling;
    const quote = card && card.classList.contains('quote') ? quoteOf.get(card) : undefined;
    if (quote) card.remove();
    textarea.value = ''; picksOf.delete(textarea); closePopup(); reportDirty();
    const pendingId = 'pending-' + Date.now() + '-' + (++pendingSeq);
    pendingText.set(pendingId, { text, target, mentions, quote });
    const node = messageEl(Object.assign({ id: pendingId, from: '', mine: true, pending: true, time: new Date().toISOString(), html: escapeHtml(text), reactions: [], attachments: [] }, quote ? { quote } : {}));
    byId.set(pendingId, node);
    (typeof where === 'function' ? where() : where || list).append(node);
    if (!where) list.scrollTop = list.scrollHeight;
    sendNow(pendingId);
  }
  function composerBox(target, where, placeholder) {
    const ta = el('textarea'); ta.rows = 1; ta.placeholder = placeholder || 'Type a message'; ta.disabled = !canSend || readOnly;
    ta.addEventListener('input', () => { lookForMention(ta); reportDirty(); });
    ta.addEventListener('blur', () => { if (popup && popup.ta === ta) closePopup(); });
    ta.addEventListener('keydown', (e) => {
      if (popup && popup.ta === ta) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); popup.sel = (popup.sel + (e.key === 'ArrowDown' ? 1 : -1) + popup.items.length) % popup.items.length; drawPopup(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(popup.sel); return; }
        if (e.key === 'Escape') { e.preventDefault(); closePopup(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(ta, target, where); }
    });
    return ta;
  }
  const mainBox = composerBox(null, null);
  composer.append(mainBox);

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'init') {
      canSend = !!m.canSend;
      people = (m.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
      mainBox.placeholder = m.kind === 'channel' ? 'Start a new post' : 'Type a message';
      for (const t of d.querySelectorAll('textarea')) t.disabled = !canSend || readOnly;
    }
    else if (m.type === 'sent') {
      const old = byId.get(m.pendingId);
      const target = (pendingText.get(m.pendingId) || {}).target;
      byId.delete(m.pendingId); pendingText.delete(m.pendingId);
      if (!old) return;
      const post = target && views.get(target.postId);
      if (post) {   // a reply: its card is redrawn from the post's view, with the reply added
        old.remove();
        const replies = post.replies || [];
        put([replies.some((r) => r.id === m.message.id) ? post : Object.assign({}, post, { replies: replies.concat([m.message]) })], 'replace');
        return;
      }
      if (byId.has(m.message.id)) { old.remove(); return; }
      views.set(m.message.id, m.message);
      const node = nodeFor(m.message);
      byId.set(m.message.id, node);
      old.replaceWith(node);
    } else if (m.type === 'failed') {
      const box = byId.get(m.pendingId);
      if (!box) return;
      if (m.forbidden && info && info.kind === 'channel') {
        readOnly = true;
        for (const t of d.querySelectorAll('textarea')) t.disabled = true;
        if (!composer.querySelector('.readonly')) composer.prepend(el('div', 'readonly', 'Teams refused posting here (403).'));
      }
      const err = el('div', 'error', m.error || 'Not sent');
      if (m.retryable !== false) {
        const retry = el('button', 'retry', 'Retry');
        retry.addEventListener('click', () => { err.remove(); sendNow(m.pendingId); });
        err.append(retry);
      }
      box.append(err);
    }
  });

  // ---- reactions. A click shows the change at once and asks the host, whose answer (the message as Teams now has it)
  // replaces the guess; a refusal comes back as the message unchanged, plus a note.
  const QUICK = ['👍', '❤️', '😆', '😮', '😢', '😡'];
  const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
  const RECENT_MAX = 16;
  const reactionsOf = new WeakMap();   // .msg -> [{ emoji, count, who, mine }]
  let prefs = { recent: [], tone: '' };

  function drawReactions(box) {
    const list = reactionsOf.get(box) || [];
    let r = box.querySelector(':scope > .reactions');
    if (!list.length) { if (r) r.remove(); return; }
    if (!r) { r = el('div', 'reactions'); const bar = box.querySelector(':scope > .react-bar'); if (bar) bar.before(r); else box.append(r); }
    r.replaceChildren(...list.map((x) => {
      const chip = el('button', 'reaction' + (x.mine ? ' mine' : ''), `${x.emoji} ${x.count}`);
      if (x.who) chip.title = x.who;   // who reacted, on hover
      chip.addEventListener('click', () => react(box, x.emoji));
      return chip;
    }));
  }
  /** Mine on, or off if it is mine already. */
  function react(box, emoji) {
    const list = reactionsOf.get(box) || [];
    const x = list.find((y) => y.emoji === emoji);
    const on = !(x && x.mine);
    if (x) { x.count += on ? 1 : -1; x.mine = on; } else list.push({ emoji, count: 1, who: 'You', mine: true });
    reactionsOf.set(box, list.filter((y) => y.count > 0));
    drawReactions(box);
    vscode.postMessage(Object.assign({ type: 'react', id: box.dataset.id }, box.dataset.replyTo ? { replyTo: box.dataset.replyTo } : {}, { emoji, on }));
  }
  function reactBar(box) {
    const bar = el('div', 'react-bar');
    for (const e of QUICK) {
      const b = el('button', 'quick', e); b.title = 'React ' + e;
      b.addEventListener('click', () => react(box, e));
      bar.append(b);
    }
    const more = el('button', 'add', '+'); more.title = 'More reactions';
    more.addEventListener('click', (ev) => { ev.stopPropagation(); openPicker(box, more); });
    bar.append(more);
    // a message's Ask: the conversation's Claude chat, a line naming this message in its box (the host words it). A
    // word, not an emoji: the bar's emoji are reactions
    const channel = info && info.kind === 'channel';
    const ask = el('button', 'ask', 'Ask'); ask.hidden = !canAsk;
    ask.title = channel ? `Ask about this ${box.dataset.replyTo ? 'reply' : 'post'} in this channel's Claude chat` : "Ask about this message in this conversation's Claude chat";
    ask.addEventListener('click', (ev) => { ev.stopPropagation(); closeMenu(); closePicker(); vscode.postMessage(withReply('askMessage', box)); });
    bar.append(ask);
    const opts = el('button', 'more-options', '⋯'); opts.title = 'More options';
    opts.addEventListener('click', (ev) => { ev.stopPropagation(); openMenu(box, opts); });
    bar.append(opts);
    return bar;
  }

  // the picker: every emoji, built on first use from emoji-data.js
  let emojiGroups = null, picker = null;
  function groups() {
    if (emojiGroups) return emojiGroups;
    emojiGroups = (window.CHIRP_EMOJI || []).map(([name, items]) => [name, items.split('|').map((it) => {
      const i = it.indexOf(' '), tok = it.slice(0, i);
      const toned = tok.endsWith('~');
      return { emoji: toned ? tok.slice(0, -1) : tok, toned, name: it.slice(i + 1) };
    })]);
    return emojiGroups;
  }
  const withTone = (x) => (x.toned && prefs.tone ? x.emoji.replace(/\uFE0F/g, '') + prefs.tone : x.emoji);
  /** Below the button when it fits, else above it, always inside the window. */
  function placeBy(node, from, W, H) {
    const r = from.getBoundingClientRect(), vw = window.innerWidth || 800, vh = window.innerHeight || 600, M = 4;
    node.style.left = Math.max(M, Math.min(r.right - W, vw - W - M)) + 'px';
    node.style.top = (r.bottom + M + H <= vh - M ? r.bottom + M : Math.max(M, Math.min(r.top - M - H, vh - H - M))) + 'px';
  }
  function closePicker() { if (picker) { picker.node.remove(); picker = null; } }
  function choose(box, emoji) {
    closePicker();
    prefs = { recent: [emoji].concat(prefs.recent.filter((e) => e !== emoji)).slice(0, RECENT_MAX), tone: prefs.tone };
    vscode.postMessage({ type: 'emojiPrefs', recent: prefs.recent, tone: prefs.tone });
    const x = (reactionsOf.get(box) || []).find((y) => y.emoji === emoji);
    if (!(x && x.mine)) react(box, emoji);
  }
  function openPicker(box, from) {
    closePicker(); closeMenu();
    const node = el('div', 'emoji-picker');
    const search = el('input', 'search'); search.placeholder = 'Search emoji';
    const tones = el('div', 'tones');
    const recent = el('div', 'recent');
    const grid = el('div', 'grid');
    const cells = [];
    const button = (emoji, title) => { const b = el('button', null, emoji); if (title) b.title = title; b.addEventListener('click', () => choose(box, b.textContent)); return b; };
    TONES.forEach((t, i) => {
      const b = el('button', t === prefs.tone ? 'on' : '', t ? '\u{270B}' + t : '\u{270B}');
      b.title = ['Default', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'][i] + ' skin tone';
      b.addEventListener('click', () => {
        prefs = { recent: prefs.recent, tone: t };
        tones.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j === i));
        for (const c of cells) c.node.textContent = withTone(c.x);
        vscode.postMessage({ type: 'emojiPrefs', recent: prefs.recent, tone: prefs.tone });
      });
      tones.append(b);
    });
    recent.append(...prefs.recent.map((e) => button(e)));
    if (!prefs.recent.length) recent.hidden = true;
    for (const [name, items] of groups()) {
      const head = el('div', 'group', name);
      grid.append(head);
      const heads = { node: head, cells: [] };
      for (const x of items) { const c = { x, node: button(withTone(x), x.name), head: heads }; cells.push(c); heads.cells.push(c); grid.append(c.node); }
    }
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      recent.hidden = !!q || !prefs.recent.length;
      for (const c of cells) c.node.hidden = !!q && !c.x.name.includes(q);
      for (const h of new Set(cells.map((c) => c.head))) h.node.hidden = h.cells.every((c) => c.node.hidden);
    });
    node.append(search, tones, recent, grid);
    d.body.append(node);
    placeBy(node, from, 320, 330);
    picker = { node, box };
    search.focus();
  }
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picker) { e.preventDefault(); closePicker(); } });
  d.addEventListener('mousedown', (e) => { if (picker && !picker.node.contains(e.target)) closePicker(); });
  list.addEventListener('scroll', () => closePicker());

  // the More options menu: Copy link, Delete
  let menu = null, deleteOff = null;   // deleteOff: why Delete is off, once the host has said
  const withReply = (type, box) => Object.assign({ type, id: box.dataset.id }, box.dataset.replyTo ? { replyTo: box.dataset.replyTo } : {});
  /** The box a quote of this message goes in, if it can send: the chat's, or the reply box of the post. */
  function quoteBox(box) {
    let ta;
    if (info && info.kind === 'channel') {
      const card = box.closest('.card');
      ta = card && card.querySelector(':scope > .reply textarea');
    } else ta = mainBox;
    return ta && !ta.disabled ? ta : null;
  }
  /**
   * A message's text for a quote card, read as the host reads it for a quote's preview: a <br>, or the end of a
   * paragraph, div, list item or blockquote, parts its lines, and the older Reply blockquote is left out, as the host's
   * textWithoutQuote leaves it. The changes are made to an inert copy, and only text comes out.
   */
  function quoteText(html) {
    const src = inert(html);
    for (const q of src.querySelectorAll('blockquote')) if (/^http:\/\/schema\.skype\.com\/Reply$/i.test(q.getAttribute('itemtype') || '')) q.remove();
    for (const br of src.querySelectorAll('br')) br.replaceWith('\n');
    for (const x of src.querySelectorAll('p, div, li, blockquote')) x.append('\n');
    return rebuild(src).textContent;
  }
  function quoteInto(ta, v) {
    const old = ta.previousElementSibling;
    if (old && old.classList.contains('quote')) old.remove();
    const q = { id: v.id, from: v.from || '', time: v.time || '', text: cut(quoteText(v.html)) };
    const card = quoteCard(q, () => ta.focus());
    quoteOf.set(card, q);
    ta.before(card);
    ta.focus();
  }
  function menuItems(box) {
    const v = viewFor(box.dataset.id, box.dataset.replyTo) || {};
    const items = [];
    const target = quoteBox(box);
    if (target) items.push({ label: 'Reply with quote', run: () => quoteInto(target, v) });
    if (v.link) items.push({ label: 'Copy link', run: () => vscode.postMessage(withReply('copyLink', box)) });
    if (v.mine) {
      items.push({
        label: 'Delete', danger: true, disabled: !!deleteOff, title: deleteOff || undefined,
        run: () => {
          update(box.dataset.id, box.dataset.replyTo, (x) => { Object.assign(x, { deleted: true, restoring: false, html: '', subject: '', reactions: [], attachments: [] }); delete x.quote; });
          vscode.postMessage(withReply('delete', box));
        },
      });
    }
    return items;
  }
  function closeMenu() {
    if (!menu) return;
    menu.node.remove(); d.removeEventListener('keydown', menu.onKey, true); menu = null;
  }
  function selectItem(i) { menu.sel = i; menu.nodes.forEach((n, j) => n.classList.toggle('selected', j === i)); }
  function openMenu(box, from) {
    closeMenu(); closePicker();
    const items = menuItems(box);
    if (!items.length) return;
    const node = el('div', 'menu');
    const nodes = items.map((it) => {
      const b = el('button', 'item' + (it.danger ? ' danger' : ''), it.label);
      if (it.disabled) b.disabled = true;
      if (it.title) b.title = it.title;
      b.addEventListener('click', () => { closeMenu(); it.run(); });
      node.append(b);
      return b;
    });
    const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
    const onKey = (e) => {
      if (e.key === 'Escape') closeMenu();
      else if (e.key === 'Enter') { const it = items[menu.sel]; closeMenu(); if (it && !it.disabled) it.run(); }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && enabled.length) {
        const at = enabled.indexOf(menu.sel), step = e.key === 'ArrowDown' ? 1 : -1;
        selectItem(enabled[(at + step + enabled.length) % enabled.length]);
      } else return;
      e.preventDefault(); e.stopPropagation();
    };
    d.addEventListener('keydown', onKey, true);
    d.body.append(node);
    placeBy(node, from, 200, 8 + 28 * items.length);
    menu = { node, nodes, onKey, sel: -1 };
    if (enabled.length) selectItem(enabled[0]);
  }
  d.addEventListener('mousedown', (e) => { if (menu && !menu.node.contains(e.target)) closeMenu(); });
  list.addEventListener('scroll', () => closeMenu());

  /** A note on a message, for 8 s: an error, or a notice (the host's word after a message's Ask), one at a time. */
  function note(id, text, cls = 'error') {
    const box = [...d.querySelectorAll('.msg')].find((x) => x.dataset.id === id);
    if (!box) return;
    if (cls === 'notice') for (const old of box.querySelectorAll(':scope > .notice')) old.remove();
    const n = el('div', cls, text);
    box.append(n);
    setTimeout(() => n.remove(), 8000);
  }

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'init' && m.emoji) prefs = { recent: Array.isArray(m.emoji.recent) ? m.emoji.recent.slice(0, RECENT_MAX) : [], tone: TONES.includes(m.emoji.tone) ? m.emoji.tone : '' };
    else if (m.type === 'reactFailed') {
      note(m.id, m.error || 'The reaction was not saved');
    } else if (m.type === 'note') note(m.id, m.text);
    else if (m.type === 'notice') note(m.id, m.text, 'notice');
    else if (m.type === 'deleteOff') deleteOff = m.reason || 'Delete is not available.';
    else if (m.type === 'copied') {
      const meta = [...d.querySelectorAll('.msg')].find((x) => x.dataset.id === m.id);
      const at = meta && meta.querySelector(':scope > .meta');
      if (!at) return;
      const done = el('span', 'copied', 'Link copied');
      at.append(done);
      setTimeout(() => done.remove(), 2000);
    }
  });

  window.chirp = { vscode, info: () => info, put, composer, el, composerBox, mainBox };
  vscode.postMessage({ type: 'ready' });
})();
