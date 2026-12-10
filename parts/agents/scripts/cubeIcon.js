'use strict';
// Draws the cube for Agents' profile icon (note 205, "A profile's icon") and writes the four SVG files into media/.
// Run by hand with `node scripts/cubeIcon.js` after a change here; it is not shipped in the extension.
const fs = require('fs');
const path = require('path');

const PHI = Math.atan(1 / Math.SQRT2), HALF = 6, MIDDLE = 12;
const r2 = (n) => String(Math.round(n * 100) / 100);
/** The cube turned `deg` about its upright axis, seen from above: its outline, then the three edges from its near top corner. */
function frame(deg) {
  const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: a * c + b * s, z: -a * s + b * c }));
  const d = k.slice().sort((p, q) => q.z - p.z);   // the nearest first
  const front = d[0], back = d[3], [left, right] = [d[1], d[2]].sort((p, q) => p.x - q.x);
  const P = (q, y) => r2(MIDDLE + HALF * q.x) + ' ' + r2(MIDDLE - HALF * (y * Math.cos(PHI) - q.z * Math.sin(PHI)));
  const T = P(back, 1), UR = P(right, 1), LR = P(right, -1), B = P(front, -1), LL = P(left, -1), UL = P(left, 1), M = P(front, 1);
  return `M${T}L${UR}L${LR}L${B}L${LL}L${UL}ZM${M}L${UL}M${M}L${UR}M${M}L${B}`;
}

/** The angles of one quarter turn, 45 to 135 degrees, every 2.5; 89.99 and 90.01 stand in for 90, where two corners tie for nearest. */
const range = (from, to) => Array.from({ length: Math.round((to - from) / 2.5) + 1 }, (_, i) => from + 2.5 * i);
const ANGLES = [...range(45, 87.5), 89.99, 90.01, ...range(92.5, 135)];

const INK = { light: '#424242', dark: '#c5c5c5' }, ACCENT = '#ff9900';
const svg = (stroke, inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="' + frame(45)
  + '" fill="none" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"' + (inner ? '>' + inner + '</path>' : '/>') + '</svg>';
const stillSvg = (theme) => svg(INK[theme]);
function workingSvg(theme) {
  const grey = INK[theme];
  const turn = '<animate attributeName="d" dur="1.2s" repeatCount="indefinite" keyTimes="' + ANGLES.map((a) => ((a - 45) / 90).toFixed(4)).join(';')
    + '" values="' + ANGLES.map(frame).join(';') + '"/>';
  const pulse = '<animate attributeName="stroke" values="' + grey + ';' + ACCENT + ';' + grey + '" dur="1.2s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.42 0 0.58 1;0.42 0 0.58 1"/>';
  return svg(grey, turn + pulse);
}

const FILES = {
  'cube-light.svg': stillSvg('light'),
  'cube-dark.svg': stillSvg('dark'),
  'cube-working-light.svg': workingSvg('light'),
  'cube-working-dark.svg': workingSvg('dark'),
};

module.exports = { frame, ANGLES, stillSvg, workingSvg, FILES };

if (require.main === module) {
  const media = path.join(__dirname, '..', 'media');
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(media, name), text);
}
