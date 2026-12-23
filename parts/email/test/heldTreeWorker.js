'use strict';
// Email's tree worker (src/htmlTreeWorker.js), started from this file for tests: an email whose HTML starts with
// <!--hold ms--> holds the worker's thread that long, in one step, before its tree is made, as parse5 7 did on one tag
// with thousands of attributes (note 117). parse5 8.1.1 has no step that slow that we know of, and a deadline, Email
// stopping or a read gone stale is only seen to stop a tree in such a step.

const htmlTree = require('../src/htmlTree');

const { treeOf } = htmlTree;
htmlTree.treeOf = (html) => {
  const hold = /^<!--hold (\d+)-->/.exec(html);
  const end = performance.now() + (hold ? Number(hold[1]) : 0);
  while (performance.now() < end);   // the thread held: nothing else of the worker's runs meanwhile
  return treeOf(html);
};
require('../src/htmlTreeWorker');   // the worker as Email's: it serves the trees, each made by treeOf as held above
