'use strict';
// The repos in the sidebar's lists (note 253, "The lists in the sidebar", src/repoTree.js): the words of a node and of
// a row, each line of the table under "What is grey", and the nodes, for the chat in front. On plain objects: no disk.
// a run that stops before it prints 'REPOTREE OK' fails
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-tree-home-'));
const assert = require('assert');
const path = require('path');
const { OWN, namesOf } = require('../src/repoSkills');
const { about, isOld, ownSkills, treeOf } = require('../src/repoTree');

const KINDS = { skill: 'skills', command: 'commands', agent: 'agents' };
const LISTS = Object.values(KINDS);
/** An item as readItems gives it: `kind` and `name`, and what differs from one that says nothing. */
const item = (kind, name, more = {}) => ({ kind, name, short: '', description: '', when: '', typed: false, left: [], why: '', ...more });
const skills = (...names) => names.map((name) => item('skill', name));
/** A repo as the host's judge gives it, each item with the file that it would be in. */
function repo(at, items, more = {}) {
  const fileOf = ({ kind, name }) => `${at}/.claude/${KINDS[kind]}/${kind === 'skill' ? `${name}/SKILL` : name.replaceAll(':', '/')}.md`;
  return { path: at, real: at, name: path.basename(at), workspace: path.dirname(at), given: true, on: true, why: '', other: '',
    items: items.map((it) => ({ file: fileOf(it), ...it })), ...more };
}
const OFF = { on: false, why: 'off' }, READ = { why: 'read' }, copyOf = (other) => ({ on: false, why: 'copy', other });
/** The rows of the lists as the page gets them. A skill is `name` or `folder=name`, where its file gives it another. */
const row = (source, name, file, more) => ({ name, source, description: '', file, ...more });
const inSkills = (source, at, ...names) => names.map((said) => { const [folder, name = folder] = said.split('='); return row(source, name, `${at}/skills/${folder}/SKILL.md`, { files: ['SKILL.md'] }); });
const inFiles = (source, at, kind, ...names) => names.map((name) => row(source, (kind === 'commands' ? '/' : '') + name, `${at}/${kind}/${name}.md`));
const HOME = '/home/kim/.claude', NONE = { skills: [], commands: [], agents: [] };
const yours = (o) => ({ skills: inSkills('yours', HOME, ...(o.skills ?? [])), commands: inFiles('yours', HOME, 'commands', ...(o.commands ?? [])), agents: inFiles('yours', HOME, 'agents', ...(o.agents ?? [])) });
const own = (o, at = '/git/tools/.claude', source = 'this folder') => ({ skills: inSkills(source, at, ...(o.skills ?? [])), commands: inFiles(source, at, 'commands', ...(o.commands ?? [])), agents: inFiles(source, at, 'agents', ...(o.agents ?? [])) });
const both = (...all) => Object.fromEntries(LISTS.map((k) => [k, all.flatMap((lists) => lists[k])]));

const view = (o) => treeOf({ repos: [], names: namesOf(o.repos ?? []), agentsNow: {}, here: '/works', given: null, lists: NONE, off: new Set(), ...o });
const node = (o, name = 'widgets') => view(o).nodes.find((n) => n.name === name);
const hoverOf = (n) => n.hover.split('\n');
/** What is grey of one repo or more, by its place in it or its name: with its reason. */
const greyIn = (n) => Object.fromEntries(LISTS.flatMap((k) => n.rows[k]).filter((r) => r.grey).map((r) => [r.name, r.hover]));

// ---- tokens: rounded, as nobody can count them exactly
assert.deepStrictEqual([15400, 999, 57, 3].map(about), ['15k tokens', '1k tokens', '60 tokens', '10 tokens']);
assert.deepStrictEqual([0, 0.25, 14, 15, 994, 995, 1499, 1500].map(about), ['', '10 tokens', '10 tokens', '20 tokens', '990 tokens', '1k tokens', '1k tokens', '2k tokens']);

// ---- a repo's node: a count and the tokens in Skills, the count alone in the others, and nothing without a row
{
  const MANY = [...Array(99).keys()].map((i) => item('skill', `s${10 + i}`, { description: 'x'.repeat(619) }));
  const items = [...MANY, item('command', 'ship', { description: 'x'.repeat(16) }), item('agent', 'reviewer', { description: 'x'.repeat(12) })];
  const n = node({ repos: [repo('/git/widgets', items)] });
  assert.deepStrictEqual({ ...n, rows: LISTS.map((k) => n.rows[k].length) }, {
    id: '/git/widgets', at: '/git/widgets', name: 'widgets', what: 'words', on: true, grey: false,
    hover: '/git/widgets\nOff leaves out 99 skills, 1 command and 1 sub-agent.\nAbout 15,400 tokens in each chat.',
    says: { skills: '99 · 15k tokens', commands: '1', agents: '1', servers: '' }, rows: [99, 1, 1],
  });
  const said = (...its) => { const it = node({ repos: [repo('/git/widgets', its)] }); return [...LISTS.map((k) => it.says[k]), ...hoverOf(it).slice(1)]; };
  // each kind that there is, and no other
  assert.deepStrictEqual(said(...skills('a', 'b')), ['2 · 10 tokens', '', '', 'Off leaves out 2 skills.', 'About 10 tokens in each chat.']);
  assert.deepStrictEqual(said(item('command', 'ship'), item('agent', 'a'), item('agent', 'b')), ['', '1', '2', 'Off leaves out 1 command and 2 sub-agents.', 'About 10 tokens in each chat.']);
  // what is counted of each: both names, the description and when it is used, at most 1,536 characters. The commands
  // and the sub-agents count on hover alone
  const long = (n, more) => item('skill', 'four', { short: 'also', description: 'x'.repeat(n), when: 'x'.repeat(n), ...more });
  assert.deepStrictEqual(said(long(196)), ['1 · 100 tokens', '', '', 'Off leaves out 1 skill.', 'About 100 tokens in each chat.']);
  assert.deepStrictEqual(said(long(5000), item('skill', 'more', { description: 'x'.repeat(5000) }))[0], '2 · 770 tokens');
  const kinds = ['skill', 'command', 'agent'].map((kind, i) => item(kind, `its${i}`, { description: 'x'.repeat(1196), when: 'x'.repeat(200) }));
  assert.deepStrictEqual(said(...kinds), ['1 · 350 tokens', '1', '1', 'Off leaves out 1 skill, 1 command and 1 sub-agent.', 'About 1,100 tokens in each chat.']);
  // one that only you start costs none, nor one that isn't taken, which no switch brings either; each is a row
  const typed = item('skill', 'ship', { typed: true }), refused = item('skill', 'open', { why: 'its top has no end' });
  assert.deepStrictEqual(said(long(196), typed, refused), ['3 · 100 tokens', '', '', 'Off leaves out 2 skills.', 'About 100 tokens in each chat.']);
  assert.deepStrictEqual(said(typed), ['1', '', '', 'Off leaves out 1 skill.']);
  assert.deepStrictEqual(said(refused), ['1', '', '']);
}

// ---- why a repo is off: before the count, and on hover. One that you switched off yourself says no reason
{
  const server = repo('/git/server', skills('review')), its = [...skills('a', 'b'), item('command', 'ship'), item('skill', 'open', { why: 'its top has no end' })];
  const said = (more, others = [server]) => { const n = node({ repos: [...others, repo('/git/server-old', its, more)] }, 'server-old'); return [n.on, n.grey, n.says.skills, n.says.commands, ...hoverOf(n)]; };
  const BRINGS = 'On brings in 2 skills and 1 command.';
  assert.deepStrictEqual(said(copyOf('/git/server')), [false, true, 'another copy of server · 3', 'another copy of server · 1', '/git/server-old', 'Off, as chats have another copy of this repo: /git/server.', BRINGS]);
  assert.deepStrictEqual(said(OFF), [false, true, '3', '1', '/git/server-old', BRINGS]);
  // the switch would bring nothing while Read is off, whichever way it stands
  for (const on of [true, false]) assert.deepStrictEqual(said({ ...READ, on }), [on, true, 'Read is off · 3', 'Read is off · 1', '/git/server-old', 'Not loaded: Read files and search them is off for it in Permissions.']);
  // while Permissions couldn't be asked: not grey, and no word of a reason
  assert.deepStrictEqual(said({ why: 'unknown' }), [true, false, '3', '1', '/git/server-old']);
  // by the name that its node has, or its folder's where it has none: the chat's own copy, in no workspace
  assert.strictEqual(said(copyOf('/git/server'), [server, repo('/work/server', skills('x'))])[2], 'another copy of git/server · 3');
  assert.strictEqual(said(copyOf('/tmp/server'), [])[2], 'another copy of server · 3');
  // its rows are all grey, with no reason of their own but why a file isn't taken
  for (const more of [OFF, READ, copyOf('/git/server'), { why: 'unknown' }])
    assert.deepStrictEqual(greyIn(node({ repos: [server, repo('/git/widgets', its, more)], off: new Set(['a']) })), { a: '', b: '', '/ship': '', open: 'its top has no end' }, more.why);
}

// ---- how the chat in front differs, where it can't take something before its next start
{
  const its = [...skills('a'), item('command', 'ship'), item('agent', 'reviewer')], at = '/git/widgets', AGAIN = 'Close the chat and open it again from Sessions to have it so now.';
  const NEXT = "from this chat's next start", STILL = 'still in this chat';
  /** For a chat that was given the repo with the sub-agents `was`, or without it: false; `now` would a start give. */
  const said = (was, now, more, items = its) => {
    const given = was === null ? null : { reals: was === false ? ['/git/other'] : [at], agentsOf: was === false ? { '/git/other': 'x' } : { [at]: was } };
    const n = node({ repos: [repo(at, items, more)], given, agentsNow: { [at]: now } });
    return [...LISTS.map((k) => n.says[k]), hoverOf(n).at(-1) === AGAIN];
  };
  assert.deepStrictEqual(said('set', 'set'), ['1 · 10 tokens', '1', '1', false]);
  assert.deepStrictEqual(said(null, 'set'), ['1 · 10 tokens', '1', '1', false], 'no process, Codex, or a chat of another window');
  assert.deepStrictEqual(said(false, 'set'), [`${NEXT} · 1 · 10 tokens`, `${NEXT} · 1`, `${NEXT} · 1`, true], 'cloned since');
  assert.deepStrictEqual(said('set', 'other'), ['1 · 10 tokens', '1', `${NEXT} · 1`, true]);
  assert.deepStrictEqual(said('', 'set'), ['1 · 10 tokens', '1', `${NEXT} · 1`, true]);
  // off: Claude Code keeps the sub-agents it was started with. In Agents that goes before the reason, elsewhere it
  // isn't said
  assert.deepStrictEqual(said('set', '', OFF), ['1', '1', `${STILL} · 1`, true]);
  assert.deepStrictEqual(said('set', '', READ), ['Read is off · 1', 'Read is off · 1', `${STILL} · 1`, true]);
  assert.deepStrictEqual(said('', '', READ), ['Read is off · 1', 'Read is off · 1', 'Read is off · 1', false]);
  // one that is off and that the chat wasn't given: nothing of it is there
  assert.deepStrictEqual(said(false, '', OFF), ['1', '1', '1', false]);
  // no word without a row to stand on, and then no line on hover either
  assert.deepStrictEqual(said('set', '', {}, skills('a')), ['1 · 10 tokens', '', '', false]);
}

// ---- a row: by the name that its file gives it, as the lists have it; what it says at its end, and on hover
{
  const items = [
    item('skill', 'acme-server-review', { short: 'review', description: 'Reviews\n  a change.', left: ['hooks', 'allowed-tools'] }),
    item('skill', 'canvas', { short: 'zebra', typed: true, description: 'Draws.' }), item('skill', 'Batch', { left: ['permissionMode'] }),
    item('skill', 'code-review', { typed: true, left: ['hooks', 'allowed-tools', 'mcpServers'] }), item('command', 'init'), item('command', 'git:sync', { typed: true }), item('agent', 'Plan'),
    item('agent', 'code-review'),      // a skill's name takes nothing from a sub-agent
  ];
  const at = repo('/git/widgets', items), { rows } = node({ repos: [at] }), of = (i, more) => ({ name: items[i].name, description: '', file: at.items[i].file, end: '', grey: false, hover: '', ...more });
  const TYPED = 'only when you type it', INSTEAD = "instead of Claude Code's own";
  assert.deepStrictEqual(rows, {
    skills: [of(2, { hover: 'Without its permission mode here.' }), of(3, { end: INSTEAD, hover: 'Without its hooks, allowed tools and mcp servers here.' }),
      of(0, { name: 'review', description: 'Reviews a change.', hover: 'Reviews a change.\nIn a chat it is /acme-server-review.\nWithout its hooks and allowed tools here.' }),
      of(1, { name: 'zebra', description: 'Draws.', end: TYPED, hover: 'Draws.\nIn a chat it is /canvas.' })],
    commands: [of(5, { name: '/git:sync', end: TYPED }), of(4, { name: '/init', end: INSTEAD })],
    agents: [of(7), of(6)], servers: [],
  });
  // a repo's file may be nearly 1 MB: the page gets no more of its words than Claude is told of a skill. They are cut
  // before anything else is done with them
  const MAX = 1536, long = 'x'.repeat(999000), of1 = (more) => node({ repos: [repo('/git/widgets', [item('skill', 'a', more)])] }).rows.skills[0];
  const cut = of1({ short: long, description: long, left: [long] }), sizes = (...texts) => texts.map((text) => text.length);
  assert.deepStrictEqual(sizes(cut.name, cut.description, ...cut.hover.split('\n')), [MAX, MAX, ...sizes(long.slice(0, MAX), 'In a chat it is /a.', `Without its ${long.slice(0, MAX)} here.`)]);
  const apart = of1({ short: `b${' '.repeat(MAX)}c`, description: `d${' '.repeat(MAX)}e` });
  assert.deepStrictEqual([apart.name, apart.description], ['b', 'd']);
  // a sign of two halves, as an emoji is, isn't cut in the middle: with half of one in it no message could be sent
  const half = of1({ short: 'x'.repeat(MAX - 1) + '\u{1F600}', description: 'y'.repeat(MAX - 1) + '\u{1F600}' });
  assert.deepStrictEqual([half.name, half.description].map((text) => [text.length, text.at(-1)]), [[MAX, '\uFFFD'], [MAX, '\uFFFD']]);
  // each of Claude Code's own that is a text for it, for a row that is used; `/compact` and its like aren't taken at
  // all
  const ends = (o, more) => Object.fromEntries(LISTS.flatMap((k) => node({ repos: [repo('/git/widgets', more ?? [item('skill', 'init'), item('command', 'run', { typed: true })])], ...o }).rows[k]).map((r) => [r.name, r.end]));
  assert.deepStrictEqual(ends({}), { init: INSTEAD, '/run': INSTEAD });
  assert.deepStrictEqual(ends({ off: new Set(['init', 'run']) }), { init: '', '/run': TYPED });
  assert.deepStrictEqual(ends({}, [...OWN.skills].map((name) => item('skill', name))), Object.fromEntries([...OWN.skills].map((name) => [name, INSTEAD])));
}

// ---- what is grey: a repo's command, by the first of these that holds. Its skills and its sub-agents never are
{
  const [server, widgets, tools] = ['server', 'widgets', 'tools'].map((name) => (...items) => repo(`/git/${name}`, items));
  const ship = item('command', 'ship'), skill = item('skill', 'ship'), agent = item('agent', 'ship');
  const SKILL = 'The skill of that name is used.', YOURS = 'Yours is used.', HERE = "This folder's is used here.", OTHER = 'That of /git/server is used.';
  const why = (o) => greyIn(node({ repos: [server(), widgets(ship)], ...o }))['/ship'];
  assert.strictEqual(why({}), undefined);
  assert.strictEqual(why({ lists: yours({ skills: ['ship'], commands: ['ship'] }) }), SKILL);
  assert.strictEqual(why({ lists: own({ skills: ['ship'] }) }), SKILL);
  for (const repos of [[server(skill), widgets(ship)], [server(), widgets(ship), tools(skill)], [widgets(ship, skill)]]) assert.strictEqual(why({ repos }), SKILL);
  assert.strictEqual(why({ lists: both(yours({ commands: ['ship'] }), own({ commands: ['ship'] })) }), YOURS);
  assert.strictEqual(why({ repos: [server(ship), widgets(ship)], lists: own({ commands: ['ship'] }) }), HERE);
  assert.strictEqual(why({ lists: own({ commands: ['ship'] }, '/git/.claude', 'this repository') }), HERE);
  assert.strictEqual(why({ repos: [server(ship), widgets(ship), tools(ship)] }), OTHER);
  assert.deepStrictEqual(greyIn(node({ repos: [server(ship), widgets(ship), tools(ship)] }, 'tools')), { '/ship': OTHER }, 'the first of three');
  assert.deepStrictEqual(greyIn(node({ repos: [server(ship), widgets(ship)] }, 'server')), {}, 'and not the first itself');
  // a command in a folder is another one; and one in a SKILL.md goes by its folder
  for (const [name, reason] of [['git:ship', undefined], ['ship:SKILL', YOURS], ['ship:skill', YOURS]]) assert.strictEqual(why({ lists: yours({ commands: [name] }) }), reason, name);
  // what is out itself takes no other's place: of a repo whose words are out, not taken, switched off by its name
  assert.strictEqual(why({ repos: [repo('/git/server', [ship, skill], OFF), widgets(ship)] }), undefined);
  assert.strictEqual(why({ repos: [repo('/git/server', [ship, skill], { why: 'unknown' }), widgets(ship)] }), undefined);
  assert.strictEqual(why({ repos: [server({ ...ship, why: 'larger than 1 MB' }, { ...skill, why: 'larger than 1 MB' }), widgets(ship)] }), undefined);
  // neither a skill nor a sub-agent is, whoever has one of its name; nor by a command's or a sub-agent's name
  const all = both(yours({ skills: ['ship'], commands: ['ship'], agents: ['ship'] }), own({ skills: ['ship'], commands: ['ship'], agents: ['ship'] }));
  for (const lists of [all, NONE]) assert.deepStrictEqual(greyIn(node({ repos: [server(skill, agent), widgets(skill, agent)], lists })), {});
  assert.strictEqual(why({ repos: [server(agent), widgets(ship)], lists: both(yours({ agents: ['ship'] }), own({ agents: ['ship'] })) }), undefined);
  // names as Claude Code goes by them: neither the one that a skill's file gives it
  assert.strictEqual(why({ repos: [server({ ...skill, name: 'acme-ship', short: 'ship' }), widgets(ship)], lists: yours({ skills: ['acme-ship=ship'] }) }), undefined);

  // switched off by its name, before all else, and a file that isn't taken; both with the rest of what a row says
  const OUT = 'Switched off in your settings.json (skillOverrides).', off = new Set(['ship']), said = { description: 'Ships.' };
  const lists = yours({ skills: ['ship'], commands: ['ship'] });
  assert.deepStrictEqual(greyIn(node({ repos: [widgets({ ...ship, ...said }, { ...skill, ...said }, agent)], lists, off })), { ship: `${OUT}\nShips.`, '/ship': `${OUT}\nShips.` });
  assert.deepStrictEqual(greyIn(node({ repos: [widgets({ ...ship, why: 'it is empty' }, { ...agent, why: 'it has no description' })], lists, off })), { ship: 'it has no description', '/ship': 'it is empty' });
  // so it costs nothing, and the switch brings it no less
  const n = node({ repos: [widgets(skill, ...skills('a'))], off });
  assert.deepStrictEqual([n.says.skills, hoverOf(n)[1]], ['2 · 10 tokens', 'Off leaves out 2 skills.']);
}

// ---- in the repo that the chat works in: `this folder`, the first node, of the rows that the lists have of it
{
  const mine = (o, lists, more) => node({ here: '/git/tools', lists: both(own(o), lists ?? NONE), ...more }, 'this folder');
  const SKILL = 'The skill of that name is used.', YOURS = 'Yours is used here.', widgets = repo('/git/widgets', skills('ship'));
  const lists = both(own({ skills: ['deep=deeper', 'compact', 'init'], commands: ['ship', 'config'], agents: ['reviewer'] }), own({ skills: ['top'], commands: ['deploy:SKILL'] }, '/git/tools/.claude', 'this repository'));
  Object.assign(lists.skills[0], { description: 'Goes deep.', when: 'Always.', by: ['claude', 'codex'] }); lists.commands[0].typed = true;
  const n = node({ here: '/git/tools', repos: [repo('/git/server', skills('a')), widgets], lists }, 'this folder'), of = (k, i, more) => ({ name: lists[k][i].name, description: '', file: lists[k][i].file, end: '', grey: false, hover: '', ...more });
  const INSTEAD = { end: "instead of Claude Code's own" };
  assert.deepStrictEqual(n, { id: 'this folder', at: '/git/tools', name: 'this folder', what: '', on: true, grey: false, hover: '/git/tools\nAbout 20 tokens in each chat.',
    says: { skills: '4 · 10 tokens', commands: '3', agents: '1', servers: '' },
    rows: { skills: [of('skills', 1, INSTEAD), of('skills', 0, { description: 'Goes deep.', hover: 'Goes deep.\nIn a chat it is /deep.', by: ['claude', 'codex'] }), of('skills', 2, INSTEAD), of('skills', 3)],
      commands: [of('commands', 1, INSTEAD), of('commands', 2, { name: '/deploy' }), of('commands', 0, { end: 'only when you type it', grey: true, hover: SKILL })], agents: [of('agents', 0)], servers: [] } });
  assert.deepStrictEqual(view({ repos: [repo('/git/server', skills('a')), widgets], lists }).nodes.map(({ name }) => name), ['this folder', 'server', 'widgets']);
  // a command where there is a skill of that name, whoever's; a skill or a command that you have too. Not a skill for a
  // command of yours, and no sub-agent
  assert.deepStrictEqual(greyIn(mine({ commands: ['ship'] }, yours({ skills: ['ship'] }))), { '/ship': SKILL });
  assert.deepStrictEqual(greyIn(mine({ commands: ['ship'], skills: ['ship'] })), { '/ship': SKILL });
  assert.deepStrictEqual(greyIn(mine({ commands: ['ship'], skills: ['review'] }, yours({ commands: ['ship'], skills: ['review'] }))), { '/ship': YOURS, review: YOURS });
  assert.deepStrictEqual(greyIn(mine({ skills: ['ship'], agents: ['tester'], commands: ['tester'] }, yours({ commands: ['ship'], agents: ['tester'] }))), {});
  assert.deepStrictEqual(greyIn(mine({ commands: ['ship'], agents: ['ship'] }, yours({ skills: ['ship'], commands: ['ship'] }), { off: new Set(['ship']) })), { '/ship': 'Switched off in your settings.json (skillOverrides).' });
  // it goes on without the repo that it is, and none is there where it has nothing, or only what Codex has
  assert.deepStrictEqual(view({ repos: [repo('/git/tools', skills('a'), { given: false, why: 'here' }), widgets], here: '/git/tools' }).nodes.map(({ name }) => name), ['widgets']);
  const codex = own({ skills: ['ship'] }); codex.skills[0].by = ['codex'];
  assert.deepStrictEqual(view({ lists: codex }), { nodes: [], grey: {}, replaced: {} });
  assert.deepStrictEqual(greyIn(node({ repos: [repo('/git/widgets', [item('command', 'ship')])], lists: codex })), {});
}

// ---- skills for the editor Cursor, as the host's judge has them: in, out, or to be asked about
{
  const cursor = (name, more) => ({ ...item('skill', name, { description: 'x'.repeat(200 - name.length) }), from: 'cursor', state: 'in', refusedBy: '', saying: '', file: `/git/widgets/.cursor/skills/${name}/SKILL.md`, ...more });
  const out = (name, why, refusedBy = '') => cursor(name, { state: 'out', why, refusedBy }), ask = (name, saying = '', why = '') => cursor(name, { state: 'ask', saying, why });
  const its = [cursor('b'), cursor('ship', { typed: true }), out('draw', 'It draws on the canvas.', 'claude'), out('mine', 'Its author keeps it for Cursor.', 'author'),
    out('tidy', 'You have one of that name.'), out('open', 'its top has no end'), ask('new', 'being checked'), ask('late', 'not checked yet', 'no network'), ask('next')];
  const rowsOf = (n) => Object.fromEntries(n.rows.skills.map((r) => [r.name, [r.end, r.grey, r.hover.split('\n').filter((line) => !line.startsWith('xx')).join('|')]]));
  const at = (more, o) => node({ repos: [repo('/git/widgets', [...skills('a', 'c'), ...its], more)], ...o }), n = at();
  assert.deepStrictEqual(n.rows.skills.map((r) => r.name), ['a', 'b', 'c', 'draw', 'late', 'mine', 'new', 'next', 'open', 'ship', 'tidy'], 'among the others, by name');
  const OUTS = { draw: ['not for Claude', true, 'It draws on the canvas.'], mine: ['for Cursor only', true, 'Its author keeps it for Cursor.'],
    tidy: ['from Cursor', true, 'You have one of that name.'], open: ['from Cursor', true, 'its top has no end'] };
  assert.deepStrictEqual(rowsOf(n), { a: ['', false, ''], c: ['', false, ''], b: ['from Cursor', false, ''], ship: ['from Cursor · only when you type it', false, ''], ...OUTS,
    new: ['being checked', true, ''], late: ['not checked yet', true, 'no network'], next: ['not checked yet', true, ''] });
  // only those that are in count: b's 50 tokens, and two of the nine by the switch, beside the repo's own
  assert.deepStrictEqual([n.says.skills, ...hoverOf(n)], ['11 · 50 tokens', '/git/widgets', 'Off leaves out 4 skills.', 'About 50 tokens in each chat.']);
  // in a repo that is off none is asked about, whatever was said of it before; where Read is off, or isn't known, no
  // switch of the repo would have it checked
  const asked = (why) => ({ new: ['not checked yet', true, why], late: ['not checked yet', true, why], next: ['not checked yet', true, why] });
  const all = (why) => ({ a: ['', true, ''], c: ['', true, ''], b: ['from Cursor', true, ''], ship: ['from Cursor · only when you type it', true, ''], ...OUTS, ...asked(why) });
  for (const more of [OFF, copyOf('/git/server')]) assert.deepStrictEqual(rowsOf(at(more)), all('It is checked once the repository is on.'), more.why);
  for (const more of [READ, { why: 'unknown' }]) assert.deepStrictEqual(rowsOf(at(more)), all(''), more.why);
  assert.strictEqual(hoverOf(at(OFF))[1], 'On brings in 4 skills.');
  // switched off by its name, as any other; one that isn't in says why
  assert.deepStrictEqual([rowsOf(at({}, { off: new Set(['b', 'draw']) })).b, rowsOf(at({}, { off: new Set(['draw']) })).draw], [['from Cursor', true, 'Switched off in your settings.json (skillOverrides).'], OUTS.draw]);
  // in a repo that is off the switch goes first, as with the repo's own: on again the name is still off
  assert.deepStrictEqual([rowsOf(at(OFF, { off: new Set(['a', 'b']) })).a, rowsOf(at(OFF, { off: new Set(['a', 'b']) })).b], [['', true, ''], ['from Cursor', true, '']]);
  // one that isn't in takes no name; one that is in does
  const ship = (state) => greyIn(node({ repos: [repo('/git/widgets', [cursor('ship', { state })]), repo('/git/tools', [item('command', 'ship')])] }, 'tools'));
  assert.deepStrictEqual([ship('in'), ship('out'), ship('ask')], [{ '/ship': 'The skill of that name is used.' }, {}, {}]);

  // `this folder` has a switch for them: what they are, and what it brings. It is there also with nothing else in it
  const place = (items, on = true) => ({ real: '/git/tools', on, why: on ? '' : 'off', items }), here = (items, on, lists = NONE, o) => node({ here: '/git/tools', lists, own: place(items, on), ...o }, 'this folder');
  const one = here(its);
  assert.deepStrictEqual({ ...one, rows: LISTS.map((k) => one.rows[k].length) }, { id: 'this folder', real: '/git/tools', at: '/git/tools', name: 'this folder', what: 'cursor', on: true, grey: false,
    hover: '/git/tools\nAbout 50 tokens in each chat.\nOff leaves out 2 skills for Cursor.', says: { skills: '9 · 50 tokens', commands: '', agents: '', servers: '' }, rows: [9, 0, 0] });
  const { a, c, ...theirs } = rowsOf(n);
  assert.deepStrictEqual(rowsOf(one), theirs);
  // off: grey are its rows for Cursor, and no other, nor the node
  const lists = own({ skills: ['review'], commands: ['go'] }), off = here(its, false, lists);
  assert.deepStrictEqual([off.on, off.grey, off.what, off.real, ...hoverOf(off)], [false, false, 'cursor', '/git/tools', '/git/tools', 'About 10 tokens in each chat.', 'On brings in 2 skills for Cursor.']);
  const { a: a2, c: c2, ...grey } = all('It is checked once the repository is on.');
  assert.deepStrictEqual(rowsOf(off), { review: ['', false, ''], ...grey });
  assert.deepStrictEqual(greyIn(here(its, true, own({ commands: ['b', 'draw'] }))), { '/b': 'The skill of that name is used.', ...Object.fromEntries(Object.entries(greyIn(one))) });
  assert.deepStrictEqual(greyIn(here(its, false, own({ commands: ['b'] })))['/b'], undefined, 'nor do they take a name then');
  assert.strictEqual(hoverOf(here([cursor('b')], true)).at(-1), 'Off leaves out 1 skill for Cursor.');
  assert.deepStrictEqual(hoverOf(here([ask('new')], true)), ['/git/tools'], 'none that the switch would bring');
  // who has a row is said where the lists say it: these are Claude's alone
  const byOf = (it) => it.rows.skills.map((r) => r.by), said = own({ skills: ['review'] }); said.skills[0].by = ['claude', 'codex'];
  assert.deepStrictEqual([byOf(here([cursor('b')], true, lists)), byOf(here([cursor('b')], true, said))], [[undefined, undefined], [['claude'], ['claude', 'codex']]]);
  const codex = yours({ agents: ['x'] }); codex.agents[0].by = ['codex'];
  assert.deepStrictEqual(byOf(here([cursor('b')], true, codex)), [['claude']], 'also where the folder has nothing else');
  // where there is none, the node is as before
  for (const none of [null, undefined, place([])]) {
    const without = node({ here: '/git/tools', lists, own: none }, 'this folder');
    assert.deepStrictEqual([without.what, without.on, Object.hasOwn(without, 'real')], ['', true, false]);
    assert.deepStrictEqual(view({ here: '/git/tools', own: none }).nodes, []);
  }
}

// ---- of the rest of the list: what is yours, where a loaded repo or the chat's own has one of that name
{
  const items = (name) => [item('skill', name), item('command', name), item('agent', name)], [server, widgets, tools] = ['server', 'widgets', 'tools'].map((name) => repo(`/git/${name}`, items('ship')));
  const all = yours({ skills: ['ship', 'tidy'], commands: ['ship', 'tidy'], agents: ['ship', 'tidy'] }), fileOf = (kind) => all[kind][0].file;
  const greys = (o) => { const { grey } = view({ lists: all, ...o }); assert(Object.keys(grey).every((file) => LISTS.some((k) => file === fileOf(k))), 'no other row'); return LISTS.map((k) => grey[fileOf(k)]); };
  const ONE = "/git/widgets has its own, which Claude uses for that repo's files.", FIRST = (at) => `${at} has a skill of that name, which is used.`;
  const HERE = 'This folder has its own, which is used here.';
  assert.deepStrictEqual(greys({}), [undefined, undefined, undefined]);
  assert.deepStrictEqual(greys({ repos: [widgets] }), [ONE, FIRST('/git/widgets'), ONE]);
  const TWO = '/git/server and /git/widgets have their own, which Claude uses for their files.';
  assert.deepStrictEqual(greys({ repos: [server, widgets] }), [TWO, FIRST('/git/server'), TWO]);
  assert.strictEqual(greys({ repos: [server, widgets, tools] })[0], '/git/server, /git/widgets and /git/tools have their own, which Claude uses for their files.');
  // a command of a repo takes nothing of yours, nor does one that is out itself
  assert.deepStrictEqual(greys({ repos: [repo('/git/widgets', [item('command', 'ship')])] }), [undefined, undefined, undefined]);
  for (const more of [OFF, READ, copyOf('/git/server'), { why: 'unknown' }, { why: 'here' }]) assert.deepStrictEqual(greys({ repos: [repo('/git/widgets', items('ship'), more)] }), [undefined, undefined, undefined], more.why);
  assert.deepStrictEqual(greys({ repos: [repo('/git/widgets', items('ship').map((it) => ({ ...it, why: 'larger than 1 MB' })))] }), [undefined, undefined, undefined]);
  // the chat's own repo: your skill and your command are used there; your sub-agent isn't, nor your command for a skill
  const inOwn = (o) => greys({ here: '/git/tools', lists: both(own(o), all), repos: [widgets] });
  assert.deepStrictEqual(greys({ here: '/git/tools', lists: both(own({ skills: ['ship'], commands: ['ship'], agents: ['ship'] }), all) }), [undefined, FIRST('/git/tools'), HERE]);
  assert.deepStrictEqual(inOwn({ commands: ['ship'] }), [ONE, FIRST('/git/widgets'), ONE]);
  assert.deepStrictEqual(inOwn({ skills: ['ship'], agents: ['ship'] }), [ONE, FIRST('/git/tools'), HERE], 'and before what another repo has');
  // switched off by its name it is out: so is yours, and nothing of a repo takes its place
  assert.deepStrictEqual(greys({ repos: [widgets], off: new Set(['ship']) }), [...Array(2).fill('Switched off in your settings.json (skillOverrides).'), ONE]);

  // yours goes by its folder's name. Also yours: Agentic Works' own, and the company's by its name, while it is on
  const review = repo('/git/widgets', [...skills('acme-review', 'agentic-works-topic', 'guide', 'plan'), item('agent', 'helper')]);
  const greyRows = (rows, more) => { const { grey } = view({ repos: [review], lists: { ...NONE, skills: rows, ...more } }); return rows.concat(more?.agents ?? []).filter((x) => Object.hasOwn(grey, x.file)).map((x) => x.name); };
  assert.deepStrictEqual(greyRows(inSkills('yours', HOME, 'acme-review=other', 'mine=acme-review')), ['other']);
  const topic = { ...inSkills('agentic-works', HOME, 'agentic-works-topic')[0], group: 'agentic-works', label: 'topic' }, guide = (on) => ({ ...row('Acme', 'guide', '/opt/acme/a-guide/SKILL.md'), company: { on, core: true, note: '' } });
  assert.deepStrictEqual([greyRows([topic]), greyRows([guide(true)]), greyRows([guide(false)])], [['agentic-works-topic'], ['guide'], []]);
  // never a pack's or a plugin's, claude.ai's, the company's catalog, or a row that only Codex has
  const under = (group, name, more) => ({ ...inSkills(group, `/plugins/${group}`, name)[0], name: `${group}:${name}`, group, label: name, ...more }), [mineToo] = inSkills('yours', '/codex', 'plan');
  assert.deepStrictEqual(greyRows([under('tstack', 'plan', { pack: 'tstack' }), under('yours', 'plan'), under('anthropic-skills', 'plan', { source: 'claude.ai' }), { ...mineToo, by: ['codex'] },
    { ...row('Acme', 'plan', '/x/plan/SKILL.md'), catalog: { id: 'acme-mcp', on: true } }], { agents: [{ ...row('tstack', 'tstack:helper', '/plugins/tstack/agents/helper.md'), group: 'tstack', label: 'helper' }] }), []);
  assert.deepStrictEqual(greyRows([{ ...mineToo, by: ['claude', 'codex'] }]), ['plan'], 'but one of both');
  // a row without a file is none that a file's name could mean, and a file may be called as anything
  assert.deepStrictEqual(view({ repos: [review], lists: { ...NONE, skills: [{ ...guide(true), file: '' }] } }).grey, {});
  const odd = view({ repos: [repo('/git/widgets', [item('agent', 'x')])], lists: { ...NONE, agents: [row('yours', 'x', '__proto__')] } }).grey;
  assert.deepStrictEqual([Object.keys(odd), Object.getPrototypeOf(odd) === Object.prototype], [['__proto__'], true]);
}

// ---- the company's skill catalog: which of its skills the chat has itself, by either name that one goes by
{
  const catalog = (list) => row('Acme', "Acme's skills", '', { files: [], catalog: { id: 'acme-docs', on: true, list } });
  const LISTED = ['review', 'calc-fields', 'ship', 'constructor'].map((name) => ({ name, version: '1.2.0', group: 'platform', description: '' }));
  const replaced = (o, first = catalog({ skills: LISTED })) => { const lists = o.lists ?? NONE; return view({ ...o, lists: { ...lists, skills: [first, ...lists.skills] } }).replaced; };
  const widgets = repo('/git/widgets', skills('review', 'other')), server = repo('/git/server', [item('skill', 'platform-calc-fields', { short: 'calc-fields' }), item('skill', 'review')]);
  const ofRepo = (at, name = path.basename(at)) => ({ end: `in ${name}`, why: `${at} has its own, which Claude uses.` }), OF_WIDGETS = { review: ofRepo('/git/widgets') };
  assert.deepStrictEqual(replaced({}), {}, 'nothing here has any of them');
  assert.deepStrictEqual(replaced({ repos: [widgets] }), OF_WIDGETS);
  // by the name in its file as well as by its folder's; of two repos both, in the scan's order, each by its name here
  const TWO = { end: 'in server and widgets', why: '/git/server and /git/widgets have their own, which Claude uses.' };
  assert.deepStrictEqual(replaced({ repos: [server, widgets] }), { review: TWO, 'calc-fields': ofRepo('/git/server') });
  assert.deepStrictEqual(replaced({ repos: [server, repo('/work/server', skills('ship'))] }).ship, ofRepo('/work/server', 'work/server'));
  const twice = repo('/git/widgets', [item('skill', 'review', { short: 'ship' }), item('skill', 'ship')]);
  assert.deepStrictEqual(replaced({ repos: [twice] }), { ...OF_WIDGETS, ship: ofRepo('/git/widgets') }, 'a repo is named once');
  // nothing of a repo that is off, whatever keeps it out; nor what a chat hasn't got, or what only you start
  for (const more of [OFF, READ, copyOf('/git/server'), { why: 'unknown' }, { why: 'here' }]) assert.deepStrictEqual(replaced({ repos: [repo('/git/widgets', skills('review'), more)] }), {}, more.why);
  const alone = (one, o) => replaced({ repos: [repo('/git/widgets', [one])], ...o }), a = item('skill', 'a', { short: 'review' });
  for (const one of [item('skill', 'review', { why: 'larger than 1 MB' }), item('skill', 'review', { typed: true }), item('command', 'review'), item('agent', 'review'), item('skill', 'Review')]) assert.deepStrictEqual(alone(one), {}, JSON.stringify(one));
  assert.deepStrictEqual([alone(a, { off: new Set(['a']) }), alone(a, { off: new Set(['review']) })], [{}, OF_WIDGETS], 'it is switched off by its folder');
  const cursor = (state) => ({ ...item('skill', 'review'), from: 'cursor', state, refusedBy: '', saying: '' });
  assert.deepStrictEqual([alone(cursor('in')), alone(cursor('out')), alone(cursor('ask'))], [OF_WIDGETS, {}, {}]);
  assert.deepStrictEqual(Object.keys(alone(item('skill', 'constructor'))), ['constructor'], 'only so: every object has something of that name');

  // the folder that the chat works in goes first, but where you have one of that name, which is used there; then the
  // repos, and yours where nobody else has one
  const HERE = { end: 'in this folder', why: 'This folder has its own, which is used here.' }, YOURS = { end: 'yours', why: 'Yours is used.' };
  const mine = yours({ skills: ['review'] }), inTools = (o, more) => replaced({ here: '/git/tools', lists: own(o), ...more });
  assert.deepStrictEqual(inTools({ skills: ['review', 'deep=ship'] }, { repos: [widgets] }), { review: HERE, ship: HERE });
  const two = { lists: both(own({ skills: ['review'] }), mine) };
  assert.deepStrictEqual([inTools({}, two), inTools({}, { ...two, repos: [widgets] })], [{ review: YOURS }, OF_WIDGETS]);
  assert.deepStrictEqual([replaced({ lists: mine }), replaced({ lists: mine, repos: [widgets] })], [{ review: YOURS }, OF_WIDGETS]);
  assert.deepStrictEqual(replaced({ lists: yours({ skills: ['mine=calc-fields'] }) }), { 'calc-fields': YOURS });
  const off = new Set(['review']), typed = own({ skills: ['review'] }); typed.skills[0].typed = true;
  assert.deepStrictEqual([replaced({ lists: mine, off }), inTools({ skills: ['review'] }, { off }), inTools({}, { lists: typed })], [{}, {}, {}]);
  assert.deepStrictEqual(replaced({ lists: { ...mine, skills: mine.skills.map((x) => ({ ...x, typed: true })) } }), {}, 'nor yours that only you start');
  // this folder's skills for Cursor, while their switch is on
  const place = (on) => inTools({}, { own: { real: '/git/tools', on, why: on ? '' : 'off', items: [cursor('in'), { ...cursor('out'), name: 'ship' }] } });
  assert.deepStrictEqual([place(true), place(false)], [{ review: HERE }, {}]);
  // yours is also what the company copies there, while that is on, and Agentic Works' own; no pack's or other plugin's,
  // and none that only Codex has
  const guide = (on) => ({ ...row('Acme', 'ship', '/opt/acme/a-guide/SKILL.md'), company: { on, core: true, note: '' } }), ofYours = (...rows) => replaced({ lists: { ...NONE, skills: rows } });
  assert.deepStrictEqual([ofYours(guide(true)), ofYours(guide(false))], [{ ship: YOURS }, {}]);
  assert.deepStrictEqual(ofYours({ ...inSkills('tstack', '/plugins/tstack', 'review')[0], group: 'tstack', label: 'review' }, { ...mine.skills[0], by: ['codex'] }), {});

  // one whose file says an older version than the company lists is an old copy of the company's own, whoever has it: it
  // takes no place, and the row says on hover who has it. One of that version or a newer one does, and one that says
  // none, as its author's own
  const at = (version, where = '/git/widgets') => repo(where, [item('skill', 'review', { version })]), old = (why) => ({ review: { end: '', why } });
  for (const version of ['1.2.0', 'v1.2', '1.2.1', '1.10.0', '2', undefined]) assert.deepStrictEqual(replaced({ repos: [at(version)] }), OF_WIDGETS, version);
  for (const version of ['1.1.9', '1', '0.9.12', 'v1.1']) assert.deepStrictEqual(replaced({ repos: [at(version)] }), old(`/git/widgets has an older one, version ${version}.`));
  assert.deepStrictEqual(replaced({ repos: [at('0.1')] }, catalog({ skills: [{ name: 'review', version: '', group: '', description: '' }] })), OF_WIDGETS, 'the company says none');
  const says = (lists, version) => ({ ...lists, skills: lists.skills.map((x) => ({ ...x, version })) }), HERES = own({ skills: ['review'] });
  assert.deepStrictEqual([replaced({ lists: says(mine, '1.2.0') }), replaced({ lists: says(mine, '1.0.0') })], [{ review: YOURS }, old('You have an older one, version 1.0.0.')]);
  assert.deepStrictEqual([inTools({}, { lists: says(HERES, '1.2.0') }), inTools({}, { lists: says(HERES, '1.0.0') })], [{ review: HERE }, old('This folder has an older one, version 1.0.0.')]);
  // of several each counts by its own; where all are older, the first is named
  assert.deepStrictEqual(replaced({ repos: [at('1.0.0', '/git/server'), at('1.2.0')] }), OF_WIDGETS);
  assert.deepStrictEqual(replaced({ repos: [at('1.0.0', '/git/server'), at()] }), OF_WIDGETS);
  assert.deepStrictEqual(inTools({}, { lists: says(HERES, '1.0.0'), repos: [at('1.2.0')] }), OF_WIDGETS);
  assert.deepStrictEqual(replaced({ repos: [at('1.0.0', '/git/server'), at('1.1.0')] }), old('/git/server has an older one, version 1.0.0.'));
  assert.deepStrictEqual([['1.9', '1.10'], ['1.10', '1.9'], ['1.0', '1.0.0'], ['1.0', ''], ['1.0'], [undefined, '1.0'], ['', '1.0']].map(([version, latest]) => isOld({ version }, latest)), [true, false, false, false, false, false, false]);

  // what each is called in the chat: a repo's has the repo's folder in front where one of yours or of this folder, or
  // of a repo before its own, has the plain name, also one that only you start, which is none of those that Claude can
  // use
  const has = (o) => ownSkills({ repos: [], own: null, lists: NONE, off: new Set(), ...o }).map(({ at, name, short, called }) => [at, name, short, called].join('|'));
  assert.deepStrictEqual(has({ repos: [server, widgets] }), ['/git/server|platform-calc-fields|calc-fields|platform-calc-fields', '/git/server|review||review', '/git/widgets|review||widgets:review', '/git/widgets|other||other']);
  assert.deepStrictEqual(has({ repos: [widgets], lists: both(own({ skills: ['other', 'deep=ship'] }), mine) }),
    ['this folder|other||other', 'this folder|deep|ship|deep', '/git/widgets|review||widgets:review', '/git/widgets|other||widgets:other', '|review||review']);
  assert.deepStrictEqual(ownSkills({ repos: [at('1.0.0')], own: null, lists: says(own({ skills: ['ship'] }), '2.0'), off: new Set() }).map(({ name, version }) => [name, version]), [['ship', '2.0'], ['review', '1.0.0']]);
  const typedToo = (lists) => { for (const x of lists.skills) x.typed = true; return lists; };
  assert.deepStrictEqual(has({ repos: [repo('/git/server', [item('skill', 'review', { typed: true })]), widgets] }), ['/git/widgets|review||widgets:review', '/git/widgets|other||other']);
  assert.deepStrictEqual(has({ repos: [widgets], lists: both(own({ skills: ['review'] }), typedToo(yours({ skills: ['review'] }))) }), ['/git/widgets|review||widgets:review', '/git/widgets|other||other'], "this folder's isn't used beside yours");
  assert.deepStrictEqual(has({ repos: [repo('/git/server', skills('review'), OFF), widgets], lists: yours({ skills: ['other'] }), off: new Set(['other']) }), ['/git/widgets|review||review'], 'what is out takes no name');

  // nothing without its list, nor without a catalog
  for (const list of [null, undefined, { loading: true }, { error: 'no network' }, { skills: [] }]) assert.deepStrictEqual(replaced({ repos: [widgets] }, catalog(list)), {}, JSON.stringify(list));
  assert.deepStrictEqual(view({ repos: [widgets] }).replaced, {});
}

// ---- the nodes: in the scan's order, by their names, none for a repo that has nothing
{
  const repos = [repo('/work/server', skills('a')), repo('/git/empty', []), repo('/git/server', [item('skill', 'b', { why: 'it is empty' })], { real: '/disk/server' }), repo('/git/widgets', [item('command', 'ship')])];
  assert.deepStrictEqual(view({ repos }).nodes.map(({ id, name }) => [id, name]), [['/work/server', 'work/server'], ['/disk/server', 'git/server'], ['/git/widgets', 'widgets']]);
  // two of one name in it are both there, and what differs in capitals is another
  const names = node({ repos: [repo('/git/widgets', [item('skill', 'b'), item('skill', 'B'), item('skill', 'x-b', { short: 'b' }), item('skill', 'Zoo'), item('skill', 'a')])] }).rows.skills.map((r) => r.name);
  assert.deepStrictEqual([names.length, names[0], names.at(-1), names.filter((n) => n === 'b').length], [5, 'a', 'Zoo', 2]);
  assert.deepStrictEqual(view({}), { nodes: [], grey: {}, replaced: {} });
}

// ---- the MCP servers that a repo names, as serverSwitches' rowsOf has them: in the MCP list, each with its switch
{
  const server = (name, more) => ({ real: '/disk/widgets', name, from: 'claude', shows: `npx ${name}`, needs: [], missing: [], why: '', file: '/git/widgets/.mcp.json', line: 3,
    isOn: false, isChanged: false, wasShows: '', isStarting: false, failed: '', tools: null, ...more });
  const rowOf = (more, at = {}) => node({ repos: [repo('/git/widgets', [], { real: '/disk/widgets', servers: [server('jira', more)], ...at })] }).rows.servers[0];
  const said = (more) => { const { end, grey, on, can, hover } = rowOf(more); return [end, grey, on, can, ...hover.split('\n')]; };
  assert.deepStrictEqual(rowOf({}), { name: 'jira', description: 'npx jira', file: '/git/widgets/.mcp.json', line: 3, end: '', grey: true, hover: 'npx jira', server: 'jira', real: '/disk/widgets', on: false, can: true });
  // what it says at its end, and which way its switch stands: on, being started, and each reason why it isn't
  assert.deepStrictEqual(said({ isOn: true, tools: 5 }), ['5 tools', false, true, true, 'npx jira']);
  assert.deepStrictEqual([1, 0, null].map((tools) => said({ isOn: true, tools })[0]), ['1 tool', '0 tools', '']);
  assert.deepStrictEqual(said({ isStarting: true }), ['starting…', true, true, true, 'npx jira'], 'a click stops it');
  assert.deepStrictEqual(said({ failed: 'It ended at once.' }), ["didn't start", true, false, true, 'It ended at once.', 'npx jira']);
  assert.deepStrictEqual(said({ isChanged: true, wasShows: 'npx old' }), ['changed since you switched it on', true, false, true, 'npx jira', 'It was: npx old']);
  assert.deepStrictEqual(said({ isChanged: true }), ['changed since you switched it on', true, false, true, 'npx jira'], 'where nobody knows what it was');
  assert.deepStrictEqual(said({ why: "It speaks SSE, which isn't supported here." }), ["can't be switched on", true, false, false, "It speaks SSE, which isn't supported here.", 'npx jira']);
  // the first of these counts: what is, then what can't be, and what happened last
  assert.deepStrictEqual([{ isStarting: true, why: 'x', isChanged: true, failed: 'x' }, { why: 'x', isChanged: true, failed: 'y' }, { isChanged: true, failed: 'x' }].map((more) => said(more)[0]), ['starting…', "can't be switched on", "didn't start"]);
  assert.deepStrictEqual(said({ why: 'x', isStarting: true }).slice(2, 5), [true, true, 'x']);
  assert.deepStrictEqual([{ isOn: true, tools: 5 }, {}, { why: 'x' }].map((more) => said({ from: 'cursor', ...more })[0]), ['from Cursor · 5 tools', 'from Cursor', "from Cursor · can't be switched on"]);
  // the variables that it needs, and those that aren't set
  const needed = (needs, missing = []) => said({ needs, missing }).at(-1);
  assert.deepStrictEqual([needed(['KEY']), needed(['KEY', 'TOKEN']), needed(['KEY', 'TOKEN'], ['KEY']), needed(['A', 'B', 'C'], ['A', 'C'])],
    ['Needs KEY.', 'Needs KEY and TOKEN.', "Needs KEY and TOKEN; KEY isn't set.", "Needs A, B and C; A and C aren't set."]);
  assert.deepStrictEqual(said({ why: "KEY isn't set.", needs: ['KEY'], missing: ['KEY'], isChanged: true, wasShows: 'npx old' }).slice(4), ["KEY isn't set.", 'npx jira', "Needs KEY; KEY isn't set.", 'It was: npx old']);
  assert(needed(Array.from({ length: 300 }, (_, i) => `KEY_${i}`)).length <= 500, 'on hover it stays short');
  // a name with a sign that doesn't show is told as one; the switch goes by the name as the file has it
  const odd = rowOf({ name: 'ji\u202Era\n two', shows: 'npx' }); assert.deepStrictEqual([odd.name, odd.server], ['ji\uFFFDra two', 'ji\u202Era\n two']);

  // a node: by name, their number, and its path; the switch and the greys of the repo are for its words
  const three = [server('b'), server('a', { isOn: true, tools: 1 }), server('C')], both = node({ repos: [repo('/git/widgets', skills('s'), { servers: three, ...OFF })] });
  assert.deepStrictEqual([both.rows.servers.map((r) => r.name), both.says, both.at, both.on, both.rows.skills.length], [['a', 'b', 'C'], { skills: '1', commands: '', agents: '', servers: '3' }, '/git/widgets', false, 1]);
  assert.deepStrictEqual(hoverOf(both), ['/git/widgets', 'On brings in 1 skill.']);
  // a repo that names nothing else is in the MCP list alone, and one of its name keeps its own there
  const bare = repo('/work/widgets', [], { claude: false, cursor: false, servers: [server('x')] }), names = new Map([['/git/widgets', 'widgets'], ['/work/widgets', 'work/widgets']]);
  assert.deepStrictEqual(view({ repos: [bare, repo('/git/widgets', skills('s'))], names }).nodes.map((n) => [n.name, n.says, n.hover]), [['work/widgets', { skills: '', commands: '', agents: '', servers: '1' }, '/work/widgets'],
    ['widgets', { skills: '1 · 10 tokens', commands: '', agents: '', servers: '' }, '/git/widgets\nOff leaves out 1 skill.\nAbout 10 tokens in each chat.']]);
  assert.deepStrictEqual(view({ repos: [repo('/git/tools', [], { why: 'here', servers: three })], here: '/git/tools' }).nodes, [], 'where the chat works it is this folder');

  // `this folder`: what its .mcp.json names, which Claude Code starts by itself, each with how it is there and no
  // switch; and under them those for Cursor alone, with theirs
  const mcp = [{ name: 'zeta', source: 'this folder', description: 'npx zeta', file: '/git/tools/.mcp.json', line: 9, status: 'connected' }, { name: 'al\u200Bpha', source: 'this folder', description: 'npx alpha', file: '/git/tools/.mcp.json', line: 2 },
    { name: 'mine', source: 'this folder (yours)', description: 'npx mine', file: '/home/kim/.claude.json', line: 4 }, { name: 'all', source: 'yours', description: 'npx all', file: '/home/kim/.claude.json' }];
  const here = (o) => node({ here: '/git/tools', lists: { ...NONE, mcp }, ...o }, 'this folder'), one = here({ servers: [server('draft', { from: 'cursor', real: '/git/tools' }), server('art', { from: 'cursor', real: '/git/tools', isOn: true, tools: 2 })] });
  const CLAUDES = { grey: false, real: '', on: null, can: false };
  assert.deepStrictEqual(one.rows.servers.slice(0, 2), [{ name: 'al\uFFFDpha', description: 'npx alpha', file: '/git/tools/.mcp.json', line: 2, end: '', hover: 'npx alpha', server: 'al\u200Bpha', ...CLAUDES },
    { name: 'zeta', description: 'npx zeta', file: '/git/tools/.mcp.json', line: 9, end: 'connected', hover: 'npx zeta', server: 'zeta', ...CLAUDES }]);
  assert.deepStrictEqual(one.rows.servers.slice(2).map((r) => [r.name, r.end, r.on, r.real]), [['art', 'from Cursor · 2 tools', true, '/git/tools'], ['draft', 'from Cursor', false, '/git/tools']]);
  assert.deepStrictEqual([one.says, one.at, one.hover, one.what, Object.hasOwn(one, 'real')], [{ skills: '', commands: '', agents: '', servers: '4' }, '/git/tools', '/git/tools', '', false]);
  // it is there with either of the two alone, and not for what is yours
  assert.deepStrictEqual([here({}).says.servers, here({ lists: NONE, servers: [server('draft')] }).says.servers, here({ lists: { ...NONE, mcp: mcp.slice(2) } })], ['2', '1', undefined]);
}

console.log('REPOTREE OK');
process.exitCode = 0;   // it got here: the 1 set at the top is cleared
