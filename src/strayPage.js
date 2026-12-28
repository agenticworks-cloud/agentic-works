'use strict';
// A page that VS Code draws over another group's (note 116). VS Code quits with one editor group expanded over the others,
// and brings the window back so. But it shows the pages of the hidden groups' front tabs all the same, each at the size a
// frame has before anything lays it out, over the top left corner of the expanded group.
//
// That size is what tells: a restored page looks at its own, and one that has it a moment later says so. Bringing the
// groups back and expanding the one again has VS Code hide the others' pages. Only then: VS Code doesn't tell an extension
// whether a group is expanded, and to try it is to see the groups jump.
const { areaOf } = require('../parts/teams/src/editorArea');

const STRAY = 'agenticWorks.strayPage';
const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';

// In the page, before its own scripts. A page may ask for VS Code's API once, so what it asks for is this one's.
const CHECK = `(() => {
  const api = acquireVsCodeApi();
  window.acquireVsCodeApi = () => api;
  setTimeout(() => { if (window.innerWidth === 300 && window.innerHeight === 150) api.postMessage({ type: '${STRAY}' }); }, 500);
})();`;

/** The page with the check before its first script, under that one's nonce; one that lets no script run, as it is. */
function withCheck(html) {
  const first = /<script\b[^>]*\bnonce="([^"]+)"/.exec(html);
  return first ? `${html.slice(0, first.index)}<script nonce="${first[1]}">${CHECK}</script>${html.slice(first.index)}` : html;
}

function createStrayPage({ vscode, log }) {
  let mended = false;   // once is enough for every page there is, and a second time could only be seen
  function mend() {
    if (mended) return;
    mended = true;
    const toggle = () => vscode.commands.executeCommand(TOGGLE);
    areaOf(vscode).inTurn(async () => { await toggle(); await toggle(); }).catch(log);
  }
  return {
    /** A panel VS Code has just restored, before its part sets its page. */
    watch(panel) {
      try {
        const { webview } = panel;
        let own = webview.html;
        const proto = Object.getPrototypeOf(webview);
        Object.defineProperty(webview, 'html', { configurable: true, enumerable: true, get: () => own,
          set(html) { own = html; Reflect.set(proto, 'html', withCheck(html), webview); } });
        webview.onDidReceiveMessage((m) => { if (m && m.type === STRAY) mend(); });
      } catch (e) { log(e); }
    },
  };
}

module.exports = { createStrayPage };
