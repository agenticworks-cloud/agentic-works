'use strict';
// Reads one at a time: Outlook allows few concurrent requests per mailbox.

/** A queue that runs the functions it is given one after another, in the order asked. */
function createSerial() {
  let tail = Promise.resolve();
  return {
    /** Runs `fn` after every earlier one has settled; its result or failure goes to this caller only. */
    run(fn) {
      const result = tail.then(fn);
      tail = result.then(() => {}, () => {});
      return result;
    },
  };
}

module.exports = { createSerial };
