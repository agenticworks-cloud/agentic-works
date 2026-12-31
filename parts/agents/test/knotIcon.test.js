'use strict';
// A working Codex tab's icon when the tab shows the Codex extension's knot (src/knotIcon.js, note 101): the knot drawn as
// two triangles, a side at a time, each side's two lines together, the outer one curling round a petal. The first is
// drawn whole, in two unbroken lines; then the other, each side of it turning what it crosses into the knot; then it
// fades and starts again, every 4 s, as the company's mark is drawn. It is made as the tab starts working, from the knot
// of the Codex extension that is installed, so Agentic Works ships nothing of OpenAI's; an icon that isn't such a knot
// makes nothing, and the tab spins as before.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { drawing, knotIcons } = require('../src/knotIcon');

const { W, D, E, RH, dot, add, sub, dist, side, out, corner, petal, petalPath, HEXAGON, ROUND, knot, KNOT, svg, r3 } = require('./knotFixture');   // a knot drawn for the tests

const MIDDLE = (D + E) / 2;   // how far out from its side the middle of the outer line is; the inner line's is W / 2
const near = (a, b, by = 0.01) => Math.abs(a - b) <= by;

/**
 * Path data as its lines, each its parts in turn: straight, { from, to, l }, or round c, { from, to, l, c, r, way },
 * clockwise (way 1) or not (-1). l is how long a part is.
 */
function linesOf(d) {
  const all = []; let at = null, start = null;
  for (const [, cmd, args] of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
    const v = args.trim().split(/\s+/).map(Number), to = cmd === 'Z' ? start : v.slice(-2), parts = all[all.length - 1];
    if (cmd === 'M') { all.push([]); start = to; }
    else if (cmd === 'A') {
      const [r, , , large, sweep] = v, way = sweep ? 1 : -1, h = dist(at, to) / 2, turn = 2 * Math.asin(Math.min(1, h / r));
      const k = Math.sqrt(Math.max(0, r * r - h * h)) / (2 * h) * (large ? -1 : 1) * way;
      const c = [(at[0] + to[0]) / 2 - k * (to[1] - at[1]), (at[1] + to[1]) / 2 + k * (to[0] - at[0])];
      parts.push({ from: at, to, l: r * (large ? 2 * Math.PI - turn : turn), c, r, way });
    } else if (dist(at, to) > 1e-9) parts.push({ from: at, to, l: dist(at, to) });
    at = to;
  }
  return all;
}
/** Where a line of `parts` is, `s` along it, { p }, and the way it goes there, { u }. */
function along(parts, s) {
  let i = 0;
  while (i < parts.length - 1 && s > parts[i].l) s -= parts[i++].l;
  const g = parts[i];
  if (!g.r) { const u = sub(g.to, g.from).map((v) => v / g.l); return { p: add(g.from, u, s), u }; }
  const a = Math.atan2(g.from[1] - g.c[1], g.from[0] - g.c[0]) + g.way * s / g.r;
  return { p: add(g.c, [Math.cos(a), Math.sin(a)], g.r), u: [-g.way * Math.sin(a), g.way * Math.cos(a)] };
}
/** The made-up knot's edges, its rounds in short steps; and whether p is in it: an odd number of them to its right. */
const EDGES = linesOf(KNOT).flat().flatMap((g) => {
  const between = g.r ? Array.from({ length: 59 }, (_, i) => along([g], g.l * (i + 1) / 60).p) : [];
  return [...between, g.to].map((p, i) => [i ? between[i - 1] : g.from, p]);
});
const inKnot = (p) => EDGES.filter(([a, b]) => (a[1] > p[1]) !== (b[1] > p[1])
  && p[0] < a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])).length % 2 === 1;

const LINE = '<path class="(\\w+)"(?: stroke-width="([\\d.]+)")? pathLength="1" d="([^"]+)"/>';
/**
 * The lines of a drawing: the first triangle's, the second's, and the wipes that take off what of the first runs on
 * across the second. Each line with when it is drawn (from and to, in % of the 4 s), its parts, its length and how wide
 * its pen is.
 */
function read(text) {
  const when = {};
  for (const m of text.matchAll(/@keyframes (\w+) \{ 0%(?:, ([\d.]+)%)? \{ stroke-dashoffset: 1; \} ([\d.]+)%, 100% \{ stroke-dashoffset: 0; \} \}/g)) {
    assert.ok(text.includes(`.${m[1]} { animation: ${m[1]} 4s linear infinite; }`), `${m[1]} is drawn every 4 s, at an even pace`);
    when[m[1]] = [Number(m[2] || 0), Number(m[3])];
  }
  assert.ok(text.includes('.l, .w { fill: none; stroke-linejoin: round; stroke-dasharray: 1 2; stroke-dashoffset: 1; }'), 'each line a dash as long as itself, not drawn yet');
  const lines = (s, pen) => {
    assert.ok(new RegExp(`^(?:${LINE})+$`).test(s), `lines, each drawn in its time, and nothing else: ${s}`);
    return [...s.matchAll(new RegExp(LINE, 'g'))].map(([, id, own, d]) => {
      const all = linesOf(d);
      assert.ok(when[id] && all.length === 1, `one line, with no gap in it, drawn in its time: ${id} ${d}`);
      return { from: when[id][0], to: when[id][1], parts: all[0], length: all[0].reduce((s, g) => s + g.l, 0), pen: Number(own || pen) };
    });
  };
  const wipes = /<g class="w">(.*?)<\/g>/.exec(text);
  const drawn = /<g class="l"><g stroke-width="([\d.]+)" mask="url\(#m\)">(.*?)<\/g><g stroke-width="([\d.]+)" clip-path="url\(#c\)">(.*?)<\/g><\/g>/.exec(text);
  assert.ok(wipes && drawn, 'the first triangle\'s lines, wiped; the second\'s, trimmed to the knot');
  return { first: lines(drawn[2], drawn[1]), second: lines(drawn[4], drawn[3]), wipes: lines(wipes[1]) };
}
/** Where a line's pen is at `t`% of the 4 s. */
const penAt = (l, t) => along(l.parts, l.length * Math.min(1, Math.max(0, (t - l.from) / (l.to - l.from)))).p;
const FIRST = [5, 1, 3], SECOND = [0, 2, 4];   // the left side, the upper right, the lower right; then the upper left, the right, the lower left

// the knot is drawn as two triangles, a side at a time: each side's two lines together, the inner one along the side,
// the outer one outside it and curling round the petal at its end; one triangle by 39% of the 4 s, the other by 78%
{
  const text = drawing(svg(KNOT));
  assert.ok(text, 'a knot is drawn');
  const { first, second, wipes } = read(text);
  assert.deepStrictEqual([first.length, second.length, wipes.length], [6, 6, 3], 'two lines for each side, and a wipe for each of the second triangle\'s');
  const kinds = (l) => l.parts.map((g) => (g.r ? 'round' : 'straight')).join(', ');
  /** That a part goes round the end of petal j, along the middle of its band. */
  const roundPetal = (g, j, what) => assert.ok(g.way === 1 && near(g.r, RH + W / 2) && near(dist(g.c, petal(j)), 0, 0.02),
    `${what}: round the end of petal ${j}, along the middle of its band (${JSON.stringify(g)})`);
  /** That a part goes along side j, clockwise, `off` out from it. */
  const alongSide = (g, j, off, what) => assert.ok(near(out(g.from, j), off) && near(out(g.to, j), off) && dot(sub(g.to, g.from), side(j).dir) > 0,
    `${what}: along side ${j}, ${off} out, clockwise (${JSON.stringify(g)})`);
  const past = (p, j) => dot(sub(p, corner(j)), side(j).dir);   // how far along side j p is, from its corner

  // the first triangle, whole: each line of a side runs on past where the knot's does, to where it meets the line of
  // the triangle's next side, turns and goes on along that; both take all of the side's time, so neither waits
  FIRST.forEach((j, i) => {
    const [outer, inner] = first.slice(2 * i, 2 * i + 2), what = `side ${j}, drawn ${['first', 'second', 'third'][i]}`;
    for (const l of [outer, inner]) assert.ok(near(l.from, 13 * i) && near(l.to, 13 * (i + 1)), `${what}: its sixth of the drawing, all of it (${l.from}–${l.to}%)`);
    assert.strictEqual(kinds(inner), 'straight, straight', `${what}: the inner line, round the triangle's corner`);
    alongSide(inner.parts[0], j, W / 2, `${what}: the inner line, along the middle of its band`);
    alongSide(inner.parts[1], j + 2, W / 2, `${what}: then along the middle of the next side's`);
    assert.ok(near(past(inner.parts[0].from, j), 0), `${what}: it starts at the hexagon's corner`);
    assert.strictEqual(kinds(outer), 'straight, round, straight', `${what}: the outer line`);
    alongSide(outer.parts[0], j, MIDDLE, `${what}: the outer line, along the middle of the band outside the side`);
    roundPetal(outer.parts[1], j, what);
    alongSide(outer.parts[2], j + 2, MIDDLE, `${what}: then along the middle of the band outside the next side`);
    // no gap where one side's line ends and the next one's begins, nor, by 39%, where the last meets the first
    [outer, inner].forEach((l, n) => {
      const next = first[(2 * i + 2 + n) % 6], end = l.parts[l.parts.length - 1].to, over = past(end, j + 2) - past(next.parts[0].from, j + 2);
      assert.ok(near(out(end, j + 2), out(next.parts[0].from, j + 2)) && over > 0.1 * W && over < W,
        `${what}: ${n ? 'the inner' : 'the outer'} line ends on the next side's, a little past its start (${over})`);
    });
  });

  // the second triangle, as the knot has it, its two lines at one pace; and with them a wipe
  SECOND.forEach((j, i) => {
    const [outer, inner] = second.slice(2 * i, 2 * i + 2), wipe = wipes[i], from = 39 + 13 * i, what = `side ${j}, drawn ${['fourth', 'fifth', 'sixth'][i]}`;
    assert.ok(near(outer.from, from) && near(outer.to, from + 13) && near(inner.from, from), `${what}: its sixth of the drawing (${outer.from}–${outer.to}%)`);
    assert.ok(near(inner.length / (inner.to - inner.from), outer.length / 13, 0.01) && inner.to < outer.to - 1,
      `${what}: at one pace, the inner line, shorter, done first (${inner.to}%)`);
    // the inner line: along the middle of the band on side j, from where the band comes out from under the band of the
    // side before (at the hexagon's corner) on past the next corner and round its bend, onto the first triangle's line
    assert.strictEqual(kinds(inner), 'straight, round, straight', `${what}: the inner line`);
    alongSide(inner.parts[0], j, W / 2, `${what}: the inner line, along the middle of its band`);
    assert.ok(near(past(inner.parts[0].from, j), 0), `${what}: it starts at the hexagon's corner`);
    assert.ok(inner.parts[1].way === 1 && inner.parts[1].r > 0.3 * W && inner.parts[1].r < W, `${what}: turning on a small bend (${inner.parts[1].r})`);
    alongSide(inner.parts[2], j + 1, MIDDLE, `${what}: onto the middle of the band outside the next side`);
    const own = first.find((l) => l.parts.length === 3 && near(out(l.parts[0].from, j + 1), MIDDLE));
    assert.ok(own && past(inner.parts[2].to, j + 1) > past(own.parts[0].from, j + 1), `${what}: past where the first triangle's line there starts`);
    // the outer line: the band of the side before, turned to run outside side j, and round the end of petal j, on until
    // the whole width of it is in the band outside the next side
    assert.strictEqual(kinds(outer), 'round, straight, round', `${what}: the outer line`);
    assert.ok(near(out(outer.parts[0].from, j - 1), W / 2) && near(outer.parts[0].r, inner.parts[1].r) && outer.parts[0].way === 1,
      `${what}: from the band of the side before, round its bend`);
    alongSide(outer.parts[1], j, MIDDLE, `${what}: along the middle of the band outside the side`);
    roundPetal(outer.parts[2], j, what);
    const { p, u } = along(outer.parts, outer.length);
    for (const e of [-W / 2, W / 2]) {
      const edge = out(add(p, [-u[1], u[0]], e), j + 1);
      assert.ok(edge < E && edge > D, `${what}: it ends in the band outside the next side, its whole width (${edge})`);
    }
    // the wipe: as wide as from the middle of the one line to the middle of the other, between them, behind both pens
    assert.strictEqual(kinds(wipe), 'straight', `${what}: the wipe`);
    alongSide(wipe.parts[0], j, (W / 2 + MIDDLE) / 2, `${what}: the wipe, between the side's two lines`);
    assert.ok(near(wipe.pen, MIDDLE - W / 2), `${what}: from the middle of the one to the middle of the other (${wipe.pen})`);
    assert.ok(near(wipe.from, from) && wipe.to < from + 13, `${what}: with the side (${wipe.from}–${wipe.to}%)`);
    const turns = inner.from + (inner.to - inner.from) * inner.parts[0].l / inner.length;   // when the inner line's pen is at its bend
    for (let t = from; t <= wipe.to; t += 0.1) {
      const at = past(penAt(wipe, t), j), pens = [outer, ...(t < turns ? [inner] : [])].map((l) => past(penAt(l, t), j));
      assert.ok(pens.every((x) => at < x - W / 2), `${what}: at ${t.toFixed(1)}% the wipe is behind the pens, so nothing goes before they pass (${at}, ${pens})`);
      assert.ok(t >= turns || at > pens[1] - 2 * W, `${what}: at ${t.toFixed(1)}% not far behind (${at}, ${pens})`);
    }
  });

  // each of the first triangle's two lines runs on across each side of the second: there it isn't the knot's, and a wipe
  // takes that stretch off, all of it; everything else of it is the knot's, and stays
  const wiped = (p) => wipes.findIndex((w, i) => {
    const x = past(p, SECOND[i]) - past(w.parts[0].from, SECOND[i]);
    return x >= 0 && x <= w.length && Math.abs(out(p, SECOND[i]) - out(w.parts[0].from, SECOND[i])) <= w.pen / 2;
  });
  for (const n of [0, 1]) {
    const by = new Set(), half = W / 2 - 0.02;   // to just inside the line's edges
    const look = (p, where) => {
      if (inKnot(p)) return;
      assert.ok(wiped(p) !== -1, `${n ? 'the inner' : 'the outer'} line, ${where}: neither in the knot nor wiped (${p})`);
      by.add(wiped(p));
    };
    for (const l of first.filter((_, i) => i % 2 === n)) {
      for (let s = 0; s <= l.length; s += 0.05) {
        const { p, u } = along(l.parts, s);
        for (const e of [-half, 0, half]) look(add(p, [-u[1], u[0]], e), `${s.toFixed(2)} along`);
      }
      for (const g of l.parts.slice(1)) for (let a = 0; a < 2 * Math.PI; a += 0.2) look(add(g.from, [Math.cos(a), Math.sin(a)], half), 'round where it turns');
    }
    assert.deepStrictEqual([...by].sort(), [0, 1, 2], `${n ? 'the inner' : 'the outer'} line runs on, whole, across each side of the second triangle`);
  }

  // the pens: the first triangle's a band wide and a hair, as nothing trims it; the second's wider, as a band is round a
  // petal, trimmed to the knot's own outline, as the file fills it
  assert.ok(first.every((l) => l.pen > W && l.pen < 1.1 * W), `a band wide and a hair (${first[0].pen})`);
  assert.ok(second.every((l) => l.pen > 1.1 * W && l.pen < 1.5 * W), `a little more than a band (${second[0].pen})`);
  assert.ok(text.includes(`<defs><path id="k" d="${KNOT}" fill-rule="evenodd" clip-rule="evenodd"/><clipPath id="c"><use href="#k"/></clipPath>`), 'the knot\'s own outline, trimming the second triangle\'s lines');
  // a wipe never takes off what is in the knot
  assert.ok(/<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect x="0" y="0" width="24" height="24" fill="white"\/><g class="w">.*<\/g><use href="#k" fill="white"\/><\/mask><\/defs>/.test(text),
    'the first triangle\'s lines all shown, but where wiped, but in the knot');
  assert.ok(text.includes('\n.w { stroke: black; }\n'), 'a wipe takes off all it passes');
  // drawn in the knot's own colour; once drawn, the lines give way to the knot itself, so that it ends on exactly the
  // knot; and that fades, from 78% to 90%, and it starts again
  const has = (...rules) => rules.every((r) => text.includes(`${r}\n`));
  assert.ok(has('.l { stroke: white; animation: l 4s step-end infinite; }', '@keyframes l { 0% { opacity: 1; } 78%, 100% { opacity: 0; } }'), 'the lines, in the knot\'s own colour, until 78%');
  assert.ok(has('.k { fill: white; animation: k 4s step-end infinite; }', '@keyframes k { 0% { opacity: 0; } 78%, 100% { opacity: 1; } }'), 'then the knot itself, in its own colour');
  assert.ok(/<g class="i"><g class="l">.*<\/g><use class="k" href="#k"\/><\/g><\/svg>$/.test(text), 'both in one group');
  assert.ok(has('.i { animation: f 4s linear infinite; }', '@keyframes f { 0%, 78% { opacity: 1; } 90%, 100% { opacity: 0; } }'), 'which fades from 78% to 90% of the 4 s');
  // under the drawing, the knot itself, faint: a tab starting over still shows its knot
  assert.ok(text.includes('</defs><use class="g" href="#k"/><g class="i">') && text.includes('.g { fill: white; opacity: 0.22; }'), 'the knot, faint, under the drawing');
  assert.ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24" width="24" height="24">/.test(text), text.slice(0, 120));
  assert.ok(!/<title>|<script|style="/.test(text), 'nothing else of the file comes along');
  // the same knot, the same drawing: every tab showing it shows the same file
  assert.strictEqual(drawing(svg(KNOT)), text);
}

// the knot's colour is the file's, as its light and dark versions have it; a file filled the default way needs no rule;
// and the first triangle's lines are shown wherever the file's own box is
{
  const black = drawing(svg(KNOT, { fill: 'black' })), dark = drawing(svg(KNOT, { fill: '#0d0d0d', rule: '' }));
  const shown = (text) => text.replace(/<mask .*<\/mask>/, '').replace('.w { stroke: black; }', '');   // a mask's white and black aren't seen
  assert.ok(black && /\.l \{ stroke: black;/.test(black) && /\.k \{ fill: black;/.test(black) && /\.g \{ fill: black; opacity: 0\.22; \}/.test(black) && !/white/.test(shown(black)), 'drawn in black');
  assert.ok(dark && /\.l \{ stroke: #0d0d0d;/.test(dark) && /\.k \{ fill: #0d0d0d;/.test(dark) && !/white|black/.test(shown(dark)), 'or any colour');
  assert.ok(!/clip-rule|fill-rule/.test(dark), 'a knot filled the default way is trimmed the default way');
  assert.deepStrictEqual([read(dark).first.length, read(dark).second.length], [6, 6]);
  // a path that names no colour is drawn in its file's, and black where that names none either, as the icon itself is
  const unnamed = (root) => drawing(svg(KNOT).replace(' fill="white"', '').replace(' fill="none"', root));
  assert.strictEqual(unnamed(' fill="#0d0d0d"'), drawing(svg(KNOT, { fill: '#0d0d0d' })), 'the colour the file itself names');
  assert.strictEqual(unnamed(''), black, 'black, where none is named');
  const wide = drawing(svg(KNOT).replace('viewBox="0 0 24 24"', 'viewBox="-1, -2 26 28"'));
  assert.ok(/<mask id="m" maskUnits="userSpaceOnUse" x="-1" y="-2" width="26" height="28"><rect x="-1" y="-2" width="26" height="28" fill="white"\/>/.test(wide), 'a box of its own');
}

// the outline is read as an icon's file writes it: its petals' ends in curves, their corners rounded, still the knot
{
  const text = drawing(svg(knot(() => ({ curved: true }))));
  assert.ok(text, 'a knot whose petals end in curves is drawn');
  const { first, second } = read(text), rounds = [...first, ...second].flatMap((l) => l.parts).filter((g) => g.r > W);
  assert.strictEqual(rounds.length, 6);
  for (const g of rounds) assert.ok([0, 1, 2, 3, 4, 5].some((j) => near(dist(g.c, petal(j)), 0, 0.05) && near(g.r, RH + W / 2, 0.05)), `round each petal's end: ${JSON.stringify(g)}`);
}

// with petals a little larger, the first triangle's outer line goes more than half way round each before it meets the
// next side's (in the Codex extension's knots it goes just short of that)
{
  const size = { rh: 4.4, t: 6.8 }, { first } = read(drawing(svg(knot(() => size))));
  const rounds = first.flatMap((l) => l.parts).filter((g) => g.r);
  assert.strictEqual(rounds.length, 3);
  rounds.forEach((g, i) => {
    assert.ok(near(g.r, size.rh + W / 2) && near(dist(g.c, petal(FIRST[i], size)), 0, 0.02), `round the end of petal ${FIRST[i]} still: ${JSON.stringify(g)}`);
    assert.ok(g.l > Math.PI * g.r && near(out(g.to, FIRST[i] + 2), MIDDLE), `more than half way, to the line outside the next side: ${JSON.stringify(g)}`);
  });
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
    'a petal so short that the line round it starts in the next side\'s band': svg(knot((j) => (j === 3 ? { t: 4 } : {}))),
    'a petal so small that the line round it doesn\'t reach the triangle\'s next side': svg(knot((j) => (j === 3 ? { rh: 2.8 } : {}))),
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
