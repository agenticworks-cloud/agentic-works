'use strict';
// The host side of the profile panel's modes (note 230), in Connect Claude's panel (src/connectClaude.js, state.add):
// Add a Profile, and Change…, one profile's own form (state.add.edit). PerchView keeps the entry points (addProfile, and
// connectMessage's case for the modes); each function here is given the window's PerchView (`view`).

const P = require('./profiles');
const PI = require('./profileIcons');
const G = require('./profileGroups');
const Gateway = require('./gateway');
const Connections = require('./claudeConnections');
const { checkKey, checkAnthropicKey, checkOpenaiKey } = require('./gatewayCheck');
const { profileReady } = require('./profileLaunch');
const { isDefaultFolder, folderFor, accountEmail, PROFILE_ROOT } = require('./profileFolder');
const { landedAccount, judge, isEmail, setAccount, accountEntry } = require('./profileAccounts');

/** The section of the panel's page a message (or a profile) is about: its way's, Codex's Bedrock apart from Claude's. */
const addSection = (msg) => (msg.vendor === 'codex' && msg.way === 'bedrock' ? 'codexBedrock' : String(msg.way || ''));

/**
 * Whether a profile has a Change… (R54, note 230): every one the user added, for its name and icon. The company's has
 * Connect Claude's own form, which sets its key.
 */
const editable = (p) => !!p && !p.company;

/**
 * Whether Change… shows a profile's way as a line in place of a form: a Claude sign-in, ChatGPT, or the walkthrough's
 * (the first marked, as the Connections page's rows pick it), whose way is changed with Connect Claude.
 */
const isWalkthrough = (p, list) => !!p && (P.walkthroughOf(list) || {}).id === p.id;
const lineForm = (p, list) => (p.vendor === 'claude' && p.way === 'signIn') || (p.vendor === 'codex' && p.way === 'chatgpt') || isWalkthrough(p, list);

/** The section of Change…'s page for profile `p`: 'line' for a line form, else its way's. */
const editSection = (p, list) => (lineForm(p, list) ? 'line' : addSection(p));

/** What Codex's Bedrock says with no AWS credentials on the machine, Save anyway beside it. */
const noAwsText = () => `No AWS credentials were found on ${require('os').hostname()}: no ~/.aws credentials or profile, no AWS_* variables. Set them up, or save it anyway.`;

/**
 * How one of the panel's modes answers a message: `say` posts, unless the panel has closed or turned to another mode
 * (another Add, Change…, Connect Claude's own) since the message came, as its page would show the answer under another
 * form's ways (Minor 3); a check that answers then is dropped altogether (`gone`). `verdict` says one under section `at`.
 */
function talk(ctx, post, at) {
  const mode = ctx.add, gone = () => !!ctx.closed || ctx.add !== mode;
  const say = (m) => { if (!gone()) post(m); };
  return { gone, say, verdict: (text, ok = false, canForce = false) => say({ type: 'verdict', way: at, text, ok, canForce }) };
}

/** `post`, with `more` behind each text: what a sign-in's answers go on to say of a label that couldn't be kept. */
const noting = (post, more) => (m) => post(more && m.text ? { ...m, text: m.text + more } : m);

/**
 * Keeps the label `typed` in the form for profile `p` (note 232), when it isn't the one it has, by the file as it is
 * now. '' when there is nothing to keep, as with no `typed`, or it is kept; else why not, without its last full stop.
 */
function keepLabel(view, p, typed) {
  if (typeof typed !== 'string' || !G.canLabel(p)) return '';
  const groups = view.profileGroups;
  groups.readLabels();
  if (G.cleanLabel(typed) === G.cleanLabel(groups.kept.labels[p.id])) return '';
  const failed = groups.setLabel(p.id, typed);
  if (!failed) return '';
  const why = failed.reason.replace(/\.$/, '');
  view.trace(`profiles: ${p.id}: its label could not be kept: ${why}`);
  return why;
}

/**
 * A profile just added from tab `from`'s pill, and connected: that tab moves to it as if picked there (R46). Within its
 * vendor, setProfile (a busy tab moves after its turn); to the other vendor, the footer's switch, on the profile with
 * the model last used there (model null, R30, R31). A tab working on a turn can't switch vendor: it stays, and says
 * so. No tab, or one closed since, or a profile removed since (another window, during a sign-in's wait, Minor 2):
 * nothing moves. `ui` is the window it was asked from (asks.js), where another one shows that tab. What a wait or a
 * move gives back comes to the page where the profile was added (Session.at), as with one picked there.
 */
function moveToAdded(view, from, p, ui) {
  const s = from ? view.get(from) : null;
  if (!s || !p) return;
  const now = view.profileOf(p.id);
  if (!now) { view.trace(`profiles: ${p.id} is no longer listed, so tab ${s.id.slice(0, 8)} stays where it is`); return; }
  if (s.kind === now.vendor) { s.at((ui && ui.key) || null, () => s.setProfile(now.id)); return; }
  if (s.busy || s.pending.size) { s.post({ kind: 'note', text: `${now.name} is added. This tab is working, so it stays where it is: pick ${now.name} in the footer once the turn has ended.` }); return; }
  view.continueIn(now.vendor, { sid: s.id, model: null, profile: now.id }, ui).catch((e) => view.trace(`profiles: tab ${s.id.slice(0, 8)} could not go on to ${now.name}: ${(e && e.message) || e}`));
}

/**
 * What the panel's page is told in add mode (connectClaude.js, state.add): the names taken (Change…: but the profile's
 * own); whether ChatGPT's sign-in may be added (no profile has it) and whether ~/.codex holds a login Codex takes; the
 * account whose login ~/.claude holds, or ''; whether ~/.claude is free (no profile signs in there); and whether a
 * sign-in can have a folder of its own, which Windows doesn't get. With Change… (ctx.add.edit), the profile (editState).
 */
function addState(view, ctx) {
  const list = view.profiles.list, home = require('os').homedir();
  const editing = ctx && ctx.add && ctx.add.edit ? ctx.add.edit : '';
  let login = null;
  try { login = view.meter.credentialsOf(); } catch (_) { /* none to be read */ }
  const state = {
    names: list.profiles.filter((p) => p.id !== editing).map((p) => p.name),
    chatgpt: !list.profiles.some((p) => p.vendor === 'codex' && p.way === 'chatgpt'),
    codexLogin: view.profileCtx().codexLoggedIn(),
    // a login there when it reads, or when ~/.claude.json names its account: on macOS the read fails while the Keychain
    // is locked or slow to answer, and a Sign In there would then replace that login (Important 1)
    claudeLogin: accountEmail('~/.claude', home) || (login ? 'a Claude account' : ''),
    claudeDirFree: !list.profiles.some((p) => p.vendor === 'claude' && p.way === 'signIn' && isDefaultFolder(p.folder || '~/.claude', home)),
    ownFolders: process.platform !== 'win32',
    // the profile a refusal's Sign In in a Private Window is offered for, while it stands in this form (signInOver)
    privateRetry: (ctx && ctx.privateRetry) || '',
    // a sign-in yet to be added can have a label; with Change…, the profile says (editState)
    ...(editing ? {} : { label: '' }),
  };
  if (editing) {
    state.edit = editState(view, editing);
    const p = view.profileOf(editing);
    if (p) Object.assign(state, { icons: view.iconTiles(p, ctx.panel.webview), icon: view.profileIcon(p) });
  }
  return state;
}

/**
 * What Change… shows of profile `id` (state.add.edit): its name, vendor, way and section, and its form's values: a
 * gateway's address and model names, and whether a key is saved (keySet), never the key; a line form's words (line). A Bedrock profile's AWS
 * profile and region go as Bedrock's form state (PerchView.connectState). One no longer listed: `gone`.
 */
function editState(view, id) {
  const p = view.profileOf(id);
  if (!p) return { id, gone: true };
  const ctx = view.profileCtx(), out = { id, name: p.name, vendor: p.vendor, way: p.way, section: editSection(p, view.profiles.list) };
  if (G.canLabel(p)) out.label = G.cleanLabel(view.profileGroups.kept.labels[id]);
  if (out.section === 'line') {
    const account = p.vendor === 'claude' && p.way === 'signIn' ? view.accountOf(id) : null;
    out.line = isWalkthrough(p, view.profiles.list) ? 'Its way is changed with Connect Claude, on its row.'
      : p.vendor === 'codex' ? 'ChatGPT sign-in.'
        : `Claude sign-in${account ? `, as ${account.email}` : ''}. To sign in as another account, remove the profile and add it again.`;
  } else if (p.way === 'gateway') {
    const f = Gateway.formState(ctx.gateway(p.gatewayFile));
    Object.assign(out, { baseUrl: f.baseUrl, models: f.models, keySet: f.tokenSet });
  } else if (p.way === 'apiKey' || p.way === 'openaiKey') out.keySet = !!(p.keyFile && ctx.readKey(p.keyFile));
  return out;
}

/**
 * Add a Profile's Check and save, or a sign-in's Sign In… (connectClaude.js's addProfile: a name and a way, with its
 * fields); Change…'s, on the profile the panel was opened for (editFromPanel). A message from a page drawn for the
 * other mode, before the panel turned, is not this mode's. Saved once its check passes, or, for a sign-in, as Sign In…
 * is pressed; a check that answers after the panel has closed, or turned to another mode, saves nothing (design 230,
 * Adding a profile; Minor 3). A key or a gateway goes in a file of the profile's own, ~/.config/agentic-works/profiles/
 * <id>/, which it made (`made`); a Claude sign-in runs from ~/.claude while no profile does and it holds no login,
 * else from a folder of its own. Once connected, the profile takes the tab the panel was asked from (moveToAdded): a
 * sign-in as its login lands, ChatGPT once logged in, any other as its check passes; one saved unchecked (Save anyway)
 * takes no tab until it is picked (R46, R50). Where another window asked for it, the tab is that window's to move
 * (ctx.asked). No key goes to the page or the output.
 */
async function addFromPanel(view, msg, ctx, post) {
  if (String(msg.edit || '') !== String(ctx.add.edit || '')) return;
  // another Add pressed in the form: a refusal's Sign In in a Private Window goes with that refusal (signInOver)
  ctx.privateRetry = null;
  if (ctx.add.edit) { await editFromPanel(view, msg, ctx, post); return; }
  const vendor = msg.vendor === 'codex' ? 'codex' : 'claude', way = String(msg.way || ''), at = addSection(msg);
  if (!P.WAYS[vendor].includes(way)) return;
  let unkept = '';   // behind what is said of a sign-in from here on: that its label couldn't be kept
  const { gone, say, verdict } = talk(ctx, (m) => noting(post, unkept)(m), at);
  const name = String(msg.name == null ? '' : msg.name).trim();
  const wrong = P.nameError(view.profiles.list, name);   // the page checks it first; another window may have taken it since
  if (wrong) { say({ type: 'verdict', way: 'name', text: wrong, ok: false, canForce: false }); return; }
  // the tab, or the window, Add was asked from: as Add started, though the panel turns meanwhile
  const home = require('os').homedir(), id = P.newProfileId(), asker = { from: ctx.add.from, asked: ctx.asked };
  const own = (file) => `${PROFILE_ROOT}/${id}/${file}`;   // a file of the profile's own, as the list keeps it
  // saved, the panel told the new list, and the profile's own file, written for it, gone again if it can't be saved
  const save = (fields, file) => {
    let made = null;
    const ok = view.updateProfiles((l) => { const r = P.addProfile(l, Object.assign({ name, vendor, way }, fields), { id }); made = r.profile; return r.list; }, `adding ${name}`);
    if (!ok) {
      if (file) removeAddedFile(file);
      verdict(`${name} could not be saved: ${String(view.profilesError || 'the profiles file could not be written').replace(/\.$/, '')}.`);
      return null;
    }
    view.trace(`profiles: ${made.id} added, ${made.vendor} on ${made.way}`);
    say({ type: 'state', state: view.connectState(ctx) });
    return made;
  };
  // a sign-in's account kept for profile `p` just saved; one that can't be kept undoes the save, as a key file's is
  // removed with it, and says so
  const keepAccount = (p, entry) => {
    try { setAccount(view.accountsFile(), p.id, entry); return true; } catch (e) {
      const why = String((e && e.message) || e).replace(/\.$/, '');
      view.trace(`profiles: ${p.id}: its account could not be kept: ${why}`);
      const undone = view.updateProfiles((l) => P.removeProfile(l, p.id).list, `undoing ${name}`);
      say({ type: 'state', state: view.connectState(ctx) });
      verdict(undone ? `${name} could not be saved: its account email could not be kept: ${why}.`
        : `${name} is saved, but its account email could not be kept (${why}), and it could not be taken off the list again. Remove it, then add it again.`);
      return false;
    }
  };
  const added = announce(view, say, at, asker, name);
  // a sign-in's label, kept once it is saved, with its account: a sign-in can take long, or never land. One that
  // can't be kept undoes nothing
  const keepNewLabel = (p) => {
    const why = keepLabel(view, p, msg.label);
    if (!why) return;
    unkept = ` Its label could not be kept: ${why}.`;
    (ctx.unkept || (ctx.unkept = new Map())).set(p.id, unkept);   // for its Sign In in a Private Window too
  };
  switch (`${vendor}:${way}`) {
    case 'claude:apiKey': case 'codex:openaiKey': {
      const key = String(msg.key || '').trim();   // a key pasted with spaces or a newline: trimmed before the check and the save
      if (!key) { verdict('A key is needed.'); return; }
      const check = vendor === 'claude' ? await checkAnthropicKey(key) : await checkOpenaiKey(key);
      if (gone()) return;
      if (check.verdict !== 'works') { verdict(check.text); return; }
      const keyFile = own(vendor === 'claude' ? 'anthropic-key' : 'openai-key'), file = Gateway.expandHome(keyFile, home);
      Gateway.writeSecretFile(file, key);
      const p = save({ keyFile, made: { keyFile: true } }, file);
      if (p) added(p, `Added ${name}.`);
      return;
    }
    case 'claude:gateway': {
      const baseUrl = String(msg.baseUrl || '').trim(), key = String(msg.key || '').trim(), models = Gateway.formModels(msg.models);
      const bad = Gateway.checkForm({ baseUrl, token: key, keepToken: false });
      if (bad) { verdict(bad); return; }
      let check = null;
      if (!msg.force) {   // Save anyway, offered on an unexpected answer only, saves it unchecked
        check = await checkKey({ baseUrls: [baseUrl], key, style: 'gateway' });
        if (gone()) return;
        if (check.verdict !== 'works') { verdict(check.text, false, check.verdict === 'unexpected'); return; }
      }
      const gatewayFile = own('gateway.env'), file = Gateway.expandHome(gatewayFile, home);
      const gw = Gateway.saveGateway(file, { baseUrl, token: key, models });
      const p = save({ gatewayFile, made: { gatewayFile: true } }, file);
      if (!p) return;
      // just checked: its key isn't asked about again, and its models are the menu's at once
      if (check && gw.ok) { view.keyChecked(gw); view.seedGatewayModels(gw, check.models); }
      added(p, check ? `Added ${name}.` : `Added ${name}, unchecked.`, !!check);
      return;
    }
    case 'claude:bedrock': {   // Connect Claude's form and check (Connections.checkBedrockForm): no AWS CLI, Save anyway
      const b = await Connections.checkBedrockForm(msg, { run: view.runArgv });
      if (gone()) return;
      if (!b.save) { verdict(b.text, b.ok, b.canForce); return; }
      const p = save({ aws: { profile: b.profile, region: b.region } });
      if (p) added(p, b.forced ? `Added ${name}, unchecked.` : `Added ${name}.`, !b.forced);
      return;
    }
    case 'codex:bedrock': {   // Codex's Bedrock is the machine's settings for it (codexBedrock); its check, the one its turns wait on
      const ready = profileReady({ vendor, way }, view.profileCtx()).ok;
      if (!ready && !msg.force) { verdict(noAwsText(), false, true); return; }
      const p = save({});
      if (p) added(p, ready ? `Added ${name}.` : `Added ${name}, though no AWS credentials were found.`, ready);
      return;
    }
    case 'codex:chatgpt': {
      if (view.profiles.list.profiles.some((p) => p.vendor === 'codex' && p.way === 'chatgpt')) { verdict('Codex has one ChatGPT sign-in profile, and it is listed already.'); return; }
      const there = view.profileCtx().codexLoggedIn();   // ~/.codex's login, unless Codex has refused it
      if (!there && view.codexLoginRunning) { verdict('A Codex login is already waiting: finish it or close it, then press Log In again.'); return; }
      const p = save({});
      if (!p) return;
      if (there) { added(p, `Added ${name}, on this machine's ChatGPT login.`); return; }
      verdict(`Added ${name}. Log in to ChatGPT in the browser page that opened; this panel notes it when you are done.`, true);
      if (await view.codexLoginRun('Log In')) added(p, `${name} is logged in.`);
      else verdict(`The login didn't finish, so ${name} stays logged out. Log it in from a tab on it, or from the Connections page.`);
      return;
    }
    case 'claude:signIn': {
      const st = addState(view), useLogin = msg.useLogin === true;
      // Use This Login: ~/.claude's login, while no profile has ~/.claude. It opens nothing, so a sign-in waiting elsewhere
      // is no reason to refuse it
      if (useLogin) {
        if (!(st.claudeDirFree && st.claudeLogin)) { verdict('~/.claude has no login to use now. Press Sign In… instead.'); say({ type: 'state', state: view.connectState(ctx) }); return; }
        // the account ~/.claude holds, checked against the other profiles as a landed login is (rule 2, note 230)
        // nothing is signed in or saved, so the refusal names no sign-in
        const landed = landedAccount('~/.claude', home);
        if (landed) {
          const v = judge({ want: null, landed, others: view.otherAccounts('') });
          if (!v.ok) { verdict(`~/.claude is signed in as ${landed.email}, ${v.other ? `which ${v.other} already uses` : 'another profile\'s account'}, so it can't be added as ${name}.`); return; }
        }
        const p = save({ folder: '~/.claude' });
        // passed: its account kept, as a passing sign-in's is; with none named, it is taken at its first reading
        if (!p || (landed && !keepAccount(p, accountEntry(landed)))) return;
        keepNewLabel(p);
        added(p, `Added ${name}, signed in as ${st.claudeLogin}.`);
        return;
      }
      // Sign In…: the account it is for, as typed, trimmed (note 230)
      const account = String(msg.account == null ? '' : msg.account).trim();
      if (!account) { verdict('An account email is needed.'); return; }
      if (!isEmail(account)) { verdict('That doesn\'t look like an email.'); return; }
      // one sign-in waits at a time, in its terminal or still asking where its page opens: another meanwhile is said,
      // and nothing is saved
      if (view.meter.busy()) { view.meter.showSignIn(); verdict(view.meter.otherWaiting('Sign In…')); return; }
      // ~/.claude while no profile has it and it holds no login; else a folder of its own, so that ~/.claude's login is
      // never replaced
      const inHome = st.claudeDirFree && !st.claudeLogin;
      if (!inHome && !st.ownFolders) {
        if (st.claudeDirFree) { verdict(`~/.claude is signed in as ${st.claudeLogin}, and a sign-in in a folder of its own isn't offered on Windows. Press Use This Login to add that login.`); say({ type: 'state', state: view.connectState(ctx) }); return; }
        verdict('~/.claude is another profile\'s, and a sign-in in a folder of its own isn\'t offered on Windows.');
        return;
      }
      const folder = inHome ? '~/.claude' : Gateway.tildePath(folderFor(id, home), home);
      const p = save(inHome ? { folder } : { folder, made: { folder: true } });
      if (!p || !keepAccount(p, { email: account })) return;   // kept before its sign-in opens, which is given it
      keepNewLabel(p);
      verdict(`Added ${name}. Sign in ${view.meter.signInWhere()}; this panel notes it when you are done.`, true);
      const landed = await view.profileSignIn(p.id, { quiet: true });   // its folder made, then Claude Code's sign-in there (R13); a refusal said here, not as a warning too
      await signInOver(view, p, landed, ctx, { gone, say, verdict, added });
      return;
    }
    default:
  }
}

/**
 * How the panel says profile `p` is added (`added(p, text, checked)`), under section `at`: the tab Add was asked from
 * (`from`) moved to it, or the window that asked (`asked`, a waiter) told of it. Saved unchecked (`checked` false), no
 * tab moves, and the panel says so (R50), by the name it was added as (`name`).
 */
function announce(view, say, at, { from, asked }, name) {
  return (p, text, checked = true) => {
    say({ type: 'added', way: at, text: checked || !(from || asked) ? text : `${text} The tab it was added from stays where it is until ${name} is picked in its footer.` });
    if (!checked) return;
    if (asked) asked.added(p.id); else moveToAdded(view, from, p);
  };
}

/**
 * Another window's wait for the profile the panel is to add for a tab there (note 225). `answer` gets its id once it is
 * connected, or undefined once none can come: the panel has closed, or turned to something else (gone), and nothing
 * begun for it is under way (during). Only the first answer counts.
 */
function waiter(answer) {
  let going = 0, left = false;
  const look = () => { if (left && !going) answer(undefined); };
  return {
    added: answer,
    gone() { left = true; look(); },
    async during(work) {
      going++;
      try { await work; } finally { going--; look(); }
    },
  };
}

/**
 * What the panel says once its sign-in of profile `p` is over, `landed` as profileSignIn resolved: signed in, it is
 * added (`added`); refused, the sentence, with Sign In in a Private Window where a private window can be opened here
 * (note 230, "Where a sign-in opens"), for this profile alone (ctx.privateRetry); else why it stays signed out, in
 * Claude Code's own words when it refused the code of a sign-in in a browser window (meter.endedText).
 */
async function signInOver(view, p, landed, ctx, { gone, say, verdict, added }) {
  if (landed) { const who = accountEmail(p.folder, require('os').homedir()); added(p, who ? `${p.name} is signed in as ${who}.` : `${p.name} is signed in.`); return; }
  const refused = landed === false && view.signInVerdict(p.id);   // its account refused, or not read in time (note 230)
  if (refused && !view.signInUnconfirmed(p.id) && await view.meter.privateOffered()) {
    if (gone()) return;   // offered only where it is shown: a panel turned to another form meanwhile shows none
    ctx.privateRetry = p.id;
    say({ type: 'verdict', way: 'signIn', text: refused, ok: false, canForce: false, privateRetry: p.id });
    return;
  }
  const why = landed === false ? view.meter.endedText(view.signInFolder(p)) : '';
  verdict(refused ? refused : why ? `${/[.!?]$/.test(why) ? why : `${why}.`} ${p.name} stays signed out: sign it in from a tab on it, or from the Connections page.`
    : landed === false ? `The sign-in didn't finish, so ${p.name} stays signed out. Sign it in from a tab on it, or from the Connections page.`
      : `${p.name} is saved, signed out: no sign-in could be opened here. Sign it in from a tab on it, or from the Connections page.`);
}

/**
 * The Add panel's Sign In in a Private Window, pressed under a refusal that offered it (signInOver): that profile's
 * sign-in again, its page in a private window, said as Sign In…'s is. For the profile it was offered for, once, in the
 * form it was offered in (the panel turned to another drops it).
 */
async function privateSignIn(view, msg, ctx, post) {
  const id = String(msg.id || '');
  if (!id || id !== ctx.privateRetry) return;
  const { gone, say, verdict } = talk(ctx, noting(post, ctx.unkept && ctx.unkept.get(id)), 'signIn');
  const p = view.profileOf(id);
  if (!p) { ctx.privateRetry = null; verdict('This profile is no longer listed: it was removed, in another window say.'); return; }
  // one sign-in waits at a time (MeterHost.busy): said, and offered again for when that one is over
  if (view.meter.busy()) {
    view.meter.showSignIn();
    say({ type: 'verdict', way: 'signIn', text: view.meter.otherWaiting('Sign In in a Private Window'), ok: false, canForce: false, privateRetry: id });
    return;
  }
  ctx.privateRetry = null;
  const added = announce(view, say, 'signIn', { from: ctx.add.from, asked: ctx.asked }, p.name);
  verdict('Sign in in the terminal that opened; this panel notes it when you are done.', true);
  const landed = await view.profileSignIn(id, { quiet: true, privateWindow: true });
  await signInOver(view, p, landed, ctx, { gone, say, verdict, added });
}

/**
 * Change… (R12, R54): the panel's profile (ctx.add.edit), its name, its icon and its way's form; its way stays. A Save
 * that changes only the name or the icon, and any Save of a line form (a sign-in's, ChatGPT's, the walkthrough's),
 * keeps them at once, checking nothing and restarting nothing, as Rename does (call 29). One that changes the way's
 * settings (settingsChange), or nothing at all, is checked as Add checks it, then saved over the profile. A key left
 * empty keeps the one saved, which is checked again; a key typed goes in the profile's key file (one of its own, made,
 * when it has none). A gateway's file is written as the gateway form writes the window's, and seen to as that form's
 * save is (keyChecked, its models, the window's contexts when it is the window's file). An icon picked in the panel is
 * kept after the list, once that is written, and only then (keepProfileIcon); when it can't be, the rest stays saved
 * and the panel says why. So is a label typed in its box (keepLabel). The tabs on the profile take a change of its
 * settings from their next message (tabsFollow). The company's profile has Connect Claude's own form (editable); nor
 * has a profile removed meanwhile, which is said.
 */
async function editFromPanel(view, msg, ctx, post) {
  const id = ctx.add.edit, was = view.profileOf(id), list = view.profiles.list;
  const at = was ? editSection(was, list) : addSection(msg);
  const { gone, say, verdict } = talk(ctx, post, at);
  const nameVerdict = (text) => say({ type: 'verdict', way: 'name', text, ok: false, canForce: false });
  if (!was) { nameVerdict('This profile is no longer listed: it was removed, in another window say.'); say({ type: 'state', state: view.connectState(ctx) }); return; }
  if (!editable(was) || msg.vendor !== was.vendor || msg.way !== was.way) return;   // its way stays: a form for another is no page's of this mode
  const name = String(msg.name == null ? '' : msg.name).trim();
  const wrong = P.nameError(view.profiles.list, name, id);   // its own name isn't taken from it
  if (wrong) { nameVerdict(wrong); return; }
  const home = require('os').homedir(), pctx = view.profileCtx();
  // the icon picked in the panel, one this install knows, offered here or not; with none, the profile's stays as it is
  const icon = PI.icons().includes(msg.icon) ? msg.icon : null;
  // the profile changed, on the list as it is now; a file written for the change put back as it was when the list
  // can't be written (undo)
  const change = (fields, undo) => {
    const ok = view.updateProfiles((l) => P.changeProfile(l, id, Object.assign({ name }, fields)), `changing ${was.name}`);
    if (!ok) {
      if (undo) undo();
      verdict(`${name} could not be saved: ${String(view.profilesError || 'the profiles file could not be written').replace(/\.$/, '')}.`);
      return null;
    }
    const p = view.profileOf(id);
    view.trace(`profiles: ${id} changed, ${p.vendor} on ${p.way}`);
    view.profileChecked(p, profileReady(p, view.profileCtx()));   // the pill's warning, as the profile is now
    return p;
  };
  // the icon picked and the label kept, after the list; then the panel told the profile as it is now, and the text,
  // with why either couldn't be kept; the tabs on it take what their processes start with from their next message;
  // the footers now
  const changed = (p, text, launch) => {
    const unkept = [['icon', icon ? view.keepProfileIcon(p, icon) : null], ['label', keepLabel(view, p, msg.label)]];
    say({ type: 'state', state: view.connectState(ctx) });
    let said = text;
    for (const [what, why] of unkept) if (why) said = said === `Saved ${name}.` ? `Saved ${name}, but its ${what} could not be kept: ${why}.` : `${said} Its ${what} could not be kept: ${why}.`;
    say({ type: 'added', way: at, text: said });
    if (launch) tabsFollow(view, p);
    view.sendTabs();
  };
  // a line form's Save, or one that changes only the name or the icon: kept at once, nothing checked (call 29)
  const iconChanged = !!icon && icon !== (view.keptIcon(id) || PI.wayIcon(was));
  if (lineForm(was, list) || (!settingsChange(view, was, msg) && (name !== was.name || iconChanged))) {
    const p = change({});
    if (p) changed(p, `Saved ${name}.`, false);
    return;
  }
  switch (`${was.vendor}:${was.way}`) {
    case 'claude:apiKey': case 'codex:openaiKey': {
      const saved = was.keyFile ? pctx.readKey(was.keyFile) : '', typed = String(msg.key || '').trim(), key = typed || saved;
      if (!key) { verdict('A key is needed.'); return; }
      const check = was.vendor === 'claude' ? await checkAnthropicKey(key) : await checkOpenaiKey(key);
      if (gone()) return;
      if (check.verdict !== 'works') { verdict(check.text); return; }
      if (!typed || typed === saved) { const p = change({}); if (p) changed(p, `Saved ${name}.`, false); return; }
      const keyFile = was.keyFile || `${PROFILE_ROOT}/${id}/${was.vendor === 'claude' ? 'anthropic-key' : 'openai-key'}`;
      const file = Gateway.expandHome(keyFile, home), undo = keepOld(file);
      Gateway.writeSecretFile(file, key);
      const p = change(was.keyFile ? {} : { keyFile, made: Object.assign({}, was.made, { keyFile: true }) }, undo);
      if (p) changed(p, `Saved ${name}.`, true);
      return;
    }
    case 'claude:gateway': {
      if (!was.gatewayFile) return;   // the company's profile alone runs on the window's file without naming it
      const file = Gateway.expandHome(was.gatewayFile, home), before = pctx.gateway(was.gatewayFile);
      const baseUrl = String(msg.baseUrl || '').trim(), typed = String(msg.key || '').trim(), models = Gateway.formModels(msg.models);
      const savedKey = Gateway.TOKEN_VARS.map((k) => before.vars[k]).find(Boolean) || '';
      const bad = Gateway.checkForm({ baseUrl, token: typed, keepToken: !!savedKey });
      if (bad) { verdict(bad); return; }
      let check = null;
      if (!msg.force) {   // Save anyway, offered on an unexpected answer only, saves it unchecked
        check = await checkKey({ baseUrls: [baseUrl], key: typed || savedKey, style: 'gateway' });
        if (gone()) return;
        if (check.verdict !== 'works') { verdict(check.text, false, check.verdict === 'unexpected'); return; }
      }
      const undo = keepOld(file);
      const gw = Gateway.saveGateway(file, { baseUrl, token: typed, models });
      const p = change({}, undo);
      if (!p) return;
      if (check && gw.ok) { view.keyChecked(gw); view.seedGatewayModels(gw, check.models); }
      view.keepGatewayLists();
      if (view.isWindowGatewayFile(file)) view.windowGatewaySaved(gw);
      changed(p, check ? `Saved ${name}.` : `Saved ${name}, unchecked.`, JSON.stringify(before.vars) !== JSON.stringify(gw.vars));
      return;
    }
    case 'claude:bedrock': {
      const b = await Connections.checkBedrockForm(msg, { run: view.runArgv });
      if (gone()) return;
      if (!b.save) { verdict(b.text, b.ok, b.canForce); return; }
      const aws = { profile: b.profile, region: b.region }, p = change({ aws });
      if (p) changed(p, b.forced ? `Saved ${name}, unchecked.` : `Saved ${name}.`, JSON.stringify(was.aws || null) !== JSON.stringify(aws));
      return;
    }
    case 'codex:bedrock': {   // the machine's settings for Codex: only the name is its own
      const ready = profileReady(was, pctx).ok;
      if (!ready && !msg.force) { verdict(noAwsText(), false, true); return; }
      const p = change({});
      if (p) changed(p, ready ? `Saved ${name}.` : `Saved ${name}, though no AWS credentials were found.`, false);
      return;
    }
    default:
  }
}

/**
 * Whether Change…'s form `msg` changes profile `was`'s way's settings, which are then checked (call 29): a key typed
 * that differs from the one saved (an Anthropic, an OpenAI or a gateway's key); a gateway's address that differs from
 * its file's, or a model name that differs from its file's, one emptied included; Bedrock's AWS profile or region as
 * its form reads them, against those it was filled with (PerchView.bedrockFormFor: the profile's own, else Connect
 * Claude's, else the default region), or a form that can't be read. Codex's Bedrock has none of its own.
 */
function settingsChange(view, was, msg) {
  const pctx = view.profileCtx(), typed = String(msg.key || '').trim();
  switch (`${was.vendor}:${was.way}`) {
    case 'claude:apiKey': case 'codex:openaiKey': return !!typed && typed !== (was.keyFile ? pctx.readKey(was.keyFile) : '');
    case 'claude:gateway': {
      const gw = pctx.gateway(was.gatewayFile), f = Gateway.formState(gw), models = Gateway.formModels(msg.models);
      const savedKey = Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '';
      return (!!typed && typed !== savedKey) || String(msg.baseUrl || '').trim() !== f.baseUrl
        || Gateway.MODEL_VARS.some((k) => k in models && models[k].trim() !== f.models[k]);   // as saveGateway writes them
    }
    case 'claude:bedrock': {   // as connectState fills the form, so that a Save of it as filled changes nothing
      const b = Connections.bedrockForm(msg), filled = view.bedrockFormFor(was);
      return !!b.error || b.profile !== filled.profile || b.region !== filled.region;
    }
    default: return false;
  }
}

/**
 * A profile changed (Change…): the tabs on it take the change from their next message (R12). A Claude process keeps what
 * it started with (the gateway's address and key, the API key, Bedrock's profile and region) for as long as it runs, so
 * a Claude tab on the profile ends its process now, between turns, or after its turn, and its next message resumes the
 * session on the profile as it is, as a change of codebase search does (searchChanged); each says so. A Codex tab's next
 * turn is given its profile's key as it is then (Session.syncCodexLaunch). A gateway's file or a key's saved any other way
 * (Connect Claude, the gateway form, another window, by hand) is not told here: each tab on it sees the change as its
 * next message is sent (Session.gatewayChanged, keyChanged). A Claude profile's own model list, loaded with what it was
 * before, goes too (modelsFollow).
 */
function tabsFollow(view, p) {
  view.modelsFollow(p);
  for (const s of view.sessions) {
    if (s.kind !== 'claude' || s.profile !== p.id || !s.agent) continue;
    if (s.busy) {
      if (typeof s.restartWhenIdle !== 'string') s.restartWhenIdle = `${p.name} changed, so this tab restarts on it; the conversation continues, the prompt cache starts over.`;
      s.post({ kind: 'note', text: `${p.name} changed. This tab takes it up after the current turn.` });
    } else {
      s.restart();
      s.post({ kind: 'note', text: `${p.name} changed, so this tab takes it up from the next message; the conversation continues, the prompt cache starts over.` });
    }
  }
}

/** What `file` holds now, and how to put that back (a change that can't be saved): its text again, or no file. */
function keepOld(file) {
  let before = null;
  try { before = require('fs').readFileSync(file, 'utf8'); } catch (_) { /* none there */ }
  return () => {
    try { if (before === null) removeAddedFile(file); else Gateway.writeAtomic(file, before); } catch (_) { /* left as written */ }
  };
}

/** A file Add wrote for a profile that could not then be saved: removed, and its folder too when nothing else is in it. */
function removeAddedFile(file) {
  const fs = require('fs');
  try { fs.rmSync(file, { force: true }); fs.rmdirSync(require('path').dirname(file)); } catch (_) { /* left: a folder with something else in it */ }
}

module.exports = { addSection, editable, lineForm, editSection, addState, editState, addFromPanel, privateSignIn, editFromPanel, settingsChange, tabsFollow, removeAddedFile, moveToAdded, waiter };
