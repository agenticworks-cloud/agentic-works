'use strict';
// The page of a tab on another window's chat while that window isn't there to write one (note 225): VS Code has brought
// the tab back before that window, say, or the chat was closed as the tab opened. It has a strip that says why, as the
// real page has, and a box, whose words go to the real page's. Between it and the window that shows it are the frame's
// words alone (webview.js, framed): the strip, the keyboard for the box, what goes into that, and what is in it.

/** The page's HTML, for chat `sid`, which VS Code keeps with the tab as it does for the real page. */
const plainPage = ({ nonce, sid }) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style nonce="${nonce}">
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 0; height: 100vh; display: flex; flex-direction: column; justify-content: flex-end; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  [hidden] { display: none !important; }
  #strip { display: flex; align-items: center; gap: 10px; margin: 0 8px 4px; padding: 6px 10px; border: 1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-charts-yellow)); border-radius: 8px; background: var(--vscode-inputValidation-warningBackground, transparent); font-size: 12px; }
  #strip .say { flex: 1; }
  #strip button { font-family: inherit; font-size: 11px; padding: 2px 10px; border-radius: 3px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); cursor: pointer; }
  #input { box-sizing: border-box; margin: 0 8px 8px; padding: 9px 12px 7px; min-height: 80px; resize: none; font-family: inherit; font-size: inherit; line-height: 1.45; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 10px; outline: none; }
  #input:focus { border-color: var(--vscode-focusBorder); }
</style></head>
<body>
  <div id="strip" role="alert" hidden><span class="say"></span><button type="button" hidden></button></div>
  <textarea id="input" aria-label="Message"></textarea>
<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi(), $strip = document.getElementById('strip'), $input = document.getElementById('input'), $button = $strip.querySelector('button');
  const say = (x) => vscode.postMessage(Object.assign({ type: 'frame' }, x));
  let button = null;
  vscode.setState({ sid: ${JSON.stringify(sid).replace(/</g, '\\u003c')} });
  $button.addEventListener('click', () => say({ did: button.id }));
  $input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) e.preventDefault(); });   // nothing can be sent
  window.addEventListener('message', ({ data: m }) => {
    if (m.type !== 'frame') return;
    if ('giveBox' in m) say({ box: { id: m.giveBox, text: $input.value, shots: [], files: [], caret: document.hasFocus() && document.activeElement === $input } });
    if (m.takeBox) $input.value = [m.takeBox.text, $input.value].filter((x) => x.trim()).join('\\n\\n');
    if (m.caret) $input.focus();
    if ('strip' in m) {
      button = m.strip && m.strip.button; $strip.hidden = !m.strip;
      $strip.querySelector('.say').textContent = m.strip ? m.strip.text : '';
      $button.hidden = !button; $button.textContent = button ? button.label : '';
    }
  });
  say({ here: true });
}());
</script></body></html>`;

module.exports = { plainPage };
