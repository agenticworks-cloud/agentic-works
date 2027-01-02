'use strict';
const vscode = require('vscode');
const { randomBytes, randomUUID } = require('crypto');
const { ClaudeAgent, headlessLaunch, launchSettings, processEnv, ownerRefused } = require('./claudeAgent');
const { ensureSheet: ensurePstackSheet, writtenLine: pstackWrittenLine } = require('./pstackModels');
const { CodexAgent, codexEnv } = require('./codexAgent');
const { getHtml } = require('./webview');
const { NO_RULES, ASK_EVERY_MS, ASK_SOON_MS, askJira, sameRules } = require('./jiraLinks');
const { getGatewayFormHtml } = require('./gatewayForm');
const { getConnectClaudeHtml } = require('./connectClaude');
const Connections = require('./claudeConnections');
const { loadClaudeModels, loadCodexModels, normalizeCommands, builtinCommand, modelEntry, modelLabel, sameModel, fallbackNote, FAST_COST } = require('./models');
const { MeterHost, folderKey } = require('./meterHost');
const { ERRORS: METER_ERRORS, summarize: summarizeMeter } = require('./meter');
const { VoiceHost } = require('./voiceHost');
const { CodeIndex, newerVersion, ownVersion } = require('./codeIndex');
const { oldModels } = require('./oldInstalls');
const { SearchStatusBar, indexing: indexingOf } = require('./searchStatusBar');
const { createSearchSwitches } = require('./searchSwitches');
const { copyOf, workspaceView, copyView, indexLine, indexRow } = require('./searchViews');
const { resolveProgram, sdkCodex, sdkClaude, terminalRun } = require('./binaries');
const codexAuth = require('./codexAuth');
const { bedrockConfig, bedrockModel, configArgs } = require('./codexBedrock');
const { quietCodexArgs, codexDiagnostics, codexOwnProvider } = require('./quietCodex');
const CodexCheck = require('./codexCheck');
const Gateway = require('./gateway');
const { isPack, NONE: NO_PACK, ABOUT: PACK_ABOUT, packOfPlugin, claudeSettings, codexOverride, codexSkillsOverride, readList, installArgs, codexInstallArgs, disableArgs, codexOffId, setPluginEnabled, PACKS, TELL_OFF, TELL_ON, TELL_RULES_ON, TELL_RULES_OFF, TELL_RULES, loadedPacks, baseOf, samePlugin, newChatPack, GAVE_WAY } = require('./skillPacks');
/** A skill pack's name as the chat says it: tstack, pstack, Superpowers, Trivialpowers, None. */
const packLabel = (id) => (id === NO_PACK ? 'None' : (PACKS.find((p) => p.id === id) || { label: id }).label);
/** The line on a pack's row in the walkthrough's list, which cuts one longer than a row (note 251, My call); PACK_ABOUT has the card's and the Get started page's. */
const PACK_LINES = {
  tstack: 'pstack, with no spec and no test written first.',
  trivialpowers: 'Design first, then plan, build and finish.',
  superpowers: "The same path as Trivialpowers, from Claude Code's official marketplace.",
  pstack: 'A playbook picked for each request.',
  [NO_PACK]: 'No skill pack: the agent works on its own.',
};
const { createPermissionsTab } = require('./permissionsTab');
const { createRepoSkills } = require('./repoHost');
const { catalogLine } = require('./catalogLine');
const { pickColumn } = require('./column');
const { createPermissionsHost, describeAllowed, ROWS: PERMISSION_ROWS, FOLDER_ROWS: FOLDER_PERMISSION_ROWS, CENTRAL_ROWS: CENTRAL_PERMISSION_ROWS } = require('./permissions');
const { checkKey, checkAnthropicKey, probeBaseUrls } = require('./gatewayCheck');
const KeyCommand = require('./keyCommand');
const KEY_ALREADY_RUNNING = 'A key is already being fetched; wait for it to finish.';
// the gateway budget (note 231): the company's budget command, when it is run, and its reading in words
const { runBudgetCommand } = require('./budgetCommand');
const { BudgetReader } = require('./budgetReader');
const Budget = require('./budget');
const BUDGET_SIGN_IN_OPEN = 'A gateway sign-in is open in a window; finish it or close it, then try again.';
const TerminalClaude = require('./terminalClaude');
const { companyFile, readCompany, companyEmail, companyEmailEnv, EMAIL_KEY } = require('./company');
const { serverNow, entryFor } = require('./companyServer');
const { companyHookSettings } = require('./companyHooks');
const { startBarIcon } = require('./barIcon');
const { workingIcons } = require('./workingIcon');
const SettingsFile = require('./settingsFile');
const { splashIcons } = require('./splashIcon');
const { knotIcons } = require('./knotIcon');
const { createNewChatIcon } = require('./newChatIcon');
const { chooseFirstTab } = require('./firstTab');
const Prices = require('./prices');
const { createOwnGroups } = require('./ownGroup');
const { shortModel } = require('./relay');
const { claudeProjectsDir, claudeKnows, claudeHolds, listSessions, renameSession, deleteSession, forkSession, loadTranscript, recordNow, claudePhase, lastEntries, codexTranscript, cleanTitle, ago, titleOf, sessionUsage, claudeSessionUsage } = require('./sessionStore');
const Handoff = require('./handoff');
const { text: secretText, maskText } = require('./toolSecrets');
const { RULES: SECRET_RULES } = require('./secretCheck');   // a rule's name for the list that takes Not a secret back (note 212)
const { startSecretValues, askText: secretAskText } = require('./secretServer');   // the values the copies hid, and their ask (note 721)
const Topic = require('./topic');
const TodoList = require('./todoList');   // the to-do list at the top of the side bar (note 290)
const TodoTime = require('./todoTime');   // when a to-do says to alert
const TodoOffer = require('./todoOffer');   // what an answer leaves the user to do later
const { createTodos } = require('./todoHost');   // what the side bar is told of it, and its alerts
const { createChatOffer } = require('./chatOffer');   // and the one that is offered under a chat's answer
const PrSessions = require('./prSessions');
const MergeNotes = require('./mergeNotes');   // the merges kept for the chats that made their PRs, till a message goes there (note 212)
const { trimConfig, keptBySession, sizeText, tidyDaily } = require('./trimTranscripts');   // big old transcripts trimmed (note 280)
const ItemChats = require('./itemChats');
// a Needs you conversation's TL;DR, made ahead (note 630), its lines hidden again as the records hide them
const ItemLines = require('./itemLines');
const NeedsRule = require('./needsRule');   // his own rule for it, in words (note 612)
const RuleLines = require('./ruleLines');   // the Rules tab's lines, and what switches each (note 613)
const { createCounts, dayOf } = require('./counts');   // Needs you's runs a day, every window's together (note 610)
const { hideText } = require('./secretHide');
const { CHECKS_USED, createAnswers, createChecks } = require('./cursorSkills');
const Chips = require('./chips');
const { phaseOfSkill, skillOfSlash, skillOfCommand, pluginOfSkill, resolveSkill, ledgerOfInput, withLedger, taskProgress } = require('./phase');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver');
// profiles (note 230): the named ways a tab connects, one list for the machine
const P = require('./profiles');
const { ProfileStore } = require('./profileStore');
const { keyOf, bedrockNamesOf, claudeLaunchOf, codexLaunchOf, profileReady, CODEX_BACKEND_OF_WAY } = require('./profileLaunch');
const { legacyWay, profileForWay, upgradeInstall, setUpWalkthrough, SHAPES } = require('./profileUpgrade');
const { isDefaultFolder, prepareFolder, syncAccountFile, accountEmail, folderKind, folderFor } = require('./profileFolder');
const { ACCOUNTS_FILE, readAccounts, landedAccount, judge, setAccount, accountEntry, refusalText, wrongAccount, sameAccount } = require('./profileAccounts');
const { ListedMarkdown } = require('./listedMarkdown');
const PI = require('./profileIcons');   // the icons a profile can show, and the picks kept beside the list
const LANDED_WAIT_MS = 30000;   // how long the account a sign-in landed on is waited for, after its login (note 230)
const PRIVATE_SIGN_IN = 'Sign In in a Private Window';   // a refusal's button: the same sign-in again, its page in a private window (note 230)
const ProfilePanel = require('./profilePanel');   // the host side of the profile panel's modes: Add a Profile
const { addSection } = ProfilePanel;
const ProfileActions = require('./profileActions');   // a profile row's actions: Rename, Remove and the rest
const { LABELS_FILE } = require('./profileLabels');
const { GroupHost } = require('./groupHost');   // the groups accounts with one label make, and which account is out (note 232)
const { CarryOn } = require('./carryOn');   // and how a tab goes from one of a group's accounts to another
const WaitStore = require('./waitStore');   // what is queued in a tab that waits for one
const { createChatPicks } = require('./chatPicks');   // and what he picked for a chat, for a window that comes later
const { addGrants } = require('./sessionGrants');   // and what was allowed for the session, which goes along
const { createGuestPages } = require('./guestPages');   // the pages of the chats here that other windows show (note 225)
const { here, CONNECTIONS_COMMAND } = require('./asks');   // what a click opens, in the window of the click
const { createOtherWindows } = require('./otherWindows');   // the user's other windows, and the chats in each
const { createChatClaims } = require('./chatClaims');   // and which of them all runs an agent on a conversation
const { LastRead } = require('./lastRead');             // and whether another has written in it since a tab here read it
const { SHOW, TOO, agrees, heldNote } = require('./openHere');  // what a chat says where that is another one, and its button
const { closeFirst } = require('./windowGroups');   // why a session that another one has open isn't deleted here
const { SHARED_TYPE, tabLook } = require('./sharedTabs');   // the panel type of a tab here on one of those chats, and its colour
const { howOpen, linkDir, windowSaid } = require('./windowLink');
const { isCount, isText } = require('./fits');
const { createStays } = require('./stay');   // in which chat's tab the user is, whose box the keyboard is for

const VENDOR = { claude: 'Claude', codex: 'Codex' };
/** A phase as src/phase.js finds it, with Build's hints for its task count when it has them. */
const phaseCopy = (f) => Object.assign({ phase: f.phase, skill: f.skill }, typeof f.args === 'string' ? { args: f.args } : {}, Array.isArray(f.ledgers) ? { ledgers: f.ledgers.slice() } : {});
const MODE_NAMES = { default: 'Ask', acceptEdits: 'Edits', plan: 'Plan', auto: 'Auto', bypassPermissions: 'Bypass', 'read-only': 'Read only', 'workspace-write': 'Workspace', 'danger-full-access': 'Full access' };

// each vendor's modes, in the order of its menu: the higher the number, the more its agent may do with nobody's yes, for
// what is picked in another window (chatPicks.js). As much in Plan as in Ask: neither changes anything unasked
const LEEWAY = {
  claude: { default: 0, acceptEdits: 1, plan: 0, auto: 2, bypassPermissions: 3 },
  codex: { 'read-only': 0, 'workspace-write': 1, 'danger-full-access': 2 },
};
const MODES = { claude: Object.keys(LEEWAY.claude), codex: Object.keys(LEEWAY.codex) };
const CLEARS = new Set(['clear', 'reset', 'new']);   // the names that Claude Code runs its /clear by, as its command list has them
const ANSWERING = new Set(['responded', 'thinking', 'tool_use', 'text']);   // what an agent says as it answers: Claude Code first that it began to (`responded`), Codex one of the others
// '' means "leave it to the agent's default". These lists are only the fallback used until the
// agent's own model catalog has loaded; after that, each model supplies its own effort levels.
const EFFORTS = {
  claude: ['', 'low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['', 'minimal', 'low', 'medium', 'high', 'xhigh'],
};
const SKILL_PACK_KEY = 'perch.skillPack.default';   // the user's pick of the skill pack new chats start with (note 251)
const SKILL_PACK_UNDER_KEY = 'perch.skillPack.under';   // what the company file named when that pick was made: '' for nothing, missing for a pick from before (note 251, call 46)
// each chat's pack by its session, past its tab (note 251, A chat's pack): { '<kind>:<session id>': { pack, told } }, the
// last changed last, the latest PACK_RECORDS_MAX kept
const PACK_RECORDS_KEY = 'perch.packBySession.v1';
const PACK_RECORDS_MAX = 500;
// what was found of each Claude session's phase, and how far its file was read for it (note 281): the latest PHASES_MAX
const PHASES_KEY = 'perch.phaseBySession.v1', PHASES_MAX = 100;
const STATE_KEY = 'perch.sessions.v1';
const GATEWAY_DEFAULT_KEY = 'perch.claude.newTabsOnGateway';   // an earlier build's: true once its footer put a tab on the gateway, until on another way; read for new Claude tabs (newTabProfile) and the upgrade
const REFUSED_LOGIN_KEY = 'perch.codex.refusedLogin';   // the authStamp of the Codex login Codex last refused here, until auth.json holds another
// Agentic Works' Get started page, at a step ({ step }), and the button that opens it at its email step (note 821)
const GET_STARTED_COMMAND = 'agenticWorks.getStarted';
const OPEN_GET_STARTED = 'Open Get Started';
const CONNECTION_CONTEXT = 'perch.connection';   // a number that goes up whenever the answer of perch.connectionState changes (Agentic Works' Connections page, note 110)
const CONNECTION_FRESH_MS = 8000;   // a fresh ask waits for its checks this long at most: below the root's 10 s (note 110, call 47)
const CONNECTION_STALE_MS = 300000;  // a plain ask starts a check again when its answer is older than this
const UNSANDBOXED_KEY = 'perch.codex.unsandboxed';   // { hostname: true } for machines where Codex's sandbox cannot start
const PANEL_TYPE = 'perch.session';   // the webview panel type of an editor tab
const GATEWAY_PANEL_TYPE = 'perch.gatewaySetup';   // Agents: Set Up a Gateway…'s form
const CONNECT_PANEL_TYPE = 'perch.connectClaude';   // Agents: Connect Claude…'s panel
const ADD_PANEL_TITLE = 'Add a Profile';            // the same panel, adding a profile (note 230)
const EDIT_PANEL_TITLE = 'Change a Profile';        // and changing one (Change…, R12)
/**
 * What Connect Claude says of an error: its message when it is Node's own (a system call's, which names a code and a
 * path) or a sentence of Perch's (marked `said`); anything else in fixed words, since its text could quote a key.
 */
const connectErrorText = (e) => (e && typeof e.message === 'string' && (e.said || (typeof e.code === 'string' && e.syscall)) ? e.message : 'Something went wrong there. Try again.');
const NOT_PLAIN_JSON = "~/.claude/settings.json isn't plain JSON, so it was left alone.";
// where an earlier build kept a Claude tab's model and effort, by backend; not carried over to profiles (R8)
const LEGACY_BACKENDS = ['subscription', 'api', 'apiKey', 'gateway'];
const CHOICES_KEY = 'perch.claude.choiceByProfile';   // { [profile id]: { model, effort } }: the last chosen on each, in any tab, for a tab new to it
const PROFILES_UPGRADED_KEY = 'perch.profiles.upgraded';   // true once this install's upgrade to profiles has run (note 230)
// the company email this install last gave the company's sign-in profile as its account (note 821): its own mark, since
// another install on the machine may hold another address (syncCompanyAccount)
const COMPANY_SIGN_IN_EMAIL_KEY = 'perch.companySignIn.email';
// a Claude profile's way in today's names (D3): the backend its process runs on (Session.backend); off the gateway, the
// backend of its own an older build saved a tab with (Session.placeState)
const BACKEND_OF_WAY = { gateway: 'gateway', signIn: 'subscription', apiKey: 'apiKey', bedrock: 'api' };
// a Claude profile's ways billed per token, whose tabs' footers show the cost of the machine's conversations (note 230)
const COST_WAYS = ['apiKey', 'bedrock'];
// a Claude tab's way, waiting on its profile, as a switch's divider names where it was (Session.where)
const WAITING_WAY_NAMES = { gateway: 'the LLM gateway', signIn: 'your Claude subscription', apiKey: 'an Anthropic API key', bedrock: 'API / Bedrock' };
// today's ways a tab of each vendor can be asked onto (profileUpgrade.legacyWay, profileForWay): Claude's, and Codex's
// three backends
const LEGACY_WAYS = { claude: ['gateway', 'subscription', 'apiKey', 'bedrock'], codex: ['codex:chatgpt', 'codex:api', 'codex:bedrock'] };
const CODEX_BACKEND_KEY = 'perch.codex.backend';   // an earlier build's Codex backend, every tab's: read only to put its tabs, and new ones (the upgrade, R25), on profiles (legacyCodexBackend)
// where each Codex backend is, for a hand-off's divider (Session.where): its name, the account it bills when that is the
// user's own ('aws'), and the provider a thread made there is OpenAI's or Bedrock's (a thread can't cross between them)
const CODEX_WHERE = { chatgpt: { name: 'your ChatGPT login', account: '', provider: 'OpenAI' }, api: { name: 'an OpenAI API key', account: '', provider: 'OpenAI' }, bedrock: { name: 'Amazon Bedrock', account: 'aws', provider: 'Amazon Bedrock' } };
/** Where a Codex backend is, as Session.where says it. */
const codexWhere = (backend) => Object.assign({ kind: 'codex' }, CODEX_WHERE[backend]);
const PROFILE_WARN_MS = 5000;   // how long a profile's warning, as the tabs show it, stands before what it reads is read again
/** A model and effort as saved, or null. */
const choiceOf = (c) => (c && typeof c === 'object' && typeof c.model === 'string' && typeof c.effort === 'string' ? { model: c.model, effort: c.effort } : null);
/**
 * The note that holds a message for a Claude profile that can't start a process now (profileLaunch.profileReady): the
 * profile by name, why, and its way in (R16): its own Sign In, its gateway file, Connect Claude for a key, Claude Code's
 * settings for Bedrock.
 */
function profileHeldNote(p, reason) {
  const [fix, actions] = p.way === 'signIn' ? ['Sign in', [{ id: 'profileSignIn:' + p.id, label: 'Sign In' }]]
    : p.way === 'gateway' ? ['Fill it in', [{ id: 'gatewayFile:' + p.id, label: 'Open the File' }]]
    : p.way === 'apiKey' ? ['Save one with Agents: Connect Claude…', [{ id: 'connectClaude', label: 'Connect Claude…' }]]
    : ['Set them up', [{ id: 'claudeSettings', label: 'Open settings.json' }]];
  return { kind: 'note', text: `This tab is on ${p.name}: ${reason} ${fix}, then send the message again.`, actions };
}
/**
 * The note that holds a message for a Codex profile that can't start a process now, as profileHeldNote does for Claude's
 * (R21): the profile by name, why, and its way in. The ChatGPT login: Log In, which signs ~/.codex in (codexSignIn), its
 * reason the refusal when Codex has refused the login there; an OpenAI key: its file; Bedrock: where it goes and what it
 * needs, as before profiles, with the way to ChatGPT.
 * @param {{ host: string, refused: boolean, bedrock: object|null }} o  this machine's name; whether its ChatGPT login is
 *   there but refused; Bedrock's settings, on Bedrock
 */
function codexHeldNote(p, reason, { host, refused, bedrock: b }) {
  if (p.way === 'chatgpt') return { kind: 'note', nid: 'codexLogin', text: `This tab is on ${p.name}: ${refused ? `Its login on ${host} was refused.` : reason} Log in, then send the message again.`, actions: [{ id: 'codexLogin', label: 'Log In' }, { id: 'codexDevice', label: 'Device Code' }] };
  if (p.way === 'openaiKey') return { kind: 'note', text: `This tab is on ${p.name}: ${reason} ${p.keyFile ? 'Save one in ' + p.keyFile : 'Set OPENAI_API_KEY'}, then send the message again.` };
  return { kind: 'note', text: `This tab is on ${p.name}: ${reason.replace(/\.$/, '')} for Amazon Bedrock on ${host} (${b.region}${b.profile ? ', profile ' + b.profile : ''}): no ~/.aws credentials or profile, no AWS_* variables. Set them up, or use the ChatGPT login, then send the message again.`, actions: [{ id: 'codexChatgpt', label: 'Use ChatGPT' }] };
}
// how long to wait for VS Code to bring back editor tabs before opening them ourselves (shortened by the tests)
const RESTORE_GRACE_MS = Number(process.env.PERCH_RESTORE_GRACE_MS) > 0 ? Number(process.env.PERCH_RESTORE_GRACE_MS) : 4000;
// how long after a Perch tab leaves a group its lock is looked at: a tab that takes the place of another opens a moment
// after the old one closes (shortened by the tests)
const UNLOCK_DELAY_MS = Number(process.env.PERCH_UNLOCK_DELAY_MS) > 0 ? Number(process.env.PERCH_UNLOCK_DELAY_MS) : 150;
// how long after a page says that it has VS Code's focus VS Code is taken to know that too: seen up to 14 ms later on a
// busy machine (focusInSight)
const SIGHT_DELAY_MS = 100;
// How long a tab's page that is there now has to say that it has VS Code's focus, till VS Code is asked for that, and till
// a past chat's page has its transcript all the same (waitsForFocus). Counted in turns, so that a page that has said it is
// heard first, however long the window stood still: seen up to 61 ms after the page was there, on a busy machine, and up
// to 0.15 s after VS Code was asked
const TURN_MS = 25, ASK_TURN = 3, LAST_TURN = 14;
// Icons are read at runtime from the vendors' own installed extensions. perch ships no logos.
const VENDOR_EXTENSIONS = { claude: 'anthropic.claude-code', codex: 'openai.chatgpt' };

/**
 * The marks a page draws, by icon id, { glyph?, image?, tint }, and the folders they come from: a profile's places by its
 * icon, and the places that only say Claude or Codex by `claude` and `codex`, never the company's mark in Claude's place.
 * Claude Code's for `claude`; for `codex` the company's icons.codex, else the Codex extension's; each drawing's still
 * light file in the part's media/; the company's icons.claude for `company`. An id with nothing to show has no entry.
 */
function markIcons(webview, all, part) {
  const marks = {}, roots = [];
  const claude = vendorIcon(webview, VENDOR_EXTENSIONS.claude);
  if (claude) { marks.claude = { ...claude.entry, tint: '#D97757' }; roots.push(claude.root); }
  if (all.codex) {
    marks.codex = { glyph: webview.asWebviewUri(vscode.Uri.file(all.codex.light)).toString(), tint: 'var(--vscode-foreground)' };
    roots.push(vscode.Uri.file(require('path').dirname(all.codex.light)));
  } else {
    const codex = vendorIcon(webview, VENDOR_EXTENSIONS.codex);
    if (codex) { marks.codex = { ...codex.entry, tint: 'currentColor' }; roots.push(codex.root); }
  }
  for (const d of PI.DRAWINGS) marks[d.id] = { glyph: webview.asWebviewUri(vscode.Uri.joinPath(part, 'media', d.still.light)).toString(), tint: 'currentColor' };
  if (all.claude) {
    marks.company = { glyph: webview.asWebviewUri(vscode.Uri.file(all.claude.light)).toString(), tint: 'var(--vscode-foreground)' };
    roots.push(vscode.Uri.file(require('path').dirname(all.claude.light)));
  }
  return { marks, roots };
}

/**
 * The installed vendor extension `id`'s glyph (its activity-bar icon, a single-colour shape) and marketplace image (the
 * glyph inverted on a filled tile), for a page, and the folder they are in; null if it has none. The glyph is what the
 * vendor shows on its own tabs, so it is preferred; the image is the fallback.
 */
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

/** A white glyph's twin for light themes: its name with black for white. */
const blackTwin = (glyph) => glyph.replace(/white/i, (m) => (m === 'White' ? 'Black' : m === 'WHITE' ? 'BLACK' : 'black'));

/**
 * The glyph files a still `kind` tab shows, { light, dark }, as tabIcon picks them from its vendor extension: a white
 * glyph's black twin on a light theme, a glyph of one colour on both. Undefined when the extension isn't installed or
 * has no glyph, or when a white glyph has no black twin (tabIcon then shows the extension's image).
 */
function vendorGlyphFiles(kind) {
  try {
    const ext = vscode.extensions.getExtension(VENDOR_EXTENSIONS[kind]);
    const glyph = ext && ext.packageJSON && barGlyph(ext.packageJSON);
    if (!glyph) return undefined;
    const file = (rel) => vscode.Uri.joinPath(ext.extensionUri, rel).fsPath, own = file(glyph);
    if (!/white/i.test(glyph)) return { light: own, dark: own };
    const black = file(blackTwin(glyph));
    return require('fs').existsSync(black) ? { light: black, dark: own } : undefined;
  } catch (_) { return undefined; }
}
const MAX_HISTORY = 2000;
// the tabs of the Perch view's explorer, which shows when it holds no tab: the page's own, its ETABS
const EXPLORER_TABS = ['sessions', 'skills', 'rules', 'mcp', 'agents', 'commands'];
const RECENT = 5;   // the sessions to go back to in an editor tab's + list (sendRecent)
const EXPLORER_TAB_KEY = 'perch.explorer.tab';
const SECRET_ALLOWED_KEY = 'perch.secretCheck.allowed';   // SHA-256 hex of each value the user said is not a secret (note 212); never the value
const SECRET_ALLOWED_INFO_KEY = 'perch.secretCheck.allowedInfo';   // beside each of those hashes: { at, rule?, length? }, to name it in the list that takes it back; never the value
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

// an editor tab's icon of a light and a dark file ({ light, dark } paths): the window's drawing, a copy of the
// company's working icon; a drawing's own files, still or moving; the company's mark
const drawnIcon = (pair) => ({ light: vscode.Uri.file(pair.light), dark: vscode.Uri.file(pair.dark) });

// whether a tab's editor tab shows it working: its turn runs, or a task runs on for it in the background, a subagent or
// a command, as Claude Code lists them (Sean, 2026-12-06: kept "while any of a tab's background tasks run, including
// subagents"); the page's working line tells the two apart
const iconWorking = (s) => !!s.busy || !!(Array.isArray(s.background) && s.background.length);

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
      const black = blackTwin(glyph);
      if (exists(black)) return { light: at(black), dark: at(glyph) };
      return typeof pj.icon === 'string' && pj.icon ? at(pj.icon) : at(glyph);
    }
    if (glyph) return at(glyph);
    return typeof pj.icon === 'string' && pj.icon ? at(pj.icon) : undefined;
  } catch (_) { return undefined; }
}

/** A tab's name without the marks a tab's title carries while its session waits, or carried while it worked before its icon spun. */
function tabName(label) { return String(label || '').replace(/^\u25cf /, '').replace(/ \u2026$/, ''); }

/** The time of day now, as 09:05. */
function timeOfDay() { const at = new Date(); return [at.getHours(), at.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'); }

const isTabOf = (type) => (t) => !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(type));
/** Whether an editor tab is a chat's: of this window's own, of another window's (note 225), and of either. */
const isOwnTab = isTabOf(PANEL_TYPE), isSharedTab = isTabOf(SHARED_TYPE), isChatTab = (t) => isOwnTab(t) || isSharedTab(t);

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
  // an email thread tab (the Email part): its copy, or null while the tab is hidden
  { viewType: 'pigeon.thread', command: 'pigeon.activeThreadFile', label: 'Email thread' },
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
/**
 * The remote that this window is on, for a drop's vscode-remote URIs (note 223): its authority (`ssh-remote+host`), or
 * none in a local window. VS Code tells an extension its kind alone (env.remoteName) and gives the folders as local
 * ones. The whole of it is only in the address that a page of the window, `webview`, loads a file from:
 * `vscode-remote+<authority>.vscode-resource…`, with each character that is no letter or digit as `-` and four hex
 * digits.
 */
function remoteAuthorities(webview) {
  const [, coded] = /^vscode-remote\+([^.]+)\./.exec(webview.asWebviewUri(vscode.Uri.file('/')).authority) || [];
  return coded ? [coded.replace(/-([0-9a-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))] : [];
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
    return { block: ['', '', '<ide_context>', `Active file: ${frontFile} (${frontLabel || front.label})`, '</ide_context>'].join('\n'), tag: path.basename(frontFile), what: `${frontLabel || front.label} ${frontFile}`, file: frontFile };
  }
  const within = (abs) => { const r = path.relative(base, abs); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : abs; };
  if (shownFile) {
    const file = within(shownFile);
    return { block: ['', '', '<ide_context>', `Active file: ${file}`, '</ide_context>'].join('\n'), tag: path.basename(file), what: `file ${file}`, file: shownFile };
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
  return { block: lines.join('\n'), tag, what, file: ed.document.uri.fsPath };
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
const TOPIC_TIMEOUT_MS = 30000;   // a tab's topic: Haiku's answer is not waited for longer; the topic stays as it was
const LINES_TIMEOUT_MS = 60000;   // a Needs you conversation's TL;DR (note 630): stopped after this, and nothing kept
const RUNS_CAP = 100;   // Needs you's runs a day, every window's together, from local midnight (note 610): none past it
const RUNS_USED = `the day's ${RUNS_CAP} runs are used`;   // past RUNS_CAP: a run's none, and itemLinesReady's why
const SKILL_CHECKS_CAP = 100;   // checks of repos' skills for Cursor a day, counted apart from Needs you's runs (note 253)
const TODO_READS_CAP = 200;   // and readings of to-dos for a time, apart from both (note 290): one that waits a day long for a connection starts some 27 in each window
const TODO_READS_USED = `the day's ${TODO_READS_CAP} readings of to-dos are used`;
const TODO_OFFERS_CAP = 100;   // and of chats' answers, for a to-do to offer
const TODO_OFFERS_USED = `the day's ${TODO_OFFERS_CAP} readings of answers are used`;
const CODEX_CHECKS_KEY = 'agents.codexChecks';   // globalState: each codex program's check (note 631), the last few
const CODEX_CHECKS_KEPT = 20;
const CODEX_VERSION_MS = 10000;   // `codex --version`, for a check's key: stopped after this, the version then unknown
const CODEX_VERSION_FRESH_MS = 600000;   // a version heard longer ago isn't trusted by itemLinesReady: the run asks again
const PACK_LIST_MS = 10000;      // a plugin list (note 251): none, for what is installed, if it has not answered by then
const PACK_INSTALL_MS = 180000;  // one command of a skill pack's Install
const PACK_FRESH_MS = 30000;     // a plugin list read this recently is not read again as a card opens (listFresh)
const HEADLESS_END_MS = 5000;     // a headless run that is stopped is waited for this long at most (runHeadless)
const REPOS_SWEEP_MS = 30000;      // after a window's start, the copies that nobody needs are deleted (note 253)
/**
 * A headless `claude`'s --settings (a tab's topic, a TL;DR made ahead, a plugin command): the settings its process is
 * given, and no hooks at all, so the run sets nothing else going (command-line settings rank above the user's files). As
 * an object: runHeadless makes the argument of it, as its process starts.
 */
function headlessSettingsArgs(settings) { return ['--settings', Object.assign({ disableAllHooks: true }, settings || {})]; }
/** How long the answer of a small model that is asked in the background is waited for. */
function linesTimeout() { return Number(process.env.PERCH_LINES_TIMEOUT_MS) || LINES_TIMEOUT_MS; }
/**
 * The secret check program's folder (note 720), where a tab keeps its session's mark (Sends) beside the program's own, so a
 * session resumed in a terminal keeps it. Undefined when it can't be told (no home folder): the tab then marks nothing.
 */
function secretCheckDir() { try { return require('./secretHookInstall').paths().dir; } catch (_) { return undefined; } }
/** The key a Claude tab's check holds what it hid in MCP answers under, in this window's secret values (note 723). */
function claudeTabKey(id) { return 'claude-tab:' + id; }
const isFolder = (p) => { try { return require('fs').statSync(p).isDirectory(); } catch (_) { return false; } };
const PR_NONE_TTL_MS = 10 * 60000;   // findPrSession: a PR no session was found for is looked for again after this long
const PR_CHAT_BEGAN_MS = 10 * 60000;   // onlyMentioned: a chat made for a PR began with its record, or no more than this from it
const AT_LIST_MS = 30000;   // the @ list: a folder's files are listed again after this long
// the machine's codebase search service (note 241): a window's file is written again, and the service looked for, this
// often; after a start the next waits SERVICE_WAIT_MS, then twice as long each time, up to SERVICE_WAIT_MAX_MS
const SERVICE_TICK_MS = 60000;
const SERVICE_WAIT_MS = 30000;
const SERVICE_WAIT_MAX_MS = 1800000;

function cfg(key) { return vscode.workspace.getConfiguration('agents').get(key); }
/** A setting of any part, by its whole key, as the Rules tab's lines have it: its section, and its key in that. */
function inSection(key) { const dot = key.indexOf('.'); return [vscode.workspace.getConfiguration(key.slice(0, dot)), key.slice(dot + 1)]; }
function settingNow(key) { const [c, k] = inSection(key); return c.get(k); }
/**
 * Writes one, for every window of this editor; an agents.* one that the workspace has a value of its own for, there, as
 * the user's would change nothing. The other parts' are the user's alone (scope application).
 */
async function writeSetting(key, value) {
  const [c, k] = inSection(key), T = vscode.ConfigurationTarget;
  const here = key.startsWith('agents.') && c.inspect(k).workspaceValue !== undefined;
  await c.update(k, value, here ? T.Workspace : T.Global);
}
// Agentic Works' own rules that the small models go by, each as the document of its address that a click there opens
const OWN_RULES = new Map([[Topic.DEFAULT_RULE, Topic.defaultRule], [NeedsRule.DEFAULT_RULE, NeedsRule.defaultRule],
  [TodoTime.RULE, TodoTime.ruleDoc], [TodoOffer.RULE, TodoOffer.ruleDoc]]);
// the sections of the settings those lines read: each one's own, and what says whether its part is on
const RULE_SECTIONS = [...new Set(RuleLines.LINES.flatMap((l) => [l.setting, ...l.needs]).filter(Boolean).map((key) => key.slice(0, key.lastIndexOf('.'))))];
/**
 * Whether tabs have topics (agents.topic.enabled, on unless set to false; Sean, 2026-12-12: "not everyone will want it").
 * Off: none is asked for, shown or typed, and a tab keeps the one it had, for when they're switched on again.
 */
function topicsOn() { return cfg('topic.enabled') !== false; }
/**
 * Whether the TL;DRs of Needs you are made ahead (agents.needsYouTldr.enabled, on unless set to false; note 630). Off,
 * perch.makeItemLines runs nothing, and perch.itemLinesReady says so.
 */
function tldrOn() { return cfg('needsYouTldr.enabled') !== false; }
/**
 * Whether a TL;DR run asked to judge also says whether the conversation asks something of him
 * (agents.needsYouFilter.enabled, on unless set to false; note 610). Off, no run is asked for a verdict; the day's
 * runs are capped all the same.
 */
function filterOn() { return cfg('needsYouFilter.enabled') !== false; }
/**
 * Whether to-dos are read for a time, and alert then (agents.todoAlerts.enabled, on unless set to false; note 290). Off,
 * none is read, and there is no bell, pulse or number; the alerts that are set stay so, for when it is on again.
 */
function todoAlertsOn() { return cfg('todoAlerts.enabled') !== false; }
/**
 * Whether what an answer leaves the user to do later is offered as a to-do (agents.todoOffers.enabled, on unless set to
 * false; note 290). Off while to-dos don't alert: its alert is what such a to-do is for.
 */
function todoOffersOn() { return cfg('todoOffers.enabled') !== false && todoAlertsOn(); }
/**
 * What is kept of a TL;DR run's answer (note 630): hidden, cut, hidden again, fitted. Hidden whole first, so no key is
 * cut in two before the rules see it; cut to its first two lines, their markdown taken out until none is left; each
 * hidden again, for a key the cut joined by taking markdown out of it; each fitted to 200 characters, for a longer
 * placeholder standing in it, by the length rule alone, so nothing after the last hiding can join a key again. A line
 * that comes back empty goes.
 */
function tldrLines(out) { return ItemLines.cut(hideText(out)).map((l) => ItemLines.fit(hideText(l))).filter(Boolean); }
/**
 * A TL;DR run's folder (note 630): one of its own that only the user can write, ~/.cache/agentic-works/tldr, made when
 * missing. Not the system's temporary folder, which is shared on Linux: a headless Claude Code reads the settings and
 * the CLAUDE.md files of the folder it runs in and of those above it.
 */
function tldrDir() {
  const dir = require('path').join(require('os').homedir(), '.cache', 'agentic-works', 'tldr');
  require('fs').mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
/** What a throw says, as a none's or a why's text: its message, else "an error". Never throws itself. */
function thrownText(e) {
  try { const t = e && e.message; return typeof t === 'string' && t ? t : 'an error'; } catch (_) { return 'an error'; }
}
function defaultEffort(kind) { return String((kind === 'claude' ? cfg('claude.effort') : cfg('codex.reasoningEffort')) || ''); }
function defaultModel(kind) { return String((kind === 'claude' ? cfg('claude.model') : cfg('codex.model')) || ''); }
function defaultMode(kind) { return kind === 'claude' ? (cfg('claude.permissionMode') || 'default') : (cfg('codex.sandboxMode') || 'workspace-write'); }
/**
 * A vendor's models as the footer offers them to go on in, from its catalog `cat` (none: still loading, or none to be
 * had): default first, with each model's own efforts.
 */
function switchModels(kind, cat) {
  const d = cat && cat.defaultModel;
  const model = (value, label, m) => ({
    value, label,
    efforts: [...new Set(((m && m.efforts) || (!cat ? EFFORTS[kind] : [])).filter(Boolean))],
    defaultEffort: String((m && m.defaultEffort) || ''),
  });
  return [model('', 'default' + (d && d.label ? ' · ' + d.label : ''), d), ...((cat && cat.models) || []).map((m) => model(m.value, m.label, m))];
}
/** How Claude Code says fast mode stands in a session (its fast_mode_state): on, paused after a rate limit, off. */
const FAST_STATES = ['on', 'cooldown', 'off'];
/**
 * Claude Code's reasons for not giving fast mode (its fast_mode_disabled_reason), each in plain words; `model` is the
 * tab's, by name. For want of usage credits it says where they are had, the plan's own usage not paying for fast mode,
 * and by an admin on another page than one's own; the page draws each address as a link.
 */
const FAST_OFF = new Map([
  ['free', () => 'it needs a paid plan, or purchased credits on an API key'],
  ['preference', () => 'your organization has it turned off'],
  ['extra_usage_disabled', () => 'it needs usage credits, and they are off or used up for this account. They are bought apart from the plan, at https://claude.ai/settings/usage (on a Team or Enterprise plan, by an admin, at https://claude.ai/admin-settings/usage)'],
  ['network_error', () => 'Claude Code could not check for it (a network error)'],
  ['unknown', () => 'it is unavailable right now'],
  ['not_first_party', () => 'it is only on the Anthropic API, not on this backend'],
  ['disabled_by_env', () => 'it is turned off in this environment'],
  ['model_not_allowed', (model) => `${model} was refused it for this account`],
  ['sdk_opt_in_required', () => 'this Claude Code did not take the switch from Agentic Works'],
]);
/**
 * The line a tab says when it asked for fast mode and is on standard speed (Session.fastSaid): Claude Code's reason
 * `why` in plain words; a change it did not take ('error'), with its own words `text`; with no reason, or one there
 * are no words for here, what it reports of the model, by name.
 */
function fastOffNote(why, text, model) {
  const words = why === 'error' ? 'Claude Code could not change it' + fastWords(text)
    : FAST_OFF.has(why) ? FAST_OFF.get(why)(model) : `Claude Code reports it off on ${model}`;
  return `Fast mode is off: ${words}. This tab runs at standard speed.`;
}
/** Claude Code's own words for a change of fast mode it did not take, as a line gives them: in brackets, or nothing with none. */
function fastWords(text) { const said = String(text || '').trim().replace(/\.$/, ''); return said ? ` (${said})` : ''; }
/**
 * The line a tab says when Claude Code did not take a turn-off of fast mode (Session.fastSaid), with its words `text`:
 * the tab is at standard speed by its own account alone, and its process may be billing at the fast rate still.
 */
function fastUnsureNote(text) { return `Fast mode may still be on: Claude Code could not turn it off${fastWords(text)}. The next message shows how it stands.`; }
/**
 * What a tab says of its fast-mode toggle (Session.setFast). Turned on, when it starts, with what it costs (FAST_COST),
 * a stray click on it being one that costs money: from the next message, or, while a turn runs, when that turn ends,
 * a turn going on at the speed it began with (ClaudeAgent.setFast). Turned off while a turn runs, that it stops then,
 * which is said too when it goes off there by other than the toggle (Session.fastGone); in an idle tab the toggle
 * going grey is all there is to say.
 */
const FAST_STARTS = { idle: 'Fast mode is on from the next message.', busy: 'Fast mode starts when this turn ends.' };
const FAST_STOPS = 'Fast mode stops when this turn ends.';
/** Whether a profile has models of its own, loaded for it (PerchView.profileCatalog): a Claude one's on Bedrock, on an Anthropic API key, or on a sign-in in a folder of its own. */
function ownModels(p) { return p.vendor === 'claude' && (p.way === 'bedrock' || p.way === 'apiKey' || (p.way === 'signIn' && !isDefaultFolder(p.folder || '~/.claude'))); }
/** What such a list is loaded with, as text to compare: the settings and the environment of a launch (`opts`, claudeLaunchOf's). It holds a key's key: never shown or logged. */
function listLaunch(opts) { return JSON.stringify([launchSettings(opts), opts.env, opts.unset]); }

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

/** A key check (checkKey) the gateway answered by taking the key: it works, with or without the company's required model. */
const keyTaken = (check) => !!check && (check.verdict === 'works' || check.verdict === 'missingModel');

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

/**
 * A box with a line added (a Teams message's Ask, note 224): the line alone in an empty box, else on a line of its own
 * after the draft, the draft's trailing space dropped. A box whose last line is the line already is left as it is. The
 * page does the same with its box (webview.js, onALine).
 */
function onALine(box, text) {
  const b = String(box || '').replace(/\s+$/, ''), t = text.replace(/\s+$/, '');
  if (!b) return text;
  if (b === t || b.endsWith('\n' + t)) return box;
  return b + '\n' + text;
}

/**
 * `by` of what is kept or told of a message: which page of another window wrote it (guestPages.js), and its number
 * there, as '<key>#<n>'; '<key>#0' is a page's with no number of its own. What the chat's own page wrote has none.
 */
const byOf = ({ by }) => (by ? { by } : {});
/** The key and the number that a `by` has: a key is the other window's word, and may have a # of its own. */
const writtenBy = (by) => { const [, key, n] = /^(.*)#(\d+)$/s.exec(by) || []; return { key, n: Number(n) }; };

class Session {
  constructor(view, { id, kind, title, titled, unsaved, named, mode, effort, model, fast, ide, resume, location, paneled, costSoFar, kept, profile, wayWanted, gatewayCost, gatewayEstimate, periods, left, handoff, wholes, records, dir, chosenOn, perBackend, itemKey, tip, itemWaiting, topic, pack, packTold, packMissing, packWhenIdle, alone, pickedAt }) {
    this.view = view;
    this.id = id || randomUUID();
    this.kind = kind;
    this.title = title;
    this.titled = !!titled;          // true once the title came from the first message, or from the user
    this.unsaved = !!unsaved;        // the user's name for it has yet to reach the agent's own record of the session
    this.named = !!named;            // the user named this tab: its title is theirs, and the agent's own title for the session does not replace it
    // the skill pack this chat runs with (note 251): chosen when the tab is made, or the default for a tab kept from before
    // packs; packTold is the pack its agent was last told of, the same at first so that nothing is told later
    this.pack = isPack(pack) ? pack : this.view.defaultPack();
    this.packTold = isPack(packTold) ? packTold : this.pack;
    this.packMissing = isPack(packMissing) ? packMissing : null;   // the pack this chat wanted and its profile lacked: it works without one until Install (packCheck)
    // a pick made while the chat worked, taken up once it is idle (setPack); one kept from a window that went meanwhile is
    // the chat's pack now, its process having gone with the window
    this.packWhenIdle = null;
    if (isPack(packWhenIdle)) this.pack = packWhenIdle;
    this.runPack = null;             // the pack its process was started with: its own, or none where that is not installed (ensureAgent)
    this.packSending = null;         // the pack the running turn tells the agent of (packTell), until that turn ends
    this.packStarting = null;        // the process a switch started at once, until it is seen to start: its command list, or a turn (switchPack)
    this.packErrors = new WeakSet();  // its errors already looked at (post)
    this.packLoad = null;            // the packs its process loaded, from its command list (loadedPacks); null until the list arrives
    this.packLoadSaid = null;        // the process whose packs loaded were said to be other than its own (packLoadedSay)
    this.packSkill = null;           // pstack's last skill in this chat, for the pill and card (note 251), and the turn that called it (packSkillSince)
    this.packSkillSince = 0;
    this.packInstall = {};           // { [packId]: 'installing' | 'failed: <last line>' }, what the card's rows say
    this.mode = mode || defaultMode(kind);
    this.model = typeof model === 'string' ? model : defaultModel(kind);     // '' = the agent's default model
    this.effort = typeof effort === 'string' ? effort : defaultEffort(kind);  // '' = the model's default effort
    // claude only: fast mode, turned on and off with the footer's toggle (setFast): the tab's own, saved with it, never
    // the profile's choice for new tabs (noteChoice). fastState is how its process says it stands: 'on', 'cooldown'
    // (paused after a rate limit), 'off'; '' with no process, before it has said (fastSaid), and from when the tab asks
    // it for a change until it says again (tellFast)
    this.fast = kind === 'claude' && fast === true;
    this.fastState = '';
    this.actualModel = '';           // what the agent reported it is really running
    this.swap = null;                // claude only: Claude Code moved this session to another model after a refusal: { from, to, category }
    this.search = '';                // the folders the agent's process searches (codeindex/), as it was given them; '' for none
    this.companyServer = '';         // codex only: the company's server as its process was given it, as JSON (syncCompanyServer)
    this.backend = '';               // the backend this tab's agent runs on: Claude's started on, Codex's 'chatgpt', 'api' or 'bedrock'
    // the id of the profile this tab runs on (note 230), one of its vendor's; '' for none, which runs on the machine's own
    // settings (R14, R22). A Claude tab is saved with its way as `gateway` and `own` beside it too (placeState)
    this.profile = typeof profile === 'string' ? profile : '';
    // one of today's ways it was asked onto (LEGACY_WAYS) whose profile could not be made, the list being unreadable or
    // unwritable; it keeps the way, saved as an older build saves it, until a send makes the profile
    this.wayWanted = !this.profile && LEGACY_WAYS[kind].includes(wayWanted) ? wayWanted : '';
    // claude only, a profile in a group (note 232): whether this tab is set to that account, or follows the group
    // (follow), each message going to the first account with room (onward)
    this.alone = kind === 'claude' && alone === true;
    this.onward = new CarryOn(this);
    // what a move to another account takes along (letGo), and a restart or a pick by hand doesn't (dropGrants): what an
    // Always allowed for the session (sessionGrants.js), and where the process went from the tab's mode by itself
    // (modeSaid), null or { mode }, for Plan with `was` and `from`. Neither is saved
    this.grants = null;
    this.inMode = null;
    this.saidMode = '';              // the mode the process there is last said, at its start the one it is started in
    this.afterPlan = '';             // for one started in the middle of a plan, the mode to go on in after it
    // claude only, while it hasn't answered every pick of a mode (setMode): how many are `left`, and where the tab goes
    // `back` to when the last is refused
    this.modePicks = null;
    this.bypassSaid = 0;             // of the Bypass picked last, what the chat has said (bypassNote): 1 that it waits, 2 also what it ends
    this.ranOn = '';                 // the profile its agent started on, or moved to (syncCodexLaunch); '' for none
    this.moveWhenIdle = false;       // a profile picked during a turn, which the process moves to once it ends (setProfile)
    // what its process was last given: on Codex, the key and Bedrock settings ({ apiKey, bedrock }, each or null); on
    // Claude, its gateway file's variables ({ gateway }: gatewayChanged), its Anthropic API key ({ key }: keyChanged) or, on
    // Bedrock, what ~/.claude/settings.json names for it ({ names }: namesChanged), with what its requests carry of the
    // machine's own request headers ({ headers }: headersChanged). Null while it has no process
    this.launched = null;
    // claude only, an org that refuses another account's session (note 230; ownerRefused): whether the running turn was
    // refused so, acted on as it ends (copyRefused); the message that started it, with its attachments, a Codex
    // turn's too; and, while that message goes again to a copy of the session, { of: the session copied }, until that
    // turn ends. Codex only: whether the running turn's thread was refused by its provider (crossed), acted on as it ends
    // (crossRefused)
    this.ownerRefusal = false;
    this.turnSent = null;
    this.queuedClaudeSends = new WeakMap();   // attachments of queued Claude messages, by their transcript event
    // claude only: the messages its process has and hasn't answered, in the order they went (dispatch), each
    // { composed, qid, ids, carried, went, up, recall }: the message as compose gave it; its bubble's id, '' for one
    // that wasn't queued; every id it went under; what went with it once, { handoff, records, tldr, pack } (how many
    // records, the pack it told of or ''), and the tab's `handoff` and `tldr` then, as it may have others once that is
    // known; whether a turn has taken it up; and of one the user took back (unqueue), 'asked', then what the page was
    // told, 'gone', or 'late' for one a turn had, with that page as `asker`. One that was answered isn't kept: after a
    // /clear the conversation doesn't hold it, and it would look like one that never got there. Of those with which a
    // wait or a move ended, `clicked` is where he ended it, for the box that they come back to (at, putBack). Of a
    // /clear, `cleared` once the chat is on the conversation that came of it (clearing)
    this.turnMessages = [];
    this.turnText = [];              // what the user wrote that the running turn has: each message's { text, by } (byOf)
    this.turnLines = [];             // and the lines of those messages, until that turn is over (isOpen)
    // claude only, what tells whether an answer ends a mark (accountSaid): when the running turn's first message went
    // out, and each queued one, by its transcript event; and what its process last said of a limit, past a turn's end
    this.turnFrom = 0; this.queuedFrom = new WeakMap(); this.limitLast = null;
    this.copying = null;
    this.crossedTurn = false;
    // claude only: the profile the model and effort are for ('' for none), and what the tab had on each profile it left,
    // for its return. An earlier build's, by backend, is not carried over (R8): the tab's own model is its profile's
    this.chosenOn = typeof chosenOn === 'string' && chosenOn && !LEGACY_BACKENDS.includes(chosenOn) ? chosenOn : this.backendKey();
    this.perBackend = {};
    for (const [k, v] of Object.entries(perBackend && typeof perBackend === 'object' ? perBackend : {})) { const c = choiceOf(v); if (c && !LEGACY_BACKENDS.includes(k)) this.perBackend[k] = c; }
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
    this.tasksStopping = new Set();  // claude only: the ids of tasks in the background the user asked to stop, till Claude Code lists them no more
    // messages that wait in the tab itself: Codex's, for the running turn to end; and Claude's, { qid, composed },
    // typed while the turn goes from one account to another (onward.keeps), for the next process. And those that send
    // holds back for a moment, before they are put together: { composed: { text } } alone
    this.queue = []; this.held = [];
    this.thumbs = [];                // the thumbnails of each message sent, until the agent reports the message and they join it
    this.kept = Array.isArray(kept) ? kept : [];   // the thumbnails of every message sent with images, oldest first, saved with the tab: the agent's record has the images, not these
    this.ide = ide === undefined ? cfg('ideContext') !== false : !!ide;   // attach the active file and selection to each message, as the vendors' own panels do
    // the box of the chat's own page: chips, atOffer, prefill and focusBox. A page that another window shows has a box
    // of its own (guestPages.js). What comes back to it while that page isn't there is kept across a reload, words and
    // files, till the page takes it (onward.boxed)
    // the files and folders added to the next message (note 223), { id, path, dir }: made here only, the page names them by
    // id; else not kept across a reload. atOffer: the @ list last answered, by key, which a pick names
    this.chips = []; this.atOffer = new Map();
    this.location = location === 'sidebar' || location === 'editor' ? location : view.where();   // which surface shows this tab
    this.paneled = !!paneled;        // an editor tab has been opened for it at some point, so VS Code will restore that tab
    this.prefill = '';               // text waiting for a page that is not ready yet
    this.focusBox = false;           // the keyboard for its box, waiting for a page not ready yet (addSession, a first run's tab, focusTab, deliver)
    this.boxShots = [];              // pictures for its box, from that of another page, waiting for a page not ready yet (takeBox)
    this.backs = 0;                  // how often messages were put back in a box of this chat's (putBack)
    this.clicked = undefined;        // the page where the user does something in this chat, while that is done (at)
    this.anyway = false;             // he has said that an agent may run here beside another window's (runAnyway); not kept over a reload
    this.yielded = false;            // another window goes on with the chat (yields), and nothing was done with it here since (takeIt)
    // a folder of its own for the agent's process, when its session ran in another than the window's (perch.openPrSession):
    // Claude Code keeps sessions per project folder, so a resume runs where the session ran. Null follows the window.
    this.dir = typeof dir === 'string' && dir ? dir : null;
    // the item (a ticket, a PR, a Teams chat) this tab is the chat of (perch.openItemChat), and that item's tooltip, shown
    // ahead of the tab's own; '' for a plain tab. The claim on making the item's chat is held until its session id comes.
    // A tab made for its item waits for its first message (itemWaiting), its box empty: a click on the item shows it,
    // however long it waits, and after a reload it claims the item again (makeItemChat, restore)
    this.itemKey = typeof itemKey === 'string' ? itemKey : '';
    this.tip = typeof tip === 'string' ? tip : '';
    this.itemWaiting = !!itemWaiting && !!this.itemKey;
    // a few words on what the tab is about, shown while it works (src/topic.js); kept across turns and with the tab.
    // topicAsks counts the questions put to Haiku about it, so that only the latest message's answer is taken. One kept
    // with a label before it ("new topic: ...", as Haiku had answered once) comes back without it, and one that is no
    // topic ("NEW", "NEW: SAME", as an earlier version kept) as none (Topic.kept).
    this.topic = typeof topic === 'string' ? Topic.kept(topic) : '';
    this.topicAsks = 0;
    // the to-do that is offered under the agent's last answer (note 290), until the user's next message. Not saved
    const offerLine = () => `to-do of tab ${this.id.slice(0, 8)} "${this.title}"`;
    this.offer = createChatOffer({ isOn: () => todoOffersOn() && !this.disposed, ask: (question) => this.view.askAboutOffer(this, question, offerLine()),
      add: (todo) => this.view.todos.add(todo), changed: () => this.view.sendTabs(), log: (l) => this.view.trace(`${offerLine()}: ${l}`), now: () => this.view.now(), zone: () => this.view.zone });
    this.claimFile = '';
    this.reconcile();
    this.agentSessionId = resume || null;
    this.newTo = ''; this.newAsks = 0;   // the conversation last looked for as the Sessions list hadn't it, and how often (listNew)
    this.naming = 0;                 // names given to this chat that are still on their way to its record (saveName)
    // the vendors this tab has been on, in order, each with its agent's session (note 222); the last is the current one.
    // A tab that has never switched has one. A Claude period whose session went on in a copy (note 230) keeps the
    // sessions it is a copy of, oldest first (copyOf): the tab is found by them too (owner, publishOpen). Each keeps the
    // profile its last turn started on ('' for none; not known for one this build has not run, or a thread a provider
    // refused): a Codex thread can't go on on another provider (crossOver). A Codex stretch begun as a new thread where
    // nothing of the one before it could be handed over keeps where it runs (lost), for its divider to say so
    const copyOf = (p) => (Array.isArray(p.copyOf) ? p.copyOf.filter((id) => typeof id === 'string' && id) : []);
    this.periods = Array.isArray(periods) && periods.length && periods[periods.length - 1].kind === kind
      ? periods.filter((p) => p && (p.kind === 'claude' || p.kind === 'codex')).map((p) => Object.assign({ kind: p.kind, resume: p.resume || null, said: p.said !== false }, typeof p.note === 'string' ? { note: p.note } : {}, p.warn ? { warn: true } : {}, copyOf(p).length ? { copyOf: copyOf(p) } : {}, typeof p.profile === 'string' ? { profile: p.profile } : {}, typeof p.lost === 'string' && p.lost ? { lost: p.lost } : {}))
      : [{ kind, resume: this.agentSessionId, said: !!this.agentSessionId }];   // said: something was said in it, or it opened on a record that has words
    this.periods[this.periods.length - 1].resume = this.agentSessionId;
    view.picks.began(this, pickedAt);   // and `pickedAt`: when each of the five that chatPicks.js keeps was picked last
    this.left = left && typeof left === 'object' ? left : {};       // a vendor this tab left: its settings and its session, for a switch back
    this.handoff = handoff && typeof handoff.text === 'string' ? handoff : null;   // the earlier conversation, sent ahead of the first message after a switch
    // how many whole threads this tab has handed over (wholeHandoff): each one's file has a name of its own, never used
    // again in the tab, as a thread told to read it may (R36)
    this.wholes = Number.isInteger(wholes) && wholes > 0 ? wholes : 0;
    this.records = Array.isArray(records) ? records.filter((r) => typeof r === 'string' && r) : [];   // sentences for the record (a PR merged: perch.notePrMerged), sent with the next message
    this.recordsSent = 0;            // how many of them the running turn carries: let go as it ends, sent again if it never got going
    this.recordsGone = 0;            // how many have been let go since the tab opened: a line's place, less this, is where it is now (secretTell)
    // the TL;DR Ask drew at the end of the chat (note 630, showTldr), sent with the next message as a marked block,
    // and whether the running turn carries it: let go as that turn ends, as the records are. Not kept with the tab
    // (toState): a reload drops the drawing and the block together
    this.tldr = null; this.tldrSent = false;
    this.phase = null;               // the workflow phase, { phase, skill } (src/phase.js); in memory only, a Claude session's read back from the record
    this.skillCalls = new Map();     // the main conversation's workflow Skill calls (Codex: its skill reads) awaiting their result, id -> { skill, args }
    this.phaseOf = new Map();        // claude session id -> its phase as last known, or null: a switch back reads no record again
    this.progress = null;            // claude only, in Build: { done, total } of the plan's tasks, from its SDD ledger (taskProgress); else null
    this.ledgers = [];               // the SDD ledgers this tab's tool calls named, as ledgerOfInput found them, the newest first
    this.progressAt = 0; this.progressReading = false; this.progressAgain = false;
    this.agent = null;               // started lazily on first message
    this.lastGone = null;            // while the one before is to end: a promise that settles once it is gone (letGo)
    this.history = [];
    this.pending = new Map();        // permission id -> resolve
    this.busy = false;
    this.doneAt = 0;                 // when its last turn ended (view.now), 0 for none since the window opened (toRow)
    this.needsRuleWas = null;        // the user's own rule for Needs you (linesNow) as the work going on began (needsRuleSaid)
    this.attention = false;          // a prompt is waiting while the tab is not active
    this.lastStatus = this.idleStatus();
    // what it knows of its conversations, which another window may write in while this one has no claim on them
    this.lastRead = new LastRead(this, (of, id, was) => recordNow(of, id, { dir: this.workdir(), was }));
    // settles once that is read, or can't be: what waited in the tab as its window went is shown behind it (onward)
    this.past = this.periods.length > 1 || resume ? this.readPast() : null;
    // its phase after that: the search can take a second or more, and the transcript waits for nothing (note 281)
    if (this.past) this.past.then(() => { if (this.kind === 'claude') this.loadPhase(this.agentSessionId); });
  }

  /** This tab's profile, or null: it has none, or its profile is listed nowhere, or not as its vendor's (gone). */
  profileOf() {
    const p = this.profile ? this.view.profileOf(this.profile) : null;
    return p && p.vendor === this.kind ? p : null;
  }
  /** The way this tab connects by (profiles.js WAY_LABELS): its profile's, else that of the way it waits on; '' for none. */
  way() { const p = this.profileOf(); return p ? p.way : this.wayWanted ? SHAPES[this.wayWanted].way : ''; }
  /** Claude only: whether this tab runs through a gateway (src/gateway.js): its profile's way, else the way it waits on. */
  onGateway() { return this.kind === 'claude' && this.way() === 'gateway'; }
  /** The gateway a gateway tab runs through, as its file reads now: its profile's own file, else the window's (the company's). */
  gatewayOf() { const p = this.profileOf(); return this.view.profileCtx().gateway(p && p.gatewayFile); }
  /**
   * What this Claude tab's gateway file has now that its process was not started with (launched): 'key', 'settings' (its
   * address, or a model name), or '' for nothing. A process keeps what it started with for as long as it runs, so a key
   * saved in the gateway's form or Change…, here or in another window, or by hand, reaches the tab only with a new one
   * (send). A file no process could start on, gone or half edited, is no change: the process goes on with what it has.
   */
  gatewayChanged() {
    const given = this.launched && this.launched.gateway, gw = given ? this.gatewayOf() : null;
    if (!gw || !gw.ok) return '';
    const key = (vars) => Gateway.TOKEN_VARS.map((k) => vars[k]).find(Boolean);
    if (key(gw.vars) !== key(given)) return 'key';
    return Object.keys({ ...given, ...gw.vars }).some((k) => gw.vars[k] !== given[k]) ? 'settings' : '';   // one added, changed or gone; their order is nothing
  }
  /**
   * Whether this Claude tab's profile has another Anthropic API key in its file now than its process was started with
   * (launched), which it keeps, as a gateway's keeps its file's: one pasted in Connect Claude for a profile that was there,
   * or saved in another window, or by hand, reaches the tab only with a new one (send). A file with no key, on which no
   * process could start, is no change: the process goes on with what it has.
   */
  keyChanged() {
    const given = this.launched && this.launched.key, now = given ? keyOf(this.profileOf(), this.view.profileCtx()) : '';
    return !!now && now !== given;
  }
  /**
   * Whether ~/.claude/settings.json gives Bedrock other models, or betas switch, now (gateway.bedrockNames) than this
   * Claude tab's process was started with (launched), which it keeps, as a gateway's keeps its file's: they reach the tab
   * only with a new one (send). A file that can't be read as JSON, half saved say, is no change: the process goes on.
   */
  namesChanged() {
    const given = this.launched && this.launched.names, now = given ? bedrockNamesOf(this.view.profileCtx()) : null;
    return !!now && JSON.stringify(now) !== JSON.stringify(given);
  }
  /**
   * Whether this Claude tab's requests would carry others of the machine's own request headers now
   * (profileLaunch.headersOf) than its process sends, so that a new one is needed (send). A process told which keeps to
   * those (launched). One told nothing takes up what ~/.claude/settings.json has by itself, whomever it is for by then,
   * and goes on sending what was taken out of the file. While it can't be told whose they are, or with a gateway file no
   * process could start on, nothing has changed.
   */
  headersChanged() {
    const had = this.launched && this.launched.headers;   // none on Codex
    if (!had) return false;
    const { gw, headers } = this.claudeLaunch();
    if ((gw && !gw.ok) || headers.unknown) return false;
    if (had.told || headers.told) return !had.told || headers.text !== had.text;
    if (headers.text !== had.text && !headers.saved) return true;   // taken out of the file
    this.launched.headers = headers;   // taken up as it runs
    return false;
  }
  /**
   * Whether the machine's gateway pin (machinePinned) came or went since this Claude tab's process started. A running
   * Claude Code takes up the file's new gateway on its own, so a tab off the gateway would end up on it: a new process
   * gets the settings that keep it where it is (send). A file that can't be read now is no change (namesChanged).
   */
  pinChanged() {
    const file = this.view.userSettings();
    return !!file && this.pinnedAtStart !== this.view.machinePinned(file);
  }
  /**
   * Whether the next message is to go to a new process, as this tab's holds what is no more so: null if not, or while
   * it works; else why, in the `note` for the user, if one is due, and whether they are told of work that ends with it.
   * `bypass`: for a Bypass that waits, and nothing else. A message sent (send) and a wait's end (CarryOn.resumes) go by
   * it.
   * @returns {{ note: string, tellsWork: boolean, bypass?: boolean }|null}
   */
  outdated() {
    if (this.busy) return null;
    const on = (why, tellsWork) => ({ note: `${why}; the conversation continues, the prompt cache starts over.`, tellsWork });
    // Claude Code refused the login its process holds: a fresh process reads the login there now
    if (this.kind === 'claude' && this.agent && this.relogin) return { note: '', tellsWork: false };
    // the machine's gateway pin came or went since this process started (pinChanged): a new one has the settings that
    // keep a tab off the gateway where it is
    if (this.kind === 'claude' && this.agent && !this.onGateway() && this.pinChanged()) return on('Claude Code\'s gateway settings changed, so this tab restarts on its own backend', false);
    // the gateway's file has a key, address or model name this process was not started with (gatewayChanged), an API
    // key's another key (keyChanged), ~/.claude/settings.json other models for Bedrock (namesChanged), or this tab's
    // requests would carry others of the machine's own headers (headersChanged): a new one has things as they are
    const changed = this.gatewayChanged();
    if (changed) return on(`The gateway's ${changed} changed, so this tab restarts on ${changed === 'key' ? 'the new one' : 'them'}`, true);
    if (this.keyChanged()) return on('The API key changed, so this tab restarts on the new one', true);
    if (this.namesChanged()) return on('The settings for Bedrock in ~/.claude/settings.json changed, so this tab restarts', true);
    if (this.headersChanged()) return on('The request headers for this tab (ANTHROPIC_CUSTOM_HEADERS) changed, so this tab restarts', true);
    // Bypass, picked since its process was started in another mode: a new one is in it, and reads the same prompt cache
    if (this.bypassWaits()) return { note: '', tellsWork: true, bypass: true };
    return null;
  }
  /**
   * Whether this tab runs through the window's gateway file: on the company's profile, or another on the same file (or
   * waiting on the gateway's way). The company's budget and the walkthrough's gateway are that file's; a gateway profile
   * with a file of its own has neither.
   */
  onWindowGateway() {
    if (!this.onGateway()) return false;
    const p = this.profileOf();
    return !p || !p.gatewayFile || this.view.isWindowGatewayFile(Gateway.expandHome(p.gatewayFile, require('os').homedir()));
  }
  /**
   * Where the tab is, as it is saved (toState) and left on a vendor (switchVendor): its profile, and a Claude tab's way
   * as a build without profiles saved and reads it, `gateway` and the backend of its own (`own`, '' to follow the
   * window), so that such a build, opening the same state, keeps it where it is (R44); restore and profileBack go by the
   * profile. A way waiting on its profile is saved as that build saves a tab, with no profile: the next start maps it
   * again (R42).
   */
  placeState() {
    const way = this.way(), older = { gateway: way === 'gateway', own: way === 'gateway' ? '' : BACKEND_OF_WAY[way] || '' };
    if (this.wayWanted) return older;
    return this.kind === 'claude' ? Object.assign({ profile: this.profile }, older) : { profile: this.profile };
  }

  /**
   * Where this tab's agent runs, for a switch to say where the conversation goes: a Claude tab's profile by its name, a
   * Codex tab's service by name; and the account it is billed to when that is the user's own rather than the vendor's
   * ('aws' for Bedrock, 'gateway'), else ''.
   */
  where() {
    if (this.kind !== 'claude') return codexWhere(this.codexLaunch().backend);   // the tab's own profile's
    const p = this.profileOf(), way = this.way(), m = this.view.meter;
    const account = way === 'bedrock' ? 'aws' : way === 'gateway' ? 'gateway' : '';
    if (p) return { kind: 'claude', name: p.name, account };
    if (way) return { kind: 'claude', name: WAITING_WAY_NAMES[way], account };   // a way waiting on its profile
    // none: the machine's own settings
    return m && m.backend() === 'api' ? { kind: 'claude', name: 'API / Bedrock', account: 'aws' } : { kind: 'claude', name: 'your Claude subscription', account: '' };
  }
  /**
   * The hand-off the next message carries (this.handoff), of `r` (handoffText's, or wholeText's) sent from `sources`, where
   * each part of it was said (as where() says it), to `to`; null for none. Its divider names each, and is marked when one
   * leaves an account of the user's own (Bedrock, a gateway) for another's (handed).
   */
  handoffFor(r, sources, to) {
    return r ? Object.assign({ text: r.text, messages: r.inlineMessages, total: r.messages, tokens: r.tokens, fits: r.fits }, this.handed(sources, to)) : null;
  }
  /**
   * A hand-off's way, from `sources` to `to`: the route its divider says, whether it leaves an account of the user's own,
   * and the sources themselves (from), kept with it for a hand-off that goes on somewhere else (crossOver).
   */
  handed(sources, to) {
    return { route: `sent from ${sources.map((f) => `${VENDOR[f.kind]} on ${f.name}`).join(' and ')} to ${VENDOR[to.kind]} on ${to.name}`, leaves: sources.some((f) => f.account && f.account !== to.account), from: sources };
  }
  /**
   * The backend a Codex profile runs on ('chatgpt', 'api' or 'bedrock'): '' (none) is the machine's own login (R22). Null
   * for one listed nowhere, or not Codex's, or none known (undefined).
   */
  codexBackendOf(id) {
    if (id === '') return 'chatgpt';
    const p = typeof id === 'string' ? this.view.profileOf(id) : null;
    return p && p.vendor === 'codex' ? CODEX_BACKEND_OF_WAY[p.way] || null : null;
  }
  /**
   * Whether a Codex thread made on profile `from` can't go on on profile `to`: one runs on Bedrock and the other on
   * OpenAI (the ChatGPT login or a key), and a thread's reasoning is encrypted for the provider that made it. Where
   * either is not known, no: the provider says so if it refuses (crossed).
   */
  crosses(from, to) {
    const a = this.codexBackendOf(from), b = this.codexBackendOf(to);
    return !!(a && b && (a === 'bedrock') !== (b === 'bedrock'));
  }
  /** The profile the tab's stretch on `kind`'s session `id` last ran a turn on (its period's); undefined when not known. */
  ranProfile(kind, id) {
    const p = this.periods.slice().reverse().find((x) => x.kind === kind && x.resume === id && typeof x.profile === 'string');
    return p ? p.profile : undefined;
  }

  /**
   * What this tab's switch to a vendor says in its transcript: the divider. `lost`: where a new Codex thread runs that
   * was handed nothing of the one before it, which could not go on there (crossOver).
   */
  switchNote(p) {
    const h = p.handoff;
    return { kind: 'note', vendor: p.kind, ...(p.live && h ? { actions: [{ id: 'handoffPreview', label: 'Preview' }] } : {}), ...(h && h.leaves ? { level: 'warn' } : {}), text: `Continued on ${VENDOR[p.kind]}${p.model ? ' with ' + p.model : ''}` + (h ? ` · read ${h.messages} message${h.messages === 1 ? '' : 's'} of the conversation above (about ${Math.max(1, Math.round(h.tokens / 1000))}K tokens)${h.fits ? '' : `, all ${h.total} in a file`}` : '') + (h && h.route ? ` · ${h.route}` : '') + (p.resumed ? ` · its own conversation from before goes on` : '') + (p.lost ? ` · a new thread on ${p.lost}: nothing of the earlier thread could be read to hand over` : '') };
  }

  /**
   * What was said in the tab's conversation is read, and goes in place of a note that says that it isn't shown. `was`:
   * the lines the tab had of it, where it reads it again (LastRead.again).
   */
  readPast(was) {
    const { kind, agentSessionId: id } = this, many = this.periods.length > 1;
    this.history.push(this.resumed = { kind: 'note', text: many ? 'earlier transcript is not shown yet, the agents still have it' : `resumed ${kind} session ${String(id).slice(0, 8)} · earlier transcript is not shown, the agent still has it` });
    return many ? this.loadPeriods() : this.loadPast(id, was);
  }

  /**
   * A tab that has been on both vendors: its transcript is read back from each agent's own record, in the order the tab
   * went, each record cut where the tab came back to it (Handoff.stretches), with the divider at each switch. A record's
   * stretches go to the tab's stretches on it from the newest back: Claude's record is read from its latest compaction
   * on, so a return before that has no handoff left to cut at, and the stretches read are the tab's newest ones; a
   * stretch of the tab's that went with the compaction shows nothing. A record with more stretches than the tab's on it
   * (one that came with a copy) gives the oldest together to the tab's first.
   */
  async loadPeriods() {
    const records = new Map(), { resumed } = this;   // its own note, as the tab can be read again meanwhile
    try {
      for (const p of this.periods) {
        const key = p.kind + ':' + p.resume;
        if (!p.resume || records.has(key)) continue;
        const past = await this.lastRead.reads(p.kind, p.resume, () => loadTranscript(p.kind, p.resume, { dir: this.workdir(), limit: Infinity, turns: true }));   // a tab's transcript: with its lines (note 221)
        records.set(key, Handoff.stretches(this.maskPast(past.events)));
      }
    } catch (_) { return; }   // the note stays: the agents have the transcript, the page does not
    const at = this.history.indexOf(resumed);
    if (this.disposed || at < 0) return;
    const events = [];
    // how many of the tab's stretches are on each record (a stretch with nothing said yet has nothing on record), and how
    // many of them have taken theirs so far
    const uses = new Map(), taken = new Map();
    for (const p of this.periods) if (p.resume && p.said) uses.set(p.kind + ':' + p.resume, (uses.get(p.kind + ':' + p.resume) || 0) + 1);
    this.periods.forEach((p, i) => {
      // the last switch's conversation not sent yet: its divider keeps its Preview through a reload
      const waiting = i === this.periods.length - 1 && this.handoff && !this.handoffSent;
      if (i) events.push(Object.assign(this.switchNote(Object.assign({}, p, waiting ? { live: true, handoff: this.handoff } : {})), p.note ? { text: p.note } : {}, p.warn ? { level: 'warn' } : {}));
      if (!p.resume || !p.said) return;
      const key = p.kind + ':' + p.resume, list = records.get(key) || [], j = taken.get(key) || 0;
      taken.set(key, j + 1);
      const extra = list.length - uses.get(key);   // below 0 where a compaction took the oldest
      for (const stretch of j === 0 && extra > 0 ? list.slice(0, extra + 1) : [list[j + extra]]) if (stretch) events.push(...stretch);
    });
    const last = lastEntries(events, MAX_PAST_SHOWN), earlier = last.earlier;   // counted as one record's are: a turn's end is no entry
    const shown = earlier ? [{ kind: 'note', text: `${earlier} earlier entries are not shown, the agents still have them` }, ...last.events] : events;
    this.history.splice(at, 1, ...shown);
    this.resumed = null;
    this.cutHistory();
    this.view.replay(this);
  }

  /**
   * What the other vendor would be handed, were this tab to switch now: this vendor's part of the conversation since the
   * tab last came to it. A Codex thread that went on from another one, which could not cross providers (crossOver), began
   * with that thread whole: it goes too, as it arrived (R33). Null when there is nothing to hand over (no turn yet).
   */
  async prepareHandoff() {
    if (!this.agentSessionId) return null;
    const events = await Handoff.loadDiscussion(this.kind, this.agentSessionId, { dir: this.workdir() });
    const parts = Handoff.stretches(events, { own: VENDOR[this.kind] }), mine = parts[parts.length - 1];
    if (!mine || !mine.length) return null;
    const n = this.periods.length, file = Handoff.handoffFile(this.id, n);
    const cat = this.catalog(), model = this.running() ? modelLabel(cat, this.running()) || this.running() : this.model ? modelLabel(cat, this.model) || this.model : '';
    const r = Handoff.handoffText(mine, { agent: VENDOR[this.kind], model, cwd: this.workdir(), file, whole: true });
    if (!r.messages) return null;
    return Object.assign(r, { file });
  }

  /**
   * Go on in this tab with the other vendor (note 222). The conversation cannot move, so the new agent is given this one's
   * words ahead of the user's next message: a new conversation, or the one this tab had with that vendor before, which
   * goes on. It goes on on `profile` when that is listed and the vendor's, else where the tab was on that vendor, else
   * on the vendor's last used (R31); a profile not ready now holds the next message, as for any message. Settings are
   * the vendor's own: the model and effort given; `model: null` (the profile's own name, clicked) takes those last used
   * on that profile (lastOn, R30); with none given (the command), those the tab had on it before, else its defaults. A
   * mode is never carried across. A Codex thread the tab goes back to, made on the other provider, can't go on there
   * (crosses): a new thread is handed it whole, with this vendor's part after it (R33); a thread with no words of its
   * own, gone from the list say, only this vendor's part, and the divider says the thread could not be. Only an idle tab
   * switches. Throws when that thread's record can't be read, or a hand-off's file written; nothing has changed then,
   * but for the tab's count of whole hand-offs (wholeHandoff). To Claude, `group`, a group's key, is a pick of its row
   * (note 232): the tab follows it, on the account a message would go to now, on the model it takes there, whatever
   * `profile` says; `shown`: the account whose models the row showed. `alone`: with `profile`, a pick of an account's
   * own row in a group, which sets the tab to it; with neither, the tab is set as it was when it left that profile.
   * @param {'claude'|'codex'} kind
   * @param {{ model?: string|null, effort?: string, handoff?: object|null, profile?: string, group?: string,
   *   shown?: string, alone?: boolean }} [o]  `handoff` as prepareHandoff made it
   */
  switchVendor(kind, { model, effort, handoff, profile, group: key, shown, alone } = {}) {
    if ((kind !== 'claude' && kind !== 'codex') || kind === this.kind) return false;
    this.onward.cancel();                // before anything of it is read: a wait's messages go back in the box
    if (this.busy || this.pending.size) return false;
    const back = this.left[kind] || null;
    const groups = this.view.profileGroups, group = kind === 'claude' && typeof key === 'string' ? groups.named(key) : null;
    if (group) {
      profile = groups.startsOn(group, model === null ? this.lastOn(kind, back, { profile: group.ids[0] }, true).model : model);
      alone = false;
    }
    const picked = typeof profile === 'string' && profile ? this.view.profileOf(profile) : null, mine = !!(picked && picked.vendor === kind);
    const land = mine ? { profile: picked.id, wayWanted: '' } : this.view.profileBack(back, kind);
    const ran = kind === 'codex' && back && back.resume ? this.ranProfile('codex', back.resume) : undefined;
    const across = this.crosses(ran, land.profile);
    // the thread handed over whole, unless it has no words of its own: then what was said since goes as it is
    const read = across ? this.wholeHandoff(back.resume, handoff, back.model) : null, whole = read && read.own ? read : null;
    if (handoff && !handoff.fits) Handoff.writeHandoff(handoff.file, handoff.full);
    if (whole && !whole.fits) Handoff.writeHandoff(whole.file, whole.full);
    const from = this.where();
    if (this.kind === 'claude' && this.agentSessionId && this.phase) this.phaseOf.set(this.agentSessionId, this.phase);   // as it is now, live calls and all
    // (a way waiting on its profile leaves no profile: its way is mapped again on the way back)
    this.left[this.kind] = { model: this.model, effort: this.effort, mode: this.mode, modeAt: this.pickedAt.mode, ...this.placeState(), costSoFar: this.costSoFar, resume: this.agentSessionId, ...(this.alone ? { alone: true } : {}) };
    this.restart();
    delete this.left[kind];
    this.kind = kind;
    this.fast = false;                   // fast mode is not kept for a return: it is turned on again
    this.agentSessionId = back && back.resume && !across ? back.resume : null;
    // Picked from the list of where it lands. Under a group's row that list may have been another account's: then the
    // model and effort count as ones kept from before, which a list that only stands in doesn't judge (reconcile)
    const chosen = typeof model === 'string' && (typeof key !== 'string' || shown === land.profile);
    if (model === null) ({ model, effort } = this.lastOn(kind, back, land, mine, mine && alone === true));
    this.model = typeof model === 'string' ? model : back ? back.model : defaultModel(kind);
    // A model row in the footer sends the empty string deliberately: use that model's default even when this tab had an
    // explicit effort the last time it was on this vendor. With no effort choice (the command, or an internal return),
    // keep the old behaviour and restore what the tab had.
    this.effort = typeof effort === 'string' ? effort : back ? back.effort : defaultEffort(kind);
    // its mode: the one that it had there, or the default, or what he picked for that conversation in another window since
    // (note 225)
    const { mode, modeAt: at } = back && MODES[kind].includes(back.mode) ? back : { mode: kind === 'codex' && this.view.codexUnsandboxedHere() ? 'danger-full-access' : defaultMode(kind) };
    this.view.picks.comes(this, { kind, resume: back && back.resume, mode, at });
    ({ profile: this.profile, wayWanted: this.wayWanted } = land);
    this.alone = kind === 'claude' && (mine && alone !== undefined ? alone : !!back && back.alone === true && back.profile === this.profile);
    if (kind === 'claude') this.chosenOn = this.backendKey();   // the settings it comes back with are those of where it lands
    this.costSoFar = back && typeof back.costSoFar === 'number' ? back.costSoFar : null;
    this.context = null; this.respondedAt = 0; this.collab.clear(); this.queue = []; this.shown = []; this.via = {}; this.lastVia = ''; this.viaQueue = [];
    // none on arriving on Codex (until it opens a workflow skill), nor on a new Claude thread; back on a Claude session, the phase it had, else the one its record has
    this.phase = null; this.skillCalls.clear();
    if (kind === 'claude' && this.agentSessionId) { if (this.phaseOf.has(this.agentSessionId)) this.recordPhase(this.phaseOf.get(this.agentSessionId)); else this.loadPhase(this.agentSessionId); }
    this.reconcile(chosen);
    // where the conversation goes: from one company's service, or account, to another's. Said on the divider; marked when it
    // leaves an account of the user's own (Bedrock, a gateway) for a vendor's service. A thread handed over whole comes
    // from where it ran, then from here; one with no words, from here only, and the divider says it could not go (lost)
    const to = this.where(), went = whole || handoff, lost = across && !whole ? to.name : '';
    this.handoff = this.handoffFor(went, whole ? [codexWhere(this.codexBackendOf(ran)), ...(handoff ? [from] : [])] : [from], to);
    const divider = this.switchNote({ kind, model: this.dividerModel(), handoff: this.handoff, resumed: !!this.agentSessionId, live: true, lost });
    // a stretch in which nothing was said leaves nothing to read back: it is dropped, whether or not it resumed a record
    // (seen 2026-10-27: a tab switched back and forth without a word kept every empty stretch, and a reload then put the
    // records' stretches under the wrong dividers). A stretch that resumes a session knows the profile it last ran on
    const was = this.agentSessionId ? this.ranProfile(kind, this.agentSessionId) : undefined;
    if (this.periods.length && !this.periods[this.periods.length - 1].said) this.periods.pop();
    const prev = this.periods[this.periods.length - 1];
    if (!(prev && prev.kind === kind && prev.resume === this.agentSessionId)) this.periods.push(Object.assign({ kind, resume: this.agentSessionId, said: false, note: divider.text }, divider.level ? { warn: true } : {}, typeof was === 'string' ? { profile: was } : {}, lost ? { lost } : {}));   // else back where it was: that stretch goes on
    this.view.trace(`switched tab ${this.id.slice(0, 8)} "${this.title}": ${from.kind} → ${kind}, model ${JSON.stringify(this.model)}, effort ${JSON.stringify(this.effort)}${this.agentSessionId ? ', resuming ' + String(this.agentSessionId).slice(0, 8) : across ? `, a new conversation: ${String(back.resume).slice(0, 8)} can't cross providers` : ', a new conversation'}, profile ${JSON.stringify(this.profile)}`);
    this.post(divider);
    this.post({ kind: 'note', text: `Mode: ${MODE_NAMES[this.mode] || this.mode}, ${VENDOR[kind]}'s own${back ? ', as this tab had it' : ''}. ` + (this.agentSessionId ? `Its earlier conversation is read from the prompt cache if that is still warm.` : `The prompt cache starts cold.`) + (this.handoff ? ' The conversation above goes with your next message.' : '') });
    this.packCheck(true);                // its pack, kept: said where the other program lacks it
    if (this.alone) this.view.profileGroups.tabsStay();   // its account may have left the group meanwhile
    this.view.persist();
    this.view.vendorChanged(this);
    return true;
  }

  /**
   * The model and effort last used on profile `land` of vendor `kind`, for a switch to it by the profile's own name
   * (R30): the tab's own if it left that vendor there, or, where it will follow a group, on any account of that group
   * (`back`; an older build's, which names no profile, is where the tab lands unless a profile of that vendor's was
   * `picked`); else, for Claude, what a tab that follows takes there (choiceOn: one that comes back set to an account
   * has had its own already); else the vendor's default. `alone`: the tab is to be set to that account, so what it, or
   * any tab, had on another of the group doesn't count.
   */
  lastOn(kind, back, land, picked, alone = false) {
    const group = kind === 'claude' && land.profile ? this.view.profileGroups.follows({ kind, profile: land.profile, alone }) : null;
    const there = (id) => id === land.profile || (!!group && group.ids.includes(id));
    const own = back && (typeof back.profile === 'string' ? there(back.profile) : !picked);
    if (own) return { model: typeof back.model === 'string' ? back.model : defaultModel(kind), effort: typeof back.effort === 'string' ? back.effort : defaultEffort(kind) };
    const had = kind === 'claude' && land.profile ? this.choiceOn(land.profile, alone) : null;
    return had || { model: defaultModel(kind), effort: defaultEffort(kind) };
  }

  /**
   * A Codex thread's whole conversation as a hand-off (Handoff.wholeText), for a new thread where it can't go on (R33):
   * every message, the hand-offs it received as they arrived, and after them `pending`, a hand-off not sent yet (a return
   * from Claude: the stretch since); over the budget, the rest is for its file (`file`, which the caller writes). Null
   * when there is nothing to hand over; `own`, the thread's own messages, 0 when its record has none (gone: deleted from
   * the list, say). Read at once, as Codex keeps a thread in one file: the turn about to start waits for nothing
   * (codexTurn). Throws when the record can't be read, its folder listed included. Its file's name is one the tab never
   * used before (R36): a thread handed one may read it long after, whatever crosses come later.
   * @param {string} id  the thread
   * @param {{ text: string }|null} pending
   * @param {string} model  the model the thread ran, for the text to name
   */
  wholeHandoff(id, pending, model) {
    const events = codexTranscript(id, { strict: true });
    const file = Handoff.handoffFile(this.id, `w${++this.wholes}-whole`), cat = this.view.catalog.codex;
    const r = Handoff.wholeText(events, { agent: VENDOR.codex, model: model ? modelLabel(cat, model) || model : '', cwd: this.workdir(), file, pending: pending ? pending.text : '' });
    return r.messages ? Object.assign(r, { file }) : null;
  }

  /** The model a switch's divider names: the tab's, else its catalog's default. */
  dividerModel() {
    const cat = this.catalog();
    return this.model ? modelLabel(cat, this.model) || this.model : (cat && cat.defaultModel && cat.defaultModel.label) || '';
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
    const text = this.switchNote({ kind: this.kind, model: this.dividerModel(), handoff: this.handoff, resumed: false, lost: p.lost }).text;
    if (text === p.note) return;
    h.text = p.note = text;
    this.view.replay(this);
  }

  /** Put what was said before in place of the note that says it is not shown. It is read from the agent's own record. */
  async loadPast(id, was) {
    const { resumed } = this;   // its own, as the tab can be read again meanwhile
    let past; try { past = await this.lastRead.reads(this.kind, id, () => loadTranscript(this.kind, id, { dir: this.workdir(), turns: true })); } catch (_) { return; }   // the note stays as it is: the agent has the transcript, the page does not
    const at = this.history.indexOf(resumed);
    if (this.disposed || at < 0 || !past || !past.events.length) return;
    this.maskPast(past.events);
    // the transcript speaks for itself; only what is missing from it is said, where it is missing
    const cut = past.earlier ? [{ kind: 'note', text: `${past.earlier} earlier entries are not shown, the agent still has them` }] : [];
    // the record has the images themselves, too large to show; the thumbnails saved with the tab rejoin the last messages that had images
    const withImages = past.events.filter((e) => e.kind === 'user' && e.images);
    if (was) {   // of those read again some may be another window's: a line's thumbnails go to the message of its words
      const had = was.filter((h) => h.thumbs);
      for (const e of withImages) { const i = had.findIndex((h) => h.text === e.text); if (i >= 0) e.thumbs = had.splice(i, 1)[0].thumbs; }
    } else for (let i = withImages.length - 1, k = this.kept.length - 1; i >= 0 && k >= 0; i--, k--) if (this.kept[k].some(Boolean)) withImages[i].thumbs = this.kept[k];
    this.history.splice(at, 1, ...cut, ...past.events);
    this.resumed = null;
    this.cutHistory();
    this.view.replay(this);
  }

  /** The folder this tab's agent runs in: its own, else the window's. */
  workdir() { return this.dir || cwd(); }

  // ---- the workflow phase (note 252): the main conversation only; on Codex, from the skills it opens itself (note 251)

  /** A workflow skill has run, or the user started one: the phase is its phase. Any other skill leaves the phase as it is. */
  setPhase(skill, args) {
    if (pluginOfSkill(skill) === 'pstack') this.notePackSkill(skill);
    const phase = phaseOfSkill(skill);
    if (!phase) return;
    const hints = Object.assign({}, typeof args === 'string' && args.trim() ? { args: args.trim() } : {}, phase === 'Build' && this.ledgers.length ? { ledgers: this.ledgers.slice() } : {});
    if (this.phase && this.phase.phase === phase && this.phase.skill === skill) {
      if (phase === 'Build' && hints.args && hints.args !== this.phase.args) { this.phase = Object.assign({}, this.phase, hints); this.refreshProgress(true); }
      return;
    }
    this.phase = Object.assign({ phase, skill }, hints); this.progress = null;
    this.view.sendTabs();
    this.refreshProgress(true);
  }
  /** pstack's last skill, called in the turn under way (note 251): its pill names it while that turn runs. */
  notePackSkill(skill) {
    if (this.packSkill === skill && this.packSkillSince === this.busySince) return;
    this.packSkill = skill; this.packSkillSince = this.busySince;
    this.view.sendTabs();
  }
  /**
   * A skill Codex opened itself, reading its SKILL.md from a plugin or its own skill folders (note 251, Codex): its phase, as
   * a Claude Skill call's, once the read has come back without error. The main conversation's only.
   */
  watchCodexSkill(ev) {
    if (ev.kind === 'tool_use' && ev.name === 'shell' && !ev.sub && !ev.update && ev.input) {
      const home = process.env.CODEX_HOME;
      const skill = skillOfCommand(ev.input.command, { homes: home ? [home.replace(/\/+$/, '')] : [] });
      if (skill) this.skillCalls.set(ev.id, { skill });
    } else if (ev.kind === 'tool_result' && this.skillCalls.has(ev.id)) {
      const { skill } = this.skillCalls.get(ev.id); this.skillCalls.delete(ev.id);
      if (!ev.isError) this.setPhase(skill);
    }
  }
  /** The phase a session's record has (claudePhase), unless the tab has one already from what happened since it opened. */
  recordPhase(found) {
    if (this.kind !== 'claude' || this.phase || !found || !found.phase) return;
    this.phase = phaseCopy(found); this.progress = null;
    this.view.sendTabs();
    this.refreshProgress(true);
  }
  /** A Claude session's phase as its record has it, kept unless the tab knows it already: its own calls are newer. */
  keepPhase(id, found) { if (id && !this.phaseOf.has(id)) this.phaseOf.set(id, found && found.phase ? phaseCopy(found) : null); }
  /** The phase of the Claude session the tab is on, not known yet: read from its whole record, or what was added since the last time. */
  async loadPhase(id) {
    if (!id || this.disposed) return;
    const found = await claudePhase(id, { dir: this.workdir(), kept: this.view.phases });
    this.keepPhase(id, found);
    if (!this.disposed && this.kind === 'claude' && this.agentSessionId === id) this.recordPhase(found);
  }
  /** A Skill call of the main conversation counts once its result is in and is not an error. */
  watchSkill(ev) {
    if (ev.kind === 'tool_use') { const l = ledgerOfInput(ev.input); if (l) this.noteLedger(l); }   // any tool call, a sub-agent's too
    if (ev.kind === 'tool_use' && ev.name === 'Skill' && !ev.sub && ev.input && (phaseOfSkill(ev.input.skill) || pluginOfSkill(ev.input.skill) === 'pstack')) this.skillCalls.set(ev.id, ev.input);
    else if (ev.kind === 'tool_result' && this.skillCalls.has(ev.id)) { const i = this.skillCalls.get(ev.id); this.skillCalls.delete(ev.id); if (!ev.isError) this.setPhase(i.skill, i.args); }
    else if (ev.kind === 'tool_result' && !ev.sub) this.refreshProgress(false);   // the ledger may have moved on: read again, at most every couple of seconds
  }

  // ---- Build's task count (Sean, 2026-11-24): '5/9' on the pill, from the SDD ledgers the session named, the newest that
  // can be read of its plan's, else the one its plan has (src/phase.js taskProgress); read again as the phase is set, as
  // tool calls come back, and as a turn ends
  /** A tool call named an SDD ledger: in Build, it is the first tried. */
  noteLedger(l) {
    this.ledgers = withLedger(this.ledgers, l);
    if (!this.phase || this.phase.phase !== 'Build' || (this.phase.ledgers || [])[0] === l) return;
    this.phase = Object.assign({}, this.phase, { ledgers: withLedger(this.phase.ledgers, l) }); this.refreshProgress(true);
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
  /**
   * A Claude tab's choices are its profile's (PerchView.profileCatalog): on a gateway, the file's names (src/gateway.js),
   * not Claude Code's catalog. With none, a way waiting on its profile: the gateway's, else the subscription's.
   */
  catalog() {
    if (this.kind !== 'claude') return this.view.catalog[this.kind] || null;
    const p = this.profileOf();
    return p ? this.view.profileCatalog(p) : this.onGateway() ? this.view.gatewayCatalog() : this.view.catalog.claude || null;
  }
  /**
   * Whether the tab's profile has a list of its own that isn't here yet, so that another stands in for it, or none does
   * (PerchView.profileCatalog). That one names the models to pick from. Of what the tab has already it says nothing: its
   * model goes with its process (processModel), and its effort and fast mode are judged as the profile's own list comes
   * (listCame).
   */
  standIn() { const p = this.profileOf(); return !!p && this.view.standsIn(p); }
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
  /**
   * Keep effort valid for the selected model. Returns true if it had to change. While a list stands in for the tab's own
   * (standIn), one kept from before is any the vendor has, as with no list; with a model just `picked` from it, one of its.
   */
  reconcile(picked = false) {
    const listed = this.allowedEfforts();   // first: a tab just made has its list asked for here
    if ((!picked && this.standIn() ? EFFORTS[this.kind] : listed).includes(this.effort)) return false;
    this.effort = ''; return true;
  }
  /**
   * Claude on default, off the gateway, while its process runs: the model the process says it is running. The catalog
   * names the default by what a new session starts on, and a session can leave that: chosen in a running session,
   * default is Claude Code's built-in one.
   */
  runningDefault() { return this.kind === 'claude' && !this.onGateway() && !this.model && this.agent ? this.running() : ''; }
  /**
   * Whether this Claude tab is on another profile than its process: one picked during a turn, which the tab moves to as
   * the process is next idle (setProfile). Until then it runs that turn, and those queued in it, on the profile the tab
   * leaves. The tab's model, effort and fast mode are its next process's: this one isn't told of a change to them (but
   * that fast mode goes: tellFast), and what it says of its own is no word on the tab's. A Codex tab's process stays, and
   * is told as ever: each of its turns, a queued one too, starts on what the tab has then (codexTurn).
   */
  leaving() { return this.kind === 'claude' && this.moveWhenIdle; }
  /**
   * The model the process runs, as Claude Code last said: the one it moved the session to after a refusal, which holds
   * until another is chosen (a report naming the model asked for does not undo it), else the one the process reports.
   * Said also of a process the tab leaves, whose account is still the one that answers or refuses.
   */
  said() { return this.swap ? this.swap.to : this.actualModel; }
  /** The model the session runs, as said; '' while the tab leaves that process (leaving). */
  running() { return this.leaving() ? '' : this.said(); }
  /**
   * The model this session is meant to run, as an id: the one Claude Code moved it off, else the one chosen, by the id
   * the catalog resolves it to. '' on default, whose label follows what the session runs, for a name the catalog lacks,
   * and while the tab leaves its process (leaving), the one chosen being the next one's.
   */
  wanted() {
    if (this.swap) return this.swap.from;
    if (!this.model || this.leaving()) return '';
    const m = this.entryOf(this.model);
    return m ? m.resolved || m.value : '';
  }
  /**
   * Claude off the gateway, while its process runs: the model the session runs when it is not the one meant, for the
   * pill to name, as { model, label, title }; else null. Claude Code moves a session itself when the model's safeguards
   * refuse a response: it retries the response on a fallback model and keeps the session there.
   */
  offModel() {
    if (this.kind !== 'claude' || this.onGateway() || !this.agent) return null;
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
  /**
   * The models the pill's list offers (note 212), default first: each with the efforts it takes, its default effort
   * where the agent says one (Codex), and `fast` when it has fast mode (a Claude model, where Claude Code says so). The
   * default's are those of the model a session on default runs: the one it runs now, else the one new sessions start on.
   */
  modelOptions() {
    const cat = this.catalog(); const d = cat && cat.defaultModel;
    const live = this.runningDefault();
    const name = live ? modelLabel(cat, live) : d && d.label;
    const title = live && live !== (d && d.model) ? 'Claude Code says this session is running ' + live + (d && d.label ? '; new sessions start on ' + d.label : '') + '.'
      : d && d.description ? d.description : 'The model the agent picks by default';
    const own = (m, v) => ({ efforts: this.effortsOf(v), defaultEffort: String((m && m.defaultEffort) || ''), ...(m && m.fast ? { fast: true } : {}) });
    const opts = [{ value: '', label: 'default' + (name ? ' · ' + name : ''), title, ...own(this.defaultEntry(), '') }];
    for (const v of this.allowedModels().slice(1)) { const m = this.entryOf(v); opts.push({ value: v, label: this.nameOf(v), title: m ? m.description : 'not in the agent\'s model list', ...(m && m.group ? { group: m.group } : {}), ...own(m, v) }); }
    return opts;
  }
  /** The catalog's entry for the model a session on default runs: the one it runs now, else the one new sessions start on; null with no catalog. */
  defaultEntry() { const cat = this.catalog(); return cat ? modelEntry(cat, this.runningDefault()) || cat.defaultModel || null : null; }
  /**
   * The efforts model `v` takes ('' for default), as the list offers them and a pick is checked: its entry's; of a model
   * the catalog lacks, any the catalog lists; with no catalog yet, the vendor's own.
   */
  effortsOf(v) {
    const cat = this.catalog();
    if (!cat) return EFFORTS[this.kind].filter(Boolean);
    const m = v ? this.entryOf(v) : this.defaultEntry();
    return m ? m.efforts : [...new Set(cat.models.flatMap((x) => x.efforts))];
  }
  /**
   * Whether the tab's model has fast mode, as its catalog says (the `fast` only Claude's entries have, models.js): a
   * Claude model on a sign-in or an API key; none on Bedrock, nor on a gateway.
   */
  fastOffered() { const m = this.selectedModel(); return !!(m && m.fast); }
  /**
   * Fast mode stays only on a model that has it, once its catalog says: whether it had to go. A list that stands in for
   * the tab's own (standIn) says so of a model just `picked` from it alone.
   */
  settleFast(picked = false) {
    if (!this.fast || (!picked && this.standIn()) || !this.catalog() || this.fastOffered()) return false;
    this.fast = false; return true;
  }
  /**
   * Fast mode after a pick of a model (choose, setModel): it stays only on a model that has it (settleFast). A pick of
   * default in a running session is not judged before its process has said what it runs: that is Claude Code's
   * built-in default there, which the model new sessions start on need not be. Fast mode stays as it was, and Claude
   * Code says how it stands on that model (fastSaid). In a tab that leaves its process (leaving), default is what the
   * next one starts on, and is judged at once.
   */
  settlePickedFast() { return !this.model && this.agent && !this.leaving() && !this.running() ? false : this.settleFast(true); }
  /**
   * The tab's fast mode, told to its process (ClaudeAgent.setFast). What the process said before is of before the
   * change, so it is forgotten here: the tab's choice stands in on the toggle, which so follows a click at once, until
   * the process says again with the next turn (fastSaid; a turn under way goes on at the speed it began with, and the
   * agent passes on nothing it says). Only a Claude tab has it to tell. One the tab leaves (leaving) is not told it is
   * on: a turn queued in it would run fast, and be paid for so, on the account the tab leaves.
   */
  tellFast() {
    if (!this.agent) return;
    this.fastState = '';
    if (!(this.fast && this.leaving())) this.agent.setFast(this.fast);
  }
  /**
   * Fast mode gone from a tab that had it, by other than its toggle (a model with none, another profile, a model list
   * with none for its model): its process is told, and while a turn runs it is said, as the toggle says it
   * (FAST_STOPS): that turn goes on as it began, with the toggle gone.
   */
  fastGone() {
    this.tellFast();
    if (this.busy) this.post({ kind: 'note', text: FAST_STOPS });
  }
  /**
   * The footer's fast-mode toggle (note 212): on or off, a Claude tab's alone, and on only for a model that has it
   * (fastOffered). Off is also for what its process says is on, or paused, in a tab that did not choose it. Asked for
   * as it stands already, or with a word that is neither true nor false, it is nothing. The tab keeps it, its process
   * is told, and what there is to say of it is said (FAST_STARTS, FAST_STOPS).
   */
  setFast(on) {
    if (this.kind !== 'claude' || typeof on !== 'boolean') return;
    if (on ? this.fast || !this.fastOffered() : !(this.fast || this.fastState === 'on' || this.fastState === 'cooldown')) return;
    this.fast = on;
    this.view.persist();
    this.tellFast();
    if (on) this.post({ kind: 'note', text: (this.busy ? FAST_STARTS.busy : FAST_STARTS.idle) + ' ' + FAST_COST });
    else if (this.busy) this.post({ kind: 'note', text: FAST_STOPS });
  }
  /**
   * How fast mode stands, as the tab's process says (ClaudeAgent's `fast` events): kept for the toggle, which draws it.
   * Off for a tab that asked for it is Claude Code not giving it (no usage credits, the organization has it off, the
   * model the session runs has none): the tab is on standard speed from here, why is said in a line, and its process
   * is told, so that nothing turns it on behind the tab. 'pending' is Claude Code still checking: nothing yet. A
   * change it did not take (`why` 'error') is said the same way, with its words, and its process told off the same:
   * its answer does not say the change was left undone. A turn-off it did not take, that one or any other, leaves the
   * tab at standard speed by its own account alone: that is said (fastUnsureNote), and it is not asked again, the
   * next turn saying how it stands. Of a process the tab leaves (leaving), that alone is heard: only off was asked of it,
   * and how it stands there is nothing to the tab.
   */
  fastSaid(ev) {
    if (this.kind !== 'claude') return;
    const leaving = this.leaving(), failed = ev.why === 'error', state = !leaving && FAST_STATES.includes(ev.state) ? ev.state : '';
    const refused = this.fast && !leaving && (failed || (state === 'off' && ev.why !== 'pending'));
    const was = this.fastState;
    if (state) this.fastState = state;
    if (refused) {
      const cat = this.catalog();
      const name = this.model ? this.nameOf(this.model) : modelLabel(cat, this.running()) || (cat && cat.defaultModel && cat.defaultModel.label) || 'this model';
      this.fast = false;
      this.view.persist();
      this.post({ kind: 'note', level: 'warn', text: fastOffNote(ev.why, ev.text, name) });
      this.tellFast();
    } else if (failed) this.post({ kind: 'note', level: 'warn', text: fastUnsureNote(ev.text) });
    if (refused || was !== this.fastState) this.view.sendTabs();
  }
  /**
   * The work over, and the user's own rule for Needs you isn't what it was as that began (note 612): said under the
   * answer, by its lines, and that it was switched off or on (note 613). A page or a ticket the tab read could have
   * talked it into that, and a Codex tab writes there without asking, as a Claude tab does in a mode that asks for
   * nothing. Nothing tells who wrote it, so each tab at work then says it.
   */
  needsRuleSaid() {
    const was = this.needsRuleWas;
    this.needsRuleWas = null;
    const text = was === null ? '' : NeedsRule.changeNote(was, NeedsRule.linesNow());
    if (text) this.post({ kind: 'note', text, actions: [{ id: 'needsYouRule', label: 'Open the File' }] });
  }
  effortOptions() {
    const m = this.selectedModel(); const d = m && m.defaultEffort;
    return this.allowedEfforts().map((v) => (v ? { value: v, label: v } : { value: '', label: 'default' + (d ? ' · ' + d : '') }));
  }

  post(ev) {
    // a key in a tool's output is never kept or shown (note 720): masked where the host first has it, before the history and the page
    if (this.kind === 'claude' && ev.kind === 'tool_result' && typeof ev.text === 'string') ev = Object.assign({}, ev, { text: maskText(ev.text, this.view.toolCheckConfig(this)) });
    if (this.kind === 'claude' && (ev.kind === 'tool_use' || ev.kind === 'tool_result')) this.watchSkill(ev);   // the workflow phase (note 252)
    if (this.kind === 'codex' && (ev.kind === 'tool_use' || ev.kind === 'tool_result')) this.watchCodexSkill(ev);
    // the files the first turn's main conversation Reads (note 224, "A tab that read an item"); a sub-agent's are not its own
    if (this.kind === 'claude' && this.itemScan && ev.kind === 'tool_use' && ev.name === 'Read' && !ev.sub && ev.input && typeof ev.input.file_path === 'string'
      && !this.itemScan.reads.includes(ev.input.file_path)) this.itemScan.reads.push(ev.input.file_path);
    // Codex's own word that its ChatGPT login was refused (revoked, invalidated, ended), from a process on that login:
    // acted on once the error is shown
    const refusedLogin = ev.kind === 'error' && this.kind === 'codex' && this.backend === 'chatgpt' && codexAuth.refused(ev.text);
    // Codex's Linux sandbox is bubblewrap, which needs user namespaces; a container that forbids them fails every command this way
    if (ev.kind === 'tool_result' && this.kind === 'codex' && this.mode !== 'danger-full-access' && !this.sandboxAsked && /bwrap: No permissions to create a new namespace/.test(String(ev.text))) { this.sandboxAsked = true; this.view.codexNoSandbox(this); }
    // the org's refusal of another account's session (note 230): acted on as the turn ends (copyRefused), or at once in
    // one that went on by itself, whose messages the conversation's file accounts for (onward)
    if (this.kind === 'claude' && this.busy && !this.onward.going && ownerRefused(ev)) this.ownerRefusal = true;
    // a process a switch started that ends before its first turn: said as the switch's failure, in place of its error. An
    // error from one that goes on (a mode it could not set) is its own. ClaudeAgent ends its run just after it says why
    // (_run's finally, in the same tick), so one not ended yet is looked at again once that has run
    if (ev.kind === 'error' && this.packStarting && this.packStarting === this.agent && !this.busy && !this.packErrors.has(ev)) {
      const agent = this.agent;
      if (agent.ended) { this.packFailed(ev.text); return; }
      this.packErrors.add(ev);
      queueMicrotask(() => { if (agent.ended && this.packStarting === agent) this.packFailed(ev.text); else if (this.agent === agent) this.post(ev); });
      return;
    }
    if (ANSWERING.has(ev.kind)) this.view.listNew(this);   // its agent has a record of the chat by then, or in a moment
    switch (ev.kind) {
      case 'status':
        this.lastStatus = ev.text;
        // the page shows whether a session works at the foot of its transcript; anything else an agent reports is part of the transcript
        if (!/^(idle|working|ready)\b/.test(String(ev.text))) this.post({ kind: 'note', text: String(ev.text) });
        break;
      case 'busy':
        // the next queued message starts now, staying busy, on its profile's launch as it is now (codexTurn): in a new
        // process and thread, handed the conversation, where the thread can't go on there (crossOver). Its profile unable
        // to run a turn, or the conversation another window's, it and those behind it go back in the box, and the end
        // of the turn is the tab's as with none queued; as they do behind a thread the provider refused (crossRefused)
        if (!ev.busy) this.turnLines = [];
        if (!ev.busy && this.kind === 'codex' && this.queue.length && this.agent && !this.stopping && !this.crossedTurn) {
          if (this.mayRun() && this.codexTurn(this.queue[0].message.by)) {
            const next = this.queue.shift(), agent = this.ensureAgent(next.message.by), { first } = this.ahead(next.message.text), tell = this.packTell(next.message.text, false);
            this.markPeriod(); this.turnSent = next.message;
            this.started(next.qid); this.view.sendTabs();
            setImmediate(() => { if (this.agent === agent) agent.send(first + next.text + tell, next.shown, next.images); });
            return;
          }
          this.queueBack();
        }
        const stopped = this.stopping, isOver = !ev.busy && this.busy;
        this.stopping = false;
        if (ev.busy && !this.busy) this.needsRuleWas = NeedsRule.linesNow();   // looked at again as the work ends (needsRuleSaid)
        if (!ev.busy && this.kind === 'codex' && this.busy) { const t = setTimeout(() => this.view.meter.refreshCodex(), 400); if (t.unref) t.unref(); }   // Codex has just recorded its limits
        // a sign-in's turn over: its login's reading may have moved (the turn's use; a login its process renewed), asked
        // again, once a minute at most (R40)
        if (!ev.busy && this.kind === 'claude' && this.busy && this.view.meter) this.view.meter.turnEnded(this.view.signInFolder(this.view.profileOf(this.ranOn)));
        if (ev.busy && !this.busy) { this.busySince = Date.now(); this.turnFrom = this.view.now(); this.refusedTurn = false; this.refusedSaid = false; } else if (!ev.busy) this.busySince = 0;
        if (ev.busy) this.packStarting = null;      // a turn began: the process a switch started is up
        else this.packSending = null;               // a turn that ended with no result told nothing: told again with the next message
        // a turn's end, which marks its tab in another window alone (note 225)
        if (isOver) { this.doneAt = this.view.now(); this.view.guests.mark(this); }
        this.busy = !!ev.busy; if (!this.busy) this.collab.clear();   // a turn's sub-agents end with its process
        // no message waits for its answer any more. Saved, as a /clear that was still on its way has come to nothing: the
        // mode that he picked behind it is for the conversation that the chat is on (chatPicks.js)
        if (!this.busy) { this.onward.idle(); this.turnMessages = []; this.lastRead.ended(); this.view.persist(); }
        this.view.sendTabs(); this.view.sendEvent(this.id, ev); this.post({ kind: 'status', text: this.busy ? 'working' : 'ready' });
        this.bypassNote();                                 // a turn that began by itself is in the mode of the process there
        if (!this.busy) this.needsRuleSaid();              // before what follows can start the tab's next turn
        // a tab named before its first turn: the agent has a record to write the name to now; one that can't be given
        // it is said where the turn's message was written
        if (!this.busy) this.view.saveName(this, this.uiFor((this.turnSent || {}).by));
        // an item's new chat whose first turn ended with no session id (not signed in, the gateway down): the claim goes,
        // the tab stays a plain chat, and the next click makes another
        if (!this.busy && this.itemKey && !this.agentSessionId && this.claimFile) { ItemChats.release(this.claimFile); this.claimFile = ''; }
        if (!this.busy) this.refreshProgress(true);        // Build's task count, as the turn leaves the ledger
        if (!this.busy) this.view.syncTitle(this);         // and a tab the user has not named takes the title its agent's record has by now
        if (!this.busy) this.view.listNew(this);           // a turn stopped, or failed, before any answer
        // the turn over: a move to another profile picked during it (setProfile), a restart asked for otherwise (the note
        // to give once restarted: codebase search's), a refusal of another account's session, and a Codex thread its
        // provider refused, made by one restart, each said; a refusal is then answered (copyRefused, crossRefused). A copy
        // that has answered is its items' chat from now on. A refused thread's turn the user stopped is left there: nothing
        // goes again
        if (!this.busy) {
          const refused = this.ownerRefusal, copying = this.copying, sent = this.turnSent, moved = this.moveWhenIdle, crossed = this.crossedTurn && !stopped;
          this.ownerRefusal = false; this.copying = null; this.turnSent = null; this.crossedTurn = false;
          if (copying && !refused && copying.of && this.agentSessionId && this.agentSessionId !== copying.of) this.view.itemsCopied(copying.of, this.agentSessionId);
          if (this.restartWhenIdle || moved || refused || crossed) {
            const said = [typeof this.restartWhenIdle === 'string' ? this.restartWhenIdle : '', moved ? `This tab is on ${this.profileName()} from the next message; the conversation continues, the prompt cache starts over.` : ''].filter(Boolean);
            // the conversation refused, alone: nobody picked anything, so the copy (copyRefused) has what a move would
            if (refused && !this.restartWhenIdle && !moved && !crossed) this.letGo(); else this.restart();
            for (const text of said) this.post({ kind: 'note', text });
            if (refused) this.copyRefused({ copying, sent, moved });
            if (crossed) this.crossRefused({ sent, moved });
          }
          this.takePack();
        }
        if (!this.busy && this.kind === 'claude') this.queuedClaudeSends = new WeakMap();
        if (isOver) this.offer.ended(this.turnAnswer());   // in the background
        return;
      // Codex: the provider the turn ran on can't read the thread's reasoning (CodexAgent, handOffOnCross): acted on as
      // the turn ends (crossRefused). The thread was made on the other one, not on the profile its stretch was marked with
      // (markPeriod): which profile ran it is unknown again, stopped or not
      case 'crossed':
        if (this.kind === 'codex' && this.busy) { this.crossedTurn = true; delete this.periods[this.periods.length - 1].profile; this.view.persist(); }
        return;
      case 'model': this.ran(ev.id); this.view.sendTabs(); return;
      case 'granted': this.grants = addGrants(this.grants, ev.updates); return;   // a rule can hold a command
      case 'mode': this.modeSaid(ev); this.view.sendTabs(); return;
      case 'fast': this.fastSaid(ev); return;   // Claude: how fast mode stands, a state of the tab
      // Claude: what Claude Code says of a usage limit, and a refusal as a record (note 232), whose own words come
      // next: the account is marked by both already, and the turn may have gone on with another (ensureAgent's emit)
      case 'limit': if (ev.status !== 'allowed') this.post({ kind: 'status', text: 'rate limit: ' + ev.status }); return;
      case 'refusal': return;
      case 'background': {           // what runs on between turns: a state of the tab
        this.background = Array.isArray(ev.tasks) ? ev.tasks : [];
        for (const id of this.tasksStopping) if (!this.background.some((x) => x.id === id)) this.tasksStopping.delete(id);   // stopped, or ended anyway
        if (this.onward.wait) this.view.persist();   // a wait kept over a reload says whether that ended something
        this.view.sendTabs(); this.bypassNote(); return;
      }
      case 'compacting': this.compacting = ev.on ? this.compacting || Date.now() : 0; this.view.sendTabs(); return;   // Claude compacts its context: since when, a state of the tab too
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
        // the profile its process started on: a sign-in's login, whose way in is that profile's Sign In; another's is no
        // login of Claude's: Claude Code's words stand. Every process starts on a profile (a tab with none holds its
        // message, R14, R22), so there is no login of the window's to sign in again (Minor 5)
        const ran = this.ranOn ? this.view.profileOf(this.ranOn) : null;
        if (!ran || ran.way !== 'signIn') return;
        // Its words name a command to run; the way in signs in though a login file is there (profileSignIn). The process
        // holds the refused login, so the next message starts a fresh one, which reads the new login
        this.relogin = true;
        const why = String(ev.text || '').replace(/^Failed to authenticate:\s*/, '').split(/\.\s/)[0].replace(/\.$/, '');
        const back = this.turnBack();
        // where the turn went on by itself (onward) the conversation has its message: it isn't asked for again
        const again = this.onward.going ? '' : ', then send the message again', tail = (back.some((m) => this.comesBack(m)) ? ' The message is back in the box.' : '');
        this.post({ kind: 'note', nid: 'claudeLogin', text: `${ran.name}'s login no longer works${why ? ': ' + why : ''}. Sign in again${again}.` + tail, actions: [{ id: 'profileSignIn:' + ran.id, label: 'Sign In' }] });
        this.putBack(back);
        return;
      }
      case 'gatewayRefused': this.keyRefused(ev); return;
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
        if (!this.onGateway()) return;
        const model = this.viaQueue.shift() || this.lastVia;
        const rate = model && this.view.prices ? this.view.prices.rateFor(model) : null;
        if (rate) this.viaEstimate = (this.viaEstimate || 0) + Prices.costOf(rate, ev.usage);
        return;
      }
      case 'context': this.context = { percent: Math.max(0, Math.min(100, Math.round(ev.percent))), used: ev.used, max: ev.max }; this.ran(ev.model); this.view.sendTabs(); return;
      case 'responded': this.respondedAt = ev.at; this.view.sendTabs(); return;
      case 'result': {
        if (this.kind === 'claude') {
          this.turnText = [];        // the next turn is another message's, or none's (dequeued)
          this.stopping = false;     // nor is it the one the user stopped, with no `busy` between the two (onward)
        }
        this.turnMessages = this.turnMessages.filter((m) => !m.up); this.turnLines = [];   // and those it took up are answered
        // the window's gateway, the company's: the walkthrough's, and the budget's (a gateway of a profile's own has neither)
        if (this.onWindowGateway() && ev.ok) gatewayAnswered();
        // the gateway budget is read after every turn's end, a refusal too: one turned away for its budget most of all
        if (this.onWindowGateway()) this.view.budget.turnEnded();
        if (typeof ev.cost === 'number') { this.costSoFar = ev.cost; this.view.persist(); }
        // what the turn carried is let go; a turn refused as another account's session delivered nothing, and it goes again
        // with the message (copyRefused), or with the next where the turn had gone on by itself (onward). The skill
        // pack the turn told the agent of is what it was last told, once the turn has answered; a failed turn's telling
        // goes again with the next message
        if (this.kind === 'claude' && ownerRefused(ev)) { this.handoffSent = false; this.recordsSent = 0; this.tldrSent = false; }
        else if (!this.ownerRefusal) this.delivered({ handoff: this.handoffSent, records: this.recordsSent, tldr: this.tldrSent, pack: ev.ok ? this.packSending : '' });
        this.packSending = null;
        // the first turn is over: the item it read, if one, names the tab and may make it the item's chat
        if (this.itemScan) {
          const scan = this.itemScan; this.itemScan = false;
          if (ev.ok && scan.reads.length) this.view.itemFromReads(this, scan).catch((e) => this.view.trace(`item from reads: ${e && e.message || e}`));
        }
        const via = Object.entries(this.via).map(([model, n]) => ({ model, short: shortModel(model), n }));
        if (via.length) ev.via = via;   // what answered this turn, for the line under the answer; kept with the transcript
        this.via = {};
        // off the gateway, whose relay says what answered (via): the models whose responses answered the turn, as each response
        // named its model, when one is not the model meant (Claude Code moved the session after a refusal, say)
        if (this.kind === 'claude' && !this.onGateway() && Array.isArray(ev.models) && ev.models.length) {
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
        this.history.push(ev); break;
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
      case 'dequeued': {             // Claude: a turn has taken up a queued message: its words are that turn's from now, with those of any other it took up
        const h = this.started(ev.qid);
        if (h) {
          this.turnText.push({ text: h.text, ...byOf(h) }); this.refusedSaid = false;
          if (this.queuedFrom.has(h)) this.turnFrom = Math.min(this.turnFrom, this.queuedFrom.get(h));
        }
        return;
      }
      case 'commands':
        this.view.setCommands(this.kind, ev.list);
        if (this.packStarting && this.packStarting === this.agent) this.packStarting = null;   // a process a switch started is up: its errors are its own
        // what this process loaded (note 251): pstack's plugin, on a tstack chat, as tstack
        if (this.kind === 'claude') { this.packLoad = loadedPacks(ev.list, this.runPack); this.packLoadedSay(); this.view.sendTabs(); this.view.sendRepos(); }
        return;
      case 'session': {
        const was = this.agentSessionId, fresh = was !== ev.id, period = this.periods[this.periods.length - 1];
        // a Claude tab's process on another conversation than the tab's: /clear started it
        const cleared = this.kind === 'claude' && this.onward.leads(ev);
        // a copy's own id (copyRefused): the period keeps the session it copies, by which the tab is still found
        if (fresh && this.copying && this.copying.of && this.agentSessionId === this.copying.of) period.copyOf = [...(period.copyOf || []).filter((id) => id !== this.copying.of), this.copying.of];
        this.agentSessionId = ev.id; period.resume = ev.id;
        // which is no copy of the one before, whatever that one was
        if (cleared) { const { clearing } = this; if (clearing) clearing.cleared = true; delete period.copyOf; }
        if (fresh) { this.view.claimChat(this); this.lastRead.unsure = false; }   // no other window can know of it yet
        // its cost starts at 0. Behind a copy's first turn, the items' chats are still the conversation it copied, and
        // nothing waits for the copy to answer any more
        if (cleared) { this.costSoFar = 0; this.view.itemsCopied((this.copying && this.copying.of) || was, ev.id, 'cleared from'); this.copying = null; }
        if (fresh && this.named && (this.periods.length > 1 || this.copying || cleared)) this.unsaved = true;   // a new record after a switch, a copy or /clear takes the tab's name too
        this.view.itemSession(this); this.view.persist(); if (fresh && this.kind === 'codex') this.view.sendTabs(); break;   // a thread to read the usage of: the footer offers its table
      }
      case 'clear': this.history = []; this.resumed = null; break;
      // a TL;DR Ask drew (note 630, showTldr): one drawn before and not sent, the last with no message of his after it,
      // gives way to it, as on the page. Sent, it stays where it is
      case 'tldr':
        for (let i = this.history.length - 1; i >= 0 && this.history[i].kind !== 'user'; i--) if (this.history[i].kind === 'tldr') { this.history.splice(i, 1); break; }
        this.history.push(ev); break;
      case 'delta': case 'tool_start': case 'stderr': case 'fill': break;
      case 'user': {
        const period = this.periods[this.periods.length - 1];
        if (period && !period.said) { period.said = true; this.view.persist(); }   // this stretch of the tab has words now: it is kept, and read back
      }
        if (!ev.queued) this.turnText = [{ text: ev.text, ...byOf(ev) }];   // the running turn's message: put back in the box if the agent's login or key is refused
        else this.queuedFrom.set(ev, this.view.now());
        if (!ev.queued && this.turnSent && !this.turnSent.shown) this.turnSent.shown = ev;   // its line: those queued after it follow it (copyRefused)
        // A queued Codex message is shown when it is queued. When its turn starts, the agent reports it again: that echo is dropped.
        if (this.kind === 'codex' && !ev.queued && this.shown && this.shown[0] === ev.text) { this.shown.shift(); return; }
        if (ev.images && this.thumbs.length) { const t = this.thumbs.shift(); if (t.some(Boolean)) ev.thumbs = t; this.keep(t); }
        if (!this.titled) { const name = ev.text.replace(/\s+/g, ' ').trim().slice(0, 28); if (name) { this.title = name; this.titled = true; this.view.sendTabs(); this.view.persist(); } }   // a message that is only an image names nothing
        if (!ev.queued) this.turnLines = [ev];
        this.history.push(ev); break;
      case 'allowed':   // the tab's switches answered: a note in the transcript, not a card, and nothing to attend to
        ev = { kind: 'note', text: describeAllowed(ev.tool, ev.input, ev.from, require('os').homedir()) };
        this.history.push(ev); break;
      case 'secretFound': ev = this.secretNote(ev); if (!ev) return; this.history.push(ev); break;   // the check's finding as a note; its hashes stay here
      case 'permission': case 'question': this.markTabs(); this.history.push(ev); break;
      case 'taken_back':   // Claude Code no longer waits for this card (ClaudeAgent._ask): the page settles the card it shows
        if (!this.takeBack(ev.id)) return;   // answered first: the answer stands, and there is nothing to settle
        break;   // not kept: the card's own entry says how it ended
      default: this.history.push(ev);
    }
    this.cutHistory();
    this.view.sendEvent(this.id, ev);
    if (refusedLogin) this.loginRefused();
  }
  /** The transcript is kept to MAX_HISTORY lines: the oldest go, but for those of what is still open (isOpen), and the
   *  newest, as a message's line is there before the message is in the queue. */
  cutHistory() {
    for (let i = 0; this.history.length > MAX_HISTORY && i < this.history.length - 1;) {
      if (this.isOpen(this.history[i])) i++; else this.history.splice(i, 1);
    }
  }
  /**
   * Whether line `h` is a card that waits for the user, or a message that waits in the queue, or that the running turn
   * has: a page of another window looks for the line of its own to know that its turn has begun. The tab's own state
   * says it, not the line: a process that is let go in its turn says nothing more of the messages queued behind it.
   */
  isOpen(h) {
    if (h.kind === 'permission' || h.kind === 'question') return h.async || this.pending.has(h.id);
    return this.turnLines.includes(h) || this.queue.some((m) => m.qid === h.qid) || !!this.onward.message(h.qid);
  }

  /**
   * Claude: what an event says of the account its process runs on, which a move meanwhile isn't (note 232): a limit, a
   * refusal, or a turn's result. An answer shows that the account has room, unless usage credits pay for it, which the
   * process says once, as they begin to. A turn that no model answered (/context, say) shows nothing.
   */
  accountSaid(ev) {
    const groups = this.view.profileGroups, id = this.ranOn, model = groups.modelOn(this, id);
    if (ev.kind === 'limit') { this.limitLast = ev; groups.limitSaid(id, ev, { model }); return; }
    // a sub-agent may run another model, and which one isn't said
    if (ev.kind === 'refusal') { groups.refused(id, ev.refusal, { model: ev.sub ? '' : model }); return; }
    if (ev.ok && !(this.limitLast && this.limitLast.credits)) for (const m of ev.models || []) groups.answered(id, { model: m, sentAt: this.turnFrom });
    this.turnFrom = this.view.now();   // the next turn's, when Claude Code begins it by itself
  }

  /**
   * What went once with a message, as dispatch notes it (`carried`), has got there: it goes with no other. That can be
   * known late (onward): a conversation to hand over, or a TL;DR, that isn't the one that `went` is still to go.
   */
  delivered({ handoff, records, tldr, pack }, went = this) {
    if (handoff && went.handoff === this.handoff) { this.handoff = null; this.handoffSent = false; }
    if (records) {
      this.records.splice(0, records); this.recordsGone += records; this.recordsSent = 0;
      for (const m of this.turnMessages) m.carried.records = 0;   // counted: not again with a queued one that had them
    }
    // drawn once: the next Ask draws it fresh
    if (tldr && went.tldr === this.tldr) { this.tldr = null; this.tldrSent = false; }
    if (pack) this.packTold = pack;
    if (handoff || records || pack) this.view.persist();
  }

  /**
   * What the secret check found in a tool's output (ClaudeAgent's secretFound), as a note: what happened, where, and the
   * buttons. The rule ids stay with the note (they are not secret), and Why?'s answer, which the page opens under it. Not
   * a secret's marks (`allow`: each value's hash, with its rule and length) and the values (Show) stay in the host's
   * memory, by the note's id (PerchView.keepFound): the values come with the event, not enumerable, and are copied
   * nowhere else.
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
    // Not a secret's marks: each value's SHA-256, with its rule and length when they are that (never the value)
    const allow = (Array.isArray(ev.allow) ? ev.allow : []).filter((a) => a && typeof a.hash === 'string' && /^[0-9a-f]{64}$/.test(a.hash))
      .map((a) => Object.assign({ hash: a.hash }, typeof a.rule === 'string' && a.rule ? { rule: a.rule } : {}, Number.isInteger(a.length) && a.length > 0 ? { length: a.length } : {}));
    // a value as Show has it: its first MAX_SHOW characters, and how many more there were (toolSecrets' foundValues)
    const values = (Array.isArray(ev.values) ? ev.values : []).filter((x) => x && typeof x.value === 'string' && x.value)
      .map((x) => Object.assign({ name: typeof x.name === 'string' && x.name ? x.name : 'Secret', value: x.value }, Number.isInteger(x.more) && x.more > 0 ? { more: x.more } : {}));
    const nid = 'secret-' + randomBytes(6).toString('hex');
    // the stopped call's line, for the user's next message; Not a secret, pressed before it goes, changes its end. The note
    // keeps the line's place among all the tab's lines (recordAt), not its words: two calls stopped alike have the same line
    const record = (ev.outcome === 'withheld' || ev.outcome === 'heldBack') && rules.length ? T.record({ found, tool }) : '';
    const recordAt = record ? this.recordsGone + this.records.push(record) - 1 : null;
    if (record) this.view.persist();
    if (allow.length || values.length) this.view.keepFound(nid, { sid: this.id, outcome: ev.outcome, tool, rules, allow, values, recordAt });
    if (loud) this.markTabs();
    const actions = [];
    if (allow.length) actions.push({ id: 'secretNotSecret:' + nid, label: 'Not a secret' });
    if (values.length) actions.push({ id: 'secretShow:' + nid, label: 'Show', reveal: true });   // reveal: the page shows them, and hides them again
    actions.push({ id: 'secretWhy:' + nid, label: 'Why?', why: T.why({ rules }) });                // why: the page opens this under the note
    return Object.assign({ kind: 'note', nid, text: [line, ...where].join('\n'), rules, actions }, loud ? { level: 'warn' } : {});
  }
  /** Past events as they are shown: a Claude tab's tool result with a key in it, masked (a Codex tab is not checked, and shows what it had). */
  maskPast(events) {
    if (this.kind !== 'claude') return events;
    const cfg = this.view.toolCheckConfig(this);
    for (const e of Array.isArray(events) ? events : []) if (e && e.kind === 'tool_result' && typeof e.text === 'string') e.text = maskText(e.text, cfg);
    return events;
  }

  /**
   * The conversation is to be this window's (PerchView.claimChat): null once it is, or the window that has it, as
   * heldBy says it. So has one that waits for an account with this very chat (OtherWindows.waiting): what he sends is
   * for that wait, as another here would be kept in the same file. But for that nothing ends that runs here, or goes on
   * after a wait of its own. A chat that this window had let go of (yields) is one of its chats again.
   */
  takeIt() {
    const { view } = this, there = this.anyway || iconWorking(this) ? null : view.others.waiting(this);
    const held = there ? view.heldBy(there) : view.claimChat(this);
    if (this.yielded && !held) { this.yielded = false; view.publishOpen(); view.others.changed(); }
    return held;
  }
  /**
   * Whether an agent may run on this chat's conversation, which is this window's from then on (takeIt). Asked before
   * each start of one, and for each message, as the claim can have been lost since the last. Where another window has
   * it, what runs here ends, and the chat says where it runs (note 225).
   */
  mayRun() {
    const held = this.takeIt();
    if (held) this.givesWay(held);
    return !held;
  }
  /** The claim on conversation `id` of this chat's was lost: with that of the one it is on, what runs here ends. */
  claimLost(id) {
    if (!this.anyway && id === this.agentSessionId) this.givesWay(this.view.heldElsewhere(this));
  }
  /**
   * He has said that an agent may run here beside the one of another window (Open Here Too): from now on that one's
   * claim stands in no message's way. What was said there meanwhile is read before the next.
   */
  runAnyway() { this.anyway = true; this.lastRead.unsure = true; }
  /**
   * What runs here on the conversation ends, as another window has that, `held` (PerchView.heldBy), or may have had it.
   * The messages that its process hasn't answered are looked for in the conversation, once it has gone, and those that
   * aren't there go back in the box (onward); so do those that wait here for a Codex turn. Work that it left running in
   * the background ends with it, and the chat says so. While the chat is on its way to another account it has no
   * process, and the next one asks (HandOver).
   */
  givesWay(held) {
    const { onward } = this, background = (this.background || []).length > 0;
    if (!onward.run) {
      if (this.queue.length && !onward.wait) { this.shotsBack(this.queue.map(({ message: { by, offered } }) => ({ by, images: offered }))); this.queueBack(); }
      if (this.turnMessages.length && !onward.going) { onward.conversations = [this.agentSessionId]; onward.leave(this.turnMessages); }
      this.restart();
      if (background) { onward.untold = false; this.post({ kind: 'note', text: 'The work this chat left running in the background was ended.' }); }   // so a wait's end doesn't say it again
    }
    if (held) this.post(heldNote(held));
  }
  /** Whether something runs in it, its turn or a task in the background, as its editor tab's icon has it. */
  get works() { return iconWorking(this); }
  /**
   * The first /clear of his that is on its way, or undefined: no other conversation has come of it yet. What he picks for
   * the chat from then on is for that one (chatPicks.js).
   */
  get clearing() { return this.kind === 'claude' ? [...this.onward.messages(), ...this.queue, ...this.held].find((m) => !m.cleared && CLEARS.has(skillOfSlash(m.composed.text))) : undefined; }
  /**
   * Whether the chat rests here, for a window that has it too, as it was opened on what this one had saved, at `began`,
   * to go on with it (yields): nothing runs in it, no prompt waits, no message is on its way, and with what it waits
   * for an account that window does as well, which `waits` says it does. With neither said: whether it rests, and
   * waits for none.
   */
  rests(began, waits) { return !iconWorking(this) && !this.pending.size && !this.sendWait && this.onward.rests(began, waits); }
  /**
   * That window, `said` by name, goes on with the chat: nothing here does by itself from now on. What runs ends, and
   * its conversations are the other's to claim, and to read, once that has gone. The tab stays as it is, and a message
   * that he writes in it goes as any. Until one does (takeIt), the others are told of no such chat here, neither in
   * this window's list, from then on, nor in its record (publishOpen), whatever becomes of it there: what he closes
   * there is closed. Nor is the item held that it was made for (holdClaim), if it waits for its first message still.
   */
  yields(said) {
    this.onward.yields(said);
    this.yielded = true;
    // a /clear that it waited with has gone there too: the chat here is in the mode of the conversation that it is on.
    // Before its process ends, as that can save the chat by itself (letGo)
    const { before } = this.pickedAt;
    if (before) { this.view.picks.comes(this, { kind: this.kind, resume: this.agentSessionId, ...before }); this.view.persist(); this.view.sendTabs(); }
    if (this.agent) {
      this.view.trace(`tab ${this.id.slice(0, 8)}: ${said} has this chat too and was opened later, so its process here is let go`);
      this.restart();
    } else this.dropGrants();   // its process has gone already: what that left for the next one goes too, as with a restart
    const gone = () => { if (!this.agent && !this.lastGone) this.view.chatClaims.drop(this.id); this.view.others.changed(); };
    if (this.lastGone) this.lastGone.then(gone); else gone();
    ItemChats.release(this.claimFile); this.claimFile = '';
    this.view.publishOpen();
  }
  /**
   * Another window had this chat too, and has it no more, or a third one's page of it comes here from there: what he
   * picked for it there since, or in such a page, holds here from now on, as it was there (chatPicks.js). Nothing is
   * said of it. Not while the chat has an agent here, which goes by what was picked here.
   */
  takePicks() {
    // `before` can outlast its /clear, till the chat is saved. With none on its way, the chat's mode is its own
    const { view, id, kind, agentSessionId: resume, periods, mode } = this, { before: _, ...its } = this.pickedAt, pickedAt = this.clearing ? this.pickedAt : its;
    const news = this.agent ? {} : view.picks.newer({ id, kind, resume, periods, mode, pickedAt });
    if (!news.pickedAt) return;
    Object.assign(this, news);
    if (news.mode) this.inMode = null;   // as with a pick here (setMode)
    this.reconcile();
    view.picks.began(this, news.pickedAt);
    view.persist(); view.sendTabs();
  }

  /**
   * This tab's process, started if there is none: for the message or the click `by` (byOf), if one asks for it. Null
   * where another window has the conversation. Who starts one for a message asks that first (mayRun), to put it back.
   */
  ensureAgent(by) {
    // a Claude process that has ended (its run over: a crash, its host gone while the window slept) reads no more messages:
    // let it go, as a restart does, and start one that resumes the session (Sean, 2026-12-02)
    if (this.agent && this.agent.ended) this.restart();
    if (this.agent) return this.agent;
    if (!this.view.hasClaim(this) && !this.mayRun()) return null;
    // the process's events, while it is this tab's: one let go (restart) still says it stopped once its run ends, which
    // is not news of the process after it (a copy, started at once: copyRefused). What a Claude one says of its account
    // counts whatever becomes of the event, and comes first: the turn may go on with another by it (onward)
    let agent = null;
    const emit = (ev) => {
      if (agent && agent !== this.agent) return;
      if (this.kind === 'claude') {
        if (ev.kind === 'limit' || ev.kind === 'refusal' || ev.kind === 'result') this.accountSaid(ev);
        if (this.onward.takes(ev)) return;
      }
      this.post(ev);
    };
    const resume = this.agentSessionId || undefined;
    const prog = program(this.kind);
    if (prog.from === 'none') this.post({ kind: 'error', text: MISSING[this.kind] });
    // the tab's own topic rule, a file its agent writes when asked to (skills/agentic-works-topic): its folder is made
    // for it, with the one of the user's rule for Needs you (skills/agentic-works-needs-you) and the one for new to-dos
    // (skills/agentic-works-todo), and all three are named to a Codex tab as folders it may write in
    const topicRule = Topic.ruleFile(this.id) || undefined;
    try { this.view.watchRules(); } catch (_) { /* the agent says so if it cannot write there */ }
    // the skill pack it runs with (note 251): the chat's own, or none where its program and profile lack it, which is said
    this.packCheck();
    this.runPack = this.packMissing ? NO_PACK : this.pack;
    if (this.kind === 'claude') {
      const { backend, gw, pinned, headers, opts: launch } = this.claudeLaunch(), launched = { headers };
      if (baseOf(this.runPack) === 'pstack') this.pstackSheet(launch);   // before the process reads its CLAUDE.md
      this.backend = backend;   // fixed for the life of the agent process: a process cannot change how it authenticated
      this.ranOn = this.profile; this.limitLast = null;
      if (gw) {
        this.view.prices.load();   // the list prices a streamed response is priced at, for the turn's figure
        launched.gateway = gw.vars;   // fixed for the life of the process too: a change to the file restarts the tab (send)
      }
      if (launch.apiKey) launched.key = launch.env.ANTHROPIC_API_KEY;   // and so for a key in the profile's own file
      if (launch.backend && launch.backend.bedrock) launched.names = launch.backend.names || {};   // and for the models named for Bedrock
      this.pinnedAtStart = pinned;   // Claude Code reads settings.json again while it runs; a change to the pin restarts the tab (send)
      this.view.modelsFollow(this.profileOf(), launch);   // its models, as this process would list them
      const launchCat = this.catalog();
      // a model saved under another backend's name (Bedrock's `us.anthropic.…` on the subscription, say) is given the name
      // this backend has for it, its 1M context kept; the tab keeps the name it runs
      const named = this.launchModel(launchCat);
      if (named !== this.model) { this.model = named; this.view.persist(); }
      const search = this.view.codeSearch(this.workdir());
      this.search = search ? JSON.stringify(search.args) : '';   // whether this process has the tool: a change restarts it; where it works is no part of that
      // a copy of the session, its org having refused this account the session itself (copyRefused); the original stays
      const fork = !!(this.copying && resume);
      // where the process before went by itself, else the tab's mode. In the middle of a plan that is Plan, never the
      // looser mode first: what goes wrong must leave it asking
      const startsIn = this.inMode ? this.inMode.mode : this.mode;
      this.saidMode = startsIn; this.afterPlan = (this.inMode && this.inMode.from) || '';
      // what this process is given of the user's repos (note 253), kept with it: a start that ends late is its own
      // still. The sidebar's lists say how the chat in front differs, so they hear of it, of a look, and of its end
      const repos = this.view.repos, workdir = this.workdir(), told = (its) => { this.view.sendRepos(); return its; }, chat = {
        start: async () => told(chat.given = await repos.start({ workdir })),
        look: async () => told(await repos.look(chat.given)),
        hasServers: () => repos.hasServers(),
      };
      this.agent = new ClaudeAgent({
        search: search || undefined,
        cwd: this.workdir(), emit, resume, fork: fork || undefined, topicRule,
        permissionMode: startsIn,
        mayBypass: this.mode === 'bypassPermissions' || this.afterPlan === 'bypassPermissions' || undefined,
        grants: this.grants || undefined,   // here, not in claudeLaunch, which a headless run beside the tab has too
        noLimitWait: !!this.view.profileGroups.follows(this) || undefined,   // at a limit the tab goes on (onward)
        trace: (line) => { if (!agent.givenUp) this.view.trace(`tab ${this.id.slice(0, 8)}: ${line}`); },   // else goneOf has said it
        // off a pinned gateway the subscription does not know the gateway's model names: keep the model only if the catalog has it
        model: this.processModel(pinned, launchCat) || this.modelBehind({ backend, gw }) || undefined,
        effort: (!this.effortInName() && this.effort) || undefined,   // on the gateway's list the effort is in the model's name
        fast: this.fast || undefined,        // the footer's toggle: Claude Code's fast mode, from the start
        executable: prog.path || undefined,
        costBefore: this.costSoFar === null ? undefined : this.costSoFar,
        ...launch,
        pluginSettings: claudeSettings(this.runPack, this.view.installedFor('claude', this.profile)),
        // the company's own hooks (note 820), each run with this window's Node; none when company.json has none
        companySettings: companyHookSettings(this.view.companyHooks(), process.execPath) || undefined,
        askPermission: (req) => new Promise((resolve) => this.pending.set(req.id, resolve)),
        // the secret check on this tab's tools (note 720). An MCP answer is hidden by this window's one hide (note 723),
        // which holds what it hid under this tab until it closes: none when the window has no such service (standalone,
        // Windows), nor once the tab has closed, its key let go (a hook still awaiting the look then). Its exceptions are
        // the user's, as the window's are
        spawned: this.view.ownGroups,
        toolCheck: {
          config: () => this.view.toolCheckConfig(this), dir: secretCheckDir(),
          hide: (texts, o) => {
            const service = secretValues && secretValues.service;
            return !this.disposed && service && typeof service.hideAnswer === 'function' ? service.hideAnswer(claudeTabKey(this.id), texts, o) : null;
          },
          exceptions: () => { const { ignore, allowed } = this.view.secretConfig(); return { ignore, allowed }; },
        },
        // its transcript trimmed as a process starts on it (note 280), by the settings as they are then
        trim: { config: () => trimConfig(cfg) },
        repos: chat, skillSearch: this.view.skillSearch(workdir, chat),
        // this.mode is read at each question, so a change to plan answers null at once; the path Claude Code says the call
        // is held up on must be covered too
        autoAllow: (tool, input, o) => this.view.permissions.decide({ tool, input, mode: this.mode, workdir: this.workdir(), blockedPath: o && o.blockedPath, claudeDir: o && o.claudeDir }),
      });
      this.agent.repoChat = chat;
      this.agent.done.then(told, told);
      this.launched = launched;   // once it is there: a start that failed leaves nothing a change could reach
      // a gateway that needs one of them refuses the tab in words of its own: here is why. Never a value
      if (headers.told && headers.any) {
        const why = headers.unknown ? `whom they are for can't be told while ${headers.unknown}` : 'they are for another backend';
        this.view.trace(`tab ${this.id.slice(0, 8)} "${this.title}": the request headers set for claude in a terminal (${Gateway.HEADERS_VAR}) don't go with its requests${headers.text ? ', but Amazon Bedrock\'s own' : ''}: ${why}`);
      }
      this.view.permissions.refresh();   // the Repos part's workspaces, for the next question; never waited for
    } else {
      const search = this.view.codeSearch(this.workdir());
      this.search = search ? JSON.stringify(search.args) : '';
      // its profile's way: a key of its own, Bedrock, or the ChatGPT login (with none, the machine's own Codex settings).
      // Each turn after this one is given the launch as it is then (syncCodexLaunch)
      const launch = this.codexLaunch();
      this.backend = launch.backend;
      this.ranOn = this.profile;
      this.launched = { apiKey: launch.apiKey || null, bedrock: launch.bedrock || null };
      const companyServer = this.view.companyServer();
      this.companyServer = JSON.stringify(companyServer);
      this.agent = new CodexAgent({
        search: search || undefined,
        companyServer: companyServer || undefined,
        cwd: this.workdir(), emit, resume, topicRule,
        additionalDirectories: [...additionalCwds(), Topic.ruleDir(), NeedsRule.ruleDir(), TodoList.newDir()],
        sandboxMode: this.mode,
        approvalPolicy: cfg('codex.approvalPolicy'),
        model: this.model || undefined,
        reasoningEffort: this.effort || undefined,
        executable: prog.path || undefined,
        apiKey: launch.apiKey || undefined,
        bedrock: launch.bedrock || undefined,
        pluginOverride: codexOverride(this.runPack, this.view.installedFor('codex', this.profile)),
        skillOverride: codexSkillsOverride(this.runPack) || undefined,
        spawned: this.view.ownGroups,
        handOffOnCross: true,   // a thread its provider can't read is said (crossed), and handed over here (crossRefused)
      });
    }
    agent = this.agent;
    if (this.search) this.view.offerSearch(this.uiFor(by));   // once a machine: search by meaning is an install, keywords are not
    return this.agent;
  }

  /**
   * How this Claude tab's process reaches its backend, as ClaudeAgent takes it (env, gateway, offGateway, backend, signIn),
   * with what that was decided from: the backend (in today's names), the gateway file when on it, whether the machine
   * pins a gateway, and what its requests carry of the machine's own request headers. Its profile's settings
   * (profileLaunch.claudeLaunchOf); with none, the window's backend, taken off a gateway the machine pins. Read again at
   * each call, as a new process would be started now.
   */
  claudeLaunch() {
    const p = this.profileOf();
    if (p) return Object.assign(claudeLaunchOf(p, this.view.profileCtx()), { backend: BACKEND_OF_WAY[p.way] });
    const backend = this.view.meter ? this.view.meter.backend() : '';
    const pinned = this.view.machinePinned();
    return { backend, gw: null, pinned, headers: { text: '', told: false }, opts: { env: undefined, gateway: undefined, offGateway: pinned && backend ? { bedrock: backend === 'api' } : undefined, backend: undefined } };
  }

  /**
   * How this Codex tab's process reaches its backend (profileLaunch.codexLaunchOf): its profile's key, from its file,
   * else OPENAI_API_KEY (R9); Bedrock's settings; or the ChatGPT login. With none, the machine's own Codex settings, its
   * ChatGPT login (R22). Read again at each call, as a new process would be started now.
   * @returns {{ backend: 'chatgpt'|'api'|'bedrock', apiKey?: string, bedrock?: object }}
   */
  codexLaunch() {
    const p = this.profileOf();
    return p ? codexLaunchOf(p, this.view.profileCtx()) : { backend: 'chatgpt' };
  }
  /**
   * This Codex tab's process given its profile's launch as it is now (codexLaunch), for its next turn, when the key or
   * Bedrock settings it was last given differ: a key saved or changed since, a move picked. A move across providers has
   * ended the process (setProfile), or the thread, handed over (codexTurn), unless the provider the thread was made on is
   * not known: then the agent says it can't go on (crossed). The tab's record of where it runs follows. Returns the
   * launch.
   */
  syncCodexLaunch() {
    const launch = this.codexLaunch(), apiKey = launch.apiKey || null, bedrock = launch.bedrock || null;
    const given = this.launched || { apiKey: null, bedrock: null };
    if (this.agent && (apiKey !== given.apiKey || JSON.stringify(bedrock) !== JSON.stringify(given.bedrock))) {
      this.agent.setBackend({ apiKey, bedrock });
      this.launched = { apiKey, bedrock };
    }
    this.backend = launch.backend; this.ranOn = this.profile;
    return launch;
  }
  /** This Codex tab's process given the company's server as it is now (note 823), for its next turn, when that has changed. */
  syncCompanyServer() {
    if (!this.agent) return;   // one that starts takes it then (ensureAgent)
    const entry = this.view.companyServer(), now = JSON.stringify(entry);
    if (now !== this.companyServer) { this.agent.setCompanyServer(entry); this.companyServer = now; }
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
   * A headless `codex exec` beside this Codex tab (its topic): the tab's program, environment and backend, its profile's
   * (codexLaunch), on the small model its catalog offers (Topic.smallModel), else the tab's own. On Bedrock, the tab's
   * own model, in Bedrock's form: a small model may not be enabled there. Read-only, no web search, and ephemeral, so no
   * thread joins the sessions list; what it prints on stdout is its last message. `cannot` says why it cannot run here,
   * as send() would hold a message: the profile's own checks (profileReady), else the machine's login.
   * @returns {{ exe: string, env: object, args: (prompt: string) => string[] } | { cannot: string }}
   */
  headlessCodex() {
    const prog = program('codex');
    const exe = prog.path || (prog.from === 'sdk' ? sdkCodex() : '');
    if (!exe) return { cannot: MISSING.codex };
    const p = this.profileOf(), host = require('os').hostname();
    const ready = p ? profileReady(p, this.view.profileCtx()) : null;
    if (ready && !ready.ok) return { cannot: `${p.name}: ${ready.reason.replace(/\.$/, '')}` };
    if (!p && !codexAuth.loggedIn()) return { cannot: `Codex is not logged in on ${host}` };
    if (!p && this.view.codexLoginRefused()) return { cannot: `Codex's login on ${host} was refused` };
    const launch = this.codexLaunch(), cat = this.view.catalog.codex;
    const bedrock = launch.backend === 'bedrock' ? launch.bedrock : null;
    const slug = bedrock ? this.model || bedrock.defaultModel : Topic.smallModel(cat) || this.model;
    const entry = slug && cat && Array.isArray(cat.models) ? cat.models.find((m) => m.value === slug) : null;
    const model = bedrock ? bedrockModel(slug, bedrock.endpoint) : slug;
    const low = !!(entry && Array.isArray(entry.efforts) && entry.efforts.includes('low'));
    // the tab's process's environment (codexEnv: no OpenAI key of the shell's), and its key as the SDK gives it
    const env = Object.assign(codexEnv(), launch.backend === 'api' ? { CODEX_API_KEY: launch.apiKey } : {});
    const head = ['exec', '--ephemeral', '--skip-git-repo-check', '--color', 'never', '-s', 'read-only', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"'];
    const tail = [...(model ? ['-m', model] : []), ...(low ? ['-c', 'model_reasoning_effort="low"'] : []), ...(bedrock ? configArgs(bedrockConfig(bedrock)) : [])];
    return { exe, env, args: (prompt) => [...head, ...tail, prompt] };
  }

  /**
   * Whether a new Claude process may start for this tab now: null, or the note a message is held with. Asked by send()
   * before it starts one, and by a switch's restart (switchPack), so that the process it starts at once has had the same
   * checks. A profile listed nowhere, or being removed (R57); a sign-in's folder of its own, made ready first, before its
   * login there is looked for (prepareProfile), and one that can't be; a profile that can't start a process now (signed
   * out, no key, its gateway file missing or incomplete, no AWS credentials: profileReady, R16), with its reason and way in.
   * Its own checks only: the window's login and gateway file are not its.
   */
  claudeStartHeld() {
    const p = this.profileOf();
    if (!p) return { kind: 'note', text: 'This tab has no profile yet. Pick one in the footer, or add one, then send the message again.' };
    if (this.view.removingFolder(p.id)) return { kind: 'note', text: `${p.name} is being removed. Pick another profile in the footer, then send the message again.` };
    const why = this.view.prepareProfile(p);
    if (why) return { kind: 'error', text: why + ' The message is back in the box.' };
    const ready = profileReady(p, this.view.profileCtx());
    this.view.profileChecked(p, ready);   // what the pill says of it too, with no read of its own
    return ready.ok ? null : profileHeldNote(p, ready.reason);
  }

  /** A message sent while the agent is working is queued. Claude Code queues it itself; for Codex, whose SDK takes one
   * turn at a time, the queue is kept here and drained as each turn ends.
   * @param {{ by: string, box: object, front: object|null }} [origin]  for one written in another window
   *   (guestPages.js): which page wrote it (byOf), the box of that page, which its files are in, and what was in front
   *   there, as ideContext gives it */
  send(text, offered, chipIds, retryChips, origin) {
    const { onward } = this, { givenUp } = onward;
    const send = (listed) => { try { return this.sendNow(text, offered, chipIds, retryChips, listed, origin); } finally { onward.sent(); } };
    // its turn come, the message goes, at once unless the tab first goes to another account (settleAccount). Not where
    // the user has ended such a move since they sent it: it goes back in the box, its files still beside it. Those of a
    // message from another window go with it, as its page may have gone by then, and the box with them
    const turn = (listed) => {
      if (onward.givenUp !== givenUp) { onward.late({ text: String(text || ''), images: usableImages(offered).images, chips: origin ? this.picked(chipIds, retryChips, origin) : retryChips || [], by: origin && origin.by }); return undefined; }
      const moving = this.settleAccount();
      return moving ? moving.then(() => send(listed)) : send(listed);
    };
    // the file list (note 241, step 4): the search service's best files for the message, asked now and waited on for
    // 300 ms at most. A message sent while one waits, on its list or for the tab to have moved, goes after it, so
    // messages reach the agent in order
    const said = String(text || ''), want = this.wantsFileList(said);
    let p;
    if (!want && !this.sendWait) { p = turn(null); if (!p) return undefined; }
    else {
      const list = want ? this.view.codeIndex.files(this.workdir(), said, 300).catch(() => null) : null;
      const go = () => (list ? list.then((l) => turn({ answer: l })) : turn(null));
      p = (this.sendWait || Promise.resolve()).then(go, go);
    }
    this.sendWait = p;
    const held = { composed: { text: said } }, done = () => { this.held = this.held.filter((m) => m !== held); if (this.sendWait === p) this.sendWait = null; };
    this.held.push(held);
    p.then(done, (e) => { done(); this.view.trace(`send of tab ${this.id.slice(0, 8)}: ${(e && e.message) || e}`); });
    return undefined;
  }
  /**
   * A tab that follows a group of profiles put on the account its message goes to (note 232, onward): a promise while
   * it is on its way there, null when the message can go at once. What goes wrong is in the output, and the message
   * goes where the tab is.
   */
  settleAccount() {
    const failed = (e) => { this.view.trace(`the account for a message of tab ${this.id.slice(0, 8)}: ${(e && e.message) || e}`); return null; };
    try { const moving = this.onward.before(); return moving ? moving.catch(failed) : null; } catch (e) { return failed(e); }
  }

  /** Whether a message gets the file list: search on and usable here, the setting on, a message of four words or more,
   * and not one of Claude Code's own commands, which take what follows their name as their argument. */
  wantsFileList(text) {
    if (cfg('codebaseIndex.fileList') === false || !this.view.searchOn() || !this.view.searchUsable) return false;
    if (text.trim().split(/\s+/).filter(Boolean).length < 4) return false;
    return !(this.kind === 'claude' && builtinCommand(skillOfSlash(text), this.view.commands.claude));
  }

  /** The file list's block, its tag and its paths as shown, from the service's answer; or why there is none. */
  fileListOf(answer) {
    if (!answer) return { none: 'no answer in 300 ms' };
    if (!answer.files.length) return { none: answer.why || 'nothing' };
    const path = require('path'), here = this.workdir();
    const shown = answer.files.map((f) => {
      const rel = path.relative(here, f.path);
      return `${rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : f.path}:${f.start}-${f.end}`;
    });
    const top = Math.max(...answer.files.map((f) => Number(f.score) || 0));
    return {
      block: ['', '', '<codebase_files>', 'Files that may be relevant, found by searching this message by meaning:', ...shown, '</codebase_files>'].join('\n'),
      tag: `${shown.length} file${shown.length > 1 ? 's' : ''}`, files: shown, top,
    };
  }

  /** The files of a message, as send takes it: those of its page's box, or of the one that goes again. */
  picked(chipIds, retryChips, origin) {
    // the chips the page showed with the message, by id: a chip added since, or an id it made up, is not among them
    const ids = Array.isArray(chipIds) ? chipIds : [];
    // Automatic retries use the original selection without touching chips added to the current draft.
    return retryChips || (origin ? origin.box : this).chips.filter((c) => ids.includes(c.id));
  }

  sendNow(text, offered, chipIds, retryChips, listed, origin) {
    if (this.disposed) return;   // the tab was closed while its message waited for the list: no agent for it
    text = String(text || '');
    messageSent();
    const by = origin && origin.by, picked = this.picked(chipIds, retryChips, origin), hold = () => this.putBack([{ text, chips: picked, by }]);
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
    // nothing is left to send, here or once it is put together: a page of another window that wrote it is told so, by
    // its number (putBack)
    if (!text.trim() && !images.length && !picked.length) { hold(); return; }
    // the running turn is on its way to another account, or every account is out (onward): the message is kept for the
    // process there, put together now, with what stands beside it as it is written
    if (this.onward.keeps()) {
      const composed = this.compose(text, images, picked, listed, origin), qid = randomUUID();
      if (!composed) { hold(); return; }
      const line = this.showWaiting(qid, composed);
      if (composed.chips.length) this.queuedClaudeSends.set(line, { text, chips: composed.chips, ...byOf(composed) });
      const message = { qid, composed };
      this.onward.changes((queue) => [...queue, message]);
      this.onward.typed(message); this.offer.clear();
      return;
    }
    // a tab on a way whose profile could not be made (the list can't be read or written): made now, which the tab takes;
    // else the message waits, with what to do (R20)
    if (this.wayWanted) {
      const id = this.view.profileIdForWay(this.wayWanted);
      if (id === null) { this.post({ kind: 'note', text: this.view.profileSetUpNote() }); hold(); return; }
      this.profile = id; this.wayWanted = '';
      if (this.kind === 'claude' && !this.chosenOn) this.chosenOn = id;   // the model and effort it shows are the way's already
      this.view.persist(); this.view.sendTabs();
    }
    // a tab whose profile is listed nowhere (removed in another window, say), or not as its vendor's: the message waits
    // for another to be picked, and the pill's list opens. While the list can't be read every profile is listed nowhere,
    // and there is nothing to pick from: the note says why, and nothing opens (R15, R21)
    if (this.profile && !this.profileOf()) { this.profileGone(by); hold(); return; }
    // a tab on a profile whose own folder this window's Remove is signing out and deleting (R57): no process starts there
    // now. The message waits for another profile, and the pill's list opens, as for a profile gone
    if (this.profile && this.view.removingFolder(this.profile)) {
      this.post({ kind: 'note', text: `${this.profileOf().name} is being removed. Pick another profile in the footer, then send the message again.` });
      hold();
      this.askForProfile(by);
      return;
    }
    // a tab with no profile (its vendor had none as it opened, say) runs on none: the message waits for one, and the
    // pill's list opens, where Add a profile… is (R14, R22). Asked as it is sent, so a tab given one in its footer just
    // now goes
    if (!this.profile) {
      this.post({ kind: 'note', text: 'This tab has no profile yet. Pick one in the footer, or add one, then send the message again.' });
      hold();
      this.askForProfile(by);
      return;
    }
    // the tab's process holds what is no more so (outdated): the message goes to a new one. What ran in the background
    // ends with the old one, as with a switch of skill pack
    const old = this.outdated();
    if (old) {
      const background = old.tellsWork && (this.background || []).length > 0, { grants } = this;
      this.restart();
      if (old.bypass) this.grants = grants;   // picked on the way: what an Always allowed for the session still holds
      if (old.note) this.post({ kind: 'note', text: old.note });
      if (background) this.post({ kind: 'note', text: `The work this chat left running in the background was ended ${old.bypass ? 'as Bypass started' : 'by the restart'}.` });
    }
    // a process is to start (and its topic's run beside it): what may hold it (claudeStartHeld) keeps the message
    if (this.kind === 'claude' && (!this.agent || this.agent.ended)) {
      const held = this.claudeStartHeld();
      if (held) { this.post(held); hold(); return; }
    }
    // a Codex profile that can't run a turn now (its ChatGPT login missing or refused, no key, no AWS credentials): the
    // message waits, with the profile's reason and its way in (R21). Its own checks only (R16). Each turn is a process of
    // its own, so a turn about to start is checked; one queued behind a turn that runs is checked as it starts (codexTurn)
    if (this.kind === 'codex' && (!this.agent || !this.busy)) {
      const p = this.profileOf(), ready = profileReady(p, this.view.profileCtx());
      this.view.profileChecked(p, ready);   // what the pill says of it too, with no read of its own
      if (!ready.ok) { this.post(this.codexHeld(p, ready.reason)); hold(); return; }
    }
    // the conversation is another window's: the message is not for an agent here (note 225)
    if (!this.mayRun()) { this.shotsBack([{ by, images }]); hold(); return; }
    // or was, and there is something new in it: that is read first, and the message goes behind it (send waits for it)
    if (this.lastRead.isOld()) return this.lastRead.again().then(() => this.sendNow(text, images, undefined, picked, listed, origin));
    // a Codex turn about to start runs on its profile's launch as it is now, which its process is given (R26)
    if (this.kind === 'codex' && !this.busy && !this.codexTurn(by)) { hold(); return; }
    if (this.profile) {
      this.view.noteProfileUsed(this.profile);   // its vendor's new tabs start on it
      // which has read the list again: a profile another window removed just now is gone, and the message waits as above
      if (!this.profileOf()) { this.profileGone(by); hold(); return; }
    }
    if (!this.busy) this.markPeriod();
    this.askTopic(text); this.offer.clear();
    // before the message is put together: a conversation that went to a process now ended goes ahead of this one again
    this.ensureAgent(by);
    const composed = this.compose(text, images, picked, listed, origin);
    if (composed) this.dispatch(composed); else hold();
  }
  /**
   * A message that was refused goes again, by itself, put together anew: with the files it had, which are in no box,
   * and what is in front now; one of another window's page with what was in front there as it was written.
   */
  sendAgain({ text, offered, chips, by, there }) {
    this.send(text, offered, undefined, chips, by ? { by, box: this, front: there } : undefined);
  }
  /** What the tab is about, asked with message `text`: in the background, the turn doesn't wait for it. */
  askTopic(text) { this.view.nameTopic(this, text).catch((e) => this.view.trace(`topic of tab ${this.id.slice(0, 8)}: ${(e && e.message) || e}`)); }
  /** The bubble of a message that waits in the tab (queue), as the agent gives that of one waiting there: its line. */
  showWaiting(qid, { text, images, tag, files, by }) {
    const thumbs = images.map((i) => i.thumb);
    const line = Object.assign({ kind: 'user', text, queued: true, qid }, images.length ? { images: images.length } : {}, thumbs.some(Boolean) ? { thumbs } : {}, tag ? { tag } : {}, files.length ? { files } : {}, by ? { by } : {});
    this.post(line);
    return line;
  }

  /**
   * What the user wrote and what goes with it, read now, as one message (note 232): it may go later, or more than once.
   * The files it takes are gone from the tab. It is plain data, which a file can keep. null, once that is said, when
   * nothing is left to send.
   * @param {string} text
   * @param {{ mime: string, data: string, thumb: string }[]} images  usableImages' pictures
   * @param {{ id: string, path: string, dir: boolean }[]} picked  the tab's files to go with it
   * @param {{ answer: object|null }|null} listed  what the search service answered, for one that gets the file list
   * @param {{ by: string, box: object, front: object|null }} [origin]  as send takes it
   * @returns {{ text: string, images: object[], chips: object[], body: string, tag: string, files: string[],
   *   front: string|null, own: boolean, by?: string, there?: object|null }|null}  `chips`: the files as picked; `body`:
   *   the text, and the blocks behind it; `tag`, `files`: what the transcript shows beside the text; `front`: the file
   *   in front; `own`: whether it is one of Claude Code's own commands; `by`, `there`: of one written in another
   *   window, which page wrote it, and what was in front there
   */
  compose(text, images, picked, listed, origin) {
    // IDE context is read now, when the message is written, not later when a queued message starts. One of Claude Code's
    // own commands goes without it: they take what follows the name as their argument, and a /rename sent with the context
    // made the block the session's name (Sean, 2026-12-01). A skill started by its slash command gets it, as a message does.
    // Behind a conversation yet to be handed over (carry) it is none: Claude Code runs only what a message starts with
    // (that goes ahead of the next message; one kept for the next process, onward, goes behind another)
    const behind = !!this.handoff && !this.handoffSent && !this.onward.keeps();
    const own = this.kind === 'claude' && !behind && builtinCommand(skillOfSlash(text), this.view.commands.claude);
    // For a message from another window it is what was in front there, and this window's is never read
    const ctx = !this.ide || own ? null : origin ? origin.front : ideContext(this.workdir());
    // one line in the output for each message sent with IDE context on, so a message that went without it says why. It
    // names no file of another window's
    if (this.ide) this.view.trace(`ide context: ${ctx ? (origin ? 'a file in its window' : ctx.what) : own ? "none (one of Claude Code's own commands)" : `none (${origin ? 'nothing in front in its window' : ideNothing()})`}`);
    // the files added to it (note 223), ahead of the IDE context; one gone since it was added is left out, and the tag says
    // so. One of Claude Code's own commands would take them as its argument: they stay for the next message
    const files = own ? null : this.takeChips(picked, origin ? origin.box : this);
    if (files) this.view.sendTabs();
    // the file list, after the IDE context (note 241, step 4); one line in the output for each message that asked for one
    const fl = listed && !own ? this.fileListOf(listed.answer) : null;
    if (fl) this.view.trace(`file list: ${fl.none ? `none (${fl.none})` : `${fl.tag}, top score ${fl.top}`}`);
    const list = fl && !fl.none ? fl : null;
    const tags = [files ? files.tag : '', ctx ? ctx.tag : '', list ? list.tag : ''].filter(Boolean);
    const body = text + (files ? files.block : '') + (ctx ? ctx.block : '') + (list ? list.block : '');
    if (!body.trim() && !images.length) {
      if (files) this.post({ kind: 'note', text: `${files.missing} file${files.missing > 1 ? 's' : ''} not found, so nothing was sent` });
      return null;
    }
    return { text, images, chips: files ? picked : [], body, tag: tags.join(' · '), files: list ? list.files : [], front: (ctx && ctx.file) || null, own,
      ...(origin ? { by: origin.by, there: origin.front } : {}) };
  }

  /**
   * A message that compose put together goes to the tab's agent, which its caller has seen to: what goes ahead of it
   * once, the message, and what the agent is told behind it. A Claude tab keeps it till a turn has answered it
   * (turnMessages).
   * @param {{ qid?: string, unseen?: boolean, entry?: object }} [o]  `qid`, `unseen`: as ClaudeAgent.send takes them;
   *   `entry`: what the tab keeps of the message already, for one that goes again
   */
  dispatch(composed, { qid, unseen, entry } = {}) {
    const { agent } = this, { text, images } = composed;
    const thumbs = images.map((i) => i.thumb), sent = images.map((i) => ({ mime: i.mime, data: i.data }));
    // a queued Codex message, which he may take back, is given what goes once as its turn starts (post, busy)
    const later = this.kind === 'codex' && this.busy, { first, carried } = later ? { first: '' } : this.ahead(text);
    const shown = Object.assign({ text, tag: composed.tag || undefined }, composed.files.length ? { files: composed.files } : {}, byOf(composed));
    // and, last, the agent told of its skill pack (note 251), never shown: a queued Codex message is told as its turn starts.
    // Only a message that goes is told: one with nothing to send carries no rules, and leaves no switch being told
    const tell = later ? '' : this.packTell(text, composed.own);
    const full = first + composed.body + tell;
    // an item's new chat has its first message: from here on it is made as any chat is, recorded once it has a session id
    if (this.itemWaiting) { this.itemWaiting = false; this.view.persist(); }
    // a plain Claude tab's first turn is watched for the item it reads (note 224, "A tab that read an item"): the files its
    // main conversation Reads, and the file in front as it was sent. Only the first turn: false once it is over
    if (this.kind === 'claude' && !this.agentSessionId && !this.itemKey && !this.named && this.itemScan === undefined) {
      this.itemScan = { reads: [], front: composed.front };
    }
    // a workflow skill the user starts with its slash command: Claude Code runs it only when what is sent starts with it
    if (this.kind === 'claude') { const sk = skillOfSlash(full); this.setPhase(resolveSkill(sk, this.view.commands.claude), sk ? full.slice(sk.length + 1) : ''); }
    // the turn's message, as typed: sent again, to a copy (copyRefused) or a new thread (crossRefused), if refused
    const message = { text, offered: images, chips: composed.chips, ...(composed.by ? { by: composed.by, there: composed.there } : {}) };
    if (!this.busy) this.turnSent = message;
    if (this.kind !== 'codex') {
      if (sent.length && !unseen) this.thumbs.push(thumbs);   // unseen, it gets no bubble for them to join
      // one that goes again, or was kept (onward), goes out now, whenever it was typed: accountSaid goes by that
      const waits = unseen && qid ? this.history.find((h) => h.kind === 'user' && h.qid === qid) : null;
      if (waits) this.queuedFrom.set(waits, this.view.now());
      // its entry, made before it goes: whether a turn has it from the start goes by whether one ran till now, and the
      // agent says that one does as it is given the message
      entry = Object.assign(entry || { composed, qid: '', ids: [] }, qid ? { qid } : {}, {
        carried: { ...carried, pack: tell ? this.packSending : '' },
        went: { handoff: this.handoff, tldr: this.tldr }, up: !qid && !this.busy,
      });
      if (!this.turnMessages.includes(entry)) this.turnMessages.push(entry);
      entry.ids.push(agent.send(full, sent, shown, { qid, unseen }));
      // ClaudeAgent.send reports the queued user message synchronously, with no attachment paths in the event. Its line
      // is the user's last: its place isn't known before, as a long tab drops old lines for new ones (MAX_HISTORY)
      const queued = unseen ? null : [...this.history].reverse().find((h) => h.kind === 'user');
      if (queued && queued.queued) {
        entry.qid = queued.qid;
        if (message.chips.length) this.queuedClaudeSends.set(queued, { text, chips: message.chips, ...byOf(message) });
      }
      return;
    }
    if (this.busy) {
      const qid = require('crypto').randomUUID();
      this.queue.push({ qid, text: full, shown, images: sent, message }); (this.shown = this.shown || []).push(text);
      this.showWaiting(qid, composed);
      this.view.sendTabs();          // the queue count is part of the tab
      return;
    }
    if (sent.length) this.thumbs.push(thumbs);
    agent.send(full, shown, sent);
  }

  /**
   * What goes along once with message `text`, which goes to the agent now, ahead of it: `first`, '' for nothing, and
   * `carried`, which of these it has, as a Claude message's entry keeps it. A conversation to hand over comes first.
   */
  ahead(text) {
    const carried = this.carry();
    // and the sentences kept for the record since the last message, ahead of the message, which stays as typed. The
    // merges kept for its conversations join them here (PerchView.notePrMerged), this tab's alone to tell from now on.
    // A slash command goes as typed, or it would not be run: the sentences wait for the message after it
    const forRecord = !this.recordsSent && !skillOfSlash(text);
    if (forRecord) for (const merge of this.view.takeMerges(this)) this.tellMerged(merge);
    const noted = forRecord && this.records.length ? this.records.join(' ') + '\n\n' : '';
    if (noted) this.recordsSent = this.records.length;
    // then the TL;DR Ask drew (note 630), as a marked block, once: nothing of it went before he wrote. A slash
    // command goes without it, as without the sentences
    const tldr = this.tldr && !this.tldrSent && !skillOfSlash(text) ? ItemLines.blockOf(this.tldr) + '\n\n' : '';
    if (tldr) this.tldrSent = true;
    return { first: carried + noted + tldr, carried: { handoff: !!carried, records: noted ? this.recordsSent : 0, tldr: !!tldr } };
  }
  /**
   * What goes ahead of the next message: the conversation before a switch, or a thread handed over (note 222, crossOver),
   * once; the transcript shows the words only. It is let go once a turn has ended (result): a turn that never got going
   * sends it again with the next message.
   */
  carry() {
    if (!this.handoff || this.handoffSent) return '';
    this.handoffSent = true;
    return this.handoff.text + '\n\n';
  }
  /** A turn starts: the stretch it adds to (its period) keeps the profile it runs on, by which a Codex thread's provider is known. */
  markPeriod() {
    const p = this.periods[this.periods.length - 1];
    if (p && p.profile !== this.profile) { p.profile = this.profile; this.view.persist(); }
  }

  /**
   * A Codex turn about to start, sent (send) or the next queued (post, busy), on its profile's launch as it is now (R26).
   * A move picked during the turn that ended takes effect, and is said. A profile that can't run a turn now, gone or not
   * ready, says why, and false is returned: the caller puts the message back in the box. A thread made on the other
   * provider can't go on: a new one is handed it as text (crossOver); its record unreadable, the message waits too.
   * Otherwise the process is given the launch, when its key or Bedrock settings are not those it has (syncCodexLaunch),
   * and the company's server as it is now (syncCompanyServer).
   * With no profile, the machine's own Codex settings, whose login send() has held for (R22). `by`: whose message it is
   * (byOf), for the list of profiles.
   */
  codexTurn(by) {
    if (this.moveWhenIdle) { this.moveWhenIdle = false; this.post({ kind: 'note', text: `This tab is on ${this.profileName()} from the next message; the conversation continues, the prompt cache starts over.` }); }
    if (this.profile) {
      const p = this.profileOf();
      if (!p) { this.profileGone(by); return false; }
      const ready = profileReady(p, this.view.profileCtx());
      if (!ready.ok) { this.post(this.codexHeld(p, ready.reason)); return false; }
    }
    const ran = this.agentSessionId ? this.periods[this.periods.length - 1].profile : undefined;
    if (this.crosses(ran, this.profile) && !this.crossOver(codexWhere(this.codexBackendOf(ran)))) return false;
    this.syncCodexLaunch();
    this.syncCompanyServer();
    return true;
  }

  /**
   * This Codex tab's thread can't go on where the tab runs now: it was made on OpenAI and the tab is on Bedrock, or the
   * other way round (R32). Its conversation goes, whole, as text (wholeHandoff, R33), with a hand-off not sent yet after
   * it, to a new thread, which the next turn starts in a new process: the old one can't run it (CodexAgent). A thread
   * with no words of its own (its record gone) hands over nothing, but a hand-off not sent yet still goes, as it is:
   * nothing said in the tab is dropped. The old thread stays the tab's, a stretch of its own (periods); the divider says
   * what went, from where (the thread's provider, then where the hand-off not sent yet came from) to where, or that
   * nothing of the thread could go. A busy tab (a queued message about to start) stays busy. The record unreadable, or the
   * hand-off's file unwritable: said, with the way to go on with the thread itself, and false, nothing changed but the
   * tab's count of whole hand-offs: the message waits.
   * @param {{ kind: 'codex', name: string, account: string, provider: string }} from  where the thread was made, as where() says it
   * @param {object} [note]  said first, once the thread is handed over
   * @returns {boolean}
   */
  crossOver(from, note) {
    const pending = this.handoff && !this.handoffSent ? this.handoff : null, to = this.where();
    const held = (what, e) => { this.post({ kind: 'error', text: `${what} (${String((e && e.message) || e).replace(/\.$/, '')}), so nothing was sent. It was made on ${from.provider}: put this tab back on a profile there to go on with it.` }); return false; };
    let h;
    try { h = this.wholeHandoff(this.agentSessionId, pending, this.model); } catch (e) { return held('This conversation\'s record could not be read to hand it over to a new thread', e); }
    const whole = h && h.own ? h : null;
    if (whole && !whole.fits) { try { Handoff.writeHandoff(whole.file, whole.full); } catch (e) { return held('This conversation could not be written to its hand-off file', e); } }
    if (note) this.post(note);
    if (this.agent) { this.agent.dispose(); this.agent = null; }
    this.handoffSent = false; this.launched = null; this.backend = '';
    const thread = this.agentSessionId;
    this.agentSessionId = null;
    // what the hand-off not sent yet came from goes on with it; one an older build saved does not say, and keeps its mark
    const was = pending && Array.isArray(pending.from) ? pending.from : [];
    this.handoff = whole ? this.handoffFor(whole, [from, ...was], to) : pending && was.length ? Object.assign({}, pending, this.handed(was, to)) : pending;
    if (this.handoff && pending && !was.length && pending.leaves) this.handoff.leaves = true;
    const lost = whole ? '' : to.name;
    const divider = this.switchNote({ kind: 'codex', model: this.dividerModel(), handoff: this.handoff, resumed: false, live: true, lost });
    // a stretch in which nothing was said (a return to the thread, not yet spoken in) leaves nothing to read back
    if (this.periods.length > 1 && !this.periods[this.periods.length - 1].said) this.periods.pop();
    this.periods.push(Object.assign({ kind: 'codex', resume: null, said: false, note: divider.text }, divider.level ? { warn: true } : {}, lost ? { lost } : {}));
    this.view.trace(`crossed tab ${this.id.slice(0, 8)} "${this.title}": thread ${String(thread).slice(0, 8)} on ${from.name} → a new thread on ${to.name}, ${whole ? `handed ${whole.messages} message${whole.messages === 1 ? '' : 's'}` : pending ? 'nothing of it to read: handed what was said since, as it is' : 'with nothing to hand over'}`);
    this.post(divider);
    this.view.persist(); this.view.sendTabs();
    return true;
  }
  /** The note that holds a message for this Codex tab's profile, which can't run a turn now (codexHeldNote, R21). */
  codexHeld(p, reason) {
    return codexHeldNote(p, reason, { host: require('os').hostname(), refused: codexAuth.loggedIn() && this.view.codexLoginRefused(), bedrock: p.way === 'bedrock' ? this.view.codexBedrock() : null });
  }
  /**
   * A message waits for a profile: the pill's list opens on the page of another window that wrote it (`by`, byOf) while
   * that is there, else on the chat's own.
   */
  askForProfile(by) { this.view.openProfiles(this, this.view.writerOf(by, this.id)); }
  /** What opens for message `by` of this chat (uiOf): where it was written, while that page is there, else here. */
  uiFor(by) { return this.view.uiOf(this.view.writerOf(by, this.id)); }
  /**
   * Why this tab's profile can't be found, as a message waits: listed nowhere (removed in another window, say), and the
   * pill's list opens (askForProfile); or the list can't be read, when there is nothing to pick from, and nothing opens
   * (R15).
   */
  profileGone(by) {
    const store = this.view.profiles;
    if (store && !store.ok) this.post({ kind: 'note', text: `This tab's profile can't be found: profiles.json could not be read: ${store.file}. Fix the file, then send the message again.` });
    else { this.post({ kind: 'note', text: 'This tab\'s profile is gone. Pick another in the footer, then send the message again.' }); this.askForProfile(by); }
  }
  /**
   * Why this tab has no profile it can run on, for its pill (toTab's missing), as { why, way?, text }: a way waiting on
   * its profile ('waiting'), none at all ('none'), its profile not found as the list can't be read ('unreadable'), or
   * listed nowhere ('gone'). Null when it is on a profile listed.
   */
  profileMissing() {
    if (this.wayWanted) {
      const way = SHAPES[this.wayWanted].way, err = String(this.view.profilesError || 'the profiles file could not be written').replace(/\.$/, '');
      return { why: 'waiting', way, text: `This tab is on ${P.WAY_LABELS[way] || way}, whose profile can't be set up: ${err}. Its messages wait until the profiles file is fixed.` };
    }
    if (!this.profile) return { why: 'none', text: 'This tab has no profile: its messages wait for one. Click to pick one, or add one.' };
    if (this.profileOf()) return null;
    const store = this.view.profiles;
    if (store && !store.ok) return { why: 'unreadable', text: `This tab's profile can't be found: profiles.json could not be read: ${store.file}. Its messages wait until the file is fixed.` };
    return { why: 'gone', text: 'This tab\'s profile is gone: its messages wait for another. Click to pick one.' };
  }
  /**
   * A pick of a profile listed nowhere now (removed in another window as the list was open, say): said. Within the
   * vendor the tab stays where it is; a switch has gone on where it would with none picked (R31): `moved`. `what`: a
   * group of them, picked by its row (follow).
   */
  pickGone(moved, what = 'profile') {
    const p = this.profileOf();
    const where = p ? (moved ? `is on ${p.name} instead` : `stays on ${p.name}`) : moved ? 'has no profile instead' : 'stays where it is';
    this.post({ kind: 'note', text: `The ${what} picked is gone (removed in another window, say), so this tab ${where}. Pick another in the footer.` });
  }

  setIde(on) { this.ide = !!on; this.view.persist(); }

  /**
   * Chips for `paths` (note 223): each a usable path that is there, once; up to Chips.MAX_CHIPS. The page is told.
   * `box`: whose they are, here, in removeChip and in takeChips: the chat's own page's, or another window's page's.
   * `gone`: one that isn't there gets its chip too, for a message that has it already, which is to say so (takeChips).
   * @returns {number} how many were added
   */
  addChips(paths, box = this, { gone = false } = {}) {
    const fs = require('fs');
    let added = 0;
    for (const raw of Array.isArray(paths) ? paths : []) {
      const p = Chips.usablePath(raw);
      if (!p || box.chips.some((c) => c.path === p)) continue;
      if (box.chips.length >= Chips.MAX_CHIPS) { this.post({ kind: 'note', text: `A message takes ${Chips.MAX_CHIPS} files; the rest were left out` }); break; }
      let dir = false; try { dir = fs.statSync(p).isDirectory(); } catch (_) { this.view.trace(`chips: ${box === this ? p : 'a file in its window'} is not there`); if (!gone) continue; }
      box.chips.push({ id: randomUUID().slice(0, 8), path: p, dir });
      added++;
    }
    if (added && this.view.profilesReady) this.view.sendTabs();   // not before the window is set up (onward.restore)
    return added;
  }
  removeChip(id, box = this) { const n = box.chips.length; box.chips = box.chips.filter((c) => c.id !== id); if (box.chips.length !== n) this.view.sendTabs(); }
  /** The chips a message takes, gone from the tab: the block for the agent, the transcript's tag, how many were not there. Null for none. */
  takeChips(picked, box) {
    if (!picked.length) return null;
    box.chips = box.chips.filter((c) => !picked.includes(c));
    const fs = require('fs'), here = picked.filter((c) => fs.existsSync(c.path)).map((c) => c.path), missing = picked.length - here.length;
    return { block: Chips.filesBlock(this.kind, here), tag: Chips.filesTag(here, missing), missing };
  }

  /**
   * A PR that this tab's session made was merged (perch.notePrMerged): a line in the transcript says so, once. Nothing
   * is sent, and the tab is neither shown nor focused, busy or not.
   */
  sayMerged(merge) {
    if (this.history.some((h) => h.merged === merge.url)) return;
    this.post({ kind: 'note', text: MergeNotes.told(merge, this.view.now()).line, merged: merge.url });
  }

  /** The same, and a sentence for the agent that goes with the user's next message, unless one tells it already. */
  tellMerged(merge) {
    this.sayMerged(merge);
    if (this.records.some((r) => r.includes(`(${merge.url}) was merged`))) return;
    this.records.push(MergeNotes.told(merge, this.view.now()).sentence);
    this.view.persist();
  }

  /**
   * A turn its org refused as another account's session (note 230; ownerRefused) has ended, and its process with it. Its
   * message goes again, by itself, to a copy of the session that the next process resumes under an id of its own
   * (forkSession), which is the tab's from then on; the original stays as it was. A copy refused too: said, the tab back
   * on its own session, and the message back in the box. Once a message: the next one tries the session again. With a
   * move to another profile picked during the turn, which may take the session itself, no copy: the tab back on its own
   * session, and the message back in the box. Messages queued behind the turn were refused with it: back in the box.
   * @param {{ copying: { of: string }|null, sent: { text: string, offered: any, chips: object[], shown?: object }|null, moved: boolean }} o
   *   the copy the refused turn was on, if it was one; the turn's message, as typed; whether the tab moves now
   */
  copyRefused({ copying, sent, moved }) {
    // The lines queued behind this turn go away. Their words and chips go back in the box.
    const at = sent && sent.shown ? this.history.indexOf(sent.shown) : -1;
    const behind = at < 0 ? [] : this.history.slice(at + 1).filter((h) => h.kind === 'user').map((h) => ({ ...h, ...this.queuedClaudeSends.get(h) }));
    if (copying) this.leaveCopy(copying);
    if (moved) { this.putBack([sent, ...behind]); return; }
    if (copying) {
      this.noCopy();
      this.putBack([sent, ...behind]);
      return;
    }
    const queued = behind.filter((m) => this.comesBack(m)).length;
    this.goOnInCopy(queued ? ` ${queued > 1 ? 'The queued messages are' : 'The queued message is'} back in the box.` : '');
    this.putBack(behind);
    if (sent) this.sendAgain(sent);
  }
  // the steps of it that a turn which went on by itself takes too (onward), where the file says what goes again
  /** The tab's next process resumes a copy of its session, which is said, with `more` behind it. */
  goOnInCopy(more = '') {
    this.copying = { of: this.agentSessionId || '' };
    this.post({ kind: 'note', text: `${this.claudeName()} can't continue another account's conversation, so this tab continues a copy of it.${more}` });
  }
  /** A copy refused: the tab goes back on the session it copied, no copy of it now. */
  leaveCopy({ of }) {
    const period = this.periods[this.periods.length - 1];
    if (period.copyOf) { period.copyOf = period.copyOf.filter((id) => id !== of); if (!period.copyOf.length) delete period.copyOf; }
    this.agentSessionId = of || null; period.resume = this.agentSessionId; this.view.persist();
  }
  noCopy() { this.post({ kind: 'note', text: `${this.claudeName()} refused a copy of this conversation too, so nothing was sent.` }); }
  claudeName() { const p = this.profileOf(); return p ? p.name : 'Claude'; }

  /**
   * A Codex turn has ended refused by its provider, which can't read the thread's reasoning (crossed): the thread was made
   * on the other one, OpenAI or Bedrock, which the tab did not know (one opened from the sessions list, say). It is handed
   * over whole to a new thread (crossOver), and the turn's message goes again, by itself, to it; the provider that made
   * the thread is the other one, not the profile its stretch was marked with. Messages queued behind the turn go back in
   * the box, as behind a refused session (copyRefused). With a move to another profile picked during the turn, which may
   * well take the thread, no hand-off: the message back in the box, as when the thread can't be handed over (crossOver,
   * which says why). A turn the user stopped is not answered here.
   * @param {{ sent: { text: string, offered: any, chips: object[] }|null, moved: boolean }} o  the turn's message, as typed; whether the tab moves now
   */
  crossRefused({ sent, moved }) {
    if (moved) { this.queueBack(sent); this.view.persist(); return; }
    // the thread's provider is the other one than this turn ran on: which of OpenAI's ways made it is not known
    const here = this.codexLaunch().backend === 'bedrock', made = here ? { kind: 'codex', name: 'OpenAI', account: '', provider: 'OpenAI' } : codexWhere('bedrock');
    const queued = this.queue.filter(({ message }) => this.comesBack(message)).length;
    const note = { kind: 'note', text: `This conversation was recorded on ${made.provider}, and ${here ? 'Amazon Bedrock' : 'OpenAI'} can't read its reasoning: it goes on in a new thread, handed over as text.` + (queued ? ` ${queued > 1 ? 'The queued messages are' : 'The queued message is'} back in the box.` : '') };
    if (!this.crossOver(made, note)) { this.queueBack(sent); this.view.persist(); return; }
    this.queueBack();
    if (sent) this.sendAgain(sent);
  }

  /**
   * `does`, what the user asks for in this chat on the page at `from` (PerchView.onMessage's, null too for a command of
   * this window): what he takes back by that comes to the box of that page (PerchView.backAt).
   */
  at(from, does) { this.clicked = from; try { return does(); } finally { this.clicked = undefined; } }
  /**
   * Messages that didn't go, each { text, chips, by, clicked, qid }, are put back in a box, words and files, in order.
   * One that he took back himself comes to the box of the page where he `clicked` (at), whoever wrote it. Any other
   * goes back where it was written: to the page that `by` names (byOf) while that is there, or to the one that took
   * its place; else to the chat's own (PerchView.backAt). A page is told the numbers of its own messages among them.
   * The bubble of one that was queued (`qid`) goes after that, as its page then lets go of what it kept of it.
   */
  putBack(messages) {
    const all = messages.filter(Boolean), boxes = new Map();
    this.backs++;
    for (const m of all) { const to = this.view.backAt(m, this.id); boxes.set(to, [...(boxes.get(to) || []), m]); }
    for (const [to, back] of boxes) {
      const text = back.map((m) => m.text).filter((t) => t && String(t).trim()).join('\n\n');
      this.view.deliver(this.id, text, 'insert', { by: to && `${to}#0`, back: back.map((m) => writtenBy(m.by)).flatMap(({ key, n }) => (n && key === to ? [n] : [])) });
      this.addChips(back.flatMap((m) => (m.chips || []).map((c) => c.path)), this.view.boxOf(to, this));
    }
    this.onward.boxed();
    for (const { qid } of all) this.gone(qid, true);
  }
  /**
   * The pictures of such messages, each { by, images }, for the box of the chat's own page, which keeps none that it
   * has sent; putBack has none for it. A page of another window that wrote one has its pictures still. They come with
   * no name, and the page shows one: they get the one that it gives a picture without.
   */
  shotsBack(messages) {
    this.boxShots.push(...messages.flatMap(({ by, images }) => (this.pageKeeps(by) ? [] : images.map((x) => ({ ...x, name: 'image' })))));
    this.view.handShots(this);
  }
  /** Whether something of a message comes back with putBack: words, files, or the pictures its page still has. */
  comesBack({ text, chips, by }) { return !!String(text || '').trim() || !!(chips && chips.length) || this.pageKeeps(by); }
  /**
   * Whether a message (`by`, byOf) goes back to the page of another window that wrote it, not to one where he `clicked`
   * (putBack), and that page still has its pictures: it is there, and no turn has begun with the message, as then it
   * lets go of them. Its line is a queued one's till that, or gone.
   */
  pageKeeps(by, clicked) { const { key } = writtenBy(by); return !!key && this.view.backAt({ by, clicked }, this.id) === key && !this.history.some((h) => h.by === by && !h.queued); }
  /**
   * The messages of page `key`, by their numbers, that the tab has and no line shows. In a window that has just opened
   * these are a wait's, till the past is read (waiting.js), and those of which only the files can say what became.
   */
  unshown(key) {
    const lines = new Set(this.history.map((h) => h.by)), all = [...this.onward.messages(), ...this.queue].map((m) => m.composed?.by);
    return all.filter((by) => !lines.has(by)).map(writtenBy).flatMap((m) => (m.n && m.key === key ? [m.n] : []));
  }
  /**
   * The running turn's messages as putBack takes them, where the agent's login or key is refused: their words, and the
   * files of those that another window's page wrote. The files of the chat's own page's don't come back there.
   */
  turnBack() {
    const went = [this.turnSent, ...this.turnMessages.map((m) => m.composed)].filter((m) => m && m.by);
    return this.turnText.map((t) => ({ ...t, chips: (went.find((m) => m.by === t.by) || {}).chips }));
  }

  /**
   * The Codex messages queued behind a turn, in order, put back in the box after `first`, the turn's own message when it
   * goes back too, and taken off the page, as one taken back is (unqueue). Their next turn could not start (codexTurn),
   * or their thread was refused (crossRefused).
   */
  queueBack(first) {
    const back = [first, ...this.queue.map(({ qid, message }) => ({ ...message, qid }))];
    this.queue = []; this.shown = [];
    this.putBack(back);
    this.view.sendTabs();          // the queue count is part of the tab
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
    // of what the chat's own page has queued the words alone come back here, as of the turn's (turnBack)
    const back = [...this.turnBack(), ...this.queue.map(({ qid, message: m }) => ({ ...(m.by ? m : { text: m.text }), qid }))];
    this.queue = []; this.shown = [];
    const host = require('os').hostname(), words = back.filter((m) => this.comesBack(m)).length;
    this.post({ kind: 'note', nid: 'codexLogin', text: `Codex's login on ${host} was refused: ChatGPT ended its session, by a logout, a password change, a revoked session, or the same login refreshed on another machine (a copy of another machine's auth.json ends when either copy refreshes). Log in again here, with this machine's own login.` + (words ? ` ${words > 1 ? 'The messages are' : 'The message is'} back in the box.` : ''), actions: [{ id: 'codexLogin', label: 'Log In' }, { id: 'codexDevice', label: 'Device Code' }] });
    this.putBack(back);
    this.view.sendTabs();
    if (first) this.view.codexLogin(`Codex's login on ${host} was refused: ChatGPT ended its session.`, this.uiFor((this.turnSent || {}).by));
  }

  /**
   * The gateway refused the key this Claude tab's process holds (401 or 403), and Claude Code would retry for minutes
   * behind Working…: the turn is stopped, its message goes back in the box, and why is said, with the ways on. Once a
   * turn: the gateway refuses each request of it. What is queued behind the turn is not dropped by the stop: Claude Code
   * runs it next, on the same key. So it is asked for first, and goes back in the box too. A message that can't be had
   * back, by a Claude Code that can't be asked for it, is refused in its own turn, and that is said then. No key is asked
   * for where the next message goes on another anyway: a newer one, saved while the turn ran (gatewayChanged), or that of
   * a profile picked during it, which the tab moves to as the turn stops, and says so (setProfile).
   * @param {{ status: number, message: string }} ev  the gateway's status and its reason, '' when it gave none
   */
  async keyRefused({ status, message }) {
    if (this.refusedSaid) return;
    this.refusedSaid = true;
    this.view.checkGatewayKey(this.gatewayOf(), { again: true });   // its file's key, asked again: on the window's, the walkthrough learns it no longer works
    const agent = this.agent, moving = this.moveWhenIdle, turn = this.turnBack(), back = [];
    // only the line of a message still queued has an id: a turn that takes the message up takes it off (started)
    const queued = this.history.filter((h) => h.qid).map((h) => ({ ...h, ...this.queuedClaudeSends.get(h) }));
    for (const m of queued) if ((await agent.unqueue(m.qid)).ok) { this.forget(m.qid); back.push(m); }   // its bubble goes as it is put back
    this.interrupt();
    const newer = !moving && this.gatewayChanged() === 'key', why = `${status}${message ? ': ' + message : ''}`;
    const text = newer ? `The gateway refused the key this tab started with (${why}). A newer one is saved: send the message again, and this tab restarts on it.`
      : `The gateway refused this tab's key (${why}).${moving ? '' : ' Get a new key, then send the message again.'}`;
    const words = [turn, ...back.map((m) => [m])].filter((lot) => lot.some((m) => this.comesBack(m))).length;   // the turn's as one
    this.post(Object.assign({ kind: 'note', nid: 'gatewayKey', text: text + (words ? ` ${words > 1 ? 'The messages are' : 'The message is'} back in the box.` : '') },
      newer || moving ? {} : { actions: [{ id: 'gatewayKey', label: 'Get a Key' }, { id: 'gatewayLeave', label: 'Leave the Gateway' }] }));
    this.putBack([...turn, ...back]);
  }

  /**
   * A queued message has started: its bubble is an ordinary one from now, in the page and in what is replayed. What is
   * replayed marks it (`dequeued`): it stays where it was queued, before the line of the turn it waited on, whose answer
   * that line's ⧉ keeps (note 221). `ends` says how many turns ended while it waited, behind whose lines it is drawn:
   * none where the turn that ran took it up, and the same number for those that one turn took up together, if they were
   * sent during one turn. Sent during two, they have 2 and 1, and are drawn together all the same. A turn that ended
   * with no `result`, as when Codex's program died, isn't counted: a page that gets ready later draws the message above
   * the rest of that turn, where the page that was there has it below its error.
   * @returns {object|undefined} its line, if the transcript still has it
   */
  started(qid, tell = true) {
    if (!qid) return undefined;
    // a turn has it, by its id alone: its bubble has none once a × came too late (late). Of some only their
    // conversation's file can say so (onward): those stay among the turn's messages till that is asked
    for (const m of this.turnMessages) if (m.qid === qid && !this.onward.unsettled(m)) m.up = true;
    const at = this.history.findIndex((x) => x.kind === 'user' && x.qid === qid), h = this.history[at];
    if (h) { h.queued = false; h.dequeued = true; h.ends = this.history.slice(at).filter((x) => x.kind === 'result').length; delete h.qid; this.turnLines.push(h); }
    if (tell) this.view.sendEvent(this.id, { kind: 'dequeued', qid });
    return h;
  }
  /**
   * A queued message is gone, from the pages and from what is replayed: taken back, which the page that asked (`from`,
   * onMessage's) is told as its answer, and the others as `quiet`; or, `quiet` to all, put back in the box (putBack) or
   * dropped with a stopped turn.
   */
  gone(qid, quiet, from) {
    if (!qid) return;
    this.forget(qid);
    const ev = { kind: 'unqueued', qid, ok: true }, news = { ...ev, quiet: true };
    this.view.sendApart(from, this.id, quiet ? news : ev, news);
  }
  // what went once with a message, as dispatch notes it (`carried`), hasn't got there: it goes with the next
  undelivered({ handoff, records, tldr, pack } = {}) {
    if (handoff) this.handoffSent = false;
    if (records) this.recordsSent = 0;
    if (tldr) this.tldrSent = false;
    if (pack) this.packSending = null;
  }
  // what the tab itself has of that message goes, and what went along with it once goes with the next
  forget(qid) {
    this.undelivered(this.turnMessages.find((m) => m.qid === qid)?.carried);
    this.turnMessages = this.turnMessages.filter((m) => m.qid !== qid);   // its process hasn't got it either
    const i = this.history.findIndex((x) => x.kind === 'user' && x.qid === qid);
    if (i >= 0) this.history.splice(i, 1);
  }
  /**
   * A queued message was taken back too late (`why`: 'taken', a turn has it, or 'unsupported'): its bubble says so on
   * the page that asked, `from`. On the others it is an ordinary one from now, if a turn has it.
   */
  late(qid, why, from) {
    if (why === 'taken') this.started(qid, false);
    this.view.sendApart(from, this.id, { kind: 'unqueued', qid, ok: false, why }, why === 'taken' ? { kind: 'dequeued', qid } : null);
  }
  /**
   * Claude: which of `ids`, as agent.send gave them, the file of conversation `id` names as taken up
   * (sessionStore.claudeHolds). The accounts of a group share their conversations, so it is the same file on each.
   * @returns {Promise<Set<string>>}
   */
  holds(ids, id) { return claudeHolds(id, ids, { dir: this.workdir() }); }
  /**
   * Take a queued message back, at the user's word (the x on its bubble, on the page `from`): one that waits in the tab
   * itself from there (a Codex one, or a Claude one kept for the next process), else a Claude one from Claude Code's
   * queue (src/claudeAgent.js, unqueue). One a turn has taken up already cannot be. Where that is the conversation's
   * file to say (onward), as its turn goes on with another account, the page is told once it has.
   */
  async unqueue(qid, from) {
    if (!qid) return;
    const m = this.onward.message(qid);
    if (m && !m.recall) { Object.assign(m, { recall: 'asked', asker: from }); this.onward.keep(); }   // at once: a move that begins before the answer goes by it
    let r = { ok: false, why: 'taken' };
    const i = this.queue.findIndex((q) => q.qid === qid);
    if (i >= 0) {
      // Codex: its echo, which would have been dropped when it started: the echoes wait in the queue's order, behind at
      // most one of a message that has just started and not yet echoed, so its place there is known, whatever the words
      const shown = this.shown || [], at = shown.length - this.queue.length + i;
      const q = this.queue[i];
      if (this.kind === 'claude') this.onward.changes((queue) => queue.filter((x) => x !== q)); else this.queue.splice(i, 1);
      if (this.kind === 'codex') { if (at >= 0 && shown[at] === q.shown.text) shown.splice(at, 1); else { const k = shown.indexOf(q.shown.text); if (k >= 0) shown.splice(k, 1); } }
      r = { ok: true };
    } else if (this.kind === 'claude' && this.agent && typeof this.agent.unqueue === 'function' && !this.onward.keeps()) {
      try { r = await this.agent.unqueue(qid); } catch (_) { r = { ok: false, why: 'unsupported' }; }
    }
    if (m) {
      // the file has said it by now, and the page knows; or it is still to
      if (m.recall !== 'asked' || (!r.ok && this.onward.unsettled(m))) return;
      m.recall = r.ok ? 'gone' : r.why === 'unsupported' ? '' : 'late';   // '': it runs, as the page is told
    }
    if (r.ok) this.gone(qid, false, from); else this.late(qid, r.why || 'taken', from);
    this.view.persist();           // a /clear comes to nothing so, too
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
   * Put this tab on profile `id`, one of its vendor's (the other vendor's is a switch: switchVendor), or '' for none,
   * which runs on the machine's own settings (R14, R22). A Claude tab's model and effort become that profile's, or its
   * group's for a tab that follows one (settleBackend). A running process can't change how it authenticates, so it ends
   * (after the current turn, if one is running) and the next message resumes the session there; a process already
   * running where it is asked to go stays, and a move it was to make after the turn is called off. A Codex thread can't
   * cross between OpenAI and Bedrock: a pick across them moves the same way, and the next message hands the thread over
   * as text, to a new one (codexTurn, R32). `alone`: whether the tab is set to that account of a group (note 232); not
   * given, it stays as it is where the tab is on `id` already, and anywhere else the tab follows the group. A turn on
   * its way to another account of the group (onward) goes on only where the group itself was picked (`alone` false):
   * else it is over, and the tab is where the user put it, also where it was going. Returns whether the tab is on it
   * now.
   */
  setProfile(id, { alone } = {}) {
    if (typeof id !== 'string') return false;
    const p = id ? this.view.profileOf(id) : null;
    if (id && !(p && p.vendor === this.kind)) return false;   // listed nowhere, or another vendor's
    const ended = alone !== false && this.onward.stop();
    if (alone !== false) this.onward.cancel();   // a wait ends before the pick's own steps
    const here = id === this.profile && !this.wayWanted, was = this.alone;
    const moved = () => this.post({ kind: 'note', text: `This tab is on ${this.profileName()} from the next message; the conversation continues, the prompt cache starts over.` });
    this.alone = alone === undefined ? here && was : alone;
    if (here) {
      if (this.alone !== was) { this.view.persist(); this.view.sendTabs(); }
      if (ended) { this.dropGrants(); moved(); }
      return true;
    }
    this.profile = id; this.wayWanted = '';
    this.settleBackend();                // the model and effort it had there, which the pill then shows
    // fast mode does not go with the tab to another account, nor is it back when the tab is: it is turned on again there.
    // The process it leaves is told, whatever becomes of it (one that stays, a move called off)
    if (this.fast) { this.fast = false; this.fastGone(); }
    this.packCheck(true);                // its pack, kept: said where this profile lacks it
    this.view.persist();
    // no process to move: none is restarted, so a copy waiting for the next message, which was for the profile left
    // (copyRefused), is let go here
    if (!this.agent) { this.copying = null; this.dropGrants(); this.view.sendTabs(); if (ended) moved(); return true; }
    // back where its process runs: no move, and one announced for after the turn is called off (a restart asked for
    // otherwise still waits for it)
    const stays = this.runsOn(id), calledOff = stays && this.moveWhenIdle, name = this.profileName();
    this.moveWhenIdle = !stays && this.busy;
    this.view.sendTabs();                // the pick shows at once, whether or not the process has moved yet (once it is known: leaving)
    if (calledOff) this.post({ kind: 'note', text: `This tab stays on ${name} after the current turn.` });
    else if (this.moveWhenIdle) this.post({ kind: 'note', text: `This tab moves to ${name} after the current turn; the conversation continues, the prompt cache starts over.` });
    else if (!stays) { this.restart(); moved(); }
    return true;
  }
  /**
   * The row of group `key` picked (note 232): the tab follows it. On an account of it, the tab stays there until its
   * next message (onward), and a move to another of its accounts, picked for the turn's end, is called off. From any
   * other profile it is a pick by hand, of the account a message would go to on the model the tab will have there. A
   * group that is gone is said. Returns whether the tab follows it now.
   */
  follow(key) {
    const groups = this.view.profileGroups, group = groups.named(key);
    if (!group) { this.pickGone(false, 'group'); return false; }
    if (!group.ids.includes(this.profile)) {
      const had = this.choiceOn(group.ids[0], false);
      return this.setProfile(groups.startsOn(group, had ? had.model : ''));
    }
    return this.setProfile(this.moveWhenIdle && group.ids.includes(this.ranOn) ? this.ranOn : this.profile, { alone: false });
  }
  /**
   * This tab put on account `id` of the group it follows, as its message is to go there (onward): with the model and
   * effort it has, unlike a pick by hand, but without fast mode, as with one. Nothing is said, and its process, which
   * can't change account, is its caller's to let go (letGo).
   */
  moveTo(id) {
    this.profile = this.chosenOn = id;
    this.groupChoice();
    if (this.fast) { this.fast = false; this.tellFast(); }
    this.packCheck(true);
    this.view.persist(); this.view.sendTabs();
  }
  /** Where this tab's next process runs, by name: its profile's, else the machine's own settings (Claude's backend, as the meter names it). */
  profileName() {
    const p = this.profileOf();
    return p ? p.name : this.kind === 'codex' ? 'this machine\'s own Codex settings' : this.view.meter ? this.view.meter.state().backendName : 'this machine\'s own settings';
  }
  /**
   * Whether this tab's process already runs where profile `id` ('' for none) would start one: it started on that
   * profile; or, started with none, on the machine's own settings: for Claude, the profile runs on the same backend, from
   * ~/.claude; for Codex, it is the ChatGPT login, on ~/.codex.
   */
  runsOn(id) {
    if (this.ranOn) return this.ranOn === id;
    const p = id ? this.view.profileOf(id) : null;
    if (this.kind === 'codex') return !p || p.way === 'chatgpt';
    return this.backend === (p ? BACKEND_OF_WAY[p.way] : this.view.meter ? this.view.meter.backend() : '') && !(p && p.folder && !isDefaultFolder(p.folder));
  }
  /** The profile a Claude tab's model and effort are for: its own, '' for none; '' for Codex. */
  backendKey() { return this.kind === 'claude' ? this.profile : ''; }
  /**
   * The model and effort a tab takes on Claude profile `id`, or null for none: what it last had there, else what was
   * last chosen there in any tab. A tab that follows a group (`alone` false) has one for all its accounts, though one
   * may have been chosen on some of them only: what it had on the first of them, in the group's order, where it had
   * one, else what was last chosen on the first that has a choice. There the default at its default effort is no "one":
   * it is what a tab has on an account nothing was chosen on, and would hide a choice on the next.
   */
  choiceOn(id, alone = this.alone) {
    const group = this.view.profileGroups.follows({ kind: 'claude', profile: id, alone });
    const ids = group ? group.ids : [id], first = (of) => ids.map(of).find(Boolean);
    const had = (x) => { const c = choiceOf(this.perBackend[x]); return c && (!group || c.model || c.effort) ? c : null; };
    return first(had) || first((x) => this.view.lastChoice(x)) || null;
  }
  /**
   * A Claude tab on another profile than its model and effort were chosen for takes those of that one (choiceOn); with
   * none, that profile's default model at its default effort (Sean, 2026-11-29). What it had where it was is kept for
   * its return. Back where its process still runs, a move called off, what it had there comes first, the default too:
   * the process goes on with it. With no profile it keeps what it has. Returns whether the model and effort changed.
   */
  settleBackend() {
    const to = this.backendKey();
    if (to === this.chosenOn) return false;
    if (this.chosenOn) this.perBackend[this.chosenOn] = { model: this.model, effort: this.effort };
    this.chosenOn = to;
    if (!to) return false;
    const kept = this.agent && this.ranOn === to ? choiceOf(this.perBackend[to]) : null;
    const next = kept || this.choiceOn(to) || { model: '', effort: '' };
    this.model = next.model; this.effort = next.effort;
    return true;
  }
  /**
   * A model or effort chosen in a Claude tab: the choice for the profile it is on, or for each account of the group it
   * follows, which a tab new to that profile takes.
   */
  noteChoice() {
    if (this.kind !== 'claude') return;
    this.chosenOn = this.backendKey();
    for (const id of this.groupChoice() || [this.chosenOn]) this.view.noteChoice(id, this.model, this.effort);
  }
  /**
   * The accounts of the group this tab follows, null for none: its model and effort are for all of them (note 232), so
   * what it had on one of them before is let go, which a pick of that account would bring back.
   */
  groupChoice() {
    const group = this.view.profileGroups.follows(this);
    if (!group) return null;
    for (const id of group.ids) delete this.perBackend[id];
    return group.ids;
  }

  /** The chat has something for the user: each of its tabs that isn't in view says so, in every window. */
  markTabs() {
    const own = !this.view.isVisible(this); if (own) this.attention = true;
    if (this.view.guests.mark(this) || own) this.view.sendTabs();
    this.view.others.changed();   // also where every tab of it is in view
  }
  /** Nothing in the chat waits for the user: no tab of it says so. */
  unmarkTabs() {
    const own = this.attention; this.attention = false;
    if (this.view.guests.mark(this, false) || own) this.view.sendTabs();
    this.view.others.changed();
  }

  /**
   * @param {Record<string,string>} [answers]  for a question: each question's answer, by the question's text
   * @param {object} [origin]  as send takes it, for an answer from another window
   */
  answerPermission(id, decision, answers, origin) {
    const clean = answers && typeof answers === 'object' && !Array.isArray(answers) ? Object.fromEntries(Object.entries(answers).filter(([q, a]) => typeof q === 'string' && q && typeof a === 'string' && a.trim()).map(([q, a]) => [q, a.trim()])) : null;
    const r = this.pending.get(id);
    if (r) { this.pending.delete(id); r(decision === 'answer' ? { decision: clean && Object.keys(clean).length ? 'answer' : 'deny', answers: clean } : { decision }); }
    const i = this.history.findIndex((h) => (h.kind === 'permission' || h.kind === 'question') && h.id === id);
    if (i >= 0) {
      const h = this.history[i], asked = h.kind === 'question', where = this.view.whereDone(origin && origin.by, this.id);
      const text = asked ? '' : `${h.tool}: ${decision}${where ? `, in ${where}` : ''}`, said = asked ? { questions: h.questions, answers: clean || {} } : {};
      this.history[i] = asked ? { kind: 'answered', ...said, ...(where ? { where } : {}) } : { kind: 'note', text };
      // the card closes on every page of the chat, or says there what counted
      this.view.sendEvent(this.id, { kind: 'settled', id, text, where, ...said });
      // a question Codex asked without waiting: nothing is waiting for the answer, so it goes as the next message,
      // queued behind the turn if one is running
      if (h.async && decision === 'answer' && clean && Object.keys(clean).length) this.send(codexAnswer(h.questions, clean), undefined, undefined, undefined, origin);
    }
    if (!this.pending.size) this.unmarkTabs();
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
    if (!this.pending.size) this.unmarkTabs();
    return true;
  }

  /**
   * A mode picked for the tab. Claude Code can refuse one for good, with its reason said (ClaudeAgent.setPermissionMode):
   * then the tab is where it was before the pick, or, of several not answered yet, at the last that was taken. A Bypass
   * that only waits is no place to go back to, as another mode was picked since: then it is in the one that runs.
   */
  setMode(value) {
    if (!MODES[this.kind].includes(value)) return;
    const { agent, mode, inMode, afterPlan, saidMode } = this;
    const back = this.bypassWaits() ? { mode: MODES.claude.includes(saidMode) ? saidMode : 'default', inMode: null, afterPlan: '' } : { mode, inMode, afterPlan };
    this.mode = value;
    this.inMode = null; this.afterPlan = '';   // a pick comes before wherever the process went
    if (value !== mode) this.bypassSaid = 0;
    this.view.persist();
    if (!agent) return;
    if (this.kind === 'codex') { agent.setSandboxMode(value); return; }   // from the next turn
    const picks = this.modePicks = this.modePicks || { left: 0, back };
    picks.left++;
    agent.setPermissionMode(value).then((taken) => {
      if (taken && !(value === 'bypassPermissions' && agent.noBypass)) picks.back = { mode: value, inMode: null, afterPlan: '' };
      if (--picks.left) return;
      this.modePicks = null;
      if (!taken) { Object.assign(this, picks.back); this.view.persist(); this.view.sendTabs(); }
      this.bypassNote();
    });
  }
  /**
   * Whether Bypass, picked for the tab, waits for a new process: Claude Code lets only one that was started for it into
   * Bypass (noBypass). The next message goes to one (outdated), and it is the same conversation. A process that has
   * ended, in a crash, say, holds nothing up: that message starts another anyway.
   */
  bypassWaits() { return this.mode === 'bypassPermissions' && !!this.agent && !this.agent.ended && this.agent.noBypass; }
  /** The mode that the page shows: the one picked, but the one that runs as long as the tab works and its Bypass waits. */
  get shownMode() { return this.bypassWaits() && this.works ? this.saidMode : this.mode; }
  /**
   * Says in the chat why the footer doesn't say Bypass, once that is picked and the tab works, or begins to by itself;
   * once, and once more where it is to end work in the background that wasn't there yet. Not while Claude Code may
   * still refuse it, nor while the tab is on its way to its next process, which is in it.
   */
  bypassNote() {
    const { busy } = this, ends = (this.background || []).length > 0, said = ends ? 2 : 1;
    if (!this.works || !this.bypassWaits() || this.modePicks || this.onward.run || this.bypassSaid >= said) return;
    this.bypassSaid = said;
    // a message queued in the process, now or later, goes next there, also after Stop
    this.post({ kind: 'note', aside: true, text: `Bypass starts with your next message${busy ? ' after the current work' : ''}${ends ? ', and ends the work running in the background' : ''}.${busy ? ' For Bypass now, press Stop with nothing queued, then send a message.' : ''}` });
  }

  /**
   * The Claude process says its mode: `changed` for a change of it, else the one a turn starts with, which is no change
   * (an account without Auto, or whose admin blocks Bypass, starts in default, and the next may have them). Where it
   * goes by itself is kept for the next process (note 232); what it says of a pick is the tab's own mode, and does no
   * harm kept.
   */
  modeSaid({ mode, changed }) {
    const was = this.saidMode, known = (m) => MODES.claude.includes(m);
    this.saidMode = mode;
    if (!changed || mode === was) return;
    const afterPlan = this.afterPlan;
    this.afterPlan = '';               // for the one plan the process was started in
    if (mode === 'plan') {
      // `was`, where approval brings this process back, is not where the next goes on (`from`) when the account lacks
      // the tab's mode, or refused the last pick
      const next = this.inMode ? this.inMode.mode : this.mode;
      this.inMode = { mode, was, from: next !== 'plan' ? next : known(was) ? was : 'default' };
    } else if (was === 'plan' && afterPlan && mode === 'default') {
      // a plan it was started in goes to default on approval: it is told the mode to go on in. Noted also when it
      // refuses, as this account may lack the mode and the next may not
      if (afterPlan !== 'default') this.agent.setPermissionMode(afterPlan);
      this.inMode = { mode: afterPlan };
    } else if (was === 'plan' && !afterPlan && this.inMode && mode === this.inMode.was) {
      this.inMode = { mode: this.inMode.from };
    // every other change is noted, `default` too: it can be a pick of Ask whose word comes behind that of the pick
    // before it, or of an Always. But from Auto under an Auto footer, Claude Code has left it by itself; and a Bypass
    // that waits is the next process's, wherever this one goes
    } else if (known(mode) && !(was === 'auto' && mode === 'default' && this.mode === 'auto')) this.inMode = this.bypassWaits() ? null : { mode };
  }

  /** A gateway model whose effort is part of its name (`opus-high`), as the gateway's own list names them. */
  effortInName() { const m = this.onGateway() && this.model ? this.selectedModel() : null; return !!(m && m.effortInName); }
  /** The model name the agent is given: on the gateway's list, the model at the chosen effort. */
  wireModel() { return this.effortInName() ? Gateway.gatewayModelName(this.model, this.effort) : this.model; }
  /**
   * The model this Claude tab's process runs: its own (wireModel), unless off a pinned gateway its catalog doesn't have it
   * (the subscription doesn't know the gateway's names); '' for the agent's default. A list that stands in for the tab's
   * own (standIn) can't say that: the model goes with the process, which says so itself of one it can't run. `pinned` and
   * `cat` as the launch has them, else as they are now.
   */
  processModel(pinned = this.claudeLaunch().pinned, cat = this.catalog()) {
    return this.model && (!pinned || !cat || this.standIn() || modelEntry(cat, this.model)) ? this.wireModel() : '';
  }
  /**
   * The model that this Claude tab's process is started on where the tab has none to give it; '' for none, as nearly
   * always: Claude Code goes on with that of the conversation's last answer. If that was to an older version's note of
   * a merge, it is Haiku: then the one of the answer before is named (MergeNotes.modelBehind). It must be a name of
   * Anthropic's own. On Bedrock and by a gateway's file the models have others, and Claude Code starts on the default
   * there, whatever the last answer was: nothing is named. `backend` and `gw` as the launch has them.
   */
  modelBehind({ backend, gw }) {
    const others = backend === 'api' || (gw && Object.keys(gw.vars).some(Gateway.isModelVar));
    if (others || !this.agentSessionId) return '';
    const model = MergeNotes.modelBehind(recordNow('claude', this.agentSessionId, { dir: this.workdir() })?.file);
    return /^claude-/.test(model) ? model : '';
  }

  /**
   * The tab's process is told its model, its effort, or both, the model first: Claude's takes them from the next request,
   * Codex's from the next turn. On a gateway that has the effort in a model's name, the name says both, and a change of
   * model leaves no effort set on top. A process the tab leaves is told neither (leaving).
   * @param {{ model?: boolean, effort?: boolean }} changed
   */
  tellChoice({ model = false, effort = false }) {
    if (!this.agent || this.leaving() || !(model || effort)) return;
    if (this.effortInName()) {
      this.agent.setModel(this.wireModel());
      if (model) this.agent.setEffort('');
      return;
    }
    if (model) this.agent.setModel(this.model);
    if (effort) this.agent.setEffort(this.effort);
  }
  /**
   * Another model picked, or the tab's own again: what its process said it runs, and the one Claude Code moved the
   * session to, are no longer the word, until it says what it runs now, which Claude is asked at once. Of a process the
   * tab leaves (leaving) both still hold: it is not told, and the tab may yet stay with it.
   */
  forgetRunning() { if (!this.leaving()) { this.actualModel = ''; this.swap = null; } }

  setEffort(value) {
    if (!this.allowedEfforts().includes(value)) return;
    this.effort = value;
    this.noteChoice();
    this.view.persist();
    this.tellChoice({ effort: true });
  }

  setModel(value) {
    if (!this.allowedModels().includes(value)) return;
    const hadFast = this.fast;
    this.model = value;
    this.forgetRunning(); this.onward.modelPicked();
    // the new model may not accept the current effort. Default in a running Claude session is whatever Claude says it now
    // runs, so the effort is checked when it says (ran)
    const effortReset = !(value === '' && this.agent && !this.leaving() && this.kind === 'claude' && !this.onGateway()) && this.reconcile(true);
    this.settlePickedFast();                 // nor have fast mode, which then goes
    this.renameDivider();
    this.noteChoice();
    this.view.persist();
    this.tellChoice({ model: true, effort: effortReset });
    // after the model: kept, it is asked again for that model; gone, it is told off, and that is said while a turn runs
    if (hadFast && this.fast) this.tellFast(); else if (hadFast) this.fastGone();
    this.onward.look();                      // an account may have room for this one
  }

  /**
   * A pick in the model pill's list (note 212), as one change: the model, at one of its efforts ('' for its default).
   * Checked against the list as the page was given it (modelOptions): a model not in it is no pick, and an effort the
   * model lacks is its default. Fast mode is the toggle's (setFast), and a pick leaves it as it is, but that it stays
   * only on a model that has it (settlePickedFast). Its process is told what changed, in this order: the model, its
   * effort, then fast mode, which, kept through a change of model, is asked again, as Claude Code turns it on for the
   * model the session runs then; gone, it is told off, and that is said while a turn runs (fastGone). A pick that
   * changes nothing tells nothing.
   */
  choose(model, effort) {
    const o = this.modelOptions().find((x) => x.value === model);
    if (!o) return;
    // moved: to another model, or back to its own from one the session runs in its place (Claude Code moved it there,
    // or says it runs another), which is asked for again
    const moved = model !== this.model || !!this.swap || !!this.offModel(), effortWas = this.effort, fastWas = this.fast;
    if (moved) { this.model = model; this.forgetRunning(); this.onward.modelPicked(); }
    this.effort = o.efforts.includes(effort) ? effort : '';
    this.settlePickedFast();
    this.renameDivider();                    // after a switch, with nothing said yet: the divider names the model picked
    this.noteChoice();
    this.view.persist();
    this.tellChoice({ model: moved, effort: moved || this.effort !== effortWas });
    if (fastWas && !this.fast) this.fastGone(); else if (fastWas && moved) this.tellFast();
    this.onward.look();                      // an account may have room for this one
  }

  /**
   * Stop one task Claude Code runs in the background, at the user's word (the list the working line opens; Sean,
   * 2026-12-18: "do we have no way to stop background work?"): its own stop_task (src/claudeAgent.js, stopTask). Marked
   * as stopping at once, till Claude Code lists it no more. One it does not stop is said, in its words, and the mark goes,
   * so it can be asked again; one that ended meanwhile, or went with the process, says nothing. Stop is as it was.
   */
  async stopTask(id) {
    const agent = this.agent, task = (this.background || []).find((x) => x.id === id);
    if (!id || !task || !agent || typeof agent.stopTask !== 'function' || this.tasksStopping.has(id)) return;
    this.tasksStopping.add(id); this.view.sendTabs();
    let r;
    try { r = await agent.stopTask(id); } catch (e) { r = { ok: false, why: String((e && e.message) || e) }; }
    if (r && r.ok) return;         // it leaves Claude Code's next list, and the mark with it
    this.tasksStopping.delete(id);
    if (agent === this.agent && (this.background || []).some((x) => x.id === id)) {
      const said = String((r && r.why) || '').trim();
      const why = said === 'unsupported' ? 'this Claude Code cannot stop one task. Ask Claude to stop it' : said === 'ended' ? 'Claude Code no longer runs in this tab' : said.replace(/\.$/, '') || 'Claude Code did not say why';
      this.post({ kind: 'note', level: 'warn', text: `Could not stop ${task.description ? '"' + task.description + '"' : 'the task'}: ${why}.` });
    }
    this.view.sendTabs();
  }

  /**
   * Stops the current turn, or its move to another account or its wait for one (onward), and drops anything Codex has
   * queued behind it.
   */
  interrupt() { const { busy } = this; if (this.onward.stop() || (this.onward.cancel() && !busy) || !this.agent) return; if (this.kind === 'codex' && this.queue.length) { this.post({ kind: 'note', text: `${this.queue.length} queued message${this.queue.length > 1 ? 's' : ''} dropped` }); for (const q of this.queue) this.gone(q.qid, true); this.queue = []; this.shown = []; this.view.sendTabs(); } this.stopping = true; this.agent.interrupt(); }
  lastAnswer() { return this.agent ? this.agent.lastAnswer : ''; }
  /**
   * The agent's last answer as the transcript shows it, '' before the first: what a short reply's topic is asked with
   * (nameTopic). Read from the transcript, not the process, so a tab restarted or brought back after a reload has it.
   */
  answerShown() {
    for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i].kind === 'text') return this.history[i].text || '';
    return '';
  }
  /**
   * What the agent said last in the turn that is just over, the last one of several with no pause between them; '' where
   * that was stopped or failed, or said nothing. A sub-agent's words are none of its own, and a result that came without
   * a turn (claudeAgent.js, `unasked`) is no turn's end.
   */
  turnAnswer() {
    let isEnded = false;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const h = this.history[i];
      if (h.kind === 'user') break;
      if (h.kind === 'text' && !h.sub) return isEnded ? h.text || '' : '';
      if (h.kind !== 'result' || h.unasked) continue;
      if (isEnded || !h.ok) break;   // the end of the turn before, or a turn that failed
      isEnded = true;
    }
    return '';
  }

  /**
   * A skill pack picked on the chat's card (note 251, A switch in a chat): the default for new chats at once, and the
   * chat's own from its next message. An idle chat switches now; a busy one once it is idle (packWhenIdle), the last pick
   * counting, and one picked back to the pack it has before then is left as it is. Returns whether the pick was taken.
   * `by` (byOf) is the page of another window that it was picked in, if it was.
   */
  setPack(id, by) {
    if (!isPack(id)) return false;
    this.view.setDefaultPack(id);
    if (this.busy || this.onward.wait) {
      if (id === this.pack) { this.packWhenIdle = null; this.view.persist(); this.view.sendTabs(); return true; }
      if (!this.packWhenIdle) this.post({ kind: 'note', text: 'This chat takes it up after the current work.' });
      this.packWhenIdle = id; this.view.persist(); this.view.sendTabs();   // the card marks the pick waiting
      return true;
    }
    if (id !== this.pack) this.switchPack(id, by);
    return true;
  }
  /**
   * The pack picked during the work (setPack), the last pick, once that is over: after the messages queued, and a wait.
   */
  takePack() {
    if (!this.packWhenIdle || this.busy || this.onward.state) return;
    const id = this.packWhenIdle;
    this.packWhenIdle = null; this.switchPack(id);
  }
  /**
   * The chat takes pack `id` from its next message, and says so. A running process starts again on the same chat with it
   * at once, with no message sent, so what it loaded is known before the user writes; Codex runs each turn as a process,
   * and its next one is given it. A process that does not start is said, and the next message starts the chat with it.
   * `by`: as setPack has it.
   */
  switchPack(id, by) {
    this.pack = id; this.packMissing = null;
    this.view.persist(); this.view.sendTabs();
    if (!this.packCheck()) this.post({ kind: 'note', text: id === NO_PACK ? 'No skill pack for this chat from the next message.' : `${packLabel(id)} is on for this chat from the next message.` });
    if (!this.agent) return;
    const background = (this.background || []).length > 0;   // ended with the process: said (Ruling 11)
    this.restart();
    if (background) this.post({ kind: 'note', text: 'The work this chat left running in the background was ended by the switch.' });
    if (this.kind !== 'claude') return;
    if (this.claudeStartHeld() || this.takeIt()) return;   // the next message says why it cannot start, as for any
    this.relogin = false;                 // the process started now is the fresh one a refused login asks for (send)
    try { this.packStarting = this.ensureAgent(by); }
    catch (e) { this.agent = null; this.packFailed((e && e.message) || String(e)); }
  }
  /**
   * A Claude process that loaded other packs than its own (runPack: what it was handed), an organization's setting being
   * stronger say: said in a line, once for the process (note 251, The pill and its card). Not on Codex, whose loaded
   * skills cannot tell Trivialpowers from Superpowers.
   */
  packLoadedSay() {
    const want = this.runPack && this.runPack !== NO_PACK ? [this.runPack] : [];
    const got = this.packLoad || [];
    if (!this.agent || this.packLoadSaid === this.agent || (got.length === want.length && want.every((id) => got.includes(id)))) return;
    this.packLoadSaid = this.agent;
    const names = (ids) => (ids.length ? ids.map(packLabel).join(' and ') : 'no skill pack');
    this.post({ kind: 'note', text: `This chat's process loaded ${names(got)}, though ${names(want)} was chosen for it; a setting stronger than the chat's, such as one an organization manages, may have decided. The pill shows what loaded.` });
  }
  /** A process a switch started did not start: said, with the pack the next message starts the chat with. */
  packFailed(why) {
    this.packStarting = null;
    this.post({ kind: 'note', level: 'warn', text: `The skill pack could not be switched: ${String(why || 'it did not start').trim().replace(/\.$/, '')}. The next message starts this chat with ${packLabel(this.pack)}.` });
  }
  /**
   * Whether this chat's pack is missing where it runs now (note 251): not installed for its program and profile, or a
   * pack with no plugin for Codex on a Codex tab. It then works without one (ensureAgent), and says so once, or again
   * after a move (`fresh`: another profile, or the other program); what is installed not being known yet, nothing is
   * missing. A new tab's line goes in its history, which its page is shown (`say`). Returns whether it is missing.
   */
  packCheck(fresh = false, say = (ev) => this.post(ev)) {
    const want = this.pack;
    if (this.view.packInstalled(this.kind, this.profile, want)) {
      if (this.packMissing) { this.packMissing = null; this.view.persist(); this.view.sendTabs(); }
      return false;
    }
    if (this.packMissing === want && !fresh) return true;
    this.packMissing = want; this.view.persist(); this.view.sendTabs();
    const where = this.kind === 'codex' ? 'Codex' : 'this profile';
    say({ kind: 'note', text: `${packLabel(want)} is ${want === this.view.defaultPack() ? 'your default and is ' : ''}not installed for ${where}. This chat works without a skill pack.` });
    return true;
  }
  /**
   * A Claude chat handed pstack, its process about to start with `launch` (note 251, pstack's model sheet): where its
   * Claude folder has no pstack model sheet, one that keeps every role on the chat's own model is written, with the line
   * in CLAUDE.md that imports it, and the chat says so (pstackModels.writtenLine). One that is there is left alone; one
   * that can't be written is traced, and the chat starts as ever.
   */
  pstackSheet(launch) {
    const r = ensurePstackSheet({ configDir: processEnv(launch).CLAUDE_CONFIG_DIR });
    if (r.wrote) {
      this.view.trace(`pstack model sheet: wrote ${r.sheet}, imported from ${r.into}`);
      for (const l of r.late) this.view.trace(`pstack model sheet: ${l.dest} not linked yet (${l.why}); the profile's next start links it`);
      this.post({ kind: 'note', text: pstackWrittenLine(r) });
    } else if (r.why) this.view.trace(`pstack model sheet not written: ${r.why}`);
  }
  /**
   * What the agent is told of its skill pack with message `text` (note 251): a block after everything sent, never shown and
   * not read back as the user's (sessionStore.splitIde), or '' with nothing to tell. A switch, where its process has
   * another pack than the one it was last told of: the old pack off and the new one on; between tstack and pstack, one
   * plugin, that pstack stays on, with tstack's rules from now on or no longer. The switch is what it was last told once
   * the turn carrying it has answered (result). A chat with nothing said yet, and one just cleared (/clear), is told no
   * switch: its process starts it with the pack. One of Claude Code's own commands (`own`) takes what follows it as its
   * argument: the telling waits. On Codex, tstack's rules go with every message, after any switch.
   */
  packTell(text, own) {
    const run = this.runPack, old = this.packTold;
    if (!run) return '';
    const p = PACKS.find((x) => x.id === run), lines = [];
    if (run !== old || this.packSending) {
      const cleared = this.kind === 'claude' && skillOfSlash(text) === 'clear';
      if ((!this.agentSessionId && !this.handoff) || cleared) {
        if (old !== run) { this.packTold = run; this.view.persist(); }
        this.packSending = null;
      } else if (!own && this.packSending !== run && run !== old) {
        // tstack and pstack, one plugin: pstack stays on, and tstack's rules hold from now on (to tstack, the pack that has
        // them) or no longer (to pstack)
        if (baseOf(old) === baseOf(run)) lines.push(p.rules ? TELL_RULES_ON : TELL_RULES_OFF);
        else {
          if (old !== NO_PACK) lines.push(TELL_OFF(packLabel(old)));
          // the entry skill as the program names it: on Codex, Trivialpowers' is still superpowers:using-superpowers
          if (run !== NO_PACK) lines.push(TELL_ON(packLabel(run), this.kind === 'codex' && p.codex ? p.codex.entry : p.entry));
        }
        this.packSending = run;
      }
    }
    // tstack's rules (note 251, call 44): on Codex with every message, the first included, after any switch. Sent each
    // time, nothing is kept of them: packTold and packSending are the switch's. Claude's process has them from its hooks
    if (this.kind === 'codex' && !own && p && p.rules) lines.push(TELL_RULES(p.rules));
    return lines.length ? `\n\n<skill_pack>\n${lines.join('\n')}\n</skill_pack>` : '';
  }

  /**
   * What the tab's process was given of the user's repos (note 253): null while none runs, or before its start has it.
   */
  get given() { const a = this.agent; return (a && !a.ended && a.repoChat && a.repoChat.given) || null; }

  /** End the agent process and keep the session: the next message resumes it, as after a window reload. */
  restart() { this.letGo(); this.dropGrants(); }
  /** What a move would take to the next process (note 232) is let go: it starts in the tab's mode, allowed nothing. */
  dropGrants() { this.grants = null; this.inMode = null; this.afterPlan = ''; }
  /**
   * The process ended, keeping what a move takes along (grants, inMode), with a promise that settles once it is gone:
   * another that went on with the session before that would miss what this one still writes to it (note 232). One that
   * isn't gone in view.letGoMs is waited for no more, which the output says, as the conversation may have lost
   * something then. With `working` the tab's turn goes on, in the next process: it stays on Working….
   */
  letGo({ working = false } = {}) {
    const { agent } = this, gone = this.goneOf(agent);
    // a copy waiting for the next message (copyRefused, which asks for it after its own restart) is not carried over,
    // nor is a login refused in this process: the next reads the one there then
    this.restartWhenIdle = false; this.moveWhenIdle = false; this.copying = null; this.packStarting = null; this.relogin = false;
    if (!working) { this.onward.idle(gone); this.turnMessages = []; }   // else the turn goes on with them, in the next
    if (!agent) return gone;
    this.lastGone = gone; gone.then(() => { if (this.lastGone === gone) this.lastGone = null; });
    this.packSending = null;
    agent.dispose(); this.agent = null; this.packLoad = null; this.background = []; this.tasksStopping.clear(); this.compacting = 0; this.handoffSent = false; this.recordsSent = 0; this.tldrSent = false; this.backend = ''; this.launched = null; this.actualModel = ''; this.swap = null; this.search = ''; this.via = {}; this.viaCost = null;
    this.gatewayUrl = '';            // the address its process found answering: the next may be on another gateway, whose key must not go there (headlessClaude)
    this.fastState = '';             // no process to say how fast mode stands; the tab's choice stays for the next
    // on default, the next process starts on the model new sessions start on, which may lack the effort, or fast mode
    const effortWent = this.reconcile(), fastWent = this.settleFast();
    if (effortWent || fastWent) this.view.persist();
    // the cards its process asked, which nothing waits for now: each settled as Claude Code's taking one back is, the
    // page told, so none stays in its dock, where a card waits until it is answered (note 215). The process let go, its
    // own word of them is not heard (ensureAgent's emit)
    for (const id of [...this.pending.keys()]) this.post({ kind: 'taken_back', id });
    if (!working) { if (this.busy) this.doneAt = this.view.now(); this.busy = false; this.busySince = 0; }
    this.attention = false;
    this.view.sendTabs();
    return gone;
  }
  // a promise that settles once the process of `agent` is gone, or is waited for no more (letGo). The limit is needed
  // beside the agent's own (claudeAgent.js, exited), which begins as the process's output closes: a program that the
  // process started can hold that open, also once the process has exited
  goneOf(agent) {
    // Codex's says no `done`: each of its turns is a process of its own
    if (!agent || !agent.done) return Promise.resolve();
    return new Promise((resolve) => {
      const ms = this.view.letGoMs, over = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        agent.givenUp = true;
        this.view.trace(`tab ${this.id.slice(0, 8)}: its process hasn't ended ${ms / 1000} s after it was told to; the next one doesn't wait for it`);
        resolve();
      }, ms);
      if (timer.unref) timer.unref();
      agent.done.then(over, over);
    });
  }

  dispose() {
    this.disposed = true;
    this.turnMessages = []; this.onward.close();
    if (this.agent) { this.agent.dispose(); this.agent = null; }
    for (const r of this.pending.values()) r({ decision: 'deny', message: 'session closed' });
    this.pending.clear();
    if (secretValues) secretValues.service.release(claudeTabKey(this.id));   // what its check hid in MCP answers, let go (note 723)
  }

  /**
   * `groups`: the window's groups of profiles, made once for all the tabs drawn (sendTabs). `attention` and `chips`:
   * the mark, and the files in the box, of the page it is for, the chat's own unless given.
   */
  toTab(groups, { attention, chips } = this) {
    // the profile the tab runs on, for the footer's pill: who it is, and whether its connection has a problem, and what
    // (profileProblem); null for none. With none it can run on, the pill says why (missing)
    const p = this.profileOf(), problem = p ? this.view.profileProblem(p) : null;
    const profile = p ? { id: p.id, name: p.name, vendor: p.vendor, way: p.way, company: !!p.company, warn: problem.warn, why: problem.why } : null;
    const { mode, shownMode } = this, offer = this.offer.view();
    return {
      id: this.id, kind: this.kind, title: this.title, tip: this.tip, topic: topicsOn() ? this.topic : '', busy: this.busy, busySince: this.busy ? this.busySince || 0 : 0, attention, started: !!this.agent,
      profile, icon: this.view.iconOf(this), missing: p ? null : this.profileMissing(),
      group: this.view.profileGroups.tabView(this, groups),   // the group its account is in, followed or not (note 232)
      session: this.kind === 'claude' ? this.agentSessionId || '' : '',   // the conversation its answers' lines belong to: ⑂ shows on those
      thread: !!this.agentSessionId,   // a session on record: its usage, thread by thread, can be read from the agent's files
      index: (vscode.workspace.workspaceFolders || []).length > 0,   // a folder is open: the footer offers the index's state and its switches
      mode: shownMode, ...(shownMode === mode ? {} : { modeNext: mode }), modes: MODES[this.kind],   // modeNext: picked, and waiting for the next message
      ...this.packView(),
      model: this.model, models: this.modelOptions(), actualModel: this.running(),
      off: this.offModel(),            // the session runs another model than the one meant: the pill names it
      effort: this.effort, efforts: this.effortOptions(),
      // fast mode: the tab's choice, and how its process says it stands ('on', 'cooldown', 'off'; '' when it has not said)
      fast: this.fast, fastState: this.fastState,
      approvals: this.kind === 'codex' ? String(cfg('codex.approvalPolicy') || '') : '',
      switchTo: this.switchTo(),       // the other vendor, and each of its profiles' models loaded, for the footer's list (R41, R45)
      path: this.path(),               // the vendors this tab has been on, in order, when more than one
      backend: this.agent ? this.backend : '',
      via: this.onGateway() ? this.lastVia : '',                // the model that last answered through the gateway
      waiting: this.onward.view() || null,   // for an account of its group, { text, offered } (note 232)
      queued: this.kind === 'codex' ? this.queue.length : this.onward.queued(),   // those a Stop drops, or a wait's: Claude's other ones are its own
      subagents: this.kind === 'codex' && this.busy && this.collab.size ? this.collabSummary() : null,
      // Claude's tasks that run on between turns (a command or agent in the background), each the user asked to stop marked so
      background: (this.background || []).map((x) => (this.tasksStopping.has(x.id) ? Object.assign({}, x, { stopping: true }) : x)),
      compacting: this.compacting || 0,    // since when Claude compacts its context, in a turn or between turns; 0 while it does not
      ide: this.ide,
      chips: chips.map((c) => ({ id: c.id, name: require('path').basename(c.path) || c.path, path: c.path, dir: c.dir })),   // the path, for the chip's tooltip
      ...(offer && { offer }),         // the to-do that is offered under the last answer, { text, due? } (chatOffer.js)
      context: this.kind === 'claude' ? this.context : null,
      // the workflow phase, for the footer's pill (note 252); in Build, with its task count when its ledger is found (Claude)
      phase: this.phase ? Object.assign({ phase: this.phase.phase, skill: this.phase.skill }, this.phase.phase === 'Build' && this.progress ? { progress: this.progress } : {}) : null,
      // the prompt cache: how long it stays warm, and since when. Claude only; Codex does not expose its cache lifetime.
      cache: this.kind === 'claude' ? { minutes: this.view.meter.cacheMinutes(this.agent ? this.backend : BACKEND_OF_WAY[this.way()] || '', this.onGateway() ? this.gatewayOf().vars : undefined), since: this.respondedAt } : null,
    };
  }
  /**
   * What the footer's pill and its card show of the skill pack (note 251): the chat's pack, a pick waiting for the turn to
   * end, Install's state for each pack, and which packs are installed for the tab's program and profile (null where the
   * list is not known: never shown as missing). A Claude tab says what its process loaded once its command list has come
   * (packConfirmed); a Codex process reports none, so a Codex tab says what it was handed, and which packs have no Codex
   * plugin.
   */
  packView() {
    const list = this.view.installedFor(this.kind, this.profile);
    const installed = {};
    for (const p of PACKS) installed[p.id] = this.kind === 'codex' && !p.codex ? false : list ? list.some((e) => packOfPlugin(e.id, this.kind) === baseOf(p.id)) : null;
    return {
      pack: this.pack, packWhenIdle: this.packWhenIdle || null,
      packInstall: this.packInstall,   // { [packId]: 'installing' | 'failed: <last line>' } (installPack)
      packInstalled: installed,
      packLoaded: this.kind === 'claude' && this.packLoad ? this.packLoad : [],
      packConfirmed: this.kind === 'claude' && !!this.packLoad,
      packHanded: this.kind === 'codex' ? (this.agent && this.runPack ? this.runPack : this.packMissing ? NO_PACK : this.pack) : null,
      packNoPlugin: this.kind === 'codex' ? PACKS.filter((p) => !p.codex).map((p) => p.id) : [],
      packSkill: this.packSkill ? { skill: this.packSkill, now: !!this.busy && this.packSkillSince === this.busySince } : null,
    };
  }
  /** The vendors this tab has been on, in order, each run of one vendor once: ['claude', 'codex', 'claude']. Null for one. */
  path() { const out = []; for (const p of this.periods) if (out[out.length - 1] !== p.kind) out.push(p.kind); return out.length > 1 ? out : null; }
  /** The tab's model as the catalog of its backend names it: itself when listed, else the entry for the same model, if any. */
  launchModel(cat) {
    const m = this.model;
    if (!m || this.onGateway() || !cat || !Array.isArray(cat.models) || cat.models.some((x) => x.value === m)) return m;
    const e = modelEntry(cat, m);
    if (!e) return m;
    const wide = /\[1m\]$/i.test(m) && !/\[1m\]$/i.test(e.value);
    return e.value + (wide ? '[1m]' : '');
  }
  /**
   * The model catalog used when this tab goes to `kind`: on Claude, that of the profile it lands on, as switchVendor puts
   * it there: the one it left there (an older build's gateway, the window's), else (never on Claude) a new tab's.
   */
  destinationCatalog(kind) {
    if (kind !== 'claude') return this.view.catalog[kind];
    const back = this.left.claude || null;
    const id = back ? back.profile : this.view.lastProfile('claude').profile;
    const p = typeof id === 'string' ? this.view.profileOf(id) : null;
    if (p && p.vendor === 'claude') return this.view.profileCatalog(p);
    return back && back.gateway ? this.view.gatewayCatalog() : this.view.catalog.claude;
  }
  /**
   * The other vendor, and by id the models each of its profiles would run, which the footer's list offers under the
   * profile (R41): a Claude profile's own (PerchView.profileCatalog: a gateway's, Bedrock's), Codex's for a Codex
   * profile, as the host keeps no list of a provider's own. Each is default first, with each model's own efforts. Only
   * a list already loaded is here: drawing a tab loads none, and the page asks for a profile's as its submenu opens
   * (profileModels, R45), showing "default" alone until it comes.
   */
  switchTo() {
    const kind = this.kind === 'claude' ? 'codex' : 'claude', byProfile = {};
    for (const p of (this.view.profiles && this.view.profiles.list.profiles) || []) {
      const cat = p.vendor === kind ? this.view.loadedModels(p) : null;
      if (cat) byProfile[p.id] = switchModels(kind, cat);
    }
    return { kind, byProfile };
  }
  /**
   * The chat as the user's other windows list it (note 225).
   * - `state`: 'waits', for the user: a prompt or a question is open in it, or its wait for an account offers to go on.
   *   Else '' while it waits for an account, whatever runs in it (note 232): `waits` says what for. Else 'working', a
   *   turn or a task in the background; 'done', its last turn has ended; or '', it had none since the window opened.
   * - `doneAt`: when its last turn ended; 0 while one runs, and for none since the window opened. So one that is
   *   'working' and has a `doneAt` has ended its turn, maybe with a question in plain words, and a task of its runs on.
   * - `blank`: it never had a message.
   */
  toRow() {
    const wait = this.onward.view();
    const asked = this.history.some((h) => h.kind === 'question' && h.async);   // by Codex, which goes on
    return {
      sid: this.id, kind: this.kind, title: this.title,
      state: this.pending.size || asked || (wait && wait.offered) ? 'waits' : wait ? '' : iconWorking(this) ? 'working' : this.doneAt ? 'done' : '',
      doneAt: this.busy ? 0 : this.doneAt, waits: wait ? wait.text : '',
      conversations: this.conversations(), item: this.itemKey, blank: !this.periods.some((p) => p.said),
    };
  }
  /**
   * The conversations it is found by (owner), each as `claude:<id>` or `codex:<id>`: the one it runs first, then those
   * of the stretches before it, the last first, each with the sessions it goes on as a copy of (note 230).
   */
  conversations() {
    return [...new Set([...this.periods].reverse().flatMap((p) => [p.resume, ...(p.copyOf || [])].filter(Boolean).map((id) => `${p.kind}:${id}`)))];
  }
  // (where it is, placeState: its profile, and a Claude tab's gateway and own, as a build without profiles reads them; a
  // way waiting on its profile, those alone, which the next start maps again)
  toState() { return { id: this.id, kind: this.kind, title: this.title, titled: this.titled, unsaved: this.unsaved, named: this.named, mode: this.mode, effort: this.effort, model: this.model, fast: this.fast || undefined, ide: this.ide, resume: this.agentSessionId, location: this.location, paneled: this.paneled, costSoFar: this.costSoFar, kept: this.kept, ...this.placeState(), alone: this.alone || undefined, gatewayCost: this.gatewayCost, gatewayEstimate: this.gatewayEstimate, periods: this.periods, left: this.left, handoff: this.handoff, wholes: this.wholes, records: this.records, dir: this.dir, chosenOn: this.chosenOn, perBackend: this.perBackend, itemKey: this.itemKey, tip: this.tip, itemWaiting: this.itemWaiting || undefined, topic: this.topic, pack: this.pack, packTold: this.packTold, packMissing: this.packMissing || undefined, packWhenIdle: this.packWhenIdle || undefined, pickedAt: this.pickedAt, wait: this.onward.saved() || undefined }; }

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
    const gs = context.globalState;
    // this part ran here before (note 710): it kept a key of its own, as its first start always does (the settings
    // carry-over's mark). Read before anything here writes one (perch.profiles.upgraded). A store that cannot list its
    // keys: it did
    const ranBefore = typeof gs.keys !== 'function' || gs.keys().some((k) => /^(perch|agents)\./.test(k));
    this.permissions = createPermissionsHost({ memento: gs, run: (id, ...a) => vscode.commands.executeCommand(id, ...a), title: () => (this.companyGateway() || {}).name || 'Claude',
      tmp: () => cfg('permissions.tmp') !== false, onSet: () => this.scanRepos(),
      onList: () => { if (this.permissionsTab) this.permissionsTab.refresh(); if (this.codeIndex && this.searchOn()) this.serviceTick(); this.scanRepos(); } });   // read at each question, so a change counts from the next
    this.permissions.refresh();   // the Repos part's workspaces; a question never waits for it
    // the central Permissions tab (note 710): This tab is the Claude tab the menu named, else the one used last
    this.permissionsTab = createPermissionsTab({ vscode, media: vscode.Uri.joinPath(this.context.extensionUri, 'media'), permissions: this.permissions,
      run: (id, ...a) => vscode.commands.executeCommand(id, ...a), tabOf: (sid, only) => this.permissionsTabOf(sid, only) });
    this.out = typeof vscode.window.createOutputChannel === 'function' ? vscode.window.createOutputChannel('Perch') : null;   // View › Output › Perch
    this.spawnClaude = require('child_process').spawn;   // headless runs (a tab's topic, a TL;DR); a test puts a fake in its place
    this.ownGroups = createOwnGroups({ trace: (l) => this.trace(l) });   // a group of its own for each tab's program (Linux)
    this.runArgv = Connections.runArgv;   // Connect Claude's Bedrock check runs the AWS CLI with it; a test puts a fake in its place
    this.keyCommandTimeoutMs = KeyCommand.TIMEOUT_MS;   // the company's key helper's timeout; a test makes it short
    this.keyCommandRunning = false;   // one key helper at a time, for the panel and the page both
    this.keyRun = null;              // the running one's last progress line and its Cancel
    this.sidebar = { view: null, ready: false };
    this.panels = new Map();         // session id -> { panel, ready, spinning }
    this.guests = createGuestPages(this, { vscode, now: () => this.now(), log: (l) => this.trace(l) });   // the pages other windows show, in the same shape
    this.here = here({ vscode, view: this });   // what opens in this window; for a click in a page of another's: uiOf
    // joined by the setting (syncOthers)
    this.others = createOtherWindows(this, { vscode, dir: linkDir(), version: ownVersion(), state: context.workspaceState, now: () => this.now(), inFront: ideContext, remotes: remoteAuthorities, log: (l) => this.trace(l) });
    this.others.onGroups(() => this.sendWindows());
    this.theirAsks = new Map();      // a conversation in another window -> how often it was looked for in the Sessions list (listTheirs)
    this.codexOffers = new Set();    // where a Codex login is offered now, by that `ui` (codexLogin)
    this.drawing = { pair: null, tabs: new Set() };   // the working icon's copy every drawing tab shows, and those tabs (panelIcon)
    this.knotDrawing = { pair: null, tabs: new Set() };   // the same for Codex tabs drawing the Codex extension's knot
    this.sessions = [];
    this.activeId = null;            // the active tab of the sidebar view
    this.lastClaude = null;          // the Claude tab used last, which the Permissions tab shows when no tab is named
    this.counters = { claude: 0, codex: 0 };
    this.catalog = { claude: null, codex: null };   // filled from the agents; tabs fall back to static lists until then
    this.profileCatalogs = new Map();   // profile id -> { cat, launch }: the models of a profile that has its own (loadProfileCatalog)
    this.gatewayLists = new Map();      // profile id -> a gateway profile's models, as a page last asked for them (askModels)
    this.loading = null;
    this.commands = { claude: [], codex: [] };                 // slash commands, from the agent
    this.linkRules = NO_RULES;       // which links are the Jira part's: its site, whether it shows pages, its projects (note 411)
    this.linkTimer = null;
    this.linkSoon = [];              // the asks of the window's first minute (ASK_SOON_MS), until they run
    this.closing = false;
    this.settledClaims = new Map();  // Open chat's claims that name their session for a while (itemSession), and their timers
    this.openTimer = null;           // the open-tabs file's rewrite every minute (publishOpen)
    this.switchingOff = false;       // confirmStop said yes: the dispose that follows closes the editor tabs (closeTabs)
    this.graceTimer = null;
    this.timers = new Set();         // those of `later`; null once the window is disposed of
    this.firstStartTimer = null;     // agents.firstStart.openClaudeTab's look, once the wait for restored tabs is over
    // settled: resolves once that wait is over and firstStart has had its go (or Perch is disposed first), so a caller
    // that asks whether a tab is open (Agentic Works' Get started, perch.sessionCount) counts the tabs VS Code brings back
    this.settled = new Promise((resolve) => { this.settle = resolve; });
    this.sessionOpenShown = undefined;   // what perch.sessionOpen was last set to
    this.companySignInOpenedShown = '';  // what perch.companySignInOpened was last set to (syncCompanySignInOpened)
    this.codeAsked = null;               // the sign-in Get started's step asks for a code for, while it does (startedPlace)
    this.claudeShown = new Map();        // what each context syncClaudeConnected sets was last set to, by its key
    // a skill, a rule, an agent or a command, opened from the side bar's lists (note 105)
    this.listedMarkdown = new ListedMarkdown({ store: context.globalState, groups: () => vscode.window.tabGroups.all,
      rendered: (uri, viewColumn) => vscode.commands.executeCommand('vscode.open', uri, { viewColumn }),
      text: async (uri, viewColumn) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { viewColumn }) });
    this.leftGroups = new Set();     // editor groups a Perch tab has just left, looked at by unlockGroups
    this.unlockTimer = null;
    this.now = () => Date.now();     // the window's clock; a test puts its own in place
    this.stays = createStays({ vscode, now: () => this.now(), givesFocus: () => this.givesFocus(), isChat: isChatTab });
    this.began = this.now();         // of two windows with the same chats the later one keeps them (Session.yields)
    this.countsNow = Date.now;       // the clock of the day's runs (runCounts, note 610); a test puts its own in place
    this.letGoMs = 15000;            // how long a process let go is waited for (Session.letGo); a test makes it short
    // the answer of perch.connectionState: when the files and settings were last read, the number last raised and the answer it was raised for
    this.conn = { filesAt: this.now(), seen: {}, number: 0, raisedFor: '', queued: false, freshMs: CONNECTION_FRESH_MS };
    this.meter = new MeterHost(context, (state, why, codex) => this.onMeter(state, why, codex), { program: () => program('claude'), now: () => this.now(), trace: (line) => this.trace(line) });
    this.meter.onSignInOpened = (dir, where) => this.syncCompanySignInOpened(dir, where);
    // the conversations that this window has, on which no other starts an agent (claimChat); in a folder by the meter's
    const own = this;
    this.chatClaims = createChatClaims({ dir: this.chatClaimsDir(), me: { pid: process.pid, get window() { return own.me.window; }, get how() { return own.me.how; } },
      now: () => this.now(), joined: (pid) => this.others.joined(pid), log: (l) => this.trace(l) });
    // the gateway budget (note 231): one reader for the window's tabs on the company's gateway; every page hears it change
    this.budget = new BudgetReader({ run: (mode, o) => this.runBudget(mode, o), store: context.globalState,
      onChange: () => this.raw({ type: 'budget', budget: this.budgetView() }), now: () => this.now(), log: (l) => this.trace(l) });
    this.budgetShown = false;        // whether the pages were last told that the budget applies (budgetApplies)
    // a gateway tab is in view only while its window has the focus (an older VS Code doesn't say)
    this.windowWatch = vscode.window.onDidChangeWindowState ? vscode.window.onDidChangeWindowState(() => this.syncBudget()) : null;
    const storage = (context.globalStorageUri && context.globalStorageUri.fsPath) || require('path').join(require('os').tmpdir(), 'agentic-works');   // the extension's own
    // list prices for a gateway's models, in the extension's own storage: read when a tab goes through the gateway
    this.prices = Prices.createPrices({ file: require('path').join(storage, 'litellm-prices.json') });
    // the skills of the user's repos for the window's Claude tabs (note 253). The user's own folder is ~/.claude
    // whatever profile a tab runs on, as each profile's folder has it linked
    const home = require('os').homedir();
    // what Claude said of those for the editor Cursor, for every window of the machine
    const answers = createAnswers({ file: require('path').join(home, '.config', 'agentic-works', 'cursor-skills.json') });
    this.repos = createRepoSkills({ home, claudeHome: require('path').join(home, '.claude'), storage, permissions: this.permissions, store: gs,
      yours: (workdir) => require('./explorer').yourNames({ dir: workdir }), log: (l) => this.trace(l), onChange: () => this.sendRepos(),
      answers, checks: (o) => createChecks({ ...o, answers, run: (prompt, isStill) => this.askAboutSkill(prompt, isStill), left: () => this.skillChecksLeft(), log: (l) => this.trace(l) }) });
    this.later(REPOS_SWEEP_MS, () => this.repos.sweep());
    // a working tab's icon, the company's mark being drawn (icons.working): a copy each time a tab starts drawing, there
    // too; those of windows that are gone are removed now. The pages show them too, at the head of the working line
    this.workingDir = require('path').join(storage, 'working-icons');
    this.waitsDir = require('path').join(storage, 'waits');   // what is queued in the tabs that wait for an account (note 232)
    this.picks = createChatPicks({ dir: require('path').join(storage, 'picks'), leeway: LEEWAY, now: () => this.now(), log: (l) => this.trace(l) });
    this.workingIcons = workingIcons({ dir: this.workingDir, log: (l) => this.trace(l) });
    this.workingIcons.clearLeftovers();
    SettingsFile.clearLeftovers();   // and the settings with a key in them that such a window's processes were given
    // a working tab's icon when it shows Claude's own: Claude's splash breathing, made there from Claude Code's icon, one
    // file for each such icon, kept (src/splashIcon.js)
    this.splashIcons = splashIcons({ dir: this.workingDir, log: (l) => this.trace(l) });
    // a working Codex tab's when it shows the Codex extension's knot: the knot drawn, made there from the extension's
    // knots, one file for each, kept (src/knotIcon.js); drawn as the company's mark is, a copy every such tab shows
    this.knotIcons = knotIcons({ dir: this.workingDir, log: (l) => this.trace(l) });
    this.newChatIcon = createNewChatIcon({ files: (groups) => this.newChatIconFiles(groups), log: (l) => this.trace(l) });
    this.rulesWatch = new Map();          // the folders of rules a tab's agent writes, each with its watch (watchRules)
    this.rulesTimers = new Map();         // and by the folder, what is told a moment after a change in it
    // the to-do list (note 290). How many of its alerts ring is the number on the side bar's icon: the badge of a hidden
    // view that is always empty, so that it is there before the side bar was ever opened
    this.badgeView = vscode.window.createTreeView('perch.badge', { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
    this.zone = null;                    // the user's time zone, as a page of this window last said, null until one has: this may run on a machine in another
    this.todos = createTodos({ dir: TodoList.todoDir(), isOn: todoAlertsOn, zone: () => this.zone, ask: (question) => this.askAboutTodo(question), now: () => this.now(), log: (l) => this.trace(l),
      tell: (m) => { if (this.sidebar.view && this.sidebar.ready) this.sidebar.view.webview.postMessage(m); },
      badge: (n) => { this.badgeView.badge = n ? { value: n, tooltip: n === 1 ? '1 to-do alert' : `${n} to-do alerts` } : undefined; },
      copy: (text) => vscode.env.clipboard.writeText(text), warn: (text) => vscode.window.showErrorMessage(`Perch: ${text}`) });
    this.onGatewaySaved = new Set();      // (gw, { from }) => void: told after each save of the gateway form, with the file read back; from: 'panel' or 'page'
    this.onGatewayResolved = new Set();   // (baseUrl) => void: told the address a tab's start found answering, of a company's gateway
    this.root = (context.extensionUri && (context.extensionUri.fsPath || context.extensionUri.path)) || context.extensionPath || require('path').join(__dirname, '..');
    this.voice = new VoiceHost({
      root: this.root,
      send: (sid, ev) => this.sendTo(sid, sid, ev),   // the chat's own page listens, and no other
      deliver: (sid, text) => this.deliver(sid, text),
      log: (l) => this.trace(l),
    });
    // codebase search, the MCP server Perch gives its tabs (codeindex/, src/codeIndex.js). Off by default, and then nothing
    // of it runs: whether this machine's Python can run it is asked once the setting is on, and a tab started before the
    // answer simply goes without
    this.searchUsable = false; this.searchProbed = null;
    this.codeIndex = new CodeIndex({ root: this.root, python: cfg('codebaseIndex.python') || undefined, oldModels: oldModels('codeindex') });
    // its item exists from start(): while search is on and usable. The pages hear each change of what the indexer does, for
    // the index panel's line and the footer's pill, the status bar being hidden by default (note 241)
    this.searchBar = new SearchStatusBar({ vscode, codeIndex: this.codeIndex, onState: (st) => this.raw({ type: 'indexing', indexing: st }) });
    // the machine's search service (note 241): this window's file is named by its id; the first tick, once the probe
    // has answered, writes it and starts the minute's timer (serviceTick)
    this.windowId = randomBytes(8).toString('hex');
    this.serviceTimer = null;
    this.serviceWait = 0;              // how long after the last start the next may come: none until a start
    this.serviceStarted = -Infinity;   // when this window last started the service
    this.switches = createSearchSwitches();   // which workspaces and copies are searched, in the machine's file (note 241)
    this.migrateSearch().catch((e) => this.trace(`codebase search: the settings could not be carried over: ${(e && e.message) || e}`));
    if (this.searchOn()) this.probeSearch().then(() => this.serviceTick());
    this.profileGroups = new GroupHost(this);   // the groups of profiles, and which accounts are out (note 232); followed from start()
    this.setUpProfiles(ranBefore);   // before the tabs come back: a tab saved by an older build takes its way's profile
    this.restore();
    this.profilesReady = true;       // from now on a change of the list redraws the tabs, or files added to a box
  }

  /** Where a new tab opens: as an editor tab, or in the sidebar view. */
  where() { return cfg('newTabs') === 'sidebar' ? 'sidebar' : 'editor'; }

  // kept for callers and tests that think of the sidebar as "the view"
  get view() { return this.sidebar.view; }
  get ready() { return this.sidebar.ready; }

  // ---- Claude usage and backend
  // A tab runs on its profile, Codex's too, which the machine's settings changing does not move; one with none takes them
  // up with its next process
  onMeter(state, why, codex) {
    this.raw(this.meterMessage(state, codex));
    this.syncClaudeConnected();   // a login landed, or the backend moved: whether Claude can run may have changed
    this.profileGroups.readingsCame();
  }
  /**
   * The meter message: the window's Claude reading, Codex's, each Claude sign-in profile's own, by its id, from the
   * folder its process is given (MeterHost.usageState), for a tab on it; and the cost of the machine's Claude
   * conversations (MeterHost.costState), for a tab on an API key or Bedrock. A sign-in whose login is on another account
   * than the profile's has no reading but why, and its footer reads `log in` (note 230).
   */
  meterMessage(meter, codex) {
    const byProfile = {};
    for (const p of (this.profiles && this.profiles.list.profiles) || []) {
      const folder = this.signInFolder(p);
      if (!folder) continue;
      // the login there is read only when its folder names another account, or its account wasn't confirmed
      const wrong = this.wrongAccountOf(p) || this.signInUnconfirmed(p.id);
      byProfile[p.id] = wrong && this.readCredentials(folder, require('os').homedir())
        ? Object.assign(summarizeMeter({ mode: 'subscription', backend: 'subscription', apiCredentials: true, limits: null, error: null, fetchedAt: null }), { lines: [`${p.name}: ${wrong}`], action: 'login' })
        : this.meter.usageState(folder);
    }
    return { type: 'meter', meter, codex, byProfile, cost: this.meter.costState() };
  }
  /** A Claude sign-in profile's folder, as its process is given it (none: ~/.claude); '' for any other profile, or none. */
  signInFolder(p) { return p && p.vendor === 'claude' && p.way === 'signIn' ? Gateway.expandHome(p.folder || '~/.claude', require('os').homedir()) : ''; }
  /**
   * The folders of the sign-in profiles the Claude tabs are on, as their processes are given them, and of every account
   * of the groups they follow, as a tab may go on with any of those (note 232): the readings the meter follows.
   */
  signInFolders(groups = this.profileGroups.groups()) {
    const folders = new Set();
    for (const s of this.sessions) {
      if (s.kind !== 'claude') continue;
      const group = this.profileGroups.follows(s, groups);
      for (const p of group ? group.ids.map((id) => this.profileOf(id)) : [s.profileOf()]) {
        const folder = this.signInFolder(p);
        if (folder) folders.add(folder);
      }
    }
    return [...folders];
  }
  /**
   * The footer's Log In, and perch.meter.login, under tab `s` (R35): a sign-in profile's tab signs that profile in, with
   * its own Sign In (profileSignIn); any other, or none, ~/.claude, for the profile Connect Claude's subscription sets up
   * there (walkthroughSignIn): given its account, and the account it lands on checked (note 230). Where a login has come
   * since the footer said Log In (MeterHost.signedInSince), its reading is asked for instead, unless the login is on
   * another account than the profile's, or on one not confirmed: only a sign-in mends that.
   */
  meterLogin(s, ui = this.here) {
    const p = s && s.kind === 'claude' ? s.profileOf() : null, own = !!p && p.way === 'signIn', folder = own ? this.signInFolder(p) : '';
    if (!(own && (this.wrongAccountOf(p) || this.signInUnconfirmed(p.id))) && this.meter.signedInSince(folder)) return this.meter.loginChanged(folder);
    return this.signInAt(ui, { name: 'meterLogin', profile: (p || {}).id }, own ? p.id : this.walkthroughSignIn().p.id);
  }
  /** That Log In, in this window, for a tab on profile `id` (none given: on none). */
  logIn(id) {
    const p = this.profileOf(id);
    if (p && p.way === 'signIn') return this.profileSignIn(p.id);
    const w = this.walkthroughSignIn();
    return this.claudeSignIn(w.email, w.p, { unlisted: !w.listed });
  }
  /**
   * A sign-in of profile `id` in the window of the click: `page` as that `ui` takes it (asks.js), whose answer is
   * whether it went through. One that did ends what the last one here found of the profile, which would keep its
   * messages held: another window can't know of that.
   */
  async signInAt(ui, page, id = page.profile) {
    const passed = await ui.page(page);
    if (passed) this.dropVerdict(id);
    return passed;
  }
  /**
   * Ask the Jira part which links are its own (its site, whether it shows pages, its projects), and tell every page when
   * that changes. Without the part the command is not found, which is no rules: the pages then take no link.
   */
  refreshLinkRules() {
    return askJira(vscode).then((next) => {
      if (sameRules(next, this.linkRules)) return;
      this.linkRules = next;
      this.raw({ type: 'linkRules', rules: next });
    });
  }
  setCommands(kind, list) {
    const next = normalizeCommands(list);
    if (JSON.stringify(next) === JSON.stringify(this.commands[kind])) return;
    this.commands[kind] = next;
    this.raw({ type: 'commands', kind, list: next });
  }

  // ---- codebase search (codeindex/, src/codeIndex.js, docs/notes/240-search.codebase-indexing.md)
  /** Whether this machine's Python can run the search server: asked once, and only once search is wanted. */
  probeSearch() {
    if (!this.searchProbed) this.searchProbed = this.codeIndex.probe().then((ok) => { this.searchUsable = ok; return ok; });
    return this.searchProbed;
  }
  /** A path's real path, or its absolute path where it is not there. */
  realOf(p) { try { return require('fs').realpathSync(p); } catch (_) { return require('path').resolve(p); } }
  /** The window's folders, as VS Code names them, each once. */
  windowFolders() { return [...new Set((vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath))]; }
  /**
   * The folders that hold repositories as a workspace does: the Repos part's workspaces, and the window's folders that
   * are in no checkout. Real paths.
   */
  searchHolders() {
    const held = [];
    try { for (const w of this.permissions.workspaces() || []) if (typeof w === 'string') held.push(this.realOf(w)); } catch (_) { /* the Repos part is not there */ }
    for (const f of this.windowFolders()) { const c = copyOf(f); if (c.kind === 'folder') held.push(c.path); }
    return [...new Set(held)];
  }
  /**
   * The copies the footer's panel lists: the one the tab works in, then the window's folders, each once, each as the Repos
   * part shows it (copyView: its switch, where the value comes from, the way back). Two of one name are told apart by
   * their paths.
   */
  searchFolders(s) {
    const out = [], seen = new Set(), store = this.switches.read() || { workspaces: {}, copies: {} }, holders = this.searchHolders();
    const dirs = [...(s && s.dir ? [s.dir] : []), ...this.windowFolders()];
    for (const d of dirs) {
      const c = copyOf(d);
      if (seen.has(c.path)) continue;
      seen.add(c.path);
      const v = copyView(c.path, { store, holders, machine: true, kind: c.kind, main: c.main });
      out.push({ name: require('path').basename(c.path) || c.path, root: c.path, kind: c.kind, on: v.value, from: v.from, place: v.place, back: v.back });
    }
    for (const o of out) if (out.filter((x) => x.name === o.name).length > 1) o.name = o.root;
    return out;
  }
  /** Whether codebase search is on for this machine: the value in the user's settings, and no other. */
  searchOn() {
    const c = vscode.workspace.getConfiguration('agents'), i = (c.inspect && c.inspect('codebaseIndex.enabled')) || {};
    return i.globalValue === true;
  }
  /**
   * Why codebase search cannot run in this window, in the words the footer's panel and the toggle both say: Microsoft
   * Windows gets none (note 241); elsewhere, no Python here can run it.
   */
  searchWhyNot() { return process.platform === 'win32' ? 'Codebase search does not run on Windows.' : 'No Python here can run codebase search (3.8 or newer, with SQLite FTS5): set agents.codebaseIndex.python.'; }
  /** The threads this window asks the indexer for: agents.codebaseIndex.threads, 1 to 8; 1 when not a number. */
  searchThreads() { const n = Math.floor(Number(cfg('codebaseIndex.threads'))); return Number.isFinite(n) ? Math.max(1, Math.min(8, n)) : 1; }
  /** The search server for a tab's next process, told where the tab works, or null: off (the default), or no Python here that can run it. */
  codeSearch(dir) {
    if (!this.searchOn() || !this.searchUsable) return null;
    return this.codeIndex.mcpServer(dir);
  }
  /**
   * The company's docs and skills server as a Codex tab's next turn is given it (companyServer.js, note 823); null when
   * the company file gives Codex tabs none, or the user isn't signed in to it, has it off in the MCP list, or its tools
   * aren't saved yet. Due, those are asked for in the background, by Agentic Works, which has the sign-in: nothing waits.
   */
  companyServer() {
    const { settings, want } = serverNow({ company: this.company().company });
    if (want) Promise.resolve().then(() => vscode.commands.executeCommand('agenticWorks.refreshCodexList')).catch(() => { /* no Agentic Works to ask: the tab goes on as it is */ });
    return settings && entryFor(settings, { script: require('path').join(__dirname, '..', 'bin', 'aw-company-server.js') });
  }
  /**
   * The setting, or the workspace's folders, changed. A tab takes it from its process's next start: a Claude tab is
   * restarted after its turn, as on a backend switch, since the tool list is part of the cached prompt; a Codex tab's
   * next turn is a new process anyway.
   */
  async searchChanged() {
    const python = cfg('codebaseIndex.python') || undefined;
    if ((python || (process.platform === 'win32' ? 'python' : 'python3')) !== this.codeIndex.python) {
      this.codeIndex = new CodeIndex({ root: this.root, python, oldModels: oldModels('codeindex') });
      this.searchBar.codeIndex = this.codeIndex;
      this.searchUsable = false; this.searchProbed = null;
    }
    try { await this.migrateSearch(); } catch (e) { this.trace(`codebase search: the settings could not be carried over: ${(e && e.message) || e}`); }
    if (this.searchOn()) await this.probeSearch();
    const search = this.codeSearch(), want = search ? JSON.stringify(search.args) : '';
    const what = !search ? 'Codebase search is off' : 'Codebase search is on';
    for (const s of this.sessions) {
      if (!s.agent || s.search === want) continue;
      if (s.kind === 'codex') { s.agent.setSearch(search); s.search = want; s.post({ kind: 'note', text: `${what} for this tab from its next turn.` }); }
      else if (s.busy) { s.restartWhenIdle = `${what} for this tab; the conversation continues, the prompt cache starts over.`; s.post({ kind: 'note', text: `${what}. This tab takes it up after the current turn.` }); }
      else { s.restart(); s.post({ kind: 'note', text: `${what} for this tab from the next message; the conversation continues, the prompt cache starts over.` }); }
    }
    if (search) this.offerSearch();
    this.sendTabs();                                 // the footer's "index" shows while a folder is open
    await this.serviceTick();                        // the window's file, and the service, follow at once
  }
  /**
   * Turn codebase search on or off for this machine: the user's settings, whatever a workspace says (note 241). Quiet
   * from the footer's panel, which shows the new state itself. Turned on, search by meaning is offered where the click
   * was (`ui`): until then the setting's change, which this window hears first (searchChanged), offers it nowhere.
   */
  async toggleSearch(quiet, ui = this.here) {
    const c = vscode.workspace.getConfiguration('agents');
    const was = this.searchOn(), offered = this.searchOffered;
    let usable = false;
    this.searchOffered = true;
    try {
      await c.update('codebaseIndex.enabled', !was, vscode.ConfigurationTarget.Global);
      usable = was || await this.probeSearch();   // turned on: the Python check runs now, and the word waits for it
    } finally { this.searchOffered = offered; }
    if (!was && usable) this.offerSearch(ui).catch((e) => this.trace(`codebase search: ${(e && e.message) || e}`));
    // turned on where it cannot run: why, in the panel's words, and nothing of the tabs, which have nothing to take up
    if (!quiet) ui.message({ level: 'info', text: `Perch: codebase search is ${was ? 'off' : 'on'}. ${!was && !usable ? this.searchWhyNot() : 'Each tab takes it up from its next message.'}` });
    return !was;
  }
  /**
   * Set the switch of one copy of the panel's rows, in the machine's switches (the Agents part keeps no setting for a
   * folder any more): true or false, or null for the way back to what it borrows. A root that is no row of the panel
   * writes nothing. The panel, in the page at `from`, is answered with the new state all the same.
   */
  async searchFolder(s, root, on, from) {
    const row = this.searchFolders(s).find((f) => f.root === root);
    if (row) {
      try { this.writeCopy(root, on === null ? null : on ? true : false, on !== null); }
      catch (err) { this.uiOf(from).message({ level: 'error', text: `Perch: the switch for ${require('path').basename(root)} could not be written: ${String((err && err.message) || err)}` }); }
    }
    this.indexStatus(s, from);
  }
  /**
   * Write the switch of the copy `p` counts as: its own value (true, false), or none (null). A folder in no checkout is
   * a workspace. `plain`: true, when it would be what the copy has anyway, is no value at all.
   */
  writeCopy(p, value, plain) {
    const c = copyOf(p);
    const set = (v) => (c.kind === 'folder' ? this.switches.setWorkspace(c.path, v) : this.switches.setCopy(c.path, v));
    set(plain && value === true ? null : value);
    if (plain && value === true) {
      const store = this.switches.read() || { workspaces: {}, copies: {} };
      if (!copyView(c.path, { store, holders: this.searchHolders(), machine: true, kind: c.kind, main: c.main }).value) set(true);   // borrowed off: on says so itself
    }
    return c;
  }
  /**
   * What agents.codebaseIndex.enabled said before it became the machine's switch: a folder's or a workspace's "off" is
   * that copy's switch, once; a "on" below the user's settings is told, once a machine (note 241). Each window folder is
   * read once (globalState perch.codebaseIndex.migrated, real paths).
   */
  async migrateSearch() {
    const gs = this.context.globalState, KEY = 'perch.codebaseIndex.migrated';
    const done = new Set(gs.get(KEY) || []), fresh = [];
    let widen = false;
    for (const f of vscode.workspace.workspaceFolders || []) {
      const real = this.realOf(f.uri.fsPath);
      if (done.has(real) || fresh.includes(real)) continue;
      fresh.push(real);
      let i = {};
      try { i = vscode.workspace.getConfiguration('agents', f.uri).inspect('codebaseIndex.enabled') || {}; } catch (_) { /* unread: no value */ }
      const v = i.workspaceFolderValue !== undefined ? i.workspaceFolderValue : i.workspaceValue;
      if (v === false) {
        const c = copyOf(f.uri.fsPath), store = this.switches.read() || { workspaces: {}, copies: {} };
        const own = (c.kind === 'folder' ? store.workspaces : store.copies)[c.path];
        if (typeof own !== 'boolean') { if (c.kind === 'folder') this.switches.setWorkspace(c.path, false); else this.switches.setCopy(c.path, false); }
      } else if (v === true && !this.searchOn()) widen = true;
    }
    if (!fresh.length) return;
    await gs.update(KEY, [...done, ...fresh]);
    if (widen && !gs.get('perch.codebaseIndex.widened')) {
      await gs.update('perch.codebaseIndex.widened', true);
      const pick = await vscode.window.showInformationMessage('Perch: codebase search now covers every repository in your workspaces, not one folder, and is off until you turn it on for this machine.', 'Turn On', 'Not Now');
      if (pick === 'Turn On') await vscode.workspace.getConfiguration('agents').update('codebaseIndex.enabled', true, vscode.ConfigurationTarget.Global);
    }
  }
  /** A workspace's switch as the Repos part shows it (note 241): { path, value, machine }, or null for a bad path. */
  workspaceSwitch(p) {
    if (typeof p !== 'string' || !p) return null;
    return Object.assign(workspaceView(this.realOf(p), { store: this.switches.read() || { workspaces: {}, copies: {} }, machine: this.searchOn() }), { path: p });
  }
  /** A copy's switch, its index's line and its .codebaseignore, as the Repos part shows them; null for a bad path. */
  async copySwitch(p) {
    if (typeof p !== 'string' || !p) return null;
    const c = copyOf(p), store = this.switches.read() || { workspaces: {}, copies: {} };
    const out = copyView(c.path, { store, holders: this.searchHolders(), machine: this.searchOn(), kind: c.kind, main: c.main });
    let text = '', table = null;
    try {
      if (!this.searchUsable) await this.probeSearch();
      if (!this.searchUsable) throw new Error('no Python here can run it');
      const st = await this.codeIndex.status([c.path]), row = Object.assign({}, (st.folders || [])[0] || {}, { on: out.value }, st.service ? {} : { queued: null, paused: null });
      text = indexLine(row, !!st.meaning);
      table = indexRow(row, !!st.meaning);   // the footer panel's columns, for the repo tab's table (Sean, 2026-12-11)
    } catch (_) { text = 'Index: not read'; }
    let ignore = { exists: false, patterns: [] };
    try { ignore = { exists: true, patterns: require('fs').readFileSync(require('path').join(c.path, '.codebaseignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) }; } catch (_) { /* none */ }
    return Object.assign(out, { index: table ? { text, row: table } : { text }, ignore });
  }
  /**
   * Once a machine, as a tab starts with codebase search: keywords need nothing; meaning is an install. It is offered
   * in the window of the click that brought it (`ui`): a message sent there, or the switch.
   */
  async offerSearch(ui = this.here) {
    if (this.searchOffered || this.codeIndex.isInstalled() || this.context.globalState.get('perch.codebaseIndex.offered')) return;
    this.searchOffered = true;
    const pick = await ui.message({ level: 'info', text: 'Perch: Claude and Codex tabs can search this workspace by keywords (codebase search). Install search by meaning as well? About 300 MB, once, in ~/.local/share/agentic-works/codeindex; the code never leaves this machine.', buttons: ['Install', 'Not Now', 'Turn Off'] });
    if (pick) await this.context.globalState.update('perch.codebaseIndex.offered', true);
    if (pick === 'Install') await this.installSearch(ui);
    else if (pick === 'Turn Off') await vscode.workspace.getConfiguration('agents').update('codebaseIndex.enabled', false, vscode.ConfigurationTarget.Global);
  }
  /**
   * Install search by meaning, its progress in a notification. The machine's search service is then stopped and started
   * again on it (note 241); the tabs' servers only pass calls on to the service, so none of them has to move. Pressed
   * in another window's page (`ui`), its progress shows nowhere, and how it ended is said there: in that page as it is
   * by then, after a break too, so by its key; or here, once it has gone.
   */
  async installSearch(ui = this.here) {
    const say = (level, text) => { this.uiOf(ui.key).message({ level, text }); };
    if (this.codeIndex.isInstalled()) { say('info', 'Perch: search by meaning is already installed here.'); return true; }
    try {
      if (ui !== this.here) await this.codeIndex.install(() => {});
      else {
        await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Perch: installing search by meaning' }, (progress) => {
          let last = 0;
          return this.codeIndex.install((message, pct) => { progress.report({ message, increment: Math.max(0, pct - last) }); last = pct; });
        });
      }
      say('info', 'Perch: search by meaning is installed. Codebase search moves to it by itself; until a workspace\'s index has its vectors, a few minutes the first time, it searches by keywords.');
      // the service moves onto the private environment's Python: stopped, then started again at once, whatever the
      // wait. Neither throws
      await this.codeIndex.stopService();
      this.serviceWait = 0;
      await this.serviceTick();
      return true;
    } catch (e) {
      this.trace(`codebase search: search by meaning could not be installed: ${(e && e.message) || e}`);
      say('error', 'Perch: search by meaning could not be installed: ' + String((e && e.message) || e) + ' Search by keywords goes on.');
      return false;
    }
  }
  /**
   * Where the older version had the code index or voice input installed (the carry-over's record, oldInstalls), and this
   * place has none: install here, without asking, once for each kind (agents.installsMoved), taking the older models
   * rather than downloading them. A Python environment holds its own path, so it is made again, not copied. The status
   * bar says so; the outcome goes to the log. The once is counted when the install ends, success or failure, not when
   * it starts: one cut short by a reload is tried again at the next start. A failure is not tried again by itself: the
   * offer, or the command, installs as before. An install that another window holds (`busy`) is not counted, and is
   * logged. The search service is restarted onto the new Python after a success only. Never throws, as it is not awaited.
   */
  async moveInstalls() {
    const KINDS = { codeindex: { text: 'code search', engine: () => this.codeIndex }, voice: { text: 'voice input', engine: () => this.voice.getEngine() } };
    for (const kind of Object.keys(KINDS)) {
      try {
        const moved = this.context.globalState.get('agents.installsMoved') || {};
        if (!oldModels(kind) || moved[kind]) continue;
        const target = KINDS[kind].engine();
        if (target.isInstalled()) continue;
        let last = 0, failed = null;
        try { await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Agentic Works: setting up ${KINDS[kind].text} in its new folder` }, (progress) => target.install((message, pct) => { progress.report({ message, increment: Math.max(0, pct - last) }); last = pct; })); }
        catch (e) { failed = e; }
        // another window is setting it up: not counted, so the next start looks again
        if (failed && failed.busy) { this.trace(`${KINDS[kind].text}: another window is setting it up`); continue; }
        // counted when the install ends, either way: one cut short by a reload is tried again at the next start
        await this.context.globalState.update('agents.installsMoved', Object.assign({}, this.context.globalState.get('agents.installsMoved') || {}, { [kind]: true }));
        if (failed) throw failed;
        this.trace(`${KINDS[kind].text}: set up in its new folder`);
        if (kind === 'codeindex') {
          // the machine's search service moves onto the new environment's Python, as installSearch does
          await this.codeIndex.stopService();
          this.serviceWait = 0;
          await this.serviceTick();
        }
      } catch (e) { this.trace(`${KINDS[kind].text}: could not be set up in its new folder: ${(e && e.message) || e}`); }
    }
  }
  /**
   * This window's part in the machine's search service (note 241): once the probe has answered, then every minute, as
   * search or its settings change (searchChanged), and once search by meaning is installed. The window's file names the
   * folders it covers and the threads it asks for; the service counts a window whose file is less than 3 minutes old.
   * When none answers, or an older version, the service is started, unless the last start was less than the wait ago:
   * none at first, 30 seconds after a start, then twice as long after each, up to 30 minutes, and none again once a
   * service of this version or newer answers. Search off on this machine (the user's setting), or no Python here that can run it: the file goes, and the
   * minute's timer stops until a tick writes the file again. Never throws, as it runs from a timer: a tick that fails
   * is logged, and changes neither the wait nor the last start.
   */
  async serviceTick(now = Date.now()) {
    if (this.closing) return;   // the window went: its file is gone, and stays so
    try {
      if (!this.searchOn() || !this.searchUsable) {
        clearInterval(this.serviceTimer); this.serviceTimer = null;
        this.searchBar.stop();
        this.codeIndex.removeScope(this.windowId);
        return;
      }
      this.searchBar.start();
      if (!this.serviceTimer) { this.serviceTimer = setInterval(() => this.serviceTick(), SERVICE_TICK_MS); if (this.serviceTimer.unref) this.serviceTimer.unref(); }
      let workspaces = [];
      try { workspaces = (this.permissions.workspaces() || []).filter((w) => typeof w === 'string'); } catch (_) { /* no Repos part */ }
      this.codeIndex.writeScope(this.windowId, { folders: this.windowFolders(), workspaces, threads: this.searchThreads() });
      const answer = await this.codeIndex.ping();
      if (this.closing) return;   // the window went while the service was asked: nothing is started for it
      // ours is Agentic Works' version (ownVersion), as the service and the tabs' servers compare it
      if (answer && !newerVersion(ownVersion(), answer.version)) { this.serviceWait = 0; return; }
      if (now - this.serviceStarted < this.serviceWait) return;
      this.codeIndex.startService();
      this.serviceStarted = now;
      this.serviceWait = this.serviceWait ? Math.min(2 * this.serviceWait, SERVICE_WAIT_MAX_MS) : SERVICE_WAIT_MS;
    } catch (e) { this.trace(`codebase search: this window's tick failed: ${(e && e.message) || e}`); }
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
   * Log In, for a message held back: Claude Code's sign-in in ~/.claude, or the one waiting already, and said once when
   * the login lands, however often Log In is pressed meanwhile. Resolves true once the login lands (for sign-in profile
   * `p`, once its account passes too: checkLanded), false when the wait is over without one or that account doesn't
   * pass; undefined, at once, when there is no wait of this press's (none could open, or a press before this one waits
   * for it already). `o` as landedSaid takes it: `quiet` (said by the caller), `unlisted` (`p` not made yet); and
   * `privateWindow`, its page opened in a private window (meter.login); `passSaid` false, its pass not said either
   * (profileSignIn's); `codePlace`, what asks for its code in a browser window (meter.login). The company's sign-in
   * profile's page goes to the company's program (signInProgramFor), whose window closed is said (closedSaid).
   */
  async claudeSignIn(email, p, o = {}) {
    const opened = await this.meter.login({ email, privateWindow: !!o.privateWindow, program: this.signInProgramFor(p, o.privateWindow), codePlace: o.codePlace });
    if (opened && p) this.signInStarted(p);
    if (!opened && !this.meter.signingIn()) return undefined;   // no way in was found, or the sign-in waiting is a profile folder's: the user has been told
    if (this.claudeSignInWatched) return undefined;             // a press before this one waits for it already, and will say
    this.claudeSignInWatched = true;
    try {
      let ok = await this.meter.waitForLogin();
      if (!ok) this.closedSaid(p, undefined, o.quiet);
      // a sign-in profile's: the account it landed on, checked; refused, the same sign-in again in a private window, offered
      if (ok && p) ok = (await this.landedSaid(p, o, () => this.claudeSignIn(email, p, Object.assign({}, o, { privateWindow: true })))).ok;
      if (ok && o.passSaid !== false) vscode.window.showInformationMessage('Perch: Claude is logged in. Send your message again.');
      return ok;
    } finally { this.claudeSignInWatched = false; }
  }

  /**
   * The account a sign-in of `p` landed on, checked (checkLanded), and a verdict that doesn't pass said where the sign-in
   * started, as a warning (a tab, the footer, a row), unless `quiet` (the Add panel says it itself) or the profile was
   * removed meanwhile. `unlisted`: `p` is not made yet (checkLanded). A refusal offers `retry`, the same sign-in with its
   * page in a private window, where one can be opened here (note 230, "Where a sign-in opens"); a login that couldn't be
   * confirmed doesn't.
   */
  async landedSaid(p, { quiet = false, unlisted = false } = {}, retry = null) {
    const v = await this.checkLanded(p, this.loginSince(p), { unlisted });
    if (!v.ok && v.text && !v.gone && !quiet) this.verdictSaid(p, v.text, retry && v.rule && await this.meter.privateOffered() ? retry : null, unlisted);
    return v;
  }

  /**
   * A sign-in verdict of profile `p` that doesn't pass, `text`, said as a warning; with `retry` (a refusal, where a
   * private window can be opened here), offering Sign In in a Private Window, which runs it. Not waited for: the
   * warning stays until it is answered or dismissed. The sign-in again says its own outcome; one that fails is said
   * here, as is a profile removed before the press (`unlisted`: `p` not made yet), for which none opens.
   */
  verdictSaid(p, text, retry, unlisted = false) {
    if (!retry) { vscode.window.showWarningMessage('Perch: ' + text); return; }
    Promise.resolve(vscode.window.showWarningMessage('Perch: ' + text, PRIVATE_SIGN_IN))
      .then((pick) => {
        if (pick !== PRIVATE_SIGN_IN) return undefined;
        if (!unlisted && !this.profileOf(p.id)) { vscode.window.showWarningMessage(`Perch: ${p.name} is no longer listed.`); return undefined; }
        return retry();
      })
      .catch((e) => {
        const why = (e && e.message) || String(e);
        this.trace(`profiles: ${p.id}: its sign-in again in a private window: ${why}`);
        vscode.window.showErrorMessage('Perch: ' + why);
      });
  }

  /**
   * The sign-in profile ~/.claude is signed in for by Connect Claude's subscription Log In, and by a Log In under a tab
   * with no sign-in profile: the one setUpWalkthroughProfile('subscription') reuses (`listed`), else the one it would
   * make, not made here (judged by rule 2 alone, and nothing kept for it: checkLanded's `unlisted`). With its kept
   * account's email, given to the sign-in (note 230).
   * @returns {{ p: object, listed: boolean, email: string|undefined }}
   */
  walkthroughSignIn() {
    const r = setUpWalkthrough(this.withCompany(this.profiles.list, 'subscription'), 'subscription', this.profileCtx());
    const p = P.byId(r.list, r.id), listed = !r.made;
    return { p, listed, email: listed ? (this.accountOf(p.id) || {}).email : undefined };
  }

  /**
   * The account a sign-in of profile `p` landed on, checked (note 230, "The account a sign-in lands on"): read from its
   * folder's .claude.json once that is written at or after `since`, the landed login's own time (loginSince: Claude Code
   * writes the login first, the account a moment later; a file written again the same counts), polled at meter.loginPollMs for 30 s at most. Judged against
   * the profile's kept account (rule 1) and every other Claude sign-in profile's account, its kept one with ids, else its
   * folder's login's (rule 2). Passed: the account kept, with its ids. Refused by rule 1: its folder of its own signed
   * out (signOutFolder; never ~/.claude, never through a link). Refused by rule 2: never signed out until the scope of
   * Claude Code's sign-out at Anthropic is checked live (final review 3), as a sign-out there happens just when another
   * profile is on that account. A refused login left in place is kept as `refused` (keepRefused). Not read in time: not
   * counted, and not signed out, and the profile doesn't run until a sign-in passes (signInUnconfirmed). The sentence
   * said is kept for signInVerdict; a pass clears it. A profile removed meanwhile is neither kept for, signed out nor
   * told (`gone`). `unlisted`: `p` is a profile not made yet (walkthroughSignIn): judged with no account of its own,
   * nothing kept for it, and its sentence returned only. While it runs, a start leaves the folder's .claude.json as it
   * is (prepareProfile), so that no rewrite of the old account is read as the landed one. The company's sign-in
   * profile's account is the company email saved alone (syncCompanyAccount, note 821): with none kept, a landing passes
   * and nothing is kept for it. A verdict is told to the contexts (syncClaudeConnected) once the folder is no longer
   * being checked: until then, Get started's don't go by its login (signInUnderway). So is a pass to the groups
   * (GroupHost.signedIn): a tab that waits for this account may start a process there at once.
   * @returns {Promise<{ ok: true, email: string } | { ok: false, text: string, rule: number, gone?: true } | { ok: false, unconfirmed: true, text: string, gone?: true }>}
   */
  async checkLanded(p, since, { unlisted = false } = {}) {
    const home = require('os').homedir(), folder = p.folder || '~/.claude';
    const t0 = Date.now(), dir = Gateway.expandHome(folder, home);
    const checking = this.landingFolders || (this.landingFolders = new Set());
    checking.add(dir);
    // until its verdict is kept, and a refused login signed out: no reading takes the landed account (adoptAccount),
    // nor do Get started's contexts go by it (signInUnderway), so they are told the verdict once the folder is out
    let v;
    try { v = await this.judgeLanded(p, since, folder, home, t0, unlisted); } finally { checking.delete(dir); this.syncClaudeConnected(); }
    if (v.ok) this.profileGroups.signedIn(p.id, { since, profile: p });
    return v;
  }

  /** checkLanded's wait for the landed account, and its verdict on it. */
  async judgeLanded(p, since, folder, home, t0, unlisted) {
    const verdicts = this.signInVerdicts || (this.signInVerdicts = new Map());
    let landed = null;
    for (;;) {
      const a = landedAccount(folder, home);
      if (a && a.writtenMs >= since) { landed = a; break; }
      if (Date.now() - t0 >= LANDED_WAIT_MS) break;
      await new Promise((r) => { const t = setTimeout(r, this.meter.loginPollMs); if (t.unref) t.unref(); });
    }
    const listed = !unlisted && !!this.profileOf(p.id);
    if (!landed) {
      if (!listed && !unlisted) return { ok: false, unconfirmed: true, text: '', gone: true };
      const text = `Signed in, but the account couldn't be confirmed, so ${p.name} stays signed out. Press Sign In again.`;
      this.trace(`profiles: ${p.id}: the account its sign-in landed on was not read in time`);
      if (listed) verdicts.set(p.id, { text, unconfirmed: true });
      return { ok: false, unconfirmed: true, text };
    }
    const want = unlisted ? null : this.accountOf(p.id);
    const v = judge({ want, landed, others: this.otherAccounts(p.id) });
    if (v.ok) {
      const entry = accountEntry(landed, want ? want.email : landed.email);
      // kept, unless the profile was removed meanwhile; the company's sign-in profile's account is the company email
      // saved alone (syncCompanyAccount, note 821), so with none kept for it the landing passes, and nothing is kept
      const kept = listed && !(p.id === P.COMPANY_SIGN_IN_ID && !(want && want.email));
      try { if (kept) setAccount(this.accountsFile(), p.id, entry); } catch (e) { this.trace(`profiles: ${p.id}: its account could not be kept: ${(e && e.message) || e}`); }
      verdicts.delete(p.id);
      return { ok: true, email: landed.email };
    }
    const text = refusalText({ name: p.name, landedEmail: landed.email, otherName: v.other, want: want ? want.email : 'another account', company: !!p.company });
    this.trace(`profiles: ${p.id}: its sign-in landed on another account (rule ${v.rule}), refused`);
    if (unlisted) return { ok: false, text, rule: v.rule };   // not made: nothing to keep for it
    if (!listed) return { ok: false, text, rule: v.rule, gone: true };   // removed meanwhile: its folder is Remove's
    verdicts.set(p.id, { text });
    // rule 1: signed out in a folder of its own. Else (rule 2, ~/.claude, a link, a sign-out that failed) left there, and
    // the account it is on kept as refused, so that the profile doesn't run on it (wrongAccountOf)
    const out = v.rule === 1 && !isDefaultFolder(folder, home) && folderKind(folder, home, p.id) !== 'link' && await ProfileActions.signOutFolder(this, p);
    if (!out) this.keepRefused(p, landed);
    else this.meter.loginChanged(Gateway.expandHome(folder, home));   // its reading, asked as the login landed, was that login's
    return { ok: false, text, rule: v.rule };
  }

  /**
   * When the login that just landed in profile `p`'s folder was written, on the file system's clock, which its account
   * is read after (checkLanded): its .credentials.json's time; with none (macOS keeps it in the Keychain), when its
   * Sign In opened (signInStarted), as Claude Code may write the account before the login is seen, or, with no Sign In
   * of ours, now, less a poll, as it was seen within one.
   */
  loginSince(p) {
    const home = require('os').homedir(), folder = p.folder || '~/.claude';
    try { return require('fs').statSync(require('path').join(Gateway.expandHome(folder, home), '.credentials.json')).mtimeMs; }
    catch (_) {
      const opened = this.signInOpenedAt && this.signInOpenedAt.get(p.id);
      return opened != null ? opened : Date.now() - this.meter.loginPollMs;
    }
  }

  /**
   * Every Claude sign-in profile but `id`, with its account, for rule 2 (judge's `others`): the one kept for it with its
   * ids, else the account its folder's login is for (none kept yet, or kept by its email alone) when a login is there,
   * else null: a signed-out folder's .claude.json may still name the account it had. `pair`: this and `id` are the
   * company's sign-in profile and one of the user's own (note 821), which may share an account (judge).
   */
  otherAccounts(id) {
    const home = require('os').homedir();
    return this.profiles.list.profiles.filter((o) => o.id !== id && o.vendor === 'claude' && o.way === 'signIn').map((o) => {
      const kept = this.accountOf(o.id), folder = o.folder || '~/.claude';
      // the pair (note 821): the company's sign-in profile and one of the user's own, never two of the user's own
      const pair = (id === P.COMPANY_SIGN_IN_ID) !== (o.id === P.COMPANY_SIGN_IN_ID);
      if (kept && kept.accountUuid && kept.organizationUuid) return { name: o.name, account: kept, pair };
      let login = null;
      try { login = this.readCredentials(folder, home); } catch (_) { /* none to be read */ }
      return { name: o.name, account: login ? landedAccount(folder, home) : null, pair };
    });
  }

  /**
   * A new sign-in of profile `p` has opened: what the last one found is no longer said (signInVerdict), and when it
   * opened is kept, as what its login is dated from with no .credentials.json (loginSince).
   */
  signInStarted(p) {
    (this.signInOpenedAt || (this.signInOpenedAt = new Map())).set(p.id, Date.now());
    this.dropVerdict(p.id);
  }
  /** What profile `id`'s last sign-in found is over: a new one has opened, or gone through in another window. */
  dropVerdict(id) { if (this.signInVerdicts && this.signInVerdicts.delete(id)) this.signalConnection(); }

  /** The last refusal or unconfirmed sentence of profile `id`'s sign-in, '' when none (or once one passed). */
  signInVerdict(id) { const v = this.signInVerdicts && this.signInVerdicts.get(id); return (v && v.text) || ''; }

  /**
   * The sentence of profile `id`'s last sign-in when its account couldn't be confirmed, else '': while it stands, the
   * profile doesn't run, whatever its folder names, until a sign-in passes or a new one opens (final review 4).
   */
  signInUnconfirmed(id) { const v = this.signInVerdicts && this.signInVerdicts.get(id); return (v && v.unconfirmed && v.text) || ''; }

  /** The file of the accounts kept for sign-in profiles, expanded under the home. */
  accountsFile() { return Gateway.expandHome(ACCOUNTS_FILE, require('os').homedir()); }

  /** The account kept for profile `id` ({ email, accountUuid?, organizationUuid?, refused? }), or null: none, or no email. */
  accountOf(id) { const e = readAccounts(this.accountsFile())[id]; return e && typeof e.email === 'string' ? e : null; }

  /**
   * A refused login of profile `p` stays in its folder: the ids of the account it is on are kept in its entry, as
   * `refused`, with what else the entry had; a sign-in that passes writes the entry anew, without it. A login whose
   * account has no ids isn't kept: no reading could tell it.
   */
  keepRefused(p, landed) {
    if (typeof landed.accountUuid !== 'string' || typeof landed.organizationUuid !== 'string') return;
    try {
      const file = this.accountsFile(), was = readAccounts(file)[p.id] || {};
      setAccount(file, p.id, Object.assign({}, was, { refused: { accountUuid: landed.accountUuid, organizationUuid: landed.organizationUuid } }));
    } catch (e) { this.trace(`profiles: ${p.id}: the account it was refused on could not be kept: ${(e && e.message) || e}`); }
  }

  /**
   * A sign-in profile's Sign In (R13; the held note's, and Tasks 13-15's): on ~/.claude, Log In's (claudeSignIn). In a
   * folder of its own, that folder made ready first (prepareProfile), then Claude Code's sign-in run there and watched
   * there, and said once, by the profile's name, when the login lands. One sign-in waits at a time: another Sign In
   * meanwhile brings that one back. Never ~/.claude's sign-in for a folder of its own, which would sign the wrong one in.
   * Resolves as claudeSignIn does: true once the login lands and its account passes (checkLanded), false when the wait
   * is over without one or its account is refused or can't be read, else undefined. A verdict that doesn't pass is said
   * as a warning, unless `quiet` (landedSaid: the Add panel says it); a refusal's offers Sign In in a Private Window. A
   * pass is said, unless `passSaid` is false (perch.companySignIn's quiet call: Get started says its own line).
   * `privateWindow`: its page opened in a private window (meter.login). The company's sign-in profile's page goes to
   * the company's program (signInProgramFor), whose window closed is said (closedSaid). It signs in with the company
   * email kept as its account: with none, false, and no sign-in opens (noCompanyEmailSaid, unless `quiet`).
   * `codePlace`: what asks for its code in a browser window, a box at the top of the window by itself (meter.login).
   */
  async profileSignIn(id, { quiet = false, privateWindow = false, passSaid = true, codePlace = null } = {}) {
    const p = this.profileOf(id);
    if (!p || p.vendor !== 'claude' || p.way !== 'signIn') return undefined;
    const home = require('os').homedir(), folder = p.folder || '~/.claude';
    const email = (this.accountOf(p.id) || {}).email;
    if (p.id === P.COMPANY_SIGN_IN_ID && !email) {
      this.trace(`profiles: ${p.id}: no sign-in, as no company email is kept for it`);
      if (!quiet) this.noCompanyEmailSaid(p);
      return false;
    }
    if (isDefaultFolder(folder, home)) return this.claudeSignIn(email, p, { quiet, privateWindow, passSaid, codePlace });
    const why = this.prepareProfile(p);
    if (why) { vscode.window.showErrorMessage('Perch: ' + why); return undefined; }
    const claudeDir = Gateway.expandHome(folder, home);
    const opened = await this.meter.login({ claudeDir, email, privateWindow, program: this.signInProgramFor(p, privateWindow), codePlace });
    if (opened) this.signInStarted(p);
    if (!opened && !this.meter.signingIn(claudeDir)) return undefined;   // none opened, and the one waiting is another folder's: the user has been told
    if (this.claudeSignInWatched) return undefined;                      // a press before this one waits for it already, and will say
    this.claudeSignInWatched = true;
    try {
      let ok = await this.meter.waitForLogin({ claudeDir });
      if (!ok) this.closedSaid(p, claudeDir, quiet);
      // the account it landed on, checked (note 230); refused, the same sign-in again in a private window, offered
      if (ok) ok = (await this.landedSaid(p, { quiet }, () => this.profileSignIn(p.id, { quiet, privateWindow: true, passSaid }))).ok;
      if (ok && passSaid) vscode.window.showInformationMessage(`Perch: ${p.name} is signed in. Send your message again.`);
      return ok;
    } finally { this.claudeSignInWatched = false; }
  }

  /**
   * The company's sign-in program (signIn.browserCommand, note 821) for a sign-in of profile `p`, as meter.login takes
   * it: `{ argv, env }`, the address the email step saved in its environment, as the company's other programs get it.
   * Only for the company's sign-in profile, while the company file names a program, and not for a page asked for in a
   * private window (Sign In in a Private Window); else null.
   */
  signInProgramFor(p, privateWindow) {
    if (!p || p.id !== P.COMPANY_SIGN_IN_ID || privateWindow) return null;
    const c = this.company(), signIn = c.ok ? c.company.signIn : null;
    if (!signIn || !signIn.browserCommand) return null;
    return { argv: signIn.browserCommand, env: { ...process.env, ...companyEmailEnv(c.company, this.context.globalState.get(EMAIL_KEY)) } };
  }

  /**
   * A sign-in of profile `p`, in `claudeDir` (none given: ~/.claude), that its company's sign-in window ended as it was
   * closed (meter.endedWhy, note 821), said unless `quiet` (the caller says it). So is why Claude Code refused the code
   * of one in a browser window, in its own words (meter.endedText, note 230), or that one there is over with nothing to
   * show for it, its box gone: a terminal would show what became of it.
   */
  closedSaid(p, claudeDir, quiet) {
    if (quiet) return;
    if (p && this.meter.endedWhy(claudeDir) === 'closed') vscode.window.showInformationMessage(`Perch: the sign-in window was closed, so ${p.name} stays signed out.`);
    if (this.meter.endedWhy(claudeDir) === 'unfinished') vscode.window.showInformationMessage('Perch: the sign-in didn\'t finish. Sign in again.');
    const refused = this.meter.endedText(claudeDir);
    if (refused) vscode.window.showWarningMessage(`Perch: ${refused}`);
  }

  /**
   * Get started's sign-in step as what asks for a sign-in's code in a browser window (meter.login's `codePlace`, note
   * 821): perch.companySignInCode is 'wanted' while the step is to ask for it, 'checking' while one is checked, ''
   * once the sign-in is over. What the user does there comes back by companySignInRequest.
   */
  startedPlace() {
    const tell = (state) => { Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.companySignInCode', state)).catch(() => { /* an older VS Code */ }); };
    return {
      where: 'in Get started',
      finish: 'Finish it or cancel it',
      open: (ask) => { this.codeAsked = ask; tell('wanted'); },
      state: tell,
      show: () => { Promise.resolve(vscode.commands.executeCommand(GET_STARTED_COMMAND, { step: 'companySignIn' })).catch((e) => this.trace(`sign-in: Get started couldn't be opened: ${(e && e.message) || e}`)); },
      close: () => { this.codeAsked = null; tell(''); },
    };
  }
  /**
   * perch.companySignIn.request: what the user did in Get started's step while it asks for a code (startedPlace).
   * `{ type: 'code', code }`, given to Claude Code: `{ ok: true }` once taken, the sign-in's own answer then saying how
   * it went, or `{ text }`, why another is asked for. `{ type: 'copyLink' }`, the page's address copied: `{ ok: true }`,
   * or `{ text }`, why not. `{ type: 'cancel' }`: `{ ok: true }`. `{}` for anything else: no code asked for, or one being
   * checked already.
   */
  async companySignInRequest(msg) {
    const ask = this.codeAsked, type = ask && msg ? msg.type : '';
    if (type === 'code') return ask.give(msg.code);
    if (type === 'copyLink') return ask.copyLink().then(() => ({ ok: true }), (e) => ({ text: `The link couldn't be copied: ${(e && e.message) || e}` }));
    if (type !== 'cancel') return {};
    ask.cancel();
    return { ok: true };
  }

  /**
   * perch.companySignIn (Get started's sign-in step, VS Code's walkthrough's, note 821): the company's sign-in profile
   * signed in as its Sign In signs it in (profileSignIn), its account first following the company email saved
   * (syncCompanyAccount), and made Claude's last used once it passes, so that new tabs start on it. One sign-in waits
   * at a time: another waiting has its terminal shown, and none opens. `quiet` (Get started's step, which says its own
   * line): its outcome not said, its pass included (where its page opened still is: meter.login); else said as a tab's
   * Sign In says it, a refusal's Sign In in a Private Window being this again. `privateWindow`: its page opened in a
   * private window. `inPlace` (Get started's step): its code, in a browser window, asked for there (startedPlace), not
   * by the box at the top of the window; nothing in the VS Code app, where no code is asked for.
   * @returns {Promise<{ ok: true } | { noEmail: true } | { closed: true } | { cancelled: true } |
   *   { busy: true, text?: string } | { text: string, privateOffered: boolean } | { ok: false } | { gone: true }>} gone:
   *   the profile isn't listed (no company file names it, or it couldn't be added here); noEmail: no company email kept
   *   as its account; closed: the company's sign-in window was closed; cancelled: its code was asked for, and the box
   *   closed or Cancel pressed; busy's text: where the other one waits, in a browser window; text: its account refused,
   *   or not confirmed in time, or its code refused; privateOffered: whether Sign In in a Private Window can be offered,
   *   after a refusal only, where a private window can be opened here, and never after an account not confirmed in time
   *   (note 230); ok false: the sign-in didn't finish, or none could open
   */
  async companyProfileSignIn({ quiet = false, privateWindow = false, inPlace = false } = {}) {
    this.syncCompanyAccount();
    const p = this.profileOf(P.COMPANY_SIGN_IN_ID);
    if (!p) {
      this.trace('profiles: the company\'s sign-in: its profile isn\'t listed here');
      if (!quiet) vscode.window.showWarningMessage(`Perch: ${(this.companySignIn() || {}).name || 'your company\'s sign-in profile'} isn't set up on this machine, so it can't sign in here.`);
      return { gone: true };
    }
    if (!(this.accountOf(p.id) || {}).email) { if (!quiet) this.noCompanyEmailSaid(p); return { noEmail: true }; }
    if (this.meter.busy()) {
      this.meter.alreadyWaiting({ quiet });
      return this.meter.takesCode() ? { busy: true, text: this.meter.otherWaiting('Sign In') } : { busy: true };
    }
    const ok = await this.profileSignIn(p.id, { quiet: true, privateWindow, passSaid: !quiet, codePlace: inPlace ? this.startedPlace() : null });
    if (ok === true) { this.noteProfileUsed(p.id); this.syncClaudeConnected(); return { ok: true }; }
    const folder = this.signInFolder(p);
    if (ok === false && this.meter.endedWhy(folder) === 'closed') { this.closedSaid(p, folder, quiet); return { closed: true }; }
    if (ok === false && this.meter.endedWhy(folder) === 'cancelled') return { cancelled: true };
    const text = ok === false ? this.meter.endedText(folder) || this.signInVerdict(p.id) : '';
    if (!text) { if (ok === false) this.closedSaid(p, folder, quiet); return { ok: false }; }
    // a refusal's: an account not confirmed is no matter of the browser (note 230)
    const privateOffered = !this.signInUnconfirmed(p.id) && await this.meter.privateOffered();
    if (!quiet) this.verdictSaid(p, text, privateOffered ? () => this.companyProfileSignIn({ privateWindow: true }) : null);
    return { text, privateOffered };
  }

  /**
   * No company email kept as the company's sign-in profile `p`'s account (note 821): said as a warning whose Open Get
   * Started opens Get started at its email step; not waited for. One that can't be opened (no Agentic Works) is said in
   * the output.
   */
  noCompanyEmailSaid(p) {
    Promise.resolve(vscode.window.showWarningMessage(`Perch: ${p.name} signs in with your company email, and none is saved. Save it in Get started's email step, then sign in again.`, OPEN_GET_STARTED))
      .then((pick) => (pick === OPEN_GET_STARTED ? vscode.commands.executeCommand(GET_STARTED_COMMAND, { step: 'email' }) : undefined))
      .catch((e) => this.trace(`profiles: ${p.id}: Get started couldn't be opened: ${(e && e.message) || e}`));
  }

  /**
   * perch.companySignInOpened (note 821): where the page of the sign-in in the company's sign-in profile's folder
   * opened (meter.onSignInOpened: "your company's sign-in window", a browser's window, or "your browser"), for Get
   * started's waiting line; '' once that sign-in ends. A page opening for another folder leaves it as it is; the end
   * that follows one it was set for is that sign-in's, one sign-in waiting at a time, wherever the profile is by then.
   * Set on change.
   */
  syncCompanySignInOpened(dir, where) {
    if (where) {
      const p = this.profileOf(P.COMPANY_SIGN_IN_ID);
      if (!p || folderKey(this.signInFolder(p)) !== dir) return;
    }
    if (where === this.companySignInOpenedShown) return;
    this.companySignInOpenedShown = where;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.companySignInOpened', where)).catch(() => { /* an older VS Code */ });
  }

  // ---- a profile's icon (note 230): its way's until one is picked; the picks are kept in a file beside the list, as
  // the accounts are (accountsFile)
  /** The file of the icons picked for profiles, expanded under the home. */
  iconsFile() { return Gateway.expandHome(PI.ICONS_FILE, require('os').homedir()); }
  /** The file of the labels that make groups of profiles (note 232), expanded under the home. */
  labelsFile() { return Gateway.expandHome(LABELS_FILE, require('os').homedir()); }
  /**
   * The picks read again into iconPicks: what the file holds when it can be read, else those last read stay, as the
   * list's do. True when they changed; the tabs are drawn again then. The output says it once as the file can't be
   * read, and once as it can again; a missing file reads as none picked.
   */
  readIconPicks() {
    const r = PI.readIconsFile(this.iconsFile());
    if (!r.ok !== !!this.iconsUnreadable) {
      this.iconsUnreadable = !r.ok;
      this.trace(r.ok ? `profiles: ${PI.ICONS_FILE} can be read again`
        : `profiles: ${PI.ICONS_FILE} can't be read, or isn't an object of icons: each profile keeps the icon last read for it, else its way's`);
    }
    if (!r.ok || JSON.stringify(r.picks) === JSON.stringify(this.iconPicks)) return false;
    this.iconPicks = r.picks;
    if (this.profilesReady) this.sendTabs();
    return true;
  }
  /** Follows the picks file: a pick made in another window shows here at once. */
  watchIconPicks() { this.iconsWatch = PI.watchIcons(this.iconsFile(), () => this.readIconPicks()); }
  /** The icon kept for profile `id` as last read, known here or not (a later build's too); undefined for none. */
  keptIcon(id) { const e = this.iconPicks[id]; return e ? e.icon : undefined; }
  /**
   * Keeps `icon` for profile `p` (Change…'s Save, once the list is written), its way's own deleting its entry, then reads
   * the picks again. Null when kept; else why not, without its last full stop, which the output says too.
   */
  keepProfileIcon(p, icon) {
    try { PI.setIcon(this.iconsFile(), p.id, icon, PI.wayIcon(p)); } catch (e) {
      const why = String((e && e.message) || e).replace(/\.$/, '');
      this.trace(`profiles: ${p.id}: its icon could not be kept: ${why}`);
      return why;
    }
    this.readIconPicks();
    return null;
  }
  /**
   * The icons that can be shown here, in the order they are offered: Claude's with Claude Code installed; Codex's with
   * the company's icons.codex or the Codex extension; every drawing, which ships with the part; the company's with its
   * icons.claude.
   */
  offeredIcons() {
    const own = this.companyIcons();
    const there = { claude: !!tabIcon('claude'), codex: !!(own.codex || tabIcon('codex')), company: !!own.claude };
    return PI.icons().filter((id) => (id in there ? there[id] : true));
  }
  /** Profile `p`'s icon: the company's mark on the company's profile, else its pick, else its way's, or null. */
  profileIcon(p) { return PI.iconFor(p, this.iconPicks, this.offeredIcons()); }
  /** The icon tab `s` shows (iconOn). */
  iconOf(s) { return this.iconOn(s.profileOf(), s.kind); }
  /** The icon of a `kind` tab on profile `p`: the profile's; with none, its vendor's where that is offered; null for none. */
  iconOn(p, kind) {
    if (p) return this.profileIcon(p);
    return this.offeredIcons().includes(kind) ? kind : null;
  }
  /** The files of the icon a new Claude tab would open with now (newChatIcon), { light, dark }, or null for none. */
  newChatIconFiles(groups) {
    const still = this.stillIcon(this.iconOn(this.nextProfile(groups), 'claude'));
    return still ? { light: (still.light || still).fsPath, dark: (still.dark || still).fsPath } : null;
  }
  /**
   * An icon as an editor tab shows it still: Claude's own (never the company's mark in its place); Codex's, or the
   * company's icons.codex; a drawing's still files; the company's icons.claude. Undefined for none.
   */
  stillIcon(icon) {
    if (icon === 'claude') return tabIcon('claude');
    if (icon === 'codex') return tabIcon('codex', this.companyIcons());
    if (icon === 'company') { const mark = this.companyIcons().claude; return mark ? drawnIcon(mark) : undefined; }
    return PI.drawing(icon) ? drawnIcon(this.drawingFiles(icon, false)) : undefined;
  }
  /**
   * Change…'s Icon row for profile `p`: a tile for each icon offered, its name and its pictures as `webview` reads them
   * (an icon of one file: the same for both themes), `own` on the one `p`'s way gives it.
   */
  iconTiles(p, webview) {
    const c = this.company(), own = PI.wayIcon(p), uri = (u) => String(webview.asWebviewUri(u));
    return this.offeredIcons().map((id) => {
      const still = this.stillIcon(id) || {}, light = still.light || still, dark = still.dark || still;
      const name = id === 'company' ? (c && c.ok && c.company.name) || '' : PI.iconName(id);
      return { id, name, light: uri(light), dark: uri(dark), own: id === own };
    });
  }
  /** The folders the panel's pictures are read from: the part's, each vendor extension's, the company's icon files'. */
  iconRoots() {
    const path = require('path'), roots = [this.context.extensionUri];
    for (const id of Object.values(VENDOR_EXTENSIONS)) {
      try { const ext = vscode.extensions.getExtension(id); if (ext && ext.extensionUri) roots.push(ext.extensionUri); } catch (_) { /* not installed */ }
    }
    for (const mark of Object.values(this.companyIcons())) for (const file of [mark.light, mark.dark]) roots.push(vscode.Uri.file(path.dirname(file)));
    return roots;
  }
  /** A drawing's files in the part's media/, { light, dark }: its still ones, or its moving ones. */
  drawingFiles(id, moving) {
    const d = PI.drawing(id), files = moving ? d.moving : d.still;
    const at = (name) => vscode.Uri.joinPath(this.context.extensionUri, 'media', name).fsPath;
    return { light: at(files.light), dark: at(files.dark) };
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
  /** The company's own Claude Code hooks (hooks in company.json, note 820), or []. */
  companyHooks() { const c = this.company(); return (c && c.ok && c.company.hooks) || []; }
  /** The company's rule for tab topics (topic in company.json: { rule, words }), or null. */
  companyTopic() { const c = this.company(); return (c && c.ok && c.company.topic) || null; }
  /**
   * The rules a tab's topic is asked with: the company's, then the tab's own, from the file its agent writes; null for
   * one there is none of, or switched off (note 613: agents.topic.companyRule, `off: true` in the tab's file).
   */
  topicRules(s) {
    let text = '';
    try { text = require('fs').readFileSync(Topic.ruleFile(s.id), 'utf8'); } catch (_) { /* none: the tab has no rule */ }
    const tab = Topic.readRule(text);
    return { company: cfg('topic.companyRule') === false ? null : this.companyTopic(), tab: tab && tab.off ? null : tab };
  }
  /**
   * The rules in words that Needs you goes by (note 612): the company's (needsYou in company.json), then his own, from
   * its file; '' for none, or one switched off (note 613: agents.needsYouTldr.companyRule, the mark in his file).
   */
  needsYouRules() {
    const c = cfg('needsYouTldr.companyRule') === false ? null : this.company();
    return { company: (c && c.ok && c.company.needsYou && c.company.needsYou.rule) || '', own: NeedsRule.ruleInUse() };
  }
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
   * (keyStatus) and the means to cancel it (cancelKey). Meanwhile the gateway budget's reader (note 231) starts nothing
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

  // the gateway budget (note 231): the company's budget command, run for this window's tabs on the company's gateway
  /** Whether it applies: the company's gateway has a budget command, and the gateway file (`gw`, else read now) is on one of its addresses. */
  budgetApplies(gw) {
    const cg = this.companyGateway();
    return !!(cg && cg.budgetCommand && this.companyKeyKept(gw === undefined ? this.gateway() : gw, cg));
  }
  /**
   * The reader follows the window's tabs on the gateway: active while one is open and the budget applies, in view while
   * one of them is shown and the window has the focus, or is shown in another window. The pages hear at once when the
   * budget stops applying (the company file drops its command, the gateway file moves to another address) or starts to.
   */
  syncBudget(gw) {
    const applies = this.budgetApplies(gw);
    const tabs = applies ? this.sessions.filter((s) => s.onWindowGateway()) : [];   // a gateway profile's own file has no budget
    const focused = vscode.window.state ? !!vscode.window.state.focused : true;
    this.budget.update({ active: tabs.length > 0, inView: tabs.some((s) => (focused && this.isVisible(s)) || this.guests.of(s.id).some((e) => e.visible)) });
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
  /**
   * The budget's sign-in, clicked where `ui` is. In another window it runs there, as it may open a window; then the
   * budget is read here, unattended, and the footers say meanwhile that a sign-in goes on.
   */
  budgetSignIn(ui) {
    if (ui === this.here) this.budget.signIn();
    else this.budget.signIn(async (_mode, { signal }) => { await ui.page({ name: 'budgetSignIn' }); return this.runBudget('read', { signal }); });
  }

  /** Where the gateway's file is, by the setting or the default. */
  gatewayPath() { return Gateway.gatewayFile(cfg('claude.gatewayEnv')); }
  /** Whether `file` (a path) is the window's gateway file, compared as resolved paths (the setting may name it otherwise). */
  isWindowGatewayFile(file) { const path = require('path'); return !!file && path.resolve(file) === path.resolve(this.gatewayPath()); }
  /**
   * The window's gateway file written other than by its form (a profile on it, changed): what that form's save also sees
   * to, the contexts and the listeners (terminal claude's gateway); the tabs are the caller's.
   */
  windowGatewaySaved(gw) {
    this.syncGatewayContext();
    for (const f of this.onGatewaySaved) { try { f(gw, { from: 'profile' }); } catch (e) { this.trace(`gateway saved: ${(e && e.message) || e}`); } }
  }
  /** The gateway as its file describes it now. Read each time: the file is small, and the user may be editing it. */
  gateway() { return Gateway.readGateway(this.gatewayPath()); }
  /**
   * The models a gateway tab may choose: the gateway's own list (GET /v1/models) for the file's address and key once it
   * has answered, else the file's names. The window's gateway file, or `gw` as Gateway.readGateway read a profile's.
   * Asking is started here and answered later; the tabs are redrawn when the list arrives or changes.
   */
  gatewayCatalog(gw = this.gateway()) {
    this.refreshGatewayModels(gw);
    return this.gatewayList(gw);
  }
  /**
   * What a gateway file's gateway has said of its models, kept by file (the window's, and each gateway profile's own):
   * `ids`, the list, for the key whose keyPrint is `print`; when it came, when it was last asked, and whether it is
   * being asked now.
   */
  gatewayModelsOf(file) {
    const all = this.gatewayModelLists || (this.gatewayModelLists = new Map());
    if (!all.has(file)) all.set(file, { ids: null, print: '', fetchedAt: 0, triedAt: 0, fetching: false });
    return all.get(file);
  }
  /** A key just checked with its gateway (checkKey) found these models: the file's list, as if just asked; none found, the file's names. */
  seedGatewayModels(gw, models) {
    const c = this.gatewayModelsOf(gw.file);
    if (Array.isArray(models) && models.length) Object.assign(c, { ids: models.slice(), print: keyPrint(gw.vars), fetchedAt: Date.now() });
    else c.ids = null;
  }
  /** gatewayCatalog's list as it is now, asking the gateway nothing. */
  gatewayList(gw) {
    const cg = this.companyGateway(), c = this.gatewayModelsOf(gw.file);   // the company's routerPrefixes group the gateway's routers
    return c.ids && c.print === keyPrint(gw.vars) ? Gateway.gatewayCatalog(c.ids, gw.vars, { routerPrefixes: (cg && cg.routerPrefixes) || [] }) : Gateway.gatewayModels(gw.vars);
  }
  /**
   * Ask the gateway for its models: again after ten minutes, and after a minute when it did not answer. The list is the
   * file's key's (its keyPrint): one that answers once the file holds another key is dropped, so that a late answer for
   * a key since replaced never takes the place of the new key's list.
   */
  refreshGatewayModels(gw) {
    const c = this.gatewayModelsOf(gw.file);
    if (!gw.ok || c.fetching) return;
    const print = keyPrint(gw.vars), now = Date.now();
    const fresh = c.ids && c.print === print && now - c.fetchedAt < 10 * 60e3;
    if (fresh || now - c.triedAt < 60e3) return;
    c.fetching = true; c.triedAt = now;
    Gateway.fetchGatewayModels(gw.vars).then((ids) => {
      c.fetching = false;
      if (!ids || keyPrint(Gateway.readGateway(gw.file).vars) !== print) return;
      const changed = c.print !== print || JSON.stringify(ids) !== JSON.stringify(c.ids);
      Object.assign(c, { ids, print, fetchedAt: Date.now() });
      if (changed) { this.keepGatewayLists(); this.sendTabs(); }
    }, () => { c.fetching = false; });
  }
  /** perch.sessionOpen: whether any Perch tab is open, in an editor or the sidebar (Agentic Works' Get started offers one when none is). */
  syncSessionContext() {
    const open = this.sessions.length > 0;
    if (open === this.sessionOpenShown) return;
    this.sessionOpenShown = open;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.sessionOpen', open)).catch(() => { /* an older VS Code */ });
  }

  /**
   * perch.connectionsPage: whether Agentic Works' Connections page (note 110) is there to open, so the Sessions view's
   * title bar shows its button only then, and the footer list's plug (the pages are told: connectionsPage). This part
   * never requires Agentic Works: it looks for the command, as the other parts do for their All connections… link.
   */
  async syncConnectionsContext() {
    let has = false;
    try { has = (await vscode.commands.getCommands(true)).includes(CONNECTIONS_COMMAND); } catch (_) { /* nothing to ask */ }
    if (has === !!this.connectionsPageShown) return;
    this.connectionsPageShown = has;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.connectionsPage', has)).catch(() => { /* an older VS Code */ });
    this.raw({ type: 'connectionsPage', has });
  }
  /**
   * The Sessions view's Connections button: Agentic Works' page, at the row of the profile the active tab is on
   * (`profile:<id>`, R61), or at no row when there is no tab, or its profile is none or listed nowhere. The plug in a
   * footer's list names its own tab, s (null: none). On its own, Perch has no page to open.
   */
  openConnections(s = this.active(), ui = this.here) { return ui.page({ name: 'connections', profile: (s && s.profile) || undefined }); }

  /** perch.sessionCount: how many Perch tabs are open, once the wait for restored tabs (and firstStart) is over. */
  async sessionCount() {
    await this.settled;
    return this.sessions.length;
  }

  /**
   * perch.openFirstTab (Agentic Works' Get started's first run, with the company file's gateway.openTabOnTalk, note
   * 821): once the wait for restored tabs is over, a Claude tab on the profile new tabs start on (lastProfile):
   * 'notReady' while that profile can't run (newTabReady); else an open Claude tab on it is shown ('revealed'),
   * wherever it is; else a new one opens on it in an editor ('opened'), whatever the default for new tabs. 'failed'
   * when none could be opened.
   */
  async openFirstTab(spec) {
    await this.settled;
    if (this.closing) return 'failed';
    const p = this.profileOf(this.lastProfile('claude').profile);
    if (!p || !this.newTabReady()) return 'notReady';
    const open = this.sessions.find((s) => s.kind === 'claude' && s.profile === p.id);
    // shown as it is, with the keyboard: nothing typed in a tab already there
    if (open) { this.focusTab(open); return 'revealed'; }
    // he clicked for no tab, and may be typing in Get started: its box has the keyboard once he comes to it
    this.addSession('claude', { profile: p.id, location: 'editor', quiet: true, ...tabFill(spec) }).focusBox = true;
    return 'opened';
  }

  /**
   * perch.openTabIfNone (Agentic Works' Get started, at its Done and its "I'm done for now"; Sean, 2026-12-29: "if
   * there's no chat tab at all, open one"): once the wait for restored tabs is over, a new empty tab in an editor, of
   * the kind kindToStart says, with the keyboard in its box ('opened'). With any tab in this window, Claude or Codex, in
   * an editor or the side bar, a shared one too (note 225), nothing is opened or shown ('there'). 'failed' once the
   * window is closing.
   */
  async openTabIfNone() {
    await this.settled;
    if (this.closing) return 'failed';
    if (this.sessions.length || (vscode.window.tabGroups?.all || []).some((g) => (g.tabs || []).some(isSharedTab))) return 'there';
    this.addSession(this.kindToStart(), { location: 'editor' });
    return 'opened';
  }

  /**
   * The kind of tab openTabIfNone opens: Claude, unless the profile a new Claude tab starts on can't run now and Codex's
   * can (as chooseFirstTab picks a first start's); where only one kind's New Tab entry shows (note 822), that one.
   */
  kindToStart() {
    const offered = this.freshKinds();
    if (offered.length === 1) return offered[0].kind;
    const claude = this.nextProfile();
    if (claude && this.claudeRuns(claude)) return 'claude';
    const codex = this.profileOf(this.lastProfile('codex').profile);
    return codex && profileReady(codex, this.profileCtx()).ok ? 'codex' : 'claude';
  }

  /**
   * Tells VS Code whether there is a gateway file, so the menus offer a tab on it only then (perch.gateway), and whether
   * it is usable, with a base URL and a token (perch.gatewayReady: Agentic Works' walkthrough ticks its gateway step on it).
   */
  syncGatewayContext(groups) {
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
    this.syncClaudeConnected(groups);
  }

  /**
   * A gateway file's key, checked with its gateway (Gateway.checkGatewayKey) once per key a window, or again ({ again }:
   * a tab was refused). Kept by file: the window's, which the contexts follow when the answer comes, and each gateway
   * profile's own. While it is asked, and after a refusal, the gateway is not ready; an answer that says nothing about
   * the key (no network, a gateway error) leaves it ready. (Sean, 2026-11-27)
   */
  checkGatewayKey(gw, { again = false, quiet = false } = {}) {
    if (!gw || !gw.ok || this.closing) return Promise.resolve();
    const file = gw.file, print = keyPrint(gw.vars), was = this.keyCheckOf(file);
    if (!again && was && was.print === print) return Promise.resolve();
    const seqs = this.keyCheckSeqs || (this.keyCheckSeqs = new Map());
    const seq = (seqs.get(file) || 0) + 1;
    seqs.set(file, seq);
    // quiet (the Connections page asking again): for a key already answered, the last answer stays until the new one comes
    if (!(quiet && was && was.print === print)) this.keyChecksByFile().set(file, { print, result: 'checking', message: '' });
    this.keysAsked().set(file, print);   // a check is out for the file's key
    // resolves once the answer is kept and the contexts follow it (perch.connectionState's fresh ask waits on it); `at` is when it came
    return Gateway.checkGatewayKey(gw.vars).then((r) => {
      if (seqs.get(file) !== seq || this.closing) return;
      this.keysAsked().delete(file);
      const k = { print, result: r.result, message: r.message, at: this.now() };
      if (typeof r.status === 'number') k.status = r.status;   // an 'unreachable' the gateway answered
      this.keyChecksByFile().set(file, k);
      this.syncGatewayContext();
    }, () => { if (seqs.get(file) === seq) this.keysAsked().delete(file); /* checkGatewayKey does not throw */ });
  }
  /** The keys a check is out for, by gateway file: the print of the key asked about (perch.connectionState asks no second). */
  keysAsked() { return this.keyAsking || (this.keyAsking = new Map()); }
  /** Each gateway file's last key check (checkGatewayKey), by the file's path. */
  keyChecksByFile() { return this.keyChecks || (this.keyChecks = new Map()); }
  /** The last check of a gateway file's key, or null. */
  keyCheckOf(file) { return this.keyChecksByFile().get(file) || null; }
  /** A gateway file whose key its gateway has just taken (checkKey, as it is saved): checked, and not asked again. */
  keyChecked(gw) { this.keyChecksByFile().set(gw.file, { print: keyPrint(gw.vars), result: 'ok', message: '', at: this.now() }); }
  /** The window's gateway file's key check, which the contexts and the Connections page follow. */
  get keyCheck() { return this.keyCheckOf(this.gatewayPath()); }
  set keyCheck(k) { this.keyChecksByFile().set(this.gatewayPath(), k); }
  /** The check of the file's key now, when it is a refusal. */
  gatewayRefusal(gw) { const k = gw && this.keyCheckOf(gw.file); return gw && gw.ok && k && k.result === 'refused' && k.print === keyPrint(gw.vars) ? k : null; }
  /** The file is usable and its key is neither refused nor still being asked about. */
  gatewayUsable(gw) { const k = gw && this.keyCheckOf(gw.file); return !!(gw && gw.ok && k && k.print === keyPrint(gw.vars) && k.result !== 'refused' && k.result !== 'checking'); }

  /**
   * Agents: Set Up a Gateway…: a form in an editor tab that writes the gateway file (Gateway.saveGateway). The page is
   * shown the file's values but the token, of which only whether there is one; a save answers with the file read back,
   * or what is wrong, shown on the page. One such tab at a time. (Sean, 2026-11-24)
   * With `getKey` (a Claude tab's Get a Key, getKeyFor), the page's Get a key is pressed for the user, as a click would:
   * at once on a page in view; a page hidden is gone (VS Code keeps none), so a new or hidden one is pressed when its
   * page is back and ready, once (this.gatewayPress).
   */
  setUpGateway(column = vscode.ViewColumn.Active, { getKey = false } = {}) {
    if (this.gatewayPanel) {
      const form = this.gatewayPanel;
      if (getKey && form.visible && !this.gatewayPress) Promise.resolve(form.webview.postMessage({ type: 'getKey' })).catch(() => { /* the page is gone */ });
      else if (getKey) this.gatewayPress = true;
      form.reveal();
      return form;
    }
    const panel = vscode.window.createWebviewPanel(GATEWAY_PANEL_TYPE, 'Set Up a Gateway', column, { enableScripts: true, localResourceRoots: [] });
    this.gatewayPanel = panel;
    this.gatewayPress = getKey;
    // its New Claude Tab button follows agenticWorks.agents.claudeTabButton, as the title bars' do (note 822)
    panel.webview.html = getGatewayFormHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource, newTab: this.tabButton('claude') });
    const post = (m) => { Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page is gone */ }); };
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        post({ type: 'state', state: this.gatewayFormState(this.gateway()) });
        if (this.gatewayPress) { this.gatewayPress = false; post({ type: 'getKey' }); }
      } else if (msg.type === 'openFile') this.openGatewayFile();
      else if (msg.type === 'newTab') { if (this.tabButton('claude')) this.stays.fromPage(() => vscode.commands.executeCommand('perch.newClaudeGateway', { own: true })).catch((e) => this.trace(`gateway form: ${(e && e.message) || e}`)); }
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
   * A Claude tab's Get a Key, under the gateway's refusal: straight to the key (Sean, 2026-12-21: Connect Claude came
   * first, and its Set Up… then the form, a page each). On the window's gateway, its form where a file would open, with
   * the company's Get a key pressed; on a gateway profile with a file of its own, Change… on that profile, whose form
   * takes the key; off the gateway (an old note's button), Connect Claude, as before. Each opens where the button was
   * pressed (`ui`).
   */
  getKeyFor(s, ui = this.here) {
    if (s && s.onWindowGateway()) return ui.page({ name: 'gatewayKey' });
    const p = s && s.onGateway() ? s.profileOf() : null;
    return ui.page(p ? { name: 'gatewayKey', profile: p.id } : { name: 'connectClaude' });
  }

  /** Where a tab that is not a chat opens: where a file would, never among the chats (column.js, note 520), as the Permissions tab does; beside them when every group holds chats. */
  fileColumn() {
    const groups = ((vscode.window.tabGroups && vscode.window.tabGroups.all) || []).map((g) => ({
      viewColumn: g.viewColumn, isActive: !!g.isActive,
      viewTypes: (g.tabs || []).map((t) => (t && t.input && typeof t.input.viewType === 'string' ? t.input.viewType : '')),
    }));
    const column = pickColumn(groups);
    return column === 'beside' ? vscode.ViewColumn.Beside : column;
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
    let form, check = null, note = '';
    if (cg) {
      if (!key) { post({ type: 'error', text: 'A key is needed.' }); return null; }
      check = await checkKey({ baseUrls: cg.baseUrls, key, requiredModel: cg.requiredModel, name: cg.name, style: 'gateway' });
      // a key the gateway takes is saved whatever models it has: the company's names it can't use become one it can
      // (Gateway.fitModels; Sean, 2026-12-03: "if [the company's] model is not available, use whatever available")
      if (!keyTaken(check)) { post({ type: 'verdict', text: check.text, canForce: false }); return null; }
      const fit = Gateway.fitModels(cg.env, check.models, { routerPrefixes: cg.routerPrefixes, requiredModel: cg.requiredModel });
      note = Gateway.fitNote(fit);
      if (note) this.trace(`gateway: ${note}`);
      form = { baseUrl: check.baseUrl, token: typed, env: fit.env };
    } else {
      form = { baseUrl: String(msg.baseUrl || '').trim(), token: typed, models: Gateway.formModels(msg.models) };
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
    if (check && keyTaken(check) && gw.ok) {
      this.keyChecked(gw);   // just checked: not asked again
      // the menu offers the models this key was just found to have, at once; none listed: the file's names, until the
      // gateway lists some
      this.seedGatewayModels(gw, check.models);
    }
    this.syncGatewayContext();
    this.keepGatewayLists();
    this.sendTabs();   // the tabs' footers and menus learn of the gateway now
    post(Object.assign({ type: 'saved', state: this.gatewayFormState(gw) }, check ? { answeredAt: check.baseUrl } : {}, note ? { note } : {}));
    for (const f of this.onGatewaySaved) { try { f(gw, { from }); } catch (e) { this.trace(`gateway saved: ${(e && e.message) || e}`); } }
    return gw;
  }

  /**
   * A gateway's file (the window's, or `p`, a profile's), made from the template when there is none, so there is
   * something to fill in. Owner-readable only.
   */
  async openGatewayFile(p = this.gatewayPath(), ui = this.here) {
    try { require('fs').accessSync(p); } catch (_) { try { Gateway.createTemplate(p); } catch (e) { ui.message({ level: 'error', text: 'Perch: could not create ' + p + '. ' + e.message }); return; } }
    await ui.page({ name: 'gatewayFile', file: p });
  }

  /**
   * Put a tab on one of today's ways (profileUpgrade.profileForWay), its vendor's: that way's profile, made if there is
   * none; '' for no profile (D4). A note's Leave the Gateway, Use Subscription, Use API / Bedrock and Use ChatGPT come
   * here. A list that can't be written is said in the tab, which stays where it was.
   */
  putOnWay(s, way) {
    if (!s || s.disposed || s.kind !== (String(way).startsWith('codex:') ? 'codex' : 'claude')) return;
    const id = way ? this.profileIdForWay(way) : '';
    if (id === null) { s.post({ kind: 'note', text: this.profileSetUpNote() }); return; }
    s.setProfile(id);
  }

  /**
   * Add a Profile (note 230): Connect Claude's panel in add mode (src/profilePanel.js). From a tab's pill (Add a
   * profile…, under tab `from`), that tab moves to the profile once it is connected (moveToAdded); from the Connections
   * page (no `from`), no tab moves (R47). The panel offers the name, then Claude's ways, then Codex's, whatever
   * `vendor` (the tab's) is. A panel open already turns to add mode, for the tab asked from now.
   * With `edit` (a profile's id), Change… (R12, R54): the same panel on that profile's way's form, its name and settings
   * filled in, the way fixed; no tab moves, and the tabs on it take the change from their next message. The company's
   * profile opens Connect Claude's own mode, which sets its key; its sign-in profile is locked (note 821): nothing
   * opens, and the output says so. A sign-in, ChatGPT and the walkthrough's show a line in place of a form. A profile
   * no longer listed is said. With `asked`, another window asks, for a tab there (asks.js): it is called once, with the
   * new profile's id, or with none when no profile came of it (ProfilePanel.waiter).
   * @param {{ from?: string, vendor?: 'claude'|'codex', edit?: string, asked?: (id?: string) => void }} o
   */
  addProfile({ from, vendor, edit, asked } = {}) {
    if (edit) {
      const p = this.profileOf(edit);
      if (!p) { this.trace(`profiles: Change… on ${edit}, which is not listed`); this.here.message({ level: 'warn', text: 'Perch: that profile is no longer listed.' }); return null; }
      if (p.company && p.way === 'signIn') { this.trace(`profiles: Change… on ${p.id}: the company's sign-in profile can't be changed (the company file sets it up)`); return null; }
      if (p.company) { this.trace(`profiles: Change… on ${p.id}: the company's, in Connect Claude`); return this.connectClaude(); }
      this.trace(`profiles: Change… on ${p.id}, ${p.vendor} on ${p.way}`);
      return this.connectClaude({ add: { from: '', edit: p.id } });
    }
    const s = from ? this.get(from) : null;
    this.trace(`profiles: Add a Profile${asked ? ', from a tab of another window' : s ? `, from ${vendor === 'codex' ? 'Codex' : 'Claude'} tab ${s.id.slice(0, 8)}` : ''}`);
    return this.connectClaude({ add: { from: s ? s.id : '' }, asked });
  }
  /**
   * Add a profile… in the page of chat `s` at `from`: the panel, where that click was. In this window it moves the tab
   * itself; one that another window added is read from the list, which that window has just written, and picked here.
   */
  async addProfileFor(s, from) {
    const ui = this.uiOf(from);
    if (ui === this.here) { this.addProfile({ from: s.id, vendor: s.kind }); return; }
    const id = await ui.page({ name: 'addProfile', vendor: s.kind });
    if (!id) return;
    this.updateProfiles((list) => list, `reading ${id}`);
    ProfilePanel.moveToAdded(this, s.id, { id }, ui);
  }

  /** Claude Code's settings file, made with an empty env block when there is none, so there is something to fill in. */
  async openSettingsFile(ui = this.here) {
    const fs = require('fs'), path = require('path');
    const p = this.meter.meter.settingsPath;
    try { fs.accessSync(p); } catch (_) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '{\n  "env": {\n  }\n}\n'); } catch (e) { ui.message({ level: 'error', text: 'Perch: could not create ' + p + '. ' + e.message }); return; } }
    await ui.page({ name: 'settingsFile', file: p });
  }

  /**
   * Offer the Codex login. "Log In" runs the browser sign-in here (`codex login`, which listens on a local port for the
   * browser's return) and opens its page on the user's machine; when remote, VS Code forwards the port, so the return
   * reaches this machine. That works for any user with a browser. "Device Code" is the terminal way, a link and a code,
   * for a ChatGPT account that allows it. Offered, and run, where the refused message was written (`ui`): one offer at
   * a time in this window, and one in each page that another window shows. One left open keeps none from the others.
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

  async codexLogin(why, ui = this.here) {
    if (this.codexOffers.has(ui)) return;
    this.codexOffers.add(ui);
    try {
      const lead = why || `Codex is not logged in on ${require('os').hostname()}.`;
      const pick = await ui.message({ level: 'warn', text: `${lead} Perch runs it with your ChatGPT login, kept in ${codexAuth.codexHome()}. Log In opens ChatGPT's sign-in page in your browser. Device Code prints a link and a one-time code in a terminal instead, which ChatGPT must allow first (Settings, Security and login, App security).`, buttons: ['Log In', 'Device Code'] });
      if (!pick) return;
      await this.codexLoginAt(ui, pick === 'Device Code');
    } finally { this.codexOffers.delete(ui); }
  }

  /** What a note's Log In and Device Code buttons do, and perch.codexLogin (Agentic Works' Connections page): with a login in
   * order, say so in the notes; else run the login, which is not waited for. */
  codexSignIn(opts, said = 'Perch: Codex is logged in.', ui = this.here) {
    if (codexAuth.loggedIn() && !this.codexLoginRefused()) { this.codexLoginDone(); ui.message({ level: 'info', text: said }); return; }
    this.codexLoginAt(ui, !!opts && opts.device === true).catch((e) => this.trace(`codex login: ${(e && e.message) || e}`));
  }

  /** codexLoginRun, in the window of the click. The notes here are told of a login that came there. */
  async codexLoginAt(ui, device) {
    await ui.page({ name: 'codexLogin', device });
    if (codexAuth.loggedIn() && !this.codexLoginRefused()) this.codexLoginDone();
  }

  /** Run the Codex login the user chose ("Log In" or "Device Code"), from the notification or from a note's button. One at
   * a time: the browser sign-in listens on a fixed port. Resolves whether it logged in; undefined when none ran (one was
   * waiting already, or it could not start). */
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
      return !!ok;
    } finally { if (closed) closed.dispose(); this.codexLoginRunning = false; this.codexLoginUrl = null; this.codexLoginTerminal = null; }
  }

  /** Codex is logged in: every login note, in every Codex tab, says so in place of its buttons, and so in what is replayed. */
  codexLoginDone() {
    this.signalConnection();
    const text = `Logged in on ${require('os').hostname()} at ${timeOfDay()}: send the message again.`;
    for (const s of this.sessions) {
      if (s.kind !== 'codex') continue;
      let had = false;
      for (const h of s.history) if (h.kind === 'note' && h.nid === 'codexLogin' && h.actions) { delete h.actions; h.done = text; had = true; }
      if (had) this.sendEvent(s.id, { kind: 'noteDone', nid: 'codexLogin', text });
    }
  }

  /**
   * Puts text in a tab's box: 'insert' at the caret (dictation), 'append' at the end, replacing nothing (another
   * extension's prompt), 'line', on a line of its own (onALine), or 'fill', in place of what is there. The box is that
   * of the page that `by` names (byOf) while that is there, else the chat's own page's. `back`: the numbers there of
   * the messages that come back with the text, for what that page has kept of them: one with no words has its number
   * alone. It is there for all that comes back, `[]` where none is that page's: such words take the place of nothing
   * that is chosen in the box, and leave the keyboard where it is. Any others he asked for: they bring it to the box.
   */
  deliver(sid, text, kind = 'insert', { by, back } = {}) {
    const s = this.get(sid), to = this.writerOf(by, sid);
    if (!s || !(text || (back && back.length)) || this.sendTo(to, sid, { kind, text, ...(back ? { back } : {}) })) return;
    const box = this.boxOf(to, s);   // no page there yet: kept for it, until its replay
    if (!back) box.focusBox = true;
    if (kind === 'fill') box.prefill = text;
    else box.prefill = kind === 'line' ? onALine(box.prefill, text) : (box.prefill ? box.prefill.replace(/\s*$/, ' ') : '') + text;
  }

  /**
   * For other extensions (perch.insertText): put a prompt at the end of the active tab's box and show that tab, without
   * sending it. The page spaces it after a live draft and replaces nothing typed; a missing page gets it as prefill.
   * With a tab on another window's chat used last, it is for that tab (sharedTabs.js), and no other gets it: false
   * where nothing reaches that chat.
   */
  insertText(text) {
    if (typeof text !== 'string' || !text) return false;
    const took = this.others.tabs.insert(text); if (took !== undefined) return took;
    const s = this.active(); if (!s) return false;
    this.deliver(s.id, text, 'append');
    this.activate(s.id);
    if (s.location === 'sidebar' && this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true);
    return true;
  }

  /**
   * For kestrel (perch.notePrMerged): a PR was merged. The merge is kept for the Claude Code session that made it, and
   * the next message there takes it along, whenever that goes and from whichever window (Session.dispatch). Nothing
   * runs for it, and nobody is asked for anything. A chat open here on that session says so at once.
   * @returns {Promise<{ result: 'tab'|'kept'|'duplicate'|'none'|'failed', sessionId?: string }>}  `tab`: kept, for a
   *   chat that is open here; `kept`: for one that isn't; `duplicate`: another window has kept it; `failed`: it can't
   *   be kept
   */
  async notePrMerged(url) {
    const pr = PrSessions.parsePrUrl(url); if (!pr) return { result: 'none' };
    const merge = { url, at: this.now() }, said = (line) => this.trace(`notePrMerged ${pr.ref}: ${line}`);
    let hit = null;
    try { hit = await this.searchPr(url); } catch (e) { said(`the search failed: ${e.message}`); }
    if (!hit) return { result: 'none' };
    const sessionId = hit.id, name = sessionId.slice(0, 8), s = this.owner('claude', sessionId);
    if (s) s.sayMerged(merge);
    // every window on this machine may hear of the same merge (kestrel sees a PR merged on GitHub leave each window's
    // list): the first to claim it keeps it, the rest stand aside
    const claim = this.claimMerge(url);
    if (claim === null) { said('already noted from another window'); return { result: 'duplicate', sessionId }; }
    if (!MergeNotes.keep(this.mergesDir(), sessionId, merge, (why) => said(`it can't be kept for session ${name}: ${why}`))) {
      if (claim) { try { require('fs').unlinkSync(claim); } catch (_) { /* gone already */ } }   // any window may note it yet
      if (s) s.tellMerged(merge);
      return { result: 'failed', sessionId };
    }
    said(`kept for session ${name}`);
    if (s) return { result: 'tab', sessionId };
    let title = '';
    try { title = (await titleOf('claude', sessionId, { dir: hit.cwd }) || {}).title; } catch (_) { /* untitled: its id */ }
    vscode.window.setStatusBarMessage(`Noted the merge of ${pr.ref} for "${title || name}"`, 4000);
    return { result: 'kept', sessionId };
  }

  /**
   * This machine's claim on noting a merge: a file per PR in `agentic-works/noted-merges/`, next to Claude Code's projects
   * folder, created only if absent. Returns its path, null when another window already claimed it (an older version's
   * window too: its file is looked for in the folder it keeps, and left there), or '' when claims can't be written (then:
   * no dedupe).
   */
  claimMerge(url) {
    const fs = require('fs'), path = require('path');
    const name = require('crypto').createHash('sha256').update(url).digest('hex').slice(0, 24);
    if (fs.existsSync(path.join(this.oldRecordsDir('notedMerges'), name))) return null;
    const dir = this.notedDir();
    const file = path.join(dir, name);
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, url + '\n', { flag: 'wx' }); return file; }
    catch (e) { return e && e.code === 'EEXIST' ? null : ''; }
  }

  /** Claude Code's projects folder, where its sessions are recorded. */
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
   * Open in another window (note 225), that one's chat is shown here; or, where it can't be, he is asked first whether
   * it is to be opened here too, and 'tab' says so too when it isn't: nothing more is to open.
   * @param {{ url: string, session?: string, cwd?: string, transcript?: string }} spec
   * @returns {Promise<'tab'|'resumed'|'none'>}
   */
  async openPrSession(spec) {
    const o = spec && typeof spec === 'object' ? spec : {};
    const label = (PrSessions.parsePrUrl(o.url) || {}).ref || String(o.url);
    try {
      const found = await this.prChat(o);
      if (!found) return 'none';
      let shown = await this.showSession(found.id, found.dir);
      if (shown.there && !shown.there.can) {
        const yes = await agrees(this.here, shown.there.said);
        if (!yes) { this.trace(`openPrSession ${label}: session ${found.id.slice(0, 8)} is open in ${shown.there.said}, and wasn't to be opened here too`); return 'tab'; }
        shown = await this.showSession(found.id, found.dir, { anyway: true });
      }
      const { there, s, made, gone } = shown;
      // fill: a prompt for that chat (a reason link in kestrel), at the end of its box, never sent
      const fill = typeof o.fill === 'string' && o.fill ? o.fill : '';
      if (there) { this.others.open(there.pid, there.sid, { fill, how: 'append' }); this.trace(`openPrSession ${label}: shown the chat of ${there.said} with session ${found.id.slice(0, 8)}`); return 'tab'; }
      this.focusTab(s);
      if (fill) this.deliver(s.id, fill, 'append');
      if (!made) { this.trace(`openPrSession ${label}: shown tab ${s.id.slice(0, 8)} "${s.title}" for session ${found.id.slice(0, 8)}`); return 'tab'; }
      this.trace(`openPrSession ${label}: resumed session ${found.id.slice(0, 8)} in a new tab, in ${s.workdir()}${gone ? ` (${found.dir} is gone)` : ''}`);
      return 'resumed';
    } catch (e) { this.trace(`openPrSession ${label}: failed: ${(e && e.message) || e}`); return 'none'; }
  }

  /**
   * The Claude session on this machine that made a PR, and its own folder ('' when not known): `o.session` (the PR's
   * own pr-origin record) when its record is here, else the one findPrSession finds. Null when there is none. `by`
   * says which it was, for the output channel. `o.cwd`, where the PR was made, is taken only when the session's
   * record names no folder.
   * @param {{ url: string, session?: string, cwd?: string, transcript?: string }} o
   * @returns {Promise<{ id: string, dir: string, by: string } | null>}
   */
  async prChat(o) {
    const file = PrSessions.sessionFile(o.session, { root: this.claudeProjects(), given: o.transcript });
    if (file) return { id: o.session, dir: await PrSessions.recordedCwd(file) || (typeof o.cwd === 'string' ? o.cwd : ''), by: "the PR's own record" };
    const hit = await this.findPrSession(o.url);
    // kept from an earlier search: its record may have gone since
    if (!hit || !require('fs').existsSync(hit.transcript)) return null;
    return { id: hit.session, dir: await PrSessions.recordedCwd(hit.transcript), by: hit.created ? 'the call that made it' : "Claude Code's link" };
  }

  /**
   * A Claude session's tab (sessionTab), a new one under the name that its record has. Or, with none made, `there`: the
   * other window that has it open (leadsTo). `anyway`: he has said yes to a second agent on it, so only one whose chat
   * can be shown here stands in the way of that tab.
   * @returns {Promise<{ s: Session, made: boolean, gone: boolean } | { there: object }>}
   */
  async showSession(id, dir, { anyway = false } = {}) {
    let title = '';
    if (!this.owner('claude', id)) { try { const t = await titleOf('claude', id, { dir: isFolder(dir) ? dir : cwd() }); title = (t && t.title) || ''; } catch (_) { /* untitled: its id */ } }
    // asked again after every wait: a tab may have opened on it meanwhile (a second click), and two must not write one record
    const there = this.leadsTo({ kind: 'claude', id });
    if (there && (there.can || !anyway)) return { there };
    const shown = this.sessionTab('claude', id, { title, dir });
    if (there) shown.s.runAnyway();
    return shown;
  }
  /**
   * The chat of another window that a click on a conversation leads to, as OtherWindows.where gives it: null where a
   * tab of this window's own has it, or nobody. One with a tab here comes first, whatever has become of its window: the
   * tab says that.
   */
  leadsTo({ kind, id }) {
    if (this.owner(kind, id)) return null;
    const tab = this.others.tabs.all().find(({ record: r }) => r.kind === kind && r.conversation === id);
    return tab ? { pid: tab.record.pid, sid: tab.sid, said: windowSaid(tab.record), can: true } : this.others.where({ kind, id });
  }
  /**
   * A session's tab: the open one, left as it is, else a new tab, as `o` says (addSession), resuming it in `dir`, its own
   * folder (Claude Code keeps sessions per project folder). A folder no longer here: the window's, and the tab says so.
   * Nothing is sent.
   * @returns {{ s: Session, made: boolean, gone: boolean }}
   */
  sessionTab(kind, id, { dir, ...o }) {
    const open = this.owner(kind, id);
    if (open) return { s: open, made: false, gone: false };
    const gone = !!dir && !isFolder(dir);
    const s = this.addSession(kind, { ...o, resume: id, dir: !gone && dir && dir !== cwd() ? dir : undefined, note: gone ? `this chat ran in ${dir}, which isn't on this machine now` : undefined });
    return { s, made: true, gone };
  }

  /**
   * For the other parts' Open chat (perch.openItemChat, note 224): the one Claude chat for an item (a ticket, a PR, a Teams
   * chat), shown with nothing sent. The chat is the item's record's session while its transcript is here (or its tab is
   * open); else, for a PR, the session that made it, which is recorded; else this window's tab made for the item and
   * still waiting for its first message; else a new chat, in `dir` (the window's folder when not given), named `name`,
   * its box empty, nothing sent, and `about` (a sentence naming the item) kept to go ahead of its first message, as
   * the tab's records do; recorded when that message's turn gives it a session id. A PR said to be another's (`pr.mine`
   * false) no chat here made: none is looked for, and a record naming one that only mentioned it goes (onlyMentioned).
   * A chat of another window of this machine is shown here, in a tab on that window's chat (note 225): the one that is
   * open there for the item, also while it waits for its first message, unless a tab of this window's own is the item's
   * chat; and else one that has the item's session. What is on record here stays. Where that window's chats can't be
   * shown here, it is only named (`window`). A chat being made, here or elsewhere, is not made twice.
   * `inFront` names the tab shown when it was in front already, so the page he clicked on can say so. `fill` (a Teams
   * message's Ask: a line naming the message) goes in the box of the chat shown here, on a line of its own after what
   * he has typed there, never sent; `filled` says it went in, so the part can put it elsewhere when it did not (a chat
   * that is only named).
   * `tldr` (note 630: the conversation's TL;DR made ahead; one that ItemLines.valid refuses is none) is drawn at the
   * end of the chat shown here, in a Claude tab not in a turn, as his message "TL;DR" labelled with what was read and
   * the lines as its answer (showTldr); a new chat given one has nothing in its box but `fill`. Nothing of it is sent:
   * it goes with his next message, after `about`, as a marked block (send), and newer lines drawn before then take its
   * place. Never throws: bad input or a failure is 'none', the failure written to the output channel.
   * @param {{ key: string, name: string, tooltip?: string, about?: string, fill?: string, tldr?: { lines: string[], count: number, unit: 'message'|'email', to: string, at: string }, dir?: string, pr?: { url: string, mine?: boolean, session?: string, cwd?: string, transcript?: string } }} spec
   * @returns {Promise<{ result: 'opened'|'created'|'elsewhere'|'pending'|'none', window?: string, inFront?: string, filled?: true }>}
   */
  async openItemChat(spec) {
    const o = spec && typeof spec === 'object' ? spec : {};
    const text = (x) => (typeof x === 'string' && x.trim() ? x : '');
    const key = text(o.key), name = text(o.name), about = text(o.about), fill = text(o.fill), tip = typeof o.tooltip === 'string' ? o.tooltip : '';
    const tldr = ItemLines.valid(o.tldr);
    if (!key || !name) { this.trace(`openItemChat: nothing opened, the request has no ${!key ? 'key' : 'name'}`); return { result: 'none' }; }
    // one refused is said to be, by the item's key: nothing of what it says goes to the output channel
    if (o.tldr != null && !tldr) this.trace(`openItemChat ${key}: the TL;DR given is not a valid one; none is drawn`);
    try {
      const recs = ItemChats.records(this.context.globalState);
      let id = null, dir = '';
      const pr = o.pr && typeof o.pr === 'object' && typeof o.pr.url === 'string' ? o.pr : null, others = !!pr && pr.mine === false;
      let rec = recs.get(key);
      if (typeof rec?.session !== 'string') rec = null;
      if (rec && others && await this.onlyMentioned(rec, { url: pr.url, name })) {
        this.trace(`openItemChat ${key}: session ${rec.session.slice(0, 8)} only mentioned the PR; a new chat is made`);
        // its tab here lets the PR go now, and one in another window at its next turn (itemSession)
        const t = this.owner('claude', rec.session);
        if (t && t.itemKey === key) { this.letItemGo(t, 'it only mentioned the PR'); this.persist(); this.sendTabs(); }
        await this.keepRecord(key, () => recs.refuse(key, rec.session));
        rec = null;
      }
      // one that runs in another window, before a closed one of this window's: an item has one chat
      const there = (rec && this.owner('claude', rec.session)) || this.waitingFor(key) ? null : this.itemThere(key, recs);
      if (there) return this.showItemThere(key, there, { fill, tldr });
      if (rec) {
        const at = await this.sessionWhere(rec.session, rec.dir);
        if (at.there) return this.showItemThere(key, at.there, { fill, tldr });
        if (at.id) ({ id, dir } = at);
        else { this.trace(`openItemChat ${key}: session ${rec.session.slice(0, 8)} is not on this machine now; a new chat is made`); await this.keepRecord(key, () => recs.drop(key)); }
      }
      if (!id && pr && !others) {
        const found = await this.prChat(pr);
        if (found) {
          id = found.id; dir = found.dir;
          this.trace(`openItemChat ${key}: session ${id.slice(0, 8)} is the PR's, by ${found.by}`);
          if (!this.leadsTo({ kind: 'claude', id })?.can) await this.keepRecord(key, () => recs.put(key, { session: id, dir, title: name, at: Date.now() }));
        }
      }
      if (id) return await this.openItemSession({ key, tip, id, dir, recs, fill, tldr });
      return await this.makeItemChat({ key, name, tip, about, fill, dir: typeof o.dir === 'string' && o.dir ? o.dir : '', recs, tldr });
    } catch (e) { this.trace(`openItemChat ${key}: failed: ${(e && e.message) || e}`); return { result: 'none' }; }
  }

  /**
   * Whether the chat a PR's record names had only mentioned it: until 1.1.60 the first chat to mention a PR was taken for
   * the one that made it, another's PR too, and a record doesn't say how it came to be. The PR's own chat has the PR's name
   * (`name`) in its tab here, or began with its record, as one made for the PR does, or its transcript shows it to be the
   * PR's (isPrsChat). A chat whose transcript can't be read is left alone.
   */
  async onlyMentioned(rec, { url, name }) {
    const t = this.owner('claude', rec.session);
    if (t && t.title === name) return false;
    const file = PrSessions.sessionFile(rec.session, { root: this.claudeProjects() });
    const began = file ? await PrSessions.sessionBegan(file) : null;
    if (began === null || !(Math.abs(rec.at - began) > PR_CHAT_BEGAN_MS)) return false;
    try { return !(await PrSessions.isPrsChat(file, { url, name })); } catch (_) { return false; }
  }

  /**
   * Where an item's session is: { there }, the other window that has it open (leadsTo); { id, dir } when its tab is
   * here or its transcript is; {} when neither. Its tab open here or elsewhere counts as much as its transcript: the
   * transcript may not be written yet. `dir` is its own folder, by the transcript: up to 1.1.60 a PR's chat was
   * recorded with the one the PR was made in. With its own gone, it is the recorded one (`recDir`), where the chat has
   * gone on since (openItemSession).
   */
  async sessionWhere(session, recDir) {
    const here = this.owner('claude', session), there = this.leadsTo({ kind: 'claude', id: session });
    if (there) return { there };
    const file = here ? '' : PrSessions.sessionFile(session, { root: this.claudeProjects() });
    if (!file && !here) return {};
    const own = file ? await PrSessions.recordedCwd(file) : '';
    return { id: session, dir: [own, recDir].find(isFolder) || own || recDir || '' };
  }

  /**
   * openItemChat's session on record: its tab, or one resuming it, shown with nothing sent, mid-turn or gone on to
   * Codex as much as idle, `fill` on a line of its own in its box, `tldr` drawn at its end (showTldr); or the other
   * window's that has it open (showItemThere). In a new tab resuming it, the transcript, read once the tab is made,
   * goes in ahead of it (loadPast).
   */
  async openItemSession({ key, tip, id, dir, recs, fill, tldr }) {
    let s = this.owner('claude', id);
    const was = s ? `for session ${id.slice(0, 8)}` : '';
    if (!s) {
      const shown = await this.showSession(id, dir);
      if (shown.there) return this.showItemThere(key, shown.there, { fill, tldr });
      s = shown.s;
      // its folder gone or never known: the record takes the one it runs in now, so the note shows once
      if (shown.made && (shown.gone || !dir)) await this.keepRecord(key, () => recs.put(key, Object.assign({}, recs.get(key), { dir: s.workdir() })));
      if (shown.made) this.trace(`openItemChat ${key}: resumed session ${id.slice(0, 8)} in a new tab, in ${s.workdir()}${shown.gone ? ` (${dir} is gone)` : ''}`);
    }
    s.itemKey = key; if (tip) s.tip = tip;
    return this.showItemTab(s, { fill, tldr, was });
  }

  /**
   * An item's tab, shown: `fill` on a line of its own in its box, `tldr` drawn at its end. For a tab that was here before
   * the click (`was`: what it is, for the output channel), the answer's `inFront` is its name when it was in front already:
   * showing it changes little he can see, so the page he clicked on says so.
   */
  showItemTab(s, { fill, tldr, was }) {
    const inFront = !!was && this.isVisible(s);
    if (was) this.trace(`openItemChat ${s.itemKey}: shown tab ${s.id.slice(0, 8)} "${s.title}" ${was}${inFront ? ', in front already' : ''}`);
    this.persist(); this.sendTabs();
    this.focusTab(s);
    this.showTldr(s, tldr);
    if (fill) this.deliver(s.id, fill, 'line');
    return Object.assign({ result: 'opened' }, inFront ? { inFront: s.title } : {}, fill ? { filled: true } : {});
  }

  /**
   * An item's chat that another window has (`there`, as leadsTo gives it), shown here in a tab of this window, as
   * showItemTab does with one of its own. That window draws the `tldr`, so it is in the chat in both. This one keeps no
   * record of it: what it has on record of the item stays, for when that window has gone. Where its chats can't be
   * shown here, nothing is done, and the answer names it.
   */
  showItemThere(key, { pid, sid, said, window, can }, { fill, tldr }) {
    if (!can) { this.trace(`openItemChat ${key}: its chat is open in ${said}`); return { result: 'elsewhere', window }; }
    const tab = this.others.tabs.get(sid), inFront = !!tab?.panel.visible;
    this.others.open(pid, sid, { fill });
    const drawn = !tldr || this.others.office(pid)?.send({ t: 'do', chat: sid, run: 'tldr', args: { tldr } });
    this.trace(`openItemChat ${key}: shown the chat of ${said}${inFront ? ', in front already' : ''}${drawn ? '' : '; the TL;DR given is not drawn, as nothing reaches that window'}`);
    return { result: 'opened', ...(inFront ? { inFront: tab.record.title } : {}), ...(fill ? { filled: true } : {}) };
  }

  /** The tab of this window that was made for an item and waits for its first message, if there is one. */
  waitingFor(key) { return this.sessions.find((x) => x.itemKey === key && x.itemWaiting); }
  /** The chat that a joined window has for an item (OtherWindows.whereItem), or null: not one that this window has
   *  found not to be the item's, by its records, `recs`. */
  itemThere(key, recs) {
    return this.others.whereItem(key, ({ conversations }) => conversations.some((c) => recs.refused(key, c.replace('claude:', ''))));
  }

  /**
   * openItemChat's new chat: claimed, so a second click, from any window, shows the one being made instead. It waits for
   * its first message with its box empty, or `fill` in it, and a `tldr` it is given drawn. A click on the item meanwhile
   * shows it, however long it waits (its claim is written again every minute, keepClaims, and taken again after a
   * reload, restore), and draws newer lines, its box left as it is but for a `fill`.
   */
  async makeItemChat({ key, name, tip, about, fill, dir, recs, tldr }) {
    const waiting = this.waitingFor(key);
    if (waiting) {
      if (tip) waiting.tip = tip;
      return this.showItemTab(waiting, { fill, tldr, was: 'waiting for its first message' });
    }
    const c = this.claimItem(key, { pid: process.pid, window: this.windowName() });
    if (c.found) {
      // made a moment ago, here or in another window whose record has not reached this one yet: that chat, not another
      const at = await this.sessionWhere(c.found.session, '');
      if (at.there) return this.showItemThere(key, at.there, { fill, tldr });
      if (!at.id) return { result: 'pending', window: c.found.window };   // its transcript not written yet, nor its tab listed
      if (!recs.get(key)) await this.keepRecord(key, () => recs.put(key, { session: at.id, dir: at.dir, title: name, at: Date.now() }));
      return await this.openItemSession({ key, tip, id: at.id, dir: at.dir, recs, fill, tldr });
    }
    if (c.held) {
      const mine = c.held.pid === process.pid && this.sessions.find((x) => x.itemKey === key && x.claimFile);   // not a tab whose first turn failed
      if (!mine) return { result: 'pending', window: c.held.window };
      this.focusTab(mine);
      this.showTldr(mine, tldr);   // its first turn running, as a rule: nothing drawn then
      if (!fill) return { result: 'pending', window: c.held.window };
      this.deliver(mine.id, fill, 'line');   // its first message sent, its turn running: the box is free
      return { result: 'pending', window: c.held.window, filled: true };
    }
    const s = this.addSession('claude', { dir: dir && dir !== cwd() ? dir : undefined });
    s.itemKey = key; s.tip = tip; s.claimFile = c.file;
    try { await this.setTitle(s, name); }   // written into Claude Code's record when the first turn ends
    catch (e) { ItemChats.release(c.file); s.claimFile = ''; s.itemKey = ''; s.tip = ''; throw e; }   // no chat made for it: a plain tab, and the next click tries again
    // its box empty for the user to type in (Sean, 2026-12-22; it held TL;DR before), and the sentence naming the item
    // kept to go ahead of the first message, unseen in the transcript as a record's sentence is (send): the chat knows
    // its item whatever is in front then
    s.itemWaiting = true;
    if (about) s.records.push(about);
    this.persist();
    this.focusTab(s);
    this.showTldr(s, tldr);   // a TL;DR made ahead (note 630) is drawn; a message's line goes in its box
    if (fill) this.deliver(s.id, fill, 'fill');
    const said = tldr ? (fill ? 'the line it was given in its box, the TL;DR drawn' : 'the TL;DR drawn') : (fill ? 'the line it was given in its box' : 'its box empty');
    this.trace(`openItemChat ${key}: a new chat "${s.title}" in ${s.workdir()}, ${said}`);
    return fill ? { result: 'created', filled: true } : { result: 'created' };
  }

  /**
   * A TL;DR made ahead (note 630), drawn at the end of a chat Ask shows: his message "TL;DR", labelled with what was
   * read, and the lines as its answer. Nothing is sent: it goes with his next message (send), and newer lines drawn
   * before then take its place (post). Only in a Claude tab not in a turn: a busy tab is shown as it is, what it
   * carries left as it was, and the output channel says why none is drawn, naming the item and nothing of the TL;DR.
   */
  showTldr(s, tldr) {
    if (!tldr) return;
    const not = s.kind !== 'claude' ? 'the tab is a Codex one' : s.busy ? 'the chat is in a turn' : '';
    if (not) { this.trace(`openItemChat ${s.itemKey}: the TL;DR given is not drawn, as ${not}`); return; }
    s.tldr = tldr; s.tldrSent = false;
    s.post({ kind: 'tldr', lines: tldr.lines, label: ItemLines.labelOf(tldr) });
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
    if (!s.itemKey || !s.agentSessionId) return;
    // a tab being made for its item whose first message went to Codex (switched before it was sent): Open chat makes
    // Claude chats, so the tab lets the item go and its claim goes; the next click makes the item's chat
    if (s.kind !== 'claude') {
      if (s.claimFile) { ItemChats.release(s.claimFile); s.claimFile = ''; this.letItemGo(s, 'its first message went to Codex'); }
      return;
    }
    const key = s.itemKey, session = s.agentSessionId, file = s.claimFile;
    s.claimFile = '';
    const recs = ItemChats.records(this.context.globalState);
    // found not to be the item's chat, by a click in another window (openItemChat)
    if (recs.refused(key, session)) { this.letItemGo(s, 'it only mentioned the PR'); return; }
    if (!recs.get(key)) await this.keepRecord(key, () => recs.put(key, { session, dir: s.workdir(), title: s.title, at: Date.now() }));
    if (!file) return;
    if (this.closing) { ItemChats.release(file); return; }   // the window went while the record was written
    ItemChats.settleClaim(file, { key, pid: process.pid, window: this.windowName(), session });
    const t = setTimeout(() => { this.settledClaims.delete(file); ItemChats.release(file); }, ItemChats.SETTLED_CLAIM_MS);
    if (t.unref) t.unref();
    this.settledClaims.set(file, t);
  }

  /**
   * A plain Claude tab's first turn is over, and it read an item's copy (note 224, "A tab that read an item"): the file in
   * front if it was read, else the first one read. The tab takes the item's name, unless the user named it; and, if the
   * item has no chat yet, here or in a joined window (itemThere), it becomes the item's chat. The parts say what a file
   * is (chirp/jay/gannet.itemChatOfFile).
   */
  async itemFromReads(s, { reads, front }) {
    const done = () => s.kind !== 'claude' || s.itemKey || s.named || !s.agentSessionId || s.disposed;
    if (done()) return;
    const files = front && reads.includes(front) ? [front, ...reads.filter((f) => f !== front)] : reads;
    let spec = null;
    for (const file of files) {
      const answers = [];
      for (const cmd of ['chirp.itemChatOfFile', 'jay.itemChatOfFile', 'gannet.itemChatOfFile']) {
        try { answers.push(await vscode.commands.executeCommand(cmd, file)); } catch (_) { /* that part is off, or the file is not its */ }
      }
      spec = answers.find((a) => a && typeof a.key === 'string' && a.key && typeof a.name === 'string' && a.name) || null;
      if (spec) break;
    }
    if (!spec || done()) return;
    const key = spec.key;
    await this.setTitle(s, spec.name);
    const recs = ItemChats.records(this.context.globalState), there = this.itemThere(key, recs);
    let why = '';
    if (recs.get(key)) why = 'the item has a chat';
    else if (there) why = `its chat is open in ${there.said}`;
    else if (spec.pr && typeof spec.pr === 'object' && typeof spec.pr.url === 'string' && await this.prChat(spec.pr)) why = 'the PR has the chat that made it';
    else {
      const c = this.claimItem(key, { pid: process.pid, window: this.windowName() });
      if (!c.file) why = 'another chat is being made for it';
      else {
        try { await this.keepRecord(key, () => recs.put(key, { session: s.agentSessionId, dir: s.workdir(), title: s.title, at: Date.now() })); }
        finally { ItemChats.release(c.file); }
        s.itemKey = key; s.tip = typeof spec.tooltip === 'string' ? spec.tooltip : '';
      }
    }
    this.persist(); this.sendTabs();
    this.trace(`item from reads ${key}: "${s.title}"${why ? `, the name only (${why})` : ', now its chat'}`);
  }

  /**
   * A tab's session went on in a copy, which has answered (note 230), or /clear started another one (note 232): every item
   * whose chat was the old session has the new one as its chat, so it reopens there once the tab has closed. A record that
   * can't be written is said in the output.
   */
  async itemsCopied(from, to, how = 'a copy of') {
    try { for (const key of await ItemChats.records(this.context.globalState).moveSession(from, to)) this.trace(`openItemChat ${key}: the chat goes on in session ${to.slice(0, 8)}, ${how} ${from.slice(0, 8)}`); }
    catch (e) { this.trace(`openItemChat: the chats of session ${from.slice(0, 8)} could not be moved to session ${to.slice(0, 8)}, ${how} it: ${(e && e.message) || e}`); }
  }

  /**
   * The claims of this window's tabs still waiting for their first message, held again with the open-tabs list every
   * minute (publishOpen, holdClaim): left as they were, they would go stale after ten minutes, and another window would
   * make the item a second chat. Saved and redrawn when a tab has let its item go.
   */
  keepClaims() {
    let gone = false;
    for (const s of this.sessions) if (s.itemWaiting && !this.holdClaim(s)) gone = true;
    if (gone) { this.persist(); this.sendTabs(); }
  }

  /**
   * A tab waiting for its item's first message holds the item's claim, so that another window's click names this window
   * rather than making a second chat: the claim written again (keepClaim), or taken again when it is gone or stale. A tab
   * whose item has had its chat recorded since, or whose claim another window holds now or has made the chat with, lets
   * the item go (letItemGo): the item keeps one chat. A claim that can't be read or written now is tried again in a
   * minute. A tab whose chat another window goes on with (Session.yields) holds none, so that a click on the item makes
   * its chat anew. Returns whether the tab still waits for its item.
   */
  holdClaim(s) {
    const at = { key: s.itemKey, pid: process.pid, window: this.windowName() };
    if (ItemChats.records(this.context.globalState).get(s.itemKey)) {
      ItemChats.release(s.claimFile); s.claimFile = '';
      this.letItemGo(s, 'its chat has been recorded since'); return false;
    }
    if (s.yielded) return true;
    if (s.claimFile && ItemChats.keepClaim(s.claimFile, at)) return true;
    const c = this.claimItem(s.itemKey, at);
    if (c.file) { s.claimFile = c.file; return true; }
    if (c.found || (c.held && c.held.pid && c.held.pid !== process.pid)) {
      s.claimFile = '';   // another window's now: not this one's to remove
      this.letItemGo(s, `the ${(c.found || c.held).window || 'other'} window has made its chat`); return false;
    }
    return true;   // its own still, or whose can't be told now: the next minute tries again
  }

  /**
   * A tab that was an item's chat, or made to be, is it no more (holdClaim, itemSession, openItemChat): from here on it is
   * a plain tab, keeping what it holds for its first message, the sentence naming the item too. The caller has dealt with
   * its claim.
   */
  letItemGo(s, why) {
    this.trace(`openItemChat ${s.itemKey}: tab "${s.title}" is its chat no more: ${why}`);
    s.itemKey = ''; s.tip = ''; s.itemWaiting = false;
  }

  /** Every claim this window holds, given back: its tabs' still being made, and the ones naming a session. */
  releaseClaims() {
    for (const s of this.sessions) { ItemChats.release(s.claimFile); s.claimFile = ''; }
    for (const [file, t] of this.settledClaims) { clearTimeout(t); ItemChats.release(file); }
    this.settledClaims.clear();
  }

  /**
   * In `agentic-works/`, beside Claude Code's projects folder: the claims on items' new chats (`item-claims`), those on
   * the conversations that agents run on (`chat-claims`), each window's list of open sessions (`open-tabs`), the merges
   * noted (`noted-merges`) and those of them that a chat is still to be told of (`merges-to-tell`).
   */
  recordsDir() { const path = require('path'); return path.join(path.dirname(this.claudeProjects()), 'agentic-works'); }
  claimsDir() { return require('path').join(this.recordsDir(), 'item-claims'); }
  chatClaimsDir() { return require('path').join(this.recordsDir(), 'chat-claims'); }
  openTabsDir() { return require('path').join(this.recordsDir(), 'open-tabs'); }
  notedDir() { return require('path').join(this.recordsDir(), 'noted-merges'); }
  mergesDir() { return require('path').join(this.recordsDir(), 'merges-to-tell'); }
  /** The merges that any window has kept for the conversations of chat `s`, this one's alone to tell from now on
   *  (mergeNotes.js). None is kept for a thread of Codex's. */
  takeMerges(s) {
    return MergeNotes.take(this.mergesDir(), s.conversations().map((c) => c.slice(c.indexOf(':') + 1)), (why) => this.trace(`the merges kept for tab ${s.id.slice(0, 8)}: ${why}`));
  }
  /** An older version's folder for a kind of record (ItemChats.OLD_RECORD_NAMES): read, never written or removed. */
  oldRecordsDir(kind) { const path = require('path'); return path.join(path.dirname(this.claudeProjects()), ItemChats.OLD_RECORD_NAMES[kind]); }
  /**
   * Another window that has a session open, or a tab, by its id, as it wrote of itself in this version's list or an
   * older version's (ItemChats.openElsewhere), else null. With `older`, only one whose version claims no conversations.
   */
  openElsewhere(id, { older } = {}) {
    return ItemChats.openElsewhere(this.openTabsDir(), id, { pid: process.pid, older })
      || ItemChats.openElsewhere(this.oldRecordsDir('openTabs'), id, { pid: process.pid, keep: true });
  }
  /** All of them, each with what it has open (ItemChats.openWindows). */
  openWindows() {
    return [...ItemChats.openWindows(this.openTabsDir(), { pid: process.pid }), ...ItemChats.openWindows(this.oldRecordsDir('openTabs'), { pid: process.pid, keep: true })];
  }
  /**
   * An agent is to run on the conversation of chat `s`, or to get a message there: the window claims it (note 225,
   * "Never two agents on one conversation"). Null once it may; else the window that has it, as heldBy says it. A chat
   * that has no conversation yet needs no claim: it gets that with its first turn (Session.post, `session`). Until the
   * window had this claim another may have written there (lastRead.js).
   *
   * One that a window of an older version has open counts as claimed, as that one claims nothing; but not while
   * something runs here, as it can have been opened there since. Where he has said that an agent may run here too
   * (`anyway`), no other window stands in its way.
   */
  claimChat(s) {
    const { id: sid, kind, agentSessionId: id, lastRead, anyway } = s;
    if (!id) return null;
    const older = anyway || iconWorking(s) ? null : this.openElsewhere(id, { older: true });
    if (older) return this.heldBy(this.chatClaims.holder(kind, id) || older);
    const { ours, had, by } = this.chatClaims.take({ kind, id, sid });
    if (ours && !had && lastRead) lastRead.unsure = true;
    return ours || anyway ? null : this.heldBy(by);
  }
  /** Whether it has that already, as far as it knows. */
  hasClaim({ kind, agentSessionId: id }) { return this.chatClaims.has(kind, id); }
  /**
   * The other window that has the conversation of chat `s`, or waits with the chat (Session.takeIt); or null:
   * { said, pid, sid, can }. `said` is its name as the user is told it, `sid` its chat there, '' where that isn't
   * known, and `can` whether that can be shown here; `pid` is 0 where nobody can tell whose the claim is.
   */
  heldElsewhere(s) {
    const { kind, agentSessionId: id } = s;
    return this.heldBy(this.others.waiting(s) || this.chatClaims.holder(kind, id) || this.openElsewhere(id, { older: true }));
  }
  heldBy(by) {
    if (!by) return null;
    const { pid, sid = '' } = by;
    return { said: pid ? windowSaid(by) : 'another window', pid, sid, can: !!sid && !!this.others.office(pid)?.same };
  }
  /** ItemChats.claim, after asking an older version's claims: a window of that version making the item's chat holds it. */
  claimItem(key, at) {
    return ItemChats.heldIn(this.oldRecordsDir('claims'), key, {}) || ItemChats.claim(this.claimsDir(), key, at);
  }
  /**
   * What Open chat calls this window: its workspace's name, else its folder's. VS Code's own name of a saved workspace is
   * its file's with a word more, "works (Workspace)", in the user's language, and over SSH the computer's, "[SSH: box]":
   * here it is the file's alone, with the computer's (note 151).
   */
  windowName() {
    const path = require('path'), { name, workspaceFile: file } = vscode.workspace;
    if (!file || file.scheme === 'untitled') return name || path.basename(cwd());
    const computer = / \[[^[\]]+\]$/.exec(name);
    return path.posix.basename(file.path, '.code-workspace') + (computer ? computer[0] : '');
  }
  /** This window as the user's other windows are told of it (note 225): that name, and how it is open. */
  get me() { return { window: this.windowName(), how: howOpen({ uiKind: vscode.env.uiKind, UIKind: vscode.UIKind, remoteName: vscode.env.remoteName }) }; }
  /** Whether this window and the user's others show each other's chats (note 225). */
  sharing() { return cfg('otherWindows.enabled') !== false; }
  /** They do, or neither does with the setting off. That is written first, where one that hears its end looks why. */
  syncOthers() { this.publishOpen(); if (this.sharing()) this.others.start(); else this.others.close(); }

  /**
   * Show a tab and give it the focus, wherever it lives, with the keyboard in its box, what is typed there left as it is;
   * the sidebar view is opened if it is not. VS Code gives the focus to the page of a tab it shows, not to the box, and
   * what was typed next went nowhere. The page gives it to the box once it has that focus, and is told that this is his
   * (stay.js). A page not ready yet is told of it by replay.
   */
  focusTab(s) {
    this.activate(s.id);   // an editor tab's panel is revealed with the focus
    if (s.location !== 'editor') this.showSideBar();
    if (!this.sendTo(s.id, s.id, { kind: 'caret' })) s.focusBox = true;
  }
  /**
   * Whether VS Code gives its focus by itself to a page that loads as its tab is shown: only where he is still in that
   * tab, then. Up to 1.149 such a page loses it (1.150's own words: "Focusing the iframe before its initial navigation
   * finishes loses focus to the document body"), and no version gives it while its window is behind another program's.
   */
  givesFocus() { return vscode.window.state.focused && atLeast(vscode.version, 1, 150); }
  /** VS Code is asked to give its focus to what it has in front among the editors. */
  focusFront() { Promise.resolve(vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup')).catch(() => { /* it stays where it is */ }); }
  /**
   * The page at `from` is there, with a box that waits for the keyboard, for which the page needs VS Code's focus. That is
   * asked for where VS Code gives none by itself, or may give none, as after a click in a page that is no chat's, if he is
   * in that tab still, or the side bar is in sight. A tab's page has a moment to say that it has it: one that was slow in
   * coming mostly does, up to 1.149 too, and VS Code, asked for it all the same, takes it from the page first and gives it
   * back some 50 ms later. Where VS Code takes a page beside the tab to be in front for a moment (stay.js), that page would
   * be given the focus: the tab is shown once more instead. Neither is done in any other case: he may have gone on from
   * that page to a terminal, which VS Code tells nobody.
   *
   * Returns whether the page's `ready` waits till it has it, for some turns at most and only as its tab opens: it has it a
   * moment later, and asks whether that is his. The answer would come behind a long transcript, which takes the page
   * seconds to draw, and what he types meanwhile would go nowhere. A chat with nothing said in it yet needn't wait.
   */
  waitsForFocus(from) {
    const e = this.panels.get(from);
    if (!e) { if (!from && this.sidebar.view.visible !== false && !this.givesFocus()) this.showSideBar(); return false; }
    if (!e.stay.there || e.held !== undefined) return false;
    const turn = (n) => this.later(TURN_MS, () => {
      if (e.focused) return;
      if (!e.stay.there || n === LAST_TURN) { if (e.held) this.onMessage({ type: 'ready' }, from); return; }
      if (n === ASK_TURN && (e.stay.fromPage() || !this.givesFocus())) { if (e.panel.active) this.focusFront(); else e.panel.reveal(undefined, false); }
      turn(n + 1);
    });
    turn(1);
    return (e.held = this.get(from).history.length > 0);
  }
  /** The Sessions view, brought in sight with the focus; opened where it was never drawn. */
  showSideBar() {
    if (this.sidebar.view) this.sidebar.view.show(false);
    else Promise.resolve(vscode.commands.executeCommand('perch.main.focus')).catch(() => {});
  }
  /**
   * What was in the box of another page goes to the end of that of chat `s`, whose tab comes to the front with the
   * keyboard there: `words`, each on a line of its own, `shots`, its pictures, and `files` by their paths. In the side
   * bar a page has one box, so the chat is in front there before its pictures come. The words and files are kept over
   * a reload of the window till a page has them.
   */
  takeBox(s, { words, shots, files }) {
    for (const text of words) this.deliver(s.id, text, 'line');
    this.focusTab(s);
    s.boxShots.push(...shots); this.handShots(s);
    s.addChips(files);
    s.onward.boxed();
  }
  /** They go to the chat's own page once that is ready, and in the side bar once the chat is in front (sendTabs). */
  handShots(s) {
    if (!s.boxShots.length || (s.location !== 'editor' && this.activeId !== s.id)) return;
    if (this.postTo(s.id, s, { type: 'frame', takeBox: { text: '', shots: s.boxShots } })) s.boxShots = [];
  }

  /**
   * A headless Claude Code run in the background as it would start now (a Needs you TL;DR): the program, then the
   * Claude profile last used, as a new tab starts on it: its sign-in's folder of its own made ready, and the profile
   * able to start a process now, as a tab's send asks; its environment and settings (claudeLaunchOf). With none, the
   * machine's own settings, as a plain tab's, where this window can sign in. With `prepare` false, its folder is not
   * made ready: for a question whether a run could go, which writes nothing there (a reading of a profile may keep the
   * account of one from before 2026-12-05, once: wrongAccountOf).
   *
   * Where that profile is in a group, the run goes to the account a message on Haiku would go to (note 232). Nobody
   * asked for it, so it waits for none, and goes out on no usage credits: with no account that has room, it says so.
   * @returns {{ exe: string, env: object, settings: (string|object)[], profile: string } | { why: string }}
   */
  backgroundClaude({ prepare = true } = {}) {
    const prog = program('claude');
    const exe = prog.path || (prog.from === 'sdk' ? sdkClaude() : '');
    if (!exe) return { why: MISSING.claude };
    let p = this.profileOf(this.lastProfile().profile);
    const groups = this.profileGroups, group = p ? groups.groupOf(p.id) : null;
    if (group) {
      const { how, to } = groups.choose(groups.newTabOf(group, 'haiku'), { peek: !prepare });
      if (how === 'wait' || how === 'credit') return { why: `no account of the group ${group.name} has room now` };
      p = this.profileOf(to);
    }
    if (!p) {
      const settings = this.meter && !this.meter.canRun() ? null : this.headlessSettings();
      return settings ? { exe, env: process.env, settings, profile: '' } : { why: this.cannotSignIn() };
    }
    // its folder going (Remove, R57): as prepareProfile says, and also for a question that doesn't prepare it
    if (this.removingFolder(p.id)) return { why: `${p.name} is being removed.` };
    if (prepare) { const why = this.prepareProfile(p); if (why) return { why }; }
    const ready = profileReady(p, this.profileCtx()); if (!ready.ok) return { why: `${p.name}: ${ready.reason}` };
    const { gw, opts } = claudeLaunchOf(p, this.profileCtx());
    const h = headlessLaunch(opts, gw ? gw.vars.ANTHROPIC_BASE_URL : undefined);
    return { exe, env: h.env, settings: headlessSettingsArgs(h.settings), profile: p.id };
  }

  /**
   * Whether this machine has Claude (note 631), which then runs every Needs you run, as before; with none, they run on
   * Codex (backgroundCodex). Claude: a Claude profile in the list; Connect Claude's Anthropic key file; ANTHROPIC_API_KEY,
   * ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL (a gateway) or CLAUDE_CODE_USE_BEDROCK in this environment or in
   * ~/.claude/settings.json's env (the meter's settingsEnv, bedrockConfigured); ~/.claude's login (the meter's); a gateway
   * the machine pins (machinePinned, as claudeLaunch finds it). Never AWS credentials alone, which a company on Codex's
   * Bedrock has, nor the claude program, which the extension always carries.
   */
  machineHasClaude() {
    if (((this.profiles && this.profiles.list.profiles) || []).some((p) => p.vendor === 'claude')) return true;
    const on = (env) => !!(env && (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_BASE_URL || (env.CLAUDE_CODE_USE_BEDROCK && !/^(0|false)$/i.test(env.CLAUDE_CODE_USE_BEDROCK))));
    if (on(process.env)) return true;
    if (!this.meter) return true;   // nothing to tell by: fail safe, Claude's as before, never Codex
    const mm = this.meter.meter;
    return this.meter.canRun('apiKey') || on(mm.settingsEnv ? mm.settingsEnv() : null) || mm.bedrockConfigured() || !!mm.readCredentials() || this.machinePinned();
  }

  /**
   * A headless `codex exec` for a Needs you run on a machine with no Claude (note 631): the codex the machine has, as
   * the topic run finds it (codexProgram), which is checked before its first run (codexChecked); the Codex profile last
   * used, ready (profileReady), else the machine's own login, not refused; its backend (codexLaunchOf), and the
   * environment a Codex tab's process gets (codexEnv: no OpenAI key of the shell's; a key profile's as CODEX_API_KEY).
   * The model: the catalog's small one (Topic.smallModel), at low effort where its entry offers it; on Bedrock, the
   * default model in Bedrock's form, a small one may not be enabled there, with Bedrock's settings; '' (no -m, Codex's
   * default, at low effort where the catalog's default entry offers it) when the catalog isn't known. `small`: the
   * model is the small one, which a refusal may drop. Every tool off (quietCodexArgs), which skips the user's
   * config.toml: Agentic Works keeps nothing there that a run needs (a Codex profile has no home of its own; Bedrock's
   * settings go as -c), and its login is still read; a config.toml that sends Codex elsewhere than the run's own
   * provider (codexOwnProvider) is a why, so that the messages never go to another provider than the one the machine's
   * Codex is set to.
   * @returns {{ exe: string, env: object, args: (model: string) => string[], model: string, small: boolean, profile: string, name: string } | { why: string }}
   */
  backgroundCodex() {
    // the machine's codex, whichever version: agents.codex.executable's, the SDK's, the ChatGPT extension's; the check
    // before its first run is what says it runs with no tool (codexChecked)
    const exe = this.codexProgram();
    if (!exe) return { why: "the codex program isn't found" };
    const p = P.lastUsed(this.profiles.list, 'codex'), ctx = this.profileCtx();
    if (p) { const ready = profileReady(p, ctx); if (!ready.ok) return { why: `${p.name}: ${ready.reason}` }; }
    else if (!codexAuth.loggedIn()) return { why: 'Codex is not logged in' };
    else if (this.codexLoginRefused()) return { why: "Codex's login was refused" };
    const name = p ? p.name : '', launch = p ? codexLaunchOf(p, ctx) : { backend: 'chatgpt' };
    const bedrock = launch.backend === 'bedrock' ? launch.bedrock : null;
    // the run skips config.toml (--ignore-user-config): one that sends Codex to another provider, or its own at another
    // URL, would be dropped, and the messages go to the run's instead of where the machine's Codex is set to go
    if (codexOwnProvider(codexAuth.codexHome(), { provider: bedrock ? bedrock.provider : 'openai' })) return { why: "Codex's config.toml picks its own provider, which this run doesn't follow" };
    // the window's list, else Codex's own, read here: a file read, and the list is filled only once the view opens
    let cat = this.catalog.codex;
    if (!cat) { try { cat = loadCodexModels(); } catch (_) { cat = null; } }
    const slug = bedrock ? bedrock.defaultModel || (cat && cat.defaultModel && cat.defaultModel.slug) || '' : Topic.smallModel(cat);
    if (bedrock && !slug) return { why: `${name || 'Codex'}: Bedrock has no default model for Codex` };
    const entry = !slug || !cat ? null : (Array.isArray(cat.models) && cat.models.find((m) => m.value === slug)) || (cat.defaultModel && cat.defaultModel.slug === slug ? cat.defaultModel : null);
    const model = bedrock ? bedrockModel(slug, bedrock.endpoint) : slug;
    const low = !!(entry && Array.isArray(entry.efforts) && entry.efforts.includes('low'));
    const extra = bedrock ? configArgs(bedrockConfig(bedrock)) : [];
    const env = Object.assign(codexEnv(), launch.backend === 'api' ? { CODEX_API_KEY: launch.apiKey } : {});
    // low effort where the model run takes it: its own, as its entry says; with no -m, Codex's default, as the catalog's
    // default entry says
    const lowDefault = !!(cat && cat.defaultModel && Array.isArray(cat.defaultModel.efforts) && cat.defaultModel.efforts.includes('low'));
    const args = (m) => quietCodexArgs({ model: m || undefined, low: m ? m === model && low : lowDefault, extra });
    return { exe, env, args, model: model || '', small: !bedrock && !!model, profile: p ? p.id : '', name };
  }

  /**
   * The codex program a Needs you run takes (backgroundCodex), found as a Codex tab's topic run finds it
   * (headlessCodex): agents.codex.executable, else the SDK's own, else the ChatGPT extension's; '' for none.
   */
  codexProgram() { const prog = program('codex'); return prog.path || (prog.from === 'sdk' ? sdkCodex() : ''); }

  /** The model a Codex Needs you run goes on now: the small one, unless its profile's refused it (codexNoSmall). */
  codexRunModel(run) { return run.small && this.codexNoSmall && this.codexNoSmall.has(run.profile) ? '' : run.model; }

  /** What a codex program says its version is (`codex --version`, bounded): its number, '' when it says nothing. */
  async codexVersion(run) {
    const env = { PATH: process.env.PATH || '', HOME: require('os').homedir() };
    if (process.platform === 'win32') Object.assign(env, { SystemRoot: process.env.SystemRoot || '', USERPROFILE: process.env.USERPROFILE || '' });
    const ended = await this.runHeadless(run.exe, ['--version'], require('os').tmpdir(), CODEX_VERSION_MS, env);
    return ended.ok ? CodexCheck.versionOf(ended.out) : '';
  }

  /** A codex program's check (CodexCheck.checkCodex): its own process, a stand-in server, nothing real sent. */
  codexCheck(o) { return CodexCheck.checkCodex(o); }

  /**
   * The checks kept (note 631): this window's, then the lasting ones in globalState (CODEX_CHECKS_KEY), newest last.
   * A program that misbehaved (sent a tool, tried another host, didn't answer) is kept for good, for that binary and
   * model; one that couldn't be checked, or didn't end in time, only for the window, so a reload tries it again.
   */
  codexChecksKept() {
    const stored = this.context.globalState.get(CODEX_CHECKS_KEY);
    return (Array.isArray(stored) ? stored : []).concat([...(this.codexCheckResults || new Map()).values()]);
  }

  /**
   * The check kept for this run's program and `model`, found without running anything (itemLinesReady): for its path,
   * size, time and model, at the version this window last heard it say (codexVersionSeen) within
   * CODEX_VERSION_FRESH_MS; null when there is none, or its version isn't known that freshly. Then the run asks it
   * (codexChecked): the same, the kept result without a check; another, a new check. So a launcher whose own file
   * stays the same through an update is checked again, never shut out by a fail kept for its old version.
   */
  codexCheckKept(run, model) {
    const st = CodexCheck.programStat(run.exe);
    const seen = (this.codexVersionsSeen || new Map()).get(JSON.stringify([st.path, st.size, st.mtimeMs]));
    if (!seen || this.countsNow() - seen.at >= CODEX_VERSION_FRESH_MS) return null;
    const key = CodexCheck.checkKey({ path: st.path, size: st.size, mtimeMs: st.mtimeMs, version: seen.version, model });
    return this.codexChecksKept().filter((c) => c && CodexCheck.checkKey(c) === key).pop() || null;
  }

  /** A failed check's why, as a none says it after "no Claude on <host>; ". */
  codexCheckWhy(c) { return `this Codex (${c.version || 'version unknown'}) ${c.why}, so it isn't used`; }

  /**
   * Before a Codex Needs you run on `model` (note 631): its program checked, once per key { path, size, mtimeMs,
   * version, model } (CodexCheck.checkKey), its version asked each time (`codex --version`), so a Codex update is
   * checked again. Callers at once share one check. Not one of the day's runs; one line in the output when a check
   * runs, and its result. Resolves '' when it passed, else its why (codexCheckWhy).
   */
  codexChecked(run, model) {
    const st = CodexCheck.programStat(run.exe);
    const going = this.codexChecking || (this.codexChecking = new Map());
    const at = JSON.stringify([st.path, st.size, st.mtimeMs, model || '']);
    if (going.has(at)) return going.get(at);
    const p = (async () => {
      const version = await this.codexVersion(run);
      (this.codexVersionsSeen || (this.codexVersionsSeen = new Map())).set(JSON.stringify([st.path, st.size, st.mtimeMs]), { version, at: this.countsNow() });
      const id ={ path: st.path, size: st.size, mtimeMs: st.mtimeMs, version, model: model || '' };
      const key = CodexCheck.checkKey(id);
      let c = this.codexChecksKept().filter((k) => k && CodexCheck.checkKey(k) === key).pop();
      if (!c) {
        const r = await this.codexCheck({ exe: run.exe, args: run.args(model) });
        c = Object.assign({}, id, r.ok ? { ok: true } : { ok: false, why: r.why });
        const lasting = c.ok || !/^couldn't be checked|^didn't end the check/.test(c.why);
        if (lasting) {
          const stored = this.context.globalState.get(CODEX_CHECKS_KEY);
          const kept = (Array.isArray(stored) ? stored : []).filter((k) => k && CodexCheck.checkKey(k) !== key).concat([c]).slice(-CODEX_CHECKS_KEPT);
          await this.context.globalState.update(CODEX_CHECKS_KEY, kept);
        } else (this.codexCheckResults || (this.codexCheckResults = new Map())).set(key, c);
        this.trace(`Codex check of ${run.exe} (${version || 'version unknown'}) on ${model || "Codex's default model"}: ${c.ok ? 'passed' : 'failed: ' + c.why}`);
      }
      return c.ok ? '' : this.codexCheckWhy(c);
    })();
    going.set(at, p);
    const done = () => { if (going.get(at) === p) going.delete(at); };
    p.then(done, done);
    return p;
  }

  /** Why a Needs you run can't go on a machine with no Claude: that, and why Codex can't run either (backgroundCodex). */
  noClaude(why) { return `no Claude on ${require('os').hostname()}; ${why}`; }

  /** Why a headless Claude Code cannot run here: nothing to sign in with on the window's backend. */
  cannotSignIn() { return `Claude has nothing to sign in with on ${require('os').hostname()} (${this.meter.backend() === 'api' ? 'no API / Bedrock credentials' : 'not logged in'})`; }

  /**
   * A headless run's --settings with no profile, and no hooks (headlessSettingsArgs): this window's environment and
   * ~/.claude/settings.json decide, as for `claude` in a terminal. Where that file pins a gateway, the run is off it, with
   * no key, token or request header of the gateway's, as a profile's process is (claudeLaunchOf): Bedrock's where the
   * window is on Bedrock, else a sign-in's, on ~/.claude's login; with none there, an API key's, on the one exported here
   * (canRun has seen one of the two). Null where the exports have `claude` go to a gateway or another cloud
   * (setUpElsewhere): the key is that one's, and Anthropic isn't sent it.
   */
  headlessSettings() {
    if (!this.machinePinned()) return headlessSettingsArgs();
    const way = this.meter.backend() !== 'subscription' ? 'bedrock' : this.meter.credentialsOf() ? 'signIn' : 'apiKey';
    if (way === 'apiKey' && Gateway.setUpElsewhere(process.env)) return null;
    const { opts } = claudeLaunchOf({ way }, this.profileCtx());
    if (way === 'apiKey') opts.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
    return headlessSettingsArgs(launchSettings(opts));
  }

  /**
   * Run a program headless once (`claude`, or `codex` for a Codex tab's topic or plugin commands), in `dir`, stopped after
   * `ms`: { ok, out } or { why }, with stderr's tail either way; `why` names the program run. On `profile` (its id, '' for
   * none), kept while it runs so that Remove can end it (endHeadless): its stop() kills it, and it is over once it has
   * ended, or after HEADLESS_END_MS. `input`: text written to its stdin, which is then piped (`claude -p` with no
   * prompt argument reads its prompt there); without it, stdin is not open. An argument that is an object is a run's
   * settings (headlessSettingsArgs): with a key in them, given as a file that is there while it runs (settingsFile), as
   * any user of the machine can read its arguments.
   */
  runHeadless(exe, args, dir, ms, env = process.env, profile = '', { input } = {}) {
    const runs = this.headlessRuns || (this.headlessRuns = new Set()), run = { profile };
    const name = require('path').basename(String(exe || '')).replace(/\.(exe|cmd|bat)$/i, '') || 'claude';
    const piped = typeof input === 'string';
    run.ended = new Promise((resolve) => {
      let child, out = '', err = '', done = false, drop = () => {};
      const end = (r) => { if (done) return; done = true; clearTimeout(timer); runs.delete(run); drop(); resolve(Object.assign({ out, stderr: err }, r)); };
      const kill = () => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } };
      const timer = setTimeout(() => { kill(); end({ why: `no answer in ${ms >= 1000 ? Math.round(ms / 1000) + ' s' : ms + ' ms'}; stopped` }); }, ms);
      const given = (arg) => { if (typeof arg !== 'object') return arg; const own = SettingsFile.privateSettings(arg); drop = own.drop; return typeof own.settings === 'string' ? own.settings : JSON.stringify(own.settings); };
      try { child = this.spawnClaude(exe, args.map(given), { cwd: dir, env: Object.assign({}, env), stdio: [piped ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true }); }
      catch (e) { end({ why: `${name} could not start: ` + e.message }); return; }
      run.child = child; runs.add(run);
      run.stop = () => { kill(); this.later(HEADLESS_END_MS, () => end({ why: `${name} was stopped` })); };
      if (piped && child.stdin) {
        // a program that ends before it has read it all fails the write (EPIPE): never thrown in the extension host,
        // and the run ends as its close says
        child.stdin.on('error', () => {});
        try { child.stdin.end(input); } catch (_) { /* closed: as above */ }
      }
      if (child.stdout) child.stdout.on('data', (d) => { out = (out + d).slice(-8000); });   // read always, so the pipe never fills
      if (child.stderr) child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
      child.on('error', (e) => end({ why: `${name} could not start: ` + e.message }));
      child.on('close', (code, signal) => end(code === 0 ? { ok: true } : { why: signal ? `${name} ended on ${signal}` : `${name} exited with code ${code}` }));
    });
    return run.ended;
  }
  /**
   * This window's headless runs on a profile (a tab's topic, a TL;DR: runHeadless), killed, as Remove ends the
   * profile's processes (R57); resolves with how many, once they have ended, or after HEADLESS_END_MS.
   */
  endHeadless(id) {
    const ending = [...(this.headlessRuns || [])].filter((r) => r.profile === id);
    for (const r of ending) r.stop();
    return Promise.all(ending.map((r) => r.ended)).then(() => ending.length);
  }

  /**
   * A tab's topic (src/topic.js), from a message the user has just sent: for one of six words or more, and for a shorter
   * reply once the agent has answered, a small model is asked once, headless, whether it is about another piece of
   * work, with the agent's last answer as the transcript shows it (answerShown): without the session (a fresh
   * conversation with only the message and that answer in it), in the tab's folder, and kept as no session, which
   * Sessions would list. A Claude tab asks
   * Haiku (no tools, no MCP servers, no hooks, `--no-session-persistence`) where it runs itself, on its own program,
   * environment and settings (headlessClaude): on the gateway, the gateway's Haiku, and the tab working is the evidence it
   * can sign in. Where Claude Code says that profile won't serve Haiku (Topic.modelMissing), the same question goes to the
   * model the tab's process runs (processModel), and so do that profile's later questions, from each of its tabs, until
   * the window reloads (topicNoHaiku, by profile). A Codex tab asks a small GPT model through its own program, login and
   * backend (headlessCodex), so a machine with only Codex names its topics too. No program, or no way to sign in, is said
   * once for the tab. Never awaited by the turn; when a later message has asked meanwhile, its answer wins. Every answer
   * is written to the output channel, one line, taken or not, and so is a failure, which keeps the topic; a profile's
   * missing Haiku is said once.
   */
  async nameTopic(s, text) {
    if (!topicsOn()) return;   // switched off: nothing asked, nothing said
    const answer = s.answerShown();
    if (!Topic.worthAsking(text, answer)) return;
    const reply = Topic.isReply(text);   // asked about the work of the answer before it
    const ask = ++s.topicAsks;
    const fail = (why, stderr) => {
      const tail = String(stderr || '').trim().split('\n').slice(-5).join('\n');
      this.trace(`topic of tab ${s.id.slice(0, 8)} "${s.title}": not named: ${why}` + (tail ? '\n' + tail : ''));
    };
    let run;
    if (s.kind === 'claude') {
      const h = s.headlessClaude();
      const settings = headlessSettingsArgs(h.settings);
      // on Haiku, or on `model`: '' for the tab's default, no --model
      run = h.exe ? { exe: h.exe, env: h.env, args: (prompt, model = 'haiku') => ['-p', ...(model ? ['--model', model] : []), '--max-turns', '1', '--tools', '', '--strict-mcp-config', '--no-session-persistence', ...settings, prompt] } : { cannot: MISSING.claude };
    } else run = s.headlessCodex();
    if (run.cannot) {   // no program, or no way to sign in: said once for the tab, not with every message
      if (s.topicCannot) return;
      s.topicCannot = true;
      return fail(run.cannot);
    }
    const fs = require('fs'), dir = s.workdir();
    const rules = this.topicRules(s);   // read at each question: a rule asked for in this tab applies from the next message
    const prompt = Topic.prompt(s.topic, text, rules, answer);
    const go = (args) => this.runHeadless(run.exe, args, dir && fs.existsSync(dir) ? dir : require('os').homedir(), Number(process.env.PERCH_TOPIC_TIMEOUT_MS) || TOPIC_TIMEOUT_MS, run.env, s.profile || '');
    const noHaiku = this.topicNoHaiku || (this.topicNoHaiku = new Set()), where = s.profile || '';
    const onHaiku = s.kind === 'claude' && !noHaiku.has(where);
    let ended = await go(s.kind === 'claude' && !onHaiku ? run.args(prompt, s.processModel()) : run.args(prompt));
    if (!topicsOn()) return;   // switched off while it was out: its answer isn't taken, nor is it asked again
    const missing = onHaiku && !ended.ok ? Topic.modelMissing(ended.out + '\n' + ended.stderr) : '';
    if (missing) {   // its profile won't serve Haiku: the tab's own model, for this question and the profile's later ones
      if (!noHaiku.has(where)) {
        noHaiku.add(where);
        this.trace(`topic of tab ${s.id.slice(0, 8)} "${s.title}": no Haiku on its profile: ${missing}; its tabs ask their own models until the window reloads`);
      }
      if (s.disposed || ask !== s.topicAsks) return;   // a later message's question is out: its answer is the one taken
      ended = await go(run.args(prompt, s.processModel()));
    }
    if (!ended.ok) return fail(ended.why, ended.stderr);
    if (s.disposed) return;
    const said = (what) => this.trace(`topic of tab ${s.id.slice(0, 8)} "${s.title}": ${what}` + (reply ? ' (a reply: asked about the answer\'s work)' : ''));
    const shown = (t) => (t ? `"${t}"` : 'none'), heard = Topic.gist(ended.out);
    // a later message's question is out, or the user set the topic since: that answer, or the user's topic, is the one taken
    if (ask !== s.topicAsks) return said(`not taken, asked again or set since: ${heard ? `"${heard}"` : 'an empty answer'}`);
    const got = Topic.parse(ended.out, Topic.limit(rules), reply ? text : '');
    if (!got) return said(`not taken, no topic: ${heard ? `"${heard}"` : 'an empty answer'}`);
    if (got.same || got.topic === s.topic) return said(`${got.same ? 'SAME' : 'the same topic'}, stays ${shown(s.topic)}`);
    const was = s.topic;
    s.topic = got.topic;
    this.persist(); this.sendTabs();
    said(`now ${shown(got.topic)}, was ${shown(was)}`);
  }

  /**
   * The day's runs of Needs you (note 610), in ~/.config/agentic-works/agents/counts, which every window of the machine
   * shares; their clock is countsNow, read at each call. Made once.
   */
  runCounts() {
    if (!this.dayRuns) {
      const dir = require('path').join(require('os').homedir(), '.config', 'agentic-works', 'agents', 'counts');
      this.dayRuns = createCounts({ dir, now: () => this.countsNow() });
    }
    return this.dayRuns;
  }

  /**
   * Whether the day's runs are used (note 610): RUNS_CAP of them since local midnight, every window's together. The
   * first time a day in this window, it is said in the output, and the hour counted once across windows (capped.<HH>).
   */
  runsUsed() {
    const counts = this.runCounts();
    if (counts.total('runs.') < RUNS_CAP) return false;
    const now = this.countsNow(), day = dayOf(now);
    if (this.usedDay !== day) {
      this.usedDay = day;
      this.trace(`Needs you: ${RUNS_USED}; the rest wait for midnight`);
      if (counts.once('capped')) counts.add('capped.' + String(new Date(now).getHours()).padStart(2, '0'), 'capped');
    }
    return true;
  }

  /**
   * perch.itemLinesReady (note 630): whether a TL;DR run could go now, asked by Teams and Email before each claim, and
   * writing nothing in the profile's folder: the switch, then the day's runs (runsUsed, with `cap: true`; note 610),
   * then a run's own checks up to its start, in its order, but that folder not made ready (backgroundClaude, not
   * preparing), which is the run's to do as it starts; nor the run's own folder made. On a machine with no Claude
   * (machineHasClaude), Codex's checks (backgroundCodex), and its program's check as kept (codexCheckKept: a fail is
   * not ok; none yet is ok, the run checks it first), whose why says there is no Claude. Never throws: what is thrown
   * is a why.
   * @returns {Promise<{ ok: true } | { ok: false, why: string, cap?: true }>}
   */
  async itemLinesReady() {
    try {
      if (!tldrOn()) return { ok: false, why: 'switched off' };
      if (this.runsUsed()) return { ok: false, why: RUNS_USED, cap: true };
      if (!this.machineHasClaude()) {
        const run = this.backgroundCodex();
        if (run.why) return { ok: false, why: this.noClaude(run.why) };
        // its program's check, as kept: a fail says so; none yet, the run checks it first (codexChecked)
        const c = this.codexCheckKept(run, this.codexRunModel(run));
        return c && !c.ok ? { ok: false, why: this.noClaude(this.codexCheckWhy(c)) } : { ok: true };
      }
      const run = this.backgroundClaude({ prepare: false });
      return run.why ? { ok: false, why: run.why } : { ok: true };
    } catch (e) {
      return { ok: false, why: thrownText(e) };
    }
  }

  /**
   * A headless run on Haiku of a Claude profile (backgroundClaude), as a Needs you TL;DR's: no tools, no MCP servers,
   * no hooks, no session kept, in a folder of its own, the prompt on stdin, where no other user of the machine can read
   * it. Where the profile won't serve Haiku (Topic.modelMissing), it goes once more with no --model, the model a new
   * tab with none chosen runs, and so do its later ones, and its tabs' topics ask their own models (topicNoHaiku); that
   * is said once, as `who` and `what`. A run beside a chat (runBeside) goes on the chat's `model` then, as its topic
   * does, and has no `what`. `count` is called just before each start; `isOn` says whether what asked still stands,
   * `again` whether the second run may go. Resolves as runHeadless does; null where the second may not.
   */
  async runOnHaiku(run, prompt, dir, { who, what, count, isOn = () => true, again }) {
    const go = (haiku) => {
      const model = haiku ? 'haiku' : run.model; count();
      return this.runHeadless(run.exe, ['-p', ...(model ? ['--model', model] : []), '--max-turns', '1', '--tools', '', '--strict-mcp-config', '--no-session-persistence', ...run.settings],
        dir, linesTimeout(), run.env, run.profile, { input: prompt });
    };
    const noHaiku = this.topicNoHaiku || (this.topicNoHaiku = new Set()), onHaiku = !noHaiku.has(run.profile);
    const ended = await go(onHaiku);
    const missing = onHaiku && !ended.ok && isOn() ? Topic.modelMissing(ended.out + '\n' + ended.stderr) : '';
    if (!missing) return ended;
    if (!noHaiku.has(run.profile)) {
      noHaiku.add(run.profile);
      this.trace(`${who}: no Haiku on its profile: ${missing}; ${what ? `${what} go on its default model, and its tabs ask their own models,` : 'its tabs ask their own models'} until the window reloads`);
    }
    return again() ? go(false) : null;
  }

  /**
   * The same on a machine with no Claude (note 631): `codex exec -` with no tool at all (backgroundCodex), the prompt on
   * stdin. Before its first run on a program and model, that program is checked (codexChecked), not counted; one that
   * fails is no answer, "no Claude on <host>; this Codex (<version>) <why>, so it isn't used". Where Codex says the small
   * model isn't served (Topic.codexModelMissing), it goes once more with no -m, Codex's default, and that profile's later
   * ones too, until the window reloads (codexNoSmall). `on`: the model it ran on, as the output says it. Codex echoes the
   * prompt and its answer on stderr: only its own lines are given back (codexDiagnostics), never those.
   */
  async runOnCodex(run, prompt, dir, { who, what, count, isOn = () => true, again }) {
    const go = async (model) => {
      const why = await this.codexChecked(run, model);
      if (why) return { ok: false, out: '', stderr: '', why: this.noClaude(why) };
      if (!isOn()) return { ok: false, out: '', stderr: '', why: 'switched off' };
      count();
      const ended = await this.runHeadless(run.exe, run.args(model), dir, linesTimeout(), run.env, run.profile, { input: prompt });
      return Object.assign({}, ended, { stderr: codexDiagnostics(ended.stderr, { prompt, answer: ended.out }).join('\n'), on: `Codex (${model || "Codex's default model"})` });
    };
    const noSmall = this.codexNoSmall || (this.codexNoSmall = new Set()), model = this.codexRunModel(run);
    const ended = await go(model);
    const missing = run.small && model && !ended.ok && isOn() ? Topic.codexModelMissing(ended.stderr) : '';
    if (!missing) return ended;
    if (!noSmall.has(run.profile)) {
      noSmall.add(run.profile);
      this.trace(`${who}: Codex won't serve ${model} on ${run.name || "the machine's login"}: ${missing}; ${what} go on Codex's default model until the window reloads`);
    }
    return again() ? go('') : null;   // another model, another check
  }
  /**
   * The same beside chat `s`, on the chat's own program, account and address, as its topic is asked for (nameTopic): what
   * was said in the chat goes to nobody that it wasn't said to. A Codex chat's is its topic's run, the prompt on stdin.
   */
  async runBeside(s, prompt, dir, o) {
    const profile = s.profile || '';
    if (s.kind === 'claude') {
      const { exe, env, settings } = s.headlessClaude();
      return exe ? this.runOnHaiku({ exe, env, settings: headlessSettingsArgs(settings), profile, model: s.processModel() }, prompt, dir, o) : { why: MISSING.claude };
    }
    const run = s.headlessCodex(); if (run.cannot) return { why: run.cannot };
    o.count();
    return this.runHeadless(run.exe, run.args('-'), dir, linesTimeout(), run.env, profile, { input: prompt });
  }

  /**
   * One question to a small model in the background, run as a TL;DR is, but whatever agents.needsYouTldr.enabled says.
   * The secrets of the prompt are hidden before it goes, and those of the answer. Each start is one of the day's runs
   * called `name`, of which there are at most `cap`; past that, `used` is why there is no answer. Where `isOn()` says no
   * by the time that the small model was refused, the prompt doesn't go a second time (runOnHaiku, which `who` and
   * `what` are for too). Never throws. `onCodex`: on a machine with no Claude, Codex is asked. `beside`: the chat that
   * it is about, whose own account is asked (runBeside).
   * @returns {Promise<{ ok: boolean, out: string, why: string }>}
   */
  async askSmall(prompt, { name, cap, used, who, what, isOn, onCodex = false, beside }) {
    const failed = (why) => ({ ok: false, out: '', why });
    try {
      const counts = this.runCounts(), isLeft = () => counts.total(name) < cap;
      if (!isLeft()) return failed(used);
      const byClaude = !onCodex || this.machineHasClaude(), run = beside ? {} : byClaude ? this.backgroundClaude() : this.backgroundCodex();
      if (run.why) return failed(byClaude ? run.why : this.noClaude(run.why));
      const o = { who, what, count: () => counts.add(name), isOn, again: isLeft }, text = hideText(prompt), dir = tldrDir();
      const ended = await (beside ? this.runBeside(beside, text, dir, o) : byClaude ? this.runOnHaiku(run, text, dir, o) : this.runOnCodex(run, text, dir, o));
      if (!ended) return failed(used);
      return ended.ok ? { ok: true, out: hideText(ended.out), why: '' } : failed(ended.why);
    } catch (e) {
      return failed(thrownText(e));
    }
  }

  /** Whether the day has a check of a repo's skill for Cursor left (note 253). */
  skillChecksLeft() { return this.runCounts().total('cursorSkills') < SKILL_CHECKS_CAP; }

  /**
   * Claude's answer about a repo's skill for Cursor (note 253; cursorSkills.js, createChecks). Never Codex's: with no
   * Claude there is no chat that could use the skill, and backgroundClaude says why. `isStill()` says no once the
   * skill's repo was switched off.
   */
  askAboutSkill(prompt, isStill = () => true) {
    return this.askSmall(prompt, { name: 'cursorSkills', cap: SKILL_CHECKS_CAP, used: CHECKS_USED, who: "Cursor's skills", what: 'their checks', isOn: isStill });
  }

  /** What a small model says about a to-do's words (note 290; todoTime.js). */
  askAboutTodo(prompt) {
    return this.askSmall(prompt, { name: 'todoReads', cap: TODO_READS_CAP, used: TODO_READS_USED, who: 'The to-do list', what: 'its readings', isOn: todoAlertsOn, onCodex: true });
  }
  /** And about the answer that ended a turn of chat `s` (note 290; todoOffer.js), `who` naming the chat in the output. */
  askAboutOffer(s, prompt, who) {
    return this.askSmall(prompt, { name: 'todoOffers', cap: TODO_OFFERS_CAP, used: TODO_OFFERS_USED, who, what: '', isOn: () => todoOffersOn() && !s.disposed, beside: s });
  }

  /**
   * perch.makeItemLines (note 630): the TL;DR of a conversation in Needs you ({ key, name, unit, kind, me, messages,
   * last? }), from its newest messages, which Teams and Email hand over oldest first, their secrets hidden. Run as a tab's topic
   * is named, on Haiku with no tools, no MCP servers, no hooks and no session kept, in a folder of its own (tldrDir),
   * on the Claude profile last used (backgroundClaude), but its prompt on stdin, where no other user of the machine can
   * read it; the messages that fit (ItemLines.within) sit between markers made anew for each call. A profile that
   * won't serve Haiku runs with no --model, its default, for this run and its later ones, and its tabs' topics ask
   * their own models (topicNoHaiku). Kept: the answer's first two lines, hidden again (tldrLines). One line in the
   * output says how many lines came from how many messages, or why none: never a message's text or a line's. Never
   * throws: what is thrown, the request read included, is a none.
   *
   * The filter (note 610): with `judge` true, agents.needsYouFilter.enabled on (filterOn) and the message that put the
   * row there (its `reason`) read whole (ItemLines.reasonRead; an email thread is read only as far as that one where the
   * later ones leave it no room: ItemLines.toJudge), the run also says whether that message asks something of him: the
   * answer's verdict lines, taken out before the lines are kept, give `verdict`, { asks: true, false or null (unsure),
   * kind: a kind's id or null } (ItemLines.verdictOf). Asked but not judged, `unjudged` says why: 'not read', that
   * message not read whole, and nothing more asked of the run; 'no verdict', none that could be read, or lines that
   * disagree.
   * Not asked (`judge` not true, or the switch off), neither. The output's line ends with the verdict and its kind's
   * id, or why unjudged: never a kind's words. Each start of claude, Haiku's fallback too, is one of the day's runs
   * (runCounts), counted just before it as runs.<part>.<trigger> (`part` teams or email, else other; `trigger` talk,
   * else reason); once they're used (runsUsed), none, and nothing is made ready or run.
   *
   * By rules in words too (note 612): the company's and his own (needsYouRules), read again for each run, go with what
   * it is asked, for the lines and the verdict. A no "by your rule" counts as a verdict only while he has one of his own.
   *
   * On Codex (note 631): a machine with no Claude (machineHasClaude) runs the same prompt through `codex exec`
   * (backgroundCodex), on the catalog's small model at low effort, and reads its answer as Claude's (runOnCodex). Each
   * start is counted as runs.<part>.<trigger>.codex, against the same cap. The output's line says "on Codex (<model>)".
   * A machine with Claude never runs Codex, whatever its Claude's state. Every answer says which ran it: `by`, 'claude'
   * or 'codex'.
   * @returns {Promise<{ lines: string[], count: number, unit: string, to: string, at: string, verdict?: object, unjudged?: string, by: 'claude'|'codex' } | { none: string }>}
   */
  async makeItemLines(spec) {
    let key = '';   // said in the output: a string, '' till read
    const none = (why, stderr) => {
      const tail = String(stderr || '').trim().split('\n').slice(-5).join('\n');
      this.trace(`TL;DR of ${key || '(no key)'}: none: ${why}` + (tail ? '\n' + tail : ''));
      return { none: why };
    };
    try {
      // read in here: what a getter throws is a none
      const { key: k, name, unit, kind, me, messages, last, judge: verdictWanted, part, trigger } = spec || {};
      if (typeof k === 'string') key = k;
      if (!tldrOn()) return none('switched off');   // nothing read or run
      if (!key || !Array.isArray(messages) || (unit !== 'message' && unit !== 'email')) return none('a request it could not read');
      const asked = verdictWanted === true && filterOn();   // a verdict asked for (note 610)
      const read = asked && unit === 'email' ? ItemLines.toJudge(messages) : ItemLines.within(messages);
      if (!read.count) return none('no messages');
      if (this.runsUsed()) return none(RUNS_USED);   // nothing made ready or run
      const by = this.machineHasClaude() ? 'claude' : 'codex';   // the machine's, never the run's (note 631)
      const run = by === 'claude' ? this.backgroundClaude() : this.backgroundCodex();
      if (run.why) return none(by === 'claude' ? run.why : this.noClaude(run.why));
      const dir = tldrDir();   // once a run can go
      const judged = asked && ItemLines.reasonRead(read.kept);   // only when the message that put the row there was read whole
      const rules = this.needsYouRules();   // as they are now
      const prompt = ItemLines.prompt({ name, me, unit, kind, messages: read.kept, last }, randomBytes(6).toString('hex'), { judge: judged, rules });
      const counts = this.runCounts();
      const runName = `runs.${part === 'teams' || part === 'email' ? part : 'other'}.${trigger === 'talk' ? 'talk' : 'reason'}`;
      // on a small model, or where its profile won't serve that, on its default one (runOnHaiku, runOnCodex); the prompt,
      // which holds other people's messages, on stdin; each start counted as one of the day's runs, the fallback too, and
      // Codex's apart, against the same cap
      const o = { who: `TL;DR of ${key}`, what: 'its TL;DRs', count: () => counts.add(by === 'claude' ? runName : runName + '.codex'), isOn: tldrOn, again: () => !this.runsUsed() };
      const ended = await (by === 'claude' ? this.runOnHaiku(run, prompt, dir, o) : this.runOnCodex(run, prompt, dir, o));
      if (!ended) return none(RUNS_USED);
      const on = ended.on ? `; on ${ended.on}` : '';
      if (!tldrOn()) return none('switched off');   // switched off while it was out: its answer isn't taken
      if (!ended.ok) return none(ended.why, ended.stderr);
      const lines = tldrLines(judged ? ItemLines.withoutVerdict(ended.out) : ended.out);   // a verdict line never one
      if (!lines.length) return none('an empty answer');
      const verdict = judged ? ItemLines.verdictOf(ended.out, { own: !!rules.own }) : null;
      const unjudged = !asked || verdict ? '' : judged ? 'no verdict' : 'not read';
      // the verdict said by its kind's id, never its words
      const said = verdict ? '; verdict: ' + (verdict.asks === true ? 'yes' : verdict.asks === false ? `no (${verdict.kind})` : 'unsure')
        : unjudged ? `; unjudged: ${unjudged}` : '';
      this.trace(`TL;DR of ${key}: ${lines.length} line${lines.length === 1 ? '' : 's'} from ${read.count} ${unit}${read.count === 1 ? '' : 's'}` + on + said);
      const answer = { lines, count: read.count, unit, to: read.to, at: new Date().toISOString() };
      return Object.assign(answer, verdict ? { verdict } : unjudged ? { unjudged } : {}, { by });
    } catch (e) {
      return none(thrownText(e));
    }
  }

  /**
   * The + button (note 223), in the page at `from`: files and folders from the system's dialog, there, as chips of that
   * page's box.
   */
  async attach(sid, from) {
    const s = this.get(sid); if (!s) return;
    const box = this.boxOf(from, s);
    s.addChips(await this.uiOf(from).files({ title: `Add to the message in ${s.title}`, placeHolder: `Add files or folders to the message in ${s.title}`, folder: s.workdir() }), box);
  }

  /**
   * The microphone button in the page at `from`: `what` is 'start' or 'stop', of chat `sid`, or 'cancel', of none. In
   * another window it is that computer's microphone (VoiceHost.dictate there): what happens on the way is told to that
   * page alone, and the words are put in its box there (asks.js).
   */
  async dictate(what, sid, from) {
    const ui = this.uiOf(from);
    if (ui === this.here) await this.voice[what](sid);
    else await ui.dictate({ do: what }, { onMore: (ev) => this.sendTo(from, sid, ev) });
  }

  /**
   * The @ list (note 223): what matches `q` under the tab's folder, or in the folder an absolute `q` names; told to the
   * page at `from`, which asked, by key, the paths kept here for the pick. The folder's listing is kept for a while: a
   * list answers as it is typed.
   */
  async atQuery(s, q, seq, from) {
    const path = require('path'), home = require('os').homedir(), base = s.workdir(), box = this.boxOf(from, s);
    const tilde = (p) => (p === home || p.startsWith(home + path.sep) ? '~' + p.slice(home.length) : p);
    let found;
    if (Chips.isAbsoluteQuery(q)) {
      found = Chips.listAbsolute(q, home).map((e) => ({ path: e.path, name: e.name, dir: e.dir, hint: tilde(path.dirname(e.path)) }));
    } else {
      this.atLists = this.atLists || new Map();
      let got = this.atLists.get(base);
      if (!got || Date.now() - got.at > AT_LIST_MS) { got = { at: Date.now(), list: Chips.listUnder(base).catch(() => []) }; this.atLists.set(base, got); }
      found = Chips.matchEntries(await got.list, q).map((e) => ({ path: path.join(base, e.rel), name: path.basename(e.rel), dir: e.dir, hint: path.dirname(e.rel) === '.' ? '' : path.dirname(e.rel) }));
    }
    box.atOffer = new Map(found.map((f, i) => [String(i), f.path]));
    this.sendTo(from, s.id, { kind: 'atList', seq, items: found.map((f, i) => ({ key: String(i), name: f.name, hint: f.hint, dir: f.dir })) });
  }

  /**
   * The Claude tab the Permissions tab shows: the one named, else the one used last, else the newest; null for none.
   * With `only`, as in another window's page, the one named or none.
   */
  permissionsTabOf(sid, only = false) {
    const claude = (x) => (x && x.kind === 'claude' ? x : null);
    // the Claude tab used last before usedLast(), whose fallbacks (the sidebar's next, the newest) would beat it once the
    // focused tab has closed
    const used = () => claude(this.get(this.lastClaude)) || claude(this.usedLast()) || claude(this.get(this.lastFocus)) || [...this.sessions].reverse().find((x) => x.kind === 'claude') || null;
    const s = claude(this.get(sid)) || (only ? null : used());
    return s ? { name: s.title || s.name || 'Claude', workdir: s.workdir(), mode: s.shownMode } : null;
  }

  /**
   * The tab used last of this window's own chats: the editor tab in front, else the one last focused, else the
   * sidebar's, else the newest. Whether one on another window's chat was used later, sharedTabs.js knows (last).
   */
  usedLast() {
    for (const [sid, e] of this.panels) if (e.panel.active) return this.get(sid);
    return this.get(this.lastFocus) || this.get(this.activeId) || this.sessions[this.sessions.length - 1] || null;
  }

  /**
   * For the Repos part's Add to Chat (perch.addToChat, note 223): `paths` as chips in the tab used last, which comes to
   * the front, whichever window its chat runs in (note 225); with no tab open, a new Claude tab in the first path's
   * repo folder, else in `dir`, else beside the path. Never throws. @param {{ paths: string[], dir?: string }} spec
   * @returns {Promise<{ result: 'added'|'created'|'none', sid?: string }>}
   */
  async addToChat(spec) {
    const fs = require('fs'), path = require('path');
    const o = spec && typeof spec === 'object' ? spec : {};
    const paths = (Array.isArray(o.paths) ? o.paths : []).map(Chips.usablePath).filter((p) => p && fs.existsSync(p));
    if (!paths.length) { this.trace('addToChat: no path that is there'); return { result: 'none' }; }
    try {
      const shared = this.others.tabs.add(paths); if (shared) return { result: 'added', sid: shared.sid };
      let s = this.usedLast(), made = false;
      if (!s) {
        const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
        let dir = isDir(paths[0]) ? paths[0] : path.dirname(paths[0]), repo = null;
        for (let at = dir; !repo; at = path.dirname(at)) { if (fs.existsSync(path.join(at, '.git'))) repo = at; if (at === path.dirname(at)) break; }
        const given = typeof o.dir === 'string' && path.isAbsolute(o.dir) && isDir(o.dir) ? o.dir : null;
        dir = repo || given || dir;
        s = this.addSession('claude', { dir: dir !== cwd() ? dir : undefined }); made = true;
        if (!s) return { result: 'none' };
      }
      s.addChips(paths);
      this.focusTab(s);
      return { result: made ? 'created' : 'added', sid: s.id };
    } catch (e) { this.trace(`addToChat: failed: ${(e && e.message) || e}`); return { result: 'none' }; }
  }

  /**
   * Whether ~/.claude/settings.json pins every Claude Code to something of its own: an apiKeyHelper (with or without an
   * env.ANTHROPIC_BASE_URL), as a managed machine, or Connect Claude's terminal choice, may set. A non-gateway tab
   * inherits this pin unless it is overridden, so Perch uses it to decide when a subscription / API tab needs
   * offGatewaySettings and when the Claude catalog must load off the gateway.
   */
  machinePinned(settings = this.userSettings()) { return !!settings && typeof settings.apiKeyHelper === 'string' && !!settings.apiKeyHelper; }
  /**
   * ~/.claude/settings.json as it reads now: {} with none there, null while it can't be read as JSON (half saved, say).
   * That file alone: Claude Code reads settings.local.json beside it for a session in the home folder only (2.1.321).
   */
  userSettings() {
    const p = this.meter && this.meter.meter && this.meter.meter.settingsPath;
    if (!p) return {};
    const r = TerminalClaude.readSettings(p);
    return r.ok ? r.json : null;
  }

  /**
   * Values Agentic Works wrote in terminal `claude`'s settings, ~/.claude/settings.json, kept to `values` (key, as the
   * record names it, to value): each only while the file holds what Agentic Works wrote there
   * (TerminalClaude.syncTerminalValues). The record of what Agentic Works wrote is kept in globalState
   * (perch.terminal.written). `now` ends the log line when the file changed.
   */
  syncTerminalValues(values, now) {
    const p = this.meter && this.meter.meter && this.meter.meter.settingsPath;
    const written = this.context.globalState.get(TerminalClaude.WRITTEN_KEY);
    if (!p || !written || typeof written !== 'object') return false;
    let r;
    try { r = TerminalClaude.syncTerminalValues(p, values, written); } catch (e) { this.trace(`terminal claude: ${p} not updated: ${(e && e.message) || e}`); return false; }
    if (JSON.stringify(r.written) !== JSON.stringify(written)) this.context.globalState.update(TerminalClaude.WRITTEN_KEY, r.written);
    if (r.changed) this.trace(`terminal claude: ${p} now ${now}`);
    return r.changed;
  }

  /** Terminal `claude`'s gateway address moved to `baseUrl`, the company address that just answered (syncTerminalValues). */
  syncTerminalBaseUrl(baseUrl) { return this.syncTerminalValues({ [TerminalClaude.BASE_URL_KEY]: baseUrl }, `points at ${baseUrl}`); }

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
  // The way chosen is recorded (perch.claude.connection, which older builds and the upgrade read) and set up as the
  // walkthrough's profile, the last used, where new Claude tabs start (note 230). Terminal claude's settings
  // (~/.claude/settings.json) are written only when the panel's box is ticked, and a value of the user's there is
  // replaced only on Replace. (Sean, 2026-11-24; note 101.)
  /** The Anthropic API key Connect Claude saved, trimmed; '' when there is none. Never sent to a page, never logged. */
  anthropicKey() { return Connections.readSecretFile(Connections.anthropicKeyFile()); }
  /** Bedrock's profile and region as Connect Claude saved them, or undefined. */
  claudeBedrock() {
    const b = this.context.globalState.get(Connections.BEDROCK_KEY);
    return b && typeof b === 'object' && typeof b.region === 'string' && b.region ? { profile: typeof b.profile === 'string' ? b.profile : '', region: b.region } : undefined;
  }
  /**
   * The AWS profile and region Bedrock's form is filled with, for Change… on profile `p` (null for Connect Claude's own
   * and Add): a Claude Bedrock profile's own when it has a region; else Connect Claude's (claudeBedrock); else the
   * default credentials, in AWS_REGION, the default AWS profile's region, or us-east-1. Change… compares its Save with
   * these (profilePanel.settingsChange). `aws`: the machine's AWS profiles, read here when not given.
   */
  bedrockFormFor(p, aws) {
    const own = p && p.vendor === 'claude' && p.way === 'bedrock' ? p.aws : null;
    if (own && own.region) return { profile: own.profile || '', region: own.region };
    const saved = this.claudeBedrock();
    if (saved) return saved;
    const dflt = (aws || Connections.awsProfiles()).find((x) => x.name === 'default');
    return { profile: '', region: process.env.AWS_REGION || (dflt && dflt.region) || 'us-east-1' };
  }
  /** The way recorded in Connect Claude, or ''. */
  claudeConnection() { const c = this.context.globalState.get(Connections.CONNECTION_KEY); return Connections.WAYS.includes(c) ? c : ''; }
  /**
   * Whether Claude profile `p` can start a process now, read afresh: a gateway's once its key's check has passed, as
   * before profiles: checked for this key, neither refused nor still out (R71). Any other way's by profileReady: the
   * pill's reading (profileProblem) can still say signed out as a sign-in lands.
   */
  claudeRuns(p) {
    const ctx = this.profileCtx();
    return p.way === 'gateway' ? this.gatewayUsable(ctx.gateway(p.gatewayFile)) : profileReady(p, ctx).ok;
  }
  /**
   * Whether Get started ticks Connect Claude (perch.claudeConnected): on the walkthrough's profile (P.walkthroughOf, as
   * the Connections page marks it), else, with none marked, Claude's last used among the profiles but the company's
   * sign-in profile, whose sign-in is a step of its own (note 821); no such profile, no tick (R68). Ticked while it can
   * run (claudeRuns).
   */
  claudeConnected() {
    const list = this.profiles.list;
    const others = Object.assign({}, list, { profiles: list.profiles.filter((q) => q.id !== P.COMPANY_SIGN_IN_ID) });
    const p = P.walkthroughOf(list) || P.lastUsed(others, 'claude');
    return !!p && this.claudeRuns(p);
  }
  /**
   * Whether a sign-in of Claude sign-in profile `p`'s folder waits (meter.signingIn), or the account its login landed
   * on is being checked (checkLanded), as adoptAccount reads them: until its verdict, the login there is none to go by.
   */
  signInUnderway(p) {
    const dir = Gateway.expandHome(p.folder || '~/.claude', require('os').homedir());
    return this.meter.signingIn(dir) || !!(this.landingFolders && this.landingFolders.has(dir));
  }
  /**
   * Whether Get started ticks its sign-in step (perch.companySignedIn, note 821): the company's sign-in profile listed,
   * the company email kept as its account (syncCompanyAccount), and able to run (profileReady), so that the step never
   * ticks on a login nothing was checked against; nor while a sign-in there waits or its account is checked
   * (signInUnderway), as VS Code's walkthrough keeps a step ticked once its context was true.
   */
  companySignedIn() {
    const p = this.profileOf(P.COMPANY_SIGN_IN_ID);
    return !!p && !!(this.accountOf(p.id) || {}).email && !this.signInUnderway(p) && profileReady(p, this.profileCtx()).ok;
  }
  /**
   * Whether the profile new tabs start on (lastProfile) can run (claudeRuns): perch.newTabReady, which Get started's
   * first run waits on for its tab (openFirstTab, note 821). No Claude profile, no; a sign-in profile, not while a
   * sign-in there waits or its account is checked (signInUnderway), so that no tab opens on a login then refused.
   */
  newTabReady(groups) {
    const p = this.profileOf(this.lastProfile('claude', groups).profile);
    return !!p && !(p.way === 'signIn' && this.signInUnderway(p)) && this.claudeRuns(p);
  }
  /**
   * The contexts that follow what Claude can run with, each sent when it changes: perch.claudeConnected (Agentic
   * Works' walkthrough ticks Connect Claude on it), perch.companySignedIn and perch.newTabReady (Get started's sign-in
   * step and its first run's tab, note 821). `groups`, here and in newTabReady: the groups of profiles as they are now,
   * where the caller has them.
   */
  syncClaudeConnected(groups) {
    this.signalConnection();   // every change of what Claude can run with comes through here: the Connections page may have a new answer
    const reads = { 'perch.claudeConnected': () => this.claudeConnected(), 'perch.companySignedIn': () => this.companySignedIn(), 'perch.newTabReady': () => this.newTabReady(groups) };
    for (const [key, read] of Object.entries(reads)) {
      let on;
      try { on = read(); } catch (e) { this.trace(`connect claude: ${key}: ${connectErrorText(e)}`); continue; }
      if (on === this.claudeShown.get(key)) continue;
      this.claudeShown.set(key, on);
      Promise.resolve(vscode.commands.executeCommand('setContext', key, on)).catch(() => { /* an older VS Code */ });
    }
  }

  // ---- Agentic Works' Connections page (notes 110, 230): perch.connectionState answers a row per profile, `profile:<id>`,
  // in the pill's order. The page asks, and is told of a change by perch.connection. The as-of times are the part's, and
  // only checks set them: a gateway file's key check (its `at`), a sign-in's usage reading (its polledAt), and a read of
  // the files and settings (conn.filesAt: start-up, a fresh ask, a stale plain ask). Building a row sets no time, so an
  // ask cannot change the answer by itself, and none raises the signal.
  /**
   * The answer as the page is given it: the rows, and the groups of profiles (note 232), their `ids` the rows' own. A
   * group's account says on its row what its use is, whether its Due date is on, and when its week resets.
   */
  connectionAnswer() {
    const groups = this.profileGroups.groups();   // once for all of it
    return { rows: this.connectionRows(groups), groups: groups.map((g) => ({ key: g.key, name: g.name, ids: g.list.map((id) => 'profile:' + id) })) };
  }

  /** The rows, from what is known now: no check is made here, and no key, token or credential goes in. */
  connectionRows(groups = this.profileGroups.groups()) {
    const rows = this.orderedProfiles().map((p) => this.profileRow(p));   // the footer list's order
    // since: when the row's state last changed, kept in memory per row; it moves only when the state does
    for (const r of rows) {
      const seen = this.conn.seen[r.id];
      if (!seen || seen.state !== r.state) this.conn.seen[r.id] = { state: r.state, since: this.now() };
      r.since = this.conn.seen[r.id].since;
    }
    for (const g of groups) for (const id of g.list) {
      const r = rows.find((x) => x.id === 'profile:' + id), use = r && this.profileGroups.use(id, r.state);
      if (use) r.use = use;
      if (r) r.due = { on: g.due.includes(id), resets: this.profileGroups.resetText(g, id) };
    }
    return rows;
  }

  /**
   * A profile's row: who it is (profileHead) and how its way is (wayState), as of its check; and what it stopped, this
   * window's tabs on it, when it is neither connected nor not checked yet.
   */
  profileRow(p) {
    const row = this.profileHead(p), s = this.wayState(p);
    row.state = s.state;
    if (s.who) row.who = s.who;
    if (s.reason) row.reason = s.reason;
    if (s.notes) row.notes = s.notes;
    const asOf = s.asOf === undefined ? this.conn.filesAt : s.asOf;
    if (typeof asOf === 'number') row.asOf = asOf;
    if (row.state !== 'connected' && row.state !== 'unchecked') {
      const n = this.sessions.filter((t) => t.profile === p.id).length;
      row.stopped = `${n} ${VENDOR[p.vendor] || p.vendor} tab${n === 1 ? '' : 's'} on this profile`;
    }
    return row;
  }

  /** A row's first fields: the profile's id, name, vendor and way; whether it is the company's, the walkthrough's, removable. */
  profileHead(p) {
    return { id: 'profile:' + p.id, name: p.name, vendor: p.vendor, way: p.way, company: !!p.company, walkthrough: p.walkthrough === true, removable: !p.company };
  }

  /**
   * How a profile's way is now, as the rows `claude` and `codex` said it of that way before profiles, for the profile's
   * own file, folder or login: `{ state, who?, reason?, asOf? }`, asOf when what it says was checked (undefined: the
   * files' read, conn.filesAt; null: never).
   */
  wayState(p) {
    const host = require('os').hostname();
    switch (`${p.vendor}:${p.way}`) {
      case 'claude:gateway': return this.gatewayState(p);
      case 'claude:signIn': return this.signInState(p);
      case 'claude:apiKey':
        return profileReady(p, this.profileCtx()).ok ? { state: 'connected', who: 'your Anthropic API key' } : { state: 'signedOut', reason: 'No API key saved.' };
      case 'claude:bedrock':   // the machine's AWS credentials (canRun('api'): those only); the profile's own region
        if (this.meter.canRun('api')) return { state: 'connected', who: p.aws && p.aws.region ? `Bedrock, ${p.aws.region}` : 'Bedrock' };
        return { state: 'signedOut', reason: `No AWS credentials were found on ${host}.` };
      case 'codex:openaiKey':
        return profileReady(p, this.profileCtx()).ok ? { state: 'connected', who: 'your OpenAI API key' } : { state: 'signedOut', reason: 'No API key saved.' };
      case 'codex:bedrock': {
        const b = this.meter.codexBedrock();
        if (this.meter.meter.awsCredentialsPresent()) return { state: 'connected', who: `Bedrock, ${b.region}` };
        return { state: 'signedOut', reason: `Codex is set to Amazon Bedrock on ${host} (${b.region}${b.profile ? ', profile ' + b.profile : ''}), and no AWS credentials were found there.` };
      }
      case 'codex:chatgpt':   // the login kept in auth.json, refused or not
        if (!codexAuth.loggedIn()) return { state: 'signedOut', reason: `Codex is not logged in on ${host}.` };
        if (this.codexLoginRefused()) return { state: 'refused', reason: `Codex's login on ${host} was refused.` };
        return { state: 'connected', who: 'ChatGPT' };
      default: return { state: 'unchecked', asOf: null };   // no way of this build's
    }
  }

  /**
   * A gateway profile's way: its file's key check (keyCheckOf). The gateway is named by the company's gateway's name for
   * the company's profile, and for a file that names one of the company's addresses; else by the file's host.
   */
  gatewayState(p) {
    const gw = this.profileCtx().gateway(p.gatewayFile);
    if (!gw.ok) return { state: 'signedOut', reason: Gateway.describe(gw) || 'The gateway file is not usable.' };
    const cg = this.companyGateway(), url = gw.vars.ANTHROPIC_BASE_URL;
    let name = cg && cg.name && (p.company || Gateway.isOneOf(url, cg.baseUrls || [])) ? cg.name : '';
    if (!name) { try { name = new URL(url).host; } catch (_) { name = 'the gateway'; } }
    const k = this.keyCheckOf(gw.file);
    if (!k || k.print !== keyPrint(gw.vars)) return { state: 'unchecked', asOf: null };
    if (k.result === 'checking') return { state: 'checking', asOf: null };
    if (k.result === 'ok') return { state: 'connected', who: name, asOf: k.at };
    if (k.result === 'refused') return { state: 'refused', reason: k.message || `${name} refused the key.`, asOf: k.at };
    // the gateway answered with an error: what it answered; no answer at all: the VPN, most often
    return { state: 'unreachable', reason: typeof k.status === 'number' ? `${name} answered ${k.status}.` : `Can't reach ${name}: on the VPN?`, asOf: k.at };
  }

  /**
   * A sign-in's way: its login's usage reading (MeterHost.usageOf: ~/.claude's is the window's, a folder's its own), its
   * errors as sentences; signed in as its account's email, when its account file has one. A login not used for a while
   * (the meter's 'idle': its access token past its time, which Claude Code renews with the next message sent on it) is
   * signed in, with a note on why it has no reading (Sean, 2026-12-05). A login on another account than the profile's is
   * signed out, saying whose it is (wrongAccountOf), whatever the meter says of it. Signed out, the reason is what its
   * last sign-in found (signInVerdict), else, with an account kept, that account; else the meter's (note 230).
   */
  signInState(p) {
    const u = this.meter.usageOf(this.signInFolder(p));
    const asOf = u.polledAt !== null ? u.polledAt : u.fetchedAt || null;
    // before the meter's answer, which may be of before a login changed outside Agentic Works; the login there is read
    // only when its folder names another account
    const wrong = this.wrongAccountOf(p) || this.signInUnconfirmed(p.id);   // on another account, or not confirmed (final review 4)
    if (wrong && this.readCredentials(p.folder || '~/.claude', require('os').homedir())) return { state: 'signedOut', reason: wrong };
    if (!u.error) {
      if (!u.limits && !u.fetchedAt) return { state: 'unchecked', asOf: null };
      const who = this.loginEmailOf(p);
      return who ? { state: 'connected', who, asOf } : { state: 'connected', asOf };
    }
    const said = String(METER_ERRORS[u.error] || u.error);
    const reason = said.charAt(0).toUpperCase() + said.slice(1) + (/[.!?]$/.test(said) ? '' : '.');
    if (u.error === 'idle') {
      const who = this.loginEmailOf(p);
      return Object.assign({ state: 'connected', notes: [reason], asOf }, who ? { who } : {});
    }
    const state = { 'no-credentials': 'signedOut', 'token-expired': 'signedOut', network: 'unreachable', 'rate-limited': 'throttled' }[u.error] || 'unchecked';
    if (state !== 'signedOut') return { state, reason, asOf };
    const kept = u.error === 'no-credentials' ? this.accountOf(p.id) : null;
    return { state, reason: this.signInVerdict(p.id) || (kept ? `Signed out (${kept.email}).` : reason), asOf };
  }

  /** A sign-in's account email (profileFolder.accountEmail), '' for none (loginOf). */
  loginEmailOf(p) { return this.loginOf(p).email; }

  /**
   * What a sign-in's account file says of its login: its email (profileFolder.accountEmail, '' for none) and its account
   * (profileAccounts.landedAccount, or null). Read again only once that file has changed, as the rows are made at each
   * change of the tabs, a profile is read at each send, and ~/.claude.json may be large.
   */
  loginOf(p) {
    const fs = require('fs'), path = require('path'), home = require('os').homedir(), folder = p.folder || '~/.claude';
    const file = path.join(isDefaultFolder(folder, home) ? home : Gateway.expandHome(folder, home), '.claude.json');
    let st = null;
    try { st = fs.statSync(file); } catch (_) { /* none there */ }
    const key = st ? `${st.ino}:${st.size}:${st.mtimeMs}` : '';
    const seen = this.accounts || (this.accounts = new Map()), was = seen.get(file);
    if (was && was.key === key) return was.login;
    const login = st ? { email: accountEmail(folder, home), account: landedAccount(folder, home) } : { email: '', account: null };
    seen.set(file, { key, login });
    return login;
  }

  /**
   * A profile from before 2026-12-05, kept for no email, takes once the account its folder's login is for (note 230,
   * "Profiles from before 2026-12-05"), at its first reading (wrongAccountOf): its email and ids, with the `refused` its
   * entry had. Only an account written at or after the login (loginSince), as checkLanded reads one: Claude Code writes
   * the login first and its account a moment later, so an older .claude.json may name the account before it (a login
   * made outside Agentic Works, a sign-in of another window's, one not confirmed before a reload); a later reading may
   * take it. Not the account it was refused on, nor one its folder's .claude.json names with no login there (that one
   * gets its account at its next sign-in, checkLanded), nor while a sign-in there waits or its landed account is read,
   * nor while what its last sign-in found (signInVerdict: refused, or not confirmed) stands. Other profiles on the same
   * account are left as they are. Once settled for a reading of .claude.json (loginOf), taken or not, or its write
   * failed (said once), it is looked at again only once that file changes. Never the company's sign-in profile, whose
   * account is the company email saved (syncCompanyAccount, note 821), maybe not saved yet when a login is there.
   */
  adoptAccount(p) {
    if (!p || p.id === P.COMPANY_SIGN_IN_ID || !this.profileOf(p.id)) return;
    const login = this.loginOf(p), seen = this.adoptSeen || (this.adoptSeen = new Map());
    if (!login.account || seen.get(p.id) === login) return;
    const home = require('os').homedir(), folder = p.folder || '~/.claude', dir = Gateway.expandHome(folder, home);
    if (this.meter.signingIn(dir) || (this.landingFolders && this.landingFolders.has(dir))) return;
    if (this.signInVerdict(p.id)) return;   // its last sign-in refused, or not confirmed: the next one settles it
    const file = this.accountsFile(), was = readAccounts(file)[p.id] || {};
    if (typeof was.email === 'string') { seen.set(p.id, login); return; }
    if (sameAccount(login.account, was.refused)) { seen.set(p.id, login); return; }
    let there = null;
    try { there = this.readCredentials(folder, home); } catch (_) { /* none to be read */ }
    if (!there) return;   // a login may come, outside Agentic Works: looked at again
    const a = landedAccount(folder, home);
    if (!a || a.writtenMs < this.loginSince(p)) return;   // written before the login: maybe the old account's; not yet
    seen.set(p.id, login);
    const entry = accountEntry(a);
    if (was.refused) entry.refused = was.refused;
    try { setAccount(file, p.id, entry); this.trace(`profiles: ${p.id}: takes the account its folder is signed in as`); }
    catch (e) { this.trace(`profiles: ${p.id}: the account its folder is signed in as could not be kept: ${(e && e.message) || e}`); }
  }

  /**
   * Whether a Claude sign-in profile's folder names another account than the one kept for it, or the account a sign-in
   * of it was refused on (note 230, "A profile on the wrong account doesn't run"): `Signed in as <other>, not <account>.`;
   * on a refused account, `Signed in as <other>, which <profile> already uses.`, by the profile whose kept account it is,
   * else `Signed in as <other>, another profile's account.`; else '' (nothing kept, none named, or another way). Says
   * nothing of whether a login is there: the folder's account file may outlive its login. A reading: it may first keep
   * the folder's account for a profile from before 2026-12-05 (adoptAccount), so it may write profile-accounts.json.
   */
  wrongAccountOf(p) {
    if (!p || p.vendor !== 'claude' || p.way !== 'signIn') return '';
    this.adoptAccount(p);
    const all = readAccounts(this.accountsFile()), entry = all[p.id];
    const current = entry ? this.loginOf(p).account : null;
    if (!current) return '';
    const want = typeof entry.email === 'string' ? entry : null;
    if (want && wrongAccount(want, current)) return `Signed in as ${current.email}, not ${want.email}.`;
    if (!sameAccount(current, entry.refused)) return '';
    // the pair may share the account its profile has kept (note 821): only a holder it doesn't let through is named
    const holders = this.profiles.list.profiles.filter((o) => o.id !== p.id && sameAccount(current, all[o.id]));
    const other = holders.find((o) => !(want && want.email && (p.id === P.COMPANY_SIGN_IN_ID) !== (o.id === P.COMPANY_SIGN_IN_ID)));
    if (holders.length && !other) return '';
    return other ? `Signed in as ${current.email}, which ${other.name} already uses.` : `Signed in as ${current.email}, another profile's account.`;
  }

  /**
   * The name of another Claude sign-in profile on profile `p`'s account, '' for none: `p`'s account is the one kept for
   * it when that has its ids, else the one its folder's login is for; the other's is as otherAccounts has it. Remove
   * asks it before signing a folder out, as that would sign the other out too (note 821).
   */
  accountSharedWith(p) {
    const kept = this.accountOf(p.id), mine = kept && kept.accountUuid && kept.organizationUuid ? kept : this.loginOf(p).account;
    if (!mine) return '';
    const other = this.otherAccounts(p.id).find((o) => sameAccount(mine, o.account));
    return other ? other.name : '';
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
      const json = JSON.stringify(this.connectionAnswer());
      if (json === c.raisedFor) return;
      c.raisedFor = json;
      return vscode.commands.executeCommand('setContext', CONNECTION_CONTEXT, ++c.number);
    }).catch((e) => { c.queued = false; this.trace(`connection: ${(e && e.message) || e}`); });
  }

  /**
   * The answer to perch.connectionState: { rows: a profile's each, groups }. { fresh: true } runs every profile's
   * checks, and reads the files and Codex's login again, together, and waits for them (conn.freshMs, 8 s at most): each
   * gateway file's key check, and each sign-in's usage reading, ~/.claude's by the window's poll; a file or folder two
   * profiles share, once. A plain ask starts those whose time is more than five minutes old, or that were never made,
   * without waiting. Answers with what is known; never throws.
   */
  async connectionState(opts) {
    const fresh = !!(opts && opts.fresh === true), c = this.conn;
    try {
      const now = this.now();
      const old = (at) => typeof at === 'number' && now - at > CONNECTION_STALE_MS;
      const jobs = () => {
        const list = [], asks = [], files = new Set(), folders = new Set(), ctx = this.profileCtx();
        let window = false;
        for (const p of this.profiles.list.profiles) {
          if (p.vendor !== 'claude') continue;
          if (p.way === 'gateway') {
            const gw = ctx.gateway(p.gatewayFile);
            if (!gw.ok || files.has(gw.file)) continue;
            files.add(gw.file);
            const k = this.keyCheckOf(gw.file), asking = this.keysAsked().get(gw.file) === keyPrint(gw.vars);
            if (fresh || (!asking && (!k || old(k.at)))) list.push(this.checkGatewayKey(gw, { again: true, quiet: true }));
          } else if (p.way === 'signIn') {
            const folder = this.signInFolder(p);
            if (!this.meter.ownReading(folder)) { window = true; continue; }   // ~/.claude: the window's reading
            if (folders.has(folder)) continue;
            folders.add(folder);
            const u = this.meter.usageOf(folder);
            if (!fresh && u.polledAt !== null && !old(u.polledAt)) continue;
            const ask = this.meter.askFolder(folder, { force: fresh });   // Check all asks; a plain ask only when due, as every window shares it (usageShare); null inside a refusal's wait
            if (ask) asks.push(ask);
          }
        }
        if (asks.length) list.push(Promise.all(asks).then(() => this.meter.emit('poll')));   // the pages told once they have come, as a poll's are
        if (window && (fresh || old(this.meter.polledAt))) list.push(this.meter.poll(undefined, { folders: false, force: fresh }));   // the window's login: not held for a folder's; a plain ask only when due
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

  /**
   * The answer's rows, with the files' time moved to now when `reread`; when building them fails, each profile's row not
   * checked (none when the list can't be had either).
   */
  answerRows(reread) {
    try {
      if (reread) this.conn.filesAt = this.now();
      return this.connectionAnswer();
    } catch (e) {
      this.trace(`connection: ${(e && e.message) || e}`);
      try { return { rows: this.orderedProfiles().map((p) => Object.assign(this.profileHead(p), { state: 'unchecked' })), groups: [] }; }
      catch (_) { return { rows: [], groups: [] }; }
    }
  }

  /** What a profile's row asks (perch.profileAction, note 230, R56): profileActions.profileAction. Never rejects. */
  profileAction(o) { return ProfileActions.profileAction(this, o); }
  /** What a group's box asks (perch.groupAction, note 232): profileActions.groupAction. Never rejects. */
  groupAction(o) { return ProfileActions.groupAction(this, o); }
  /** Whether this window's Remove is ending, signing out or deleting this profile's own folder now (profileActions). */
  removingFolder(id) { return ProfileActions.removingFolder(this, id); }

  /**
   * What the panel is shown: the ways on offer and what is set up, never a key. With a company gateway, that gateway only
   * (a tab's footer still switches backend). ~/.aws is read only once Bedrock is picked, or is the way in use. In add
   * mode (Add a Profile), every way, and what Add needs to know (addState); Bedrock's form opens once picked there.
   * Change… on a Bedrock profile: its form, open, filled as bedrockFormFor gives it (the profile's own AWS profile and
   * region, else Connect Claude's, else the default region).
   */
  connectState(ctx = this.connect) {
    const cg = this.companyGateway(), connection = this.claudeConnection(), adding = !!(ctx && ctx.add);
    const editing = adding && ctx.add.edit ? this.profileOf(ctx.add.edit) : null;
    const ownBedrock = !!editing && editing.vendor === 'claude' && editing.way === 'bedrock';
    const bedrockOpen = adding ? !!ctx.bedrockOpen || ownBedrock : !cg && (connection === 'bedrock' || !!(ctx && ctx.bedrockOpen));
    const profiles = bedrockOpen ? Connections.awsProfiles() : [];
    let loggedIn = false;
    try { loggedIn = !!(this.meter && this.meter.meter.readCredentials()); } catch (_) { /* none */ }
    const state = {
      company: cg ? { gatewayName: cg.name } : null,
      connection: connection || null,
      connected: this.claudeConnected(),
      terminal: { on: !!(ctx && ctx.terminal) },
      apiKeySet: !!this.anthropicKey(),
      bedrockOpen,
      profiles,
      bedrock: bedrockOpen ? this.bedrockFormFor(editing, profiles) : null,
      loggedIn,
    };
    if (this.meter && this.meter.takesCode()) state.takesCode = true;   // only with VS Code in a browser: its words on a sign-in
    if (adding) state.add = ProfilePanel.addState(this, ctx);
    return state;
  }

  /**
   * Agents: Connect Claude…: the panel, in an editor tab, one at a time. A hidden panel's page is gone (VS Code delivers
   * no message to it), so the host keeps the last conflicts or Saved it posted (ctx.last) and posts it again on `ready`:
   * Replace and Keep, and the terminal note, survive the gateway form or any other tab in front of the panel. With `add`
   * ({ from }: the tab Add was asked from, or ''), the panel is Add a Profile (addProfile); with `add.edit` (a
   * profile's id), Change… on that profile; without, Connect Claude's own. An open panel asked for another mode,
   * another tab's Add or another profile's Change…, turns to it. `asked` waits for the profile an Add adds, for another
   * window (addProfile): whoever asks for the panel next, or closes it, ends that wait (ctx.asked).
   */
  connectClaude({ add, asked } = {}) {
    const mode = add ? Object.assign({ from: add.from || '' }, add.edit ? { edit: add.edit } : {}) : null;
    const title = !mode ? 'Connect Claude' : mode.edit ? EDIT_PANEL_TITLE : ADD_PANEL_TITLE;
    const waits = asked ? ProfilePanel.waiter(asked) : null;
    if (this.connectPanel) {
      const ctx = this.connect;
      if (ctx.asked) ctx.asked.gone();
      ctx.asked = waits;
      if (JSON.stringify(mode) !== JSON.stringify(ctx.add)) {
        // a refused sign-in's Sign In in a Private Window was the form's it was offered in (ProfilePanel.privateSignIn)
        Object.assign(ctx, { add: mode, bedrockOpen: false, privateRetry: null });
        this.connectPanel.title = title;
        ctx.post({ type: 'state', state: this.connectState(ctx) });
      }
      this.connectPanel.reveal();
      return this.connectPanel;
    }
    const panel = vscode.window.createWebviewPanel(CONNECT_PANEL_TYPE, title, vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: this.iconRoots() });
    this.connectPanel = panel;
    const post = (m) => {
      if (m && (m.type === 'conflicts' || m.type === 'saved')) ctx.last = m;
      else if (m && m.type === 'verdict') ctx.last = null;   // the page hides Saved and the conflicts for a verdict
      Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page is gone */ });
    };
    const cg = this.companyGateway();
    // closed: the panel is gone, and an Add whose check answers after that saves nothing
    const ctx = this.connect = { panel, post, terminal: !!(cg && cg.terminal), pending: null, last: null, bedrockOpen: false, add: mode, asked: waits, closed: false };
    panel.webview.html = getConnectClaudeHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource, newTab: this.tabButton('claude') });
    // the gateway way is the gateway form's: its save, while this panel is open, is the choice (a save from a page is the
    // page's); none while it adds a profile, whose gateway is its own. A question it leaves, Replace or Keep Mine, comes
    // to the front of the panel's group, where the form hid it, and the focus stays where it is. So does a save it
    // can't record: its error is kept for the page made anew, since VS Code tells a hidden page nothing, and said once
    const onSaved = (gw, { from } = {}) => {
      if (from === 'page' || ctx.add) return;
      this.connectSaved('gateway', { gw }, ctx, post).then(() => { if (!ctx.closed && (ctx.last || {}).type === 'conflicts') panel.reveal(undefined, true); },
        (e) => {
          if (ctx.closed) return;
          const said = { type: 'verdict', way: 'gateway', text: connectErrorText(e), ok: false, canForce: false };
          post(said); ctx.last = said; panel.reveal(undefined, true);
        });
    };
    this.onGatewaySaved.add(onSaved);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      // said under the way it came from: Add's under its form's section, Sign In in a Private Window's under Sign In…
      const way = msg.type === 'addProfile' ? addSection(msg) : msg.type === 'privateSignIn' ? 'signIn' : String(msg.type || '');
      this.connectMessage(msg, ctx).catch((e) => post({ type: 'verdict', way, text: connectErrorText(e), ok: false, canForce: false }));
    });
    panel.onDidDispose(() => { ctx.closed = true; if (ctx.asked) ctx.asked.gone(); this.onGatewaySaved.delete(onSaved); if (this.connectPanel === panel) { this.connectPanel = null; this.connect = null; } });
    return panel;
  }

  async connectMessage(msg, ctx, post = ctx.post) {
    // Add a Profile and Change…: their own messages (src/profilePanel.js), and Bedrock's pick; Connect Claude's own ways
    // are not their mode's
    if (ctx.add) {
      if (msg.type === 'ready') post({ type: 'state', state: this.connectState(ctx) });
      else if (msg.type === 'bedrockPick') { ctx.bedrockOpen = true; post({ type: 'state', state: this.connectState(ctx) }); }
      else if (msg.type === 'addProfile' || msg.type === 'privateSignIn') {
        const work = msg.type === 'addProfile' ? ProfilePanel.addFromPanel(this, msg, ctx, post) : ProfilePanel.privateSignIn(this, msg, ctx, post);
        await (ctx.asked ? ctx.asked.during(work) : work);
      }
      return;
    }
    // what is said once a check or a sign-in has answered: nothing, when the panel has turned to a profile's form since,
    // whose page would show it under that form's ways (Minor 3). A check's answer is then dropped as well (gone)
    const mine = (m) => { if (!ctx.add) post(m); }, gone = () => !!ctx.add;
    const verdict = (way, text, ok = false, canForce = false) => mine({ type: 'verdict', way, text, ok, canForce });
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
      // the form in this panel's group, in front of it: beside it, past the chats' group Perch locks, VS Code split the
      // window (Sean, 2026-12-20). A page has its own form
      case 'gateway': if (!ctx.page) this.setUpGateway(ctx.panel.viewColumn); return;
      case 'subscription': {
        // ~/.claude is signed in for the sign-in profile connectSaved sets up: given its account, and the account the
        // login lands on checked as that profile's (note 230). Log In in a Private Window, offered with a refusal where
        // one can be opened here (`privateRetry`), is this again with its page in a private window (msg.privateWindow)
        const w = this.walkthroughSignIn(), privateWindow = msg.privateWindow === true;
        // signed in already: connected at once, unless that login's account is another profile's (rule 2, as Use This
        // Login checks it), or not the account kept for the profile set up (rule 1: a refused login stays in ~/.claude),
        // which that profile would otherwise be connected on. Then a sign-in opens, as when signed out, for another
        // account to land in its place. Judged as checkLanded judges a landed login, so a login just refused is refused
        // here too, and Log In, or Log In in a Private Window, signs in again
        let taken = '';
        if (this.meter.meter.readCredentials()) {
          const held = landedAccount('~/.claude', require('os').homedir());
          const want = w.listed ? this.accountOf(w.p.id) : null;
          const v = held ? judge({ want, landed: held, others: this.otherAccounts(w.p.id) }) : { ok: true };
          if (v.ok) { await this.connectSaved('subscription', {}, ctx, post); return; }
          const why = v.other ? `which ${v.other} already uses` : `not ${want.email}`;
          taken = `~/.claude is signed in as ${held.email}, ${why}. Sign in as ${w.email || 'another account'} ${this.meter.signInWhere()}; this panel notes it when you are done.`;
        }
        verdict('subscription', taken || `Sign in ${this.meter.signInWhere()}; this panel notes it when you are done.`, true);
        // the company's sign-in profile, listed on ~/.claude (a company file with no gateway): its page goes to the
        // company's program, as every sign-in of that profile's does (signInProgramFor, note 821)
        const program = w.listed ? this.signInProgramFor(w.p, privateWindow) : null;
        const opened = await this.meter.login({ email: w.email, privateWindow, program });
        if (opened && w.listed) this.signInStarted(w.p);
        // none opened: none could be, or the one waiting is a profile folder's, which would never sign ~/.claude in
        if (!opened && !this.meter.signingIn()) { verdict('subscription', this.meter.busy() ? this.meter.otherWaiting('Log In') : 'No sign-in could be opened here.'); return; }
        if (!(await this.meter.waitForLogin())) { verdict('subscription', this.meter.endedText() || "The sign-in didn't finish. Press Log In to try again."); return; }
        // refused, or not confirmed: said in the panel, and neither connected nor saved
        const landed = await this.checkLanded(w.p, this.loginSince(w.p), { unlisted: !w.listed });
        if (!landed.ok && landed.rule && landed.text && await this.meter.privateOffered()) {
          mine({ type: 'verdict', way: 'subscription', text: landed.text, ok: false, canForce: false, privateRetry: true });
          return;
        }
        if (!landed.ok) { verdict('subscription', landed.text || "The sign-in didn't finish. Press Log In to try again."); return; }
        await this.connectSaved('subscription', {}, ctx, mine);   // signed in: so recorded, whatever the panel shows now
        return;
      }
      case 'apiKey': {
        const key = String(msg.key || '').trim();   // a key pasted with spaces or a newline: trimmed before the check and the save
        if (!key) { verdict('apiKey', 'A key is needed.'); return; }
        const check = await checkAnthropicKey(key);
        if (gone()) return;
        if (check.verdict !== 'works') { verdict('apiKey', check.text); return; }
        Gateway.writeSecretFile(Connections.anthropicKeyFile(), key);
        await this.connectSaved('apiKey', {}, ctx, mine);
        return;
      }
      case 'bedrockPick': ctx.bedrockOpen = true; post({ type: 'state', state: this.connectState(ctx) }); return;
      case 'bedrock': {
        // no AWS CLI: what to do (not an error), and Save anyway (Connections.checkBedrockForm)
        const b = await Connections.checkBedrockForm(msg, { run: this.runArgv });
        if (gone()) return;
        if (!b.save) { verdict('bedrock', b.text, b.ok, b.canForce); return; }
        await this.context.globalState.update(Connections.BEDROCK_KEY, { profile: b.profile, region: b.region });
        await this.connectSaved('bedrock', {}, ctx, mine);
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
        if (!this.tabButton('claude')) return;   // nor one the company's or the person's setting hides (note 822)
        // Agentic Works', when Agentic Works is there; else Agents' own. In this window, as the form is, also beside a tab
        // on another window's chat
        this.stays.fromPage(() => Promise.resolve().then(() => vscode.commands.executeCommand('agenticWorks.newClaudeTab', { own: true }))
          .catch(() => vscode.commands.executeCommand('perch.newClaude', { own: true })))
          .catch((e) => this.trace(`connect claude: ${connectErrorText(e)}`));
        return;
      default:
    }
  }

  /**
   * A way saved: recorded, set up as the walkthrough's profile (setUpWalkthroughProfile), and, with the terminal box
   * ticked, terminal claude's settings planned against what the file holds and what Agentic Works wrote there before. The
   * user's own values go to the page first (masked where their name says token, key or secret); Replace or Keep finishes
   * the write (finishTerminal).
   */
  async connectSaved(way, o = {}, ctx = this.connect, post = ctx ? ctx.post : () => {}) {
    await this.context.globalState.update(Connections.CONNECTION_KEY, way);   // recorded even when its profile can't be set up (R70)
    this.setUpWalkthroughProfile(way);
    this.syncClaudeConnected();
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
    if (cg) {
      Object.assign(env, cg.env);
      // its model names as the file has them: fitted to the key's models when it was saved (Gateway.fitModels), as the tabs use them
      for (const k of Object.keys(env)) if (Gateway.isModelVar(k) && gw.vars[k]) env[k] = gw.vars[k];
    } else for (const k of Gateway.MODEL_VARS) if (gw.vars[k]) env[k] = gw.vars[k];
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
   * A gateway saved again: where Agentic Works wrote terminal claude's gateway, its address and model names follow the
   * file's (syncTerminalValues; the names as saved, fitted to the key's models by Gateway.fitModels), and Agentic Works'
   * own key file for it the file's key.
   */
  terminalFollowsGateway(gw) {
    if (!gw || !gw.ok) return;
    const written = this.terminalWritten();
    const keyFile = Connections.gatewayKeyFile(), key = Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '';
    if (key && written.apiKeyHelper && written.apiKeyHelper === TerminalClaude.desiredSettings('apiKey', { keyFile }).apiKeyHelper && Connections.readSecretFile(keyFile) !== key) {
      try { Gateway.writeSecretFile(keyFile, key); } catch (e) { this.trace(`terminal claude: the gateway key file not written: ${connectErrorText(e)}`); }
    }
    if (written[TerminalClaude.BASE_URL_KEY]) this.syncTerminalBaseUrl(gw.vars.ANTHROPIC_BASE_URL);
    const models = {};
    for (const k of Object.keys(written)) if (k.startsWith('env.') && Gateway.isModelVar(k.slice(4)) && gw.vars[k.slice(4)]) models[k] = gw.vars[k.slice(4)];
    if (Object.keys(models).length) this.syncTerminalValues(models, "uses the gateway file's model names");
  }

  /** Read both agents' model lists. Codex is a file read; Claude starts its CLI without sending a message. */
  loadCatalogs(force) {
    if (this.loading && !force) return this.loading;
    const apply = (kind, cat) => {
      if (!cat) return;
      this.catalog[kind] = cat;
      if (Array.isArray(cat.commands)) this.setCommands(kind, cat.commands);
      this.listCame(this.sessions.filter((s) => s.kind === kind));
    };
    try { apply('codex', loadCodexModels()); } catch (_) { /* keep the fallback lists */ }
    // Claude's models are named by where they run: on Bedrock `us.anthropic.claude-fable-5-1`, "Fable"; on the subscription
    // `claude-fable-5-1`, "Fable 5.1". This list is the subscription's: a sign-in's on ~/.claude, loaded as its tabs run,
    // so it holds what they run and not the names, the gateway or the cloud that the environment or ~/.claude/settings.json
    // gives. A profile with models of its own has them loaded for it (profileCatalog). Only the latest load is kept, so a
    // slower one started before cannot put older names back (seen 2026-10-27: a subscription tab given Bedrock's id).
    // Asked again (Agents: Refresh Model Lists), the profiles' own lists are loaded again too.
    if (force) this.profileCatalogs.clear();
    const gen = this.catalogGen = (this.catalogGen || 0) + 1;
    this.loading = this.loadWindowCatalog()
      .then((cat) => { if (gen === this.catalogGen && cat) apply('claude', cat); })
      .catch(() => { /* keep the fallback lists */ });
    return this.loading;
  }
  /**
   * The window's own Claude list, a sign-in's on ~/.claude. It is loaded in every window, on a sign-in or not, so a
   * switch-off of Claude Code's side traffic in ~/.claude/settings.json counts, though a sign-in's tab puts it aside; a
   * pinned gateway's doesn't (Gateway.TRAFFIC_VAR).
   */
  async loadWindowCatalog() {
    const { pinned, opts } = claudeLaunchOf({ way: 'signIn' }, this.profileCtx()), settings = launchSettings(opts);
    if (!pinned) delete settings.env[Gateway.TRAFFIC_VAR];
    return this.loadClaudeCatalog(opts, settings);
  }
  /** Claude Code's model list as a tab's process has it, with the settings and the environment of its launch (`opts`, claudeLaunchOf's). */
  async loadClaudeCatalog(opts, settings = launchSettings(opts)) {
    return loadClaudeModels({ cwd: cwd(), executable: program('claude').path || undefined, settings, env: opts.env, unset: opts.unset });
  }
  /**
   * The models a Claude profile's tabs may choose. A gateway's: its file's (gatewayCatalog). Bedrock's, an Anthropic API
   * key's, and a sign-in's in a folder of its own: its own, loaded once in the background with the settings and
   * environment its process gets, and kept by its id. Until it comes (or if it never does), a key and a sign-in's folder
   * have the subscription's, whose ids they share; Bedrock has none, as its ids are not the subscription's, and a tab's
   * model is launched as it is (launchModel would give a Bedrock id the subscription's name for it). A sign-in's on
   * ~/.claude: the subscription's.
   */
  profileCatalog(p) {
    if (p.way === 'gateway') return this.gatewayCatalog(this.profileCtx().gateway(p.gatewayFile));
    if (!ownModels(p)) return this.catalog.claude || null;
    const kept = this.profileCatalogs.get(p.id);
    if (!kept) this.loadProfileCatalog(p);
    return (kept && kept.cat) || (p.way === 'bedrock' ? null : this.catalog.claude || null);
  }
  /** Whether a profile has a list of its own (profileCatalog) that isn't here: not come yet, or never to come. */
  standsIn(p) { const kept = this.profileCatalogs.get(p.id); return ownModels(p) && !(kept && kept.cat); }
  /**
   * A profile's own list holds for the launch it was loaded with (loadProfileCatalog). As the profile has just been
   * changed, or a tab's process starts on it with `opts`: where that is another launch now (a key, or Bedrock's profile
   * or region, saved in Change…; other models named for Bedrock in ~/.claude/settings.json), the list goes, and is loaded
   * again as it is next asked for.
   */
  modelsFollow(p, opts) {
    const kept = this.profileCatalogs.get(p.id);
    if (kept && kept.launch !== listLaunch(opts || claudeLaunchOf(p, this.profileCtx()).opts)) this.profileCatalogs.delete(p.id);
  }
  /**
   * The models a profile would run, as far as they are here, loading none (switchTo, R45): Codex's for a Codex profile;
   * a gateway's as last asked for (askModels); a profile's own once its load has begun, with profileCatalog's stand-in
   * until they come; else the subscription's. Null for none yet.
   */
  loadedModels(p) {
    if (p.vendor === 'codex') return this.catalog.codex || null;
    if (p.way === 'gateway') return this.gatewayLists.get(p.id) || null;
    if (!ownModels(p)) return this.catalog.claude || null;
    const kept = this.profileCatalogs.get(p.id);
    return kept ? kept.cat || (p.way === 'bedrock' ? null : this.catalog.claude || null) : null;
  }
  /**
   * A page asks for the models profile `id` would run, as its submenu opens in the footer's list (R45): a Claude
   * profile's are loaded if they are not yet (profileCatalog: Claude Code's list for Bedrock, an API key or a folder of
   * its own; a gateway's file read, and the gateway asked); the tabs are drawn again when there is more to show, now or
   * as it comes.
   */
  askModels(id) {
    const p = this.profileOf(id);
    if (!p || p.vendor !== 'claude') return;
    const was = JSON.stringify(this.loadedModels(p)), cat = this.profileCatalog(p);
    if (p.way === 'gateway') this.gatewayLists.set(p.id, cat);
    if (JSON.stringify(this.loadedModels(p)) !== was) this.sendTabs();
  }
  /** The models of every listed profile, either vendor's, as far as they are here: the "+" list's submenus (note 221). */
  newTabModels() {
    const out = {};
    for (const p of this.orderedProfiles()) { const cat = this.loadedModels(p); if (cat) out[p.id] = switchModels(p.vendor, cat); }
    return out;
  }
  /**
   * A pick in the "+" list (note 221): a tab on that profile, and on the model and effort picked under it, noted as a
   * pick in the footer is. A Claude profile's own name: the model and effort last chosen on it, as a tab moved to it
   * takes them (settleBackend); none noted there, the settings', as any new tab. No profile named: as before. A profile
   * no longer listed, or of the other vendor: a warning, no tab. A group's row (`group`, its key; note 232): a tab that
   * follows it, on the account its first message would go to, and on the group's model and effort (choiceOn); a profile
   * in a group: one set to that account.
   */
  openNew(msg, ui = this.here) {
    const name = typeof msg.name === 'string' ? msg.name : '';   // typed at the top of the list
    const groups = this.profileGroups, byGroup = typeof msg.group === 'string', group = byGroup ? groups.named(msg.group) : null;
    if (!byGroup && typeof msg.profile !== 'string') { this.addChat(msg.kind, msg.gateway === undefined ? { name } : { name, gateway: !!msg.gateway }, ui); return; }   // no flag: the default for new tabs decides
    const p = this.profileOf(!byGroup ? msg.profile : group ? groups.startsOn(group, typeof msg.model === 'string' ? msg.model : undefined) : '');
    if (!p || p.vendor !== msg.kind) { ui.message({ level: 'warn', text: `Perch: that ${byGroup ? 'group' : 'profile'} is no longer listed.` }); return; }
    const s = this.addChat(msg.kind, { profile: p.id, name, alone: !byGroup && !!groups.groupOf(p.id) }, ui);
    if (!s) return;
    if (typeof msg.model === 'string') { s.setModel(msg.model); s.setEffort(typeof msg.effort === 'string' ? msg.effort : ''); this.sendTabs(); }
    // its model and effort not yet chosen for a profile: settled on this one as on a move to it
    else if (s.kind === 'claude' && s.choiceOn(p.id)) { s.chosenOn = ''; s.settleBackend(); s.reconcile(); this.persist(); this.sendTabs(); }
  }
  /** The gateways' lists the pages have asked for (askModels), as each file and the gateway's own list give them now. */
  keepGatewayLists() {
    for (const id of [...this.gatewayLists.keys()]) {
      const p = this.profileOf(id);
      if (p && p.way === 'gateway') this.gatewayLists.set(id, this.gatewayList(this.profileCtx().gateway(p.gatewayFile)));
      else this.gatewayLists.delete(id);
    }
  }
  /**
   * Load a profile's own models (profileCatalog), as its process would start now; the tabs on it are redrawn when they
   * come. A list that couldn't be had holds for no launch: it is asked for again once a process starts on the profile, or
   * the profile is changed (modelsFollow), and not as the tabs are drawn.
   */
  loadProfileCatalog(p) {
    const { opts } = claudeLaunchOf(p, this.profileCtx()), entry = { cat: null, launch: listLaunch(opts) };
    const none = () => { entry.launch = ''; };
    this.profileCatalogs.set(p.id, entry);
    // a sign-in's folder is made ready first, as for its process (one that can't be is said in the output)
    if (this.prepareProfile(p)) { none(); return; }
    this.loadClaudeCatalog(opts).then((cat) => {
      if (!cat) { none(); return; }
      if (this.profileCatalogs.get(p.id) !== entry) return;   // loaded again since
      entry.cat = cat;
      this.listCame(this.sessions.filter((s) => s.kind === 'claude' && s.profile === p.id));
    }, (e) => { none(); this.trace(`profile ${p.id}: its models could not be listed: ${(e && e.message) || e}`); });
  }
  /**
   * The model list `tabs` choose from has come: an effort a tab's model doesn't take there goes, and so does fast mode on
   * a model without it: let go, its process told, and fast mode's going said where a turn runs. A tab whose own list is
   * still to come is not judged by this one (Session.standIn). The tabs are drawn again.
   */
  listCame(tabs) {
    let changed = false;
    for (const s of tabs) {
      if (s.reconcile()) { changed = true; s.tellChoice({ effort: true }); }
      if (s.settleFast()) { changed = true; s.fastGone(); }
    }
    if (changed) this.persist();
    this.sendTabs();
  }

  // ---- profiles (note 230): the named ways a Claude tab connects, one list for the machine (src/profileStore.js)
  /**
   * The list, at activation: the company's profiles follow the company file, the gateway's and its sign-in profile
   * (note 821), whose account follows the company email saved (syncCompanyAccount); and an install that ran before
   * gets the profiles its tabs, Connect Claude and Codex's backend were on, once (perch.profiles.upgraded). A list that
   * can't be written is used as read, and the upgrade waits for a start that can write it.
   */
  setUpProfiles(ranBefore) {
    const gs = this.context.globalState, c = this.company();
    this.profiles = new ProfileStore({ onChange: () => { if (this.profilesReady) this.profileGroups.changed(); } });   // the groups go by it too; changed() draws the tabs
    this.profileWarns = new Map();   // id -> { key, at, problem } (profileProblem)
    // the icons picked for profiles, by id: a file that can't be read now leaves every profile on its way's, and is said
    this.iconPicks = {}; this.iconsUnreadable = false; this.readIconPicks();
    // a company file there that can't be read (an installer still writing it, say) leaves the company's profiles as
    // they are. On a list that held a Claude profile before this start, new tabs keep starting where they did, though
    // the sign-in profile comes first (holdLast); on a new machine they start on it.
    if (c.ok || c.missing) {
      this.updateProfiles((l) => {
        const holdLast = l.profiles.some((p) => p.vendor === 'claude');
        const withGateway = P.ensureCompany(l, c.ok ? { name: c.company.name } : null);
        return P.ensureCompanySignIn(withGateway, c.ok ? this.companySignInEntry(withGateway, c) : null, { holdLast });
      }, 'the company\'s profiles');
    } else this.trace(`profiles: the company's profile is left as it is: ${c.error}`);
    this.syncCompanyAccount();
    // at every start, not only the upgrade's: an earlier build of this one may have run the upgrade (R24)
    this.openAiKeyMoved = this.moveOpenAiKey();
    if (gs.get(PROFILES_UPGRADED_KEY) === true) return;
    // Codex's backend, any value an earlier build set, as its tabs read it; never set, none (R25)
    const codexBackend = gs.get(CODEX_BACKEND_KEY) === undefined ? '' : this.legacyCodexBackend();
    const o = { ranBefore, connection: this.claudeConnection(), newTabsOnGateway: gs.get(GATEWAY_DEFAULT_KEY) === true, windowBackend: this.meter.backend(), codexBackend, ctx: this.profileCtx() };
    if (this.updateProfiles((l) => upgradeInstall(l, o), 'the upgrade')) gs.update(PROFILES_UPGRADED_KEY, true);
  }
  /** The company file's signIn, `{ name, browserCommand }`, while the file loads with one; else null (note 821). */
  companySignIn() { const c = this.company(); return (c.ok && c.company.signIn) || null; }
  /**
   * What the company's sign-in profile is kept or added as in `list` (P.ensureCompanySignIn's entry), for company file
   * `c` as read: null when it names none. Listed, its folder as it is: a locked profile can't be removed and added
   * again to move it. Coming back after a file without it, the folder it had (note 821): its own while that is on disk
   * (Windows has none), else ~/.claude while no Claude sign-in profile has it and its account there is the one kept for
   * this profile, by its ids. Else as Add chooses a folder (profilePanel's addState): ~/.claude while no Claude sign-in
   * profile has it and it holds no login, else a folder of its own, made, which Windows doesn't get: there it isn't
   * added, and the output says so. Another account's login in ~/.claude is never taken: the email may not be saved yet.
   */
  companySignInEntry(list, c, platform = process.platform) {
    const signIn = c && c.ok ? c.company.signIn : null;
    if (!signIn) return null;
    const listed = P.byId(list, P.COMPANY_SIGN_IN_ID);
    if (listed) return { name: signIn.name, folder: listed.folder };
    const home = require('os').homedir(), own = folderFor(P.COMPANY_SIGN_IN_ID, home);
    const ownFolder = { name: signIn.name, folder: Gateway.tildePath(own, home), made: { folder: true } };
    if (platform !== 'win32' && require('fs').existsSync(own)) return ownFolder;
    const taken = list.profiles.some((p) => p.vendor === 'claude' && p.way === 'signIn' && isDefaultFolder(p.folder || '~/.claude', home));
    const kept = readAccounts(this.accountsFile())[P.COMPANY_SIGN_IN_ID];
    if (!taken && sameAccount(kept, landedAccount('~/.claude', home))) return { name: signIn.name, folder: '~/.claude' };
    // a login there when it reads, or when ~/.claude.json names its account, as Add's claudeLogin
    const loggedIn = () => { try { return !!this.meter.credentialsOf(); } catch (_) { return false; } };
    if (!taken && !accountEmail('~/.claude', home) && !loggedIn()) return { name: signIn.name, folder: '~/.claude' };
    if (platform === 'win32') {
      this.trace('profiles: the company\'s sign-in profile isn\'t added: ~/.claude is another profile\'s or holds a login, and a folder of its own isn\'t offered on Windows');
      return null;
    }
    return ownFolder;
  }
  /**
   * The company's sign-in profile's account (note 821), its entry in profile-accounts.json, machine-wide as the list
   * is: the company email saved (EMAIL_KEY, as companyEmail reads it). An entry with no email takes it. One with
   * another email takes it, its ids and `refused` dropped so that the next sign-in keeps new ones, when a save has just
   * happened here (`saved`: perch.companyEmailSaved), or when this install's saved email has changed since it last took
   * one (its mark, COMPANY_SIGN_IN_EMAIL_KEY): another install still holding an older address doesn't flip it back,
   * and the ids kept stay. Nothing with the profile not listed or no email saved. A file that can't be written is said
   * in the output, and the mark waits for a start that can write it.
   */
  syncCompanyAccount({ saved = false } = {}) {
    const id = P.COMPANY_SIGN_IN_ID, gs = this.context.globalState;
    if (!this.profileOf(id)) return;
    const c = this.company(), email = companyEmail(c.ok ? c.company : null, gs.get(EMAIL_KEY));
    if (!email) return;
    const mark = gs.get(COMPANY_SIGN_IN_EMAIL_KEY), changed = typeof mark === 'string' && mark !== '' && mark !== email;
    try {
      const file = this.accountsFile(), kept = (readAccounts(file)[id] || {}).email;
      if (typeof kept !== 'string') {
        setAccount(file, id, { email });
        this.trace(`profiles: ${id}: its account is the company email saved`);
      } else if (kept.trim().toLowerCase() !== email && (saved || changed)) {
        setAccount(file, id, { email });
        this.trace(`profiles: ${id}: its account follows the company email saved, which changed; the ids kept for the one before are dropped`);
      }
    } catch (e) { this.trace(`profiles: ${id}: its account could not be kept: ${(e && e.message) || e}`); return; }
    if (mark !== email) gs.update(COMPANY_SIGN_IN_EMAIL_KEY, email);
  }
  /**
   * The OpenAI key an earlier build kept in VS Code's secret storage, moved into its file (MeterHost.moveCodexKey), which
   * an OpenAI key profile reads: said in the output, the key never. A file holding another key keeps it, and the secret
   * stays. Secret storage that can't be read is said for what is known of it (R29). Resolves once done; never rejects.
   */
  async moveOpenAiKey() {
    const r = await this.meter.moveCodexKey(Gateway.expandHome(Connections.OPENAI_KEY_FILE, require('os').homedir()), Connections.OPENAI_KEY_FILE);
    if (r.moved) {
      this.trace(`profiles: the OpenAI key moved from VS Code's secret storage to ${Connections.OPENAI_KEY_FILE}`);
      if (!this.closing) { this.profileWarns.clear(); this.sendTabs(); this.signalConnection(); }   // a profile on it reads it now
    } else if (r.unreadable) this.trace(`profiles: Secret storage can't be read (${r.unreadable}); an OpenAI key there, if any, stays there.`);
    else if (r.kept) this.trace(`profiles: the OpenAI key in VS Code's secret storage is kept there: ${r.kept}`);
  }
  /**
   * The list changed by `fn` (list -> list), judged on the file as read now, and written unless nothing changed
   * (ProfileStore.update); null when it can't be, which is said in the output (R6).
   */
  updateProfiles(fn, what) {
    try { return this.profiles.update(fn); }
    catch (e) {
      this.profilesError = String((e && e.message) || e);   // the last, for a tab's note (profileSetUpNote)
      this.trace(`profiles: ${what}: ${this.profilesError}`);
      return null;
    }
  }
  /** What a tab says when its way's profile can't be made: why, as the list's store said it last. */
  profileSetUpNote() {
    return `This tab's profile can't be set up: ${String(this.profilesError || 'the profiles file could not be written').replace(/\.$/, '')}. Fix the profiles file, then send the message again.`;
  }
  /**
   * The id of the profile for one of today's ways (profileUpgrade.profileForWay): the company's, one listed for the same
   * place, else a new one. Null when the list can't be written. The footer's backend menu and new tabs come here. With a
   * company file, the gateway's is the company's profile (withCompany).
   */
  profileIdForWay(way) {
    const ctx = this.profileCtx();
    let id = null;
    const fn = (l) => { const r = profileForWay(this.withCompany(l, way), way, ctx); id = r.id; return r.list; };
    return this.updateProfiles(fn, `the profile for ${way}`) ? id : null;
  }
  /**
   * `list` as a way's profile is looked for in it: for the gateway with a usable company file, with the company's profile,
   * made here too when the start that should have made it could not read the list; else as it is.
   */
  withCompany(list, way) {
    const c = way === 'gateway' ? this.company() : null;
    return c && c.ok ? P.ensureCompany(list, { name: c.company.name }) : list;
  }
  /**
   * Connect Claude's way set up as the walkthrough's profile, and made Claude's last used (profileUpgrade's
   * setUpWalkthrough), the company's profile listed as for profileIdForWay (withCompany). The walkthrough's own, edited
   * to the new target: the tabs on it take that up as after Change… (tabsFollow). Said in the output: which profile, by
   * name and id, and whether it was made, reused or edited. Its id; null when the list can't be written, which is said
   * in the output too (R70).
   */
  setUpWalkthroughProfile(way) {
    const ctx = this.profileCtx();
    let r = null;
    const list = this.updateProfiles((l) => { r = setUpWalkthrough(this.withCompany(l, way), way, ctx); return r.list; }, `Connect Claude's profile for ${way}`);
    if (!list) return null;
    const p = P.byId(list, r.id);
    this.trace(`profiles: Connect Claude's profile for ${way}: ${p.name} (${p.id}), ${r.edited ? 'edited; the tabs on it take up the change' : r.made ? 'made' : 'reused'}`);
    if (r.edited) { ProfilePanel.tabsFollow(this, p); this.sendTabs(); }
    return r.id;
  }
  /**
   * Where a Claude tab asked onto one of today's ways goes, as `{ profile, wayWanted }` (Session): the way's profile; or,
   * the list can't be written, no profile yet and the way itself, which the tab keeps until a send can make it. No way
   * ('') is no profile, which follows the window's backend.
   */
  profileOrWay(way) {
    const id = way ? this.profileIdForWay(way) : '';
    return id === null ? { profile: '', wayWanted: way } : { profile: id, wayWanted: '' };
  }
  /** A message was sent on this profile: its vendor's last used, which new tabs start on. */
  noteProfileUsed(id) { this.updateProfiles((l) => P.noteUsed(l, id), 'the last used'); }
  /** A profile by id, or null: none asked, or none listed. */
  profileOf(id) { return id && this.profiles ? P.byId(this.profiles.list, id) : null; }
  /**
   * Whether the tabs show a profile's warning (profileLaunch.profileReady, not ok), and why, as the pill's tooltip says
   * it: a ChatGPT login Codex has refused is said as refused (as codexHeldNote says it), not as signed out. What that
   * reads is read at most once in PROFILE_WARN_MS for the profile as it is listed, however often the tabs are drawn, as
   * on macOS a read of ~/.claude's login may run `security`. A send's own checks read afresh, and what they read is what
   * the tabs show next (profileChecked).
   * @returns {{ warn: boolean, why: string }}
   */
  profileProblem(p) {
    const was = this.profileWarns.get(p.id);
    if (was && was.key === JSON.stringify(p) && Date.now() - was.at < PROFILE_WARN_MS) return was.problem;
    return this.profileChecked(p, profileReady(p, this.profileCtx()));
  }
  /**
   * Profile `p` has just been read (profileReady's `r`), by the tabs (profileProblem) or by a send's own check: what the
   * pill says of it from now on, for PROFILE_WARN_MS, so that it agrees with what the send found (a gateway file filled
   * in a moment ago, say) without reading it again. Returns that, as profileProblem does.
   */
  profileChecked(p, r) {
    const refused = !r.ok && p.vendor === 'codex' && p.way === 'chatgpt' && codexAuth.loggedIn() && this.codexLoginRefused();
    const problem = r.ok ? { warn: false, why: '' } : { warn: true, why: refused ? `Its login on ${require('os').hostname()} was refused.` : String(r.reason || '') };
    this.profileWarns.set(p.id, { key: JSON.stringify(p), at: Date.now(), problem });
    return problem;
  }
  /**
   * A vendor's last used profile, as `{ profile, wayWanted }` (profileOrWay); none for none listed. One in a group
   * stands for the group (note 232): it is the account a new tab's first message would go to.
   */
  lastProfile(kind = 'claude', groups = undefined) {
    const last = P.lastUsed(this.profiles.list, kind), group = last ? this.profileGroups.groupOf(last.id, groups) : null;
    const profile = group ? this.profileGroups.startsOn(group, defaultModel(kind), groups) : last ? last.id : '';
    return { profile, wayWanted: '' };
  }
  /**
   * Where a tab goes back on a vendor (switchVendor), as profileOrWay gives it: the profile it left there (a way, from an
   * older build), else the last used.
   */
  profileBack(back, kind = 'claude') {
    if (back && typeof back.profile === 'string') return { profile: back.profile, wayWanted: '' };
    if (back) return this.profileOrWay(legacyWay({ kind, gateway: back.gateway, own: back.own }, { windowBackend: this.meter.backend(), codexBackend: this.legacyCodexBackend() }));
    return this.lastProfile(kind);
  }
  /** The backend an earlier build ran every Codex tab on ('chatgpt', 'api' or 'bedrock'), for its tabs' way (legacyWay). */
  legacyCodexBackend() { const v = this.context.globalState.get(CODEX_BACKEND_KEY); return v === 'api' || v === 'bedrock' ? v : 'chatgpt'; }
  /**
   * Where a new Claude tab starts, as profileOrWay gives it: the gateway asked for, or not; else the profile last used
   * (design 230, New tabs), and until there is one a new conversation starts on firstWay's. No profile follows the
   * window's backend.
   */
  newTabProfile(gateway, resume) {
    if (gateway !== undefined) return this.profileOrWay(gateway ? 'gateway' : '');
    const way = resume ? null : this.firstWay();
    return way ? this.profileOrWay(way) : this.lastProfile();
  }
  /**
   * The way a new conversation starts on until a message has gone on a Claude profile (none noted as last used), in
   * today's order (D1, R43): Connect Claude's way, then an earlier build's gateway for new tabs, then the default
   * backend's setting; nothing writes those on a pick any more, so after that they would hold new tabs where they were.
   * Null for none of these, or once a profile is noted.
   */
  firstWay() {
    if ((this.profiles.list.last || {}).claude) return null;
    const chosen = Connections.newTabBackend(this.context.globalState.get(Connections.CONNECTION_KEY));
    if (chosen) return legacyWay(Object.assign({ kind: 'claude' }, chosen), { windowBackend: this.meter.backend() });
    const remembered = this.context.globalState.get(GATEWAY_DEFAULT_KEY);   // where an earlier build's footer last put a Claude tab
    return (remembered === undefined ? cfg('claude.defaultBackend') === 'gateway' : remembered === true) ? 'gateway' : null;
  }
  /**
   * The profile newTabProfile would start a new conversation on, or null for none. A look, which writes nothing: one a
   * way has none for yet is as it would be made. `groups`: as lastProfile takes them.
   */
  nextProfile(groups) {
    const way = this.firstWay();
    if (!way) return this.profileOf(this.lastProfile('claude', groups).profile);
    if (!this.profiles.ok) return null;   // profiles.json can't be read: none can be made, and the tab has none (profileOrWay)
    const r = profileForWay(this.withCompany(this.profiles.list, way), way, this.profileCtx());
    return P.byId(r.list, r.id);
  }
  /** What a profile is read and run with (profileLaunch's and profileUpgrade's ctx), from this window. */
  profileCtx() {
    const home = require('os').homedir(), view = this;
    return {
      home,
      // the profile's own gateway file, else the window's, where the company's profile finds its file; never null
      gateway: (file) => (file ? Gateway.readGateway(Gateway.expandHome(file, home)) : this.gateway()),
      // the company's gateway; null for none, undefined while the company file can't be used, saved half done say
      companyGateway: () => { const c = this.company(); return c.ok ? c.company.gateway || null : c.missing ? null : undefined; },
      machinePinned: () => this.machinePinned(),
      // ~/.claude/settings.json's env block, {} for none; null while the file can't be read (userSettings)
      settingsEnv: () => { const s = this.userSettings(); return s && (s.env && typeof s.env === 'object' ? s.env : {}); },
      readKey: (file) => Connections.readSecretFile(Gateway.expandHome(file, home)),
      codexBedrock: () => this.codexBedrock(),   // with the catalog's default model, as the window's Codex has it
      awsCredentialsPresent: () => !!(this.meter && this.meter.meter && this.meter.meter.awsCredentialsPresent()),   // Bedrock's, for both vendors
      codexLoggedIn: () => codexAuth.loggedIn() && !this.codexLoginRefused(),   // ~/.codex's login, unless Codex has refused it
      readCredentials: (folder) => this.readCredentials(folder, home),
      wrongAccount: (profile) => this.wrongAccountOf(profile),   // its login on another account than its own (note 230)
      signInVerdict: (id) => this.signInVerdict(id),             // what its last sign-in found, refused or not confirmed
      signInUnconfirmed: (id) => this.signInUnconfirmed(id),     // that, when its account wasn't confirmed: it doesn't run
      get companySignIn() { return !!view.companySignIn(); },   // the company file names a sign-in profile (note 821)
      // read only when a profile is made for a way (profileForWay)
      get company() { return view.company().ok; },
      get aws() { return view.claudeBedrock(); },   // Connect Claude's Bedrock profile and region
      get gatewayFile() { return Gateway.tildePath(view.gatewayPath(), home); },
      newId: P.newProfileId,
    };
  }
  /** A sign-in folder's login, or null (MeterHost.credentialsOf): read to tell whether one is there. */
  readCredentials(folder, home) { return this.meter ? this.meter.credentialsOf(Gateway.expandHome(folder, home)) : null; }
  /**
   * A tab's message waits for a profile to be picked, or a tab opens with none: the pill's list opens on its page (Task
   * 12 draws it), where Add a profile… is: the page at `from`, else the chat's own. That one, not there yet, opens it
   * once it is (askProfile, on its `ready`).
   */
  openProfiles(s, from) {
    const guest = this.guests.get(from);   // his page in another window, where he is
    const opened = this.postTo(from, s, { type: 'openProfiles', sid: s.id });
    if (!guest) s.askProfile = !opened;
  }
  /**
   * A sign-in's folder of its own, made ready for a process to start there (src/profileFolder.js): ~/.claude's entries
   * linked in, and the account file given the MCP servers and project trust of ~/.claude.json. An entry that fails is
   * said in the output, and the start goes on. Returns why the folder can't be used, in a sentence, or ''.
   */
  prepareProfile(p) {
    if (!p || p.way !== 'signIn') return '';
    // its folder going (Remove, R57): nothing makes it ready again, so no Sign In, TL;DR or model list starts there
    if (this.removingFolder(p.id)) return `${p.name} is being removed.`;
    const home = require('os').homedir(), folder = p.folder || '~/.claude', path = require('path');
    if (isDefaultFolder(folder, home)) return '';
    let r;
    try { r = prepareFolder(folder, '~/.claude', home, { starts: true }); }
    catch (e) {
      const why = String((e && e.message) || e).replace(/\.$/, '');
      this.trace(`profile ${p.id}: its folder ${folder} could not be set up: ${why}`);
      return `${p.name}'s folder (${folder}) could not be set up: ${why}.`;
    }
    for (const f of r.failed) this.trace(`profile ${p.id}: ${f.name} in ${folder} was left as it was: ${f.error}`);
    // a sign-in waiting there, or the account it landed on being read (checkLanded): its .claude.json is Claude Code's
    // to write now, and a rewrite naming the old account would be read as the landed one (note 230)
    const dir = Gateway.expandHome(folder, home);
    if (this.meter.signingIn(dir) || (this.landingFolders && this.landingFolders.has(dir))) {
      this.trace(`profile ${p.id}: ${folder}/.claude.json is left as it is while its sign-in is checked`);
      return '';
    }
    try { syncAccountFile(path.join(Gateway.expandHome(folder, home), '.claude.json'), path.join(home, '.claude.json')); }
    catch (e) { this.trace(`profile ${p.id}: ${folder}/.claude.json was not brought up to date: ${(e && e.message) || e}`); }
    return '';
  }

  // ---- persistence: tabs survive a window reload by resuming the agent's own saved session
  restore() {
    const saved = this.context.workspaceState.get(STATE_KEY);
    if (!saved || !Array.isArray(saved.sessions) || !saved.sessions.length) return;
    this.profileGroups.known = Array.isArray(saved.groups) ? saved.groups : null;
    for (const s of saved.sessions) {
      if (s.kind !== 'claude' && s.kind !== 'codex') continue;
      this.counters[s.kind]++;
      // a tab saved by an older build has no profile: it takes the profile of the way it was on (note 230), a Codex tab
      // that of the backend every Codex tab was on, or keeps the way while the list can't be written
      const place = typeof s.profile !== 'string' ? this.profileOrWay(legacyWay(s, { windowBackend: this.meter.backend(), codexBackend: this.legacyCodexBackend() })) : null;
      const its = Object.assign({}, s, place);
      // a /clear that was on its way in it is lost with the window that it was in
      const tab = new Session(this, { ...its, ...this.picks.newer({ ...its, lost: true }) });   // a tab saved before editor tabs existed has no location: it goes where new tabs go
      tab.savedTitle = s.title;   // what VS Code calls the tab that it has kept (openPanel)
      this.sessions.push(tab);
      tab.onward.restore(s.wait, tab.past);
      // but one that waits for an account waits on with its /clear, in the mode picked for what that is to bring
      if (tab.onward.wait && tab.clearing) { const { mode, pickedAt } = { ...its, ...this.picks.newer(its) }; tab.mode = mode; this.picks.began(tab, pickedAt); }
    }
    // counters are saved so a new tab never reuses the name of one that is still open
    for (const k of Object.keys(this.counters)) this.counters[k] = Math.max(this.counters[k], Number(saved.counters && saved.counters[k]) || 0);
    const side = this.sessions.filter((s) => s.location === 'sidebar');
    this.activeId = side.some((s) => s.id === saved.active) ? saved.active : (side[0] ? side[0].id : null);
    // a tab made for an item and still waiting for its first message holds its item's claim again, as it did before the
    // window went (makeItemChat, holdClaim), or lets the item go if another window has made its chat meanwhile. The
    // open-tabs list is written now, and with it starts its minute's rewrite, which keeps those claims: nothing else may
    // write it until something in the window changes, and other windows are to know of these tabs from the start
    for (const s of this.sessions) if (s.itemWaiting) this.holdClaim(s);
    this.publishOpen();
    if (this.sessions.some((s) => s.kind === 'codex')) this.companyServer();   // its tools asked for when due, before a message (note 823)
  }
  /** The company file's default skill pack (skillPack in company.json, note 251), read on each call as companyTopic is, or ''. */
  companyPack() { const c = this.company(); return (c && c.ok && c.company.skillPack && c.company.skillPack.default) || ''; }
  /** What the pack new chats start with is decided from (skillPacks.newChatPack): the user's pick, the company default it was made under, the company's now. */
  packChoice() { const gs = this.context.globalState; return { pick: gs.get(SKILL_PACK_KEY), under: gs.get(SKILL_PACK_UNDER_KEY), company: this.companyPack() }; }
  /**
   * The skill pack new chats start with (note 251): the user's pick, else the company file's, else Trivialpowers. A pick
   * made before the company file named a pack already gives way to it here, though it stays stored until takeGiveWay lets
   * it go as a chat is made. Changes nothing.
   */
  defaultPack() { return newChatPack(this.packChoice()).pack; }
  /**
   * A pick, in the walkthrough's list or on a chat's card: kept with what the company file names now ('' for nothing), so
   * that a pick made under a company default always wins (note 251, call 46). Settles once both are stored.
   */
  setDefaultPack(id) {
    if (!isPack(id)) return;
    const gs = this.context.globalState;
    return Promise.all([gs.update(SKILL_PACK_KEY, id), gs.update(SKILL_PACK_UNDER_KEY, this.companyPack())]).then(() => this.sayPackChosen());
  }
  /**
   * perch.skillPackChosen, once in a window, where a pick of the default pack is stored: Agentic Works' Agentic Development
   * Skill Pack step is done on it. Any pick counts, the walkthrough's list's or a chat card's, and one stored before, which
   * is looked at as the window starts (Sean, 2026-12-12: the step stayed unticked with a pack picked on a chat's card).
   */
  sayPackChosen() {
    if (this.packChosenSaid || !isPack(this.context.globalState.get(SKILL_PACK_KEY))) return;
    this.packChosenSaid = true;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'perch.skillPackChosen', true)).catch(() => { /* an older VS Code */ });
  }
  /**
   * A pick made before the company file named a pack gives way to it, once (note 251, call 46): the pick and what it was
   * made under are let go, and the line the new chat says is returned; '' where nothing gives way. Called as a chat is
   * made (addSession).
   */
  takeGiveWay() {
    const c = this.packChoice();
    if (!newChatPack(c).gaveWay) return '';
    const gs = this.context.globalState;
    gs.update(SKILL_PACK_KEY, undefined); gs.update(SKILL_PACK_UNDER_KEY, undefined);
    return GAVE_WAY(packLabel(c.company), packLabel(c.pick));
  }
  /**
   * Whether pack `id` is there for a program and profile: none always is; a pack with no plugin for Codex never is on Codex;
   * otherwise it is on the plugin list, or the list is not known (nothing is marked missing then).
   */
  packInstalled(kind, profile, id) {
    if (id === NO_PACK) return true;
    const p = PACKS.find((x) => x.id === id);
    if (!p || (kind === 'codex' && !p.codex)) return false;
    const list = this.installedFor(kind, profile);
    return !list || list.some((e) => packOfPlugin(e.id, kind) === baseOf(id));
  }
  /**
   * The walkthrough's Agentic Development Skill Pack step (note 251): a list of the packs, each with a line on what it does,
   * opening on the pack new chats get now, so that Enter keeps it; one that is not installed for the profile a new Claude
   * tab gets says "not installed \u2014 Install", and picking it installs it, then the list comes again, on the pack just picked. A pick sets the
   * default for new chats alone (open chats keep theirs) and the step is done.
   */
  async chooseSkillPack() {
    const profile = this.newTabProfile().profile || '';
    let opensOn = this.defaultPack();   // the first list opens on the default; after an install, on the row just picked
    for (;;) {
      await Promise.resolve(this.refreshInstalled('claude', profile)).catch(() => null);
      const items = [...PACKS.map((p) => p.id), NO_PACK].map((id) => {
        const missing = !this.packInstalled('claude', profile, id);
        return { pack: id, label: packLabel(id), description: missing ? 'not installed \u2014 Install' : PACK_LINES[id], detail: missing ? PACK_LINES[id] : undefined };
      });
      const qp = vscode.window.createQuickPick();
      qp.placeholder = 'Agentic Development Skill Pack: the one new chats start with'; qp.matchOnDetail = true;
      qp.items = items;
      qp.activeItems = items.filter((i) => i.pack === opensOn);
      const pick = await new Promise((resolve) => {
        qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it) resolve(it); });   // Enter on a filter that matches nothing: the list stays, as showQuickPick's did
        qp.onDidHide(() => resolve(undefined));
        qp.show();
      });
      qp.dispose();
      if (!pick) return;
      if (!this.packInstalled('claude', profile, pick.pack)) {
        opensOn = pick.pack;
        const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Installing ${pick.label}\u2026` }, () => this.installPackFor('claude', profile, pick.pack));
        if (!r.ok) vscode.window.showWarningMessage(`${pick.label} could not be installed: ${r.line}`);
        continue;
      }
      await this.setDefaultPack(pick.pack);   // and the step is done (sayPackChosen)
      return;
    }
  }
  /**
   * perch.skillPacks.request: the Agentic Development Skill Pack step, shown in place on the Get started page (note 251).
   * { type: 'list' } → { packs: [{ id, label, line, installed }], current } (the quick pick's packs, for the profile a new
   * Claude tab gets; line: what the pack is, against the others; current: the pack new chats get now); { type: 'pick', id }
   * → { ok } once one missing is installed and the default set (and the step's context with it), or { ok: false, line }
   * with nothing set. Anything else: null.
   */
  async skillPacksRequest(msg) {
    const profile = this.newTabProfile().profile || '';
    if (msg && msg.type === 'list') {
      await Promise.resolve(this.refreshInstalled('claude', profile)).catch(() => null);
      const packs = [...PACKS.map((p) => p.id), NO_PACK].map((id) => ({ id, label: packLabel(id), line: PACK_ABOUT[id], installed: this.packInstalled('claude', profile, id) }));
      return { packs, current: this.defaultPack() };
    }
    if (msg && msg.type === 'pick') {
      if (!isPack(msg.id)) return { ok: false, line: 'no such skill pack' };
      await Promise.resolve(this.refreshInstalled('claude', profile)).catch(() => null);
      if (!this.packInstalled('claude', profile, msg.id)) {
        const r = await this.installPackFor('claude', profile, msg.id);
        if (!r || !r.ok) return { ok: false, line: (r && r.line) || 'the install failed' };
      }
      await this.setDefaultPack(msg.id);
      return { ok: true };
    }
    return null;
  }
  /** The pack a chat runs with: its own, else the default. */
  packOf(s) { return s && isPack(s.pack) ? s.pack : this.defaultPack(); }
  /**
   * The plugins a program has on a profile, [{ id, name, enabled }], or null where not known (not read yet, or it failed or
   * took over PACK_LIST_MS). Read once for the window for each program and profile, in the background by the first ask,
   * so the tab that asks starts its process without waiting; refreshInstalled reads it again.
   */
  installedFor(kind, profile) {
    const key = kind + '\0' + (profile || '');
    const have = this.installedLists && this.installedLists.get(key);
    if (!have) this.refreshInstalled(kind, profile).catch(() => {});
    return have ? have.list : null;
  }
  /**
   * The program, and the environment, a plugin command runs with for a profile (a tab's launch, without a turn), and a
   * Claude profile's settings, which go ahead of the command's own arguments: { exe, env, settings } or { why }. A profile
   * that is not listed, or is another vendor's, is refused, never run on the machine's own.
   */
  packRun(kind, profile) {
    const p = profile ? this.profileOf(profile) : null;
    if (profile && (!p || p.vendor !== kind)) return { why: p ? `${p.name} is not a ${kind === 'codex' ? 'Codex' : 'Claude'} profile` : `the profile ${profile} is not listed` };
    if (kind === 'codex') {
      const prog = program('codex'), exe = prog.path || (prog.from === 'sdk' ? sdkCodex() : '');
      return exe ? { exe, env: codexEnv(), settings: [] } : { why: MISSING.codex };
    }
    const prog = program('claude'), exe = prog.path || (prog.from === 'sdk' ? sdkClaude() : '');
    if (!exe) return { why: MISSING.claude };
    if (!p) return { exe, env: process.env, settings: [] };
    const why = this.prepareProfile(p); if (why) return { why };
    const { env, settings } = headlessLaunch(claudeLaunchOf(p, this.profileCtx()).opts);
    return { exe, env, settings: headlessSettingsArgs(settings) };
  }
  /** Run the program's plugin list for a profile: the list, or null (traced) where it failed, was not a list, or took over PACK_LIST_MS. */
  async readInstalled(kind, profile) {
    const where = `the ${kind} plugin list for ${profile || 'the machine'}`;
    const run = this.packRun(kind, profile);
    if (run.why) { this.trace(`skill packs: ${where}: ${run.why}`); return null; }
    const ended = await this.runHeadless(run.exe, [...run.settings, 'plugin', 'list', '--json'], require('os').homedir(), Number(process.env.PERCH_PACK_LIST_MS) || PACK_LIST_MS, run.env, profile || '');
    const list = ended.ok ? readList(ended.out) : null;
    if (!list) this.trace(`skill packs: ${where}: ${ended.ok ? 'not a list' : ended.why}` + (ended.stderr ? '\n' + String(ended.stderr).trim().split('\n').slice(-3).join('\n') : ''));
    return list;
  }
  /**
   * Read a program's plugin list again for a profile, and keep it; resolves with it, or null (traced). A read already running
   * is the answer, unless `fresh`: after an Install, a read begun before it ended may lack the new plugin, so a new one
   * follows it. As a read lands, the idle chats of that program and profile look at their pack again (packCheck: one
   * started before the list was known says now, once, that its pack is missing), and the tabs are sent.
   */
  refreshInstalled(kind, profile, fresh = false) {
    const key = kind + '\0' + (profile || '');
    const lists = this.installedLists || (this.installedLists = new Map());
    const have = lists.get(key);
    if (have && have.reading) return fresh ? have.reading.then(() => this.refreshInstalled(kind, profile, true)) : have.reading;
    const entry = { list: have ? have.list : null, reading: null, at: 0, gen: this.installsEnded || 0 };
    entry.reading = (async () => {
      let list = null;
      try { list = await this.readInstalled(kind, profile); } catch (e) { this.trace(`skill packs: the ${kind} plugin list for ${profile || 'the machine'}: ${(e && e.message) || e}`); }
      entry.list = list; entry.reading = null; entry.at = Date.now();
      for (const s of this.sessions) if (s.kind === kind && (s.profile || '') === (profile || '') && !s.busy) s.packCheck();
      this.sendTabs();
      return list;
    })();
    lists.set(key, entry);
    return entry.reading;
  }
  /**
   * Whether a program's plugin list for a profile was read under PACK_FRESH_MS ago, with no Install ended since it was begun:
   * a card opening on every hover does not read it again then (note 251, The pill and its card).
   */
  listFresh(kind, profile) {
    const have = this.installedLists && this.installedLists.get(kind + '\0' + (profile || ''));
    return !!(have && have.list && !have.reading && have.gen === (this.installsEnded || 0) && Date.now() - have.at < PACK_FRESH_MS);
  }
  /**
   * Install a skill pack for a program and profile, with no tab: the program's own commands (skillPacks.installArgs, for
   * Codex codexInstallArgs), the marketplace added and then the plugin, run as a tab's program would, in the profile's
   * environment, and then turned off again where it is not Trivialpowers (only that stays on where Agentic Works
   * installs). The output goes to the trace whole; a failure stops at its command and gives its last line. An install
   * changes every profile of its program: Codex has one home for all of them, and a Claude profile made here links its
   * settings.json and plugins/ to ~/.claude's (profileFolder.prepareFolder). So installs for one program go one at a time,
   * whatever the profile; after one every list of that program kept is read again, and a chat of that program on any
   * profile that wanted this pack and lacked it (`packMissing`) takes it up where it is there now, its process restarted
   * (restart, or after its turn). tstack and pstack are one plugin (note 251): an Install of either is the other's too, and
   * a chat that lacked either takes up its own.
   * @returns {Promise<{ ok: boolean, line?: string }>}
   */
  async installPackFor(kind, profile, packId) {
    profile = profile || '';
    const key = `${kind}\0${profile}\0${baseOf(packId)}`;   // by the plugin: tstack's Install is pstack's (note 251)
    const running = this.installing || (this.installing = new Map());
    if (running.has(key)) return running.get(key);   // a second ask for the same waits for the first
    const what = `skill pack ${packId} for ${kind} on ${profile || 'the machine'}`;
    const fail = (line, full) => { this.trace(`install ${what}: failed: ${line}` + (full ? '\n' + full : '')); return { ok: false, line }; };
    const commands = kind === 'codex' ? codexInstallArgs(packId) : installArgs(packId);
    if (!commands) return fail(kind === 'codex' && PACKS.some((p) => p.id === packId) ? `${packId} is not available for Codex` : `${packId} cannot be installed`);
    const via = this.packRun(kind, profile);
    if (via.why) return fail(String(via.why).split('\n').pop());
    const cwd = require('os').homedir(), ms = Number(process.env.PERCH_PACK_INSTALL_MS) || PACK_INSTALL_MS;
    const go = async () => {
      try {
        for (const args of commands) {
          const ended = await this.runHeadless(via.exe, [...via.settings, ...args], cwd, ms, via.env, profile);
          const all = [ended.out, ended.stderr].map((x) => String(x || '').trim()).filter(Boolean).join('\n');
          if (!ended.ok) {
            // the last line that is the program's say, not Codex's warning about helper binaries
            const last = all.split('\n').map((l) => l.trim()).filter((l) => l && !/^WARNING: proceeding/.test(l)).pop();
            return fail(last || ended.why, all);
          }
          this.trace(`install ${what}: ${args.join(' ')}` + (all ? '\n' + all : ''));
        }
        await this.turnOffAfterInstall(kind, packId, via, profile, what);
      } catch (e) {
        return fail((e && e.message) || String(e));   // a run that could not be made: a failure like any
      } finally {
        this.installsEnded = (this.installsEnded || 0) + 1;   // a list read before now may lack what it did (listFresh)
      }
      // the chats that lacked it, before the lists are read again (a read that lands looks at idle chats: packCheck): those
      // whose pack has this plugin, tstack's or pstack's either way
      const waiting = this.sessions.filter((s) => s.kind === kind && baseOf(s.packMissing) === baseOf(packId));
      const lists = [...(this.installedLists ? this.installedLists.keys() : [])].filter((k) => k.startsWith(kind + '\0')).map((k) => k.slice(kind.length + 1));
      await Promise.all([...new Set([profile, ...lists])].map((pr) => this.refreshInstalled(kind, pr, true)));
      for (const s of waiting) {
        // still wanting a pack of this plugin (not picked away meanwhile), and its own there now on its own profile
        if (!this.sessions.includes(s) || baseOf(s.pack) !== baseOf(packId) || !this.packInstalled(kind, s.profile || '', s.pack)) continue;
        // switched to its own pack as a pick would switch it, but with the default left as it is
        if (!s.busy) s.switchPack(s.pack);
        else if (!s.packWhenIdle) { s.post({ kind: 'note', text: 'This chat takes it up after the current work.' }); s.packWhenIdle = s.pack; }   // a pick made meanwhile counts
      }
      this.persist(); this.sendTabs();
      return { ok: true };
    };
    const chain = this.installChain || (this.installChain = new Map());
    const run = (chain.get(kind) || Promise.resolve()).then(go);
    chain.set(kind, run.catch(() => {}));
    running.set(key, run);
    try { return await run; } finally { running.delete(key); }
  }
  /** Where Agentic Works installs, only Trivialpowers stays on: the others are turned off again (a failure is traced). */
  async turnOffAfterInstall(kind, packId, via, profile, what) {
    try {
      if (kind === 'claude') {
        const args = disableArgs(packId); if (!args) return;
        const ended = await this.runHeadless(via.exe, [...via.settings, ...args], require('os').homedir(), Number(process.env.PERCH_PACK_INSTALL_MS) || PACK_INSTALL_MS, via.env, profile);
        this.trace(`install ${what}: ${args.join(' ')}: ${ended.ok ? 'done' : ended.why}` + (ended.ok ? '' : '\n' + [ended.out, ended.stderr].filter(Boolean).join('\n')));
      } else {
        const id = codexOffId(packId); if (!id) return;
        const file = require('path').join(via.env.CODEX_HOME || require('path').join(require('os').homedir(), '.codex'), 'config.toml'), fs = require('fs');
        let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        const r = setPluginEnabled(text, id, false);
        if (r.why) { this.trace(`install ${what}: ${id} left on: ${r.why}`); return; }
        if (r.text !== text) fs.writeFileSync(file, r.text);
        this.trace(`install ${what}: ${id} set to enabled = false in ${file}`);
      }
    } catch (e) { this.trace(`install ${what}: could not turn it off again: ${(e && e.message) || e}`); }
  }
  /**
   * Install on a tab's program and profile; the tab's rows say "installing" while it runs, and "failed: <last line>" after,
   * whatever ends it. The rows are those of every pack the plugin makes: tstack's and pstack's for either (note 251).
   */
  async installPack(sid, packId) {
    const s = this.get(sid); if (!s) return { ok: false, line: 'that tab is gone' };
    const rows = samePlugin(packId), each = (state) => Object.fromEntries(rows.map((id) => [id, state]));
    s.packInstall = Object.assign({}, s.packInstall, each('installing'));
    this.sendTabs();
    let r = { ok: false, line: 'it stopped' };
    try { r = await this.installPackFor(s.kind, s.profile || '', packId); }
    catch (e) { r = { ok: false, line: (e && e.message) || String(e) }; }
    finally {
      const rest = Object.assign({}, s.packInstall); for (const id of rows) delete rest[id];
      s.packInstall = r.ok ? rest : Object.assign(rest, each('failed: ' + r.line));
      this.sendTabs();
    }
    return r;
  }
  /** Does `what` in `ms`, if this window is there still. */
  later(ms, what) {
    if (!this.timers) return;
    const timer = setTimeout(() => { this.timers.delete(timer); what(); }, ms);
    if (timer.unref) timer.unref();
    this.timers.add(timer);
  }
  /**
   * Returns a promise that settles once VS Code has it: a moment before the disk does. What he picks is on the machine
   * too (chatPicks.js), but from a window on the desktop, which can't lose its state without a word, and of a chat that
   * another window goes on with, unless a page of a third one still shows it here: he can pick in that.
   */
  persist() { const files = this.me.how !== 'desktop'; for (const s of this.sessions) this.picks.saves(s, files && (!s.yielded || this.guests.of(s.id).length > 0)); const stored = this.context.workspaceState.update(STATE_KEY, { active: this.activeId, counters: this.counters, sessions: this.sessions.map((s) => s.toState()), groups: this.profileGroups.known }); this.recordPacks(); this.publishOpen(); this.others.changed(); return stored; }
  /**
   * Each open chat's pack, kept by its session past its tab (note 251, A chat's pack): a pick waiting for the turn to end
   * counts, and what its conversation was last told of goes with it. Written only when one has changed.
   */
  recordPacks() {
    const all = Object.assign({}, this.context.workspaceState.get(PACK_RECORDS_KEY));
    let changed = false;
    for (const s of this.sessions) {
      if (!s.agentSessionId) continue;
      const key = s.kind + ':' + s.agentSessionId, pack = s.packWhenIdle || s.pack, told = s.packTold, was = all[key];
      if (was && was.pack === pack && was.told === told) continue;
      delete all[key]; all[key] = { pack, told }; changed = true;   // the last changed last
    }
    if (!changed) return;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, keys.length - PACK_RECORDS_MAX)) delete all[k];
    this.context.workspaceState.update(PACK_RECORDS_KEY, all);
  }
  /** What claudePhase found of each session's phase, kept past a reload; the sessions read last, PHASES_MAX of them. */
  get phases() {
    const state = this.context.workspaceState, all = () => state.get(PHASES_KEY) || {};
    return {
      get: (id) => all()[id],
      set: (id, value) => { const { [id]: _, ...others } = all(); state.update(PHASES_KEY, Object.fromEntries([...Object.entries(others), [id, value]].slice(-PHASES_MAX))); },
    };
  }
  /** The pack a chat was last on, as recordPacks kept it for its session: { pack, told }, or null with no record. */
  packRecord(kind, id) {
    const r = id ? (this.context.workspaceState.get(PACK_RECORDS_KEY) || {})[kind + ':' + id] : null;
    return r && isPack(r.pack) ? { pack: r.pack, told: isPack(r.told) ? r.told : r.pack } : null;
  }

  /**
   * What the other windows are to know of this one that they aren't joined to, or that have no connection (notes 224,
   * 225): its name, how it is open, its tabs and their sessions, and whether it shares them. Not the tabs whose chats
   * another goes on with (Session.yields). Written when that changes.
   */
  publishOpen(again) {
    if (this.unpublished) return;
    // rewritten every minute even unchanged: other windows take a file not rewritten for three as a window gone, whose
    // pid may be another process's by now
    if (!this.openTimer) { this.openTimer = setInterval(() => this.publishOpen(true), 60000); if (this.openTimer.unref) this.openTimer.unref(); }
    // a tab's sessions of either vendor in every period, and those each goes on as a copy of (note 230): one gone on to
    // the other can come back to them, and owner() finds it by them
    const own = this.sessions.filter((s) => !s.yielded), held = (kind) => [...new Set(own.flatMap((s) => s.periods.filter((p) => p.kind === kind && p.resume).flatMap((p) => [p.resume, ...(p.copyOf || [])])))];
    // a conversation that its tab has no more is given back: the one before a /clear, or a copy that was refused
    for (const s of this.sessions) this.chatClaims.drop(s.id, s.conversations());
    if (again) {
      this.keepClaims();   // and the claims of the tabs made for an item, still waiting for their first message
      for (const { id, sid } of this.chatClaims.refresh()) this.get(sid)?.claimLost(id);
      this.others.changed();   // a chat that another window goes on with may rest by now, with nothing said of that
      this.sendWindows();      // nor that a turn there ended a minute longer ago, or that a window which isn't joined has closed
    }
    const record = { pid: process.pid, ...this.me, sessions: held('claude'), codex: held('codex'), tabs: own.map((s) => s.id), claims: true, sharing: this.sharing() };
    const text = JSON.stringify(record);
    if (text === this.published && !again) return;
    this.published = text;
    ItemChats.publishOpen(this.openTabsDir(), record);
  }
  /** The window goes: its list goes with it, and is not written again. */
  unpublishOpen() { this.unpublished = true; clearInterval(this.openTimer); this.openTimer = null; ItemChats.unpublish(this.openTabsDir(), process.pid); }
  /** The model and effort last chosen on a Claude profile, in any tab, or null. */
  lastChoice(id) { const all = this.context.globalState.get(CHOICES_KEY); return id && all && typeof all === 'object' ? choiceOf(all[id]) : null; }
  noteChoice(id, model, effort) {
    if (typeof id !== 'string' || !id) return;   // no profile: the machine's own settings, whose choices are not kept
    const all = this.context.globalState.get(CHOICES_KEY);
    this.context.globalState.update(CHOICES_KEY, Object.assign({}, all && typeof all === 'object' ? all : {}, { [id]: { model, effort } }));
  }

  /**
   * Called once the extension is active. VS Code brings back the editor tabs that were open, through the serializer,
   * but only as each is shown: a tab behind another stays a tab without a page until it is clicked. So a session
   * whose page has not come back is not thereby without a tab. A tab that has never had an editor tab (it was moved
   * here from the sidebar by a change of setting) is opened now; one that has no tab left at all is opened after a
   * short wait, so no session is left without a surface. So are the tabs on other windows' chats (note 225). All these
   * open in one column (startColumn), those that come after the wait behind the chat that is in front there by then.
   */
  start() {
    this.profileGroups.start();
    const ids = this.sessions.map((s) => s.id); WaitStore.sweep(this.waitsDir, ids, this.now()); this.picks.sweep(ids);
    const opens = (s) => this.openPanel(s, { preserveFocus: true, column: this.startColumn() });
    for (const s of this.sessions) if (s.location === 'editor' && !s.paneled) opens(s);
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null;
      const lost = this.tabless(this.sessions.filter((x) => x.location === 'editor' && !this.panels.has(x.id))), { tabs } = this.others, column = this.startColumn();
      // VS Code shows each tab as it is made. He may be typing in the one in front there: it is so again after the last
      const front = [...tabs.all(), ...this.panels.values()].filter(({ panel }) => panel.visible && panel.viewColumn === column).at(-1);
      for (const s of lost) opens(s);
      if (tabs.bringBack() || lost.length) front?.panel.reveal(undefined, true);
    }, RESTORE_GRACE_MS);
    if (this.graceTimer.unref) this.graceTimer.unref();
  }

  /**
   * The tab a first start opens (chooseFirstTab, design 230): on the profile a new Claude tab starts on (lastProfile)
   * when it is ready, else on Codex's when that is, else a Claude tab with no profile. Each is read afresh; a vendor with
   * no profile has none.
   */
  async firstTab() {
    // a key in secret storage reads from its file once moved
    try { await this.openAiKeyMoved; } catch (_) { /* the profiles are read as they are */ }
    const ctx = this.profileCtx();
    // the profile a vendor's new tab starts on (lastProfile), and whether it can start a process now
    const last = (kind) => {
      const p = this.profileOf(this.lastProfile(kind).profile);
      if (!p) return null;
      let ready = false;
      try { ready = profileReady(p, ctx).ok; } catch (_) { /* not ready, as far as can be told */ }
      return { id: p.id, ready };
    };
    const pick = chooseFirstTab({ claude: last('claude'), codex: last('codex') });
    this.trace(`first start: a ${pick.kind === 'codex' ? 'Codex' : 'Claude'} tab ${pick.profile ? `on ${pick.profile}` : 'with no profile'}`);
    return pick;
  }

  /**
   * agents.firstStart.openClaudeTab, set by an installer: one tab, in an editor group on the right, once (note 252). Despite
   * the setting's name the tab is the one firstTab picks: Claude or Codex on its profile, or Claude with none (Sean,
   * 2026-11-24; design 230).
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
    // on the profile picked, as it is; none ('') is a Claude tab with no profile, whose list opens on Add, and not where a
    // new tab would start (newTabProfile). Beside something that is open the keyboard stays where it is, as in openFirstTab
    const groups = () => (vscode.window.tabGroups && vscode.window.tabGroups.all) || [], quiet = groups().some((g) => (g.tabs || []).length);
    const s = this.addSession(pick.kind, { location: 'editor', profile: pick.profile || '', quiet });   // beside the active group: column() has no Perch tab to follow
    if (!s) return;
    s.focusBox = true;
    // VS Code tells the extension of the new tab, and of a group made or closed, a moment later
    const until = async (ok) => { for (let n = 0; n < 20 && !ok(); n++) await new Promise((r) => setTimeout(r, 50)); return ok(); };
    if (!(await until(() => groups().some((g) => (g.tabs || []).some(isOwnTab))))) { this.trace('the first Claude tab did not show among the editor groups within a second: the left group is left as it is'); return; }
    if (this.closing) return;
    // beside something already open (Agentic Works' Get started) it is as wide as VS Code makes it: at 30%, as it was, its
    // Send button was out of sight (Sean, 2026-12-29, to my proposal)
    if (groups().length !== 1) return;
    // the left group did not stay: an empty one, with VS Code's watermark; failing that, an empty untitled editor moved left
    const focusTab = () => { if (this.panels.has(s.id)) this.openPanel(s); };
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
    if (!g || !g.tabs || !g.tabs.length || !g.tabs.every(isChatTab)) return;
    const a = g.activeTab, col = panel && panel.viewColumn;
    if (!panel || !a || tabName(a.label) !== tabName(panel.title) || (typeof col === 'number' && col > 0 && g.viewColumn !== col)) return;
    Promise.resolve(vscode.commands.executeCommand('workbench.action.lockEditorGroup')).catch(() => { /* an older VS Code */ });
  }

  /**
   * The page in `panel` has VS Code's focus, or, with no panel, the side bar's. An editor tab's page is given that once
   * more some 50 ms after he came to the tab, and a long chat's, busy drawing, takes it a second or two later. With a new
   * tab in front by then the keyboard would be out of sight, and that one's page would wait for it for ever, so VS Code
   * is asked to give it to what it has in front. That is a moment later, as VS Code may not know yet where the focus went,
   * and would change nothing; and only if no other page has said since that it has it. It is asked only with a chat in
   * front that he is taken to be in (stay.js): from a terminal, say, he would type on in that chat, or in a file.
   */
  focusInSight(panel) {
    const hidden = () => { try { return panel?.visible === false; } catch (_) { return false; /* closed */ } };
    clearTimeout(this.sightTimer);
    if (!hidden() || !this.stays.inChat()) return;
    this.sightTimer = setTimeout(() => { if (hidden()) this.focusFront(); }, SIGHT_DELAY_MS);
  }

  /** A Perch tab closed, or went to another group, which VS Code tells as a close in the group it left: that group is looked at. */
  tabsChanged(e) {
    this.stays.tabsChanged(e);
    this.listedMarkdown.tabsChanged(e);
    for (const t of (e && e.closed) || []) {
      if (isChatTab(t) && t.group) this.leftGroups.add(t.group);
      if (isSharedTab(t)) this.others.tabs.tabClosed((title) => tabName(title) === tabName(t.label));
    }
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
      if (!tabs.length || tabs.some(isChatTab) || tabs.some(locksItself)) continue;
      const elsewhere = new Set(all.filter((o) => o !== g).flatMap((o) => (o.tabs || []).flatMap(tabUris)));
      const t = tabs.find((x) => x.input && isUri(x.input.uri) && (g === active || !elsewhere.has(String(x.input.uri))));
      if (t) Promise.resolve(vscode.commands.executeCommand('workbench.action.unlockEditorGroup', t.input.uri)).catch(() => { /* the lock stays */ });
    }
  }

  /**
   * The editor tabs of this window's own chats, or of other windows' (`shared`), that have no page yet: VS Code has
   * kept them, and will ask for each when it is shown.
   */
  waitingTabs({ shared = false } = {}) {
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [], out = [], is = shared ? isSharedTab : isOwnTab;
    for (const g of groups) for (const t of g.tabs || []) if (is(t)) out.push(t);
    // a tab with a page is known by its name; of tabs with one name, as many are waiting as have no page
    const have = [...(shared ? this.others.tabs.all() : this.panels.values())].map((e) => tabName(e.panel.title));
    return out.filter((t) => { const i = have.indexOf(tabName(t.label)); if (i < 0) return true; have.splice(i, 1); return false; });
  }
  /**
   * Of `chats`, this window's own or other windows' (`shared`), none of which has a page here, those that have no tab
   * either. Of chats with one name, as many have one as tabs of that name wait to be shown.
   */
  tabless(chats, { shared } = {}) {
    const names = this.waitingTabs({ shared }).map((t) => tabName(t.label));
    return chats.filter(({ title }) => { const i = names.indexOf(tabName(title)); if (i >= 0) names.splice(i, 1); return i < 0; });
  }
  /**
   * The tab with the name of this `title` on another window's chat that has no page here. Undefined where several have
   * the name, as the one meant can't be told from them.
   */
  waitingShared(title) {
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [], is = (x) => tabName(x) === tabName(title), named = groups.flatMap((g) => g.tabs || []).filter((t) => isSharedTab(t) && is(t.label));
    return named.length === 1 && !this.others.tabs.all().some(({ panel }) => is(panel.title)) ? named[0] : undefined;
  }

  // ---- surfaces
  mount(webview) { webview.html = this.pageHtml(webview)(randomBytes(16).toString('hex')); }
  /**
   * What a page in `webview` may load is set there. Returns what writes the page's HTML, of a nonce and, for one that
   * another window shows (guestPages.js), of what it says of this window: getHtml's `shared`.
   */
  pageHtml(webview) {
    const all = this.companyIcons(), { marks, roots } = markIcons(webview, all, this.context.extensionUri);
    // the head of a working tab's line (workingFiles): the copies and Claude's splash breathing in the part's storage, and
    // the company's working icon
    const working = [this.workingDir, ...(all.working ? [all.working.light, all.working.dark].map((f) => require('path').dirname(f)) : [])];
    webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri, ...roots, ...working.map((d) => vscode.Uri.file(d))].filter(Boolean) };
    return (nonce, shared) => getHtml({ nonce, cspSource: webview.cspSource, marks, shared });
  }

  resolveWebviewView(webviewView) {
    this.sidebar = { view: webviewView, ready: false };
    this.mount(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((msg) => this.heard(msg, null));
    webviewView.onDidDispose(() => { if (this.sidebar.view === webviewView) this.sidebar = { view: null, ready: false }; });
    // in view again: the list of past sessions it shows when it holds no tab may have changed meanwhile; in view or not:
    // the gateway budget's reader is told (note 231)
    if (webviewView.onDidChangeVisibility) webviewView.onDidChangeVisibility(() => { if (webviewView.visible !== false) { this.sendTodo(); this.sendPast(); this.refreshLinkRules(); } this.syncBudget(); });
  }

  /**
   * The column new editor tabs open in: beside the other Perch tabs if there are any, this window's own before those on
   * other windows' chats; else the right-most editor group when it is empty and not the only one; otherwise beside the
   * editor. With workbench.editor.closeEmptyGroups off the group the last Perch tab left stays, empty and still locked,
   * and VS Code puts a tab opened beside past a locked group into a new one: a third column (VS Code 1.148). A column
   * given by its number is taken, locked or not.
   */
  column() {
    for (const { panel } of [...this.panels.values(), ...this.others.tabs.all()]) if (panel.viewColumn !== undefined) return panel.viewColumn;
    const all = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    let last = null;
    for (const g of all) if (g && typeof g.viewColumn === 'number' && (!last || g.viewColumn > last.viewColumn)) last = g;
    if (all.length > 1 && last && !(last.tabs || []).length) return last.viewColumn;
    return vscode.ViewColumn.Beside;
  }
  /**
   * The column for the chats that come back as this window starts, its own and those of other windows: one for all.
   * VS Code locks a chat's group by itself as its first tab opens there (workbench.editor.autoLockGroups), so of
   * several asked for beside, each would get a group of its own. A column that is asked for by its number is made if it
   * is the next: so it is the one after the last, or the only group while that is empty.
   */
  startColumn() {
    const column = this.column(), all = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    if (column !== vscode.ViewColumn.Beside || !all.length) return column;
    return all.length === 1 && !(all[0].tabs || []).length ? all[0].viewColumn : Math.max(...all.map((g) => g.viewColumn)) + 1;
  }
  /** The title of a tab of chat `s`, with its mark: the chat's own tab's, unless `attention` is given. */
  panelTitle(s, { attention } = s) { return (attention ? '● ' : '') + s.title; }
  /**
   * A tab's icon: its profile's (iconOf, note 230), still (stillIcon). While its agent works, in a turn or with a task
   * running on in the background (iconWorking): when the tab shows the company's mark (the company's own, or its
   * icons.codex in Codex's place) and the company file names a working icon (icons.working, the mark being drawn), the
   * window's drawing, the one copy of that every such tab shows, so that they draw in step (startDrawing); when it
   * shows a drawing of the part's own, its moving files, one file every such tab shows; when it shows Claude's splash,
   * the splash breathing, one file every such tab shows (src/splashIcon.js); when it shows the Codex extension's knot,
   * the knot drawn, as the company's mark is, a copy every such tab shows (codexKnot); otherwise VS Code's own spinner.
   * Asked again while a tab draws, it keeps that drawing: none starts over. A tab whose icon has changed leaves its
   * drawing for the new icon's.
   */
  panelIcon(s, e) {
    const icon = this.iconOf(s), all = this.companyIcons(), works = iconWorking(s);
    const marked = icon === 'company' || (icon === 'codex' && !!all.codex);   // the company's mark
    const draws = !!(e && works && all.working && marked);
    if (draws && this.drawing.tabs.has(e)) return drawnIcon(this.drawing.pair);
    const knot = e && works && icon === 'codex' && !all.codex ? this.codexKnot() : null;
    if (knot && this.knotDrawing.tabs.has(e)) return drawnIcon(this.knotDrawing.pair);
    this.stopDrawing(e);
    if (draws && this.startDrawing(e, all.working, this.drawing)) return drawnIcon(this.drawing.pair);
    if (knot && this.startDrawing(e, knot, this.knotDrawing)) return drawnIcon(this.knotDrawing.pair);
    if (!works) return this.stillIcon(icon);
    if (PI.drawing(icon)) return drawnIcon(this.drawingFiles(icon, true));
    const breathing = icon === 'claude' ? this.splashIcons.file(vendorGlyphFile('claude')) : null;
    return breathing ? vscode.Uri.file(breathing) : new vscode.ThemeIcon('loading~spin');
  }

  /**
   * The Codex extension's knot drawn, { light, dark }, made from the knots its tabs show still (vendorGlyphFiles): a
   * light theme's from its black knot, a dark one's from its white (src/knotIcon.js). Null when either isn't a knot, or
   * the extension isn't there: its working tabs spin.
   */
  codexKnot() {
    const still = vendorGlyphFiles('codex');
    const light = still && this.knotIcons.file(still.light), dark = light && this.knotIcons.file(still.dark);
    return light && dark ? { light, dark } : null;
  }

  /**
   * Tab `e` starts drawing `working`, with the tabs of `drawing` (this.drawing, the company's mark; this.knotDrawing, the
   * Codex extension's knot). VS Code runs one animation for each file, shared by every tab showing it, and a new
   * file's starts from the beginning: so every tab of the drawing is given a new copy of it (src/workingIcon.js), and
   * they all start over with `e`, from the drawing's first stroke, and stay in step (Sean, 2026-12-01: "the animation
   * is not synchronized between multiple of them. synchronize them"). The copy before is removed. False when no copy
   * could be made: `e` then spins.
   */
  startDrawing(e, working, drawing) {
    const pair = this.workingIcons.copy(working);
    if (!pair) return false;
    const before = drawing.pair;
    drawing.pair = pair;
    for (const o of drawing.tabs) o.panel.iconPath = drawnIcon(pair);
    drawing.tabs.add(e);
    this.workingIcons.drop(before);
    return true;
  }

  /** Tab `e` stops drawing (done, closed, or showing another icon); a drawing's copy goes once no tab draws it. */
  stopDrawing(e) {
    if (!e) return;
    for (const drawing of [this.drawing, this.knotDrawing]) {
      if (!drawing.tabs.delete(e) || drawing.tabs.size) continue;
      this.workingIcons.drop(drawing.pair);
      drawing.pair = null;
    }
  }

  openPanel(s, { preserveFocus, column } = {}) {
    const there = this.panels.get(s.id);
    if (there) { if (!preserveFocus) there.stay.shown(); there.panel.reveal(undefined, !!preserveFocus); return; }
    // a tab of its own may be waiting, without a page, by the name that the chat had as the window went before: the new
    // tab takes its place, so the session has one tab
    const old = this.waitingTabs().find((t) => tabName(t.label) === s.savedTitle);
    if (old && vscode.window.tabGroups.close) Promise.resolve(vscode.window.tabGroups.close(old, true)).catch(() => { /* it went by itself */ });
    const panel = vscode.window.createWebviewPanel(PANEL_TYPE, this.panelTitle(s), { viewColumn: column || this.column(), preserveFocus: !!preserveFocus }, { enableScripts: true, retainContextWhenHidden: true });
    this.attachPanel(s, panel, !preserveFocus);
  }

  /** `inFront`: whether the tab opens in front of the user. Of one that VS Code brings back only VS Code can say. */
  attachPanel(s, panel, inFront = panel.active) {
    const entry = { panel, ready: false, spinning: iconWorking(s), icon: this.iconOf(s), stay: this.stays.stayIn(panel, inFront, (m) => { panel.webview.postMessage({ type: 'frame', ...m }); }) };
    this.panels.set(s.id, entry);
    s.paneled = true;
    panel.title = this.panelTitle(s);
    const icon = this.panelIcon(s, entry); if (icon) panel.iconPath = icon;
    this.mount(panel.webview);
    panel.webview.onDidReceiveMessage((msg) => this.heard(msg, s.id));
    panel.onDidChangeViewState(() => { if (panel.active) { this.lockGroup(panel); this.lastFocus = s.id; this.others.tabs.ownUsed(); this.sendRules(); if (s.kind === 'claude') { this.lastClaude = s.id; this.permissionsTab.follow(); } } this.sendRepos(); if (panel.visible) this.refreshLinkRules(); if (panel.visible && s.attention && !s.pending.size) { s.attention = false; this.sendTabs(); } this.syncBudget(); });
    if (panel.active) setImmediate(() => { if (panel.active && this.panels.get(s.id) === entry) this.lockGroup(panel); });
    if (panel.active) this.sendRepos();   // in front from the start: that is no change, so nothing says so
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
   * The composer's secret check (note 212), as the pages need it: on or off, the user's ignore expressions that compile
   * (the others are noted in the tabs), and the hashes of values the user said are not secrets. The commands that the
   * check asks about (note 720) are read the same way. Both lists are read for a folder when one is given (their scope
   * is resource: a folder's own .vscode/settings.json decides for the tabs working in it), else as the window sees
   * them. `invalid` holds each expression that does not compile, with the setting it is in. The hashes are the same
   * everywhere.
   */
  secretConfig(folder) {
    let get = cfg;
    if (folder) { try { const c = vscode.workspace.getConfiguration('agents', folder.uri); get = (k) => c.get(k); } catch (_) { /* the window's value */ } }
    const invalid = [], list = (name) => this.validExpressions(get('secretCheck.' + name), name, invalid);
    const allowed = this.context.globalState.get(SECRET_ALLOWED_KEY);
    return { enabled: get('secretCheck.enabled') === true, ignore: list('ignore'), commands: list('commands'), invalid, allowed: Array.isArray(allowed) ? allowed : [] };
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
   * The ask (note 721): an agent's command asks for values the copies kept from the agent. A modal names each value and
   * shows the command whole, here and in each window that a shared tab joins to this one (note 225): he may be at any
   * of them. The first answer counts: true only for Allow. A window that has gone, or can't ask him, gives none; with
   * none to come from any, it is no. An answer given after the first, or after the command has stopped waiting, allows
   * nothing (the window's server sees to the latter: VS Code cannot close a modal).
   * So the modal still stands here once another window has answered. As he closes it, he is told of that answer and of
   * the window it came from, as he may not have given it himself; not of one that the command had stopped waiting for,
   * by `waits()`, which allowed nothing.
   */
  askSecretUse({ values, command, waits }) {
    const { message, detail } = secretAskText({ values, command }), ask = { text: message, detail };
    const asked = [{ answer: this.here.secretUse(ask) }, ...this.others.askJoined('secretUse', ask)];   // `said`: of the others alone
    return new Promise((done) => {
      // the notice is what he is told of the others' first answer, '' for one that came too late: one short sentence,
      // as VS Code shows a message with no button on one line, and cuts the rest
      let left = asked.length, notice;
      for (const { said, answer } of asked) answer.then((yes) => {
        left--;
        if (yes === undefined) { if (!left) done(false); return; }
        if (said === undefined) { if (notice) this.here.message({ level: 'info', text: notice }); }
        else if (notice === undefined) notice = waits() ? `Already ${yes ? 'allowed' : 'denied'} in ${said}.` : '';
        done(yes);
      });
    });
  }
  /**
   * Keep what Claude Code runs outside the tabs current (note 720): the program, its settings and the entries in
   * ~/.claude/settings.json. check.json holds the user's own values (the global setting, else the default), as it
   * serves every window and Claude Code run outside them all; each of this window's folders has a file of its own with
   * the values the folder sets, else its workspace (none: no key, so the user's apply). The entries are there only while
   * the check is on for some call, by those files: with it off, each would start node for nothing. A failure goes to the
   * trace; a settings file that cannot be given the entries is said once per activation, in the window (`ui`) whose
   * Not a secret brought it here, if it was one.
   */
  secretFiles({ platform, ui = this.here } = {}) {
    if ((platform || process.platform) === 'win32') return;
    const attempt = (what, f) => { try { return f(); } catch (e) { this.trace(`secret check files: ${what}: ${(e && e.message) || e}`); return null; } };
    // inside the guard too: a throw here (a file missing, no home folder to be found) must not escape activate()
    const where = attempt('paths', () => { const I = require('./secretHookInstall'); return { I, ...I.paths() }; });
    if (where === null) return;
    const { I, dir, file } = where;
    // watched once: an older version's window may put its entries back, which settingsChanged() takes out again
    if (!this.secretWatched) {
      this.secretWatched = file;
      attempt('watch', () => require('fs').watchFile(file, { interval: 5000, persistent: false }, () => this.settingsChanged()));
    }
    const user = (key, dflt) => { try { const v = vscode.workspace.getConfiguration('agents').inspect(key).globalValue; return v === undefined ? dflt : v; } catch (_) { return dflt; } };
    const skip = [];
    const own = (f) => {
      const out = { path: f.uri.fsPath };
      for (const key of ['enabled', 'ignore', 'commands']) {
        let i = {};
        try { i = vscode.workspace.getConfiguration('agents', f.uri).inspect('secretCheck.' + key) || {}; } catch (_) { /* not set */ }
        const v = i.workspaceFolderValue !== undefined ? i.workspaceFolderValue : i.workspaceValue;
        if (v !== undefined) out[key] = key === 'enabled' ? v === true : this.validExpressions(v, key, skip);
      }
      return out;
    };
    const folders = (vscode.workspace.workspaceFolders || []).map(own);
    const data = {
      extension: this.context.extensionPath || this.root,
      enabled: user('secretCheck.enabled', false) === true,
      ignore: this.validExpressions(user('secretCheck.ignore', []), 'ignore', skip),
      commands: this.validExpressions(user('secretCheck.commands', []), 'commands', skip),
      allowed: this.secretConfig().allowed,
    };
    if (attempt('program', () => I.installProgram({ dir, srcDir: __dirname })) === null) return;
    attempt('check.json', () => I.writeCheck(dir, data, folders));
    const on = I.onSomewhere(dir);
    const r = attempt('entries', () => (on ? I.installEntries({ file, node: process.execPath, dir }) : I.removeEntries(file)));
    if (r && !r.ok) {
      this.trace(`secret check files: entries: ${r.error}`);
      if (on && !this.secretFilesSaid) {
        this.secretFilesSaid = true;
        const path = require('path'), home = path.resolve(process.env.HOME || require('os').homedir());   // as paths() reads it
        const shown = Gateway.tildePath(file, home);
        const why = { link: 'is a link', readOnly: 'is read-only', unreadable: "couldn't be read" }[r.reason] || "isn't plain JSON";
        ui.message({ level: 'info', text: `${shown} ${why}, so Agentic Works didn't add the secret check there: Claude Code outside the Agents tabs runs without it.` });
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
  /**
   * Claude Code's settings.json changed (the watch in secretFiles): the files are kept again only when an older version's
   * entries are back, or ours are gone while the check is on somewhere. Another window's rewrite that differs by the node
   * path alone needs nothing. Ours back with the check off are left until a window starts or the setting changes: a
   * window still on a version that always kept them in puts them back, and the two would take turns.
   */
  settingsChanged() {
    let I, file, dir;
    try { I = require('./secretHookInstall'); ({ file, dir } = I.paths()); } catch (e) { this.trace(`secret check files: watch: ${(e && e.message) || e}`); return; }
    const { old, current } = I.entriesIn(file);
    if (old || (!current && I.onSomewhere(dir))) this.secretFiles();
  }
  secretChanged() { this.raw(this.secretMessage()); for (const s of this.sessions) this.secretNote(s); this.secretFiles(); }
  /**
   * Turn the secret check on or off for one folder, in that folder's own settings: the WorkspaceFolder target, as
   * codebase search's per-folder switch does; in a window of one folder, the Workspace target (the same file). The folder
   * is the tab's (the active one's when no tab is given); when that is not clear, the user picks one, where he clicked
   * (`ui`), as he is told there how it went.
   * @returns {Promise<boolean>} whether it was written
   */
  async secretFolder(on, s, ui = this.here) {
    const folders = vscode.workspace.workspaceFolders || [];
    const what = `the secret check ${on ? 'on' : 'off'}`;
    if (!folders.length) { ui.message({ level: 'info', text: `Perch: there is no folder open to turn ${what} for; set agents.secretCheck.enabled in your settings.` }); return false; }
    const name = (f) => require('path').basename(f.uri.fsPath) || f.uri.fsPath;
    let f = this.sessionFolder(s === undefined ? this.active() : s);
    if (!f && folders.length === 1) f = folders[0];
    if (!f) {
      f = folders[await ui.pick({ items: folders.map((x) => ({ label: name(x), description: x.uri.fsPath })), placeHolder: `Turn ${what} for which folder?` })];
      if (!f) return false;
    }
    const single = folders.length === 1 && !vscode.workspace.workspaceFile;
    try { await vscode.workspace.getConfiguration('agents', f.uri).update('secretCheck.enabled', !!on, single ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.WorkspaceFolder); }
    catch (err) { ui.message({ level: 'error', text: `Perch: the setting for ${name(f)} could not be written: ${String((err && err.message) || err)}` }); return false; }
    ui.message({ level: 'info', text: `Perch: the secret check is ${on ? 'on' : 'off'} for ${name(f)}.` });
    return true;
  }
  /**
   * What a secret note's buttons act on, in memory only, by the note's id: Not a secret's marks (`allow`, each value's
   * hash with its rule and length), Show's values (let go once Not a secret is done), and what the agent was told
   * (`outcome`, `tool`, `rules`, and `recordAt`, the place of the stopped call's line). The newest 200 notes', and none
   * of a closed tab's (dropFound); never in a note, the history, a file or a log (note 720).
   */
  keepFound(nid, entry) {
    this.secretFinds = this.secretFinds || new Map();
    this.secretFinds.set(nid, entry);
    while (this.secretFinds.size > 200) this.secretFinds.delete(this.secretFinds.keys().next().value);
  }
  /** A closed tab's notes can no longer be pressed: what they hold goes with it. */
  dropFound(sid) {
    if (this.secretFinds) for (const [nid, e] of this.secretFinds) if (e.sid === sid) this.secretFinds.delete(nid);
  }
  /**
   * A secret note's buttons that need the host (note 720): Show sends the values to the page, for that note only, as an
   * event the history does not keep; Not a secret remembers the marks (each hash, with when, its rule and length: note
   * 212), says so in place of the note's buttons (in the history too), and has the agent told with the next message. Why? is the page's own. A note past what is kept, or
   * pressed again from an old page, is answered under itself. The values, and such an answer, go to the page at `from`
   * alone, where the button was pressed.
   */
  async secretAction(s, action, from) {
    const [, which, nid] = /^(secretNotSecret|secretShow):(secret-[0-9a-f]+)$/.exec(action) || [];
    if (!s || !which) return;
    const T = secretText, kept = this.secretFinds && this.secretFinds.get(nid);
    const mine = kept && kept.sid === s.id ? kept : null;   // a note's values go to its own chat only
    const say = (text) => this.sendTo(from, s.id, { kind: 'noteSay', nid, text });
    if (which === 'secretShow') {
      if (!mine || !mine.values.length) { say(T.gone()); return; }
      this.sendTo(from, s.id, { kind: 'noteShow', nid, values: mine.values.map((x) => Object.assign({ name: x.name, value: x.value }, x.more ? { more: x.more } : {})) });
      return;
    }
    if (!mine || !mine.allow.length) { say(T.forgotten()); return; }
    try { await this.secretAllow(mine.allow, this.uiOf(from)); } catch (e) { say(`Not remembered: ${(e && e.message) || e}`); return; }
    mine.values = [];   // not secrets, and no Show left to press: let go of them
    const text = T.remembered({ count: mine.allow.length, told: this.secretTell(s, mine) });
    const note = s.history.find((e) => e.kind === 'note' && e.nid === nid);
    if (note) { delete note.actions; note.done = text; }
    this.sendEvent(s.id, { kind: 'noteDone', nid, text });
  }
  /**
   * Not a secret, on a note whose value the agent did not get: the user's next message tells it. A stopped call's own
   * line, not sent yet, ends with it; once sent, or for a value hidden in an output the agent had, a line of its own
   * follows. Once a note. Returns whether the agent will be told: not of a value it has seen.
   *
   * The line is found by its place (recordAt, less the lines let go since: recordsGone), not by its words, which another
   * call stopped for the same rule shares: below 0 it went with a message whose turn has ended, below recordsSent the
   * running turn carries it, and from there it waits for the next message.
   */
  secretTell(s, kept) {
    const T = secretText, found = kept.rules.map((rule) => ({ rule })), tool = kept.tool, count = kept.allow.length;
    if (!['withheld', 'heldBack', 'hidden'].includes(kept.outcome)) return false;
    if (kept.told) return true;
    kept.told = true;
    const i = typeof kept.recordAt === 'number' ? kept.recordAt - s.recordsGone : -1;   // a note with no line of its own: none to change
    if (kept.outcome === 'hidden') s.records.push(T.allowedHidden({ tool, count }));
    else if (i >= s.recordsSent) s.records[i] = T.recordAllowed({ found, tool, count });   // not sent yet: its own line says so
    else s.records.push(T.allowedKept({ tool, count }));
    this.persist();
    return true;
  }
  /**
   * Remember values the user said are not secrets, by their SHA-256: a hash or { hash, rule, length }, or a list of them,
   * all added, then said and written once. Beside each new hash goes when it was marked, and the rule's id and the
   * value's length when they are that (a known id, a whole positive number), so the list that takes it back can name it.
   */
  async secretAllow(items, ui) {
    const list = this.secretConfig().allowed, info = Object.assign({}, this.secretInfo()), add = [], at = Date.now();
    for (const x of Array.isArray(items) ? items : [items]) {
      const o = x && typeof x === 'object' ? x : { hash: x };
      const h = typeof o.hash === 'string' ? o.hash.toLowerCase() : '';
      if (!/^[0-9a-f]{64}$/.test(h) || list.includes(h) || add.includes(h)) continue;   // a hash and nothing else, so no value can be stored by mistake
      add.push(h);
      info[h] = Object.assign({ at }, SECRET_RULES.some((r) => r.id === o.rule) ? { rule: o.rule } : {}, Number.isInteger(o.length) && o.length > 0 ? { length: o.length } : {});
    }
    if (!add.length) return;
    await this.secretKeep(list.concat(add), info, ui);
  }
  /** What is kept beside each allowed hash: { [hash]: { at, rule?, length? } }; none for one marked before times were kept. */
  secretInfo() {
    const v = this.context.globalState.get(SECRET_ALLOWED_INFO_KEY);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }
  /**
   * Store the allowed hashes and what is kept beside them, then tell the pages and write check.json. Both updates start
   * at once: each sets its value before it returns, so a Not a secret arriving while they are written reads both.
   */
  async secretKeep(allowed, info, ui) {
    const gs = this.context.globalState;
    await Promise.all([gs.update(SECRET_ALLOWED_KEY, allowed), gs.update(SECRET_ALLOWED_INFO_KEY, info)]);
    this.raw(this.secretMessage());
    this.secretFiles({ ui });
  }
  async clearSecretExceptions() {
    await this.secretKeep([], {});
    vscode.window.showInformationMessage('Perch: the secret check has forgotten every value you said was not a secret.');
  }
  /**
   * Take back Not a secret (note 212). Only hashes are kept, so the list names each value by when it was marked, with
   * its rule and length, newest first; those marked before times were kept come last, as Earlier. The ones picked are
   * forgotten, here and in check.json, so the check flags them again, in the tabs and in Claude Code outside them. A
   * message already sent stays sent.
   */
  async removeSecretExceptions() {
    const shown = this.secretConfig().allowed, info = this.secretInfo();
    if (!shown.length) { vscode.window.showInformationMessage('Perch: no value is marked Not a secret.'); return; }
    const two = (n) => String(n).padStart(2, '0');
    const when = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
    const items = shown.map((hash, i) => {
      const k = info[hash] || {}, at = Number.isFinite(k.at) ? k.at : -Infinity, rule = SECRET_RULES.find((r) => r.id === k.rule);
      const size = Number.isInteger(k.length) && k.length > 0 ? `${k.length} character${k.length === 1 ? '' : 's'}` : '';
      return at === -Infinity
        ? { label: 'Earlier', description: 'marked before times were kept', hash, at, i }
        : { label: when(at), description: [rule ? rule.name : '', size].filter(Boolean).join(' · '), hash, at, i };
    });
    items.sort((a, b) => (a.at === b.at ? b.i - a.i : b.at > a.at ? 1 : -1));   // newest first; at the same time, the one marked last
    const picked = await vscode.window.showQuickPick(items, { canPickMany: true, matchOnDescription: true, placeHolder: 'Values marked Not a secret, newest first: pick those the secret check should flag again' });
    if (!picked || !picked.length) return;
    const gone = new Set(picked.map((p) => p.hash)), now = this.secretConfig().allowed, keep = Object.assign({}, this.secretInfo());   // read again: one may have been marked while the list was open
    for (const h of gone) delete keep[h];
    await this.secretKeep(now.filter((h) => !gone.has(h)), keep);
    vscode.window.showInformationMessage(`Perch: the secret check will flag ${gone.size === 1 ? 'that value' : `those ${gone.size} values`} again.`);
  }

  /** What is kept of the page at `from` (onMessage's), where it is one chat's: an editor tab's, or another window's. */
  entryOf(from) { return this.panels.get(from) || this.guests.get(from); }
  /** The page a message came from (onMessage's `from`): entryOf's, else the sidebar's; null once it is gone. */
  pageOf(from) {
    if (from) { const e = this.entryOf(from); return e ? e.panel.webview : null; }
    return this.sidebar.view ? this.sidebar.view.webview : null;
  }
  /** The pages that show chat `sid`, each { from, webview, ready }: its own first, then those of other windows. */
  pagesOf(sid) {
    const s = this.get(sid), own = this.surface(s);
    return [...(own ? [{ from: s.location === 'editor' ? sid : null, ...own }] : []),
      ...this.guests.of(sid).map((e) => ({ from: e.key, ...this.pageAt(e.key) }))];
  }
  /**
   * The page of chat `s` at `from`, { webview, ready }: another window's by its key, null once it has gone; for any
   * other `from` the chat's own, wherever it is by now (surface).
   */
  pageAt(from, s) {
    const e = this.guests.get(from);
    if (e) return { webview: e.panel.webview, ready: e.ready };
    return !from || this.get(from) ? this.surface(s) : null;
  }
  /** The box of that page: { chips, atOffer, prefill, focusBox }. The chat has its own page's itself. */
  boxOf(from, s) { const e = this.guests.get(from); return e ? e.box : s; }
  /**
   * What opens where a click in that page was (asks.js): in the other window that shows it, else here. To be had at the
   * click, and handed down with it as `ui`: once the page has gone, this gives here, while what was handed down is
   * still that page's, and opens nothing any more.
   */
  uiOf(from) { const e = this.guests.get(from); return e ? e.ui : this.here; }
  /**
   * The key of the page that wrote a message (`by`, byOf) while it is there, showing chat `sid`, or of the one that has
   * its place now; else undefined.
   */
  writerOf(by, sid) { const e = this.guests.get(writtenBy(by).key); return e && e.sid === sid ? e.key : undefined; }
  /**
   * The key of the page of chat `sid` whose box a message goes back to, undefined for the chat's own page: of the one
   * where he `clicked` for it (Session.at) while that is there; else of its writer, as when it comes back by itself.
   */
  backAt({ by, clicked }, sid) {
    if (clicked === null || this.get(clicked)) return undefined;
    return this.writerOf(`${clicked}#0`, sid) || this.writerOf(by, sid);
  }
  /**
   * In which window something was done in chat `sid`, as the chat's lines name it: that of the page that `by` names
   * (byOf), else this one. '' while no more than one window shows the chat: there it goes without saying.
   */
  whereDone(by, sid) {
    const others = new Set(this.guests.of(sid).map((e) => e.guest)), e = this.guests.get(writtenBy(by).key);
    return others.size + (this.surface(this.get(sid)) ? 1 : 0) < 2 ? '' : windowSaid(e ? e.guest : this.me);
  }
  /**
   * The page that asked for a change in the footer's list is told how it went, in `answer`: `kept` says why nothing
   * changed, null once it did (profileActions.renameTo, GroupHost.make), and `what` is what a file could not take.
   */
  answerList(from, answer, kept, what) {
    const to = this.pageOf(from);
    if (to) to.postMessage({ ...answer, error: !kept ? '' : kept.kind === 'write' ? `${what} could not be saved: ${kept.reason}.` : kept.reason });
  }
  /** To every page: things that are not about one session. */
  raw(msg) {
    if (this.sidebar.ready && this.sidebar.view) this.sidebar.view.webview.postMessage(msg);
    for (const e of [...this.panels.values(), ...this.guests.all()]) if (e.ready) e.panel.webview.postMessage(msg);
  }
  /** To every page of chat `sid`. It runs for each piece of each answer, so it makes no list of them (pagesOf). */
  sendEvent(sid, ev) {
    const f = this.surface(this.get(sid)); if (f && f.ready) f.webview.postMessage({ type: 'event', sid, ev });
    for (const e of this.guests.of(sid)) if (e.ready) e.panel.webview.postMessage({ type: 'event', sid, ev });
  }
  /** To one page of chat `s`, the one at `from` (pageAt). Returns whether that is there, and ready to be told. */
  postTo(from, s, msg) {
    const f = this.pageAt(from, s), ready = !!(f && f.ready);
    if (ready) f.webview.postMessage(msg);
    return ready;
  }
  /** An event for that page alone: what it asked for, and what is for its box. */
  sendTo(from, sid, ev) { return this.postTo(from, this.get(sid), { type: 'event', sid, ev }); }
  /**
   * The answer `ev` for that page of chat `sid`, and for every other of its pages `news` of the same, if any. A page of
   * another window that isn't there just now has its answer as it is back (guestPages.js).
   */
  sendApart(from, sid, ev, news) {
    const to = this.pageAt(from, this.get(sid)); if (!to) this.guests.missed(from, { type: 'event', sid, ev });
    for (const p of this.pagesOf(sid)) { const say = to && p.webview === to.webview ? ev : news; if (say && p.ready) p.webview.postMessage({ type: 'event', sid, ev: say }); }
  }
  sendTabs() {
    // the readings the tabs' profiles show: each sign-in's own, and the cost of the machine's conversations for a tab on
    // an API key or Bedrock (note 230)
    this.permissionsTab.refresh();   // This tab: the mode, or the Claude tab, may have changed
    const groups = this.profileGroups.groups();   // once for all that is drawn: this runs often, and for many tabs
    this.meter.follow(this.signInFolders(groups), { cost: this.sessions.some((s) => s.kind === 'claude' && COST_WAYS.includes(s.way())) });
    const file = this.gateway(); this.syncGatewayContext(groups); this.syncSessionContext(); this.syncBudget(file);
    const side = this.sidebar.ready && this.sidebar.view, all = { profiles: this.profileList(), newTab: this.newTabModels(), ...this.profileGroups.view(groups) };
    if (side) side.webview.postMessage({ type: 'tabs', tabs: this.sessions.filter((s) => s.location === 'sidebar').map((s) => this.pageTab(s, null, side.webview, groups)), active: this.activeId, ...all });
    const first = this.get(this.activeId); if (first) this.handShots(first);   // which its page has in front from now on
    this.sendWaits();
    const tabs = [...this.panels, ...this.guests.all().map((e) => [e.sid, e])];   // those of other windows too
    for (const [sid, e] of tabs) { const s = this.get(sid); if (s) this.drawTab(s, e); }
    // the pages after every icon: a tab that starts drawing gives every drawing tab a new copy, the one before removed
    // (startDrawing), and each page's working line is told of the copy its tab shows
    for (const [sid, e] of tabs) {
      const s = this.get(sid);
      if (s && e.ready) e.panel.webview.postMessage({ type: 'tabs', tabs: [this.pageTab(s, e, e.panel.webview, groups)], active: sid, single: true, ...all });
    }
    this.others.changed();
    this.newChatIcon.look(groups);   // what the tabs' icons go by, this one goes by too
  }
  /** The title and the icon of a chat's tab, `e`, as they are now; each is set only when it has changed. */
  drawTab(s, e) {
    const title = this.panelTitle(s, e.guest ? e : s); if (e.panel.title !== title) e.panel.title = title;
    // only when the tab starts or stops working (its turn, or its tasks in the background: iconWorking), or its icon
    // changes: its profile, or the profile's pick, changed (note 230)
    const icon = this.iconOf(s);
    if (e.spinning !== iconWorking(s) || e.icon !== icon) { e.spinning = iconWorking(s); e.icon = icon; e.panel.iconPath = this.panelIcon(s, e); }
  }
  /**
   * The profiles in the one order the footer's list and the Connections page's rows both show (note 230): the user's, as
   * the file has them, the company's wherever it was put (P.ordered); a move in the footer's list sets it (moveTo).
   */
  orderedProfiles() { return this.profiles ? P.ordered(this.profiles.list) : []; }
  /**
   * The profiles as the footer lists them (note 230), in orderedProfiles' order: who each is, its icon, and nothing of
   * how it connects.
   */
  profileList() { return this.orderedProfiles().map((p) => ({ id: p.id, name: p.name, vendor: p.vendor, way: p.way, company: !!p.company, icon: this.profileIcon(p) })); }
  /**
   * A tab as its page is told of it: with workIcon, the files the head of its working line shows in place of the spinner
   * as the page may load them, { light, dark }, or null for the spinner (workingFiles).
   */
  pageTab(s, e, webview, groups) {
    const t = s.toTab(groups, e && e.guest ? { attention: e.attention, chips: e.box.chips } : s), f = this.workingFiles(s, e), uri = (p) => webview.asWebviewUri(vscode.Uri.file(p)).toString();
    t.workIcon = f ? { light: uri(f.light), dark: uri(f.dark) } : null;
    return t;
  }
  /**
   * What the head of a working tab's line shows (Sean, 2026-12-02: "do not show ... the spinner, replace with the
   * animated claude or [company's] icons"): the files its editor tab shows while it works (panelIcon), the window's
   * drawing, a drawing's moving files, Claude's splash breathing or the Codex extension's knot drawn, { light, dark };
   * in the sidebar, which has no editor tab to draw in step with, the drawing itself. Null for the page's own spinner:
   * a tab not in a turn (between turns its line says what runs in the background, quieter, with that spinner, while its
   * editor tab goes on working: iconWorking), or one whose editor tab spins.
   */
  workingFiles(s, e) {
    if (!s.busy) return null;
    const icon = this.iconOf(s), all = this.companyIcons();
    const marked = icon === 'company' || (icon === 'codex' && !!all.codex);   // the company's mark
    if (all.working && marked) return !e ? all.working : this.drawing.tabs.has(e) ? this.drawing.pair : null;
    if (marked) return null;   // the company's mark, not drawn
    if (PI.drawing(icon)) return this.drawingFiles(icon, true);   // one file for every tab, the sidebar's too
    const knot = icon === 'codex' ? this.codexKnot() : null;
    if (knot) return !e ? knot : this.knotDrawing.tabs.has(e) ? this.knotDrawing.pair : null;
    if (icon !== 'claude') return null;
    const breathing = this.splashIcons.file(vendorGlyphFile('claude'));
    return breathing ? { light: breathing, dark: breathing } : null;
  }
  /** Everything chat `s` has shown, to each page of it that is ready, or to the one at `from` alone. */
  replay(s, from) {
    for (const f of this.pagesOf(s.id)) {
      if (!f.ready || (from !== undefined && f.from !== from)) continue;
      const say = (ev) => f.webview.postMessage({ type: 'event', sid: s.id, ev }), box = this.boxOf(f.from, s);
      const takes = box.focusBox && this.panels.get(f.from)?.stay.there !== false;
      say({ kind: 'clear' });
      // what waits for the box goes once a page takes it: a replay before then (a transcript read while a new tab's
      // page starts) leaves it for the page's own replay. So does the keyboard for the box of a new tab (addSession), or
      // of one shown meanwhile (focusTab), given once, and only to a click of his (`byClick`) where he has left the tab
      // since: he comes back to it then (stay.js). Words alone leave it where it is (`back`, deliver). They go before the
      // transcript, the box's pictures with them: a long one takes the page seconds to draw, and what he types meanwhile,
      // and sends, is for the box as it stands
      if (box.prefill) say({ kind: 'fill', text: box.prefill, ...(takes ? {} : { back: [] }) });
      else if (box.focusBox) say({ kind: 'caret', ...(takes ? {} : { byClick: true }) });
      box.prefill = ''; box.focusBox = false;
      if (box === s) { this.handShots(s); s.onward.taken(); }
      for (const ev of s.history) say(ev);
      say({ kind: 'busy', busy: s.busy });
      say({ kind: 'status', text: s.lastStatus });
    }
  }
  get(id) { return this.sessions.find((s) => s.id === id); }
  /** The session the user is looking at: the focused editor tab if there is one, otherwise the sidebar's active tab. */
  active() {
    for (const [sid, e] of this.panels) if (e.panel.active) return this.get(sid);
    return this.get(this.activeId) || null;
  }

  /** What a page says (onMessage), as something that he does in its chat there (Session.at). */
  heard(msg, from, front) {
    const s = msg.sid && this.get(msg.sid), does = () => this.onMessage(msg, from, front);
    return s ? s.at(from, does) : does();
  }
  /**
   * @param {string|null} from  the page the message came from: an editor tab's by its session's id, one that another
   *   window shows by its key (guestPages.js), the sidebar's by null
   * @param {object|null} [front]  what is in front in that other window, as ideContext gives it
   */
  onMessage(msg, from, front) {
    const guest = this.guests.get(from), s = msg.sid ? this.get(msg.sid) : null;
    const box = this.boxOf(from, s), origin = (n) => (guest ? { by: `${from}#${n}`, box, front } : undefined);   // as Session.send takes it
    const ui = this.uiOf(from), traced = (what) => (e) => this.trace(`${what}: ${(e && e.message) || e}`);   // what the click opens, and a word of what failed
    if (s && !guest) { this.lastFocus = s.id; this.others.tabs.ownUsed(msg.type); if (s.kind === 'claude') this.lastClaude = s.id; }   // the tab used last, for perch.addToChat: anything done in a tab's page here; the Claude tab used last, for This tab
    switch (msg.type) {
      case 'ready': {
        if (!guest) this.zone = typeof msg.zone === 'string' ? msg.zone : '';   // a day that an answer names is one where he is
        const shows = guest ? guest.sid : from, mine = this.sessions.filter(from ? (x) => x.id === shows : (x) => x.location === 'sidebar'), own = this.panels.get(from);
        if (own) own.stay.ready();
        if (mine.some((x) => x.focusBox && !x.prefill) && this.waitsForFocus(from)) return;
        if (own) own.held = false;
        if (from) { const e = this.entryOf(from); if (!e) return; e.ready = true; } else this.sidebar.ready = true;
        if (!guest) this.sendTodo();     // and what agents left for the list comes onto it, now that it is known where he is
        if (!from) this.sendPast();
        this.sendTabs();                 // no tabs are created for you: a fresh workspace starts empty
        const to = this.pageOf(from);
        to.postMessage(this.meterMessage(this.meter.state(), this.meter.codexState()));
        to.postMessage({ type: 'budget', budget: this.budgetView() });   // the gateway budget, for a gateway tab's footer (note 231)
        for (const k of Object.keys(this.commands)) if (this.commands[k].length) to.postMessage({ type: 'commands', kind: k, list: this.commands[k] });
        to.postMessage({ type: 'linkRules', rules: this.linkRules });
        if (this.connectionsPageShown) to.postMessage({ type: 'connectionsPage', has: true });   // the footer list's plug (syncConnectionsContext)
        to.postMessage(this.secretMessage());
        to.postMessage({ type: 'indexing', indexing: this.searchBar.state });   // what the indexer does, for the footer's index pill (note 241)
        this.loadCatalogs();
        for (const x of mine) {
          this.replay(x, from);
          if (guest) continue;           // dictation, and a list that was asked for, are its own page's
          this.voice.resend(x.id);
          if (x.askProfile) { x.askProfile = false; if (!x.profileOf() && !x.wayWanted) this.openProfiles(x); }   // still with none: its list, asked before the page was there
        }
        return;
      }
      case 'send': {
        if (!s) return;
        // taken: the page lets the text go only now. A page whose host has gone (the extension host restarted under it,
        // as when VS Code updates an extension in place) hears nothing and puts the text back in its box. Another
        // window's page is told by the message's number
        const page = this.pageOf(from);
        if (page) page.postMessage({ type: 'sent', sid: s.id, ...(guest ? { n: msg.n } : {}) });
        this.secretNote(s); s.send(msg.text, msg.images, msg.chips, undefined, origin(msg.n));
        return;
      }
      // what a page says to its own window alone (note 225): that it has VS Code's focus, with the number of times that it
      // has come, which it is told back if it is his now (the side bar's always is); that it is without it since he left its
      // tab, or that he has clicked in it (stay.js); what is in its box, where asked for that
      case 'frame': {
        const e = this.panels.get(from);
        e?.stay.heard(msg);
        if ('box' in msg) this.others.tabs.boxSaid(msg.box);
        if (!msg.focused) return;
        if (!e || e.stay.focused()) this.pageOf(from)?.postMessage({ type: 'frame', inFront: msg.focused });
        if (e) { const { held } = e; e.held = false; e.focused = true; if (held) this.onMessage({ type: 'ready' }, from); }
        this.focusInSight(e?.panel);
        return;
      }
      // files added to the message (note 223), in the page's own box: taken off by id; the @ list asked for and picked
      // from by key; a drop's URIs, file: only, or its own window's remote's, each checked here
      case 'chipRemove': if (s) s.removeChip(String(msg.id || ''), box); return;
      case 'atQuery': if (s && typeof msg.q === 'string') this.atQuery(s, msg.q, msg.seq, from).catch((e) => this.trace(`@ list: ${(e && e.message) || e}`)); return;
      case 'atPick': if (s && box.atOffer.has(String(msg.key))) s.addChips([box.atOffer.get(String(msg.key))], box); return;
      case 'drop': if (s) s.addChips(Chips.dropPaths(msg.uris, { remotes: guest ? guest.remotes : remoteAuthorities(this.pageOf(from)) }), box); return;
      case 'secretAllow': this.secretAllow({ hash: msg.hash, rule: msg.rule, length: msg.length }, ui); return;   // "Not a secret" in the page's secret check: its SHA-256, with its rule and length, never the value
      case 'secretFolderOff': if (s) this.secretFolder(false, s, ui).then((ok) => { if (!ok) this.raw(this.secretMessage()); }); return;   // "Off for this repo" in the page's secret check; the page sends the message itself, and is set right if nothing was written
      case 'stop': if (s) s.interrupt(); return;
      case 'stopTask': if (s) s.stopTask(String(msg.task || '')); return;   // one task in the background, from the list the working line opens
      case 'permission': if (s) s.answerPermission(msg.id, msg.decision, msg.answers, origin(0)); return;
      case 'unqueue': if (s) s.unqueue(String(msg.qid || ''), from); return;
      case 'setMode': if (s) { s.setMode(msg.value); this.sendTabs(); } return;
      case 'openPermissions': if (s && s.kind === 'claude') ui.page({ name: 'permissions', chat: s.id }).catch(traced('permissions')); return;
      case 'setEffort': if (s) { s.setEffort(msg.value); this.sendTabs(); } return;
      case 'setModel': if (s) { s.setModel(msg.value); this.sendTabs(); } return;
      // a pick in the model pill's list (note 212), a model and one of its efforts; and the fast-mode toggle beside it
      case 'setChoice': if (s) { s.choose(msg.model, msg.effort); this.sendTabs(); } return;
      case 'setFast': if (s) { s.setFast(msg.value); this.sendTabs(); } return;
      case 'attach': this.attach(msg.sid, from).catch(traced('attach')); return;
      case 'setIde': if (s) { s.setIde(msg.value); this.sendTabs(); } return;
      // the footer's vendor menu (note 222): a model of the other vendor's, or of one of its profiles; the profile's own name
      // is model null, the model last used there (R30). A profile listed nowhere now (gone as the list was open): the tab
      // goes on where it would with none picked (R31), and says so
      // (note 232) A group's row says `group`, its key: `profile` is then only whose models were shown (`shown`). An
      // account's own row in a group says `alone`
      case 'switchVendor': {
        const group = typeof msg.group === 'string' ? msg.group : undefined, named = typeof msg.profile === 'string' ? msg.profile : undefined;
        const [profile, shown] = group === undefined ? [named, undefined] : [undefined, named];
        if (s) this.trace(`the page asks: tab ${s.id.slice(0, 8)} "${s.title}" ${s.kind} → ${msg.kind}, model ${JSON.stringify(msg.model)}, effort ${JSON.stringify(msg.effort)}${profile === undefined ? '' : ', profile ' + JSON.stringify(profile)}${group === undefined ? '' : ', group ' + JSON.stringify(group)}`);
        if (s && (msg.kind === 'claude' || msg.kind === 'codex')) {
          const gone = group === undefined ? !!(profile && !this.profileOf(profile)) : !this.profileGroups.named(group);
          const done = this.continueIn(msg.kind, { sid: s.id, model: msg.model === null ? null : String(msg.model || ''), effort: typeof msg.effort === 'string' ? msg.effort : undefined, profile, group, shown, alone: msg.alone === true || undefined }, ui);
          if (gone) done.then(() => { if (s.kind === msg.kind) s.pickGone(true, group === undefined ? 'profile' : 'group'); });
        }
        return;
      }
      // a profile of the tab's vendor, picked in the footer, or a group of them by its row (note 232), which the tab
      // then follows; one listed nowhere now is said. A profile in a group sets the tab to that account
      case 'setProfile':
        if (s && typeof msg.group === 'string') s.follow(msg.group);
        else if (s && typeof msg.id === 'string' && msg.id) { if (this.profileOf(msg.id)) s.setProfile(msg.id, this.profileGroups.groupOf(msg.id) ? { alone: true } : {}); else s.pickGone(); }
        return;
      // a skill pack picked on the chat's card (note 251)
      case 'setPack': if (s && typeof msg.pack === 'string') s.setPack(msg.pack, (origin(0) || {}).by); return;
      case 'installPack': if (s && typeof msg.pack === 'string') this.installPack(s.id, msg.pack).catch((e) => this.trace(`skill packs: install: ${(e && e.message) || e}`)); return;
      // a card opening (note 251, Installing): its tab's list read again, and the tabs sent with it; a read under way is the
      // answer, and one read under PACK_FRESH_MS ago, with no Install ended since, is not read again (listFresh)
      case 'packCard': if (s && !this.listFresh(s.kind, s.profile || '')) Promise.resolve(this.refreshInstalled(s.kind, s.profile || '')).catch(() => null).then(() => this.sendTabs()); return;
      // a profile's submenu opens in the footer's list: the models it would run (R45)
      case 'profileModels': if (typeof msg.id === 'string') this.askModels(msg.id); return;   // with a tab or, from the "+" list, with none
      case 'addProfile': if (s) this.addProfileFor(s, from).catch(traced('profiles')); return;   // Add a profile…, in the footer's list
      // a profile renamed in the footer's list (its ✎, note 230): judged and written as Rename's (renameTo); the page that
      // asked is told how it went, and why when its name stays. Saved, the tabs message brings the name to every page
      case 'renameProfile': {
        const id = typeof msg.id === 'string' ? msg.id : '', kept = ProfileActions.renameTo(this, id, msg.name);
        if (kept) this.trace(`profiles: ${id || 'no profile'} keeps its name: ${kept.reason}`);
        this.answerList(from, { type: 'profileRenamed', id }, kept, 'The name');
        return;
      }
      // a profile moved in the footer's list (dragged, or Alt+↑/↓, note 230), the company's too: before another, or last;
      // judged and written as a rename is (moveTo), and the page that asked told how it went. Saved, the tabs message
      // brings the order to every page, and the Connections page's rows follow. An account of a group moves within it
      // (note 232)
      case 'moveProfile': {
        const id = typeof msg.id === 'string' ? msg.id : '', within = this.profileGroups.moveWithin(id, msg.before);
        const kept = within === undefined ? ProfileActions.moveTo(this, id, msg.before) : within;
        if (kept) this.trace(`profiles: ${id || 'no profile'} stays where it was: ${kept.reason}`);
        this.answerList(from, { type: 'profileMoved', id }, kept, 'The order');
        return;
      }
      // an account's Due date, switched on its row there (note 232); answered as a move is
      case 'profileDue': {
        const id = typeof msg.id === 'string' ? msg.id : '', kept = this.profileGroups.due(id, msg.on === true);
        if (kept) this.trace(`profile groups: Due date of ${id || 'no profile'}: nothing changed: ${kept.reason}`);
        this.answerList(from, { type: 'profileDue', id }, kept, 'Due date');
        return;
      }
      // a group there (note 232): moved as one, before profile `before` or last; renamed by its ✎; and one made with
      // New group…, of the accounts ticked, in that order, `due` those of them with Due date on. Saved, the tabs have it by
      // the time the page is answered
      case 'moveGroup': case 'renameGroup': case 'newGroup': {
        const groups = this.profileGroups, key = typeof msg.key === 'string' ? msg.key : '';
        const [kept, answer, what] = msg.type === 'moveGroup' ? [groups.move(key, typeof msg.before === 'string' ? msg.before : null), { type: 'profileMoved', key }, 'The order']
          : msg.type === 'renameGroup' ? [groups.rename(key, msg.name), { type: 'groupRenamed', key }, 'The name']
            : [groups.make({ name: msg.name, ids: Array.isArray(msg.ids) ? msg.ids : [], due: Array.isArray(msg.due) ? msg.due : [] }), { type: 'groupMade' }, 'The group'];
        if (kept) this.trace(`profile groups: ${msg.type}: nothing changed: ${kept.reason}`);
        // New group… is a pick of the group in the tab it was made in, where that is on one of its accounts, and in no other
        else if (msg.type === 'newGroup' && s && msg.ids.includes(s.profile)) s.follow(groups.groupOf(s.profile).key);
        this.answerList(from, answer, kept, what);
        return;
      }
      // the plug at the end of the footer list's Add row: Agentic Works' Connections page, at the row of the profile of the
      // tab whose list it is (none for a tab gone meanwhile), as the Sessions view's button opens it for the active tab
      case 'openConnections': this.openConnections(s || null, ui); return;
      case 'meterRefresh': if (msg.vendor === 'codex') this.meter.refreshCodex(); else this.meter.poll(); return;
      // the footer's Log In, under the tab it is under (the page names none: an editor tab's is its own, as another
      // window's is, the sidebar's its active tab)
      case 'meterLogin': this.meterLogin(msg.sid ? s : this.get(guest ? guest.sid : from || this.activeId), ui); return;
      // a gateway tab's budget (note 231): the usage panel's refresh, sign in (the footer's or the panel's), and the company's
      // usage page, which the page asks for by name: it never sends a URL
      case 'budgetRefresh': this.budget.refresh(); return;
      case 'budgetSignIn': this.budgetSignIn(ui); return;
      case 'usagePage': { const cg = this.companyGateway(); if (cg && cg.usagePage) ui.openAddress({ url: cg.usagePage, browser: true }).catch(traced('usage page')); return; }
      // the microphone of the computer that the page is on
      case 'voiceStart': if (s) this.dictate('start', s.id, from).catch(traced('dictation')); return;
      case 'voiceStop': if (s) this.dictate('stop', s.id, from).catch(traced('dictation')); return;
      case 'voiceCancel': this.dictate('cancel', undefined, from).catch(traced('dictation')); return;
      case 'activate': this.activate(msg.sid); if (s && s.kind === 'claude') this.permissionsTab.follow(); return;
      case 'new': this.openNew(msg, ui); return;
      case 'close': this.closeSession(msg.sid); return;
      case 'rename': if (s) this.renameTab(s.id, ui); return;
      case 'setTopic': if (s && typeof msg.topic === 'string') this.putTopic(s, msg.topic); return;   // typed where the topic shows
      case 'open': this.openTarget(msg.target, msg.listed === true, ui, s); return;
      case 'findFiles': if (s && Array.isArray(msg.paths)) this.findFiles(s, msg.paths, from); return;
      case 'copy': ui.copy({ text: String(msg.text || '') }); return;
      case 'openPage': case 'openTicket': case 'openExternal': this.openLink(msg, ui); return;
      case 'noteAction':             // a button under a note: the gateway file, or this tab off the gateway. Old notes keep their buttons, so each is safe to press again
        if (typeof msg.action === 'string' && /^secret(NotSecret|Show):/.test(msg.action)) this.secretAction(s, msg.action, from).catch((e) => this.trace(`secret note: ${(e && e.message) || e}`));   // the secret check's notes (note 720); Why? is the page's
        // a held message's way in, for its profile (R16): its Sign In, and its gateway's file (the profile's id after the colon)
        else if (typeof msg.action === 'string' && msg.action.startsWith('profileSignIn:')) this.signInAt(ui, { name: 'signIn', profile: msg.action.slice('profileSignIn:'.length) }).catch(traced('sign in'));
        // (a profile listed nowhere now has no file to open: not the window's either; a company's without one of its own has the window's)
        else if (typeof msg.action === 'string' && msg.action.startsWith('gatewayFile:')) { const p = this.profileOf(msg.action.slice('gatewayFile:'.length)); if (p && p.way === 'gateway') this.openGatewayFile(p.gatewayFile ? Gateway.expandHome(p.gatewayFile, require('os').homedir()) : undefined, ui); }
        else if (msg.action === 'groupCancel') { if (s) s.onward.cancel(); }   // a line of a tab that waits for an account (note 232)
        else if (msg.action === 'groupContinue') { if (s) s.onward.resume(); }   // or for a yes, after a reload
        else if (msg.action === SHOW.id) { if (s) this.others.tabs.showHere(s, ui).catch(traced('show it here')); }   // another window has the conversation (note 225)
        else if (msg.action === TOO.id) { if (s) this.others.tabs.openToo(s, ui).catch(traced('open it here too')); }   // and it can't be shown here
        else if (msg.action === 'gatewayFile') this.openGatewayFile(undefined, ui);
        else if (msg.action === 'gatewayLeave') { if (s && s.onGateway()) { this.putOnWay(s, ''); this.openProfiles(s, from); } }   // off it, on none: the list, to pick where
        else if (msg.action === 'gatewayKey') this.getKeyFor(s, ui);   // straight to the key: the gateway's form, its Get a key pressed
        else if (msg.action === 'needsYouRule') this.openTarget(NeedsRule.ruleFile(), false, ui);   // a tab's word that it changed (needsRuleSaid)
        else if (msg.action === 'connectClaude') ui.page({ name: 'connectClaude' });
        // the ways into Claude and Codex. A button may be an old note's: each acts only on what still applies
        else if (msg.action === 'claudeSettings') this.openSettingsFile(ui);
        else if (msg.action === 'handoffPreview') this.previewHandoff(s, ui);   // what the next message carries after a switch (note 222)
        else if (msg.action === 'claudeSubscription') this.putOnWay(s, 'subscription');   // this tab on that way's profile (R14)
        else if (msg.action === 'claudeApi') this.putOnWay(s, 'bedrock');
        // Log In: on a profile, a sign-in's own, unless an old note's finds it signed in since, which is said and opens
        // nothing; the login Claude Code refused is there still, so its Log In signs in all the same. With none, an old
        // note's Log In (R14's, or a refused login's, from before a tab with no profile held its message) opens the list,
        // as a send does, and signs nothing in: ~/.claude is signed in through its profile's Sign In only (Minor 5)
        else if ((msg.action === 'claudeLogin' || msg.action === 'claudeRelogin') && s && s.kind === 'claude' && s.profile) {
          const p = s.profileOf();
          if (p && p.way === 'signIn' && msg.action === 'claudeLogin' && profileReady(p, this.profileCtx()).ok) ui.message({ level: 'info', text: `Perch: ${p.name} is signed in. Send your message again.` });
          else if (p && p.way === 'signIn') this.signInAt(ui, { name: 'signIn', profile: p.id }).catch(traced('sign in'));
        }
        else if (msg.action === 'claudeLogin' || msg.action === 'claudeRelogin') { if (s && s.kind === 'claude') this.openProfiles(s, from); }
        else if (msg.action === 'codexChatgpt') this.putOnWay(s, 'codex:chatgpt');   // this tab on the ChatGPT login's profile
        else if (msg.action === 'codexLogin' || msg.action === 'codexDevice') this.codexSignIn({ device: msg.action === 'codexDevice' }, 'Perch: Codex is logged in. Send your message again.', ui);
        return;
      // every session, in the + list itself (sendAll): asked for, one renamed, one deleted
      case 'allSessions': { const e = this.entryOf(from); if (e) this.sendAll(e); return; }
      case 'renameListed': case 'deleteListed': {
        const e = this.entryOf(from), p = e && e.all && e.all.get(String(msg.key));
        if (p) (msg.type === 'renameListed' ? this.renameListed(e, p, msg.title) : this.deleteListed(e, p, msg.tab === true)).catch((err) => this.trace(`sessions: ${(err && err.message) || err}`));
        return;
      }
      case 'pastRefresh': this.catalogSkills = undefined; this.sendPast(); return;   // ↻: the catalog's list is asked for again too
      case 'skillChoice': this.chooseSkills(msg.ids, msg.on); return;
      // a repo's switch (note 253), by its real path: what isn't a clone's, or one of its two switches, changes nothing
      case 'repoSwitch': this.repos.choose(msg.id, msg.on, msg.what ?? '').catch((e) => this.trace(`a repo's switch: ${(e && e.message) || e}`)); return;
      // the switch of an MCP server that a repo names, by its name in the repo's file; how it went is in the output
      case 'repoServer': if (typeof msg.id === 'string' && typeof msg.name === 'string' && typeof msg.on === 'boolean') this.repos.switchServer(msg.id, msg.name, msg.on); return;
      case 'catalogChoice': this.chooseCatalog(msg.id, msg.on); return;
      case 'trimChoice': this.chooseTrim(msg.on); return;
      case 'todo': if (!from) this.todos.asked(msg); return;   // the side bar's own (note 290)
      // the to-do that is offered under the chat's last answer (note 290), by its words: on the list, or closed
      case 'offer':
        if (!s) return;
        try { if (msg.do === 'add') s.offer.take(msg.text, typeof msg.zone === 'string' ? msg.zone : this.zone); else if (msg.do === 'drop') s.offer.drop(msg.text); }
        catch (e) { ui.message({ level: 'error', text: `Perch: the to-do "${msg.text}" could not be saved: ${thrownText(e)}` }); }
        return;
      // a line of the Rules tab, by its id alone: what it writes, opens or runs is the host's to know (note 613)
      case 'ruleSwitch': this.switchRule(msg.id, msg.on); return;
      case 'ruleOpen': this.openRule(msg.id); return;
      case 'trimSettings': vscode.commands.executeCommand('workbench.action.openSettings', 'agents.trimTranscripts'); return;
      case 'keepChoice': this.chooseKeep(msg.on); return;
      case 'keepSettings': this.openKeepSetting(); return;
      case 'explorerTab': if (EXPLORER_TABS.includes(msg.tab)) this.context.globalState.update(EXPLORER_TAB_KEY, msg.tab); return;   // the tab the explorer shows, for next time
      case 'renamePast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) this.renamePast(p).then(() => this.sendPast()); return; }
      case 'forkAt': this.forkAt(String(msg.sid), String(msg.session || ''), String(msg.at || ''), typeof msg.title === 'string' ? msg.title : '', ui); return;
      case 'forkPast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) this.forkPast(p, typeof msg.title === 'string' ? msg.title : ''); return; }
      case 'openPast': { const p = this.pastByKey && this.pastByKey.get(String(msg.key)); if (p) { this.resumeSession(p); this.sendPast(); } return; }
      case 'openRecent': { const e = this.entryOf(from), key = String(msg.key), p = e && ((e.recent && e.recent.get(key)) || (e.all && e.all.get(key))); if (p) { this.resumeSession(p, ui); this.sendPast(); } return; }   // a session in the + list (sendRecent, sendAll)
      case 'openOther': if (isCount(msg.pid) && isText(msg.chat)) ui.showChat({ pid: msg.pid, sid: msg.chat }); return;   // a chat of another window, in its group
      case 'subagentUsage': this.subagentUsage(s, from); return;
      case 'indexStatus': this.indexStatus(s, from, msg.totals === true); return;   // totals: the panel opening, or its refresh
      case 'searchPause': this.searchBar.toggle(); this.indexStatus(s, from); return;   // the panel's pause, as the status bar's
      case 'searchToggle': this.toggleSearch(true, ui).then(() => this.indexStatus(s, from), () => this.indexStatus(s, from)); return;
      case 'searchFolder': this.searchFolder(s, msg.root, msg.on, from); return;
      case 'searchBack': this.searchFolder(s, msg.root, null, from); return;
      default: return;
    }
  }

  /**
   * A tab's session, thread by thread, for the table the footer's "sub-agents" opens: the main thread and every
   * sub-agent it started, each with its model, turns and tokens from its own file (sessionStore.sessionUsage for Codex,
   * claudeSessionUsage for Claude), and what those would cost at list prices, from the table the gateway's turns are
   * priced with. Nothing is billed per token on a plan; the figures still say where the work went. It goes to the page
   * at `from`, which asked.
   */
  async subagentUsage(s, from) {
    if (!s) return;
    const say = (o) => this.postTo(from, s, Object.assign({ type: 'subagentUsage', sid: s.id, at: Date.now(), kind: s.kind }, o));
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
    say({ main: priced(u.main), subagents: u.subagents.map(priced), prices: this.prices.loaded, backend: s.kind === 'claude' ? (s.backend || this.meter.backend()) : (s.backend || s.codexLaunch().backend) });
  }

  /**
   * The codebase search index of this workspace, folder by folder, for the panel the footer's "index" opens: every folder
   * with its setting (the panel's switches), and what its index holds, read from the indexes' files by the server's
   * --status (src/codeIndex.js), on or off (an index built before a folder was turned off is still there), so a build in
   * progress shows its counts growing; and what the indexer is doing, as the status bar says it. With `totals` (the panel
   * opening, and its refresh), the service's totals over every repository it keeps up to date, or why there are none
   * (note 241): read beside the folders, not at the panel's polls. Nothing is built here. It goes to the page at
   * `from`, which asked.
   */
  async indexStatus(s, from, totals) {
    if (!s) return;
    const say = (o) => this.postTo(from, s, Object.assign({ type: 'indexStatus', sid: s.id, at: Date.now() }, o));
    const folders = this.searchFolders(s), base = { on: this.searchOn(), indexing: null, folders, home: require('os').homedir() };   // home: the panel says ~ for it
    if (!folders.length) { say(Object.assign(base, { why: 'No folder is open in this window: nothing to search.' })); return; }
    if (!this.searchUsable) await this.probeSearch();
    base.usable = this.searchUsable;
    if (!this.searchUsable) { say(Object.assign(base, { why: this.searchWhyNot() })); return; }
    try {
      const [st, sums] = await Promise.all([this.codeIndex.status(folders.map((f) => f.root)), totals ? this.codeIndex.totals() : null]);
      // a copy's place in the queue, and the queue paused, come from the service's progress.json, which stays after the
      // service stops: told only while it runs, as what the indexer does. A copy set aside, and the indexer at a copy
      // (its locks), either way
      const live = (f) => (st.service ? f : Object.assign({}, f, { queued: null, paused: null }));
      const by = new Map((st.folders || []).map((f) => [f.root, live(f)]));
      const out = { meaning: st.meaning, indexing: st.service ? indexingOf(this.codeIndex.progress(), this.codeIndex.paused()) : null, folders: folders.map((f) => Object.assign({}, by.get(f.root) || {}, f)) };
      if (totals) {
        if (!st.service) Object.assign(out, { totals: null, totalsWhy: 'The search service is not running, so the other repositories are not counted.' });
        else if (!sums) Object.assign(out, { totals: null, totalsWhy: 'The search service did not answer.' });
        else if (!sums.totals) Object.assign(out, { totals: null, totalsWhy: 'The search service has not read the search switches yet.' });
        else out.totals = Object.assign({ meaning: sums.meaning, at: Date.now() }, sums.totals);
      }
      say(Object.assign(base, out));
    } catch (err) { say(Object.assign(base, { error: 'The indexes could not be read: ' + String((err && err.message) || err) })); }
  }

  // ---- session management
  /** @param {object} [o]  `resume` opens the tab on a session the agent has already recorded, under the name it has there;
   *  `gateway` puts a Claude tab on the gateway (true) or on none of its own (false); `profile` on that profile ('' for
   *  none), and `wayWanted` on that way waiting for its profile, as a copy of a tab's session is; `dir` runs its agent in
   *  that folder rather than the window's; `name` is a new tab's from the user ("+" list, note 221), kept as a rename's is; `after` is a tab id: the new tab goes right after it (its editor tab in its group); `note` opens its transcript with a line of perch's own;
   *  `pack` starts it on that skill pack rather than the default, as a fork of a tab is, and no pick gives way in it (note 221);
   *  `packTold` is what its conversation was last told of, with `pack`. A tab on a session with no `pack` given starts with the
   *  pack the chat was last on, where its session has a record (packRecord), else with the default (note 251);
   *  `alone` sets it to `profile`, an account of a group, rather than have it follow the group (note 232);
   *  `column` is the editor column of its tab; `quiet`: nobody clicked for it here (another window is to show it, addChat;
   *  a first run's own), so it takes no focus, nor the place of the side bar's tab */
  addSession(kind, { fill, location, resume, title, named, name, gateway, profile, wayWanted, dir, note, after, pack, packTold, alone, column, quiet = false } = {}) {
    if (kind !== 'claude' && kind !== 'codex') return null;
    if (kind === 'claude' && typeof profile !== 'string') ({ profile, wayWanted } = this.newTabProfile(gateway, resume));
    else if (kind === 'codex' && typeof profile !== 'string') ({ profile, wayWanted } = this.lastProfile('codex'));   // Codex's last used, else none
    const vendor = kind === 'claude' ? 'Claude' : 'Codex';
    // a machine where Codex's sandbox cannot start (codexNoSandbox): new Codex tabs run without one, and say so
    const mode = kind === 'codex' && this.codexUnsandboxedHere() ? 'danger-full-access' : undefined;
    // a chat opened again after its tab closed: the pack it was last on, as its conversation was last told (note 251)
    const kept = resume && !isPack(pack) ? this.packRecord(kind, resume) : null;
    if (kept) ({ pack, told: packTold } = kept);
    // a pick from before the company file named a pack gives way to it now, once (note 251), in a chat that starts on the default
    const gaveWay = isPack(pack) ? '' : this.takeGiveWay();
    const own = resume ? '' : cleanTitle(name);   // a new tab's name from the user: as setTitle leaves one, and it takes no number
    const s = new Session(this, resume
      ? { kind, title: cleanTitle(title) || `${vendor} ${String(resume).slice(0, 8)}`, titled: true, named: !!named && !!cleanTitle(title), resume, mode, location: location || this.where(), profile, wayWanted, dir, pack, packTold, alone }
      : { kind, ...(own ? { title: own, titled: true, named: true, unsaved: true } : { title: `${vendor} ${++this.counters[kind]}` }), mode, location: location || this.where(), profile, wayWanted, dir, pack, alone });
    const i = after ? this.sessions.findIndex((t) => t.id === after) : -1;
    if (i >= 0) this.sessions.splice(i + 1, 0, s); else this.sessions.push(s);
    if (resume) this.sendSessions();   // its row says "open"
    if (!quiet) this.others.tabs.ownUsed();   // it comes to the front
    if (kind === 'codex') this.companyServer();   // its tools asked for when due, before a message (note 823)
    this.raw(this.secretMessage());   // the pages hear the new tab's own secret check (its folder's setting)
    if (mode) s.history.push({ kind: 'note', text: `Codex runs without a sandbox on ${require('os').hostname()}: the kernel forbids the user namespaces its sandbox needs.` });
    if (note) s.history.unshift({ kind: 'note', text: note });   // ahead of the resumed transcript, which loads in place of its own note
    if (fill) s.prefill = fill;
    if (!quiet) s.focusBox = true;   // it opens in front: the keyboard in its box, once its page is there (replay)
    if (gaveWay) s.history.push({ kind: 'note', text: gaveWay });   // said in the chat that starts with the company's pack
    s.packCheck(false, (ev) => s.history.push(ev));   // a default its program and profile lack: it starts without one, and says so (note 251)
    // its vendor has no profile (none listed, or none to start on): its pill's list opens, where Add a profile… is
    // (design 230)
    const none = !s.profile && !s.wayWanted;
    if (s.location === 'editor') { const e = after && this.panels.get(after); this.openPanel(s, { preserveFocus: quiet, column: column || (e && e.panel.viewColumn) || undefined }); this.sendTabs(); if (none) this.openProfiles(s); return s; }     // its page asks for the replay when it is ready
    if (!quiet || !this.activeId) this.activeId = s.id;
    this.persist();
    this.sendTabs();
    if (!quiet) this.showSideBar();
    this.replay(s);
    if (none) this.openProfiles(s);
    return s;
  }
  /**
   * A chat made for a click (addSession): in front, or for a click in another window (`ui`) in front there. That one's
   * box alone gets `fill`; here its tab opens without the focus, and nothing is in its box.
   */
  addChat(kind, { fill, ...o }, ui = this.here) {
    if (ui === this.here) return this.addSession(kind, { ...o, fill });
    const s = this.addSession(kind, { ...o, quiet: true });
    if (s) ui.showChat({ sid: s.id, fill });
    return s;
  }

  /** The kinds of tab on offer: one of each agent. A Claude tab moves onto the gateway from its backend menu. */
  freshKinds() {
    const list = [];
    if (this.tabButton('claude')) list.push({ kind: 'claude', label: 'Claude', tab: 'Claude tab', description: 'New Claude Code tab' });
    if (this.tabButton('codex')) list.push({ kind: 'codex', label: 'Codex', tab: 'Codex tab', description: 'New Codex tab' });
    return list;
  }

  /**
   * Whether the New Claude (or Codex) Tab entries are on offer: agenticWorks.agents.claudeTabButton (codexTabButton),
   * true unless set false (the company's short list, note 822). The Claude setting hides the gateway's entry too.
   */
  tabButton(kind) {
    try { return vscode.workspace.getConfiguration('agenticWorks').get(`agents.${kind}TabButton`) !== false; } catch (_) { return true; }
  }

  /** Tells the menus (agenticWorks.claudeTabButton, agenticWorks.codexTabButton) which entries to show. */
  syncTabButtons() {
    for (const kind of ['claude', 'codex']) {
      Promise.resolve(vscode.commands.executeCommand('setContext', `agenticWorks.${kind}TabButton`, this.tabButton(kind))).catch(() => { /* an older VS Code */ });
    }
  }

  /**
   * The + in the Sessions view's title bar, beside Connections (Sean, 2026-12-12): the list of profiles, in the sidebar
   * at its top right, as the editor tab's + opens it in its tab; the sidebar not drawn yet, the question pickNew asks.
   */
  pickNewInSidebar() {
    if (this.sidebar.ready && this.sidebar.view) { this.sidebar.view.webview.postMessage({ type: 'openNewTab' }); return null; }
    return this.pickNew();
  }

  /** The editor tab in front, when it is one of Perch's and its page is there: its entry in panels. */
  frontPage() { return [...this.panels.values()].find((e) => e.ready && e.panel.active); }

  /**
   * Agents: Sessions…: every session, in the "+" list of the Perch tab in front (Sean, 2026-12-24, of the box at the top
   * of the window: "ugly. can we do in place?"); with none in front, that box (pickSession).
   */
  async showSessions() {
    const front = this.frontPage();
    return front ? this.openNewList(front, true) : this.pickSession();
  }

  /** The "+" list opens in an editor tab's page (e, its panel's entry; note 221), with `all` on every session. */
  async openNewList(e, all) {
    e.panel.webview.postMessage({ type: 'openNewTab', recent: true, ...(all ? { all } : {}) });
    await this.sendRecent(e);
    return null;
  }

  async pickNew() {
    // a Perch tab in front: its page opens the list
    const front = this.frontPage();
    if (front) return this.openNewList(front);
    const pick = await vscode.window.showQuickPick(this.freshKinds().map((k) => ({ label: k.label, description: k.description, kind: k.kind, gateway: k.gateway })), { placeHolder: 'New Perch tab' });
    return pick ? this.addSession(pick.kind, { gateway: pick.gateway }) : null;
  }

  /**
   * The "+" list's "Go back to" in an editor tab's page (e, its panel's entry): the most recent sessions of this folder
   * no tab is open on, read each time the list opens (Sean, 2026-12-23, of the + and the clock: "can we merge into one
   * icon?"). Only the page's latest read is sent. e.recent has what it was sent, for a click (openRecent).
   */
  async sendRecent(e) {
    const gen = e.recentGen = (e.recentGen || 0) + 1;
    let res; try { res = await listSessions({ dir: cwd(), limit: 200 }); } catch (_) { res = { sessions: [], failed: ['claude', 'codex'] }; }
    if (gen !== e.recentGen || !this.hasPage(e)) return;   // asked again since, or its tab closed
    const list = res.sessions.filter((p) => !this.owner(p.kind, p.id)).slice(0, RECENT), seenThere = this.seenThere();
    e.recent = new Map(list.map((p) => [p.kind + ':' + p.id, seenThere(p)]));
    e.panel.webview.postMessage(this.withWindows({ type: 'recent', rows: [...e.recent].map(([key, p]) => ({ key, kind: p.kind, title: p.title, when: ago(p.updatedAt), elsewhere: p.elsewhere })), failed: res.failed || [] },
      this.others.groups(new Set(res.sessions.map((p) => p.kind + ':' + p.id)))));   // all of them: All sessions… is a click away
  }

  /**
   * Every session of this folder, for the "+" list's All sessions… in an editor tab's page (e, its panel's entry), read
   * each time it is asked for; only the latest read is sent. e.all has what the page was sent, for what is done to one.
   * tab: a tab is open on it, which a delete closes; open: a tab has it, that one or one that has since switched away.
   */
  async sendAll(e) {
    const gen = e.allGen = (e.allGen || 0) + 1;
    let res; try { res = await this.listed(); } catch (_) { res = { list: [], failed: ['claude', 'codex'] }; }
    if (gen !== e.allGen || !this.hasPage(e)) return;
    const key = (p) => p.kind + ':' + p.id;
    e.all = new Map(res.list.map((x) => [key(x.past), x.past]));
    e.panel.webview.postMessage(this.withWindows({ type: 'allSessions', rows: res.list.map((x) => ({ key: key(x.past), kind: x.past.kind, title: x.past.title, how: x.how, when: x.when, open: x.open, tab: !!this.tabOn(x.past), elsewhere: x.past.elsewhere })), failed: res.failed || [] }, this.others.groups(e.all)));
  }
  /** Whether the page with entry `e` is there still, an editor tab's or another window's. */
  hasPage(e) { return [...this.panels.values(), ...this.guests.all()].includes(e); }
  /** What came of a rename or a delete in that list, told to its page, and the sidebar's list read again. */
  tellListed(e, past, what) {
    if (this.hasPage(e)) e.panel.webview.postMessage(Object.assign({ type: 'listed', key: past.kind + ':' + past.id }, what));
    this.sendPast();
  }
  async renameListed(e, past, title) {
    const { name, error } = await this.renameTo(past, title, e.ui);
    if (!name) return;
    // the name a click opens it under, too
    if (!error) for (const m of [e.all, e.recent]) { const k = past.kind + ':' + past.id; if (m && m.has(k)) m.set(k, Object.assign({}, m.get(k), { title: name })); }
    this.tellListed(e, past, error ? { title: past.title, error } : { title: name });
  }
  /** told: the page said the session's tab would close. One opened since the list was read is asked about again. */
  async deleteListed(e, past, told) {
    if (this.tabOn(past) && !told) { this.tellListed(e, past, { ask: true }); return; }
    const error = await this.removePast(past);
    if (!error) for (const m of [e.all, e.recent]) if (m) m.delete(past.kind + ':' + past.id);
    this.tellListed(e, past, error ? { error } : { gone: true });
  }

  closeSession(id) {
    const i = this.sessions.findIndex((s) => s.id === id);
    if (i < 0) return;
    this.recordPacks();   // its pack, kept past it: a tab restored from a build before the record has none until now
    if (this.lastClaude === id) this.lastClaude = null;
    const s = this.sessions[i], gone = Promise.all([s.goneOf(s.agent), s.lastGone]);
    this.voice.closed(id);
    ItemChats.release(s.claimFile); s.claimFile = '';   // closed before its session id came: the next click makes the item's chat again
    s.dispose();
    gone.then(() => this.chatClaims.drop(id));   // till then its process may write to its conversation, or one let go before
    // what is kept by the tab's id goes with it, unless another window has the very same chat (note 225): then that is
    // its chat's too
    const last = !this.openElsewhere(id), rule = last && Topic.ruleFile(id);
    if (last) s.onward.discard();   // what was queued in it, if it waited for an account
    this.dropFound(id);   // its secret notes' hashes and values
    if (last) try { Handoff.removeHandoffs(id); } catch (_) { /* nothing written */ }
    if (rule) try { require('fs').rmSync(rule, { force: true }); } catch (_) { /* it stays, for no other tab has its id */ }   // its topic rule
    this.guests.ended(id);   // its tabs in other windows say so
    this.sessions.splice(i, 1);
    const e = this.panels.get(id);
    if (e) { this.panels.delete(id); e.panel.dispose(); }
    if (this.activeId === id) { const side = this.sessions.filter((x) => x.location === 'sidebar'); const at = this.sessions.slice(0, i).filter((x) => x.location === 'sidebar').length; const next = side[Math.min(at, side.length - 1)]; this.activeId = next ? next.id : null; }
    if (!this.sessions.length) this.counters = { claude: 0, codex: 0 };   // nothing open, nothing to collide with: numbering starts over
    const stored = this.persist(); if (last) { s.onward.unfileAfter(stored); this.picks.drop(id); }
    this.sendTabs();
    this.sendRules();   // the tab in front now, its rule
    this.sendRepos();   // and its lists
    // its row is a plain one at once, and has the last that its process wrote, which it does as it ends
    if (s.conversations().length) { this.sendSessions(); gone.then(() => this.sendSessions()); }
  }

  /** Where a relative path in what chat `s` says is looked for, in this order: its own folder, then the window's. */
  fileRoots(s) { return [...new Set([...(s ? [s.workdir()] : []), ...this.windowFolders(), cwd()])]; }
  /**
   * Which of the paths named in a tab's messages are files here, told to the page that asked: it links those (note 220).
   * A relative one is looked for in the tab's folder, then in the window's. A network share is not looked at: that would
   * call the computer an answer names. Nothing is opened or read.
   */
  async findFiles(s, paths, from) {
    const path = require('path'), { stat } = require('fs').promises, home = require('os').homedir();
    const roots = this.fileRoots(s), files = {};
    await Promise.all(paths.map(async (p) => {
      if (typeof p !== 'string' || !p || /^[\\/]{2}/.test(p)) return;
      const full = /^~[\\/]/.test(p) ? path.join(home, p.slice(2)) : p;
      for (const f of path.isAbsolute(full) ? [full] : roots.map((r) => path.join(r, full))) {
        try { if ((await stat(f)).isFile()) { files[p] = f; return; } } catch (_) { /* not there */ }
      }
    }));
    const page = this.pageOf(from);
    if (page) page.postMessage({ type: 'foundFiles', sid: s.id, asked: paths, files });
  }

  /**
   * A link that is an address, by the message of the page: one to a ticket or a page, or a ticket's key in a message,
   * which opens in the Jira part, else in the browser; or one of the vendors' own pages, nothing else, in the browser.
   * It opens in the window of the click (`ui`), and needs no other. Returns whether it is such a message.
   */
  openLink(msg, ui) {
    if (msg.type === 'openExternal') {
      const url = String(msg.url || '');
      if (/^https:\/\/(chatgpt\.com|platform\.openai\.com|claude\.ai|console\.anthropic\.com)\//.test(url)) ui.openAddress({ url, browser: true });
      return true;
    }
    if (msg.type !== 'openPage' && msg.type !== 'openTicket') return false;
    const byKey = msg.type === 'openTicket' && msg.url === undefined;
    if (byKey || (typeof msg.url === 'string' && /^https:\/\//i.test(msg.url))) ui.openAddress(byKey ? { ticket: String(msg.key) } : { url: msg.url }).catch(() => { /* neither the Jira part nor the browser could */ });
    return true;
  }
  /**
   * A link in an answer that names a file, as `path`, `path#L12`, `path#L12-L20`, or `path:12`. A relative one is looked
   * for in the folder of the chat `s` that says it, if one does, then in the window's, as findFiles does. It opens in the
   * window of the click (`ui`), beside the chats there. `listed`: a row of the side bar's lists, whose Markdown opens
   * rendered (listedMarkdown.js).
   */
  async openTarget(target, listed = false, ui = this.here, s = null) {
    const fs = require('fs'), path = require('path');
    const own = this.ownRule(target);   // one of Agentic Works' own, from the Rules tab: the extension's document in this window, its text in another
    if (own) { await ui.showText({ text: own, language: 'markdown' }, { at: target }); return; }
    if (target === NeedsRule.ruleFile()) {   // the user's own rule for Needs you, from the Rules tab: made first when there is none
      try { target = NeedsRule.toOpen(); }
      catch (e) { ui.message({ level: 'warn', text: `Perch: your rule for Needs you could not be opened. ${e.message}` }); return; }
    }
    const m = /^(.*?)(?:#L(\d+)(?:-L?(\d+))?|:(\d+)(?::\d+)?)?$/.exec(String(target || '').replace(/^file:\/\//, ''));
    let file = m[1]; try { file = decodeURIComponent(file); } catch (_) { /* it is not encoded */ }
    if (!file) return;
    const from = Number(m[2] || m[4]) || 0, to = Math.max(from, Number(m[3]) || 0);
    const hit = (path.isAbsolute(file) ? [file] : this.fileRoots(s).map((r) => path.join(r, file))).find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } });
    if (!hit) { ui.message({ level: 'warn', text: `Perch: ${file} is not a file in this workspace.` }); return; }
    await ui.showFile({ file: hit, from, to, listed });
  }
  /** The text of Agentic Works' own rule at that address, as the document that activate provides; '' for any other. */
  ownRule(address) { const doc = OWN_RULES.get(address); return doc ? doc() : RuleLines.codeRule(address); }
  /** Where a file opens in this window: beside the chats, not among them, in the first group that has none. */
  besideChats() {
    const other = ((vscode.window.tabGroups && vscode.window.tabGroups.all) || []).find((g) => !(g.tabs || []).some(isChatTab));
    return other ? other.viewColumn : vscode.ViewColumn.Beside;
  }

  // ---- names, and the sessions of the past
  /**
   * Name a tab. The name also goes into the agent's own record of the session, so every client shows the same one.
   * @returns {Promise<boolean>} false if there was no name to give
   */
  async setTitle(s, title, ui) {
    const name = cleanTitle(title);
    if (!s || !name) return false;
    s.title = name; s.titled = true; s.unsaved = true; s.named = true;
    this.persist();
    this.sendTabs();
    await this.saveName(s, ui);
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
      try { if (await agent.rename(s.title)) { this.sendSessions(); return; } }
      catch (e) { this.trace(`tab "${s.title}": its process did not take the name (${(e && e.message) || e}), so it is written to the record`); }
    }
    await s.lastRead.writes(r.kind, r.id, () => renameSession(r.kind, r.id, s.title, { dir: s.workdir() }));
    this.sendSessions();
  }
  /** Give an open tab the title of its record, unless the name is the user's. @returns {boolean} whether it changed */
  adoptTitle(s, t) {
    if (!s || s.disposed || s.named || s.unsaved || !t || !t.title) return false;
    if (!t.named && t.title === '/clear') return false;   // all a conversation /clear started has for a title until something is said in it
    if (t.named) s.named = true;     // the record's name is one a user gave it
    if (t.title === s.title) return false;
    s.title = t.title; s.titled = true;
    this.sendTabs(); this.persist(); this.sendSessions();
    return true;
  }

  /**
   * Write a tab's name to its agent's record. A tab that has not had a turn has no record yet: this runs again when its
   * first turn ends. A record that can't be given it is said where the tab was named, or that turn's message written
   * (`ui`).
   */
  async saveName(s, ui = this.here) {
    if (!s.unsaved || !s.agentSessionId) return;
    s.unsaved = false;                 // tried once: a record that cannot be written is not retried after every turn
    this.persist();
    // a tab that has been on both vendors has a record with each, and its name is written to every one (note 222)
    const records = []; for (const p of s.periods) if (p.resume && !records.some((r) => r.kind === p.kind && r.id === p.resume)) records.push({ kind: p.kind, id: p.resume });
    if (!records.some((r) => r.kind === s.kind && r.id === s.agentSessionId)) records.push({ kind: s.kind, id: s.agentSessionId });
    s.naming++;   // its process may take a while to take it
    for (const r of records) {
      try { await this.writeName(s, r); }
      catch (e) { ui.message({ level: 'warn', text: `Perch: this tab keeps its name, but ${r.kind === 'claude' ? 'Claude Code' : 'Codex'}'s record of the session could not be given it. ${e.message}` }); }
    }
    s.naming--;
  }

  askName(current, ui = this.here) {
    return ui.input({ title: 'Rename session', value: current, prompt: 'The name is saved with the session, so it is the same wherever the session is listed.', empty: 'A name cannot be empty.' });
  }

  async renameTab(id, ui) {
    const s = (id && this.get(id)) || this.active();
    if (!s) return;
    const name = await this.askName(s.title, ui);
    if (name !== undefined) await this.setTitle(s, name, ui);
  }

  /**
   * The sessions an editor tab clicked in VS Code may be (Rename… in its right-click menu). VS Code tells the tab's group
   * by an id no extension can look up, and its place in the group: so, in every group with a tab of Perch's at that
   * place, the sessions of that tab's name, in front or behind as the tab is. Nearly always one. `waiting`: VS Code has
   * kept the tab without its page. For a tab on another window's chat it is `shared` (sharedTabs.js), in place of `s`.
   */
  clickedTabs(index) {
    const out = [];
    for (const g of (vscode.window.tabGroups && vscode.window.tabGroups.all) || []) {
      const t = (g.tabs || [])[index];
      if (!isChatTab(t)) continue;
      const name = tabName(t.label), is = (panel) => panel.viewColumn === g.viewColumn && tabName(panel.title) === name && !!panel.visible === !!t.isActive;
      if (isSharedTab(t)) {
        for (const shared of this.others.tabs.all()) if (is(shared.panel)) out.push({ shared, column: g.viewColumn });
        continue;
      }
      for (const s of this.sessions) {
        if (s.location !== 'editor' || out.some((x) => x.s === s)) continue;
        const e = this.panels.get(s.id);
        if (e ? is(e.panel) : !t.isActive && tabName(s.title) === name) out.push({ s, column: g.viewColumn, waiting: !e });
      }
    }
    return out;
  }
  /**
   * Rename… in an editor tab's right-click menu (Sean, 2026-12-22): the tab clicked, which need not be the one in front.
   * Where it may be one of several, they are listed to pick from; where none is found, that is said, and nothing renamed.
   * A tab without its page is given it: VS Code would go on showing the old name on the one it has kept. A chat of
   * another window is renamed there.
   */
  async renameClicked(at) {
    const found = at && Number.isInteger(at.editorIndex) ? this.clickedTabs(at.editorIndex) : [];
    if (!found.length) { vscode.window.showWarningMessage('Perch: which tab was clicked could not be told. Open the tab, then run Agents: Rename Active Tab….'); return; }
    const rowOf = ({ s, shared }) => (shared ? { label: tabName(shared.panel.title), whose: windowSaid(shared.record) } : { label: s.title, whose: s.kind === 'claude' ? 'Claude' : 'Codex' });
    const hit = found.length === 1 ? found[0] : await vscode.window.showQuickPick(
      found.map((x) => { const { label, whose } = rowOf(x); return { label, description: `${whose} · editor group ${x.column}`, ...x }; }), { title: 'Rename which tab?' });
    if (!hit) return;
    // a tab of either kind may have been closed while he was asked: nothing is renamed then
    if (hit.shared) { if (this.others.tabs.all().includes(hit.shared)) this.others.run('rename', {}, hit.shared); return; }
    const name = await this.askName(hit.s.title);
    if (name === undefined || hit.s.disposed) return;
    if (hit.waiting) this.openPanel(hit.s, { column: hit.column });
    await this.setTitle(hit.s, name);
  }

  /**
   * The tab's topic, set by the user (Sean, 2026-12-05: "before we fix the rules, we need a way for user to override it"):
   * from Topic… in the tab's menu, in VS Code's input box with the topic in it, chosen. A click on the topic changes it
   * where it shows instead (2026-12-07: "can we do in-place or above the topic?"), and the page says what was saved
   * (setTopic, putTopic). Haiku goes on as before ("Haiku allowed"): it is given this topic, its SAME keeps it, and a new
   * topic of its own replaces it.
   */
  async setTopic(id, ui = this.here) {
    const s = (id && this.get(id)) || this.active();
    if (!s || !topicsOn()) return;   // switched off: not offered (package.json's menus), nor done when run anyway
    const typed = await ui.input({ title: 'Topic', value: s.topic || '', select: true, prompt: 'A few words on what this tab is about, shown while it works. Haiku may name a new one when the conversation moves on; empty clears it.', max: Topic.TYPED, tooLong: `Up to ${Topic.TYPED} characters.` });
    if (typed === undefined || s.disposed) return;
    this.putTopic(s, typed);
  }
  /**
   * A topic the user typed, in the page or in VS Code's box: as typed, its spaces made single, up to 80 characters
   * (Topic.typed); nothing clears it, for the next message to name. A question out about an earlier message is dropped:
   * its answer predates what the user said.
   */
  putTopic(s, text) {
    if (!topicsOn()) { this.sendTabs(); return; }   // switched off while its box was open: not kept, and the page shows none again
    const topic = Topic.typed(text);
    s.topicAsks++;   // an answer on its way, to a message before this, is not taken
    if (topic === s.topic) return;
    s.topic = topic;
    this.persist(); this.sendTabs();
  }

  /** Rename a session from the list, whether or not a tab is open on it. */
  async renamePast(past) {
    const { error } = await this.renameTo(past, await this.askName(past.title));
    if (error) vscode.window.showErrorMessage('Perch: ' + error);
  }
  /** The tab running a past session, or none. */
  tabOn(past) { return this.sessions.find((s) => s.kind === past.kind && s.agentSessionId === past.id); }
  /**
   * A past session given a name: { name, error }, name '' when there was none to give, error '' once it is saved. The
   * chat that runs it gives it that, also another window's (note 225).
   */
  async renameTo(past, title, ui) {
    const name = cleanTitle(title), open = this.tabOn(past);
    if (!name) return { name: '', error: '' };
    if (open) { await this.setTitle(open, name, ui); return { name, error: '' }; }
    const there = this.others.where(past);
    if (there && !there.before) return { name, error: this.others.rename(there, name) ? '' : closeFirst(there.said) };
    try { await renameSession(past.kind, past.id, name, { dir: cwd() }); }
    catch (e) { return { name, error: `the session could not be renamed. ${e.message}` }; }
    this.sendSessions();
    return { name, error: '' };
  }

  /**
   * The other window that a past session can't be deleted for, as OtherWindows.where gives it, or null: its agent would
   * lose the record, or write it again. It has the session open, or claims it, as it does before any list can say so.
   * With a tab of this window's own on the session, one that has it open and runs nothing is in nobody's way: it may
   * have the very same chats, and a browser that has gone.
   */
  hasOpen(past) {
    const open = this.tabOn(past), there = this.others.where(past);
    if (there && (there.can || !open)) return there;
    return open ? this.heldElsewhere(open) : this.heldBy(this.chatClaims.holder(past.kind, past.id));
  }
  /**
   * Delete a past session, from the list: asked first, in a dialog that waits, since the agent's record of the conversation
   * is removed from this machine and cannot be brought back. A tab open on it is closed first: its agent would write the
   * record again. One that another window has open isn't deleted, nor asked about.
   */
  async deletePast(past) {
    if (!past || !past.id) return;
    const there = this.hasOpen(past);
    if (there) { vscode.window.showErrorMessage('Perch: ' + closeFirst(there.said)); return; }
    const vendor = past.kind === 'claude' ? 'Claude Code' : 'Codex';
    const open = this.tabOn(past);
    const pick = await vscode.window.showWarningMessage(`Delete "${past.title}"?`, { modal: true, detail: `${vendor}'s record of this session is removed from this machine and cannot be brought back.${open ? ' Its tab is open and will be closed.' : ''}` }, 'Delete');
    if (pick !== 'Delete') return;
    const error = await this.removePast(past);
    if (error) vscode.window.showErrorMessage('Perch: ' + error);
  }
  /** A past session deleted, once the user has said so, its tab closed first: '', or why it couldn't be. */
  async removePast(past) {
    let codex;
    if (past.kind === 'codex') { const prog = program('codex'); if (prog.from === 'none') return MISSING.codex; codex = prog.path || 'codex'; }
    const there = this.hasOpen(past), open = this.tabOn(past);   // looked for again: he may have taken his time to answer
    if (there) return closeFirst(there.said);
    if (open) this.closeSession(open.id);
    try { await deleteSession(past.kind, past.id, { dir: cwd(), codex }); }
    catch (e) { return `the session could not be deleted. ${e.message}`; }
    this.sendSessions();
    return '';
  }

  /**
   * The open tab a vendor's record belongs to: the one running it, else one that ran it before a switch (note 222), or
   * that goes on in a copy of it (note 230).
   */
  owner(kind, id) { return this.sessions.find((s) => s.kind === kind && s.agentSessionId === id) || this.sessions.find((s) => s.conversations().includes(`${kind}:${id}`)) || null; }

  /**
   * Open a tab on a past session, or go to the tab that is open on it already, here or in another window (note 225):
   * two agents must not write one record. Where the chat of a window that has it can't be shown, he is asked first, in
   * the window of the click, `ui`. `anyway`: he has said yes to that. Gives the tab, where it is this window's own.
   */
  resumeSession(past, ui = this.here, anyway = false) {
    const open = this.owner(past.kind, past.id);   // a record a tab switched away from opens that tab, not a second one
    if (open) { ui.showChat({ sid: open.id }); return open; }
    const there = ui === this.here ? this.leadsTo(past) : this.others.where(past);
    if (there && there.can) { ui.showChat({ pid: there.pid, sid: there.sid }); return null; }
    if (there && !anyway) return this.resumeToo(past, ui, there.said);
    const s = this.addChat(past.kind, { resume: past.id, title: past.title }, ui);
    if (there) s.runAnyway();
    return s;
  }
  /** He is asked whether it is to be opened here too, as the window `said` has it open: once he has said yes, how
   *  things stand is looked at again. */
  async resumeToo(past, ui, said) {
    if (!await agrees(ui, said)) return null;
    const s = this.resumeSession(past, ui, true);
    this.sendPast();
    return s;
  }

  /** `msg`, which tells a page of this folder's sessions, with the groups of the user's other windows, if any. */
  withWindows(msg, windows) { return windows.length ? { ...msg, windows } : msg; }
  /**
   * How a list shows a session of this folder that no tab here has: with `elsewhere`, the name of the other window that
   * has it open, and the name of its tab there (OtherWindows.openThere, read once for the list); else as it is.
   */
  seenThere() {
    const there = this.others.openThere(this.openWindows());
    return (p) => { const at = there.get(p.kind + ':' + p.id); return at ? { ...p, ...at } : p; };
  }

  /**
   * This folder's sessions, both agents', newest first, as the full lists show them (pickSession, sendAll): each its
   * record (past), whose it is (how: the way a tab open on it has gone, else its agent), its age, and whether a tab has
   * it, here (open) or in another window (past.elsewhere).
   */
  async listed() {
    const { sessions, failed } = await listSessions({ dir: cwd(), limit: 200 }), seenThere = this.seenThere();
    return { failed, list: sessions.map((p) => {
      const open = this.owner(p.kind, p.id), running = !!open && open.kind === p.kind && open.agentSessionId === p.id;
      if (running) this.adoptTitle(open, p);   // an open tab and its row say the same name: the record's, unless the user named the tab
      return { past: !open ? seenThere(p) : open.unsaved ? Object.assign({}, p, { title: open.title }) : p, open: !!open, when: ago(p.updatedAt),
        how: open && open.path() ? open.path().map((k) => VENDOR[k]).join(' → ') : p.kind === 'claude' ? 'Claude' : 'Codex' };
    }) };
  }

  /**
   * The list of past sessions of this folder in VS Code's own box, where no Perch tab is in front to show it (showSessions),
   * from both agents: type to search, choose one to open it, or rename it. Above them, under a line with its name, the
   * chats of each of the user's other windows (note 225), or why they aren't there, which is no row to open. With
   * fresh, a new tab of each kind comes first: for Agents: Open, where no tab is there to have a +.
   */
  async pickSession({ fresh: withNew = false } = {}) {
    const qp = vscode.window.createQuickPick();
    qp.title = 'Perch sessions'; qp.placeholder = 'Search sessions…'; qp.matchOnDescription = true; qp.busy = true;
    qp.onDidAccept(() => {
      const it = qp.selectedItems[0]; if (it && it.note) return;
      qp.hide();
      if (it && it.fresh) this.addSession(it.fresh, { gateway: it.gateway }); else if (it && it.there) this.here.showChat(it.there); else if (it) this.resumeSession(it.past);
    });
    // the box that asks for the name takes the list's place, so the list is opened again afterwards, with the new name in it
    qp.onDidTriggerItemButton(async (e) => { qp.hide(); if (e.button && e.button.tooltip === 'Delete session') await this.deletePast(e.item.past); else await this.renamePast(e.item.past); await this.pickSession({ fresh: withNew }); });
    qp.onDidHide(() => qp.dispose());
    qp.show();
    const { list, failed } = await this.listed();
    const rename = { iconPath: new vscode.ThemeIcon('edit'), tooltip: 'Rename session' }, del = { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Delete session' };
    // shown whatever is typed
    const fresh = (withNew ? this.freshKinds() : []).map((k) => ({ label: `$(add) New ${k.tab}`, fresh: k.kind, gateway: k.gateway, alwaysShow: true }));
    const theirs = this.others.groups(new Set(list.map(({ past }) => past.kind + ':' + past.id))).flatMap((g) => [{ label: g.head, kind: vscode.QuickPickItemKind.Separator }, ...(g.note ? [{ label: g.note, note: true }] : []),
      ...g.rows.map((x) => ({ label: x.title || '(untitled)', description: x.word, iconPath: this.stillIcon(x.kind), there: { pid: g.pid, sid: x.sid } }))]);
    if (theirs.length) theirs.push({ label: '', kind: vscode.QuickPickItemKind.Separator });   // and a line above this folder's own
    qp.items = fresh.concat(theirs, list.map(({ past, how, when, open }) => (
      { label: past.title, description: [how, when, past.elsewhere ? 'open in ' + past.elsewhere : open ? 'open' : ''].filter(Boolean).join(' · '), iconPath: this.stillIcon(past.kind), buttons: [rename, del], past })));
    const missing = failed.map((k) => (k === 'claude' ? 'Claude Code' : 'Codex')).join(' and ');
    if (!list.length) qp.placeholder = missing ? `The sessions of ${missing} could not be read` : 'No past sessions in this folder';
    else if (missing) qp.title = `Perch sessions · those of ${missing} could not be read`;
    qp.busy = false;
    return qp;
  }

  /** The Rules tab's rows (explorer.listRules), as the settings and the rules' files are now, for the tab in front. */
  rulesNow() {
    const s = this.usedLast();
    try { return require('./explorer').listRules({ get: settingNow, tab: s ? { id: s.id, title: s.title } : null, companyFile: companyFile() }); }
    catch (e) { this.trace(`rules: their lines could not be made: ${(e && e.message) || e}`); return []; }
  }
  /** Topics switched on or off (agents.topic.enabled): at once in open tabs, their pages and the Rules tab told again. */
  topicChanged() { this.sendTabs(); this.sendRules(); }
  /** The Rules tab told again: another tab in front, or one closed; a rule saved, changed, dropped or switched. */
  sendRules() {
    if (this.sidebar.view && this.sidebar.ready) this.sidebar.view.webview.postMessage({ type: 'rules', rules: this.rulesNow() });
  }
  /**
   * The switch of a line in the Rules tab (note 613): its rule on or off, in its setting or in its file. A refusal is
   * said with its reason. The lines are sent again either way, so the switch shows what is in force.
   */
  async switchRule(id, on) {
    const to = typeof on === 'boolean' ? RuleLines.writeFor(id, on) : null;
    if (!to) return;
    try { if (to.setting) await writeSetting(to.setting, to.value); else this.markRule(to, on); }
    catch (e) { vscode.window.showErrorMessage(`Perch: the rule could not be switched ${on ? 'on' : 'off'}: ${String((e && e.message) || e)}`); }
    this.sendRules();
  }
  /**
   * A rule in words marked as off in its file, or no longer: the user's own for Needs you, or a tab's topic rule. The
   * file is read now, as an agent may have changed it since the line was drawn; with no rule left in it, there is
   * nothing to switch. It is written in place, so its mode stays, and a link to it stays a link. Where such a link
   * leads to anything but a .md file, nothing is written: a Codex tab may write in the rules' two folders, and could
   * put a link there to a file it may not change.
   */
  markRule({ file, tab }, on) {
    const fs = require('fs'), own = file === 'own', Rule = own ? NeedsRule : Topic, given = own ? NeedsRule.ruleFile() : Topic.ruleFile(tab);
    if (!given) return;   // no tab's id; realpathSync takes '' for the current folder
    let at, bytes; try { at = fs.realpathSync(given); bytes = fs.readFileSync(at); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    const was = bytes.toString('utf8'), now = Rule.setOff(was, !on);
    if (!Rule.readRule(was)) return;
    if (now !== was) {
      if (!at.endsWith('.md')) throw new Error(`its file is a link to ${at}, not to a .md file`);
      if (!Buffer.from(was).equals(bytes)) throw new Error('its file is not all UTF-8 text');   // what isn't would go
      fs.writeFileSync(at, now);
    }
    // his own click is no news to this window's tabs at work (needsRuleSaid): each takes the new on or off, and keeps
    // the lines its work began with, so one that came since is still told. With none then, it has no on or off to take
    if (own) for (const s of this.sessions) if (s.needsRuleWas && s.needsRuleWas.rule) s.needsRuleWas = { rule: s.needsRuleWas.rule, off: !on };
  }
  /**
   * A click on a line's name: its rule opens as a row of the lists does, and nothing where there is none (ruleTarget's
   * ''). The emails picked are Email's to list.
   */
  async openRule(id) {
    try {
      if (id === 'email.picked') await vscode.commands.executeCommand('pigeon.rules');
      else await this.openTarget(require('./explorer').ruleTarget(id, { companyFile: companyFile() }), true);
    } catch (e) { vscode.window.showWarningMessage(`Perch: the rule could not be opened. ${String((e && e.message) || e)}`); }
  }
  /**
   * Makes the two folders of rules a tab's agent writes when asked to, and follows them for the Rules tab: the tabs' topic
   * rules (Topic.ruleDir, skills/agentic-works-topic), and the user's own rule for Needs you (NeedsRule.ruleDir,
   * skills/agentic-works-needs-you), which a tab of any window may write. And the to-do list's, for the side bar: any
   * window may change it (note 290); and the one in it that an agent leaves a new to-do in (TodoList.newDir,
   * skills/agentic-works-todo), which comes onto the list. At the start, and again as a tab's agent starts (ensureAgent).
   * A folder is watched, as an editor's save may replace a file; the watches never keep the process running.
   */
  watchRules() {
    const fs = require('fs'), rules = () => this.sendRules(), todo = () => this.sendTodo();
    for (const [dir, ours, tell] of [[Topic.ruleDir(), Topic.ruleId, rules], [NeedsRule.ruleDir(), (name) => name === NeedsRule.RULE_NAME, rules],
      [TodoList.todoDir(), (name) => name === TodoList.NAME, todo], [TodoList.newDir(), TodoList.isNew, todo]]) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (this.rulesWatch.has(dir)) continue;
      const w = fs.watch(dir, { persistent: false }, (_event, name) => {
        if (name && !ours(name)) return;   // not one of ours: an editor's copy, say
        clearTimeout(this.rulesTimers.get(dir)); this.rulesTimers.set(dir, setTimeout(tell, 50));   // a write is often several events
      });
      this.rulesWatch.set(dir, w);
      w.on('error', () => { w.close(); if (this.rulesWatch.get(dir) === w) this.rulesWatch.delete(dir); });   // the folder gone: watched again once made
    }
  }

  /**
   * The to-do list as its file has it now, with what agents left for it, told to the side bar alone, and what rings to
   * its icon (note 290; todoHost.js).
   */
  sendTodo() { this.todos.show(); }

  /**
   * What the Sessions list says of a session whose open tab waits for an account (note 232), by its row's key: the tabs
   * in editors aren't in the sidebar's `tabs`. By the rows as last listed, so no file is read.
   */
  waitsNow() {
    const waits = {}, says = (s) => s && s.onward.view();
    if (!this.sessions.some(says)) return waits;
    for (const [key, p] of this.pastByKey || []) { const w = says(this.owner(p.kind, p.id)); if (w) waits[key] = w.text; }
    return waits;
  }
  /** That told to the sidebar, where it isn't what its page was last told (sendPast has it too). */
  sendWaits() {
    if (!this.sidebar.view || !this.sidebar.ready) return;
    const waits = this.waitsNow(), told = JSON.stringify(waits);
    if (told === (this.waitsTold || '{}')) return;
    this.waitsTold = told;
    this.sidebar.view.webview.postMessage({ type: 'waits', waits });
  }
  /**
   * What the Sessions list says of the user's other windows (note 225): `windows`, a group each of their chats, and
   * `there`, by its row's key, what the row has of a session that one of them has open and no tab here
   * (OtherWindows.openThere). By the rows as last listed; but what those windows wrote of themselves is read each time,
   * as one of them may have closed since. A session keeps the name that its chat has there (pastByKey): ✎ offers it,
   * and a tab that a click opens gets it.
   */
  windowsNow() {
    const open = this.others.openThere(this.openWindows()), there = {};
    for (const [key, p] of this.pastByKey || []) {
      if (!open.has(key) || this.owner(p.kind, p.id)) continue;
      there[key] = open.get(key);
      if (there[key].title !== undefined) p.title = there[key].title;
    }
    return { windows: this.others.groups(this.pastByKey), there };
  }
  /**
   * That told to the sidebar as a chat of theirs changes, and each minute (publishOpen), by the list as it is: not where
   * its page was told so last, nor before its first list, which has it.
   */
  sendWindows() {
    if (!this.sidebar.ready || !this.windowsTold) return;
    this.listTheirs();
    const now = this.windowsNow(), told = JSON.stringify(now);
    if (told === this.windowsTold) return;
    this.windowsTold = told;
    this.sidebar.view.webview.postMessage({ type: 'windows', ...now });
  }
  /** The Sessions tab's switch for big old transcripts (note 280): the three settings, told again as they change. */
  sendTrim() {
    if (this.sidebar.view && this.sidebar.ready) this.sidebar.view.webview.postMessage({ type: 'trim', trim: trimConfig(cfg) });
  }
  /** That switch turned on or off: the user's own setting, kept over their company's (note 822). The page is told once it is changed. */
  async chooseTrim(on) {
    if (typeof on !== 'boolean') return;
    try { await vscode.workspace.getConfiguration('agents').update('trimTranscripts.enabled', on, vscode.ConfigurationTarget.Global); }
    catch (err) { vscode.window.showErrorMessage('Perch: the setting could not be changed: ' + String((err && err.message) || err)); }
  }

  /**
   * The Sessions tab's switch that keeps sign-ins in VS Code (note 140): what it says and does is Agentic Works' own,
   * offered as the service signIns, which may come after the part, and go. Agentic Works ends a part's uses when the
   * part stops, but not what it listens to on a value, so both go with the part's subscriptions.
   */
  followSignIns(use) {
    this.signIns = use;
    let heard = null;
    const listen = () => {
      if (heard) heard.dispose();
      heard = null;
      // a value that can't be listened to is still drawn, and the part goes on
      try { if (use.value) heard = use.value.onDidChange(() => this.sendKeep()); }
      catch (err) { this.trace(`keep sign-ins: ${(err && err.message) || err}`); }
      this.sendKeep();
    };
    const offered = use.onDidChange(listen);
    this.context.subscriptions.push({ dispose: () => { offered.dispose(); if (heard) heard.dispose(); } });
    listen();
  }
  /** What the page is told of that switch; null: none to draw. */
  keepNow() {
    const signIns = this.signIns && this.signIns.value;
    if (!signIns) return null;
    try { return signIns.switchNow(); }
    catch (err) { this.trace(`keep sign-ins: ${(err && err.message) || err}`); return null; }
  }
  sendKeep() {
    if (this.sidebar.view && this.sidebar.ready) this.sidebar.view.webview.postMessage({ type: 'keep', keep: this.keepNow() });
  }
  /** That switch turned on or off: the page is told by the service, once it is changed. */
  async chooseKeep(on) {
    const signIns = this.signIns && this.signIns.value;
    if (typeof on !== 'boolean' || !signIns) return;
    try { await signIns.choose(on); }
    catch (err) { vscode.window.showErrorMessage('Perch: the setting could not be changed: ' + String((err && err.message) || err)); }
  }
  async openKeepSetting() {
    const signIns = this.signIns && this.signIns.value;
    if (!signIns) return;
    try { await signIns.openSetting(); }
    catch (err) { this.trace(`keep sign-ins: ${(err && err.message) || err}`); }
  }

  /**
   * The chat in front, for the sidebar's lists (note 253): the folder that it works in, and what its process was given
   * of the user's repos, null for nothing. With another window's chat in front, or none, it is this window's folder.
   */
  chatInFront() {
    const s = this.others.front() ? null : this.usedLast();
    return { chat: s, dir: s ? s.workdir() : cwd(), given: s ? s.given : null };
  }
  /** The repos for the lists as last read, and for the chat in front (repoHost.js, view). */
  reposNow() {
    const { dir, off, ...lists } = this.lists;
    return this.repos.view({ workdir: dir, given: this.chatInFront().given, lists, off });
  }
  /**
   * The repos looked at again, as Permissions has other switches or workspaces: only a scan asks it. They are told
   * after it as well, as it has nothing new to tell where a chat's look, on a slow drive, has asked Permissions first.
   */
  async scanRepos() { await this.repos.scan(); this.sendRepos(); }
  /** The repos in the lists told again, in a moment: calls that come close together are one. */
  sendRepos() {
    if (this.reposSoon) return;
    this.reposSoon = true;
    this.later(50, () => { this.reposSoon = false; this.tellRepos(); });
  }
  /**
   * That told to the sidebar: with all the lists where the chat in front works in another folder than they were read
   * for, else alone, where it isn't what its page was last told. An answer that a later one has overtaken isn't sent.
   */
  async tellRepos() {
    // a hidden one needs nothing: as it comes into view, all is read again
    if (!this.sidebar.view || !this.sidebar.ready || this.sidebar.view.visible === false) return;
    const { dir } = this.chatInFront();
    if (dir !== this.listsFor) { this.sendPast(); return; }
    if (this.lists?.dir !== dir) return;      // they are being read, and come with it
    const turn = this.reposTurn = (this.reposTurn || 0) + 1, repos = await this.reposNow(), now = JSON.stringify(repos);
    if (turn !== this.reposTurn || now === this.reposTold || !this.sidebar.view) return;
    this.reposTold = now;
    this.sidebar.view.webview.postMessage({ type: 'repos', repos });
  }

  /**
   * The sidebar's list of past sessions, both agents', of this folder: what it shows when it holds no tab of its own,
   * so the Perch icon in the activity bar opens on the sessions to go back to. The rows are the Sessions command's; a
   * click opens one (openPast). With it the skills and the rest that Claude Code and Codex load where the chat in front
   * works (src/explorer.js), and the repos. Read when the sidebar is ready, comes into view, or asks again, and as a
   * chat comes to the front that works in another folder (tellRepos); only the latest read is sent.
   */
  async sendPast() {
    if (!this.sidebar.view || !this.sidebar.ready) return;
    const gen = this.pastGen = (this.pastGen || 0) + 1, { dir, chat } = this.chatInFront();
    this.listsFor = dir;
    if (!this.sessionsSoon?.late) this.sessionsSoon = null;   // the sessions are read here: no need for what was asked for just now (sendSessions)
    this.repos.scan();   // beside the rest, and not waited for: what it finds is told by itself (sendRepos)
    await this.readSessions();
    if (gen !== this.pastGen || !this.sidebar.view) return;
    // the explorer's other tabs: what Claude Code (and Codex, for skills and MCP) load there, read from their files
    const E = require('./explorer'), list = (f) => { try { return f({ dir }) || []; } catch (_) { return []; } };
    // the company's skills first, each with its switch (listCompanySkills), then the rest, each with who has it (allSkills)
    const co = this.company(), coSkills = co.ok ? list(() => E.listCompanySkills({ company: co.company })) : [];
    // the row of the company's catalog carries its skills
    for (const { catalog } of coSkills.filter((x) => x.catalog)) catalog.list = this.catalogSkillsNow(catalog);
    // (Codex's can't be read, or no one list made with them: the list as without Codex)
    const claude = list(E.listSkills), both = (codex) => E.allSkills({ company: coSkills, claude, codex });
    let skills; try { skills = both(require('./codexSkills').listCodexSkills({ dir })); } catch (_) { skills = both(null); }
    const mcp = list((o) => E.listMcp({ ...o, company: co.company })), agents = list(E.listAgents), commands = list(E.listCommands);
    // a Claude tab's process says how each of its MCP servers is (connected, failed, needs-auth…); Codex's entries are not its
    // The one in front is asked, where it has one, as the lists are of its folder; Claude Code knows the company's
    // skill catalog by its id
    const runs = (x) => !!x && x.kind === 'claude' && !!x.agent && typeof x.agent.mcpStatus === 'function';
    const live = runs(chat) ? chat : this.sessions.find(runs);
    if (live) {
      const said = await Promise.race([live.agent.mcpStatus(), new Promise((r) => setTimeout(() => r([]), 1500))]);
      const by = new Map((said || []).map((x) => [x.name, x.status]));
      for (const x of mcp) {
        const name = x.catalog ? x.catalog.id : x.name;
        if (x.source !== 'codex' && by.has(name)) x.status = by.get(name);
      }
      if (gen !== this.pastGen || !this.sidebar.view) return;
    }
    this.lists = { dir, skills, commands, agents, mcp, off: new Set(list(E.skillsOff)) };
    const turn = this.reposTurn = (this.reposTurn || 0) + 1, repos = await this.reposNow();
    if (gen !== this.pastGen || !this.sidebar.view) return;
    this.reposTold = JSON.stringify(repos);
    if (turn !== this.reposTurn) this.sendRepos();   // a later answer may be told already: that one again, after this
    const tab = this.context.globalState.get(EXPLORER_TAB_KEY) || 'sessions';
    this.sidebar.view.webview.postMessage({ type: 'past', tab, skills, rules: this.rulesNow(), mcp, agents, commands, ...this.sessionsNow(), trim: trimConfig(cfg), keep: this.keepNow(), repos });
  }
  /**
   * The past sessions, read from the agents' records: what the Sessions list goes by from then on (sessionsNow), unless a
   * reading that began later has been taken meanwhile. With each, what it says of its size, and of what was trimmed off
   * it (note 280).
   */
  async readSessions() {
    const turn = this.sessionsTurn = (this.sessionsTurn || 0) + 1;
    let res; try { res = await listSessions({ dir: cwd(), limit: 200 }); } catch (_) { res = { sessions: [], failed: ['claude', 'codex'] }; }
    const kept = await keptBySession(claudeProjectsDir());
    if (turn < (this.sessionsTaken || 0)) return;
    this.sessionsTaken = turn; this.pastFailed = res.failed;
    this.pastByKey = new Map(res.sessions.map((p) => [`${p.kind}:${p.id}`, { ...p, sizeSaid: sizeText(p.size, kept.get(p.id)) }]));
  }
  /**
   * What the Sessions list shows, by those records: a row for each, with its tab here, if one has it, and with what waits
   * (waitsNow) and the other windows (windowsNow) add. Made as it is sent, so that all of it is as it is then. A tab's
   * own name counts until its record has it.
   */
  sessionsNow() {
    const now = this.windowsNow(), waits = this.waitsNow();   // windowsNow first: a session gets the name that its chat has there
    this.windowsTold = JSON.stringify(now); this.waitsTold = JSON.stringify(waits);
    const sessions = [...this.pastByKey].map(([key, p]) => {
      const open = this.owner(p.kind, p.id), own = open && (open.unsaved || open.naming);
      return { key, kind: p.kind, title: own ? open.title : p.title, when: ago(p.updatedAt), open: !!open, file: p.file || '', size: p.sizeSaid, ...now.there[key] };
    });
    return this.withWindows({ sessions, waits, failed: this.pastFailed }, now.windows);
  }
  /**
   * The Sessions list read again and told by itself: wherever a session's record changes, or which tab has it. A new chat
   * is being answered (listNew), a tab on a session opened or closed, a session named or deleted. Not as each turn ends:
   * two hundred records take a tenth of a second and more. Several calls are one reading, a moment after the last, and
   * none where the whole list is read meanwhile (sendPast). A `late` one waits longer, and is read all the same: Claude
   * Code writes what was said only a tenth of a second later, and the answer can begin before that.
   * Nothing is read for a sidebar that isn't in view: it has the whole list as it comes back (resolveWebviewView).
   */
  sendSessions(late = !!this.sessionsSoon?.late) {
    const soon = this.sessionsSoon = { late };
    this.later(late ? 250 : 50, () => { if (soon === this.sessionsSoon) { this.sessionsSoon = null; this.tellSessions(); } });
  }
  async tellSessions() {
    const inView = () => this.sidebar.ready && this.sidebar.view.visible !== false;
    if (!inView()) return;
    await this.readSessions();
    if (inView()) this.sidebar.view.webview.postMessage({ type: 'sessions', ...this.sessionsNow() });
  }
  /**
   * A tab's agent answers, or its turn is over: the list is read where it hasn't the conversation yet, as in a new chat,
   * and after a /clear. One that it never has, such as another folder's, is looked for ever more seldom: the 1st, 2nd,
   * 4th, 8th … time.
   */
  listNew(s) {
    const { agentSessionId: id } = s;
    if (!id || this.pastByKey?.has(`${s.kind}:${id}`)) return;
    if (s.newTo !== id) { s.newTo = id; s.newAsks = 0; }
    if (!(++s.newAsks & (s.newAsks - 1))) this.sendSessions(true);
  }
  /**
   * A chat at rest in another window on this desktop is in that window's group only as the list hasn't it, and it may
   * have begun since that was read: it is looked for as one of this window's own is (listNew), each time that one of
   * those windows tells of something, or a minute has passed.
   */
  listTheirs() {
    for (const key of this.others.unlisted(this.pastByKey)) {
      const asks = (this.theirAsks.get(key) || 0) + 1;
      this.theirAsks.set(key, asks);
      if (!(asks & (asks - 1))) this.sendSessions(true);
    }
  }

  /**
   * The company's skills as they are known now (fetchCatalogSkills), which are asked for if they haven't been: null
   * while the catalog is off (`on`), or where the company file doesn't say where they are listed (`listable`). Where
   * they couldn't be had they are asked for again once its server's `note` is another: it is that you aren't signed in
   * there, and goes as you are.
   */
  catalogSkillsNow({ listable, on, note = this.catalogNote }) {
    if (!listable || !on) return null;
    if (!this.catalogSkills || (this.catalogSkills.error && this.catalogNote !== note)) { this.catalogNote = note; this.fetchCatalogSkills(); }
    return this.catalogSkills;
  }

  /**
   * The skills of the company's catalog, for its node in the Skills list (note 253): asked of Agentic Works, which has
   * the token (agenticWorks.skillCatalogList). `{ loading: true }` until it answers, then `{ skills }`, or `{ error }`
   * in words, and the lists are sent again. Kept for the window, whichever of the two it is; ↻ and the catalog's switch
   * forget it, so the next read asks again, and an answer that is still on its way then is dropped.
   */
  fetchCatalogSkills() {
    const asked = this.catalogSkills = { loading: true };
    const done = (its) => { if (this.catalogSkills !== asked) return; this.catalogSkills = its; this.sendPast(); };
    Promise.resolve().then(() => vscode.commands.executeCommand('agenticWorks.skillCatalogList')).then((said) => {
      done(Array.isArray(said?.skills) ? { skills: said.skills } : { error: (typeof said?.error === 'string' && said.error) || 'no list was given' });
    }, (e) => {
      const said = String((e && e.message) || e);
      done({ error: /not found/.test(said) ? "Agentic Works isn't running to fetch the list" : said });
    });
  }

  /**
   * The Skills list's switches: the company's skills `ids` turned on or off (src/skillChoices.js), an id the company file
   * doesn't list ignored; then Agentic Works copies or removes them at once (agenticWorks.syncCompanySkills; without it,
   * Perch on its own, the choice waits), and the list is read again. A chat sees the change from its next start.
   */
  async chooseSkills(ids, on) {
    const co = this.company();
    if (!co.ok || !Array.isArray(ids) || typeof on !== 'boolean') return;
    const changes = {};
    for (const id of ids) if (typeof id === 'string') changes[id] = on;
    try { require('./skillChoices').choose(require('os').homedir(), co.company.skills, changes); }
    catch (err) { vscode.window.showErrorMessage('Perch: the skills could not be changed: ' + String((err && err.message) || err)); return; }
    try { await vscode.commands.executeCommand('agenticWorks.syncCompanySkills'); } catch (_) { /* no Agentic Works: copied at its next start */ }
    this.sendPast();
  }

  /**
   * The switch of the company's skill catalog (the MCP server its company file marks skillCatalog), on the row of its
   * skills in the Skills list and on its server's in the MCP list: the choice written (src/skillChoices.js), then
   * Agentic Works registers the server for Claude or takes it out at once (agenticWorks.applySkillCatalog; without it,
   * Perch on its own, at its next start), and the lists are read again. An id that isn't the company's catalog is
   * ignored. A chat sees the change from its next start.
   */
  async chooseCatalog(id, on) {
    const co = this.company();
    if (!co.ok || typeof on !== 'boolean' || !(co.company.mcpServers || []).some((x) => x.skillCatalog && x.id === id)) return;
    try { require('./skillChoices').chooseCatalog(require('os').homedir(), id, on); }
    catch (err) { vscode.window.showErrorMessage('Perch: the skill catalog could not be changed: ' + String((err && err.message) || err)); return; }
    try { await vscode.commands.executeCommand('agenticWorks.applySkillCatalog'); } catch (_) { /* no Agentic Works: applied at its next start */ }
    this.catalogSkills = undefined;   // turned on again, its list is asked for again
    this.sendPast();
  }

  /**
   * The company's search for skills, for the process of a Claude tab (note 253): its tool by the name that Claude Code
   * has for it, and what Claude is told beside an answer of it, by the skills that this chat has itself then
   * (catalogLine.js). `chat` keeps what the process was `given` of the repos. Undefined where the company file names no
   * such tool: it has one for Codex tabs (note 823), which are told their own line. The company's list, for the
   * versions in it, is asked for here: the lists of a sidebar that isn't shown don't ask, and a search comes later.
   */
  skillSearch(workdir, chat) {
    const server = this.company().company?.mcpServers.find((x) => x.skillCatalog), search = server?.codex?.skills?.search;
    if (!search) return undefined;
    const Choices = require('./skillChoices'); this.catalogSkillsNow({ listable: !!server.skillList, on: Choices.catalogOn(server.id, Choices.readCatalogs(require('os').homedir())) });
    return {
      tool: `mcp__${server.id}__${search.replaceAll('.', '_')}`,
      line: (texts) => {
        const E = require('./explorer'), lists = { skills: E.listSkills({ dir: workdir }), commands: [], agents: [] };
        return catalogLine(texts, this.repos.skillsOf({ given: chat.given, lists, off: E.skillsOff({ dir: workdir }) }), this.catalogSkills?.skills);
      },
    };
  }

  /**
   * A copy of a past session, opened in a tab of its own: to take the conversation somewhere else without the original seeing
   * it. Claude Code's whole conversation is copied (sessionStore.forkSession); the new tab has the settings of the tab open
   * on the original, if one is, and the skill pack of that tab, else the one the original was last on (note 251). Codex's
   * SDK cannot fork, and that is said.
   */
  async forkPast(p, typed = '') {
    const named = cleanTitle(typed);   // the name typed in ⑂'s box (askForkName in the page): the tab's own, as a rename's is
    let got;
    try { got = await forkSession(p.kind, p.id, { dir: cwd(), title: named || cleanTitle(p.title) + ' (fork)' }); }
    catch (err) { vscode.window.showErrorMessage('Perch: ' + String((err && err.message) || err)); return; }
    if (!got || !got.id) return;
    const from = this.owner(p.kind, p.id);
    const kept = from ? { pack: from.pack, told: from.packTold } : this.packRecord(p.kind, p.id);   // as the copy's conversation was last told
    const s = this.addSession(p.kind, { resume: got.id, title: got.title, named: !!named, profile: from ? from.profile : undefined, wayWanted: from ? from.wayWanted : undefined, alone: from ? from.alone : undefined, pack: kept ? kept.pack : undefined, packTold: kept ? kept.told : undefined });
    if (s && from) { s.model = from.model; s.effort = from.effort; s.mode = from.mode; this.persist(); this.sendTabs(); }
    this.sendPast();
  }

  /**
   * ⑂ on an answer's line: a copy of the tab's Claude session up to and including that answer, in a tab right after it,
   * set as the tab was at the click, its skill pack too. The tab it came from is not touched. A copy or a tab that can't be
   * made says why; the page is told when it is done, or not, whatever happens (forkDone). `ui`: where the click was.
   */
  async forkAt(sid, session, at, typed = '', ui = this.here) {
    try {
      const from = this.get(sid);
      if (!from || from.kind !== 'claude' || !at) return;
      if (!session || session !== from.agentSessionId) { ui.message({ level: 'warn', text: 'Perch: that answer is from an earlier conversation of this tab.' }); return; }
      const { profile, wayWanted, alone, model, effort, mode, dir, location, pack, packTold } = from;   // as at the click: the tab may change while the copy is made
      const named = cleanTitle(typed);   // the name typed in ⑂'s box: the tab's own, as a rename's is
      const got = await forkSession('claude', session, { dir: from.workdir(), title: named || cleanTitle(from.title) + ' (fork)', upTo: at });
      if (!got || !got.id) return;
      const s = this.addChat('claude', { resume: got.id, title: got.title, named: !!named, profile, wayWanted, alone, dir, location, pack, after: sid }, ui);
      // the copy's conversation was last told of packs what its tab's was (packTell)
      if (s) { s.model = model; s.effort = effort; s.mode = mode; s.packTold = packTold; this.persist(); this.sendTabs(); }
      this.sendPast();
    } catch (err) { ui.message({ level: 'error', text: 'Perch: ' + String((err && err.message) || err) }); }
    finally { this.raw({ type: 'forkDone', sid, at }); }
  }

  /** The way back in when no tab is on screen: the tab last used, or the sessions list, which here starts a new tab too. */
  open() {
    const s = this.get(this.activeId) || this.sessions[this.sessions.length - 1];
    if (!s) return this.pickSession({ fresh: true });
    this.activate(s.id);
    if (s.location === 'sidebar' && this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true);
    return s;
  }

  /** Bring a tab to the front, wherever it lives. */
  activate(id) {
    const s = this.get(id);
    if (!s) return;
    this.others.tabs.ownUsed();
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
    if (location === 'sidebar') { this.replay(s, null); if (this.sidebar.view && this.sidebar.view.show) this.sidebar.view.show(true); }
  }
  moveAll(location) { for (const s of this.sessions.slice()) this.move(s.id, location); }

  /** A tab went on with the other vendor: its editor tab's icon is that vendor's now, and the page's composer follows it. */
  vendorChanged(s) {
    const e = this.panels.get(s.id);
    if (e) { const icon = this.panelIcon(s, e); if (icon) e.panel.iconPath = icon; }
    this.sendTabs();
  }

  /**
   * Go on in the active tab with the other vendor (note 222): pick its model, see what it will read, then switch. The
   * conversation so far goes to it with the next message, as text: nothing is sent until the user sends.
   * @param {'claude'|'codex'} kind
   * @param {{ sid?: string, model?: string|null, effort?: string, profile?: string, group?: string, shown?: string,
   *   alone?: boolean }} [o]  the model picked, null for the one last used on the profile (R30), none to ask; the
   *   profile picked, of that vendor (R31), or the group and the account whose models it showed, or an account of a
   *   group by its own row (switchVendor)
   * @param {object} [ui]  where the click was (uiOf): what there is to say, and to pick, comes up there
   */
  async continueIn(kind, { sid, model, effort, profile, group, shown, alone } = {}, ui = this.here) {
    const s = sid ? this.get(sid) : this.active(), V = VENDOR[kind];
    const say = (text) => { ui.message({ level: 'info', text }); };
    if (!s) { say('Perch: no tab is active.'); return; }
    if (s.kind === kind) { say(`Perch: "${s.title}" is on ${V} already. Its model is chosen from the pill under the message box.`); return; }
    if (s.busy || s.pending.size) { say(`Perch: "${s.title}" is working. Switch once its turn has ended.`); return; }
    const cat = s.destinationCatalog(kind);
    const items = [{ label: 'default' + (cat && cat.defaultModel && cat.defaultModel.label ? ' · ' + cat.defaultModel.label : ''), value: '' }, ...((cat && cat.models) || []).map((m) => ({ label: m.label, description: m.value, value: m.value }))];
    // from the footer's menu the model is chosen there (or, by a profile's name, is the one last used on it); from the
    // command, here
    const pick = typeof model === 'string' ? items.find((i) => i.value === model) || { label: model, value: model } : model === null ? { value: null } : items[await ui.pick({ items, placeHolder: `Continue "${s.title}" on ${V} with…` })];
    if (!pick) return;
    // While the conversation is read, nothing of a wait goes out. Its end shows a turn that was held back, if one runs
    const works = () => s.at(ui.key || null, () => s.onward.cancel()) && (s.busy || s.pending.size > 0);
    if (works()) { say(`Perch: "${s.title}" is working. Switch once its turn has ended.`); return; }
    const failed = (what, err) => { ui.message({ level: 'error', text: `Perch: could not ${what}: ` + String((err && err.message) || err) }); };
    let h;
    try { h = await s.prepareHandoff(); } catch (err) { failed('read this tab\'s conversation', err); return; }
    // no confirmation: nothing is sent until the user sends, and a switch straight back costs nothing (a stretch in which
    // nothing was said is dropped). What goes is said on the divider, whose Preview shows it
    if (works()) { say(`Perch: "${s.title}" is working. Switch once its turn has ended.`); return; }
    if (s.busy || s.pending.size || s.kind === kind) return;   // it started working, or switched, while the conversation was read
    // a thread to go back to that can't be read, or a hand-off's file that can't be written: the tab stays as it was
    try { s.switchVendor(kind, { model: pick.value, effort, handoff: h, profile, group, shown, alone }); } catch (err) { failed('hand this tab\'s conversation over', err); return; }
    if (ui === this.here) this.activate(s.id);
  }

  /**
   * The conversation a switched tab sends with its next message, as text, in an editor where the click was (`ui`);
   * after it has gone, a word that it has.
   */
  async previewHandoff(s, ui = this.here) {
    if (!s) return;
    if (!s.handoff) { ui.message({ level: 'info', text: 'Perch: the conversation went with the first message after the switch; the agent has it now.' }); return; }
    await ui.showText({ text: s.handoff.text, language: 'markdown' });
  }

  /**
   * The last answer of chat `from`, for the box of another chat or of a new one: picked, and in front then, where it
   * was asked for (`ui`).
   */
  async handoff(from = this.active(), ui = this.here) {
    const text = from ? from.lastAnswer() : '';
    if (!text) { ui.message({ level: 'info', text: 'The active Perch tab has no answer to hand off yet.' }); return; }
    const items = [
      ...this.sessions.filter((s) => s.id !== from.id).map((s) => ({ label: s.title, description: s.kind, sid: s.id })),
      ...this.freshKinds().map((k) => ({ label: `New ${k.tab}`, description: k.kind, kind: k.kind, gateway: k.gateway })),
    ];
    const pick = items[await ui.pick({ items, placeHolder: `Send the last answer from "${from.title}" to…` })];
    if (!pick) return;
    if (pick.sid) await ui.showChat({ sid: pick.sid, fill: text });
    else this.addChat(pick.kind, { fill: text, location: from.location, gateway: pick.gateway }, ui);
  }

  /**
   * A command run in another window, with a tab on chat `sid` in front there (the page `from`, guestPages.js): what the
   * command does here for the tab in front, `run` being its name. What it opens, opens there. Or, with no page, what
   * that window knows of the chat: a name that it was given there, or a TL;DR made ahead for the item it is for
   * (showTldr).
   */
  async doFor(from, sid, run, { title, tldr }) {
    const s = this.get(sid), page = this.guests.get(from), ui = this.uiOf(from);
    switch (run) {
      case 'handoff': return this.handoff(s, ui);
      case 'continueInCodex': return this.continueIn('codex', { sid }, ui);
      case 'continueInClaude': return this.continueIn('claude', { sid }, ui);
      case 'rename': return this.renameTab(sid, ui);
      case 'topic': return this.setTopic(sid, ui);
      case 'stop': return s.at(from, () => s.interrupt());
      case 'voice': return this.dictate('start', sid, from);
      case 'voiceCancel': return this.dictate('cancel', undefined, from);
      case 'permissions': return ui.page({ name: 'permissions', ...(s.kind === 'claude' ? { chat: sid } : {}) });   // a Codex chat has none under This tab
      case 'meterLogin': return this.meterLogin(s, ui);
      case 'meterRefresh': return this.meter.poll();
      case 'refreshModels': return this.loadCatalogs(true);
      case 'new': return this.openNewList(page);
      case 'sessions': return this.openNewList(page, true);
      case 'newClaude': return this.addChat('claude', {}, ui);
      case 'newClaudeGateway': return this.addChat('claude', { gateway: true }, ui);
      case 'newCodex': return this.addChat('codex', {}, ui);
      case 'secretCheckOff': return this.secretFolder(false, s, ui);
      case 'secretCheckOn': return this.secretFolder(true, s, ui);
      // the name is set here in any case; what of it can't be written is for nobody in front of this window
      case 'setTitle': return this.setTitle(s, title, { message: ({ text }) => this.trace(`other windows: ${text}`) });
      case 'tldr': return this.showTldr(s, ItemLines.valid(tldr));
    }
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
    for (const { panel } of [...this.panels.values(), ...this.others.tabs.all()]) panel.dispose();
    this.panels.clear();
  }

  dispose() {
    this.others.close();             // first: its chats go from the other windows' lists with it, not one by one
    if (this.switchingOff) this.closeTabs();
    this.closing = true;             // the editor tabs are going away with the window, not being closed by the user
    clearTimeout(this.graceTimer);
    for (const timer of this.timers || []) clearTimeout(timer);
    this.timers = null;
    clearTimeout(this.firstStartTimer);
    this.settle();                   // a caller waiting on the restored tabs is answered now
    if (this.gatewayPanel) { try { this.gatewayPanel.dispose(); } catch (_) { /* gone */ } }
    if (this.connectPanel) { try { this.connectPanel.dispose(); } catch (_) { /* gone */ } }
    clearTimeout(this.unlockTimer);
    clearTimeout(this.sightTimer);
    if (this.secretWatched) { try { require('fs').unwatchFile(this.secretWatched); } catch (_) { /* not watched */ } this.secretWatched = null; }
    clearInterval(this.linkTimer); for (const t of this.linkSoon) clearTimeout(t);
    if (this.stopTidying) this.stopTidying();
    for (const s of this.sessions) s.dispose();
    this.repos.dispose();            // a repo's MCP server that is being started for its switch is stopped
    this.workingIcons.dropAll();     // the drawing's copy, while tabs still work: VS Code's restored tabs get a new one
    SettingsFile.dropAll();          // the settings of a headless run or a model list that is still out
    this.meter.dispose();
    if (this.profiles) this.profiles.dispose();   // the list's file is no longer followed
    if (this.iconsWatch) { this.iconsWatch.close(); this.iconsWatch = null; }   // nor the icons picked for its profiles
    this.profileGroups.dispose();    // nor their labels, and which accounts are out
    for (const w of this.rulesWatch.values()) w.close();   // nor the rules a tab's agent writes, nor the to-do list
    this.rulesWatch.clear(); for (const t of this.rulesTimers.values()) clearTimeout(t);
    this.todos.close(); this.badgeView.dispose();
    this.budget.dispose();           // a reading or a sign-in going is stopped, with its timers
    if (this.windowWatch) this.windowWatch.dispose();
    this.voice.dispose();
    this.permissionsTab.dispose();
    this.unpublishOpen();
    // this window's file goes, and no tick writes it again; the service stops by itself once nothing wants it
    // (note 241)
    clearInterval(this.serviceTimer); this.serviceTimer = null;
    this.searchBar.dispose();
    this.codeIndex.removeScope(this.windowId);
    this.releaseClaims();
    this.chatClaims.dropAll();       // here alone, its agents told to end by now (deactivate comes before that)
    if (this.out) { try { this.out.dispose(); } catch (_) { /* already gone */ } }
  }
}

function activate(context) {
  watchEditors(context);
  const perch = new PerchView(context);
  // a skill pack picked before: the walkthrough's step is done (said now, before Agentic Works looks at its steps)
  perch.sayPackChosen();
  // the AI activity bar icon: the company's mark (icons.ai), else the bird; a newer version patched as it lands, and a
  // reload offered when this window read the other one
  startBarIcon({ vscode, context, mark: (perch.companyIcons().ai || {}).light, log: (l) => perch.trace(l) });
  // perch.* settings were renamed agents.* (Agentic Works): the user's old values, once, at the scopes they were set at
  carryOverSettings(vscode, context.globalState, { from: 'perch', to: 'agents', keys: settingKeys(require('../package.json'), 'agents'), log: (l) => perch.trace(l) })
    .catch((e) => perch.trace(`settings: carry-over failed: ${(e && e.message) || e}`));
  perch.meter.start();
  // the profile list follows what other windows and installs write to it (note 230)
  try { perch.profiles.watch(); } catch (e) { perch.trace(`profiles: the list's file is not followed: ${(e && e.message) || e}`); }
  // and so do the icons picked for its profiles
  try { perch.watchIconPicks(); } catch (e) { perch.trace(`profiles: the icons' file is not followed: ${(e && e.message) || e}`); }
  // the Rules tab follows the rules tabs' agents write; Agentic Works' own are read-only documents of the extension's scheme
  try { perch.watchRules(); } catch (e) { perch.trace(`rules: their folders are not followed: ${(e && e.message) || e}`); }
  perch.sendTodo();   // its alerts ring, and have their number on the icon, before the side bar was ever opened
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(Topic.RULE_SCHEME,
    { provideTextDocumentContent: (uri) => perch.ownRule(String(uri)) || Topic.defaultRule() }));
  // terminal claude's gateway address follows the company address that answers: at a tab's start, and once now
  perch.onGatewayResolved.add((baseUrl) => perch.syncTerminalBaseUrl(baseUrl));
  // and a gateway saved again: terminal claude follows its address and key, where Agentic Works wrote them
  perch.onGatewaySaved.add((gw) => perch.terminalFollowsGateway(gw));
  perch.checkTerminalBaseUrl().catch((e) => perch.trace(`terminal claude: the address check failed: ${(e && e.message) || e}`));
  const tg = vscode.window.tabGroups;
  if (tg && tg.onDidChangeTabs) context.subscriptions.push(tg.onDidChangeTabs((e) => perch.tabsChanged(e)));
  if (tg && tg.onDidChangeTabGroups) context.subscriptions.push(tg.onDidChangeTabGroups(() => perch.stays.tabsChanged()));   // another group in front
  // whether a tab on another window's chat is in front (note 225): then the command is run in that window, by the name
  // `run` (guestPages.js). Never for { own: true }, which a page or a list of this window's own asks with: VS Code
  // hears up to a quarter of a second after a click in a page that the page has the focus
  const there = (run, o) => !o?.own && perch.others.run(run);
  // a command for the tab in front: there, and then never here; else `here` is what it does
  const thereOr = (run, here) => (o) => (there(run, o) ? undefined : here());
  // a tab with words for its box is this window's own, whatever is in front
  const newTab = (kind, run) => (spec) => { const o = tabFill(spec); return !o.fill && there(run, spec) ? undefined : perch.addSession(kind, o); };
  // a tab on another window's chat is always in an editor: with one in front, nothing moves
  const moves = (move) => () => { if (!perch.others.front()) move(); };
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('perch.main', toldSideBar(context, 'perch.main', perch), { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerWebviewPanelSerializer(PANEL_TYPE, perch),
    vscode.window.registerWebviewPanelSerializer(SHARED_TYPE, { deserializeWebviewPanel: async (panel, state) => perch.others.tabs.restore(panel, state, (title) => tabName(title) === tabName(panel.title)) }),
    vscode.window.registerFileDecorationProvider(tabLook(vscode)),
    vscode.commands.registerCommand('perch.new', thereOr('new', () => perch.pickNew())),
    vscode.commands.registerCommand('perch.newInSidebar', () => perch.pickNewInSidebar()),
    vscode.commands.registerCommand('perch.open', () => perch.open()),
    vscode.commands.registerCommand('perch.newClaude', newTab('claude', 'newClaude')),
    vscode.commands.registerCommand('perch.newClaudeGateway', thereOr('newClaudeGateway', () => perch.addSession('claude', { gateway: true }))),
    vscode.commands.registerCommand('perch.newCodex', newTab('codex', 'newCodex')),
    vscode.commands.registerCommand('perch.sessionCount', () => perch.sessionCount()),
    vscode.commands.registerCommand('perch.openFirstTab', (spec) => perch.openFirstTab(spec)),
    vscode.commands.registerCommand('perch.openTabIfNone', () => perch.stays.fromPage(() => perch.openTabIfNone())),   // Get started's Done, a click in its page; internal, so not in package.json
    vscode.commands.registerCommand('perch.setUpGateway', () => { perch.setUpGateway(); }),
    vscode.commands.registerCommand('perch.connectClaude', () => { perch.connectClaude(); }),
    vscode.commands.registerCommand('perch.chooseSkillPack', () => perch.chooseSkillPack()),
    vscode.commands.registerCommand('perch.skillPacks.request', (msg) => perch.skillPacksRequest(msg)),
    vscode.commands.registerCommand('perch.connectClaude.request', (msg) => perch.connectRequest(msg)),
    // Get started's email step saved the company email: the company's sign-in profile's account follows it (note 821),
    // and whether Claude can run is told again. Hidden from the palette
    vscode.commands.registerCommand('perch.companyEmailSaved', () => { perch.syncCompanyAccount({ saved: true }); perch.syncClaudeConnected(); }),
    // Get started's sign-in step (quiet, inPlace) and VS Code's walkthrough's: the company's sign-in profile signed in,
    // and new tabs started on it once it passes (note 821). Hidden from the palette. The step's code, its link and its
    // Cancel, while it asks for one: internal, so not in package.json
    vscode.commands.registerCommand('perch.companySignIn', (o) => perch.companyProfileSignIn({ quiet: !!o && o.quiet === true, privateWindow: !!o && o.privateWindow === true, inPlace: !!o && o.inPlace === true })),
    vscode.commands.registerCommand('perch.companySignIn.request', (msg) => perch.companySignInRequest(msg)),
    vscode.commands.registerCommand('perch.stop', thereOr('stop', () => { const s = perch.active(); if (s) s.at(null, () => s.interrupt()); })),
    // the tab on another window's chat alone closes: the chat goes on there
    vscode.commands.registerCommand('perch.closeTab', () => { const shared = perch.others.front(), s = perch.active(); if (shared) shared.panel.dispose(); else if (s) perch.closeSession(s.id); }),
    vscode.commands.registerCommand('perch.handoff', thereOr('handoff', () => perch.handoff())),
    vscode.commands.registerCommand('perch.insertText', (text) => perch.insertText(text)),
    // for Agentic Works' Connections page (note 110): internal, so not in package.json
    vscode.commands.registerCommand('perch.connectionState', (opts) => perch.connectionState(opts)),
    vscode.commands.registerCommand('perch.codexLogin', (opts) => { perch.codexSignIn(opts); }),
    vscode.commands.registerCommand('perch.profileAction', (o) => perch.profileAction(o)),   // a profile row's buttons (note 230)
    vscode.commands.registerCommand('perch.groupAction', (o) => perch.groupAction(o)),   // a box's buttons (note 232)
    vscode.commands.registerCommand('perch.notePrMerged', (url) => perch.notePrMerged(url)),
    vscode.commands.registerCommand('perch.findPrSession', (url) => perch.findPrSession(url)),
    vscode.commands.registerCommand('perch.openPrSession', (spec) => perch.openPrSession(spec)),
    // for the other parts' Open chat (note 224), a click in their pages; hidden from the palette as openPrSession is
    vscode.commands.registerCommand('perch.openItemChat', (spec) => perch.stays.fromPage(() => perch.openItemChat(spec))),
    // for Teams' and Email's Needs you (note 630), hidden as openItemChat is: a conversation's TL;DR, made ahead, and
    // whether one could be made now
    vscode.commands.registerCommand('perch.makeItemLines', (spec) => perch.makeItemLines(spec)),
    vscode.commands.registerCommand('perch.itemLinesReady', () => perch.itemLinesReady()),
    // the Repos part's Add to Chat (note 223): paths as chips in the tab used last
    vscode.commands.registerCommand('perch.addToChat', (spec) => perch.addToChat(spec)),
    // the Sessions view's Connections button (note 110), hidden from the palette: Agentic Works has its own
    vscode.commands.registerCommand('perch.connections', () => perch.openConnections()),
    ...(vscode.extensions && vscode.extensions.onDidChange ? [vscode.extensions.onDidChange(() => { perch.syncConnectionsContext(); })] : []),   // Agentic Works installed, removed or turned on or off: the button follows
    vscode.commands.registerCommand('perch.continueInCodex', thereOr('continueInCodex', () => perch.continueIn('codex'))),
    vscode.commands.registerCommand('perch.continueInClaude', thereOr('continueInClaude', () => perch.continueIn('claude'))),
    vscode.commands.registerCommand('perch.sessions', thereOr('sessions', () => perch.showSessions())),
    vscode.commands.registerCommand('perch.renameTab', thereOr('rename', () => perch.renameTab())),
    vscode.commands.registerCommand('perch.renameClickedTab', (_uri, at) => perch.renameClicked(at)),
    vscode.commands.registerCommand('perch.setTopic', thereOr('topic', () => perch.setTopic())),
    vscode.commands.registerCommand('perch.moveToEditor', moves(() => { const s = perch.active(); if (s) perch.move(s.id, 'editor'); })),
    vscode.commands.registerCommand('perch.moveToSidebar', moves(() => { const s = perch.active(); if (s) perch.move(s.id, 'sidebar'); })),
    vscode.commands.registerCommand('perch.moveAllToEditor', moves(() => perch.moveAll('editor'))),
    vscode.commands.registerCommand('perch.moveAllToSidebar', moves(() => perch.moveAll('sidebar'))),
    vscode.commands.registerCommand('perch.refreshModels', thereOr('refreshModels', () => perch.loadCatalogs(true))),
    vscode.commands.registerCommand('perch.meter.refresh', thereOr('meterRefresh', () => perch.meter.poll())),
    vscode.commands.registerCommand('perch.meter.login', thereOr('meterLogin', () => perch.meterLogin(perch.active()))),
    vscode.commands.registerCommand('perch.voice.setup', async () => { const r = await perch.voice.prepare(true); if (r === 'already') vscode.window.showInformationMessage('Perch: voice input is already set up here.'); else if (r) vscode.window.showInformationMessage('Perch: voice input is ready.'); }),
    vscode.commands.registerCommand('perch.voice.toggle', thereOr('voice', () => { const s = perch.active(); if (s) perch.voice.start(s.id); })),
    vscode.commands.registerCommand('perch.voice.cancel', thereOr('voiceCancel', () => perch.voice.cancel())),
    vscode.commands.registerCommand('perch.voice.unload', () => perch.voice.unload()),
    // the Repos part's Permissions page reads and sets a workspace's switches here
    vscode.commands.registerCommand('perch.permissions.get', (path) => typeof path === 'string' ? perch.permissions.view(path) : null),
    vscode.commands.registerCommand('perch.permissions.set', async (a) => {
      const { path, row, value } = a || {};
      if (typeof path !== 'string' || typeof value !== 'boolean' || (row !== 'all' && !PERMISSION_ROWS.some(r => r.id === row))) return null;
      await perch.permissions.set(path, row, value);
      perch.permissionsTab.refresh();
      return perch.permissions.view(path);
    }),
    // a checked-out copy's switches (value null: Back to its workspace's), and the central ones (note 710)
    vscode.commands.registerCommand('perch.permissions.getCopy', (path) => typeof path === 'string' ? perch.permissions.copyView(path) : null),
    vscode.commands.registerCommand('perch.permissions.setCopy', async (a) => {
      const { path, row, value } = a || {};
      if (typeof path !== 'string' || (value !== null && typeof value !== 'boolean') || (row !== 'all' && !FOLDER_PERMISSION_ROWS.includes(row))) return null;
      await perch.permissions.setCopy(path, row, value);
      perch.permissionsTab.refresh();
      return perch.permissions.copyView(path);
    }),
    // of the chat with the id `of` here, whatever is in front; else for the tab in front
    vscode.commands.registerCommand('perch.permissions.open', (of) => { const sid = typeof of === 'string' ? of : undefined; return !sid && there('permissions', of) ? undefined : perch.permissionsTab.open(sid); }),
    vscode.commands.registerCommand('perch.permissions.getCentral', () => perch.permissions.centralView()),
    vscode.commands.registerCommand('perch.permissions.setCentral', async (a) => {
      const { row, value } = a || {};
      if (typeof value !== 'boolean' || (row !== 'all' && !CENTRAL_PERMISSION_ROWS.includes(row))) return null;
      await perch.permissions.setCentral(row, value);
      perch.permissionsTab.refresh();
      return perch.permissions.centralView();
    }),
    vscode.commands.registerCommand('perch.codebaseIndex.toggle', () => perch.toggleSearch()),
    vscode.commands.registerCommand('perch.codebaseIndex.pause', () => perch.searchBar.toggle()),
    vscode.commands.registerCommand('perch.codebaseIndex.install', () => perch.installSearch()),
    // the Repos part's (note 241): a workspace's switch, a copy's, and a build now. Each answers null to a bad argument
    vscode.commands.registerCommand('perch.codebaseIndex.get', (p) => perch.workspaceSwitch(p)),
    vscode.commands.registerCommand('perch.codebaseIndex.set', (a) => {
      const { path: p, value } = a || {};
      if (typeof p !== 'string' || !p || typeof value !== 'boolean') return null;
      perch.switches.setWorkspace(p, value);
      return perch.workspaceSwitch(p);
    }),
    vscode.commands.registerCommand('perch.codebaseIndex.getCopy', (p) => perch.copySwitch(p)),
    vscode.commands.registerCommand('perch.codebaseIndex.setCopy', (a) => {
      const { path: p, value } = a || {};
      if (typeof p !== 'string' || !p || (typeof value !== 'boolean' && value !== null)) return null;
      perch.writeCopy(p, value, false);
      return perch.copySwitch(p);
    }),
    vscode.commands.registerCommand('perch.codebaseIndex.build', async (p) => {
      if (typeof p !== 'string' || !p) return null;
      const r = await perch.codeIndex.check([copyOf(p).path]);
      if (r) return { ok: true };
      await perch.serviceTick();   // none answered: this window starts it
      return { ok: false };
    }),
    vscode.commands.registerCommand('perch.clearSecretExceptions', () => perch.clearSecretExceptions()),
    vscode.commands.registerCommand('perch.removeSecretExceptions', () => perch.removeSecretExceptions()),
    vscode.commands.registerCommand('perch.secretCheck.offForFolder', thereOr('secretCheckOff', () => perch.secretFolder(false))),
    vscode.commands.registerCommand('perch.secretCheck.onForFolder', thereOr('secretCheckOn', () => perch.secretFolder(true))),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agents.codebaseIndex')) perch.searchChanged(); if (e.affectsConfiguration('agents.secretCheck')) perch.secretChanged(); if (e.affectsConfiguration('agents.topic')) perch.topicChanged(); else if (RULE_SECTIONS.some((k) => e.affectsConfiguration(k))) perch.sendRules(); if (e.affectsConfiguration('agents.trimTranscripts')) perch.sendTrim(); if (e.affectsConfiguration('agenticWorks.agents')) perch.syncTabButtons(); if (e.affectsConfiguration('agents.otherWindows')) perch.syncOthers(); if (e.affectsConfiguration('agents.todoAlerts')) perch.sendTodo(); if (['agents.todoAlerts', 'agents.todoOffers'].some((k) => e.affectsConfiguration(k))) perch.sendTabs(); }),
    ...(vscode.workspace.onDidChangeWorkspaceFolders ? [vscode.workspace.onDidChangeWorkspaceFolders(() => { perch.searchChanged(); perch.secretChanged(); })] : []),   // a folder added or removed: the search covers it, or not, from each tab's next process; a tab's secret check may now be its folder's
    { dispose: () => perch.dispose() },
  );
  perch.syncTabButtons();
  perch.start();
  perch.syncOthers();
  perch.secretFiles();
  perch.moveInstalls();   // not awaited: it never throws, and an install takes minutes
  // the values the other parts' copies hide (note 721): held in this window's memory and served on its socket, to the
  // output check and to aw-secret (its shim in global storage), offered to the parts as secretValues. Standalone Perch
  // has no parts writing copies, so it runs none of it
  if (context.services) {
    const exceptions = () => { const { ignore, allowed } = perch.secretConfig(); return { ignore, allowed }; };
    const values = startSecretValues({
      globalStorage: context.globalStorageUri && context.globalStorageUri.fsPath,   // none: no shim (startSecretValues)
      extensionPath: context.extensionPath || require('path').join(__dirname, '..'),
      execPath: process.execPath,
      exceptions,
      ask: (q) => perch.askSecretUse(q),
    });
    values.ready.catch((e) => perch.trace(`secret values: ${(e && e.message) || e}`));
    secretValues = values;
    // terminals get the window's pid too, for aw-mcp-filter (note 722): not kept across restarts, as a pid goes stale
    const envs = context.environmentVariableCollection;
    if (process.platform !== 'win32' && envs) { envs.persistent = false; envs.replace('AW_SECRET_WINDOW', String(process.pid)); }
    context.subscriptions.push({ dispose: () => values.dispose() });
    context.subscriptions.push(context.services.offer('secretValues', values.service));
    // for the button of an item's chat (note 224); the icon goes and comes with Claude Code too, and until a message has
    // gone on a Claude profile it goes by the default backend's setting (firstWay)
    context.subscriptions.push(context.services.offer('newChatIcon', perch.newChatIcon.service));
    if (vscode.extensions && vscode.extensions.onDidChange) context.subscriptions.push(vscode.extensions.onDidChange(() => perch.newChatIcon.look()));
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agents.claude.defaultBackend')) perch.newChatIcon.look(); }));
    perch.followSignIns(context.services.use('signIns'));   // the Sessions tab's switch (note 140)
  }
  perch.syncGatewayContext();
  perch.syncConnectionsContext();   // perch.connectionsPage from the start: Agentic Works registers its command before its parts start
  perch.syncSessionContext();   // perch.sessionOpen from the start: the tabs restored count   // perch.gateway and perch.gatewayReady from the start: the walkthrough's gateway step is done when a gateway already is
  // an installer's first start: after the wait for restored tabs, so a tab VS Code brings back counts as open
  perch.firstStartTimer = setTimeout(() => { perch.firstStartTimer = null; perch.firstStart().catch((e) => perch.trace(`first start: ${(e && e.message) || e}`)).then(() => perch.settle()); }, RESTORE_GRACE_MS);
  if (perch.firstStartTimer.unref) perch.firstStartTimer.unref();
  // the Jira part's link rules: now; again 2, 5, 15 and 45 s on, as the Jira part, starting with this window, signs in and
  // checks Confluence (note 411); then every few minutes, as it learns of more (and as a page comes into view)
  perch.refreshLinkRules();
  perch.linkSoon = ASK_SOON_MS.map((ms) => { const t = setTimeout(() => perch.refreshLinkRules(), ms); if (t.unref) t.unref(); return t; });
  perch.linkTimer = setInterval(() => perch.refreshLinkRules(), ASK_EVERY_MS);
  if (perch.linkTimer.unref) perch.linkTimer.unref();
  perch.stopTidying = tidyDaily(claudeProjectsDir, claudeKnows);   // what was trimmed off transcripts (note 280), zipped, and deleted once its session is
  // Agentic Works Audio, installed where only Perch Audio, the extension it replaces, answers: once, a while after the
  // window starts (note 260)
  perch.voice.bringInLater();
  current = perch;
  return perch;   // exposed for tests
}

let current = null;   // the PerchView of this activation, which confirmStop looks at
let secretValues = null;   // this activation's secret values (note 721), with its server, under Agentic Works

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
  if (secretValues) secretValues.dispose();   // the server closed, the values let go (also done with the subscriptions)
  current = null; secretValues = null;
  lastFile = null; front = null; frontFile = null; frontLabel = null; shownFile = null;
}

// the side bar's view at a start (note 101): the view tells Agentic Works when it shows or hides
const { toldSideBar } = require('./sideBarTell');

module.exports = { activate, deactivate, confirmStop };
