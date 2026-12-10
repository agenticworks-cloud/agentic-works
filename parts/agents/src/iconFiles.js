'use strict';
// The icons a working tab shows that are made, as it starts working, from the icon of a vendor's installed extension
// (note 101): Claude's splash breathing (src/splashIcon.js), the Codex extension's knot drawn (src/knotIcon.js). What
// they are made from is read here, and what they make is written here: once, in the Agents part's storage, under a
// name made from what is in it, so that every window's working tabs showing it share the one file. VS Code runs one
// animation for each file, so tabs showing the same file move in step.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PATH_DATA = /^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]+$/;
const COLOUR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d\s.,%]+\))$/;
const SIZE = /^\d+(\.\d+)?(px|em)?$/;
const PATH_ATTRS = new Set(['d', 'fill', 'fill-rule', 'id', 'class']);

/** One attribute of a tag, or undefined. */
function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : undefined;
}

/**
 * An icon that is one path and nothing else, as the vendors' are: its path data, its fill and fill rule, and its root's
 * viewBox, size (` width="…" height="…"`, as much of it as is a plain size) and fill; null for anything else, or anything
 * that would draw the path otherwise than as read (a transform, a stroke, a mask, a style).
 * @returns {{ d: string, fill?: string, rule?: string, box: string, size: string, rootFill?: string } | null}
 */
function onePath(svg) {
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
  const width = attr(root, 'width'), height = attr(root, 'height'), rootFill = attr(root, 'fill');
  const size = (width && SIZE.test(width) ? ` width="${width}"` : '') + (height && SIZE.test(height) ? ` height="${height}"` : '');
  return { d, fill, rule, box: box.trim(), size, rootFill: rootFill !== undefined && COLOUR.test(rootFill) ? rootFill : undefined };
}

/**
 * The icons `make` makes, in `dir` (the Agents part's storage): file(icon) is the path of the one made from the .svg at
 * `icon`, named `<name>-<16 hex of its hash>.svg` and written the first time it is asked for, or null when it can't be.
 * Why not is said to `log`, after `says`, once for each icon; `make` making nothing is said as `<icon> <not>: a working
 * tab spins`. Nothing here throws.
 */
function iconFiles({ dir, log = () => {}, name, make, says, not }) {
  const say = (m) => log(`${says}: ${m}`);
  /** The file made from the icon at `icon`, or null, said. */
  const made = (icon) => {
    let svg;
    try { svg = fs.readFileSync(icon, 'utf8'); } catch (e) { say((e && e.message) || String(e)); return null; }
    const out = make(svg);
    if (!out) { say(`${icon} ${not}: a working tab spins`); return null; }
    const named = path.join(dir, `${name}-${crypto.createHash('sha256').update(out).digest('hex').slice(0, 16)}.svg`);
    try {
      if (!fs.existsSync(named)) {   // written whole under another name first: another window never reads half
        fs.mkdirSync(dir, { recursive: true });
        const part = `${named}.${process.pid}.part`;
        fs.writeFileSync(part, out); fs.renameSync(part, named);
      }
      return named;
    } catch (e) { say((e && e.message) || String(e)); return null; }
  };
  // what each icon asked for made, or couldn't: asked again, as each tab starts working, it isn't made or said again
  // (made again only if its file has gone since). A theme's light and dark icons are two
  const known = new Map();
  return {
    file(icon) {
      if (!icon) return null;
      const k = known.get(icon);
      if (!k || (k.file && !fs.existsSync(k.file))) known.set(icon, { file: made(icon) });
      return known.get(icon).file;
    },
  };
}

module.exports = { onePath, iconFiles };
