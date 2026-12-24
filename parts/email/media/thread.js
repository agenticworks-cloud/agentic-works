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
  const jiraLinks = self.jiraLinks;   // which links are the Jira part's (src/jiraLinks.js, written into the page by the host)
  let linkProjects = [];              // the Jira part's projects, whose keys in a body are links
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
  // Ask (note 320): the footer's, under the reply box, and each message's, shown only while the Agents part's command is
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
  const kept = vscode.getState(), prior = kept || {};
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
  // the last word the host had on whether this tab has unsent work (a draft or a reply in flight); null: none yet, as the
  // page is back with a Send that is out, whose text may be nowhere else (nobody heard it): the host says how it went first
  let reportedDirty = out ? null : false;
  text.value = out ? out.text : draft;
  // It is written down in the window too, under the tab's title: once the extensions have restarted, this page stays in
  // its tab, heard by nobody, and a new one that takes its place reads it there (threadBack.js, note 320). The window
  // keeps that while it is open, over a reload too. That there is text not sent is marked, without the text, where every
  // window can read it, and VS Code keeps it when it quits: another email's page, which may be in another window, or be
  // opened after that, then knows this tab is to stay (unsentIn). Where either is refused, nothing else changes.
  const WRITTEN = 'pigeon.thread:', UNSENT = `pigeon.unsent:${d.body.dataset.here}:`;
  function writeDown(state) {
    const put = (storage, key, value) => {
      try { if (value) storage().setItem(key, value); else storage().removeItem(key); } catch (_) { /* refused */ }
    };
    put(() => sessionStorage, WRITTEN + d.body.dataset.tab, state && JSON.stringify(state));
    put(() => localStorage, UNSENT + d.body.dataset.tab, draft.trim() && '1');   // a Send's stays the draft until it is answered
  }
  writeDown(kept);   // with none, what an earlier tab of this title left goes
  function saveState() {
    if (!conversationId) return;
    const state = Object.assign({ conversationId, draft, all }, account ? { account } : {}, out ? { out } : {});
    vscode.setState(state); writeDown(state);
  }
  /** The titles of the tabs whose pages hold text not sent: the workspace's by their marks, and this window's by what they
   *  wrote down in it. A folder added to the workspace gives it another word, and restarts the extensions too: the marks
   *  its tabs were left with can't be found then. */
  function unsentIn() {
    const titles = (storage, prefix, unsent) => {
      try {
        return Object.keys(storage()).filter((key) => key.startsWith(prefix) && unsent(storage().getItem(key))).map((key) => key.slice(prefix.length));
      } catch (_) { return []; /* refused */ }
    };
    return [...new Set([...titles(() => localStorage, UNSENT, Boolean),
      ...titles(() => sessionStorage, WRITTEN, (state) => (JSON.parse(state).draft || '').trim())])];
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
    if (dirty !== reportedDirty && !(out && reportedDirty === null)) { reportedDirty = dirty; vscode.postMessage({ type: 'dirty', on: dirty }); }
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

  // An email's text is laid out LINES lines to a block, and RUNS runs of right-to-left words: in Chromium, one block of
  // many lines with words of both directions takes time that grows with the square of its lines, and so does one with
  // many stretches of right-to-left words between others (note 320). A block ends where a line does, or where such a
  // run does, inside a line if it must. A mark that ends a paragraph is shown as the line break it is, so it ends a line
  // of its block where Chromium would end one.
  const LINES = 100;
  const RUNS = 500;
  const PARAGRAPH = /[\u001c-\u001e\u0085\u{2029}]/gu;
  // a line's end; a run, as emailHtml.js counts them: a stretch of right-to-left letters (and right-to-left marks) with
  // nothing between them but spaces, stops and signs on one line, or a mark that sets a direction apart
  const RTL_LETTER = '\\u0590-\\u065f\\u066a-\\u06ef\\u06fa-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc\\u200f\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}';
  const ENDS = new RegExp(`\\n|[${RTL_LETTER}](?:[^\\p{L}\\p{N}\\n\\u200e\\u202a-\\u202e\\u2066-\\u2069]*[${RTL_LETTER}])*|[\\u202a-\\u202e\\u2066-\\u2069]`, 'gu');

  // A long text is laid out in pieces of at most PIECE characters, each a text node of its own, cut as emailHtml.js
  // cuts an email's (a test holds the two to each other): Chromium goes through a text's runs of one script or font
  // again for each of its lines, and lays out adjacent text nodes as one text (note 320).
  const PIECE = 200;
  const SPACE = /[ \t\n\r\f]/;
  const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  /** Where the piece of s from `from` ends, s going on past a piece from there. */
  function pieceEnd(s, from) {
    // after a space, unless what follows is one with it (an accent on it, or a CR's LF)
    for (let i = from + PIECE; i > from + PIECE / 2; i--) {
      if (SPACE.test(s[i - 1]) && GRAPHEMES.segment(s.slice(i - 1, i + 2)).containing(1).index === 1) return i;
    }
    // else where the grapheme the piece's last character is in starts, or the first grapheme ends
    for (let size = PIECE + 2; ; size *= 2) {
      const part = s.slice(from, from + size), g = GRAPHEMES.segment(part).containing(PIECE);
      if (g.index > 0) return from + g.index;
      if (g.segment.length + 2 <= part.length || from + size >= s.length) return from + g.segment.length;
    }
  }
  /** s in pieces of at most PIECE characters (but for a grapheme longer than that, whole). */
  function pieces(s) {
    const out = [];
    let from = 0;
    while (s.length - from > PIECE) { const to = pieceEnd(s, from); out.push(s.slice(from, to)); from = to; }
    out.push(s.slice(from));
    return out;
  }
  // And, as emailHtml.js does with an email's: a stretch of words Chromium shapes in one go is ended by an empty span set
  // to its line's top where a piece starts once the stretch has SHAPED_MOST characters, and a word that has gone
  // UNBROKEN_MOST characters with no space gets a <wbr> where a piece starts, at a seam, or at a joint once twice as
  // many have gone with none: Chromium's time for a stretch grows with the square of the places in it where its font
  // lacks a character, and for a word with the square of its length (note 320).
  const SHAPED_MOST = 1000;
  const UNBROKEN_MOST = 1000;
  const STUCK = /\p{Cf}/u;
  const JOINING = new RegExp(`[${['Arabic', 'Syriac', 'Nko', 'Mongolian', 'Mandaic', 'Manichaean', 'Psalter_Pahlavi', 'Phags_Pa',
    'Adlam', 'Hanifi_Rohingya', 'Sogdian'].map((s) => `\\p{Script=${s}}`).join('')}]`, 'u');
  const LETTER = /[\p{L}\p{N}]/u, MARK = /\p{M}/u, LOOSE_MARK = /[\p{Script=Inherited}\p{Script=Thai}\p{Script=Lao}]/u;
  const SEAM = 2, JOINT = 1;
  /** What text before and text after meet at: SEAM, JOINT, or 0. */
  function meeting(before, after) {
    const x = [...before.slice(-2)].pop(), y = after ? String.fromCodePoint(after.codePointAt(0)) : '';
    if (!x || !y || GRAPHEMES.segment(x + y).containing(x.length).index !== x.length) return 0;
    if (STUCK.test(x) || STUCK.test(y) || MARK.test(y)) return 0;
    if (SPACE.test(x)) return SEAM;
    const ends = LETTER.test(x) || (MARK.test(x) && LOOSE_MARK.test(x));
    return ends && LETTER.test(y) && !JOINING.test(x) && !JOINING.test(y) ? SEAM : JOINT;
  }
  /** Whether what's gone on for `since` characters may end at a meeting of that kind, once it's gone `most`. */
  const due = (since, most, kind) => (kind === SEAM && since >= most) || (kind === JOINT && since >= 2 * most);

  // And as emailHtml.js counts what an email's words cost Chromium to lay out, by kinds of script, an email's text is
  // laid out until it would cost TEXT_MOST: the rest is left out, and a line says it's in Outlook. What they cost here,
  // in a tab as narrow as VS Code makes one (220 px) and in the tab's font: Latin, Greek, Cyrillic and the like up to
  // 1.5 µs a letter, Chinese and Japanese 2, Thai with its marks up to 3.5, and Myanmar's letters, an Indian script's
  // with a vowel sign before them, or those of a script whose letters join, up to 15 (note 320). The page shows the text
  // whether emailHtml.js loaded or not, so it has its own copy of the kinds and the count, held to that one by a test.
  // And each link costs LINK_COST more, to make and lay out: links of a word each took the page 9 to 12 µs each, of
  // which the word 2.5.
  const TEXT_COST = [[0.3, 0.002, 1.5], [2, 0, 2], [1, 0.003, 3.5], [1, 0.1, 15], [1, 0.1, 15]];   // [base, more, most]
  const LINK_COST = 10;
  const TEXT_MOST = 1.2e6;
  const REST = 'The rest of this email is too long to show here. Open in Outlook shows it.';
  // the kinds, and what a text costs: media/emailHtml.js has the same lines, held to these by a test
  const LATIN = 0, CJK = 1, THAI = 2, JOINED = 3, NASTALIQ = 4, CARRIED = 5, ACCENT = 6;
  const SIMPLE = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Ethiopic}\p{Script=Cherokee}]/u;
  const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Yi}]/u;
  const DICTIONARY = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;
  /** A character's kind (ch: one, of one or two units). */
  function kindOf(ch) {
    if (/\p{Script=Arabic}/u.test(ch)) return NASTALIQ;
    if (/\p{Script=Hebrew}/u.test(ch)) return /\p{M}/u.test(ch) ? JOINED : LATIN;
    if (SIMPLE.test(ch)) return LATIN;
    if (EAST_ASIAN.test(ch)) return CJK;
    if (DICTIONARY.test(ch)) return THAI;
    if (/\p{Script=Inherited}/u.test(ch)) return ACCENT;
    if (/\p{Script=Common}/u.test(ch)) return ch.length > 1 && !/\p{Emoji}/u.test(ch) ? THAI : CARRIED;
    return JOINED;
  }
  const kinds = new Uint8Array(0x10000);   // each character's kind once found, plus one; those past them in astral
  const astral = new Map();
  // A word that goes on past where the page would have put a <wbr> in it (at a joint, a piece late) is one it may put
  // none in: a format character (a word joiner, say) is next to each place a piece starts. Chromium looks for where a
  // line may break up to the word's end on each of its lines, so its time for one grows with the square of its length:
  // 40,000 characters of "1" and a word joiner by turns, 1 px wide, took it 1.5 s, and 20,000 0.53 s (note 320). Each
  // character past there costs STUCK_MORE more for each before it past there.
  const STUCK_FROM = 2 * UNBROKEN_MOST + PIECE, STUCK_MORE = 0.002;
  /** What a text costs to lay out, by the cost table given, its word going on from what `word` says (unbroken: its
   *  characters since a space; script: its letters' kind, or -1), which it leaves as the text's end does. */
  function costOf(s, word, table) {
    let cost = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 12 || c === 13) {   // a space (SPACE)
        word.unbroken = 0; word.script = -1; cost += table[LATIN][0];
        continue;
      }
      let k, units = 1;
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
        const ch = s.slice(i, i + 2);
        k = astral.get(ch);
        if (k === undefined) { k = kindOf(ch); astral.set(ch, k); }
        units = 2; i++;
      } else {
        k = kinds[c] - 1;
        if (k < 0) { k = kindOf(s[i]); kinds[c] = k + 1; }
      }
      if (k === CARRIED) k = word.script >= 0 ? word.script : LATIN;
      else if (k === ACCENT) k = THAI;
      else word.script = k;
      const [base, more, most] = table[k];
      for (let u = 0; u < units; u++) {
        word.unbroken++;
        cost += Math.min(base + more * word.unbroken, most);
        if (word.unbroken > STUCK_FROM) cost += STUCK_MORE * (word.unbroken - STUCK_FROM);
      }
    }
    return cost;
  }

  /** An email's text, laid out until what it costs would pass `most` (µs, by TEXT_COST): { out, spent, full, words },
   *  full when it was cut there, and a line in it says the rest is in Outlook; words, whether any of its words show. */
  function body(segments, most = TEXT_MOST) {
    const out = el('div', 'body');
    let any = false, block = null, lines = 0, runs = 0, shaped = 0, tail = '', spent = 0, full = false, words = false;
    const word = { unbroken: 0, script: -1 };
    const put = (node) => { if (!block) { block = el('div'); out.append(block); } block.append(node); };
    /** Words into the block (into), in pieces, each a text node; before one, an end to a stretch Chromium shapes, and
     *  a place a line may break, where each is due. None once a piece would pass `most`: the text is full. */
    const say = (s, into) => {
      for (const piece of pieces(s)) {
        const kind = meeting(tail, piece);
        const end = due(shaped, SHAPED_MOST, kind), brk = due(word.unbroken, UNBROKEN_MOST, kind);
        if (brk) word.unbroken = 0;
        const cost = costOf(piece, word, TEXT_COST);
        if (spent + cost > most) { full = true; return; }
        spent += cost;
        if (end) {
          const e = el('span');
          e.style.verticalAlign = 'top';
          into(e);
          shaped = 0;
        }
        if (brk) into(el('wbr'));
        into(d.createTextNode(piece));
        if (!words && piece.trim() !== '') words = true;
        shaped += piece.length;
        tail = piece;
      }
    };
    const text = (s) => {
      const t = s.replace(PARAGRAPH, '\n');
      let from = 0;
      ENDS.lastIndex = 0;
      for (let end = ENDS.exec(t); end && !full; end = ENDS.exec(t)) {
        if (end[0] === '\n' ? ++lines < LINES : ++runs < RUNS) continue;
        const to = end.index + end[0].length;
        say(t.slice(from, to), put);
        from = to; block = null; lines = 0; runs = 0; shaped = 0; tail = ''; word.unbroken = 0; word.script = -1;
      }
      if (from < t.length && !full) say(t.slice(from), put);
    };
    for (const s of Array.isArray(segments) ? segments : []) {
      if (full) break;
      if (typeof s === 'string') { text(s); any = any || s.trim() !== ''; continue; }
      if (!s || typeof s.text !== 'string') continue;
      any = true;
      if (typeof s.url === 'string' && /^https:\/\//i.test(s.url)) {
        if (spent + LINK_COST > most) { full = true; break; }
        spent += LINK_COST;
        // href="#": VS Code opens any other href itself, which would open the address a second time
        const a = el('a');
        say(s.text, (n) => a.append(n));
        if (!a.firstChild) break;   // cut before its words
        a.setAttribute('href', '#');
        a.title = s.url;
        a.addEventListener('click', (e) => { e.preventDefault(); vscode.postMessage({ type: 'openLink', url: s.url, plain: jiraLinks.isPlainClick(e) }); });
        put(a);
      } else text(s.text);
    }
    if (full) out.append(el('div', 'rest', REST));
    if (!any) { out.textContent = NO_TEXT; out.classList.add('empty'); }
    return { out, spent, full, words };
  }

  // ---- an email as it's written (note 320, *As it's written*): the tree the host made of its HTML, built by
  // emailHtml.js with only what can't run or load, in a box of its own (a shadow root, so its styles and the tab's stay
  // apart), kept for the next read of the same HTML (its key). Its pictures: those sent with it come from the host as it
  // scrolls into view; those on the web only after his Show pictures, for this page's life. The host gives no tree for
  // a junk email, or one it couldn't make a tree of, which shows as text.
  const EMAIL = window.pigeonEmailHtml;
  // The box's stylesheet: one the page makes once of its text (the host puts it on the body), which each box takes as
  // it's made, so Chromium lays a box out once, styled. One linked in a box comes after the page has laid the box out,
  // and Chromium lays all of it out again when it comes, in the email's font: an email near its limits held the tab
  // 2.5 s so, twice its time (note 320). Where the page can't make it (or makes it with no rules), a box links it.
  const EMAIL_CSS = d.body.dataset.emailCss || '';
  const EMAIL_SHEET = (() => {
    const text = d.body.dataset.emailStyle;
    if (!text || typeof window.CSSStyleSheet !== 'function' || !window.ShadowRoot || !('adoptedStyleSheets' in window.ShadowRoot.prototype)) return null;
    try {
      const sheet = new window.CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet.cssRules.length > 0 ? sheet : null;
    } catch (_) { return null; }
  })();
  const PICTURE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]*$/;
  const SHOW_PICTURES = "Load this email's pictures from the web. The sender may learn you opened it.";
  const WEB_MOST = 100;         // an email's web pictures asked for by its Show pictures; the rest stay empty
  const emails = new Map();     // id -> { id, key, host, root, web }: a box drawn
  const asText = new Map();     // id -> the key of its HTML, whose box shows nothing or would cost too much: its text shows
  const LATER = {};             // a box whose build the read's time ran out in (emailBox)
  const short = new Map();      // id -> { key, ms }: a build the read's time ran out in, and the time it was given
  // id -> { key, tree }: a tree the host sent, once (src/thread.js _postView), kept till its box is built or its text
  // shows for good, or till a post doesn't name its email by that key (the host sends it again then)
  const trees = new Map();
  const sentWith = new Map();   // id -> { Content-ID: data URI }, as the host sent them
  const askedFor = new Set();   // ids whose pictures were asked for
  const webShown = new Set();   // ids whose Show pictures he clicked
  const webGot = new Map();     // url -> data URI, or null: it couldn't be fetched
  const webAsked = new Set();   // urls asked for
  const boxId = new WeakMap();  // box -> id, while it waits to be seen
  const io = typeof window.IntersectionObserver === 'function'
    ? new window.IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) seen(e.target); }, { root: list, rootMargin: '200px' })
    : null;
  // a box grows as its pictures come, and as its stylesheet does where it's linked: a reader at the bottom stays there. A scroll is told
  // at the next frame, when a box may have grown again since: the page's own scroll, still where the page put it, says
  // nothing about where he wants to be.
  let stuck = true;     // at the bottom, as his last scroll left it
  let ownTop = null;    // where the page last scrolled the list to, until he scrolls it
  const scrollOwn = (top) => { list.scrollTop = top; ownTop = list.scrollTop; };
  list.addEventListener('scroll', () => {
    if (list.scrollTop === ownTop) return;
    ownTop = null;
    stuck = atBottom();
  }, { passive: true });
  const ro = typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(() => { if (stuck) scrollOwn(list.scrollHeight); }) : null;

  /** An email's box, drawn once for its HTML (its key), from the tree the host sent for it, with its load, its build
   *  given ms of the page's clock. null when its text shows: when the page has no tree for it, or it has nothing to
   *  show, can't be built, would take Chromium too long to lay out (its over), or the page too long to build (its build
   *  stopped at what one email may cost, EMAIL_MS, or having run that long past the time it was given, as a step begun
   *  runs to its end); each but the first is remembered for its HTML (asText), which isn't built again, and the host is
   *  told of the last two once. LATER when its build is stopped sooner, at the end of what's left of the read: the
   *  time it was given is kept (short), for the next read (message). It is watched, and asks for its pictures, only
   *  once a read shows it (shows). */
  function emailBox(m, ms) {
    const id = String(m.id);
    const was = emails.get(id);
    if (was && was.key === m.key) return was;
    if (asText.get(id) === m.key) return null;
    const kept = trees.get(id);
    if (!kept || kept.key !== m.key) return null;
    if (was && ro) ro.unobserve(was.host);
    emails.delete(id);
    let r = null;
    const began = performance.now(), until = began + ms;
    try { r = EMAIL.render(kept.tree, { onLink: (url, e) => vscode.postMessage({ type: 'openLink', url, plain: jiraLinks.isPlainClick(e) }), until }); } catch (_) { r = null; }
    const ran = performance.now() - began;   // one that ran what one email may cost would run so again
    if (r && r.stopped && ms < EMAIL_MS && ran < EMAIL_MS) { short.set(id, { key: m.key, ms }); return LATER; }
    short.delete(id);
    if (!r || !r.any || r.over || r.stopped) {
      asText.set(id, m.key);
      const why = r ? (r.stopped ? 'build' : r.over) : null;
      if (why) vscode.postMessage({ type: 'asText', why });
      return null;
    }
    const host = el('div', 'body email');
    const shadow = host.attachShadow({ mode: 'open' });
    if (EMAIL_SHEET) shadow.adoptedStyleSheets = [EMAIL_SHEET];
    else if (EMAIL_CSS) { const link = d.createElement('link'); link.rel = 'stylesheet'; link.href = EMAIL_CSS; shadow.append(link); }
    shadow.append(r.root);
    const x = { id, key: m.key, host, root: r.root, web: r.web, cids: r.cids.length > 0, load: typeof r.load === 'number' ? r.load : 1 };
    emails.set(id, x);
    fillSent(x);
    if (webShown.has(id)) fillWeb(x);
    return x;
  }
  /** A box a read shows: watched as it grows, and its pictures asked for once it is in view. */
  function shows(x) {
    if (ro) ro.observe(x.host);
    watchSent(x);
  }
  /** A box whose pictures sent with it aren't asked for yet, or came back failed: asked for once it is in view. Called
   *  at each read, so pictures the host couldn't read are asked for again at the next one. */
  function watchSent(x) {
    if (!x.cids || askedFor.has(x.id)) return;
    boxId.set(x.host, x.id);
    if (io) io.observe(x.host); else askSent(x.id);
  }
  function seen(host) {
    if (io) io.unobserve(host);
    const id = boxId.get(host);
    if (id !== undefined) askSent(id);
  }
  function askSent(id) {
    if (askedFor.has(id)) return;
    askedFor.add(id);
    vscode.postMessage({ type: 'pictures', id });
  }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /** The pictures sent with an email, by Content-ID as written, else in any case; only a picture is shown. */
  function fillSent(x) {
    const got = sentWith.get(x.id);
    if (!got) return;
    const lower = new Map(Object.keys(got).map((k) => [k.toLowerCase(), got[k]]));
    for (const img of x.root.querySelectorAll('img[data-cid]')) {
      const cid = img.dataset.cid;
      const src = own(got, cid) ? got[cid] : lower.get(cid.toLowerCase());
      if (typeof src === 'string' && PICTURE.test(src)) img.setAttribute('src', src);
    }
  }
  function fillWeb(x) {
    for (const img of x.root.querySelectorAll('img[data-web]')) {
      const src = webGot.get(img.dataset.web);
      if (typeof src === 'string' && PICTURE.test(src)) img.setAttribute('src', src);
    }
  }
  /** His Show pictures on one email: its first 100 web pictures, each asked for once in this page's life. */
  function showPictures(x, btn) {
    webShown.add(x.id);
    btn.remove();
    fillWeb(x);
    for (const url of x.web.slice(0, WEB_MOST)) {
      if (webAsked.has(url)) continue;
      webAsked.add(url);
      vscode.postMessage({ type: 'webPicture', id: x.id, url });
    }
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

  // What a read's emails cost, as their loads (each a share of what one email may cost, 1.2 s: a box's layout as
  // emailHtml.js counts it, a text's what TEXT_COST counts of TEXT_MOST, and what the page takes to build a box, by its
  // clock, of EMAIL_MS), may come to READ_LOAD, spent newest first: each email near what one may cost would keep the
  // tab busy for all of them, at each read. A box past what's left shows as text, and so do the boxes of the emails
  // before it (theirs aren't built); a text past it is cut where it would pass it (or left out, if none of its words
  // would show), and the emails before it are left out, as the older ones the host doesn't send are. A build is given
  // what's left, and what one email may cost at most, and is stopped there (emailBox): one stopped at what one email
  // may cost, or having run that long, shows its text, and one stopped sooner is left out with the emails before it.
  // The next read, whose boxes built already cost no building, builds it again only if it can give it a quarter more
  // time (MORE), or all one email may have: else its text shows, as a box past what's left does, and the next read's
  // are the same (note 320).
  const READ_LOAD = 1.25;
  const EMAIL_MS = TEXT_MOST / 1000;
  const MORE = 1.25;

  /** An email of the thread, with what's left of the read's load (read: { left, boxes }) spent on it; null when
   *  nothing is left, or so little that none of its words would show, and it is left out. */
  function message(m, read) {
    if (read.left <= 0) return null;
    let x = null;
    if (typeof m.key === 'string' && EMAIL && read.boxes) {
      const ms = Math.min(1, read.left) * EMAIL_MS, was = short.get(String(m.id));
      if (was && was.key === m.key && ms < EMAIL_MS && ms < was.ms * MORE) read.boxes = false;   // it would be stopped again
      else {
        const began = performance.now();
        x = emailBox(m, ms);
        read.left -= (performance.now() - began) / EMAIL_MS;   // its build, whatever it gave
        if (x === LATER || read.left <= 0) { read.left = 0; return null; }
        if (x && x.load > read.left) { x = null; read.boxes = false; }
      }
    }
    let shown;
    if (x) { read.left -= x.load; shown = x.host; shows(x); linkKeys(x.root); } else {
      const b = body(m.segments, Math.min(1, read.left) * TEXT_MOST);
      if (b.full && !b.words) { read.left = 0; return null; }
      read.left = b.full ? 0 : read.left - b.spent / TEXT_MOST;
      shown = b.out;
      if (m.junk === true) shown.dataset.junk = '1'; else linkKeys(shown);   // a junk email's words are only words
    }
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
    if (x && x.web.length && !webShown.has(x.id)) {
      const show = button('show-pictures', 'Show pictures', () => showPictures(x, show));
      show.title = SHOW_PICTURES;
      meta.append(show);
    }
    e.append(meta, people('to', 'To: ', m.to, m.toFaces));
    if (m.cc && m.cc.length) e.append(people('cc', 'CC: ', m.cc, m.ccFaces));
    e.append(shown);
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

  /** The keys of the Jira part's projects in a drawn body (an email's root, or a text body) become links that open the
   *  ticket there; with no projects, the links made before are undone. */
  function linkKeys(root) {
    jiraLinks.linkTicketKeys(root, linkProjects, d, (key) => vscode.postMessage({ type: 'openTicket', key }));
  }
  /** The Jira part's rules, as the host gives them (the page keeps only its projects): every body drawn is linked again. */
  function takeLinkRules(rules) {
    linkProjects = rules && Array.isArray(rules.projects) ? rules.projects.filter((p) => typeof p === 'string') : [];
    for (const x of emails.values()) linkKeys(x.root);
    for (const b of d.querySelectorAll('.messages .msg > .body:not(.email)')) if (!b.dataset.junk) linkKeys(b);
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
    const read = { left: READ_LOAD, boxes: true }, laid = [];
    for (let i = t.messages.length - 1; i >= 0; i--) {
      const e = message(t.messages[i], read);
      if (!e) break;
      laid.push(e);
    }
    older.hidden = !t.older && laid.length === t.messages.length;
    list.replaceChildren(older, ...laid.reverse());
    scrollOwn(stick ? list.scrollHeight : was);
    stuck = atBottom();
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
      const named = new Map();   // id -> the key this post names the email's HTML by
      for (const x of t.messages) {
        if (!x || typeof x.key !== 'string') continue;
        named.set(String(x.id), x.key);
        if (x.tree && typeof x.tree === 'object') trees.set(String(x.id), { key: x.key, tree: x.tree });
      }
      showThread(t);
      for (const [id, k] of trees) {   // let go: one not named so, built, or whose text shows for good
        const built = emails.get(id);
        if (named.get(id) !== k.key || asText.get(id) === k.key || (built && built.key === k.key)) trees.delete(id);
      }
    } else if (t.type === 'failed') {
      if (typeof t.error === 'string') replyFailed(t); else showFailure(t);   // a reply that failed, or a thread that couldn't be read
    } else if (t.type === 'linkRules') takeLinkRules(t.rules);
    else if (t.type === 'typed') vscode.postMessage({ type: 'typed', typed: unsentIn() });
    else if (t.type === 'chat') showChat(t.chat === true);
    else if (t.type === 'chatNote') { if (typeof t.text === 'string') { chatNote.textContent = t.text; chatNote.hidden = !t.text; } }
    else if (t.type === 'notice') note(t.id, t.text);
    else if (t.type === 'checking') replyChecking(t);
    else if (t.type === 'sent') replySent(t);
    else if (t.type === 'pictures') {
      const id = String(t.id);
      if (t.failed === true) { askedFor.delete(id); return; }   // asked for again at the next read (watchSent)
      if (!t.pictures || typeof t.pictures !== 'object') return;
      sentWith.set(id, t.pictures);
      if (emails.has(id)) fillSent(emails.get(id));
    } else if (t.type === 'webPicture') {
      if (typeof t.url !== 'string') return;
      webGot.set(t.url, typeof t.src === 'string' ? t.src : null);
      for (const x of emails.values()) if (webShown.has(x.id)) fillWeb(x);
    }
  });

  const typed = unsentIn();
  vscode.postMessage(Object.assign({ type: 'ready' }, out ? { out } : {}, typed.length ? { typed } : {}));
})();
