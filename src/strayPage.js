'use strict';
// A page that VS Code draws over another group's (note 116). VS Code quits with one editor group expanded over the others,
// and brings the window back so. But it shows the pages of the hidden groups' front tabs all the same, each at the size a
// frame has before anything lays it out, over the top left corner of the expanded group.
//
// That size is what tells: a restored page looks at its own, and one that has it a moment later says so. Bringing the
// groups back and expanding the one again has VS Code hide the others' pages. Only then: VS Code doesn't tell an extension
// whether a group is expanded, and to try it is to see the groups jump.
const { areaOf } = require('../parts/teams/src/editorArea');
const { addToPages } = require('./pageScript');

const STRAY = 'agenticWorks.strayPage';
const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';

/** In the page. */
function check(say) {
  setTimeout(() => { if (window.innerWidth === 300 && window.innerHeight === 150) say(); }, 500);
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
      try { addToPages(panel.webview, STRAY, check, mend); } catch (e) { log(e); }
    },
  };
}

module.exports = { createStrayPage };
