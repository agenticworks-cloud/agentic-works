// How a skill, a rule, an agent or a command of the side bar's lists opens: src/listedMarkdown.js, on a stand-in for
// VS Code's tabs that tells of a switch as VS Code 1.148 does (docs/notes/105-markdown.md).
const assert = require('assert');
const { ListedMarkdown, KEY } = require('../src/listedMarkdown');

const PAGE = 'vscode.markdown.preview.editor';
const file = (p) => ({ scheme: 'file', fsPath: p, toString: () => 'file://' + p });
const tab = (uri, viewType, isActive) => ({ isActive: !!isActive, input: viewType ? { uri, viewType } : { uri } });

function make(kept = {}) {
  const did = [], groups = [], clock = { t: 1000 };
  const store = { get: (k) => kept[k], update: async (k, v) => { if (v === undefined) delete kept[k]; else kept[k] = v; } };
  const m = new ListedMarkdown({ store, groups: () => groups, now: () => clock.t,
    rendered: async (uri, column) => { did.push(['rendered', uri.fsPath, column]); }, text: async (uri, column) => { did.push(['text', uri.fsPath, column]); } });
  // a group's tabs as they are once `closed` has gone from it; the one in front was opened `ms` before, null for long ago
  const closes = (closed, left, ms = 30, viewColumn = 2) => {
    groups.splice(0, groups.length, { viewColumn: 1, tabs: [] }, { viewColumn, tabs: left });
    for (const x of [closed, ...left]) x.group = { viewColumn };
    const front = left.find((x) => x.isActive);
    if (front && ms !== null) { m.tabsChanged({ opened: [Object.assign({}, front, { isActive: false })], changed: [], closed: [] }); m.tabsChanged({ opened: [], changed: [front], closed: [] }); clock.t += ms; }
    m.tabsChanged({ opened: [], changed: [], closed: [closed] });
  };
  return { m, did, kept, closes, groups, clock };
}

(async () => {
  const a = file('/s/a/SKILL.md'), b = file('/s/b/SKILL.md');

  // ---- the first time, nothing kept: rendered
  {
    const t = make(); await t.m.open(a, 3);
    assert.deepStrictEqual([t.did, t.kept], [[['rendered', '/s/a/SKILL.md', 3]], {}]);
  }

  // ---- switched to its text: kept, for every listed file and for the next window; switched back: rendered again
  {
    const t = make(); await t.m.open(a, 2);
    t.closes(tab(a, PAGE), [tab(b), tab(a, '', true)]);
    assert.deepStrictEqual(t.kept, { [KEY]: true });
    await t.m.open(b, 2); await make(t.kept).m.open(a, 2);
    assert.deepStrictEqual(t.did.pop(), ['text', '/s/b/SKILL.md', 2]);
    const next = make(t.kept); await next.m.open(a, 2);
    assert.deepStrictEqual(next.did, [['text', '/s/a/SKILL.md', 2]], 'a new window');
    next.closes(tab(a), [tab(a, PAGE, true)]);
    assert.deepStrictEqual(next.kept, {}, 'Preview: nothing is kept, as at first');
    await next.m.open(b, 2);
    assert.deepStrictEqual(next.did.pop(), ['rendered', '/s/b/SKILL.md', 2]);
  }

  // ---- what is no switch
  for (const [why, closed, left] of [
    ['closed', tab(a, PAGE), []],
    ['closed, another file\'s text in front', tab(a, PAGE), [tab(b, '', true)]],
    ['closed, its text there and not in front', tab(a, PAGE), [tab(a), tab(b, '', true)]],
    ['a second page of it closed', tab(a, PAGE), [tab(a, PAGE, true)]],
    ['a file no list opened', tab(b, PAGE), [tab(b, '', true)]],
    ['its comparison in front', tab(a, PAGE), [{ isActive: true, input: { original: a, modified: a } }]],
    ['its comparison closed', { input: { original: a, modified: a } }, [tab(a, '', true)]],
    ['another editor of it in front', tab(a, PAGE), [tab(a, 'other.editor', true)]],
    ['a tab of no file', { input: undefined }, [tab(a, '', true)]],
  ]) {
    const t = make(); await t.m.open(a, 2); t.closes(closed, left);
    assert.deepStrictEqual(t.kept, {}, why);
  }
  // its text was open already, or since a while: the page beside it closed, by the user (seen in VS Code: Close All)
  for (const ms of [null, 1500]) {
    const t = make(); await t.m.open(a, 2); t.closes(tab(a, PAGE), [tab(a, '', true)], ms);
    assert.deepStrictEqual(t.kept, {}, `${ms}`);
  }
  // its text opened in another group a moment before
  {
    const t = make(); await t.m.open(a, 2);
    t.m.tabsChanged({ opened: [Object.assign(tab(a), { group: { viewColumn: 1 } })] });
    t.closes(tab(a, PAGE), [tab(a, '', true)], null);
    assert.deepStrictEqual(t.kept, {});
  }
  // its text opened a moment before, and at its page's close not what is in front; or in another group
  for (const [why, front, column] of [
    ['another file', tab(b, '', true), 2], ['a comparison', { isActive: true, input: { original: a, modified: a } }, 2],
    ['a notebook editor of it', { isActive: true, input: { uri: a, notebookType: 'n' } }, 2],
    ['another editor of it', tab(a, 'other.editor', true), 2], ['a page of it', tab(a, PAGE, true), 2], ['another group', tab(a, '', true), 1],
  ]) {
    const t = make(); await t.m.open(a, 2);
    t.m.tabsChanged({ opened: [Object.assign(tab(a), { group: { viewColumn: column } })] });
    t.groups.push({ viewColumn: 1, tabs: column === 1 ? [front] : [] }, { viewColumn: 2, tabs: column === 2 ? [front] : [] });
    t.m.tabsChanged({ closed: [Object.assign(tab(a, PAGE), { group: { viewColumn: 2 } })] });
    assert.deepStrictEqual(t.kept, {}, why);
  }
  // text kept, and it stays kept: another editor of it switched to its page, a page closed with a new page of it in
  // front, its text switched to another editor
  for (const [closed, front] of [[tab(a, 'other.editor'), tab(a, PAGE, true)], [tab(a, PAGE), tab(a, PAGE, true)], [tab(a), tab(a, 'other.editor', true)]]) {
    const t = make({ [KEY]: true }); await t.m.open(a, 2); t.closes(closed, [front]);
    assert.deepStrictEqual(t.kept, { [KEY]: true });
  }
  // two opened at once: each is looked at
  {
    const t = make(); await t.m.open(a, 2);
    const at = { group: { viewColumn: 2 } }, text = Object.assign(tab(a, '', true), at);
    t.m.tabsChanged({ opened: [Object.assign(tab(b), at), text] }); t.groups.push({ viewColumn: 2, tabs: [text] });
    t.m.tabsChanged({ closed: [Object.assign(tab(a, PAGE), at)] });
    assert.deepStrictEqual(t.kept, { [KEY]: true });
  }
  // its page opened and closed again at once, its older text beside it in front again
  {
    const t = make(); await t.m.open(a, 2);
    t.m.tabsChanged({ opened: [Object.assign(tab(a, PAGE), { group: { viewColumn: 2 } })] });
    t.closes(tab(a, PAGE), [tab(a, '', true)], null);
    assert.deepStrictEqual(t.kept, {});
  }
  // its text in front in another group, or the group gone with its last tab
  {
    const t = make(); await t.m.open(a, 2);
    t.closes(tab(a, PAGE), []); t.groups[0].tabs = [tab(a, '', true)];
    t.m.tabsChanged({ closed: [Object.assign(tab(a, PAGE), { group: { viewColumn: 2 } })] });
    t.groups.length = 0;
    t.m.tabsChanged({ closed: [Object.assign(tab(a, PAGE), { group: { viewColumn: 2 } })] });
    t.m.tabsChanged({}); t.m.tabsChanged(undefined);
    assert.deepStrictEqual(t.kept, {});
  }

  // ---- several closed at once: each is looked at
  {
    const t = make(); await t.m.open(a, 2); t.closes(tab(b), [tab(a, '', true)]);
    assert.deepStrictEqual(t.kept, {}, 'not its own');
    t.m.tabsChanged({ closed: [Object.assign(tab(b), { group: { viewColumn: 2 } }), Object.assign(tab(a, PAGE), { group: { viewColumn: 2 } })] });
    assert.deepStrictEqual(t.kept, { [KEY]: true });
  }

  // ---- a switch, whatever else goes on: taking 0.9 s, its group neither the first nor the last, another listed file
  // opened between its steps
  for (const [why, ms, between] of [['a slow one', 900, []], ['another file opened meanwhile', 30, [tab(b, PAGE)]]]) {
    const t = make(), at = (x) => Object.assign(x, { group: { viewColumn: 2 } }), text = at(tab(a, '', true));
    await t.m.open(a, 2); await t.m.open(b, 2);
    t.groups.push({ viewColumn: 1, tabs: [tab(b, '', true)] }, { viewColumn: 2, tabs: [text, ...between] }, { viewColumn: 3, tabs: [tab(b, '', true)] });
    t.m.tabsChanged({ opened: [text] }); for (const x of between) t.m.tabsChanged({ opened: [at(x)] });
    t.clock.t += ms; t.m.tabsChanged({ closed: [at(tab(a, PAGE))] });
    assert.deepStrictEqual(t.kept, { [KEY]: true }, why);
  }
  // no switch: its text opened a moment before, and at its page's close there behind another file, or gone with the group
  for (const [why, groups] of [['behind another file', [{ viewColumn: 2, tabs: [tab(a), tab(b, '', true)] }]], ['its group gone', []]]) {
    const t = make(), at = (x) => Object.assign(x, { group: { viewColumn: 2 } });
    await t.m.open(a, 2); t.m.tabsChanged({ opened: [at(tab(a))] }); t.groups.push(...groups);
    t.m.tabsChanged({ closed: [at(tab(a, PAGE))] });
    assert.deepStrictEqual(t.kept, {}, why);
  }

  // ---- the file is known before it is open, so a switch counts however the opening ends
  {
    const t = make(); t.m.rendered = async () => { throw new Error('no editor'); };
    await assert.rejects(t.m.open(a, 2), /no editor/, 'told to whoever asked');
    t.closes(tab(a, PAGE), [tab(a, '', true)]); assert.deepStrictEqual(t.kept, { [KEY]: true });
  }

  // ---- which files: `.md` in any case, as VS Code's own association goes
  assert.deepStrictEqual(['/a/SKILL.md', '/a/README.MD', '/a/x.mdc', '/a/md', '/a/x.md.js', '/a/x.markdown'].map(ListedMarkdown.is), [true, true, false, false, false, false]);
  console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
