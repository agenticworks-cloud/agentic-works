'use strict';
// A working Claude tab's icon when the tab shows Claude's own (src/splashIcon.js, note 101): Claude's splash breathing,
// each ray pulling in toward the middle and back out at its own time, the middle staying put, the whole of it fading to
// a quarter and back. It is made as the tab
// starts working, from the icon of the Claude Code extension that is installed, so Agentic Works ships nothing of
// Claude's; an icon that isn't a splash of rays makes nothing, and the tab spins as before.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { breathing, splashIcons } = require('../src/splashIcon');

// A splash of 8 rays round (12, 12), drawn for this test: its rays' tips at 0°, 45°, … 315° (clockwise from the right,
// as y grows downward), of different lengths, and the valleys between them 3 from the middle, at 22.5°, 67.5°, …;
// the ray at 45° leans, its tip at (16.5, 18.5), so it points away from its base, not from the middle; and the one at
// 135° has a shoulder on its way out, (8, 17.8), as far out as a short ray's tip, and still that one ray's
const D = 'M14.772 10.852 L22 12 L14.772 13.148 L16.5 18.5 L13.148 14.772 L12 23 L10.852 14.772 L8 17.8 L8.2 17 '
  + 'L5.636 18.364 L9.228 13.148 L2 12 L9.228 10.852 L6.697 6.697 L10.852 9.228 L12 1 L13.148 9.228 L18.01 5.99 Z';
// the same outline as an icon's file has it: relative moves, a move to a tip drawn as an arc, numbers run together
// ("-3.352-3.728", "3.028.2-.8"), a command repeated without its letter, and a point added halfway along one ray's side
const D_COMPACT = 'M14.772 10.852l7.228 1.148-7.228 1.148 1.728 5.352-3.352-3.728a20 20 0 01-1.148 8.228l-1.148-8.228'
  + '-2.852 3.028.2-.8-2.564 1.364 3.592-5.216-7.228-1.148l3.614-.574 3.614-.574-2.531-4.155 4.155 2.531 1.148-8.228 1.148 8.228 4.862-3.238z';
const ORANGE = '#D97757';
const svg = (d, more = '') => `<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>A splash</title><path d="${d}" fill="${ORANGE}" fill-rule="nonzero"${more}></path></svg>`;

// Each ray's base (halfway between the valleys either side of it) and the way it points, worked out by hand from D
const RAYS = [[14.772, 12, 0], [13.96, 13.96, 60.774], [12, 14.772, 90], [10.04, 13.96, 135], [9.228, 12, 180],
  [10.04, 10.04, 225], [12, 9.228, 270], [13.96, 10.04, 315]];
const VALLEYS = [[14.772, 10.852], [14.772, 13.148], [13.148, 14.772], [10.852, 14.772], [9.228, 13.148], [9.228, 10.852],
  [10.852, 9.228], [13.148, 9.228]];

/** What an icon's animation says about each ray: where it pulls in toward, which way, how far, and when. */
function rays(out) {
  const turns = {};
  for (const m of out.matchAll(/@keyframes (\w+) \{ 0%, 100% \{ transform: rotate\((-?[\d.]+)deg\) scale\(1, 1\) rotate\(-?[\d.]+deg\); \} 50% \{ transform: rotate\(-?[\d.]+deg\) scale\(([\d.]+), 1\)/g)) {
    turns[m[1]] = { angle: ((Number(m[2]) % 360) + 360) % 360, depth: Number(m[3]) };
  }
  return [...out.matchAll(/transform-origin: (-?[\d.]+)px (-?[\d.]+)px; animation: (\w+) ([\d.]+)s ease-in-out (-?[\d.]+)s infinite;/g)]
    .map((m) => ({ x: Number(m[1]), y: Number(m[2]), ...turns[m[3]], time: m[4] + '/' + m[5] }));
}
const near = (a, b) => Math.abs(a - b) < 0.01;
const points = (s) => s.trim().split(/\s+/).map((p) => p.split(',').map(Number));

// the splash breathes: each of its rays pulls in toward its own base, along the way it points, and back out
{
  const out = breathing(svg(D));
  assert.ok(out, 'a splash of rays is made to breathe');
  const got = rays(out);
  assert.strictEqual(got.length, RAYS.length, 'one moving ray for each of the splash\'s rays');
  for (const [x, y, angle] of RAYS) {
    const r = got.find((g) => near(g.x, x) && near(g.y, y));
    assert.ok(r, `a ray pulling in toward (${x}, ${y}); got ${JSON.stringify(got.map((g) => [g.x, g.y]))}`);
    assert.ok(near(r.angle, angle), `the ray at (${x}, ${y}) points at ${angle}°, got ${r.angle}`);
    assert.ok(r.depth > 0 && r.depth < 1, `and pulls in, partway, then back out (${r.depth})`);
  }
  assert.strictEqual(new Set(got.map((g) => g.time)).size, got.length, 'each ray at its own time');
  // the middle stays put: the splash inside its valleys, still (inside the group that fades, below)
  const still = /<\/defs>(?:<g class="\w+">)?<use href="#\w+" clip-path="url\(#(\w+)\)"\/>/.exec(out);
  assert.ok(still, 'part of the splash is drawn still, outside every moving ray');
  const hub = new RegExp(`<clipPath id="${still[1]}"><polygon points="([^"]+)"/></clipPath>`).exec(out);
  assert.ok(hub, 'that part is the middle, inside the valleys');
  assert.deepStrictEqual(points(hub[1]).map((p) => p.map((v) => v.toFixed(3))).sort(), VALLEYS.map((p) => p.map((v) => v.toFixed(3))).sort());
  // Claude's own shape and colour, at the icon's own size: what moves is the icon's path, not a drawing of ours
  assert.ok(out.includes(`d="${D}"`) && out.includes(`fill="${ORANGE}"`) && out.includes('fill-rule="nonzero"'));
  assert.ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24" width="1em" height="1em">/.test(out), out.slice(0, 120));
  assert.ok(!/<title>|<script|style="/.test(out), 'nothing else of the file comes along');
  // the same icon, the same breathing: every tab showing it is the same file, so they breathe in step
  assert.strictEqual(breathing(svg(D)), out);
}

// moving rays alone are hard to see at a tab's size: the whole splash also fades to a quarter and back, every 1.2 s,
// smoothly, for as long as the tab works; the middle and every ray fade together, as one
{
  const out = breathing(svg(D));
  const fade = /@keyframes (\w+) \{ 0%, 100% \{ opacity: 1; \} 50% \{ opacity: 0\.25; \} \}/.exec(out);
  assert.ok(fade, 'a fade to a quarter and back');
  const group = new RegExp(`\\.(\\w+) \\{ animation: ${fade[1]} 1\\.2s ease-in-out infinite; \\}`).exec(out);
  assert.ok(group, 'every 1.2 s, smoothly, without end');
  const drawn = new RegExp(`</defs><g class="${group[1]}">((?:<use [^>]*/>|<g class="\\w+"><use [^>]*/></g>)+)</g></svg>$`).exec(out);
  assert.ok(drawn, 'one group round all that is drawn');
  assert.strictEqual(drawn[1].match(/<use /g).length, RAYS.length + 1, 'the middle and every ray');
}

// the outline is read as an icon's file writes it: the compact form of the same splash breathes the same
{
  const a = breathing(svg(D)), b = breathing(svg(D_COMPACT));
  assert.ok(b, 'compact path data is read');
  assert.strictEqual(b.replace(D_COMPACT, D), a, 'the same rays, the same middle, the same times');
}

// an icon that isn't a splash of rays makes nothing: its tab spins, as it did
{
  const octagon = 'M22 12 L19.071 19.071 L12 22 L4.929 19.071 L2 12 L4.929 4.929 L12 2 L19.071 4.929 Z';
  const three = 'M22 12 L13 13.5 L7 20.66 L11 12 L7 3.34 L13 10.5 Z';   // three rays: a shape, not a splash
  const cases = {
    'no rays': svg(octagon),
    'too few rays to be a splash': svg(three),
    'no path': '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#D97757"/></svg>',
    'two paths': svg(D).replace('</svg>', `<path d="${octagon}"/></svg>`),
    'a path moved by a transform': svg(D, ' transform="rotate(10 12 12)"'),
    'a group moved by a transform': svg(D).replace('<path', '<g transform="scale(2)"><path').replace('</path>', '</path></g>'),
    'a style of its own': svg(D).replace('<path', '<style>path { transform: scale(2) }</style><path'),
    'path data that is not path data': svg(`${D}"/><script>alert(1)</script><path d="M0 0`),
    'a fill that is not a colour': svg(D).replace(`fill="${ORANGE}"`, 'fill="url(#x) red;}"'),
    'no viewBox': svg(D).replace(' viewBox="0 0 24 24"', ''),
    'not an svg': 'a splash, honest',
    'nothing': '',
  };
  for (const [what, text] of Object.entries(cases)) assert.strictEqual(breathing(text), null, what);
  assert.strictEqual(breathing(undefined), null);
}

// the file: made once in the part's storage for each icon, named after what it is made from, and shared
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-splash-'));
  try {
    const glyph = path.join(tmp, 'claude-logo.svg'); fs.writeFileSync(glyph, svg(D));
    const dir = path.join(tmp, 'storage', 'working-icons'), said = [];
    const icons = splashIcons({ dir, log: (l) => said.push(l) });
    const f = icons.file(glyph);
    assert.ok(f && path.dirname(f) === dir && /\.svg$/.test(f), String(f));
    assert.strictEqual(fs.readFileSync(f, 'utf8'), breathing(svg(D)), 'the splash breathing, in a folder made for it');
    assert.strictEqual(icons.file(glyph), f, 'asked again: the same file');
    assert.strictEqual(splashIcons({ dir }).file(glyph), f, 'another window: the same file, so its tabs breathe in step too');
    assert.deepStrictEqual(fs.readdirSync(dir), [path.basename(f)], 'one file for the icon');
    // Claude Code updated, its icon with it: a file for the new icon; the old one is left for windows still showing it
    const newer = path.join(tmp, 'claude-logo-2.svg'); fs.writeFileSync(newer, svg(D_COMPACT));
    const g = icons.file(newer);
    assert.ok(g && g !== f && fs.existsSync(f), 'a new file for a new icon');
    assert.strictEqual(fs.readFileSync(g, 'utf8'), breathing(svg(D_COMPACT)));
    assert.deepStrictEqual(said, [], 'nothing went wrong');
    // an icon that is not a splash: no file, and the log says why the tab spins
    const odd = path.join(tmp, 'odd.svg'); fs.writeFileSync(odd, '<svg viewBox="0 0 24 24"><circle r="1"/></svg>');
    assert.strictEqual(icons.file(odd), null);
    assert.deepStrictEqual(fs.readdirSync(dir).length, 2, 'nothing written for it');
    assert.ok(/isn't a splash of rays/.test(said.pop() || ''), 'said');
    // an icon that can't be read, a folder that can't be written: no file, said, and nothing thrown
    assert.strictEqual(icons.file(path.join(tmp, 'gone.svg')), null);
    assert.ok(/gone\.svg/.test(said.pop() || ''), 'the missing icon is named');
    assert.strictEqual(icons.file(path.join(tmp, 'gone.svg')), null);
    assert.deepStrictEqual(said, [], 'asked again, as each tab starts working: said once only');
    const blocked = path.join(tmp, 'a-file'); fs.writeFileSync(blocked, '');
    const stuck = splashIcons({ dir: path.join(blocked, 'working-icons'), log: (l) => said.push(l) });
    assert.strictEqual(stuck.file(glyph), null);
    assert.ok(said.length === 1, 'the folder that could not be made is said');
    assert.strictEqual(stuck.file(glyph), null);
    assert.strictEqual(said.length, 1, 'and asked again, said once only');
    assert.strictEqual(icons.file(''), null);
    assert.strictEqual(icons.file(undefined), null);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

console.log('splashIcon tests passed');
