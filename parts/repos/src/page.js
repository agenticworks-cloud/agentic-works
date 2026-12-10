'use strict';
// The sidebar page's HTML shell and theme-coloured styles.

const CSS = `
  body { margin: 0; padding: 0; height: 100vh; display: flex; flex-direction: column; overflow: hidden;
    color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); user-select: none; }
  svg { width: 16px; height: 16px; display: block; }
  #browser, #file-search-results { flex: 1; min-height: 0; overflow: auto; }
  #file-search { padding: 6px 8px 4px; }
  .search-bar { display: flex; align-items: center; gap: 2px; min-width: 0; padding: 0 2px 0 0;
    background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); }
  .search-bar:focus-within { border-color: var(--vscode-focusBorder); }
  #file-search input { min-width: 0; height: 24px; box-sizing: border-box; font: inherit; padding: 0 5px; user-select: text;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background); }
  #file-search input::placeholder { color: var(--vscode-input-placeholderForeground); }
  #file-search-query { flex: 1; border: 0; outline: none; }
  .search-button { flex: none; min-width: 19px; height: 20px; padding: 0 2px; margin: 0; border: 1px solid transparent;
    border-radius: 3px; background: transparent; color: inherit; cursor: pointer; font: inherit; }
  .search-button:hover { background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); }
  .search-button[aria-pressed="true"], .search-button[aria-expanded="true"] {
    border-color: var(--vscode-inputOption-activeBorder, var(--vscode-focusBorder));
    background: var(--vscode-inputOption-activeBackground, var(--vscode-list-activeSelectionBackground));
    color: var(--vscode-inputOption-activeForeground, var(--vscode-list-activeSelectionForeground)); }
  .search-button:focus-visible, .search-file summary:focus-visible, .search-hit:focus-visible {
    outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  #file-search-word { text-decoration: underline; }
  #file-search-filters { padding-top: 4px; }
  #file-search-filters label { display: block; margin: 2px 0 4px; font-size: 0.92em; color: var(--vscode-descriptionForeground); }
  #file-search-filters input { display: block; width: 100%; margin-top: 2px; outline: none;
    border: 1px solid var(--vscode-input-border, transparent); }
  #file-search-filters input:focus { border-color: var(--vscode-focusBorder); }
  .search-scope { display: flex; align-items: center; min-height: 20px; gap: 4px; font-size: 0.92em; color: var(--vscode-descriptionForeground); }
  #file-search-scope, .search-file-name, .search-folder, .search-line, .search-repo-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #file-search-status { padding: 4px 8px 6px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; white-space: pre-line; }
  #file-search-status.search-error { color: var(--vscode-errorForeground); }
  .search-repo-title { margin: 0; padding: 4px 8px 2px; font-size: inherit; font-weight: 600; }
  .search-file summary { padding: 0 8px 0 18px; line-height: 22px; cursor: pointer; }
  .search-file-row { display: inline-flex; align-items: center; gap: 6px; width: calc(100% - 18px); vertical-align: top; }
  .search-file-name { flex: 0 1 auto; }
  .search-folder { flex: 1 1 0; color: var(--vscode-descriptionForeground); font-size: 0.92em; }
  .search-file-count { margin-left: auto; border-radius: 10px; padding: 0 5px; line-height: 16px; font-size: 0.85em;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .search-hit { display: flex; align-items: center; width: 100%; gap: 6px; border: 0; padding: 0 8px 0 33px; margin: 0;
    text-align: left; line-height: 22px; color: inherit; background: transparent; cursor: pointer; font-family: var(--vscode-editor-font-family, monospace);
    font-size: var(--vscode-editor-font-size, 12px); }
  .search-file summary:hover, .search-hit:hover { background: var(--vscode-list-hoverBackground); }
  .search-number { flex: none; color: var(--vscode-descriptionForeground); }
  .search-line { white-space: pre; }
  .search-line mark { color: var(--vscode-list-highlightForeground, inherit);
    background: var(--vscode-editor-findMatchHighlightBackground, transparent); }
  .search-line mark:empty { border-left: 1px solid var(--vscode-list-highlightForeground, currentColor); }
  #ws { padding: 0 0 4px; }
  /* a section header, as VS Code draws a view's: small, bold, upper case, a line above all but the first */
  .sec { height: 22px; line-height: 22px; padding-left: 12px; font-size: 11px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.04em; color: var(--vscode-sideBarSectionHeader-foreground, var(--vscode-descriptionForeground));
    background: var(--vscode-sideBarSectionHeader-background, transparent); }
  #ws + .sec { border-top: 1px solid var(--vscode-sideBarSectionHeader-border, var(--vscode-widget-border, transparent)); }
  .ws.missing .lic { opacity: 0.6; }
  .ws, .row { display: flex; align-items: center; height: 22px; line-height: 22px; white-space: nowrap; overflow: hidden; cursor: pointer; padding-right: 4px; }
  .ws { padding-left: 4px; }   /* as a top-level GitHub row: Remove under its arrow, the folder under its icon */
  .ws:hover, .row:hover { background: var(--vscode-list-hoverBackground); }
  .ws.missing .label { opacity: 0.6; }
  .label { overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; max-width: 100%; }
  .desc { margin-left: 6px; color: var(--vscode-descriptionForeground); overflow: hidden; text-overflow: ellipsis; font-size: 0.92em; }
  /* a row's arrow, icon and name sit close (Sean, 2026-12-06: "compact them"): the icon right against the arrow's
     column, the name 4px after the icon; a name right after that column, a file's (its icon is in the column) or a
     workspace folder's (it has none), 4px after it, so the two still line up */
  .tw { width: 16px; min-width: 16px; display: inline-flex; justify-content: center; }
  .tw + .label, .tw + input.rename { margin-left: 4px; }
  .ws .lic { margin-right: 4px; display: inline-flex; }
  .ic.dim { color: var(--vscode-descriptionForeground); opacity: 0.8; }
  .row.drop { outline: 1px dashed var(--vscode-focusBorder); outline-offset: -1px; background: var(--vscode-list-dropBackground, var(--vscode-list-hoverBackground)); }
  .ic { display: inline-flex; margin-right: 4px; }
  .green { color: var(--vscode-charts-green); }
  .chev svg { transition: transform 0.1s; }
  .chev.open svg { transform: rotate(90deg); }
  .spin svg { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  /* a row's hover buttons always fit: they keep their width, and on a row too short for all of it the branch gives
     way first (its shrink factor dwarfs the name's), then the name */
  .acts { margin-left: auto; display: none; padding-left: 4px; flex: none; }
  .ws:hover .acts, .row:hover .acts { display: inline-flex; }
  /* a checkout's rows coloured as Explorer's, one line per git colour key */
  .git-modified { --g: var(--vscode-gitDecoration-modifiedResourceForeground); }
  .git-stageModified { --g: var(--vscode-gitDecoration-stageModifiedResourceForeground); }
  .git-added { --g: var(--vscode-gitDecoration-addedResourceForeground); }
  .git-renamed { --g: var(--vscode-gitDecoration-renamedResourceForeground); }
  .git-untracked { --g: var(--vscode-gitDecoration-untrackedResourceForeground); }
  .git-ignored { --g: var(--vscode-gitDecoration-ignoredResourceForeground); }
  .git-conflicting { --g: var(--vscode-gitDecoration-conflictingResourceForeground); }
  .git-submodule { --g: var(--vscode-gitDecoration-submoduleResourceForeground); }
  .row[class*="git-"] > .label { color: var(--g); }
  .gbadge { margin-left: auto; padding: 0 8px 0 5px; color: var(--g); opacity: 0.75; font-size: 90%; font-weight: 600; flex: none; display: inline-flex; align-items: center; }
  .gbadge.dot { opacity: 0.4; }
  .gbadge.dot svg { width: 14px; height: 14px; }
  .row:hover .acts ~ .gbadge { margin-left: 0; }
  .ws .keep { margin-left: auto; display: inline-flex; padding-left: 4px; }
  /* a workspace's Remove leads its row, in a slot as wide as a GitHub row's arrow that is there when the button is
     hidden, so the folder and its name sit indented; Add Workspace… and the name box have the slot empty */
  .ws .lead { width: 16px; min-width: 16px; display: inline-flex; justify-content: center; }
  .ws .lead .act { padding: 0; visibility: hidden; }
  .ws:hover .lead .act { visibility: visible; }
  .act { background: none; border: 0; color: inherit; padding: 2px; margin: 0; cursor: pointer; display: inline-flex; border-radius: 3px; }
  .act:hover { background: var(--vscode-list-hoverBackground); }
  .ws.naming { cursor: default; }
  .ws.naming:hover { background: none; }
  input.name, input.rename { flex: 1; min-width: 0; height: 18px; box-sizing: border-box; font: inherit; color: var(--vscode-input-foreground);
    background: var(--vscode-input-background); border: 1px solid var(--vscode-focusBorder); outline: none; padding: 0 3px; user-select: text; }
  .ws.pick { padding-left: 56px; }
  .ws.pick.sel { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  .ws.pick.sel .desc { color: inherit; opacity: 0.8; }
  .ws .lic.dim { color: var(--vscode-descriptionForeground); opacity: 0.8; }
  .ws.pick.sel .lic.dim { color: inherit; }
  .ws.more { padding-left: 50px; cursor: default; }
  .ws .keep .hov { display: none; }   /* Delete… on a workspace's line: on hover only */
  .ws:hover .keep .hov { display: inline-flex; }
  .ws.more:hover { background: none; }
  input.name::placeholder { color: var(--vscode-input-placeholderForeground); }
  .hint { margin: 0 4px 2px 38px; padding: 2px 6px; font-size: 0.92em; line-height: 1.4; white-space: normal; border: 1px solid; }
  .hint.error { background: var(--vscode-inputValidation-errorBackground); border-color: var(--vscode-inputValidation-errorBorder); }
  .hint.info { background: var(--vscode-inputValidation-infoBackground); border-color: var(--vscode-inputValidation-infoBorder); }
  /* the Delete… box, right under the line it is about (Sean, 2026-12-02); its left edge under that line's icon */
  .delbox { margin: 2px 4px 6px 38px; padding: 6px 8px 8px; border: 1px solid var(--vscode-widget-border, var(--vscode-contrastBorder, rgba(128, 128, 128, 0.35)));
    border-radius: 4px; background: var(--vscode-editorWidget-background, transparent); color: var(--vscode-editorWidget-foreground, inherit);
    line-height: 1.45; white-space: normal; overflow-wrap: anywhere; cursor: default; user-select: text; outline: none; }
  .delbox:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .dtitle { font-weight: 600; }
  .dfacts, .dprog, .busy { color: var(--vscode-descriptionForeground); }
  .dhead { margin-top: 6px; font-weight: 600; }
  .dhead.warn { color: var(--vscode-editorWarning-foreground, inherit); }
  .drepo { display: flex; gap: 8px; padding-left: 14px; white-space: nowrap; }
  .drepo .dname { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .drepo .dwhat { margin-left: auto; flex: none; color: var(--vscode-descriptionForeground); font-size: 0.92em; }
  .dmore { padding-left: 14px; color: var(--vscode-textLink-foreground); cursor: pointer; width: fit-content; }
  .dmore:hover { text-decoration: underline; }
  .dmore:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
  .dprog, .busy { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
  .dask { margin-top: 8px; }
  .dkey { font-family: var(--vscode-editor-font-family, monospace); font-weight: 600; }
  input.delname { display: block; width: 100%; height: 22px; box-sizing: border-box; margin-top: 4px; padding: 0 4px; font: inherit; user-select: text;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent)); outline: none; }
  input.delname:focus { border-color: var(--vscode-focusBorder); }
  .dbtns { display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; }
  .dbtn { font: inherit; padding: 2px 12px; border-radius: 2px; cursor: pointer; border: 1px solid var(--vscode-button-border, transparent);
    color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
  .dbtn:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground); }
  .dbtn.primary { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  .dbtn.primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
  .dbtn:disabled { opacity: 0.5; cursor: default; }
  .dbtn:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  .delbox .hint { margin: 6px 0 0; }
  /* a repo's branch, after its description: a label that opens the branch drop-down under the row */
  .branch { margin-left: 6px; flex: 0 1000 auto; min-width: 0; max-width: 50%; overflow: hidden; text-overflow: ellipsis; font-size: 0.92em;
    color: var(--vscode-descriptionForeground); border-radius: 3px; padding: 0 3px; cursor: pointer; }
  .branch:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); }
  /* the drop-down, as the Delete… box: a bordered box under the row, its left edge under the row's icon */
  .brmenu { margin: 2px 4px 6px; padding: 4px 0; border: 1px solid var(--vscode-widget-border, var(--vscode-contrastBorder, rgba(128, 128, 128, 0.35)));
    border-radius: 4px; background: var(--vscode-editorWidget-background, transparent); color: var(--vscode-editorWidget-foreground, inherit);
    box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.3)); cursor: default; line-height: 22px; }
  input.brfilter { display: block; width: calc(100% - 8px); height: 22px; box-sizing: border-box; margin: 0 4px 4px; padding: 0 4px; font: inherit; user-select: text;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-focusBorder); outline: none; }
  input.brfilter::placeholder { color: var(--vscode-input-placeholderForeground); }
  .brhead { padding: 0 8px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--vscode-descriptionForeground); }
  .bropt { display: flex; align-items: center; height: 22px; padding: 0 8px 0 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
  .bropt:hover { background: var(--vscode-list-hoverBackground); }
  .bropt.sel { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  .bropt.current { font-weight: 600; }
  .bropt .mark { width: 16px; min-width: 16px; display: inline-flex; justify-content: center; margin-right: 4px; }
  .brnote { display: flex; align-items: center; gap: 6px; padding: 0 8px 0 24px; color: var(--vscode-descriptionForeground); font-size: 0.92em; }
  .brmenu .hint { margin: 4px 4px 0; overflow-wrap: anywhere; user-select: text; }
  #tree { outline: none; }
  /* sticky scroll, as Explorer's: the parents of the row at the top, pinned over it; a strip of no height, so the tree
     under it does not move, whose rows hang down over the tree */
  #sticky { position: sticky; top: 0; height: 0; z-index: 2; }
  #sticky .rows { background: var(--vscode-sideBar-background, var(--vscode-editor-background));
    box-shadow: 0 6px 6px -6px var(--vscode-scrollbar-shadow, rgba(0, 0, 0, 0.4)); }
  #sticky .acts { display: none !important; }
  #sticky .branch { pointer-events: none; }   /* a pinned row only scrolls to its row */
  .row.selected { background: var(--vscode-list-inactiveSelectionBackground); color: var(--vscode-list-inactiveSelectionForeground); }
  #tree:focus .row.selected { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  /* a selected row in the focused tree takes the selection's colour for its name and its letter or dot, as the
     Explorer's; unfocused, the git colour stays, as VS Code's. Only this list takes the focus */
  #tree:focus .row.selected > .label, #tree:focus .row.selected > .gbadge { color: inherit; }
  #tree:focus .row.focused { outline: 1px solid var(--vscode-list-focusOutline, var(--vscode-focusBorder)); outline-offset: -1px; }
`;

function pageHtml({ cspSource, scriptUri, selectUri, nonce }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>${CSS}</style></head>
<body><div id="file-search" role="search" aria-label="Search Repos">
  <div class="search-bar">
    <input id="file-search-query" type="text" placeholder="Search files" aria-label="Search file contents" spellcheck="false" autocomplete="off">
    <button class="search-button" id="clear-file-search" type="button" title="Clear search (Escape)" aria-label="Clear search" hidden>×</button>
    <button class="search-button" id="file-search-case" type="button" title="Match case" aria-label="Match case" aria-pressed="false">Aa</button>
    <button class="search-button" id="file-search-word" type="button" title="Match whole word" aria-label="Match whole word" aria-pressed="false">ab</button>
    <button class="search-button" id="file-search-regex" type="button" title="Use regular expressions" aria-label="Use regular expressions" aria-pressed="false">.*</button>
    <button class="search-button" id="toggle-file-search-filters" type="button" title="Toggle search details" aria-label="Toggle search details" aria-expanded="false" aria-controls="file-search-filters">⋯</button>
  </div>
  <div id="file-search-filters" hidden>
    <label>Files to include<input id="file-search-include" type="text" spellcheck="false" autocomplete="off"></label>
    <label>Files to exclude<input id="file-search-exclude" type="text" spellcheck="false" autocomplete="off"></label>
  </div>
  <div class="search-scope">
    <span id="file-search-scope" aria-live="polite">in all workspaces</span>
    <button class="search-button" id="clear-file-search-scope" type="button" title="Search all workspaces" aria-label="Search all workspaces" hidden>×</button>
  </div>
</div>
<div id="file-search-results" role="region" aria-label="File search results" hidden><div id="file-search-status" role="status"></div><div id="file-search-files"></div></div>
<div id="browser"><div class="sec">Workspaces</div><div id="ws"></div><div class="sec">GitHub</div><div id="conn"></div><div id="sticky" aria-hidden="true"></div><div id="tree" role="tree" aria-multiselectable="true" tabindex="0"></div></div>
<script nonce="${nonce}" src="${selectUri}"></script><script nonce="${nonce}" src="${scriptUri}"></script></body></html>`;
}

module.exports = { pageHtml };
