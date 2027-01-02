'use strict';
// The sidebar page's pure parts: escaping, row and workspace HTML, which rows show, and keyboard moves.
const assert = require('assert');
const P = require('../media/page.js');

// Review Focus 3
assert.strictEqual(P.esc(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
const h = P.rowHtml({ id: 'r/e:<b>', label: '<b>', description: 'a&b', tooltip: '"t"', icon: { id: 'file' }, hasChildren: false, expanded: false, contextValue: 'file', clickable: true }, 2, {});
assert.ok(!h.includes('<b>') && h.includes('&lt;b&gt;') && h.includes('a&amp;b'));
assert.ok(/padding-left:\s*20px/.test(h));
const unattr = (a) => a.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const ctx = JSON.parse(unattr(h.match(/data-vscode-context='([^']*)'/)[1]));
assert.deepStrictEqual(ctx, { webviewSection: 'row', viewItem: 'file', nodeId: 'r/e:<b>', preventDefaultContextMenuItems: true });
const folder = P.rowHtml({ id: 'd', label: 'src', icon: null, hasChildren: true }, 0, { open: false });
assert.ok(folder.includes(P.ICONS.chevron) && !folder.includes(P.ICONS.file));
// a repo only on GitHub has three buttons, its pin, its tab and Check Out; one with a copy here has its tab's alone, and
// the tab has the other two (Sean, 2026-12-22, of the three: "they hide the branch selection combo")
const actsOf = (html) => [...html.matchAll(/<button class="act" data-act="(\w+)"/g)].map((m) => m[1]);
for (const [id, pin] of [['o:seanahn/r:seanahn/perch', 'removeRecent'], ['o:seanahn/all/r:seanahn/perch', 'addRecent']]) {
  const row = (contextValue) => P.rowHtml({ id, label: 'perch', icon: { id: 'github-alt' }, hasChildren: true, contextValue }, 1, {});
  assert.deepStrictEqual(actsOf(row('repo-remote')), [pin, 'panel', 'checkout'], id);
  for (const cv of ['repo-local', 'repo-local-foreign', 'repo-multi']) assert.deepStrictEqual(actsOf(row(cv)), ['panel'], `${cv} ${id}`);
}
assert.ok(P.rowHtml({ id: 'r', label: 'perch', hasChildren: true, contextValue: 'repo-remote' }, 1, {}).includes('title="Check Out"'));
assert.ok(!P.rowHtml({ id: 'c', label: '/git/perch', hasChildren: true, contextValue: 'checkout-local' }, 2, {}).includes('data-act="checkout"'));
assert.ok(P.rowHtml({ id: 'r', label: 'x', hasChildren: true }, 0, { loading: true }).includes(P.ICONS.loading));
assert.ok(P.rowHtml({ id: 'r', label: 'perch', icon: { id: 'github-alt', color: 'charts.green' }, hasChildren: true }, 0, {}).includes('green'));
assert.ok(P.rowHtml({ id: 'r', label: 'x', icon: { id: 'no-such-icon' }, hasChildren: false }, 0, {}).includes('x'), 'an unknown icon draws nothing');
// Reveal only where the extension says it can show the directory (a remote one outside the window cannot)
const ws = P.workspacesHtml([{ path: '/git', label: '/git', missing: false, reveal: true }, { path: '/far', label: '~/far', missing: false, reveal: false },
  { path: '/old', label: '~/old', missing: true, reveal: false }]);
// no Reveal on a workspace row (Sean, 2026-11-28: "remove the reveal icons from gannet workspace lines")
assert.ok(!ws.includes('data-act="reveal"') && !ws.includes('title="Reveal"'), 'no Reveal button');
assert.strictEqual((ws.match(/data-act="remove"/g) || []).length, 3);
assert.ok(ws.includes('Missing') && ws.includes('<span class="label">Add Workspace…</span>'), 'adds a directory to the list, not a folder (Sean)');
assert.ok(!ws.includes('Add folder'));
// New Folder is always shown, not only on hover: its own span outside the hover buttons
{
  const row = ws.split('<div class="ws')[1];
  assert.ok(/<span class="keep"><button class="act" data-act="newFolder"/.test(row), row);
  assert.ok(!/<span class="acts">[^]*data-act="newFolder"/.test(row), 'not among the hover buttons');
}
// visible rows and keys
const R = (id, hasChildren = true) => ({ id, label: id, hasChildren });
const kids = new Map([['a', [R('a/1', false), R('a/2')]], ['a/2', [R('a/2/x', false)]]]);
const roots = [R('a'), R('b')];
const open = new Set(['a', 'a/2', 'gone']);   // Review Focus 4: an open id nobody has is harmless
assert.deepStrictEqual(P.visible(roots, kids, open).map((v) => [v.row.id, v.depth]), [['a', 0], ['a/1', 1], ['a/2', 1], ['a/2/x', 2], ['b', 0]]);
const list = P.visible(roots, kids, open);
assert.deepStrictEqual(P.move('ArrowDown', 'a/2/x', list, open), { focus: 'b' });
assert.deepStrictEqual(P.move('ArrowLeft', 'a/2/x', list, open), { focus: 'a/2' });
assert.deepStrictEqual(P.move('ArrowLeft', 'a/2', list, open), { collapse: 'a/2' });
assert.deepStrictEqual(P.move('ArrowRight', 'b', list, open), { expand: 'b' });
assert.deepStrictEqual(P.move('ArrowRight', 'a', list, open), { focus: 'a/1' });
assert.deepStrictEqual(P.move('Enter', 'a/1', list, open), { activate: 'a/1' });
assert.deepStrictEqual(P.move(' ', 'a/1', list, open), { activate: 'a/1' });
assert.deepStrictEqual(P.move('ArrowUp', 'a', list, open), {});
assert.deepStrictEqual(P.move('ArrowDown', null, list, open), { focus: 'a' }, 'nothing focused: the first row');
const html = require('../src/page.js').pageHtml({ cspSource: 'vscode-res:', scriptUri: 'vscode-res:/p.js', nonce: 'N1' });
assert.ok(html.includes("script-src 'nonce-N1'") && html.includes('<script nonce="N1" src="vscode-res:/p.js">'));
assert.ok(html.includes('id="ws"') && html.includes('id="tree"'));
assert.ok(html.indexOf('id="file-search-query"') < html.indexOf('id="browser"'), 'the search controls sit above the tree');
assert.ok(html.includes('id="file-search-filters" hidden'));
{
  const file = { id: 0, repoId: '/repos/<x>', repo: '<x>', path: '/repos/<x>/docs/f.txt', file: 'docs/f.txt',
    matches: [{ line: 9, text: ' '.repeat(250) + '<& hi', ranges: [{ start: 250, end: 252 }], count: 2 }] };
  const results = P.searchFilesHtml([file]);
  assert.ok(results.includes('<details class="search-file" open>'));
  assert.ok(results.includes('<mark>&lt;&amp;</mark> hi') && !results.includes(' '.repeat(20)));
  assert.ok(results.includes('data-file="0" data-line="9"') && results.includes('<span class="search-number">10</span>'));
  assert.ok(results.includes('aria-label="2 matches"') && results.includes('title="/repos/&lt;x&gt;/docs/f.txt"'));
  const multiple = P.searchFilesHtml([file, { ...file, id: 1, repoId: '/another/<x>' }]);
  assert.strictEqual((multiple.match(/class="search-repo-title"/g) || []).length, 2, 'copies with the same repo name are separate');
  assert.ok(!multiple.includes('<details class="search-file" open>'));
}
// the repo icon is codicon github-alt, the cat with no circle (VS Code's own `github` is the round mark)
assert.ok(P.ICONS['github-alt'].includes('M21.035 5.257'), 'codicon github-alt');
// the cat draws at about 13 px inside the 16 px icon box (Sean: "can you make the icon smaller")
assert.ok(P.ICONS['github-alt'].includes('viewBox="-3 -3 30 30"'), 'padded viewBox');
// All repos: two small codicon cats, one behind the other (Sean: "small 2 cats icon")
assert.strictEqual((P.ICONS.repos.match(/M21\.035 5\.257/g) || []).length, 2, 'two cats');
// 0.5.0: New Folder on each live workspace; new-folder rows drag, owner rows take the drop; the dim cat
const ws2 = P.workspacesHtml([{ path: '/git', label: '/git', missing: false, reveal: true }, { path: '/old', label: '~/old', missing: true, reveal: false }]);
assert.strictEqual((ws2.match(/data-act="newFolder"/g) || []).length, 1);
// the tooltip says what the folder is for (Sean, 2026-11-28: "Create New Local Repo Folder?")
assert.ok(ws2.includes('title="Create New Local Repo Folder…"'));
// Remove is at the start of its row, before the folder, in a slot of its own that is there when hidden, so the folder
// and its name sit indented, as a GitHub row's do after its arrow (Sean, 2026-11-29: "move the X icon to the beginning
// of the line, so that the lines look indented"), with the unpin icon, as Remove from Recent has (Sean, 2026-12-02: "the
// remove from list icon, instead x, show unpin icon"). The name box keeps the same slot, empty; Add Workspace…'s plus
// sits under the workspaces' arrows (Sean, 2026-12-02: "+ Add Workspace... line is indendated, alighn with the above
// lines >")
{
  const rows = ws2.split('<div class="ws').slice(1);
  for (const row of rows.slice(0, 2)) {
    assert.ok(row.includes(`<span class="lead"><button class="act" data-act="remove" title="Remove from List">${P.ICONS.unpin}</button></span>`), 'Remove first, the unpin icon: ' + row);
    assert.ok(!row.includes(P.ICONS.close), 'not the ✕');
    assert.ok(row.indexOf('data-act="remove"') < row.indexOf(P.ICONS.folder), 'before the folder');
    assert.ok(!row.includes('<span class="acts">'), 'no hover buttons at the end any more');
  }
  assert.ok(rows[0].indexOf(P.ICONS.folder) < rows[0].indexOf('data-act="newFolder"'), 'New Folder stays at the end');
  assert.ok(/^ add"[^>]*><span class="lead"><\/span><span class="lic">[^]*<span class="label">Add Workspace…<\/span><\/div>$/.test(rows[2]), 'the plus where the arrows are: ' + rows[2]);
  const named = P.workspacesHtml([{ path: '/git', label: '/git', missing: false }], { path: '/git', name: 'widgets' });
  assert.ok(/<div class="ws naming"><span class="lead"><\/span><span class="tw"><\/span><span class="lic">/.test(named), 'the name box lines up');
}
// each workspace is a tree of its folders and files, closed at first, each row with Delete… (Sean, 2026-12-01: "each
// workspace, we can make it as tree structure? by default collaped? then on each node, we can add delete")
{
  const items = [{ path: '/h/isec', label: '~/isec', missing: false, deletable: true }, { path: '/h', label: '~', missing: false, deletable: false }, { path: '/old', label: '~/old', missing: true, deletable: false }];
  const closed = P.workspacesHtml(items);
  assert.strictEqual((closed.match(/<span class="chev">/g) || []).length, 2, 'an arrow on each live one, closed');
  assert.ok(closed.includes('aria-expanded="false"'));
  assert.ok(!closed.includes('class="row'), 'no rows until opened');
  // a workspace's own Delete is in its tab, not on its line (Sean, 2026-12-13: "ppl will rarely delete a folder
  // recursively right there. can we move the trash icon function into the permissions panel?")
  assert.ok(!closed.includes('data-act="delete"') && !closed.includes(P.ICONS.trash), 'no bin on a workspace\'s line');
  assert.ok(closed.indexOf('data-act="remove"') < closed.indexOf('class="chev"'), 'Remove still leads; the arrow after it');
  const id = P.WS + '/h/isec';
  const coming = P.workspacesHtml(items, null, {}, { open: new Set([id]), kids: new Map(), loading: new Set() });
  assert.ok(coming.includes('Loading…') && coming.includes('<div class="row" style="padding-left: 28px">'), 'while its rows come, where they will be');
  const none = P.workspacesHtml(items, null, {}, { open: new Set([id]), kids: new Map([[id, []]]), loading: new Set() });
  assert.ok(none.includes('Empty') && none.includes('<div class="row" style="padding-left: 28px">'));
  const kids = new Map([[id, [
    { id: id + '/d:research', label: 'research', description: '5 changed', hasChildren: true, contextValue: 'ws-dir' },
    { id: id + '/d:a.txt', label: 'a.txt', hasChildren: false, contextValue: 'ws-file', icon: { id: 'file' } },
  ]], [id + '/d:research', [{ id: id + '/d:research/d:x', label: 'x', hasChildren: false, contextValue: 'ws-file' }]]]);
  const open = P.workspacesHtml(items, null, {}, { open: new Set([id, id + '/d:research']), kids, loading: new Set() });
  assert.ok(open.includes('<span class="chev open">'), 'its arrow open');
  assert.strictEqual((open.match(/class="row"/g) || []).length, 3, 'its rows, and an open folder\'s');
  assert.strictEqual((open.match(/<button class="act" data-act="delete" title="Delete Recursively…">/g) || []).length, 1, 'a folder\'s bin deletes all in it');
  assert.strictEqual((open.match(/<button class="act" data-act="delete" title="Delete…">/g) || []).length, 2, 'a file\'s, Delete…');
  assert.ok(open.includes('padding-left: 28px') && open.includes('padding-left: 36px'), 'indented under the workspace\'s arrow');
  assert.ok(open.indexOf('data-path="/h/isec"') < open.indexOf('research') && open.indexOf('a.txt') < open.indexOf('data-path="/h"'), 'under its own row');
  assert.ok(open.includes('"viewItem":"ws-dir"') || open.includes('&quot;viewItem&quot;:&quot;ws-dir&quot;'), 'the right-click menu knows the row');
  assert.ok(!P.rowHtml({ id: 'o:x', label: 'x', contextValue: 'owner', hasChildren: true }, 0).includes('data-act="delete"'), 'not on GitHub rows');
}
// Delete…, the bins on every local row, and the box over several rows (note 510)
{
  const bin = (cv) => (P.rowHtml({ id: 'x', label: 'x', contextValue: cv }, 0).match(/data-act="delete" title="([^"]+)"/) || [])[1];
  assert.deepStrictEqual(['ws-dir', 'disk-dir', 'newfolder', 'ws-file', 'disk-file', 'checkout-local', 'checkout-local-foreign', 'repo-local', 'repo-multi', 'repo-remote', 'owner'].map(bin),
    ['Delete Recursively…', 'Delete Recursively…', 'Delete Recursively…', 'Delete…', 'Delete…', 'Delete Local Copy…', 'Delete Local Copy…', undefined, undefined, undefined, undefined]);
  const many = { token: 3, at: 'o/r1/d:c.vsix', state: 'checking', rows: true, many: true, count: 18, title: 'Delete 18 files?', lines: ['They go to the Trash.'],
    facts: '18 files · 195 MB', names: Array.from({ length: 18 }, (_, i) => ({ name: `v${i}.vsix`, dir: `/c/v${i}.vsix` })), atStake: [], unread: [],
    unsaved: '⚠ 2 of them have unsaved changes in an editor, which go too.', ready: true, name: null, checked: 0, total: 0 };
  const mh = P.deleteBoxHtml(many);
  assert.strictEqual((mh.match(/class="dname"/g) || []).length, 10);
  assert.ok(mh.includes('data-list="names"') && mh.includes('>8 more<') && mh.includes(`<div class="dline warn">${many.unsaved}</div>`) && !mh.includes(' disabled'));
  assert.ok(mh.indexOf('195 MB') < mh.indexOf('unsaved changes'));
  assert.strictEqual((P.deleteBoxHtml(many, { more: { names: true } }).match(/class="dname"/g) || []).length, 18);
  const asked = P.deleteBoxHtml({ ...many, name: '18' }, { typed: '1' });
  assert.ok(asked.includes('Type <span class="dkey">18</span> to delete them:') && asked.includes('aria-label="Type 18 to delete them"') && asked.includes(' disabled'));
  assert.ok(P.deleteBoxHtml({ ...many, state: 'deleting', doing: 7 }).includes('Moving 7 of 18 to the Trash…'));
  assert.ok(P.deleteBoxHtml({ ...many, state: 'deleting', doing: 7, forGood: true }).includes('Deleting 7 of 18…'));
  const rep = (forGood) => P.deleteBoxHtml({ token: 3, at: null, state: 'report', rows: true, many: true, count: 18, went: 15, forGood,
    failed: [{ name: 'v3.vsix', dir: '/c/v3.vsix', why: 'locked' }, { name: 'v4.vsix', dir: '/c/v4.vsix', why: 'gone' }, { name: 'v5.vsix', dir: '/c/v5.vsix', why: 'gone' }] });
  assert.ok(rep(false).includes('15 of 18 went to the Trash.') && rep(false).includes('Couldn&#39;t delete 3:') && rep(false).includes('data-del="cancel">Close'));
  assert.ok(rep(false).includes('<span class="dname">v3.vsix</span><span class="dwhat">locked</span>'));
  assert.ok(rep(true).includes('15 of 18 were deleted for good.'));
  // any box: what is unsaved, after the facts
  const one = P.deleteBoxHtml({ token: 4, at: 'x', path: '/h/x', state: 'checking', title: 'Delete x?', lines: [], facts: '1 file', atStake: [], unread: [], ready: true, name: null, unsaved: '⚠ 1 has unsaved changes in an editor, which go too.' });
  assert.ok(one.includes('<div class="dline warn">⚠ 1 has unsaved changes'));
}
// the name is typed in place: an input under its workspace row, the check's message under it
const two = [{ path: '/git', label: '/git', missing: false, reveal: true }, { path: '/w', label: '~/w', missing: false, reveal: true }];
const nm = P.workspacesHtml(two, { path: '/git', name: 'a"b', message: null });
assert.strictEqual((nm.match(/<input /g) || []).length, 1);
assert.ok(nm.includes('class="name"') && nm.includes('value="a&quot;b"'), 'the typed name, escaped');
assert.ok(nm.indexOf('data-path="/git"') < nm.indexOf('<input ') && nm.indexOf('<input ') < nm.indexOf('data-path="/w"'), 'under its own row');
assert.ok(!nm.includes('class="hint'));
assert.ok(P.workspacesHtml(two, { path: '/w', name: '..', message: '".." is not a folder name.', error: true }).includes('<div class="hint error">&quot;..&quot; is not a folder name.</div>'));
assert.ok(P.workspacesHtml(two, { path: '/w', name: 'old', message: 'old exists', error: false }).includes('<div class="hint info">old exists</div>'));
assert.ok(!P.workspacesHtml(two).includes('<input '), 'no input unless naming');
// then the owner is picked in place: the name stays shown, the owner rows under it, one selected
const owners = [{ owner: 'contoso', account: 'contoso-sean', description: 'via contoso-sean' }, { owner: 'seanahn', account: 'seanahn', description: null }];
const op = P.workspacesHtml(two, { path: '/git', name: 'newthing', step: 'owner', owners, sel: 1 });
assert.ok(op.includes('readonly') && op.includes('value="newthing"'), 'the name, kept');
assert.strictEqual((op.match(/class="ws pick/g) || []).length, 2);
assert.ok(op.includes('<div class="ws pick" data-i="0"') && op.includes('<div class="ws pick sel" data-i="1"'));
assert.ok(op.includes('<span class="label">contoso</span><span class="desc">via contoso-sean</span>'));
assert.ok(op.includes('<div class="hint info">Put newthing under…</div>'));
assert.ok(op.indexOf('data-i="1"') < op.indexOf('data-path="/w"'), 'under its own row');
assert.ok(P.workspacesHtml(two, { path: '/git', name: 'n', step: 'owner', owners: [], sel: 0 }).includes('<div class="hint error">'), 'no owner to put it under');
assert.ok(P.workspacesHtml(two, { path: '/git', name: 'n', step: 'owner', owners: null, sel: 0 }).includes('Loading owners'), 'while they are read');
// the folders already there are listed under the name box, to pick one instead (Sean, 2026-12-01: "show the list of
// folder and allow entering new folder, so that the user knows what folder are already there")
{
  const fl = [{ name: 'agent', kind: 'plain' }, { name: 'devsecops', kind: 'clone', full: 'acme/devsecops' },
    { name: 'notes', kind: 'recorded', owner: 'contoso' }, { name: 'sec', kind: 'plain' }, { name: 'Tools', kind: 'clone', full: 'seanahn/tools' }];
  // what is typed narrows them, any case: the folder named exactly first, then those it starts, then the rest
  assert.deepStrictEqual(P.folderMatches(fl, '').shown.map((f) => f.name), ['agent', 'devsecops', 'notes', 'sec', 'Tools'], 'all, before anything is typed');
  assert.deepStrictEqual(P.folderMatches(fl, 'SEC').shown.map((f) => f.name), ['sec', 'devsecops'], 'starts before holds');
  assert.strictEqual(P.folderMatches(fl, 'sec').exact.name, 'sec');
  assert.strictEqual(P.folderMatches(fl, 'Sec').exact, null, 'exact is the name as typed: a folder name, case and all');
  assert.deepStrictEqual(P.folderMatches(fl, 'zz'), { shown: [], more: 0, exact: null }, 'a new name lists none');
  const many = Array.from({ length: P.FOLDER_ROWS + 3 }, (_, i) => ({ name: `f${String(i).padStart(2, '0')}`, kind: 'plain' }));
  assert.deepStrictEqual([P.folderMatches(many, '').shown.length, P.folderMatches(many, '').more], [P.FOLDER_ROWS, 3]);
  const html = P.workspacesHtml(two, { path: '/git', name: '', folders: fl, fsel: 1 });
  assert.strictEqual((html.match(/class="ws pick folder/g) || []).length, 5);
  assert.ok(html.includes('<div class="ws pick folder sel" data-f="1"'), 'Down moved to the second');
  assert.ok(html.indexOf('<input ') < html.indexOf('data-f="0"') && html.indexOf('data-f="4"') < html.indexOf('data-path="/w"'), 'under the box, before the next directory');
  assert.ok(html.includes(`<span class="lic">${P.ICONS['github-alt']}</span><span class="label">devsecops</span><span class="desc">acme/devsecops</span>`), 'a clone: the cat and its repo');
  assert.ok(html.includes(`<span class="lic dim">${P.ICONS['github-alt']}</span><span class="label">notes</span><span class="desc">not on GitHub yet · contoso</span>`), 'one under an owner: as its row');
  assert.ok(html.includes(`<span class="lic">${P.ICONS.folder}</span><span class="label">agent</span></div>`), 'a plain folder');
  assert.ok(html.includes('placeholder="New folder name, or pick one below"'));
  assert.ok(P.workspacesHtml(two, { path: '/git', name: '', folders: many, fsel: -1 }).includes('<div class="ws more"><span class="desc">3 more: type to narrow</span></div>'));
  assert.ok(!P.workspacesHtml(two, { path: '/git', name: '', folders: null, fsel: -1 }).includes('pick folder'), 'nothing while they are read');
  assert.ok(!P.workspacesHtml(two, { path: '/git', name: 'sec', folders: fl, step: 'owner', owners, sel: 0 }).includes('pick folder'), 'not while the owner is picked');
  // the name of one there: what Enter does with it, over the check's message
  const said = (name, message = null, error = false) => P.workspacesHtml(two, { path: '/git', name, message, error, folders: fl, fsel: -1 });
  assert.ok(said('devsecops', 'devsecops is already a clone of acme/devsecops; it shows under its owner.', true)
    .includes('<div class="hint info">devsecops is a clone of acme/devsecops: Enter adds it to Recent if it isn&#39;t there</div>'));
  assert.ok(said('notes', 'notes is already under an owner.', true).includes('<div class="hint info">notes is under contoso already</div>'));
  assert.ok(said('agent', 'agent exists: it will be put under an owner').includes('<div class="hint info">agent exists: it will be put under an owner</div>'));
  assert.ok(said('newone', null).indexOf('class="hint') < 0, 'a new name: no message');
}
// an owner row (not your own account) hides with the slashed pin on hover, matching a repo's pin (Sean, 2026-12-10:
// "use pin/unpin icons for everything"); nothing else has it
const ownerRow = { id: 'o:seanahn:bpmn2', label: 'bpmn2', hasChildren: true, contextValue: 'owner' };
assert.ok(P.rowHtml(ownerRow, 0, {}).includes(`<span class="acts"><button class="act" data-act="hideOwner" title="Hide Owner">${P.ICONS.unpin}</button></span>`));
assert.ok(P.ICONS.pin.startsWith('<svg'));
for (const cv of ['account-vscode', 'account-gh', 'repo-remote', 'newfolder', 'group-all']) assert.ok(!P.rowHtml({ id: 'x', label: 'x', contextValue: cv }, 0, {}).includes('hideOwner'), cv);
// a hidden owner or account comes back with the plain pin, as a repo in All is pinned into Recent
assert.ok(P.rowHtml({ id: 'hidden/h:bpmn2', label: 'bpmn2', contextValue: 'hidden-owner' }, 1, {}).includes(`<button class="act" data-act="show" title="Show Owner">${P.ICONS.pin}</button>`));
assert.ok(P.rowHtml({ id: 'hidden/a:x', label: 'x', contextValue: 'hidden-account' }, 1, {}).includes('data-act="show" title="Show Account"'));
assert.ok(P.ICONS.pin.startsWith('<svg') && P.ICONS.unpin.startsWith('<svg') && P.ICONS.pin !== P.ICONS.unpin);
// until the first rows arrive (and after ⟳), a spinning Loading… row, not an empty tree
assert.ok(P.loadingHtml().includes('class="spin"') && P.loadingHtml().includes('Loading repos…'));
const nfRow = { id: 'o:contoso-sean:contoso/n:/w/x', label: 'x', hasChildren: true, contextValue: 'newfolder', icon: { id: 'github-alt', color: 'descriptionForeground' } };
const ownerE = { id: 'o:contoso-sean:contoso', label: 'contoso', hasChildren: true, contextValue: 'owner' };
const ownerS = { id: 'o:seanahn:seanahn', label: 'seanahn', hasChildren: true, contextValue: 'account-vscode' };
const repoR = { id: 'o:seanahn:seanahn/r:seanahn/perch', label: 'perch', hasChildren: true, contextValue: 'repo-remote' };
assert.ok(P.rowHtml(nfRow, 1, {}).includes('draggable="true"'));
assert.ok(P.rowHtml(ownerE, 0, {}).includes('data-drop="1"') && P.rowHtml(ownerS, 0, {}).includes('data-drop="1"'));
assert.ok(!P.rowHtml(repoR, 1, {}).includes('data-drop'));
assert.ok(P.rowHtml(nfRow, 1, {}).includes('class="ic dim"') || P.rowHtml(nfRow, 1, {}).includes('ic dim'), 'dim cat');
// Review Focus 2
assert.strictEqual(P.canDrop(nfRow, ownerS), true);
assert.strictEqual(P.canDrop(nfRow, ownerE), false, 'its own owner');
assert.strictEqual(P.canDrop(repoR, ownerE), false);
assert.strictEqual(P.canDrop(nfRow, repoR), false);
assert.strictEqual(P.canDrop(null, ownerE), false);
// 0.5.7: a repo moves between Recent and All repos, by drag or by its pin button
const allR = { id: 'o:contoso-sean:contoso/all/r:contoso/zeta', label: 'zeta', hasChildren: true, contextValue: 'repo-remote' };
const recR = { id: 'o:contoso-sean:contoso/r:contoso/hub', label: 'hub', hasChildren: true, contextValue: 'repo-local' };
const allG = { id: 'o:contoso-sean:contoso/all', label: '...', hasChildren: true, contextValue: 'group-all' };
const allS = { id: 'o:seanahn:seanahn/all', label: '...', hasChildren: true, contextValue: 'group-all' };
assert.strictEqual(P.placeOf(allR.id), 'all');
assert.strictEqual(P.placeOf(recR.id), 'recent');
assert.strictEqual(P.placeOf('o:contoso-sean:contoso/r:contoso/hub#2'), 'recent');
assert.strictEqual(P.placeOf('o:contoso-sean:contoso/r:contoso/hub/e:src'), null, 'a file is neither');
assert.strictEqual(P.placeOf('o:contoso-sean:contoso/all/r:contoso/zeta/c:/w/z'), null);
assert.strictEqual(P.placeOf(ownerE.id), null);
for (const r of [allR, recR]) assert.ok(P.rowHtml(r, 1, {}).includes('draggable="true"'), r.id);
assert.ok(P.rowHtml(allG, 1, {}).includes('data-drop="1"'));
assert.ok(P.rowHtml(allR, 2, {}).includes(`data-act="addRecent" title="Add to Recent">${P.ICONS.pin}</button>`));
const recGit = { ...recR, contextValue: 'repo-remote' };   // in Recent with no copy here: one with a copy has its pin in its tab
assert.ok(P.rowHtml(recGit, 1, {}).includes(`data-act="removeRecent" title="Remove from Recent">${P.ICONS.unpin}</button>`));
assert.ok(!P.rowHtml(recGit, 1, {}).includes('addRecent') && !P.rowHtml(allR, 2, {}).includes('removeRecent'));
assert.ok(!P.rowHtml({ ...recR, id: 'o:contoso-sean:contoso/r:contoso/hub/c:/w/hub' }, 2, {}).includes('Recent'), 'not on a checkout');
// pins per copy (2026-12-05: "don't we need to have the unpin icon on those 2 copies instead of [the repo's] node?"):
// a repo row with two or more copies has none, each copy row has its own, by where its repo row sits
const multiR = { ...recR, contextValue: 'repo-multi' };
assert.ok(!P.rowHtml(multiR, 1, {}).includes('Recent'), 'several copies: not on the repo row');
assert.ok(P.rowHtml(multiR, 1, {}).includes('draggable="true"'), 'dragged all the same');
const copyRec = { id: 'o:contoso-sean:contoso/r:contoso/hub/c:/w/hub', label: '/w/hub', hasChildren: true, contextValue: 'checkout-local' };
const copyAll = { id: 'o:contoso-sean:contoso/all/r:contoso/zeta/c:/w/z', label: '/w/z', hasChildren: true, contextValue: 'checkout-local-foreign' };
assert.ok(P.rowHtml(copyRec, 2, {}).includes(`<span class="acts"><button class="act" data-act="removeRecent" title="Remove from Recent">${P.ICONS.unpin}</button><button class="act" data-act="delete" title="Delete Local Copy…">`), 'its pin, then its bin');
assert.ok(P.rowHtml(copyAll, 3, {}).includes(`data-act="addRecent" title="Add to Recent">${P.ICONS.pin}</button>`));
assert.ok(!P.rowHtml(copyRec, 2, {}).includes('addRecent') && !P.rowHtml(copyAll, 3, {}).includes('removeRecent'));
assert.ok(P.rowHtml({ ...copyRec, id: 'o:contoso-sean:contoso/r:contoso/hub#2/c:/w/hub' }, 2, {}).includes('removeRecent'), 'under a repeated repo row');
assert.ok(!P.rowHtml({ ...copyRec, id: 'c:/w/hub' }, 2, {}).includes('Recent'), 'a copy row under no repo row: none');
assert.ok(!P.rowHtml({ ...copyRec, contextValue: 'disk-dir' }, 2, {}).includes('Recent'), 'a folder in a copy: none');
assert.ok(!P.rowHtml(copyRec, 2, {}).includes('draggable'), 'a copy is not dragged');
// one group of buttons to a row (2026-12-05): a copy row has a pin and a bin; two groups, each pushed right by its own
// auto margin, share the row's free space, which leaves the first one partway along the row
for (const r of [copyRec, copyAll, multiR, recR, allR, ownerRow, nfRow, { id: 'w/d', label: 'd', hasChildren: true, contextValue: 'ws-dir' }]) {
  assert.strictEqual((P.rowHtml(r, 2, {}).match(/class="acts"/g) || []).length, 1, `one group of buttons: ${r.contextValue}`);
}
assert.strictEqual(P.canDrop(allR, ownerE), true, 'All repos → its owner: into Recent');
assert.strictEqual(P.canDrop(allR, ownerS), false, 'not another owner');
assert.strictEqual(P.canDrop(recR, allG), true, 'Recent → its All repos: out of Recent');
assert.strictEqual(P.canDrop(recR, allS), false);
assert.strictEqual(P.canDrop(recR, ownerE), false);
assert.strictEqual(P.canDrop(allR, allG), false);
assert.strictEqual(P.canDrop(nfRow, allS), false, 'a new folder only onto an owner');
console.log('PAGE OK');

// Workspaces and GitHub are two sections, each with its own header (Sean, 2026-11-28: "the workspace part of the
// gannet window is not obvious as a different section")
{
  const h = require('../src/page.js').pageHtml({ cspSource: 'vscode-res:', scriptUri: 'vscode-res:/p.js', nonce: 'N1' });
  const iWs = h.indexOf('>Workspaces<'), iDiv = h.indexOf('id="ws"'), iGh = h.indexOf('>GitHub<'), iTree = h.indexOf('id="tree"');
  assert.ok(iWs > 0 && iWs < iDiv && iDiv < iGh && iGh < iTree, 'a Workspaces header, its rows, a GitHub header, the tree');
  assert.strictEqual((h.match(/class="sec"/g) || []).length, 2);
  assert.ok(!h.includes('<hr>'), 'the headers replace the rule');
  // GitHub's line ends in the way to add an account (Sean, 2026-12-29: "can we have a link from the repos sidebar, maybe
  // on the GITHUB line"): a button, so the keyboard reaches it, there without a hover, and plain in a heading of capitals
  const line = /<div class="sec">GitHub(<button[^>]*>)([^<]*)<\/button><\/div>/.exec(h);
  assert.ok(line, 'a button at the end of the line');
  assert.deepStrictEqual([line[1], line[2]], ['<button id="add-account" type="button" title="Add a GitHub account">', '＋ Add Account…']);
  const look = /\n  #add-account \{([^}]*)\}/.exec(h)[1];
  for (const d of ['margin-left: auto', 'flex: none', 'font-weight: 400', 'letter-spacing: normal', 'text-transform: none', 'cursor: pointer']) assert.ok(look.includes(d + ';'), d);
  assert.ok(!/display: none|visibility|opacity/.test(look), 'always in sight');
  assert.match(h, /\n  \.sec \{[^}]*display: flex;/, 'which its margin puts at the end');
  // each workspace row leads with a folder icon, so it reads as a folder rather than a tree row
  const rows = P.workspacesHtml([{ path: '/git', label: '/git', missing: false }, { path: '/old', label: '~/old', missing: true }]);
  assert.strictEqual(rows.split(P.ICONS.folder).length - 1, 2, 'one folder icon a row');
  // New Folder is VS Code's own new-folder codicon (Sean: "fix the new folder icon, it looks ugly"), and a workspace's
  // folder its folder codicon: both as VS Code 1.148 draws them, rounded, with the plus in a circle (Sean, 2026-11-29:
  // "change the folder and add folder icons to ms'"; the older, square codicons were left from before)
  assert.ok(P.ICONS['new-folder'].includes('M2.03 4.48V5.97H5.6') && P.ICONS['new-folder'].includes('M16 11.52') && P.ICONS['new-folder'].includes('fill="currentColor"'));
  assert.ok(P.ICONS.folder.includes('M2.03 4.48V5.97H5.6') && P.ICONS.folder.includes('M2.03 6.99V11.52') && P.ICONS.folder.includes('fill="currentColor"'));
  for (const old of ['M14.5 2H7.71', 'M14.5 3H7.71']) assert.ok(!P.ICONS['new-folder'].includes(old) && !P.ICONS.folder.includes(old), 'not the older codicons');
}

// the gear: a workspace's tab (note 710), with its Permissions, its Codebase search and its Delete (Sean, 2026-12-13:
// "then, the shield icons can change to configuration or something"). With the Agents part off the tab holds only
// Delete, so then home, which can't be deleted, has none; never on a missing folder
{
  const items = [{ path: '/git', label: '/git', missing: false, deletable: true }, { path: '/h', label: '~', missing: false, deletable: false },
    { path: '/old', label: '~/old', missing: true, deletable: false }];
  const gear = `<button class="act" data-act="settings" title="Settings">${P.ICONS.gear}</button>`;
  const lineOf = (h, p) => h.split('<div class="ws').find((s) => s.includes(`data-path="${p}"`));
  const on = P.workspacesHtml(items, null, { agents: true });
  assert.deepStrictEqual(['/git', '/h', '/old'].map((p) => lineOf(on, p).split(gear).length - 1), [1, 1, 0], 'one on each folder that is there');
  // Remove leads the row (its own slot, shown on hover); the gear is beside New Folder, in the buttons always shown
  assert.ok(/<span class="keep"><button class="act" data-act="newFolder"[^>]*>.*?<\/button><button class="act" data-act="settings" title="Settings">/.test(on), 'right after New Folder, in the always-shown buttons');
  assert.ok(on.indexOf('data-act="remove"') < on.indexOf('<span class="keep">'), 'not after Remove: Remove leads the row');
  assert.ok(P.ICONS.gear.includes('fill="currentColor"'));
  for (const off of [P.workspacesHtml(items, null, { agents: false }), P.workspacesHtml(items)]) {   // off, or before the host says
    assert.deepStrictEqual(['/git', '/h', '/old'].map((p) => lineOf(off, p).split(gear).length - 1), [1, 0, 0], 'the Agents part off: where Delete is');
  }
  assert.ok(!on.includes('data-act="permissions"') && !on.includes(P.ICONS.shield), 'no shield on the lines any more');
}

// A workspace line's icons are drawn at the size of the panel's other icons, not at VS Code's 16 px, and each sits in
// the middle of its box, so New Folder is level with the gear beside it (Sean, 2026-11-29: "the icons look big on
// the workspace lines, and the create new.../permission icons do not look aligned properly"). The gear is VS Code
// 1.148's, as New Folder and the shield (on a copy's row) are, so they are drawn alike
{
  // where a glyph is drawn in its 16 px box: the points of its path (absolute commands; these glyphs' curves stay
  // inside their control points) seen through the svg's viewBox
  const drawn = (svg) => {
    const [vx, vy, vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(/[ ,]+/).map(Number);
    const xs = [], ys = [];
    for (const [, d] of svg.matchAll(/ d="([^"]+)"/g)) {
      assert.ok(!/[a-z]/.test(d), 'absolute commands only: ' + d.slice(0, 40));
      for (const [, c, args] of d.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
        const n = args.trim() ? args.trim().split(/[ ,]+/).map(Number) : [];
        if (c === 'H') xs.push(...n); else if (c === 'V') ys.push(...n); else n.forEach((v, i) => (i % 2 ? ys : xs).push(v));
      }
    }
    const x0 = (Math.min(...xs) - vx) * 16 / vw, x1 = (Math.max(...xs) - vx) * 16 / vw;
    const y0 = (Math.min(...ys) - vy) * 16 / vh, y1 = (Math.max(...ys) - vy) * 16 / vh;
    return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  assert.ok(P.ICONS.shield.includes('M9.23 7.25Q9.23 7.63') && !P.ICONS.shield.includes('M8.246 14.713'), "VS Code 1.148's shield, not the older codicon");
  assert.ok(P.ICONS.gear.includes('M8 5.97Q7.15 5.97 6.56 6.56'), "VS Code 1.148's gear");
  for (const name of ['folder', 'new-folder', 'shield', 'gear']) {
    const b = drawn(P.ICONS[name]);
    // the panel's widest icon, the organization's two people, is 13.5 px across
    assert.ok(Math.max(b.w, b.h) <= 13.5, `${name} at most 13.5 px: ${b.w.toFixed(2)} x ${b.h.toFixed(2)}`);
    assert.ok(Math.abs(b.cx - 8) <= 0.1 && Math.abs(b.cy - 8) <= 0.1, `${name} in the middle of its box: ${b.cx.toFixed(2)}, ${b.cy.toFixed(2)}`);
  }
}

// the activity-bar cat is drawn a little smaller than its box (Sean, 2026-11-28: "can we make it a little smaller?")
{
  const cat = require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'cat.svg'), 'utf8');
  assert.ok(cat.includes('viewBox="-2 -2 28 28"'), 'padded: the 24-unit cat at about 86% of the icon');
  assert.ok(cat.includes('M21.035 5.257'), 'still codicon github-alt');
}

// ---- sticky scroll, as VS Code's Explorer: the parents of the row at the top stay pinned while their children scroll
// (Sean, 2026-11-28: "when scrolling, can we make the parent tree structure follow like what vscode file explorer does?")
{
  const R = (id, depth) => ({ row: { id, label: id, hasChildren: true }, depth });
  // org > repo > dir > file, then a second repo, then a second org
  const list = [R('org', 0), R('a', 1), R('a/src', 2), R('a/src/1', 3), R('a/src/2', 3), R('a/src/3', 3), R('a/x', 2), R('b', 1), R('b/1', 2), R('org2', 0), R('z', 1)];
  const ids = (c) => c.map((i) => list[i].row.id);
  const H = 22;
  assert.deepStrictEqual(ids(P.stickyChain(list, 0, H)), [], 'not scrolled: nothing pinned');
  assert.deepStrictEqual(ids(P.stickyChain(list, 5, H)), ['org', 'a', 'a/src'], 'a few pixels: each open parent slides under the pinned ones, so the chain pins at once');
  assert.deepStrictEqual(ids(P.stickyChain(list, 2 * H, H)), ['org', 'a', 'a/src'], 'deep in a/src: the whole chain');
  assert.deepStrictEqual(ids(P.stickyChain(list, 4 * H, H)), ['org', 'a'], 'a/src scrolled past, its sibling next: a/src is let go');
  assert.deepStrictEqual(ids(P.stickyChain(list, 7 * H, H)), ['org', 'b'], 'into b: org and b');
  assert.deepStrictEqual(ids(P.stickyChain(list, 8 * H, H)), ['org'], 'b\'s last row at the top, org2 next: b is let go');
  assert.deepStrictEqual(ids(P.stickyChain(list, 9 * H, H)), [], 'org2 comes to the top: org is let go, and org2 is itself in view');
  assert.deepStrictEqual(ids(P.stickyChain(list, 2 * H, H, 2)), ['org', 'a'], 'at most max rows, the outermost kept');
  assert.deepStrictEqual(ids(P.stickyChain(list, 99 * H, H)), [], 'past the end: nothing');
  // the page has a place for them, pinned at the top of the tree
  const h = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' });
  assert.ok(h.indexOf('id="sticky"') > h.indexOf('>GitHub<') && h.indexOf('id="sticky"') < h.indexOf('id="tree"'), 'the sticky rows sit just above the tree');
  assert.ok(/#sticky \{[^}]*position: sticky/.test(h) && /#sticky \{[^}]*top: 0/.test(h), 'pinned to the top as the page scrolls');
}

// the repo's tab (note 520, 521): a button on every repo's line; it names what the tab holds, PRs and Commits, or
// Commits with the PRs part off; never on a checkout's line
{
  const button = (title) => `<button class="act" data-act="panel" title="${title}">${P.ICONS.panel}</button>`;
  assert.ok(P.ICONS.panel.startsWith('<svg'), 'drawn as the other icons are');
  for (const contextValue of ['repo-remote', 'repo-local', 'repo-multi']) {
    const row = { id: 'o:acme:lee/r:acme/widgets', label: 'widgets', hasChildren: true, contextValue };
    const h = P.rowHtml(row, 1, {}, { prs: true });
    assert.ok(h.includes(button('PRs and Commits')), contextValue);
    assert.ok(P.rowHtml(row, 1, {}, { prs: false }).includes(button('Commits')), contextValue + ': the PRs part off');
    assert.ok(P.rowHtml(row, 1, {}, {}).includes(button('PRs and Commits')), contextValue + ': before the host says');
    assert.ok(P.rowHtml(row, 1, {}).includes(button('PRs and Commits')), contextValue + ': no features given');
  }
  for (const f of [{ prs: true }, { prs: false }, {}]) {
    assert.ok(!P.rowHtml({ id: 'c', label: '/git/widgets', hasChildren: true, contextValue: 'checkout-local' }, 2, {}, f).includes('data-act="panel"'));
  }
}

// Delete… asks in a box under the line it is about, not in VS Code's dialog (Sean, 2026-12-02: "it takes forever to
// generate the list on what's not pushed, then it shows this giant ugly confirmation dialog"). The host says what is
// known as git answers (deleteBox.js); the page draws it
{
  const stake = (n) => ({ dir: `/h/isec/r${n}`, name: `r${n}`, what: `${10 - n} unpushed` });
  const base = { token: 7, at: P.WS + '/h/isec', path: '/h/isec', state: 'checking', error: null, title: 'Delete ~/isec?',
    lines: ['Goes to the Trash and leaves the Workspaces list.'], forGood: false, facts: '9 repos · over 2.7 GB',
    atStake: [], unread: [], clean: null, checked: 3, total: 9, ready: false, name: 'isec' };
  const box = (o = {}, local = {}) => P.deleteBoxHtml({ ...base, ...o }, local);
  // what Delete does, at once; the repos as git answers; Delete off until every repo has answered and the name is typed
  const first = box();
  assert.ok(first.startsWith('<div class="delbox" data-token="7" tabindex="-1" style="margin-left: 38px">'), first);
  for (const s of ['<div class="dtitle">Delete ~/isec?</div>', '<div class="dline">Goes to the Trash and leaves the Workspaces list.</div>',
    '<div class="dfacts">9 repos · over 2.7 GB</div>', 'Checking 3 of 9…']) assert.ok(first.includes(s), s);
  assert.ok(first.includes('Type <span class="dkey">isec</span> to delete it:'));
  assert.ok(/<input class="delname" type="text" spellcheck="false" value="" aria-label="Type isec to delete it">/.test(first), first);
  assert.ok(first.includes('<button class="dbtn primary" data-del="go" disabled>Delete</button><button class="dbtn" data-del="cancel">Cancel</button>'));
  assert.ok(box({ checked: 9, ready: true }, { typed: 'ise' }).includes('data-del="go" disabled'), 'the name not typed yet');
  const go = box({ checked: 9, ready: true }, { typed: 'isec' });
  assert.ok(go.includes('data-del="go">Delete') && go.includes('value="isec"'), 'every repo answered, the name typed: Delete');
  assert.ok(!go.includes('Checking'), 'nothing more to check');
  assert.deepStrictEqual([P.canDelete({ ...base, ready: true }, 'isec'), P.canDelete({ ...base, ready: true }, 'Isec'), P.canDelete(base, 'isec')], [true, false, false]);
  // nothing at stake: no name asked; Delete once ready
  const plain = box({ name: null, checked: 9, ready: true });
  assert.ok(!plain.includes('<input') && plain.includes('data-del="go">Delete'));
  assert.strictEqual(P.canDelete({ ...base, name: null, ready: true }, ''), true);
  // the repos with work on no remote: five, then how many more, which opens the rest; each says its full path
  const seven = Array.from({ length: 7 }, (_, i) => stake(i));
  const listed = box({ atStake: seven });
  assert.ok(listed.includes('<div class="dhead warn">⚠ 7 repos have work on no remote</div>'));
  assert.strictEqual((listed.match(/class="drepo"/g) || []).length, 5);
  assert.ok(listed.includes('<div class="drepo" title="/h/isec/r0"><span class="dname">r0</span><span class="dwhat">10 unpushed</span></div>'));
  assert.ok(listed.includes('<div class="dmore" data-del="more" data-list="stake" role="button" tabindex="0">2 more</div>'));
  const opened = box({ atStake: seven }, { more: { stake: true } });
  assert.strictEqual((opened.match(/class="drepo"/g) || []).length, 7);
  assert.ok(!opened.includes('data-del="more"'));
  assert.ok(box({ atStake: [stake(1)] }).includes('⚠ 1 repo has work on no remote'));
  // those git couldn't read, or that didn't answer in time, listed the same way, each saying which
  const odd = { dir: '/h/isec/odd', name: 'odd', why: 'git couldn\'t read it', late: false }, v8 = { dir: '/h/isec/v8', name: 'v8', why: 'not checked in time', late: true };
  const unread = box({ unread: [odd, v8] });
  assert.ok(unread.includes('<div class="dhead">? 1 git couldn&#39;t read · 1 not checked</div>'), unread);
  assert.ok(unread.includes('<div class="drepo" title="/h/isec/v8"><span class="dname">v8</span><span class="dwhat">not checked in time</span></div>'));
  assert.ok(box({ unread: [odd, { ...odd, name: 'odd2' }] }).includes('>? 2 git couldn&#39;t read<'));
  const sixUnread = box({ unread: Array.from({ length: 6 }, (_, i) => ({ ...v8, name: `v${i}` })) });
  assert.ok(sixUnread.includes('data-del="more" data-list="unread" role="button" tabindex="0">1 more<'));
  // a clean clone says so
  assert.ok(box({ clean: 'A clone of acme/tools; nothing in it is uncommitted or unpushed.' }).includes('<div class="dline">A clone of acme/tools; nothing in it is uncommitted or unpushed.</div>'));
  // after Delete: under way, then what went wrong, with Close; a refusal said in the box
  const going = box({ state: 'deleting', ready: true });
  assert.ok(going.includes('Moving to the Trash…') && !going.includes('data-del="go"') && !going.includes('data-del="cancel"') && !going.includes('<input'));
  assert.ok(box({ state: 'deleting', forGood: true }).includes('Deleting…'));
  const failed = box({ state: 'failed', ready: true, error: 'Could not delete ~/isec: <no>' });
  assert.ok(failed.includes('<div class="hint error">Could not delete ~/isec: &lt;no&gt;</div>') && failed.includes('data-del="cancel">Close<'));
  assert.ok(!failed.includes('data-del="go"') && !failed.includes('<input'));
  const refused = P.deleteBoxHtml({ token: 8, at: 'x', state: 'refused', error: 'Can\'t delete: ~ holds your home folder.' });
  assert.ok(refused.includes('<div class="hint error">Can&#39;t delete: ~ holds your home folder.</div>') && refused.includes('data-del="cancel">Close<'));
  assert.ok(!refused.includes('data-del="go"'));
  assert.strictEqual(P.canDelete({ token: 8, state: 'refused' }, ''), false);
  // escaped
  const evil = box({ title: 'Delete ~/<i>?', atStake: [{ dir: '/"x', name: '<i>', what: '1 changed' }], name: '<i>' }, { typed: '"><i>' });
  assert.ok(!evil.includes('<i>') && evil.includes('&lt;i&gt;') && evil.includes('title="/&quot;x"') && evil.includes('value="&quot;&gt;&lt;i&gt;"'));
  // another question of a row, asked in the same box (Add to Window's; note 510): the host's words, and its own button in
  // Delete's place, on at once
  const asks = { token: 9, at: 'x', state: 'asks', rows: true, title: 'Add ~/<i> to this window?', lines: ['One.', 'Two & <b>.'], yes: 'Add "it"' };
  assert.strictEqual(P.deleteBoxHtml(asks, { indent: 30 }), '<div class="delbox" data-token="9" tabindex="-1" style="margin-left: 30px"><div class="dtitle">Add ~/&lt;i&gt; to this window?</div>'
    + '<div class="dline">One.</div><div class="dline">Two &amp; &lt;b&gt;.</div><div class="dbtns"><button class="dbtn primary" data-del="go">Add &quot;it&quot;</button><button class="dbtn" data-del="cancel">Cancel</button></div></div>');
  assert.strictEqual(P.canDelete(asks, ''), true);

  // under the row it is about, before what is in it; a workspace's own box is in the workspace's tab, never under its line
  const items = [{ path: '/h/isec', label: '~/isec', missing: false, deletable: true }, { path: '/w', label: '~/w', missing: false, deletable: true }];
  const id = P.WS + '/h/isec';
  const kids = new Map([[id, [
    { id: id + '/d:research', label: 'research', hasChildren: true, contextValue: 'ws-dir' },
    { id: id + '/d:a.txt', label: 'a.txt', hasChildren: false, contextValue: 'ws-file' },
  ]], [id + '/d:research', [{ id: id + '/d:research/d:x', label: 'x', hasChildren: false, contextValue: 'ws-file' }]]]);
  const tree = { open: new Set([id, id + '/d:research']), kids, loading: new Set() };
  const at = (where) => P.workspacesHtml(items, null, {}, tree, { box: { ...base, at: where }, typed: '', more: {} });
  assert.ok(!at(id).includes('delbox') && !at(P.WS + '/w').includes('delbox'), "a workspace's own: in its tab");
  const onRow = at(id + '/d:research'), j = onRow.indexOf('class="delbox"');
  assert.ok(onRow.includes('class="delbox" data-token="7" tabindex="-1" style="margin-left: 46px"'));
  assert.ok(onRow.indexOf('d:research') < j && j < onRow.indexOf('d:research/d:x'), 'under its row, before what is in it');
  const deep = at(id + '/d:research/d:x'), k = deep.indexOf('class="delbox"');
  assert.ok(deep.indexOf('d:research/d:x') < k && k < deep.indexOf('d:a.txt') && deep.includes('style="margin-left: 54px"'));
  assert.ok(!at('w:/nowhere/d:x').includes('delbox'), 'its row not shown: not drawn');
  assert.ok(!P.workspacesHtml(items, null, {}, tree).includes('delbox'), 'none open');
  assert.strictEqual((at(id + '/d:research').match(/class="delbox"/g) || []).length, 1, 'one box');
  console.log('DELETE BOX PAGE OK');
}

// A repo row's branch label and its drop-down: the label only on a row with one checkout; the drop-down's sections, a
// new branch offered only when the host says the name is free and valid, and its keys
{
  const repo = (o = {}) => ({ id: 'o:acme:acme/r:acme/widgets', label: 'widgets', icon: { id: 'github-alt', color: 'charts.green' }, hasChildren: true, contextValue: 'repo-local', ...o });
  const h = P.rowHtml(repo({ branch: 'feat/<x>', description: 'archived' }), 1, {});
  assert.ok(h.includes('<span class="desc">archived</span>'), 'archived stays in the description');
  // its ▾ apart from its name, so that a short row cuts the name and never the ▾ (Sean, 2026-12-22)
  assert.ok(h.includes('<span class="branch" data-act="branch" role="button" title="Switch branch"><span class="brname">feat/&lt;x&gt;</span><span class="brarrow"> ▾</span></span>'), h);
  assert.ok(h.indexOf('class="desc"') < h.indexOf('class="branch"'), 'after the description');
  // a name of ten letters or more is the first to be cut, on a row with a branch
  const label = (o) => /<span class="(label[^"]*)">/.exec(P.rowHtml(repo(o), 1, {}))[1];
  assert.deepStrictEqual([label({ label: 'widgets-ui', branch: 'main' }), label({ label: 'widgets-u', branch: 'main' }), label({ label: 'widgets-ui-kit', branch: null })],
    ['label long', 'label', 'label']);
  assert.ok(!P.rowHtml(repo({ description: '2 copies', contextValue: 'repo-multi' }), 1, {}).includes('data-act="branch"'), 'several copies: not clickable');
  assert.ok(P.rowHtml(repo({ description: '2 copies', contextValue: 'repo-multi' }), 1, {}).includes('<span class="desc">2 copies</span>'));
  assert.ok(!P.rowHtml(repo({ branch: null }), 1, {}).includes('class="branch"'), 'unreadable: nothing');

  const list = (o = {}) => ({ id: 'r', query: '', current: 'main', local: [{ name: 'main', current: true }, { name: 'topic', current: false }, { name: 'old', current: false }], remote: [], more: 0, create: null, ...o });
  // no text: the local branches only, the current one marked; the one picked first is the last used other than it
  {
    const items = P.branchItems(list());
    assert.deepStrictEqual(items, [{ kind: 'local', name: 'main', current: true }, { kind: 'local', name: 'topic', current: false }, { kind: 'local', name: 'old', current: false }]);
    assert.strictEqual(P.firstSel(list()), 1);
    assert.strictEqual(P.firstSel(list({ query: 'x', local: [{ name: 'main', current: true }] })), 0, 'with text: the first that matches');
    const html = P.branchMenuHtml({ id: 'r', typed: '', list: list(), sel: 1, from: 'main' });
    assert.ok(html.includes('<input class="brfilter"'));
    assert.ok(/class="bropt current"[^>]*data-i="0"[^>]*>.*✓.*main/.test(html), html);
    assert.ok(/class="bropt sel"[^>]*data-i="1"/.test(html));
    assert.ok(!html.includes('On GitHub') && !html.includes('Fetch') && !html.includes('Create'), 'no remote section and no create without text');
  }
  // text: On GitHub, its fetch row, and the create row last when the host offers it
  {
    const l = list({ query: 'rel', local: [], remote: ['release', 'prerelease'], more: 3, create: 'rel' });
    assert.deepStrictEqual(P.branchItems(l), [{ kind: 'remote', name: 'release' }, { kind: 'remote', name: 'prerelease' }, { kind: 'fetch' }, { kind: 'create', name: 'rel' }]);
    const html = P.branchMenuHtml({ id: 'r', typed: 'rel', list: l, sel: 0, from: 'main' });
    assert.ok(html.indexOf('On GitHub') < html.indexOf('release') && html.indexOf('release') < html.indexOf('Fetch, then search again'));
    assert.ok(html.includes('3 more: type to narrow'));
    assert.ok(html.indexOf('Fetch, then search again') < html.indexOf('Create &#39;rel&#39; from main'), 'create is last');
    assert.ok(html.includes('No local branch matches'), 'the local section says it has none');
    const exact = list({ query: 'release', local: [], remote: ['release'], create: null });
    assert.ok(!P.branchMenuHtml({ id: 'r', typed: 'release', list: exact, sel: 0, from: 'main' }).includes('Create'), 'an exact match: no create row');
    assert.ok(P.branchMenuHtml({ id: 'r', typed: 'zz', list: list({ query: 'zz', local: [] }), sel: 0, from: 'main' }).includes('None at the last fetch'));
    // fetching, switching, git's error, loading, the host's error
    const busy = P.branchMenuHtml({ id: 'r', typed: 'rel', list: l, sel: 2, from: 'main', fetching: true });
    assert.ok(busy.includes('Fetching…') && !busy.includes('Fetch, then search again'));
    assert.ok(P.branchMenuHtml({ id: 'r', typed: '', list: list(), sel: 1, from: 'main', busy: true }).includes('Switching…'));
    const err = P.branchMenuHtml({ id: 'r', typed: '', list: list(), sel: 1, from: 'main', error: "error: <x> would be\noverwritten" });
    assert.ok(err.includes('class="hint error"') && err.includes('&lt;x&gt; would be') && err.includes('overwritten'));
    assert.ok(P.branchMenuHtml({ id: 'r', typed: '', list: null, sel: 0, from: 'main' }).includes('Loading branches…'));
    assert.ok(P.branchMenuHtml({ id: 'r', typed: '', list: { query: '', error: 'not a git repository' }, sel: 0, from: 'main' }).includes('not a git repository'));
  }
  // keys: Down and Up stay in the list, Enter picks (only once the list is for what is typed), Escape closes
  {
    const l = list({ query: 'o', local: [{ name: 'topic', current: false }, { name: 'old', current: false }], remote: ['origin-only'], create: 'o' });
    const m = { id: 'r', typed: 'o', list: l, sel: 0 };
    assert.deepStrictEqual(P.branchKey('ArrowDown', m), { sel: 1 });
    assert.deepStrictEqual(P.branchKey('ArrowUp', m), { sel: 0 });
    assert.deepStrictEqual(P.branchKey('ArrowDown', { ...m, sel: 4 }), { sel: 4 }, 'the last stays');
    assert.deepStrictEqual(P.branchKey('Enter', m), { pick: { kind: 'local', name: 'topic', current: false } });
    assert.deepStrictEqual(P.branchKey('Enter', { ...m, sel: 2 }), { pick: { kind: 'remote', name: 'origin-only' } });
    assert.deepStrictEqual(P.branchKey('Enter', { ...m, sel: 3 }), { pick: { kind: 'fetch' } });
    assert.deepStrictEqual(P.branchKey('Enter', { ...m, sel: 4 }), { pick: { kind: 'create', name: 'o' } });
    assert.deepStrictEqual(P.branchKey('Enter', { ...m, typed: 'ol' }), {}, 'the list is for an older text: nothing picked');
    assert.deepStrictEqual(P.branchKey('Enter', { ...m, busy: true }), {}, 'switching already');
    assert.deepStrictEqual(P.branchKey('Escape', m), { close: true });
    assert.deepStrictEqual(P.branchKey('a', m), {});
    assert.deepStrictEqual(P.branchKey('ArrowDown', { ...m, list: null }), {});
  }
  console.log('BRANCH MENU PAGE OK');
}

// the ↓ that pulls (note 510, "The arrow that pulls"): on the row of a copy GitHub has newer commits for, always there,
// a spinner in its place while it pulls; and why it could not, in a box under the row that was clicked
{
  const ID = 'o:acme:acme/r:acme/widgets', COPY = ID + '/c:/git/widgets';
  const git = { root: '/git/widgets', rel: '' };
  const repo = (o = {}) => ({ id: ID, label: 'widgets', icon: { id: 'github-alt', color: 'charts.green' }, hasChildren: true, contextValue: 'repo-local', branch: 'develop', git, ...o });
  const copy = (o = {}) => ({ id: COPY, label: '/git/widgets', hasChildren: true, contextValue: 'checkout-local', branch: null, git, ...o });
  const behind = (o = {}) => ({ branch: 'develop', text: '117 commits behind', pulling: false, why: null, at: null, ...o });
  {
    const known = new Map([['/git/widgets', behind()], ['/git/other', behind({ branch: 'main' })]]);
    const has = (row) => P.behindOf(row, known) !== null;
    assert.deepStrictEqual([repo(), repo({ contextValue: 'repo-local-foreign' }), copy(), copy({ contextValue: 'checkout-local-foreign' })].map(has), [true, true, true, true]);
    assert.strictEqual(P.behindOf(copy({ git: { root: '/git/other', rel: '' } }), known).branch, 'main', "the row's own copy");
    // none on a repo's row that says a branch its copy has left, or that stands for no copy or several; nor on any other
    // row of the copy: its line in a workspace, its folders and files, a new folder's
    for (const row of [repo({ branch: 'feat/a' }), repo({ branch: null, git: null, contextValue: 'repo-multi' }), repo({ branch: null, git: null, contextValue: 'repo-remote' }),
      copy({ contextValue: 'ws-dir' }), copy({ contextValue: 'disk-dir', git: { root: '/git/widgets', rel: 'src' } }), copy({ contextValue: 'newfolder' }), copy({ git: { root: '/git/none', rel: '' } })]) {
      assert.strictEqual(P.behindOf(row, known), null, JSON.stringify(row));
    }
  }
  {
    const arrow = (title) => `<button class="behind" data-act="pullBranch" title="${title}">${P.ICONS.down}</button>`;
    const draw = (row, b) => P.rowHtml(row, 1, { behind: b }, { agents: true });
    const order = (h) => [...h.matchAll(/class="(label|branch|behind|acts|gbadge)\b/g)].map((m) => m[1]);
    // a repo's row: right after its ▾, before the button a hover shows; a copy's own: at its end, after the buttons a
    // hover shows, so that it is where it was when they come
    assert.ok(draw(repo(), behind()).includes('▾</span></span>' + arrow('117 commits behind. Click to pull.')));
    assert.deepStrictEqual([order(draw(repo(), behind())), order(draw(copy(), behind()))], [['label', 'branch', 'behind', 'acts'], ['label', 'acts', 'behind']]);
    const dotted = P.rowHtml(copy(), 2, { behind: behind(), deco: { colour: 'modified', letter: '', tip: 'x', dot: true } }, { git: { colors: true, badges: true } });
    assert.deepStrictEqual(order(dotted), ['label', 'acts', 'behind', 'gbadge'], 'a changed copy\'s dot stays last');
    // a copy's own row says no branch, so the hover does
    assert.ok(draw(copy(), behind({ branch: 'feat/<x>', text: '3 commits behind develop' })).includes(arrow('feat/&lt;x&gt;: 3 commits behind develop. Click to pull.')));
    // while it pulls: a spinner there, still the arrow's to click, so that the second of two clicks doesn't open the row
    assert.ok(draw(repo(), behind({ pulling: true })).includes(`<button class="behind" data-act="pullBranch" title="Pulling…"><span class="spin">${P.ICONS.loading}</span></button>`));
    for (const row of [repo(), copy()]) assert.ok(!draw(row, null).includes('behind') && !P.rowHtml(row, 1, {}).includes('behind'), 'nothing to get: no arrow');
    // the name: a long one is cut before the ↓ too; a copy's path takes the row's free room, which has the ↓ at the end
    const label = (row, b) => /<span class="(label[^"]*)">/.exec(draw(row, b))[1];
    assert.deepStrictEqual([label(repo(), behind()), label(repo({ label: 'widgets-ui' }), behind()), label(repo({ label: 'widgets-ui' }), null), label(copy(), behind()), label(copy(), null)],
      ['label', 'label long pulls', 'label long', 'label fill', 'label']);
  }
  // the box: the host's words, the commits or files in the way and how many more, and what to do; under the row clicked
  const why = (o = {}) => ({ text: 'Not pulled: 7 files you changed would be overwritten.', items: ['a <b>.js', 'src/b.js'], more: 5, last: 'Nothing here was changed.', ...o });
  {
    const box = P.pullBoxHtml(repo(), behind({ why: why(), at: ID }), 30);
    assert.strictEqual(box, `<div class="hint error pullbox" data-at="${ID}" style="margin-left: 30px"><button class="act" data-act="closePull" title="Close">${P.ICONS.close}</button>`
      + '<div>Not pulled: 7 files you changed would be overwritten.</div><div class="item">a &lt;b&gt;.js</div><div class="item">src/b.js</div><div class="item">and 5 more</div><div>Nothing here was changed.</div></div>');
    const bare = P.pullBoxHtml(repo(), behind({ why: why({ items: ['fatal: x'], more: 0, last: '' }), at: ID }), 30);
    assert.ok(bare.endsWith('<div class="item">fatal: x</div></div>'), bare);
    const own = P.pullBoxHtml(repo(), behind({ why: why({ text: 'Not pulled: feat/<b> has 1 commit of its own.' }), at: ID }), 30);
    assert.ok(own.includes('<div>Not pulled: feat/&lt;b&gt; has 1 commit of its own.</div>'), own);
    // not without a reason, and not under another row of the copy, or in its repo's tab, where it was clicked
    for (const b of [null, behind(), behind({ why: why(), at: COPY }), behind({ why: why(), at: 'tab' })]) assert.strictEqual(P.pullBoxHtml(repo(), b, 30), '');
  }

  // the page itself, run as in its webview, with a document that keeps what is drawn as text
  {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const posted = [], timers = new Map(), els = new Map(), winOn = {}, docOn = {}, docLast = {}, states = [];
    let n = 0;
    // the folders on top (waiting.js), as they are but for the minute's tick, which would keep this test running
    const W = require('../media/waiting.js');
    const GannetWaiting = { attach: (o) => W.attach({ ...o, now: () => Date.parse('2026-03-03T00:00:00Z'), active: () => null, every: () => {} }) };
    const on = (heard) => (type, fn) => { (heard[type] = heard[type] || []).push(fn); };
    const el = (id) => {
      if (!els.has(id)) {
        const o = { innerHTML: '', hidden: false, value: '', top: 0, heard: {}, focused: 0, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: o.top }), focus: () => { o.focused++; } };
        o.addEventListener = on(o.heard);
        els.set(id, o);
      }
      return els.get(id);
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'media', 'page.js'), 'utf8'), {
      // the PRs' button and its line are in the root's test/rowChat.test.js, in a DOM
      window: { innerWidth: 300, addEventListener: on(winOn), GannetSelect: require('../media/select.js'), GannetDeleteBox: require('../media/deletebox.js'), GannetWaiting,
        rowChat: () => ({ heard: () => false, place() {} }) },
      document: { getElementById: el, addEventListener: (type, fn, first) => on(first === true ? docOn : docLast)(type, fn), activeElement: null }, CSS: { escape: (x) => x },
      setTimeout: (fn) => { timers.set(++n, fn); return n; }, clearTimeout: (id) => { timers.delete(id); },
      acquireVsCodeApi: () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), setState(s) { states.push(JSON.parse(JSON.stringify(s))); }, getState: () => ({ folds: { teams: true } }) }),
    });
    const tree = el('tree');
    const send = (m) => { for (const fn of winOn.message) fn({ data: m }); };
    const drawn = () => { const fns = [...timers.values()]; timers.clear(); for (const fn of fns) fn(); return tree.innerHTML; };   // what was put off to the next frame
    // an event on what is under the pointer or has the focus: `at`, the elements around it by class or attribute. The
    // document hears it first, and may keep it from the tree
    const fire = (type, at, more = {}) => {
      posted.length = 0;
      const did = [];
      let stopped = false;
      const closest = (q) => q.split(',').map((s) => at[s.trim()]).find(Boolean) || null;
      const e = { target: { closest, matches: () => false }, preventDefault: () => did.push('prevented'), stopPropagation: () => { stopped = true; }, ...more };
      for (const fn of docOn[type] || []) fn(e);
      if (!stopped) for (const fn of [...tree.heard[type], ...(docLast[type] || [])]) fn(e);
      return { posted: posted.slice(), did };
    };
    const row = (id) => ({ dataset: { id } }), act = (name) => ({ dataset: { act: name } });
    const OWNER = { id: 'o:acme:acme', label: 'acme', hasChildren: true, expanded: true, contextValue: 'owner' };
    const list = () => { send({ type: 'rows', parent: null, rows: [OWNER] }); send({ type: 'rows', parent: OWNER.id, rows: [repo({ expanded: true }), { ...repo(), id: ID + '-ui', label: 'ui', git: { root: '/git/ui', rel: '' } }] });
      send({ type: 'rows', parent: ID, rows: [1, 2, 3].map((i) => ({ id: `${ID}/d:${i}`, label: 'f' + i, contextValue: 'disk-file' })) }); };
    // Needs you and Review requests (note 512): drawn as the host says, a fold saved with the rest of the page's state
    {
      const w = el('waiting');
      w.contains = () => false;
      const pr = (number, more = {}) => ({ url: `https://github.com/acme/widgets/pull/${number}`, repo: 'acme/widgets', number, title: `Change ${number}`, author: 'Ben Doe', account: 'octo-dev', isDraft: false, at: '2026-03-01T00:00:00Z', ...more });
      send({ type: 'waiting', view: { checked: true, needsYou: [pr(1, { why: 'asks your review', dot: 'ask', mark: 'm1' })], requests: { you: [pr(1)], teams: [pr(2)], bots: [], more: 0 }, notes: [] } });
      assert.ok(w.hidden === false && w.innerHTML.includes('Change 1') && !w.innerHTML.includes('Change 2'), 'Review requests is folded at first');
      w.heard.click[0]({ target: { closest: (q) => (q === '[data-fold]' ? { dataset: { fold: 'requests' } } : null) } });
      assert.ok(w.innerHTML.includes('Change 2'), 'unfolded, with Your teams as the state had it');
      assert.deepStrictEqual(states.at(-1).folds, { teams: true, requests: true });
      posted.length = 0;
      w.heard.click[0]({ target: { closest: (q) => (q === '.wrow' ? { dataset: { url: 'u1' } } : null) } });
      assert.deepStrictEqual(posted, [{ type: 'waitingOpen', url: 'u1' }]);
      send({ type: 'waiting', view: null });
      assert.ok(w.hidden === true && w.innerHTML === '');
    }
    // the button on GitHub's line: the host is asked, and nothing else happens here
    posted.length = 0;
    el('add-account').heard.click[0]({});
    assert.deepStrictEqual(posted, [{ type: 'addAccount' }]);
    const arrows = (html) => (html.match(/class="behind"/g) || []).length;
    list();
    assert.strictEqual(arrows(tree.innerHTML), 0);
    // the folders on top drawn again move the tree under them, so what is pinned over it is looked at again
    {
      const rect = tree.getBoundingClientRect;
      let looked = 0;
      tree.getBoundingClientRect = () => { looked++; return rect(); };
      send({ type: 'waiting', view: null });
      tree.getBoundingClientRect = rect;
      assert.strictEqual(looked, 1);
    }
    // told of a copy, its row has it at the next frame, and no other; it is kept while the tree is listed again; a null
    // takes it away
    send({ type: 'behind', root: '/git/widgets', behind: behind() });
    assert.strictEqual(arrows(tree.innerHTML), 0, 'not before the frame');
    assert.strictEqual(arrows(drawn()), 1);
    assert.ok(tree.innerHTML.indexOf('class="behind"') < tree.innerHTML.indexOf(ID + '-ui'));
    send({ type: 'reset' }); list();
    assert.strictEqual(arrows(tree.innerHTML), 1);
    // pinned over the tree, its row is as it was
    tree.top = -44; send({ type: 'behind', root: '/git/widgets', behind: behind({ text: '118 commits behind' }) }); drawn();
    assert.ok(el('sticky').innerHTML.includes('title="118 commits behind. Click to pull."'), el('sticky').innerHTML);
    tree.top = 0;
    send({ type: 'behind', root: '/git/widgets', behind: null });
    assert.strictEqual(arrows(drawn()), 0);
    // clicked: the host is told which row, and the tree has the focus, so that Escape closes what comes of it
    const refused = behind({ why: why(), at: ID });
    assert.deepStrictEqual(fire('click', { '.row': row(ID), '[data-act]': act('pullBranch') }).posted, [{ type: 'act', act: 'pullBranch', id: ID }]);
    assert.strictEqual(tree.focused, 1);
    send({ type: 'behind', root: '/git/widgets', behind: refused });
    const html = drawn();
    assert.ok(html.indexOf(`data-id="${ID}"`) < html.indexOf('pullbox') && html.indexOf('pullbox') < html.indexOf(`data-id="${ID}/d:1"`), 'right under its row');
    assert.ok(html.includes('pullbox" data-at="' + ID + '" style="margin-left: 30px"'));
    assert.strictEqual(html.split('pullbox').length, 2, 'one box');
    // its × closes it, and so does Escape; a click on its words does nothing, and a key pressed in it is the browser's
    const inBox = { '.pullbox': { dataset: { at: ID } } }, closed = [{ type: 'act', act: 'closePull', id: ID }];
    assert.deepStrictEqual(fire('click', inBox).posted, []);
    assert.deepStrictEqual([fire('click', { ...inBox, '[data-act]': act('closePull') }).posted, tree.focused], [closed, 2]);
    assert.deepStrictEqual(fire('keydown', inBox, { key: 'Enter' }), { posted: [], did: [] });
    for (const at of [{}, inBox]) assert.deepStrictEqual(fire('keydown', at, { key: 'Escape' }), { posted: closed, did: ['prevented'] });
    // with two rows' boxes shown, Escape closes both
    send({ type: 'behind', root: '/git/ui', behind: behind({ why: why(), at: ID + '-ui' }) }); drawn();
    assert.deepStrictEqual(fire('keydown', {}, { key: 'Escape' }).posted, [...closed, { type: 'act', act: 'closePull', id: ID + '-ui' }]);
    send({ type: 'behind', root: '/git/ui', behind: null }); drawn();
    // no box shown, its row's owner closed or the reason gone: Escape is the tree's again
    fire('click', { '.row': row(OWNER.id) });
    assert.ok(!tree.innerHTML.includes('pullbox'));
    assert.deepStrictEqual(fire('keydown', {}, { key: 'Escape' }).posted, []);
    fire('click', { '.row': row(OWNER.id) });
    assert.ok(tree.innerHTML.includes('pullbox'), 'there again with its row');
    send({ type: 'behind', root: '/git/widgets', behind: behind() }); drawn();
    assert.deepStrictEqual(fire('keydown', {}, { key: 'Escape' }).posted, []);

    // a question of a row, in the box that Delete… asks in (Add to Window's; note 510): right under its row, with the
    // keyboard in it, and there still when the tree is listed again. Its button is the host's to answer
    {
      const shown = () => tree.innerHTML.split('class="delbox"').length - 1;
      const box = { focused: 0, querySelector: () => null, contains: () => true, focus: () => { box.focused++; }, scrollIntoView() {} };
      tree.querySelector = (q) => (q === '.delbox' && shown() ? box : null);
      const ask = (token) => send({ type: 'deleteBox', box: { token, at: ID, state: 'asks', rows: true, title: 'Add ~/widgets to this window?', lines: ['One.'], yes: 'Add to Window' } });
      const inIt = { '.delbox': { matches: (q) => q === '.delbox' } }, on = (del) => ({ ...inIt, '[data-del]': { dataset: { del } } }), ui = { '.row': row(ID + '-ui') };
      ask(1);
      const h = tree.innerHTML;
      assert.ok(h.indexOf(`data-id="${ID}"`) < h.indexOf('class="delbox"') && h.indexOf('class="delbox"') < h.indexOf(`data-id="${ID}/d:1"`), 'right under its row');
      assert.deepStrictEqual([shown(), box.focused], [1, 1]);
      list();
      assert.strictEqual(shown(), 1);
      assert.deepStrictEqual(fire('click', on('go'), { detail: 1 }).posted, [{ type: 'deleteGo', token: 1, name: '' }]);
      send({ type: 'deleteBox', box: null });
      assert.strictEqual(shown(), 0);
      // the box gone, a double click's second press and click are not the row's that has come up under the mouse; a click
      // after that is
      for (const type of ['mousedown', 'click']) assert.deepStrictEqual(fire(type, ui, { detail: 2 }), { posted: [], did: ['prevented'] });
      assert.deepStrictEqual(fire('mousedown', ui, { detail: 1 }).did, []);
      assert.deepStrictEqual(fire('click', ui, { detail: 1 }).posted[0], { type: 'selection', ids: [ID + '-ui'] });
      // Cancel, Escape, and another row selected close it at once, and the host is told; the host's word on a box closed
      // here, on its way already, doesn't bring it back. After the first two the tree has the keyboard again
      const closes = [() => fire('click', on('cancel'), { detail: 1 }), () => fire('keydown', inIt, { key: 'Escape' }), () => fire('click', { '.row': row(ID) }, { detail: 1 })];
      for (const [i, close] of closes.entries()) {
        const token = i + 2, was = tree.focused;
        ask(token);
        assert.strictEqual(shown(), 1);
        assert.deepStrictEqual(close().posted[0], { type: 'deleteCancel', token });
        assert.deepStrictEqual([shown(), tree.focused > was], [0, true]);
        ask(token);
        assert.strictEqual(shown(), 0);
      }
      // nor is a double click on Cancel for the row that comes up under the mouse
      ask(5);
      assert.deepStrictEqual(fire('click', on('cancel'), { detail: 1 }).posted, [{ type: 'deleteCancel', token: 5 }]);
      for (const type of ['mousedown', 'click']) assert.deepStrictEqual(fire(type, ui, { detail: 2 }), { posted: [], did: ['prevented'] });
    }
  }
  console.log('PULL ARROW PAGE OK');
}

{
  // selecting rows (select.js): the row drawn selected, and its menu told there are several
  const row = { id: 'o/r1/d:a.vsix', label: 'a.vsix', contextValue: 'disk-file' };
  const on = P.rowHtml(row, 2, { selected: true, many: true });
  assert.ok(on.includes('class="row selected"') && on.includes('aria-selected="true"'));
  assert.strictEqual(JSON.parse(unattr(on.match(/data-vscode-context='([^']*)'/)[1])).gannetMany, true);
  const off = P.rowHtml(row, 2, {});
  assert.ok(!off.includes('selected') && !off.includes('aria-selected'));
  assert.ok(!('gannetMany' in JSON.parse(unattr(off.match(/data-vscode-context='([^']*)'/)[1]))));
  const one = P.rowHtml(row, 2, { selected: true });
  assert.ok(one.includes('aria-selected="true"') && !one.includes('gannetMany'));
  const wsSel = P.workspacesHtml([{ path: '/ws', label: '/ws', missing: false, deletable: true }], null, {},
    { open: new Set(['w:/ws']), kids: new Map([['w:/ws', [{ id: 'w:/ws/d:k', label: 'k', contextValue: 'ws-file' }, { id: 'w:/ws/d:m', label: 'm', contextValue: 'ws-file' }]]]), loading: new Set(), selected: new Set(['w:/ws/d:k']), many: true });
  assert.strictEqual((wsSel.match(/aria-selected="true"/g) || []).length, 1, 'only the selected row of a workspace tree');
  assert.ok(wsSel.includes('gannetMany'));
  const html = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'P', selectUri: 'S', boxUri: 'B', boxCssUri: 'C', nonce: 'n' });
  assert.ok(html.indexOf('src="S"') > 0 && html.indexOf('src="S"') < html.indexOf('src="P"'));
  // the Delete… box's drawing and look, which a workspace's tab shares: before the page that draws it
  assert.ok(html.includes('<script nonce="n" src="B">') && html.indexOf('src="B"') < html.indexOf('src="P"'));
  assert.ok(html.includes('<link rel="stylesheet" href="C">') && html.indexOf('href="C"') < html.indexOf('<style>'), 'the page\'s own rules after it');
  assert.ok(!html.includes('.delbox {') && !html.includes('.dbtn {'), 'not twice');
  assert.ok(html.includes('<script nonce="n" src="S">') && html.includes('<script nonce="n" src="P">'));
  assert.ok(html.includes('aria-multiselectable="true"'));
  // Rename… (note 510)
  {
    const h = P.rowHtml({ id: 'o/r1/d:a.vsix', label: 'a.vsix', description: 'd', contextValue: 'disk-file' }, 2, { renaming: { typed: 'b<.vsix' } });
    assert.ok(h.includes('<input class="rename"') && h.includes('value="b&lt;.vsix"') && h.includes('aria-label="New name for a.vsix"'));
    assert.ok(!h.includes('class="desc"') && !h.includes('data-act'));
    assert.ok(!h.includes('readonly') && P.rowHtml({ id: 'x', label: 'a', contextValue: 'disk-file' }, 0, { renaming: { typed: 'a', busy: true } }).includes('readonly'), 'B1: readonly while busy');
    assert.strictEqual(P.renameLineHtml('Enter renames · Escape cancels', false, 30), '<div class="hint info rnline" style="margin-left: 30px">Enter renames · Escape cancels</div>');
    assert.ok(P.renameLineHtml('no', true, 4).includes('hint error rnline'));
  }
  // B4: a workspace's row being renamed draws the box and its line, and no bin
  {
    const wid = P.WS + '/h/isec', fid = wid + '/d:a.txt';
    const t = { open: new Set([wid]), kids: new Map([[wid, [{ id: fid, label: 'a.txt', hasChildren: false, contextValue: 'ws-file' }]]]), loading: new Set(),
      renaming: { id: fid, typed: 'b.txt', text: 'Enter renames · Escape cancels', error: false } };
    const w = P.workspacesHtml([{ path: '/h/isec', label: '/h/isec', missing: false, deletable: true }], null, {}, t);
    assert.ok(w.includes('<input class="rename"') && w.includes('value="b.txt"'), 'the input');
    assert.ok(w.includes('hint info rnline') && w.includes('Enter renames · Escape cancels'), 'its line');
    assert.ok(!w.includes('data-act="delete" title="Delete…"'), 'no bin on the row being renamed');
  }
console.log('SELECTED ROWS PAGE OK');
}

// the shield on the GitHub side (note 710): a row that stands for one copy has it, in its one acts group
{
  const btn = '<button class="act" data-act="permissions" title="Permissions">';
  const draw = (cv, features) => P.rowHtml({ id: 'o:a/r:acme/widgets/c:1', label: 'widgets', hasChildren: true, contextValue: cv }, 1, {}, features);
  for (const cv of ['checkout-local', 'checkout-local-foreign']) {
    const h = draw(cv, { agents: true });
    assert.strictEqual(h.split(btn).length - 1, 1, cv + ' has the shield');
    assert.strictEqual(h.split('class="acts"').length - 1, 1, cv + ': one acts group');
    assert.ok(!draw(cv, { agents: false }).includes('data-act="permissions"') && !draw(cv, {}).includes('data-act="permissions"'), cv + ' none while the Agents part is off');
  }
  // a repo row has no shield: its one button's title names the pages it opens (note 710)
  const title = (cv, f) => (/data-act="panel" title="([^"]*)"/.exec(P.rowHtml({ id: 'r', label: 'widgets', hasChildren: true, contextValue: cv }, 1, {}, f)) || [])[1];
  for (const cv of ['repo-local', 'repo-local-foreign', 'repo-multi']) {
    assert.strictEqual(title(cv, { prs: true, agents: true }), 'PRs, Commits and Permissions', cv);
    assert.strictEqual(title(cv, { prs: false, agents: true }), 'Commits and Permissions', cv);
    assert.strictEqual(title(cv, { prs: true, agents: false }), 'PRs and Commits', cv);
    assert.strictEqual(title(cv, {}), 'PRs and Commits', cv + ': before the host says');
  }
  assert.strictEqual(title('repo-remote', { prs: true, agents: true }), 'PRs and Commits');
  assert.strictEqual(title('repo-remote', { prs: false, agents: true }), 'Commits');
  for (const cv of ['repo-local', 'repo-local-foreign', 'repo-multi', 'repo-remote']) assert.ok(!draw(cv, { agents: true }).includes('data-act="permissions"'), cv);
}

// a row's hover buttons always fit (Sean, 2026-12-06, of a repo whose hover buttons were missing: "the branch it's on is
// very long"; a branch may take half the row, and the buttons came after it, past the row's end): the buttons keep
// their width, and so does the branch's ▾, which opens its list (2026-12-22, of the buttons: "they hide the branch
// selection combo"). On a row too short for all of it a long name is cut first, down to about its first 8 letters, then
// the branch's name, down to a letter, then a short name (note 510)
{
  const h = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' });
  const rule = (sel) => { const m = h.match(new RegExp(`\\n\\s*${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`)); return m ? m[1] : ''; };
  const has = (sel, ...wanted) => { for (const d of wanted) assert.ok(new RegExp(`(^|[;\\s])${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(;|\\s*$)`).test(rule(sel)), `${sel} { ${d} }`); };
  has('.acts', 'flex: none');
  has('.brarrow', 'flex: none', 'white-space: pre');
  // from its first 8 letters up into what the rest leaves, never past its own text: one of narrow letters has no gap after it
  has('.label.long', 'flex: 1 0 min(9ch, calc(100% - 118px))', 'max-width: max-content');
  has('.branch', 'display: inline-flex', 'min-width: 2.2em', 'max-width: 50%');   // with room, up to half the row
  has('.label', 'flex: 0 1 auto', 'min-width: 0');
  for (const cut of ['.label', '.brname']) has(cut, 'overflow: hidden', 'text-overflow: ellipsis', 'min-width: 0');
  // the branch before a short name: at 1000 to 1 a nine-letter name lost 1/32 px to a long branch, and Chrome draws a name
  // that much short with an ellipsis
  const shrink = Number((/(?:^|;)\s*flex: 0 ([\d.e]+) auto/.exec(rule('.branch')) || [])[1]);
  assert.ok(shrink >= 1e6, `the branch gives way ${shrink} to a short name's 1`);
  // the ↓ (note 510, "The arrow that pulls") keeps its width too: the branch's name gives it room, down to a letter, and
  // only then a long name does; on a copy's own row the path does, which fills the row, so that the ↓ is at its end
  has('.behind', 'flex: none', 'width: 16px');
  has('.label.long.pulls', 'flex-shrink: 1');
  assert.ok(!/flex-basis|flex:/.test(rule('.label.long.pulls')), 'the same first letters as with no ↓');
  has('.label.fill', 'flex: 1 1 auto');
  has('.pullbox', 'user-select: text');   // a file's name or git's words can be copied, as nothing else in the tree
  // it keeps its colour but in the focused tree's selection, and a pinned row, which only scrolls, takes no click on it
  assert.ok(/#tree:focus \.row\.selected > \.behind \{ color: inherit; \}/.test(h));
  assert.ok(/#sticky \.behind \{ pointer-events: none; \}/.test(h));
  console.log('ROW BUTTONS FIT OK');
}

// a row's arrow, icon and name sit close (Sean, 2026-12-06: "there's bigger spaces between the collapse/expand icons
// and the node icon and the node name, compact them"): the icon right against the arrow's column, the name 4 px after
// the icon; where the arrow's column holds the row's only icon (a file) or there is none (a folder in a workspace), the
// name 4 px after that column, so their names still line up. A workspace's line keeps its arrow under a GitHub row's
// icon, and what lines up with its folder or its name moves with them (note 510)
{
  const h = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' });
  const rule = (sel) => { const m = h.match(new RegExp(`\\n\\s*${sel.replace(/[.+]/g, '\\$&')} \\{([^}]*)\\}`)); assert.ok(m, sel); return m[1]; };
  // a length a rule sets, in px: its one value, or each side of a shorthand; one the rule leaves out is 0
  const px = (sel, prop) => { const m = rule(sel).match(new RegExp(`(?:^|;)\\s*${prop}: ([^;]+)`)); return m ? m[1].trim().split(/\s+/).map(parseFloat) : [0]; };
  assert.deepStrictEqual(px('.tw', 'margin-right'), [0], 'the icon right against the arrow\'s column');
  assert.deepStrictEqual(px('.ic', 'margin-right'), [4], 'a GitHub row\'s name 4 px after its icon');
  assert.deepStrictEqual(px('.ws .lic', 'margin-right'), [4], 'a workspace\'s name 4 px after its folder');
  assert.deepStrictEqual(px('.tw + .label, .tw + input.rename', 'margin-left'), [4], 'a file\'s name 4 px after its icon, a folder\'s after its arrow');
  // a workspace's line: Remove's slot, the arrow, the folder, the name
  const [slot] = px('.tw', 'width'), [icon] = px('svg', 'width');
  const github = Number(P.rowHtml({ id: 'o:x', label: 'x', contextValue: 'owner', hasChildren: true }, 0).match(/padding-left: (\d+)px/)[1]);
  const arrowAt = px('.ws', 'padding-left')[0] + px('.ws .lead', 'width')[0] + px('.ws .lead', 'margin-right')[0];
  const iconAt = arrowAt + slot + px('.tw', 'margin-right')[0], nameAt = iconAt + icon + px('.ws .lic', 'margin-right')[0];
  assert.strictEqual(arrowAt, github + slot + px('.tw', 'margin-right')[0], 'a workspace\'s arrow under a GitHub row\'s icon');
  assert.deepStrictEqual(px('.ws.pick', 'padding-left'), [nameAt], 'what is picked under the name box starts where the name does');
  assert.strictEqual(px('.ws.more', 'padding-left')[0] + px('.desc', 'margin-left')[0], nameAt, 'and how many more there are');
  assert.strictEqual(px('.hint', 'margin')[3], iconAt + 2, 'a hint under the name box, its edge under the folder');
  // (a workspace's own Delete… box is in its tab now; a row's sets its edge under the row's icon, DELETE BOX PAGE)
  // Workspaces and GitHub, with no arrow, start at the search box's edge (Sean, 2026-12-28: "workspaces and github lines
  // can be aligned to left, right?", note 511)
  const box = px('#file-search', 'padding');   // its left side is the fourth value, else the second, else the only one
  assert.deepStrictEqual(px('.sec', 'padding-left'), [box[3] ?? box[1] ?? box[0]], 'a heading starts where the search box does');
  assert.ok(/\n  \.wsec \{ padding-left: 0; \}/.test(h), 'one with an arrow, Needs you or Review requests, has it further left still');
  console.log('COMPACT ROWS OK');
}

{
  const map = { count: 4, files: { 'README.md': { letter: 'M', colour: 'modified', tip: 'Modified' }, 'newdir/x.log': { letter: '', colour: 'ignored', tip: '' } },
    under: { newdir: { letter: 'U', colour: 'untracked', tip: 'Untracked' }, node_modules: { letter: '', colour: 'ignored', tip: '' }, '.worktrees': { letter: '', colour: 'ignored', tip: '' } },
    folders: { '': 'modified', docs: 'untracked' }, submodules: { 'lib/sub': false, 'lib/dirty': true } };
  const D = (rel, isDir, o) => P.decoOf(map, { root: '/r', rel, ...o }, isDir);
  const DOT = (colour) => ({ colour, letter: '', tip: 'Contains emphasized items', dot: true });
  assert.deepStrictEqual(D('README.md', false), { colour: 'modified', letter: 'M', tip: 'Modified', dot: false });
  assert.deepStrictEqual([D('', true), D('docs', true), D('newdir', true), D('newdir/sub', true)], [DOT('modified'), DOT('untracked'), DOT('untracked'), DOT('untracked')]);
  assert.deepStrictEqual(D('newdir/a.txt', false), { colour: 'untracked', letter: 'U', tip: 'Untracked', dot: false });
  const GREY = { colour: 'ignored', letter: '', tip: '', dot: false };
  assert.deepStrictEqual([D('newdir/x.log', false), D('node_modules', true), D('node_modules/p/i.js', false), D('.worktrees', true)], [GREY, GREY, GREY, GREY]);
  assert.strictEqual(D('src/a.js', false), null);
  assert.deepStrictEqual([D('lib/sub', true), D('lib/dirty', true)], [{ colour: 'submodule', letter: 'S', tip: 'Submodule', dot: false }, DOT('submodule')]);
  const inner = { count: 1, files: {}, under: {}, folders: { '': 'added' }, submodules: {} };
  const wt = { root: '/r/.worktrees/wt', rel: '', outer: { root: '/r', rel: '.worktrees/wt' } };
  assert.deepStrictEqual(P.decoOf(inner, wt, true, map), DOT('added'), "its own colours, not the outer's grey");
  assert.strictEqual(P.decoOf(undefined, wt, true, map), null);
  assert.deepStrictEqual(P.decoOf(inner, { root: '/r/lib/sub', rel: '', outer: { root: '/r', rel: 'lib/sub' } }, true, map).letter, 'S');
  // names that Object.prototype has are not decorations
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.strictEqual(D(name, false), null, name);
    assert.strictEqual(D(name, true), null, name);
    assert.strictEqual(D(`src/${name}`, true), null, name);
  }

  const file = { id: 'w:/git/f:a', label: 'a.js', hasChildren: false, contextValue: 'ws-file', icon: { id: 'file' } };
  const on = { git: { colors: true, badges: true } };
  const M = { colour: 'modified', letter: 'M', tip: 'Modified', dot: false };
  const rowCls = (html) => html.match(/^<div class="([^"]*)"/)[1].split(' ');
  const m = P.rowHtml(file, 0, { deco: M }, on);
  assert.ok(rowCls(m).includes('git-modified'));
  assert.ok(m.endsWith('<span class="gbadge git-modified" title="Modified">M</span></div>'), m);
  assert.ok(m.indexOf('class="acts"') > 0 && m.indexOf('class="acts"') < m.indexOf('class="gbadge'));
  const noColors = P.rowHtml(file, 0, { deco: M }, { git: { colors: false, badges: true } });
  assert.ok(!rowCls(noColors).includes('git-modified') && noColors.includes('<span class="gbadge git-modified"'));
  assert.ok(!P.rowHtml(file, 0, { deco: M }, { git: { colors: true, badges: false } }).includes('gbadge'));
  for (const bad of [P.rowHtml(file, 0, { deco: M }, { git: null }), P.rowHtml(file, 0, { deco: M, renaming: { typed: 'a.js' } }, on)]) {
    assert.ok(!bad.includes('git-modified') && !bad.includes('gbadge'));
  }
  const dot = P.rowHtml(file, 0, { deco: { colour: 'untracked', letter: '', tip: 'Contains emphasized items', dot: true } }, on);
  assert.ok(dot.includes(`<span class="gbadge git-untracked dot" title="Contains emphasized items">${P.ICONS.dot}</span>`), dot);
  assert.ok(P.ICONS.dot.includes('<circle cx="8" cy="8" r="4" fill="currentColor"/>'));
  const grey = P.rowHtml(file, 0, { deco: { colour: 'ignored', letter: '', tip: '', dot: false } }, on);
  assert.ok(rowCls(grey).includes('git-ignored') && !grey.includes('gbadge'));

  const o = (id, hasChildren = true) => ({ id, hasChildren });
  // each open row shown has its rows in (d1's and a's are none)
  const kids = new Map([['o1', [o('o1/r1'), o('o1/r2')]], ['o1/r1', [o('o1/r1/d1')]], ['o1/r1/d1', []], ['o2', [o('o2/r3')]],
    ['w:/git', [o('w:/git/d:a')]], ['w:/git/d:a', []]]);
  const open = new Set(['o1', 'o1/r1', 'o1/r1/d1', 'o2/r3', 'w:/git', 'w:/git/d:a']);
  assert.deepStrictEqual(P.openIdsOf([o('o1'), o('o2')], kids, open, ['w:/git', 'w:/x']), ['o1', 'o1/r1', 'o1/r1/d1', 'w:/git', 'w:/git/d:a']);
  // note 510: none while an open row shown has no rows yet (being listed, as after a reset until each is in again), so
  // the sidebar keeps the rows it was told are open, and their watch; a closed row, or one not shown, holds nothing up
  const owners = [o('o1'), o('o2')], without = (id) => new Map([...kids].filter(([k]) => k !== id));
  assert.strictEqual(P.openIdsOf([...owners, o('o3')], kids, new Set([...open, 'o3']), ['w:/git']), null, 'an open root');
  assert.strictEqual(P.openIdsOf(owners, without('o1/r1/d1'), open, ['w:/git']), null, 'an open row two levels down');
  assert.strictEqual(P.openIdsOf(owners, without('w:/git'), open, ['w:/git']), null, "an open workspace's line");
  assert.strictEqual(P.openIdsOf(owners, without('w:/git/d:a'), open, ['w:/git']), null, 'an open row in a workspace');
  const closed = new Set([...open].filter((id) => id !== 'o1/r1/d1'));
  assert.deepStrictEqual(P.openIdsOf(owners, without('o1/r1/d1'), closed, ['w:/git']), ['o1', 'o1/r1', 'w:/git', 'w:/git/d:a'], 'closed');
  const leaf = o('leaf', false);
  assert.deepStrictEqual(P.openIdsOf([o('o1'), leaf], kids, new Set([...open, 'leaf']), []), ['leaf', 'o1', 'o1/r1', 'o1/r1/d1'], 'a leaf');
  // a workspace's line missing now, or no longer listed, leaves the rows asked for and those loading: its rows were
  // refused, so once its folder is back, opening it asks for them again, and doesn't hold up the report for ever
  const W = (p, missing = false) => ({ path: p, label: p, missing, deletable: !missing });
  const asked = new Set(['w:/a', 'w:/b', 'w:/c', 'w:/c/d:x', 'o1']), loading = new Set(['w:/a', 'w:/b', 'w:/c']);
  P.dropGone([asked, loading], [W('/a'), W('/b'), W('/c')], [W('/a', true), W('/c')]);
  assert.deepStrictEqual([[...asked], [...loading]], [['w:/c', 'w:/c/d:x', 'o1'], ['w:/c']]);

  const css = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' });
  assert.ok(css.includes('--vscode-gitDecoration-stageModifiedResourceForeground') && css.includes('.row:hover .acts ~ .gbadge'));
  // a selected row in the focused tree takes the selection's colour, its name and its letter or dot, as the Explorer's
  // does; unfocused, the git colour stays, as VS Code's. Only the GitHub tree takes the focus: the Workspaces' rows
  // and the pinned rows draw only an unfocused selection
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, sel, body]) => ({ sels: sel.split(',').map((s) => s.trim()), body }));
  const colourOf = (sel) => rules.filter((r) => r.sels.includes(sel))
    .map((r) => (/(?:^|;)\s*color:\s*([^;]+)/.exec(r.body) || [])[1]).filter(Boolean).map((c) => c.trim()).at(-1);
  const focused = ['#tree:focus .row.selected > .label', '#tree:focus .row.selected > .gbadge'];
  assert.deepStrictEqual(focused.map(colourOf), ['inherit', 'inherit'], 'focused: the selection\'s colour');
  const unfocused = ['.row.selected > .label', '.row.selected > .gbadge'];
  assert.deepStrictEqual(unfocused.map(colourOf), [undefined, undefined], 'unfocused: the git colour stays');
  console.log('GIT COLOURS PAGE OK');
}

// note 510: the colours are drawn at most once a frame, so many answers at once (a listing's, the view shown again)
// draw the rows once; a draw that runs first (rows that came, say) has the colours too, and the one put off is
// dropped; where no frame comes (none in the page, or none while the webview is hidden) a timer draws, so they show
{
  // frames and timers that come when the test says
  const clock = () => {
    const c = { frames: new Map(), timers: new Map(), n: 0 };
    return Object.assign(c, {
      frame: (fn) => { c.frames.set(++c.n, fn); return c.n; }, cancelFrame: (id) => { c.frames.delete(id); },
      later: (fn) => { c.timers.set(++c.n, fn); return c.n; }, cancelLater: (id) => { c.timers.delete(id); },
      nextFrame: () => { const fns = [...c.frames.values()]; c.frames.clear(); for (const fn of fns) fn(); },
      timeout: () => { const fns = [...c.timers.values()]; c.timers.clear(); for (const fn of fns) fn(); },
    });
  };
  let draws = 0, c = clock();
  let d = P.frameDraw(() => { draws++; }, c);
  for (let i = 0; i < 101; i++) d.ask();
  assert.strictEqual(draws, 0, 'not before the frame');
  c.nextFrame();
  assert.strictEqual(draws, 1, 'a hundred and one answers: one draw');
  c.timeout();
  assert.strictEqual(draws, 1, 'its timer let go');
  d.ask(); c.nextFrame();
  assert.strictEqual(draws, 2, 'an answer after it: the next frame draws again');
  d.ask(); d.drawn(); c.nextFrame(); c.timeout();
  assert.strictEqual(draws, 2, 'a draw that ran first: the one put off is dropped');
  // no frame comes, as in a hidden webview: the timer draws, once, and the frame, if it comes after, draws nothing
  d.ask(); d.ask(); c.timeout();
  assert.strictEqual(draws, 3);
  c.nextFrame();
  assert.strictEqual(draws, 3);
  // a page with no frames at all: the timer draws, once for many answers
  c = clock(); draws = 0;
  d = P.frameDraw(() => { draws++; }, { ...c, frame: null });
  d.ask(); d.ask(); c.timeout();
  assert.strictEqual(draws, 1);
  console.log('GIT COLOURS ONCE A FRAME OK');
}

// a finger can't hover (Sean, 2026-12-13, on a tablet: "the unpin icon on the workspaces repo in the repos sidebar cannot
// work on a tablet as they show up only when the mouse is hovered over"): on a screen that can't hover, whatever a hover
// shows is always there; the selected row shows its buttons, as VS Code's own trees do; and the right-click menu (a long
// press, where the browser makes it one) has what the buttons do: Remove from List on a workspace's line, a row's pin on
// its row (note 510)
{
  const css = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' })
    .match(/<style[^>]*>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
  // the rules in order, an @media's with its rules in it
  const parse = (text) => {
    const out = [];
    for (let i = 0; ;) {
      const open = text.indexOf('{', i);
      if (open < 0) return out;
      let depth = 1, j = open + 1;
      for (; depth && j < text.length; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, j - 1);
      out.push(head.startsWith('@') ? { at: head, rules: head.startsWith('@media') ? parse(body) : [] } : { sels: head.split(',').map((s) => s.trim()), body });
      i = j;
    }
  };
  const decls = (body) => Object.fromEntries(body.split(';').map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(([k, v]) => k && v));
  const all = parse(css);
  const top = all.filter((r) => r.sels);
  const touch = all.findIndex((r) => r.at && /^@media\s*\(hover:\s*none\)$/.test(r.at));
  assert.ok(touch >= 0, 'an @media (hover: none)');
  // a hover's colours are only a hover's; anything else it does (shows a button, makes room for one) is what a finger misses
  const LOOKS = new Set(['background', 'color', 'text-decoration', 'outline', 'border-color', 'cursor']);
  const does = top.filter((r) => r.sels.some((s) => s.includes(':hover')) && Object.keys(decls(r.body)).some((p) => !LOOKS.has(p)));
  // the one thing a hover hides, a changed repo's dot, for the button that takes its place (below)
  const hides = does.filter((r) => decls(r.body).visibility === 'hidden'), shows = does.filter((r) => !hides.includes(r));
  assert.deepStrictEqual(hides.map((r) => r.sels), [['.row:hover .branch ~ .gbadge']], 'what a hover hides');
  assert.deepStrictEqual(shows.flatMap((r) => r.sels.filter((s) => s.includes(':hover'))).sort(),
    ['.row:hover .acts', '.row:hover .acts ~ .gbadge', '.row:hover .branch ~ .acts', '.rowchat-on .wrow:hover .rowchat', '.wrow:hover .wclear', '.ws:hover .acts', '.ws:hover .lead .act'], 'what a hover shows');
  for (const r of shows) {
    assert.ok(all.indexOf(r) < touch, 'after what it overrides');
    for (const s of r.sels.filter((x) => x.includes(':hover'))) {
      const twin = s.replace(/:hover/g, ''), got = all[touch].rules.filter((t) => t.sels.includes(twin)).map((t) => decls(t.body));
      for (const [p, v] of Object.entries(decls(r.body))) if (!LOOKS.has(p)) assert.ok(got.some((d) => d[p] === v), `${twin} { ${p}: ${v} } where nothing hovers`);
    }
  }
  // the selected row's buttons, and the room its letter or dot makes for them
  const on = (sel) => top.filter((r) => r.sels.includes(sel)).map((r) => decls(r.body));
  assert.ok(on('.row.selected .acts').some((d) => d.display === 'inline-flex'), 'the selected row shows its buttons');
  assert.ok(on('.row.selected .acts ~ .gbadge').some((d) => d['margin-left'] === '0'), 'its letter after them');
  // the ✓ of a row of Needs you (note 512): only where the row is pointed at or has the focus
  assert.ok(on('.act.wclear').some((d) => d.display === 'none'));
  for (const sel of ['.wrow:hover .wclear', '.wrow:focus-within .wclear']) assert.ok(on(sel).some((d) => d.display === 'inline-flex'), sel);
  // a pinned parent (sticky scroll) still shows none, and so its letter or dot stays at the row's end, selected, hovered
  // or touched: its rule outweighs the ones that make room for the buttons
  assert.ok(on('#sticky .acts').some((d) => d.display === 'none !important'));
  assert.ok(on('#sticky .acts ~ .gbadge').some((d) => d['margin-left'] === 'auto'), 'a pinned row\'s letter at its end');

  // a row with a branch (2026-12-22): its ▾ stays where it is when the pointer comes for it, so its one button keeps its
  // place at the end while hidden, and a changed repo's dot stands in that place until the button shows there. Read as the
  // browser does, by the rules that win: the most specific, then the last
  {
    const names = (compound) => compound.match(/[.#:]?[\w-]+|\[[^\]]*\]|[^\s\w]/g) || [];
    const weigh = (sel) => names(sel.replace(/\s*[~+>]\s*/g, ' ')).reduce((n, t) => n + (t[0] === '#' ? 10000 : '.:['.includes(t[0]) ? 100 : 1), 0);
    const fits = (steps, el) => {   // steps: the selector's compounds, with ~ between siblings; el: { is, before, up }
      if (!names(steps.at(-1)).every((n) => el.is.includes(n))) return false;
      if (steps.length === 1) return true;
      if (steps.at(-2) === '~') return el.before.some((b) => fits(steps.slice(0, -2), b));
      for (let a = el.up; a; a = a.up) if (fits(steps.slice(0, -1), a)) return true;
      return false;
    };
    const styleOf = (el, finger) => {
      const won = {};
      for (const r of all.flatMap((x) => (x.sels ? [x] : finger && x === all[touch] ? x.rules : []))) {
        for (const sel of r.sels.filter((s) => fits(s.replace(/\s*~\s*/g, ' ~ ').split(/\s+/), el))) {
          for (const [p, v] of Object.entries(decls(r.body))) {
            const weight = weigh(sel) + (v.includes('!important') ? 1e9 : 0);
            if (!won[p] || weight >= won[p].weight) won[p] = { v: v.replace(/\s*!important/, ''), weight };
          }
        }
      }
      return (p) => (won[p] || {}).v;
    };
    /** What is at a row's end: its button (shown, hidden in its place, or gone), and its dot (in that place or beside it). */
    const end = (state, { branch = true, finger = false, pinned = false } = {}) => {
      const up = { is: ['.row', ...state], before: [], up: pinned ? { is: ['#sticky'], before: [], up: null } : null };
      const el = (is, before) => ({ is: [is], before, up });
      const first = branch ? [el('.branch', [])] : [], acts = el('.acts', first);
      const a = styleOf(acts, finger), d = styleOf(el('.gbadge', [...first, acts]), finger);
      return [a('display') === 'none' ? 'no button' : a('visibility') === 'hidden' ? 'its place' : 'button',
        d('visibility') === 'hidden' ? 'no dot' : { '-22px': 'dot in the place', 0: 'dot beside', auto: 'dot at the end' }[d('margin-left')]];
    };
    assert.deepStrictEqual(end([]), ['its place', 'dot in the place']);
    assert.deepStrictEqual(end([':hover']), ['button', 'no dot'], 'pointed at: the button where the dot was');
    // where the button is not only a hover's, the two are side by side: the selected row, and a screen that can't hover
    for (const s of [['.selected'], ['.selected', ':hover']]) assert.deepStrictEqual(end(s), ['button', 'dot beside'], s.join(' '));
    for (const s of [[], [':hover'], ['.selected'], ['.selected', ':hover']]) assert.deepStrictEqual(end(s, { finger: true }), ['button', 'dot beside'], 'a finger, ' + s.join(' '));
    // pinned over the tree it has no button, and its place is kept, so its name and branch stand as on the row below
    for (const finger of [false, true]) for (const s of [[], [':hover'], ['.selected']]) assert.deepStrictEqual(end(s, { pinned: true, finger }), ['its place', 'dot in the place'], 'pinned, ' + s.join(' '));
    // a row with no branch is as it was
    assert.deepStrictEqual([end([], { branch: false }), end([':hover'], { branch: false }), end(['.selected'], { branch: false }), end([], { branch: false, finger: true }), end([':hover'], { branch: false, pinned: true })],
      [['no button', 'dot at the end'], ['button', 'dot beside'], ['button', 'dot beside'], ['button', 'dot beside'], ['no button', 'dot at the end']]);
    // the place, the button's 20 px and 2 before it, is as wide with the dot in it
    const place = (sel) => Object.assign({}, ...on(sel));
    assert.strictEqual(place('.row .branch ~ .acts')['padding-left'], '2px');
    const inPlace = place('.row .branch ~ .acts ~ .gbadge');
    assert.deepStrictEqual([inPlace['margin-left'], inPlace['min-width'], inPlace['box-sizing'], inPlace['padding-left'], inPlace['justify-content']], ['-22px', '22px', 'border-box', '0', 'flex-end']);
  }

  // a long press: a row with a pin says which, so its menu has that pin; a row with none says nothing
  const ctxOf = (html) => JSON.parse(unattr(html.match(/data-vscode-context='([^']*)'/)[1]));
  const row = (id, contextValue) => ctxOf(P.rowHtml({ id, label: 'perch', hasChildren: true, contextValue }, 1, {}));
  assert.strictEqual(row('o:seanahn/all/r:seanahn/perch', 'repo-remote').gannetPin, 'add', 'in All repos: Add to Recent');
  assert.strictEqual(row('o:seanahn/r:seanahn/perch', 'repo-local').gannetPin, 'remove', 'in Recent: Remove from Recent');
  assert.strictEqual(row('o:seanahn/r:seanahn/perch/c:0', 'checkout-local').gannetPin, 'remove', 'a copy row: its repo row\'s place');
  assert.strictEqual(row('o:seanahn/all/r:seanahn/perch/c:0', 'checkout-local-foreign').gannetPin, 'add');
  for (const [id, cv] of [['o:seanahn/r:seanahn/perch', 'repo-multi'], ['o:seanahn', 'owner'], ['o:seanahn/all', 'group-all'], ['w:/git/d:src', 'ws-dir']]) {
    assert.ok(!('gannetPin' in row(id, cv)), cv);
  }
  // a copy's row says what it is to the window, so that its menu has Add to Window, or Remove from Window, or neither
  for (const windowPlace of ['first', 'more', '', undefined]) {
    const ctx = ctxOf(P.rowHtml({ id: 'o:seanahn/r:seanahn/perch', label: 'perch', hasChildren: true, contextValue: 'repo-local', windowPlace }, 1, {}));
    assert.deepStrictEqual([ctx.gannetWindow, 'gannetWindow' in ctx], [windowPlace || undefined, !!windowPlace]);
  }
  // each row's pin button and its menu agree, where the row has the button (a repo with a copy here has the menu's alone)
  for (const [id, cv] of [['o:seanahn/all/r:seanahn/perch', 'repo-remote'], ['o:seanahn/r:seanahn/perch', 'repo-remote'], ['o:seanahn/r:seanahn/perch/c:0', 'checkout-local']]) {
    const h = P.rowHtml({ id, label: 'perch', hasChildren: true, contextValue: cv }, 1, {});
    assert.strictEqual(ctxOf(h).gannetPin, h.includes('data-act="addRecent"') ? 'add' : h.includes('data-act="removeRecent"') ? 'remove' : undefined, id);
  }
  // a workspace's line, missing or not, names its directory; Add Workspace… has no menu
  const lines = P.workspacesHtml([{ path: "/git/it's", label: '/git', missing: false, deletable: true }, { path: '/old', label: '~/old', missing: true }]).split('<div class="ws').slice(1);
  assert.deepStrictEqual(lines.filter((l) => l.includes('data-path=')).map(ctxOf), [
    { webviewSection: 'workspace', path: "/git/it's", preventDefaultContextMenuItems: true },
    { webviewSection: 'workspace', path: '/old', preventDefaultContextMenuItems: true }]);
  assert.ok(!lines.find((l) => l.startsWith(' add')).includes('data-vscode-context'));
  console.log('TOUCH BUTTONS OK');
}

// the side bar dragged closed (note 101, 2026-12-20): narrowWatch tells the host when the view is at the
// side bar's minimum width, at load and as it changes, so it can tell a drag that shut the side bar from Ctrl+B
{
  const win = (w) => { const o = { innerWidth: w, fns: [], addEventListener: (t, fn) => { if (t === 'resize') o.fns.push(fn); } }; o.resize = (nw) => { o.innerWidth = nw; o.fns.forEach((f) => f()); }; return o; };
  const posted = [], w = win(1024);
  P.narrowWatch(w, (m) => posted.push(m));
  assert.deepStrictEqual(posted, [], 'wide at load: nothing to say');
  w.resize(170); w.resize(172);
  assert.deepStrictEqual(posted, [{ type: 'sideBarNarrow', narrow: true }], 'at the minimum, said once');
  w.resize(0);
  assert.strictEqual(posted.length, 1, 'hidden is no width');
  w.resize(300);
  assert.deepStrictEqual(posted.at(-1), { type: 'sideBarNarrow', narrow: false }, 'wide again');
  w.resize(0);
  assert.strictEqual(posted.length, 2, 'hidden from wide, as Ctrl+B does: nothing said');
  const atLoad = []; P.narrowWatch(win(176), (m) => atLoad.push(m));
  assert.deepStrictEqual(atLoad, [{ type: 'sideBarNarrow', narrow: true }], 'at the minimum when loaded: said at once');
  console.log('NARROW WATCH OK');
}
