'use strict';
// A folder for the secret windows' tests to make their sockets in (note 721). A unix socket's path is limited to about
// 104-108 bytes, and the windows' own folder moves to the temp folder when a socket in it would pass 100 characters
// (MAX_SOCKET_PATH in src/secretWindows.js). The deepest socket these tests make is below the folder made here: a home's
// file/, then the windows' folder (note 131's .local/share/agentic-works/secret-windows/window-9999999.sock). So the
// folder is made in the temp folder when that socket's path fits from there, and in /tmp when it doesn't, as with
// macOS's temp folder (about 50 characters). Before 2026-12-18 the rule was "a temp folder of 20 characters or fewer",
// which, after note 131's longer folder, left too little room with one of 12-20 characters.
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_SOCKET_PATH = 100;
const DEEPEST = path.join('file', '.local', 'share', 'agentic-works', 'secret-windows', 'window-9999999.sock');

/** A new folder, <prefix>XXXXXX in the temp folder, or in /tmp when the deepest socket wouldn't fit below the temp folder. */
function shortTmp(prefix) {
  const fits = (root) => path.join(root, prefix + 'XXXXXX', DEEPEST).length <= MAX_SOCKET_PATH;
  const root = fits(os.tmpdir()) ? os.tmpdir() : '/tmp';
  return fs.mkdtempSync(path.join(root, prefix));
}

module.exports = { shortTmp };
