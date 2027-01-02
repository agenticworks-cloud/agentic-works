// A chirp conversation tab: a chat's messages, or a channel's posts with their replies. Message bodies are Teams HTML,
// rebuilt here through an allowlist; everything else is set with textContent.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const CLAMP_LINES = 6;
  const ALLOWED = new Set(['p', 'br', 'b', 'i', 'u', 's', 'strong', 'em', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'span', 'div', 'at',
    'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']);
  const CELLS_MOST = 1000;   // a merged cell covers this many columns or rows at most
  const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math']);

  // the Jira part's link rules, from the host (note 411)
  let linkRules = { site: null, pages: false, projects: [] };
  const ticketed = (node) => jiraLinks.linkTicketKeys(node, linkRules.projects, d, (key) => vscode.postMessage({ type: 'openTicket', key }));
  jiraLinks.takeJiraClicks(d, () => linkRules, (x) => vscode.postMessage(x));

  let info = null, more = false, loadingOlder = false;
  const byId = new Map();

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const header = el('div', 'header');
  const title = el('div', 'title'), members = el('div', 'members');
  // the other person's status, in a chat of two (note 331): the dot and its words
  const status = el('div', 'person-status'), statusDot = el('span'), statusText = el('span'); status.hidden = true;
  status.append(statusDot, statusText);
  const titleLine = el('div', 'title-line'); titleLine.append(title, status);
  const showStatus = (s) => { status.hidden = !s; statusDot.className = s ? `status-dot ${s.kind}` : ''; statusText.textContent = s ? s.text : ''; };
  header.append(titleLine, members);
  const list = el('div', 'messages');
  const composer = el('div', 'composer');
  // ---- Open chat: the page's last line, when Perch can open the conversation's chat (design note 224) ----
  const chatLink = el('a', 'link');
  chatIcon.draw(chatLink, null);   // the icon a new chat would open with (Sean, 2026-12-28), once the host says it (chatIcon.js)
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
  // A finger can't hover (note 101, Buttons a finger can reach): a tap on a message shows its hover bar as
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
  /** Teams HTML as safe DOM: allowlisted tags only, no attributes but an https href and a cell's
   * colspan and rowspan, mentions as span.mention, a table in a box of its own (it scrolls when it is wide); a pasted
   * image whose src is one of `images` (the host's list) is a slot for it (see watchMedia), else text. */
  const sanitize = (html, images) => rebuild(inert(html), images);
  /** An inert copy of Teams HTML (see inert) rebuilt as sanitize says. */
  function rebuild(src, images) {
    const frag = d.createDocumentFragment();
    (function walk(from, to) {
      for (const n of [...from.childNodes]) {
        if (n.nodeType === 3) {
          // Teams puts a line break between a table's tags, no line of the message (body counts those)
          if (n.textContent.trim() || !/^(TABLE|THEAD|TBODY|TFOOT|TR)$/.test(to.tagName)) to.append(d.createTextNode(n.textContent));
          continue;
        }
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
        if (tag === 'td' || tag === 'th') {
          for (const a of ['colspan', 'rowspan']) { const v = parseInt(n.getAttribute(a), 10); if (v > 0) out.setAttribute(a, String(Math.min(v, CELLS_MOST))); }
        }
        walk(n, out);
        if (tag === 'table') { const box = el('div', 'table'); box.append(out); to.append(box); } else to.append(out);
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
    // so VS Code never sees it. And its projects' ticket keys in the text become links, which open there (note 411).
    ticketed(b);
    const lines = (b.textContent.match(/\n/g) || []).length + b.querySelectorAll('br, p, li, div:not(.table), tr').length;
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
    if (m.pending) for (const bar of box.querySelectorAll('.media-actions')) bar.remove();   // the host has no such message
    if (!m.pending) {
      reactionsOf.set(box, (m.reactions || []).map((x) => Object.assign({}, x)));
      drawReactions(box);
      box.append(reactBar(box));
    }
    return box;
  }

  // ---- images and files (design 310, "Images and files"). The page asks the host for each as it scrolls into view,
  // naming it only by its message and index; the host fetches it and answers with a data URI or a card, kept here so a
  // redrawn message shows it at once.
  const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]*$/;
  const got = new Map(), asked = new Set();
  const slotOf = new WeakMap();   // .media -> { id, replyTo, kind, index }
  const io = typeof window.IntersectionObserver === 'function'
    ? new window.IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) ask(e.target); }, { root: list, rootMargin: '200px' })
    : null;
  const withReplyTo = (x) => (x.replyTo ? { replyTo: x.replyTo } : {});
  /** What an image or a file is kept under in `got`. */
  const mediaKey = ({ id, replyTo, kind, index }) => [replyTo || '', id, kind, index].join('/');
  function watchMedia(slot, id, replyTo) {
    const x = { id, replyTo, kind: slot.dataset.kind, index: Number(slot.dataset.index) };
    slotOf.set(slot, x);
    slot.dataset.key = mediaKey(x);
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
    // redrawn in place: the reply box isn't touched, so he goes on typing in it, and any pending replies are kept
    const card = into || el('div', 'card');
    const pending = [...card.querySelectorAll('.replies .msg.pending')];
    let reply = card.querySelector(':scope > .reply');
    for (const x of [...card.children]) if (x !== reply) x.remove();
    card.dataset.id = p.id;
    const post = messageEl(p); post.classList.add('post');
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
    card.prepend(post, replies);
    if (!reply) { reply = el('div', 'reply'); card.append(reply); composerBox(reply, 'Reply', p.id); }
    return card;
  }
  /** The card of a post he has replied to. One not loaded gets a card ahead of time (`early`), at the top: it says which
   *  post it is until that comes, and goes to its place once the older posts do (put). */
  function cardOf(post) {
    if (!byId.has(post.id)) {
      const card = el('div', 'card early'), reply = el('div', 'reply');
      card.dataset.id = post.id;
      card.append(quoteCard(post), el('div', 'replies'), reply);
      composerBox(reply, 'Reply', post.id);
      byId.set(post.id, card);
      list.prepend(card);
    }
    return byId.get(post.id);
  }
  const nodeFor = (m) => (info && info.kind === 'channel' ? cardEl(m) : messageEl(m));

  const atBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  /** The list's end in view, and again as each image in `last`, what was just added to it, gets its height. */
  function toEnd(last) {
    const go = () => { list.scrollTop = list.scrollHeight; };
    go();
    for (const img of last.querySelectorAll('img.inline')) img.addEventListener('load', go, { once: true });
  }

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
    const before = list.scrollHeight, typing = d.activeElement;
    const fresh = [];
    let stays = null;   // the box in a card whose post is among older ones, and where it was: the topmost of them
    for (const m of messages) {
      views.set(m.id, m);
      const old = byId.get(m.id);
      if (old && old.isConnected && info && info.kind === 'channel' && old.classList.contains('card')) {
        if (where === 'prepend' && old.classList.contains('early')) {   // it goes to its place among them
          const box = old.querySelector(':scope > .reply'), { top } = box.getBoundingClientRect();
          if (!stays || top < stays.top) stays = { box, top };
          fresh.push(old);
        }
        cardEl(m, old);
        continue;
      }
      const node = nodeFor(m);
      byId.set(m.id, node);
      if (old) old.replaceWith(node); else fresh.push(node);
    }
    if (where === 'prepend') {   // what he is looking at stays where it is: the first one there, or that box
      list.prepend(...fresh);
      list.scrollTop += stays ? stays.box.getBoundingClientRect().top - stays.top : list.scrollHeight - before;
    } else { list.append(...fresh); if (stick) list.scrollTop = list.scrollHeight; }
    if (typing !== d.activeElement) typing.focus({ preventScroll: true });   // a card moved loses it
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
    } else if (m.type === 'chatIcon') {
      chatIcon.draw(chatLink, m.icon);
    } else if (m.type === 'init') {
      info = m;
      showChat(m.chat === true); sayChat(''); chatLink.title = askTip(m.kind);
      title.textContent = m.title;
      members.textContent = (m.members || []).join(', ');
      showStatus(m.status);
      ({ ref, me } = m); save();
      d.title = m.title;
    } else if (m.type === 'typed') {
      vscode.postMessage({ type: 'typed', typed: kept.typed() });
    } else if (m.type === 'chat') {
      showChat(m.chat === true);
    } else if (m.type === 'chatNote') {
      if (typeof m.text === 'string') sayChat(m.text);
    } else if (m.type === 'header') {
      title.textContent = m.title; d.title = m.title;
      showStatus(m.status);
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
      if (m.reset) drawKept();
    } else if (m.type === 'older') {
      loadingOlder = false; more = !!m.more;
      put(m.messages || [], 'prepend');
    } else if (m.type === 'media') {
      const key = mediaKey(m);
      got.set(key, m);
      for (const slot of d.querySelectorAll('.media')) if (slot.dataset.key === key) drawMedia(slot, m);
    }
  });

  // ---- sending
  const escapeHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
  let pendingSeq = 0, canSend = false, readOnly = false;
  // ---- what he typed, and what he sent and has no answer to, kept as it changes (keptPage.js): the page that comes back
  // after a reload, or once the extensions have restarted, has it again (design 310, "After a reload")
  const hasTyped = ({ text, images = [] }) => text.trim() !== '' || images.length > 0;
  const kept = self.keepPage(vscode, ({ boxes = [], outs = [] }) => boxes.some(hasTyped) || outs.length > 0);
  const prior = { ref: null, boxes: [], outs: [], ...kept.state };
  let { ref, me } = prior;   // the conversation, and who types here: the host doesn't bring back what someone else typed
  // each box with something in it, by the post it is under ('' the conversation's own), the one he typed in last at the
  // end: { text, picks, quote?, images?, post? }. A quote, or a post, is { id, from, time, text }; for an image, see below
  const boxes = new Map(prior.boxes.map((b) => [b.post ? b.post.id : '', b]));
  const outs = new Map(prior.outs.map((x) => [x.pendingId, x]));   // { pendingId, at, text, mentions, quote?, images?, post? }, `at` when he sent it
  const stuck = new Set(outs.keys());   // those with no answer on its way here: they failed, or a page before this one sent them
  const posts = new Map([...prior.boxes, ...prior.outs].filter((x) => x.post).map(({ post }) => [post.id, post]));
  /** A box or a message as it is kept: of an image its size alone, as a window has room for about 5 MB in all. */
  const asKept = (x) => ({ ...x, ...(x.images ? { images: x.images.map(({ size }) => ({ size })) } : {}) });
  function save() {
    kept.keep({ ref, me, ...(boxes.size ? { boxes: [...boxes.values()].map(asKept) } : {}), ...(outs.size ? { outs: [...outs.values()].map(asKept) } : {}) });
    reportDirty();
  }
  /** A message as a quote of it has it, or a card for a post not loaded. */
  const inShort = (v) => ({ id: v.id, from: v.from || '', time: v.time || '', text: cut(quoteText(v.html)) });
  /** The post a box is under, as it was when he first typed there; nothing for the conversation's own. */
  function postOf(ta) {
    const { postId } = ta.dataset;
    if (postId && !posts.has(postId)) posts.set(postId, inShort(views.get(postId)));
    return posts.get(postId);
  }
  /** What a box holds now is kept: nothing of a blank one with no quote and no image. */
  function hold(ta, images = imagesIn(ta)) {
    const text = ta.value, quote = quoteIn(ta), post = postOf(ta), id = post ? post.id : '';
    boxes.delete(id);
    if (hasTyped({ text, images }) || quote) boxes.set(id, { text, picks: picksOf.get(ta) || [], ...(quote ? { quote } : {}), ...(images.length ? { images } : {}), ...(post ? { post } : {}) });
    save();
  }
  // ---- images he pastes into a box (design 310, "An image he pastes"), shown above it until they go with its message.
  // Each is { type, data (base64), width, height, size (bytes) }. While it is read it is { size, reading }, `reading` a
  // promise of whether it could be; after a reload { size } is all that is left of it, and he is asked to paste it again.
  const ROOM = 4e6;   // characters of data in a message: Teams takes 4,194,304 bytes of it all, its text and the rest too
  const imagesIn = (ta) => (boxes.get(ta.dataset.postId) || {}).images || [];
  const isLost = (x) => !x.data && !x.reading;
  const uriOf = ({ type, data }) => `data:${type};base64,${data}`;
  /** `images` are the box's from now on; `note`, a word under them on one that couldn't be taken, or sent. The room they take
   *  is the list's, whose end stays in view if it was. */
  function putImages(ta, images, note) {
    const stick = atBottom();
    hold(ta, images); drawImages(ta, note);
    if (stick) list.scrollTop = list.scrollHeight;
  }
  function drawImages(ta, note) {
    const row = ta.parentElement.querySelector(':scope > .pasted');
    row.replaceChildren(...imagesIn(ta).map((x) => {
      const tile = el('span', 'pasted-image');
      if (x.data) { const img = el('img'); img.src = uriOf(x); img.alt = ''; tile.append(img); }
      else tile.append(el('span', '', x.reading ? '…' : 'Image not kept: paste it again'));
      const drop = el('button', 'drop', '\u00D7'); drop.title = 'Remove image';
      drop.addEventListener('click', () => { putImages(ta, imagesIn(ta).filter((y) => y !== x)); ta.focus(); });
      tile.append(drop);
      return tile;
    }), ...(note ? [el('div', 'note', note)] : []));
    row.hidden = !row.firstChild;
  }
  let reads = Promise.resolve();   // one after another: each image has the room that those before it leave
  function pasteFiles(ta, files) {
    for (const file of files) {
      const image = { size: file.size }, images = imagesIn(ta), again = images.findIndex(isLost);
      image.reading = reads = reads.then(async () => {
        let read = [], why;
        try { read = [await self.readImage(file, ROOM - imagesIn(ta).reduce((n, { data = '' }) => n + data.length, 0))]; } catch (e) { why = e.message; }
        if (!imagesIn(ta).includes(image)) return false;   // he has removed it
        putImages(ta, imagesIn(ta).flatMap((x) => (x === image ? read : [x])), why);
        return !why;
      });
      putImages(ta, again < 0 ? [...images, image] : images.map((x, i) => (i === again ? image : x)));
    }
  }
  /** Drawn as the conversation loads: his messages with no answer yet, the host asked after each that has none on its way
   *  here, and a card for each post not loaded that he was replying to. The last of them under a post is brought in view. */
  function drawKept() {
    let last = null;
    for (const out of outs.values()) {
      const node = drawOut(out);
      if (out.post) last = node;
      const { images } = asKept(out);
      if (stuck.has(out.pendingId)) vscode.postMessage({ type: 'look', pendingId: out.pendingId, text: out.text, ago: Date.now() - out.at, ...(images ? { images } : {}), ...targetOf(out) });
    }
    for (const { post } of boxes.values()) if (post) last = cardOf(post).querySelector(':scope > .reply textarea');
    list.scrollTop = list.scrollHeight;
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'center' });
  }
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
    picksOf.set(ta, [...(picksOf.get(ta) || []), { name: person.name, userId: person.id }]);
    closePopup(); hold(ta); ta.focus();
  }
  /** Picked names still in the text, once each. */
  function mentionsIn(ta, text) {
    const seen = new Set();
    return (picksOf.get(ta) || []).filter((p) => text.includes('@' + p.name) && !seen.has(p.userId) && seen.add(p.userId));
  }
  const quoteOf = new WeakMap();   // quote card in a box -> the quote
  /** A box's quote, if it has one: its card is just before the text. */
  const quoteIn = (ta) => quoteOf.get(ta.previousElementSibling);
  function putQuote(ta, q) {
    if (quoteIn(ta)) ta.previousElementSibling.remove();
    const card = quoteCard(q, () => { hold(ta); ta.focus(); });
    quoteOf.set(card, q);
    ta.before(card);
  }

  // The host keeps one conversation tab per kind, closing clean ones; typed, unsent text in any box keeps this tab open,
  // and so does a message with no answer on its way here. One on its way for the first time doesn't: it reaches Teams and
  // comes back on reopen. A page that comes back says how it is in any case.
  let reportedDirty = kept.state ? null : false;
  function reportDirty() {
    const dirty = stuck.size > 0 || [...boxes.values()].some(hasTyped);
    if (dirty !== reportedDirty) { reportedDirty = dirty; vscode.postMessage({ type: 'dirty', on: dirty }); }
  }

  /** The channel post a message is a reply to, as the host is told it. */
  const targetOf = ({ post }) => (post ? { target: { postId: post.id } } : {});
  function sendNow(out) {
    vscode.postMessage({ type: 'send', text: out.text, pendingId: out.pendingId, mentions: out.mentions, ...(out.quote ? { quoteId: out.quote.id } : {}), ...(out.images ? { images: out.images } : {}), ...targetOf(out) });
  }
  /** A message of his with no answer yet, last in the list, or among the replies of the post it is a reply to. */
  function drawOut({ pendingId, at, text, quote, images = [], post }) {
    // its images as a message of Teams' has them, but the page has each already, except one lost over a reload: `[image]`
    images.forEach((x, index) => { if (x.data) got.set(mediaKey({ id: pendingId, kind: 'image', index }), { image: uriOf(x) }); });
    const html = [escapeHtml(text), ...images.map((_, i) => `<img src="${i}">`)].filter(Boolean).join('<br>');
    const node = messageEl({ id: pendingId, from: '', mine: true, pending: true, time: new Date(at).toISOString(), html, images: images.map((x, i) => x.data && String(i)), quote });
    byId.set(pendingId, node);
    (post ? cardOf(post).querySelector(':scope > .replies') : list).append(node);
    return node;
  }
  /** Shows the message at once, pending, and asks the host to send it: once its images have been read, if all could be. */
  async function submit(ta) {
    while (imagesIn(ta).some((x) => x.reading)) {
      ta.readOnly = true;
      const read = await Promise.all(imagesIn(ta).map((x) => !x.reading || x.reading));
      ta.readOnly = false;
      if (read.includes(false)) return;
    }
    const images = imagesIn(ta), text = ta.value.trim() ? ta.value : '';
    if (!hasTyped({ text, images })) return;
    if (images.some(isLost)) { putImages(ta, images, 'Paste the image again, or remove it, to send this'); return; }
    const at = Date.now(), quote = quoteIn(ta), post = postOf(ta), stick = atBottom();
    const out = { pendingId: `pending-${at}-${++pendingSeq}`, at, text, mentions: mentionsIn(ta, text), ...(quote ? { quote } : {}), ...(images.length ? { images } : {}), ...(post ? { post } : {}) };
    if (quote) ta.previousElementSibling.remove();
    ta.value = ''; picksOf.delete(ta); closePopup();
    outs.set(out.pendingId, out); putImages(ta, []);
    const node = drawOut(out);
    if (!post || stick) toEnd(node);
    sendNow(out);
  }
  /** One that went out keeps its images as the page has them, by its new id: the host needn't fetch them. */
  function keepImages({ pendingId, images = [], post }, { id, images: there = [] }) {
    images.forEach((x, index) => {
      got.delete(mediaKey({ id: pendingId, kind: 'image', index }));
      if (x.data && there.length === images.length) got.set(mediaKey({ id, replyTo: post && post.id, kind: 'image', index }), { image: uriOf(x), open: true });
    });
  }
  /** A box to type in, last in `into`: the conversation's own, or one under a post, for replies to it. What was kept of it
   *  is in it. */
  function composerBox(into, placeholder, postId = '') {
    const ta = el('textarea'); ta.rows = 1; ta.placeholder = placeholder; ta.disabled = !canSend || readOnly;
    ta.dataset.postId = postId;
    into.append(el('div', 'pasted'), ta);
    const held = boxes.get(postId);
    if (held) {
      ta.value = held.text; picksOf.set(ta, held.picks);
      if (held.quote) putQuote(ta, held.quote);
    }
    drawImages(ta);
    ta.addEventListener('input', () => { lookForMention(ta); hold(ta); });
    ta.addEventListener('paste', (e) => {
      const files = self.pastedFiles(e.clipboardData);
      if (!files.length) return;   // text, which the box takes itself
      e.preventDefault(); pasteFiles(ta, files);
    });
    ta.addEventListener('blur', () => { if (popup && popup.ta === ta) closePopup(); });
    ta.addEventListener('keydown', (e) => {
      if (popup && popup.ta === ta) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); popup.sel = (popup.sel + (e.key === 'ArrowDown' ? 1 : -1) + popup.items.length) % popup.items.length; drawPopup(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(popup.sel); return; }
        if (e.key === 'Escape') { e.preventDefault(); closePopup(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(ta); }
    });
    return ta;
  }
  const mainBox = composerBox(composer, 'Type a message');

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'init') {
      canSend = !!m.canSend;
      people = (m.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
      mainBox.placeholder = m.kind === 'channel' ? 'Start a new post' : 'Type a message';
      for (const t of d.querySelectorAll('textarea')) t.disabled = !canSend || readOnly;
    }
    else if (m.type === 'sent') {
      const old = byId.get(m.pendingId), out = outs.get(m.pendingId), stick = atBottom();
      byId.delete(m.pendingId); outs.delete(m.pendingId); stuck.delete(m.pendingId); save();
      if (!old) return;
      keepImages(out, m.message);
      const post = out.post && views.get(out.post.id);
      if (post) {   // a reply: its card is redrawn from the post's view, with the reply added
        old.remove();
        const replies = post.replies || [];
        put([replies.some((r) => r.id === m.message.id) ? post : Object.assign({}, post, { replies: replies.concat([m.message]) })], 'replace');
        if (stick) toEnd(byId.get(post.id));
        return;
      }
      if (out.post) {   // the post isn't loaded: nothing on the message that needs it, such as the hover bar
        const node = messageEl({ ...m.message, pending: true }, out.post.id); node.classList.remove('pending');
        old.replaceWith(node);
        return;
      }
      if (byId.has(m.message.id)) { old.remove(); return; }
      views.set(m.message.id, m.message);
      const node = nodeFor(m.message);
      byId.set(m.message.id, node);
      old.replaceWith(node);
      if (stick) toEnd(node);
    } else if (m.type === 'failed') {
      const box = byId.get(m.pendingId);
      if (!box) return;   // not drawn before the conversation has loaded: asked after then
      stuck.add(m.pendingId); reportDirty();
      for (const x of box.querySelectorAll(':scope > .error')) x.remove();
      if (m.forbidden && info && info.kind === 'channel') {
        readOnly = true;
        for (const t of d.querySelectorAll('textarea')) t.disabled = true;
        if (!composer.querySelector('.readonly')) composer.prepend(el('div', 'readonly', 'Teams refused posting here (403).'));
      }
      const err = el('div', 'error', m.error || 'Not sent'), out = outs.get(m.pendingId);
      const offer = (label, run) => { const b = el('button', 'retry', label); b.addEventListener('click', run); err.append(b); };
      if ((out.images || []).some(isLost)) {
        err.textContent = err.textContent.replace(/\.?$/, ". It can't be sent again: a pasted image isn't kept over a reload.");
        offer('Remove', () => { for (const x of [byId, outs, stuck]) x.delete(m.pendingId); box.remove(); save(); });
      } else if (m.retryable !== false) offer('Retry', () => { err.remove(); sendNow(out); });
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
   * paragraph, div, list item or blockquote, parts its lines, a table is a line a row (html.js' tableText), and the older
   * Reply blockquote is left out, as the host's textWithoutQuote leaves it. The changes are made to an inert copy, and only text comes out.
   */
  function quoteText(html) {
    const src = inert(html);
    for (const q of src.querySelectorAll('blockquote')) if (/^http:\/\/schema\.skype\.com\/Reply$/i.test(q.getAttribute('itemtype') || '')) q.remove();
    for (const br of src.querySelectorAll('br')) br.replaceWith('\n');
    for (const x of src.querySelectorAll('p, div, li, blockquote')) x.append('\n');
    // from the last to the first: a table in a cell is text by the time that cell is read
    for (const row of [...src.querySelectorAll('tr')].reverse()) {
      const cells = [...row.cells].map((x) => rebuild(x).textContent.trim().replace(/\|/g, '\\|'));
      row.replaceWith(cells.some(Boolean) ? `\n| ${cells.join(' | ')} |\n` : '');   // cut makes any blank one space
    }
    for (const x of src.querySelectorAll('table')) { x.before('\n'); x.after('\n'); }
    return rebuild(src).textContent;
  }
  function quoteInto(ta, v) { putQuote(ta, inShort(v)); hold(ta); ta.focus(); }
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
  reportDirty();
  const typed = kept.typed();
  vscode.postMessage({ type: 'ready', ...(typed.length ? { typed } : {}) });
  // whether the keyboard is in this page, which says that he is in the conversation: what VS Code says of its window's
  // focus can be wrong for as long as he stays in it (note 620, "A visit clears the number")
  const tellFocus = (on) => vscode.postMessage({ type: 'focus', on });
  window.addEventListener('focus', () => tellFocus(true));
  window.addEventListener('blur', () => tellFocus(false));
  if (d.hasFocus()) tellFocus(true);
})();
