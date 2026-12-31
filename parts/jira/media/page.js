'use strict';
// A Confluence page tab's page: header, body and comments (add, reply, edit your own) (design 420, "The page tab"). Title and body
// are edited together and saved together, with the version number the draft started from as the conflict base. Every
// write goes to the host as a message; the host answers `pending` then `result` for that op. A draft is never cleared on a
// failure. No Confluence text is parsed as HTML: textContent here, ProseMirror's serializer in ticketEditor.js.
(function () {
  const vscode = acquireVsCodeApi();
  const E = window.jayEditor;
  const el = E.el;
  const post = (m) => vscode.postMessage(m);
  const OPEN = 'Open in Confluence';
  // read-only reasons that mean "edit it in Confluence" (shown as the button, not as a note)
  const IN_CONFLUENCE = new Set(['legacy', 'live', 'archived']);

  let data = null;          // the last render message
  let loadedOnce = false;
  let nextRequest = 1;
  const waiting = new Map(); // requestId -> callback(users)

  function searchUsers(query, cb) {
    const requestId = nextRequest++;
    waiting.set(requestId, cb);
    post({ type: 'searchUsers', requestId, query });
  }
  const openConfluence = () => post({ type: 'openExternal' });
  const pictures = self.createPictures(post);   // of the texts, read or edited (note 420, "Pictures")
  const reload = () => post({ type: 'reload' });
  const meId = () => (data && data.me ? data.me.accountId : null);
  const nameOf = (id) => (data && data.names && Object.prototype.hasOwnProperty.call(data.names, id) ? data.names[id] : 'Unknown');
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };
  const button = (cls, text, onClick) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(); });
    return b;
  };
  function fmtTime(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  // What a link to the Jira site, or a ticket's key, does in the text drawn here (note 411): the host's rules ride on the render
  const rules = () => (data && data.linkRules) || self.jiraLinks.NO_RULES;
  const openKey = (key) => post({ type: 'open', key });
  /** Read-only text: cards are links, and the keys of known projects in it are links. An editor's DOM is never given this. */
  const drawAdf = (adf) => self.jiraLinks.linkTicketKeys(
    E.renderAdf(adf, { meId: meId(), onOpenJira: openConfluence, openLabel: OPEN, pictures, linkRules: data && data.linkRules }), rules().projects, document, openKey);
  const bodyOf = (adf) => (adf ? drawAdf(adf) : el('p', 'none', "This page's body can't be shown in jay"));

  /** Shows text (and an optional action button) in a .status-msg element. */
  function say(box, text, action) {
    clear(box);
    box.hidden = !text;
    box.dataset.kind = action ? action.cls : '';
    if (!text) return;
    box.appendChild(el('span', 'text', text));
    if (action) box.appendChild(button(action.cls, action.label, action.run));
  }

  // ---- skeleton ----
  const banner = el('div', 'banner'); banner.hidden = true;
  const header = el('header', 'header');
  const pathNav = el('nav', 'path');
  const headline = el('div', 'headline');
  const openLink = button('open-confluence', OPEN, openConfluence);
  headline.append(el('span', 'kind', 'Confluence page'), openLink);
  const titleBox = el('div', 'title');
  const titleText = el('h1', 'title-text');
  const titleEdit = el('div', 'title-edit'); titleEdit.hidden = true;
  const titleInput = el('input', 'title-input'); titleInput.type = 'text';
  titleEdit.appendChild(titleInput);
  titleBox.append(titleText, titleEdit);
  const byline = el('div', 'byline');
  const readOnly = el('div', 'read-only');
  const note = el('span', 'read-only-note'); note.hidden = true;
  const editInConfluence = button('edit-in-confluence', 'Edit in Confluence', openConfluence); editInConfluence.hidden = true;
  readOnly.append(note, editInConfluence);
  header.append(pathNav, headline, titleBox, byline, readOnly);
  const bodySec = el('section', 'page-body');
  const commentsSec = el('section', 'page-comments');
  // ---- Open chat: the page's last line, when Perch can open the item's chat (design note 224) ----
  const chatLink = el('a', 'link');
  self.chatIcon.draw(chatLink, null);   // the icon a new chat would open with (Sean, 2026-12-28), once the host says it (chatIcon.js)
  chatLink.setAttribute('role', 'button'); chatLink.tabIndex = 0;
  // what a click does, on hover (Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip")
  chatLink.title = "Open this page's Claude chat";
  const openChat = () => post({ type: 'openChat' });
  chatLink.addEventListener('click', (e) => { e.preventDefault(); openChat(); });
  chatLink.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChat(); } });
  const chatFooter = el('div', 'footer'); chatFooter.hidden = true;
  // the host's word on where the chat is, in the footer beside the link, so it is pinned with it
  const chatNote = el('span', 'chatnote'); chatNote.hidden = true;
  chatFooter.append(el('span', 'fill'), chatNote, chatLink);
  const showChat = (on) => { chatFooter.hidden = !on; };
  /** What the host said of the chat, beside the link, until the next render. */
  const sayChat = (t) => { chatNote.textContent = t || ''; chatNote.hidden = !t; };
  document.body.append(banner, header, bodySec, commentsSec, chatFooter);

  function showBanner(text, onReload) {
    clear(banner);
    banner.hidden = false;
    banner.appendChild(el('span', 'text', text));
    if (onReload) banner.appendChild(button('reload', 'Reload', onReload));
  }
  showBanner('Loading…');   // until the host's first render (or its waiting / load-error message)

  // ---- the body and title, edited and saved together ----
  const edit = button('page-edit', 'Edit', () => start()); edit.disabled = true;
  const body = el('div', 'body');
  const theirs = el('details', 'confluence-now'); theirs.hidden = true;
  const theirsBody = el('div', 'theirs-body');
  theirs.append(el('summary', '', 'Confluence now has:'), theirsBody);
  const editorHost = el('div', 'editor-host');
  const save = button('save', 'Save', () => sendSave());
  const cancel = button('cancel', 'Cancel', () => { if (!h.busy) end(); });
  const controls = el('div', 'controls'); controls.append(save, cancel); controls.hidden = true;
  const msg = el('div', 'status-msg'); msg.hidden = true;
  // for a sign-in made before a page's files were among what it asks for, or without them (note 420, "Pictures")
  const signIn = el('div', 'sign-in'); signIn.hidden = true;
  const noPictures = el('span', 'text');
  noPictures.title = "Reading a page's files takes the permission read:attachment:confluence";
  signIn.append(noPictures, button('sign-in-again', 'Sign in again', () => post({ type: 'signIn' })));
  /** Shows it where there is a picture this sign-in can't read. `on`: the host's word on the pictures, which is 'still not'
   *  once he has signed in again for them and it changed nothing: the tool he does it with has to change first. */
  const showSignIn = (on) => {
    noPictures.textContent = on === 'still not'
      ? "This sign-in still can't read Confluence's pictures. The tool that signs you in to Jira has to ask for one more permission first: read:attachment:confluence."
      : "This sign-in can't read Confluence's pictures yet. Sign in to Jira again to see them.";
    signIn.hidden = !pictures.missing();
  };
  bodySec.append(edit, signIn, body, theirs, editorHost, controls, msg);

  // the one write handler on this page so far: op 'page'
  // savedVersion: the version an ok save made, the base for an edit started before the render that shows it
  // typed: he typed in its title or text; from: the version he started from, though its base has moved since
  const h = { busy: false, base: null, lastSent: null, rebaseNext: false, editor: null, savedVersion: null, typed: false, from: null };
  const titleEmpty = () => !titleInput.value.trim();
  const setDisabled = (on) => { for (const c of [save, cancel, titleInput]) c.disabled = on; if (!on) save.disabled = titleEmpty(); };
  titleInput.addEventListener('input', () => { h.typed = true; save.disabled = h.busy || titleEmpty(); changed(); });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendSave(); } else if (e.key === 'Escape') { e.preventDefault(); if (!h.busy) end(); }
  });

  // ---- what he typed here, kept for the page that takes this one's place (keptPage.js; design 420, "The page tab") ----
  const { page: pageId } = document.body.dataset;
  const unsent = (open) => !!(open.page || open.edits || open.replies || open.comment);
  const kept = self.keepPage(vscode, unsent);
  // what the page before this one had: `before` is opened again at the first render, and the new comment is in its box
  // from the start
  let { comment: writtenComment, ...before } = kept.state || {};
  // What the host knows of this page. `editing`: an editor is open, so the tab stays as he opens another page, and isn't
  // drawn anew as this one changes in Confluence. `unsent`: he typed something, which is kept. A page that comes back says
  // both in any case: its tab may have been left saying another thing.
  const told = kept.state ? {} : { editing: false, unsent: false };
  const tell = (type, on) => { if (on !== told[type]) { told[type] = on; post({ type, on }); } };
  /** What is kept of the open boxes he typed in; undefined with none. */
  const each = (boxes, typed, held) => {
    const those = [...boxes].filter(([, hh]) => typed(hh));
    return those.length ? Object.fromEntries(those.map(([id, hh]) => [id, { adf: hh.editor.toAdf(), ...held(hh) }])) : undefined;
  };
  /** Called whenever something opens, closes or changes. A text he typed in is kept with what it started from (`from`),
   *  though its base has moved since, by a Reload that showed him Confluence's: the next page is to show it to him too. */
  function changed() {
    const open = {
      page: h.typed ? { title: titleInput.value, adf: h.editor.toAdf(), base: h.from } : undefined,
      edits: each(edits, (hh) => hh.typed, (hh) => hh.from),
      replies: each(replies, (hh) => !hh.editor.isEmpty(), ({ kind, sent }) => ({ kind, sent })),
      comment: newH.editor.isEmpty() ? undefined : { adf: newH.editor.toAdf(), sent: newH.sent },
      ...before,
    };
    kept.keep({ pageId, ...open });
    tell('editing', unsent(open) || !!h.editor || edits.size + replies.size > 0);
    tell('unsent', unsent(open));
  }
  /** At the first render: what the page before had is open again, but for what Confluence says by now, its save having gone
   *  through. One that started from another text than Confluence has now gets that beside it, as by a conflict's Reload:
   *  the page by its version, as its save is checked, and a comment by its words. The focus stays where it is. */
  function reopen() {
    const { page: draft, edits: texts = {}, replies: answers = {} } = before, { page } = data;
    before = {};
    if (draft && !(draft.title.trim() === page.title && E.sameAdf(draft.adf, page.adf))) {
      openDraft(draft);
      h.typed = true; h.rebaseNext = draft.base < page.version.number;
    }
    for (const [id, text] of Object.entries(texts)) {
      const now = commentById(id);
      if (now && E.sameAdf(text.adf, now.adf)) continue;
      openEdit(id, text);
      Object.assign(edits.get(id), { typed: true, rebaseNext: !!now && !E.sameAdf(text.loaded, now.adf) });
    }
    for (const [id, answer] of Object.entries(answers)) openReply(id, answer);
  }
  /** A comment or reply that was sent, with no answer (the extensions restarted) or told to have failed (Confluence may
   *  have it all the same): it is among `list` by now, one of his with its words, newer than any there was when he sent it
   *  (`sent`), or it did not go out. */
  function lookForSent(hh, list = []) {
    if (hh.sent === undefined || hh.busy) return;
    const adf = hh.editor.toAdf(), his = (c) => !meId() || c.authorId === meId();
    if (list.some((c) => timeOf(c) > hh.sent && his(c) && E.sameAdf(c.adf, adf))) { say(hh.msg, ''); hh.ok(); } else if (hh.msg.hidden) say(hh.msg, 'Not sent');
  }
  /** A comment that is open again is below what a page starts with: the last of them is brought into view. */
  function showReopened() {
    const last = [...commentsSec.querySelectorAll('.jay-editor')].filter((e) => !newBox.contains(e) || !newH.editor.isEmpty()).pop();
    if (last) last.scrollIntoView({ block: 'center' });
  }
  // what the page before this one had, until this one is drawn with it: for him to copy, should it not be read any more
  const held = el('section', 'held'); banner.after(held);
  const hold = (where, ...texts) => held.append(el('h2', '', `What you typed in ${where}`), ...texts);
  if (before.page) hold('the page', el('p', '', before.page.title), drawAdf(before.page.adf));
  for (const { adf } of Object.values(before.edits || {})) hold('a comment', drawAdf(adf));
  for (const { adf } of Object.values(before.replies || {})) hold('a reply', drawAdf(adf));
  if (writtenComment) hold('a new comment', drawAdf(writtenComment.adf));

  function openDraft({ title, adf, base }) {
    h.from = h.base = base; titleInput.value = title;
    h.editor = E.createEditor(editorHost, adf, {
      onSubmit: sendSave, onCancel: () => { if (!h.busy) end(); }, onChange: () => { h.typed = true; changed(); }, searchUsers, onOpenJira: openConfluence, openLabel: OPEN, pictures,
    });
    titleText.hidden = true; titleEdit.hidden = false; body.hidden = true; edit.hidden = true; controls.hidden = false;
    setDisabled(h.busy);
  }
  function start() {
    if (h.editor || !data || !data.editable) return;
    const page = data.page;
    openDraft({
      title: page.title || '', adf: page.adf,
      base: Number.isInteger(h.savedVersion) && h.savedVersion > page.version.number ? h.savedVersion : page.version.number,
    });
    h.editor.view.focus();
    changed();
  }
  function hideTheirs() { clear(theirsBody); theirs.hidden = true; theirs.open = false; }
  function end() {
    if (!h.editor) return;
    hideTheirs(); h.rebaseNext = false;
    h.editor.destroy(); h.editor = null; h.typed = false;
    titleText.hidden = false; titleEdit.hidden = true; body.hidden = false; controls.hidden = true;
    edit.hidden = !(data && data.editable);
    say(msg, '');
    changed();
  }
  /** Sends a write and remembers it, so Retry resends exactly the same thing. Pending from here: the host always answers,
   *  unless the extensions restart first. */
  function send(m) {
    if (h.busy) return;
    h.lastSent = m; h.busy = true;
    setDisabled(true);
    post(m);
  }
  function sendSave() {
    if (!h.editor || h.busy || titleEmpty()) return;
    send({ type: 'save', title: titleInput.value.trim(), adf: h.editor.toAdf(), base: h.base });
  }
  function onPending(op) {
    if (op !== 'page') { const hh = handlerFor(op); if (hh) onWritePending(hh); return; }
    h.busy = true; setDisabled(true);
  }
  function onResult(op, r) {
    if (op !== 'page') { const hh = handlerFor(op); if (hh) onWriteResult(hh, r); return; }
    h.busy = false;
    if (h.editor) setDisabled(false);
    if (!r) return;
    if (r.ok) { h.savedVersion = r.value && Number.isInteger(r.value.version) ? r.value.version : null; end(); return; }
    if (r.kind === 'busy') say(msg, r.message || 'Another change to this page is still being saved');
    else if (r.kind === 'conflict') say(msg, r.message || 'Changed in Confluence since you opened it', { cls: 'reload', label: 'Reload', run: () => { h.rebaseNext = true; reload(); } });
    // lastSent: none when it answers the page before this one, whose Save this isn't
    else if (r.kind === 'failed') say(msg, r.message || 'Failed', h.lastSent && { cls: 'retry', label: 'Retry', run: () => send(h.lastSent) });
    else say(msg, r.message || 'Confluence rejected the change');
  }

  // ---- comments: list, add, reply, edit own. Comments never touch the body, so they work on read-only pages too, as long
  // as this sign-in may write to Confluence (a page that is read-only only because of its format still allows them) ----
  const canComment = () => !!data && (!data.readOnlyReason || data.readOnlyReason === 'legacy' || data.readOnlyReason === 'live');
  const commentsTitle = el('h2', 'comments-title', 'Comments');
  const commentsList = el('div', 'comments-list');
  const newBox = el('div', 'new-comment');
  commentsSec.append(commentsTitle, commentsList, newBox);
  const handlers = new Map();  // op -> handler { busy, lastSent, controls(), msg, ok(), retry() } for comment writes
  const edits = new Map();     // comment id -> handler of an open edit (.editor, .box)
  const replies = new Map();   // parent comment id -> handler of an open reply (.editor, .box)
  const allComments = () => [...(data.footer || []), ...(data.inline || [])].flatMap((c) => [c, ...(c.replies || [])]);
  const commentById = (id) => allComments().find((c) => c.id === id);
  const timeOf = (c) => Date.parse(c.createdAt) || 0;

  function handlerFor(op) {
    if (handlers.has(op)) return handlers.get(op);
    if (op.startsWith('comment:')) return edits.get(op.slice(8)) || null;
    if (op.startsWith('reply:')) return replies.get(op.slice(6)) || null;
    return null;
  }
  /** As send. The time of the newest comment there is at the first try stays with it (`sent`): by that a new one, or a
   *  reply, that went out is known, here (lookForSent) and to the host, which looks for it before it sends it again
   *  (`since`). */
  function sendW(hh, m) {
    if (hh.busy) return;
    hh.busy = true;
    hh.sent = m.since === undefined ? Math.max(0, ...allComments().map(timeOf)) : m.since;
    hh.lastSent = m.type === 'editComment' ? m : { ...m, since: hh.sent };
    for (const c of hh.controls()) c.disabled = true;
    changed();
    post(m);
  }
  /** A new comment, or a reply, by its button: with its first try's time, once it was sent and he hasn't typed since. */
  const sendNew = (hh, m) => sendW(hh, { ...m, adf: hh.editor.toAdf(), ...(hh.sent !== undefined && { since: hh.sent }) });
  function onWritePending(hh) { hh.busy = true; for (const c of hh.controls()) c.disabled = true; }
  function onWriteResult(hh, r) {
    hh.busy = false;
    for (const c of hh.controls()) c.disabled = false;
    if (hh.after) hh.after();
    changed();
    if (!r) return;
    if (r.ok) { say(hh.msg, ''); hh.ok(); return; }
    if (r.kind === 'busy') say(hh.msg, r.message || 'Another change to this page is still being saved');
    else if (r.kind === 'conflict') say(hh.msg, r.message || 'Changed in Confluence since you opened it', { cls: 'reload', label: 'Reload', run: () => { hh.rebaseNext = true; reload(); } });
    else if (r.kind === 'failed') say(hh.msg, r.message || 'Failed', hh.lastSent && { cls: 'retry', label: 'Retry', run: () => sendW(hh, hh.lastSent) });
    else say(hh.msg, r.message || 'Confluence rejected the change');
  }

  /** An editor with Save/Cancel (or a named submit button), used for edits and replies. */
  function makeBox(initial, label, cls, onSend, onEnd) {
    const box = el('div', cls);
    const hh = { busy: false, box, lastSent: null };
    const submit = button('save', label, () => { if (!hh.busy && !hh.editor.isEmpty()) onSend(hh); });
    const cancel = button('cancel', 'Cancel', () => { if (!hh.busy) onEnd(); });
    const msgBox = el('div', 'status-msg'); msgBox.hidden = true;
    hh.msg = msgBox; hh.controls = () => [submit, cancel]; hh.retry = () => sendW(hh, hh.lastSent);
    hh.after = () => { submit.disabled = hh.editor.isEmpty(); };
    hh.theirs = el('details', 'confluence-now'); hh.theirs.hidden = true;
    hh.editor = E.createEditor(box, initial, {
      onSubmit: () => submit.click(), onCancel: () => { if (!hh.busy) onEnd(); }, searchUsers, onOpenJira: openConfluence, openLabel: OPEN, pictures,
      onChange: () => { hh.typed = true; hh.sent = undefined; submit.disabled = hh.busy || hh.editor.isEmpty(); changed(); },
    });
    const ctl = el('div', 'controls'); ctl.append(submit, cancel);
    box.insertBefore(hh.theirs, box.firstChild);
    box.append(ctl, msgBox);
    submit.disabled = hh.editor.isEmpty();
    return hh;
  }
  function endBox(map, key) {
    const hh = map.get(key);
    if (!hh) return;
    hh.editor.destroy(); map.delete(key);
    drawComments(); changed();
  }
  function openEdit(id, { adf, base, loaded, kind }) {
    const done = () => endBox(edits, id);
    const hh = makeBox(adf, 'Save', 'comment-edit', () => sendW(hh, { type: 'editComment', id, kind, adf: hh.editor.toAdf(), base: hh.base, loaded: hh.loaded }), done);
    edits.set(id, Object.assign(hh, { base, loaded, from: { base, loaded, kind }, ok: done }));
  }
  function openReply(id, { adf, kind, sent }) {
    const done = () => endBox(replies, id);
    const hh = makeBox(adf, 'Reply', 'comment-reply', () => sendNew(hh, { type: 'reply', parentId: id, kind }), done);
    replies.set(id, Object.assign(hh, { kind, sent, ok: done }));
  }
  function startEdit(c) {
    if (edits.has(c.id)) return;
    openEdit(c.id, { adf: c.adf, base: c.version, loaded: c.adf, kind: c.kind });
    drawComments(); edits.get(c.id).editor.view.focus(); changed();
  }
  function startReply(c) {
    if (replies.has(c.id)) return;
    openReply(c.id, { adf: null, kind: c.kind });
    drawComments(); replies.get(c.id).editor.view.focus(); changed();
  }

  function commentEl(c, reply) {
    const mine = !!(c.authorId && c.authorId === meId());
    const item = el('div', 'comment' + (reply ? ' reply' : '') + (mine ? ' mine' : ''));
    item.dataset.commentId = String(c.id);
    const head = el('div', 'comment-head');
    head.append(el('span', 'author', nameOf(c.authorId)), el('span', 'time', fmtTime(c.createdAt)));
    if (c.resolved) head.appendChild(el('span', 'resolved', 'Resolved'));
    item.appendChild(head);
    const editing = edits.get(c.id);
    if (editing) item.appendChild(editing.box);
    else {
      if (mine && canComment()) head.appendChild(button('edit', 'Edit', () => startEdit(c)));
      const b = el('div', 'comment-body');
      b.appendChild(c.adf ? drawAdf(c.adf) :el('p', 'none', '(empty)'));
      item.appendChild(b);
    }
    const open = replies.get(c.id);
    if (open) item.appendChild(open.box);
    else if (!reply && canComment()) item.appendChild(button('reply-btn', 'Reply', () => startReply(c)));
    return item;
  }
  function rebaseEdits() {
    for (const [id, hh] of edits) {
      if (!hh.rebaseNext) continue;
      hh.rebaseNext = false;
      const now = commentById(id);
      if (!now) continue;
      hh.base = now.version; hh.loaded = now.adf;
      clear(hh.theirs);
      hh.theirs.append(el('summary', '', 'Confluence now has:'), now.adf ? drawAdf(now.adf) :el('p', 'none', '(empty)'));
      hh.theirs.hidden = false; hh.theirs.open = true;
      say(hh.msg, "Reloaded. Your draft is kept; Confluence's current version is shown with it. Save to apply your draft.");
    }
  }
  const oldestFirst = (list) => [...(list || [])].sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
  function drawComments() {
    if (!data) return;
    clear(commentsList);
    const footer = oldestFirst(data.footer); const inline = oldestFirst(data.inline);
    commentsTitle.textContent = `Comments (${footer.length})`;
    for (const c of footer) { commentsList.appendChild(commentEl(c, false)); for (const r of oldestFirst(c.replies)) commentsList.appendChild(commentEl(r, true)); }
    if (inline.length) {
      commentsList.appendChild(el('h2', 'comments-title', `Inline comments (${inline.length})`));
      for (const c of inline) {
        const group = el('div', 'inline-group');
        if (c.quote) group.appendChild(el('blockquote', 'quote', c.quote));
        group.appendChild(commentEl(c, false));
        for (const r of oldestFirst(c.replies)) group.appendChild(commentEl(r, true));
        commentsList.appendChild(group);
      }
    }
    // an edit or a reply whose comment is no longer there keeps its draft
    for (const [id, hh] of [...edits, ...replies]) {
      if (commentById(id)) continue;
      const item = el('div', 'comment');
      item.dataset.commentId = id;
      item.appendChild(hh.box); commentsList.appendChild(item);
    }
    newBox.hidden = !canComment() && newH.editor.isEmpty();
  }

  // a new footer comment
  const commentBtn = button('comment-btn', 'Comment', () => sendComment());
  const newMsg = el('div', 'status-msg'); newMsg.hidden = true;
  const newHost = el('div', 'editor-host');
  const newH = {
    busy: false, lastSent: null, controls: () => [commentBtn], msg: newMsg, retry: () => sendW(newH, newH.lastSent),
    after: () => { commentBtn.disabled = newH.editor.isEmpty(); },
    ok: () => { newH.editor.destroy(); makeNewEditor(); changed(); },
  };
  handlers.set('comment', newH);
  /** `written`: the comment of the page before this one, { adf, sent }. */
  function makeNewEditor({ adf = null, sent } = {}) {
    newH.editor = E.createEditor(newHost, adf, {
      onSubmit: () => sendComment(), searchUsers, onOpenJira: openConfluence, openLabel: OPEN, pictures,
      onChange: () => { newH.sent = undefined; commentBtn.disabled = newH.busy || newH.editor.isEmpty(); changed(); },
    });
    newH.sent = sent;
    newH.after();
  }
  function sendComment() { if (!newH.busy && !newH.editor.isEmpty()) sendNew(newH, { type: 'comment' }); }
  newBox.append(newHost, commentBtn, newMsg);
  newBox.hidden = true;
  makeNewEditor(writtenComment);
  function scrollTo(id) {
    for (const item of commentsSec.querySelectorAll('.comment')) {
      const hit = item.dataset.commentId === String(id);
      item.classList.toggle('target', hit);
      if (hit && typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'center' });
    }
  }

  // ---- render ----
  function drawPath(m) {
    clear(pathNav);
    pathNav.appendChild(el('span', 'space', (m.space && m.space.name) || (m.space && m.space.key) || ''));
    for (const p of m.path || []) {
      pathNav.appendChild(el('span', 'sep', '›'));
      pathNav.appendChild(button('crumb', p.title || '…', () => post({ type: 'openPage', url: p.url })));
    }
  }

  function render(m) {
    data = m;
    const page = m.page, first = !loadedOnce;
    pictures.renew(m.pictures === true);
    banner.hidden = true;
    drawPath(m);
    showChat(m.chat === true); sayChat('');
    titleText.textContent = page.title || '';
    const v = page.version || {};
    byline.textContent = `By ${nameOf(page.authorId)} · Updated ${fmtTime(v.createdAt)} by ${nameOf(v.authorId)}`;
    clear(body);
    body.appendChild(bodyOf(page.adf));
    h.savedVersion = null;
    const why = m.readOnlyReason;
    edit.hidden = !m.editable || !!h.editor;
    editInConfluence.hidden = !IN_CONFLUENCE.has(why);
    note.hidden = !why || IN_CONFLUENCE.has(why);
    note.textContent = note.hidden ? '' : why;
    if (first) { loadedOnce = true; edit.disabled = false; held.remove(); reopen(); }
    // The draft keeps its base. Only the Reload on its own conflict, or its coming back over a later version than that,
    // moves the base to the version Confluence has now, and shows that version beside the draft, so Sean never overwrites
    // text he hasn't seen.
    if (h.rebaseNext) {
      h.rebaseNext = false;
      if (h.editor) {
        h.base = v.number;
        clear(theirsBody);
        theirsBody.append(el('h1', 'theirs-title', page.title || ''), bodyOf(page.adf));
        theirs.hidden = false; theirs.open = true;
        say(msg, "Reloaded. Your draft is kept; Confluence's current version is shown with it. Save to apply your draft.");
      }
    }
    rebaseEdits();
    drawComments();
    lookForSent(newH, data.footer);
    for (const [id, hh] of replies) lookForSent(hh, (commentById(id) || {}).replies);
    changed();
    showSignIn(m.pictures);
    if (first) showReopened();
  }

  // A link in rendered Confluence text (https, http or mailto only: adfPm's safeHref) is VS Code's to open: it opens any
  // link clicked in a webview, on the window, whether or not the page prevents the default, and in a trusted workspace
  // without asking. The host opening it too, with openExternal, opened it twice and asked first (2026-12-05). A ticket or
  // page of the Jira site opens in the Jira part instead (takeJiraClicks, note 411), and a click on a link in an editor
  // only places the cursor: both go no further than the document, where VS Code would see them.
  self.jiraLinks.takeJiraClicks(document, rules, (m) => post(m.type === 'openTicket' ? { type: 'open', key: m.key } : { type: 'openPage', url: m.url }));
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (a && a.closest('.ProseMirror[contenteditable="true"]')) { e.preventDefault(); e.stopPropagation(); }
  });

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m.type !== 'string') return;
    switch (m.type) {
      case 'render': render(m); break;
      case 'chatIcon': self.chatIcon.draw(chatLink, m.icon); break;
      case 'chat': showChat(m.chat === true); break;
      case 'chatNote': if (typeof m.text === 'string') sayChat(m.text); break;
      case 'pending': onPending(String(m.op)); break;
      case 'result': onResult(String(m.op), m.result); break;
      // the stale banner's Reload re-bases nothing: if the page changed, the draft's save still conflicts
      case 'stale': showBanner('Updated in Confluence, ', reload); break;
      case 'waiting': showBanner(m.message || 'Waiting for sign-in…'); break;
      case 'loadError':
        for (const hh of [h, ...edits.values()]) hh.rebaseNext = false;
        showBanner(m.message || "Couldn't load this page", reload);
        break;
      case 'scrollTo': scrollTo(m.commentId); break;
      case 'users': { const cb = waiting.get(m.requestId); if (cb) { waiting.delete(m.requestId); cb(m.users || []); } break; }
      case 'picture': pictures.answer(m); break;
      case 'pictures': pictures.allow(m.on === true); showSignIn(m.on); break;
      case 'typed': post({ type: 'typed', typed: kept.typed() }); break;
    }
  });

  changed();
  const typed = kept.typed();
  post({ type: 'ready', ...(typed.length ? { typed } : {}) });
})();
