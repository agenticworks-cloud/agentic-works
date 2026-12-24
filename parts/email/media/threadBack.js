// The first page of an Email thread tab that takes the place of one left as the extensions restarted (src/thread.js
// bringBack, note 320): it reads what that one's page wrote down in the window (thread.js writeDown), keeps it as its
// own tab's, for the thread's page set here next, and tells the host.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  let state = null;
  try { state = JSON.parse(sessionStorage.getItem('pigeon.thread:' + document.body.dataset.was)); } catch (_) { /* the window keeps nothing for its pages */ }
  if (state) vscode.setState(state);
  vscode.postMessage({ type: 'was', state });
})();
