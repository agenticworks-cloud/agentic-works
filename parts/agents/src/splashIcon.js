'use strict';
// A working Claude tab's icon when the tab shows Claude's own (note 101, "Claude's splash breathes while its tab
// works"): Claude's splash breathing, each ray pulling in toward the middle and back out at its own time, while the
// middle stays put. It is made from the icon of the Claude Code extension that is installed, so Agentic Works ships
// nothing of Claude's: the icon's one outline is split into its rays (each one's tip, and the valleys either side of
// it, nearest the middle), and the new icon draws the outline once still, clipped to the middle, and once for each ray,
// clipped to it and squeezed toward its base along the way it points. An icon that isn't one outline making a splash
// of rays makes nothing, and the tab spins as before. VS Code runs one animation for each file, shared by every tab
// showing it: the file is named after what is in it, so every window's working tabs show one and breathe in step.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIN_RAYS = 5;    // fewer is a shape, not a splash
const TIP = 0.6;       // a ray's tip is at least this far out, as a share of the farthest point's distance
const DEEP = 0.7;      // and between two rays the outline comes in to under this share of the shorter one
const PULL = 0.45;     // a ray pulled in is this share of its length
const PERIODS = [1.5, 1.8, 1.6, 1.4, 1.7, 1.9];   // seconds a ray takes to pull in and back out, ray by ray
const PATH_DATA = /^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]+$/;
const COLOUR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d\s.,%]+\))$/;
const SIZE = /^\d+(\.\d+)?(px|em)?$/;
const PATH_ATTRS = new Set(['d', 'fill', 'fill-rule', 'id', 'class']);

const f = (v) => +v.toFixed(3);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** The points an outline goes through, each command's end (a curve's is near enough to find rays); null if unreadable. */
function outline(d) {
  const s = String(d), NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '', subpaths = 0;
  const skip = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const num = () => { skip(); NUM.lastIndex = i; const m = NUM.exec(s); if (!m) throw new Error('number'); i = NUM.lastIndex; return Number(m[0]); };
  const flag = () => { skip(); if (s[i] !== '0' && s[i] !== '1') throw new Error('flag'); return s[i++] === '1'; };
  const to = (a, b, rel) => { x = rel ? x + a : a; y = rel ? y + b : b; };
  const pts = [];
  try {
    for (skip(); i < s.length; skip()) {
      if (/[a-zA-Z]/.test(s[i])) cmd = s[i++];
      else if (!cmd) return null;               // numbers with no command to take them
      const rel = cmd === cmd.toLowerCase();
      switch (cmd.toUpperCase()) {
        case 'M': to(num(), num(), rel); sx = x; sy = y; subpaths++; cmd = rel ? 'l' : 'L'; break;
        case 'L': case 'T': to(num(), num(), rel); break;
        case 'H': x = rel ? x + num() : num(); break;
        case 'V': y = rel ? y + num() : num(); break;
        case 'C': num(); num(); num(); num(); to(num(), num(), rel); break;
        case 'S': case 'Q': num(); num(); to(num(), num(), rel); break;
        case 'A': num(); num(); num(); flag(); flag(); to(num(), num(), rel); break;
        case 'Z': x = sx; y = sy; cmd = ''; continue;   // back to the start, already counted
        default: return null;
      }
      pts.push([x, y]);
    }
  } catch (_) { return null; }
  return subpaths === 1 ? pts : null;
}

/** The splash's rays round its middle, in the outline's order: tips, and the valley after each; null if not a splash. */
function raysOf(pts) {
  const n = pts.length;
  if (n < 2 * MIN_RAYS) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const r = pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), far = Math.max(...r);
  const tips = [];
  for (let k = 0; k < n; k++) if (r[k] >= TIP * far && r[k] >= r[(k + n - 1) % n] && r[k] >= r[(k + 1) % n]) tips.push(k);
  // the point nearest the middle between two tips, going round; -1 when they are next to each other
  const valley = (a, b) => { let v = -1; for (let k = a + 1; k < (b > a ? b : b + n); k++) if (v < 0 || r[k % n] < r[v]) v = k % n; return v; };
  // two tips with no deep valley between them are one ray's: the farther stays
  for (let merged = true; merged && tips.length > 1;) {
    merged = false;
    for (let j = 0; j < tips.length && !merged; j++) {
      const a = tips[j], b = tips[(j + 1) % tips.length], v = valley(a, b);
      if (v < 0 || r[v] > DEEP * Math.min(r[a], r[b])) { tips.splice(r[a] >= r[b] ? (j + 1) % tips.length : j, 1); merged = true; }
    }
  }
  if (tips.length < MIN_RAYS) return null;
  return { c, far, tips: tips.map((k) => pts[k]), valleys: tips.map((t, j) => pts[valley(t, tips[(j + 1) % tips.length])]) };
}

/** One attribute of a tag, or undefined. */
function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : undefined;
}

/** `svg`'s splash, breathing, as the text of an .svg; null when it isn't one outline making a splash of rays. */
function breathing(svg) {
  if (typeof svg !== 'string') return null;
  const tags = svg.replace(/<title>[\s\S]*?<\/title>|<desc>[\s\S]*?<\/desc>/gi, '').match(/<[^>]*>/g) || [];
  if (!tags.length || !/^<svg\b/i.test(tags[0]) || !tags.every((t) => /^<(\?xml\b|\/?(svg|path)\b)/i.test(t))) return null;
  const paths = tags.filter((t) => /^<path\b/i.test(t));
  if (paths.length !== 1) return null;
  const root = tags[0], tag = paths[0];
  const names = [...tag.matchAll(/\s([\w:-]+)\s*=/g)].map((m) => m[1]);
  if (!names.every((a) => PATH_ATTRS.has(a))) return null;   // a transform, a stroke, a mask: not drawn the way read here
  const d = attr(tag, 'd'), fill = attr(tag, 'fill'), rule = attr(tag, 'fill-rule'), box = attr(root, 'viewBox');
  if (!d || !PATH_DATA.test(d) || (fill !== undefined && !COLOUR.test(fill)) || (rule !== undefined && !/^(nonzero|evenodd)$/.test(rule))) return null;
  if (!box || !/^\s*-?[\d.]+([\s,]+-?[\d.]+){3}\s*$/.test(box)) return null;
  const pts = outline(d), splash = pts && raysOf(pts);
  if (!splash) return null;
  const { c, far, tips, valleys } = splash, n = tips.length;
  const P = (p) => `${f(p[0])},${f(p[1])}`;
  const away = (v, from, k) => [v[0] + k * (from[0] - v[0]), v[1] + k * (from[1] - v[1])];
  const gap = (j) => away(valleys[j], mid(tips[j], tips[(j + 1) % n]), 4);           // far out along the gap after ray j
  const inward = (v) => { const l = Math.hypot(c[0] - v[0], c[1] - v[1]) || 1, k = 0.04 * far / l; return [v[0] + k * (c[0] - v[0]), v[1] + k * (c[1] - v[1])]; };
  const frames = [], rules = [], clips = [], moving = [];
  tips.forEach((t, j) => {
    const before = valleys[(j + n - 1) % n], after = valleys[j], base = mid(before, after);
    const a = f(Math.atan2(t[1] - base[1], t[0] - base[0]) * 180 / Math.PI), dur = PERIODS[j % PERIODS.length];
    frames.push(`@keyframes b${j} { 0%, 100% { transform: rotate(${a}deg) scale(1, 1) rotate(${f(-a)}deg); } 50% { transform: rotate(${a}deg) scale(${PULL}, 1) rotate(${f(-a)}deg); } }`);
    rules.push(`.b${j} { transform-origin: ${f(base[0])}px ${f(base[1])}px; animation: b${j} ${dur}s ease-in-out ${f(-((j * 0.618034) % 1) * dur)}s infinite; }`);
    // the ray, from the valley before it to the one after, out past its tip; reaching a little into the middle, so the
    // two never show a seam where they meet
    const poly = [before, gap((j + n - 1) % n), away(c, t, 2), gap(j), after, inward(after), inward(before)];
    clips.push(`<clipPath id="r${j}"><polygon points="${poly.map(P).join(' ')}"/></clipPath>`);
    moving.push(`<g class="b${j}"><use href="#s" clip-path="url(#r${j})"/></g>`);
  });
  const width = attr(root, 'width'), height = attr(root, 'height');
  const size = (width && SIZE.test(width) ? ` width="${width}"` : '') + (height && SIZE.test(height) ? ` height="${height}"` : '');
  const paint = (fill !== undefined ? ` fill="${fill}"` : '') + (rule !== undefined ? ` fill-rule="${rule}"` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.trim()}"${size}><style>\n${frames.join('\n')}\n${rules.join('\n')}\n</style>`
    + `<defs><path id="s" d="${d}"${paint}/><clipPath id="m"><polygon points="${valleys.map(P).join(' ')}"/></clipPath>${clips.join('')}</defs>`
    + `<use href="#s" clip-path="url(#m)"/>${moving.join('')}</svg>`;
}

/**
 * The breathing splash's files, in `dir` (the Agents part's storage): file(icon) is the path of the one made from the
 * Claude Code extension's icon at `icon`, written the first time it is asked for, or null when it can't be (said to
 * `log`). Nothing here throws.
 */
function splashIcons({ dir, log = () => {} }) {
  const say = (m) => log(`a working Claude tab's icon: ${m}`);
  /** The file made from the icon at `icon`, or null, said. */
  const make = (icon) => {
    let svg;
    try { svg = fs.readFileSync(icon, 'utf8'); } catch (e) { say((e && e.message) || String(e)); return null; }
    const out = breathing(svg);
    if (!out) { say(`${icon} isn't a splash of rays: a working tab spins`); return null; }
    const named = path.join(dir, `claude-${crypto.createHash('sha256').update(out).digest('hex').slice(0, 16)}.svg`);
    try {
      if (!fs.existsSync(named)) {   // written whole under another name first: another window never reads half
        fs.mkdirSync(dir, { recursive: true });
        const part = `${named}.${process.pid}.part`;
        fs.writeFileSync(part, out); fs.renameSync(part, named);
      }
      return named;
    } catch (e) { say((e && e.message) || String(e)); return null; }
  };
  // what the icon asked for last made, or couldn't: asked again, as each tab starts working, it isn't made or said again
  // (made again only if its file has gone since)
  let last = null;
  return {
    file(icon) {
      if (!icon) return null;
      if (!last || last.icon !== icon || (last.file && !fs.existsSync(last.file))) last = { icon, file: make(icon) };
      return last.file;
    },
  };
}

module.exports = { breathing, splashIcons };
