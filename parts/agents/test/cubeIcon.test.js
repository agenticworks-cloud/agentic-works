'use strict';
// The cube (note 205, "A profile's icon"): Agentic Works' own drawing, held to the drawing described, and the files in
// media/ held to what scripts/cubeIcon.js makes.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../scripts/cubeIcon');

const STILL = 'M12 2.2L20.49 7.1L20.49 16.9L12 21.8L3.51 16.9L3.51 7.1ZM12 12L3.51 7.1M12 12L20.49 7.1M12 12L12 21.8';
assert.strictEqual(C.frame(45), STILL, 'still: its near upright edge in the middle; half-width 6, middle 12, atan(1/√2)');
assert.strictEqual(C.frame(135), STILL, 'a quarter turn ends on the picture it starts from');
assert.deepStrictEqual([C.ANGLES.length, C.ANGLES[0], C.ANGLES[37], C.ANGLES.includes(90), C.ANGLES.includes(89.99), C.ANGLES.includes(90.01)], [38, 45, 135, false, true, true]);
assert(C.ANGLES.every((a, i) => i === 0 || a > C.ANGLES[i - 1]), 'in order');
assert(C.ANGLES.map(C.frame).every((d) => d.replace(/[^MLZ]/g, '') === 'MLLLLLZMLMLML'), 'every frame drawn alike, so the turn runs between them');

const SVG = (stroke, inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="' + STILL
  + '" fill="none" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"' + (inner ? '>' + inner + '</path>' : '/>') + '</svg>';
const TURN = '<animate attributeName="d" dur="1.2s" repeatCount="indefinite" keyTimes="' + C.ANGLES.map((a) => ((a - 45) / 90).toFixed(4)).join(';')
  + '" values="' + C.ANGLES.map(C.frame).join(';') + '"/>';
const PULSE = (g) => '<animate attributeName="stroke" values="' + g + ';#ff9900;' + g + '" dur="1.2s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.42 0 0.58 1;0.42 0 0.58 1"/>';
assert.deepStrictEqual([C.stillSvg('light'), C.stillSvg('dark')], [SVG('#424242'), SVG('#c5c5c5')]);
assert.deepStrictEqual([C.workingSvg('light'), C.workingSvg('dark')], [SVG('#424242', TURN + PULSE('#424242')), SVG('#c5c5c5', TURN + PULSE('#c5c5c5'))]);

assert.deepStrictEqual(C.FILES, { 'cube-light.svg': SVG('#424242'), 'cube-dark.svg': SVG('#c5c5c5'), 'cube-working-light.svg': C.workingSvg('light'), 'cube-working-dark.svg': C.workingSvg('dark') });
for (const [name, text] of Object.entries(C.FILES)) {
  assert.strictEqual(fs.readFileSync(path.join(__dirname, '..', 'media', name), 'utf8'), text, `media/${name}: remake it with node scripts/cubeIcon.js`);
}
console.log('cubeIcon OK');
