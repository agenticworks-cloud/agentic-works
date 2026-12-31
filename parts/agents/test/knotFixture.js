'use strict';
// A knot drawn for the tests (test/knotIcon.test.js, test/host.test.js), made the way the Codex extension's is, so that
// no test carries OpenAI's: a hexagon in the middle, its sides 2.6 from (12, 12); round it six bands 1.5 wide, each along
// a side of the hexagon and on past it, then turning to run outside the next side, from 3.5 out to 5, and round the end
// of a petal; between them six petals, each bounded by straight lines along the sides and an arc of radius 4.2 at its
// far end; and all of it in a circle. The sides are numbered from the hexagon's upper left, clockwise: 0 upper left,
// 1 upper right, 2 right, 3 lower right, 4 lower left, 5 left.
const MID = [12, 12], APOTHEM = 2.6, W = 1.5, D = 3.5, E = 5, RH = 4.2, T = 5.6;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const SIDES = [0, 1, 2, 3, 4, 5].map((j) => {
  const a = (240 + 60 * j) * Math.PI / 180, n = [Math.cos(a), Math.sin(a)];
  return { n, dir: [-n[1], n[0]], o: dot(n, MID) + APOTHEM };   // outward, the way round it clockwise, where it is
});
const side = (j) => SIDES[((j % 6) + 6) % 6];
const out = (p, j) => dot(side(j).n, p) - side(j).o;   // how far p is out from side j
/** Where the line `a` out from side j meets the line `b` out from side k. */
function meet(j, a, k, b) {
  const s = side(j), t = side(k), oa = s.o + a, ob = t.o + b, det = s.n[0] * t.n[1] - s.n[1] * t.n[0];
  return [(oa * t.n[1] - ob * s.n[1]) / det, (s.n[0] * ob - t.n[0] * oa) / det];
}
const corner = (j) => meet(j - 1, 0, j, 0);   // the hexagon's corner where side j starts
/** The centre of petal j's end, a circle of radius rh, t on along the side from its middle. */
const petal = (j, { rh = RH, t = T } = {}) => add(add(MID, side(j).n, APOTHEM + D - rh), side(j).dir, t);
const r3 = (v) => +v.toFixed(3);
const P = (p) => `${r3(p[0])} ${r3(p[1])}`;

/**
 * Petal j's outline: along side j 1.5 out, from the line of the side before it on to the next side's outer band; along
 * that band's outer edge to the end's circle; round the end; back along side j 3.5 out; and up the side before's line.
 * `curved`: its end drawn as four curves, and a corner rounded, as the Codex extension's are; `w`: the band inside it
 * this wide instead; `turn`: turned this many degrees round the middle; `mirror`: seen in a mirror (left for right);
 * `rh`, `t`: its end's radius, and how far along the side its end is.
 */
function petalPath(j, { curved = false, w = W, turn = 0, mirror = false, rh = RH, t = T } = {}) {
  const s = side(j), next = side(j + 1), c = petal(j, { rh, t });
  const p1 = meet(j, w, j - 1, 0), p2 = meet(j, w, j + 1, E);
  const b = dot(next.dir, sub(p2, c)), q = dot(sub(p2, c), sub(p2, c)) - rh * rh;
  if (q >= 0) throw new Error('the corner is outside the end\'s circle');
  const p3 = add(p2, next.dir, -b + Math.sqrt(b * b - q)), p4 = add(c, s.n, rh), p5 = meet(j, D, j - 1, 0);
  const a = turn * Math.PI / 180, x = mirror ? -1 : 1;
  const at = (p) => P([MID[0] + x * ((p[0] - MID[0]) * Math.cos(a) - (p[1] - MID[1]) * Math.sin(a)), MID[1] + (p[0] - MID[0]) * Math.sin(a) + (p[1] - MID[1]) * Math.cos(a)]);
  const sweep = mirror ? 1 : 0;
  if (!curved) return `M${at(p1)} L${at(p2)} L${at(p3)} A${rh} ${rh} 0 0 ${sweep} ${at(p4)} L${at(p5)} Z`;
  const k = 0.8 * Math.tan(Math.PI / 6);   // the corner, rounded
  let d = `M${at(p1)} L${at(add(p2, s.dir, -k))} Q${at(p2)} ${at(add(p2, next.dir, k))} L${at(p3)}`;
  const from = Math.atan2(p3[1] - c[1], p3[0] - c[0]), to = Math.atan2(s.n[1], s.n[0]);
  const span = ((from - to) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), step = span / 4;
  for (let i = 0; i < 4; i++) {   // each quarter of the end a curve whose control is where its ends' tangents meet
    const m = from - (i + 0.5) * step, e = from - (i + 1) * step, far = rh / Math.cos(step / 2);
    d += ` Q${at([c[0] + far * Math.cos(m), c[1] + far * Math.sin(m)])} ${at([c[0] + rh * Math.cos(e), c[1] + rh * Math.sin(e)])}`;
  }
  return `${d} L${at(p5)} Z`;
}
const HEXAGON = `M${[0, 1, 2, 3, 4, 5].map((j) => P(corner(j))).join(' L')} Z`;
const ROUND = 'M23.7 12 A11.7 11.7 0 1 1 0.3 12 A11.7 11.7 0 1 1 23.7 12 Z';
/** The knot's path data; `each(j)` the options of petal j (petalPath). */
const knot = (each = () => ({})) => [ROUND, HEXAGON, ...[0, 1, 2, 3, 4, 5].map((j) => petalPath(j, each(j)))].join(' ');
const KNOT = knot();
/** An icon's file of path data `d`, as the Codex extension's are made: white unless said, filled even-odd unless said. */
const svg = (d, { fill = 'white', rule = ' fill-rule="evenodd"', more = '' } = {}) => '<svg xmlns="http://www.w3.org/2000/svg" '
  + `width="24" height="24" fill="none" viewBox="0 0 24 24"><title>A knot</title><path d="${d}" fill="${fill}"${rule}${more}/></svg>`;

module.exports = { MID, W, D, E, RH, dot, add, sub, dist, side, out, meet, corner, petal, petalPath, HEXAGON, ROUND, knot, KNOT, svg, r3 };
