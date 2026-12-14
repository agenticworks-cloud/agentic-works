'use strict';
// A folder for the secret windows' tests to make their sockets in (note 123). A unix socket's path is limited to about
// 104-108 bytes, and the windows' own folder moves to the temp folder when a socket in it would pass 100 characters
// (MAX_SOCKET_PATH in src/secretWindows.js). The deepest socket these tests make is about 70 characters below the
// folder they start from (a home's .local/share/perch/secret-windows/window-9999999.sock), so they start from the temp
// folder when its path is 20 characters or fewer, as /tmp's is, which leaves room for a deeper one, and from /tmp when
// it is longer, as macOS's is (about 50).
const fs = require('fs');
const os = require('os');
const path = require('path');

/** A new folder, <prefix>XXXXXX in the temp folder, or in /tmp when the temp folder's path is over 20 characters. */
function shortTmp(prefix) {
  const root = os.tmpdir().length <= 20 ? os.tmpdir() : '/tmp';
  return fs.mkdtempSync(path.join(root, prefix));
}

module.exports = { shortTmp };
