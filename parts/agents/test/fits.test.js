'use strict';
// The checks of what comes from another window (src/fits.js, note 225): what each takes of all that a field can bring,
// and the look for the first field that doesn't fit.
// a run that stops before it prints 'FITS OK' fails
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-fits-'));
const assert = require('assert');
const { isWords, isText, isFlag, isCount, isObject, every, areTexts, maybe, orNull, misfit } = require('../src/fits');

// ---- one value: a field that isn't there, and each kind that JSON has
const CAME = [undefined, null, true, false, 0, 1, '', 'a', [], ['a', 'b'], ['a', ''], ['a', 1], {}, { a: 1 }];
const taken = (fits) => CAME.filter((x) => fits(x));
assert.deepStrictEqual(taken(isWords), ['', 'a']);
assert.deepStrictEqual(taken(isText), ['a']);
assert.deepStrictEqual(taken(isFlag), [true, false]);
assert.deepStrictEqual(taken(isCount), [0, 1]);
assert.deepStrictEqual([-1, 1.5, JSON.parse('1e400'), 2 ** 53, '1'].filter(isCount), [], 'a whole number from 0 on, that the next one follows');
assert.deepStrictEqual(taken(isObject), CAME.slice(8), 'a list too');
assert.deepStrictEqual(taken(areTexts), [[], ['a', 'b']]);
assert.deepStrictEqual(taken(every(isWords)), [[], ['a', 'b'], ['a', '']]);
assert.deepStrictEqual(taken(maybe(isText)), [undefined, 'a']);
assert.deepStrictEqual(taken(orNull(isText)), [null, 'a']);

// ---- the first field that doesn't fit, in the order of the shape
const SHAPE = { name: isText, on: maybe(isFlag), size: (x, all) => x === undefined || all.on === true };
for (const [x, field, why] of [
  [{ name: 'a' }, undefined],
  [{ size: 1, on: 1, name: '' }, 'name', 'the first of three'],
  [{ name: 'a', on: 1, size: 1 }, 'on'],
  [{ name: 'a', on: false, size: 1 }, 'size', 'each is looked at, and may go by the others'],
  [{ name: 'a', on: true, size: 1 }, undefined],
  [{ name: 'a', colour: 1 }, undefined, 'one that the shape has no word of is no fault'],
  ...[undefined, null, 1, 'a', []].map((none) => [none, 'name', 'what has no fields at all']),
]) assert.strictEqual(misfit(SHAPE, x), field, why && `${why}: ${JSON.stringify(x)}`);

process.exitCode = 0;
console.log('FITS OK');
