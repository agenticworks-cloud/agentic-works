// An Email thread tab: the messages of one thread, oldest first. Everything on the page is another person's words (names,
// subjects, bodies), so every node is built with textContent and no message data ever goes through innerHTML; a link
// is an anchor only when its address is https, and its click is the host's to open. Under the messages is the reply
// box: the host decides what a reply answers and who it goes to; the page holds the text, which survives a reload
// through the tab's state, and never offers Send while a reply is out. The Send that is out is kept in that state too,
// and reported to the host when the page loads again, so a reload neither loses it nor offers it to be sent again.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const d = document;
  const NO_TEXT = 'No text to show. Open in Outlook shows it.';
  const CANT_READ = "Couldn't read this thread.";
  const CHECKING = 'Checking whether it went…';
  const NO_REPLY = 'There is no email from a person on this thread to reply to.';
  const NEAR_BOTTOM_PX = 40;
  let shown = false;   // a thread is on the page

  const el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  const title = el('div', 'title');
  const outlook = button('outlook', 'Open in Outlook', () => vscode.postMessage({ type: 'openOutlook' }));
  const clear = button('clear', '✓', () => vscode.postMessage({ type: 'clear' }));
  clear.title = 'Clear: done, or not for me'; clear.setAttribute('aria-label', clear.title); clear.hidden = true;
  const header = el('div', 'header');
  header.append(title, outlook, clear);
  const list = el('div', 'messages');
  const older = el('div', 'older');
  older.append(el('span', null, 'Older emails of this thread are in Outlook.'), button('outlook', 'Open in Outlook', () => vscode.postMessage({ type: 'openOutlook' })));
  older.hidden = true;

  // the reply box: Reply all by default, with a switch to Reply; Ctrl+Enter sends, Enter starts a new line
  const noReply = el('div', 'no-reply');
  noReply.append(el('span', null, NO_REPLY), button('outlook', 'Open in Outlook', () => vscode.postMessage({ type: 'openOutlook' })));
  const replyLine = el('div', 'reply-line');
  const allBox = d.createElement('input'); allBox.type = 'checkbox';
  const switchLabel = el('label', 'reply-switch'); switchLabel.append(allBox, el('span', null, 'Reply all'));
  const text = el('textarea', 'reply-text'); text.rows = 4; text.placeholder = 'Write a reply…';
  const sendBtn = button('send', 'Send', () => submit());
  const retryBtn = button('retry', 'Retry', () => retry());
  const status = el('div', 'reply-status');
  const actions = el('div', 'reply-actions'); actions.append(sendBtn, retryBtn, status);
  const form = el('div', 'reply-form'); form.append(replyLine, switchLabel, text, actions);
  const replyBox = el('div', 'reply'); replyBox.append(noReply, form);
  // Ask (note 117): the footer's, under the reply box, and each message's, shown only while the Agents part's command is
  // there (the host says so with `chat`)
  const askLink = el('a', 'link pill', 'Ask');   // a pill (Sean, 2026-12-10)
  askLink.setAttribute('role', 'button'); askLink.tabIndex = 0;
  askLink.title = "Open this email thread's Claude chat";
  const openChat = () => vscode.postMessage({ type: 'openChat' });
  askLink.addEventListener('click', (e) => { e.preventDefault(); openChat(); });
  askLink.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChat(); } });
  const chatNote = el('span', 'chatnote'); chatNote.hidden = true;   // the host's word on where the chat is
  const askFooter = el('div', 'ask-footer'); askFooter.hidden = true;
  askFooter.append(el('span', 'fill'), chatNote, askLink);
  // Ask shows when the host has said the command is there AND a thread is drawn: a click needs the thread read
  let chatThere = false, canAsk = false;
  const showChat = (on) => {
    if (on !== undefined) chatThere = on;
    canAsk = chatThere && shown; askFooter.hidden = !canAsk;
    for (const b of d.querySelectorAll('.msg > button.ask')) b.hidden = !canAsk;
  };
  // A finger can't hover (note 101, Buttons a finger can reach): a tap on a message shows its Ask as a hover does, until
  // a tap elsewhere, and the thread drawn again keeps it (message). A finger's or a pen's tap, not a mouse's click: its
  // hover shows the Ask. A scroll ends in a pointercancel, with no pointerup, so it changes nothing; a finger dragged
  // where nothing scrolls ends in a pointerup, but one more than TAP_SLOP_PX from where it went down is no tap.
  const TAP_SLOP_PX = 10;
  let tapped = null, down = null;   // the id of the message tapped; where the last pointer went down
  d.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, true);
  d.addEventListener('pointerup', (e) => {
    const from = down; down = null;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP_SLOP_PX) return;
    const box = e.target && e.target.closest ? e.target.closest('.messages .msg') : null;
    const id = box && (e.pointerType === 'touch' || e.pointerType === 'pen' || box.dataset.id === tapped) ? box.dataset.id : null;
    if (id === tapped) return;
    tapped = id;
    for (const x of d.querySelectorAll('.messages .msg')) x.classList.toggle('tapped', x.dataset.id === tapped);
  }, true);
  d.body.append(header, list, replyBox, askFooter);

  // what the page holds across a reload: which thread, whose mailbox it is in (the host brings back only a page of the
  // account the folder keeps then), the unsent text, the switch, and the Send that is out until the host answers it:
  // { pendingId, text, at } (at: when Send was pressed, or when the reply the box took up began)
  const prior = vscode.getState() || {};
  const outOf = (o) => (o && typeof o === 'object' && typeof o.pendingId === 'string' && o.pendingId && typeof o.text === 'string'
    && typeof o.at === 'number' && isFinite(o.at) ? { pendingId: o.pendingId, text: o.text, at: o.at } : null);
  let conversationId = typeof prior.conversationId === 'string' ? prior.conversationId : null;
  let account = typeof prior.account === 'string' && prior.account ? prior.account : null;
  let draft = typeof prior.draft === 'string' ? prior.draft : '';
  let all = prior.all !== false;
  let out = outOf(prior.out);
  let current = null;      // the host's reply: what it answers, the lines
  let busy = !!out;        // a reply is being sent or looked for; one kept across a reload waits for the host's answer
  let retryAt = null;      // the attempt a Retry would ask for
  let reportedDirty = false; // the last word the host had on whether this tab has unsent work (a draft or a reply in flight)
  text.value = out ? out.text : draft;
  function saveState() {
    if (conversationId) vscode.setState(Object.assign({ conversationId, draft, all }, account ? { account } : {}, out ? { out } : {}));
  }
  /** The host names the mailbox with each read, and with a failed one. */
  function keepAccount(t) { if (typeof t.account === 'string' && t.account) account = t.account; }

  function refreshReply() {
    noReply.hidden = !!current; form.hidden = !current;
    if (current) {
      const one = current.one;
      const useAll = one ? all : true;   // his own email: Reply all only
      const v = useAll ? current.all : one;
      allBox.checked = useAll; allBox.disabled = busy || !!out || !one;   // a reply that is out goes as it went
      replyLine.textContent = v.line; replyLine.title = v.title;
    }
    text.disabled = busy; text.readOnly = !!out;
    sendBtn.disabled = busy || !!out || !text.value.trim();
    retryBtn.hidden = retryAt === null; retryBtn.disabled = busy;
    // the host keeps one thread tab per kind, closing clean ones; a typed, unsent draft keeps this tab open. A reply that
    // is out or failed is on record in the store and comes back on reopen, so it is not lost and need not hold the tab.
    const dirty = !out && text.value.trim() !== '';
    if (dirty !== reportedDirty) { reportedDirty = dirty; vscode.postMessage({ type: 'dirty', on: dirty }); }
  }
  function say(message, isError) { status.textContent = message; status.classList.toggle('error', !!isError); }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10); }

  function submit() {
    if (busy || out || !current || !text.value.trim()) return;
    out = { pendingId: newId(), text: text.value, at: Date.now() };   // kept before it is posted: a reload reports it
    busy = true; retryAt = null; say('');
    saveState();
    vscode.postMessage({ type: 'send', text: out.text, all: current.one ? all : true, answering: current.answering, pendingId: out.pendingId });
    refreshReply();
  }
  function retry() {
    if (busy || !out || retryAt === null) return;
    busy = true; say('');
    vscode.postMessage({ type: 'retry', pendingId: out.pendingId, attempt: retryAt });
    refreshReply();
  }
  text.addEventListener('input', () => { draft = text.value; saveState(); refreshReply(); });
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); submit(); }
  });
  allBox.addEventListener('change', () => { all = allBox.checked; saveState(); refreshReply(); });

  // The host's word on a reply, which may be about another window's. It is about this box's reply when it names the Send
  // that is out, or answers it. An empty box, or one holding that very text, takes up a reply that is out, as a tab that
  // opens does; anything else leaves what he is writing alone.
  const norm = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
  const about = (t) => !!out && (t.pendingId === out.pendingId || t.answers === out.pendingId);
  /** The box keeps the reply the word is about: the host may answer a Send with the reply already out in the same words,
   *  which the box then keeps, from when it began. false: another reply, in other words. */
  function hold(t) {
    if (t.pendingId === out.pendingId) return true;
    if (typeof t.pendingId !== 'string' || !t.pendingId || norm(t.text) !== norm(out.text)) return false;
    out = { pendingId: t.pendingId, text: out.text, at: typeof t.startedAt === 'number' ? Math.min(out.at, t.startedAt) : out.at };
    saveState();
    return true;
  }
  function takeUp(t) {
    if (out || typeof t.pendingId !== 'string' || !t.pendingId || typeof t.text !== 'string' || typeof t.startedAt !== 'number') return false;
    if (norm(text.value) !== '' && norm(text.value) !== norm(t.text)) return false;
    out = { pendingId: t.pendingId, text: t.text, at: t.startedAt };
    text.value = t.text;
    saveState();
    return true;
  }
  /** The reply is not out any more and did not go: its text is back in the box, as the draft, and Send works. */
  function end(error) {
    const kept = out ? out.text : text.value;
    out = null; busy = false; retryAt = null;
    text.value = kept; draft = kept;
    say(error, !!error); saveState(); refreshReply();
  }
  function replyChecking(t) {
    if (!(about(t) ? hold(t) : takeUp(t))) return;
    busy = true; retryAt = null; say(CHECKING); refreshReply();
  }
  function replySent(t) {
    if (about(t) ? hold(t) : (!out && typeof t.text === 'string' && (norm(text.value) === '' || norm(text.value) === norm(t.text)))) {
      out = null; busy = false; retryAt = null; text.value = ''; draft = ''; say(''); saveState(); refreshReply();
    } else if (about(t)) end('');   // an answer about another reply: the box is his again
  }
  function replyFailed(t) {
    const mine = about(t);
    if (t.retry && (mine ? hold(t) : takeUp(t))) {
      busy = false; retryAt = typeof t.attempt === 'number' ? t.attempt : 1;
      say(t.error, true); refreshReply();
    } else if (mine) end(t.error);
  }
  refreshReply();

  const atBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM_PX;

  /** '2 KB', '1.5 MB'; a size the host did not give is left out. */
  function sizeText(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (Math.round(bytes / (1024 * 1024) * 10) / 10) + ' MB';
  }

  function body(segments) {
    const out = el('div', 'body');
    let any = false;
    for (const s of Array.isArray(segments) ? segments : []) {
      if (typeof s === 'string') { out.append(d.createTextNode(s)); any = any || s.trim() !== ''; continue; }
      if (!s || typeof s.text !== 'string') continue;
      any = true;
      if (typeof s.url === 'string' && /^https:\/\//i.test(s.url)) {
        // href="#": VS Code opens any other href itself, which would open the address a second time
        const a = el('a', null, s.text);
        a.setAttribute('href', '#');
        a.title = s.url;
        a.addEventListener('click', (e) => { e.preventDefault(); vscode.postMessage({ type: 'openLink', url: s.url }); });
        out.append(a);
      } else out.append(d.createTextNode(s.text));
    }
    if (!any) { out.textContent = NO_TEXT; out.classList.add('empty'); }
    return out;
  }

  /** A person's round photo: its src is the host's (a resource of this webview); the name follows it as text. */
  function avatar(src) {
    const i = d.createElement('img');
    i.className = 'avatar'; i.alt = ''; i.setAttribute('src', src);
    return i;
  }

  /** "To: " / "CC: " and the people, each with its photo before the name when the host gave one. */
  function people(cls, label, names, faces) {
    const row = el('div', cls);
    row.append(d.createTextNode(label));
    (names || []).forEach((n, i) => {
      if (i) row.append(d.createTextNode(', '));
      const f = faces && faces[i];
      if (typeof f === 'string' && f) row.append(avatar(f));
      row.append(d.createTextNode(String(n)));
    });
    return row;
  }

  function message(m) {
    const e = el('div', 'msg' + (m.mine ? ' mine' : ''));
    e.dataset.id = String(m.id);
    if (e.dataset.id === tapped) e.classList.add('tapped');
    const askBtn = el('button', 'ask', 'Ask'); askBtn.type = 'button'; askBtn.hidden = !canAsk;
    askBtn.title = "Ask about this email in this thread's Claude chat";
    askBtn.addEventListener('click', () => vscode.postMessage({ type: 'askMessage', id: String(m.id) }));
    e.append(askBtn);
    const meta = el('div', 'meta');
    if (typeof m.fromFace === 'string' && m.fromFace) meta.append(avatar(m.fromFace));
    meta.append(el('span', 'sender', m.from), el('span', 'when', m.when));
    if (m.mark) meta.append(el('span', 'mark', String(m.mark)));
    e.append(meta, people('to', 'To: ', m.to, m.toFaces));
    if (m.cc && m.cc.length) e.append(people('cc', 'CC: ', m.cc, m.ccFaces));
    e.append(body(m.segments));
    if (m.attachments && m.attachments.length) {
      const box = el('div', 'attachments');
      for (const a of m.attachments) {
        const size = sizeText(a.size);
        box.append(el('div', 'attachment', size ? `${a.name} · ${size}` : String(a.name)));
      }
      e.append(box);
    }
    return e;
  }

  /** The host's word under a message, for 8 s, one at a time: after a message's Ask whose line did not go in the box. */
  function note(id, text) {
    const box = [...d.querySelectorAll('.messages .msg')].find((x) => x.dataset.id === id);
    if (!box || typeof text !== 'string') return;
    for (const old of box.querySelectorAll(':scope > .notice')) old.remove();
    const n = el('div', 'notice', text);
    box.append(n);
    setTimeout(() => n.remove(), 8000);
  }

  function showThread(t) {
    const stick = !shown || atBottom();
    const was = list.scrollTop;
    conversationId = t.conversationId; keepAccount(t); saveState();
    current = t.reply && typeof t.reply === 'object' ? t.reply : null;
    refreshReply();
    title.textContent = t.subject;
    clear.hidden = !t.counting;
    shown = true;
    showChat();
    older.hidden = !t.older;
    list.replaceChildren(older, ...t.messages.map(message));
    list.scrollTop = stick ? list.scrollHeight : was;
  }

  function showFailure(t) {
    if (t.conversationId) { conversationId = t.conversationId; keepAccount(t); saveState(); }
    if (shown || d.querySelector('.load-error')) return;   // what is shown stays
    d.body.insertBefore(el('div', 'load-error', CANT_READ), list);
  }

  window.addEventListener('message', (ev) => {
    const t = ev.data;
    if (!t || typeof t !== 'object') return;
    if (t.type === 'thread' && Array.isArray(t.messages)) {
      const err = d.querySelector('.load-error');
      if (err) err.remove();
      showThread(t);
    } else if (t.type === 'failed') {
      if (typeof t.error === 'string') replyFailed(t); else showFailure(t);   // a reply that failed, or a thread that couldn't be read
    } else if (t.type === 'chat') showChat(t.chat === true);
    else if (t.type === 'chatNote') { if (typeof t.text === 'string') { chatNote.textContent = t.text; chatNote.hidden = !t.text; } }
    else if (t.type === 'notice') note(t.id, t.text);
    else if (t.type === 'checking') replyChecking(t);
    else if (t.type === 'sent') replySent(t);
  });

  vscode.postMessage(out ? { type: 'ready', out } : { type: 'ready' });
})();
