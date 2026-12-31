'use strict';
// What another window sends is checked field by field as it comes (note 225). Here is what the modules that read such
// messages share: the checks of one value, and the look for the first field that doesn't fit. The shapes are theirs: by
// a field's name, what fits it, a function that is given the field's value and, after it, the whole of what came.
const isWords = (x) => typeof x === 'string';
const isText = (x) => isWords(x) && x !== '';
const isFlag = (x) => typeof x === 'boolean';
const isCount = (x) => Number.isSafeInteger(x) && x >= 0;
const isObject = (x) => typeof x === 'object' && x !== null;   // a list is one too
const every = (fits) => (x) => Array.isArray(x) && x.every(fits);
const areTexts = every(isText);
const maybe = (fits) => (x) => x === undefined || fits(x);
const orNull = (fits) => (x) => x === null || fits(x);

/** The first field of `x` that doesn't fit `shape`, by its name; undefined when all do. `x` may be anything at all. */
const misfit = (shape, x) => Object.keys(shape).find((k) => !shape[k](x?.[k], x));

module.exports = { isWords, isText, isFlag, isCount, isObject, every, areTexts, maybe, orNull, misfit };
