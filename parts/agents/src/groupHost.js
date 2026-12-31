'use strict';
// What a window knows of its groups of profiles (note 232): which there are, which accounts are out and until when, and
// which one a tab's next message goes to. It sends nothing and moves no tab: whoever does asks here. And the actions
// that make and change a group.
//
// The labels and the marks are files every window shares. They are read as they change, never as a tab is drawn. The
// clock, the profiles, the tabs and the meter are the window's (`perch`).
const fs = require('fs');
const path = require('path');
const P = require('./profiles');
const G = require('./profileGroups');
const Labels = require('./profileLabels');
const M = require('./accountMarks');
const { refusalOf } = require('./limitRefusal');
const { modelEntry } = require('./models');
const { profileReady } = require('./profileLaunch');
const { folderKey } = require('./meterHost');
const { rowText, shortName, resetTime } = require('./groupWords');

const TICK_MS = 15000;   // a mark's end is noticed this late at most

const GONE = { kind: 'gone', reason: 'That profile is no longer listed.' };
const NO_GROUP = { kind: 'gone', reason: 'No such group.' };
const why = (e) => String((e && e.message) || e).replace(/\.$/, '');

class GroupHost {
  constructor(perch) {
    this.perch = perch;
    this.labelsFile = perch.labelsFile(); this.limitsDir = M.marksDir();
    this.kept = Labels.readLabelsFile(this.labelsFile);
    this.unreadable = false;      // whether the output has said that the labels can't be read
    // the groups as the tabs were last looked at by (tabsStay), `{ key, ids }` each: saved with the tabs, for what
    // changes while the window is closed. null: not known, as in tabs that an older version saved
    this.known = null;
    // by the sign-in's folder ('' for ~/.claude), as two profiles on one folder are one account: its marks as last
    // read; those that couldn't be written, which only this window knows; and when the reading last looked at came in
    this.marks = new Map(); this.unwritten = new Map(); this.looked = new Map();
    this.watches = []; this.timer = null;
  }

  /** From now on the files are followed, and the clock. */
  start() {
    const labels = () => this.readLabels(), marks = () => this.readMarks([...this.marks.keys()]);
    const follow = (what, watch) => { try { this.watches.push(watch()); } catch (e) { this.perch.trace(`profile groups: ${what} are not followed: ${why(e)}`); } };
    follow('the labels', () => Labels.watchLabels(this.labelsFile, labels));
    follow('the marks', () => M.watchMarks(this.limitsDir, marks));
    labels(); marks();     // once followed: nothing written in between is missed
    this.tabsStay();       // the tabs that came back
    this.timer = setInterval(() => this.tick(), TICK_MS);
    if (this.timer.unref) this.timer.unref();
  }
  dispose() {
    for (const w of this.watches.splice(0)) w.close();
    clearInterval(this.timer);
  }

  /**
   * The marks whose time is past are dropped, their files too. A tab that waits looks again at each tick: its own marks
   * end by the clock as well, and a sign-in in another window isn't told here.
   */
  tick() {
    const now = this.perch.now();
    const past = [...this.marks].filter(([, marks]) => marks.some((m) => m.until <= now)).map(([signIn]) => signIn);
    for (const signIn of past) M.writeMarks(this.limitsDir, signIn, [], now);
    this.readMarks(past);
    for (const { onward } of this.perch.sessions) if (onward && onward.state === 'waiting') onward.look();
  }

  // The groups or the marks changed: a tab that waits for room looks again, and what shows them is drawn anew, the
  // Connections page too (sendTabs signals it)
  changed() {
    this.tabsStay();
    for (const s of this.perch.sessions) if (s.onward && s.onward.look) s.onward.look();
    this.perch.sendTabs();
  }
  /**
   * A tab follows a group by a pick in that tab and by nothing else, as the group's other accounts may lack an access
   * that its work needs (Sean, 2026-12-28). So one whose account came into a group, or went from one into another, is
   * set to that account. That is a choice within a group, and goes once the account is in none. A tab on Codex is
   * looked at by the place that it left on Claude. While the labels or the list can't be read there is no group
   * either, but only until they can be.
   */
  tabsStay() {
    if (!this.readable()) return;
    const was = this.known, now = this.known = this.listed().map(({ key, ids }) => ({ key, ids }));
    for (const s of this.perch.sessions) {
      const at = s.kind === 'claude' ? s : s.left.claude, group = at ? G.groupOf(now, at.profile) : null;
      if (at) at.alone = !!group && (!!at.alone || (!!was && !G.sameGroup(G.groupOf(was, at.profile), group)));
    }
    // no tab is set anew unless the groups have changed
    if (JSON.stringify(now) !== JSON.stringify(was) && this.perch.sessions.length) this.perch.persist();
  }

  // ---- the groups
  /**
   * Whether the labels and the list of profiles can be read: else there is no group for now, though there may be one.
   */
  readable() { return this.kept.ok && this.perch.profiles.ok; }
  /** Why the groups can't be told now, as a write would say it, `{ kind, reason }`; null when they can. */
  unread() {
    if (this.readable()) return null;
    return this.writeLabels((file) => Labels.setLabels(file, {})) || this.writeList((l) => l, 'a look for the groups');
  }
  /**
   * The groups: `{ key, name, due, ids, list, resets }`. `ids` in the order they are used, `list` in the list's; `due`,
   * those with Due date on; `resets`, when each one's week resets next, 0 for not known.
   */
  groups() {
    return this.listed().map((g) => { const resets = this.resetsOf(g); return { ...g, ids: G.orderOf(g, resets), list: g.ids, resets }; });
  }
  // the groups, their accounts as the list has them
  listed() { return G.groupsOf(this.perch.orderedProfiles(), this.kept); }
  resetsOf(group) {
    const now = this.perch.now();
    return Object.fromEntries(group.ids.map((id) => [id, G.nextReset(this.weekEnds(id), now)]));
  }
  /** Whether account `to` is used before `from`, of its group, as its week resets sooner (Due date). */
  sooner(to, from) {
    const group = G.groupOf(this.listed(), to);
    return !!group && G.sooner(group, this.resetsOf(group), to, from);
  }
  /** When account `id` of `group`'s week resets, in words; '' when that isn't known. */
  resetText(group, id) { return group.resets[id] ? resetTime(group.resets[id], this.perch.now()) : ''; }
  // when an account's week resets, as last read; 0: not known
  weekEnds(id) {
    const week = (this.usageOf(id).limits || []).find((l) => l.kind === 'weekly_all');
    return Date.parse(week && week.resetsAt) || 0;
  }
  usageOf(id) { return this.perch.meter.usageOf(this.perch.signInFolder(this.perch.profileOf(id))); }

  /** The group account `id` is in, or null. `groups`, here and below: as groups() gave them, for one who asks often. */
  groupOf(id, groups = this.groups()) { return G.groupOf(groups, id); }
  /**
   * The group a tab follows, or null. A tab is asked for by `{ kind, profile, alone, model }`, here and below, so a new
   * one, or a run beside no tab, is asked for with a plain object.
   */
  follows(tab, groups) { return tab.kind === 'claude' && !tab.alone ? this.groupOf(tab.profile, groups) : null; }

  // the labels as the file has them now
  readLabels() {
    const was = JSON.stringify(this.kept);
    this.kept = Labels.readLabelsFile(this.labelsFile);
    const { ok } = this.kept;
    if (ok === this.unreadable) {   // that changed: said once, each way
      this.unreadable = !ok;
      this.perch.trace(`profile groups: ${Labels.LABELS_FILE} ${ok ? 'can be read again' : "can't be read, or isn't this version's, so there are no groups"}`);
    }
    if (JSON.stringify(this.kept) !== was) this.changed();
  }

  // ---- which accounts are out: a mark for each limit reached, and why (accountMarks.js)
  // the sign-in a profile's marks are kept by; null for one that gets none, which no group can have either
  signInOf(p) { return G.canLabel(p) ? folderKey(this.perch.signInFolder(p)) : null; }

  /** The marks that hold now on account `id`. */
  marksOf(id) {
    const signIn = this.signInOf(this.perch.profileOf(id)), now = this.perch.now();
    if (signIn === null) return [];
    if (!this.marks.has(signIn)) this.marks.set(signIn, this.marksNow(signIn, now));
    return M.active(this.marks.get(signIn), now);
  }
  // a sign-in's marks from its files, with those that couldn't be written. Of two for one limit the later counts, and
  // of two as old this window's: it says that the file's has ended
  marksNow(signIn, now) {
    const byKey = new Map();
    for (const m of [...M.readMarks(this.limitsDir, signIn, now), ...(this.unwritten.get(signIn) || []).filter((x) => x.until > now)]) {
      const had = byKey.get(M.keyOf(m));
      if (!had || m.at >= had.at) byKey.set(M.keyOf(m), m);
    }
    return [...byKey.values()];
  }
  // these sign-ins' marks, read again
  readMarks(signIns) {
    const now = this.perch.now();
    let changed = false;
    for (const signIn of signIns) {
      const marks = this.marksNow(signIn, now);
      if (JSON.stringify(marks) !== JSON.stringify(this.marks.get(signIn) || [])) changed = true;
      this.marks.set(signIn, marks);
    }
    if (changed) this.changed();
  }
  // account `id`'s marks changed by `after` (writeMarks), and the change told
  change(id, after) {
    const signIn = this.signInOf(this.perch.profileOf(id));
    if (signIn === null) return;
    this.writeMarks(id, signIn, after);
    this.readMarks([signIn]);
  }
  // The marks of `signIn`, account `id`'s, changed by `after`, (marks, now) => marks. They are read afresh and written
  // in one step, and no more of them than `after` changed: anything else would undo what another window wrote
  // meanwhile. One that can't be written is kept here
  writeMarks(id, signIn, after) {
    const now = this.perch.now(), had = this.marksNow(signIn, now), changed = after(had, now).filter((m) => !had.includes(m));
    const unwritten = (this.unwritten.get(signIn) || []).filter((m) => !changed.some((c) => M.keyOf(c) === M.keyOf(m)));
    for (const m of changed) {
      try { M.writeMarks(this.limitsDir, signIn, [m], now); } catch (e) {
        unwritten.push(m);
        this.perch.trace(`profile groups: ${id}: whether it is out could not be written, so only this window knows it: ${why(e)}`);
      }
    }
    this.unwritten.set(signIn, unwritten);
  }
  // the marks that the window's tabs have of their own on this sign-in (CarryOn's `own`), changed by `after`
  changeOwn(signIn, after) {
    const now = this.perch.now(), ids = this.perch.orderedProfiles().filter((p) => this.signInOf(p) === signIn).map((p) => p.id);
    for (const { onward } of this.perch.sessions) {
      const own = (onward && onward.own) || new Map();
      for (const id of ids) if (own.has(id)) own.set(id, after(own.get(id), now));
    }
  }

  /**
   * Account `id` refused, as `refusal` says (limitRefusal.refusalOf). `model`: the one its tab runs, '' when not known.
   */
  refused(id, refusal, { model = '' } = {}) {
    this.change(id, (marks, now) => M.afterRefusal(marks, refusal, { now, model, reading: this.usageOf(id) }));
  }
  /**
   * What Claude Code said of a limit of account `id`'s (limitRefusal.limitSaid): one that is reached counts as the
   * refusal that comes with it, and one that usage credits pay past as used up. Anything else marks nothing: that a
   * model needs credits is said by the message that follows.
   */
  limitSaid(id, said, { model = '' } = {}) {
    const refusal = refusalOf({ error: 'rate_limit' }, said);
    if (refusal && refusal.of === 'limit') this.refused(id, refusal, { model });
    else if (!refusal && said.credits) this.change(id, (marks, now) => M.afterCredits(marks, said, now));
  }
  /** Account `id` answered, on `model`, a message sent at `sentAt`. */
  answered(id, { model, sentAt }) {
    const after = (marks, now) => M.afterAnswer(marks, { model, sentAt }, now);
    this.changeOwn(this.signInOf(this.perch.profileOf(id)), after);
    this.change(id, after);
  }
  /**
   * Account `id` was signed in again: no refusal from before counts. A change even with no mark to clear, as a tab may
   * wait for just this account. `since`: when its login was written, where that is known; `profile`: its profile, for
   * one not listed yet.
   */
  signedIn(id, { since, profile = this.perch.profileOf(id) } = {}) {
    const signIn = this.signInOf(profile);
    if (signIn === null) return;
    this.unwritten.delete(signIn);
    try { M.clearMarks(this.limitsDir, signIn); } catch (e) {
      this.perch.trace(`profile groups: ${id}: it was signed in again, but what says that it is out could not all be removed: ${why(e)}`);
    }
    // The reading asked as the login landed may have come in before its account was judged: its mark went with the
    // rest, and readingsCame looks at each reading once. One asked before the login says nothing of it; where either
    // time isn't known, the comparison is false. An ask's time is in whole milliseconds, a file's isn't
    const reading = this.perch.meter.usageOf(this.perch.signInFolder(profile));
    if (reading.askedAt >= Math.floor(since)) this.writeMarks(id, signIn, (marks, now) => M.afterReading(marks, reading, now));
    this.marks.delete(signIn); this.perch.profileWarns.clear();   // read anew: its marks, and whether it is signed in
    this.changeOwn(signIn, () => []);
    this.changed();
  }
  /** Usage readings came in, by this window's asking or another's: each new one may end a mark, or make one. */
  readingsCame() {
    const { meter } = this.perch;
    for (const p of this.perch.orderedProfiles()) {
      const signIn = this.signInOf(p), folder = this.perch.signInFolder(p);
      if (signIn === null) continue;
      if (meter.ownReading(folder)) meter.readingOf(folder);   // from now on as the windows share it: nothing is asked
      const reading = meter.usageOf(folder);
      if (!reading.fetchedAt || reading.fetchedAt === this.looked.get(signIn)) continue;
      this.looked.set(signIn, reading.fetchedAt);
      this.change(p.id, (marks, now) => M.afterReading(marks, reading, now));
    }
  }

  // ---- which account a tab's next message goes to
  /**
   * The model tab `tab` runs on account `id`: its process's word, on the account that one runs on; else what the
   * account's own list makes of the tab's pick, as its default goes by its plan. '' when not known. With `peek` only
   * the lists that are here are read: an account's own comes from Claude Code, in a process of its own.
   */
  modelOn(tab, id, { peek = false } = {}) {
    const running = tab.agent && tab.ranOn === id ? tab.said() : '', p = this.perch.profileOf(id);
    if (running || !p) return running;
    const cat = peek ? this.perch.loadedModels(p) || this.perch.catalog.claude : this.perch.profileCatalog(p);
    if (!tab.model) return (cat && cat.defaultModel && cat.defaultModel.model) || '';
    const entry = modelEntry(cat, tab.model);
    return (entry && (entry.resolved || entry.value)) || tab.model;
  }
  /**
   * What says that account `id`'s sign-in is another by now, for a tab's own mark on it (CarryOn.lookAgain): the
   * account's own mark here, if it has one; when its login was written, 0 where that isn't in a file; and whether it
   * is signed in, as last read.
   */
  signInNow(id) {
    const p = this.perch.profileOf(id), folder = this.perch.signInFolder(p);
    let written = 0;
    if (folder) try { written = fs.statSync(path.join(folder, '.credentials.json')).mtimeMs; } catch (_) { /* signed out, or in the Keychain */ }
    return { mark: this.marksOf(id).find((m) => m.why === 'account') || null, written, ready: !!p && this.ready(p, true) };
  }
  /**
   * The accounts of `group` for a tab, in the group's order: `{ id, name, ready, marks, model, state }`, `state` as
   * profileGroups.stateOf gives it. `landing`: a login has just landed there and isn't judged yet, so for a tab that
   * waits it isn't ready: it may be another account's, and refused in a moment (PerchView.checkLanded). Whether each is
   * signed in is read now, as a message is about to go. `peek`, for a drawing, or a question whether one could go: as
   * it was read in the last seconds, and nothing is started or set up.
   */
  accounts(tab, group, { peek = false } = {}) {
    const now = this.perch.now(), own = (tab.onward && tab.onward.own) || new Map();
    return group.ids.map((id) => this.perch.profileOf(id)).filter(Boolean).map((p) => {
      const landing = !!tab.onward && ['waiting', 'offered'].includes(tab.onward.state) && this.landing(p), ready = !landing && this.ready(p, peek);
      const account = {
        id: p.id, name: p.name, ready, ...(landing ? { landing } : {}),
        // the tab's own marks (a Map, id -> marks) come last: of two that end together, the first is the one said
        marks: [...this.marksOf(p.id), ...(own.get(p.id) || [])],
        model: this.modelOn(tab, p.id, { peek: peek || !ready }),
      };
      return { ...account, state: G.stateOf(account, now) };
    });
  }
  landing(p) {
    const { landingFolders } = this.perch;
    return !!landingFolders && landingFolders.has(this.perch.signInFolder(p));
  }
  ready(p, peek) {
    if (peek) return !this.perch.profileProblem(p).warn;
    const r = profileReady(p, this.perch.profileCtx());
    this.perch.profileChecked(p, r);   // for what is drawn of it too
    return r.ok;
  }
  /**
   * The account tab `tab`'s next message goes to, as profileGroups.choose gives it, with all the group's `accounts`;
   * null when it follows no group. Nothing of the tab changes. The account given is set up for a process to start
   * there, and one that can't be is passed over; the one the tab's process runs on is left as it is, as that writes the
   * account file there. `peek`: as for accounts. `stays(own, how)`, asked before another account than the tab's own is
   * given: whether the tab stays on its own all the same. Then that one is given, and nothing is set up.
   */
  choose(tab, { peek = false, stays, groups } = {}) {
    const group = this.follows(tab, groups);
    if (!group) return null;
    const accounts = this.accounts(tab, group, { peek }), now = this.perch.now();
    const runs = tab.agent && !tab.agent.ended ? tab.ranOn : '';
    for (;;) {
      const next = G.choose(accounts, now), to = accounts.find((a) => a.id === next.to), own = accounts.find((a) => a.id === tab.profile);
      if (stays && to && own && to !== own && stays(own, next.how)) return { ...next, to: own.id, accounts };
      if (peek || !to || !to.ready || to.id === runs || !this.perch.prepareProfile(this.perch.profileOf(to.id))) return { ...next, accounts };
      to.ready = false; to.state = G.stateOf(to, now);   // why is in the output (prepareProfile)
    }
  }
  /** A tab yet to come that follows `group`, to ask of: on `model`, else on the one last chosen on its accounts. */
  newTabOf(group, model) {
    const chosen = group.ids.map((id) => this.perch.lastChoice(id)).find(Boolean) || { model: '' };
    return { kind: 'claude', profile: group.ids[0], alone: false, model: model === undefined ? chosen.model : model };
  }
  /**
   * The account a tab that begins to follow `group` is put on: the one its first message would go to (`model`: as for
   * newTabOf), or, when none has room, the one that is back first. A look: nothing is set up there yet.
   */
  startsOn(group, model, groups = this.groups()) {
    // in the order its accounts are used, which `named` doesn't give: the model last chosen goes by it
    const inOrder = this.groupOf(group.ids[0], groups) || group;
    const { to, back } = this.choose(this.newTabOf(inOrder, model), { peek: true, groups });
    return to || back.id;
  }

  // ---- what the page draws of them (sendTabs). A look: nothing is started or set up for it
  /**
   * For every tab and the "+" list: the groups, `ids` in the list's order, each with when its accounts' weeks reset, in
   * words (`resets`, of those known), the account a tab that begins to follow it is put on (`to`), and what the
   * accounts' rows say to a tab that isn't on it: only what keeps one from being used. And, for New group…, the sign-ins
   * that can have a label, each with the one it has and when its week resets, '' for none and for not known: also while
   * the labels can't be read, which is then no label.
   */
  view(groups = this.groups()) {
    const can = this.perch.orderedProfiles().filter((p) => G.canLabel(p)).map((p) => p.id);
    // those of a group are read with it
    const resets = Object.assign(this.resetsOf({ ids: can.filter((id) => !this.groupOf(id, groups)) }), ...groups.map((group) => group.resets));
    return {
      groups: groups.map((group) => ({ key: group.key, name: group.name, due: group.due, ids: group.list,
        resets: Object.fromEntries(group.list.map((id) => [id, this.resetText(group, id)]).filter(([, text]) => text)), to: this.startsOn(group, undefined, groups), rows: this.rows(this.accounts(this.newTabOf(group), group, { peek: true })) })),
      canGroup: can.map((id) => ({ id, label: G.cleanLabel(this.kept.labels[id]), resets: this.resetText({ resets }, id) })),
    };
  }
  /**
   * For tab `tab`: the group its account is in, whether it is set to that account, the account's name cut short, and
   * what the accounts' rows say to it; null for none.
   */
  tabView(tab, groups = this.groups()) {
    const group = tab.kind === 'claude' ? this.groupOf(tab.profile, groups) : null;
    if (!group) return null;
    const accounts = this.accounts(tab, group, { peek: true }), others = accounts.filter((a) => a.id !== tab.profile);
    const { name } = accounts.find((a) => a.id === tab.profile), alone = !!tab.alone;
    // where the tab's next message goes, when that is another account than its own; else where it would go on at a
    // limit. Either is the first of the others that has room (profileGroups.choose). With room on none the message may
    // go to one all the same ('credit', 'try' or 'hold'): that one's row says why it is out, not `next`
    const next = alone ? null : others.find((a) => a.state.is === 'room');
    return { key: group.key, alone, short: shortName(name, others.map((a) => a.name)), rows: this.rows(accounts, { on: tab.profile, next: next && next.id, alone }) };
  }
  rows(accounts, { on = '', next = '', alone = false } = {}) {
    const now = this.perch.now();
    return Object.fromEntries(accounts.map((a) => [a.id, rowText({ state: a.state, other: G.otherMark(a, now), on: a.id === on, next: a.id === next, alone, now })]));
  }

  // ---- what the Connections page draws of them (perch.connectionState)
  /**
   * What the row of account `id`, one of a group's, says of its use, `{ text, tone }`; null for nothing. `state`: the
   * row's own. What keeps it from being used, else how many of this window's tabs are on it. From what the window has
   * in memory: whether it is signed in is as the tabs were last drawn with it.
   */
  use(id, state) {
    const now = this.perch.now();
    // a row that says it is signed out or refused says why itself
    if (state !== 'signedOut' && state !== 'refused') {
      const seen = this.perch.profileWarns.get(id);
      const account = G.forNoTab({ ready: !(seen && seen.problem.warn), marks: this.marksOf(id) }, now);
      const said = rowText({ ...account, on: false, next: false, alone: false, now });
      if (said.text) return said;
    }
    if (state !== 'connected' && state !== 'unchecked') return null;
    const tabs = this.perch.sessions.filter((s) => s.profile === id).length;   // a Claude account's: only Claude tabs
    return tabs ? { text: `in use by ${tabs} tab${tabs === 1 ? '' : 's'}`, tone: 'green' } : null;
  }

  // ---- what the footer's list and the Connections page ask for: null once done, else why not, `{ kind, reason }`, as
  // profileActions.renameTo gives it. A `write`'s reason is a phrase, any other's a sentence
  /**
   * A new group, `name`, of accounts `ids`: put together in the list, in that order, where the topmost stood. `due`:
   * those with Due date on in it, and no other, as New group… showed them.
   */
  make({ name, ids, due = [] }) {
    this.readLabels();
    const accounts = [...new Set(ids)], wrong = this.nameError(name, accounts);
    if (wrong) return { kind: 'name', reason: wrong };
    if (!accounts.every((id) => G.canLabel(this.perch.profileOf(id)))) return GONE;
    if (accounts.length < 2) return { kind: 'few', reason: 'Tick two accounts or more.' };
    return this.writeLabels((file) => Labels.setLabels(file, {}))   // labels that can't be read leave the list as it is
      || this.writeList((l) => P.moveProfiles(l, accounts, accounts[0]), `a new group of ${accounts.join(', ')}`)
      || this.writeLabels((file) => Labels.setLabels(file, Object.fromEntries(accounts.map((id) => [id, name])), due));
  }
  /** Group `key` renamed. */
  rename(key, to) {
    const group = this.named(key);
    if (!group) return NO_GROUP;
    const wrong = this.nameError(to, group.ids);
    return wrong ? { kind: 'name', reason: wrong } : this.writeLabels((file) => Labels.renameLabel(file, key, to));
  }
  /** Why group `key` can't be renamed `to`, '' when it can, or is gone: rename's own check, with nothing written. */
  renameError(key, to) {
    const group = this.named(key);
    return group ? this.nameError(to, group.ids) : '';
  }
  /** Group `key` undone: its accounts stay, without the label. */
  remove(key) { return this.named(key) ? this.writeLabels((file) => Labels.removeLabel(file, key)) : NO_GROUP; }
  /** Account `id`'s Due date, on or off: of neighbours with it on, the one whose week resets first is used first. */
  due(id, on) {
    this.readLabels();
    if (!this.perch.profileOf(id)) return GONE;
    return G.groupOf(this.listed(), id) ? this.writeLabels((file) => Labels.setDue(file, id, on)) : NO_GROUP;
  }
  /**
   * Account `id` moved within its group, before account `before` of it, or last in it for none: the group's accounts
   * are put together in that order where the topmost stood, so nothing outside the group changes its place. A `before`
   * that isn't in the group, or not any more, moves nothing. undefined for one in no group, which moves as any profile
   * does (profileActions.moveTo).
   */
  moveWithin(id, before) {
    this.readLabels();
    const group = G.groupOf(this.listed(), id);
    if (!group) return undefined;
    if (before === id || (before && !group.ids.includes(before))) return null;
    const ids = group.ids.filter((x) => x !== id);
    ids.splice(before ? ids.indexOf(before) : ids.length, 0, id);
    return this.writeList((l) => P.moveProfiles(l, ids, ids[0]), `moving ${id} in its group`);
  }
  /** Group `key` moved in the list as one, before profile `before`, or last for none. */
  move(key, before) {
    const group = this.named(key);
    if (!group) return NO_GROUP;
    if (before && !this.perch.profileOf(before)) return GONE;
    return this.writeList((l) => P.moveProfiles(l, group.ids, before), `moving the group of ${group.ids.join(', ')}`);
  }
  /** Account `id`'s label; '' takes it off. A group it makes anew starts with no Due date on. */
  setLabel(id, text) {
    if (!G.canLabel(this.perch.profileOf(id))) return GONE;
    this.readLabels();
    const key = G.labelKey(text), there = this.listed().some((g) => g.key === key);
    return this.writeLabels((file) => {
      if (!there) Labels.clearDue(file, key);   // of an account that alone had this name
      Labels.setLabels(file, { [id]: text });
    });
  }
  /** Profile `id` is off the list, and its label goes with it. */
  forget(id) { return this.writeLabels((file) => Labels.setLabels(file, { [id]: '' })); }

  /**
   * Why a group of accounts `ids` can't be named `name`, '' when it can. The label of a single account outside it is
   * taken too: the two would be one group.
   */
  nameError(name, ids) {
    const key = G.labelKey(name);
    if (!key) return 'Give the group a name.';
    const taken = this.perch.orderedProfiles().some((p) => G.canLabel(p) && !ids.includes(p.id) && G.labelKey(this.kept.labels[p.id]) === key);
    return taken ? `Another group is named ${G.cleanLabel(name)}.` : '';
  }
  /**
   * Group `key` by the labels as they are now, another window's change among them, its accounts as the list has them;
   * undefined for none.
   */
  named(key) { this.readLabels(); return this.listed().find((g) => g.key === key); }
  // the labels file, or the profiles', changed by `edit`; what changed is known here as it returns
  writeLabels(edit) {
    let failed = null;
    try { edit(this.labelsFile); } catch (e) { failed = { kind: 'write', reason: why(e) }; }
    this.readLabels();
    return failed;
  }
  writeList(edit, what) {
    return this.perch.updateProfiles(edit, what) ? null : { kind: 'write', reason: why(this.perch.profilesError || 'the profiles file could not be written') };
  }
}

module.exports = { GroupHost };
