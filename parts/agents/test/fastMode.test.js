'use strict';
// Fast mode, as the host takes it (note 212): the footer's toggle turns it on and off, and a pick in the model pill's
// list (a model, one of its efforts) leaves it as it is. Fast mode is the tab's: kept with it, never the profile's
// choice for new tabs, off when the tab leaves a model that has it, and off, with Claude Code's reason said, when
// Claude Code does not give it. No model calls: the agents are fakes.
// a run that stops before it prints 'FAST MODE OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of
// Claude Code's or usage readings of a developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-fast-'));
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.AGENTIC_WORKS_USAGE_DIR;
delete process.env.AWS_PROFILE; delete process.env.AWS_REGION;
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { install, fakeView, created, flush, knobs } = require('./stubs');

const ALL = ['low', 'medium', 'high', 'xhigh', 'max'], FOUR = ['low', 'medium', 'high', 'max'];
// shaped like what Claude Code reports on a sign-in: two models with fast mode, the default among them; Swift is made
// up, a model with fast mode and no effort control
const model = (value, label, efforts, fast) => Object.assign({ value, label, resolved: 'claude-' + value + '-resolved', description: label + ', described', efforts, defaultEffort: '' }, fast ? { fast: true } : {});
const claude = {
  defaultModel: { label: 'Opus 5.5', model: 'claude-opus-resolved', description: 'Best', efforts: ALL, defaultEffort: '', fast: true },
  models: [model('opus', 'Opus 5.5', ALL, true), model('fable', 'Fable 5.2', ALL, true), model('sonnet', 'Sonnet 5.6', FOUR), model('haiku', 'Haiku 4.5', []), model('swift', 'Swift 1', [], true)],
  commands: [],
};
const STATE = 'perch.sessions.v1', CHOICES = 'perch.claude.choiceByProfile';
/** Wait for what takes some ticks (a switch reads the conversation first), up to two seconds; the assertion after it says if it never came */
const until = async (pred) => { for (let i = 0; i < 400 && !pred(); i++) await new Promise((r) => setTimeout(r, 5)); };
const off = (words) => `Fast mode is off: ${words}. This tab runs at standard speed.`;
// refused for want of usage credits, which neither the plan's usage nor its API credits stand in for: with where they
// are had, by an admin on another page than one's own; the page draws each address as a link
const CREDITS = 'it needs usage credits, and they are off or used up for this account. They are bought apart from the plan, at https://claude.ai/settings/usage (on a Team or Enterprise plan, by an admin, at https://claude.ai/admin-settings/usage)';
// what a tab says when Claude Code did not take a turn-off, with Claude Code's own words for it, when it has some
const unsure = (words) => `Fast mode may still be on: Claude Code could not turn it off${words}. The next message shows how it stands.`;
// what the toggle says: turned on, with what it costs (the words its hint gives too); and of a change made while a turn runs
const COST = 'Up to 2.5× faster output at a higher price, billed to usage credits on a subscription. Turned on mid-conversation, the conversation so far is billed again at that price. Each later switch bills part or all of it again.';
const NEXT = 'Fast mode is on from the next message. ' + COST;
const WAITS = { on: 'Fast mode starts when this turn ends. ' + COST, off: 'Fast mode stops when this turn ends.' };

(async () => {
  assert.strictEqual(require('../src/models').FAST_COST, COST, 'the cost, in the words the page\'s hint gives too');
  const m = install(undefined, { catalogs: { claude } }); await flush();
  const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); await flush();
  v.fire({ type: 'new', kind: 'claude' }); const c = v.lastTabs().active; const s = m.perch.get(c);
  const tab = (id = c) => v.tab(id);
  /** A pick in the model pill's list, and a click on the footer's fast-mode toggle, as the page sends them */
  const pick = (mod, effort, sid = c) => v.fire({ type: 'setChoice', sid, model: mod, effort });
  const fast = (on, sid = c) => v.fire({ type: 'setFast', sid, value: on });
  const saved = (id = c, box = m) => box.memento._dump()[STATE].sessions.find((x) => x.id === id);
  const notes = (id = c) => v.events(id).filter((e) => e.kind === 'note').map((e) => e.text);
  const fastNotes = (id = c) => notes(id).filter((t) => /^Fast mode/.test(t));
  const drawn = () => v.got.filter((x) => x.type === 'tabs').length;
  const last = () => created[created.length - 1];
  /** What the tab's process was told since `a.told` was last read here */
  const told = (a) => (a.told || []).splice(0);

  // ---- what the page is given: each model with its own efforts, and whether it has fast mode; the tab's fast mode, as
  // chosen and as its process says it stands
  assert.deepStrictEqual(tab().models.map((o) => [o.value, o.efforts, o.defaultEffort, o.fast]),
    [['', ALL, '', true], ['opus', ALL, '', true], ['fable', ALL, '', true], ['sonnet', FOUR, '', undefined], ['haiku', [], '', undefined], ['swift', [], '', true]]);
  assert.deepStrictEqual(tab().models.map((o) => 'fast' in o), [true, true, true, false, false, true], 'a model without it has no such key');
  assert.deepStrictEqual([tab().fast, tab().fastState], [false, ''], 'a new tab: standard speed, and no process to say');
  v.fire({ type: 'new', kind: 'codex' }); const x = v.lastTabs().active;
  assert.deepStrictEqual(tab(x).models.map((o) => [o.value, o.efforts, o.defaultEffort, 'fast' in o]),
    [['', [...ALL, 'ultra'], 'ultra', false], ['gpt-6-sol', [...ALL, 'ultra'], 'ultra', false], ['gpt-6-luna', ALL, 'medium', false], ['gpt-5.5', ['low', 'medium', 'high', 'xhigh'], 'medium', false]],
    'a Codex tab: each model\'s efforts and its default; fast mode is no part of it');
  assert.deepStrictEqual([tab(x).fast, tab(x).fastState], [false, '']);

  // ---- the toggle, before the process starts: the tab's, saved with it, and its process starts so. Turned on, it is
  // said in a line with what it costs, a stray click on it being one that costs money. The profile's choice for new
  // tabs is the model and effort alone
  assert.ok(s.profile, 'the tab runs on a profile');
  pick('fable', 'high');
  assert.deepStrictEqual([tab().model, tab().effort, tab().fast, 'fast' in saved()], ['fable', 'high', false, false], 'a pick is the model and its effort: nothing of fast mode');
  fast(true);
  assert.deepStrictEqual([tab().model, tab().effort, tab().fast, tab().fastState], ['fable', 'high', true, '']);
  assert.deepStrictEqual([saved().model, saved().effort, saved().fast], ['fable', 'high', true], 'saved with the tab');
  assert.deepStrictEqual(fastNotes(), [NEXT], 'said as it is turned on, with what it costs');
  assert.strictEqual(v.events(c).filter((e) => e.kind === 'note').pop().level, undefined, 'a plain line');
  assert.deepStrictEqual(m.globalState.get(CHOICES), { [s.profile]: { model: 'fable', effort: 'high' } }, 'never fast mode, which a new tab does not take');
  v.fire({ type: 'new', kind: 'claude' }); const c2 = v.lastTabs().active;
  assert.strictEqual(tab(c2).fast, false, 'a new tab: standard speed');
  v.fire({ type: 'close', sid: c2 });
  v.fire({ type: 'send', sid: c, text: 'hi' }); const a = last();
  assert.deepStrictEqual([a.o.model, a.o.effort, a.o.fast], ['fable', 'high', true], 'its process is started so');
  assert.deepStrictEqual(told(a), [], 'with nothing more to tell it');
  pick('opus', 'low', x); fast(true, x);
  assert.deepStrictEqual([tab(x).fast, 'fast' in saved(x), fastNotes(x)], [false, false, []], 'a Codex tab has no fast mode to turn on');
  v.fire({ type: 'send', sid: x, text: 'hi' });
  assert.deepStrictEqual([last().o.model, last().o.reasoningEffort, 'fast' in last().o], [undefined, undefined, false], 'a Codex tab: a Claude model is no pick of its own, and its process has no such option');
  const cx = last();

  // ---- how it stands, as its process says: on, paused after a rate limit (still the tab's choice), and said again
  a.emit({ kind: 'fast', state: 'on', why: '' });
  assert.deepStrictEqual([tab().fast, tab().fastState], [true, 'on']);
  let n = drawn();
  a.emit({ kind: 'fast', state: 'on', why: '' });
  assert.strictEqual(drawn(), n, 'said again: nothing new to draw');
  a.emit({ kind: 'fast', state: 'cooldown', why: '' });
  assert.deepStrictEqual([tab().fast, tab().fastState, drawn()], [true, 'cooldown', n + 1], 'paused: drawn so, and still the tab\'s choice');
  a.emit({ kind: 'fast', state: 'off', why: 'pending' });
  assert.deepStrictEqual([tab().fast, tab().fastState, fastNotes(), told(a)], [true, 'off', [NEXT], []], 'Claude Code still checking: nothing is said, nothing let go');
  a.emit({ kind: 'fast', state: 'bogus', why: '' });
  assert.deepStrictEqual([tab().fast, tab().fastState], [true, 'off'], 'a state that is none: as it was');
  assert.ok(!v.events(c).some((e) => e.kind === 'fast'), 'no part of the transcript');

  // ---- not given: off, with Claude Code's reason in a line, saved so, and its process told, so that nothing turns it
  // on behind the tab; what the process said is forgotten as it is told (below). Said once
  a.emit({ kind: 'fast', state: 'off', why: 'extra_usage_disabled' });
  assert.deepStrictEqual([tab().fast, tab().fastState, 'fast' in saved()], [false, '', false]);
  assert.deepStrictEqual(fastNotes().slice(1), [off(CREDITS)]);
  assert.strictEqual(v.events(c).filter((e) => e.kind === 'note').pop().level, 'warn');
  assert.deepStrictEqual(told(a), [['fast', false]]);
  a.emit({ kind: 'fast', state: 'off', why: 'extra_usage_disabled' });
  assert.deepStrictEqual([fastNotes().length, told(a), tab().fastState], [2, [], 'off'], 'said again by Claude Code: the tab no longer asks, so nothing more');
  // each reason, in plain words; one it has no words for, and none, by what Claude Code reports
  for (const [why, words] of [
    ['free', 'it needs a paid plan, or purchased credits on an API key'],
    ['preference', 'your organization has it turned off'],
    ['network_error', 'Claude Code could not check for it (a network error)'],
    ['unknown', 'it is unavailable right now'],
    ['not_first_party', 'it is only on the Anthropic API, not on this backend'],
    ['disabled_by_env', 'it is turned off in this environment'],
    ['model_not_allowed', 'Fable 5.2 was refused it for this account'],
    ['sdk_opt_in_required', 'this Claude Code did not take the switch from Agentic Works'],
    ['', 'Claude Code reports it off on Fable 5.2'],
    ['constructor', 'Claude Code reports it off on Fable 5.2'],
    ['a_reason_to_come', 'Claude Code reports it off on Fable 5.2'],
  ]) {
    fast(true); told(a);
    assert.strictEqual(tab().fast, true);
    a.emit({ kind: 'fast', state: 'off', why });
    assert.deepStrictEqual([fastNotes().pop(), tab().fast, told(a)], [off(words), false, [['fast', false]]], why || 'no reason');
  }
  // a change Claude Code did not take: its words, once. Its answer does not say the change was left undone, so its
  // process is told off, which makes the tab's standard speed true; what it said before is forgotten with that
  // asking, as for any change
  fast(true); told(a);
  n = drawn();
  a.emit({ kind: 'fast', state: '', why: 'error', text: '  stream closed.\n' });
  assert.deepStrictEqual([fastNotes().pop(), tab().fast, tab().fastState, told(a)], [off('Claude Code could not change it (stream closed)'), false, '', [['fast', false]]]);
  assert.strictEqual(v.events(c).filter((e) => e.kind === 'note').pop().level, 'warn');
  assert.ok(drawn() > n && !('fast' in saved()), 'drawn so, and saved so');
  // a turn-off it did not take (that one, or the toggle's): the tab is at standard speed by its own account alone, and
  // says so, once. Its process is not asked again; the next turn says how it stands, and on shows as on
  n = fastNotes().length;
  a.emit({ kind: 'fast', state: '', why: 'error', text: 'not now.' });
  assert.deepStrictEqual([fastNotes().slice(n), tab().fast, told(a)], [[unsure(' (not now)')], false, []], 'said, and not asked again');
  assert.strictEqual(v.events(c).filter((e) => e.kind === 'note').pop().level, 'warn');
  a.emit({ kind: 'fast', state: 'on', why: '' });
  assert.deepStrictEqual([tab().fast, tab().fastState], [false, 'on'], 'on, as its process says with the next turn: shown so, to be turned off');
  fast(false);
  assert.deepStrictEqual(told(a), [['fast', false]]);
  a.emit({ kind: 'fast', state: '', why: 'error' });
  assert.deepStrictEqual([fastNotes().pop(), told(a)], [unsure(''), []], 'the toggle\'s turn-off, not taken, with no words of its own');
  fast(true); told(a);
  a.emit({ kind: 'fast', state: '', why: 'error' });
  assert.deepStrictEqual([fastNotes().pop(), told(a)], [off('Claude Code could not change it'), [['fast', false]]], 'with no words of its own');
  a.emit({ kind: 'fast', state: 'off', why: '' });
  // off, as said, for a tab that never asked: no line
  n = fastNotes().length;
  a.emit({ kind: 'fast', state: 'off', why: 'preference' });
  assert.deepStrictEqual([fastNotes().length, tab().fast, told(a)], [n, false, []], 'a tab on standard speed is told nothing');
  // the model is named as the tab names it: the one chosen, whatever its process last said it ran; on default, the one
  // the session runs, and until it has said, the one new sessions start on
  knobs.slowModel = true;      // the process does not say at once what it runs after a change, as a slow one does not
  pick('sonnet', '');
  assert.deepStrictEqual([tab().off, tab().actualModel], [null, ''], 'a model picked: nothing is said of the one it ran until its process says what it runs');
  pick('fable', 'high'); fast(true); told(a);
  a.emit({ kind: 'fast', state: 'off', why: '' });
  assert.strictEqual(fastNotes().pop(), off('Claude Code reports it off on Fable 5.2'), 'the model chosen, not yet said to run');
  pick('', 'high'); fast(true); told(a);
  a.emit({ kind: 'fast', state: 'off', why: '' });
  assert.strictEqual(fastNotes().pop(), off('Claude Code reports it off on Opus 5.5'), 'default, before its process has said: what new sessions start on');
  assert.deepStrictEqual(told(a), [['fast', false]]);
  fast(true);
  assert.deepStrictEqual(told(a), [['fast', true]], 'the toggle: fast mode alone');
  a.emit({ kind: 'model', id: 'claude-sonnet-resolved' });
  assert.deepStrictEqual([tab().models[0].efforts, 'fast' in tab().models[0], tab().fast], [FOUR, false, true], 'default is the model the session runs: its efforts, and here no fast mode, which the tab asks for until Claude Code says');
  a.emit({ kind: 'fast', state: 'off', why: '' });
  assert.strictEqual(fastNotes().pop(), off('Claude Code reports it off on Sonnet 5.6'), 'default: what the session runs');
  told(a);
  pick('', 'xhigh');
  assert.deepStrictEqual([told(a), tab().effort, tab().fast], [[['effort', '']], '', false], 'and a pick of default is checked against that model: a level it lacks is its default');
  n = fastNotes().length;
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast, fastNotes().length], [[], false, n], 'nor has the toggle anything to turn on there');
  // fast mode on, on default, when the session comes to run a model with none: the next pick lets it go, and its
  // process is told
  a.emit({ kind: 'model', id: 'claude-opus-resolved' });
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast], [[['fast', true]], true], 'default is Opus 5.5 again, which has it');
  a.emit({ kind: 'model', id: 'claude-sonnet-resolved' });
  assert.strictEqual(tab().fast, true);
  pick('', 'low');
  assert.deepStrictEqual([told(a), tab().effort, tab().fast, 'fast' in saved()], [[['effort', 'low'], ['fast', false]], 'low', false, false]);
  knobs.slowModel = false;

  // ---- picks in a running tab, as its process is told them: the model first, then its effort. A pick leaves fast mode
  // as it is: kept through a change of model, it is asked again after the model, as Claude Code turns it on for the
  // model the session runs then; on a model with none it goes, and its process is told. A pick that changes nothing
  // tells nothing
  pick('opus', 'max');
  assert.deepStrictEqual(told(a), [['model', 'opus'], ['effort', 'max']], 'at standard speed: nothing of fast mode');
  fast(true);
  assert.deepStrictEqual([told(a), tab().model, tab().effort, tab().fast], [[['fast', true]], 'opus', 'max', true], 'the toggle: fast mode alone');
  pick('opus', 'max');
  assert.deepStrictEqual(told(a), [], 'the same again: nothing');
  pick('opus', 'low');
  assert.deepStrictEqual([told(a), tab().fast], [[['effort', 'low']], true], 'another effort: the effort alone, and fast mode as it was');
  pick('opus', '');
  assert.deepStrictEqual([told(a), tab().effort, tab().fast, saved().fast], [[['effort', '']], '', true, true], 'the model itself: its default effort, and fast mode as it was');
  pick('fable', 'low');
  assert.deepStrictEqual([told(a), tab().fast], [[['model', 'fable'], ['effort', 'low'], ['fast', true]], true], 'another model that has it: kept, and asked again for that model');
  pick('sonnet', '');
  assert.deepStrictEqual([told(a), tab().model, tab().effort, tab().fast, 'fast' in saved()], [[['model', 'sonnet'], ['effort', ''], ['fast', false]], 'sonnet', '', false, false], 'a model with none: fast mode goes, and its process is told');
  pick('fable', 'high');
  assert.deepStrictEqual([told(a), tab().fast], [[['model', 'fable'], ['effort', 'high']], false], 'and it does not come back by itself');
  // the toggle has nothing to turn on, on a model with none
  pick('sonnet', 'high'); told(a);
  n = fastNotes().length;
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast, 'fast' in saved(), fastNotes().length], [[], false, false, n]);
  pick('haiku', 'high');
  assert.deepStrictEqual([told(a), tab().model, tab().effort], [[['model', 'haiku'], ['effort', '']], 'haiku', ''], 'an effort the model lacks is its default');
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast], [[], false]);
  pick('swift', ''); fast(true);
  assert.deepStrictEqual([told(a), tab().model, tab().effort, tab().fast], [[['model', 'swift'], ['effort', ''], ['fast', true]], 'swift', '', true], 'a model with fast mode and no effort control');
  pick('swift', 'max');
  assert.deepStrictEqual([told(a), tab().effort, tab().fast], [[], '', true], 'which has no effort to take');
  // junk is no pick: a model the tab does not list, one that is no word, a level that is none
  for (const junk of [['made-up', 'high'], [7, 'high'], [null, ''], [undefined, undefined], ['gpt-6-sol', 'high']]) {
    pick(...junk);
    assert.deepStrictEqual([told(a), tab().model, tab().effort, tab().fast], [[], 'swift', '', true], JSON.stringify(junk));
  }
  // nor is it a word for the toggle, whichever way that stands: only true and false are. Asked for as it is already,
  // the toggle tells nothing and says nothing
  n = fastNotes().length;
  for (const junk of ['yes', 'true', 1, 0, '', null, undefined, {}]) {
    fast(junk);
    assert.deepStrictEqual([told(a), tab().fast], [[], true], 'while on: ' + JSON.stringify(junk));
  }
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast, fastNotes().length], [[], true, n], 'on, while on');
  fast(false);
  assert.deepStrictEqual([told(a), tab().fast, 'fast' in saved(), fastNotes().length], [[['fast', false]], false, false, n], 'off: told, saved so, and nothing to say in an idle tab');
  for (const junk of ['yes', 'true', 1, 0, '', null, undefined, {}]) {
    fast(junk);
    assert.deepStrictEqual([told(a), tab().fast], [[], false], 'while off: ' + JSON.stringify(junk));
  }
  fast(false);
  assert.deepStrictEqual([told(a), tab().fast, fastNotes().length], [[], false, n], 'off, while off');
  fast(true, 'no-such-tab'); pick('fable', 'high', 'no-such-tab');
  assert.deepStrictEqual([told(a), tab().model, tab().fast], [[], 'swift', false], 'for a tab that is gone: nothing');
  pick('fable', 'ludicrous');
  assert.deepStrictEqual([told(a), tab().model, tab().effort], [[['model', 'fable'], ['effort', '']], 'fable', ''], 'a level that is none: the default');
  pick('fable', 7);
  assert.deepStrictEqual([told(a), tab().effort], [[], '']);

  // ---- a model Claude Code moved the session off (its safeguards refused a response there): picked again, it is asked
  // for again, with its effort, and fast mode after it; and the pill no longer names the other
  pick('fable', 'high'); fast(true); told(a);
  a.emit({ kind: 'fallback', from: 'claude-fable-resolved', to: 'claude-opus-resolved', early: true });
  assert.strictEqual(tab().off.label, 'Opus 5.5', 'the pill names the model it runs');
  pick('fable', 'high');
  assert.deepStrictEqual([told(a), tab().off, tab().fast], [[['model', 'fable'], ['effort', 'high'], ['fast', true]], null, true]);
  fast(false); pick('fable', ''); told(a);
  // the same when its process says it runs another model, with no word of a move (a model chosen in Claude Code itself,
  // say): the tab's own model, picked again, is asked for again
  a.emit({ kind: 'model', id: 'claude-opus-resolved' });
  assert.strictEqual(tab().off.label, 'Opus 5.5', 'the pill names the model it runs');
  pick('fable', '');
  assert.deepStrictEqual([told(a), tab().off], [[['model', 'fable'], ['effort', '']], null]);
  // and when Claude Code moved the session without naming the model it left: the pill has no two models to tell
  // apart, and the tab's own, picked again, is asked for again all the same
  a.emit({ kind: 'fallback', to: 'claude-opus-resolved', early: true });
  assert.strictEqual(tab().off, null);
  pick('fable', '');
  assert.deepStrictEqual(told(a), [['model', 'fable'], ['effort', '']], 'a move on record is enough');
  pick('fable', '');
  assert.deepStrictEqual(told(a), [], 'and once asked, the record is gone: the same pick again tells nothing');

  // ---- on, as its process says, in a tab that does not ask for it (typed there, say): shown as it stands. A pick
  // leaves it as it is; the toggle turns it off, and in an idle tab says nothing of it
  n = fastNotes().length;
  a.emit({ kind: 'fast', state: 'on', why: '' });
  assert.deepStrictEqual([tab().fast, tab().fastState], [false, 'on']);
  pick('fable', 'low');
  assert.deepStrictEqual([told(a), tab().fastState], [[['effort', 'low']], 'on'], 'a pick: the effort alone, and no word of fast mode');
  fast(false);
  assert.deepStrictEqual([told(a), tab().fast, tab().fastState], [[['fast', false]], false, ''], 'the toggle turns it off');
  a.emit({ kind: 'fast', state: 'cooldown', why: '' });
  fast(false);
  assert.deepStrictEqual([told(a), tab().fastState], [[['fast', false]], ''], 'paused is on, for this');
  a.emit({ kind: 'fast', state: 'off', why: '' });
  fast(false);
  assert.deepStrictEqual([told(a), tab().fastState, fastNotes().length], [[], 'off', n], 'off, as said: nothing to turn off');

  // ---- a change shows at once: what its process said before is forgotten as the change is asked of it, so the tab's
  // choice stands in on the toggle until Claude Code says again, with the next turn
  assert.deepStrictEqual([tab().fast, tab().fastState], [false, 'off']);
  n = drawn();
  fast(true);
  assert.deepStrictEqual([told(a), tab().fast, tab().fastState, saved().fast], [[['fast', true]], true, '', true], 'turned on after its process said off: on, as chosen');
  assert.ok(drawn() > n, 'and drawn so');
  a.emit({ kind: 'fast', state: 'on', why: '' });
  fast(false);
  assert.deepStrictEqual([told(a), tab().fast, tab().fastState], [[['fast', false]], false, ''], 'turned off after its process said on: off, as chosen');
  // the same for a change of fast mode the tab asks of it otherwise: asked again after a move to another model, and
  // told off on a model with none
  fast(true); told(a);
  a.emit({ kind: 'fast', state: 'cooldown', why: '' });
  pick('opus', 'low');
  assert.deepStrictEqual([told(a), tab().fast, tab().fastState], [[['model', 'opus'], ['effort', 'low'], ['fast', true]], true, '']);
  a.emit({ kind: 'fast', state: 'on', why: '' });
  pick('opus', 'high');
  assert.deepStrictEqual([told(a), tab().fastState], [[['effort', 'high']], 'on'], 'an effort alone asks nothing of fast mode: as its process said');
  pick('sonnet', '');
  assert.deepStrictEqual([told(a), tab().fast, tab().fastState], [[['model', 'sonnet'], ['effort', ''], ['fast', false]], false, '']);
  pick('fable', 'low'); told(a);

  // ---- what the toggle says. Turned on: one line, with what it costs. Turned off in an idle tab: nothing. While a turn
  // runs, a change is from the next turn, a turn going on at the speed it began with: the toggle shows the choice at
  // once, and the line says when
  {
    let said = fastNotes().length;
    const lines = () => v.events(c).filter((ev) => ev.kind === 'note' && /^Fast mode/.test(ev.text)).slice(said).map((ev) => [ev.text, ev.level]);
    fast(true);
    assert.deepStrictEqual([told(a), lines()], [[['fast', true]], [[NEXT, undefined]]], 'turned on in an idle tab');
    fast(false);
    assert.deepStrictEqual([told(a), lines().length], [[['fast', false]], 1], 'turned off in an idle tab: told, and nothing to say');
    fast(true); told(a);
    v.fire({ type: 'send', sid: c, text: 'hold this turn' });
    a.emit({ kind: 'fast', state: 'on', why: '' });
    said = fastNotes().length;
    fast(true);
    assert.deepStrictEqual([told(a), lines()], [[], []], 'on, while on, during a turn: nothing told, nothing said');
    pick('fable', 'medium');
    assert.deepStrictEqual([told(a), lines()], [[['effort', 'medium']], []], 'nor for another effort, fast mode as it was');
    fast(false);
    assert.deepStrictEqual([told(a), lines(), tab().fast, tab().fastState], [[['fast', false]], [[WAITS.off, undefined]], false, ''], 'turned off during a fast turn: shown at once, and said');
    fast(true);
    assert.deepStrictEqual([told(a), lines(), tab().fast, tab().fastState], [[['fast', true]], [[WAITS.off, undefined], [WAITS.on, undefined]], true, ''], 'and turned on during a turn');
    // fast mode that goes by other than its toggle during a turn is said the same way, the turn going on as it began:
    // here with a pick of a model that has none. Kept through a pick, it says nothing, as the pick itself does
    pick('opus', 'medium');
    assert.deepStrictEqual([told(a), lines().length, tab().fast], [[['model', 'opus'], ['effort', 'medium'], ['fast', true]], 2, true], 'another model that has it, during a turn: asked again, nothing said');
    pick('sonnet', '');
    assert.deepStrictEqual([told(a), lines().slice(2), tab().fast], [[['model', 'sonnet'], ['effort', ''], ['fast', false]], [[WAITS.off, undefined]], false], 'a model with none, during a fast turn');
    pick('haiku', '');
    assert.deepStrictEqual([told(a), lines().length], [[['model', 'haiku'], ['effort', '']], 3], 'at standard speed, a pick during the turn has nothing of it to say');
    // the older message for a model, the same
    pick('fable', 'low'); fast(true); told(a);
    said = fastNotes().length;
    v.fire({ type: 'setModel', sid: c, value: 'opus' });
    assert.deepStrictEqual([told(a), lines()], [[['model', 'opus'], ['fast', true]], []], 'kept: nothing said');
    v.fire({ type: 'setModel', sid: c, value: 'sonnet' });
    assert.deepStrictEqual([told(a), lines(), tab().fast], [[['model', 'sonnet'], ['fast', false]], [[WAITS.off, undefined]], false]);
    a.finish(); await flush();
    said = fastNotes().length;
    pick('fable', 'low'); fast(true); fast(false);
    assert.deepStrictEqual([told(a), lines()], [[['model', 'fable'], ['effort', 'low'], ['fast', true], ['fast', false]], [[NEXT, undefined]]], 'the turn over: turned on is said as in any idle tab, turned off is not');
    assert.deepStrictEqual([tab().fast, tab().fastState], [false, '']);
    // nor is fast mode that goes with a pick, in an idle tab: the toggle going is all there is
    fast(true); told(a);
    said = fastNotes().length;
    pick('sonnet', '');
    assert.deepStrictEqual([told(a), lines(), tab().fast], [[['model', 'sonnet'], ['effort', ''], ['fast', false]], [], false]);
    v.fire({ type: 'setModel', sid: c, value: 'fable' }); fast(true); told(a);
    said = fastNotes().length;
    v.fire({ type: 'setModel', sid: c, value: 'sonnet' });
    assert.deepStrictEqual([told(a), lines(), tab().fast], [[['model', 'sonnet'], ['fast', false]], [], false]);
    pick('fable', 'low'); told(a);
  }

  // ---- usage credits that run out while a turn runs, which the agent says as a refusal, in the turn: off there and
  // then, in one line with why, its process told, and nothing of a stop at the turn's end on top, Claude Code running
  // the rest of it at standard speed
  {
    fast(true); told(a);
    v.fire({ type: 'send', sid: c, text: 'hold this turn' });
    a.emit({ kind: 'fast', state: 'on', why: '' });
    const said = fastNotes().length;
    a.emit({ kind: 'fast', state: 'off', why: 'extra_usage_disabled' });
    assert.deepStrictEqual([fastNotes().slice(said), told(a), tab().fast, tab().fastState, 'fast' in saved()],
      [[off(CREDITS)], [['fast', false]], false, '', false]);
    a.finish(); await flush();
    assert.deepStrictEqual([fastNotes().length, told(a)], [said + 1, []], 'the turn over: nothing more');
  }

  // ---- a model set otherwise (a pick in the "+" list, an older page): fast mode stays on a model that has it, asked
  // again for that model, and goes on one that has none
  fast(true); told(a);
  v.fire({ type: 'setModel', sid: c, value: 'opus' });
  assert.deepStrictEqual([told(a), tab().fast], [[['model', 'opus'], ['fast', true]], true]);
  v.fire({ type: 'setModel', sid: c, value: 'sonnet' });
  assert.deepStrictEqual([told(a), tab().fast, 'fast' in saved()], [[['model', 'sonnet'], ['fast', false]], false, false]);
  v.fire({ type: 'setModel', sid: c, value: 'opus' });
  assert.deepStrictEqual([told(a), tab().fast], [[['model', 'opus']], false], 'and does not come back by itself');
  v.fire({ type: 'setEffort', sid: c, value: 'max' });
  assert.deepStrictEqual(told(a), [['effort', 'max']]);

  // ---- a Codex tab's pick: its model and effort, told as they are (from its next turn); fast mode is no part of it,
  // and its toggle is none
  told(cx);
  pick('gpt-6-luna', 'high', x); fast(true, x);
  assert.deepStrictEqual([told(cx), tab(x).model, tab(x).effort, tab(x).fast, 'fast' in saved(x)], [[['model', 'gpt-6-luna'], ['effort', 'high']], 'gpt-6-luna', 'high', false, false]);
  pick('gpt-6-luna', 'ultra', x);
  assert.deepStrictEqual([told(cx), tab(x).effort], [[['effort', '']], ''], 'a level that model lacks: its default');
  pick('', 'ultra', x);
  assert.deepStrictEqual([told(cx), tab(x).model, tab(x).effort], [[['model', ''], ['effort', 'ultra']], '', 'ultra']);
  m.perch.get(x).post({ kind: 'fast', state: 'on', why: '' });
  assert.deepStrictEqual([tab(x).fast, tab(x).fastState], [false, ''], 'and no word of it is one of a Codex tab\'s');
  // fast mode is Claude's alone: a Codex model its list marked so (none does) would give a Codex tab none to turn on
  {
    const quick = { value: 'quick', label: 'Quick', description: '', efforts: ['low', 'high'], defaultEffort: 'low', fast: true };
    const r = install(undefined, { catalogs: { claude, codex: { defaultModel: { label: 'Quick', efforts: ['low', 'high'], defaultEffort: 'low', fast: true }, models: [quick] } } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    w.fire({ type: 'new', kind: 'codex' }); const id = w.lastTabs().active;
    w.fire({ type: 'setChoice', sid: id, model: 'quick', effort: 'high' }); w.fire({ type: 'setFast', sid: id, value: true });
    assert.deepStrictEqual([w.tab(id).model, w.tab(id).effort, w.tab(id).fast, 'fast' in saved(id, r)], ['quick', 'high', false, false]);
    assert.deepStrictEqual(w.events(id).filter((ev) => ev.kind === 'note' && /^Fast mode/.test(ev.text)), []);
    r.perch.dispose();
  }

  // ---- a restart: no process to say how it stands; the tab's choice stays, and the next process starts so
  pick('fable', 'high'); fast(true); told(a);
  a.emit({ kind: 'fast', state: 'on', why: '' });
  s.restart();
  assert.deepStrictEqual([tab().fast, tab().fastState, tab().started], [true, '', false]);
  v.fire({ type: 'send', sid: c, text: 'again' }); const b = last();
  assert.notStrictEqual(b, a);
  assert.deepStrictEqual([b.o.model, b.o.effort, b.o.fast], ['fable', 'high', true]);

  // ---- another profile: the process moves to another account, and fast mode does not go with the tab; nor is it back
  // when the tab is, with the model and effort it had there
  b.emit({ kind: 'fast', state: 'on', why: '' });
  const home = s.profile, elsewhere = m.perch.profileIdForWay('bedrock');
  assert.notStrictEqual(elsewhere, home);
  n = fastNotes().length;
  v.fire({ type: 'setProfile', sid: c, id: elsewhere }); await flush(); await flush();
  assert.deepStrictEqual([tab().profile.id, tab().fast, tab().fastState, 'fast' in saved()], [elsewhere, false, '', false]);
  assert.deepStrictEqual(told(b), [['fast', false]], 'the process it leaves is told, whatever becomes of it');
  assert.strictEqual(fastNotes().length, n, 'in an idle tab, nothing is said of it');
  v.fire({ type: 'setProfile', sid: c, id: home }); await flush(); await flush();
  assert.deepStrictEqual([tab().profile.id, tab().model, tab().effort, tab().fast], [home, 'fable', 'high', false]);
  v.fire({ type: 'send', sid: c, text: 'back' }); const d = last();
  assert.deepStrictEqual([d.o.model, d.o.effort, 'fast' in d.o && d.o.fast !== undefined], ['fable', 'high', false], 'started without');
  // a tab at standard speed has nothing of it to tell the process it leaves
  v.fire({ type: 'setProfile', sid: c, id: elsewhere }); await flush(); await flush();
  assert.deepStrictEqual([tab().profile.id, told(d)], [elsewhere, []]);
  v.fire({ type: 'setProfile', sid: c, id: home }); await flush(); await flush();
  v.fire({ type: 'send', sid: c, text: 'and back' }); const e = last();
  assert.notStrictEqual(e, d);
  // the same profile picked again is no move
  fast(true); told(e);
  v.fire({ type: 'setProfile', sid: c, id: home }); await flush();
  assert.deepStrictEqual([tab().fast, told(e)], [true, []]);
  // a move asked while a turn runs waits for the turn's end: the tab is at standard speed from the pick, its process is
  // told, and what that process said of the turn it still runs is forgotten with the asking, as for any change. That
  // turn goes on as it began, which is said as the toggle says it
  v.fire({ type: 'send', sid: c, text: 'hold this turn' });
  e.emit({ kind: 'fast', state: 'on', why: '' });
  n = fastNotes().length;
  v.fire({ type: 'setProfile', sid: c, id: elsewhere }); await flush(); await flush();
  assert.deepStrictEqual([tab().profile.id, tab().fast, tab().fastState, tab().started, told(e)], [elsewhere, false, '', true, [['fast', false]]]);
  assert.deepStrictEqual(fastNotes().slice(n), [WAITS.off], 'said once');
  e.finish(); await flush(); await flush();
  assert.deepStrictEqual([tab().fastState, tab().started], ['', false], 'the turn over, the process gone: none to say');
  v.fire({ type: 'setProfile', sid: c, id: home }); await flush(); await flush();
  fast(true);
  assert.deepStrictEqual([tab().profile.id, tab().fast, saved().fast], [home, true, true], 'turned on again where it was');

  // ---- the other vendor, and back: fast mode is not kept for the return. A model picked there before anything is
  // said: the divider names it, as it does for a model set any other way
  v.fire({ type: 'switchVendor', sid: c, kind: 'codex', model: '', effort: '' }); await until(() => s.kind === 'codex'); await flush();
  assert.deepStrictEqual([tab().kind, tab().fast, tab().fastState, 'fast' in saved()], ['codex', false, '', false]);
  const divider = () => v.events(c).filter((ev) => ev.kind === 'note' && ev.vendor === 'codex').pop().text;
  assert.ok(/^Continued on Codex with /.test(divider()) && !/GPT-6-Luna/.test(divider()), divider());
  pick('gpt-6-luna', 'high');
  assert.ok(/^Continued on Codex with GPT-6-Luna\b/.test(divider()), divider());
  fast(true);
  assert.strictEqual(tab().fast, false, 'on Codex, the tab has no fast mode to turn on');
  v.fire({ type: 'switchVendor', sid: c, kind: 'claude', model: null, effort: null }); await until(() => s.kind === 'claude'); await flush();
  assert.deepStrictEqual([tab().kind, tab().model, tab().fast], ['claude', 'fable', false]);

  // ---- a reload: the tab comes back with its choice, and its process starts so
  pick('opus', 'xhigh'); fast(true);
  assert.strictEqual(saved().fast, true);
  const state = m.memento._dump();
  m.perch.dispose();
  {
    const r = install(state, { catalogs: { claude } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.deepStrictEqual([w.tab(c).model, w.tab(c).effort, w.tab(c).fast, w.tab(c).fastState], ['opus', 'xhigh', true, '']);
    w.fire({ type: 'send', sid: c, text: 'after the reload' });
    assert.deepStrictEqual([last().o.model, last().o.effort, last().o.fast], ['opus', 'xhigh', true]);
    r.perch.dispose();
  }
  // to a catalog in which its model has none (the profile's backend has changed): let go as the catalog comes, saved so
  {
    const plain = { defaultModel: Object.assign({}, claude.defaultModel), models: claude.models.map((e) => { const o = Object.assign({}, e); delete o.fast; return o; }), commands: [] };
    delete plain.defaultModel.fast;
    const r = install(state, { catalogs: { claude: plain } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.deepStrictEqual([w.tab(c).model, w.tab(c).effort, w.tab(c).fast, 'fast' in saved(c, r)], ['opus', 'xhigh', false, false]);
    w.fire({ type: 'send', sid: c, text: 'after the reload' });
    assert.strictEqual(last().o.fast, undefined, 'and its process starts without');
    r.perch.dispose();
  }
  // before its catalog has come, the tab is as it was saved: its process starts so, and says how it stands
  {
    let give; const later = new Promise((res) => { give = res; });
    const r = install(state, { catalogs: { claude: () => later } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.strictEqual(w.tab(c).fast, true);
    w.fire({ type: 'send', sid: c, text: 'before the list' });
    assert.strictEqual(last().o.fast, true);
    give(claude); await flush(); await flush();
    assert.strictEqual(w.tab(c).fast, true, 'a catalog in which the model has it: kept');
    r.perch.dispose();
  }
  // what a saved tab says of it is taken only as a yes, and only of a Claude tab
  {
    const odd = JSON.parse(JSON.stringify(state));
    const mine = odd[STATE].sessions.find((t) => t.id === c), theirs = odd[STATE].sessions.find((t) => t.id === x);
    mine.fast = 'yes'; theirs.fast = true;
    const r = install(odd, { catalogs: { claude } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.deepStrictEqual([w.tab(c).model, w.tab(c).fast, w.tab(x).fast], ['opus', false, false]);
    r.perch.dispose();
  }
  // a model the list lacks (one saved by its id, or set in the settings) is offered still, with any effort the list
  // has, and no fast mode
  {
    const odd = JSON.parse(JSON.stringify(state));
    odd[STATE].sessions.find((t) => t.id === c).model = 'claude-custom-9';
    const r = install(odd, { catalogs: { claude } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.strictEqual(w.tab(c).fast, false, 'saved with fast mode, on a model the list has none for: let go');
    const custom = w.tab(c).models.find((o) => o.value === 'claude-custom-9');
    assert.deepStrictEqual([custom.label, custom.efforts, custom.defaultEffort, 'fast' in custom], ['claude-custom-9', ALL, '', false]);
    w.fire({ type: 'setChoice', sid: c, model: 'claude-custom-9', effort: 'max' }); w.fire({ type: 'setFast', sid: c, value: true });
    assert.deepStrictEqual([w.tab(c).model, w.tab(c).effort, w.tab(c).fast], ['claude-custom-9', 'max', false]);
    r.perch.dispose();
  }
  // with no model list (Claude Code's has not come, or never does): default alone, with the vendor's own efforts and no
  // fast mode to turn on. A tab saved with it is as it was saved, a Claude tab only, and keeps it through a pick, there
  // being no list to say its model has none; a refusal has no model to name
  {
    const bare = JSON.parse(JSON.stringify(state));
    const mine = bare[STATE].sessions.find((t) => t.id === c), theirs = bare[STATE].sessions.find((t) => t.id === x);
    mine.model = ''; mine.effort = ''; mine.fast = true; theirs.fast = true;
    const r = install(bare, { catalogs: { claude: null, codex: null } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    assert.deepStrictEqual(w.tab(c).models.map((o) => [o.value, o.label, o.efforts, o.defaultEffort, 'fast' in o]), [['', 'default', ALL, '', false]]);
    assert.deepStrictEqual(w.tab(x).models[0].efforts, ['minimal', 'low', 'medium', 'high', 'xhigh'], 'a Codex tab: Codex\'s own');
    assert.deepStrictEqual([w.tab(c).fast, w.tab(x).fast], [true, false]);
    w.fire({ type: 'setChoice', sid: c, model: '', effort: 'max' });
    assert.deepStrictEqual([w.tab(c).effort, w.tab(c).fast], ['max', true], 'an effort of the vendor\'s own is taken, and fast mode stays');
    r.perch.get(c).post({ kind: 'fast', state: 'off', why: '' });
    assert.deepStrictEqual([w.events(c).filter((ev) => ev.kind === 'note').pop().text, w.tab(c).fast], [off('Claude Code reports it off on this model'), false]);
    w.fire({ type: 'setFast', sid: c, value: true });
    assert.deepStrictEqual([w.tab(c).fast, 'fast' in saved(c, r)], [false, false], 'there is none to turn on with no list to say the model has it');
    r.perch.dispose();
  }

  // ---- a running tab whose catalog comes again without fast mode for its model: let go, saved so, and its process
  // told; said, as the toggle says it, in a tab whose turn still runs, which goes on as it began. A tab at standard
  // speed, on a model with none, is told nothing
  {
    const cats = { claude };
    const r = install(undefined, { catalogs: cats }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    const lines = (sid) => w.events(sid).filter((ev) => ev.kind === 'note' && /^Fast mode/.test(ev.text)).map((ev) => ev.text);
    w.fire({ type: 'new', kind: 'claude' }); const plain = w.lastTabs().active;
    w.fire({ type: 'setChoice', sid: plain, model: 'sonnet', effort: '' });
    w.fire({ type: 'send', sid: plain, text: 'hi' }); const p0 = last();
    w.fire({ type: 'new', kind: 'claude' }); const id = w.lastTabs().active;
    w.fire({ type: 'setChoice', sid: id, model: 'fable', effort: 'high' }); w.fire({ type: 'setFast', sid: id, value: true });
    w.fire({ type: 'send', sid: id, text: 'hi' }); const p = last();
    assert.notStrictEqual(p, p0);
    w.fire({ type: 'new', kind: 'claude' }); const mid = w.lastTabs().active;
    w.fire({ type: 'setChoice', sid: mid, model: 'fable', effort: 'high' }); w.fire({ type: 'setFast', sid: mid, value: true });
    w.fire({ type: 'send', sid: mid, text: 'hold this turn' }); const p1 = last();
    assert.notStrictEqual(p1, p);
    assert.deepStrictEqual([p.o.fast, saved(id, r).fast, told(p0), told(p), told(p1)], [true, true, [], [], []]);
    r.cats.claude = { defaultModel: Object.assign({}, claude.defaultModel), models: claude.models.map((e) => (e.value === 'fable' ? model('fable', 'Fable 5.2', ALL) : e)), commands: [] };
    await r.perch.loadCatalogs(true); await flush();
    assert.deepStrictEqual([w.tab(id).fast, 'fast' in saved(id, r), told(p), told(p0)], [false, false, [['fast', false]], []]);
    assert.deepStrictEqual([w.tab(mid).fast, 'fast' in saved(mid, r), told(p1)], [false, false, [['fast', false]]]);
    assert.deepStrictEqual([lines(id), lines(mid), lines(plain)], [[NEXT], [NEXT, WAITS.off], []], 'said where a turn runs, and there alone');
    r.perch.dispose();
  }

  // ---- a pick of default in a running session: the session goes to Claude Code's built-in default, which the model
  // new sessions start on need not be (the settings name another). Fast mode is not judged by that one: it stays as it
  // was, asked again after the model, and Claude Code says how it stands on the model the session runs then
  {
    const cat = { defaultModel: { label: 'Sonnet 5.6', model: 'claude-sonnet-resolved', description: 'Balanced', efforts: FOUR, defaultEffort: '' }, models: claude.models, commands: [] };
    const r = install(undefined, { catalogs: { claude: cat } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    w.fire({ type: 'new', kind: 'claude' }); const id = w.lastTabs().active;
    w.fire({ type: 'setChoice', sid: id, model: 'fable', effort: 'high' }); w.fire({ type: 'setFast', sid: id, value: true });
    w.fire({ type: 'send', sid: id, text: 'hi' }); const p = last(); told(p);
    assert.deepStrictEqual([w.tab(id).models[0].label, 'fast' in w.tab(id).models[0]], ['default · Sonnet 5.6', false], 'default, as the list names it: what new sessions start on, which has none');
    w.fire({ type: 'setChoice', sid: id, model: '', effort: 'high' });
    assert.deepStrictEqual([told(p), w.tab(id).model, w.tab(id).fast, saved(id, r).fast], [[['model', ''], ['effort', 'high'], ['fast', true]], '', true, true], 'kept, and asked again after the model');
    assert.deepStrictEqual([w.tab(id).models[0].label, w.tab(id).models[0].fast], ['default · Opus 5.5', true], 'default, in this session, is Opus 5.5, as its process says: it has fast mode');
    // the older message for a model, the same
    w.fire({ type: 'setChoice', sid: id, model: 'fable', effort: 'high' }); told(p);
    w.fire({ type: 'setModel', sid: id, value: '' });
    assert.deepStrictEqual([told(p), w.tab(id).model, w.tab(id).fast], [[['model', ''], ['fast', true]], '', true]);
    // its process then says the session runs a model with none. That alone lets nothing go: Claude Code says how it
    // stands with the next turn, as a refusal. A pick on default after it is judged by the model the session runs
    p.emit({ kind: 'model', id: 'claude-sonnet-resolved' });
    assert.deepStrictEqual([w.tab(id).models[0].label, 'fast' in w.tab(id).models[0], w.tab(id).fast, told(p)], ['default · Sonnet 5.6', false, true, []]);
    w.fire({ type: 'setChoice', sid: id, model: '', effort: 'low' });
    assert.deepStrictEqual([told(p), w.tab(id).fast, 'fast' in saved(id, r)], [[['effort', 'low'], ['fast', false]], false, false], 'its model known: fast mode goes with a model that has none');
    // with no process, default is the model new sessions start on: fast mode goes with a pick of it, either way
    for (const type of ['setChoice', 'setModel']) {
      w.fire({ type: 'new', kind: 'claude' }); const idle = w.lastTabs().active;
      w.fire({ type: 'setChoice', sid: idle, model: 'fable', effort: 'high' }); w.fire({ type: 'setFast', sid: idle, value: true });
      assert.strictEqual(saved(idle, r).fast, true);
      w.fire(type === 'setChoice' ? { type, sid: idle, model: '', effort: 'high' } : { type, sid: idle, value: '' });
      assert.deepStrictEqual([w.tab(idle).model, w.tab(idle).fast, 'fast' in saved(idle, r)], ['', false, false], type);
    }
    r.perch.dispose();
  }

  // ---- a restart of a tab on default: its next process starts on the model new sessions start on, which need not be
  // the one the session ran. Fast mode goes with a model that has none, as an effort that model lacks does
  {
    const cat = { defaultModel: { label: 'Sonnet 5.6', model: 'claude-sonnet-resolved', description: 'Balanced', efforts: FOUR, defaultEffort: '' }, models: claude.models, commands: [] };
    const r = install(undefined, { catalogs: { claude: cat } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    w.fire({ type: 'new', kind: 'claude' }); const id = w.lastTabs().active;
    w.fire({ type: 'setFast', sid: id, value: true });
    assert.strictEqual(w.tab(id).fast, false, 'default is Sonnet 5.6 for a tab with no process: no fast mode to turn on');
    w.fire({ type: 'send', sid: id, text: 'hi' }); const p = last();
    p.emit({ kind: 'model', id: 'claude-fable-resolved' });   // default, in this session, is Fable 5.2
    assert.deepStrictEqual([w.tab(id).models[0].efforts, w.tab(id).models[0].fast], [ALL, true]);
    w.fire({ type: 'setChoice', sid: id, model: '', effort: 'high' }); w.fire({ type: 'setFast', sid: id, value: true });
    assert.deepStrictEqual([w.tab(id).effort, w.tab(id).fast, saved(id, r).fast], ['high', true, true]);
    r.perch.get(id).restart();
    assert.deepStrictEqual([w.tab(id).models[0].efforts, 'fast' in w.tab(id).models[0]], [FOUR, false], 'default is the model new sessions start on again');
    assert.deepStrictEqual([w.tab(id).effort, w.tab(id).fast, 'fast' in saved(id, r)], ['high', false, false], 'fast mode goes, saved so; an effort the model has stays');
    w.fire({ type: 'send', sid: id, text: 'again' }); const p2 = last();
    assert.deepStrictEqual([p2 !== p, p2.o.effort, p2.o.fast], [true, 'high', undefined], 'and its next process starts without');
    p2.emit({ kind: 'model', id: 'claude-fable-resolved' });
    w.fire({ type: 'setChoice', sid: id, model: '', effort: 'xhigh' });
    assert.strictEqual(saved(id, r).effort, 'xhigh');
    r.perch.get(id).restart();
    assert.deepStrictEqual([w.tab(id).effort, saved(id, r).effort], ['', ''], 'an effort it lacks goes the same way, saved so');
    // and both at once
    w.fire({ type: 'send', sid: id, text: 'once more' }); const p3 = last();
    p3.emit({ kind: 'model', id: 'claude-fable-resolved' });
    w.fire({ type: 'setChoice', sid: id, model: '', effort: 'xhigh' }); w.fire({ type: 'setFast', sid: id, value: true });
    assert.deepStrictEqual([p3 !== p2, saved(id, r).effort, saved(id, r).fast], [true, 'xhigh', true]);
    r.perch.get(id).restart();
    assert.deepStrictEqual([w.tab(id).effort, w.tab(id).fast, saved(id, r).effort, 'fast' in saved(id, r)], ['', false, '', false], 'the effort and fast mode, both');
    r.perch.dispose();
  }

  // ---- a tab that moves to another profile once its turn is over (note 213): fast mode turned on meanwhile is for the
  // next process, on the account it moves to. The one it leaves isn't told: a message queued in it would be billed for
  // it, to the account left. Nor is what that one says of itself a word on the tab's. Off, it is told, as ever
  {
    const cat = { defaultModel: { label: 'Sonnet 5.6', model: 'claude-sonnet-resolved', description: 'Balanced', efforts: FOUR, defaultEffort: '' }, models: claude.models, commands: [] };
    const r = install(undefined, { catalogs: { claude: cat } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
    w.fire({ type: 'new', kind: 'claude' }); const id = w.lastTabs().active, home = w.tab(id).profile.id, to = r.perch.profileIdForWay('bedrock');
    const choose = (mod, effort) => w.fire({ type: 'setChoice', sid: id, model: mod, effort }), toggle = (on) => w.fire({ type: 'setFast', sid: id, value: on }), move = (p) => w.fire({ type: 'setProfile', sid: id, id: p });
    const said = () => w.events(id).filter((ev) => ev.kind === 'note' && /^Fast mode/.test(ev.text)).map((ev) => ev.text);
    let read = 0;
    /** The tab's fast mode, as chosen and as its process says it stands; and, since last read here, what process `p` was told and what was said of it */
    const now = (p) => { const lines = said().slice(read); read += lines.length; return [w.tab(id).fast, w.tab(id).fastState, told(p), lines]; };
    choose('fable', 'high');
    w.fire({ type: 'send', sid: id, text: 'hold this turn' }); const p = last();
    move(to); await flush();
    choose('opus', 'low'); toggle(true);
    assert.deepStrictEqual(now(p), [true, '', [], [WAITS.on]]);
    for (const state of ['off', 'on']) {
      p.emit({ kind: 'fast', state, why: '' }); p.emit({ kind: 'model', id: 'claude-haiku-resolved' });   // which draws the tab
      assert.deepStrictEqual(now(p), [true, '', [], []], state);
    }
    choose('fable', 'low');
    assert.deepStrictEqual(now(p), [true, '', [], []], 'kept, on another model that has it too');
    choose('', 'low');
    assert.deepStrictEqual(now(p), [false, '', [['fast', false]], [WAITS.off]], 'not on default there, which is Sonnet, whatever this process runs');
    choose('opus', 'low'); toggle(true); now(p);
    p.emit({ kind: 'fast', state: '', why: 'error', text: 'not now' });
    assert.deepStrictEqual(now(p), [true, '', [], [unsure(' (not now)')]], 'a turn-off it did not take is said, as ever');
    w.fire({ type: 'send', sid: id, text: 'and this' }); p.finish(); await flush(); await flush();
    assert.deepStrictEqual([p.sent.length, p.disposed, now(p)], [2, true, [true, '', [], []]]);
    w.fire({ type: 'send', sid: id, text: 'go on' }); await flush(); const q = last();
    assert.deepStrictEqual([q !== p, q.o.model, q.o.effort, q.o.fast], [true, 'opus', 'low', true], 'the next process starts with it');
    // the move called off: the tab stays with its process, both at standard speed; and it is told again from then on
    w.fire({ type: 'send', sid: id, text: 'hold this one' });
    move(home); await flush(); choose('opus', 'low'); toggle(true); now(q);
    move(to); await flush();
    assert.deepStrictEqual(now(q), [false, '', [['fast', false]], [WAITS.off]]);
    toggle(true);
    assert.deepStrictEqual(now(q), [true, '', [['fast', true]], [WAITS.on]]);
    r.perch.dispose();
  }

  // ---- a profile with a model list of its own (a sign-in in a folder of its own): the subscription's stands in until
  // its own has come; when that has no fast mode for the tab's model, the tab lets it go: saved so, and its process told
  {
    const HOME_P = { id: 'p-0', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' };
    const WORK = { id: 'p-1', name: 'Work', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' };
    const on = (id, more) => Object.assign({ id, kind: 'claude', title: id, titled: true, location: 'sidebar', profile: 'p-1' }, more);
    let give; const later = new Promise((res) => { give = res; });
    // its own list is asked for in its folder; the subscription's is not
    const r = install({ [STATE]: { active: 'f', counters: { claude: 2, codex: 0 }, sessions: [on('q'), on('f')] } },
      { profiles: { version: 1, profiles: [HOME_P, WORK], last: { claude: 'p-1', codex: null } }, catalogs: { claude: (o) => (o.env && o.env.CLAUDE_CONFIG_DIR ? later : claude) } }); await flush();
    const folder = path.join(r.home, WORK.folder.slice(2));
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(folder, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'fake-login' } }), { mode: 0o600 });
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush(); await flush();
    assert.deepStrictEqual([w.tab('q').profile.id, w.tab('f').profile.id], ['p-1', 'p-1']);
    w.fire({ type: 'setChoice', sid: 'f', model: 'fable', effort: 'high' }); w.fire({ type: 'setFast', sid: 'f', value: true });
    assert.deepStrictEqual([w.tab('f').fast, saved('f', r).fast], [true, true], 'by the subscription\'s list, which stands in');
    w.fire({ type: 'send', sid: 'q', text: 'hi' }); await flush(); const p0 = last();
    w.fire({ type: 'send', sid: 'f', text: 'hold this turn' }); await flush(); const p = last();
    assert.notStrictEqual(p, p0);
    assert.deepStrictEqual([p.o.fast, told(p0), told(p)], [true, [], []]);
    give({ defaultModel: Object.assign({}, claude.defaultModel), models: claude.models.map((e) => (e.value === 'fable' ? model('fable', 'Fable 5.2', ALL) : e)), commands: [] });
    await flush(); await flush();
    assert.deepStrictEqual([w.tab('f').fast, 'fast' in saved('f', r), told(p), told(p0)], [false, false, [['fast', false]], []]);
    assert.deepStrictEqual(w.events('f').filter((ev) => ev.kind === 'note' && /^Fast mode/.test(ev.text)).map((ev) => ev.text), [NEXT, WAITS.off], 'its turn still runs, and goes on as it began: said');
    r.perch.dispose();
  }
  // a reload with tabs saved in fast mode, at an effort: the subscription's list comes first, with fewer efforts and no
  // fast mode. A tab on it lets go of both, one whose profile is gone too. One with a list of its own on its way (a
  // folder of its own, an API key) is not judged by the one that stands in, whatever happens to it meanwhile, nor as
  // another profile's comes, but by its own; a pick made from the one that stands in is judged by that
  {
    const HOME_P = { id: 'p-0', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' };
    const WORK = { id: 'p-1', name: 'Work', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' };
    const KEY = { id: 'p-5', name: 'Anthropic API key', vendor: 'claude', way: 'apiKey', keyFile: path.join(process.env.HOME, 'fast-key') };
    fs.writeFileSync(KEY.keyFile, 'sk-ant-fast\n');
    const on = (id, p, more) => Object.assign({ id, kind: 'claude', title: id, titled: true, location: 'sidebar', profile: p.id, model: 'opus', effort: 'max', fast: true }, more);
    const less = (e) => { const o = Object.assign({}, e, { efforts: ['low', 'high'] }); delete o.fast; return o; };
    const LESS = { defaultModel: less(claude.defaultModel), models: claude.models.map(less), commands: [] };
    const come = {}, held = (which) => new Promise((res) => { come[which] = async (cat) => { res(cat); await flush(); await flush(); }; });
    // Codex has one list for all its profiles, Bedrock's too: its tab is held to that as it comes
    const CODEX_BED = { id: 'p-b', name: 'Codex on Bedrock', vendor: 'codex', way: 'bedrock' };
    const x9 = { id: 'x9', kind: 'codex', title: 'x9', titled: true, location: 'sidebar', profile: CODEX_BED.id, model: 'gpt-5.5', effort: 'minimal' };
    const r = install({ [STATE]: { active: 'h', counters: { claude: 7, codex: 1 }, sessions: [on('g', { id: 'p-gone' }), on('h', HOME_P), on('w', WORK), on('k', KEY), on('d', KEY, { model: '' }), on('m', KEY), on('c', KEY), x9] } },
      { profiles: { version: 1, profiles: [HOME_P, WORK, KEY, CODEX_BED], last: { claude: 'p-0', codex: null } },
        globals: { [CHOICES]: { 'p-5': { model: 'fable', effort: 'max' } } },
        catalogs: { claude: (o) => held(o.env.CLAUDE_CONFIG_DIR ? 'work' : o.env.ANTHROPIC_API_KEY ? 'key' : 'window') } }); await flush();
    const w = fakeView(); r.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush(); await flush();
    assert.deepStrictEqual(Object.keys(come).sort(), ['key', 'window', 'work'], 'each list is asked for');
    assert.deepStrictEqual([w.tab('x9').model, w.tab('x9').effort, saved('x9', r).effort], ['gpt-5.5', '', ''], 'an effort GPT-5.5 doesn\'t take there: gone');
    const KEPT = ['max', true, true], GONE = ['', false, false];
    const one = (id) => [w.tab(id).effort, w.tab(id).fast, saved(id, r).fast === true], how = () => ['g', 'h', 'w', 'k'].map(one);
    await come.window(LESS);
    assert.deepStrictEqual(how(), [GONE, GONE, KEPT, KEPT], 'the subscription\'s: the tabs on it let both go');
    // no tab asks before its list is on its way; one that did would find it not here, as on the way
    assert.strictEqual(r.perch.standsIn(Object.assign({}, KEY, { id: 'p-6' })), true, 'a key whose list nobody has asked for');
    // the key's own still on its way: a process started, and let go
    w.fire({ type: 'send', sid: 'k', text: 'hi' }); await flush(); const pk = last();
    r.perch.get('k').restart();
    assert.deepStrictEqual([pk.o.effort, pk.o.fast, pk.disposed, one('k'), saved('k', r).effort], ['max', true, true, KEPT, 'max'], 'its process goes: the tab keeps both');
    // on default, one that says which model that is: a model with fewer in the list that stands in
    w.fire({ type: 'send', sid: 'd', text: 'hi' }); await flush(); const pd = last();
    pd.emit({ kind: 'model', id: 'claude-haiku-resolved' });
    assert.deepStrictEqual([one('d'), told(pd)], [KEPT, []], 'its process says it runs Haiku: nothing is said of what that takes yet');
    // a tab made on the key, on what was last chosen there
    w.fire({ type: 'new', kind: 'claude', profile: 'p-5' }); const made = w.lastTabs().active;
    assert.deepStrictEqual([w.tab(made).profile.id, w.tab(made).model, w.tab(made).effort], ['p-5', 'fable', 'max']);
    // an effort Claude Code has no word for is none of any list's, as with no list at all
    r.perch.get(made).effort = 'most'; r.perch.get(made).reconcile();
    assert.strictEqual(r.perch.get(made).effort, '');
    // a pick is made from the list that stands in, and is held to what it offers
    w.fire({ type: 'setModel', sid: 'm', value: 'haiku' });
    w.fire({ type: 'setChoice', sid: 'c', model: 'sonnet', effort: 'max' });
    assert.deepStrictEqual([one('m'), one('c')], [GONE, GONE], 'no effort, or not that one, and no fast mode there');
    await come.work(LESS);
    assert.deepStrictEqual(how(), [GONE, GONE, GONE, KEPT], 'Work\'s: Work\'s tab does');
    await come.key(claude);
    assert.deepStrictEqual(how(), [GONE, GONE, GONE, KEPT], 'the key\'s, which has both: kept');
    assert.deepStrictEqual([one('d'), told(pd)], [GONE, [['effort', ''], ['fast', false]]], 'Haiku has neither there: both go, and its process is told');
    r.perch.dispose();
  }

  // ---- a gateway that names the effort in the model: the pick is one name, and no effort setting on top; its models
  // have no fast mode, and the toggle none to turn on
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-fast-gw-')), file = path.join(dir, 'env');
    fs.writeFileSync(file, 'export ANTHROPIC_BASE_URL=https://gw.example/llm-api\nexport ANTHROPIC_AUTH_TOKEN=t\nexport ANTHROPIC_MODEL=router-bargain[1m]\n');
    const ids = ['opus', 'opus-high', 'opus-max', 'fable', 'fable-high'];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: ids.map((id) => ({ id })) }) });
    try {
      const g = install(undefined, { config: { 'claude.gatewayEnv': file }, catalogs: { claude } }); await flush();
      const w = fakeView(); g.registered['perch.main'].resolveWebviewView(w.view); w.fire({ type: 'ready' }); await flush();
      w.fire({ type: 'new', kind: 'claude' }); const id = w.lastTabs().active;
      w.fire({ type: 'setProfile', sid: id, id: g.perch.profileIdForWay('gateway') }); await flush(); await flush();
      assert.deepStrictEqual(w.tab(id).models.map((o) => [o.value, o.efforts, 'fast' in o]), [['', [], false], ['anthropic/opus[1m]', ['high', 'max'], false], ['anthropic/fable[1m]', ['high'], false]]);
      w.fire({ type: 'setChoice', sid: id, model: 'anthropic/opus[1m]', effort: 'high' }); w.fire({ type: 'setFast', sid: id, value: true });
      assert.deepStrictEqual([w.tab(id).model, w.tab(id).effort, w.tab(id).fast], ['anthropic/opus[1m]', 'high', false]);
      w.fire({ type: 'send', sid: id, text: 'go' }); await flush();
      const p = last();
      assert.deepStrictEqual([p.o.model, p.o.effort, p.o.fast], ['anthropic/opus-high[1m]', undefined, undefined]);
      told(p);
      w.fire({ type: 'setChoice', sid: id, model: 'anthropic/opus[1m]', effort: 'max' });
      assert.deepStrictEqual(told(p), [['model', 'anthropic/opus-max[1m]']], 'another effort: the model\'s name at that effort');
      w.fire({ type: 'setChoice', sid: id, model: 'anthropic/opus[1m]', effort: 'max' });
      assert.deepStrictEqual(told(p), [], 'the same again: nothing');
      w.fire({ type: 'setChoice', sid: id, model: 'anthropic/fable[1m]', effort: 'high' });
      assert.deepStrictEqual(told(p), [['model', 'anthropic/fable-high[1m]'], ['effort', '']], 'another model: its name at the effort, and no effort setting on top');
      w.fire({ type: 'setChoice', sid: id, model: 'anthropic/fable[1m]', effort: '' });
      assert.deepStrictEqual(told(p), [['model', 'anthropic/fable[1m]']], 'its default effort: the plain name');
      g.perch.dispose();
    } finally { globalThis.fetch = realFetch; fs.rmSync(dir, { recursive: true, force: true }); }
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('FAST MODE OK');
})().catch((e) => { console.error('FAST MODE FAILED:', e.stack || e.message); process.exit(1); });
