'use strict';
// The actions of a profile's row and of a group's box on Agentic Works' Connections page (notes 230, 232):
// perch.profileAction, and its Rename and Remove, and perch.groupAction. Rename's renameTo is the footer list's rename
// too, and moveTo the footer list's moves. PerchView keeps the entry points (profileAction, groupAction, and
// removingFolder, which a tab's send asks); each function here is given the window's PerchView (`view`).

const vscode = require('vscode');
const P = require('./profiles');
const Gateway = require('./gateway');
const { readProfilesFile } = require('./profileStore');
const { removeAccount } = require('./profileAccounts');
const PI = require('./profileIcons');
const { folderFor, removablePath, folderKind, unsettledEntries, sayNames, prepareFolder, removeFolder, removeOwnFiles, PROFILE_ROOT } = require('./profileFolder');

const LOGOUT_MS = 15000;   // Remove waits this long at most for a folder's sign-out (`claude auth logout`), then goes on
const ROW_ACTIONS = ['signIn', 'deviceCode', 'change', 'rename', 'remove', 'add'];   // what a profile's row asks of perch.profileAction
const GROUP_ACTIONS = ['rename', 'remove', 'due'];   // what a group's box asks of perch.groupAction (note 232)

/**
 * What a profile made for itself, where Agentic Works makes it (note 230), which Remove deletes: a sign-in's folder,
 * profiles/<id>/claude (`folder`, as listed, or null), and its key or gateway file in profiles/<id>/ (`files`). What it
 * names anywhere else is not its own, made or not (~/.claude, Connect Claude's key and gateway files, a list written by
 * hand): left as it is.
 */
function madeBy(p, home) {
  const path = require('path'), made = p.made && typeof p.made === 'object' ? p.made : {};
  const at = (f) => (typeof f === 'string' && f ? path.resolve(Gateway.expandHome(f, home)) : '');
  const own = path.join(Gateway.expandHome(PROFILE_ROOT, home), String(p.id));
  const folder = made.folder === true && p.vendor === 'claude' && p.way === 'signIn' && at(p.folder) === folderFor(p.id, home) ? p.folder : null;
  const files = ['keyFile', 'gatewayFile'].filter((f) => made[f] === true && at(p[f]) && path.dirname(at(p[f])) === own).map((f) => p[f]);
  return { folder, files };
}
/**
 * What Remove deletes, as its modal says it (Minor 2 compares them): what the profile made (madeBy), and how its folder
 * stands (folderKind: 'own', or 'none' yet, said alike; 'link'; 'other'), '' for no folder.
 */
function whatGoes(p, home, view) {
  const made = madeBy(p, home), kind = made.folder ? folderKind(made.folder, home, p.id) : '';
  // an own folder on an account another Claude profile is on isn't signed out (note 821): that profile's name
  const shared = made.folder && (kind === 'none' || kind === 'own') ? view.accountSharedWith(p) : '';
  return { made, kind: kind === 'none' ? 'own' : kind, shared };
}
/**
 * What Remove's modal says (note 230, R57, R58): what goes, or that nothing does; this window's tabs on it; the turns it
 * stops. A folder that is a link, or no folder of its own, goes alone, and nothing is signed out through it; nor is an
 * own folder whose account `shared` (another profile's name) is on too.
 */
function removeDetail(p, made, tabs, turns, kind, shared = '') {
  const said = [];
  if (made.folder && kind === 'link') said.push(`Its folder, ${made.folder}, is a link, made by hand: only the link is deleted, and nothing is signed out; what it leads to stays.`);
  else if (made.folder && kind === 'other') said.push(`Its folder, ${made.folder}, is not a folder of its own: only it is deleted, and nothing is signed out.`);
  else if (made.folder && shared) said.push(`Its own folder, ${made.folder}, is deleted, and its sign-in isn't signed out, as ${shared} is on the same account; what its runs made there moves into ~/.claude first. Conversations stay, in ~/.claude/projects.`);
  else if (made.folder) said.push(`Its sign-in is signed out, and its own folder, ${made.folder}, is deleted; what its runs made there moves into ~/.claude first. Conversations stay, in ~/.claude/projects.`);
  for (const f of made.files) said.push(`Its own ${f === p.gatewayFile ? 'gateway' : 'key'} file, ${f}, is deleted.`);
  if (!said.length) said.push('Nothing on disk is deleted: it is only taken off the list.');
  said.push(tabs === 0 ? 'No tab in this window is on it.' : tabs === 1 ? '1 tab in this window is on it: its next message waits for another profile.' : `${tabs} tabs in this window are on it: their next messages wait for another profile.`);
  if (turns) said.push(turns === 1 ? 'The turn running on it stops now.' : `The ${turns} turns running on it stop now.`);
  return said.join(' ');
}
/** Why Remove can't settle a folder (R59): what is left in it, and why those that failed did; or that there's no ~/.claude. */
function unsettledReason(left, failed, home) {
  const errors = failed.map((f) => String(f.error || '').replace(/\.$/, '')).filter(Boolean);
  const because = errors.length ? errors.join('; ') : require('fs').existsSync(require('path').join(home, '.claude')) ? '' : 'there is no ~/.claude';
  return `${sayNames(left)} in its folder could not be moved into ~/.claude${because ? ` (${because})` : ''}`;
}
/**
 * What a Remove that stops says of the profile it keeps (Minor 4): still listed, and what was done to it by then, its
 * turns stopped and its login signed out.
 */
function keptTail({ stopped, signedOut }) {
  const turns = stopped === 1 ? 'the turn running on it was stopped' : stopped > 1 ? `the ${stopped} turns running on it were stopped` : '';
  if (signedOut) return `It stays in the list, but it has been signed out${turns ? ` and ${turns}` : ''}: Sign In on its row signs it in again.`;
  return turns ? `It stays in the list; ${turns}.` : 'It stays in the list.';
}

/**
 * What a profile's row asks (perch.profileAction, note 230, R56): `signIn`, a Claude sign-in's Sign In or ChatGPT's Log
 * In; `deviceCode`, ChatGPT's Device Code; `change`, Change…, the panel on its way's form; `rename`; `remove`; and
 * `add`, Add a profile…, the panel in add mode from no tab, so that none moves. An action its profile has not, or one
 * there is not, does nothing, which the output says; a profile no longer listed is said. Resolves once a rename or a
 * removal is over, at once for the others; never rejects.
 * @param {{ action: string, id?: string }} o
 */
async function profileAction(view, o) {
  const action = o && typeof o.action === 'string' ? o.action : '', id = o && typeof o.id === 'string' ? o.id : '';
  try {
    if (!ROW_ACTIONS.includes(action)) { view.trace(`profiles: ${JSON.stringify(action)} is no action of a profile's row`); return; }
    if (action === 'add') { view.addProfile({}); return; }
    const p = view.profileOf(id);
    if (!p) { view.trace(`profiles: ${action} on ${id || 'no profile'}, which is not listed`); vscode.window.showWarningMessage('Perch: that profile is no longer listed.'); return; }
    const signIn = p.vendor === 'claude' && p.way === 'signIn', chatgpt = p.vendor === 'codex' && p.way === 'chatgpt';
    if (action === 'change') { view.addProfile({ edit: p.id }); return; }
    if (action === 'rename') { await renameFromRow(view, p); return; }
    if (action === 'remove') { await removeFromRow(view, p); return; }
    if (action === 'signIn' && signIn) { view.profileSignIn(p.id).catch((e) => view.trace(`profiles: Sign In on ${p.id}: ${(e && e.message) || e}`)); return; }
    if (action === 'signIn' && chatgpt) { view.codexSignIn(); return; }
    if (action === 'deviceCode' && chatgpt) { view.codexSignIn({ device: true }); return; }
    view.trace(`profiles: ${p.id} (${P.WAY_LABELS[p.way] || p.way}) has no ${action === 'signIn' ? 'Sign In' : 'Device Code'}; nothing done`);
  } catch (e) { view.trace(`profiles: ${action} on ${id}: ${(e && e.message) || e}`); }
}

/**
 * What a group's box on the Connections page asks (perch.groupAction, note 232) of group `group`, its key: `rename`,
 * which asks for the new name; `remove`, which asks nothing; `due`, the Due date of its account `id`, `on` or not, and
 * without either nothing. An action there is not does nothing, which the output says. Resolves once it is over; never
 * rejects. `name`: the one the page drew, for what is said of a group that isn't found; never to find it.
 * @param {{ action: string, group?: string, name?: string, id?: string, on?: boolean }} o
 */
async function groupAction(view, o) {
  const action = o && typeof o.action === 'string' ? o.action : '', key = o && typeof o.group === 'string' ? o.group : '';
  try {
    if (!GROUP_ACTIONS.includes(action)) { view.trace(`profile groups: ${JSON.stringify(action)} is no action of a group's box`); return; }
    if (action === 'due' && (typeof o.id !== 'string' || typeof o.on !== 'boolean')) return;
    const groups = view.profileGroups, group = groups.named(key);
    const called = group ? group.name : (typeof o.name === 'string' && o.name) || key;
    const what = action === 'due' ? `Due date in ${called}` : called;
    const failed = (reason) => vscode.window.showErrorMessage(`Perch: ${what} could not be ${{ rename: 'renamed', remove: 'removed', due: 'saved' }[action]}: ${reason}.`);
    // not found: gone, unless the groups can't be told at all
    const gone = () => {
      const unread = groups.unread();
      if (unread) failed(unread.reason);
      else vscode.window.showWarningMessage(`Perch: ${called} is no longer a group.`);
    };
    if (!group) { gone(); return; }
    if (action === 'due' && !group.ids.includes(o.id)) { vscode.window.showWarningMessage(`Perch: that account is no longer in ${called}.`); return; }
    let kept;
    if (action === 'rename') {
      const name = await vscode.window.showInputBox({
        title: `Rename ${group.name}`, value: group.name, prompt: 'Its new name, the label of all its accounts. The tabs that follow it go on doing so.',
        validateInput: (v) => groups.renameError(key, v),
      });
      if (name === undefined || view.closing) return;   // closed
      kept = groups.rename(key, name);
    } else kept = action === 'remove' ? groups.remove(key) : groups.due(o.id, o.on);
    if (!kept) return;
    if (kept.kind === 'gone') gone();
    else if (kept.kind === 'name') vscode.window.showWarningMessage(`Perch: ${called} keeps its name. ${kept.reason}`);
    else failed(kept.reason);
  } catch (e) { view.trace(`profile groups: ${action} on ${key}: ${(e && e.message) || e}`); }
}

/**
 * Rename, from a profile's row: a name asked for, checked as it is typed (P.nameError), and again as the list is when it
 * comes (renameTo), since another window may have taken it meanwhile. The name only: tabs keep the profile's id. The
 * company's profile is named by the company file, not here.
 */
async function renameFromRow(view, p) {
  if (p.company) { view.trace(`profiles: Rename on ${p.id}: the company's profile can't be renamed (the company file names it)`); return; }
  const name = await vscode.window.showInputBox({
    title: `Rename ${p.name}`, value: p.name, prompt: 'Its new name. The tabs on it stay on it.',
    validateInput: (v) => P.nameError(view.profiles.list, v, p.id),
  });
  if (name === undefined || view.closing) return;   // closed
  const was = (view.profileOf(p.id) || p).name, kept = renameTo(view, p.id, name);
  if (!kept) return;
  if (kept.kind === 'gone') vscode.window.showWarningMessage(`Perch: ${p.name} is no longer listed.`);
  else if (kept.kind === 'name') vscode.window.showWarningMessage(`Perch: ${was} keeps its name. ${kept.reason}`);
  else if (kept.kind === 'write') vscode.window.showErrorMessage(`Perch: ${was} could not be renamed: ${kept.reason}.`);
  else view.trace(`profiles: Rename on ${p.id}: ${kept.reason}`);
}
/**
 * Profile `id` renamed to `name`, trimmed: Rename's on the Connections page, and the footer's list's (its ✎, note 230),
 * judged on the list as it is now, since another window may have changed it meanwhile, and written through the store,
 * which tells every page. Null once renamed, or named so already; else what kept its name, `{ kind, reason }`: `gone`, no
 * longer listed; `company`, the company's, which the company file names; `name`, one that can't be used (P.nameError's
 * reason); `write`, the profiles file could not be written (the store's reason, without its full stop).
 */
function renameTo(view, id, name) {
  const p = view.profileOf(id);
  if (!p) return { kind: 'gone', reason: 'That profile is no longer listed.' };
  if (p.company) return { kind: 'company', reason: "The company's profile can't be renamed." };
  const wanted = String(name == null ? '' : name).trim();
  if (wanted === p.name) return null;
  const wrong = P.nameError(view.profiles.list, wanted, p.id);
  if (wrong) return { kind: 'name', reason: wrong };
  if (!view.updateProfiles((l) => P.renameProfile(l, p.id, wanted), `renaming ${p.id}`)) {
    return { kind: 'write', reason: String(view.profilesError || 'the profiles file could not be written').replace(/\.$/, '') };
  }
  view.trace(`profiles: ${p.id} renamed`);
  return null;
}

/**
 * Profile `id` moved before profile `before`, or last for none: the footer list's drag, and Alt+↑/↓ there (note 230), the
 * company's too. Judged on the list as it is now, since another window may have changed it meanwhile, and written
 * through the store, which tells every page; the Connections page's rows follow. Null once moved, or where it was
 * already; else what kept the order, `{ kind, reason }`: `gone`, the one moved or the one to go before no longer listed;
 * `write`, the profiles file could not be written (the store's reason, without its full stop).
 */
function moveTo(view, id, before) {
  const to = typeof before === 'string' && before ? before : null;
  if (!view.profileOf(id) || (to && !view.profileOf(to))) return { kind: 'gone', reason: 'That profile is no longer listed.' };
  if (!view.updateProfiles((l) => P.moveProfile(l, id, to), `moving ${id}`)) {
    return { kind: 'write', reason: String(view.profilesError || 'the profiles file could not be written').replace(/\.$/, '') };
  }
  view.trace(`profiles: ${id} moved ${to ? 'before ' + to : 'last'}`);
  return null;
}

/**
 * Remove, from a profile's row (R57): asked first, in a modal that says what goes, how many of this window's tabs are on
 * the profile, and that a turn running on its folder stops; asked again when, as the list is once the modal is
 * answered, what goes has changed (Minor 2). Then only what the profile made for itself goes (madeBy): a sign-in's
 * folder of its own, once this window's processes on it have ended (endProfileRuns), what its runs made there has moved
 * into ~/.claude (prepareFolder, R59) and Claude Code's own sign-out has run there (signOutFolder), which may fail; a
 * link at the folder's place alone, nothing signed out or settled through it (R58); its key or gateway file. Then the
 * profile, off the list. What can't be removed is said, with what was done by then (keptTail), and the profile stays
 * listed. A profile on ~/.claude, ~/.codex or Connect Claude's files is only taken off the list. Tabs on it wait at
 * their next message, the list of profiles open, as for any profile gone. The company's profile can't be removed.
 */
async function removeFromRow(view, p) {
  if (p.company) { view.trace(`profiles: Remove on ${p.id}: the company's profile can't be removed (the company file makes it)`); return; }
  // one Remove of a profile at a time: its id, 'asked' as the modal is up, then 'going' as its folder goes (removingFolder)
  const removing = view.removing || (view.removing = new Map());
  if (removing.has(p.id)) { view.trace(`profiles: Remove on ${p.id}, which is being removed already`); return; }
  removing.set(p.id, 'asked');
  try { await removeAsked(view, p); } finally { removing.delete(p.id); }
}
/** Whether this window is ending, signing out or deleting this profile's own folder now (Remove): no process starts there. */
function removingFolder(view, id) { return !!(view.removing && view.removing.get(id) === 'going'); }
/** removeFromRow's work, once no other Remove of the profile is under way. */
async function removeAsked(view, p) {
  const home = require('os').homedir();
  const why = (e) => String((e && e.message) || e).replace(/\.$/, '');
  const done = { stopped: 0, signedOut: false };   // what Remove has done by the time it stops (keptTail)
  const fail = (name, reason) => {
    view.trace(`profiles: ${p.id} is not removed: ${reason}`);
    vscode.window.showErrorMessage(`Perch: ${name} could not be removed: ${reason}. ${keptTail(done)}`);
  };
  // asked; then the list as it is now (changed or removed in another window meanwhile, say), and asked again while what
  // goes is not what the modal said (Minor 2)
  let asked = p, seen = whatGoes(p, home, view), again = false, q;
  for (;;) {
    const tabs = view.sessions.filter((s) => s.profile === p.id).length;
    const turns = seen.made.folder ? view.sessions.filter((s) => s.kind === 'claude' && s.agent && s.busy && s.ranOn === p.id).length : 0;   // as endProfileRuns ends them
    const detail = (again ? 'It has changed since you were asked, in another window, say. ' : '') + removeDetail(asked, seen.made, tabs, turns, seen.kind, seen.shared);
    const pick = await vscode.window.showWarningMessage(`Remove ${asked.name}?`, { modal: true, detail }, 'Remove');
    if (pick !== 'Remove' || view.closing) return;
    const read = readProfilesFile(view.profiles.file);
    if (!read.ok) { fail(asked.name, `profiles.json could not be read: ${view.profiles.file}`); return; }
    q = P.byId(read.list, p.id);
    if (!q) { view.trace(`profiles: Remove on ${p.id}, which is no longer listed`); vscode.window.showWarningMessage(`Perch: ${asked.name} is no longer listed.`); return; }
    const now = whatGoes(q, home, view);
    if (JSON.stringify(now) === JSON.stringify(seen)) break;
    view.trace(`profiles: Remove on ${p.id}: what goes changed as it was asked; asked again`);
    asked = q; seen = now; again = true;
  }
  const own = seen.made, kind = seen.kind;
  try {
    if (own.folder) {
      removablePath(own.folder, home, q.id);   // refused here, nothing has been ended or signed out
      view.removing.set(q.id, 'going');   // from now, a message on it waits (Session.send), and nothing makes its folder ready
      done.stopped = await endProfileRuns(view, q);
      if (kind === 'own') {
        // what its runs made there moves into ~/.claude first, as a start would move it (R59); what can't is named, and
        // the profile stays, its login with it
        const settled = prepareFolder(own.folder, '~/.claude', home);
        const left = [...new Set([...unsettledEntries(own.folder, home), ...settled.failed.map((f) => f.name)])].sort();
        if (left.length) { fail(q.name, unsettledReason(left, settled.failed, home)); return; }
        if (!seen.shared) done.signedOut = await signOutFolder(view, q);   // a sign-out would sign the other profile out too
      }
      removeFolder(own.folder, home, q.id);   // a link alone; a folder settled, as nothing in it is neither its own nor a link
    }
    if (own.folder || own.files.length) removeOwnFiles(q.id, own.files, home);
  } catch (e) { fail(q.name, why(e)); return; }
  if (!view.updateProfiles((l) => P.removeProfile(l, q.id).list, `removing ${q.id}`)) {
    const reason = why(view.profilesError || 'the profiles file could not be written');
    if (own.folder || own.files.length) vscode.window.showErrorMessage(`Perch: ${q.name}'s own files are removed, but it stays in the list: ${reason}.`);
    else fail(q.name, reason);
    return;
  }
  // off the list: its account goes with it (note 230); one that can't be written is said in the output, and is no other's
  try { removeAccount(view.accountsFile(), q.id); } catch (e) { view.trace(`profiles: ${q.id}: its account entry could not be deleted: ${why(e)}`); }
  try { PI.removeIcon(view.iconsFile(), q.id); } catch (e) { view.trace(`profiles: ${q.id}: its icon entry could not be deleted: ${why(e)}`); }
  view.readIconPicks();
  const labelled = view.profileGroups.forget(q.id);
  if (labelled) view.trace(`profiles: ${q.id}: its label could not be deleted: ${labelled.reason}`);
  const folderSaid = !own.folder ? '' : kind === 'own' ? `, its folder ${done.signedOut ? 'signed out and ' : ''}deleted` : `, the ${kind === 'link' ? 'link' : 'entry'} at its folder's place deleted, nothing signed out`;
  view.trace(`profiles: ${q.id} removed${folderSaid}${own.files.length ? ', its own file deleted' : ''}`);
}

/**
 * Before a sign-in's folder of its own is signed out and deleted (Remove, R57): this window's processes on it end. A
 * turn running there stops, and its tab says why; the tab's next message starts a process anew, which waits for a
 * profile when its own is gone. A sign-in waiting there in a terminal is closed, and the headless runs on the profile
 * (a tab's topic, a merge noted) are killed and waited for (Minor 1). Processes on other profiles go on. Resolves with
 * how many turns it stopped.
 */
async function endProfileRuns(view, p) {
  let stopped = 0;
  for (const s of view.sessions) {
    if (s.kind !== 'claude' || !s.agent || s.ranOn !== p.id) continue;
    const busy = s.busy;
    if (busy) { s.interrupt(); stopped++; }
    s.restart();
    if (busy) s.post({ kind: 'note', text: `${p.name} is being removed, so the turn running here has stopped.` });
  }
  view.meter.endSignIn(view.signInFolder(p));
  const headless = await view.endHeadless(p.id);
  if (headless) view.trace(`profiles: ${p.id}: ${headless} headless run${headless === 1 ? '' : 's'} on it stopped (a topic, a merge noted)`);
  return stopped;
}

/**
 * A sign-in's folder of its own signed out, before Remove deletes it: Claude Code's own `auth logout` there
 * (MeterHost.logoutRun), so that its login is revoked and, on macOS, its Keychain item goes too; LOGOUT_MS at most.
 * One that fails, or no claude to run, is said in the output, and the removal goes on. Never ~/.claude. Whether it
 * signed out.
 */
async function signOutFolder(view, p) {
  let run;
  try { run = view.meter.logoutRun(view.signInFolder(p)); } catch (e) { view.trace(`profiles: ${p.id}: ${(e && e.message) || e}`); return false; }
  if (!run) { view.trace(`profiles: ${p.id}: no claude program to sign ${p.folder} out with; it stays signed in`); return false; }
  try {
    const r = await view.runArgv(run.argv, { env: run.env, timeoutMs: LOGOUT_MS });
    if (r.code === 0) { view.trace(`profiles: ${p.id}: ${p.folder} signed out`); return true; }
    view.trace(`profiles: ${p.id}: claude auth logout in ${p.folder} ended with ${r.code}; it may still be signed in`);
  } catch (e) { view.trace(`profiles: ${p.id}: claude auth logout in ${p.folder} could not run (${(e && e.message) || e}); it may still be signed in`); }
  return false;
}

module.exports = { LOGOUT_MS, ROW_ACTIONS, madeBy, whatGoes, removeDetail, keptTail, profileAction, groupAction, renameFromRow, renameTo, moveTo, removeFromRow, removingFolder, removeAsked, endProfileRuns, signOutFolder };
