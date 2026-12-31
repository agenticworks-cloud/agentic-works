'use strict';
// A working Codex tab's icon when the tab shows the Codex extension's knot (note 101, "A working Codex tab draws its
// knot"): the knot drawn, the way the company's mark is drawn while a tab works (Sean, 2026-12-05: "i want to have it
// similar to [company's] animation. so the 2 triangles will be drawn", then "each triangle is double lined, so the double
// line will be drawn"). The knot is six bands woven round a hexagon: each runs along a side of the hexagon and on past
// it, turns to run outside the next side, and curls round the end of the petal there. So each side of the hexagon has
// two lines, its own band along it and the band before's outside it, and every other side makes a triangle: one
// triangle is drawn a side at a time, each side's two lines together, the outer one curling round its petal; then the
// other triangle; then it fades and starts again, every 4 s, on the company drawing's clock. The first triangle is drawn
// whole, its lines running on, unbroken, where the knot's go under the other triangle's; the second is drawn as the knot
// has it, and what of the first runs on across a side of it is wiped off just behind its pens, so that each crossing
// turns into the knot's as the second triangle comes to it (Sean, 2026-12-29: "can we do that in continuous lines and gets
// fixed when the second one overlaps?"). Drawn, it is the knot itself. Under it, the knot, faint. It is made from the
// knot of the Codex extension that is installed, so Agentic Works ships nothing of OpenAI's: the knot's one outline is
// read for its hexagon, its petals' straight sides (how wide the bands are, and where they run) and their ends
// (circles), and the new icon draws a pen along the middle of each band, the second triangle's trimmed to the knot's own
// outline. An icon that isn't such a knot makes nothing, and the tab spins as before. The file is named after what is in
// it (src/iconFiles.js); the Agents part gives the window's drawing tabs a copy of it each time one starts, as it does
// the company's drawing (src/workingIcon.js), so that they draw in step.
const { onePath, iconFiles } = require('./iconFiles');

const SECONDS = 4, DRAWN = 78, FADED = 90;   // the company's drawing's clock: every 4 s, drawn by 78%, faded out by 90%
// the sides, numbered clockwise from the hexagon's upper left, in the order drawn: the left, the upper right, the lower
// right (one triangle); then the upper left, the right, the lower left (the other)
const ORDER = [5, 1, 3, 0, 2, 4];
const GHOST = 0.22;      // the knot under the drawing, this faint
const WHOLE = 1.04;      // the first triangle's pen, this many bands wide: nothing trims its lines, so a band and a hair
const PEN = 1.42;        // the second's: a band is wider round a petal's end; the knot's outline trims the rest
const BEND = 0.65;       // a band turns its corner on a bend this many bands across
const OVERLAP = 0.6;     // a line runs on this many bands past where it meets another, so that no seam shows
const BEHIND = 0.8;      // a wipe keeps this many bands behind the pens
const ALONG = Math.sin(3 * Math.PI / 180);   // a petal's straight side is along a side of the hexagon within 3°
const CORNER = 3;        // the hexagon's corners turn 60° within 3°,
const SAME = 0.1;        // its sides are as long as each other, and the bands as wide as each other and as far out, within 10%
const ROUND = 0.05;      // and a petal's end is a circle within 5% of its radius

const f = (v) => +v.toFixed(3);
const pc = (v) => +v.toFixed(2);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = (vs) => vs.reduce((s, v) => s + v, 0) / vs.length;
const P = (p) => `${f(p[0])} ${f(p[1])}`;

/**
 * The outlines of path data `d`: each { segs }, a segment { kind: 'L' | 'Q' | 'C' | 'A', from, to, ctl?, arc? } with
 * absolute points (ctl: a curve's controls; arc: { rx, ry, large, sweep }); a Z short of its outline's start closes it
 * with a line. Null when it can't be read.
 */
function outlines(d) {
  const s = String(d), NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  let i = 0, cmd = '', x = 0, y = 0, cur = null, last = null;   // last: the curve before, for S and T
  const all = [];
  const skip = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const num = () => { skip(); NUM.lastIndex = i; const m = NUM.exec(s); if (!m) throw new Error('number'); i = NUM.lastIndex; return Number(m[0]); };
  const flag = () => { skip(); if (s[i] !== '0' && s[i] !== '1') throw new Error('flag'); return s[i++] === '1'; };
  const seg = (kind, to, more) => {
    if (!cur) { cur = { start: [x, y], segs: [] }; all.push(cur); }   // drawing on after a Z: a new outline, from there
    cur.segs.push({ kind, from: [x, y], to, ...more });
    [x, y] = to;
  };
  try {
    for (skip(); i < s.length; skip()) {
      if (/[a-zA-Z]/.test(s[i])) cmd = s[i++];
      else if (!cmd) return null;   // numbers with no command to take them
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      const pt = () => { const px = num(), py = num(); return rel ? [x + px, y + py] : [px, py]; };
      const mirror = (k) => (last && last.kind === k ? [2 * x - last.ctl[0], 2 * y - last.ctl[1]] : [x, y]);
      let curve = null;
      switch (C) {
        case 'M': [x, y] = pt(); cur = { start: [x, y], segs: [] }; all.push(cur); cmd = rel ? 'l' : 'L'; break;
        case 'L': seg('L', pt()); break;
        case 'H': { const v = num(); seg('L', [rel ? x + v : v, y]); break; }
        case 'V': { const v = num(); seg('L', [x, rel ? y + v : v]); break; }
        case 'C': case 'S': {
          const c1 = C === 'C' ? pt() : mirror('C'), c2 = pt(), to = pt();
          seg('C', to, { ctl: [c1, c2] }); curve = { kind: 'C', ctl: c2 }; break;
        }
        case 'Q': case 'T': {
          const c1 = C === 'Q' ? pt() : mirror('Q'), to = pt();
          seg('Q', to, { ctl: [c1] }); curve = { kind: 'Q', ctl: c1 }; break;
        }
        case 'A': {
          const rx = num(), ry = num(); num(); const large = flag(), sweep = flag(), to = pt();
          seg('A', to, { arc: { rx: Math.abs(rx), ry: Math.abs(ry), large, sweep } }); break;
        }
        case 'Z':
          if (cur && dist([x, y], cur.start) > 1e-9) seg('L', cur.start);
          if (cur) [x, y] = cur.start;
          cur = null; cmd = ''; break;
        default: return null;
      }
      last = curve;
    }
  } catch (_) { return null; }
  return all.map((o) => ({ segs: o.segs.filter((g) => dist(g.from, g.to) > 1e-6) })).filter((o) => o.segs.length);
}

/** Points along a segment: its ends, and for a curve some between. */
function along(g) {
  if (g.kind === 'L') return [g.from, g.to];
  if (g.kind === 'A') {   // the middle of the arc: out from its chord's, on the side its sweep goes
    const ch = dist(g.from, g.to), rho = Math.max((g.arc.rx + g.arc.ry) / 2, ch / 2), h = Math.sqrt(Math.max(0, rho * rho - ch * ch / 4));
    const u = [(g.to[1] - g.from[1]) / ch, -(g.to[0] - g.from[0]) / ch], k = (g.arc.large ? rho + h : rho - h) * (g.arc.sweep ? 1 : -1);
    return [g.from, add([(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2], u, k), g.to];
  }
  const p = [g.from, ...g.ctl, g.to], at = (t) => (p.length === 3
    ? [0, 1].map((i) => (1 - t) ** 2 * p[0][i] + 2 * (1 - t) * t * p[1][i] + t ** 2 * p[2][i])
    : [0, 1].map((i) => (1 - t) ** 3 * p[0][i] + 3 * (1 - t) ** 2 * t * p[1][i] + 3 * (1 - t) * t ** 2 * p[2][i] + t ** 3 * p[3][i]));
  return [0, 0.25, 0.5, 0.75, 1].map(at);
}

/** The circle nearest `pts` (least squares), { c, r, off: how far the farthest of them is off it }; null if there is none. */
function circleOf(pts) {
  if (pts.length < 3) return null;
  const m = [mean(pts.map((p) => p[0])), mean(pts.map((p) => p[1]))];
  let uu = 0, uv = 0, vv = 0, uz = 0, vz = 0, zz = 0;
  for (const p of pts) {
    const u = p[0] - m[0], v = p[1] - m[1], z = u * u + v * v;
    uu += u * u; uv += u * v; vv += v * v; uz += u * z; vz += v * z; zz += z;
  }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-12) return null;   // in a line
  const a = (-uz * vv + vz * uv) / det, b = (-vz * uu + uz * uv) / det;
  const c = [m[0] - a / 2, m[1] - b / 2], r = Math.sqrt((a * a + b * b) / 4 + zz / pts.length);
  return { c, r, off: Math.max(...pts.map((p) => Math.abs(dist(p, c) - r))) };
}

/** The line `off` out from side `s`, { n, o }: the points p with n·p = o. */
const line = (s, off) => ({ n: s.n, o: s.o + off });
/** Where two lines that aren't along each other meet. */
function meet(a, b) {
  const det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
  return [(a.o * b.n[1] - b.o * a.n[1]) / det, (a.n[0] * b.o - b.n[0] * a.o) / det];
}

/**
 * The knot in outlines `all`: its hexagon's six sides, clockwise from the upper left (each { n: outward, o, dir: the way
 * round, clockwise, w: its band's width, out: how far out the middle of the band outside it is, edge: how far out that
 * band's outer edge is }), and each side's petal's end, { c, r }; null if it isn't such a knot.
 */
function knotOf(all) {
  if (!all || all.length !== 8) return null;   // the outline, the hexagon, six petals
  const hexes = all.filter((o) => o.segs.length === 6 && o.segs.every((g) => g.kind === 'L'));
  if (hexes.length !== 1) return null;
  const hex = hexes[0].segs, mid = [mean(hex.map((g) => g.from[0])), mean(hex.map((g) => g.from[1]))];
  const heading = (g) => Math.atan2(g.to[1] - g.from[1], g.to[0] - g.from[0]) * 180 / Math.PI;
  const turns = hex.map((g, i) => ((heading(hex[(i + 1) % 6]) - heading(g) + 540) % 360) - 180);
  if (!turns.every((t) => Math.abs(Math.abs(t) - 60) <= CORNER && Math.sign(t) === Math.sign(turns[0]))) return null;
  const lengths = hex.map((g) => dist(g.from, g.to)), size = mean(lengths);
  if (!lengths.every((l) => Math.abs(l - size) <= SAME * size)) return null;
  const sides = hex.map((g) => {
    const l = dist(g.from, g.to);
    let n = [(g.to[1] - g.from[1]) / l, -(g.to[0] - g.from[0]) / l];
    if (dot(sub(g.from, mid), n) < 0) n = [-n[0], -n[1]];
    return { n, o: dot(n, g.from), dir: [-n[1], n[0]], mid: [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2] };
  });
  const from = (s) => (Math.atan2(s.n[1], s.n[0]) * 180 / Math.PI - 210 + 720) % 360;   // from the upper left, clockwise
  sides.sort((a, b) => from(a) - from(b));
  // the outline is the biggest; the rest are the petals
  const box = (o) => { const ps = o.segs.flatMap(along); const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const rest = all.filter((o) => o !== hexes[0]).map((o) => ({ o, b: box(o) }));
  rest.sort((a, b) => (b.b[2] - b.b[0]) * (b.b[3] - b.b[1]) - (a.b[2] - a.b[0]) * (a.b[3] - a.b[1]));
  const [outline, ...petals] = rest;
  if (!petals.every(({ b }) => b[0] >= outline.b[0] && b[1] >= outline.b[1] && b[2] <= outline.b[2] && b[3] <= outline.b[3])) return null;
  // each side's three straight edges outside it, along it: the outer edge of its band, then the inner and outer edges
  // of the band outside it; the first two are its petal's, the third the petal before's, as the bands go round
  // clockwise (which its petal's end says, ahead along the side: a knot woven the other way has its ends behind)
  const edges = sides.map((s) => {
    const got = [];
    petals.forEach(({ o }, p) => o.segs.forEach((g) => {
      const l = dist(g.from, g.to), u = dot(s.n, [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2]) - s.o;
      if (g.kind === 'L' && l >= 0.2 * size && Math.abs(dot(sub(g.to, g.from), s.n)) / l <= ALONG && u > 0.1 * size) got.push({ u, p });
    }));
    return got.sort((a, b) => a.u - b.u);
  });
  if (!edges.every((e) => e.length === 3 && e[1].u - e[0].u > 0.1 * size && e[2].u - e[1].u > 0.1 * size)) return null;
  const own = edges.map((e) => e[0].p);
  if (!edges.every((e, j) => e[1].p === own[j]) || new Set(own).size !== 6) return null;
  const w = mean(edges.map((e) => e[0].u)), d = mean(edges.map((e) => e[1].u));
  if (!edges.every((e) => Math.abs(e[0].u - w) <= SAME * w && Math.abs(e[1].u - d) <= SAME * d && Math.abs(e[2].u - e[1].u - e[0].u) <= 1.5 * SAME * e[0].u)) return null;
  // each petal's end: its long curves, a circle, tangent to the inner edge of the band outside its side, ahead along it
  const ends = sides.map((s, j) => {
    const pts = petals[own[j]].o.segs.filter((g) => g.kind !== 'L' && dist(g.from, g.to) >= w).flatMap(along);
    const c = circleOf(pts);
    if (!c || c.r < w || c.r > 10 * w || c.off > ROUND * c.r) return null;
    if (Math.abs(dot(s.n, c.c) - s.o - (edges[j][1].u - c.r)) > w / 4 || dot(sub(c.c, s.mid), s.dir) <= 0) return null;
    return c;
  });
  if (ends.some((c) => !c)) return null;
  return { w, sides: sides.map((s, j) => ({ ...s, w: edges[j][0].u, out: (edges[j][1].u + edges[j][2].u) / 2, edge: edges[j][2].u, end: ends[j] })) };
}

/**
 * A line, as { d, length }: from `from` on to each of `to` in turn, straight to a point, or to { p, r, turn } round to p,
 * clockwise.
 */
function lineOf(from, ...to) {
  let d = `M${P(from)}`, length = 0, at = from;
  for (const g of to) {
    if (g.r) { d += ` A${f(g.r)} ${f(g.r)} 0 ${g.turn > Math.PI ? 1 : 0} 1 ${P(g.p)}`; length += g.r * g.turn; at = g.p; }
    else { d += ` L${P(g)}`; length += dist(at, g); at = g; }
  }
  return { d, length };
}

/**
 * What is drawn for each side k of the hexagon, its two lines each time as [outer, inner], each { d, length }:
 * - woven, as the knot has them, for the triangle drawn second. The outer one: the band before's, round its bend and
 *   along the middle of the line outside the side, then round the end of the side's petal until it is in the band outside
 *   side k + 1. The inner one: the side's own band, along its middle, from the hexagon's corner, where it comes out from
 *   under the band before, on past the next corner and round its bend, onto the line outside side k + 1.
 * - whole, for the triangle drawn first: the same two running on, unbroken, each to where it meets the one of that
 *   triangle's next side, k + 2, and a little along that.
 * And the side's wipe, { d, length, width }: between the middles of its two lines, as far as the first triangle's runs
 * on across them, round the petal before. Null if the petals' ends don't come where such lines can be drawn.
 */
function linesOf({ w, sides }) {
  const at = (all, k) => all[(k + 6) % 6], over = OVERLAP * w;
  // each side's own band: its middle, where it starts, at the hexagon's corner, and its bend, from `a` round to b.p
  const bands = sides.map((s, k) => {
    const next = at(sides, k + 1), middle = line(s, s.w / 2), corner = meet(line(at(sides, k - 1), 0), line(s, 0));
    const turn = Math.acos(dot(s.dir, next.dir)), r = BEND * w, t = r * Math.tan(turn / 2), B = meet(middle, line(next, next.out));
    return { dir: s.dir, middle, start: add(corner, s.n, s.w / 2), a: add(B, s.dir, -t), b: { p: add(B, next.dir, t), r, turn } };
  });
  // round each petal's end: the circle through the middle of the band there, met by the straight part at its foot, and
  // where each kind of line leaves it
  const curls = sides.map((s, k) => {
    const next = at(sides, k + 1), then = at(sides, k + 2), r = s.end.r + w / 2;
    const foot = add(s.end.c, s.n, s.o + s.out - dot(s.n, s.end.c)), c = add(foot, s.n, -r), a0 = Math.atan2(s.n[1], s.n[0]);
    /** How far round, clockwise from the foot, it comes back in over the line `off` out from side `t`; NaN if it never does. */
    const back = (t, off) => (Math.atan2(t.n[1], t.n[0]) - a0 + 2 * Math.PI) % (2 * Math.PI) + Math.acos((t.o + off - dot(t.n, c)) / r);
    const upTo = (turn) => ({ p: add(c, [Math.cos(a0 + turn), Math.sin(a0 + turn)], r), r, turn });
    const woven = back(next, next.edge) + over / r, whole = back(then, then.out);
    if (dot(next.n, foot) <= next.o + next.edge || Number.isNaN(woven + whole)) return null;
    return { c, r, foot, woven: upTo(woven), whole: upTo(whole) };
  });
  if (curls.some((c) => !c)) return null;
  return sides.map((s, k) => {
    const own = bands[k], before = at(bands, k - 1), next = at(bands, k + 1), then = at(bands, k + 2), curl = curls[k];
    const width = s.out - s.w / 2, midway = (x) => add(add(own.start, s.n, width / 2), s.dir, x);   // between the two lines, x along the side
    const petal = at(curls, k - 1), reach = dot(sub(petal.c, own.start), s.dir) + petal.r + w;
    return {
      woven: [lineOf(before.a, before.b, curl.foot, curl.woven), lineOf(own.start, own.a, own.b, add(own.b.p, next.dir, over))],
      whole: [lineOf(before.b.p, curl.foot, curl.whole, add(next.b.p, then.dir, over)),
        lineOf(own.start, meet(own.middle, then.middle), add(then.start, then.dir, over))],
      wipe: { ...lineOf(midway(-BEHIND * w), midway(reach)), width },
    };
  });
}

/** `svg`'s knot, drawn, as the text of an .svg; null when it isn't one outline making such a knot. */
function drawing(svg) {
  const icon = onePath(svg);
  if (!icon) return null;
  const { d, fill, rule, box, size, rootFill } = icon;
  const paint = fill !== undefined ? fill : rootFill !== undefined ? rootFill : 'black';
  if (/^(none|transparent)$/i.test(paint)) return null;   // nothing to draw it with
  const knot = knotOf(outlines(d)), lines = knot && linesOf(knot);
  if (!lines) return null;
  // a sixth of the drawing for each side: the first triangle's two lines both take all of it, so that neither waits for
  // the other; the second's go at one pace, their wipe with them
  const slot = DRAWN / 6, times = [], first = [], second = [], wipes = [];
  const drawn = (l, from, time, more = '') => {
    times.push([from, from + time]);
    return `<path class="s${times.length - 1}"${more} pathLength="1" d="${l.d}"/>`;
  };
  ORDER.forEach((k, i) => {
    const { woven, whole, wipe } = lines[k], from = i * slot, pace = slot / woven[0].length;
    if (i < 3) first.push(...whole.map((l) => drawn(l, from, slot)));
    else {
      second.push(...woven.map((l) => drawn(l, from, pace * l.length)));
      wipes.push(drawn(wipe, from, pace * wipe.length, ` stroke-width="${f(wipe.width)}"`));
    }
  });
  const css = [
    `.g { fill: ${paint}; opacity: ${GHOST}; }`,
    `.i { animation: f ${SECONDS}s linear infinite; }`,
    `.l, .w { fill: none; stroke-linejoin: round; stroke-dasharray: 1 2; stroke-dashoffset: 1; }`,
    `.l { stroke: ${paint}; animation: l ${SECONDS}s step-end infinite; }`,
    `.w { stroke: black; }`,
    `.k { fill: ${paint}; animation: k ${SECONDS}s step-end infinite; }`,
    `@keyframes f { 0%, ${DRAWN}% { opacity: 1; } ${FADED}%, 100% { opacity: 0; } }`,
    `@keyframes l { 0% { opacity: 1; } ${DRAWN}%, 100% { opacity: 0; } }`,   // drawn, the lines give way to the knot itself
    `@keyframes k { 0% { opacity: 0; } ${DRAWN}%, 100% { opacity: 1; } }`,
    ...times.map(([a, b], j) => `@keyframes s${j} { ${pc(a) > 0 ? `0%, ${pc(a)}%` : '0%'} { stroke-dashoffset: 1; } ${pc(b)}%, 100% { stroke-dashoffset: 0; } }\n.s${j} { animation: s${j} ${SECONDS}s linear infinite; }`),
  ];
  const [x, y, wide, high] = box.split(/[\s,]+/), region = `x="${x}" y="${y}" width="${wide}" height="${high}"`;
  // the mask lets all of the first triangle's lines show but where a wipe has passed, and what is in the knot there too
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${size}><style>\n${css.join('\n')}\n</style>`
    + `<defs><path id="k" d="${d}"${rule === 'evenodd' ? ' fill-rule="evenodd" clip-rule="evenodd"' : ''}/><clipPath id="c"><use href="#k"/></clipPath>`
    + `<mask id="m" maskUnits="userSpaceOnUse" ${region}><rect ${region} fill="white"/><g class="w">${wipes.join('')}</g><use href="#k" fill="white"/></mask></defs>`
    + `<use class="g" href="#k"/><g class="i"><g class="l"><g stroke-width="${f(WHOLE * knot.w)}" mask="url(#m)">${first.join('')}</g>`
    + `<g stroke-width="${f(PEN * knot.w)}" clip-path="url(#c)">${second.join('')}</g></g><use class="k" href="#k"/></g></svg>`;
}

/**
 * The drawn knots' files, in `dir` (the Agents part's storage): file(icon) is the path of the one made from the Codex
 * extension's knot at `icon` (its light or its dark one), written the first time it is asked for, or null when it can't
 * be (said to `log`). Nothing here throws.
 */
function knotIcons({ dir, log = () => {} }) {
  return iconFiles({ dir, log, name: 'codex', make: drawing, says: 'a working Codex tab\'s icon', not: 'isn\'t a knot' });
}

module.exports = { drawing, knotIcons };
