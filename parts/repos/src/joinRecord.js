'use strict';
// The folders that are joining the window (joining.js), written down for the time that VS Code may ask whether the user
// trusts them. After a No it adds the folder all the same, trusts the window no longer and ends its extensions: in such a
// window src/off.js of Agentic Works takes out what is written here. A file in the window's own store, as VS Code writes
// what an extension keeps with it only later: a JSON list of paths, the last one last.
const fs = require('fs');
const path = require('path');

const samePath = (a, b) => path.relative(a, b) === '';   // Windows lets one write a path in two cases

function createJoinRecord({ storageUri }, log) {
  const file = storageUri ? path.join(storageUri.fsPath, 'joining.json') : '';
  const list = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).filter((p) => p && typeof p === 'string'); } catch (_) { return []; } };
  function write(paths) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(paths));
      return true;
    } catch (e) { log(e); return false; }
  }
  return {
    list,
    /** Whether it is written down. */
    add: (p) => write([...list().filter((x) => !samePath(x, p)), p]),
    drop: (p) => { const all = list(), left = all.filter((x) => !samePath(x, p)); if (left.length < all.length) write(left); },
    clear: () => { if (list().length) write([]); },
  };
}

module.exports = { createJoinRecord, samePath };
