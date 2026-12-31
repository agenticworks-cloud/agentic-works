'use strict';
// What a click in a chat's page opens in VS Code, in the window of the click (note 225): a message, a list, the file
// dialog, a file, an address, a page of ours, the microphone. here() opens each in this window; there() has the same
// functions, and asks the window that shows the page, whose answerAsk opens it with its own here(). So what a click
// leads to is written once for both, each function with one plain object in and a plain value out, undefined when it
// was dismissed.
// An ask holds up only the click it came from, and a window that goes before it answers has dismissed it. What another
// window sends is checked field by field, an ask's arguments and its answer alike: an ask that doesn't fit is left, an
// answer that doesn't is none, and either way the log has a line, never with what it says.
// One ask comes from no click: whether an agent's command may have a hidden value (secretUse; note 721). Its answer is
// his alone, so a window that has gone, or couldn't ask him, has given none; and either of two windows may ask the
// other, a guest its office too.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { isWords, isText, isFlag, isObject, areTexts, maybe, misfit } = require('./fits');
const { openThroughJira, openKey } = require('./jiraLinks');
const { ListedMarkdown } = require('./listedMarkdown');

const CONNECTIONS_COMMAND = 'agenticWorks.connections';   // Agentic Works' Connections page, at a row ({ row }); the Sessions view's button opens it
// files a link opens in VS Code's own viewer rather than as text (an SVG stays text, as VS Code opens it)
const BINARY_VIEW = /\.(png|jpe?g|gif|webp|bmp|ico|pdf)$/i;
const ADDRESS = /^https?:\/\//i;       // what is opened for another window: a command: or file: address would run or open what no click showed
const SAY = { info: 'showInformationMessage', warn: 'showWarningMessage', error: 'showErrorMessage' };
const PHASES = ['starting', 'recording', 'transcribing', 'idle'];   // of a dictation (voiceHost.js)
const NOT_THERE = "That window isn't connected just now.";   // whose chat can't be shown: it has gone since the list was drawn, or its number differs
const CLOSED = 'That chat was closed.';   // one of this window's own, which has gone since the list was drawn
const UNKNOWN = Symbol('unknown');     // the value of what this window can't do: the window that asked is told so
// characters of an ask for a hidden value: the longest command it is asked for, with each of its characters written out
// (askText in secretServer.js), and what some 40 values are named by. One that is longer isn't shown, never cut
const LONGEST_ASK = 20000;
const READ_MS = 1000;                  // nobody has read that ask within so long: an Allow that comes sooner isn't his answer to it

const isCount = (x) => Number.isInteger(x) && x >= 0;
const isItem = (x) => isObject(x) && isText(x.label) && maybe(isWords)(x.description) && maybe(isWords)(x.detail);
const isAsk = (x) => isText(x) && x.length <= LONGEST_ASK;

/** An object's fields that are set: VS Code is given no option that was left out. */
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** Why an input box doesn't take `text`: `empty` for a blank one, `tooLong` past `max` characters; else null. */
function wrong(text, { empty, max, tooLong }) {
  const said = text.trim().replace(/\s+/g, ' ');
  if (empty && !said) return empty;
  return max && said.length > max ? tooLong : null;
}

/**
 * What opens in this window, whose PerchView is `view`:
 * - message({ level: 'info'|'warn'|'error', text, detail, modal, buttons, close }): the button pressed. `detail` is a
 *   modal message's; `close` is the button that Escape stands for.
 * - pick({ items, title, placeHolder, matchOnDescription }): the index of the item chosen; each has a label, and may
 *   have a description and a detail.
 * - input({ title, value, select, prompt, placeHolder, empty, max, tooLong }): the text typed. `select`: its value is
 *   chosen to begin with. What `wrong` finds is said as he types, and isn't taken.
 * - files({ title, placeHolder, folder }): the paths picked in VS Code's dialog, which opens in `folder`. For a page of
 *   another window they are put in its box there, and the answer has no value (sharedTabs.js, DOES.ask).
 * - showFile({ file, from, to, listed }): a file by its whole path, beside the chats, at its lines from `from` to `to`
 *   (0: none). `listed`: a row of the side bar's lists, whose Markdown opens rendered (listedMarkdown.js).
 * - showText({ text, language }, { at }): a text with no file. Where the extension has it as a document of its own, at
 *   the address `at`, this window opens that; no other window is told of it.
 * - openAddress({ url, browser }), or ({ ticket }): an address, in the Jira part where it is one of its own, unless it
 *   is for the `browser`; or a ticket there, by its key.
 * - copy({ text }): to the clipboard.
 * - page({ name, profile, vendor, file, device, chat }, { from }): one of our own pages or sign-ins (PAGES, below), by
 *   the profile's or the chat's id. A sign-in's value is whether it went through; Add a profile's the new one's id.
 *   `from` is the window that asks for it, by its end of the connection, none for a click here: the permission switches
 *   are that window's.
 * - dictate({ do: 'start'|'stop'|'cancel' }, { page, onMore }): the words said into this computer's microphone, for the
 *   page `page` of another window, `onMore` being told of the events on the way (VoiceHost.dictate). They are put in
 *   that page's box there, as files are, and the answer has no value.
 * - showChat({ pid, sid, fill }): a chat's tab, in front, with `fill` in its box: the chat of the window `pid`, or with
 *   no `pid`, or this window's, one of its own. Where it can't be shown, a line says why.
 * - secretUse({ text, detail }): whether he lets an agent's command have a hidden value, asked in these words. True for
 *   a click on Allow alone, once he can have read them (READ_MS): sooner, he is asked again. False for Deny, and for
 *   the dialog dismissed. Undefined where VS Code couldn't show it: he wasn't asked. The log says so, but not what
 *   failed, as that may have the words, which no log is to have.
 * Each calls VS Code before it returns, so what opens for a click here opens at once.
 */
function here({ vscode, view }) {
  const run = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  /** A file as text, in the group in front: one that the user is to change. */
  const openText = async ({ file }) => { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file))); };

  const PAGES = new Map(Object.entries({
    async connections({ profile }) {
      const p = view.profileOf(profile);
      try { await run(CONNECTIONS_COMMAND, ...(p ? [{ row: 'profile:' + p.id }] : [])); } catch (_) { /* Perch on its own: no Agentic Works to answer */ }
    },
    addProfile: ({ vendor }) => new Promise((asked) => { view.addProfile({ vendor, asked }); }),
    // both files are made, if need be, by the window whose chat it is
    gatewayFile: openText,
    settingsFile: openText,
    gatewayKey({ profile }) { if (profile) view.addProfile({ edit: profile }); else view.setUpGateway(view.fileColumn(), { getKey: !!view.companyGateway() }); },
    signIn: ({ profile }) => view.profileSignIn(profile),
    meterLogin: ({ profile }) => view.logIn(profile),
    budgetSignIn: () => view.runBudget('signIn'),
    connectClaude: () => run('perch.connectClaude'),
    codexLogin: ({ device }) => view.codexLoginRun(device ? 'Device Code' : 'Log In'),
    permissions: ({ chat }, from) => (from ? view.others.tabs.openSwitches(from, chat) : view.permissionsTab.open(chat)),
  }));

  return {
    async message({ level, text, detail, modal, buttons = [], close }) {
      const shown = close === undefined ? buttons : buttons.map((title) => (title === close ? { title, isCloseAffordance: true } : { title }));
      const picked = await vscode.window[SAY[level]](text, ...(modal ? [{ modal, detail }] : []), ...shown);
      return close === undefined ? picked : (picked || { title: close }).title;
    },

    async pick({ items, title, placeHolder, matchOnDescription }) {
      const at = items.indexOf(await vscode.window.showQuickPick(items, given({ title, placeHolder, matchOnDescription })));
      return at < 0 ? undefined : at;
    },

    async input({ title, value = '', select, prompt, placeHolder, empty, max, tooLong }) {
      return vscode.window.showInputBox({ ...given({ title, value, prompt, placeHolder }), ...(select ? { valueSelection: [0, value.length] } : {}),
        validateInput: (v) => wrong(v, { empty, max, tooLong }) });
    },

    async files({ title, placeHolder, folder }) {
      // VS Code's own dialog on Windows and Linux picks files or folders, never both (asked for both, it picks
      // folders), so there it asks which first; the dialog of macOS, a remote window and the web takes both
      const env = vscode.env || {}, web = vscode.UIKind && env.uiKind === vscode.UIKind.Web;
      let files = true, folders = true;
      if (process.platform !== 'darwin' && !env.remoteName && !web) {
        const which = await vscode.window.showQuickPick([{ label: '$(file) Files…', files: true }, { label: '$(folder) Folders…', files: false }], { placeHolder });
        if (!which) return undefined;
        files = which.files; folders = !which.files;
      }
      const picked = await vscode.window.showOpenDialog({ canSelectMany: true, canSelectFiles: files, canSelectFolders: folders, openLabel: 'Add', defaultUri: vscode.Uri.file(folder), title });
      return picked && picked.map((u) => u.fsPath);
    },

    async showFile({ file, from = 0, to = 0, listed = false }) {
      const isFile = () => { try { return path.isAbsolute(file) && fs.statSync(file).isFile(); } catch (_) { return false; } };
      try {
        if (!isFile()) throw new Error('There is no such file.');
        const uri = vscode.Uri.file(file), viewColumn = view.besideChats();
        // an image or a PDF is not text, which openTextDocument refuses: VS Code opens it as the Explorer would
        if (BINARY_VIEW.test(file)) { await run('vscode.open', uri, { viewColumn }); return; }
        if (listed && !from && ListedMarkdown.is(file)) { await view.listedMarkdown.open(uri, viewColumn); return; }
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { viewColumn, ...(from ? { selection: new vscode.Range(from - 1, 0, Math.max(from, to) - 1, 0) } : {}) });
      } catch (e) { vscode.window.showWarningMessage(`Perch: ${file} could not be opened. ${e.message}`); }
    },

    async showText({ text, language }, { at } = {}) {
      if (at === undefined) { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ content: text, language }), { preview: true }); return; }
      // Agentic Works' own rules: read-only. They are always rendered, and no choice is read from them: VS Code doesn't
      // turn such a document's text back into its page
      try { await run('vscode.open', vscode.Uri.parse(at), { viewColumn: view.besideChats() }); }
      catch (e) { vscode.window.showWarningMessage(`Perch: Agentic Works' own rule could not be shown. ${e.message}`); }
    },

    async openAddress({ url, browser, ticket }) {
      if (ticket !== undefined) await openKey(vscode, ticket);
      else if (browser) await vscode.env.openExternal(vscode.Uri.parse(url));
      // given as a string, which VS Code opens as it is: a Uri's query it decodes and encodes again, and a Safe Links
      // wrapper's inner "?" would come out "%253F" (note 411; note 320)
      else await openThroughJira(vscode, url, (u) => vscode.env.openExternal(u));
    },

    async copy({ text }) { await vscode.env.clipboard.writeText(text); },

    async page({ name, ...args }, { from } = {}) {
      const open = PAGES.get(name), got = open ? await open(args, from) : UNKNOWN;
      return isObject(got) ? undefined : got;   // a panel, or what a run came to: this window's alone
    },

    dictate: ({ do: what }, { page, onMore }) => view.voice.dictate(what, page, onMore),

    async showChat({ pid, sid, fill }) {
      if (pid !== undefined && pid !== process.pid) {
        if (!view.others.open(pid, sid, { fill })) vscode.window.showWarningMessage(NOT_THERE);
        return;
      }
      const s = view.get(sid), side = view.sidebar.view;
      if (!s) { vscode.window.showWarningMessage(CLOSED); return; }
      view.activate(sid);
      view.deliver(sid, fill, 'fill');
      if (s.location === 'sidebar' && side && side.show) side.show(true);
    },

    async secretUse({ text, detail }) {
      // Deny is first, as VS Code gives the first button the keyboard: he may be typing in a chat as this opens, and
      // his Space or Enter is a no then. With the close affordance it would go last, wherever it stands; so neither has
      // it, and VS Code adds a Cancel. A Tab or an arrow leads from Deny to Allow, though, and ⌘D presses that on a
      // Mac: so an Allow that comes before he can have read it asks again
      for (;;) {
        const at = view.now();
        let picked;
        try { picked = await vscode.window.showWarningMessage(text, { modal: true, detail }, { title: 'Deny' }, { title: 'Allow' }); }
        catch { view.trace("secret values: the ask couldn't be shown, so nobody was asked in this window"); return undefined; }
        if (!picked || picked.title !== 'Allow') return false;
        if (view.now() - at >= READ_MS) return true;
      }
    },
  };
}

/** Whether `ev` is an event of a dictation, for the page that speaks: how far it is, or a line on how it ended. */
const isVoice = (ev) => isObject(ev) && !Object.values(ev).some(isObject)
  && (ev.kind === 'voice' ? PHASES.includes(ev.phase) : (ev.kind === 'note' || ev.kind === 'error') && isText(ev.text));

/**
 * here()'s functions, in the window that `ask` asks. ask(name, args, { onMore }) gives undefined where it can't be
 * asked, else the asker's own promise (createAsker): of its answer, undefined for none, and never rejected. Not one
 * made of that promise, which would settle some ticks later: of the answers to secretUse the first counts. An answer
 * that couldn't have come of what was asked is none either, and `log` gets a line; so it does for such an event of a
 * dictation, which is left. A message's answer is undefined, too, where it has a `close`: that window gave none, which
 * isn't his Escape.
 */
function there(ask, { log }) {
  const left = (what, name) => log(`left an ask's ${what}, "${name}": it doesn't fit`);
  /** That ask's answer, where it `fits`. */
  async function answerOf(name, args, fits, o) {
    const x = await ask(name, args, o);
    if (x === undefined || fits(x)) return x;
    left('answer', name);
    return undefined;
  }
  /** An ask with nothing to answer. */
  const tell = (name) => (args) => answerOf(name, args, () => false);
  return {
    message: (args) => answerOf('message', args, (x) => (args.buttons || []).includes(x)),
    pick: ({ items, ...options }) => answerOf('pick', { ...options, items: items.map(({ label, description, detail }) => given({ label, description, detail })) },
      (x) => isCount(x) && x < items.length),
    input: (args) => answerOf('input', args, (x) => isWords(x) && !wrong(x, args)),
    files: (args) => answerOf('files', args, areTexts),
    showFile: tell('showFile'),
    showText: tell('showText'),
    openAddress: tell('openAddress'),
    copy: tell('copy'),
    page: (args) => answerOf('page', args, args.name === 'addProfile' ? isText : isFlag),
    dictate: (args, { onMore }) => answerOf('dictate', args, isText, { onMore: (ev) => { if (isVoice(ev)) onMore(ev); else left('event', 'dictate'); } }),
    showChat: tell('showChat'),
    secretUse: (args) => answerOf('secretUse', args, isFlag),
  };
}

/**
 * The asks sent to one window. `send` sends it a message, and returns false once it can't; `onUnknown(page)` is told of
 * an ask that window doesn't know, by the page it was for.
 * - ask(name, args, { page, onMore }): there()'s, for the page `page`.
 * - answered(msg): that window's answer, or, in `more`, what it tells on the way. One to no ask here does nothing: its
 *   page has gone since.
 * - gone(page): that page has closed; with none named, the window has gone. What was asked for it is dismissed.
 */
function createAsker(send, { onUnknown }) {
  const asked = new Map();   // those with no answer yet, by id: { page, onMore, done }
  function end(id, value) {
    const { done } = asked.get(id);
    asked.delete(id);
    done(value);
  }
  return {
    ask: (name, args, { page, onMore = () => {} }) => new Promise((done) => {
      const id = randomUUID();   // one that no other connection's answer could have
      asked.set(id, { page, onMore, done });
      if (!send({ t: 'ask', id, page, ask: name, args })) end(id);
    }),
    answered({ id, value, more, unknown }) {
      const a = asked.get(id);
      if (!a) return;
      if (more !== undefined) { a.onMore(more); return; }
      end(id, unknown ? undefined : value);
      if (unknown) onUnknown(a.page);
    },
    gone(page) { for (const [id, a] of asked) if (page === undefined || a.page === page) end(id); },
  };
}

/** What each answer has, and what fits each: its `value`, or `more`, is checked by what was asked (there). */
const ANSWER = { id: isText, unknown: maybe(isFlag) };

/** What each ask has, by its name: its arguments, and what fits each. One not named here is no fault. */
const ASKS = new Map(Object.entries({
  message: { level: (x) => Object.hasOwn(SAY, x), text: isText, detail: maybe(isWords), modal: maybe(isFlag), buttons: maybe(areTexts),
    close: (x, { buttons = [] }) => x === undefined || buttons.includes(x) },
  pick: { items: (x) => Array.isArray(x) && x.every(isItem), title: maybe(isWords), placeHolder: maybe(isWords), matchOnDescription: maybe(isFlag) },
  input: { title: maybe(isWords), value: maybe(isWords), select: maybe(isFlag), prompt: maybe(isWords), placeHolder: maybe(isWords),
    empty: maybe(isWords), max: maybe(isCount), tooLong: maybe(isWords) },
  files: { title: maybe(isWords), placeHolder: maybe(isWords), folder: isText },
  showFile: { file: isText, from: maybe(isCount), to: maybe(isCount), listed: maybe(isFlag) },
  showText: { text: isWords, language: isText },
  openAddress: { url: (x, { ticket }) => (x === undefined ? ticket !== undefined : isWords(x) && ADDRESS.test(x)), browser: maybe(isFlag), ticket: maybe(isText) },
  copy: { text: isWords },
  page: { name: isText, profile: maybe(isText), vendor: maybe(isText), file: maybe(isText), device: maybe(isFlag), chat: maybe(isText) },
  dictate: { do: (x) => ['start', 'stop', 'cancel'].includes(x) },
  showChat: { pid: maybe(isCount), sid: isText, fill: maybe(isWords) },
  secretUse: { text: isAsk, detail: isAsk },
}));

/** Why an ask with these fields doesn't fit; '' when it does. */
function whyNot(shape, page, args) {
  if (!isText(page)) return "its page doesn't fit";
  if (!isObject(args)) return 'it has nothing to go by';
  const field = misfit(shape, args);
  return field ? `its ${field} doesn't fit` : '';
}

/**
 * Does what another window asks in its message, { id, page, ask, args }, with `ui`, this window's here(), and answers
 * it with `send`: { t: 'answer', id }, with a `value`; with `more`, what is told on the way; or with `unknown`, for
 * what this window doesn't know or can't do. `from` is that window's end of the connection. What doesn't fit, and what
 * fails, is answered without a value, and `log` gets a line. Never throws.
 */
async function answerAsk(ui, { id, page, ask, args }, send, { from, log = () => {} } = {}) {
  if (!isText(id)) { log("left an ask: its id doesn't fit"); return; }
  const answer = (x) => { send({ t: 'answer', id, ...x }); };
  const shape = ASKS.get(ask);
  if (!shape) { answer({ unknown: true }); return; }
  const why = whyNot(shape, page, args);
  if (why) { log(`left an ask, "${ask}": ${why}`); answer({}); return; }
  let value;
  try { value = await ui[ask](args, { page, from, onMore: (more) => answer({ more }) }); }
  catch (e) { log(`an ask, "${ask}": ${(e && e.stack) || e}`); }
  answer(value === UNKNOWN ? { unknown: true } : { value });
}

module.exports = { here, there, createAsker, answerAsk, ANSWER, CONNECTIONS_COMMAND };
