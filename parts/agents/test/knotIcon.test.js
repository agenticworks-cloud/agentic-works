'use strict';
// A working Codex tab's icon when the tab shows the Codex extension's knot (src/knotIcon.js, note 101): the knot drawn as
// two triangles, a side at a time, each side's two lines together, the outer one curling round a petal; then the other
// triangle; then it fades and starts again, every 4 s, as the company's mark is drawn. It is made as the tab starts
// working, from the knot of the Codex extension that is installed, so Agentic Works ships nothing of OpenAI's; an icon
// that isn't such a knot makes nothing, and the tab spins as before.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { drawing, knotIcons } = require('../src/knotIcon');

const { W, D, E, RH, dot, sub, dist, side, out, corner, petal, petalPath, HEXAGON, ROUND, knot, KNOT, svg, r3 } = require('./knotFixture');   // a knot drawn for the tests

const NUM = '(-?\\d+(?:\\.\\d+)?)';
const INNER = new RegExp(`^M${NUM} ${NUM} L${NUM} ${NUM}$`);
const OUTER = new RegExp(`^M${NUM} ${NUM} A${NUM} \\3 0 0 1 ${NUM} ${NUM} L${NUM} ${NUM} A${NUM} \\8 0 ([01]) 1 ${NUM} ${NUM}$`);
/** The drawing's strokes, each with when it is drawn (from and to, in % of the 4 s) and its shape. */
function strokes(text) {
  const when = {};
  for (const m of text.matchAll(/@keyframes (\w+) \{ 0%(?:, ([\d.]+)%)? \{ stroke-dashoffset: 1; \} ([\d.]+)%, 100% \{ stroke-dashoffset: 0; \} \}/g)) {
    assert.ok(text.includes(`.${m[1]} { animation: ${m[1]} 4s linear infinite; }`), `${m[1]} is drawn every 4 s, at an even pace`);
    when[m[1]] = [Number(m[2] || 0), Number(m[3])];
  }
  return [...text.matchAll(/<path class="(\w+)" pathLength="1" d="([^"]+)"\/>/g)].map(([, id, d]) => {
    const n = (m, i) => Number(m[i]);
    const line = INNER.exec(d), bend = OUTER.exec(d);
    assert.ok(when[id] && (line || bend), `a stroke drawn in its time, a line or a band round a petal: ${id} ${d}`);
    return line ? { id, from: when[id][0], to: when[id][1], kind: 'inner', a: [n(line, 1), n(line, 2)], b: [n(line, 3), n(line, 4)] }
      : { id, from: when[id][0], to: when[id][1], kind: 'outer', a: [n(bend, 1), n(bend, 2)], bend: n(bend, 3), f2: [n(bend, 4), n(bend, 5)],
        foot: [n(bend, 6), n(bend, 7)], r: n(bend, 8), large: n(bend, 9), end: [n(bend, 10), n(bend, 11)] };
  });
}
const near = (a, b, by = 0.01) => Math.abs(a - b) <= by;
const ORDER = [5, 1, 3, 0, 2, 4];   // the left side, the upper right, the lower right: one triangle; then the upper left, the right, the lower left

// the knot is drawn as two triangles, a side at a time: each side's two lines together, at one pace, the inner one along
// the side, the outer one outside it and curling round the petal at its end; one triangle, then the other, all of it
// drawn by 78% of the 4 s
{
  const text = drawing(svg(KNOT));
  assert.ok(text, 'a knot is drawn');
  const got = strokes(text).sort((a, b) => a.from - b.from || b.to - a.to);
  assert.strictEqual(got.length, 12, 'two lines for each of the six sides');
  const innerOf = (j) => got.find((g) => g.kind === 'inner' && near(out(g.a, j), W / 2) && near(out(g.b, j), W / 2));
  ORDER.forEach((j, i) => {
    const [outer, inner] = got.slice(2 * i, 2 * i + 2), what = `side ${j}, drawn ${i + 1}${['st', 'nd', 'rd'][i] || 'th'}`;
    assert.deepStrictEqual([outer.kind, inner.kind], ['outer', 'inner'], what);
    assert.ok(near(outer.from, 13 * i) && near(inner.from, 13 * i) && near(outer.to, 13 * (i + 1)), `${what}: its sixth of the drawing (${outer.from}–${outer.to}%)`);
    assert.ok(inner.to > inner.from + 1 && inner.to < outer.to - 1, `${what}: the inner line, shorter, is done first (${inner.to}%)`);
    // the inner line: along the middle of the band on side j, from where the band comes out from under the band of
    // the side before (at the hexagon's corner) on past the next corner, to where its band turns
    assert.strictEqual(innerOf(j), inner, `${what}: the inner line is along the middle of its band, 0.75 out`);
    const along = (p) => dot(sub(p, corner(j)), side(j).dir);
    assert.ok(along(inner.a) <= 0 && along(inner.a) > -W / 2, `${what}: it starts at the corner (${along(inner.a)})`);
    assert.ok(out(inner.b, j + 1) > D && out(inner.b, j + 1) < E, `${what}: and ends in the next side's outer band`);
    // the outer line: the band of the side before, turned to run along the middle of the outer band of side j
    // (4.25 out), and round the end of petal j, on until it meets the outer band of the next side, and a little past
    assert.ok(dist(outer.a, innerOf(j - 1).b) < 0.1, `${what}: the outer line goes on from where the band of the side before ends`);
    assert.ok(near(out(outer.f2, j), (D + E) / 2) && near(out(outer.foot, j), (D + E) / 2), `${what}: it runs along the middle of the outer band`);
    assert.ok(dot(sub(outer.foot, outer.f2), side(j).dir) > 1, `${what}: the way round, clockwise`);
    assert.ok(outer.bend > 0.3 * W && outer.bend < W, `${what}: turning on a small bend (${outer.bend})`);
    assert.ok(near(outer.r, RH + W / 2) && near(dist(outer.foot, petal(j)), RH + W / 2) && near(dist(outer.end, petal(j)), RH + W / 2),
      `${what}: round the end of petal j, along the middle of its band (${outer.r})`);
    assert.strictEqual(outer.large, 0, `${what}: less than half way round`);
    const past = out(outer.end, j + 1);
    assert.ok(past < E && past > E - W / 2, `${what}: it ends just past the outer edge of the next side's band (${past})`);
  });
  // then the drawing fades, from 78% to 90%, and starts again
  const fade = /@keyframes (\w+) \{ 0%, 78% \{ opacity: 1; \} 90%, 100% \{ opacity: 0; \} \}/.exec(text);
  assert.ok(fade, 'it fades from 78% to 90% of the 4 s');
  const ink = new RegExp(`\\.(\\w+) \\{ animation: ${fade[1]} 4s linear infinite; \\}`).exec(text);
  assert.ok(ink, 'every 4 s');
  // drawn in the knot's own colour, a pen a little wider than a band, trimmed to the knot's own outline: the drawing
  // fills each band, and nothing outside the knot
  const pen = new RegExp(`\\.${ink[1]} path \\{ fill: none; stroke: white; stroke-width: ${NUM}; stroke-linecap: butt; stroke-linejoin: round; stroke-dasharray: 1 2; stroke-dashoffset: 1; \\}`).exec(text);
  assert.ok(pen && Number(pen[1]) > W && Number(pen[1]) < 1.5 * W, `in the knot's own colour, a band wide or a little more (${pen && pen[1]})`);
  const clip = /<clipPath id="(\w+)"><path d="([^"]+)" clip-rule="evenodd"\/><\/clipPath>/.exec(text);
  assert.ok(clip && clip[2] === KNOT, 'the knot\'s own outline, as the file fills it, trims the drawing');
  const group = new RegExp(`<g class="${ink[1]}" clip-path="url\\(#${clip[1]}\\)">((?:<path class="\\w+" pathLength="1" d="[^"]+"/>){12})</g></svg>$`).exec(text);
  assert.ok(group, 'all twelve lines in it, fading together');
  // under the drawing, the knot itself, faint: a tab starting over still shows its knot
  const ghost = new RegExp(`<path class="(\\w+)" d="${KNOT}" fill-rule="evenodd"/><g class="${ink[1]}"`).exec(text);
  assert.ok(ghost && text.includes(`.${ghost[1]} { fill: white; opacity: 0.22; }`), 'the knot, faint, under the drawing');
  assert.ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24" width="24" height="24">/.test(text), text.slice(0, 120));
  assert.ok(!/<title>|<script|style="/.test(text), 'nothing else of the file comes along');
  // the same knot, the same drawing: every tab showing it shows the same file
  assert.strictEqual(drawing(svg(KNOT)), text);
}

// the knot's colour is the file's, as its light and dark versions have it; a file filled the default way needs no rule
{
  const black = drawing(svg(KNOT, { fill: 'black' })), dark = drawing(svg(KNOT, { fill: '#0d0d0d', rule: '' }));
  assert.ok(black && /stroke: black;/.test(black) && /\{ fill: black; opacity: 0\.22; \}/.test(black) && !/white/.test(black), 'drawn in black');
  assert.ok(dark && /stroke: #0d0d0d;/.test(dark), 'or any colour');
  assert.ok(!/clip-rule|fill-rule/.test(dark), 'a knot filled the default way is trimmed the default way');
  assert.strictEqual(strokes(dark).length, 12);
}

// the outline is read as an icon's file writes it: its petals' ends in curves, their corners rounded, still the knot
{
  const text = drawing(svg(knot(() => ({ curved: true }))));
  assert.ok(text, 'a knot whose petals end in curves is drawn');
  const bends = strokes(text).filter((g) => g.kind === 'outer');
  assert.strictEqual(bends.length, 6);
  for (const g of bends) {
    const j = [0, 1, 2, 3, 4, 5].find((k) => near(out(g.foot, k), (D + E) / 2, 0.05));
    assert.ok(j !== undefined && near(dist(g.foot, petal(j)), RH + W / 2, 0.05) && near(dist(g.end, petal(j)), RH + W / 2, 0.05), `round each petal's end: ${JSON.stringify(g)}`);
  }
}

// and written compactly, as such files are: relative moves, a command repeated without its letter, lines along the
// axes, numbers run together, arc flags with no space between them: the same drawing
{
  const g = (v) => String(r3(v)).replace(/^(-?)0\./, '$1.');   // 0.5 as .5, -0.5 as -.5
  // numbers run together where they can be: before a minus, or a point after a number that has one already
  const join = (vs) => vs.map(g).reduce((s, v) => (s === '' ? v : v[0] === '-' || (v[0] === '.' && /\.\d*$/.test(s)) ? s + v : `${s} ${v}`), '');
  let at = [0, 0], start = null, compact = '';
  for (const outline of KNOT.split(' Z').map((o) => o.trim()).filter(Boolean)) {
    let after = '';   // the command the last numbers went with
    for (const [, c, args] of outline.matchAll(/([MLA])([^MLA]+)/g)) {
      const v = args.trim().split(/\s+/).map(Number), to = v.slice(-2), dx = to[0] - at[0], dy = to[1] - at[1];
      if (c === 'M') { compact += `m${join([dx, dy])}`; start = to; after = 'l'; }   // the pairs after a move are lines
      else if (c === 'L' && r3(dx) === 0) { compact += `v${join([dy])}`; after = 'v'; }
      else if (c === 'L' && r3(dy) === 0) { compact += `h${join([dx])}`; after = 'h'; }
      else if (c === 'L') { const t = join([dx, dy]); compact += after === 'l' ? (t[0] === '-' ? t : ` ${t}`) : `l${t}`; after = 'l'; }
      else { compact += `a${join([v[0], v[1], v[2]])} ${v[3]}${v[4]}${join([dx, dy])}`; after = 'a'; }
      at = to;
    }
    compact += 'z'; at = start;
  }
  assert.ok(!/[MLAZ]/.test(compact) && /\d-/.test(compact) && / [01][01][-.\d]/.test(compact) && /[vh]/.test(compact), `it is compact: ${compact.slice(0, 160)}`);
  const a = drawing(svg(KNOT)), b = drawing(svg(compact));
  assert.ok(b, `compact path data is read: ${compact.slice(0, 160)}`);
  assert.strictEqual(b.split(compact).join(KNOT), a, 'the same lines, the same times');
}

// an icon that isn't such a knot makes nothing: its tab spins, as it did
{
  const splash = 'M14.772 10.852 L22 12 L14.772 13.148 L17.657 17.657 L13.148 14.772 L12 23 L10.852 14.772 L5.636 18.364 L9.228 13.148 '
    + 'L2 12 L9.228 10.852 L6.697 6.697 L10.852 9.228 L12 1 L13.148 9.228 L18.01 5.99 Z';
  const cases = {
    'a splash of rays': svg(splash),
    'the hexagon alone': svg(`${ROUND} ${HEXAGON}`),
    'five petals': svg([ROUND, HEXAGON, ...[0, 1, 2, 3, 4].map((j) => petalPath(j))].join(' ')),
    'a petal turned off the sides': svg(knot((j) => ({ turn: j === 5 ? 10 : 0 }))),
    'a band wider than the rest': svg(knot((j) => ({ w: j === 2 ? 1.3 * W : W }))),
    'the knot in a mirror, its bands going round the other way': svg(knot(() => ({ mirror: true }))),
    'no path': '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="white"/></svg>',
    'two paths': svg(KNOT).replace('</svg>', `<path d="${HEXAGON}"/></svg>`),
    'a path moved by a transform': svg(KNOT, { more: ' transform="rotate(10 12 12)"' }),
    'a group moved by a transform': svg(KNOT).replace('<path', '<g transform="scale(2)"><path').replace('/></svg>', '/></g></svg>'),
    'a style of its own': svg(KNOT).replace('<path', '<style>path { transform: scale(2) }</style><path'),
    'path data that is not path data': svg(`${KNOT}"/><script>alert(1)</script><path d="M0 0`),
    'a fill that is not a colour': svg(KNOT, { fill: 'url(#x) red;}' }),
    'no fill to draw with': svg(KNOT, { fill: 'none' }),
    'no viewBox': svg(KNOT).replace(' viewBox="0 0 24 24"', ''),
    'not an svg': 'a knot, honest',
    'nothing': '',
  };
  for (const [what, text] of Object.entries(cases)) assert.strictEqual(drawing(text), null, what);
  assert.strictEqual(drawing(undefined), null);
}

// the files: made once in the part's storage for each knot, named after what is in them, and shared; the light and
// the dark knot each their own
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-knot-'));
  try {
    const white = path.join(tmp, 'knot-white.svg'), black = path.join(tmp, 'knot-black.svg');
    fs.writeFileSync(white, svg(KNOT)); fs.writeFileSync(black, svg(KNOT, { fill: 'black' }));
    const dir = path.join(tmp, 'storage', 'working-icons'), said = [];
    const icons = knotIcons({ dir, log: (l) => said.push(l) });
    const w = icons.file(white), b = icons.file(black);
    assert.ok(w && path.dirname(w) === dir && /^codex-[0-9a-f]{16}\.svg$/.test(path.basename(w)), String(w));
    assert.strictEqual(fs.readFileSync(w, 'utf8'), drawing(svg(KNOT)), 'the knot drawn, in a folder made for it');
    assert.ok(b && b !== w && fs.readFileSync(b, 'utf8') === drawing(svg(KNOT, { fill: 'black' })), 'the black knot, its own file');
    assert.deepStrictEqual([icons.file(white), icons.file(black), icons.file(white)], [w, b, w], 'asked again, each in turn: the same files');
    assert.strictEqual(knotIcons({ dir }).file(white), w, 'another window: the same file, so its tabs draw in step too');
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), [path.basename(b), path.basename(w)].sort(), 'a file for each knot');
    assert.deepStrictEqual(said, [], 'nothing went wrong');
    fs.rmSync(w); assert.strictEqual(icons.file(white), w); assert.ok(fs.existsSync(w), 'a file gone since is made again');
    // an icon that is not a knot: no file, and the log says why the tab spins; asked again, as each tab starts working,
    // between the others: said once only
    const odd = path.join(tmp, 'odd.svg'); fs.writeFileSync(odd, '<svg viewBox="0 0 24 24"><circle r="1"/></svg>');
    assert.strictEqual(icons.file(odd), null);
    assert.ok(/a working Codex tab's icon: .*odd\.svg isn't a knot: a working tab spins/.test(said.pop() || ''), 'said');
    assert.deepStrictEqual([icons.file(white), icons.file(odd), icons.file(black), icons.file(odd)], [w, null, b, null]);
    assert.deepStrictEqual(said, [], 'said once only');
    assert.strictEqual(fs.readdirSync(dir).length, 2, 'nothing written for it');
    // an icon that can't be read, a folder that can't be written: no file, said, once, and nothing thrown
    assert.strictEqual(icons.file(path.join(tmp, 'gone.svg')), null);
    assert.ok(/gone\.svg/.test(said.pop() || ''), 'the missing icon is named');
    assert.strictEqual(icons.file(path.join(tmp, 'gone.svg')), null);
    assert.deepStrictEqual(said, []);
    const blocked = path.join(tmp, 'a-file'); fs.writeFileSync(blocked, '');
    const stuck = knotIcons({ dir: path.join(blocked, 'working-icons'), log: (l) => said.push(l) });
    assert.strictEqual(stuck.file(white), null);
    assert.strictEqual(stuck.file(white), null);
    assert.strictEqual(said.length, 1, 'the folder that could not be made is said, once');
    assert.strictEqual(icons.file(''), null);
    assert.strictEqual(icons.file(undefined), null);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

console.log('knotIcon tests passed');
