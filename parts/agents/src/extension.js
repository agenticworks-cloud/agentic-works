'use strict';
// files a link opens in VS Code's own viewer rather than as text (an SVG stays text, as VS Code opens it)
const BINARY_VIEW = /\.(png|jpe?g|gif|webp|bmp|ico|pdf)$/i;
const vscode = require('vscode');
const { randomBytes, randomUUID } = require('crypto');
const { ClaudeAgent, headlessLaunch } = require('./claudeAgent');
const { CodexAgent } = require('./codexAgent');
const { getHtml } = require('./webview');
const { getGatewayFormHtml } = require('./gatewayForm');
const { getConnectClaudeHtml } = require('./connectClaude');
const Connections = require('./claudeConnections');
const { loadClaudeModels, loadCodexModels, normalizeCommands, builtinCommand, modelEntry, modelLabel, sameModel, fallbackNote } = require('./models');
const { MeterHost } = require('./meterHost');
const { ERRORS: METER_ERRORS } = require('./meter');
const { VoiceHost } = require('./voiceHost');
const { CodeIndex } = require('./codeIndex');
const { resolveProgram, sdkCodex, sdkClaude, terminalRun } = require('./binaries');
const codexAuth = require('./codexAuth');
const { bedrockConfig, bedrockModel, configArgs } = require('./codexBedrock');
const Gateway = require('./gateway');
const { createPermissionsHost, describeAllowed, ROWS: PERMISSION_ROWS } = require('./permissions');
const { checkKey, probeBaseUrls } = require('./gatewayCheck');
const KeyCommand = require('./keyCommand');
const KEY_ALREADY_RUNNING = 'A key is already being fetched; wait for it to finish.';
// the gateway budget (note 204): the company's budget command, when it is run, and its reading in words
const { runBudgetCommand } = require('./budgetCommand');
const { BudgetReader } = require('./budgetReader');
const Budget = require('./budget');
const BUDGET_SIGN_IN_OPEN = 'A gateway sign-in is open in a window; finish it or close it, then try again.';
const TerminalClaude = require('./terminalClaude');
const { companyFile, readCompany, companyEmailEnv, EMAIL_KEY } = require('./company');
const { startBarIcon } = require('./barIcon');
const { workingIcons } = require('./workingIcon');
const { splashIcons } = require('./splashIcon');
const { chooseFirstTab } = require('./firstTab');
const Prices = require('./prices');
const { shortModel } = require('./relay');
const { listSessions, renameSession, deleteSession, forkSession, loadTranscript, cleanTitle, ago, titleOf, sessionUsage, claudeSessionUsage } = require('./sessionStore');
const Handoff = require('./handoff');
const { text: secretText, maskText } = require('./toolSecrets');
const { RULES: SECRET_RULES } = require('./secretCheck');
const Topic = require('./topic');
const PrSessions = require('./prSessions');
const ItemChats = require('./itemChats');
const { phaseOfSkill, skillOfSlash, resolveSkill, workflowOf, ledgerOfInput, taskProgress } = require('./phase');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver');

const VENDOR = { claude: 'Claude', codex: 'Codex' };
/** A phase as src/phase.js finds it, with Build's hints for its task count when it has them. */
const phaseCopy = (f) => Object.assign({ phase: f.phase, skill: f.skill }, typeof f.args === 'string' ? { args: f.args } : {}, typeof f.ledger === 'string' ? { ledger: f.ledger } : {});
const MODE_NAMES = { default: 'Ask', acceptEdits: 'Edits', plan: 'Plan', auto: 'Auto', bypassPermissions: 'Bypass', 'read-only': 'Read only', 'workspace-write': 'Workspace', 'danger-full-access': 'Full access' };

const MODES = {
  claude: ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'],
  codex: ['read-only', 'workspace-write', 'danger-full-access'],
};
// '' means "leave it to the agent's default". These lists are only the fallback used until the
// agent's own model catalog has loaded; after that, each model supplies its own effort levels.
const EFFORTS = {
  claude: ['', 'low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['', 'minimal', 'low', 'medium', 'high', 'xhigh'],
};
const STATE_KEY = 'perch.sessions.v1';
const GATEWAY_DEFAULT_KEY = 'perch.claude.newTabsOnGateway';   // true once the gateway was chosen for a tab, until the subscription or API / Bedrock is; new Claude tabs follow it
const REFUSED_LOGIN_KEY = 'perch.codex.refusedLogin';   // the authStamp of the Codex login Codex last refused here, until auth.json holds another
const CONNECTION_CONTEXT = 'perch.connection';   // a number that goes up whenever the answer of perch.connectionState changes (Agentic Works' Connections page, note 110)
const CONNECTION_FRESH_MS = 8000;   // a fresh ask waits for its checks this long at most: below the root's 10 s (note 110, call 47)
const CONNECTION_STALE_MS = 300000;  // a plain ask starts a check again when its answer is older than this
const UNSANDBOXED_KEY = 'perch.codex.unsandboxed';   // { hostname: true } for machines where Codex's sandbox cannot start
const PANEL_TYPE = 'perch.session';   // the webview panel type of an editor tab
const GATEWAY_PANEL_TYPE = 'perch.gatewaySetup';   // Agents: Set Up a Gateway…'s form
const CONNECT_PANEL_TYPE = 'perch.connectClaude';   // Agents: Connect Claude…'s panel
/**
 * What Connect Claude says of an error: its message when it is Node's own (a system call's, which names a code and a
 * path) or a sentence of Perch's (marked `said`); anything else in fixed words, since its text could quote a key.
 */
const connectErrorText = (e) => (e && typeof e.message === 'string' && (e.said || (typeof e.code === 'string' && e.syscall)) ? e.message : 'Something went wrong there. Try again.');
const NOT_PLAIN_JSON = "~/.claude/settings.json isn't plain JSON, so it was left alone.";
const OWN_BACKENDS = ['subscription', 'api', 'apiKey'];   // a Claude tab's backend of its own: the subscription, API / Bedrock, or the Anthropic API key Connect Claude saved
const CLAUDE_BACKENDS = [...OWN_BACKENDS, 'gateway'];   // where a Claude tab's model and effort are chosen for (Session.settleBackend)
const CHOICES_KEY = 'perch.claude.choiceByBackend';   // { [backend]: { model, effort } }: the last chosen on each, in any tab, for a tab new to it
/** A model and effort as saved, or null. */
const choiceOf = (c) => (c && typeof c === 'object' && typeof c.model === 'string' && typeof c.effort === 'string' ? { model: c.model, effort: c.effort } : null);
// how long to wait for VS Code to bring back editor tabs before opening them ourselves (shortened by the tests)
const RESTORE_GRACE_MS = Number(process.env.PERCH_RESTORE_GRACE_MS) > 0 ? Number(process.env.PERCH_RESTORE_GRACE_MS) : 4000;
// how long after a Perch tab leaves a group its lock is looked at: a tab that takes the place of another opens a moment
// after the old one closes (shortened by the tests)
const UNLOCK_DELAY_MS = Number(process.env.PERCH_UNLOCK_DELAY_MS) > 0 ? Number(process.env.PERCH_UNLOCK_DELAY_MS) : 150;
// Icons are read at runtime from the vendors' own installed extensions. perch ships no logos.
const VENDOR_EXTENSIONS = { claude: 'anthropic.claude-code', codex: 'openai.chatgpt' };

/**
 * Each vendor extension ships a glyph (its activity-bar icon, a single-colour shape) and a
 * marketplace image (the glyph inverted on a filled tile). The glyph is what the vendor shows
 * on its own tabs, so it is preferred; the image is the fallback. Where the company's mark is
 * Claude's, Claude's own comes too, as `vendor`: a Claude tab off the gateway shows it (note 101).
 * @returns {{ icons: Record<string,{glyph?:string,image?:string,tint?:string,vendor?:{glyph?:string,image?:string}}>, roots: any[] }}
 */
function vendorIcons(webview, own = {}) {
  const icons = {}; const roots = [];
  for (const [kind, id] of Object.entries(VENDOR_EXTENSIONS)) {
    const vendor = own[kind] && kind !== 'claude' ? null : vendorIcon(webview, id);
    if (own[kind]) {   // the company file's mark for this kind: its shape, in the theme's text colour
      icons[kind] = { glyph: webview.asWebviewUri(vscode.Uri.file(own[kind].light)).toString(), tint: 'var(--vscode-foreground)' };
      roots.push(vscode.Uri.file(require('path').dirname(own[kind].light)));
      if (vendor) { icons[kind].vendor = vendor.entry; roots.push(vendor.root); } else if (kind === 'claude') icons[kind].vendor = {};   // no Claude Code: the letter, never the mark
      continue;
    }
    if (vendor) { icons[kind] = vendor.entry; roots.push(vendor.root); }
  }
  return { icons, roots };
}

/** The installed vendor extension `id`'s glyph and image, for a page, and the folder they are in; null if it has none. */
function vendorIcon(webview, id) {
  try {
    const ext = vscode.extensions.getExtension(id);
    if (!ext || !ext.packageJSON) return null;               // not installed: the page falls back to a letter
    const pj = ext.packageJSON, bar = barGlyph(pj);
    const uri = (rel) => webview.asWebviewUri(vscode.Uri.joinPath(ext.extensionUri, rel)).toString();
    const entry = {};
    if (bar) entry.glyph = uri(bar);
    if (typeof pj.icon === 'string' && pj.icon) entry.image = uri(pj.icon);
    return entry.glyph || entry.image ? { entry, root: ext.extensionUri } : null;
  } catch (_) { return null; }   // fall back to the letter badge
}

/** A vendor extension's glyph, the first .svg icon of its views' containers, relative to the extension; or undefined. */
function barGlyph(pj) {
  const containers = (pj.contributes && pj.contributes.viewsContainers) || {};
  return [...(containers.activitybar || []), ...(containers.secondarySidebar || []), ...(containers.panel || [])]
    .map((c) => c && c.icon).find((i) => typeof i === 'string' && /\.svg$/i.test(i));
}

/** The file of the glyph of `kind`'s installed vendor extension; undefined if it isn't installed or has none. */
function vendorGlyphFile(kind) {
  try {
    const ext = vscode.extensions.getExtension(VENDOR_EXTENSIONS[kind]);
    const glyph = ext && ext.packageJSON && barGlyph(ext.packageJSON);
    return glyph ? vscode.Uri.joinPath(ext.extensionUri, glyph).fsPath : undefined;
  } catch (_) { return undefined; }
}
const MAX_HISTORY = 2000;
const EXPLORER_TABS = ['sessions', 'skills', 'mcp', 'agents', 'commands'];   // the Perch view's explorer, when it holds no tab
const EXPLORER_TAB_KEY = 'perch.explorer.tab';
const SECRET_ALLOWED_KEY = 'perch.secretCheck.allowed';   // SHA-256 hex of each value the user said is not a secret (note 110); never the value
const MAX_PAST_SHOWN = 1000;   // entries of a switched tab's earlier transcript shown, as sessionStore shows of one record
const MAX_KEPT_BYTES = 1500000;    // thumbnails saved with a tab, all messages together: about fifty screenshots at 320 px
// what both agents take as an image. The size is of the base64 text, which is what the services measure.
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGES = 8, MAX_IMAGE_CHARS = 5000000;
const MAX_THUMB_CHARS = 80000;   // a thumbnail is kept in the transcript; the image itself is not
const MANY_IMAGES = 20;   // past this many images in a request, the API refuses any image of 2000 px or more; the agent keeps every earlier image until it compacts

/** The images of a message that can be sent, and how many of those offered cannot. */
function usableImages(list) {
  const all = Array.isArray(list) ? list : [], images = [];
  for (const i of all) {
    if (images.length >= MAX_IMAGES) break;
    if (i && IMAGE_TYPES.includes(i.mime) && typeof i.data === 'string' && i.data && i.data.length <= MAX_IMAGE_CHARS && /^[A-Za-z0-9+/]+={0,2}$/.test(i.data)) images.push({ mime: i.mime, data: i.data, thumb: thumbOf(i) });
  }
  return { images, dropped: all.length - images.length };
}
/** A small rendering of the image, as a data URL, for the transcript. The page makes it; the host only checks it is one. */
function thumbOf(i) {
  const t = i && i.thumb;
  return typeof t === 'string' && t.length <= MAX_THUMB_CHARS && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(t) ? t : '';
}

// a working tab's icon: the window's drawing, a copy of the company's working icon ({ light, dark } paths)
const drawnIcon = (pair) => ({ light: vscode.Uri.file(pair.light), dark: vscode.Uri.file(pair.dark) });

/**
 * The icon of an editor tab. VS Code tints nothing here, so the file must carry its own colour: Claude's glyph is
 * already orange; ChatGPT's comes in a black and a white version, for light and dark themes.
 */
function tabIcon(kind, own = {}) {
  if (own[kind]) return { light: vscode.Uri.file(own[kind].light), dark: vscode.Uri.file(own[kind].dark) };   // the company file's mark
  try {
    const ext = vscode.extensions.getExtension(VENDOR_EXTENSIONS[kind]);
    if (!ext || !ext.packageJSON) return undefined;
    const pj = ext.packageJSON, glyph = barGlyph(pj);
    const at = (rel) => vscode.Uri.joinPath(ext.extensionUri, rel);
    const exists = (rel) => { try { return require('fs').existsSync(require('path').join(ext.extensionUri.fsPath || ext.extensionPath || '', rel)); } catch (_) { return false; } };
    if (glyph && /white/i.test(glyph)) {            // a white glyph is for dark themes; look for its dark twin
      const black = glyph.replace(/white/i, (m) => (m === 'White' ? 'Black' : m === 'WHITE' ? 'BLACK' : 'black'));
      if (exists(black)) return { light: at(black), dark: at(glyph) };
      return typeof pj.icon === 'string' && pj.icon ? at(pj.icon) : at(glyph);
    }
    if (glyph) return at(glyph);
    return typeof pj.icon === 'string' && pj.icon ? at(pj.icon) : undefined;
  } catch (_) { return undefined; }
}

/** A tab's name without the marks a tab's title carries while its session waits, or carried while it worked before its icon spun. */
function tabName(label) { return String(label || '').replace(/^\u25cf /, '').replace(/ \u2026$/, ''); }

function isPerchTab(t) { return !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(PANEL_TYPE)); }

function isUri(v) { return !!(v && typeof v === 'object' && typeof v.scheme === 'string'); }

/** Every resource a tab shows: its file, both sides of a diff, each pair of a multi-file diff, the files of a merge. */
function tabUris(t) {
  const out = [], add = (v) => { if (isUri(v)) out.push(String(v)); };
  for (const v of Object.values((t && t.input) || {})) if (Array.isArray(v)) { for (const d of v) Object.values(d || {}).forEach(add); } else add(v);
  return out;
}

/** The ids `workbench.editor.autoLockGroups` knows a tab's editor by, as far as the tab API tells. */
function editorIds(t) {
  const i = t && t.input;
  if (!i) return [];
  if (typeof vscode.TabInputTerminal === 'function' && i instanceof vscode.TabInputTerminal) return ['terminalEditor'];
  const ids = [];
  if (typeof i.viewType === 'string') ids.push(i.viewType);           // a webview's (mainThreadWebview-…) or a custom editor's
  if (typeof i.notebookType === 'string') ids.push(i.notebookType);
  if (i.inputBoxUri) ids.push('workbench.input.interactive');
  else if (!ids.length && (i.uri || i.modified)) ids.push('default');   // text, and a text diff
  return ids;
}

/** Whether a version such as VS Code's '1.92.0' is at least major.minor. */
function atLeast(version, major, minor) {
  const m = /^(\d+)\.(\d+)/.exec(String(version || ''));
  return !!m && (Number(m[1]) > major || (Number(m[1]) === major && Number(m[2]) >= minor));
}

function cwd() {
  const f = vscode.workspace.workspaceFolders;
  return f && f.length ? f[0].uri.fsPath : require('os').homedir();
}

/** Every folder in a multi-root workspace except the primary working directory. */
function additionalCwds() {
  const primary = cwd();
  return [...new Set((vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath))].filter((p) => p !== primary);
}
const IDE_MAX_CHARS = 12000;          // a selection longer than this is cut, and says so

/**
 * What the editor is looking at, for a Codex message: the active file and, if there is one, the selection.
 * @returns {{ block: string, tag: string } | null}  the text appended to the message, and a short label for the transcript
 */
// The file editor last focused. activeTextEditor is undefined while a Perch tab (a webview panel in the editor area) has
// the focus, which is exactly when a message is written; Claude Code's own panel remembers the last file the same way.
let lastFile = null;
// Some extensions show a file as a webview, which is no text editor: a chirp conversation tab (github.com/seanahn/chirp) and
// a jay Jira ticket tab. When one became active more recently than any file, its file is the active file, as the extension
// names it through `command`. Perch's own tabs change neither, since a message is written in one. The path is fetched as the
// tabs change, so ideContext() stays synchronous; without the extension installed the command fails and nothing changes.
// The most recently active of them wins.
const WEBVIEW_FILES = [
  { viewType: 'chirp.conversation', command: 'chirp.activeConversationFile', label: 'Teams conversation' },
  { viewType: 'jay.ticket', command: 'jay.activeIssueFile', label: 'Jira ticket' },
  // the Atlassian extension's issue page, which jay opens by default; jay answers only for a tab it tracks (titled with the key)
  { viewType: 'react', command: 'jay.activeIssueFile', label: 'Jira ticket' },
  // a Confluence page jay shows: jay names its agent file, or null when no page of its own is in front
  { viewType: 'jay.page', command: 'jay.activePageFile', label: 'Confluence page' },
  // a repo tab's commit or PR page (the Repos part): a { path, label } answer, the label 'commit' or 'PR'
  { viewType: 'gannet.repo', command: 'gannet.activeRepoPageFile', label: 'GitHub page' },
];
let front = null, frontFile = null, frontLabel = null;   // the WEBVIEW_FILES entry in front, the file it answered, and its label
// what the last answer for `front` was, for the output's line when nothing is attached; asks numbers the questions, so an
// answer that comes after a later one's is dropped
let frontAnswer = null, asks = 0;
// A file can also be shown by a custom editor, which is no text editor either: a Markdown file opened rendered (VS Code's
// preview as the tab's editor), an image. Its tab names the file, so it is the active file from the time its tab is in
// front, while its group still shows that tab. It has no cursor and no selection.
let shownFile = null;
/** The file on disk a tab shows in a custom editor (its input has the file's uri and the editor's viewType), or null. */
const customFile = (t) => { const i = t && t.input; return i && typeof i.viewType === 'string' && i.uri && i.uri.scheme === 'file' && i.uri.fsPath ? i.uri.fsPath : null; };
// jay's Jira ticket keys, which the pages make links of: a project, and a key in it (note 108)
const TICKET_PROJECT = /^[A-Z][A-Z0-9_]+$/;
const TICKET_KEY = /^([A-Z][A-Z0-9_]+)-\d+$/;
const TICKET_PROJECTS_MS = 5 * 60 * 1000;
/** The Confluence site jay is signed in to, as an origin: https only, anything else is no site. */
function siteOrigin(v) {
  try { const u = new URL(String(v)); return typeof v === 'string' && u.protocol === 'https:' && !u.username && !u.password ? u.origin : null; } catch (e) { return null; }
}
function watchEditors(context) {
  const note = (ed) => { if (ed && ed.document && ed.document.uri.scheme === 'file') { lastFile = ed.document.uri.fsPath; front = null; frontFile = null; frontLabel = null; shownFile = null; } };
  note(vscode.window.activeTextEditor);
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(note));
  const tg = vscode.window.tabGroups;
  // as Perch starts, the tab in front is read as the text editor in front is: no event tells of a tab already there
  const seen = customFile(tg && tg.activeTabGroup && tg.activeTabGroup.activeTab);
  if (seen) shownFile = seen;
  const tabs = () => {
    const g = tg && tg.activeTabGroup, t = g && g.activeTab, vt = t && t.input && t.input.viewType;
    const shown = customFile(t);
    if (shown) { shownFile = shown; front = null; frontFile = null; frontLabel = null; }
    // no longer the tab any group shows (another tab in front of it, or closed): off the screen, as a text file can be
    else if (shownFile && !((tg && tg.all) || []).some((x) => customFile(x.activeTab) === shownFile)) shownFile = null;
    // a viewType is reported with a prefix (mainThreadWebview-jay.ticket), hence endsWith
    const hit = vt && WEBVIEW_FILES.find((w) => String(vt).endsWith(w.viewType));
    if (hit && hit !== front) { front = hit; frontFile = null; frontLabel = null; frontAnswer = 'no answer yet'; }
    if (!front) return;
    const asked = front, n = ++asks;
    // asked again on every change while it is in front: the extension answers null once its tab is closed or off screen
    // the answer is a path, or { path, label }; a path holding a control character (a newline) could carry text into the
    // prompt, so it is no file, and a label is used only when it is a plain word or two
    const set = (a, failed) => {
      if (front !== asked || n !== asks) return;
      const p = a && typeof a === 'object' ? a.path : a, l = a && typeof a === 'object' ? a.label : null;
      frontFile = typeof p === 'string' && p && !/[\x00-\x1f\x7f]/.test(p) ? p : null;
      frontLabel = frontFile && typeof l === 'string' && /^[A-Za-z][A-Za-z ]{0,39}$/.test(l) ? l : null;
      frontAnswer = failed ? `failed: ${(failed && failed.message) || failed}` : frontFile ? 'a file' : p ? 'no usable file' : 'no file';
    };
    Promise.resolve(vscode.commands.executeCommand(asked.command)).then((a) => set(a), (e) => set(null, e || 'error'));
  };
  // the Repos and Jira parts tell when their answer changed (a move within a tab, a ticket that finished loading): asked
  // again as on a change of tabs, for whichever entry is in front
  context.subscriptions.push(vscode.commands.registerCommand('perch.frontChanged', tabs));
  if (tg && tg.onDidChangeTabs) context.subscriptions.push(tg.onDidChangeTabs(tabs));
  if (tg && tg.onDidChangeTabGroups) context.subscriptions.push(tg.onDidChangeTabGroups(tabs));
}
/** The editor to read: the active one, or the last file focused while it is still open somewhere on screen. */
function contextEditor() {
  const ed = vscode.window.activeTextEditor;
  if (ed) return ed;
  if (!lastFile) return null;
  return (vscode.window.visibleTextEditors || []).find((v) => v.document && v.document.uri.fsPath === lastFile) || null;
}
/** `base`: the folder the tab's agent runs in, to which the file's path is relative. */
function ideContext(base = cwd()) {
  const path = require('path');
  if (front && frontFile) {
    return { block: ['', '', '<ide_context>', `Active file: ${frontFile} (${frontLabel || front.label})`, '</ide_context>'].join('\n'), tag: path.basename(frontFile), what: `${frontLabel || front.label} ${frontFile}` };
  }
  const within = (abs) => { const r = path.relative(base, abs); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : abs; };
  if (shownFile) {
    const file = within(shownFile);
    return { block: ['', '', '<ide_context>', `Active file: ${file}`, '</ide_context>'].join('\n'), tag: path.basename(file), what: `file ${file}` };
  }
  const ed = contextEditor();
  if (!ed || !ed.document || ed.document.uri.scheme !== 'file') return null;
  const file = within(ed.document.uri.fsPath);
  const sel = ed.selection, lang = ed.document.languageId || '';
  const lines = ['', '', '<ide_context>', `Active file: ${file}` + (lang ? ` (${lang})` : '')];
  let tag = path.basename(file);     // the transcript's tag: the name, not the path; the agent gets the path
  let what = `file ${file}`;         // the output's line: no text of the file's
  if (sel && !sel.isEmpty) {
    let text = ed.document.getText(sel); const a = sel.start.line + 1, b = sel.end.line + (sel.end.character === 0 && sel.end.line > sel.start.line ? 0 : 1);
    const cut = text.length > IDE_MAX_CHARS; if (cut) text = text.slice(0, IDE_MAX_CHARS);
    const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map((x) => x.length + 1)));   // longer than any run inside
    lines.push(`Selection: lines ${a}-${b}` + (cut ? ` (first ${IDE_MAX_CHARS} characters)` : ''), fence + lang, text.replace(/\n$/, ''), fence);
    tag = `${path.basename(file)}:${a}` + (b > a ? `-${b}` : '');
    what += `, lines ${a}-${b} selected`;
  } else if (sel) lines.push(`Cursor: line ${sel.active.line + 1}`);
  lines.push('</ide_context>');
  return { block: lines.join('\n'), tag, what };
}
/** Why ideContext() had nothing to attach, for the output's line: a webview tab in front whose extension named no file, or nothing. */
function ideNothing() {
  if (front) return `a ${front.viewType} tab in front; ${front.command} answered ${frontAnswer || 'no file'}`;
  return 'no file or tab';
}

/**
 * The program an agent runs: the user's choice, else the SDK's own, else the one inside the vendor's extension.
 * @returns {{ path: string, from: string }}
 */
function program(kind) {
  let vendorRoot = ''; try { const ext = vscode.extensions.getExtension(VENDOR_EXTENSIONS[kind]); vendorRoot = (ext && (ext.extensionUri.fsPath || ext.extensionPath)) || ''; } catch (_) { /* not installed */ }
  return resolveProgram(kind, { configured: String(cfg(kind + '.executable') || ''), vendorRoot });
}
/** Settles when `term` is closed: by the user, or, for a terminal that runs a program itself, as the program ends. `dispose` stops listening. */
function whenClosed(term) {
  let sub = null;
  const p = new Promise((resolve) => { sub = vscode.window.onDidCloseTerminal((t) => { if (t === term) { sub.dispose(); resolve(); } }); });
  p.dispose = () => sub.dispose();
  return p;
}
const MISSING = { claude: 'Perch runs the claude program that comes with the Claude Code extension, which is not installed here. Install it, or set agents.claude.executable to a claude program.', codex: 'Perch runs the codex program that comes with the ChatGPT extension, which is not installed here. Install it, or set agents.codex.executable to a codex program.' };
const NOTE_TIMEOUT_MS = 120000;   // notePrMerged's headless run: stopped, and reported, if it has not ended by then
const TOPIC_TIMEOUT_MS = 30000;   // a tab's topic: Haiku's answer is not waited for longer; the topic stays as it was
const PR_NONE_TTL_MS = 10 * 60000;   // findPrSession: a PR no session was found for is looked for again after this long

function cfg(key) { return vscode.workspace.getConfiguration('agents').get(key); }
function defaultEffort(kind) { return String((kind === 'claude' ? cfg('claude.effort') : cfg('codex.reasoningEffort')) || ''); }
function defaultModel(kind) { return String((kind === 'claude' ? cfg('claude.model') : cfg('codex.model')) || ''); }
function defaultMode(kind) { return kind === 'claude' ? (cfg('claude.permissionMode') || 'default') : (cfg('codex.sandboxMode') || 'workspace-write'); }

/** One tab: one agent process, one context. The host owns the transcript so the page can be rebuilt at any time. */
/** The answers to a question Codex asked without waiting, as the message that carries them to it. */
function codexAnswer(questions, answers) {
  const qs = (questions || []).filter((q) => q && typeof q.question === 'string');
  const lines = qs.map((q) => `- ${q.question}\n  ${answers[q.question] || '(no answer)'}`);
  return (qs.length > 1 ? 'Answers to the questions you asked:' : 'An answer to the question you asked:') + '\n' + lines.join('\n');
}

/** What a sub-agent's own thread file has said of it, as the page shows it: its model and effort, turns, tokens, nickname, and every model it used when there was more than one. */
function collabInfo(a) {
  const out = { model: a.model, effort: a.effort || '', turns: a.turns || 0, tokens: Object.assign({ input: 0, cached: 0, output: 0 }, a.tokens || {}) };
  if (a.nickname) out.nickname = a.nickname;
  if (Array.isArray(a.models) && a.models.length > 1) out.models = a.models;
  return out;
}

/** perch.gatewayAnswered: a Claude tab on the gateway had a turn answered in this window (Agentic Works' walkthrough ticks a
 * company gateway's talk step on it: a message sent and refused is not talking to the gateway). */
let answeredOnce = false;
function gatewayAnswered() {
  if (answeredOnce) return;
  answeredOnce = true;
  Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.gatewayAnswered', true)).catch(() => { /* an older VS Code */ });
}

/** The gateway's address and key, as one value that names them without holding the key. */
function keyPrint(vars) {
  const v = vars || {};
  return require('crypto').createHash('sha256').update(`${v.ANTHROPIC_BASE_URL || ''}\n${Gateway.TOKEN_VARS.map((k) => v[k]).find(Boolean) || ''}`).digest('hex');
}

/** perch.messageSent: a message was sent from a tab in this window (Agentic Works' walkthrough ticks "Talk to Claude or Codex" on it). */
let sentOnce = false;
function messageSent() {
  if (sentOnce) return;
  sentOnce = true;
  Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.messageSent', true)).catch(() => { /* an older VS Code */ });
}

/**
 * A new tab's typed text from a command's argument: { fill } with a short string (Agentic Works' Get started types "Hello",
 * and the tab's page puts it in the box and takes the focus). Anything else, such as the URI a menu passes, is nothing.
 */
const FILL_MAX = 200;
function tabFill(spec) {
  const fill = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec.fill : undefined;
  return typeof fill === 'string' && fill && fill.length <= FILL_MAX ? { fill } : {};
}

class Session {
  constructor(view, { id, kind, title, titled, unsaved, named, mode, effort, model, ide, resume, location, paneled, costSoFar, kept, gateway, own, gatewayCost, gatewayEstimate, periods, left, handoff, records, dir, chosenOn, perBackend, itemKey, tip, topic }) {
    this.view = view;
    this.id = id || randomUUID();
    this.kind = kind;
    this.title = title;
    this.titled = !!titled;          // true once the title came from the first message, or from the user
    this.unsaved = !!unsaved;        // the user's name for it has yet to reach the agent's own record of the session
    this.named = !!named;            // the user named this tab: its title is theirs, and the agent's own title for the session does not replace it
    this.mode = mode || defaultMode(kind);
    this.model = typeof model === 'string' ? model : defaultModel(kind);     // '' = the agent's default model
    this.effort = typeof effort === 'string' ? effort : defaultEffort(kind);  // '' = the model's default effort
    this.actualModel = '';           // what the agent reported it is really running
    this.swap = null;                // claude only: Claude Code moved this session to another model after a refusal: { from, to, category }
    this.search = '';                // the folders the agent's process searches (codeindex/), as it was given them; '' for none
    this.backend = '';               // claude only: the backend this tab's agent started on
    this.gateway = kind === 'claude' && !!gateway;   // claude only: this tab runs through the gateway (src/gateway.js), whatever the window's backend
    this.own = kind === 'claude' && OWN_BACKENDS.includes(own) ? own : '';   // claude only: a backend of this tab's own, chosen in the footer or by Connect Claude, kept as its process's settings; '' follows the window's switch
    // claude only: the backend the model and effort are for, and what the tab had on each backend it left, for its return
    this.chosenOn = CLAUDE_BACKENDS.includes(chosenOn) ? chosenOn : this.backendKey();
    this.perBackend = {};
    for (const k of CLAUDE_BACKENDS) { const c = perBackend && typeof perBackend === 'object' ? choiceOf(perBackend[k]) : null; if (c) this.perBackend[k] = c; }
    this.via = {};                   // gateway only: the models that answered this turn's requests, by name, with how many each
    this.lastVia = '';               // gateway only: the model that answered most recently, for the tooltip
    this.viaCost = null;             // gateway only: the gateway's own figure for this turn so far, summed over its requests; null until one is reported
    this.gatewayCost = typeof gatewayCost === 'number' ? gatewayCost : 0;   // gateway only: the gateway's figure for the whole session, saved with the tab
    this.viaQueue = [];              // gateway only: the models that answered this turn's requests, in order, until each response's token counts arrive
    this.viaEstimate = null;         // gateway only: this turn so far at the answering models' list rates (src/prices.js); null until a response is priced
    this.gatewayEstimate = typeof gatewayEstimate === 'number' ? gatewayEstimate : 0;   // gateway only: that, for the whole session, saved with the tab
    this.keySpend = null;            // gateway only: what the gateway says this token has spent in all, as of its last response
    this.context = null;             // claude only: { percent, used, max } of the context window
    this.respondedAt = 0;            // when the agent last answered: the prompt cache is warm from then
    this.costSoFar = typeof costSoFar === 'number' ? costSoFar : null;   // claude only: the session's cost at API rates, as last reported, so each turn's own cost can be told
    this.collab = new Map();         // codex only: the sub-agents of the running turn, by name: { state: working|finished|interrupted, at, reports }
    this.queue = [];                 // codex only: messages waiting for the current turn to end
    this.thumbs = [];                // the thumbnails of each message sent, until the agent reports the message and they join it
    this.kept = Array.isArray(kept) ? kept : [];   // the thumbnails of every message sent with images, oldest first, saved with the tab: the agent's record has the images, not these
    this.ide = ide === undefined ? cfg('ideContext') !== false : !!ide;   // attach the active file and selection to each message, as the vendors' own panels do
    this.location = location === 'sidebar' || location === 'editor' ? location : view.where();   // which surface shows this tab
    this.paneled = !!paneled;        // an editor tab has been opened for it at some point, so VS Code will restore that tab
    this.prefill = '';               // text waiting for a page that is not ready yet
    // a folder of its own for the agent's process, when its session ran in another than the window's (perch.openPrSession):
    // Claude Code keeps sessions per project folder, so a resume runs where the session ran. Null follows the window.
    this.dir = typeof dir === 'string' && dir ? dir : null;
    // the item (a ticket, a PR, a Teams chat) this tab is the chat of (perch.openItemChat), and that item's tooltip, shown
    // ahead of the tab's own; '' for a plain tab. The claim on making the item's chat is held until its session id comes.
    this.itemKey = typeof itemKey === 'string' ? itemKey : '';
    this.tip = typeof tip === 'string' ? tip : '';
    // a few words on what the tab is about, shown while it works (src/topic.js); kept across turns and with the tab.
    // topicAsks counts the questions put to Haiku about it, so that only the latest message's answer is taken. One kept
    // with a label before it ("new topic: ...", as Haiku had answered once) comes back without it.
    this.topic = typeof topic === 'string' ? Topic.unlabel(topic) : '';
    this.topicAsks = 0;
    this.claimFile = '';
    this.reconcile();
    this.agentSessionId = resume || null;
    // the vendors this tab has been on, in order, each with its agent's session (note 202); the last is the current one.
    // A tab that has never switched has one.
    this.periods = Array.isArray(periods) && periods.length && periods[periods.length - 1].kind === kind
      ? periods.filter((p) => p && (p.kind === 'claude' || p.kind === 'codex')).map((p) => Object.assign({ kind: p.kind, resume: p.resume || null, said: p.said !== false }, typeof p.note === 'string' ? { note: p.note } : {}, p.warn ? { warn: true } : {}))
      : [{ kind, resume: this.agentSessionId, said: !!this.agentSessionId }];   // said: something was said in it, or it opened on a record that has words
    this.periods[this.periods.length - 1].resume = this.agentSessionId;
    this.left = left && typeof left === 'object' ? left : {};       // a vendor this tab left: its settings and its session, for a switch back
    this.handoff = handoff && typeof handoff.text === 'string' ? handoff : null;   // the earlier conversation, sent ahead of the first message after a switch
    this.records = Array.isArray(records) ? records.filter((r) => typeof r === 'string' && r) : [];   // sentences for the record (a PR merged: perch.notePrMerged), sent with the next message
    this.recordsSent = 0;            // how many of them the running turn carries: let go as it ends, sent again if it never got going
    this.phase = null;               // claude only: the workflow phase, { phase, skill } (src/phase.js); in memory only, read back from the record
    this.skillCalls = new Map();     // claude only: the main conversation's workflow Skill calls awaiting their result, id -> skill
    this.phaseOf = new Map();        // claude session id -> its phase as last known, or null: a switch back reads no record again
    this.progress = null;            // claude only, in Build: { done, total } of the plan's tasks, from its SDD ledger (taskProgress); else null
    this.lastLedger = null;          // the SDD ledger a tool call of this tab last named, as written there
    this.progressAt = 0; this.progressReading = false; this.progressAgain = false;
    this.agent = null;               // started lazily on first message
    this.history = [];
    this.pending = new Map();        // permission id -> resolve
    this.busy = false;
    this.attention = false;          // a prompt is waiting while the tab is not active
    this.lastStatus = this.idleStatus();
    if (this.periods.length > 1) { this.history.push(this.resumed = { kind: 'note', text: 'earlier transcript is not shown yet, the agents still have it' }); this.loadPeriods(); }
    else if (resume) { this.history.push(this.resumed = { kind: 'note', text: `resumed ${kind} session ${String(resume).slice(0, 8)} · earlier transcript is not shown, the agent still has it` }); this.loadPast(resume); }
  }

  /**
   * Where this tab's agent runs, for a switch to say where the conversation goes: the service by name, and the account it is
   * billed to when that is the user's own rather than the vendor's ('aws' for Bedrock, 'gateway'), else ''.
   */
  where() {
    const m = this.view.meter;
    if (this.kind === 'claude') {
      if (this.gateway) return { kind: 'claude', name: 'the LLM gateway', account: 'gateway' };
      return m && m.backend() === 'api' ? { kind: 'claude', name: 'API / Bedrock', account: 'aws' } : { kind: 'claude', name: 'your Claude subscription', account: '' };
    }
    const b = m ? m.codexBackend() : 'chatgpt';
    return b === 'bedrock' ? { kind: 'codex', name: 'Amazon Bedrock', account: 'aws' } : b === 'api' ? { kind: 'codex', name: 'an OpenAI API key', account: '' } : { kind: 'codex', name: 'your ChatGPT login', account: '' };
  }

  /** What this tab's switch to a vendor says in its transcript: the divider. */
  switchNote(p) {
    const h = p.handoff;
    return { kind: 'note', vendor: p.kind, ...(p.live && h ? { actions: [{ id: 'handoffPreview', label: 'Preview' }] } : {}), ...(h && h.leaves ? { level: 'warn' } : {}), text: `Continued on ${VENDOR[p.kind]}${p.model ? ' with ' + p.model : ''}` + (h ? ` · read ${h.messages} message${h.messages === 1 ? '' : 's'} of the conversation above (about ${Math.max(1, Math.round(h.tokens / 1000))}K tokens)${h.fits ? '' : `, all ${h.total} in a file`}` : '') + (h && h.route ? ` · ${h.route}` : '') + (p.resumed ? ` · its own conversation from before goes on` : '') };
  }

  /**
   * A tab that has been on both vendors: its transcript is read back from each agent's own record, in the order the tab
   * went, each record cut where the tab came back to it (Handoff.stretches), with the divider at each switch.
   */
  async loadPeriods() {
    const records = new Map(), phases = new Map();
    try {
      for (const p of this.periods) {
        const key = p.kind + ':' + p.resume;
        if (!p.resume || records.has(key)) continue;
        const past = await loadTranscript(p.kind, p.resume, { dir: this.workdir(), limit: Infinity });
        records.set(key, Handoff.stretches(this.maskPast(past.events))); phases.set(key, past.phase || null);
        if (p.kind === 'claude') this.keepPhase(p.resume, past.phase);
      }
    } catch (_) { return; }   // the note stays: the agents have the transcript, the page does not
    const now = this.periods[this.periods.length - 1];
    if (!this.disposed && now.kind === this.kind && now.resume === this.agentSessionId) this.recordPhase(phases.get(now.kind + ':' + now.resume));   // the phase of the session the tab is on now
    const at = this.history.indexOf(this.resumed);
    if (this.disposed || at < 0) return;
    const events = [];
    this.periods.forEach((p, i) => {
      // the last switch's conversation not sent yet: its divider keeps its Preview through a reload
      const waiting = i === this.periods.length - 1 && this.handoff && !this.handoffSent;
      if (i) events.push(Object.assign(this.switchNote(Object.assign({}, p, waiting ? { live: true, handoff: this.handoff } : {})), p.note ? { text: p.note } : {}, p.warn ? { level: 'warn' } : {}));
      const list = p.resume && p.said ? records.get(p.kind + ':' + p.resume) : null;   // a stretch with nothing said yet has nothing on record
      if (list && list.length) events.push(...list.shift());
    });
    const earlier = Math.max(0, events.length - MAX_PAST_SHOWN);
    const shown = earlier ? [{ kind: 'note', text: `${earlier} earlier entries are not shown, the agents still have them` }, ...events.slice(earlier)] : events;
    this.history.splice(at, 1, ...shown);
    this.resumed = null;
    if (this.history.length > MAX_HISTORY) this.history.splice(0, this.history.length - MAX_HISTORY);
    this.view.replay(this);
  }

  /**
   * What the other vendor would be handed, were this tab to switch now: this vendor's part of the conversation since the
   * tab last came to it. Null when there is nothing to hand over (no turn yet).
   */
  async prepareHandoff() {
    if (!this.agentSessionId) return null;
    const events = await Handoff.loadDiscussion(this.kind, this.agentSessionId, { dir: this.workdir() });
    const parts = Handoff.stretches(events), mine = parts[parts.length - 1];
    if (!mine || !mine.length) return null;
    const n = this.periods.length, file = Handoff.handoffFile(this.id, n);
    const cat = this.catalog(), model = this.running() ? modelLabel(cat, this.running()) || this.running() : this.model ? modelLabel(cat, this.model) || this.model : '';
    const r = Handoff.handoffText(mine, { agent: VENDOR[this.kind], model, cwd: this.workdir(), file });
    if (!r.messages) return null;
    return Object.assign(r, { file });
  }

  /**
   * Go on in this tab with the other vendor (note 202). The conversation cannot move, so the new agent is given this one's
   * words ahead of the user's next message: a new conversation, or the one this tab had with that vendor before, which
   * goes on. Settings are the vendor's own: those the tab had on it before, else its defaults; a mode is never carried
   * across. Only an idle tab switches.
   * @param {'claude'|'codex'} kind
   * @param {{ model?: string, effort?: string, handoff?: object|null }} [o]  `handoff` as prepareHandoff made it
   */
  switchVendor(kind, { model, effort, handoff } = {}) {
    if ((kind !== 'claude' && kind !== 'codex') || kind === this.kind || this.busy || this.pending.size) return false;
    if (handoff && !handoff.fits) Handoff.writeHandoff(handoff.file, handoff.full);
    const from = this.where();
    if (this.kind === 'claude' && this.agentSessionId && this.phase) this.phaseOf.set(this.agentSessionId, this.phase);   // as it is now, live calls and all
    this.left[this.kind] = { model: this.model, effort: this.effort, mode: this.mode, gateway: this.gateway, own: this.own, costSoFar: this.costSoFar, resume: this.agentSessionId };
    this.restart();
    const back = this.left[kind] || null;
    delete this.left[kind];
    this.kind = kind;
    this.agentSessionId = back && back.resume ? back.resume : null;
    this.model = typeof model === 'string' ? model : back ? back.model : defaultModel(kind);
    // A model row in the footer sends the empty string deliberately: use that model's default even when this tab had an
    // explicit effort the last time it was on this vendor. With no effort choice (the command, or an internal return),
    // keep the old behaviour and restore what the tab had.
    this.effort = typeof effort === 'string' ? effort : back ? back.effort : defaultEffort(kind);
    this.mode = back && MODES[kind].includes(back.mode) ? back.mode : kind === 'codex' && this.view.codexUnsandboxedHere() ? 'danger-full-access' : defaultMode(kind);
    this.gateway = kind === 'claude' && !!(back && back.gateway);
    this.own = kind === 'claude' && back && OWN_BACKENDS.includes(back.own) ? back.own : '';
    if (kind === 'claude') this.chosenOn = this.backendKey();   // the settings it comes back with are those of where it lands
    this.costSoFar = back && typeof back.costSoFar === 'number' ? back.costSoFar : null;
    this.context = null; this.respondedAt = 0; this.collab.clear(); this.queue = []; this.shown = []; this.via = {}; this.lastVia = ''; this.viaQueue = [];
    // no phase on Codex, nor on a new Claude thread; back on a Claude session, the phase it had, else the one its record has
    this.phase = null; this.skillCalls.clear();
    if (kind === 'claude' && this.agentSessionId) { if (this.phaseOf.has(this.agentSessionId)) this.recordPhase(this.phaseOf.get(this.agentSessionId)); else this.loadPhase(this.agentSessionId); }
    this.reconcile();
    // where the conversation goes: from one company's service, or account, to another's. Said on the divider; marked when it
    // leaves an account of the user's own (Bedrock, a gateway) for a vendor's service
    const to = this.where();
    this.handoff = handoff ? { text: handoff.text, messages: handoff.inlineMessages, total: handoff.messages, tokens: handoff.tokens, fits: handoff.fits, route: `sent from ${VENDOR[from.kind]} on ${from.name} to ${VENDOR[kind]} on ${to.name}`, leaves: from.account && from.account !== to.account } : null;
    const cat = this.catalog(), label = this.model ? modelLabel(cat, this.model) || this.model : (cat && cat.defaultModel && cat.defaultModel.label) || '';
    const divider = this.switchNote({ kind, model: label, handoff: this.handoff, resumed: !!this.agentSessionId, live: true });
    // a stretch in which nothing was said leaves nothing to read back: it is dropped, whether or not it resumed a record
    // (seen 2026-10-27: a tab switched back and forth without a word kept every empty stretch, and a reload then put the
    // records' stretches under the wrong dividers)
    if (this.periods.length && !this.periods[this.periods.length - 1].said) this.periods.pop();
    const prev = this.periods[this.periods.length - 1];
    if (!(prev && prev.kind === kind && prev.resume === this.agentSessionId)) this.periods.push(Object.assign({ kind, resume: this.agentSessionId, said: false, note: divider.text }, divider.level ? { warn: true } : {}));   // else back where it was: that stretch goes on
    this.view.trace(`switched tab ${this.id.slice(0, 8)} "${this.title}": ${from.kind} → ${kind}, model ${JSON.stringify(this.model)}, effort ${JSON.stringify(this.effort)}${this.agentSessionId ? ', resuming ' + String(this.agentSessionId).slice(0, 8) : ', a new conversation'}`);
    this.post(divider);
    this.post({ kind: 'note', text: `Mode: ${MODE_NAMES[this.mode] || this.mode}, ${VENDOR[kind]}'s own${back ? ', as this tab had it' : ''}. ` + (this.agentSessionId ? `Its earlier conversation is read from the prompt cache if that is still warm.` : `The prompt cache starts cold.`) + (this.handoff ? ' The conversation above goes with your next message.' : '') });
    this.view.persist();
    this.view.vendorChanged(this);
    return true;
  }

  /**
   * A model chosen after a switch and before anything was said on it: the divider names the model the tab goes on with,
   * not the one first picked.
   */
  renameDivider() {
    const p = this.periods[this.periods.length - 1];
    if (this.periods.length < 2 || !p.note || this.agentSessionId || this.agent) return;
    const h = [...this.history].reverse().find((e) => e.kind === 'note' && e.vendor === this.kind);
    if (!h || h.text !== p.note) return;
    const cat = this.catalog(), label = this.model ? modelLabel(cat, this.model) || this.model : (cat && cat.defaultModel && cat.defaultModel.label) || '';
    const text = this.switchNote({ kind: this.kind, model: label, handoff: this.handoff, resumed: false }).text;
    if (text === p.note) return;
    h.text = p.note = text;
    this.view.replay(this);
  }

  /** Put what was said before in place of the note that says it is not shown. It is read from the agent's own record. */
  async loadPast(id) {
    let past; try { past = await loadTranscript(this.kind, id, { dir: this.workdir() }); } catch (_) { return; }   // the note stays as it is: the agent has the transcript, the page does not
    if (this.kind === 'claude' && past) this.keepPhase(id, past.phase);
    if (!this.disposed && past && this.agentSessionId === id) this.recordPhase(past.phase);
    const at = this.history.indexOf(this.resumed);
    if (this.disposed || at < 0 || !past || !past.events.length) return;
    this.maskPast(past.events);
    // the transcript speaks for itself; only what is missing from it is said, where it is missing
    const cut = past.earlier ? [{ kind: 'note', text: `${past.earlier} earlier entries are not shown, the agent still has them` }] : [];
    // the record has the images themselves, too large to show; the thumbnails saved with the tab rejoin the last messages that had images
    const withImages = past.events.filter((e) => e.kind === 'user' && e.images);
    for (let i = withImages.length - 1, k = this.kept.length - 1; i >= 0 && k >= 0; i--, k--) if (this.kept[k].some(Boolean)) withImages[i].thumbs = this.kept[k];
    this.history.splice(at, 1, ...cut, ...past.events);
    this.resumed = null;
    if (this.history.length > MAX_HISTORY) this.history.splice(0, this.history.length - MAX_HISTORY);
    this.view.replay(this);
  }

  /** The folder this tab's agent runs in: its own, else the window's. */
  workdir() { return this.dir || cwd(); }

  // ---- the workflow phase (note 203): Claude only, the main conversation only

  /** A workflow skill has run, or the user started one: the phase is its phase. Any other skill leaves the phase as it is. */
  setPhase(skill, args) {
    const phase = this.kind === 'claude' ? phaseOfSkill(skill) : null;
    if (!phase) return;
    const hints = Object.assign({}, typeof args === 'string' && args.trim() ? { args: args.trim() } : {}, phase === 'Build' && this.lastLedger ? { ledger: this.lastLedger } : {});
    if (this.phase && this.phase.phase === phase && this.phase.skill === skill) {
      if (phase === 'Build' && hints.args && hints.args !== this.phase.args) { this.phase = Object.assign({}, this.phase, hints); this.refreshProgress(true); }
      return;
    }
    this.phase = Object.assign({ phase, skill }, hints); this.progress = null;
    this.view.sendTabs();
    this.refreshProgress(true);
  }
  /** The phase a session's record has (loadTranscript), unless the tab has one already from what happened since it opened. */
  recordPhase(found) {
    if (this.kind !== 'claude' || this.phase || !found || !found.phase) return;
    this.phase = phaseCopy(found); this.progress = null;
    this.view.sendTabs();
    this.refreshProgress(true);
  }
  /** A Claude session's phase as its record has it, kept unless the tab knows it already: its own calls are newer. */
  keepPhase(id, found) { if (id && !this.phaseOf.has(id)) this.phaseOf.set(id, found && found.phase ? phaseCopy(found) : null); }
  /** Back on a Claude session after a stretch on Codex, its phase not known yet: read from its whole record. */
  async loadPhase(id) {
    let past; try { past = await loadTranscript('claude', id, { dir: this.workdir(), limit: 0 }); } catch (_) { return; }   // no phase shown: the record could not be read
    if (past) this.keepPhase(id, past.phase);
    if (!this.disposed && this.kind === 'claude' && this.agentSessionId === id && past) this.recordPhase(past.phase);
  }
  /** A Skill call of the main conversation counts once its result is in and is not an error. */
  watchSkill(ev) {
    if (ev.kind === 'tool_use') { const l = ledgerOfInput(ev.input); if (l) this.noteLedger(l); }   // any tool call, a sub-agent's too
    if (ev.kind === 'tool_use' && ev.name === 'Skill' && !ev.sub && ev.input && phaseOfSkill(ev.input.skill)) this.skillCalls.set(ev.id, ev.input);
    else if (ev.kind === 'tool_result' && this.skillCalls.has(ev.id)) { const i = this.skillCalls.get(ev.id); this.skillCalls.delete(ev.id); if (!ev.isError) this.setPhase(i.skill, i.args); }
    else if (ev.kind === 'tool_result' && !ev.sub) this.refreshProgress(false);   // the ledger may have moved on: read again, at most every couple of seconds
  }

  // ---- Build's task count (Sean, 2026-11-24): '5/9' on the pill, from the SDD ledger the session last named, else the one
  // its plan has (src/phase.js taskProgress); read again as the phase is set, as tool calls come back, and as a turn ends
  /** A tool call named an SDD ledger: in Build, it is the one counted. */
  noteLedger(l) {
    if (l === this.lastLedger && (!this.phase || this.phase.ledger === l)) return;
    this.lastLedger = l;
    if (this.phase && this.phase.phase === 'Build' && this.phase.ledger !== l) { this.phase = Object.assign({}, this.phase, { ledger: l }); this.refreshProgress(true); }
  }
  /** Read the ledger and plan again, without waiting on them; `force` reads now, else no more than once in two seconds. Any failure: no count. */
  refreshProgress(force) {
    if (this.kind !== 'claude' || !this.phase || this.phase.phase !== 'Build') { if (this.progress) { this.progress = null; this.view.sendTabs(); } return; }
    if (this.progressReading) { if (force) this.progressAgain = true; return; }
    if (!force && Date.now() - this.progressAt < 2000) return;
    this.progressReading = true; this.progressAt = Date.now();
    const hint = this.phase;
    taskProgress(hint, { cwd: this.workdir() }).catch(() => null).then((p) => {
      this.progressReading = false;
      if (this.disposed) return;
      if (this.phase === hint) {
        const was = this.progress;
        this.progress = p;
        if (!(was && p ? was.done === p.done && was.total === p.total : was === p)) this.view.sendTabs();
      }
      if (this.progressAgain || this.phase !== hint) { this.progressAgain = false; this.refreshProgress(true); }
    });
  }

  idleStatus() { return 'idle'; }     // state only: mode, effort, and model have their own selectors

  // ---- what this tab may choose, given the agent's catalog and the selected model
  /** On the gateway the choices are the file's names (src/gateway.js), not Claude Code's catalog. */
  // an Anthropic API key names Claude's models as the subscription does
  catalog() { return this.gateway ? this.view.gatewayCatalog() : this.kind === 'claude' && this.own ? this.view.claudeCatalog(this.own === 'apiKey' ? 'subscription' : this.own) : this.view.catalog[this.kind] || null; }
  /**
   * The catalog's entry for a model the tab names: by its value, else by the model the id names, so a model given by its
   * id (`claude-fable-5-1[1m]`: Fable 5.1 with the 1M context window, chosen in Claude Code or saved by an older Perch) is
   * still that model, with its name and its efforts.
   */
  entryOf(v) { const cat = this.catalog(); return cat && v ? cat.models.find((m) => m.value === v) || modelEntry(cat, v) : null; }
  /** A model's name in the menu and on the pill; the 1M context window said, when the id asks for it and the entry does not. */
  nameOf(v) { const m = this.entryOf(v); if (!m) return v; return m.label + (/\[1m\]$/i.test(v) && !/\[1m\]$/i.test(m.value) && !/1m/i.test(m.label) ? ' (1M)' : ''); }
  selectedModel() {
    const cat = this.catalog(); if (!cat) return null;
    if (this.model) return this.entryOf(this.model);
    return modelEntry(cat, this.runningDefault()) || cat.defaultModel;   // on default, a running session's choices are its model's
  }
  allowedEfforts() {
    const m = this.selectedModel();
    if (m) return ['', ...m.efforts];
    return this.catalog() ? ['', ...new Set(this.catalog().models.flatMap((x) => x.efforts))] : EFFORTS[this.kind];   // unknown model, or no catalog yet
  }
  allowedModels() {
    const cat = this.catalog();
    const vals = cat ? cat.models.map((m) => m.value) : [];
    return ['', ...vals, ...(this.model && !vals.includes(this.model) ? [this.model] : [])];   // keep a saved or configured model the catalog does not list
  }
  /** Keep effort valid for the selected model. Returns true if it had to change. */
  reconcile() {
    if (this.allowedEfforts().includes(this.effort)) return false;
    this.effort = ''; return true;
  }
  /**
   * Claude on default, off the gateway, while its process runs: the model the process says it is running. The catalog
   * names the default by what a new session starts on, and a session can leave that: chosen in a running session,
   * default is Claude Code's built-in one.
   */
  runningDefault() { return this.kind === 'claude' && !this.gateway && !this.model && this.agent ? this.running() : ''; }
  /**
   * The model the session runs, as Claude Code last said: the one it moved the session to after a refusal, which holds
   * until another is chosen (a report naming the model asked for does not undo it), else the one the process reports.
   */
  running() { return this.swap ? this.swap.to : this.actualModel; }
  /**
   * The model this session is meant to run, as an id: the one Claude Code moved it off, else the one chosen, by the id
   * the catalog resolves it to. '' on default, whose label follows what the session runs, and for a name the catalog lacks.
   */
  wanted() {
    if (this.swap) return this.swap.from;
    if (!this.model) return '';
    const m = this.entryOf(this.model);
    return m ? m.resolved || m.value : '';
  }
  /**
   * Claude off the gateway, while its process runs: the model the session runs when it is not the one meant, for the
   * pill to name, as { model, label, title }; else null. Claude Code moves a session itself when the model's safeguards
   * refuse a response: it retries the response on a fallback model and keeps the session there.
   */
  offModel() {
    if (this.kind !== 'claude' || this.gateway || !this.agent) return null;
    const run = this.running(), want = this.wanted();
    if (!run || !want || sameModel(run, want)) return null;
    const cat = this.catalog(), name = (id) => modelLabel(cat, id) || id;
    const title = this.swap
      ? `Running ${name(run)} (${run}), not ${name(want)}: Claude Code moved this session to it when ${name(want)}'s safeguards stopped a response${this.swap.category ? ' (' + this.swap.category + ')' : ''}.`
      : `Running ${name(run)} (${run}), as Claude Code reports, not ${name(want)} (${want}).`;
    return { model: run, label: name(run), title };
  }
  /** The agent says which model it runs. On default the effort choices follow it, so one that model lacks goes back to default. */
  ran(id) {
    if (!id || id === this.actualModel) return;
    this.actualModel = id;
    if (this.runningDefault() && this.reconcile()) { this.view.persist(); this.agent.setEffort(''); }
  }
  modelOptions() {
    const cat = this.catalog(); const d = cat && cat.defaultModel;
    const live = this.runningDefault();
    const name = live ? modelLabel(cat, live) : d && d.label;
    const title = live && live !== (d && d.model) ? 'Claude Code says this session is running ' + live + (d && d.label ? '; new sessions start on ' + d.label : '') + '.'
      : d && d.description ? d.description : 'The model the agent picks by default';
    const opts = [{ value: '', label: 'default' + (name ? ' · ' + name : ''), title }];
    for (const v of this.allowedModels().slice(1)) { const m = this.entryOf(v); opts.push({ value: v, label: this.nameOf(v), title: m ? m.description : 'not in the agent\'s model list', ...(m && m.group ? { group: m.group } : {}) }); }
    return opts;
  }
  effortOptions() {
    const m = this.selectedModel(); const d = m && m.defaultEffort;
    return this.allowedEfforts().map((v) => (v ? { value: v, label: v } : { value: '', label: 'default' + (d ? ' · ' + d : '') }));
  }

  post(ev) {
    // a key in a tool's output is never kept or shown (note 112): masked where the host first has it, before the history and the page
    if (this.kind === 'claude' && ev.kind === 'tool_result' && typeof ev.text === 'string') ev = Object.assign({}, ev, { text: maskText(ev.text, this.view.toolCheckConfig(this)) });
    if (this.kind === 'claude' && (ev.kind === 'tool_use' || ev.kind === 'tool_result')) this.watchSkill(ev);   // the workflow phase (note 203)
    // Codex's own word that its ChatGPT login was refused (revoked, invalidated, ended): acted on once the error is shown
    const refusedLogin = ev.kind === 'error' && this.kind === 'codex' && !(this.view.meter && this.view.meter.codexBackend() !== 'chatgpt') && codexAuth.refused(ev.text);
    // Codex's Linux sandbox is bubblewrap, which needs user namespaces; a container that forbids them fails every command this way
    if (ev.kind === 'tool_result' && this.kind === 'codex' && this.mode !== 'danger-full-access' && !this.sandboxAsked && /bwrap: No permissions to create a new namespace/.test(String(ev.text))) { this.sandboxAsked = true; this.view.codexNoSandbox(this); }
    switch (ev.kind) {
      case 'status':
        this.lastStatus = ev.text;
        // the page shows whether a session works at the foot of its transcript; anything else an agent reports is part of the transcript
        if (!/^(idle|working|ready)\b/.test(String(ev.text))) this.post({ kind: 'note', text: String(ev.text) });
        break;
      case 'busy':
        if (!ev.busy && this.queue.length && this.agent && !this.stopping) { const next = this.queue.shift(); this.started(next.qid); this.view.sendTabs(); setImmediate(() => { if (this.agent) this.agent.send(next.text, next.shown, next.images); }); return; }   // stay busy: the next queued message starts now
        this.stopping = false;
        if (!ev.busy && this.kind === 'codex' && this.busy) { const t = setTimeout(() => this.view.meter.refreshCodex(), 400); if (t.unref) t.unref(); }   // Codex has just recorded its limits
        if (ev.busy && !this.busy) { this.busySince = Date.now(); this.refusedTurn = false; } else if (!ev.busy) this.busySince = 0;
        this.busy = !!ev.busy; if (!this.busy) this.collab.clear();   // a turn's sub-agents end with its process
        this.view.sendTabs(); this.view.sendEvent(this.id, ev); this.post({ kind: 'status', text: this.busy ? 'working' : 'ready' });
        if (!this.busy) this.view.saveName(this);          // a tab named before its first turn: the agent has a record to write the name to now
        // an item's new chat whose first turn ended with no session id (not signed in, the gateway down): the claim goes,
        // the tab stays a plain chat, and the next click makes another
        if (!this.busy && this.itemKey && !this.agentSessionId && this.claimFile) { ItemChats.release(this.claimFile); this.claimFile = ''; }
        if (!this.busy) this.refreshProgress(true);        // Build's task count, as the turn leaves the ledger
        if (!this.busy) this.view.syncTitle(this);         // and a tab the user has not named takes the title its agent's record has by now
        if (!this.busy && this.restartWhenIdle) {   // true: a backend switch; else the note to give, once restarted
          const note = typeof this.restartWhenIdle === 'string' ? this.restartWhenIdle : 'Moved to the new Claude backend; the conversation continues from the next message.';
          this.restart(); this.post({ kind: 'note', text: note });
        }
        return;
      case 'model': this.ran(ev.id); this.view.sendTabs(); return;
      case 'background': this.background = Array.isArray(ev.tasks) ? ev.tasks : []; this.view.sendTabs(); return;   // what runs on between turns: a state of the tab
      case 'fallback': {             // Claude: the model's safeguards refused a response, and Claude Code retried it on another model
        if (ev.scope !== 'local' && ev.to) {   // for the session, from now on; a sub-agent's one response leaves it where it was
          this.swap = { from: ev.from || '', to: ev.to, category: ev.category || '' };
          if (this.runningDefault() && this.reconcile()) { this.view.persist(); this.agent.setEffort(''); }   // on default the efforts follow the model, as when it reports one (ran)
          this.view.sendTabs();
        }
        if (!ev.early) this.post({ kind: 'note', level: 'warn', text: fallbackNote({ content: ev.text, from: ev.from, to: ev.to, scope: ev.scope }) });   // early: from the answer itself; Claude Code's notice follows
        return;
      }
      case 'loginFailed': {          // Claude: Claude Code refused the subscription login it holds, in a running session
        if (this.gateway || this.backend === 'api') return;   // not the subscription's login: Claude Code's words stand
        // Its words name a command to run; the way in is Log In, which signs in though a login file is there (claudeRelogin).
        // The process holds the refused login, so the next message starts a fresh one, which reads the new login
        this.relogin = true;
        const why = String(ev.text || '').replace(/^Failed to authenticate:\s*/, '').split(/\.\s/)[0].replace(/\.$/, '');
        const back = this.turnText && String(this.turnText).trim() ? this.turnText : '';
        this.post({ kind: 'note', nid: 'claudeLogin', text: `Claude's login on ${require('os').hostname()} no longer works${why ? ': ' + why : ''}. Log in again, then send the message again.` + (back ? ' The message is back in the box.' : ''),
          actions: [{ id: 'claudeRelogin', label: 'Log In' }, { id: 'claudeApi', label: 'Use API / Bedrock' }] });
        if (back) this.view.deliver(this.id, back);
        return;
      }
      case 'gatewayRefused': {       // the gateway refused the tab's key (401/403): Claude Code would retry for minutes behind Working…
        if (!this.gateway || this.refusedSaid) return;   // once a turn
        this.refusedSaid = true;
        this.view.checkGatewayKey(this.view.gateway(), { again: true });   // the walkthrough learns the key no longer works
        const back = this.turnText && String(this.turnText).trim() ? this.turnText : '';
        this.interrupt();
        this.post({ kind: 'note', nid: 'gatewayKey', text: `The gateway refused this tab's key (${ev.status}${ev.message ? ': ' + ev.message : ''}). Get a new key, then send the message again.` + (back ? ' The message is back in the box.' : ''),
          actions: [{ id: 'gatewayKey', label: 'Get a Key' }, { id: 'gatewayLeave', label: 'Leave the Gateway' }] });
        if (back) this.view.deliver(this.id, back);
        return;
      }
      case 'gatewayResolved':        // the process found which of a company's addresses answers: for the host's listeners, not the page
        this.gatewayUrl = ev.baseUrl;   // and for a headless run beside the tab (headlessClaude)
        for (const f of this.view.onGatewayResolved) { try { f(ev.baseUrl); } catch (e) { this.view.trace(`gateway resolved: ${(e && e.message) || e}`); } }
        return;
      case 'relay':                  // one response through the gateway: which model it came from, and what the gateway charged, for this turn
        if (typeof ev.cost === 'number' && Number.isFinite(ev.cost)) this.viaCost = (this.viaCost || 0) + ev.cost;
        if (typeof ev.keySpend === 'number') this.keySpend = ev.keySpend;
        if (!ev.model) return;
        if (ev.status === 200 && /^\/v1\/messages/.test(ev.path || '')) this.viaQueue.push(ev.model);   // its token counts follow from the agent, in the same order
        this.via[ev.model] = (this.via[ev.model] || 0) + 1;
        if (this.lastVia !== ev.model) { this.lastVia = ev.model; this.view.sendTabs(); }
        return;
      case 'usage': {                // one response's token counts: on the gateway, priced at the answering model's list rates, for when the gateway gives no figure
        if (!this.gateway) return;
        const model = this.viaQueue.shift() || this.lastVia;
        const rate = model && this.view.prices ? this.view.prices.rateFor(model) : null;
        if (rate) this.viaEstimate = (this.viaEstimate || 0) + Prices.costOf(rate, ev.usage);
        return;
      }
      case 'context': this.context = { percent: Math.max(0, Math.min(100, Math.round(ev.percent))), used: ev.used, max: ev.max }; this.ran(ev.model); this.view.sendTabs(); return;
      case 'responded': this.respondedAt = ev.at; this.view.sendTabs(); return;
      case 'result': {
        if (this.kind === 'claude' && this.gateway && ev.ok) gatewayAnswered();
        // the gateway budget is read after every turn's end, a refusal too: one turned away for its budget most of all
        if (this.kind === 'claude' && this.gateway) this.view.budget.turnEnded();
        if (typeof ev.cost === 'number') { this.costSoFar = ev.cost; this.view.persist(); }
        if (this.handoffSent) { this.handoff = null; this.handoffSent = false; this.view.persist(); }
        if (this.recordsSent) { this.records.splice(0, this.recordsSent); this.recordsSent = 0; this.view.persist(); }
        const via = Object.entries(this.via).map(([model, n]) => ({ model, short: shortModel(model), n }));
        if (via.length) ev.via = via;   // what answered this turn, for the line under the answer; kept with the transcript
        this.via = {};
        // off the gateway, whose relay says what answered (via): the models whose responses answered the turn, as each response
        // named its model, when one is not the model meant (Claude Code moved the session after a refusal, say)
        if (this.kind === 'claude' && !this.gateway && Array.isArray(ev.models) && ev.models.length) {
          const want = this.wanted(), cat = this.catalog();
          if (want && ev.models.some((id) => !sameModel(id, want))) { ev.answered = ev.models.map((id) => ({ model: id, label: modelLabel(cat, id) || id })); ev.wanted = want; }
        }
        delete ev.models;
        // the gateway's own figure for the turn, in place of Claude Code's estimate, which prices a gateway's names by guess
        if (this.viaCost !== null) { this.gatewayCost += this.viaCost; ev.gatewayCost = this.viaCost; ev.gatewayCostSoFar = this.gatewayCost; this.viaCost = null; this.view.persist(); }
        // and, for a streamed response the gateway puts no price on, the turn at the answering models' list rates
        if (this.viaEstimate !== null) { this.gatewayEstimate += this.viaEstimate; ev.gatewayEstimate = this.viaEstimate; ev.gatewayEstimateSoFar = this.gatewayEstimate; this.viaEstimate = null; this.view.persist(); }
        if (this.keySpend !== null) ev.keySpend = this.keySpend;
        this.viaQueue = [];
        // Codex: the turn's sub-agents as they ended, each with its model and cost, under the line that ends the turn
        if (this.kind === 'codex' && this.collab.size) ev.subagents = this.collabSummary();
        break;
      }
      case 'subagent': {             // Codex: a sub-agent's life, read from the thread's file (src/codexWatch.js)
        if (ev.state === 'usage') {  // and, from its own file, which model answers it and what its turns cost
          if (ev.name) {
            const a = this.collab.get(ev.name) || { state: 'working', at: Date.now(), reports: 0 };
            Object.assign(a, { model: ev.model || '', effort: ev.effort || '', turns: ev.turns || 0, tokens: ev.tokens || { input: 0, cached: 0, output: 0 } });
            if (ev.nickname) a.nickname = ev.nickname;
            if (ev.models) a.models = ev.models;
            this.collab.set(ev.name, a);
            this.view.sendTabs();
          }
          return;
        }
        if (ev.name) {
          const was = this.collab.get(ev.name), now = Date.now();
          // a progress report can be delivered after its sender finished: it does not make a finished sub-agent work again
          const state = { started: 'working', tasked: 'working', finished: 'finished', answered: 'finished', interrupted: 'interrupted' }[ev.state] || (was ? was.state : 'working');
          this.collab.set(ev.name, Object.assign(was || {}, { state, at: now, reports: ((was && was.reports) || 0) + (ev.state === 'reported' || ev.state === 'answered' ? 1 : 0) }));
          this.view.sendTabs();
        }
        // in the transcript: its start, its follow-up tasks, its reports, its end. The root's own messages to it are not
        // shown (they are encrypted, and many), nor its final answer, which follows its end
        if (['started', 'tasked', 'reported', 'finished', 'interrupted'].includes(ev.state) && ev.name) {
          // its end keeps what its file has said of it by then, as a past turn's end lines do (sessionStore.addSubagentUsage)
          if (ev.state === 'finished' || ev.state === 'interrupted') { const a = this.collab.get(ev.name); if (a && a.model) ev.info = collabInfo(a); }
          this.history.push(ev); break;
        }
        if (ev.state === 'waiting') this.view.sendEvent(this.id, ev);   // what the foot of the transcript says, not a line of it
        return;
      }
      case 'dequeued': this.started(ev.qid); return;   // Claude: a turn has taken up a queued message
      case 'commands': this.view.setCommands(this.kind, ev.list); return;
      case 'session': { const fresh = this.agentSessionId !== ev.id; this.agentSessionId = ev.id; this.periods[this.periods.length - 1].resume = ev.id; if (fresh && this.named && this.periods.length > 1) this.unsaved = true; /* a new record after a switch takes the tab's name too */ this.view.itemSession(this); this.view.persist(); if (fresh && this.kind === 'codex') this.view.sendTabs(); break; }   // a thread to read the usage of: the footer offers its table
      case 'clear': this.history = []; this.resumed = null; break;
      case 'delta': case 'tool_start': case 'stderr': case 'mode': case 'fill': break;
      case 'user': {
        const period = this.periods[this.periods.length - 1];
        if (period && !period.said) { period.said = true; this.view.persist(); }   // this stretch of the tab has words now: it is kept, and read back
      }
        if (!ev.queued) { this.turnText = ev.text; this.refusedSaid = false; }   // the running turn's message: put back in the box if the agent's login or key is refused
        // A queued Codex message is shown when it is queued. When its turn starts, the agent reports it again: that echo is dropped.
        if (this.kind === 'codex' && !ev.queued && this.shown && this.shown[0] === ev.text) { this.shown.shift(); return; }
        if (ev.images && this.thumbs.length) { const t = this.thumbs.shift(); if (t.some(Boolean)) ev.thumbs = t; this.keep(t); }
        if (!this.titled) { const name = ev.text.replace(/\s+/g, ' ').trim().slice(0, 28); if (name) { this.title = name; this.titled = true; this.view.sendTabs(); this.view.persist(); } }   // a message that is only an image names nothing
        this.history.push(ev); break;
      case 'allowed':   // the tab's switches answered: a note in the transcript, not a card, and nothing to attend to
        ev = { kind: 'note', text: describeAllowed(ev.tool, ev.input, ev.from, require('os').homedir()) };
        this.history.push(ev); break;
      case 'secretFound': ev = this.secretNote(ev); if (!ev) return; this.history.push(ev); break;   // the check's finding as a note; its hashes stay here
      case 'permission': case 'question':
        if (!this.view.isVisible(this)) { this.attention = true; this.view.sendTabs(); }
        this.history.push(ev); break;
      case 'taken_back':   // Claude Code no longer waits for this card (ClaudeAgent._ask): the page settles the card it shows
        if (!this.takeBack(ev.id)) return;   // answered first: the answer stands, and there is nothing to settle
        break;   // not kept: the card's own entry says how it ended
      default: this.history.push(ev);
    }
    if (this.history.length > MAX_HISTORY) this.history.splice(0, this.history.length - MAX_HISTORY);
    this.view.sendEvent(this.id, ev);
    if (refusedLogin) this.loginRefused();
  }

  /**
   * What the secret check found in a tool's output (ClaudeAgent's secretFound), as a note: what happened, where, and the
   * buttons. The rule ids stay with the note (they are not secret); the hashes stay in the host's memory, by the note's id.
   */
  secretNote(ev) {
    const T = secretText, tool = String(ev.tool || 'a tool'), rules = (Array.isArray(ev.rules) ? ev.rules : []).filter((r) => typeof r === 'string');
    const found = rules.map((rule) => ({ rule }));
    // mayHaveSeen: Claude Code stopped waiting for the hook (why time), so the original output went on to the agent
    const body = { withheld: T.kept, heldBack: T.kept, hidden: T.hidden, unhidden: T.unhidden, notReplaced: T.notReplaced, mayHaveSeen: T.mayHaveSeen }[ev.outcome];
    const line = ev.outcome === 'unchecked' ? T.unchecked({ tool, why: ev.why }) : body ? body({ found, tool, why: ev.why }) : '';
    if (!line) return null;
    const loud = ev.outcome === 'withheld' || ev.outcome === 'heldBack' || ev.outcome === 'notReplaced' || ev.outcome === 'mayHaveSeen';
    const where = (Array.isArray(ev.where) ? ev.where : []).filter((w) => typeof w === 'string');
    const hashes = (Array.isArray(ev.hashes) ? ev.hashes : []).filter((h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h));
    const nid = 'secret-' + randomBytes(6).toString('hex');
    if (hashes.length) this.view.keepHashes(nid, hashes);
    if ((ev.outcome === 'withheld' || ev.outcome === 'heldBack') && rules.length) { this.records.push(T.record({ found, tool })); this.view.persist(); }
    if (loud && !this.view.isVisible(this)) { this.attention = true; this.view.sendTabs(); }
    return Object.assign({ kind: 'note', nid, text: [line, ...where].join('\n'), rules, actions: [...(hashes.length ? [{ id: 'secretNotSecret:' + nid, label: 'Not a secret' }] : []), { id: 'secretWhy:' + nid + (rules.length ? ':' + rules.join(',') : ''), label: 'Why?' }] }, loud ? { level: 'warn' } : {});
  }
  /** Past events as they are shown: a Claude tab's tool result with a key in it, masked (a Codex tab is not checked, and shows what it had). */
  maskPast(events) {
    if (this.kind !== 'claude') return events;
    const cfg = this.view.toolCheckConfig(this);
    for (const e of Array.isArray(events) ? events : []) if (e && e.kind === 'tool_result' && typeof e.text === 'string') e.text = maskText(e.text, cfg);
    return events;
  }

  ensureAgent() {
    // a Claude process that has ended (its run over: a crash, its host gone while the window slept) reads no more messages:
    // let it go, as a restart does, and start one that resumes the session (Sean, 2026-12-02)
    if (this.agent && this.agent.ended) this.restart();
    if (this.agent) return this.agent;
    const emit = (ev) => this.post(ev);
    const resume = this.agentSessionId || undefined;
    const prog = program(this.kind);
    if (prog.from === 'none') this.post({ kind: 'error', text: MISSING[this.kind] });
    if (this.kind === 'claude') {
      const { backend, gw, pinned, opts: launch } = this.claudeLaunch();
      this.backend = backend;   // fixed for the life of the agent process: a process cannot change how it authenticated
      if (gw) this.view.prices.load();   // the list prices a streamed response is priced at, for the turn's figure
      this.pinnedAtStart = pinned;   // Claude Code reads settings.json again while it runs; a change to the pin restarts the tab (send)
      const launchCat = this.catalog();
      // a model saved under another backend's name (Bedrock's `us.anthropic.…` on the subscription, say) is given the name
      // this backend has for it, its 1M context kept; the tab keeps the name it runs
      const named = this.launchModel(launchCat);
      if (named !== this.model) { this.model = named; this.view.persist(); }
      const search = this.view.codeSearch();
      this.search = search ? JSON.stringify(search.args) : '';   // what this process searches: a change restarts it
      this.agent = new ClaudeAgent({
        search: search || undefined,
        cwd: this.workdir(), emit, resume,
        permissionMode: this.mode,
        // off a pinned gateway the subscription does not know the gateway's model names: keep the model only if the catalog has it
        model: (this.model && (!pinned || !launchCat || modelEntry(launchCat, this.model))) ? this.wireModel() : undefined,
        effort: (!this.effortInName() && this.effort) || undefined,   // on the gateway's list the effort is in the model's name
        executable: prog.path || undefined,
        costBefore: this.costSoFar === null ? undefined : this.costSoFar,
        ...launch,
        askPermission: (req) => new Promise((resolve) => this.pending.set(req.id, resolve)),
        toolCheck: { config: () => this.view.toolCheckConfig(this) },   // the secret check on this tab's tools (note 112)
        // this.mode is read at each question, so a change to plan answers null at once; the path Claude Code says the call
        // is held up on must be covered too
        autoAllow: (tool, input, o) => this.view.permissions.decide({ tool, input, mode: this.mode, workdir: this.workdir(), blockedPath: o && o.blockedPath, claudeDir: o && o.claudeDir }),
      });
      this.view.permissions.refresh();   // the Repos part's workspaces, for the next question; never waited for
    } else {
      const search = this.view.codeSearch();
      this.search = search ? JSON.stringify(search.args) : '';
      this.agent = new CodexAgent({
        search: search || undefined,
        cwd: this.workdir(), emit, resume,
        additionalDirectories: additionalCwds(),
        sandboxMode: this.mode,
        approvalPolicy: cfg('codex.approvalPolicy'),
        model: this.model || undefined,
        reasoningEffort: this.effort || undefined,
        executable: prog.path || undefined,
        apiKey: this.view.meter && this.view.meter.codexBackend() === 'api' ? this.view.meter.codexApiKey() : undefined,
        bedrock: this.view.meter && this.view.meter.codexBackend() === 'bedrock' ? this.view.codexBedrock() : undefined,
      });
      this.backend = this.view.meter ? this.view.meter.codexBackend() : '';
    }
    if (this.search) this.view.offerSearch();   // once a machine: search by meaning is an install, keywords are not
    return this.agent;
  }

  /**
   * How this Claude tab's process reaches its backend, as ClaudeAgent takes it (env, gateway, offGateway, backend), with
   * what that was decided from: the backend, the gateway file when on it, whether the machine pins a gateway. Read again
   * at each call, as a new process would be started now.
   */
  claudeLaunch() {
    const backend = this.gateway ? 'gateway' : this.own || (this.view.meter ? this.view.meter.backend() : '');
    const gw = this.gateway ? this.view.gateway() : null;
    // the company's addresses are re-checked only when the file names one of them: the file's token is sent to each, and
    // a gateway of another's must not have it sent to the company's hosts
    const companyGw = gw ? this.view.companyGateway() : null;
    const candidates = companyGw && Gateway.isOneOf(gw.vars.ANTHROPIC_BASE_URL, companyGw.baseUrls) ? companyGw.baseUrls.slice() : [];
    const pinned = !gw && this.view.machinePinned();   // the machine pins a gateway for all Claude Code; a non-gateway tab must escape it
    const ownAws = !gw && this.own === 'api' ? this.view.claudeBedrock() : undefined;   // Bedrock's profile and region, from Connect Claude
    const opts = {
      // a tab on the Anthropic API key: the key in its process's environment, never in its arguments
      env: gw ? Gateway.gatewayEnv(gw.vars) : this.own === 'apiKey' ? { ANTHROPIC_API_KEY: this.view.anthropicKey() } : undefined,
      // through the relay, which sees which model answers; to the first of the company's addresses that answers as the
      // process starts (claudeAgent.resolveGatewayTarget), when the file names one of them, else to the file's
      gateway: gw ? { target: gw.vars.ANTHROPIC_BASE_URL, candidates, key: Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '' } : undefined,
      // take a sub/API tab off the pinned gateway; a Bedrock tab of its own keeps the profile and region Connect Claude saved
      offGateway: pinned && backend ? Object.assign({ bedrock: backend === 'api' }, ownAws ? { aws: ownAws } : {}) : undefined,
      // a backend of the tab's own, as its process's settings, whatever the window's switch says; on Bedrock, the
      // profile and region Connect Claude saved
      backend: !gw && !pinned && this.own ? (this.own === 'api' ? Object.assign({ bedrock: true }, ownAws ? { aws: ownAws } : {}) : { bedrock: false }) : undefined,
    };
    return { backend, gw, pinned, opts };
  }

  /**
   * A headless `claude -p` beside this Claude tab (its topic): the tab's program, and its process's environment and
   * settings. On the gateway, the address the tab's process found answering, else the file's; never the tab's relay.
   * @returns {{ exe: string, env: Record<string,string>, settings: object|null }}
   */
  headlessClaude() {
    const prog = program('claude');
    const { gw, opts } = this.claudeLaunch();
    const launch = headlessLaunch(opts, gw ? this.gatewayUrl || gw.vars.ANTHROPIC_BASE_URL : undefined);
    return Object.assign({ exe: prog.path || (prog.from === 'sdk' ? sdkClaude() : '') }, launch);
  }

  /**
   * A headless `codex exec` beside this Codex tab (its topic): the tab's program, environment and backend, on the small
   * model its catalog offers (Topic.smallModel), else the tab's own. On Bedrock, the tab's own model, in Bedrock's form:
   * a small model may not be enabled there. Read-only, no web search, and ephemeral, so no thread joins the sessions list;
   * what it prints on stdout is its last message. `cannot` says why it cannot run here, as send() would hold a message.
   * @returns {{ exe: string, env: object, args: (prompt: string) => string[] } | { cannot: string }}
   */
  headlessCodex() {
    const prog = program('codex');
    const exe = prog.path || (prog.from === 'sdk' ? sdkCodex() : '');
    if (!exe) return { cannot: MISSING.codex };
    const meter = this.view.meter, backend = meter ? meter.codexBackend() : 'chatgpt', host = require('os').hostname();
    if (backend === 'chatgpt' && !codexAuth.loggedIn()) return { cannot: `Codex is not logged in on ${host}` };
    if (backend === 'chatgpt' && this.view.codexLoginRefused()) return { cannot: `Codex's login on ${host} was refused` };
    if (backend === 'bedrock' && !meter.meter.apiCredentialsPresent()) return { cannot: `Codex is set to Amazon Bedrock on ${host}, and no AWS credentials were found there` };
    const cat = this.view.catalog.codex;
    const bedrock = backend === 'bedrock' ? this.view.codexBedrock() : null;
    const slug = bedrock ? this.model || bedrock.defaultModel : Topic.smallModel(cat) || this.model;
    const entry = slug && cat && Array.isArray(cat.models) ? cat.models.find((m) => m.value === slug) : null;
    const model = bedrock ? bedrockModel(slug, bedrock.endpoint) : slug;
    const low = !!(entry && Array.isArray(entry.efforts) && entry.efforts.includes('low'));
    const env = Object.assign({}, process.env, backend === 'api' ? { CODEX_API_KEY: meter.codexApiKey() } : {});   // as the SDK gives the tab's process its key
    const head = ['exec', '--ephemeral', '--skip-git-repo-check', '--color', 'never', '-s', 'read-only', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"'];
    const tail = [...(model ? ['-m', model] : []), ...(low ? ['-c', 'model_reasoning_effort="low"'] : []), ...(bedrock ? configArgs(bedrockConfig(bedrock)) : [])];
    return { exe, env, args: (prompt) => [...head, ...tail, prompt] };
  }

  /** A message sent while the agent is working is queued. Claude Code queues it itself; for Codex, whose SDK takes one
   * turn at a time, the queue is kept here and drained as each turn ends. */
  send(text, offered) {
    text = String(text || '');
    messageSent();
    const { images, dropped } = usableImages(offered);
    if (dropped) this.post({ kind: 'note', text: `${dropped} image${dropped > 1 ? 's' : ''} left out: a message takes ${MAX_IMAGES} images, each a PNG, JPEG, GIF, or WebP of up to 5 MB` });
    // Once a Claude conversation carries more than 20 images, the API refuses every request in which any image is 2000 px
    // or wider, and every earlier image stays in the conversation until the agent compacts. Images pasted here are scaled
    // below that; those pasted through earlier versions, or read by Claude Code itself, may not be. The agent reports only
    // that an image could not be processed: so the tab says, once, what to do.
    if (images.length && this.kind === 'claude') {
      const before = this.history.reduce((n, h) => n + (h.kind === 'user' && h.images ? h.images : 0), 0), after = before + images.length;
      if (before < MANY_IMAGES && after >= MANY_IMAGES) this.post({ kind: 'note', text: `This conversation now carries ${after} images. Past ${MANY_IMAGES}, the API refuses a conversation holding any image 2000 px or wider, which images from earlier versions of perch or from Claude Code's own reading may be. If a turn then fails with "an image could not be processed", /compact lets the earlier images go.` });
    }
    if (!text.trim() && !images.length) return;
    // Claude on the gateway with no gateway to reach: the file is missing or incomplete. Hold the message, say what to do.
    // (The window being on API / Bedrock is no obstacle: the tab's process is given the gateway's variables as its own settings.)
    if (this.kind === 'claude' && !this.agent && this.gateway && this.view.meter) {
      const gw = this.view.gateway();
      if (!gw.ok) {
        // the ways on are buttons under the note, which stay; the notification beside them says more and is gone in seconds
        this.post({ kind: 'note', text: `This tab is on the gateway, but ${Gateway.describe(gw)} Fill it in, or take this tab off the gateway, then send the message again.`, actions: [{ id: 'gatewayFile', label: 'Open the File' }, { id: 'gatewayLeave', label: 'Leave the Gateway' }] });
        this.view.deliver(this.id, text);
        this.view.gatewayHelp(this, gw);
        return;
      }
    }
    // Claude Code refused the login its process holds: the next message gets a fresh process, which reads the login there now
    if (this.kind === 'claude' && this.relogin && this.agent && !this.busy) { this.relogin = false; this.restart(); }
    // the machine's gateway pin came or went since this process started: a running Claude Code takes up the file's new
    // gateway on its own, so a tab off the gateway would end up on it. A new process gets the settings that keep it where it is.
    if (this.kind === 'claude' && this.agent && !this.busy && !this.gateway && this.pinnedAtStart !== this.view.machinePinned()) {
      this.restart();
      this.post({ kind: 'note', text: 'Claude Code\'s gateway settings changed, so this tab restarts on its own backend; the conversation continues, the prompt cache starts over.' });
    }
    // Claude with nothing to authenticate with here, on the backend it would get: hold the message, offer the way in
    if (this.kind === 'claude' && !this.agent && !this.gateway && this.own === 'apiKey' && this.view.meter && !this.view.meter.canRun('apiKey')) {
      this.post({ kind: 'note', text: `This tab runs on an Anthropic API key, and ${Connections.ANTHROPIC_KEY_FILE} holds none. Save one with Agents: Connect Claude…, then send the message again.` });
      this.view.deliver(this.id, text);
      return;
    }
    if (this.kind === 'claude' && !this.agent && !this.gateway && this.view.meter && !this.view.meter.canRun(this.own || undefined)) {
      const api = (this.own || this.view.meter.backend()) === 'api';
      this.post({ kind: 'note', text: api ? `Claude is set to API / Bedrock on ${require('os').hostname()}, and no credentials for it were found there. Set them up, or use your subscription, then send the message again.` : `Claude is not logged in on ${require('os').hostname()}. Log in, then send the message again.`,
        actions: api ? [{ id: 'claudeSettings', label: 'Open settings.json' }, { id: 'claudeSubscription', label: 'Use Subscription' }] : [{ id: 'claudeLogin', label: 'Log In' }, { id: 'claudeApi', label: 'Use API / Bedrock' }] });
      this.view.deliver(this.id, text);
      this.view.claudeLogin(undefined, this);
      return;
    }
    // Codex on Bedrock with nothing to sign with: hold the message, say what Bedrock needs, offer the way back
    if (this.kind === 'codex' && !this.agent && this.view.meter && this.view.meter.codexBackend() === 'bedrock' && !this.view.meter.meter.apiCredentialsPresent()) {
      const b = this.view.meter.codexBedrock();
      this.post({ kind: 'note', text: `Codex is set to Amazon Bedrock on ${require('os').hostname()} (${b.region}${b.profile ? ', profile ' + b.profile : ''}), and no AWS credentials were found there: no ~/.aws credentials or profile, no AWS_* variables. Set them up, or use the ChatGPT login, then send the message again.`, actions: [{ id: 'codexChatgpt', label: 'Use ChatGPT' }] });
      this.view.deliver(this.id, text);
      return;
    }
    // Codex with no login here, or with one Codex has refused, would only be refused again (401, reconnects, an error): hold
    // the message, offer the login. A refused login is held until auth.json holds another (PerchView.codexLoginRefused).
    if (this.kind === 'codex' && !(this.view.meter && this.view.meter.codexBackend() !== 'chatgpt') && (!codexAuth.loggedIn() || this.view.codexLoginRefused()) && (!this.agent || !this.busy)) {
      const none = !codexAuth.loggedIn(), host = require('os').hostname();
      this.post({ kind: 'note', nid: 'codexLogin', text: none ? `Codex is not logged in on ${host}. Log in, then send the message again.` : `Codex's login on ${host} was refused, and no new one has been made: log in again, then send the message again.`, actions: [{ id: 'codexLogin', label: 'Log In' }, { id: 'codexDevice', label: 'Device Code' }] });
      this.view.deliver(this.id, text);
      this.view.codexLogin(none ? undefined : `Codex's login on ${host} was refused.`);
      return;
    }
    this.view.nameTopic(this, text).catch((e) => this.view.trace(`topic of tab ${this.id.slice(0, 8)}: ${(e && e.message) || e}`));   // in the background: the turn does not wait for it
    const agent = this.ensureAgent();
    const thumbs = images.map((i) => i.thumb), sent = images.map((i) => ({ mime: i.mime, data: i.data }));
    // the first message after a switch carries the conversation before it (note 202); the transcript shows the words only
    // it is let go once a turn has ended (result): a turn that never got going sends it again with the next message
    const carried = this.handoff && !this.handoffSent ? this.handoff.text + '\n\n' : '';
    if (carried) this.handoffSent = true;
    // and the sentences kept for the record since the last message (noteMerged), ahead of the message, which stays as typed
    const noted = this.records.length && !this.recordsSent ? this.records.join(' ') + '\n\n' : '';
    if (noted) this.recordsSent = this.records.length;
    const lead = carried + noted + text;
    // IDE context is read now, when the message is written, not later when a queued message starts. One of Claude Code's
    // own commands goes without it: they take what follows the name as their argument, and a /rename sent with the context
    // made the block the session's name (Sean, 2026-12-01). A skill started by its slash command gets it, as a message does.
    const own = this.kind === 'claude' && builtinCommand(skillOfSlash(lead), this.view.commands.claude);
    const ctx = this.ide && !own ? ideContext(this.workdir()) : null;
    // one line in the output for each message sent with IDE context on, so a message that went without it says why
    if (this.ide) this.view.trace(`ide context: ${ctx ? ctx.what : own ? "none (one of Claude Code's own commands)" : `none (${ideNothing()})`}`);
    const full = ctx ? lead + ctx.block : lead, shown = { text, tag: ctx ? ctx.tag : undefined };
    // a workflow skill the user starts with its slash command: Claude Code runs it only when what is sent starts with it
    if (this.kind === 'claude') { const sk = skillOfSlash(full); this.setPhase(resolveSkill(sk, this.view.commands.claude), sk ? full.slice(sk.length + 1) : ''); }
    if (this.kind !== 'codex') { if (sent.length) this.thumbs.push(thumbs); agent.send(full, sent, shown); return; }
    if (this.busy) {
      const qid = require('crypto').randomUUID();
      this.queue.push({ qid, text: full, shown, images: sent }); (this.shown = this.shown || []).push(text);
      this.post(Object.assign({ kind: 'user', text, queued: true, qid }, sent.length ? { images: sent.length } : {}, thumbs.some(Boolean) ? { thumbs } : {}, shown.tag ? { tag: shown.tag } : {}));
      this.view.sendTabs();          // the queue count is part of the tab
      return;
    }
    if (sent.length) this.thumbs.push(thumbs);
    agent.send(full, shown, sent);
  }

  setIde(on) { this.ide = !!on; this.view.persist(); }

  /**
   * kestrel merged a PR this tab's session made (perch.notePrMerged): a line in the transcript, and a sentence that goes
   * with the user's next message. Nothing is sent now, and the tab is neither shown nor focused, busy or not.
   */
  noteMerged(pr, hhmm) {
    this.post({ kind: 'note', text: `${pr.ref} was merged (${hhmm})` });
    this.records.push(`For the record: PR ${pr.ref} (${pr.url}) was merged at ${hhmm}.`);
    this.view.persist();
  }

  /**
   * Codex refused its ChatGPT login (codexAuth.refused). Remember which login, so messages are held until there is another;
   * put this turn's message, and any queued behind it, back in the box; say why, with the ways to log in again. Once a turn:
   * Codex says it each time it retries.
   */
  loginRefused() {
    const first = !this.view.codexLoginRefused();
    this.view.codexRefused();
    if (this.refusedTurn) return;
    this.refusedTurn = true;
    const back = [this.turnText].concat(this.queue.map((q) => q.shown && q.shown.text)).filter((t) => t && String(t).trim());
    for (const q of this.queue) this.gone(q.qid, true);
    this.queue = []; this.shown = [];
    const host = require('os').hostname();
    this.post({ kind: 'note', nid: 'codexLogin', text: `Codex's login on ${host} was refused: ChatGPT ended its session, by a logout, a password change, a revoked session, or the same login refreshed on another machine (a copy of another machine's auth.json ends when either copy refreshes). Log in again here, with this machine's own login.` + (back.length ? ` ${back.length > 1 ? 'The messages are' : 'The message is'} back in the box.` : ''), actions: [{ id: 'codexLogin', label: 'Log In' }, { id: 'codexDevice', label: 'Device Code' }] });
    if (back.length) this.view.deliver(this.id, back.join('\n\n'));
    this.view.sendTabs();
    if (first) this.view.codexLogin(`Codex's login on ${host} was refused: ChatGPT ended its session.`);
  }

  /** A queued message has started: its bubble is an ordinary one from now, in the page and in what is replayed. */
  started(qid, tell = true) {
    if (!qid) return;
    const h = this.history.find((x) => x.kind === 'user' && x.qid === qid);
    if (h) { h.queued = false; delete h.qid; }
    if (tell) this.view.sendEvent(this.id, { kind: 'dequeued', qid });
  }
  /** A queued message is gone, taken back or dropped with a stopped turn: from the page, and from what is replayed. */
  gone(qid, quiet) {
    if (!qid) return;
    const i = this.history.findIndex((x) => x.kind === 'user' && x.qid === qid);
    if (i >= 0) this.history.splice(i, 1);
    this.view.sendEvent(this.id, Object.assign({ kind: 'unqueued', qid, ok: true }, quiet ? { quiet: true } : {}));
  }
  /**
   * Take a queued message back, at the user's word (the x on its bubble): a Codex one from perch's own queue, a Claude one
   * from Claude Code's (src/claudeAgent.js, unqueue). One a turn has taken up already cannot be.
   */
  async unqueue(qid) {
    if (!qid) return;
    let r = { ok: false, why: 'taken' };
    if (this.kind === 'codex') {
      const i = this.queue.findIndex((q) => q.qid === qid);
      if (i >= 0) {
        // its echo, which would have been dropped when it started: the echoes wait in the queue's order, behind at most one
        // of a message that has just started and not yet echoed, so its place there is known, whatever the words
        const shown = this.shown || [], at = shown.length - this.queue.length + i;
        const [q] = this.queue.splice(i, 1);
        if (at >= 0 && shown[at] === q.shown.text) shown.splice(at, 1); else { const k = shown.indexOf(q.shown.text); if (k >= 0) shown.splice(k, 1); }
        r = { ok: true };
      }
    } else if (this.agent && typeof this.agent.unqueue === 'function') {
      try { r = await this.agent.unqueue(qid); } catch (_) { r = { ok: false, why: 'unsupported' }; }
    }
    if (r.ok) this.gone(qid);
    else {
      if (r.why === 'taken') this.started(qid, false);
      this.view.sendEvent(this.id, { kind: 'unqueued', qid, ok: false, why: r.why || 'taken' });
    }
    this.view.sendTabs();          // the queue count is part of the tab
  }

  /**
   * The running turn's sub-agents, for the foot of the transcript: how many work, have finished, were stopped, and each by
   * name with its reports and, once its own file has said so, its model, effort, turns and tokens (collabInfo).
   */
  collabSummary() {
    const list = [...this.collab.entries()].map(([name, a]) => Object.assign({ name, state: a.state, reports: a.reports }, a.model ? collabInfo(a) : {}));
    const count = (st) => list.filter((x) => x.state === st).length;
    return { working: count('working'), finished: count('finished'), interrupted: count('interrupted'), list };
  }

  /**
   * This tab's backend, for its next process: the gateway; a backend of its own, 'subscription' or 'api', given to the
   * process as settings of its own (src/gateway.js, ownBackendSettings), so the window's switch does not move it; or ''
   * to follow the window. A running process cannot change how it authenticates, so it ends (after the current turn, if
   * one is running) and the next message resumes the session, as a backend switch does; a process already on the backend
   * asked for stays.
   */
  setBackendChoice(value) {
    if (this.kind !== 'claude') return;
    const gw = value === 'gateway', own = value === 'subscription' || value === 'api' ? value : '';
    if (gw === this.gateway && own === this.own) return;
    this.gateway = gw; this.own = own;
    this.settleBackend();                // the model and effort of the backend it goes to, which the pill then shows
    this.view.persist();
    this.view.sendTabs();                // the choice shows at once, whether or not the process has moved yet
    const to = gw ? 'the LLM gateway' : own === 'api' ? 'API / Bedrock' : own ? 'subscription (login)' : this.view.meter ? this.view.meter.state().backendName : 'the window\'s backend';
    if (!this.agent) return;
    if (this.backend === (gw ? 'gateway' : own || (this.view.meter ? this.view.meter.backend() : ''))) return;   // already running there: nothing to move
    if (this.busy) { this.restartWhenIdle = true; this.post({ kind: 'note', text: `This tab moves to ${to} after the current turn; the conversation continues, the prompt cache starts over.` }); }
    else { this.restart(); this.post({ kind: 'note', text: `This tab is on ${to} from the next message; the conversation continues, the prompt cache starts over.` }); }
  }
  /** Put this tab on the gateway, or take it off (back to following the window). */
  setGateway(on) { this.setBackendChoice(on ? 'gateway' : ''); }
  /** The backend a Claude tab's model and effort are for: the gateway, a backend of its own, else the window's; '' for Codex. */
  backendKey() {
    if (this.kind !== 'claude') return '';
    if (this.gateway) return 'gateway';
    return this.own || (this.view.meter ? this.view.meter.backend() : 'subscription');
  }
  /**
   * A Claude tab on another backend than its model and effort were chosen for takes what it last had there; on a backend
   * it was never on, what was last chosen there in any tab; else that backend's default model at its default effort
   * (Sean, 2026-11-29). What it had where it was is kept for its return. Returns whether it moved.
   */
  settleBackend() {
    const to = this.backendKey();
    if (!to || to === this.chosenOn) return false;
    if (this.chosenOn) this.perBackend[this.chosenOn] = { model: this.model, effort: this.effort };
    this.chosenOn = to;
    const next = this.perBackend[to] || this.view.lastChoice(to) || { model: '', effort: '' };
    this.model = next.model; this.effort = next.effort;
    return true;
  }
  /** A model or effort chosen in a Claude tab: the choice for the backend it is on, which a tab new to that backend takes. */
  noteChoice() {
    const on = this.backendKey();
    if (!on) return;
    this.chosenOn = on;
    this.view.noteChoice(on, this.model, this.effort);
  }

  /** @param {Record<string,string>} [answers]  for a question: each question's answer, by the question's text */
  answerPermission(id, decision, answers) {
    const clean = answers && typeof answers === 'object' && !Array.isArray(answers) ? Object.fromEntries(Object.entries(answers).filter(([q, a]) => typeof q === 'string' && q && typeof a === 'string' && a.trim()).map(([q, a]) => [q, a.trim()])) : null;
    const r = this.pending.get(id);
    if (r) { this.pending.delete(id); r(decision === 'answer' ? { decision: clean && Object.keys(clean).length ? 'answer' : 'deny', answers: clean } : { decision }); }
    const i = this.history.findIndex((h) => (h.kind === 'permission' || h.kind === 'question') && h.id === id);
    if (i >= 0) {
      const h = this.history[i];
      if (h.kind === 'question') {
        this.history[i] = { kind: 'answered', questions: h.questions, answers: clean || {} };
        // a question Codex asked without waiting: nothing is waiting for the answer, so it goes as the next message, queued
        // behind the turn if one is running
        if (h.async && decision === 'answer' && clean && Object.keys(clean).length) this.send(codexAnswer(h.questions, clean));
      }
      else this.history[i] = { kind: 'note', text: `${h.tool}: ${decision}` };
    }
    if (!this.pending.size && this.attention) { this.attention = false; this.view.sendTabs(); }
  }

  /**
   * A card Claude Code has taken back, its turn stopped while the card was open (as by Stop; a message sent meanwhile only
   * queues behind the card). Its wait gets a refusal of the tab's own, which stops nothing; the card is kept as not
   * answered; and the tab is no longer marked as waiting for the user unless another card waits. Whether the card was
   * still waiting.
   */
  takeBack(id) {
    const r = this.pending.get(id);
    if (!r) return false;
    this.pending.delete(id); r({ decision: 'deny', message: 'card taken back' });
    const i = this.history.findIndex((h) => (h.kind === 'permission' || h.kind === 'question') && h.id === id);
    if (i >= 0) { const h = this.history[i]; this.history[i] = h.kind === 'question' ? { kind: 'answered', questions: h.questions, answers: {} } : { kind: 'note', text: `${h.tool}: taken back` }; }
    if (!this.pending.size && this.attention) { this.attention = false; this.view.sendTabs(); }
    return true;
  }

  setMode(value) {
    if (!MODES[this.kind].includes(value)) return;
    this.mode = value;
    this.view.persist();
    if (!this.agent) return;
    if (this.kind === 'claude') this.agent.setPermissionMode(value);
    else this.agent.setSandboxMode(value);                            // Codex: from the next turn
  }

  /** A gateway model whose effort is part of its name (`opus-high`), as the gateway's own list names them. */
  effortInName() { const m = this.gateway && this.model ? this.selectedModel() : null; return !!(m && m.effortInName); }
  /** The model name the agent is given: on the gateway's list, the model at the chosen effort. */
  wireModel() { return this.effortInName() ? Gateway.gatewayModelName(this.model, this.effort) : this.model; }

  setEffort(value) {
    if (!this.allowedEfforts().includes(value)) return;
    this.effort = value;
    this.noteChoice();
    this.view.persist();
    if (!this.agent) return;
    if (this.effortInName()) { this.agent.setModel(this.wireModel()); return; }   // the gateway pins effort by name
    this.agent.setEffort(value);          // Claude: from the next request. Codex: from the next turn
  }

  setModel(value) {
    if (!this.allowedModels().includes(value)) return;
    this.model = value;
    if (this.agent) this.actualModel = '';   // until the agent says what it runs now, which Claude is asked at once
    this.swap = null;                        // a model chosen: the one Claude Code moved the session to is no longer the word
    // the new model may not accept the current effort. Default in a running Claude session is whatever Claude says it now
    // runs, so the effort is checked when it says (ran)
    const effortReset = !(value === '' && this.agent && this.kind === 'claude' && !this.gateway) && this.reconcile();
    this.renameDivider();
    this.noteChoice();
    this.view.persist();
    if (!this.agent) return;
    if (this.effortInName()) { this.agent.setModel(this.wireModel()); this.agent.setEffort(''); return; }   // effort is in the name: no effort setting on top
    this.agent.setModel(value); if (effortReset) this.agent.setEffort('');
  }

  /** Stops the current turn and drops anything queued behind it. */
  interrupt() { if (!this.agent) return; if (this.queue.length) { this.post({ kind: 'note', text: `${this.queue.length} queued message${this.queue.length > 1 ? 's' : ''} dropped` }); for (const q of this.queue) this.gone(q.qid, true); this.queue = []; this.shown = []; this.view.sendTabs(); } this.stopping = true; this.agent.interrupt(); }
  lastAnswer() { return this.agent ? this.agent.lastAnswer : ''; }

  /** End the agent process and keep the session: the next message resumes it, as after a window reload. */
  restart() {
    this.restartWhenIdle = false;
    if (!this.agent) return;
    this.agent.dispose(); this.agent = null; this.background = []; this.handoffSent = false; this.recordsSent = 0; this.backend = ''; this.actualModel = ''; this.swap = null; this.search = ''; this.via = {}; this.viaCost = null;
    if (this.reconcile()) this.view.persist();   // on default, the next process starts on the model new sessions start on, which may lack the effort
    for (const r of this.pending.values()) r({ decision: 'deny', message: 'session restarted' });
    this.pending.clear();
    this.busy = false; this.busySince = 0; this.attention = false;
    this.view.sendTabs();
  }

  dispose() {
    this.disposed = true;
    if (this.agent) { this.agent.dispose(); this.agent = null; }
    for (const r of this.pending.values()) r({ decision: 'deny', message: 'session closed' });
    this.pending.clear();
  }

  toTab() {
    return {
      id: this.id, kind: this.kind, title: this.title, tip: this.tip, topic: this.topic, busy: this.busy, busySince: this.busy ? this.busySince || 0 : 0, attention: this.attention, started: !!this.agent,
      thread: !!this.agentSessionId,   // a session on record: its usage, thread by thread, can be read from the agent's files
      index: (vscode.workspace.workspaceFolders || []).length > 0,   // a folder is open: the footer offers the index's state and its switches
      mode: this.mode, modes: MODES[this.kind],
      model: this.model, models: this.modelOptions(), actualModel: this.running(),
      off: this.offModel(),            // the session runs another model than the one meant: the pill names it
      effort: this.effort, efforts: this.effortOptions(),
      approvals: this.kind === 'codex' ? String(cfg('codex.approvalPolicy') || '') : '',
      switchTo: this.switchTo(),       // the other vendor's models, for the footer's menu (note 202)
      path: this.path(),               // the vendors this tab has been on, in order, when more than one
      backend: this.agent ? this.backend : '',
      gateway: this.gateway,
      own: this.own,                   // a backend of the tab's own: 'subscription' or 'api'; '' follows the window
      gatewayWarn: this.gateway && !this.view.gateway().ok,   // the file is missing or incomplete: the first message will say so
      via: this.gateway ? this.lastVia : '',                   // the model that last answered through the gateway
      queued: this.queue.length,
      subagents: this.kind === 'codex' && this.busy && this.collab.size ? this.collabSummary() : null,
      background: this.background || [],   // Claude's tasks that run on between turns (a command or agent in the background)
      ide: this.ide,
      context: this.kind === 'claude' ? this.context : null,
      // the workflow phase, for the footer's pill (note 203); in Build, with its task count when its ledger is found
      phase: this.kind === 'claude' && this.phase ? Object.assign({ phase: this.phase.phase, skill: this.phase.skill }, this.phase.phase === 'Build' && this.progress ? { progress: this.progress } : {}) : null,
      workflow: this.kind === 'claude' ? workflowOf(this.view.commands.claude) : null,   // the plugin and command that start one, for the pill's card when there is no phase
      // the prompt cache: how long it stays warm, and since when. Claude only; Codex does not expose its cache lifetime.
      cache: this.kind === 'claude' ? { minutes: this.view.meter.cacheMinutes(this.agent ? this.backend : this.gateway ? 'gateway' : this.own, this.gateway ? this.view.gateway().vars : undefined), since: this.respondedAt } : null,
    };
  }
  /** The vendors this tab has been on, in order, each run of one vendor once: ['claude', 'codex', 'claude']. Null for one. */
  path() { const out = []; for (const p of this.periods) if (out[out.length - 1] !== p.kind) out.push(p.kind); return out.length > 1 ? out : null; }
  /** The tab's model as the catalog of its backend names it: itself when listed, else the entry for the same model, if any. */
  launchModel(cat) {
    const m = this.model;
    if (!m || this.gateway || !cat || !Array.isArray(cat.models) || cat.models.some((x) => x.value === m)) return m;
    const e = modelEntry(cat, m);
    if (!e) return m;
    const wide = /\[1m\]$/i.test(m) && !/\[1m\]$/i.test(e.value);
    return e.value + (wide ? '[1m]' : '');
  }
  /** The model catalog used when this tab goes to `kind`, including a gateway it used there before. */
  destinationCatalog(kind) {
    const back = this.left[kind] || null;
    return kind === 'claude' && back && back.gateway ? this.view.gatewayCatalog() : this.view.catalog[kind];
  }
  /** The other vendor and its models, as the footer's menu offers them: default first, with each model's own efforts. */
  switchTo() {
    const kind = this.kind === 'claude' ? 'codex' : 'claude';
    // A return to a Claude gateway uses the gateway file's aliases and effort levels, not Claude Code's catalog.
    const cat = this.destinationCatalog(kind);
    const d = cat && cat.defaultModel;
    const model = (value, label, m) => ({
      value, label,
      efforts: [...new Set(((m && m.efforts) || (!cat ? EFFORTS[kind] : [])).filter(Boolean))],
      defaultEffort: String((m && m.defaultEffort) || ''),
    });
    return { kind, models: [model('', 'default' + (d && d.label ? ' · ' + d.label : ''), d), ...((cat && cat.models) || []).map((m) => model(m.value, m.label, m))] };
  }
  toState() { return { id: this.id, kind: this.kind, title: this.title, titled: this.titled, unsaved: this.unsaved, named: this.named, mode: this.mode, effort: this.effort, model: this.model, ide: this.ide, resume: this.agentSessionId, location: this.location, paneled: this.paneled, costSoFar: this.costSoFar, kept: this.kept, gateway: this.gateway, own: this.own, gatewayCost: this.gatewayCost, gatewayEstimate: this.gatewayEstimate, periods: this.periods, left: this.left, handoff: this.handoff, records: this.records, dir: this.dir, chosenOn: this.chosenOn, perBackend: this.perBackend, itemKey: this.itemKey, tip: this.tip, topic: this.topic }; }

  /** Save a message's thumbnails with the tab, letting the oldest go once they would weigh too much. */
  keep(thumbs) {
    this.kept.push(thumbs.map((t) => (typeof t === 'string' ? t : '')));
    let bytes = this.kept.reduce((n, a) => n + a.reduce((m, t) => m + t.length, 0), 0);
    while (this.kept.length > 1 && bytes > MAX_KEPT_BYTES) bytes -= this.kept.shift().reduce((m, t) => m + t.length, 0);
    this.view.persist();
  }
}

/** The single Perch view: a tab bar over any number of sessions. */
/**
 * Perch itself. Sessions are shown on surfaces: the sidebar view, which has its own tab bar and shows every session that
 * lives there, and editor tabs, one session each, which are native VS Code tabs. Every surface is a page that can be
 * destroyed and rebuilt at any time, so all state lives here and is replayed to a page when it says it is ready.
 */
class PerchView {
  constructor(context) {
    this.context = context;
    this.permissions = createPermissionsHost({ memento: context.globalState, run: (id, ...a) => vscode.commands.executeCommand(id, ...a), title: () => (this.companyGateway() || {}).name || 'Claude',
      tmp: () => cfg('permissions.tmp') !== false });   // read at each question, so a change counts from the next
    this.permissions.refresh();   // the Repos part's workspaces; a question never waits for it
    this.out = typeof vscode.window.createOutputChannel === 'function' ? vscode.window.createOutputChannel('Perch') : null;   // View › Output › Perch
    this.spawnClaude = require('child_process').spawn;   // headless runs (notePrMerged, a tab's topic); a test puts a fake in its place
    this.runArgv = Connections.runArgv;   // Connect Claude's Bedrock check runs the AWS CLI with it; a test puts a fake in its place
    this.keyCommandTimeoutMs = KeyCommand.TIMEOUT_MS;   // the company's key helper's timeout; a test makes it short
    this.keyCommandRunning = false;   // one key helper at a time, for the panel and the page both
    this.keyRun = null;              // the running one's last progress line and its Cancel
    this.sidebar = { view: null, ready: false };
    this.panels = new Map();         // session id -> { panel, ready, spinning }
    this.drawing = { pair: null, tabs: new Set() };   // the working icon's copy every drawing tab shows, and those tabs (panelIcon)
    this.sessions = [];
    this.activeId = null;            // the active tab of the sidebar view
    this.counters = { claude: 0, codex: 0 };
    this.catalog = { claude: null, codex: null };   // filled from the agents; tabs fall back to static lists until then
    this.loading = null;
    this.commands = { claude: [], codex: [] };                 // slash commands, from the agent
    this.ticketProjects = [];        // the Jira projects jay knows, whose ticket keys the pages link (note 108)
    this.ticketTimer = null;
    this.confluenceSite = null;      // the Confluence site jay is signed in to (an origin), whose /wiki/ links open in jay (note 108)
    this.closing = false;
    this.settledClaims = new Map();  // Open chat's claims that name their session for a while (itemSession), and their timers
    this.openTimer = null;           // the open-tabs file's rewrite every minute (publishOpen)
    this.switchingOff = false;       // confirmStop said yes: the dispose that follows closes the editor tabs (closeTabs)
    this.graceTimer = null;
    this.firstStartTimer = null;     // agents.firstStart.openClaudeTab's look, once the wait for restored tabs is over
    // settled: resolves once that wait is over and firstStart has had its go (or Perch is disposed first), so a caller
    // that asks whether a tab is open (Agentic Works' Get started, perch.sessionCount) counts the tabs VS Code brings back
    this.settled = new Promise((resolve) => { this.settle = resolve; });
    this.sessionOpenShown = undefined;   // what perch.sessionOpen was last set to
    this.leftGroups = new Set();     // editor groups a Perch tab has just left, looked at by unlockGroups
    this.unlockTimer = null;
    this.now = () => Date.now();     // the clock of the connection rows' times; a test puts its own in place
    // the answer of perch.connectionState: when the files and settings were last read, the number last raised and the answer it was raised for
    this.conn = { filesAt: this.now(), seen: {}, number: 0, raisedFor: '', queued: false, freshMs: CONNECTION_FRESH_MS };
    this.meter = new MeterHost(context, (state, why, codex) => this.onMeter(state, why, codex), { program: () => program('claude'), now: () => this.now() });
    // the gateway budget (note 204): one reader for the window's tabs on the company's gateway; every page hears it change
    this.budget = new BudgetReader({ run: (mode, o) => this.runBudget(mode, o), store: context.globalState,
      onChange: () => this.raw({ type: 'budget', budget: this.budgetView() }), now: () => this.now(), log: (l) => this.trace(l) });
    this.budgetShown = false;        // whether the pages were last told that the budget applies (budgetApplies)
    // a gateway tab is in view only while its window has the focus (an older VS Code doesn't say)
    this.windowWatch = vscode.window.onDidChangeWindowState ? vscode.window.onDidChangeWindowState(() => this.syncBudget()) : null;
    const storage = (context.globalStorageUri && context.globalStorageUri.fsPath) || require('path').join(require('os').tmpdir(), 'perch');   // the extension's own
    // list prices for a gateway's models, in the extension's own storage: read when a tab goes through the gateway
    this.prices = Prices.createPrices({ file: require('path').join(storage, 'litellm-prices.json') });
    // a working tab's icon, the company's mark being drawn (icons.working): a copy each time a tab starts drawing, there
    // too; those of windows that are gone are removed now. The pages show them too, at the head of the working line
    this.workingDir = require('path').join(storage, 'working-icons');
    this.workingIcons = workingIcons({ dir: this.workingDir, log: (l) => this.trace(l) });
    this.workingIcons.clearLeftovers();
    // a working tab's icon when it shows Claude's own: Claude's splash breathing, made there from Claude Code's icon, one
    // file for each such icon, kept (src/splashIcon.js)
    this.splashIcons = splashIcons({ dir: this.workingDir, log: (l) => this.trace(l) });
    this.onGatewaySaved = new Set();      // (gw, { from }) => void: told after each save of the gateway form, with the file read back; from: 'panel' or 'page'
    this.onGatewayResolved = new Set();   // (baseUrl) => void: told the address a tab's start found answering, of a company's gateway
    this.root = (context.extensionUri && (context.extensionUri.fsPath || context.extensionUri.path)) || context.extensionPath || require('path').join(__dirname, '..');
    this.voice = new VoiceHost({
      root: this.root,
      send: (sid, ev) => this.sendEvent(sid, ev),
      deliver: (sid, text) => this.deliver(sid, text),
    });
    // codebase search, the MCP server Perch gives its tabs (codeindex/, src/codeIndex.js). Off by default, and then nothing
    // of it runs: whether this machine's Python can run it is asked once the setting is on, and a tab started before the
    // answer simply goes without
    this.searchUsable = false; this.searchProbed = null;
    this.codeIndex = new CodeIndex({ root: this.root, python: cfg('codebaseIndex.python') || undefined });
    if (this.searchRoots().length) this.probeSearch();
    this.restore();
  }

  /** Where a new tab opens: as an editor tab, or in the sidebar view. */
  where() { return cfg('newTabs') === 'sidebar' ? 'sidebar' : 'editor'; }

  // kept for callers and tests that think of the sidebar as "the view"
  get view() { return this.sidebar.view; }
  get ready() { return this.sidebar.ready; }

  // ---- Claude usage and backend
  onMeter(state, why, codex) {
    this.raw({ type: 'meter', meter: state, codex });
    this.syncClaudeConnected();   // a login landed, or the backend moved: whether Claude can run may have changed
    if (why === 'codexBackend') {
      // Codex takes its key and its --config overrides per process, so every tab moves on its next turn; nothing is restarted
      const backend = this.meter.codexBackend(), key = backend === 'api' ? this.meter.codexApiKey() : null, bedrock = backend === 'bedrock' ? this.codexBedrock() : undefined;
      for (const s of this.sessions) if (s.kind === 'codex' && s.agent && s.backend !== backend) {
        s.agent.setBackend({ apiKey: key, bedrock }); s.backend = backend;
        s.post({ kind: 'note', text: backend === 'api' ? 'Codex backend is now your OpenAI API key, from the next message; billed per token, no plan limits.'
          : backend === 'bedrock' ? `Codex backend is now Amazon Bedrock (${bedrock.endpoint === 'runtime' ? 'the runtime endpoint' : 'Mantle'}, ${bedrock.region}), from the next message; billed to the AWS account, no plan limits.`
          : 'Codex backend is now your ChatGPT login, from the next message.' });
      }
      this.sendTabs();
      return;
    }
    if (why !== 'backend') return;
    // models differ by backend, and a running process cannot change how it authenticated: so the process ends and the
    // session goes on, resumed by the next message on the new backend, as after a window reload. A tab on the gateway,
    // or on a backend of its own chosen in the footer, is left alone.
    this.loadCatalogs(true);
    let settled = false;
    for (const s of this.sessions) if (s.kind === 'claude' && !s.gateway && !s.own && s.settleBackend()) settled = true;
    if (settled) { this.persist(); this.sendTabs(); }
    for (const s of this.sessions) if (s.kind === 'claude' && !s.gateway && !s.own && s.agent && s.backend && s.backend !== state.backend) {
      if (s.busy) { s.restartWhenIdle = true; s.post({ kind: 'note', text: `Claude backend is now ${state.backendName}. This tab moves to it after the current turn; the conversation continues, the prompt cache starts over.` }); }
      else { s.restart(); s.post({ kind: 'note', text: `Claude backend is now ${state.backendName}. This tab continues on it from the next message; the prompt cache starts over.` }); }
    }
  }
  /**
   * Ask jay (a separate extension) which Jira projects it knows, and tell every page when that changes. Without jay the
   * command is not found, which is no projects: the pages then link nothing.
   */
  refreshTicketProjects() {
    this.refreshConfluenceSite();
    return Promise.resolve().then(() => vscode.commands.executeCommand('jay.projectKeys')).then((v) => v, () => null).then((v) => {
      const next = Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && TICKET_PROJECT.test(k)))].sort() : [];
      if (JSON.stringify(next) === JSON.stringify(this.ticketProjects)) return;
      this.ticketProjects = next;
      this.raw({ type: 'ticketProjects', projects: next });
    });
  }
  /** Ask jay for its Confluence site (null when it is not signed in, or not installed) and tell every page when that changes. */
  refreshConfluenceSite() {
    return Promise.resolve().then(() => vscode.commands.executeCommand('jay.siteUrl')).then((v) => v, () => null).then((v) => {
      const next = siteOrigin(v);
      if (next === this.confluenceSite) return;
      this.confluenceSite = next;
      this.raw({ type: 'confluenceSite', url: next });
    });
  }
  /** A page link the page asks to open: only a https /wiki/ page of jay's site, through jay, and in the browser when jay cannot. */
  openPage(url) {
    const site = this.confluenceSite;
    if (!site || typeof url !== 'string' || !url.startsWith(site + '/wiki/') || siteOrigin(url) !== site) return;
    const browser = () => { vscode.env.openExternal(vscode.Uri.parse(url)); };
    Promise.resolve().then(() => vscode.commands.executeCommand('jay.openPage', url)).then((ok) => { if (ok !== true) browser(); }, browser);
  }
  /** A key the page asks to open: only one of a project jay knows, and only through jay; what jay makes of it is its own. */
  openTicket(key) {
    const m = TICKET_KEY.exec(String(key === undefined || key === null ? '' : key));
    if (!m || !this.ticketProjects.includes(m[1])) return;
    Promise.resolve().then(() => vscode.commands.executeCommand('jay.openTicket', m[0])).catch(() => { /* jay could not, or is gone */ });
  }
  setCommands(kind, list) {
    const next = normalizeCommands(list);
    if (JSON.stringify(next) === JSON.stringify(this.commands[kind])) return;
    this.commands[kind] = next;
    this.raw({ type: 'commands', kind, list: next });
    if (kind === 'claude') this.sendTabs();   // each Claude tab carries the workflow plugin the list offers (note 203)
  }

  // ---- codebase search (codeindex/, src/codeIndex.js, docs/notes/201-codebase-indexing.md)
  /** Whether this machine's Python can run the search server: asked once, and only once search is wanted. */
  probeSearch() {
    if (!this.searchProbed) this.searchProbed = this.codeIndex.probe().then((ok) => { this.searchUsable = ok; return ok; });
    return this.searchProbed;
  }
  /**
   * Every folder of the workspace, in order, each with whether codebase search is on for it: the setting, read per folder
   * (its scope is resource: a folder's own .vscode/settings.json decides for it, else the workspace's, else the user's).
   * Two folders of one name are told apart by their paths, as the server does.
   */
  searchFolders() {
    const out = [];
    for (const f of vscode.workspace.workspaceFolders || []) {
      if (out.some((o) => o.root === f.uri.fsPath)) continue;
      let on;
      try { on = vscode.workspace.getConfiguration('agents', f.uri).get('codebaseIndex.enabled') === true; } catch (_) { on = cfg('codebaseIndex.enabled') === true; }
      out.push({ name: require('path').basename(f.uri.fsPath) || f.uri.fsPath, root: f.uri.fsPath, on });
    }
    for (const o of out) if (out.filter((x) => x.name === o.name).length > 1) o.name = o.root;
    return out;
  }
  /** The workspace's folders codebase search covers: those with the setting on, in order. */
  searchRoots() { return this.searchFolders().filter((f) => f.on).map((f) => f.root); }
  /** Whether codebase search is on for the workspace as a whole: the setting as the window sees it, no folder asked. */
  searchOn() { return cfg('codebaseIndex.enabled') === true; }
  /** The search server for a tab's next process, or null: no folder on (the default), or no Python here that can run it. */
  codeSearch() {
    const roots = this.searchRoots();
    if (!roots.length || !this.searchUsable) return null;
    return this.codeIndex.mcpServer(roots);
  }
  /**
   * The setting, or the workspace's folders, changed. A tab takes it from its process's next start: a Claude tab is
   * restarted after its turn, as on a backend switch, since the tool list is part of the cached prompt; a Codex tab's
   * next turn is a new process anyway.
   */
  async searchChanged() {
    const python = cfg('codebaseIndex.python') || undefined;
    if ((python || (process.platform === 'win32' ? 'python' : 'python3')) !== this.codeIndex.python) {
      this.codeIndex = new CodeIndex({ root: this.root, python });
      this.searchUsable = false; this.searchProbed = null;
    }
    if (this.searchRoots().length) await this.probeSearch();
    const search = this.codeSearch(), want = search ? JSON.stringify(search.args) : '';
    const names = search ? search.args.slice(1).map((p) => require('path').basename(p)) : [];
    const what = !search ? 'Codebase search is off' : names.length > 1 ? 'Codebase search covers ' + names.join(', ') : 'Codebase search is on';
    for (const s of this.sessions) {
      if (!s.agent || s.search === want) continue;
      if (s.kind === 'codex') { s.agent.setSearch(search); s.search = want; s.post({ kind: 'note', text: `${what} for this tab from its next turn.` }); }
      else if (s.busy) { s.restartWhenIdle = `${what} for this tab; the conversation continues, the prompt cache starts over.`; s.post({ kind: 'note', text: `${what}. This tab takes it up after the current turn.` }); }
      else { s.restart(); s.post({ kind: 'note', text: `${what} for this tab from the next message; the conversation continues, the prompt cache starts over.` }); }
    }
    if (search) this.offerSearch();
    this.sendTabs();                                 // the footer's "index" shows while a folder has search on
  }
  /**
   * Turn codebase search on or off where it is set: in the workspace's settings if they have it, else the user's. A
   * folder with a setting of its own keeps it. Quiet from the footer's panel, which shows the new state itself.
   */
  async toggleSearch(quiet) {
    const c = vscode.workspace.getConfiguration('agents'), i = (c.inspect && c.inspect('codebaseIndex.enabled')) || {};
    const was = c.get('codebaseIndex.enabled') === true;
    const target = i.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
    await c.update('codebaseIndex.enabled', !was, target);
    const usable = was || await this.probeSearch();   // turned on: the Python check runs now, and the word waits for it
    if (!quiet) vscode.window.showInformationMessage(`Perch: codebase search is ${was ? 'off' : 'on'}${!was && !usable ? ', but no Python here can run it (3.8 or newer, with SQLite FTS5): set agents.codebaseIndex.python' : ''}. Each tab takes it up from its next message.`);
    return !was;
  }
  /**
   * Turn codebase search on or off for one folder of the workspace, in that folder's own settings (.vscode/settings.json,
   * the WorkspaceFolder target), from the footer's panel, which is then answered with the new state.
   */
  async searchFolder(s, root, on) {
    const f = (vscode.workspace.workspaceFolders || []).find((w) => w.uri.fsPath === root);
    if (f) {
      try { await vscode.workspace.getConfiguration('agents', f.uri).update('codebaseIndex.enabled', !!on, vscode.ConfigurationTarget.WorkspaceFolder); }
      catch (err) { vscode.window.showErrorMessage(`Perch: the setting for ${require('path').basename(root)} could not be written: ${String((err && err.message) || err)}`); }
    }
    this.indexStatus(s);
  }
  /** Once a machine, as a tab starts with codebase search: keywords need nothing; meaning is an install. */
  async offerSearch() {
    if (this.searchOffered || this.codeIndex.isInstalled() || this.context.globalState.get('perch.codebaseIndex.offered')) return;
    this.searchOffered = true;
    const pick = await vscode.window.showInformationMessage('Perch: Claude and Codex tabs can search this workspace by keywords (codebase search). Install search by meaning as well? About 300 MB, once, in ~/.local/share/perch/codeindex; the code never leaves this machine.', 'Install', 'Not Now', 'Turn Off');
    if (pick) await this.context.globalState.update('perch.codebaseIndex.offered', true);
    if (pick === 'Install') await this.installSearch();
    else if (pick === 'Turn Off') await vscode.workspace.getConfiguration('agents').update('codebaseIndex.enabled', false, vscode.ConfigurationTarget.Global);
  }
  /** Install search by meaning, its progress in a notification. Running search servers move onto it by themselves. */
  async installSearch() {
    if (this.codeIndex.isInstalled()) { vscode.window.showInformationMessage('Perch: search by meaning is already installed here.'); return true; }
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Perch: installing search by meaning' }, (progress) => {
        let last = 0;
        return this.codeIndex.install((message, pct) => { progress.report({ message, increment: Math.max(0, pct - last) }); last = pct; });
      });
      vscode.window.showInformationMessage('Perch: search by meaning is installed. Codebase search moves to it by itself; until a workspace\'s index has its vectors, a few minutes the first time, it searches by keywords.');
      return true;
    } catch (e) {
      vscode.window.showErrorMessage('Perch: search by meaning could not be installed: ' + String((e && e.message) || e) + ' Search by keywords goes on.');
      return false;
    }
  }

  /** Put text into a session's message box, at the cursor. If its page is not there to take it, it waits. */
  /** Machines where Codex must run without a sandbox, by hostname; remembered across windows and reloads. */
  unsandboxedHosts() { const v = this.context.globalState.get(UNSANDBOXED_KEY); return v && typeof v === 'object' ? v : {}; }
  codexUnsandboxedHere() { return !!this.unsandboxedHosts()[require('os').hostname()]; }

  /**
   * Codex's sandbox could not start here: bubblewrap needs unprivileged user namespaces, which a container often
   * forbids, and Codex has no other sandbox on Linux (its legacy Landlock path is deprecated and, tried, fails too). The
   * way on is to run without one, which the user decides: for this tab, or for every tab on this machine from now on.
   */
  async codexNoSandbox(s) {
    if (this.sandboxOpen) return;
    this.sandboxOpen = true;
    try {
      const host = require('os').hostname();
      const pick = await vscode.window.showWarningMessage(`Codex's sandbox cannot start on ${host}: the kernel forbids the user namespaces it needs, and Codex has no other sandbox on Linux. Codex can run here without one, as you, with approvals as agents.codex.approvalPolicy says.`, 'Full Access, This Tab', `Full Access on ${host}`);
      if (!pick) return;
      if (pick !== 'Full Access, This Tab') { const hosts = this.unsandboxedHosts(); hosts[host] = true; await this.context.globalState.update(UNSANDBOXED_KEY, hosts); }
      if (s.disposed) return;
      s.setMode('danger-full-access'); this.sendTabs();
      s.post({ kind: 'note', text: `Codex runs without a sandbox in this tab${pick !== 'Full Access, This Tab' ? `, and in new tabs on ${host}` : ''}. Send the message again.` });
    } finally { this.sandboxOpen = false; }
  }

  /**
   * Offer the way into Claude, for a machine with nothing to authenticate with. On a subscription: Claude Code's own
   * sign-in (the meter's login), watched until it lands; or the switch to API / Bedrock. On API / Bedrock: the settings
   * file, where the credentials and region go; or the switch to the subscription, which offers its login. One at a time.
   */
  async claudeLogin(choice, s) {
    if (choice) {                    // from a note's button (the notification may be gone, or still waiting unseen): log in, if that is still what is missing
      if (choice !== 'Log In' || this.meter.backend() === 'api') return;
      if (this.meter.canRun()) { vscode.window.showInformationMessage('Perch: Claude is logged in. Send your message again.'); return; }
      await this.claudeSignIn();
      return;
    }
    if (this.claudeLoginOpen) return;
    this.claudeLoginOpen = true;
    try {
      const host = require('os').hostname();
      const own = s && s.kind === 'claude' ? s.own : '';   // a tab with a backend of its own: the way out is that tab's, not the window's
      if ((own || this.meter.backend()) === 'api') {
        const pick = await vscode.window.showWarningMessage(`Claude is set to API / Bedrock on ${host}, but nothing to authenticate with was found there: no ~/.aws credentials or profile, no AWS_* variables, no ANTHROPIC_API_KEY. Put AWS credentials on ${host}, and the region and model in the env block of ${this.meter.meter.settingsPath} (AWS_REGION, ANTHROPIC_MODEL), or use your subscription.`, 'Open settings.json', 'Use Subscription');
        if (pick === 'Use Subscription') { if (own) s.setBackendChoice('subscription'); else await this.meter.toggleBackend(); }   // with no login, the switch offers it
        else if (pick === 'Open settings.json') await this.openSettingsFile();
        return;
      }
      const pick = await vscode.window.showWarningMessage(`Claude is not logged in on ${host}. Perch runs Claude Code with its login, kept in ${this.meter.meter.claudeDir}. Log In opens Claude Code's sign-in; or use API / Bedrock credentials instead.`, 'Log In', 'Use API / Bedrock');
      if (pick === 'Use API / Bedrock') { if (own) s.setBackendChoice('api'); else await this.meter.toggleBackend(); return; }
      if (pick !== 'Log In') return;
      await this.claudeSignIn();
    } finally { this.claudeLoginOpen = false; }
  }

  /**
   * Log In, for a message held back: Claude Code's sign-in, or the one waiting already (opened by the backend switch, say,
   * which brings it back), and said once when the login lands, however often Log In is pressed meanwhile.
   */
  async claudeSignIn() {
    const opened = await this.meter.login();
    if (!opened && !this.meter.signIn) return;        // no way in was found, and the user has been told
    if (this.claudeSignInWatched) return;             // a press before this one waits for it already, and will say
    this.claudeSignInWatched = true;
    try { if (await this.meter.waitForLogin()) vscode.window.showInformationMessage('Perch: Claude is logged in. Send your message again.'); }
    finally { this.claudeSignInWatched = false; }
  }

  // ---- the gateway: an Anthropic-compatible endpoint a Claude tab can be put on, described by a file of the user's
  /** How a Codex process is to reach Bedrock: the meter's settings, and the catalog's default model, which Codex's own default (config.toml) does not serve there. */
  codexBedrock() {
    const b = this.meter.codexBedrock();
    const d = this.catalog.codex && this.catalog.codex.defaultModel;
    return Object.assign({}, b, { defaultModel: (d && d.slug) || '' });
  }

  /** The company file (company.json, src/company.js), read on each call: an installer may write it at any time. */
  company() { return readCompany(companyFile()); }
  /** The company file's own marks in place of the vendors' (icons in company.json), or {}. */
  companyIcons() { const c = this.company(); return (c && c.ok && c.company.icons) || {}; }
  /** The company's gateway, or null: no company file, an invalid one, or one that names no gateway. */
  companyGateway() { const c = this.company(); return (c.ok && c.company.gateway) || null; }
  /** What the gateway form is shown: the file as formState has it, and the company's gateway, if any, with the address saved. */
  gatewayFormState(gw) {
    const cg = this.companyGateway();
    const st = Gateway.formState(gw);
    // a key kept from another gateway is not offered to the company's: the page asks for one (the form's save refuses it too)
    if (cg && !this.companyKeyKept(gw, cg)) st.tokenSet = false;
    return Object.assign(st, { preset: cg ? { name: cg.name, keyPage: cg.keyPage, baseUrl: (gw && gw.vars.ANTHROPIC_BASE_URL) || '', keyCommand: !!cg.keyCommand } : null });
  }
  /** The company's key page, in the browser. */
  openKeyPage(cg, where) {
    return Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(cg.keyPage))).catch((e) => this.trace(`${where}: ${(e && e.message) || e}`));
  }
  /**
   * Get a key: with the company's keyCommand, the key helper is run here (KeyCommand.runKeyCommand) and the key it
   * prints goes straight to saveGatewayForm, as a pasted one would; it is never posted, logged or put on a command
   * line. A helper that can't is answered keyFailed {text}, its reason made safe for the page. Without a keyCommand,
   * the key page opens. One helper at a time: a second Get a key while one runs is answered keyFailed, so the page that
   * asked doesn't wait on a run that isn't its own. With the company file's email section, the address Agentic Works' Get
   * started page saved (globalState EMAIL_KEY, shared with Agentic Works) goes to the helper in the environment variable
   * email.env, never on its command line; it is never logged. While it runs, this.keyRun holds its last progress line
   * (keyStatus) and the means to cancel it (cancelKey). Meanwhile the gateway budget's reader (note 204) starts nothing
   * and stops a reading going; a reading follows a key got, or a reading stopped. While a sign-in from a gateway tab's
   * footer is open, Get a key is refused.
   */
  async getCompanyKey(cg, post, { from = 'panel', where = 'gateway form' } = {}) {
    if (!cg.keyCommand) { await this.openKeyPage(cg, where); return null; }
    if (this.keyCommandRunning) { post({ type: 'keyFailed', text: KEY_ALREADY_RUNNING }); return null; }
    if (this.budget.signingIn) { post({ type: 'keyFailed', text: BUDGET_SIGN_IN_OPEN }); return null; }
    this.keyCommandRunning = true;
    this.budget.keyRunStarted();
    const run = this.keyRun = { abort: new AbortController(), progress: '' };
    let got;
    try {
      const c = this.company();
      const email = c.ok ? companyEmailEnv(c.company, this.context.globalState.get(EMAIL_KEY)) : {};
      got = await KeyCommand.runKeyCommand(cg.keyCommand, { timeoutMs: this.keyCommandTimeoutMs, env: { ...process.env, ...email },
        signal: run.abort.signal, onProgress: (line) => { run.progress = line; } });
    } finally { this.keyCommandRunning = false; this.keyRun = null; this.budget.keyRunEnded(!!(got && got.ok)); }
    if (!got.ok) {
      if (!got.cancelled) this.trace(`${where}: the key helper: ${got.text}`);   // the reason only, masked as the page has it
      post({ type: 'keyFailed', text: got.text });
      return null;
    }
    return this.saveGatewayForm({ token: got.key }, post, { from });
  }
  /** Whether the gateway file's key may go to the company's gateway: only when the file is on one of the company's addresses. */
  companyKeyKept(gw, cg) { return !!(gw && gw.vars && Gateway.isOneOf(gw.vars.ANTHROPIC_BASE_URL, cg.baseUrls)); }

  // the gateway budget (note 204): the company's budget command, run for this window's tabs on the company's gateway
  /** Whether it applies: the company's gateway has a budget command, and the gateway file (`gw`, else read now) is on one of its addresses. */
  budgetApplies(gw) {
    const cg = this.companyGateway();
    return !!(cg && cg.budgetCommand && this.companyKeyKept(gw === undefined ? this.gateway() : gw, cg));
  }
  /**
   * The reader follows the window's tabs on the gateway: active while one is open and the budget applies, in view while
   * one of them is shown and the window has the focus. The pages hear at once when the budget stops applying (the company
   * file drops its command, the gateway file moves to another address) or starts to.
   */
  syncBudget(gw) {
    const applies = this.budgetApplies(gw);
    const tabs = applies ? this.sessions.filter((s) => s.kind === 'claude' && s.gateway) : [];
    const focused = vscode.window.state ? !!vscode.window.state.focused : true;
    this.budget.update({ active: tabs.length > 0, inView: tabs.length > 0 && focused && tabs.some((s) => this.isVisible(s)) });
    if (applies === this.budgetShown) return;
    this.budgetShown = applies;
    this.raw({ type: 'budget', budget: applies ? this.budgetView() : null });
  }
  /** The budget as a gateway tab's footer and usage panel draw it (src/budget.js), with the meter's settings; null when it doesn't apply. */
  budgetView() {
    if (!this.budgetApplies()) return null;
    const cg = this.companyGateway();
    return Budget.budgetView(this.budget.state(), { now: this.now(), display: this.meter.cfg('display') || 'remaining',
      warnBelow: this.meter.num('warnBelow', 25), errorBelow: this.meter.num('errorBelow', 10), usagePage: !!(cg && cg.usagePage) });
  }
  /**
   * One run of the budget command, for the reader: 'read' unattended, or 'signIn', which may open a window. The company
   * file is read at each run; without a budget command nothing runs, and the answer, 'cancelled', changes nothing. The
   * helper's environment is the key helper's (getCompanyKey). A failed run is logged by its mode, kind and reason only:
   * the helper's output and the figures never are.
   */
  async runBudget(mode, { signal, onProgress } = {}) {
    const c = this.company(), cg = (c.ok && c.company.gateway) || null;
    if (!cg || !cg.budgetCommand) return { ok: false, kind: 'cancelled', reason: '' };
    const r = await runBudgetCommand(cg.budgetCommand, { signIn: mode === 'signIn', signal, onProgress,
      env: { ...process.env, ...companyEmailEnv(c.company, this.context.globalState.get(EMAIL_KEY)) } });
    if (!r.ok && r.kind !== 'cancelled') this.trace(`gateway budget: ${mode} ${r.kind}${r.reason ? `: ${r.reason}` : ''}`);
    return r;
  }

  /** Where the gateway's file is, by the setting or the default. */
  gatewayPath() { return Gateway.gatewayFile(cfg('claude.gatewayEnv')); }
  /** The gateway as its file describes it now. Read each time: the file is small, and the user may be editing it. */
  gateway() { return Gateway.readGateway(this.gatewayPath()); }
  /**
   * The models a gateway tab may choose: the gateway's own list (GET /v1/models) once it has answered, else the file's
   * names. Asking is started here and answered later; the tabs are redrawn when the list arrives or changes.
   */
  gatewayCatalog() {
    const gw = this.gateway();
    this.refreshGatewayModels(gw);
    const url = gw.vars.ANTHROPIC_BASE_URL;
    const cg = this.companyGateway();   // its routerPrefixes group the gateway's routers
    return this.gatewayIds && this.gatewayIdsFor === url ? Gateway.gatewayCatalog(this.gatewayIds, gw.vars, { routerPrefixes: (cg && cg.routerPrefixes) || [] }) : Gateway.gatewayModels(gw.vars);
  }
  /** Ask the gateway for its models: again after ten minutes, and after a minute when it did not answer. */
  refreshGatewayModels(gw) {
    if (!gw.ok || this.gatewayFetching) return;
    const url = gw.vars.ANTHROPIC_BASE_URL, now = Date.now();
    const fresh = this.gatewayIds && this.gatewayIdsFor === url && now - (this.gatewayFetchedAt || 0) < 10 * 60e3;
    if (fresh || now - (this.gatewayTriedAt || 0) < 60e3) return;
    this.gatewayFetching = true; this.gatewayTriedAt = now;
    Gateway.fetchGatewayModels(gw.vars).then((ids) => {
      this.gatewayFetching = false;
      if (!ids) return;
      const changed = this.gatewayIdsFor !== url || JSON.stringify(ids) !== JSON.stringify(this.gatewayIds);
      Object.assign(this, { gatewayIds: ids, gatewayIdsFor: url, gatewayFetchedAt: Date.now() });
      if (changed) this.sendTabs();
    }, () => { this.gatewayFetching = false; });
  }
  /** perch.sessionOpen: whether any Perch tab is open, in an editor or the sidebar (Agentic Works' Get started offers one when none is). */
  syncSessionContext() {
    const open = this.sessions.length > 0;
    if (open === this.sessionOpenShown) return;
    this.sessionOpenShown = open;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.sessionOpen', open)).catch(() => { /* an older VS Code */ });
  }

  /** perch.sessionCount: how many Perch tabs are open, once the wait for restored tabs (and firstStart) is over. */
  async sessionCount() {
    await this.settled;
    return this.sessions.length;
  }

  /**
   * perch.openGatewayTab (Agentic Works' Get started, with the company file's gateway.openTabOnTalk): once the wait for restored
   * tabs is over, 'notReady' while the gateway file isn't usable; else an open Claude tab on the gateway is shown
   * ('revealed'), wherever it is; else a new one opens in an editor ('opened'), whatever the default for new tabs and
   * the saved backend, which may lag a gateway just saved. 'failed' when none could be opened.
   */
  async openGatewayTab(spec) {
    await this.settled;
    if (this.closing) return 'failed';
    if (!this.gateway().ok) return 'notReady';
    const open = this.sessions.find((s) => s.kind === 'claude' && s.gateway);
    if (open) { this.focusTab(open); return 'revealed'; }   // shown as it is: nothing typed in a tab already there
    const s = this.addSession('claude', { gateway: true, location: 'editor', ...tabFill(spec) });
    return s ? 'opened' : 'failed';
  }

  /** What a page needs to know of the gateway, with the tabs: whether to offer it, and whether it is in order. */
  gatewayInfo(gw = this.gateway()) { return { file: gw.file, exists: gw.exists, ok: gw.ok }; }
  /**
   * Tells VS Code whether there is a gateway file, so the menus offer a tab on it only then (perch.gateway), and whether
   * it is usable, with a base URL and a token (perch.gatewayReady: Agentic Works' walkthrough ticks its gateway step on it).
   */
  syncGatewayContext() {
    const gw = this.gateway();
    if (gw.exists !== this.gatewayShown) {
      this.gatewayShown = gw.exists;
      Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.gateway', gw.exists)).catch(() => { /* an older VS Code */ });
    }
    this.checkGatewayKey(gw);
    const ready = this.gatewayUsable(gw);
    if (ready !== this.gatewayReadyShown) {
      this.gatewayReadyShown = ready;
      Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.gatewayReady', ready)).catch(() => { /* an older VS Code */ });
    }
    // perch.gatewayRefused: the gateway's reason (true when it gave none) while it refuses the file's key, else false
    const refused = this.gatewayRefusal(gw);
    const said = refused ? refused.message || true : false;
    if (said !== (this.gatewayRefusedShown || false)) {
      this.gatewayRefusedShown = said;
      Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.gatewayRefused', said)).catch(() => { /* an older VS Code */ });
    }
    this.syncClaudeConnected(gw);
  }

  /**
   * The file's key, checked with the gateway (Gateway.checkGatewayKey) once per key a window, or again ({ again }: a tab
   * was refused). The contexts follow when the answer comes. While it is asked, and after a refusal, the gateway is not
   * ready; an answer that says nothing about the key (no network, a gateway error) leaves it ready. (Sean, 2026-11-27)
   */
  checkGatewayKey(gw, { again = false, quiet = false } = {}) {
    if (!gw || !gw.ok || this.closing) return Promise.resolve();
    const print = keyPrint(gw.vars);
    if (!again && this.keyCheck && this.keyCheck.print === print) return Promise.resolve();
    const seq = this.keyCheckSeq = (this.keyCheckSeq || 0) + 1;
    // quiet (the Connections page asking again): for a key already answered, the last answer stays until the new one comes
    if (!(quiet && this.keyCheck && this.keyCheck.print === print)) this.keyCheck = { print, result: 'checking', message: '' };
    this.keyAsking = print;   // a check is out for this key
    // resolves once the answer is kept and the contexts follow it (perch.connectionState's fresh ask waits on it); `at` is when it came
    return Gateway.checkGatewayKey(gw.vars).then((r) => {
      if (seq !== this.keyCheckSeq || this.closing) return;
      this.keyAsking = null;
      this.keyCheck = { print, result: r.result, message: r.message, at: this.now() };
      if (typeof r.status === 'number') this.keyCheck.status = r.status;   // an 'unreachable' the gateway answered
      this.syncGatewayContext();
    }, () => { /* checkGatewayKey does not throw */ });
  }
  /** The check of the file's key now, when it is a refusal. */
  gatewayRefusal(gw) { const k = this.keyCheck; return gw && gw.ok && k && k.result === 'refused' && k.print === keyPrint(gw.vars) ? k : null; }
  /** The file is usable and its key is neither refused nor still being asked about. */
  gatewayUsable(gw) { const k = this.keyCheck; return !!(gw && gw.ok && k && k.print === keyPrint(gw.vars) && k.result !== 'refused' && k.result !== 'checking'); }

  /**
   * Agents: Set Up a Gateway…: a form in an editor tab that writes the gateway file (Gateway.saveGateway). The page is
   * shown the file's values but the token, of which only whether there is one; a save answers with the file read back,
   * or what is wrong, shown on the page. One such tab at a time. (Sean, 2026-11-24)
   */
  setUpGateway(column = vscode.ViewColumn.Active) {
    if (this.gatewayPanel) { this.gatewayPanel.reveal(); return this.gatewayPanel; }
    const panel = vscode.window.createWebviewPanel(GATEWAY_PANEL_TYPE, 'Set Up a Gateway', column, { enableScripts: true, localResourceRoots: [] });
    this.gatewayPanel = panel;
    panel.webview.html = getGatewayFormHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource });
    const post = (m) => { Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page is gone */ }); };
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') post({ type: 'state', state: this.gatewayFormState(this.gateway()) });
      else if (msg.type === 'openFile') this.openGatewayFile();
      else if (msg.type === 'newTab') Promise.resolve(vscode.commands.executeCommand('perch.newClaudeGateway')).catch((e) => this.trace(`gateway form: ${(e && e.message) || e}`));
      else if (msg.type === 'getKey') {
        const cg = this.companyGateway();
        if (cg) this.getCompanyKey(cg, post).catch((e) => post({ type: 'keyFailed', text: (e && e.message) || String(e) }));
      } else if (msg.type === 'keyPage') {
        const cg = this.companyGateway();
        if (cg) this.openKeyPage(cg, 'gateway form');
      } else if (msg.type === 'save') this.saveGatewayForm(msg, post).catch((e) => post({ type: 'error', text: (e && e.message) || String(e) }));
    });
    panel.onDidDispose(() => { if (this.gatewayPanel === panel) this.gatewayPanel = null; });
    return panel;
  }

  /**
   * The gateway form's Check and save. The key (the one typed, trimmed, or the one the file has when none is) is checked
   * with the gateway (GET /v1/models) before anything is written. A company's gateway: its addresses, in order, and
   * only a key that works is saved, with the address that answered, the company's env, and the key in each of its
   * keyFiles. Otherwise the typed base URL; on an unexpected answer only, Save anyway (force) saves unchecked.
   * Neither the key nor anything holding it goes to the page or the output channel.
   */
  async saveGatewayForm(msg, post, { from = 'panel' } = {}) {
    const file = this.gatewayPath(), before = this.gateway();
    const typed = String(msg.token || '').trim();
    const cg = this.companyGateway();
    // the saved key is reused only for the gateway it was saved for: a company's gateway gets it only when the file is on one of its addresses
    const keep = !cg || this.companyKeyKept(before, cg);
    const key = typed || (keep && Gateway.TOKEN_VARS.map((k) => before.vars[k]).find(Boolean)) || '';
    let form, check = null;
    if (cg) {
      if (!key) { post({ type: 'error', text: 'A key is needed.' }); return null; }
      check = await checkKey({ baseUrls: cg.baseUrls, key, requiredModel: cg.requiredModel, name: cg.name, style: 'gateway' });
      if (check.verdict !== 'works') { post({ type: 'verdict', text: check.text, canForce: false }); return null; }
      form = { baseUrl: check.baseUrl, token: typed, env: cg.env };
    } else {
      const models = {};
      for (const k of Gateway.MODEL_VARS) if (msg.models && typeof msg.models[k] === 'string') models[k] = msg.models[k];
      form = { baseUrl: String(msg.baseUrl || '').trim(), token: typed, models };
      const wrong = Gateway.checkForm({ baseUrl: form.baseUrl, token: typed, keepToken: !!key });
      if (wrong) { post({ type: 'error', text: wrong }); return null; }
      if (!msg.force) {
        check = await checkKey({ baseUrls: [form.baseUrl], key, style: 'gateway' });
        if (check.verdict !== 'works') { post({ type: 'verdict', text: check.text, canForce: check.verdict === 'unexpected' }); return null; }
      }
    }
    let gw;
    try {
      gw = Gateway.saveGateway(file, form);
      if (cg) Gateway.saveKeyFiles(cg.keyFiles, key);
    } catch (e) { post({ type: 'error', text: (e && e.message) || String(e) }); return null; }
    if (check && check.verdict === 'works' && gw.ok) this.keyCheck = { print: keyPrint(gw.vars), result: 'ok', message: '', at: this.now() };   // just checked: not asked again
    this.syncGatewayContext();
    this.sendTabs();   // the tabs' footers and menus learn of the gateway now
    post(Object.assign({ type: 'saved', state: this.gatewayFormState(gw) }, check ? { answeredAt: check.baseUrl } : {}));
    for (const f of this.onGatewaySaved) { try { f(gw, { from }); } catch (e) { this.trace(`gateway saved: ${(e && e.message) || e}`); } }
    return gw;
  }

  /** The gateway's file, made from the template when there is none, so there is something to fill in. Owner-readable only. */
  async openGatewayFile() {
    const p = this.gatewayPath();
    try { require('fs').accessSync(p); } catch (_) { try { Gateway.createTemplate(p); } catch (e) { vscode.window.showErrorMessage('Perch: could not create ' + p + '. ' + e.message); return; } }
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(p)));
  }

  /**
   * A tab on the gateway cannot reach it: the file is missing or incomplete, or Claude is on API / Bedrock, which Claude Code's
   * settings apply over a process's environment. Offer the way on: the file, the subscription, or this tab off the gateway.
   */
  async gatewayHelp(s, gw) {
    if (this.gatewayOpen) return;
    this.gatewayOpen = true;
    try {
      const off = 'Leave the Gateway';
      const pick = await vscode.window.showWarningMessage(`This tab is on the LLM gateway, but ${Gateway.describe(gw)} Perch gives a tab on the gateway the variables in that file (export KEY=VALUE lines, as a shell reads them): ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY, and any model names. Nothing is written to Claude Code's settings.`, 'Open the File', off);
      if (pick === off) { if (!s.disposed) s.setGateway(false); }
      else if (pick === 'Open the File') await this.openGatewayFile();
    } finally { this.gatewayOpen = false; }
  }

  /**
   * The backend of one Claude tab, from the footer's menu: each choice is the tab's own. The gateway as before; subscription
   * and API / Bedrock go to the tab's next process as settings of its own, so the window's switch (Agents: Toggle Claude
   * Backend, which writes ~/.claude/settings.json for tabs that have not chosen, and for claude in a terminal) is not
   * touched and other tabs are not moved.
   */
  setBackend(s, value) {
    if (!s || s.kind !== 'claude') return;
    if (value !== 'gateway' && value !== 'subscription' && value !== 'api') return;
    // the gateway sticks: the next new Claude tab starts where this one was put
    this.context.globalState.update(GATEWAY_DEFAULT_KEY, value === 'gateway');
    // and Connect Claude's choice: the gateway picked is recorded as it (the user's later choice wins); another way lets the
    // record go, but not a company gateway's, the company's only way in: then the pick is this tab's alone, and new tabs
    // and the Connections page stay on the gateway (Sean, 2026-12-01: a tab's subscription pick had left the company
    // gateway's row saying "Claude isn't connected yet" while every tab still ran on the gateway)
    const recorded = this.context.globalState.get(Connections.CONNECTION_KEY);
    if (value === 'gateway') {
      if (recorded !== 'gateway') { this.context.globalState.update(Connections.CONNECTION_KEY, 'gateway'); this.syncClaudeConnected(); }
    } else if (recorded !== undefined && !(recorded === 'gateway' && this.companyGateway())) {
      this.context.globalState.update(Connections.CONNECTION_KEY, undefined); this.syncClaudeConnected();
    }
    s.setBackendChoice(value);
  }

  /** Claude Code's settings file, made with an empty env block when there is none, so there is something to fill in. */
  async openSettingsFile() {
    const fs = require('fs'), path = require('path');
    const p = this.meter.meter.settingsPath;
    try { fs.accessSync(p); } catch (_) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '{\n  "env": {\n  }\n}\n'); } catch (e) { vscode.window.showErrorMessage('Perch: could not create ' + p + '. ' + e.message); return; } }
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(p)));
  }

  /**
   * Offer the Codex login. "Log In" runs the browser sign-in here (`codex login`, which listens on a local port for the
   * browser's return) and opens its page on the user's machine; when remote, VS Code forwards the port, so the return
   * reaches this machine. That works for any user with a browser. "Device Code" is the terminal way, a link and a code,
   * for a ChatGPT account that allows it. One offer at a time.
   */
  /** Whether Codex on this machine is on a login Codex has refused: the one recorded is still the one auth.json holds. A new
   * login, or a refresh by another Codex here, rewrites the file and ends it. Kept across window reloads. */
  codexLoginRefused() {
    const was = this.context.globalState.get(REFUSED_LOGIN_KEY);
    if (!was) return false;
    if (codexAuth.authStamp() === was) return true;
    this.context.globalState.update(REFUSED_LOGIN_KEY, undefined);
    return false;
  }
  /** Codex has refused the login auth.json holds now. */
  codexRefused() { const st = codexAuth.authStamp(); if (st) this.context.globalState.update(REFUSED_LOGIN_KEY, st); this.signalConnection(); }

  async codexLogin(why) {
    if (this.codexLoginOpen) return;
    this.codexLoginOpen = true;
    try {
      const lead = why || `Codex is not logged in on ${require('os').hostname()}.`;
      const pick = await vscode.window.showWarningMessage(`${lead} Perch runs it with your ChatGPT login, kept in ${codexAuth.codexHome()}. Log In opens ChatGPT's sign-in page in your browser. Device Code prints a link and a one-time code in a terminal instead, which ChatGPT must allow first (Settings, Security and login, App security).`, 'Log In', 'Device Code');
      if (!pick) return;
      await this.codexLoginRun(pick);
    } finally { this.codexLoginOpen = false; }
  }

  /** What a note's Log In and Device Code buttons do, and perch.codexLogin (Agentic Works' Connections page): with a login in
   * order, say so in the notes; else run the login, which is not waited for. */
  codexSignIn(opts, said = 'Perch: Codex is logged in.') {
    if (codexAuth.loggedIn() && !this.codexLoginRefused()) { this.codexLoginDone(); vscode.window.showInformationMessage(said); return; }
    this.codexLoginRun(opts && opts.device === true ? 'Device Code' : 'Log In').catch((e) => this.trace(`codex login: ${(e && e.message) || e}`));
  }

  /** Run the Codex login the user chose ("Log In" or "Device Code"), from the notification or from a note's button. One at
   * a time: the browser sign-in listens on a fixed port. */
  async codexLoginRun(pick) {
    // one at a time, since the browser sign-in listens on a fixed port: pressed again while one waits (from a note, the
    // notification, another tab), the waiting one is brought back, its sign-in page or its terminal, and said so
    if (this.codexLoginRunning) {
      if (this.codexLoginUrl) { vscode.env.openExternal(vscode.Uri.parse(this.codexLoginUrl)); vscode.window.showInformationMessage('Perch: a Codex login is already waiting for you: its sign-in page is open again in your browser.'); }
      else if (this.codexLoginTerminal) { this.codexLoginTerminal.show(); vscode.window.showInformationMessage('Perch: a Codex login is already waiting for you, in the Codex login terminal.'); }
      return;
    }
    this.codexLoginRunning = true;
    let closed = null;               // the Device Code terminal's closing: the sign-in in it is over then, logged in or not
    try {
      const prog = program('codex');
      if (prog.from === 'none') { vscode.window.showErrorMessage('Perch: ' + MISSING.codex); return; }
      // the program itself: the SDK's own when it runs its own (resolveProgram leaves that path to the SDK), since a login is
      // run here, and `codex` alone names nothing unless one is on PATH
      const exe = prog.path || (prog.from === 'sdk' ? sdkCodex() : '') || 'codex';
      const since = codexAuth.authStamp();   // the login there now, if any, refused or not: only a new one ends the wait
      let child = null;
      if (pick === 'Device Code') {
        // the device-code sign-in prints a link and a one-time code; ChatGPT must allow it (a setting, off by default)
        const run = terminalRun(exe, ['login', '--device-auth']);
        const term = vscode.window.createTerminal(Object.assign({ name: 'Codex login' }, run.options));
        term.show();
        if (run.text) term.sendText(run.text);
        this.codexLoginTerminal = term;
        closed = whenClosed(term);
      } else {
        let started;
        try { started = await codexAuth.startLogin(exe); } catch (e) { vscode.window.showErrorMessage('Perch: the Codex login could not start. ' + e.message); return; }
        child = started.child;
        // the browser returns to localhost on the user's machine; when remote, VS Code carries that port here
        try { await vscode.env.asExternalUri(vscode.Uri.parse(`http://localhost:${codexAuth.CALLBACK_PORT}`)); } catch (_) { /* no forwarding: the browser may still reach it directly */ }
        this.codexLoginUrl = started.url;
        await vscode.env.openExternal(vscode.Uri.parse(started.url));
      }
      const ok = await codexAuth.waitForLogin(closed ? { since, until: closed } : { since });
      if (child) { try { child.kill(); } catch (_) { /* ended on its own */ } }
      if (ok) { this.context.globalState.update(REFUSED_LOGIN_KEY, undefined); this.codexLoginDone(); }
      if (ok) vscode.window.showInformationMessage('Perch: Codex is logged in. Send your message again.');
      else vscode.window.showWarningMessage('Perch: the Codex login did not complete.');
    } finally { if (closed) closed.dispose(); this.codexLoginRunning = false; this.codexLoginUrl = null; this.codexLoginTerminal = null; }
  }

  /** Codex is logged in: every login note, in every Codex tab, says so in place of its buttons, and so in what is replayed. */
  codexLoginDone() {
    this.signalConnection();
    const at = new Date(), hhmm = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
    const text = `Logged in on ${require('os').hostname()} at ${hhmm}: send the message again.`;
    for (const s of this.sessions) {
      if (s.kind !== 'codex') continue;
      let had = false;
      for (const h of s.history) if (h.kind === 'note' && h.nid === 'codexLogin' && h.actions) { delete h.actions; h.done = text; had = true; }
      if (had) this.sendEvent(s.id, { kind: 'noteDone', nid: 'codexLogin', text });
    }
  }

  /** Puts text in a tab's box: 'insert' at the caret (dictation), or 'append' at the end, replacing nothing (another extension's prompt). */
  deliver(sid, text, kind = 'insert') {
    const s = this.get(sid); if (!s || !text) return;
    const f = this.surface(s);
    if (f && f.ready) this.sendEvent(sid, { kind, text }); else s.prefill = (s.prefill ? s.prefill.replace(/\s*$/, ' ') : '') + text;
  }

  /** For other extensions (perch.insertText): put a prompt at the end of the active tab's box and show that tab, without sending it. The page spaces it after a live draft and replaces nothing typed; a missing page gets it as prefill. */
  insertText(text) {
    const s = this.active(); if (!s || typeof text !== 'string' || !text) return false;
    this.deliver(s.id, text, 'append');
    this.activate(s.id);
    if (s.location === 'sidebar' && this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true);
    return true;
  }

  /**
   * For kestrel (perch.notePrMerged): a PR was merged; the Claude Code session that made it is told, and asked for nothing.
   * Open in a tab: a note there, and a sentence that goes with the next message, the tab left as it is. Not open: Claude
   * Code is run once, headless, on that session, with no tools and no MCP servers, to take the sentence in.
   * @returns {Promise<{ result: 'tab'|'background'|'none'|'failed', sessionId?: string }>}
   */
  async notePrMerged(url) {
    const pr = PrSessions.parsePrUrl(url); if (!pr) return { result: 'none' };
    const at = new Date(), hhmm = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
    let hit = null;
    try { hit = await this.searchPr(url); } catch (e) { this.trace(`notePrMerged ${pr.ref}: the search failed: ${e.message}`); }
    if (!hit) return { result: 'none' };
    // one run at a time; the same URL asked again while it waits or runs is that run, not another
    this.noting = this.noting || new Map();
    if (this.noting.has(url)) return this.noting.get(url);
    // every window on this machine may be told of the same merge (kestrel sees a PR merged on GitHub leave each
    // window's list): the first to claim it notes it, the rest stand aside
    const claim = this.claimMerge(url);
    if (claim === null) { this.trace(`notePrMerged ${pr.ref}: already noted from another window`); return { result: 'duplicate', sessionId: hit.id }; }
    const s = this.owner('claude', hit.id);
    if (s) { s.noteMerged(pr, hhmm); this.trace(`notePrMerged ${pr.ref}: noted in tab ${s.id.slice(0, 8)} "${s.title}" for session ${hit.id.slice(0, 8)}`); return { result: 'tab', sessionId: hit.id }; }
    const run = (this.noteChain || Promise.resolve()).then(() => this.noteInBackground(pr, hit, hhmm))
      .then((r) => { if (r && r.result === 'failed' && claim) { try { require('fs').unlinkSync(claim); } catch (_) { /* gone already */ } } return r; })   // a failed run can be tried again
      .finally(() => this.noting.delete(url));
    this.noteChain = run.catch(() => {});
    this.noting.set(url, run);
    return run;
  }

  /** Claude Code's projects folder, where its sessions are recorded. */
  /**
   * This machine's claim on noting a merge: a file per PR next to Claude Code's projects folder, created only if absent.
   * Returns its path, null when another window already claimed it, or '' when claims can't be written (then: no dedupe).
   */
  claimMerge(url) {
    const fs = require('fs'), path = require('path');
    const dir = path.join(path.dirname(this.claudeProjects()), 'perch-noted-merges');
    const file = path.join(dir, require('crypto').createHash('sha256').update(url).digest('hex').slice(0, 24));
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, url + '\n', { flag: 'wx' }); return file; }
    catch (e) { return e && e.code === 'EEXIST' ? null : ''; }
  }

  claudeProjects() {
    const dir = this.meter && this.meter.meter && this.meter.meter.claudeDir;
    return require('path').join(dir || require('path').join(require('os').homedir(), '.claude'), 'projects');
  }

  /**
   * The search for the session that made a PR, over every record of the last 30 days: one at a time, the others queued
   * behind it, whoever asks (notePrMerged, findPrSession). `prSearch` is the search itself; a test puts a fake in its place.
   */
  searchPr(url) {
    const run = (this.prChain || Promise.resolve()).then(() => this.prSearch(url));
    this.prChain = run.catch(() => {});
    return run;
  }
  prSearch(url) { return PrSessions.findPrSession(url, { root: this.claudeProjects() }); }

  /**
   * For kestrel (perch.findPrSession): which Claude Code session on this machine made the PR at `url`. kestrel asks for
   * every PR it lists, in the background, so the answer is kept per URL for the life of the window: a session for good,
   * none for 10 minutes, after which it is looked for again. The same URL asked while it is looked for waits for that.
   * Never throws: a URL that is no PR's, no session, or a failed search is null, the failure written to the output channel.
   * @returns {Promise<{ session: string, cwd: string, transcript: string, host: string, created: boolean } | null>}
   */
  async findPrSession(url) {
    const pr = PrSessions.parsePrUrl(url); if (!pr) return null;
    this.prFound = this.prFound || new Map();   // url -> { run, at, hit }: `hit` undefined while it runs
    const had = this.prFound.get(url), now = this.clock();
    if (!had || (had.hit === null && now - had.at >= PR_NONE_TTL_MS)) {
      const entry = { at: now, hit: undefined };
      entry.run = this.searchPr(url).then(
        (h) => h ? { session: h.id, cwd: h.cwd, transcript: h.file, host: require('os').hostname(), created: !!h.created } : null,
        (e) => { this.trace(`findPrSession ${pr.ref}: the search failed: ${(e && e.message) || e}`); return null; })
        .then((hit) => { entry.hit = hit; entry.at = this.clock(); return hit; });
      this.prFound.set(url, entry);
    }
    const hit = await this.prFound.get(url).run;
    return hit ? Object.assign({}, hit) : null;   // a copy: the caller's to change, not the cache's
  }
  clock() { return Date.now(); }

  /**
   * For kestrel (perch.openPrSession): open the Claude chat that made a PR, when the user clicks its line. The session is
   * `spec.session` (the PR's own pr-origin record) when its record is on this machine, else the one findPrSession finds.
   * Open in a tab, or among a tab's periods: that tab is shown and focused. Otherwise a new Claude tab resumes it, in the
   * session's own folder (Claude Code keeps sessions per project folder), and is focused; nothing is sent. A folder no
   * longer here: the window's, and the tab says so. Nothing on this machine: 'none', and nothing is done (kestrel opens GitHub).
   * @param {{ url: string, session?: string, cwd?: string, transcript?: string }} spec
   * @returns {Promise<'tab'|'resumed'|'none'>}
   */
  async openPrSession(spec) {
    const o = spec && typeof spec === 'object' ? spec : {};
    const label = (PrSessions.parsePrUrl(o.url) || {}).ref || String(o.url);
    try {
      const found = await this.prChat(o);
      if (!found) return 'none';
      const { s, made, gone } = await this.showSession(found.id, found.dir);
      // fill: a prompt for that chat (a reason link in kestrel), at the end of its box, never sent
      const fill = typeof o.fill === 'string' && o.fill ? o.fill : '';
      this.focusTab(s);
      if (fill) this.deliver(s.id, fill, 'append');
      if (!made) { this.trace(`openPrSession ${label}: shown tab ${s.id.slice(0, 8)} "${s.title}" for session ${found.id.slice(0, 8)}`); return 'tab'; }
      this.trace(`openPrSession ${label}: resumed session ${found.id.slice(0, 8)} in a new tab, in ${s.workdir()}${gone ? ` (${found.dir} is gone)` : ''}`);
      return 'resumed';
    } catch (e) { this.trace(`openPrSession ${label}: failed: ${(e && e.message) || e}`); return 'none'; }
  }

  /**
   * The Claude session on this machine that made a PR, and the folder it ran in ('' when not known): `o.session` (the
   * PR's own pr-origin record) when its record is here, else the one findPrSession finds. Null when there is none.
   * @param {{ url: string, session?: string, cwd?: string, transcript?: string }} o
   */
  async prChat(o) {
    const file = PrSessions.sessionFile(o.session, { root: this.claudeProjects(), given: o.transcript });
    if (file) return { id: o.session, dir: typeof o.cwd === 'string' && o.cwd ? o.cwd : await PrSessions.recordedCwd(file) };
    const hit = await this.findPrSession(o.url);
    // kept from an earlier search: its record may have gone since
    if (!hit || !require('fs').existsSync(hit.transcript)) return null;
    return { id: hit.session, dir: hit.cwd || (hit.session === o.session && typeof o.cwd === 'string' ? o.cwd : '') };
  }

  /**
   * A Claude session's tab: the open one, else a new tab resuming it in `dir`, its own folder (Claude Code keeps sessions
   * per project folder). A folder no longer here: the window's, and the tab says so. Not focused, nothing sent.
   * @returns {Promise<{ s: Session, made: boolean, gone: boolean }>}
   */
  async showSession(id, dir) {
    const here = cwd();
    const gone = !!dir && !(() => { try { return require('fs').statSync(dir).isDirectory(); } catch (_) { return false; } })();
    let title = '';
    if (!this.owner('claude', id)) { try { const t = await titleOf('claude', id, { dir: gone || !dir ? here : dir }); title = (t && t.title) || ''; } catch (_) { /* untitled: its id */ } }
    // asked again after every wait: a tab may have opened on it meanwhile (a second click), and two must not write one record
    const open = this.owner('claude', id);
    if (open) return { s: open, made: false, gone: false };
    const s = this.addSession('claude', { resume: id, title, dir: !gone && dir && dir !== here ? dir : undefined, note: gone ? `this chat ran in ${dir}, which isn't on this machine now` : undefined });
    return { s, made: true, gone };
  }

  /**
   * For the other parts' Open chat (perch.openItemChat, note 111): the one Claude chat for an item (a ticket, a PR, a Teams
   * chat), shown and sent `prompt`. The chat is the item's record's session while its transcript is here (or its tab is
   * open); else, for a PR, the session that made it, which is recorded; else a new chat, in `dir` (the window's folder
   * when not given), named `name`, recorded when its first turn gives it a session id. A chat open in another window of
   * this machine is only named; one mid-turn is shown, not sent; one being made, here or elsewhere, is not made twice.
   * Never throws: bad input or a failure is 'none', the failure written to the output channel.
   * @param {{ key: string, name: string, tooltip?: string, prompt: string, dir?: string, pr?: { url: string, session?: string, cwd?: string, transcript?: string } }} spec
   * @returns {Promise<{ result: 'opened'|'created'|'busy'|'elsewhere'|'pending'|'none', window?: string }>}
   */
  async openItemChat(spec) {
    const o = spec && typeof spec === 'object' ? spec : {};
    const text = (x) => (typeof x === 'string' && x.trim() ? x : '');
    const key = text(o.key), name = text(o.name), prompt = text(o.prompt), tip = typeof o.tooltip === 'string' ? o.tooltip : '';
    if (!key || !name || !prompt) { this.trace(`openItemChat: nothing opened, the request has no ${!key ? 'key' : !name ? 'name' : 'prompt'}`); return { result: 'none' }; }
    try {
      const recs = ItemChats.records(this.context.globalState);
      let id = null, dir = '';
      const rec = recs.get(key);
      if (rec && typeof rec.session === 'string') {
        const at = await this.sessionWhere(key, rec.session, rec.dir);
        if (at.window) return { result: 'elsewhere', window: at.window };
        if (at.id) ({ id, dir } = at);
        else { this.trace(`openItemChat ${key}: session ${rec.session.slice(0, 8)} is not on this machine now; a new chat is made`); await this.keepRecord(key, () => recs.drop(key)); }
      }
      if (!id && o.pr && typeof o.pr === 'object' && typeof o.pr.url === 'string') {
        const found = await this.prChat(o.pr);
        if (found) { id = found.id; dir = found.dir; await this.keepRecord(key, () => recs.put(key, { session: id, dir, title: name, at: Date.now() })); }
      }
      if (id) return await this.openItemSession({ key, tip, prompt, id, dir, recs });
      return await this.makeItemChat({ key, name, tip, prompt, dir: typeof o.dir === 'string' && o.dir ? o.dir : '', recs });
    } catch (e) { this.trace(`openItemChat ${key}: failed: ${(e && e.message) || e}`); return { result: 'none' }; }
  }

  /**
   * Where an item's session is: { window } when open in another window; { id, dir } when its tab is here or its transcript
   * is (`dir` the recorded one, else the transcript's); {} when neither. Its tab open here or elsewhere counts as much as
   * its transcript: the transcript may not be written yet.
   */
  async sessionWhere(key, session, recDir) {
    const here = this.owner('claude', session);
    const file = here ? '' : PrSessions.sessionFile(session, { root: this.claudeProjects() });
    const window = here || file ? null : ItemChats.openElsewhere(this.openTabsDir(), session, { pid: process.pid });
    if (window) { this.trace(`openItemChat ${key}: session ${session.slice(0, 8)} is open in the ${window} window`); return { window }; }
    if (!file && !here) return {};
    return { id: session, dir: typeof recDir === 'string' && recDir ? recDir : file ? await PrSessions.recordedCwd(file) : '' };
  }

  /** openItemChat's session on record: its tab, or one resuming it, sent the prompt; unless another window has it open. */
  async openItemSession({ key, tip, prompt, id, dir, recs }) {
    let s = this.owner('claude', id);
    if (!s) {
      const window = ItemChats.openElsewhere(this.openTabsDir(), id, { pid: process.pid });
      if (window) { this.trace(`openItemChat ${key}: session ${id.slice(0, 8)} is open in the ${window} window`); return { result: 'elsewhere', window }; }
      const shown = await this.showSession(id, dir);
      s = shown.s;
      // its folder gone or never known: the record takes the one it runs in now, so the note shows once
      if (shown.made && (shown.gone || !dir)) await this.keepRecord(key, () => recs.put(key, Object.assign({}, recs.get(key), { dir: s.workdir() })));
      if (shown.made) this.trace(`openItemChat ${key}: resumed session ${id.slice(0, 8)} in a new tab, in ${s.workdir()}${shown.gone ? ` (${dir} is gone)` : ''}`);
    }
    s.itemKey = key; if (tip) s.tip = tip;
    this.persist(); this.sendTabs();
    this.focusTab(s);
    if (s.busy) return { result: 'busy' };   // a second message would queue behind the running turn, and its answer come late
    // its tab has gone on to Codex since: shown, but the prompt is not for another vendor's agent
    if (s.kind !== 'claude') { this.trace(`openItemChat ${key}: tab "${s.title}" is on ${VENDOR[s.kind]} now; shown, nothing sent`); return { result: 'busy' }; }
    this.secretNote(s); s.send(prompt);
    return { result: 'opened' };
  }

  /** openItemChat's new chat: claimed, so a second click, from any window, shows the one being made instead. */
  async makeItemChat({ key, name, tip, prompt, dir, recs }) {
    const c = ItemChats.claim(this.claimsDir(), key, { pid: process.pid, window: this.windowName() });
    if (c.found) {
      // made a moment ago, here or in another window whose record has not reached this one yet: that chat, not another
      const at = await this.sessionWhere(key, c.found.session, '');
      if (at.window) return { result: 'elsewhere', window: at.window };
      if (!at.id) return { result: 'pending', window: c.found.window };   // its transcript not written yet, nor its tab listed
      if (!recs.get(key)) await this.keepRecord(key, () => recs.put(key, { session: at.id, dir: at.dir, title: name, at: Date.now() }));
      return await this.openItemSession({ key, tip, prompt, id: at.id, dir: at.dir, recs });
    }
    if (c.held) {
      const mine = c.held.pid === process.pid && this.sessions.find((x) => x.itemKey === key && x.claimFile);   // not a tab whose first turn failed
      if (mine) this.focusTab(mine);
      return { result: 'pending', window: c.held.window };
    }
    const s = this.addSession('claude', { dir: dir && dir !== cwd() ? dir : undefined });
    s.itemKey = key; s.tip = tip; s.claimFile = c.file;
    try { await this.setTitle(s, name); }   // written into Claude Code's record when the first turn ends
    catch (e) { ItemChats.release(c.file); s.claimFile = ''; s.itemKey = ''; s.tip = ''; throw e; }   // no chat made for it: a plain tab, and the next click tries again
    this.focusTab(s);
    this.secretNote(s); s.send(prompt);
    this.trace(`openItemChat ${key}: a new chat "${s.title}" in ${s.workdir()}`);
    return { result: 'created' };
  }

  /** The item's record written or dropped; a failed write is traced, not thrown: the chat opens all the same. */
  async keepRecord(key, write) {
    try { await write(); } catch (e) { this.trace(`openItemChat ${key}: the record could not be saved: ${(e && e.message) || e}`); }
  }

  /**
   * A tab made for an item has its session id: the item's record is written, if none is; then its claim names the
   * session for 30 s more, for other windows whose copy of the records has not caught up, and goes.
   */
  async itemSession(s) {
    if (!s.itemKey || s.kind !== 'claude' || !s.agentSessionId) return;
    const key = s.itemKey, session = s.agentSessionId, file = s.claimFile;
    s.claimFile = '';
    const recs = ItemChats.records(this.context.globalState);
    if (!recs.get(key)) await this.keepRecord(key, () => recs.put(key, { session, dir: s.workdir(), title: s.title, at: Date.now() }));
    if (!file) return;
    if (this.closing) { ItemChats.release(file); return; }   // the window went while the record was written
    ItemChats.settleClaim(file, { key, pid: process.pid, window: this.windowName(), session });
    const t = setTimeout(() => { this.settledClaims.delete(file); ItemChats.release(file); }, ItemChats.SETTLED_CLAIM_MS);
    if (t.unref) t.unref();
    this.settledClaims.set(file, t);
  }

  /** Every claim this window holds, given back: its tabs' still being made, and the ones naming a session. */
  releaseClaims() {
    for (const s of this.sessions) { ItemChats.release(s.claimFile); s.claimFile = ''; }
    for (const [file, t] of this.settledClaims) { clearTimeout(t); ItemChats.release(file); }
    this.settledClaims.clear();
  }

  /** Beside Claude Code's projects folder: the claims on items' new chats, and each window's list of open sessions. */
  claimsDir() { return require('path').join(require('path').dirname(this.claudeProjects()), 'perch-item-claims'); }
  openTabsDir() { return require('path').join(require('path').dirname(this.claudeProjects()), 'perch-open-tabs'); }
  /** What Open chat calls this window: its workspace's name, else its folder's. */
  windowName() { return vscode.workspace.name || require('path').basename(cwd()); }

  /** Show a tab and give it the focus, wherever it lives; the sidebar view is opened if it is not. */
  focusTab(s) {
    if (s.location === 'editor') { this.activate(s.id); return; }   // its panel is revealed with the focus
    this.activate(s.id);
    if (this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(false);
    else Promise.resolve(vscode.commands.executeCommand('perch.main.focus')).catch(() => {});
  }

  /**
   * The headless run for notePrMerged: `claude -p --resume <id>` once, in the session's folder, as a new plain Claude tab
   * would run (the same program, environment and backend settings), on Haiku, one turn, no tools, no MCP servers. Never retried.
   */
  async noteInBackground(pr, hit, hhmm) {
    const sessionId = hit.id;
    const fail = (why, stderr) => {
      const tail = String(stderr || '').trim().split('\n').slice(-10).join('\n');
      this.trace(`notePrMerged ${pr.ref}: could not note it in session ${sessionId.slice(0, 8)}: ${why}` + (tail ? '\n' + tail : ''));
      return { result: 'failed', sessionId };
    };
    const prog = program('claude');
    const exe = prog.path || (prog.from === 'sdk' ? sdkClaude() : '');
    if (!exe) return fail(MISSING.claude);
    if (!hit.cwd || !require('fs').existsSync(hit.cwd)) return fail(`the session's folder ${hit.cwd ? hit.cwd + ' is gone' : 'is not recorded'}`);
    if (this.meter && !this.meter.canRun()) return fail(this.cannotSignIn());
    const prompt = `For the record: PR ${pr.ref} (${pr.url}) was merged at ${hhmm} (via kestrel). Don't do anything about it now; reply only 'Noted.'`;
    const args = ['-p', '--resume', sessionId, '--model', 'haiku', '--max-turns', '1', '--tools', '', '--strict-mcp-config', ...this.headlessSettings(), prompt];
    const ended = await this.runHeadless(exe, args, hit.cwd, Number(process.env.PERCH_NOTE_TIMEOUT_MS) || NOTE_TIMEOUT_MS);   // its answer ("Noted.") is not wanted
    if (!ended.ok) return fail(ended.why, ended.stderr);
    let title = '';
    try { const t = await titleOf('claude', sessionId, { dir: hit.cwd }); title = t && t.title; } catch (_) { /* untitled: its id */ }
    if (typeof vscode.window.setStatusBarMessage === 'function') vscode.window.setStatusBarMessage(`Noted the merge of ${pr.ref} in "${title || sessionId.slice(0, 8)}"`, 4000);
    this.trace(`notePrMerged ${pr.ref}: noted in session ${sessionId.slice(0, 8)}, headless`);
    return { result: 'background', sessionId };
  }

  /** Why a headless Claude Code cannot run here: nothing to sign in with on the window's backend. */
  cannotSignIn() { return `Claude has nothing to sign in with on ${require('os').hostname()} (${this.meter.backend() === 'api' ? 'no API / Bedrock credentials' : 'not logged in'})`; }

  /**
   * A headless run's --settings: a new plain tab's process, that is this window's environment and, where the machine pins
   * a gateway, the settings that take it off; and no hooks at all, so the run sets nothing else going (command-line
   * settings rank above the user's files).
   */
  headlessSettings() {
    const pinned = this.machinePinned();
    return ['--settings', JSON.stringify(Object.assign({ disableAllHooks: true }, pinned ? Gateway.offGatewaySettings(this.meter ? this.meter.backend() !== 'subscription' : false) : {}))];
  }

  /** Run `claude` headless once, in `dir`, stopped after `ms`: { ok, out } or { why }, with stderr's tail either way. */
  runHeadless(exe, args, dir, ms, env = process.env) {
    return new Promise((resolve) => {
      let child, out = '', err = '', done = false;
      const end = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(Object.assign({ out, stderr: err }, r)); };
      const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } end({ why: `no answer in ${ms >= 1000 ? Math.round(ms / 1000) + ' s' : ms + ' ms'}; stopped` }); }, ms);
      try { child = this.spawnClaude(exe, args, { cwd: dir, env: Object.assign({}, env), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
      catch (e) { end({ why: 'claude could not start: ' + e.message }); return; }
      if (child.stdout) child.stdout.on('data', (d) => { out = (out + d).slice(-8000); });   // read always, so the pipe never fills
      if (child.stderr) child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
      child.on('error', (e) => end({ why: 'claude could not start: ' + e.message }));
      child.on('close', (code, signal) => end(code === 0 ? { ok: true } : { why: signal ? `claude ended on ${signal}` : `claude exited with code ${code}` }));
    });
  }

  /**
   * A tab's topic (src/topic.js), from a message the user has just sent: for one of six words or more, a small model is
   * asked once, headless, whether it starts another subject: without the session (a fresh conversation with only the
   * message in it), in the tab's folder. A Claude tab asks Haiku (no tools, no MCP servers, no hooks) where it runs itself, on its own program,
   * environment and settings (headlessClaude): on the gateway, the gateway's Haiku, and the tab working is the evidence it
   * can sign in. A Codex tab asks a small GPT model through its own program, login and backend (headlessCodex), so a
   * machine with only Codex names its topics too. No program, or no way to sign in, is said once for the tab. Never
   * awaited by the turn; a failure keeps the topic and is written to the output channel; when a later message has asked
   * meanwhile, its answer wins.
   */
  async nameTopic(s, text) {
    if (!Topic.worthAsking(text)) return;
    const ask = ++s.topicAsks;
    const fail = (why, stderr) => {
      const tail = String(stderr || '').trim().split('\n').slice(-5).join('\n');
      this.trace(`topic of tab ${s.id.slice(0, 8)} "${s.title}": not named: ${why}` + (tail ? '\n' + tail : ''));
    };
    let run;
    if (s.kind === 'claude') {
      const h = s.headlessClaude();
      const settings = ['--settings', JSON.stringify(Object.assign({ disableAllHooks: true }, h.settings || {}))];
      run = h.exe ? { exe: h.exe, env: h.env, args: (prompt) => ['-p', '--model', 'haiku', '--max-turns', '1', '--tools', '', '--strict-mcp-config', ...settings, prompt] } : { cannot: MISSING.claude };
    } else run = s.headlessCodex();
    if (run.cannot) {   // no program, or no way to sign in: said once for the tab, not with every message
      if (s.topicCannot) return;
      s.topicCannot = true;
      return fail(run.cannot);
    }
    const fs = require('fs'), dir = s.workdir();
    const ended = await this.runHeadless(run.exe, run.args(Topic.prompt(s.topic, text)), dir && fs.existsSync(dir) ? dir : require('os').homedir(), Number(process.env.PERCH_TOPIC_TIMEOUT_MS) || TOPIC_TIMEOUT_MS, run.env);
    if (!ended.ok) return fail(ended.why, ended.stderr);
    if (s.disposed || ask !== s.topicAsks) return;   // a later message's question is out: its answer is the one taken
    const got = Topic.parse(ended.out);
    if (!got || got.same || got.topic === s.topic) return;
    s.topic = got.topic;
    this.persist(); this.sendTabs();
  }

  /** The + button: pick files, and mention them in the message by workspace-relative path. */
  async attach(sid) {
    const s = this.get(sid); if (!s) return;
    const root = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    const picked = await vscode.window.showOpenDialog({ canSelectMany: true, canSelectFolders: false, openLabel: 'Mention', defaultUri: root && root.uri, title: `Mention files in ${s.title}` });
    if (!picked || !picked.length) return;
    const rel = (u) => { const p = u.fsPath, base = s.workdir(); const r = require('path').relative(base, p); return r && !r.startsWith('..') && !require('path').isAbsolute(r) ? r : p; };
    this.sendEvent(sid, { kind: 'insert', text: picked.map((u) => '@' + rel(u)).join(' ') + ' ' });
  }

  /**
   * Whether ~/.claude/settings.json pins every Claude Code to something of its own: an apiKeyHelper (with or without an
   * env.ANTHROPIC_BASE_URL), as a managed machine, or Connect Claude's terminal choice, may set. A non-gateway tab
   * inherits this pin unless it is overridden, so Perch uses it to decide when a subscription / API tab needs
   * offGatewaySettings and when the Claude catalog must load off the gateway.
   */
  machinePinned() {
    const p = this.meter && this.meter.meter && this.meter.meter.settingsPath;
    if (!p) return false;
    const r = TerminalClaude.readSettings(p);
    return r.ok && typeof r.json.apiKeyHelper === 'string' && !!r.json.apiKeyHelper;
  }

  /**
   * Terminal `claude`'s gateway address, in ~/.claude/settings.json, moved to `baseUrl`, the company address that just
   * answered: only while the file holds the address Agentic Works wrote there (TerminalClaude.syncTerminalBaseUrl). The record
   * of what Agentic Works wrote is kept in globalState (perch.terminal.written).
   */
  syncTerminalBaseUrl(baseUrl) {
    const p = this.meter && this.meter.meter && this.meter.meter.settingsPath;
    const written = this.context.globalState.get(TerminalClaude.WRITTEN_KEY);
    if (!p || !written || typeof written !== 'object') return false;
    let r;
    try { r = TerminalClaude.syncTerminalBaseUrl(p, baseUrl, written); } catch (e) { this.trace(`terminal claude: ${p} not updated: ${(e && e.message) || e}`); return false; }
    if (JSON.stringify(r.written) !== JSON.stringify(written)) this.context.globalState.update(TerminalClaude.WRITTEN_KEY, r.written);
    if (r.changed) this.trace(`terminal claude: ${p} now points at ${baseUrl}`);
    return r.changed;
  }

  /**
   * At activation: when Agentic Works wrote terminal `claude`'s gateway address and there is a company gateway, its addresses are
   * probed once, with the gateway file's key, and the file moved to the one that answers. Only when the gateway file
   * names one of the company's addresses: another gateway's key is never sent to the company's hosts.
   */
  async checkTerminalBaseUrl() {
    const written = this.context.globalState.get(TerminalClaude.WRITTEN_KEY);
    if (!written || typeof written !== 'object' || !written[TerminalClaude.BASE_URL_KEY]) return false;
    const cg = this.companyGateway();
    if (!cg) return false;
    const gw = this.gateway();
    const key = gw.ok ? Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '' : '';
    if (!key || !Gateway.isOneOf(gw.vars.ANTHROPIC_BASE_URL, cg.baseUrls)) return false;
    const found = await probeBaseUrls(cg.baseUrls, { key });
    return found ? this.syncTerminalBaseUrl(found) : false;
  }

  // ---- Agents: Connect Claude…: the ways Claude can run, in one panel (src/connectClaude.js, src/claudeConnections.js).
  // The way chosen is recorded (perch.claude.connection), and new Claude tabs run on it until a tab's footer picks a
  // backend. Terminal claude's settings (~/.claude/settings.json) are written only when the panel's box is ticked, and a
  // value of the user's there is replaced only on Replace. (Sean, 2026-11-24; note 101.)
  /** The Anthropic API key Connect Claude saved, trimmed; '' when there is none. Never sent to a page, never logged. */
  anthropicKey() { return Connections.readSecretFile(Connections.anthropicKeyFile()); }
  /** Bedrock's profile and region as Connect Claude saved them, or undefined. */
  claudeBedrock() {
    const b = this.context.globalState.get(Connections.BEDROCK_KEY);
    return b && typeof b === 'object' && typeof b.region === 'string' && b.region ? { profile: typeof b.profile === 'string' ? b.profile : '', region: b.region } : undefined;
  }
  /** The way recorded in Connect Claude, or ''. */
  claudeConnection() { const c = this.context.globalState.get(Connections.CONNECTION_KEY); return Connections.WAYS.includes(c) ? c : ''; }
  /** Whether Claude counts as connected (Connections.isConnected), for perch.claudeConnected. */
  claudeConnected(gw) {
    const connection = this.claudeConnection();
    let canRun = false;
    try { canRun = !!(this.meter && this.meter.canRun(connection === 'subscription' ? 'subscription' : undefined)); } catch (_) { /* no meter yet */ }
    return Connections.isConnected({ connection, gatewayReady: this.gatewayUsable(gw || this.gateway()), canRun, apiKeySaved: !!this.anthropicKey(), bedrockSaved: !!this.claudeBedrock() });
  }
  /** perch.claudeConnected, sent when it changes: Agentic Works' walkthrough ticks Connect Claude on it. */
  syncClaudeConnected(gw) {
    this.signalConnection();   // every change of what Claude can run with comes through here: the Connections page may have a new answer
    let on;
    try { on = this.claudeConnected(gw); } catch (e) { this.trace(`connect claude: ${connectErrorText(e)}`); return; }
    if (on === this.claudeConnectedShown) return;
    this.claudeConnectedShown = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.claudeConnected', on)).catch(() => { /* an older VS Code */ });
  }

  // ---- Agentic Works' Connections page (note 110): perch.connectionState answers the rows `claude` and `codex`. The page asks, and
  // is told of a change by perch.connection. The as-of times are the part's, and only checks set them: the gateway's key check
  // (keyCheck.at), the usage poll (meter.polledAt), and a read of the files and settings (conn.filesAt: start-up, a fresh ask, a
  // stale plain ask). Building a row sets no time, so an ask cannot change the answer by itself, and none raises the signal.
  /** The two rows, from what is known now: no check is made here, and no key, token or credential goes in. */
  connectionRows() {
    const rows = [this.claudeConnectionRow(), this.codexConnectionRow()];
    // since: when the row's state last changed, kept in memory per row; it moves only when the state does
    for (const r of rows) {
      const seen = this.conn.seen[r.id];
      if (!seen || seen.state !== r.state) this.conn.seen[r.id] = { state: r.state, since: this.now() };
      r.since = this.conn.seen[r.id].since;
    }
    return rows;
  }

  /** A row with its as-of time, and what it stopped when it is neither connected nor not checked yet. */
  connectionRow(row, asOf, stopped) {
    if (typeof asOf === 'number') row.asOf = asOf;
    if (row.state !== 'connected' && row.state !== 'unchecked') row.stopped = stopped;
    return row;
  }

  /** Claude's way in, as Connect Claude recorded it, and how that way is: the key check, the usage meter, or the files and settings. */
  claudeConnectionRow() {
    const STOPPED = 'New messages in Claude tabs.';
    const files = this.conn.filesAt, row = (r, asOf) => this.connectionRow(r, asOf === undefined ? files : asOf, STOPPED);
    switch (this.claudeConnection()) {
      case 'gateway': {
        const gw = this.gateway();
        if (!gw.ok) return row({ id: 'claude', state: 'signedOut', reason: Gateway.describe(gw) || 'The gateway file is not usable.' });
        const cg = this.companyGateway();
        let name = cg && cg.name;
        if (!name) { try { name = new URL(gw.vars.ANTHROPIC_BASE_URL).host; } catch (_) { name = 'the gateway'; } }
        const k = this.keyCheck;
        if (!k || k.print !== keyPrint(gw.vars)) return row({ id: 'claude', state: 'unchecked' }, null);
        if (k.result === 'checking') return row({ id: 'claude', state: 'checking' }, null);
        if (k.result === 'ok') return row({ id: 'claude', state: 'connected', who: name }, k.at);
        if (k.result === 'refused') return row({ id: 'claude', state: 'refused', reason: k.message || `${name} refused the key.` }, k.at);
        // the gateway answered with an error: what it answered; no answer at all: the VPN, most often
        return row({ id: 'claude', state: 'unreachable', reason: typeof k.status === 'number' ? `${name} answered ${k.status}.` : `Can't reach ${name}: on the VPN?` }, k.at);
      }
      case 'subscription': {
        const m = this.meter, err = m.error;
        const asOf = m.polledAt !== null ? m.polledAt : m.fetchedAt || null;
        if (!err) return m.limits || m.cost || m.fetchedAt ? row({ id: 'claude', state: 'connected', who: 'your Claude subscription' }, asOf) : row({ id: 'claude', state: 'unchecked' }, null);
        const said = String(METER_ERRORS[err] || err);
        const reason = said.charAt(0).toUpperCase() + said.slice(1) + (/[.!?]$/.test(said) ? '' : '.');
        const state = { 'no-credentials': 'signedOut', 'token-expired': 'signedOut', network: 'unreachable', 'rate-limited': 'throttled' }[err] || 'unchecked';
        return row({ id: 'claude', state, reason }, asOf);
      }
      case 'apiKey':
        return this.anthropicKey() ? row({ id: 'claude', state: 'connected', who: 'your Anthropic API key' }) : row({ id: 'claude', state: 'signedOut', reason: 'No API key saved.' });
      case 'bedrock': {
        if (this.meter.canRun('api')) { const b = this.claudeBedrock(); return row({ id: 'claude', state: 'connected', who: b ? `Bedrock, ${b.region}` : 'Bedrock' }); }
        return row({ id: 'claude', state: 'signedOut', reason: `Claude is set to API / Bedrock on ${require('os').hostname()}, and no credentials for it were found there.` });
      }
      default:
        return row({ id: 'claude', state: 'signedOut', reason: "Claude isn't connected yet." });
    }
  }

  /** Codex, by the backend it runs on: the ChatGPT login (kept in auth.json, and refused or not), an API key, or Bedrock. */
  codexConnectionRow() {
    const STOPPED = 'New messages in Codex tabs.';
    const row = (r) => this.connectionRow(r, this.conn.filesAt, STOPPED), host = require('os').hostname();
    switch (this.meter.codexBackend()) {
      case 'api': return row({ id: 'codex', state: 'connected', who: 'your OpenAI API key' });
      case 'bedrock': {
        const b = this.meter.codexBedrock();
        if (this.meter.meter.apiCredentialsPresent()) return row({ id: 'codex', state: 'connected', who: `Bedrock, ${b.region}` });
        return row({ id: 'codex', state: 'signedOut', reason: `Codex is set to Amazon Bedrock on ${host} (${b.region}${b.profile ? ', profile ' + b.profile : ''}), and no AWS credentials were found there.` });
      }
      default:
        if (!codexAuth.loggedIn()) return row({ id: 'codex', state: 'signedOut', reason: `Codex is not logged in on ${host}.` });
        if (this.codexLoginRefused()) return row({ id: 'codex', state: 'refused', reason: `Codex's login on ${host} was refused.` });
        return row({ id: 'codex', state: 'connected', who: 'ChatGPT' });
    }
  }

  /**
   * Tells the page its answer may have changed: perch.connection goes up when the answer's JSON differs from the one last
   * raised, once for the changes of a tick. Called after each change of what a row is made of; never from an ask.
   */
  signalConnection() {
    const c = this.conn;
    if (c.queued || this.closing) return;
    c.queued = true;
    Promise.resolve().then(() => {
      c.queued = false;
      if (this.closing) return;
      const json = JSON.stringify(this.connectionRows());
      if (json === c.raisedFor) return;
      c.raisedFor = json;
      return vscode.commands.executeCommand('setContext', CONNECTION_CONTEXT, ++c.number);
    }).catch((e) => { c.queued = false; this.trace(`connection: ${(e && e.message) || e}`); });
  }

  /**
   * The answer to perch.connectionState: { rows: [claude, codex] }. { fresh: true } runs the checks of the way Claude is
   * connected by, and Codex's login read again, together, and waits for them (conn.freshMs, 8 s at most). A plain ask starts
   * those whose time is more than five minutes old, without waiting. Answers with what is known; never throws.
   */
  async connectionState(opts) {
    const fresh = !!(opts && opts.fresh === true), c = this.conn;
    try {
      const now = this.now();
      const old = (at) => typeof at === 'number' && now - at > CONNECTION_STALE_MS;
      const jobs = () => {
        const list = [], way = this.claudeConnection();
        if (way === 'gateway') {
          const gw = this.gateway(), k = this.keyCheck;
          const asking = gw.ok && this.keyAsking === keyPrint(gw.vars);
          if (gw.ok && (fresh || (!asking && (!k || old(k.at))))) list.push(this.checkGatewayKey(gw, { again: true, quiet: true }));
        } else if (way === 'subscription' && (fresh || old(this.meter.polledAt))) list.push(this.meter.poll());
        return Promise.allSettled(list.map((j) => Promise.resolve(j).catch((e) => this.trace(`connection: ${(e && e.message) || e}`)))).then(() => list.length);
      };
      if (fresh) {
        const wait = jobs();
        let timer;
        await Promise.race([wait, new Promise((resolve) => { timer = setTimeout(resolve, c.freshMs); })]).finally(() => clearTimeout(timer));
        c.filesAt = this.now();   // the files and settings are read as the rows are made
      } else {
        // a plain ask answers from what is known, then starts the checks that are old, and does not wait for them
        const rows = this.answerRows(old(c.filesAt));
        jobs();
        return rows;
      }
    } catch (e) { this.trace(`connection: ${(e && e.message) || e}`); }
    return this.answerRows(false);
  }

  /** The answer's rows, with the files' time moved to now when `reread`; both rows not checked when building them fails. */
  answerRows(reread) {
    try {
      if (reread) this.conn.filesAt = this.now();
      return { rows: this.connectionRows() };
    } catch (e) {
      this.trace(`connection: ${(e && e.message) || e}`);
      return { rows: [{ id: 'claude', state: 'unchecked' }, { id: 'codex', state: 'unchecked' }] };
    }
  }

  /**
   * What the panel is shown: the ways on offer and what is set up, never a key. With a company gateway, that gateway only
   * (a tab's footer still switches backend). ~/.aws is read only once Bedrock is picked, or is the way in use.
   */
  connectState(ctx = this.connect) {
    const cg = this.companyGateway(), connection = this.claudeConnection();
    const bedrockOpen = !cg && (connection === 'bedrock' || !!(ctx && ctx.bedrockOpen));
    const profiles = bedrockOpen ? Connections.awsProfiles() : [];
    const dflt = profiles.find((p) => p.name === 'default');
    let loggedIn = false;
    try { loggedIn = !!(this.meter && this.meter.meter.readCredentials()); } catch (_) { /* none */ }
    return {
      company: cg ? { gatewayName: cg.name } : null,
      connection: connection || null,
      connected: this.claudeConnected(),
      terminal: { on: !!(ctx && ctx.terminal) },
      apiKeySet: !!this.anthropicKey(),
      bedrockOpen,
      profiles,
      bedrock: bedrockOpen ? this.claudeBedrock() || { profile: '', region: process.env.AWS_REGION || (dflt && dflt.region) || 'us-east-1' } : null,
      loggedIn,
    };
  }

  /**
   * Agents: Connect Claude…: the panel, in an editor tab, one at a time. A hidden panel's page is gone (VS Code delivers
   * no message to it), so the host keeps the last conflicts or Saved it posted (ctx.last) and posts it again on `ready`:
   * Replace and Keep, and the terminal note, survive the gateway form or any other tab in front of the panel.
   */
  connectClaude() {
    if (this.connectPanel) { this.connectPanel.reveal(); return this.connectPanel; }
    const panel = vscode.window.createWebviewPanel(CONNECT_PANEL_TYPE, 'Connect Claude', vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
    this.connectPanel = panel;
    const post = (m) => {
      if (m && (m.type === 'conflicts' || m.type === 'saved')) ctx.last = m;
      else if (m && m.type === 'verdict') ctx.last = null;   // the page hides Saved and the conflicts for a verdict
      Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page is gone */ });
    };
    const cg = this.companyGateway();
    const ctx = this.connect = { panel, post, terminal: !!(cg && cg.terminal), pending: null, last: null, bedrockOpen: false };
    panel.webview.html = getConnectClaudeHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource });
    // the gateway way is the gateway form's: its save, while this panel is open, is the choice (a save from a page is the page's)
    const onSaved = (gw, { from } = {}) => {
      if (from === 'page') return;
      this.connectSaved('gateway', { gw }, ctx, post).catch((e) => post({ type: 'verdict', way: 'gateway', text: connectErrorText(e), ok: false, canForce: false }));
    };
    this.onGatewaySaved.add(onSaved);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      this.connectMessage(msg, ctx).catch((e) => post({ type: 'verdict', way: String(msg.type || ''), text: connectErrorText(e), ok: false, canForce: false }));
    });
    panel.onDidDispose(() => { this.onGatewaySaved.delete(onSaved); if (this.connectPanel === panel) { this.connectPanel = null; this.connect = null; } });
    return panel;
  }

  async connectMessage(msg, ctx, post = ctx.post) {
    const verdict = (way, text, ok = false, canForce = false) => post({ type: 'verdict', way, text, ok, canForce });
    // a company gateway: the panel offers that gateway only, and the host keeps to it
    const offered = (w) => !Connections.WAYS.includes(w) || Connections.COMPANY_WAYS.includes(w);
    if (!offered(msg.type === 'bedrockPick' ? 'bedrock' : msg.type) && this.companyGateway()) return;
    switch (msg.type) {
      case 'ready': {
        const again = ctx.last;   // a page made anew: what it was last shown, after the state
        post({ type: 'state', state: this.connectState(ctx) });
        if (again) post(again);
        return;
      }
      case 'terminal': ctx.terminal = !!msg.on; return;
      case 'gateway': if (!ctx.page) this.setUpGateway(vscode.ViewColumn.Beside); return;   // beside: this panel stays in view; a page has its own form
      case 'subscription': {
        if (this.meter.meter.readCredentials()) { await this.connectSaved('subscription', {}, ctx, post); return; }
        verdict('subscription', 'Sign in in the terminal that opened; this panel notes it when you are done.', true);
        const opened = await this.meter.login();
        if (!opened && !this.meter.signIn) { verdict('subscription', 'No sign-in could be opened here.'); return; }
        if (await this.meter.waitForLogin()) await this.connectSaved('subscription', {}, ctx, post);
        else verdict('subscription', "The sign-in didn't finish. Press Log In to try again.");
        return;
      }
      case 'apiKey': {
        const key = String(msg.key || '').trim();   // a key pasted with spaces or a newline: trimmed before the check and the save
        if (!key) { verdict('apiKey', 'A key is needed.'); return; }
        const check = await checkKey({ baseUrls: ['https://api.anthropic.com'], key, name: 'Anthropic', style: 'anthropic' });
        if (check.verdict !== 'works') { verdict('apiKey', check.text); return; }
        Gateway.writeSecretFile(Connections.anthropicKeyFile(), key);
        await this.connectSaved('apiKey', {}, ctx, post);
        return;
      }
      case 'bedrockPick': ctx.bedrockOpen = true; post({ type: 'state', state: this.connectState(ctx) }); return;
      case 'bedrock': {
        const profile = typeof msg.profile === 'string' ? msg.profile.trim() : '', region = String(msg.region || '').trim();
        if (!region) { verdict('bedrock', 'A region is needed.'); return; }
        if (profile && !/^[\w.@+-]+$/.test(profile)) { verdict('bedrock', 'That is not a profile name.'); return; }
        if (!/^[a-z0-9-]+$/.test(region)) { verdict('bedrock', 'That is not a region.'); return; }
        const check = await Connections.checkBedrock({ profile, region, run: this.runArgv });
        // no AWS CLI: what to do (not an error), and Save anyway
        if (check.verdict !== 'works' && !(check.verdict === 'unchecked' && msg.force)) { verdict('bedrock', check.text, check.verdict === 'unchecked', check.verdict === 'unchecked'); return; }
        await this.context.globalState.update(Connections.BEDROCK_KEY, { profile, region });
        await this.connectSaved('bedrock', {}, ctx, post);
        return;
      }
      case 'replace': case 'keep': {
        const pending = ctx.pending;
        ctx.pending = null;
        if (!pending) return;
        const keys = msg.type === 'replace' && Array.isArray(msg.keys) ? msg.keys.filter((k) => typeof k === 'string') : [];
        this.finishTerminal(ctx, pending.way, pending.plan, keys, post);
        return;
      }
      case 'newTab':
        if (ctx.page) return;   // a page has no tab button
        // Agentic Works', beside the walkthrough, when Agentic Works is there; else Agents' own
        Promise.resolve().then(() => vscode.commands.executeCommand('agenticWorks.newClaudeTab'))
          .catch(() => vscode.commands.executeCommand('perch.newClaude'))
          .catch((e) => this.trace(`connect claude: ${connectErrorText(e)}`));
        return;
      default:
    }
  }

  /**
   * A way saved: recorded, and, with the terminal box ticked, terminal claude's settings planned against what the file
   * holds and what Agentic Works wrote there before. The user's own values go to the page first (masked where their name says
   * token, key or secret); Replace or Keep finishes the write (finishTerminal).
   */
  async connectSaved(way, o = {}, ctx = this.connect, post = ctx ? ctx.post : () => {}) {
    await this.context.globalState.update(Connections.CONNECTION_KEY, way);
    this.syncClaudeConnected(o.gw);
    post({ type: 'state', state: this.connectState(ctx) });
    if (!ctx || !ctx.terminal) { post({ type: 'saved', way, terminalNote: '' }); return; }
    const file = this.meter.meter.settingsPath;
    const r = TerminalClaude.readSettings(file);
    if (!r.ok) { this.trace(`terminal claude: ${r.error}; left alone`); post({ type: 'saved', way, terminalNote: NOT_PLAIN_JSON }); return; }
    const plan = TerminalClaude.planSettings(r.json, this.terminalDesired(way, o), this.terminalWritten());
    if (plan.conflicts.length) {
      ctx.pending = { way, plan };
      post({ type: 'conflicts', way, list: plan.conflicts.map((c) => ({ key: c.key, from: TerminalClaude.maskValue(c.key, c.from), to: TerminalClaude.maskValue(c.key, c.to) })) });
      return;
    }
    this.finishTerminal(ctx, way, plan, [], post);
  }

  /**
   * perch.connectClaude.request: one message of Connect Claude's, or of the gateway form's renamed (gatewayReady, getKey,
   * keyPage, gatewaySave; keyFailed is answered gatewayKeyFailed), from a page that isn't theirs (Agentic Works' Get started); answered with the replies, in order, that the
   * panel or the form would have been posted. The page's ctx is its own (this.pageConnect), apart from the panel's. No
   * reply holds a key: the panel's and the form's never do.
   */
  async connectRequest(msg) {
    if (!msg || typeof msg !== 'object') return [];
    const replies = [], post = (r) => { replies.push(r); };
    if (!this.pageConnect) {
      const cg = this.companyGateway();
      this.pageConnect = { page: true, terminal: !!(cg && cg.terminal), pending: null, last: null, bedrockOpen: false };
    }
    const ctx = this.pageConnect;
    const gatewayMsg = ['gatewayReady', 'getKey', 'keyPage', 'gatewaySave'].includes(msg.type);
    const renamed = { state: 'gatewayState', error: 'gatewayError', verdict: 'gatewayVerdict', saved: 'gatewaySaved', keyFailed: 'gatewayKeyFailed' };
    const postRenamed = (r) => post(Object.assign({}, r, { type: renamed[r.type] || r.type }));
    try {
      if (msg.type === 'gatewayReady') post({ type: 'gatewayState', state: this.gatewayFormState(this.gateway()) });
      else if (msg.type === 'getKey') {
        // with a keyCommand, the key helper runs here and its key is checked and saved as a pasted one is
        const cg = this.companyGateway();
        const gw = cg ? await this.getCompanyKey(cg, postRenamed, { from: 'page', where: 'connect claude' }) : null;
        if (gw) await this.connectSaved('gateway', { gw }, ctx, post);
      } else if (msg.type === 'keyStatus') post({ type: 'gatewayKeyStatus', running: !!this.keyRun, progress: this.keyRun ? this.keyRun.progress : '' });
      else if (msg.type === 'cancelKey') { if (this.keyRun) this.keyRun.abort.abort(); }
      else if (msg.type === 'keyPage') {
        const cg = this.companyGateway();
        if (cg) await this.openKeyPage(cg, 'connect claude');
      } else if (msg.type === 'gatewaySave') {
        const gw = await this.saveGatewayForm(msg, postRenamed, { from: 'page' });
        if (gw) await this.connectSaved('gateway', { gw }, ctx, post);
      } else await this.connectMessage(msg, ctx, post);
    } catch (e) {
      // the replies so far are kept: a gateway saved before a later step failed is still said (gatewaySaved)
      return replies.concat([{ type: 'verdict', way: gatewayMsg ? 'gateway' : String(msg.type || ''), text: connectErrorText(e), ok: false, canForce: false }]);
    }
    return replies;
  }

  /** What terminal claude's settings should hold for a way (TerminalClaude.desiredSettings). */
  terminalDesired(way, o = {}) {
    if (way === 'apiKey') return TerminalClaude.desiredSettings('apiKey', { keyFile: Connections.anthropicKeyFile() });
    if (way === 'bedrock') return TerminalClaude.desiredSettings('bedrock', this.claudeBedrock() || {});
    if (way === 'subscription') return TerminalClaude.desiredSettings('subscription');
    // the gateway: its address, the company's env (or the file's model names), and a key helper reading the company's
    // first key file, else a key file of Agentic Works', written here with the gateway file's key
    const gw = o.gw || this.gateway(), cg = this.companyGateway();
    const key = Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '';
    let keyFile = cg && cg.keyFiles.length ? cg.keyFiles[0] : '';
    if (!keyFile) {
      if (!key) throw Object.assign(new Error('The gateway file holds no key for terminal claude.'), { said: true });
      keyFile = Connections.gatewayKeyFile();
      Gateway.writeSecretFile(keyFile, key);
    }
    const env = {};
    if (cg) Object.assign(env, cg.env);
    else for (const k of Gateway.MODEL_VARS) if (gw.vars[k]) env[k] = gw.vars[k];
    return TerminalClaude.desiredSettings('gateway', { env, keyFile, baseUrl: gw.vars.ANTHROPIC_BASE_URL });
  }

  /** The record of what Agentic Works wrote in terminal claude's settings (perch.terminal.written). */
  terminalWritten() { const w = this.context.globalState.get(TerminalClaude.WRITTEN_KEY); return w && typeof w === 'object' ? w : {}; }

  /** Write the plan, the conflicts named in `replace` with it, and keep the record current; then the page hears Saved. */
  finishTerminal(ctx, way, plan, replace, post = ctx.post) {
    const file = this.meter.meter.settingsPath;
    let terminalNote = '';
    try {
      const r = TerminalClaude.writeSettings(file, plan, { replace });   // the whole plan: what it keeps stays in the record
      this.context.globalState.update(TerminalClaude.WRITTEN_KEY, r.written);
      if (r.conflicts.length) {
        // values changed in the file since the plan was made: not written, and asked about again
        ctx.pending = { way, plan: { changes: [], conflicts: r.conflicts, kept: r.written } };
        this.sendTabs();
        post({ type: 'conflicts', way, list: r.conflicts.map((c) => ({ key: c.key, from: TerminalClaude.maskValue(c.key, c.from), to: TerminalClaude.maskValue(c.key, c.to) })) });
        return;
      }
    } catch (e) {
      this.trace(`terminal claude: ${file} not written: ${connectErrorText(e)}`);
      terminalNote = TerminalClaude.readSettings(file).ok ? "~/.claude/settings.json couldn't be written, so terminal claude is as it was." : NOT_PLAIN_JSON;
    }
    this.sendTabs();   // a key helper there now pins the machine: the tabs' menus follow
    post({ type: 'saved', way, terminalNote });
  }

  /**
   * A gateway saved again: where Agentic Works wrote terminal claude's gateway, its address follows the file's
   * (syncTerminalBaseUrl), and Agentic Works' own key file for it the file's key.
   */
  terminalFollowsGateway(gw) {
    if (!gw || !gw.ok) return;
    const written = this.terminalWritten();
    const keyFile = Connections.gatewayKeyFile(), key = Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '';
    if (key && written.apiKeyHelper && written.apiKeyHelper === TerminalClaude.desiredSettings('apiKey', { keyFile }).apiKeyHelper && Connections.readSecretFile(keyFile) !== key) {
      try { Gateway.writeSecretFile(keyFile, key); } catch (e) { this.trace(`terminal claude: the gateway key file not written: ${connectErrorText(e)}`); }
    }
    if (written[TerminalClaude.BASE_URL_KEY]) this.syncTerminalBaseUrl(gw.vars.ANTHROPIC_BASE_URL);
  }

  /** Read both agents' model lists. Codex is a file read; Claude starts its CLI without sending a message. */
  loadCatalogs(force) {
    if (this.loading && !force) return this.loading;
    const apply = (kind, cat) => {
      if (!cat) return;
      this.catalog[kind] = cat;
      if (Array.isArray(cat.commands)) this.setCommands(kind, cat.commands);
      let changed = false; for (const s of this.sessions) if (s.kind === kind && s.reconcile()) changed = true;
      if (changed) this.persist();
      this.sendTabs();
    };
    try { apply('codex', loadCodexModels()); } catch (_) { /* keep the fallback lists */ }
    // Claude's models are named by its backend: on Bedrock `us.anthropic.claude-fable-5-1`, "Fable"; on the subscription
    // `claude-fable-5-1`, "Fable 5.1". So the catalog is loaded for the backend the window's tabs run on, said outright rather
    // than left to whatever the environment holds; and only the latest load is kept, so a slower one started before a
    // backend switch cannot put the other backend's names back (seen 2026-10-27: a subscription tab given Bedrock's id).
    // When the machine pins a gateway for all Claude Code, the catalog is loaded off it, so non-gateway tabs list native
    // models rather than the gateway's anthropic/… names. Gateway tabs use Gateway.gatewayModels instead.
    const gen = this.catalogGen = (this.catalogGen || 0) + 1;
    const api = !!(this.meter && this.meter.backend() === 'api');
    this.loading = this.loadClaudeCatalog(api ? 'api' : 'subscription')
      .then((cat) => { if (gen === this.catalogGen && cat) apply('claude', cat); })
      .catch(() => { /* keep the fallback lists */ });
    return this.loading;
  }
  /** Claude's catalog as one backend names its models, kept by backend: the window's, and any a tab chose for itself. */
  loadClaudeCatalog(backend) {
    const api = backend === 'api';
    return Promise.resolve()
      .then(() => loadClaudeModels({ cwd: cwd(), executable: program('claude').path || undefined, settings: this.machinePinned() ? Gateway.offGatewaySettings(api) : { env: { CLAUDE_CODE_USE_BEDROCK: api ? '1' : '0' } } }))
      .then((cat) => { if (cat) (this.ownCatalogs = this.ownCatalogs || {})[backend] = cat; return cat; });
  }
  /**
   * The catalog for a tab with a backend of its own: the window's when it is the same backend, else the one loaded for
   * that backend, fetched once in the background (the window's serves meanwhile; launchModel maps names across backends).
   */
  claudeCatalog(backend) {
    if (!backend || backend === (this.meter ? this.meter.backend() : '')) return this.catalog.claude || null;
    const own = this.ownCatalogs && this.ownCatalogs[backend];
    if (own) return own;
    if (!this.ownLoading) this.ownLoading = {};
    if (!this.ownLoading[backend]) this.ownLoading[backend] = this.loadClaudeCatalog(backend).then(() => { this.sendTabs(); }).catch(() => {}).finally(() => { delete this.ownLoading[backend]; });
    return this.catalog.claude || null;
  }

  // ---- persistence: tabs survive a window reload by resuming the agent's own saved session
  restore() {
    const saved = this.context.workspaceState.get(STATE_KEY);
    if (!saved || !Array.isArray(saved.sessions) || !saved.sessions.length) return;
    for (const s of saved.sessions) {
      if (s.kind !== 'claude' && s.kind !== 'codex') continue;
      this.counters[s.kind]++;
      this.sessions.push(new Session(this, s));       // a tab saved before editor tabs existed has no location: it goes where new tabs go
    }
    // counters are saved so a new tab never reuses the name of one that is still open
    for (const k of Object.keys(this.counters)) this.counters[k] = Math.max(this.counters[k], Number(saved.counters && saved.counters[k]) || 0);
    const side = this.sessions.filter((s) => s.location === 'sidebar');
    this.activeId = side.some((s) => s.id === saved.active) ? saved.active : (side[0] ? side[0].id : null);
  }
  persist() { this.context.workspaceState.update(STATE_KEY, { active: this.activeId, counters: this.counters, sessions: this.sessions.map((s) => s.toState()) }); this.publishOpen(); }

  /** The Claude sessions of this window's open tabs, for the other windows' Open chat (note 111); written when they change. */
  publishOpen(again) {
    if (this.unpublished) return;
    // rewritten every minute even unchanged: other windows take a file not rewritten for three as a window gone, whose
    // pid may be another process's by now
    if (!this.openTimer) { this.openTimer = setInterval(() => this.publishOpen(true), 60000); if (this.openTimer.unref) this.openTimer.unref(); }
    // a tab's Claude sessions in every period: one gone on to Codex can come back to them, and owner() finds it by them
    const sessions = [...new Set(this.sessions.flatMap((s) => s.periods.filter((p) => p.kind === 'claude' && p.resume).map((p) => p.resume)))];
    const list = JSON.stringify(sessions);
    if (list === this.published && !again) return;
    this.published = list;
    ItemChats.publishOpen(this.openTabsDir(), { pid: process.pid, window: this.windowName(), sessions });
  }
  /** The window goes: its list goes with it, and is not written again. */
  unpublishOpen() { this.unpublished = true; clearInterval(this.openTimer); this.openTimer = null; ItemChats.unpublish(this.openTabsDir(), process.pid); }
  /** The model and effort last chosen on a Claude backend, in any tab, or null. */
  lastChoice(backend) { const all = this.context.globalState.get(CHOICES_KEY); return all && typeof all === 'object' ? choiceOf(all[backend]) : null; }
  noteChoice(backend, model, effort) {
    if (!CLAUDE_BACKENDS.includes(backend)) return;
    const all = this.context.globalState.get(CHOICES_KEY);
    this.context.globalState.update(CHOICES_KEY, Object.assign({}, all && typeof all === 'object' ? all : {}, { [backend]: { model, effort } }));
  }

  /**
   * Called once the extension is active. VS Code brings back the editor tabs that were open, through the serializer,
   * but only as each is shown: a tab behind another stays a tab without a page until it is clicked. So a session
   * whose page has not come back is not thereby without a tab. A tab that has never had an editor tab (it was moved
   * here from the sidebar by a change of setting) is opened now; one that has no tab left at all is opened after a
   * short wait, so no session is left without a surface.
   */
  start() {
    for (const s of this.sessions) if (s.location === 'editor' && !s.paneled) this.openPanel(s, { preserveFocus: true });
    if (this.sessions.some((s) => s.location === 'editor' && s.paneled)) {
      this.graceTimer = setTimeout(() => {
        this.graceTimer = null;
        const waiting = this.waitingTabs();
        for (const s of this.sessions) {
          if (s.location !== 'editor' || this.panels.has(s.id)) continue;
          const i = waiting.findIndex((t) => tabName(t.label) === s.title);
          if (i >= 0) waiting.splice(i, 1);                    // its tab is there, waiting to be shown
          else this.openPanel(s, { preserveFocus: true });
        }
      }, RESTORE_GRACE_MS);
      if (this.graceTimer.unref) this.graceTimer.unref();
    }
  }

  /**
   * The tab a first start opens, by what this machine can answer with (chooseFirstTab): the gateway when its file is
   * usable, else Claude when it has a login or key, else Codex when it has one, else Claude, which offers the sign-in.
   */
  async firstTab() {
    let codexReady = false;
    try { await this.meter.codexKeyReady; codexReady = !!(codexAuth.loggedIn() || this.meter.codexApiKey()); } catch (_) { /* not signed in, as far as can be told */ }
    let claudeReady = false;
    try { claudeReady = !!this.meter.canRun(); } catch (_) { /* likewise */ }
    const pick = chooseFirstTab({ gatewayReady: this.gateway().ok, claudeReady, codexReady });
    this.trace(`first start: a ${pick.kind === 'codex' ? 'Codex' : pick.gateway ? 'Claude (gateway)' : 'Claude'} tab`);
    return pick;
  }

  /**
   * agents.firstStart.openClaudeTab, set by an installer: one tab, in an editor group on the right, once (note 203). Despite
   * the setting's name the tab is the agent firstTab picks: Claude, Claude on the gateway, or Codex (Sean, 2026-11-24).
   * False is written first, at the scope that held true, and the key is kept: an installer that writes only missing keys
   * then leaves it alone. A write that fails opens nothing, rather than a tab on every start; so does any Perch tab
   * already open, in an editor or the sidebar, as one the window brought back. Called after the wait for restored tabs.
   */
  async firstStart() {
    const KEY = 'firstStart.openClaudeTab', T = vscode.ConfigurationTarget;
    const folder = (vscode.workspace.workspaceFolders || [])[0];
    const c = vscode.workspace.getConfiguration('agents', folder && folder.uri), i = (c.inspect && c.inspect(KEY)) || {};
    // the value that holds is the most specific one set, and that is where false goes
    const [value, target] = i.workspaceFolderValue !== undefined ? [i.workspaceFolderValue, T.WorkspaceFolder]
      : i.workspaceValue !== undefined ? [i.workspaceValue, T.Workspace] : [i.globalValue, T.Global];
    if (value !== true) return;
    try { await (target === T.WorkspaceFolder ? c : vscode.workspace.getConfiguration('agents')).update(KEY, false, target); }
    catch (e) { this.trace(`agents.${KEY} could not be set back to false, so no tab is opened: ${(e && e.message) || e}`); return; }
    if (this.closing || this.sessions.length) return;
    const pick = await this.firstTab();
    if (this.closing || this.sessions.length) return;
    const s = this.addSession(pick.kind, { location: 'editor', gateway: pick.kind === 'claude' ? pick.gateway : undefined });   // beside the active group: column() has no Perch tab to follow
    if (!s) return;
    // VS Code tells the extension of the new tab, and of a group made or closed, a moment later
    const groups = () => (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    const until = async (ok) => { for (let n = 0; n < 20 && !ok(); n++) await new Promise((r) => setTimeout(r, 50)); return ok(); };
    if (!(await until(() => groups().some((g) => (g.tabs || []).some(isPerchTab))))) { this.trace('the first Claude tab did not show among the editor groups within a second: the left group is left as it is'); return; }
    if (this.closing) return;
    if (groups().length === 2) {
      // beside something already open (Agentic Works' Get started walkthrough): that keeps most of the width, since VS Code
      // drops a walkthrough's detail column when its group is narrow (Sean's first-time run, 2026-11-24)
      await Promise.resolve(vscode.commands.executeCommand('vscode.setEditorLayout', { orientation: 0, groups: [{ size: 0.7 }, { size: 0.3 }] }))
        .catch((e) => this.trace(`the first Claude tab's group could not be narrowed: ${(e && e.message) || e}`));
      return;
    }
    if (groups().length !== 1) return;
    // the left group did not stay: an empty one, with VS Code's watermark; failing that, an empty untitled editor moved left
    const focusTab = () => { const e = this.panels.get(s.id); if (e) e.panel.reveal(undefined, false); };
    try {
      await Promise.resolve(vscode.commands.executeCommand('workbench.action.newGroupLeft')).catch(() => { /* an untitled editor instead */ });
      if (this.closing) return;
      if (await until(() => groups().length > 1)) { focusTab(); return; }
      focusTab();
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(), { viewColumn: vscode.ViewColumn.Active, preview: false });
      await vscode.commands.executeCommand('workbench.action.moveEditorToLeftGroup');
      focusTab();
    } catch (e) { this.trace(`no group kept left of the first Claude tab: ${(e && e.message) || e}`); focusTab(); }
  }

  /**
   * An editor group that holds only sessions is locked, as a terminal's is: VS Code opens a file in the group that was
   * last used, which after a message is this one, and a locked group is passed over for the one beside it.
   *
   * The command locks the group VS Code has active when it runs it, so the group looked at must be the panel's: its
   * active tab this panel's, in its column. A panel is active as soon as it is made, before VS Code has put it in a
   * group and told the tab API, which until then calls active the group from before; locking then locked that group,
   * Get started's say, which once emptied stayed locked (Sean, 2026-11-29: a Teams chat opened into a third column).
   */
  lockGroup(panel) {
    if (cfg('lockGroup') === false) return;
    const g = vscode.window.tabGroups && vscode.window.tabGroups.activeTabGroup;
    if (!g || !g.tabs || !g.tabs.length || !g.tabs.every(isPerchTab)) return;
    const a = g.activeTab, col = panel && panel.viewColumn;
    if (!panel || !a || tabName(a.label) !== tabName(panel.title) || (typeof col === 'number' && col > 0 && g.viewColumn !== col)) return;
    Promise.resolve(vscode.commands.executeCommand('workbench.action.lockEditorGroup')).catch(() => { /* an older VS Code */ });
  }

  /** A Perch tab closed, or went to another group, which VS Code tells as a close in the group it left: that group is looked at. */
  tabsChanged(e) {
    for (const t of (e && e.closed) || []) if (isPerchTab(t) && t.group) this.leftGroups.add(t.group);
    if (!this.leftGroups.size || this.closing) return;
    clearTimeout(this.unlockTimer);
    this.unlockTimer = setTimeout(() => { this.unlockTimer = null; this.unlockGroups(); }, UNLOCK_DELAY_MS);
    if (this.unlockTimer.unref) this.unlockTimer.unref();
  }

  /**
   * A group whose last Perch tab has gone, and which still holds other tabs, is unlocked. Perch locked it while it held
   * only sessions; files that came in later left it locked, and a file opened from the Explorer then went past it into a
   * new group. A group holding an editor that locks a group by itself (workbench.editor.autoLockGroups: a terminal's, say)
   * keeps its lock, which may be that editor's.
   *
   * The unlock command is pointed at the group by a file open in it: VS Code takes the first group, most recently used
   * first, that has the file. So the file is one open in no other group, unless this group is the active one, which comes
   * first. Given a file it cannot find VS Code unlocks the active group. Before 1.92 it looked only at each group's active
   * editor, and named the group it found by its place in the window where an id was wanted, which can be another group
   * (1.90, 1.91). So Perch passes only a file it has just seen in the group, and before 1.92 does nothing.
   */
  unlockGroups() {
    const left = [...this.leftGroups];
    this.leftGroups.clear();
    if (this.closing || cfg('lockGroup') === false || !atLeast(vscode.version, 1, 92)) return;
    const tg = vscode.window.tabGroups, all = (tg && tg.all) || [], active = tg && tg.activeTabGroup;
    const auto = vscode.workspace.getConfiguration('workbench.editor').get('autoLockGroups');
    const locksItself = (t) => !!auto && typeof auto === 'object' && editorIds(t).some((id) => auto[id] === true);
    for (const g of left) {
      const tabs = (all.includes(g) && g.tabs) || [];
      if (!tabs.length || tabs.some(isPerchTab) || tabs.some(locksItself)) continue;
      const elsewhere = new Set(all.filter((o) => o !== g).flatMap((o) => (o.tabs || []).flatMap(tabUris)));
      const t = tabs.find((x) => x.input && isUri(x.input.uri) && (g === active || !elsewhere.has(String(x.input.uri))));
      if (t) Promise.resolve(vscode.commands.executeCommand('workbench.action.unlockEditorGroup', t.input.uri)).catch(() => { /* the lock stays */ });
    }
  }

  /** Perch's editor tabs that have no page yet: VS Code has kept them, and will ask for each when it is shown. */
  waitingTabs() {
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [], out = [];
    for (const g of groups) for (const t of g.tabs || []) if (isPerchTab(t)) out.push(t);
    // a tab with a page is known by its name; of tabs with one name, as many are waiting as have no page
    const have = [...this.panels.values()].map((e) => tabName(e.panel.title));
    return out.filter((t) => { const i = have.indexOf(tabName(t.label)); if (i < 0) return true; have.splice(i, 1); return false; });
  }

  // ---- surfaces
  mount(webview) {
    const all = this.companyIcons(), { icons, roots } = vendorIcons(webview, all);
    // the head of a working tab's line (workingFiles): the copies and Claude's splash breathing in the part's storage, and
    // the company's working icon
    const working = [this.workingDir, ...(all.working ? [all.working.light, all.working.dark].map((f) => require('path').dirname(f)) : [])];
    webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri, ...roots, ...working.map((d) => vscode.Uri.file(d))].filter(Boolean) };
    webview.html = getHtml({ nonce: randomBytes(16).toString('hex'), cspSource: webview.cspSource, icons });
  }

  resolveWebviewView(webviewView) {
    this.sidebar = { view: webviewView, ready: false };
    this.mount(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((msg) => this.onMessage(msg, null));
    webviewView.onDidDispose(() => { if (this.sidebar.view === webviewView) this.sidebar = { view: null, ready: false }; });
    // in view again: the list of past sessions it shows when it holds no tab may have changed meanwhile; in view or not:
    // the gateway budget's reader is told (note 204)
    if (webviewView.onDidChangeVisibility) webviewView.onDidChangeVisibility(() => { if (webviewView.visible !== false) { this.sendPast(); this.refreshTicketProjects(); } this.syncBudget(); });
  }

  /**
   * The column new editor tabs open in: beside the other Perch tabs if there are any; else the right-most editor group
   * when it is empty and not the only one; otherwise beside the editor. With workbench.editor.closeEmptyGroups off the
   * group the last Perch tab left stays, empty and still locked, and VS Code puts a tab opened beside past a locked group
   * into a new one: a third column (VS Code 1.148). A column given by its number is taken, locked or not.
   */
  column() {
    for (const { panel } of this.panels.values()) if (panel.viewColumn !== undefined) return panel.viewColumn;
    const all = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    let last = null;
    for (const g of all) if (g && typeof g.viewColumn === 'number' && (!last || g.viewColumn > last.viewColumn)) last = g;
    if (all.length > 1 && last && !(last.tabs || []).length) return last.viewColumn;
    return vscode.ViewColumn.Beside;
  }
  panelTitle(s) { return (s.attention ? '● ' : '') + s.title; }
  /**
   * A tab's icon: the company's mark where the company file has one for its kind, on a Claude tab only while the tab is
   * on the gateway (note 101); otherwise its vendor's. While its agent works: when the tab shows the company's mark and
   * the company file names a working icon (icons.working, the mark being drawn), the window's drawing, the one copy of
   * that every such tab shows, so that they draw in step (startDrawing); when it shows Claude's splash, the splash
   * breathing, one file every such tab shows (src/splashIcon.js); otherwise VS Code's own spinner. Asked again while a
   * tab draws, it keeps that drawing: none starts over.
   */
  panelIcon(s, e) {
    const all = this.companyIcons();
    const own = all[s.kind] && (s.kind !== 'claude' || s.gateway) ? all : {};   // the marks this tab shows
    const draws = !!(e && s.busy && all.working && own[s.kind]);
    if (draws && this.drawing.tabs.has(e)) return drawnIcon(this.drawing.pair);
    this.stopDrawing(e);
    if (draws && this.startDrawing(e, all.working)) return drawnIcon(this.drawing.pair);
    if (!s.busy) return tabIcon(s.kind, own);
    const breathing = s.kind === 'claude' && !own.claude ? this.splashIcons.file(vendorGlyphFile('claude')) : null;
    return breathing ? vscode.Uri.file(breathing) : new vscode.ThemeIcon('loading~spin');
  }

  /**
   * Tab `e` starts drawing. VS Code runs one animation for each file, shared by every tab showing it, and a new file's
   * starts from the beginning: so every tab drawing is given a new copy of the working icon (src/workingIcon.js), and
   * they all start over with `e`, the first letter first, and stay in step (Sean, 2026-12-01: "the animation is not
   * synchronized between multiple of them. synchronize them"). The copy before is removed. False when no copy could
   * be made: `e` then spins.
   */
  startDrawing(e, working) {
    const pair = this.workingIcons.copy(working);
    if (!pair) return false;
    const before = this.drawing.pair;
    this.drawing.pair = pair;
    for (const o of this.drawing.tabs) o.panel.iconPath = drawnIcon(pair);
    this.drawing.tabs.add(e);
    this.workingIcons.drop(before);
    return true;
  }

  /** Tab `e` stops drawing (done, closed, or showing another icon); the copy goes once no tab draws. */
  stopDrawing(e) {
    if (!e || !this.drawing.tabs.delete(e) || this.drawing.tabs.size) return;
    this.workingIcons.drop(this.drawing.pair);
    this.drawing.pair = null;
  }

  openPanel(s, { preserveFocus } = {}) {
    if (this.panels.has(s.id)) { this.panels.get(s.id).panel.reveal(undefined, !!preserveFocus); return; }
    // a tab of its own may be waiting, without a page: the new tab takes its place, so the session has one tab
    const old = this.waitingTabs().find((t) => tabName(t.label) === s.title);
    if (old && vscode.window.tabGroups.close) Promise.resolve(vscode.window.tabGroups.close(old, true)).catch(() => { /* it went by itself */ });
    const panel = vscode.window.createWebviewPanel(PANEL_TYPE, this.panelTitle(s), { viewColumn: this.column(), preserveFocus: !!preserveFocus }, { enableScripts: true, retainContextWhenHidden: true });
    this.attachPanel(s, panel);
  }

  attachPanel(s, panel) {
    const entry = { panel, ready: false, spinning: !!s.busy, gw: !!s.gateway };
    this.panels.set(s.id, entry);
    s.paneled = true;
    panel.title = this.panelTitle(s);
    const icon = this.panelIcon(s, entry); if (icon) panel.iconPath = icon;
    this.mount(panel.webview);
    panel.webview.onDidReceiveMessage((msg) => this.onMessage(msg, s.id));
    panel.onDidChangeViewState(() => { if (panel.active) this.lockGroup(panel); if (panel.visible) this.refreshTicketProjects(); if (panel.visible && s.attention && !s.pending.size) { s.attention = false; this.sendTabs(); } this.syncBudget(); });
    if (panel.active) setImmediate(() => { if (panel.active && this.panels.get(s.id) === entry) this.lockGroup(panel); });
    // closing the editor tab closes the session, unless the tab is going away for another reason (a move, or shutdown)
    panel.onDidDispose(() => {
      this.stopDrawing(entry);   // the tab is gone: it draws no more, and the drawing's copy goes with the last one
      if (this.panels.get(s.id) !== entry) return;
      this.panels.delete(s.id);
      if (!this.closing && this.get(s.id) && s.location === 'editor') this.closeSession(s.id);
    });
    this.persist();
  }

  /** VS Code restoring an editor tab after a reload. The page remembers which session it showed. */
  deserializeWebviewPanel(panel, state) {
    const s = state && state.sid ? this.get(state.sid) : null;
    if (!s || s.location !== 'editor' || this.panels.has(s.id)) { panel.dispose(); return Promise.resolve(); }   // the session is gone, moved, or already has a tab
    this.attachPanel(s, panel);
    return Promise.resolve();
  }

  surface(s) { if (!s) return null; if (s.location === 'editor') { const e = this.panels.get(s.id); return e ? { webview: e.panel.webview, ready: e.ready } : null; } return this.sidebar.view ? { webview: this.sidebar.view.webview, ready: this.sidebar.ready } : null; }
  isVisible(s) { if (s.location === 'editor') { const e = this.panels.get(s.id); return !!(e && e.panel.visible); } return this.activeId === s.id && !!(this.sidebar.view && this.sidebar.view.visible !== false); }

  /**
   * The composer's secret check (note 110), as the pages need it: on or off, the user's ignore expressions that compile
   * (the others are noted in the tabs), and the hashes of values the user said are not secrets. The commands that the
   * check asks about (note 112) are read the same way. Both lists are read for a folder when one is given (their scope
   * is resource: a folder's own .vscode/settings.json decides for the tabs working in it), else as the window sees
   * them. `invalid` holds each expression that does not compile, with the setting it is in. The hashes are the same
   * everywhere.
   */
  secretConfig(folder) {
    let get = cfg;
    if (folder) { try { const c = vscode.workspace.getConfiguration('agents', folder.uri); get = (k) => c.get(k); } catch (_) { /* the window's value */ } }
    const invalid = [], list = (name) => this.validExpressions(get('secretCheck.' + name), name, invalid);
    const allowed = this.context.globalState.get(SECRET_ALLOWED_KEY);
    return { enabled: get('secretCheck.enabled') !== false, ignore: list('ignore'), commands: list('commands'), invalid, allowed: Array.isArray(allowed) ? allowed : [] };
  }
  /** The expressions in `raw` that compile; the others go to `invalid`, with the name of the setting. */
  validExpressions(raw, setting, invalid) {
    const ok = [];
    for (const x of Array.isArray(raw) ? raw : []) {
      if (typeof x !== 'string' || !x) continue;
      try { new RegExp(x); ok.push(x); } catch (_) { invalid.push({ setting, text: x }); }
    }
    return ok;
  }
  /** What the program that checks tool output needs for a tab: its folder's values, as the page's check has them. */
  toolCheckConfig(s) {
    const { enabled, ignore, commands, allowed } = this.secretConfig(this.sessionFolder(s));
    return { enabled, ignore, commands, allowed };
  }
  /**
   * Keep what Claude Code runs outside the tabs current (note 112): the program, its settings and the entries in
   * ~/.claude/settings.json. check.json holds the user's own values (the global setting, else the default), as it
   * serves every window and Claude Code run outside them all; each of this window's folders has a file of its own with
   * the values the folder sets, else its workspace (none: no key, so the user's apply). A failure goes to the trace; a
   * settings file that cannot be changed is said once per activation.
   */
  secretFiles({ platform } = {}) {
    if ((platform || process.platform) === 'win32') return;
    const attempt = (what, f) => { try { return f(); } catch (e) { this.trace(`secret check files: ${what}: ${(e && e.message) || e}`); return null; } };
    // inside the guard too: a throw here (a file missing, no home folder to be found) must not escape activate()
    const where = attempt('paths', () => { const I = require('./secretHookInstall'); return { I, ...I.paths() }; });
    if (where === null) return;
    const { I, dir, file } = where;
    const user = (key, dflt) => { try { const v = vscode.workspace.getConfiguration('agents').inspect(key).globalValue; return v === undefined ? dflt : v; } catch (_) { return dflt; } };
    const skip = [];
    const own = (f) => {
      const out = { path: f.uri.fsPath };
      for (const key of ['enabled', 'ignore', 'commands']) {
        let i = {};
        try { i = vscode.workspace.getConfiguration('agents', f.uri).inspect('secretCheck.' + key) || {}; } catch (_) { /* not set */ }
        const v = i.workspaceFolderValue !== undefined ? i.workspaceFolderValue : i.workspaceValue;
        if (v !== undefined) out[key] = key === 'enabled' ? v !== false : this.validExpressions(v, key, skip);
      }
      return out;
    };
    const folders = (vscode.workspace.workspaceFolders || []).map(own);
    const data = {
      extension: this.context.extensionPath || this.root,
      enabled: user('secretCheck.enabled', true) !== false,
      ignore: this.validExpressions(user('secretCheck.ignore', []), 'ignore', skip),
      commands: this.validExpressions(user('secretCheck.commands', []), 'commands', skip),
      allowed: this.secretConfig().allowed,
    };
    if (attempt('program', () => I.installProgram({ dir, srcDir: __dirname })) === null) return;
    attempt('check.json', () => I.writeCheck(dir, data, folders));
    const r = attempt('entries', () => I.installEntries({ file, node: process.execPath, dir }));
    if (r && !r.ok) {
      this.trace(`secret check files: entries: ${r.error}`);
      if (!this.secretFilesSaid) {
        this.secretFilesSaid = true;
        const path = require('path'), home = path.resolve(process.env.HOME || require('os').homedir());   // as paths() reads it
        const shown = file.startsWith(home + path.sep) ? '~' + file.slice(home.length) : file;
        const why = { link: 'is a link', readOnly: 'is read-only', unreadable: "couldn't be read" }[r.reason] || "isn't plain JSON";
        vscode.window.showInformationMessage(`${shown} ${why}, so Agentic Works didn't add the secret check there: Claude Code outside the Agents tabs runs without it.`);
      }
    }
  }
  /** The workspace folder a tab works in: the innermost one holding its working directory, or null (none, or outside them all). */
  sessionFolder(s) {
    const path = require('path'), dir = s && s.workdir();
    let best = null;
    if (!dir) return null;
    for (const f of vscode.workspace.workspaceFolders || []) {
      const rel = path.relative(f.uri.fsPath, dir);
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
      if (!best || f.uri.fsPath.length > best.uri.fsPath.length) best = f;
    }
    return best;
  }
  /** The window's value at the top, for a tab the page has not been told of; each tab's own, from its folder, in perTab. */
  secretMessage() {
    const c = this.secretConfig(), perTab = {};
    for (const s of this.sessions) { const t = this.secretConfig(this.sessionFolder(s)); perTab[s.id] = { enabled: t.enabled, ignore: t.ignore }; }
    return { type: 'secretCheck', enabled: c.enabled, ignore: c.ignore, allowed: c.allowed, perTab };
  }
  /** An expression in agents.secretCheck.ignore or .commands that does not compile: said once in a tab, and again only if the list changes. */
  secretNote(s) {
    const { invalid } = this.secretConfig(this.sessionFolder(s)), key = JSON.stringify(invalid);
    if (!invalid.length || s.secretNoted === key) return;
    s.secretNoted = key;
    for (const setting of ['ignore', 'commands']) {
      const bad = invalid.filter((x) => x.setting === setting);
      if (bad.length) s.post({ kind: 'note', level: 'warn', text: `The secret check skips ${bad.length === 1 ? 'an expression' : 'expressions'} in agents.secretCheck.${setting} that ${bad.length === 1 ? 'is' : 'are'} not valid: ${bad.map((x) => JSON.stringify(x.text)).join(', ')}.` });
    }
  }
  secretChanged() { this.raw(this.secretMessage()); for (const s of this.sessions) this.secretNote(s); this.secretFiles(); }
  /**
   * Turn the secret check on or off for one folder, in that folder's own settings: the WorkspaceFolder target, as
   * codebase search's per-folder switch does; in a window of one folder, the Workspace target (the same file). The folder
   * is the tab's (the active one's when no tab is given); when that is not clear, the user picks one.
   * @returns {Promise<boolean>} whether it was written
   */
  async secretFolder(on, s) {
    const folders = vscode.workspace.workspaceFolders || [];
    const what = `the secret check ${on ? 'on' : 'off'}`;
    if (!folders.length) { vscode.window.showInformationMessage(`Perch: there is no folder open to turn ${what} for; set agents.secretCheck.enabled in your settings.`); return false; }
    const name = (f) => require('path').basename(f.uri.fsPath) || f.uri.fsPath;
    let f = this.sessionFolder(s === undefined ? this.active() : s);
    if (!f && folders.length === 1) f = folders[0];
    if (!f) {
      const pick = await vscode.window.showQuickPick(folders.map((x) => ({ label: name(x), description: x.uri.fsPath, folder: x })), { placeHolder: `Turn ${what} for which folder?` });
      if (!pick) return false;
      f = pick.folder;
    }
    const single = folders.length === 1 && !vscode.workspace.workspaceFile;
    try { await vscode.workspace.getConfiguration('agents', f.uri).update('secretCheck.enabled', !!on, single ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.WorkspaceFolder); }
    catch (err) { vscode.window.showErrorMessage(`Perch: the setting for ${name(f)} could not be written: ${String((err && err.message) || err)}`); return false; }
    vscode.window.showInformationMessage(`Perch: the secret check is ${on ? 'on' : 'off'} for ${name(f)}.`);
    return true;
  }
  /** The hashes a secret note offers as Not a secret, in memory only, by the note's id: the newest 200 notes' (not in the note, the history or any file). */
  keepHashes(nid, hashes) {
    this.secretHashes = this.secretHashes || new Map();
    this.secretHashes.set(nid, hashes);
    while (this.secretHashes.size > 200) this.secretHashes.delete(this.secretHashes.keys().next().value);
  }
  /** A secret note's buttons (Not a secret, Why?); an old note's are pressed again, or after a reload, with nothing to act on. */
  secretAction(s, action) {
    const [, which, nid, named] = /^(secretNotSecret|secretWhy):(secret-[0-9a-f]+)(?::([a-z-]+(?:,[a-z-]+)*))?$/.exec(action) || [];
    if (!s || !which) return;
    if (which === 'secretNotSecret') {
      const hashes = this.secretHashes && this.secretHashes.get(nid);
      if (!hashes) { s.post({ kind: 'note', text: 'The secret check no longer has what it needs to remember that value. Choose Not a secret on the next note that names it.' }); return; }
      this.secretAllow(hashes);
      return;
    }
    const note = s.history.find((e) => e.kind === 'note' && e.nid === nid);
    const rules = note && Array.isArray(note.rules) ? note.rules : named ? named.split(',') : [];   // the ids ride in the button's id too: a window reloaded has no note to read them from
    const lines = rules.map((id) => SECRET_RULES.find((r) => r.id === id)).filter(Boolean).map((r) => `${r.name}: ${r.description}`);
    s.post({ kind: 'note', text: lines.length ? lines.join('\n') : 'No rule is named for this note: the secret check could not look at that output.' });
  }
  /** Remember values the user said are not secrets, by their SHA-256: a hash or a list, all added, then said and written once. */
  async secretAllow(hashes) {
    const list = this.secretConfig().allowed, add = [];
    for (const x of Array.isArray(hashes) ? hashes : [hashes]) {
      const h = typeof x === 'string' ? x.toLowerCase() : '';
      if (/^[0-9a-f]{64}$/.test(h) && !list.includes(h) && !add.includes(h)) add.push(h);   // a hash and nothing else, so no value can be stored by mistake
    }
    if (!add.length) return;
    await this.context.globalState.update(SECRET_ALLOWED_KEY, list.concat(add));
    this.raw(this.secretMessage());
    this.secretFiles();
  }
  async clearSecretExceptions() {
    await this.context.globalState.update(SECRET_ALLOWED_KEY, []);
    this.raw(this.secretMessage());
    this.secretFiles();
    vscode.window.showInformationMessage('Perch: the secret check has forgotten every value you said was not a secret.');
  }

  /** To every page: things that are not about one session. */
  raw(msg) {
    if (this.sidebar.ready && this.sidebar.view) this.sidebar.view.webview.postMessage(msg);
    for (const e of this.panels.values()) if (e.ready) e.panel.webview.postMessage(msg);
  }
  sendEvent(sid, ev) { const f = this.surface(this.get(sid)); if (f && f.ready) f.webview.postMessage({ type: 'event', sid, ev }); }
  sendTabs() {
    const file = this.gateway(), gw = this.gatewayInfo(file); this.syncGatewayContext(); this.syncSessionContext(); this.syncBudget(file);
    const side = this.sidebar.ready && this.sidebar.view;
    if (side) side.webview.postMessage({ type: 'tabs', tabs: this.sessions.filter((s) => s.location === 'sidebar').map((s) => this.pageTab(s, null, side.webview)), active: this.activeId, gateway: gw });
    for (const [sid, e] of this.panels) {
      const s = this.get(sid); if (!s) continue;
      const title = this.panelTitle(s); if (e.panel.title !== title) e.panel.title = title;
      // only when busy changes, or the tab goes on or off the gateway (a Claude tab shows the company's mark only there)
      if (e.spinning !== !!s.busy || e.gw !== !!s.gateway) { e.spinning = !!s.busy; e.gw = !!s.gateway; e.panel.iconPath = this.panelIcon(s, e); }
    }
    // the pages after every icon: a tab that starts drawing gives every drawing tab a new copy, the one before removed
    // (startDrawing), and each page's working line is told of the copy its tab shows
    for (const [sid, e] of this.panels) {
      const s = this.get(sid);
      if (s && e.ready) e.panel.webview.postMessage({ type: 'tabs', tabs: [this.pageTab(s, e, e.panel.webview)], active: sid, single: true, gateway: gw });
    }
  }
  /**
   * A tab as its page is told of it: with workIcon, the files the head of its working line shows in place of the spinner
   * as the page may load them, { light, dark }, or null for the spinner (workingFiles).
   */
  pageTab(s, e, webview) {
    const t = s.toTab(), f = this.workingFiles(s, e), uri = (p) => webview.asWebviewUri(vscode.Uri.file(p)).toString();
    t.workIcon = f ? { light: uri(f.light), dark: uri(f.dark) } : null;
    return t;
  }
  /**
   * What the head of a working tab's line shows (Sean, 2026-12-02: "do not show ... the spinner, replace with the
   * animated claude or [company's] icons"): the files its editor tab shows while it works (panelIcon), the window's
   * drawing or Claude's splash breathing, { light, dark }; in the sidebar, which has no editor tab to draw in step with,
   * the company's working icon itself. Null for the spinner: a tab not working, or one whose editor tab spins.
   */
  workingFiles(s, e) {
    if (!s.busy) return null;
    const all = this.companyIcons();
    const own = all[s.kind] && (s.kind !== 'claude' || s.gateway) ? all : {};   // the marks this tab shows
    if (all.working && own[s.kind]) return !e ? all.working : this.drawing.tabs.has(e) ? this.drawing.pair : null;
    if (s.kind !== 'claude' || own.claude) return null;
    const breathing = this.splashIcons.file(vendorGlyphFile('claude'));
    return breathing ? { light: breathing, dark: breathing } : null;
  }
  replay(s) {
    this.sendEvent(s.id, { kind: 'clear' });
    for (const ev of s.history) this.sendEvent(s.id, ev);
    this.sendEvent(s.id, { kind: 'busy', busy: s.busy });
    this.sendEvent(s.id, { kind: 'status', text: s.lastStatus });
    if (s.prefill) { this.sendEvent(s.id, { kind: 'fill', text: s.prefill }); s.prefill = ''; }
  }
  get(id) { return this.sessions.find((s) => s.id === id); }
  /** The session the user is looking at: the focused editor tab if there is one, otherwise the sidebar's active tab. */
  active() {
    for (const [sid, e] of this.panels) if (e.panel.active) return this.get(sid);
    return this.get(this.activeId) || null;
  }

  /** @param {string|null} from  the session id of the editor tab the message came from, or null for the sidebar */
  onMessage(msg, from) {
    const s = msg.sid ? this.get(msg.sid) : null;
    switch (msg.type) {
      case 'ready': {
        const mine = from ? this.sessions.filter((x) => x.id === from) : this.sessions.filter((x) => x.location === 'sidebar');
        if (from) { const e = this.panels.get(from); if (!e) return; e.ready = true; } else { this.sidebar.ready = true; this.sendPast(); }
        this.sendTabs();                 // no tabs are created for you: a fresh workspace starts empty
        const to = from ? this.panels.get(from).panel.webview : this.sidebar.view.webview;
        to.postMessage({ type: 'meter', meter: this.meter.state(), codex: this.meter.codexState() });
        to.postMessage({ type: 'budget', budget: this.budgetView() });   // the gateway budget, for a gateway tab's footer (note 204)
        for (const k of Object.keys(this.commands)) if (this.commands[k].length) to.postMessage({ type: 'commands', kind: k, list: this.commands[k] });
        if (this.ticketProjects.length) to.postMessage({ type: 'ticketProjects', projects: this.ticketProjects });
        if (this.confluenceSite) to.postMessage({ type: 'confluenceSite', url: this.confluenceSite });
        to.postMessage(this.secretMessage());
        this.loadCatalogs();
        for (const x of mine) { this.replay(x); this.voice.resend(x.id); }
        return;
      }
      case 'send': if (s) { this.secretNote(s); s.send(msg.text, msg.images); } return;
      case 'secretAllow': this.secretAllow(msg.hash); return;   // "Not a secret" in the page's secret check: its SHA-256, never the value
      case 'secretFolderOff': if (s) this.secretFolder(false, s).then((ok) => { if (!ok) this.raw(this.secretMessage()); }); return;   // "Off for this repo" in the page's secret check; the page sends the message itself, and is set right if nothing was written
      case 'stop': if (s) s.interrupt(); return;
      case 'permission': if (s) s.answerPermission(msg.id, msg.decision, msg.answers); return;
      case 'unqueue': if (s) s.unqueue(String(msg.qid || '')); return;
      case 'setMode': if (s) { s.setMode(msg.value); this.sendTabs(); } return;
      case 'setEffort': if (s) { s.setEffort(msg.value); this.sendTabs(); } return;
      case 'setModel': if (s) { s.setModel(msg.value); this.sendTabs(); } return;
      case 'attach': this.attach(msg.sid); return;
      case 'setIde': if (s) { s.setIde(msg.value); this.sendTabs(); } return;
      case 'switchVendor':           // the footer's vendor menu (note 202)
        if (s) this.trace(`the page asks: tab ${s.id.slice(0, 8)} "${s.title}" ${s.kind} → ${msg.kind}, model ${JSON.stringify(msg.model)}, effort ${JSON.stringify(msg.effort)}`);
        if (s && (msg.kind === 'claude' || msg.kind === 'codex')) this.continueIn(msg.kind, { sid: s.id, model: String(msg.model || ''), effort: typeof msg.effort === 'string' ? msg.effort : undefined });
        return;
      case 'setBackend': this.setBackend(s, msg.value); return;
      case 'meterRefresh': if (msg.vendor === 'codex') this.meter.refreshCodex(); else this.meter.poll(); return;
      case 'meterToggle': if (msg.vendor === 'codex') this.meter.toggleCodexBackend(); else this.meter.toggleBackend(); return;
      case 'codexBackend': this.meter.chooseCodexBackend(String(msg.value || '')); return;   // the footer's menu under a Codex tab: ChatGPT, an API key, or Bedrock
      case 'meterLogin': this.meter.login(); return;
      // a gateway tab's budget (note 204): the usage panel's refresh, sign in (the footer's or the panel's), and the company's
      // usage page, which the page asks for by name: it never sends a URL
      case 'budgetRefresh': this.budget.refresh(); return;
      case 'budgetSignIn': this.budget.signIn(); return;
      case 'usagePage': { const cg = this.companyGateway(); if (cg && cg.usagePage) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(cg.usagePage))).catch((e) => this.trace(`usage page: ${(e && e.message) || e}`)); return; }
      case 'voiceStart': if (s) this.voice.start(s.id); return;
      case 'voiceStop': if (s) this.voice.stop(s.id); return;
      case 'voiceCancel': this.voice.cancel(); return;
      case 'activate': this.activate(msg.sid); return;
      case 'new': this.addSession(msg.kind, msg.gateway === undefined ? {} : { gateway: !!msg.gateway }); return;   // no flag: the default for new tabs decides
      case 'close': this.closeSession(msg.sid); return;
      case 'rename': if (s) this.renameTab(s.id); return;
      case 'open': this.openTarget(msg.target); return;
      case 'copy': vscode.env.clipboard.writeText(String(msg.text || '')); return;
      case 'openPage': this.openPage(msg.url); return;   // a link to a page of jay's Confluence site
      case 'openTicket': this.openTicket(msg.key); return;   // a Jira ticket key in a message, a link for a project jay knows
      case 'noteAction':             // a button under a note: the gateway file, or this tab off the gateway. Old notes keep their buttons, so each is safe to press again
        if (typeof msg.action === 'string' && /^secret(NotSecret|Why):/.test(msg.action)) this.secretAction(s, msg.action);   // the secret check's notes (note 112)
        else if (msg.action === 'gatewayFile') this.openGatewayFile();
        else if (msg.action === 'gatewayLeave') { if (s && s.gateway) s.setGateway(false); }
        else if (msg.action === 'gatewayKey') vscode.commands.executeCommand('perch.connectClaude');   // the gateway panel, where Get a key is
        // the ways into Claude and Codex. A button may be an old note's: each acts only on what still applies
        else if (msg.action === 'claudeSettings') this.openSettingsFile();
        else if (msg.action === 'handoffPreview') this.previewHandoff(s);   // what the next message carries after a switch (note 202)
        else if (msg.action === 'claudeSubscription') { if (s && s.own) s.setBackendChoice('subscription'); else if (this.meter.backend() === 'api') this.meter.toggleBackend(); }
        else if (msg.action === 'claudeApi') { if (s && s.own) s.setBackendChoice('api'); else if (this.meter.backend() !== 'api') this.meter.toggleBackend(); }
        else if (msg.action === 'claudeLogin') this.claudeLogin('Log In');
        else if (msg.action === 'claudeRelogin') { if (this.meter.backend() !== 'api' || (s && s.own === 'subscription')) this.claudeSignIn(); }   // the login Claude Code refused: sign in, though a login file is there
        else if (msg.action === 'codexChatgpt') { if (this.meter.codexBackend() !== 'chatgpt') this.meter.chooseCodexBackend('chatgpt'); }
        else if (msg.action === 'codexLogin' || msg.action === 'codexDevice') this.codexSignIn({ device: msg.action === 'codexDevice' }, 'Perch: Codex is logged in. Send your message again.');
        return;
      case 'openExternal': { const u = String(msg.url || ''); if (/^https:\/\/(chatgpt\.com|platform\.openai\.com|claude\.ai|console\.anthropic\.com)\//.test(u)) vscode.env.openExternal(vscode.Uri.parse(u)); return; }   // the vendors' own pages, nothing else
      case 'history': this.pickSession(); return;
      case 'pastRefresh': this.sendPast(); return;
      case 'openSettings': Promise.resolve().then(() => vscode.commands.executeCommand('agenticWorks.openSettings')).catch(() => { /* Perch on its own: no Agentic Works to answer */ }); return;
      case 'explorerTab': if (EXPLORER_TABS.includes(msg.tab)) this.context.globalState.update(EXPLORER_TAB_KEY, msg.tab); return;   // the tab the explorer shows, for next time
      case 'renamePast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) this.renamePast(p).then(() => this.sendPast()); return; }
      case 'forkPast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) this.forkPast(p); return; }
      case 'openPast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) { this.resumeSession(p); this.sendPast(); } return; }
      case 'subagentUsage': this.subagentUsage(s); return;
      case 'indexStatus': this.indexStatus(s); return;
      case 'searchToggle': this.toggleSearch(true).then(() => this.indexStatus(s), () => this.indexStatus(s)); return;
      case 'searchFolder': this.searchFolder(s, msg.root, msg.on); return;
      default: return;
    }
  }

  /**
   * A tab's session, thread by thread, for the table the footer's "sub-agents" opens: the main thread and every
   * sub-agent it started, each with its model, turns and tokens from its own file (sessionStore.sessionUsage for Codex,
   * claudeSessionUsage for Claude), and what those would cost at list prices, from the table the gateway's turns are
   * priced with. Nothing is billed per token on a plan; the figures still say where the work went.
   */
  async subagentUsage(s) {
    if (!s) return;
    const say = (o) => { const f = this.surface(s); if (f && f.ready) f.webview.postMessage(Object.assign({ type: 'subagentUsage', sid: s.id, at: Date.now(), kind: s.kind }, o)); };
    const vendor = s.kind === 'claude' ? 'Claude' : 'Codex';
    if (!s.agentSessionId) { say({ error: `This tab has no ${vendor} session yet. Its table can be read once its first turn has started.` }); return; }
    const home = codexAuth.codexHome();
    // the list prices: a table read before serves at once (an old one is fetched again behind it); with none yet, the fetch
    // is waited for a few seconds at most, and the table is unpriced until it lands
    const loading = this.prices.load();
    if (!this.prices.loaded) await Promise.race([loading, new Promise((r) => { const t = setTimeout(r, 5000); if (t.unref) t.unref(); })]);
    let u;
    try { u = s.kind === 'claude' ? await claudeSessionUsage(s.agentSessionId) : await sessionUsage(s.agentSessionId, { home }); }
    catch (err) { say({ error: 'Could not read this session\'s files: ' + String((err && err.message) || err) }); return; }
    if (!u) { say({ error: 'This session\'s file was not found under ' + (s.kind === 'claude' ? require('path').join(process.env.CLAUDE_CONFIG_DIR || require('path').join(require('os').homedir(), '.claude'), 'projects') : require('path').join(home, 'sessions')) + '.' }); return; }
    // each model's share of a thread at that model's rates; a thread with a model the table does not price is not priced
    const priced = (row) => {
      let cost = 0; const unpriced = [];
      for (const x of row.spent || []) {
        if (!(x.input || x.output)) continue;
        const rate = x.model ? this.prices.rateFor(x.model) : null;
        if (!rate) { const m = x.model || 'no model named'; if (!unpriced.includes(m)) unpriced.push(m); continue; }
        cost += Prices.costOf(rate, { input: Math.max(0, x.input - x.cached - x.write), cache_write: x.write, cache_read: x.cached, output: x.output });
      }
      const out = Object.assign({}, row, unpriced.length ? { cost: null, unpriced } : { cost });
      delete out.spent;
      return out;
    };
    say({ main: priced(u.main), subagents: u.subagents.map(priced), prices: this.prices.loaded, backend: s.kind === 'claude' ? (s.backend || this.meter.backend()) : this.meter.codexBackend() });
  }

  /**
   * The codebase search index of this workspace, folder by folder, for the panel the footer's "index" opens: every folder
   * with its setting (the panel's switches), and what its index holds, read from the indexes' files by the server's
   * --status (src/codeIndex.js), on or off (an index built before a folder was turned off is still there), so a build in
   * progress shows its counts growing. Nothing is built here.
   */
  async indexStatus(s) {
    if (!s) return;
    const say = (o) => { const f = this.surface(s); if (f && f.ready) f.webview.postMessage(Object.assign({ type: 'indexStatus', sid: s.id, at: Date.now() }, o)); };
    const folders = this.searchFolders(), base = { on: this.searchOn(), folders };
    if (!folders.length) { say(Object.assign(base, { why: 'No folder is open in this window: nothing to search.' })); return; }
    if (!this.searchUsable) await this.probeSearch();
    base.usable = this.searchUsable;
    if (!this.searchUsable) { say(Object.assign(base, { why: 'No Python here can run codebase search (3.8 or newer, with SQLite FTS5): set agents.codebaseIndex.python.' })); return; }
    try {
      const st = await this.codeIndex.status(folders.map((f) => f.root)), by = new Map((st.folders || []).map((f) => [f.root, f]));
      say(Object.assign(base, { meaning: st.meaning, folders: folders.map((f) => Object.assign({}, by.get(f.root) || {}, f)) }));
    } catch (err) { say(Object.assign(base, { error: 'The indexes could not be read: ' + String((err && err.message) || err) })); }
  }

  // ---- session management
  /** @param {object} [o]  `resume` opens the tab on a session the agent has already recorded, under the name it has there;
   *  `gateway` puts a Claude tab on the gateway; `dir` runs its agent in that folder rather than the window's; `note` opens
   *  its transcript with a line of perch's own */
  addSession(kind, { fill, location, resume, title, gateway, dir, note } = {}) {
    if (kind !== 'claude' && kind !== 'codex') return null;
    let own;
    // Connect Claude's choice first: new Claude tabs run on it, until a tab's footer picks a backend
    const chosen = gateway === undefined && kind === 'claude' && !resume ? Connections.newTabBackend(this.context.globalState.get(Connections.CONNECTION_KEY)) : null;
    if (chosen) { gateway = chosen.gateway; own = chosen.own; }
    if (gateway === undefined && kind === 'claude' && !resume) {
      const remembered = this.context.globalState.get(GATEWAY_DEFAULT_KEY);   // where the last Claude tab was put; undefined until a backend is first chosen
      gateway = remembered === undefined ? cfg('claude.defaultBackend') === 'gateway' : remembered === true;
    }
    const vendor = kind === 'claude' ? 'Claude' : 'Codex';
    // a machine where Codex's sandbox cannot start (codexNoSandbox): new Codex tabs run without one, and say so
    const mode = kind === 'codex' && this.codexUnsandboxedHere() ? 'danger-full-access' : undefined;
    const s = new Session(this, resume
      ? { kind, title: cleanTitle(title) || `${vendor} ${String(resume).slice(0, 8)}`, titled: true, resume, mode, location: location || this.where(), gateway, dir }
      : { kind, title: `${vendor} ${++this.counters[kind]}`, mode, location: location || this.where(), gateway, own, dir });
    this.sessions.push(s);
    this.raw(this.secretMessage());   // the pages hear the new tab's own secret check (its folder's setting)
    if (mode) s.history.push({ kind: 'note', text: `Codex runs without a sandbox on ${require('os').hostname()}: the kernel forbids the user namespaces its sandbox needs.` });
    if (note) s.history.unshift({ kind: 'note', text: note });   // ahead of the resumed transcript, which loads in place of its own note
    if (fill) s.prefill = fill;
    if (s.location === 'editor') { this.openPanel(s); this.sendTabs(); return s; }     // its page asks for the replay when it is ready
    this.activeId = s.id;
    this.persist();
    this.sendTabs();
    this.replay(s);
    return s;
  }

  /** The kinds of tab on offer: one of each agent. A Claude tab moves onto the gateway from its backend menu. */
  freshKinds() {
    const list = [{ kind: 'claude', label: 'Claude', tab: 'Claude tab', description: 'New Claude Code tab' }];
    list.push({ kind: 'codex', label: 'Codex', tab: 'Codex tab', description: 'New Codex tab' });
    return list;
  }

  async pickNew() {
    const pick = await vscode.window.showQuickPick(this.freshKinds().map((k) => ({ label: k.label, description: k.description, kind: k.kind, gateway: k.gateway })), { placeHolder: 'New Perch tab' });
    return pick ? this.addSession(pick.kind, { gateway: pick.gateway }) : null;
  }

  closeSession(id) {
    const i = this.sessions.findIndex((s) => s.id === id);
    if (i < 0) return;
    const s = this.sessions[i];
    this.voice.closed(id);
    ItemChats.release(s.claimFile); s.claimFile = '';   // closed before its session id came: the next click makes the item's chat again
    s.dispose();
    try { Handoff.removeHandoffs(id); } catch (_) { /* nothing written */ }
    this.sessions.splice(i, 1);
    const e = this.panels.get(id);
    if (e) { this.panels.delete(id); e.panel.dispose(); }
    if (this.activeId === id) { const side = this.sessions.filter((x) => x.location === 'sidebar'); const at = this.sessions.slice(0, i).filter((x) => x.location === 'sidebar').length; const next = side[Math.min(at, side.length - 1)]; this.activeId = next ? next.id : null; }
    if (!this.sessions.length) this.counters = { claude: 0, codex: 0 };   // nothing open, nothing to collide with: numbering starts over
    this.persist();
    this.sendTabs();
  }

  /** A link in an answer that names a file, as `path`, `path#L12`, `path#L12-L20`, or `path:12`. It is looked for in every workspace folder. */
  async openTarget(target) {
    const fs = require('fs'), path = require('path');
    const m = /^(.*?)(?:#L(\d+)(?:-L?(\d+))?|:(\d+)(?::\d+)?)?$/.exec(String(target || '').replace(/^file:\/\//, ''));
    let file = m[1]; try { file = decodeURIComponent(file); } catch (_) { /* it is not encoded */ }
    if (!file) return;
    const from = Number(m[2] || m[4]) || 0, to = Math.max(from, Number(m[3]) || 0);
    const roots = [...new Set([...(vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath), cwd()])];
    const hit = (path.isAbsolute(file) ? [file] : roots.map((r) => path.join(r, file))).find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } });
    if (!hit) { vscode.window.showWarningMessage(`Perch: ${file} is not a file in this workspace.`); return; }
    try {
      // beside the sessions, not among them: in the first group that is not theirs
      const other = ((vscode.window.tabGroups && vscode.window.tabGroups.all) || []).find((g) => !(g.tabs || []).some(isPerchTab));
      const viewColumn = other ? other.viewColumn : vscode.ViewColumn.Beside;
      // an image or a PDF is not text, which openTextDocument refuses: VS Code opens it as the Explorer would
      if (BINARY_VIEW.test(hit)) { await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(hit), { viewColumn }); return; }
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(hit));
      await vscode.window.showTextDocument(doc, Object.assign({ viewColumn }, from ? { selection: new vscode.Range(from - 1, 0, to - 1, 0) } : {}));
    } catch (e) { vscode.window.showWarningMessage(`Perch: ${file} could not be opened. ${e.message}`); }
  }

  // ---- names, and the sessions of the past
  /**
   * Name a tab. The name also goes into the agent's own record of the session, so every client shows the same one.
   * @returns {Promise<boolean>} false if there was no name to give
   */
  async setTitle(s, title) {
    const name = cleanTitle(title);
    if (!s || !name) return false;
    s.title = name; s.titled = true; s.unsaved = true; s.named = true;
    this.persist();
    this.sendTabs();
    await this.saveName(s);
    return true;
  }

  /**
   * A tab the user has not named shows the title its agent's record has: Claude Code titles a session itself as the
   * conversation goes on, and the sessions list reads those titles, so a tab still showing the start of its first message
   * could not be found in the list by name. Looked up when a turn ends; the list does the same for every open tab.
   *
   * A named tab's record is looked at too. The Agent SDK looks for a session's name only in the first and last 64 KB of
   * its transcript (and a sidecar its renameSession does not write), so a name written once, from outside the process,
   * is lost as the chat grows, and every list shows the last prompt instead (Sean, 2026-11-29: the "works" tab). A record
   * that no longer has a user's name is given the tab's again; one named elsewhere since (Claude Code's /rename) is left.
   * A name holding a tab's IDE context block is not a user's (claudeTitle): a /rename sent with the block made the block
   * the name (Sean, 2026-12-01: the "tenant isolation" tab), and such a record is given the tab's name again.
   */
  async syncTitle(s) {
    if (!s || s.kind !== 'claude' || s.unsaved || !s.agentSessionId) return;
    let t = null;
    try { t = await titleOf(s.kind, s.agentSessionId, { dir: s.workdir() }); } catch (_) { return; }
    if (!s.named) { this.adoptTitle(s, t); return; }
    if (!t || t.named || s.disposed) return;
    try { await this.writeName(s, { kind: s.kind, id: s.agentSessionId }); }
    catch (e) { this.trace(`the name of tab "${s.title}" could not be written to its record again: ${(e && e.message) || e}`); }
  }

  /**
   * Give one of a tab's records the tab's name. The record of the tab's running Claude process is named through that
   * process (ClaudeAgent.rename): a running process keeps its session's name and writes it to the transcript again after
   * every turn, so a name written to the file from outside lasted only until the next turn (Sean, 2026-11-29: a fork
   * renamed works2 was its old name again a turn later). Any other record, or one whose process cannot take it, is
   * written to from outside, and a process started on it later starts with that name. Throws if that write fails.
   */
  async writeName(s, r) {
    const agent = s.agent;
    if (agent && typeof agent.rename === 'function' && r.kind === s.kind && r.id === s.agentSessionId) {
      try { if (await agent.rename(s.title)) return; }
      catch (e) { this.trace(`tab "${s.title}": its process did not take the name (${(e && e.message) || e}), so it is written to the record`); }
    }
    await renameSession(r.kind, r.id, s.title, { dir: s.workdir() });
  }
  /** Give an open tab the title of its record, unless the name is the user's. @returns {boolean} whether it changed */
  adoptTitle(s, t) {
    if (!s || s.disposed || s.named || s.unsaved || !t || !t.title) return false;
    if (t.named) s.named = true;     // the record's name is one a user gave it
    if (t.title === s.title) return false;
    s.title = t.title; s.titled = true;
    this.sendTabs(); this.persist();
    return true;
  }

  /** Write a tab's name to its agent's record. A tab that has not had a turn has no record yet: this runs again when its first turn ends. */
  async saveName(s) {
    if (!s.unsaved || !s.agentSessionId) return;
    s.unsaved = false;                 // tried once: a record that cannot be written is not retried after every turn
    this.persist();
    // a tab that has been on both vendors has a record with each, and its name is written to every one (note 202)
    const records = []; for (const p of s.periods) if (p.resume && !records.some((r) => r.kind === p.kind && r.id === p.resume)) records.push({ kind: p.kind, id: p.resume });
    if (!records.some((r) => r.kind === s.kind && r.id === s.agentSessionId)) records.push({ kind: s.kind, id: s.agentSessionId });
    for (const r of records) {
      try { await this.writeName(s, r); }
      catch (e) { vscode.window.showWarningMessage(`Perch: this tab keeps its name, but ${r.kind === 'claude' ? 'Claude Code' : 'Codex'}'s record of the session could not be given it. ${e.message}`); }
    }
  }

  askName(current) {
    return vscode.window.showInputBox({ title: 'Rename session', value: current, prompt: 'The name is saved with the session, so it is the same wherever the session is listed.', validateInput: (v) => (cleanTitle(v) ? null : 'A name cannot be empty.') });
  }

  async renameTab(id) {
    const s = (id && this.get(id)) || this.active();
    if (!s) return;
    const name = await this.askName(s.title);
    if (name !== undefined) await this.setTitle(s, name);
  }

  /** Rename a session from the list, whether or not a tab is open on it. */
  async renamePast(past) {
    const name = cleanTitle(await this.askName(past.title));
    if (!name) return;
    const open = this.sessions.find((s) => s.kind === past.kind && s.agentSessionId === past.id);
    if (open) { await this.setTitle(open, name); return; }
    try { await renameSession(past.kind, past.id, name, { dir: cwd() }); }
    catch (e) { vscode.window.showErrorMessage(`Perch: the session could not be renamed. ${e.message}`); }
  }

  /**
   * Delete a past session, from the list: asked first, in a dialog that waits, since the agent's record of the conversation
   * is removed from this machine and cannot be brought back. A tab open on it is closed first: its agent would write the
   * record again.
   */
  async deletePast(past) {
    if (!past || !past.id) return;
    const vendor = past.kind === 'claude' ? 'Claude Code' : 'Codex';
    const open = this.sessions.find((s) => s.kind === past.kind && s.agentSessionId === past.id);
    const pick = await vscode.window.showWarningMessage(`Delete "${past.title}"?`, { modal: true, detail: `${vendor}'s record of this session is removed from this machine and cannot be brought back.${open ? ' Its tab is open and will be closed.' : ''}` }, 'Delete');
    if (pick !== 'Delete') return;
    let codex;
    if (past.kind === 'codex') { const prog = program('codex'); if (prog.from === 'none') { vscode.window.showErrorMessage('Perch: ' + MISSING.codex); return; } codex = prog.path || 'codex'; }
    if (open) this.closeSession(open.id);
    try { await deleteSession(past.kind, past.id, { dir: cwd(), codex }); }
    catch (e) { vscode.window.showErrorMessage(`Perch: the session could not be deleted. ${e.message}`); }
  }

  /** Open a tab on a past session, or go to the tab that is already open on it: two agents must not write one record. */
  /** The open tab a vendor's record belongs to: the one running it, else one that ran it before a switch (note 202). */
  owner(kind, id) { return this.sessions.find((s) => s.kind === kind && s.agentSessionId === id) || this.sessions.find((s) => s.periods.some((p) => p.kind === kind && p.resume === id)) || null; }

  resumeSession(past) {
    const open = this.owner(past.kind, past.id);   // a record a tab switched away from opens that tab, not a second one
    if (!open) return this.addSession(past.kind, { resume: past.id, title: past.title });
    this.activate(open.id);
    if (open.location === 'sidebar' && this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true);
    return open;
  }

  /** The list of past sessions of this folder, from both agents: type to search, choose one to open it, or rename it. */
  async pickSession() {
    const qp = vscode.window.createQuickPick();
    qp.title = 'Perch sessions'; qp.placeholder = 'Search sessions…'; qp.matchOnDescription = true; qp.busy = true;
    qp.onDidAccept(() => { const it = qp.selectedItems[0]; qp.hide(); if (it && it.fresh) this.addSession(it.fresh, { gateway: it.gateway }); else if (it) this.resumeSession(it.past); });
    // the box that asks for the name takes the list's place, so the list is opened again afterwards, with the new name in it
    qp.onDidTriggerItemButton(async (e) => { qp.hide(); if (e.button && e.button.tooltip === 'Delete session') await this.deletePast(e.item.past); else await this.renamePast(e.item.past); await this.pickSession(); });
    qp.onDidHide(() => qp.dispose());
    qp.show();
    const { sessions, failed } = await listSessions({ dir: cwd(), limit: 200 });
    const rename = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Rename session' }, del = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Delete session' };
    // a new tab is also a way in, so the list begins with one of each kind, whatever is typed
    const fresh = this.freshKinds().map((k) => ({ label: `$(add) New ${k.tab}`, fresh: k.kind, gateway: k.gateway, alwaysShow: true }));
    qp.items = fresh.concat(sessions.map((p) => {
      const open = this.owner(p.kind, p.id), running = !!open && open.kind === p.kind && open.agentSessionId === p.id;
      if (running) this.adoptTitle(open, p);   // an open tab and its row say the same name: the record's, unless the user named the tab
      const past = open && open.unsaved ? Object.assign({}, p, { title: open.title }) : p;
      return { label: past.title, description: [open && open.path() ? open.path().map((k) => VENDOR[k]).join(' → ') : p.kind === 'claude' ? 'Claude' : 'Codex', ago(p.updatedAt), open ? 'open' : ''].filter(Boolean).join(' · '), iconPath: tabIcon(p.kind, this.companyIcons()), buttons: [rename, del], past };
    }));
    const missing = failed.map((k) => (k === 'claude' ? 'Claude Code' : 'Codex')).join(' and ');
    if (!sessions.length) qp.placeholder = missing ? `The sessions of ${missing} could not be read` : 'No past sessions in this folder';
    else if (missing) qp.title = `Perch sessions · those of ${missing} could not be read`;
    qp.busy = false;
    return qp;
  }

  /**
   * The sidebar's list of past sessions, both agents', of this folder, and the skills Claude Code loads here (src/skills.js): what it shows when it holds no tab of its own, so the
   * Perch icon in the activity bar opens on the sessions to go back to. The rows are the Sessions command's; a click opens one
   * (openPast). Read when the sidebar is ready, comes into view, or asks again; only the latest read is sent.
   */
  async sendPast() {
    if (!this.sidebar.view || !this.sidebar.ready) return;
    const gen = this.pastGen = (this.pastGen || 0) + 1;
    let res; try { res = await listSessions({ dir: cwd(), limit: 200 }); } catch (_) { res = { sessions: [], failed: ['claude', 'codex'] }; }
    if (gen !== this.pastGen || !this.sidebar.view) return;
    this.pastByKey = new Map();
    const sessions = res.sessions.map((p) => {
      const key = p.kind + ':' + p.id, open = this.owner(p.kind, p.id);
      this.pastByKey.set(key, p);
      return { key, kind: p.kind, title: open && open.unsaved ? open.title : p.title, when: ago(p.updatedAt), open: !!open, file: p.file || '' };
    });
    // the explorer's other tabs: what Claude Code (and Codex, for MCP) load in this folder, read from their files
    const E = require('./explorer'), list = (f) => { try { return f({ dir: cwd() }) || []; } catch (_) { return []; } };
    const skills = list(E.listSkills), mcp = list(E.listMcp), agents = list(E.listAgents), commands = list(E.listCommands);
    // a Claude tab's process says how each of its MCP servers is (connected, failed, needs-auth…); Codex's entries are not its
    const live = this.sessions.find((x) => x.kind === 'claude' && x.agent && typeof x.agent.mcpStatus === 'function');
    if (live) {
      const said = await Promise.race([live.agent.mcpStatus(), new Promise((r) => setTimeout(() => r([]), 1500))]);
      const by = new Map((said || []).map((x) => [x.name, x.status]));
      for (const x of mcp) if (x.source !== 'codex' && by.has(x.name)) x.status = by.get(x.name);
      if (gen !== this.pastGen || !this.sidebar.view) return;
    }
    const tab = this.context.globalState.get(EXPLORER_TAB_KEY) || 'sessions';
    this.sidebar.view.webview.postMessage({ type: 'past', tab, skills, mcp, agents, commands, sessions, failed: res.failed || [] });
  }

  /**
   * A copy of a past session, opened in a tab of its own: to take the conversation somewhere else without the original seeing
   * it. Claude Code's whole conversation is copied (sessionStore.forkSession); the new tab has the settings of the tab open
   * on the original, if one is. Codex's SDK cannot fork, and that is said.
   */
  async forkPast(p) {
    let got;
    try { got = await forkSession(p.kind, p.id, { dir: cwd(), title: cleanTitle(p.title) + ' (fork)' }); }
    catch (err) { vscode.window.showErrorMessage('Perch: ' + String((err && err.message) || err)); return; }
    if (!got || !got.id) return;
    const from = this.owner(p.kind, p.id);
    const s = this.addSession(p.kind, { resume: got.id, title: got.title, gateway: from ? from.gateway : undefined });
    if (s && from) { s.model = from.model; s.effort = from.effort; s.mode = from.mode; s.own = from.own; this.persist(); this.sendTabs(); }
    this.sendPast();
  }

  /** The way back in when no tab is on screen: the tab last used, or the sessions list, which starts a new tab too. */
  open() {
    const s = this.get(this.activeId) || this.sessions[this.sessions.length - 1];
    if (!s) return this.pickSession();
    this.activate(s.id);
    if (s.location === 'sidebar' && this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true);
    return s;
  }

  /** Bring a tab to the front, wherever it lives. */
  activate(id) {
    const s = this.get(id);
    if (!s) return;
    if (s.location === 'editor') { this.openPanel(s); if (s.attention && !s.pending.size) { s.attention = false; this.sendTabs(); } return; }
    this.activeId = id;
    if (s.attention && !s.pending.size) s.attention = false;
    this.persist();
    this.sendTabs();
  }

  /** Move a tab between the sidebar and the editor area. The session, its agent, and its transcript are untouched. */
  move(id, location) {
    const s = this.get(id);
    if (!s || s.location === location || (location !== 'editor' && location !== 'sidebar')) return;
    if (location === 'editor') {
      s.location = 'editor';
      if (this.activeId === id) { const side = this.sessions.filter((x) => x.location === 'sidebar'); this.activeId = side[0] ? side[0].id : null; }
      this.openPanel(s);
    } else {
      const e = this.panels.get(id);
      s.location = 'sidebar'; s.paneled = false;
      if (e) { this.panels.delete(id); e.panel.dispose(); }
      this.activeId = id;
    }
    this.persist();
    this.sendTabs();
    if (location === 'sidebar') { this.replay(s); if (this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true); }
  }
  moveAll(location) { for (const s of this.sessions.slice()) this.move(s.id, location); }

  /** A tab went on with the other vendor: its editor tab's icon is that vendor's now, and the page's composer follows it. */
  vendorChanged(s) {
    const e = this.panels.get(s.id);
    if (e) { const icon = this.panelIcon(s, e); if (icon) e.panel.iconPath = icon; }
    this.sendTabs();
  }

  /**
   * Go on in the active tab with the other vendor (note 202): pick its model, see what it will read, then switch. The
   * conversation so far goes to it with the next message, as text: nothing is sent until the user sends.
   * @param {'claude'|'codex'} kind
   */
  async continueIn(kind, { sid, model, effort } = {}) {
    const s = sid ? this.get(sid) : this.active(), V = VENDOR[kind];
    if (!s) { vscode.window.showInformationMessage('Perch: no tab is active.'); return; }
    if (s.kind === kind) { vscode.window.showInformationMessage(`Perch: "${s.title}" is on ${V} already. Its model is chosen from the pill under the message box.`); return; }
    if (s.busy || s.pending.size) { vscode.window.showInformationMessage(`Perch: "${s.title}" is working. Switch once its turn has ended.`); return; }
    const cat = s.destinationCatalog(kind);
    const items = [{ label: 'default' + (cat && cat.defaultModel && cat.defaultModel.label ? ' · ' + cat.defaultModel.label : ''), value: '' }, ...((cat && cat.models) || []).map((m) => ({ label: m.label, description: m.value, value: m.value }))];
    // from the footer's menu the model is chosen there; from the command, here
    const pick = typeof model === 'string' ? items.find((i) => i.value === model) || { label: model, value: model } : await vscode.window.showQuickPick(items, { placeHolder: `Continue "${s.title}" on ${V} with…` });
    if (!pick) return;
    let h;
    try { h = await s.prepareHandoff(); } catch (err) { vscode.window.showErrorMessage('Perch: could not read this tab\'s conversation: ' + String((err && err.message) || err)); return; }
    // no confirmation: nothing is sent until the user sends, and a switch straight back costs nothing (a stretch in which
    // nothing was said is dropped). What goes is said on the divider, whose Preview shows it
    if (s.busy || s.pending.size || s.kind === kind) return;   // it started working, or switched, while the conversation was read
    s.switchVendor(kind, { model: pick.value, effort, handoff: h });
    this.activate(s.id);
  }

  /** The conversation a switched tab sends with its next message, as text, in an editor; after it has gone, a word that it has. */
  async previewHandoff(s) {
    if (!s) return;
    if (!s.handoff) { vscode.window.showInformationMessage('Perch: the conversation went with the first message after the switch; the agent has it now.'); return; }
    const doc = await vscode.workspace.openTextDocument({ content: s.handoff.text, language: 'markdown' });
    await vscode.window.showTextDocument(doc, { preview: true });
  }

  async handoff() {
    const from = this.active();
    const text = from ? from.lastAnswer() : '';
    if (!text) { vscode.window.showInformationMessage('The active Perch tab has no answer to hand off yet.'); return; }
    const items = [
      ...this.sessions.filter((s) => s.id !== from.id).map((s) => ({ label: s.title, description: s.kind, sid: s.id })),
      ...this.freshKinds().map((k) => ({ label: `New ${k.tab}`, description: k.kind, kind: k.kind, gateway: k.gateway })),
    ];
    const pick = await vscode.window.showQuickPick(items, { placeHolder: `Send the last answer from "${from.title}" to…` });
    if (!pick) return;
    if (!pick.sid) { this.addSession(pick.kind, { fill: text, location: from.location, gateway: pick.gateway }); return; }
    const to = this.get(pick.sid);
    this.activate(pick.sid);
    const f = this.surface(to);
    if (f && f.ready) this.sendEvent(pick.sid, { kind: 'fill', text }); else to.prefill = text;
    if (to.location === 'sidebar' && this.sidebar.view) this.sidebar.view.show(true);
  }

  /** A line in the Perch output channel: what the page asked and what the host did, for the few things worth tracing. */
  trace(line) { if (this.out) { try { this.out.appendLine(new Date().toISOString() + ' ' + line); } catch (_) { /* the channel is gone */ } } }

  /**
   * Switched off while the window stays open (confirmStop said yes): the editor tabs close, as they would with the
   * window, and the sessions are kept. VS Code will not bring these tabs back, so each is marked as having none, and
   * the next start opens them again at once.
   */
  closeTabs() {
    for (const s of this.sessions) if (s.location === 'editor') s.paneled = false;
    this.persist();
    this.closing = true;
    for (const { panel } of [...this.panels.values()]) panel.dispose();
    this.panels.clear();
  }

  dispose() {
    if (this.switchingOff) this.closeTabs();
    this.closing = true;             // the editor tabs are going away with the window, not being closed by the user
    clearTimeout(this.graceTimer);
    clearTimeout(this.firstStartTimer);
    this.settle();                   // a caller waiting on the restored tabs is answered now
    if (this.gatewayPanel) { try { this.gatewayPanel.dispose(); } catch (_) { /* gone */ } }
    if (this.connectPanel) { try { this.connectPanel.dispose(); } catch (_) { /* gone */ } }
    clearTimeout(this.unlockTimer);
    clearInterval(this.ticketTimer);
    for (const s of this.sessions) s.dispose();
    this.workingIcons.dropAll();     // the drawing's copy, while tabs still work: VS Code's restored tabs get a new one
    this.meter.dispose();
    this.budget.dispose();           // a reading or a sign-in going is stopped, with its timers
    if (this.windowWatch) this.windowWatch.dispose();
    this.voice.dispose();
    this.unpublishOpen();
    this.releaseClaims();
    if (this.out) { try { this.out.dispose(); } catch (_) { /* already gone */ } }
  }
}

function activate(context) {
  watchEditors(context);
  const perch = new PerchView(context);
  // the AI activity bar icon: the company's mark (icons.ai), else the bird; a newer version patched as it lands, and a
  // reload offered when this window read the other one
  startBarIcon({ vscode, context, mark: (perch.companyIcons().ai || {}).light, log: (l) => perch.trace(l) });
  // perch.* settings were renamed agents.* (Agentic Works): the user's old values, once, at the scopes they were set at
  carryOverSettings(vscode, context.globalState, { from: 'perch', to: 'agents', keys: settingKeys(require('../package.json'), 'agents'), log: (l) => perch.trace(l) })
    .catch((e) => perch.trace(`settings: carry-over failed: ${(e && e.message) || e}`));
  perch.meter.start();
  // terminal claude's gateway address follows the company address that answers: at a tab's start, and once now
  perch.onGatewayResolved.add((baseUrl) => perch.syncTerminalBaseUrl(baseUrl));
  // and a gateway saved again: terminal claude follows its address and key, where Agentic Works wrote them
  perch.onGatewaySaved.add((gw) => perch.terminalFollowsGateway(gw));
  perch.checkTerminalBaseUrl().catch((e) => perch.trace(`terminal claude: the address check failed: ${(e && e.message) || e}`));
  const tg = vscode.window.tabGroups;
  if (tg && tg.onDidChangeTabs) context.subscriptions.push(tg.onDidChangeTabs((e) => perch.tabsChanged(e)));
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('perch.main', perch, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerWebviewPanelSerializer(PANEL_TYPE, perch),
    vscode.commands.registerCommand('perch.new', () => perch.pickNew()),
    vscode.commands.registerCommand('perch.open', () => perch.open()),
    vscode.commands.registerCommand('perch.newClaude', (spec) => perch.addSession('claude', tabFill(spec))),
    vscode.commands.registerCommand('perch.newClaudeGateway', () => perch.addSession('claude', { gateway: true })),
    vscode.commands.registerCommand('perch.newCodex', (spec) => perch.addSession('codex', tabFill(spec))),
    vscode.commands.registerCommand('perch.sessionCount', () => perch.sessionCount()),
    vscode.commands.registerCommand('perch.openGatewayTab', (spec) => perch.openGatewayTab(spec)),
    vscode.commands.registerCommand('perch.setUpGateway', () => { perch.setUpGateway(); }),
    vscode.commands.registerCommand('perch.connectClaude', () => { perch.connectClaude(); }),
    vscode.commands.registerCommand('perch.connectClaude.request', (msg) => perch.connectRequest(msg)),
    vscode.commands.registerCommand('perch.stop', () => { const s = perch.active(); if (s) s.interrupt(); }),
    vscode.commands.registerCommand('perch.closeTab', () => { const s = perch.active(); if (s) perch.closeSession(s.id); }),
    vscode.commands.registerCommand('perch.handoff', () => perch.handoff()),
    vscode.commands.registerCommand('perch.insertText', (text) => perch.insertText(text)),
    // for Agentic Works' Connections page (note 110): internal, so not in package.json
    vscode.commands.registerCommand('perch.connectionState', (opts) => perch.connectionState(opts)),
    vscode.commands.registerCommand('perch.codexLogin', (opts) => { perch.codexSignIn(opts); }),
    vscode.commands.registerCommand('perch.notePrMerged', (url) => perch.notePrMerged(url)),
    vscode.commands.registerCommand('perch.findPrSession', (url) => perch.findPrSession(url)),
    vscode.commands.registerCommand('perch.openPrSession', (spec) => perch.openPrSession(spec)),
    // for the other parts' Open chat (note 111), hidden from the palette as openPrSession is
    vscode.commands.registerCommand('perch.openItemChat', (spec) => perch.openItemChat(spec)),
    vscode.commands.registerCommand('perch.continueInCodex', () => perch.continueIn('codex')),
    vscode.commands.registerCommand('perch.continueInClaude', () => perch.continueIn('claude')),
    vscode.commands.registerCommand('perch.sessions', () => perch.pickSession()),
    vscode.commands.registerCommand('perch.renameTab', () => perch.renameTab()),
    vscode.commands.registerCommand('perch.moveToEditor', () => { const s = perch.active(); if (s) perch.move(s.id, 'editor'); }),
    vscode.commands.registerCommand('perch.moveToSidebar', () => { const s = perch.active(); if (s) perch.move(s.id, 'sidebar'); }),
    vscode.commands.registerCommand('perch.moveAllToEditor', () => perch.moveAll('editor')),
    vscode.commands.registerCommand('perch.moveAllToSidebar', () => perch.moveAll('sidebar')),
    vscode.commands.registerCommand('perch.refreshModels', () => perch.loadCatalogs(true)),
    vscode.commands.registerCommand('perch.meter.refresh', () => perch.meter.poll()),
    vscode.commands.registerCommand('perch.meter.toggleBackend', () => perch.meter.toggleBackend()),
    vscode.commands.registerCommand('perch.meter.login', () => perch.meter.login()),
    vscode.commands.registerCommand('perch.codex.toggleBackend', () => perch.meter.toggleCodexBackend()),
    vscode.commands.registerCommand('perch.codex.setApiKey', async () => { if (await perch.meter.setCodexApiKey()) { await perch.meter.setCodexBackend('api'); vscode.window.showInformationMessage('Perch: Codex will use your API key from the next message.'); } }),
    vscode.commands.registerCommand('perch.codex.clearApiKey', async () => { await perch.meter.clearCodexApiKey(); vscode.window.showInformationMessage('Perch: the Codex API key is gone; Codex uses your ChatGPT login.'); }),
    vscode.commands.registerCommand('perch.voice.setup', async () => { const r = await perch.voice.prepare(true); if (r === 'already') vscode.window.showInformationMessage('Perch: voice input is already set up here.'); else if (r) vscode.window.showInformationMessage('Perch: voice input is ready.'); }),
    vscode.commands.registerCommand('perch.voice.toggle', () => { const s = perch.active(); if (s) perch.voice.start(s.id); }),
    vscode.commands.registerCommand('perch.voice.cancel', () => perch.voice.cancel()),
    vscode.commands.registerCommand('perch.voice.unload', () => perch.voice.unload()),
    // the Repos part's Permissions page reads and sets a workspace's switches here
    vscode.commands.registerCommand('perch.permissions.get', (path) => typeof path === 'string' ? perch.permissions.view(path) : null),
    vscode.commands.registerCommand('perch.permissions.set', async (a) => {
      const { path, row, value } = a || {};
      if (typeof path !== 'string' || typeof value !== 'boolean' || (row !== 'all' && !PERMISSION_ROWS.some(r => r.id === row))) return null;
      await perch.permissions.set(path, row, value);
      return perch.permissions.view(path);
    }),
    vscode.commands.registerCommand('perch.codebaseIndex.toggle', () => perch.toggleSearch()),
    vscode.commands.registerCommand('perch.codebaseIndex.install', () => perch.installSearch()),
    vscode.commands.registerCommand('perch.clearSecretExceptions', () => perch.clearSecretExceptions()),
    vscode.commands.registerCommand('perch.secretCheck.offForFolder', () => perch.secretFolder(false)),
    vscode.commands.registerCommand('perch.secretCheck.onForFolder', () => perch.secretFolder(true)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agents.codebaseIndex')) perch.searchChanged(); if (e.affectsConfiguration('agents.secretCheck')) perch.secretChanged(); }),
    ...(vscode.workspace.onDidChangeWorkspaceFolders ? [vscode.workspace.onDidChangeWorkspaceFolders(() => { perch.searchChanged(); perch.secretChanged(); })] : []),   // a folder added or removed: the search covers it, or not, from each tab's next process; a tab's secret check may now be its folder's
    { dispose: () => perch.dispose() },
  );
  perch.start();
  perch.secretFiles();
  perch.syncGatewayContext();
  perch.syncSessionContext();   // perch.sessionOpen from the start: the tabs restored count   // perch.gateway and perch.gatewayReady from the start: the walkthrough's gateway step is done when a gateway already is
  // an installer's first start: after the wait for restored tabs, so a tab VS Code brings back counts as open
  perch.firstStartTimer = setTimeout(() => { perch.firstStartTimer = null; perch.firstStart().catch((e) => perch.trace(`first start: ${(e && e.message) || e}`)).then(() => perch.settle()); }, RESTORE_GRACE_MS);
  if (perch.firstStartTimer.unref) perch.firstStartTimer.unref();
  // jay's Jira projects: now, and again every few minutes, as jay learns of more (and as a page comes into view)
  perch.refreshTicketProjects();
  perch.ticketTimer = setInterval(() => perch.refreshTicketProjects(), TICKET_PROJECTS_MS);
  if (perch.ticketTimer.unref) perch.ticketTimer.unref();
  current = perch;
  return perch;   // exposed for tests
}

let current = null;   // the PerchView of this activation, which confirmStop looks at

/**
 * Asked by a host that switches Perch off while the window stays open (Agentic Works), just before it does: while any tab's
 * turn is running, whether to stop it; true to go ahead, and then the stop closes Perch's editor tabs (closeTabs),
 * which a window closing leaves to VS Code. A standalone Perch is never asked.
 */
async function confirmStop() {
  const perch = current;
  if (!perch) return true;
  const go = !perch.sessions.some((s) => s.busy)
    || (await vscode.window.showWarningMessage("Stop the running turn and close Perch's tabs?", { modal: true }, 'Stop')) === 'Stop';
  if (go) perch.switchingOff = true;
  return go;
}

// The PerchView itself is disposed with the context's subscriptions. What the module holds goes too, so an activate
// in the same process (Agentic Works switching Perch on again) starts as after a reload.
function deactivate() {
  if (current) { current.unpublishOpen(); current.releaseClaims(); }
  current = null;
  lastFile = null; front = null; frontFile = null; frontLabel = null; shownFile = null;
}

module.exports = { activate, deactivate, confirmStop };
