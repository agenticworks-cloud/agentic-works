'use strict';
// The Perch page: a tab bar, one pane per session, a composer modelled on Claude Code's, and the Claude usage footer.
// The host owns all state; this page renders what it is sent and can be rebuilt from a replay at any time.

const fs = require('fs');
const path = require('path');
const { renderMarkdown } = require('./markdown');
const { RULES: SECRET_RULES, findSecrets, ignoreTest, entropy, sha256Hex } = require('./secretCheck');
const { WAY_LABELS } = require('./profiles');
const { LABEL_MAX, cleanLabel, labelKey } = require('./profileGroups');
const { typed: typedTopic, TYPED } = require('./topic');
const { FAST_COST } = require('./models');
const { MENU, listLeft, besideRow } = require('./menuPlace');
const { fileLinks } = require('./fileLinks');
const { ABOUT: PACK_ABOUT } = require('./skillPacks');
const { closeFirst } = require('./windowGroups');
const { LONGEST } = require('./todoList');

// which links are the Jira part's (note 411): this file's source is written into the page, which gets `self.jiraLinks`
const LINKS_SOURCE = fs.readFileSync(path.join(__dirname, 'jiraLinks.js'), 'utf8');

function cssUrl(v) { return String(v).replace(/[^A-Za-z0-9:/._~?#@!$&*+,;=%-]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' '); }

function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// `shared` is for a page that another window shows (note 225): `window`, the one that runs the chat, in words, and
// `key`, what the two windows call the page by
function getHtml({ nonce, cspSource, marks = {}, shared = null }) {
  // glyphs are single-colour shapes, drawn as a CSS mask, each in its mark's tint
  const maskCss = (sel, glyph, tint) => `  ${sel} { -webkit-mask: url("${cssUrl(glyph)}") center / contain no-repeat; mask: url("${cssUrl(glyph)}") center / contain no-repeat; background-color: ${tint}; }`;
  // each icon's glyph, by its id (note 230)
  const markIds = Object.keys(marks).filter((id) => /^[\w-]+$/.test(id));
  const glyphCss = markIds.filter((id) => marks[id].glyph).map((id) => maskCss(`.k.glyph.m-${id}`, marks[id].glyph, marks[id].tint || 'currentColor')).join('\n');
  // what the page script needs: which marks have a glyph rule, and the image URI to fall back to
  const marksForPage = {};
  for (const id of markIds) marksForPage[id] = { glyph: !!marks[id].glyph, image: marks[id].image || '' };
  const marksJson = JSON.stringify(marksForPage).replace(/</g, '\\u003c');
  const sharedJson = JSON.stringify(shared).replace(/</g, '\\u003c');
  // what a page that another window shows has over the others: the band that says so, and where the chat runs, and the
  // strip that its window says things in (showStrip)
  const at = shared && esc(shared.window);
  const runs = shared ? `<div id="runs" title="This chat runs in ${at}. Closing this tab leaves it running.">Remote session · runs in ${at}</div>\n  ` : '';
  const strip = shared ? '<div id="strip" role="alert" hidden><span class="say"></span><button type="button" class="primary"></button></div>\n  ' : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data:; style-src ${cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style nonce="${nonce}">
  :root { color-scheme: light dark; }
  body { --page-bg: var(--vscode-sideBar-background); margin: 0; padding: 0; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-sideBar-background); display: flex; flex-direction: column; height: 100vh; }
  button { font-family: inherit; cursor: pointer; }
  svg { display: block; }

  /* tabs */
  #tabs { display: flex; align-items: stretch; border-bottom: 1px solid var(--vscode-panel-border); overflow-x: auto; scrollbar-width: thin; flex: none; position: relative; }
  .tab { display: flex; align-items: center; gap: 5px; padding: 5px 6px 5px 8px; font-size: 12px; cursor: pointer; white-space: nowrap; border-right: 1px solid var(--vscode-panel-border); color: var(--vscode-tab-inactiveForeground); border-bottom: 2px solid transparent; max-width: 170px; }
  .tab:hover { background: var(--vscode-list-hoverBackground); }
  .tab.active { color: var(--vscode-tab-activeForeground); border-bottom-color: var(--vscode-focusBorder); background: var(--vscode-editor-background); }
  .k { flex: none; width: 15px; height: 15px; border-radius: 3px; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; color: #fff; }
  .k.claude { background: #c96442; } .k.codex { background: #10a37f; }
  img.k { background: none; object-fit: cover; display: inline-block; }
  .k.glyph { border-radius: 0; color: var(--vscode-foreground); }
${glyphCss}
  .tab .t { overflow: hidden; text-overflow: ellipsis; }
  .tab .b { flex: none; width: 6px; height: 6px; border-radius: 50%; background: transparent; }
  .tab.busy .b { background: var(--vscode-charts-orange); animation: pulse 1s infinite; }
  .tab.bg .b { background: var(--vscode-descriptionForeground); animation: pulse 2.4s infinite; }
  .tab.attn .b { background: var(--vscode-charts-red); animation: none; }
  .tab .x { flex: none; opacity: .5; padding: 0 3px; border-radius: 3px; }
  .tab .x:hover { opacity: 1; background: var(--vscode-toolbar-hoverBackground); }
  #add { flex: none; padding: 5px 10px; cursor: pointer; font-size: 14px; color: var(--vscode-descriptionForeground); }
  #add:hover { color: var(--vscode-foreground); }
  /* where the list of profiles opens for the editor title bar's "+", which has no tab strip: the page's top right (note 221) */
  #nt-anchor { position: fixed; top: 0; right: 0; width: 0; height: 0; pointer-events: none; }
  @keyframes pulse { 50% { opacity: .3; } }

  body.single #tabs { display: none; }
  body.single { --page-bg: var(--vscode-editor-background); background: var(--vscode-editor-background); }
  /* in a tab of another window than the chat's (note 225): a band over the transcript says so, and where the chat runs,
     in the colours that VS Code marks a remote window with. A theme of high contrast gives those no ground: there the
     line under the band parts it from the transcript */
  #runs { flex: none; padding: 3px 12px; font-size: 11px; color: var(--vscode-statusBarItem-remoteForeground); background: var(--vscode-statusBarItem-remoteBackground); border-bottom: 1px solid; border-bottom-color: var(--vscode-panel-border); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* panes */
  #panes { flex: 1; min-height: 0; position: relative; }
  .pane { position: absolute; inset: 0; display: flex; flex-direction: column; }
  .log { flex: 1; overflow-y: auto; padding: 8px 10px 8px; }
  /* While it keeps to its end the page alone moves it. Chrome does so too, as something above goes or changes, which would
     look like a scroll of the user's (see 'scroll'); while they are up in it, that keeps what they read in its place. So
     what changes the height of lines that are there by itself calls pin, also where no event does it */
  .log:has(+ .jump[hidden]) { overflow-anchor: none; }
  /* the way back to the transcript's end while it is away from it, as Claude Code has it: a round arrow over the foot of
     the transcript, centred, that takes no room (its margins give back its height), with a dot once anything new comes
     in below (syncJump) */
  .jump { flex: none; position: relative; z-index: 3; align-self: center; width: 28px; height: 28px; margin: -36px 0 8px; padding: 0; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border)); background: var(--vscode-editorWidget-background); color: var(--vscode-descriptionForeground); box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0,0,0,.36)); cursor: pointer; animation: fadein .15s ease-out; }
  .jump:hover { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); }
  .jump svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .jump.news::after { content: ''; position: absolute; top: -1px; right: -1px; width: 7px; height: 7px; border-radius: 50%; background: var(--vscode-focusBorder); box-shadow: 0 0 0 2px var(--page-bg); }
  @keyframes fadein { from { opacity: 0; } }
  /* what the agent is doing, said where the eye is: under the last thing in the transcript, above the message */
  /* prompts waiting on the user, between the transcript and the message box: output that follows cannot carry them off */
  .dock { flex: none; max-height: 55%; overflow-y: auto; scroll-padding-bottom: 40px; padding: 6px 10px 0; border-top: 1px solid var(--vscode-panel-border); }
  .dock > .msg:last-child { margin-bottom: 4px; }
  .msg.waiting { font-style: italic; }
  .work { flex: none; display: flex; align-items: center; gap: 7px; padding: 2px 12px 6px; font-size: 12px; color: var(--vscode-descriptionForeground); }
  .work .sp { flex: none; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--vscode-charts-orange); border-right-color: transparent; animation: spin .8s linear infinite; }
  .work .wi { flex: none; width: 14px; height: 14px; }
  .work .what { color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .work .for { flex: none; font-variant-numeric: tabular-nums; }
  /* the tab's topic gives way first in a narrow pane: it shrinks a hundred times faster than what the tab is doing */
  .work .topic { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* the topic is the user's to change: a click on it, here or at the transcript's end, changes it where it is (editTopic).
     It is muted yellow wherever it shows (Sean, 2026-12-06: "can we do muted yellow everywhere?"): the theme's yellow
     taken toward the grey of the line it is in, so it reads as the tab's own words, not as a warning; the dots that
     part it from the rest of its line keep that grey (.sep: placeTopic) */
  .topic { cursor: pointer; color: color-mix(in srgb, var(--vscode-charts-yellow) 70%, var(--vscode-descriptionForeground)); }
  .work .topic::before, .topic .sep { color: var(--vscode-descriptionForeground); }
  .work .topic::before, .work .topic:not([hidden]) + .for:not(:empty)::before { content: '· '; }
  /* its words being changed: a box in their place, in the input's colours, the line's height kept. On the working line,
     while it is open, it doesn't give way first: the words before it do, all but entirely, then the box, to a few words,
     the dot before it counted in its place */
  .topic.editing { cursor: default; }
  .work .topic.editing { display: flex; align-items: center; gap: .3em; flex-shrink: 1; min-width: 5em; overflow: visible; }
  .work .topic.editing::before { content: '·'; }
  .work .topic.editing input { flex: 0 1 auto; min-width: 0; }
  .work:has(> .topic.editing) > .what { flex-shrink: 1000; }
  .topic input { font: inherit; margin: -1px 0; padding: 0 3px; max-width: 100%; box-sizing: border-box; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-focusBorder); border-radius: 2px; outline: none; cursor: text; }
  .work.ask .sp { border-color: var(--vscode-charts-red); animation: none; }
  .work.bg .sp { border-color: var(--vscode-descriptionForeground); border-right-color: transparent; animation-duration: 2.4s; opacity: .7; }
  .work.bg .what { color: var(--vscode-descriptionForeground); }
  /* A turn's sub-agents: a count at the foot that opens to a table of them, each with its model and what its turns cost. */
  .sa { cursor: pointer; text-decoration: underline dotted; }
  .subs { font-size: 11px; color: var(--vscode-descriptionForeground); overflow-x: auto; }
  .work + .subs { flex: none; padding: 0 12px 6px; }
  /* The tasks in the background, opened from where the working line names them: each with how long it has run and a Stop
     of its own (taskList) */
  .bgs { flex: none; padding: 0 12px 6px; }
  .bgs td.task { white-space: normal; color: var(--vscode-foreground); }
  .bgs button { font-size: 11px; padding: 0 8px; border-radius: 3px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .bgs button:disabled { opacity: .6; cursor: default; }
  .subs table { border-collapse: collapse; }
  .subs th, .subs td { padding: 1px 10px 1px 0; text-align: left; white-space: nowrap; vertical-align: baseline; }
  .subs th { font-weight: 600; }
  .subs td.n { font-variant-numeric: tabular-nums; }
  .subs .who { font-family: var(--vscode-editor-font-family); color: var(--vscode-foreground); }
  .result .subs { text-align: left; margin-top: 2px; }
  .mx { flex: none; max-height: 45%; overflow: auto; padding: 4px 12px 8px; border-top: 1px solid var(--vscode-panel-border); }
  .mx .mxh { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .mx .mxh .what { flex: 1; min-width: 0; }
  .mx .mxh button { flex: none; padding: 0 6px; font-size: 11px; border-radius: 8px; border: 1px solid var(--vscode-panel-border); background: none; color: inherit; cursor: pointer; }
  .mx .mxh button:hover { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); }
  .mx th { cursor: pointer; user-select: none; }
  .mx th:hover { color: var(--vscode-foreground); }
  .ix th { cursor: default; }
  .ix th:hover { color: inherit; }
  .ix .hint { margin-top: 4px; }
  .ix .dim { opacity: .65; margin-left: 4px; } .ix button.back { padding: 0 6px; font-size: 11px; border-radius: 8px; border: 1px solid var(--vscode-panel-border); background: none; color: inherit; cursor: pointer; }
  .ix button.back:hover { color: var(--vscode-foreground); } .ix button.back:disabled { opacity: .5; cursor: default; }
  .ix tr.off td { color: var(--vscode-disabledForeground, inherit); }
  /* the totals over the folders' rows (note 241): a count not made says why across the row */
  .ix table.ixf { margin-top: 6px; }
  .ix td.why { white-space: normal; opacity: .75; }
  .ix .ixnote { margin-top: 2px; opacity: .75; }
  /* the vendor's usage, opened from the footer: the profile and plan, each window of the plan or the cost, and when it
     was read. The profile's name wraps, however long and unbroken, rather than scroll the panel sideways */
  .pu th { cursor: default; }
  .pu th:hover { color: inherit; }
  .pu table:not(.lim) td { white-space: normal; overflow-wrap: anywhere; }
  .pu table + table { margin-top: 4px; }
  .pu tr.warn td { color: var(--vscode-charts-yellow); }
  .pu tr.error td { color: var(--vscode-charts-red); font-weight: 600; }
  .pu .line { margin-top: 3px; }
  .pu .line.stale { font-style: italic; }
  .pu .line.error { color: var(--vscode-charts-red); }
  .pu .foot { display: flex; gap: 12px; margin-top: 4px; }
  .pu button.lnk { background: none; border: none; padding: 0; font: inherit; color: var(--vscode-textLink-foreground); cursor: pointer; }
  .pu button.lnk:hover { text-decoration: underline; }
  .subs.mx th.n, .subs.mx td.n { text-align: right; }
  .mx tr.main td, .mx tr.total td { font-weight: 600; }
  .mx tr.total td { border-top: 1px solid var(--vscode-panel-border); }
  @keyframes spin { to { transform: rotate(360deg); } }
  .msg { margin: 0 0 8px; padding: 6px 8px; border-radius: 6px; white-space: pre-wrap; word-break: break-word; line-height: 1.45; }
  /* a message of the user's stands apart from the answers: to the right, a filled tint of the foreground so it shows in any theme, and space above it that marks where a turn begins */
  .user { margin: 18px 0 10px auto; width: fit-content; max-width: 88%; padding: 8px 12px; background: color-mix(in srgb, var(--vscode-foreground) 9%, var(--vscode-editor-background)); border: 1px solid color-mix(in srgb, var(--vscode-foreground) 12%, transparent); border-radius: 12px 12px 4px 12px; }
  .user:first-child { margin-top: 4px; }
  /* the prompt whose answer is at the top of the transcript, while its own bubble is scrolled off: its last two lines */
  .pinned { position: absolute; top: 0; left: 0; right: 10px; z-index: 2; padding: 4px 10px 14px; background: linear-gradient(to bottom, var(--page-bg) calc(100% - 12px), transparent); cursor: pointer; }
  /* a copy of the bubble the user sent, so it reads as theirs (as Claude Code pins it): from its start, three whole lines at most */
  .pinned .text { margin-left: auto; width: fit-content; max-width: 88%; padding: 8px 12px; background: color-mix(in srgb, var(--vscode-foreground) 9%, var(--vscode-editor-background)); border: 1px solid color-mix(in srgb, var(--vscode-foreground) 12%, transparent); border-radius: 12px 12px 4px 12px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
  .user.queued { opacity: .75; border-style: dashed; }
  .user .tag { float: right; font-size: 10px; color: var(--vscode-descriptionForeground); margin-left: 8px; }
  .user .unq { float: right; margin: -3px -6px 0 6px; padding: 0 4px; border: none; background: none; color: var(--vscode-descriptionForeground); font-size: 14px; line-height: 1; cursor: pointer; border-radius: 3px; }
  .user .unq:hover { color: var(--vscode-errorForeground); background: var(--vscode-toolbar-hoverBackground); }
  .user .unq.edit { font-size: 12px; margin-top: -2px; }
  .user .unq.edit:hover { color: var(--vscode-foreground); }
  .user .unq:disabled { opacity: .4; cursor: default; }
  .user .pics { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 6px; }
  /* pasted images in a sent message: small, as the vendors' own panels show them; a click shows one at the size it was kept, another puts it back */
  .user .pics img { max-height: 48px; max-width: 96px; border-radius: 4px; border: 1px solid var(--vscode-panel-border); display: block; cursor: zoom-in; }
  .user .pics img.big { max-height: none; max-width: 100%; cursor: zoom-out; }
  .assistant { padding-left: 2px; padding-right: 2px; }
  .live { opacity: .85; }

  /* an answer is Markdown, drawn */
  .md { white-space: normal; }
  .md > :first-child { margin-top: 0; } .md > :last-child { margin-bottom: 0; }
  .md p, .md ul, .md ol, .md pre, .md blockquote, .md .tbl, .md hr { margin: 0 0 8px; }
  .md h1, .md h2, .md h3, .md h4, .md h5, .md h6 { margin: 14px 0 6px; line-height: 1.3; font-weight: 600; }
  .md h1 { font-size: 1.35em; } .md h2 { font-size: 1.2em; } .md h3 { font-size: 1.08em; } .md h4, .md h5, .md h6 { font-size: 1em; }
  .md ul, .md ol { padding-left: 22px; } .md li { margin: 2px 0; } .md li > ul, .md li > ol { margin: 2px 0; } .md li > p { margin: 4px 0; }
  .md li.task { list-style: none; margin-left: -18px; }
  .md code { font-family: var(--vscode-editor-font-family); font-size: .92em; background: var(--vscode-textCodeBlock-background); padding: 1px 4px; border-radius: 3px; }
  .md pre { background: var(--vscode-textCodeBlock-background); padding: 8px 10px; border-radius: 6px; overflow-x: auto; white-space: pre; }
  /* a copy button on each code block and each tool call's command; shown when the pointer is over it */
  .code { position: relative; }
  .cp { position: absolute; top: 4px; right: 4px; font: inherit; font-size: 10px; line-height: 1; padding: 3px 6px; border-radius: 4px; border: 1px solid var(--vscode-panel-border); background: var(--vscode-editorWidget-background); color: var(--vscode-descriptionForeground); cursor: pointer; opacity: 0; transition: opacity .1s; }
  .code:hover .cp, .tool:hover .cp, .cp:focus, .cp.done { opacity: 1; }
  .cp:hover { color: var(--vscode-foreground); }
  .tool { position: relative; }
  .md pre code { background: none; padding: 0; font-size: 12px; }
  a.file { color: var(--vscode-textLink-foreground); text-decoration: none; } a.file:hover { color: var(--vscode-textLink-activeForeground); text-decoration: underline; }
  .md a { color: var(--vscode-textLink-foreground); text-decoration: none; } .md a:hover { color: var(--vscode-textLink-activeForeground); text-decoration: underline; }
  a.jira-key { color: var(--vscode-textLink-foreground); text-decoration: none; } a.jira-key:hover { color: var(--vscode-textLink-activeForeground); text-decoration: underline; }
  .md blockquote { padding: 0 0 0 10px; border-left: 3px solid var(--vscode-textBlockQuote-border, var(--vscode-panel-border)); color: var(--vscode-descriptionForeground); }
  .md hr { border: none; border-top: 1px solid var(--vscode-panel-border); }
  .md .tbl { overflow-x: auto; }
  .md table { border-collapse: collapse; }
  .md th, .md td { border: 1px solid var(--vscode-panel-border); padding: 3px 8px; text-align: left; vertical-align: top; }
  .md th { font-weight: 600; background: var(--vscode-textCodeBlock-background); }
  .thinking { color: var(--vscode-descriptionForeground); font-style: italic; font-size: 12px; }
  .tool { font-family: var(--vscode-editor-font-family); font-size: 12px; background: var(--vscode-textCodeBlock-background); border-left: 3px solid var(--vscode-charts-blue); }
  .tool .name { font-weight: 600; }
  .tool .in { color: var(--vscode-descriptionForeground); white-space: pre-wrap; max-height: 6em; overflow: hidden; }
  .tool .in.mono { font-family: var(--vscode-editor-font-family); font-size: 11.5px; }
  .tool .in:empty { display: none; }
  /* A long result is clipped, and does not take the wheel: scrolling the transcript passes over it. A click opens it to scroll on its own; another closes it. */
  .toolres { font-family: var(--vscode-editor-font-family); font-size: 11px; color: var(--vscode-descriptionForeground); border-left: 3px solid var(--vscode-panel-border); max-height: 8em; overflow: hidden; position: relative; }
  .toolres.more { cursor: pointer; }
  .toolres.more::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2.5em; background: linear-gradient(to bottom, transparent, var(--vscode-sideBar-background, var(--vscode-editor-background))); pointer-events: none; }
  .toolres.open { overflow: auto; cursor: auto; }
  .toolres.open::after { content: none; }
  .toolres.err { border-left-color: var(--vscode-charts-red); color: var(--vscode-errorForeground); }
  .status { color: var(--vscode-descriptionForeground); font-size: 11px; text-align: center; }
  .status .done { margin-top: 4px; color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
  /* under a note, above its buttons: Why?'s answer, the host's word, and the secret check's Show (note 720) */
  .status .why, .status .said { margin-top: 4px; }
  .status .vals { margin: 6px auto 0; width: fit-content; max-width: 100%; max-height: 12em; overflow: auto; box-sizing: border-box; padding: 4px 8px; border-radius: 4px; text-align: left; white-space: pre-wrap; word-break: break-all; font-family: var(--vscode-editor-font-family); font-size: 12px; color: var(--vscode-foreground); background: var(--vscode-textCodeBlock-background, transparent); }
  .status .vals .n, .status .vals .more { color: var(--vscode-descriptionForeground); }
  .status.warn { color: var(--vscode-editorWarning-foreground, var(--vscode-charts-yellow)); }
  .status.switch { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; }
  .status.switch .sw { flex: 0 1 auto; min-width: 0; }
  .status.switch .btns { flex: none; margin: 0; }
  .status.switch .btns button { white-space: nowrap; }
  .status.switch::before, .status.switch::after { content: ''; flex: 1; min-width: 16px; border-top: 1px solid var(--vscode-panel-border, var(--vscode-widget-border, #8884)); }
  .status.sub { text-align: left; padding-left: 4px; }
  .status.sub::before { content: '\\2937\\00a0'; }
  .status.sub .who { font-family: var(--vscode-editor-font-family); color: var(--vscode-foreground); }
  .ask .aside { font-size: 11px; color: var(--vscode-descriptionForeground); margin: 0 0 8px; }
  .error { color: var(--vscode-errorForeground); border-left: 3px solid var(--vscode-charts-red); }
  /* a turn's summary line; and, between turns, the tab's topic on a line of its own when something else is last (placeTopic) */
  .result, .topicline { font-size: 11px; color: var(--vscode-descriptionForeground); text-align: right; }
  /* ⑂ and ⧉ at the right end of that line (note 221) */
  .acts { display: inline-flex; gap: 2px; margin-left: 6px; vertical-align: middle; }
  .acts .ln { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 2px; font: inherit; font-size: 10px; border: none; background: none; border-radius: 3px; color: var(--vscode-descriptionForeground); cursor: pointer; }
  .acts .ln:hover, .acts .ln:focus-visible { color: var(--vscode-foreground); }
  .acts .ln:disabled { opacity: .5; cursor: default; }
  .acts .ln svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
  /* and under that line the to-do that the answer leaves the user (note 290, placeOffer): in line with the answer's words,
     its own wrapped beside its buttons, and no wider than it has to be, as its tooltip is under its middle */
  .offer { display: flex; align-items: flex-start; gap: 6px; width: fit-content; max-width: 100%; margin: 6px 0 0 -6px; white-space: normal; text-align: left; font-size: 12px; line-height: 20px; color: var(--vscode-foreground); }
  .offer.added { color: var(--vscode-descriptionForeground); }
  .offer .ic { flex: none; display: inline-flex; align-items: center; height: 20px; color: var(--vscode-descriptionForeground); }
  .offer .ic svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
  .offer .t { min-width: 0; overflow-wrap: anywhere; }
  .offer button { flex: none; min-width: 20px; height: 20px; }
  .offer .close { padding: 0; font: inherit; font-size: 14px; border: none; background: none; border-radius: 3px; color: var(--vscode-descriptionForeground); cursor: pointer; }
  .offer .close:hover, .offer .close:focus-visible { color: var(--vscode-foreground); }
  .perm { border: 1px solid var(--vscode-inputValidation-warningBorder); background: var(--vscode-inputValidation-warningBackground); }
  .perm .btns { display: flex; gap: 6px; margin-top: 6px; }
  .perm .path { font-family: var(--vscode-editor-font-family); font-size: 11.5px; color: var(--vscode-descriptionForeground); margin: 2px 0 4px; word-break: break-all; }
  .perm .reason { color: var(--vscode-descriptionForeground); margin: 2px 0 4px; }
  .perm .what { color: var(--vscode-descriptionForeground); margin: 2px 0 4px; }
  .perm pre { margin: 0 0 4px; padding: 6px 8px; border-radius: 4px; background: var(--vscode-textCodeBlock-background); font-family: var(--vscode-editor-font-family); font-size: 11.5px; line-height: 1.4; white-space: pre-wrap; word-break: break-word; max-height: 24em; overflow: auto; }
  .perm .diff .del { display: block; background: var(--vscode-diffEditor-removedLineBackground, rgba(255,0,0,.18)); }
  .perm .diff .add { display: block; background: var(--vscode-diffEditor-insertedLineBackground, rgba(0,255,0,.14)); }
  .perm .diff .cut { display: block; color: var(--vscode-descriptionForeground); font-style: italic; }
  .perm button, .empty button, #secret button, #strip button, .offer .add { font-size: 11px; padding: 2px 10px; border-radius: 3px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .perm button.primary, #secret button.primary, #strip button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  /* a question from the agent: its choices as buttons, a line for an answer of your own, and the answers once given */
  .ask { border: 1px solid var(--accent, var(--vscode-focusBorder)); border-radius: 8px; padding: 8px 10px 10px; white-space: normal; }
  .ask .q { margin: 2px 0 8px; }
  .ask .chip { display: inline-block; font-size: 10px; letter-spacing: .04em; text-transform: uppercase; color: var(--vscode-descriptionForeground); margin-bottom: 2px; }
  .ask .t { display: block; font-weight: 600; margin-bottom: 4px; }
  .ask .opt { display: block; width: 100%; box-sizing: border-box; text-align: left; margin: 3px 0; padding: 5px 9px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-input-background); color: var(--vscode-foreground); font-size: 12px; line-height: 1.4; }
  .ask .opt:hover { border-color: var(--vscode-focusBorder); }
  .ask .opt.on { border-color: var(--accent, var(--vscode-focusBorder)); background: var(--vscode-list-activeSelectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-list-activeSelectionForeground, var(--vscode-foreground)); }
  .ask .opt .d { display: block; font-size: 11px; opacity: .8; }
  .ask .other { width: 100%; box-sizing: border-box; margin: 3px 0; padding: 5px 9px; font: inherit; font-size: 12px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-panel-border); border-radius: 6px; outline: none; }
  .ask .other:focus { border-color: var(--vscode-focusBorder); }
  .ask .btns { display: flex; gap: 6px; margin-top: 4px; }
  .status .btns { display: flex; gap: 6px; margin-top: 6px; justify-content: center; }
  .ask .btns button, .status .btns button { font-size: 11px; padding: 3px 12px; border-radius: 3px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .ask .btns button.primary, .status .btns button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .ask .btns button:disabled { opacity: .45; cursor: default; }
  /* a waiting card's buttons stay in view however long the card is: the row is held at the dock's bottom edge, over the
     card's text as it scrolls behind. It reaches the card's edges, in the card's own colour */
  .dock > .msg > .btns { position: sticky; bottom: 0; z-index: 1; margin: 0 -8px -6px; padding: 6px 8px; border-radius: 0 0 5px 5px; background: var(--page-bg); }
  .dock > .perm > .btns { background: linear-gradient(var(--vscode-inputValidation-warningBackground, transparent), var(--vscode-inputValidation-warningBackground, transparent)), var(--page-bg); }
  .dock > .ask > .btns { margin: 0 -10px -10px; padding: 6px 10px 10px; border-radius: 0 0 7px 7px; }
  .ask.done { border-color: var(--vscode-panel-border); padding: 6px 10px; }
  .ask.done .q { margin: 2px 0; } .ask.done .t { display: inline; font-weight: 500; margin: 0 6px 0 0; }
  .ask.done .a { color: var(--accent, var(--vscode-textLink-foreground)); font-weight: 600; }
  .ask.done .a.none { color: var(--vscode-descriptionForeground); font-weight: 400; }
  .ask.done .where { font-size: 11px; color: var(--vscode-descriptionForeground); }
  /* the to-do list, above all else in the side bar (note 290): its box, then a line each; a long list scrolls in itself */
  #todo { flex: none; display: flex; flex-direction: column; box-sizing: border-box; max-height: 45%; padding: 6px 12px; border-bottom: 1px solid var(--vscode-panel-border); }
  #todo input { flex: none; width: 100%; min-width: 0; box-sizing: border-box; padding: 3px 6px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 2px; }
  #todo input:focus { border-color: var(--vscode-focusBorder); outline: none; }
  #todo .items { min-height: 0; overflow-y: auto; }
  #todo .items:not(:empty) { margin-top: 4px; }
  /* a line is as high as its buttons, 22 px: as a session's row below, and as in VS Code's own lists (Sean, 2027-01-01) */
  #todo .item, #todo .gone { display: flex; align-items: center; padding-left: 4px; border-radius: 3px; }
  #todo .gone { gap: 2px; }
  #todo .item:hover { background: var(--vscode-list-hoverBackground); }
  #todo .item .t { flex: 1; min-width: 0; margin-right: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #todo .item.copied .t, #todo .gone { color: var(--vscode-descriptionForeground); }
  /* an alert whose time has come: the words pulse between their own colour and red, until they are clicked */
  #todo .item.rings .t { animation: todo-ring 1.6s ease-in-out infinite; cursor: pointer; }
  @keyframes todo-ring { 50% { color: var(--vscode-charts-red); } }
  .vscode-reduce-motion #todo .item.rings .t { animation: none; color: var(--vscode-charts-red); font-weight: 600; }   /* not by its colour alone */
  #todo .item input { flex: 1; height: 22px; margin-right: 4px; padding: 0 6px; }   /* no higher than its line */
  #todo .item .more { display: none; }   /* only where nothing hovers, below */
  /* a picture is 14 px wide, and 4 px from the next one, as in VS Code's own lists (Sean, 2027-01-01) */
  #todo button { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 22px; padding: 0 2px; font: inherit; border: none; border-radius: 3px; background: none; color: var(--vscode-descriptionForeground); }
  #todo button:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); }
  #todo button:focus-visible { outline-offset: -2px; }   /* inside, as the list's edge would cut it */
  #todo .gone button { color: var(--vscode-textLink-foreground); }
  #todo button svg { pointer-events: none; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
  #todo .fault { padding: 2px 4px; color: var(--vscode-errorForeground); overflow-wrap: anywhere; }
  #heard { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }   /* for a screen reader alone */
  /* compact: little space above New tab and between it and the sessions (Sean, 2026-12-12) */
  .empty { padding: 6px 16px; text-align: center; color: var(--vscode-descriptionForeground); }
  .empty button { font-size: 12px; padding: 4px 12px; display: inline-flex; gap: 6px; align-items: center; }
  #past { margin-top: 0; text-align: left; }
  #past .hd { display: flex; align-items: center; gap: 6px; margin: 0 2px 6px; }
  #past .h { flex: 1; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
  #past .refresh { font-size: 11px; padding: 0 6px; }
  #past input { width: 100%; box-sizing: border-box; margin-bottom: 6px; padding: 3px 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 2px; }
  #past .row { display: flex; align-items: center; gap: 6px; padding: 3px 4px; border-radius: 3px; cursor: pointer; color: var(--vscode-foreground); }
  #past .row:hover { background: var(--vscode-list-hoverBackground); }
  #past .row .t { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #past .row .w { flex: none; font-size: 11px; color: var(--vscode-descriptionForeground); }
  /* a tree's rows (note 253): where a narrow side bar has no room for the whole row, the end of its words is cut, and
     its name last of all. The name's share of what is missing (1) comes to nothing beside 99999; beside 1000 it was a
     fiftieth of a pixel, enough to cut it */
  #past .row.repo .t { flex-basis: auto; }
  #past .row.repo .w { flex: 0 99999 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* the rules (note 613): a heading, with who decides at its end, then a line a rule, set in under it: its name has the
     room there is, whose it is 40% of the row at most, and each is cut at its end */
  #past .row.rhead { padding-top: 9px; cursor: default; }
  #past .row.rhead:hover { background: none; }
  #past .row.rhead .t { font-size: 11px; font-weight: 600; }
  #past .row.rule { padding-left: 12px; }
  #past .row.rule .w { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #past .row.rule .w:empty { display: none; }
  #past .none { padding: 4px; }
  /* the user's other windows (note 225): a group each, set in under its window's name, above this folder's sessions,
     with a line under it. A chat that waits for the user stands out. How a chat stands, and where a session is open,
     has 60% of the row at most, and is cut at its end. The head is one line at any width, or the rows below would move
     as its count changes. The folder's name gives way, cut at its end (99999, as above); the count does only where
     nothing of that is left, and (desktop), which tells two windows on one folder apart, never */
  #past .win { margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  #past .win .head { display: flex; padding: 3px 4px; font-size: 12px; color: var(--vscode-descriptionForeground); white-space: nowrap; }
  #past .win .head b, #past .win .head span { overflow: hidden; text-overflow: ellipsis; }
  #past .win .head b { flex-shrink: 99999; font-weight: 600; color: var(--vscode-foreground); }
  #past .win .head b + b { flex: none; }
  #past .win .head b + b, #past .win .head span { white-space: pre; }   /* with the space it begins with */
  #past .win .row { padding-left: 14px; }
  #past .win .note { padding: 0 4px 0 14px; font-size: 12px; color: var(--vscode-descriptionForeground); }
  #past .win .w, #past .row .w.there { flex: 0 1 auto; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #past .win .w.waits { color: var(--vscode-charts-yellow); }
  #past .trim, #past .keep { display: flex; align-items: center; gap: 6px; margin-top: 6px; padding: 3px 4px; border-radius: 3px; color: var(--vscode-descriptionForeground); }
  #past .trim:hover, #past .keep:hover { color: var(--vscode-foreground); background: var(--vscode-list-hoverBackground); }
  #past .trim .t, #past .keep .t { flex: 1; cursor: pointer; }
  /* the line under the switch that keeps sign-ins (note 140): wrapped, not cut, since it may say what is wrong */
  #past .keep { flex-wrap: wrap; row-gap: 2px; }
  #past .keep .d { flex-basis: 100%; font-size: 11px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
  #past .row.in { padding-left: 16px; }
  #past .row.deep { padding-left: 28px; }   /* under a node that is in another one */
  #past .row.still { cursor: default; }     /* with nothing to open */
  #past .row.off .t { color: var(--vscode-descriptionForeground); }
  #past .row .tw { flex: none; width: 12px; font-size: 10px; color: var(--vscode-descriptionForeground); text-align: center; }
  #past .row .tw:not(:empty) { cursor: pointer; }
  #past .file { padding: 2px 4px 2px 26px; border-radius: 3px; cursor: pointer; font-size: 12px; color: var(--vscode-descriptionForeground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #past .file.in { padding-left: 38px; }
  /* who has a skill (whose): each mark in a place of its own, so they line up down the list */
  #past .by, #past .by > span { flex: none; display: flex; }
  #past .by { gap: 2px; }
  #past .by > span { width: 15px; }
  /* and with switches in the list, a row with none keeps the place of one free, the switch's 28 and the gap's 6: its
     marks, or with no Codex here its words, end where the others' do. The rules' rows are not among them */
  #past .rows:has(.item:not(.rule) > .sw, .snode > .sw) .row > :is(.by, .w):last-child { margin-right: 34px; }
  /* where a narrow side bar has no room for that, such a row's words are cut, so its marks stay in line and its name
     keeps a letter or two: with more, a count such as 66 was cut to 6. A repo's row gives way as said above */
  #past .rows:has(.item:not(.rule) > .sw, .snode > .sw) .row:not(:has(> .sw)) > .t { min-width: 16px; }
  #past .rows:has(.item:not(.rule) > .sw, .snode > .sw) .row:not(:has(> .sw), .repo) > .w { flex-shrink: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* and in a row with a switch, but the rules': the name keeps some room, its words give way and are cut, and the
     switch, which never shrinks, stays in the bar. A repo's words give way as said above */
  #past .row:has(> .sw):not(.rule) > .t { min-width: 16px; }
  #past .row:has(> .sw):not(.rule, .repo) > .w { flex-shrink: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #past .file:hover { color: var(--vscode-foreground); background: var(--vscode-list-hoverBackground); }
  #past .etabs { flex-wrap: wrap; gap: 2px; }
  #past .etab { font-size: 11px; padding: 2px 6px; border: none; border-radius: 3px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
  #past .etab:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); }
  #past .etab.on { color: var(--vscode-foreground); box-shadow: inset 0 -2px var(--vscode-focusBorder, #0078d4); border-radius: 3px 3px 0 0; }
  #past .etabs .refresh { margin-left: auto; }
  #past .row .w.st-connected { color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
  #past .row .w.st-failed, #past .row .w.st-needs-auth { color: var(--vscode-charts-orange); }
  #past .row .fork, #past .row .rename { flex: none; visibility: hidden; font-size: 12px; padding: 0 2px; line-height: 16px; border: none; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
  #past .row:hover .fork, #past .row:hover .rename { visibility: visible; }
  #past .row .rename + .fork { margin-left: -4px; }   /* the pair sits together: 2px apart, not the row's 6px gap */
  #past .row .fork:hover, #past .row .rename:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); border-radius: 3px; }
  /* ⑂'s name for the copy, asked in place (askForkName) */
  input.forkname { flex: 0 1 18em; width: 18em; min-width: 6em; font: inherit; font-size: 12px; padding: 0 4px; height: 18px; vertical-align: middle;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-focusBorder); border-radius: 2px; outline: none; }

  /* the new tab's name, at the top of the "+" list (newTabMenu) */
  .pop input.newname { display: block; box-sizing: border-box; width: calc(100% - 8px); margin: 4px 4px 2px; font: inherit; padding: 0 6px; height: 24px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 4px; outline: none; }
  .pop input.newname:focus { border-color: var(--vscode-focusBorder); }
  .pop input.newname::placeholder { color: var(--vscode-input-placeholderForeground); }

  /* every session, in the "+" list's place (showAll): the way back and the search above, the sessions scrolling under them */
  .pop.showall { display: flex; flex-direction: column; overflow: hidden; }
  .pop.showall > :not(.allbox) { display: none; }
  .allbox { display: flex; flex-direction: column; min-height: 0; }
  .allbox .allhead { display: flex; align-items: center; flex: none; }
  .allbox .allhead button, .groupform .formhead button { flex: none; width: 22px; height: 24px; margin-top: 2px; padding: 0; font: inherit; font-size: 16px; line-height: 20px; border: none; border-radius: 4px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
  .allbox .allhead button:hover, .groupform .formhead button:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); }
  .allbox .allhead input.newname { flex: 1; width: auto; min-width: 0; }
  .allbox .list { overflow-y: auto; min-height: 0; max-height: 420px; }
  .pop.profiles .it .ren svg { width: 11px; height: 11px; vertical-align: -1px; }
  /* a row's ✎ and bin take no room till it is pointed at or has the focus: the names are cut enough as it is */
  .allbox .it .ren { display: none; }
  .allbox .it:hover .ren, .allbox .it:focus .ren { display: inline-block; }
  .allbox .it.asking { cursor: default; }
  .allbox .it.asking .ren { display: none; }
  .allbox .sure button { font: inherit; margin: 3px 6px 1px 0; padding: 0 7px; border: none; border-radius: 3px; cursor: pointer; color: var(--vscode-button-secondaryForeground, var(--vscode-foreground)); background: var(--vscode-button-secondaryBackground, var(--vscode-toolbar-hoverBackground)); }
  .allbox .sure button.yes { color: var(--vscode-button-foreground); background: var(--vscode-errorForeground); }
  .allbox .sure button:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }

  /* composer: the message on top, the tools in a row beneath. Each kind of tab takes its own vendor's look. */
  #composer { --accent: #D97757; margin: 0 8px 4px; border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 10px; background: var(--vscode-input-background); flex: none; display: flex; flex-direction: column; }
  #composer:focus-within { border-color: var(--accent); }
  #composer.off { opacity: .6; }
  #input { resize: none; min-height: 22px; max-height: 180px; font-family: inherit; font-size: inherit; line-height: 1.45; background: transparent; color: var(--vscode-input-foreground); border: none; outline: none; padding: 9px 12px 7px; }
  #input::placeholder { color: var(--vscode-input-placeholderForeground); }
  /* pasted images wait above the message */
  /* the secret check: a strip above the composer while a message that looks like it holds a key waits (note 212) */
  #secret, #strip { margin: 0 8px 4px; padding: 6px 10px; border: 1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-charts-yellow)); border-radius: 8px; background: var(--vscode-inputValidation-warningBackground, transparent); flex: none; font-size: 12px; }
  /* the strip of a page that another window shows (note 225): its words, and a button at their end. While it holds the
     page, what doesn't work is dimmed, and nothing says that the chat is at work */
  #strip { display: flex; align-items: center; gap: 10px; }
  #strip .say { flex: 1; }
  body.held [inert] { opacity: .5; }
  body.held .work, body.held .bgs { display: none; }
  #lost { margin: 0 8px 4px; padding: 6px 10px; border: 1px solid var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground)); border-radius: 8px; background: var(--vscode-inputValidation-errorBackground, transparent); flex: none; font-size: 12px; }
  #lost[hidden] { display: none; }
  #secret .acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  #secret .why { margin-top: 6px; color: var(--vscode-descriptionForeground); }
  /* what it found: a row per value, with its line, its rule and the value in its line; the rows line up, and scroll when many */
  #secret .found { margin-top: 4px; max-height: 13em; overflow-y: auto; }
  #secret .found button { display: grid; grid-template-columns: 4.5em 11em minmax(0, 1fr) auto; gap: 8px; align-items: baseline; width: 100%; text-align: left; padding: 1px 6px; border: none; border-radius: 4px; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
  #secret .found.oneline button { grid-template-columns: 11em minmax(0, 1fr) auto; }
  #secret .found.oneline .ln { display: none; }
  #secret .found button:hover { background: var(--vscode-list-hoverBackground); }
  #secret .found button.on { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  #secret .found .ln, #secret .found .n { opacity: 0.75; font-variant-numeric: tabular-nums; }
  #secret .found .rule, #secret .found .val { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #secret .found .val { font-family: var(--vscode-editor-font-family); font-size: 11px; }
  #secret .found .before, #secret .found .after { opacity: 0.7; }
  #secret .found mark { background: var(--vscode-editor-findMatchHighlightBackground, rgba(234, 92, 0, 0.33)); color: inherit; border-radius: 2px; }
  #secret .found button.more { display: block; width: auto; color: var(--vscode-textLink-foreground); }
  body.bare #secret { display: none; }
  #shots { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px 0; }
  .shot { position: relative; flex: none; width: 56px; height: 56px; border-radius: 6px; overflow: hidden; border: 1px solid var(--vscode-panel-border); background: var(--vscode-editor-background); }
  .shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .shot .x { position: absolute; top: 2px; right: 2px; width: 16px; height: 16px; padding: 0; border: none; border-radius: 50%; background: rgba(0,0,0,.65); color: #fff; font-size: 11px; line-height: 16px; text-align: center; }
  .shot .x:hover { background: #000; }
  /* files and folders added to the next message (note 223): a chip each, above the message, as the pasted images wait */
  #chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 10px 0; }
  .chip { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 240px; height: 22px; padding: 0 2px 0 6px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-editor-background); font-size: 12px; }
  .chip svg { flex: none; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linejoin: round; color: var(--vscode-descriptionForeground); }
  .chip .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip .x { flex: none; width: 16px; height: 16px; padding: 0; border: none; border-radius: 4px; background: none; color: var(--vscode-descriptionForeground); font-size: 13px; line-height: 16px; }
  .chip .x:hover { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-foreground); }
  #composer.dropping { border-style: dashed; border-color: var(--accent); }
  #tools { display: flex; align-items: center; gap: 2px; padding: 3px 5px 5px 6px; border-top: 1px solid var(--vscode-panel-border); color: var(--vscode-descriptionForeground); font-size: 12px; min-width: 0; }
  #tools .sp { flex: 1; min-width: 4px; }
  #tools .sep { flex: none; width: 1px; height: 16px; margin: 0 5px; background: var(--vscode-panel-border); }
  .tb { flex: none; display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 5px; border: none; border-radius: 6px; background: none; color: inherit; font-size: 12px; white-space: nowrap; }
  button.tb:hover:not(:disabled) { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-foreground); }
  .tb:disabled { opacity: .45; cursor: default; }
  .tb svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  #t-ctx { cursor: default; }
  #t-ctx svg { width: 16px; height: 16px; transform: rotate(-90deg); }
  #t-ctx .track { stroke: currentColor; opacity: .25; stroke-width: 2.4; }
  #t-ctx .fill { stroke: var(--accent); stroke-width: 2.4; }
  #t-ctx.warn .fill { stroke: var(--vscode-charts-yellow); } #t-ctx.error .fill { stroke: var(--vscode-charts-red); }
  #t-cache { cursor: default; } #t-cache.cold { opacity: .55; }
  #t-model { min-width: 0; flex: 0 1 auto; overflow: hidden; }
  #t-model .m { overflow: hidden; text-overflow: ellipsis; }
  #t-model .e { flex: none; }
  #t-model .chev { display: none; }
  #t-model.off .m { color: var(--vscode-editorWarning-foreground, var(--vscode-charts-yellow)); }
  #t-mode.risk { color: var(--vscode-charts-yellow); }
  #send { flex: none; width: 28px; height: 28px; margin-left: 4px; border: none; border-radius: 7px; background: var(--accent); color: #fff; display: inline-flex; align-items: center; justify-content: center; }
  #send:hover:not(:disabled) { filter: brightness(1.1); }
  #send:disabled { opacity: .4; cursor: default; }
  #send svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  #send.stop svg { fill: currentColor; stroke: none; width: 12px; height: 12px; }

  /* dictation: the microphone carries a ring that swells with your voice, and a running time */
  #t-mic { position: relative; }
  #t-mic .ring { position: absolute; left: 5px; top: 4px; width: 16px; height: 16px; border-radius: 50%; background: var(--vscode-charts-red); opacity: 0; transform: scale(1); transition: transform 90ms linear; pointer-events: none; }
  #t-mic .ic, #t-mic .tm { position: relative; }
  #t-mic .tm { font-variant-numeric: tabular-nums; }
  #t-mic.rec { color: var(--vscode-charts-red); } #t-mic.rec .ring { opacity: .28; }
  #t-mic.silent { color: var(--vscode-charts-yellow); }
  #t-mic.busy .ic { animation: pulse 1s infinite; }
  #composer.listening { border-color: var(--vscode-charts-red); }

  /* Claude Code: a squared box, a rule above the tools, the model in a pill, a salmon square to send */
  #composer.claude #t-model { background: var(--vscode-badge-background, rgba(128,128,128,.2)); color: var(--vscode-foreground); border-radius: 12px; padding: 0 10px; }
  #composer.claude #t-model .e { color: var(--vscode-descriptionForeground); }

  /* Codex: a large soft box with no rule, the sandbox beside the +, the effort in violet, a round neutral button to send */
  #composer.codex { --accent: var(--vscode-focusBorder); border-radius: 20px; }
  #composer.codex #input { padding: 12px 16px 6px; min-height: 40px; }
  #composer.codex #tools { border-top: none; padding: 2px 8px 8px 10px; gap: 4px; }
  #composer.codex #t-add { order: 1; } #composer.codex #t-mode { order: 2; } #composer.codex #t-model { order: 3; }
  #composer.codex .sep { order: 4; } #composer.codex #t-ide { order: 5; } #composer.codex .sp { order: 6; } #composer.codex #t-mic { order: 7; } #composer.codex #send { order: 8; }
  #composer.codex #t-model { color: var(--vscode-foreground); }
  #composer.codex #t-model .e { color: #b48ead; }
  #composer.codex #t-model .chev { display: block; width: 12px; height: 12px; opacity: .7; }
  /* the IDE-context toggle says its state by colour alone: green when on, grey when off */
  #t-ide { color: var(--vscode-descriptionForeground); opacity: .75; }
  #t-ide.on { color: var(--vscode-charts-green, var(--vscode-testing-iconPassed)); opacity: 1; }
  /* the fast-mode toggle (note 212), Claude Code's own mark beside the model pill, says its state the same way: grey
     when off, the accent colour when on, and half-lit while it is on and the session is at standard speed for now */
  #t-fast { justify-content: center; min-width: 20px; padding: 0 3px; font-size: 14px; color: var(--vscode-descriptionForeground); opacity: .75; }
  #t-fast.on { color: var(--accent); opacity: 1; }
  #t-fast.cool { opacity: .5; }
  /* a neutral disc mixed from the text colour, so it shows on any theme; a theme's secondary button colour can match the box */
  #composer.codex #send { width: 30px; height: 30px; border-radius: 50%; background: rgba(128,128,128,.4); background: color-mix(in srgb, var(--vscode-foreground) 26%, transparent); color: var(--vscode-foreground); }
  #composer.codex #send.stop { background: var(--vscode-foreground); color: var(--vscode-editor-background); }

  /* menus open upward from the tool that owns them; none is narrower than a list beside a row is made (menuPlace.js) */
  .pop { position: fixed; z-index: 10; min-width: ${MENU.least}px; max-width: min(340px, calc(100vw - 16px)); overflow-y: auto; background: var(--vscode-menu-background, var(--vscode-editorWidget-background)); color: var(--vscode-menu-foreground, var(--vscode-foreground)); border: 1px solid var(--vscode-menu-border, var(--vscode-panel-border)); border-radius: 8px; padding: 4px; box-shadow: 0 4px 16px rgba(0,0,0,.35); font-size: 12px; }
  #submenu { z-index: 11; } #submenu2 { z-index: 12; }
  /* one higher than the window scrolls, 8 or more kept at both ends (26: with the padding and border of one at its own width) */
  .pop.sub { max-height: calc(100vh - 26px); }
  .pop .h { padding: 5px 8px 3px; font-size: 10px; letter-spacing: .04em; text-transform: uppercase; color: var(--vscode-descriptionForeground); }
  .kw { position: relative; display: inline-flex; flex: none; }
  .kw .vdot { position: absolute; right: -3px; bottom: -2px; width: 6px; height: 6px; border-radius: 50%; box-shadow: 0 0 0 1px var(--vscode-sideBar-background, var(--vscode-editor-background)); }
  .vdot.claude { background: #D97757; } .vdot.codex { background: #10a37f; }
  .pop .h .k { width: 11px; height: 11px; vertical-align: -2px; margin-right: 2px; }
  .pop .g { margin-top: 3px; padding: 4px 8px 2px 14px; border-top: 1px solid var(--vscode-menu-separatorBackground, var(--vscode-panel-border)); font-size: 10px; color: var(--vscode-descriptionForeground); }
  .pop .msep { margin: 3px 0; border-top: 1px solid var(--vscode-menu-separatorBackground, var(--vscode-panel-border)); }
  .pop .note { padding: 5px 8px;color: var(--vscode-descriptionForeground); white-space: normal; }
  .pop .it { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto auto; column-gap: 6px; align-items: baseline; padding: 4px 8px; border-radius: 5px; cursor: pointer; outline: none; }
  .pop .it:hover, .pop .it.cur, .pop .it:focus { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, inherit); }
  .pop.vendor .it { padding: 6px 8px; }
  /* the list of profiles: each row with its mark, after the tick; a long name cut by the row's width, whole in its tooltip */
  .pop.profiles .it { grid-template-columns: 14px 14px minmax(0, 1fr) auto auto; }
  .pop.profiles .it .l { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop.profiles .it .d { grid-column: 3 / -1; }
  /* an account of a group, under the group's row: its mark set in, its tick under the others' */
  .pop.profiles .it.member { grid-template-columns: 14px 28px minmax(0, 1fr) auto auto; }
  .pop.profiles .it.member .mk { justify-content: flex-end; }
  /* the user's other windows (note 225) in the "+" list, a group each as in the side bar's (#past .win). How a chat
     stands, and where a session is open, leaves its name 35% of the row, and is cut at its end: with more for the name,
     "waits for you" was cut in the narrowest list, that of one account with a short name. These rows have no › */
  .pop .win { margin-bottom: 3px; padding-bottom: 3px; border-bottom: 1px solid var(--vscode-menu-separatorBackground, var(--vscode-panel-border)); }
  .pop .win .head { padding: 5px 8px 3px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
  .pop .win .head b { font-weight: 600; color: var(--vscode-menu-foreground, var(--vscode-foreground)); }
  .pop .win .note { padding-top: 0; }
  .pop.profiles .win .it, .pop.profiles .it.there { grid-template-columns: 14px 14px minmax(35%, 1fr) minmax(0, auto); }
  .pop .win .it .hint, .pop .it.there .hint { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop .it .mk { display: inline-flex; align-self: center; }
  .pop .it .mk .k { width: 12px; height: 12px; }
  .pop .it.dis { opacity: .45; cursor: default; pointer-events: none; }
  .pop .it .ck { color: var(--accent, currentColor); }
  .pop .it .hint { color: var(--vscode-descriptionForeground); font-size: 11px; }
  .pop .it .hint.green { color: var(--vscode-charts-green); } .pop .it .hint.yellow { color: var(--vscode-charts-yellow); }
  .pop .it .chev { font-size: 15px; line-height: 10px; }
  /* a submenu given its width (placeSub): its lines wrap, a word too long for one breaks, and a row's grey text, a model's
     id, goes under its name, where it can't run into it */
  .pop.tight { box-sizing: border-box; max-width: none; overflow-wrap: anywhere; }
  .pop.tight .it .hint { grid-area: 2 / 2 / auto / -1; }
  /* a submenu drawn in its list's place (drillIn): its row back first, a line under it */
  .pop.drill { box-sizing: border-box; }
  .pop .it.back { margin-bottom: 3px; border-bottom: 1px solid var(--vscode-menu-separatorBackground, var(--vscode-panel-border)); border-radius: 5px 5px 0 0; }
  .pop .it.back .ck { color: inherit; font-size: 15px; line-height: 10px; }
  .pop .it .d { grid-column: 2 / -1; color: var(--vscode-descriptionForeground); font-size: 11px; white-space: normal; }
  /* a profile renamed in its row (note 230): its ✎ right after the name, shown on hover or with the row focused, a long name cut
     and the ✎ kept; then a field in the name's box, and the line under it says how to save, or why the name can't be used */
  .pop.profiles .it .nm { display: flex; align-items: baseline; gap: 4px; min-width: 0; }
  .pop.profiles .it .nm .l { flex: 0 1 auto; min-width: 0; }
  .pop.profiles .it .ren { flex: none; visibility: hidden; font: inherit; font-size: 12px; padding: 0 2px; line-height: 16px; border: none; border-radius: 3px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
  .pop.profiles .it:hover .ren, .pop.profiles .it:focus .ren { visibility: visible; }
  .pop.profiles .it .ren:hover { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); }
  .pop.profiles .it.editing { cursor: default; }
  .pop.profiles .it.editing .l, .pop.profiles .it.editing .ren { display: none; }
  .pop.profiles .it .nm input { flex: 1; min-width: 0; width: 100%; box-sizing: border-box; margin: -2px 0; padding: 1px 4px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-focusBorder); border-radius: 2px; outline: none; }
  .pop.profiles .it .nm input[aria-invalid="true"] { border-color: var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground)); }
  .pop.profiles .it .d.err { color: var(--vscode-errorForeground); }
  /* an account's Due date, under its name in its group (note 232): when its week resets, and the switch at the row's end */
  .pop.profiles .it .due { grid-column: 3 / -1; display: flex; align-items: center; gap: 6px; margin-top: 2px; color: var(--vscode-descriptionForeground); font-size: 11px; }
  .pop.profiles .it .due .when { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop.profiles .it .due .what { flex: none; }
  /* a line round the switch on the picked row, whose background can be the switch's own colour */
  .pop.profiles .it .due .box { flex: none; display: inline-flex; border-radius: 2px; outline: 1px solid transparent; }
  .pop.profiles .it:is(.cur, :focus, :hover) .due .box { outline-color: currentColor; }
  /* a row a turn disables is renamed all the same (it switches nothing): the pointer reaches it, for its ✎, which is not
     dimmed with the rest of it, and it doesn't light up as a row that can be picked */
  .pop.profiles .it.dis { opacity: 1; pointer-events: auto; }
  .pop.profiles .it.dis:not(.editing) > :not(.nm):not(.err):not(.due), .pop.profiles .it.dis .l { opacity: .45; }
  .pop.profiles .it.dis:hover:not(:focus) { background: none; color: inherit; }
  /* a row dragged to a new place: dimmed as it goes, a line where it would land, in the colour VS Code's lists draw it;
     no text selected on the way (a name being typed is still selected in its field) */
  .pop.profiles .it { user-select: none; }
  .pop.profiles .it.dragging { opacity: .5; }
  .pop.profiles.reordering, .pop.profiles.reordering .it { cursor: grabbing; }
  .pop.profiles .it.drop-before { box-shadow: inset 0 2px 0 var(--vscode-list-dropBetweenBackground, var(--vscode-focusBorder)); }
  .pop.profiles .it.drop-after { box-shadow: inset 0 -2px 0 var(--vscode-list-dropBetweenBackground, var(--vscode-focusBorder)); }
  /* New group…, in the list's place (newGroupForm): the way back, the name, and the accounts, each with a box that
     shows its place */
  .groupform .formhead { display: flex; align-items: center; gap: 4px; }
  .groupform .formname { display: flex; align-items: center; gap: 8px; padding: 2px 4px 2px 8px; }
  .groupform .formname input.newname { flex: 1; width: auto; min-width: 0; margin: 2px 0; }
  .groupform .err { padding: 2px 8px; color: var(--vscode-errorForeground); overflow-wrap: anywhere; }
  .pop.groupform .it { grid-template-columns: 16px 14px minmax(0, 1fr) auto; align-items: center; }
  .groupform .it .ck { box-sizing: border-box; width: 16px; height: 16px; line-height: 14px; font-size: 11px; text-align: center; border-radius: 3px;
    color: var(--vscode-checkbox-foreground, var(--vscode-input-foreground)); background: var(--vscode-checkbox-background, var(--vscode-input-background)); border: 1px solid var(--vscode-checkbox-border, var(--vscode-descriptionForeground)); }
  .groupform .it .hint { max-width: 12em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .groupform .formfoot { display: flex; justify-content: flex-end; padding: 6px 4px 4px; }
  .groupform .create { font: inherit; padding: 3px 12px; border: none; border-radius: 3px; cursor: pointer; color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  .groupform .create:hover { background: var(--vscode-button-hoverBackground); }
  .groupform .create:disabled { opacity: .5; cursor: default; }
  .groupform button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
  /* the plug at the end of Add's row: Agentic Works' Connections page */
  .pop.profiles .it .plug { justify-self: end; align-self: center; display: inline-flex; padding: 2px; border: none; border-radius: 3px; background: none; color: var(--vscode-descriptionForeground); cursor: pointer; }
  .pop.profiles .it .plug svg { width: 14px; height: 14px; }
  .pop.profiles .it .plug:hover, .pop.profiles .it .plug:focus { color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); outline: none; }
  /* a row picked out has a strong background in some themes, blue in VS Code's older two, and white is only just
     readable on it: all its words are in the colour the theme has for it, none fainter. An error under a name has a sign
     too. New group…'s box keeps its own background, and so its own colour */
  .pop .it:is(.cur, :focus, :hover:not(.dis)) :is(.hint, .d, .due, .ren, .plug), .pop:not(.groupform) .it:is(.cur, :focus, :hover:not(.dis)) .ck { color: inherit; }
  .pop.profiles .it .d.err::before { content: '⚠ '; }
  .pop .filter { width: 100%; box-sizing: border-box; margin-bottom: 4px; padding: 4px 8px; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px; outline: none; }
  .pop .row { display: flex; gap: 6px; align-items: center; padding: 4px 10px; border-radius: 5px; cursor: pointer; }
  .pop .row:hover { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); }

  /* the tab's profile and its usage (note 230): the tab's own mark, the profile pill, and the reading the profile gives */
  #meter { display: flex; align-items: center; gap: 6px; padding: 2px 10px 6px; font-size: 11px; color: var(--vscode-descriptionForeground); flex: none; }
  #meter .k { width: 12px; height: 12px; }
  #m-mark { flex: none; display: inline-flex; }
  #m-profile { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; }
  /* a name is cut at about 16 characters' width; the tooltip has it whole */
  #m-profile .n { display: inline-block; max-width: 16ch; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; vertical-align: bottom; }
  /* the account a tab is on by its group, after the group's name: cut first where the two have no room */
  #m-profile .on { flex: 0 1000 auto; min-width: 0; max-width: 18ch; margin-left: -3px; overflow: hidden; white-space: pre; text-overflow: ellipsis; color: var(--vscode-descriptionForeground); opacity: .8; }
  #meter .mb { flex: none; padding: 0 6px; font-size: 11px; border-radius: 8px; border: 1px solid var(--vscode-panel-border); background: none; color: inherit; }
  #meter .mb:hover { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); }
  #meter .mb[aria-pressed="true"] { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); }
  #meter .mb.warn { background: var(--vscode-inputValidation-warningBackground); border-color: var(--vscode-inputValidation-warningBorder); color: var(--vscode-foreground); }
  /* the index pill while the indexer indexes (note 241): a spinner before its count */
  #meter .mb.spin::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 4px; border-radius: 50%; border: 1.5px solid currentColor; border-right-color: transparent; animation: spin .8s linear infinite; }
  /* the skill pack and its workflow phase (notes 252, 251): a pill like the backend's, on the right just before the session
     stats, and on hover or focus a card: the phases, the four packs and None to pick from, and Install on a missing one. The pill,
     when shown, takes the space between the groups. */
  #meter .phase { flex: none; margin-left: auto; padding: 0 6px; font-size: 11px; border-radius: 8px; border: 1px solid var(--vscode-panel-border); cursor: default; }
  #meter .phase:hover, #meter .phase:focus { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); outline: none; }
  /* in a workflow the phase reads green, the colour the IDE-context toggle uses for on */
  #meter .phase:not(.none), #meter .phase:not(.none):hover, #meter .phase:not(.none):focus { color: var(--vscode-charts-green, var(--vscode-testing-iconPassed)); }
  #meter .phase.none { opacity: 0.6; font-style: italic; }
  #meter .phase.none:hover, #meter .phase.none:focus { opacity: 1; }
  /* the chat's pack before its process has said what it loaded */
  #meter .phase.unconfirmed { border-style: dashed; }
  .phasecard .ph { display: grid; grid-template-columns: 12px auto 1fr; column-gap: 6px; align-items: baseline; padding: 2px 8px; color: var(--vscode-descriptionForeground); }
  .phasecard .ph.now { color: var(--vscode-menu-foreground, var(--vscode-foreground)); font-weight: 600; }
  .phasecard .last { padding: 2px 8px; color: var(--vscode-descriptionForeground); }
  .phasecard .pk { display: grid; grid-template-columns: auto auto 1fr auto; column-gap: 6px; align-items: baseline; padding: 2px 8px; border-radius: 4px; cursor: pointer; }
  .phasecard .pk .rb { font-family: var(--vscode-editor-font-family); font-size: 11px; color: var(--vscode-descriptionForeground); }
  .phasecard .pk.on .rb, .phasecard .pk.on .n { color: var(--vscode-menu-foreground, var(--vscode-foreground)); font-weight: 600; }
  .phasecard .pk .nt { justify-self: end; padding-left: 12px; font-size: 11px; color: var(--vscode-descriptionForeground); white-space: normal; }
  .phasecard .pk.dim { cursor: default; } .phasecard .pk.dim .n, .phasecard .pk.dim .rb { opacity: 0.6; }
  .phasecard .pk:not(.dim):hover, .phasecard .pk.at { background: var(--vscode-list-hoverBackground); }
  .phasecard .pk.at { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .phasecard .pk button { font: inherit; font-size: 11px; padding: 0 6px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: none; border-radius: 3px; cursor: pointer; }
  .phasecard .pk button:hover { background: var(--vscode-button-hoverBackground); }
  /* what a pack is: all five in one place and one of them seen, so it is as high as the longest at any width, and no row
     moves under the pointer */
  .phasecard .about { display: grid; padding: 2px 8px; white-space: normal; max-width: 300px; }
  .phasecard .about > div { grid-area: 1 / 1; visibility: hidden; }
  .phasecard .about > .on { visibility: visible; }
  .phasecard .foot { padding: 4px 8px 2px; color: var(--vscode-descriptionForeground); white-space: normal; max-width: 300px; }
  .phasecard .ph .sk { justify-self: end; padding-left: 12px; font-family: var(--vscode-editor-font-family); font-size: 11px; font-weight: normal; color: var(--vscode-descriptionForeground); }
  /* the page's own tooltips (the tooltips part of the script), in VS Code's hover look */
  #tip { position: fixed; z-index: 20; max-width: min(320px, calc(100vw - 16px)); padding: 4px 8px; border-radius: 4px; background: var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background)); color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground)); border: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-widget-border, #8884)); box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0,0,0,.36)); font-size: 12px; line-height: 1.4; white-space: pre-line; overflow-wrap: anywhere; pointer-events: none; }
  #meter .mu { flex: 0 1 auto; margin-left: auto; min-width: 0; display: flex; gap: 8px; justify-content: flex-end; overflow: hidden; white-space: nowrap; cursor: pointer; }
  #meter .phase:not([hidden]) + .mu { margin-left: 0; }
  #meter .mu:hover { color: var(--vscode-foreground); }
  #meter .mu.stale { font-style: italic; opacity: 0.7; }
  #meter .seg.warn { color: var(--vscode-charts-yellow); }
  #meter .seg.error { color: var(--vscode-charts-red); font-weight: 600; }
  /* a finger can't hover (Sean, 2026-12-13, on a tablet): on a screen that can't, what only a hover shows is always
     there; after the rules it overrides */
  @media (hover: none) {
    .code .cp, .tool .cp { opacity: 1; }
    #past .row .fork, #past .row .rename { visibility: visible; }
    .pop.profiles .it .ren { visibility: visible; }
    .allbox .it .ren { display: inline-block; }
    /* nothing tells what is cut, so it wraps: how a chat of another window stands in its own column, and where a
       session is open under its name */
    .pop .win .it .hint, .pop .it.there .hint { white-space: normal; overflow-wrap: anywhere; }
    .pop.profiles .it.there .hint { grid-column: 3 / -1; }
    #todo .item .t { padding: 4px 0; white-space: normal; overflow-wrap: anywhere; }
    #todo .item { flex-wrap: wrap; }
    /* drawn higher, so that it is nearer to its own words than to the next ones */
    #todo .item .more { display: block; position: relative; top: -3px; flex-basis: 100%; font-size: 11px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
    #todo button { min-width: 28px; height: 28px; }   /* for a finger */
    .offer button { min-width: 32px; height: 32px; }
    .offer .ic, .offer .t { margin-top: 6px; }   /* level with them: a line of it is 20 px high */
  }

  /* last on purpose: an author display rule (.pane is flex) would otherwise override the hidden attribute */
  [hidden] { display: none !important; }
  /* last, so they win over the rules for a page with tabs: the sidebar with no tab of its own */
  body.bare #tabs, body.bare #composer { display: none; }
  /* its buttons first, a hair under the view's title */
  body.bare .empty { padding: 4px 12px 0; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
  body.bare #past { flex: 1; min-height: 0; display: flex; flex-direction: column; margin-top: 0; }
  body.bare #past .rows { flex: 1; min-height: 0; overflow-y: auto; overflow-anchor: none; }   /* kept in place by sessionsAgain, as Safari does nothing of the kind */
  /* the switch: the same in every part, which test/switch.test.js checks (note 101, One switch for every tab): a box with
     a square knob, off at the left, on at the right in the button colour, and neither (rows that differ) dashed with the
     knob half way. Last here, so that no button rule of this page (the index panel's head) restyles it */
  button.sw[role="switch"] { position: relative; display: inline-block; flex: none; align-self: center; box-sizing: border-box; width: 28px; height: 14px; margin: 0; padding: 0;
    vertical-align: middle; border-radius: 2px; border: 1px solid var(--vscode-checkbox-border, var(--vscode-contrastBorder, rgba(128, 128, 128, 0.6)));
    background: var(--vscode-checkbox-background, transparent); cursor: pointer; }
  button.sw[role="switch"] .knob { position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; border-radius: 1px; background: var(--vscode-descriptionForeground); }
  button.sw[role="switch"].on { background: var(--vscode-button-background); border-color: var(--vscode-button-background); }
  button.sw[role="switch"].on .knob { left: 16px; background: var(--vscode-button-foreground); }
  button.sw[role="switch"].mixed { border-style: dashed; background: var(--vscode-inputOption-activeBackground, transparent); }
  button.sw[role="switch"].mixed .knob { left: 9px; background: var(--vscode-foreground); }
  button.sw[role="switch"]:hover { border-color: var(--vscode-focusBorder); }
  button.sw[role="switch"]:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  button.sw[role="switch"]:disabled { opacity: 0.5; cursor: default; }
  /* the switch's end */
</style></head>
<body>
  <div id="nt-anchor" aria-hidden="true"></div>
  <div id="todo" hidden><input id="todo-new" type="text" maxlength="${LONGEST}" placeholder="Add a to-do…" aria-label="Add a to-do"><div class="items"></div></div>
  <div id="heard" role="status"></div>
  <div id="tabs"><div id="add" title="New tab" role="button" tabindex="0" aria-haspopup="menu" aria-expanded="false">+</div></div>
  ${runs}<div id="panes"><div class="empty" id="empty"><div id="past" hidden></div></div></div>
  <div id="secret" role="alert" hidden><div class="say"></div><div class="found"></div><div class="why" hidden></div><div class="acts"><button type="button" class="primary" data-act="send">Send anyway</button><button type="button" data-act="allow">Not a secret</button><button type="button" data-act="folderOff" title="Turn the secret check off for this tab's folder, in its .vscode/settings.json, and send">Off for this repo</button><button type="button" data-act="edit">Edit</button><button type="button" data-act="why">Why?</button></div></div>
  <div id="lost" role="alert" hidden>This tab lost its connection to Agentic Works, as when VS Code updates an extension while it runs: your message wasn't sent, and it's back in the box. Run Developer: Reload Window to connect again, then send it.</div>
  ${strip}<div id="composer" class="off">
    <div id="shots" hidden></div>
    <div id="chips" hidden></div>
    <textarea id="input" rows="1" disabled placeholder="Open a tab with +"></textarea>
    <div id="tools">
      <button class="tb" id="t-add" title="Add files or folders to the message" disabled></button>
      <button class="tb" id="t-slash" title="Slash commands" hidden></button>
      <span class="tb" id="t-ctx" hidden></span>
      <span class="tb" id="t-cache" hidden></span>
      <button class="tb" id="t-model" disabled><span class="m"></span><span class="e"></span><span class="chev"></span></button>
      <button class="tb" id="t-fast" hidden aria-pressed="false">↯</button>
      <span class="sep" hidden></span>
      <button class="tb" id="t-ide" hidden aria-pressed="false"></button>
      <span class="sp"></span>
      <button class="tb" id="t-mode" disabled></button>
      <button class="tb" id="t-mic" title="Dictate" disabled aria-pressed="false"><span class="ring"></span><span class="ic"></span><span class="tm"></span></button>
      <button id="send" disabled title="Send"></button>
    </div>
  </div>
  <div id="meter" hidden><span id="m-mark"></span><button id="m-profile" class="mb" aria-haspopup="menu" aria-expanded="false"></button><button id="m-index" class="mb" hidden>index</button><button id="m-subs" class="mb" hidden aria-pressed="false">sub-agents</button><span id="m-phase" class="phase" tabindex="0" aria-haspopup="listbox" aria-controls="m-phasecard" aria-expanded="false" hidden></span><span id="m-usage" class="mu" role="button" tabindex="0" aria-pressed="false"></span></div>
  <div id="m-phasecard" class="pop phasecard" hidden></div>
  <div id="tip" role="tooltip" hidden></div>
<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();
  // the side bar dragged closed (note 101, 2026-12-20): the host hears when this view is at the side
  // bar's minimum width (170 px in VS Code), where a drag of its edge hides the side bar; 0 is hidden, not a width.
  // An editor tab's page is never that narrow (a group is 220 px at least), so it never says so
  let atMinWidth = false;
  const saySideBarWidth = () => { const w = window.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; vscode.postMessage({ type: 'sideBarNarrow', narrow: n }); } };
  window.addEventListener('resize', saySideBarWidth); saySideBarWidth();
  const $ = (id) => document.getElementById(id);
  const $tabs = $('tabs'), $add = $('add'), $panes = $('panes'), $empty = $('empty');
  const $composer = $('composer'), $input = $('input'), $send = $('send');
  const $tAdd = $('t-add'), $tSlash = $('t-slash'), $tCtx = $('t-ctx'), $tCache = $('t-cache'), $tModel = $('t-model'), $tFast = $('t-fast'), $tMode = $('t-mode'), $tIde = $('t-ide'), $tMic = $('t-mic'), $sep = document.querySelector('#tools .sep');
  const panes = new Map();   // sid -> pane state
  const commands = { claude: [], codex: [] };
  let tabs = [], active = null, menu = null, menuOwner = null, menuAnchor = null, submenu = null, submenuParent = null, submenu2 = null, submenu2Parent = null;
  let profiles = [];   // every profile, as the host lists them (the footer's list, note 230): { id, name, vendor, way, company }
  // the groups that Claude accounts with one label make (note 232), as the host sends them: { key, name, due, ids,
  // resets, to, rows }; and the accounts that can have a label. None from an older host
  let groups = [], canGroup = [];
  // the open list of profiles: what it was drawn from (listKey), and the submenu open in it, a profile's models: the
  // profile, the models drawn, and how to draw them again (followList); and a name being typed in one of its rows, the
  // row and how to end it (renamable), which the list is not drawn over
  let listDrawn = '', modelsShown = null, renaming = null;
  // a group renamed there last: its key before and after, for the focus to stay on its row (followList); and New
  // group… while it is open, with the key of the group it asked for till the host has answered (newGroupForm)
  let regrouped = null, form = null;
  // the models the host has loaded for each profile, of either vendor, for the "+" list (note 221), and the profiles it was drawn from;
  // and what had the focus before the editor title bar's "+" opened the list at #nt-anchor (openNewTab), for Escape to give it back
  let newTab = {}, newTabDrawn = '', ntBefore = null;
  // the "+" list's "Go back to", in an editor tab: { rows, failed } as the host's recent gives them, rows null until then;
  // null in the sidebar, whose sessions are listed under its +
  let recent = null;
  // every session, in that list's place (showAll): as recent, and end, how to end a rename or a question in one of its rows
  let all = null;
  // a row of it pressed, and dragged once the pointer has moved (pressRow); the moves sent that the host hasn't answered
  // yet, and the last of them it could not save (profileMoved), the list not drawn over them; and whether Agentic Works'
  // Connections page is there, for the plug on Add's row
  let drag = null, moving = 0, moveFailed = null, connectionsPage = false;
  const MARKS = ${marksJson}, LETTER = { claude: 'C', codex: 'X' };
  // in a tab of another window than the one that runs the chat (note 225): that one, in words, and this page's key;
  // null in a tab of its own
  const SHARED = ${sharedJson};
  const WAY_LABELS = ${JSON.stringify(WAY_LABELS)};
  /** A way in words (profiles.js WAY_LABELS); '' for one this page does not know. */
  const wayLabel = (w) => (typeof w === 'string' && Object.prototype.hasOwnProperty.call(WAY_LABELS, w) ? WAY_LABELS[w] : '');
  /** A profile as the pill's tooltip and the usage panel name it: its name, and its way. */
  const profileWords = (p) => String(p.name) + (wayLabel(p.way) ? ', ' + wayLabel(p.way) : '');
  /**
   * Why a tab has no profile it can run on, as the host says it (toTab's missing: { why, way?, text }): none picked yet,
   * its profile gone, the list unreadable, or a way waiting on its profile; null for none. Its messages wait, and no
   * reading is the machine's. The pill says which (lostLabel: "no profile" for none picked, ⚠ on the rest), the host's
   * words in its tooltip; the usage panel too (lostWords).
   */
  const lostOf = (t) => (t && !t.profile && t.missing && typeof t.missing === 'object' ? t.missing : null);
  const lostLabel = (x) => (x.why === 'none' ? 'no profile' : x.why === 'gone' ? 'profile gone' : x.why === 'unreadable' ? 'profiles unreadable' : x.why === 'waiting' && wayLabel(x.way) ? wayLabel(x.way) : 'profile missing');
  const lostWords = (x) => (x.why === 'none' ? 'none' : x.why === 'gone' ? 'gone' : x.why === 'unreadable' ? 'not found: the profiles file can\\'t be read' : x.why === 'waiting' && wayLabel(x.way) ? wayLabel(x.way) + ', waiting to be set up' : 'missing');
  /** Whether a tab is a Claude tab on a gateway profile, whose model the gateway's file names, or none. */
  const onGatewayTab = (t) => !!(t && t.kind === 'claude' && t.profile && t.profile.way === 'gateway');

  // static artwork: never built from data
  const BELL = '<path fill="currentColor" stroke="none" d="M8 1.5a4 4 0 0 0-4 4v2.6L2.8 10.5V12h10.4v-1.5L12 8.1V5.5a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0z"/>';   // as the Teams part's reminders have it
  const SVG = {
    bell: '<svg viewBox="0 0 16 16">' + BELL + '</svg>',
    bellOff: '<svg viewBox="0 0 16 16">' + BELL + '<path stroke-width="1.5" d="M2 2l12 12"/></svg>',
    clip: '<svg viewBox="0 0 16 16"><path transform="rotate(45 8 8)" d="M3.5 4.5V10a4.5 4.5 0 0 0 9 0V4.5a3 3 0 0 0-6 0v5a1.5 1.5 0 0 0 3 0V6"/></svg>',
    slash: '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="2"/><path d="M9.5 4.5l-3 7"/></svg>',
    clock: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.2 1.4"/></svg>',
    bolt: '<svg viewBox="0 0 16 16"><path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z"/></svg>',
    up: '<svg viewBox="0 0 16 16"><path d="M8 13V3.5M3.5 8L8 3.5 12.5 8"/></svg>',
    down: '<svg viewBox="0 0 16 16"><path d="M8 3v9.5M3.5 8L8 12.5 12.5 8"/></svg>',
    stop: '<svg viewBox="0 0 12 12"><rect x="1.5" y="1.5" width="9" height="9" rx="2"/></svg>',
    mic: '<svg viewBox="0 0 16 16"><rect x="5.8" y="1.8" width="4.4" height="7.6" rx="2.2"/><path d="M3.5 7.6a4.5 4.5 0 0 0 9 0M8 12.1v2.1"/></svg>',
    shield: '<svg viewBox="0 0 16 16"><path d="M8 1.8l5 1.8v4.1c0 3-2 5.2-5 6.5-3-1.3-5-3.5-5-6.5V3.600z"/><path d="M8 5.200v3.300M8 10.800v.100"/></svg>',
    chev: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.500l3 3 3-3"/></svg>',
    cursor: '<svg viewBox="0 0 16 16"><path d="M6.5 6.500l2.7 7 1.1-3.1 3.1-1.100z"/><path d="M4.2 1.800l.600 1.700M1.8 4.200l1.7.600M1.7 8.300l1.6-.700M8.3 1.700l-.700 1.6"/></svg>',
    file: '<svg viewBox="0 0 16 16"><path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/></svg>',
    folder: '<svg viewBox="0 0 16 16"><path d="M1.5 3.5h4.5l1.5 1.5h7v8.5h-13z"/></svg>',
    ring: '<svg viewBox="0 0 16 16"><circle class="track" cx="8" cy="8" r="6" fill="none"/><circle class="fill" cx="8" cy="8" r="6" fill="none" stroke-linecap="round"/></svg>',
    fork: '<svg viewBox="0 0 16 16"><circle cx="4.500" cy="3.500" r="1.600"/><circle cx="11.500" cy="3.500" r="1.600"/><circle cx="8" cy="12.500" r="1.600"/><path d="M4.500 5.100v1.400a1.500 1.500 0 0 0 1.500 1.500h4a1.500 1.500 0 0 0 1.500-1.500V5.100M8 8v2.900"/></svg>',
    copy: '<svg viewBox="0 0 16 16"><rect x="5.500" y="5.500" width="8" height="8" rx="1.500"/><path d="M10.500 3.500v-.5a1 1 0 0 0-1-1H3.500a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1"/></svg>',
    bin: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9M6.7 7v4M9.3 7v4"/></svg>',
    plug: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 1.5v3M10 1.5v3"/><path d="M4 4.5h8V7a4 4 0 0 1-8 0z"/><path d="M8 11v3.5"/></svg>',
  };
  const MODES = {
    default: ['Ask', 'Ask before edits and commands'], acceptEdits: ['Edits', 'Edit files without asking; ask before commands'], plan: ['Plan', 'Explore and plan; change nothing'],
    auto: ['Auto', 'Decide per action, and ask when unsure'], bypassPermissions: ['Bypass', 'Never ask. Only for a sandbox'],
    'read-only': ['Read only', 'Read files; change nothing'], 'workspace-write': ['Workspace', 'Edit files in the workspace'], 'danger-full-access': ['Full access', 'No sandbox'],
  };
  $tAdd.innerHTML = SVG.clip; $tSlash.innerHTML = SVG.slash; $tCtx.innerHTML = SVG.ring; $tModel.querySelector('.chev').innerHTML = SVG.chev;
  $tMic.querySelector('.ic').innerHTML = SVG.mic;
  $tIde.innerHTML = SVG.cursor; $tIde.append(el0('span', 'IDE context'));
  function el0(tag, text) { const n = document.createElement(tag); n.textContent = text; return n; }
  const RING = 2 * Math.PI * 6;

  ${renderMarkdown.toString()}
  const openTarget = (target) => vscode.postMessage({ type: 'open', target, sid: active });   // a link in a chat that is seen: in the tab in front
  const drawn = (text) => renderMarkdown(text, document, openTarget);
  ${fileLinks.toString()}
  // the files named in a message, each a link once the host has said it is there (note 220)
  const fileMarks = fileLinks(document, (sid, paths) => vscode.postMessage({ type: 'findFiles', sid, paths }), openTarget);
  ${LINKS_SOURCE}
  // the Jira part's link rules, from the host: its projects' ticket keys in what is said open the ticket there, and a plain
  // click on a link to its site's tickets (and pages, while it shows them) opens it there too, going no further than the
  // document (note 411)
  let linkRules = { site: null, pages: false, projects: [] };
  const openTicket = (key) => vscode.postMessage({ type: 'openTicket', key });
  jiraLinks.takeJiraClicks(document, () => linkRules, (m) => vscode.postMessage(m));
  const ticketed = (node) => jiraLinks.linkTicketKeys(node, linkRules.projects, document, openTicket);
  ${ignoreTest.toString()}
  ${findSecrets.toString()}
  ${entropy.toString()}
  ${sha256Hex.toString()}
  const RULES = ${JSON.stringify(SECRET_RULES)};
  /** A copy button for a piece of text: the host puts it on the clipboard, the button says so for a moment. */
  function copyButton(getText) {
    const b = el('button', 'cp', 'copy'); b.type = 'button'; b.title = 'Copy';
    b.addEventListener('click', (e) => { e.stopPropagation(); vscode.postMessage({ type: 'copy', text: getText() }); b.textContent = 'copied'; b.classList.add('done'); setTimeout(() => { b.textContent = 'copy'; b.classList.remove('done'); }, 1200); });
    return b;
  }
  /** Each code block in a rendered answer gets a copy button, in a wrapper so the button stays put while the block scrolls. */
  function copyable(root) {
    for (const pre of [...root.querySelectorAll('pre')]) {
      if (pre.parentNode && pre.parentNode.classList && pre.parentNode.classList.contains('code')) continue;
      const box = el('div', 'code'); pre.replaceWith(box); box.append(pre, copyButton(() => pre.textContent));
    }
    return root;
  }
  /**
   * A tool call as a person reads it: a title, and the one thing that matters about it, rather than the input as JSON.
   * Bash and Codex's shell: the description as the title when there is one, the command as the body. Files: the path.
   * Searches: the pattern, and where. Anything else: the input as before.
   */
  function toolView(name, input) {
    const i = input && typeof input === 'object' ? input : {};
    const str = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(' ') : '');
    // Codex's web search (src/codexAgent.js, webInput): what it searched for, or the page it opened or looked in; nothing yet
    // while it starts, as Codex says what it was only when it completes
    if (name === 'web_search') {
      const what = i.action === 'search' ? (Array.isArray(i.queries) && i.queries.length ? i.queries.join('\\n') : str(i.query))
        : i.action === 'find' ? '"' + str(i.pattern) + '"' + (str(i.url) ? ' in ' + str(i.url) : '')
        : i.action === 'open' ? str(i.url) || str(i.title) : str(i.query);
      return { title: { open: 'web search · open page', find: 'web search · find in page' }[i.action] || 'web search', body: what || '…', mono: false, copy: what };
    }
    if (str(i.command)) return { title: str(i.description) ? name + ' · ' + str(i.description) : name, body: str(i.command), mono: true };
    if (str(i.file_path) || str(i.path) || str(i.notebook_path)) {
      const where = str(i.file_path) || str(i.path) || str(i.notebook_path);
      const at = i.offset ? ':' + i.offset + (i.limit ? '-' + (i.offset + i.limit) : '') : '';
      return { title: name + (str(i.pattern) ? ' · ' + str(i.pattern) : ''), body: where + at, mono: true, file: true };
    }
    if (str(i.pattern)) return { title: name, body: str(i.pattern) + (str(i.glob) ? '  (' + str(i.glob) + ')' : ''), mono: true };
    if (str(i.url)) return { title: name, body: str(i.url), mono: true };
    if (str(i.description) || str(i.prompt)) return { title: name + (str(i.description) ? ' · ' + str(i.description) : ''), body: str(i.prompt).slice(0, 300), mono: false };
    return { title: name, body: fmtIn(input), mono: true };
  }
  /**
   * A permission request as a person reads it: for an edit, the file and the change as a diff; for a new file, the file and
   * what goes in it; for a command, the command and what it is for; for anything else, the tool call's own view.
   * @returns {{title: string, body: Node[]}}
   */
  function permView(tool, input) {
    const i = input && typeof input === 'object' ? input : {};
    const str = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(' ') : '');
    const base = (f) => str(f).split('/').pop();
    const MAX = 40;
    const lines = (text, cls) => { const all = String(text || '').replace(/\\n$/, '').split('\\n'); const shown = all.slice(0, MAX); const out = shown.map((l) => el('span', cls, (cls === 'del' ? '- ' : '+ ') + l)); if (all.length > MAX) out.push(el('span', 'cut', '… ' + (all.length - MAX) + ' more lines')); return out; };
    const diff = (oldText, newText) => { const d = el('pre', 'diff'); d.append(...lines(oldText, 'del'), ...lines(newText, 'add')); return d; };
    const block = (text) => { const b = el('pre', ''); const all = String(text || '').split('\\n'); b.textContent = all.slice(0, MAX).join('\\n') + (all.length > MAX ? '\\n… ' + (all.length - MAX) + ' more lines' : ''); return b; };
    if (tool === 'Edit' && (str(i.file_path) || i.old_string !== undefined)) return { title: tool + ' · ' + base(i.file_path), body: [el('div', 'path', str(i.file_path)), diff(i.old_string, i.new_string)] };
    if (tool === 'MultiEdit' && Array.isArray(i.edits)) return { title: tool + ' · ' + base(i.file_path), body: [el('div', 'path', str(i.file_path)), ...i.edits.map((e) => diff(e && e.old_string, e && e.new_string))] };
    if ((tool === 'Write' || tool === 'NotebookEdit') && (str(i.file_path) || str(i.notebook_path))) return { title: tool + ' · ' + base(i.file_path || i.notebook_path), body: [el('div', 'path', str(i.file_path || i.notebook_path)), block(i.content !== undefined ? i.content : i.new_source)] };
    if (str(i.command)) return { title: tool, body: [...(str(i.description) ? [el('div', 'what', str(i.description))] : []), block(str(i.command))] };
    const tv = toolView(tool, input);
    return { title: tv.title, body: [el('div', 'in' + (tv.mono ? ' mono' : ''), tv.body)] };
  }
  /** What a tool call's copy button copies: the command itself when there is one, otherwise the input as shown. */
  function commandOf(input) { if (input && typeof input.command === 'string') return input.command; if (input && Array.isArray(input.command)) return input.command.join(' '); return fmtIn(input); }

  function el(tag, cls, text) { const d = document.createElement(tag); if (cls) d.className = cls; if (text !== undefined) d.textContent = text; return d; }
  function fmtIn(v) { try { const s = typeof v === 'string' ? v : JSON.stringify(v, null, 1); return s.length > 600 ? s.slice(0, 600) + '…' : s; } catch (_) { return String(v); } }
  const usd = (n) => (Number(n) >= 1 ? Number(n).toFixed(2) : Number(n).toFixed(3));   // a turn is often cents
  const gwUsd = (n) => (Number(n) >= 1 ? Number(n).toFixed(2) : Number(n) >= 0.01 ? Number(n).toFixed(3) : Number(n).toFixed(4));   // a gateway's figure for a cheap model is a fraction of a cent
  function fmtTok(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n); }
  const cur = () => tabs.find((t) => t.id === active) || null;

  // vendor icon when its extension is installed; a letter otherwise, or if the image fails to load
  const VNAME = { claude: 'Claude', codex: 'Codex' };
  function letter(kind) { const s = document.createElement('span'); s.className = 'k ' + kind; s.textContent = LETTER[kind] || '?'; return s; }
  // The sidebar with no tab of its own is an explorer (the host's sendPast): tabs for this folder's past sessions, both agents',
  // and what Claude Code (and Codex, for skills and MCP) load here: skills, MCP servers, agents, commands; and the
  // rules that the tabs' topics and Needs you go by, each with its switch (note 613; told again as they change:
  // 'rules'; so are 'waits', which sessions' tabs wait, and 'windows', the user's others). A tab shows its list across
  // the view; the search searches the tab showing; the choice goes to the host, which keeps it for next time.
  const ETABS = [['sessions', 'Sessions'], ['skills', 'Skills'], ['rules', 'Rules'], ['mcp', 'MCP'], ['agents', 'Agents'], ['commands', 'Commands']];
  let pastFilter = '', etabOn = 'sessions', explorer = { sessions: [], failed: [] };
  const openNodes = new Set();   // the skills opened to show their files, by SKILL.md path
  // the nodes that are open, by their list and name; at first the one of this folder in the MCP list alone (note 253).
  // CATALOG is that of the company's skill catalog, and a group in it has its name after that
  const nodeOpen = new Set(['mcp:this folder']), CATALOG = 'skills::catalog';
  let pastShow = null;           // the lists' search, run again as a node is opened or closed
  let rulesDrawn = '';           // the rules as they were drawn last, as text: the same ones aren't drawn again
  let reposDrawn = '';           // the repos' tree the same way
  function drawExplorer(m) {
    const was = etabOn;
    explorer = { sessions: m.sessions || [], failed: m.failed || [], skills: m.skills || [], rules: m.rules || [], mcp: m.mcp || [], agents: m.agents || [], commands: m.commands || [], trim: m.trim, keep: m.keep, waits: m.waits || {}, windows: m.windows || [], repos: m.repos };
    if (m.tab && ETABS.some((t) => t[0] === m.tab)) etabOn = m.tab;
    if (was === 'rules' && etabOn === 'rules') rulesChanged(); else drawPast();
  }
  // ---- the to-do list (note 290), which the host sends to the side bar alone. The host keeps it, in a file that all the
  // user's windows read; what is done here shows at once, and the host's list, right behind it, is the one that counts
  const $todo = $('todo'), $todoNew = $('todo-new'), $todos = $todo.querySelector('.items');
  let todos = [], todoFault = '';
  let todoAlerts = true, todoWhy = '';   // whether to-dos alert, and why the words that wait to be read for a time still do
  const todoLines = new Map();   // by the to-do's id, its line. It is kept: a button drawn anew while pressed gets no click
  let todoGone = null;    // the one removed last, while it can be put back: { one, before: which came after it, line, sure }
  let todoTicked = null;  // the one copied just now: { id }
  let todoAdded = false;  // one was added here: at the end, to be brought in sight with the next list
  const askTodo = (what, more) => vscode.postMessage({ type: 'todo', do: what, ...more });
  function todoCame(m) {
    todos = m.items; todoFault = m.error; todoAlerts = m.alerts !== false; todoWhy = m.why || ''; $todo.hidden = false;
    if (todoGone) {
      const { id } = todoGone.one, there = todos.some((x) => x.id === id);
      if (!there) todoGone.sure = true;
      else if (todoGone.sure || m.failed) todoGone = null;   // another window put it back, or it couldn't be removed
      else todos = todos.filter((x) => x.id !== id);         // a list from before it was removed, on its way meanwhile
    }
    if (m.back && !$todoNew.value) $todoNew.value = m.back;   // it couldn't be kept
    if (m.copied) {
      const tick = todoTicked = { id: m.copied };
      setTimeout(() => { if (todoTicked === tick) { todoTicked = null; drawTodos(); } }, 1200);
    }
    drawTodos();
    if (todoAdded) { todoAdded = false; $todos.scrollTop = $todos.scrollHeight; }
  }
  $todoNew.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const text = $todoNew.value.trim(); $todoNew.value = '';
    if (text) { askTodo('add', { text, zone: todoZone() }); todoAdded = true; }
  });
  /** The time zone of this screen: the window's own may run on a machine in another. */
  const todoZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;
  /** When an alert is due, "Fri, Jan 1, 10:04 PM": never "tomorrow", which it says for days. With its year, where that is far off. */
  function todoWhen(due) {
    const isFar = Math.abs(due - Date.now()) > 300 * 86400000;
    return new Date(due).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', ...(isFar && { year: 'numeric' }) });
  }
  /** Tells a screen reader, in a place that was there before: what comes together with its place may go unheard. */
  function readOut(text) {
    const place = $('heard'); place.textContent = text;
    setTimeout(() => { if (place.textContent === text) place.textContent = ''; }, 5000);   // not there to be come across later
  }
  /**
   * The lines as they are now, each changed in place, and none moved that stays; but not while one is being edited, which
   * ends in this. The keyboard goes to the box when what it was on is gone. Those that start to alert are told to a screen
   * reader, and the first of them is brought in sight.
   */
  function drawTodos() {
    if ($todos.querySelector('input')) return;
    const held = $todos.contains(document.activeElement), lines = [];
    const starts = todos.filter((x) => x.rings && !(todoLines.has(x.id) && todoLines.get(x.id).line.classList.contains('rings')));
    if (todoFault) {
      const said = $todos.querySelector('.fault'), f = said && said.textContent === todoFault ? said : el('div', 'fault', todoFault);
      f.setAttribute('role', 'alert'); lines.push(f);
    }
    for (const x of todos) {
      if (todoGone && todoGone.before === x.id) lines.push(todoGone.line);
      lines.push(todoLine(x));
    }
    if (todoGone && !lines.includes(todoGone.line)) lines.push(todoGone.line);
    for (const id of todoLines.keys()) if (!todos.some((x) => x.id === id)) todoLines.delete(id);
    for (const n of [...$todos.children]) if (!lines.includes(n)) n.remove();
    lines.forEach((n, i) => { if ($todos.children[i] !== n) $todos.insertBefore(n, $todos.children[i] || null); });
    if (held && !$todos.contains(document.activeElement)) $todoNew.focus();
    if (starts.length) { todoLines.get(starts[0].id).line.scrollIntoView({ block: 'nearest' }); readOut('To-do alert: ' + starts.map((x) => x.text).join('; ')); }
  }
  function todoLine(x) {
    if (!todoLines.has(x.id)) todoLines.set(x.id, newTodoLine(x.id));
    const { line, words, bell, copy, remove, more } = todoLines.get(x.id), ticked = !!todoTicked && todoTicked.id === x.id, alert = todoAlerts && x.alert;
    const by = x.by === 'agent' ? 'Left here by an agent' : '', unread = x.typed && todoWhy ? 'Not read for a time yet: ' + todoWhy : '';
    const says = (b, title, label) => { b.title = title; b.setAttribute('aria-label', label + ': ' + x.text); };
    line.classList.toggle('copied', x.copied); line.classList.toggle('rings', !!x.rings); words.textContent = x.text;
    says(words, [x.text, by, unread, x.rings ? 'Click to stop the alert' : '', 'Double-click to edit'].filter(Boolean).join('\\n'), x.rings ? 'Stop the alert' : 'Edit');
    bell.hidden = !alert || !!alert.seen;
    const when = bell.hidden ? '' : (alert.off ? 'Switched off. It was set for ' : x.rings ? 'Alerting since ' : 'Alerts on ') + todoWhen(alert.due);
    if (when) {
      const does = 'Click to switch it ' + (alert.off ? 'on' : 'off');
      says(bell, when + '\\n' + does, when + '. ' + does); bell.innerHTML = alert.off ? SVG.bellOff : SVG.bell;
    }
    more.textContent = [when, unread, by].filter(Boolean).join('. ');   // what only a hover tells, for a screen that has none
    const without = alert && alert.said.length ? ' without ' + alert.said.map((piece) => '"' + piece + '"').join(' and ') : '', again = (x.copied ? 'Copied already. Copy again' : 'Copy') + without;
    says(copy, again, ticked ? 'Copied' : again); says(remove, 'Remove', 'Remove');
    if (ticked) copy.textContent = '✓'; else copy.innerHTML = SVG.copy;
    return line;
  }
  function newTodoLine(id) {
    const line = el('div', 'item'), words = el('span', 't'), more = el('span', 'more'), now = () => todos.find((x) => x.id === id); line.dataset.id = id;
    words.dataset.does = 'edit'; words.tabIndex = 0; words.setAttribute('role', 'button');
    const stops = () => { const { rings } = now(); if (rings) askTodo('seen', { id }); return !!rings; };   // whether it did
    words.addEventListener('click', stops);
    words.addEventListener('dblclick', () => editTodo(now(), words));
    words.addEventListener('keydown', (e) => {
      const edits = e.key === 'Enter' || e.key === 'F2';
      if ((edits || e.key === ' ') && (stops() || edits)) e.preventDefault();
      if (edits) editTodo(now(), words);
    });
    const button = (does, go) => { const b = el('button'); b.type = 'button'; b.dataset.does = does; b.addEventListener('click', go); return b; };
    const bell = button('bell', () => askTodo('bell', { id, off: !now().alert.off }));
    const copy = button('copy', () => askTodo('copy', { id }));   // the tick comes with the answer, once it is on the clipboard
    const remove = button('remove', () => {
      const held = line.contains(document.activeElement), one = now(), next = todos[todos.indexOf(one) + 1];
      const gone = todoGone = { one, before: next ? next.id : '', line: el('div', 'gone', 'Removed · '), sure: false }, undo = el('button', '', 'Undo');
      gone.line.title = one.text; gone.line.setAttribute('role', 'status'); undo.type = 'button';
      undo.addEventListener('click', () => { askTodo('put', { ...one, before: gone.before }); noTodoGone(); });
      gone.line.append(undo);
      todos = todos.filter((x) => x !== one); askTodo('remove', { id }); drawTodos();
      if (held) undo.focus();
      setTimeout(() => { if (todoGone === gone) noTodoGone(); }, 8000);
    });
    remove.textContent = '×';
    line.append(words, bell, copy, remove, more);
    return { line, words, bell, copy, remove, more };
  }
  function noTodoGone() { todoGone = null; drawTodos(); }
  /** The words of one, to type over in its line: Enter, or a click elsewhere, keeps what is typed; Escape doesn't. */
  function editTodo(x, words) {
    const box = el('input'), line = words.parentNode; let done = false;
    box.type = 'text'; box.value = x.text; box.maxLength = ${LONGEST}; box.setAttribute('aria-label', 'Edit the to-do');
    const end = (keep, held) => {
      if (done) return; done = true;
      const text = box.value.trim(); box.replaceWith(words);
      if (keep && text && text !== x.text) { askTodo('edit', { id: x.id, text, zone: todoZone() }); todos = todos.map((y) => (y.id === x.id ? { id: y.id, text, copied: y.copied } : y)); }
      if (held) words.focus();
      drawTodos();
    };
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e.key === 'Enter' && !e.isComposing) || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter', true); }
    });
    box.addEventListener('blur', () => end(true, false));
    line.replaceChild(box, words); box.focus(); box.select();
  }
  // Its search has the focus as the explorer is switched to (Sean, 2026-12-05: "for sessions and teams explorers, the search
  // entry, can we give it focus when the tab is select and switched to?"): a tab picked; the view switched to, which is VS Code
  // giving the page the focus, with nothing in it holding it; the lists drawn on a page that has the focus that way (a view
  // just opened, its lists after the focus). Typed into, it keeps the focus, its text and its cursor as the lists come again.
  let pastFind = null;
  const bare = () => document.body.classList.contains('bare');
  const idle = () => !document.activeElement || document.activeElement === document.body;
  // the repos' tree (note 253): the lists that have it, what a node calls each, the nodes of one, and the rest of that
  // list, less what this folder's node has: by its file, and an MCP server by its name too, as a file has several. The
  // company's skill catalog isn't among the rest of the skills: it has a node, and what is in it costs a chat nothing
  const TREE = ['skills', 'agents', 'commands', 'mcp'], THIS_FOLDER = 'this folder';
  const inNode = (k) => (k === 'mcp' ? 'servers' : k);
  const nodesOf = (k) => (explorer.repos ? explorer.repos.nodes.filter((n) => n.says[inNode(k)]) : []);
  function restOf(k) {
    const which = (file, name) => (k === 'mcp' ? JSON.stringify([file, name]) : file);
    const here = new Set(nodesOf(k).filter((n) => n.id === THIS_FOLDER).flatMap((n) => n.rows[inNode(k)].map((x) => which(x.file, x.server))));
    return (explorer[k] || []).filter((x) => !x.heading && !(k === 'skills' && x.catalog) && !here.has(which(x.file, x.name)));
  }
  // what a list draws of the tree, as text, to tell whether that is another now
  const drawnOf = (k) => JSON.stringify([nodesOf(k).map((n) => [n.id, n.name, n.says[inNode(k)], n.rows[inNode(k)], ...(k === 'mcp' ? [n.at] : [n.real, n.what, n.on, n.grey, n.hover])]), ...(k !== 'mcp' && explorer.repos ? [explorer.repos.grey, k === 'skills' && explorer.repos.replaced] : [])]);
  // what the repos have said of something in a list, by its name, or nothing: that name comes from the disk or from the
  // company's server, and every object has a "constructor"
  const saidOf = (what, name) => { const all = explorer.repos && explorer.repos[what]; return all && Object.prototype.hasOwnProperty.call(all, name) ? all[name] : ''; };
  // why one of the rest is grey, by its file, and which one a chat has itself of the company's skills, by its name
  const greyOf = (file) => saidOf('grey', file), replacedBy = (name) => saidOf('replaced', name);
  // what a tab's list is of; and how many it has, which its tooltip alone says (Sean, 2026-12-31): the headings among the
  // rules are none, nor a repo's grey rows
  const thingsOf = (k) => (k === 'mcp' ? 'MCP servers' : k);
  const howMany = (k) => nodesOf(k).reduce((sum, n) => sum + n.rows[inNode(k)].filter((x) => !x.grey).length, restOf(k).length);
  const etabHint = (k) => { const n = howMany(k); return n + ' ' + (n === 1 ? thingsOf(k).slice(0, -1) : thingsOf(k)); };
  function drawPast(focus) {
    const had = pastFind && document.activeElement === pastFind ? [pastFind.selectionStart, pastFind.selectionEnd] : null;
    const box = $('past'); box.hidden = false; box.textContent = '';
    const hd = el('div', 'hd etabs');
    for (const [k, name] of ETABS) {
      const b = el('button', 'etab' + (k === etabOn ? ' on' : ''), name); b.title = etabHint(k);
      b.addEventListener('click', () => { if (k === etabOn) return; etabOn = k; vscode.postMessage({ type: 'explorerTab', tab: k }); drawPast(true); });
      hd.append(b);
    }
    const again = el('button', 'refresh', '↻'); again.title = 'Read the lists again'; again.addEventListener('click', () => vscode.postMessage({ type: 'pastRefresh' })); hd.append(again);
    const find = document.createElement('input'); find.placeholder = 'Search ' + thingsOf(etabOn) + '…'; find.value = pastFilter;
    const rows = el('div', 'rows');
    const show = () => {
      const q = find.value.trim().toLowerCase(); pastFilter = find.value; let parent = null;
      const has = (r) => (r.dataset.t || '').includes(q);
      // the nodes that are in another one (the groups of the company's skills), with which: a row shows where each node
      // that it is in is open
      const outer = new Map([...rows.children].filter((r) => r.dataset.node && r.dataset.in).map((r) => [r.dataset.node, r.dataset.in]));
      const isOpen = (key) => !key || (nodeOpen.has(key) && isOpen(outer.get(key)));
      // the rows of a node (a plugin's, a repo's) that the search finds: it shows with them, and so does the one that
      // it is in
      const hitIn = new Set();
      if (q) for (const r of rows.children) if (r.dataset.in && has(r)) for (let key = r.dataset.in; key; key = outer.get(key)) hitIn.add(key);
      for (const r of rows.children) {
        if (r.classList.contains('win')) { findInWindow(r, q); continue; }
        if (r.classList.contains('snode')) { r.hidden = q ? !hitIn.has(r.dataset.node) && !has(r) : !isOpen(r.dataset.in); continue; }
        if (r.classList.contains('file')) { r.hidden = !parent || parent.hidden || !openNodes.has(parent.dataset.f); continue; }
        parent = r; if (r.dataset.in) r.hidden = q ? !has(r) : !isOpen(r.dataset.in);
        else if (r.dataset.t !== undefined) r.hidden = !!q && !has(r);
      }
      // a heading among the rules: there while a line under it is
      let head = null;
      for (const r of rows.children) {
        if (r.classList.contains('rhead')) { head = r; r.hidden = true; }
        else if (head && !r.hidden) head.hidden = false;
      }
    };
    pastShow = show;
    find.addEventListener('input', show);
    if (etabOn === 'sessions') sessionRows(rows); else if (etabOn === 'rules') ruleRows(rows); else itemRows(rows, etabOn);
    box.append(...[hd, find, rows, trimRow(), keepRow()].filter(Boolean)); show();
    pastFind = find;
    if (had) { find.focus(); find.setSelectionRange(had[0], had[1]); }
    else if (focus || (bare() && document.hasFocus() && idle())) find.focus();
  }
  window.addEventListener('focus', () => { if (bare() && pastFind && idle()) pastFind.focus(); });
  /** Where a session is open: in a tab here, or in another window, by that one's name; '' for one that isn't. */
  const openIn = (p) => (p.elsewhere ? 'open in ' + p.elsewhere : p.open ? 'open' : ''), closeFirst = ${closeFirst.toString()};
  /** On hover, more on a session, a line each; last its age, where its row names another window and has no room. */
  const tipOf = (p, ...lines) => [...lines, p.elsewhere && openIn(p) + ' · ' + (p.when === 'now' ? 'now' : p.when + ' ago')].filter(Boolean).join('\\n');
  /**
   * What a session's row says at its end: open, and since when; or, where its tab waits for an account, what for; or
   * the other window that it is open in, with its age on hover alone, as the two would leave its name no room.
   */
  function whenOf(p) {
    const waits = explorer.waits || {}, wait = Object.prototype.hasOwnProperty.call(waits, p.key) ? String(waits[p.key]) : '';
    if (p.elsewhere) return openIn(p);
    return wait ? 'open · ' + wait : (p.open ? 'open · ' : '') + (p.when || '');
  }
  /** That in its row, r, and its name, which the search goes by; and on hover, the file the transcript is in and how
   *  big it is. */
  function saySession(r, p) {
    const w = r.querySelector('.w');
    r.querySelector('.t').textContent = p.title || '(untitled)'; r.dataset.t = String(p.title || '').toLowerCase();
    w.textContent = whenOf(p); w.classList.toggle('there', !!p.elsewhere);
    r.title = tipOf(p, p.title, p.file, p.size);
  }
  /**
   * A child of box for each x of a list, in its order, from the one at "from" on: the one that is there by its key,
   * else a new one (make), and say(n, x) has it show x. Those of none go first, so what stays is the same node, and
   * moves only where the order has changed: a click on its way, the keyboard and the scroll keep their place. The one
   * with the keyboard would lose it by a move: the others move past it. Gives those put in place.
   */
  function keepNodes(box, from, list, key, make, say) {
    const had = new Map([...box.children].filter((n) => n.dataset.k).map((n) => [n.dataset.k, n])), keys = list.map((x) => String(key(x)));
    const placed = [], put = (n, before) => { box.insertBefore(n, before); placed.push(n); };
    for (const [k, n] of had) if (!keys.includes(k)) n.remove();
    list.forEach((x, i) => {
      const n = had.get(keys[i]) || make(x), at = () => box.children[from + i] || null;
      n.dataset.k = keys[i]; say(n, x);
      if (n.contains(document.activeElement)) { const next = n.nextSibling; while (at() !== n) put(at(), next); } else if (n !== at()) put(n, at());
    });
    return placed;
  }
  // One of the user's other windows (note 225) in a list of sessions, g: its name and how many chats it has, then a row
  // for each, or a line on why they aren't there. sayChat: what a row r has of its chat x, on hover and for the search
  function newWindow(g) { const w = el('div', 'win'), head = el('div', 'head'); head.append(el('b'), el('b'), el('span')); w.append(head); if (g.note) w.append(el('div', 'note', g.note)); sayWindow(w, g); return w; }
  // its name is in two: the folder's, and how the window is open, which begins at the last " ("
  function sayWindow(w, g) {
    const [name, how, more] = w.firstChild.children, at = g.said.lastIndexOf(' ('), end = at < 0 ? g.said.length : at;
    name.textContent = g.said.slice(0, end); how.textContent = g.said.slice(end); more.textContent = g.head.slice(g.said.length);
  }
  function sayChat(r, g, x) { r.title = [x.title, x.word].filter(Boolean).join('\\n'); r.dataset.t = [x.title, g.said, x.word].join(' ').toLowerCase(); }
  const openOther = (g, x) => vscode.postMessage({ type: 'openOther', pid: g.pid, chat: x.sid });
  /** Such a one in the sidebar, w. */
  function sayGroup(w, g) {
    const newRow = (x) => { const r = el('div', 'row'); r.append(el('span'), el('span', 't'), el('span')); r.addEventListener('click', () => openOther(g, x)); return r; };
    sayWindow(w, g); w.firstChild.title = g.head;   // one line here, however long
    keepNodes(w, 1, g.rows, (x) => x.sid, newRow, (r, x) => {
      if (r.dataset.kind !== x.kind) { r.dataset.kind = x.kind; r.firstChild.replaceWith(badge(x.kind)); }
      const [, t, is] = r.children; t.textContent = x.title || '(untitled)'; is.textContent = x.word; is.className = x.state === 'waits' ? 'w waits' : 'w';
      sayChat(r, g, x);
    });
  }
  /** One in the "+" list, or above every session there: its rows as the others, for the keys too. */
  function windowItems(g) {
    const w = newWindow(g);
    for (const x of g.rows) {
      const r = item(x.title || '(untitled)', { mark: badge(x.kind), hint: x.word, pick: () => openOther(g, x) });
      sayChat(r, g, x); r.dataset.id = 'there:' + g.pid + ':' + x.sid;
      r.querySelector('.hint').classList.toggle('yellow', x.state === 'waits'); w.append(r);
    }
    return w;
  }
  /** What the search q finds in a window's group, by a chat's name, how it stands and the window's name. The head is
   *  there while a row is, and with nothing typed. */
  function findInWindow(w, q) {
    const rows = [...w.querySelectorAll('.row')];
    for (const r of rows) r.hidden = !!q && !r.dataset.t.includes(q);
    w.hidden = !!q && rows.every((r) => r.hidden);
  }
  /** A past session's row, for saySession to fill: a click opens it. */
  function newSession({ key, kind }) {
    const r = el('div', 'row'), says = (type, x) => vscode.postMessage({ type, key, ...x });
    const button = (cls, sign, title, does) => { const b = el('button', cls, sign); b.title = title; b.addEventListener('click', (e) => { e.stopPropagation(); does(b); }); return b; };
    r.append(badge(kind), el('span', 't'), el('span', 'w'), button('rename', '✎', 'Rename this session', () => says('renamePast')));
    if (kind === 'claude') {   // Codex's SDK cannot fork a thread
      r.append(button('fork', '⑂', 'Fork: open a copy of this session in a new tab; this one is left as it is', (b) => askForkName(b, r.querySelector('.t').textContent + ' (fork)', (title) => says('forkPast', { title }))));
    }
    r.addEventListener('click', () => says('openPast'));
    return r;
  }
  /** The Sessions list in its box, in the rows that stand there: the user's other windows, then this folder's sessions, or
   *  why there are none. Gives the rows put in place. */
  function sessionRows(rows) {
    const { windows, sessions, failed } = explorer, none = rows.querySelector('.none'); if (none) none.remove();
    const placed = keepNodes(rows, 0, [...windows, ...sessions], (x) => x.pid || x.key, (x) => (x.pid ? newWindow(x) : newSession(x)), (n, x) => (x.pid ? sayGroup(n, x) : saySession(n, x)));
    if (!sessions.length) rows.append(el('div', 'none', failed.length ? 'The sessions of ' + failed.map((k) => (k === 'claude' ? 'Claude Code' : 'Codex')).join(' and ') + ' could not be read.' : 'No past sessions in this folder.'));
    return placed;
  }
  /**
   * The list once something in it has changed, drawn in what stands: drawn anew, it would lose a copy's name being typed
   * (askForkName). Of the rows in sight where he has scrolled to, the first that keeps its place among the others stays
   * where it is, whatever comes or goes above it.
   */
  function sessionsAgain() {
    const rows = etabOn === 'sessions' && $('past').querySelector('.rows'); if (!rows) return;   // drawn as the list is
    const placeOf = (n) => n.getBoundingClientRect(), { top } = placeOf(rows);
    const seen = rows.scrollTop ? [...rows.querySelectorAll('.row')].map((r) => [r, placeOf(r)]).filter(([, at]) => at.bottom > top) : [];
    const placed = sessionRows(rows); pastShow();
    const stays = seen.find(([r]) => r.isConnected && !r.hidden && !placed.includes(r)); if (stays) rows.scrollTop += placeOf(stays[0]).top - stays[1].top;
  }
  /** The sessions are told anew ('sessions'): one has come or gone, one has another name, or a tab on one has opened or closed. */
  function sessionsChanged({ sessions, failed, waits, windows = [] }) {
    Object.assign(explorer, { sessions, failed, waits, windows });
    numberTabs(); sessionsAgain();
  }
  /** The other windows are ('windows'): the groups, and in which of them a session of this folder is open, with the name
   *  of its tab there, which the row keeps once that has closed. */
  function windowsChanged(m) {
    explorer.windows = m.windows || [];
    for (const p of explorer.sessions) { const { elsewhere, title = p.title } = m.there[p.key] || {}; Object.assign(p, { elsewhere, title }); }
    sessionsAgain();
  }
  // an on/off switch at a row's right edge (not a left checkbox), so every switch lines up in one column: Agentic Works' one
  // switch, a knob and no word (note 101, One switch for every tab); its tooltip says what a click does. flip is called with
  // the new value.
  function mkSwitch(on, name, flip) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sw' + (on ? ' on' : ''); b.append(el('span', 'knob'));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(!!on)); b.setAttribute('aria-label', name);
    b.title = on ? 'On: click to turn off' : 'Off: click to turn on';
    b.addEventListener('click', (e) => { e.stopPropagation(); flip(!on); });
    return b;
  }
  // under the sessions: the switch that trims big old transcripts (note 280). Its words say on hover the size and the days it
  // goes by, and open those settings. None on another tab
  function trimRow() {
    const t = explorer.trim; if (!t || etabOn !== 'sessions') return null;
    const r = el('div', 'trim'), text = 'Trim transcripts', words = el('span', 't', text);
    words.title = "A Claude session's transcript over " + t.megabytes + ' MB is trimmed to its last ' + t.days + ' days with the first message you send after a window reload, or after opening the session again. What is older moves to dated files, at most one for every ' + t.days + ' days: nothing is lost. Click to change the days or the size.';
    words.addEventListener('click', () => vscode.postMessage({ type: 'trimSettings' }));
    r.append(words, mkSwitch(t.enabled, text, (on) => vscode.postMessage({ type: 'trimChoice', on })));
    return r;
  }
  // its settings changed: that row alone is drawn again, and the keyboard stays where it was
  function trimChanged(trim) {
    explorer.trim = trim;
    const was = $('past').querySelector('.trim'); if (!was) return;
    const row = trimRow(), had = was.contains(document.activeElement);
    was.replaceWith(row); if (had) row.querySelector('.sw').focus();
  }
  // under that one: the switch that keeps sign-ins in VS Code (note 140). The host says whether it is on, and in its small
  // line what is kept or what is in the way; its words open the setting. None on another tab
  function keepRow() {
    const k = explorer.keep; if (!k || etabOn !== 'sessions') return null;
    const r = el('div', 'keep'), text = 'Keep sign-ins in VS Code', words = el('span', 't', text);
    words.title = "The long-lived part of these sign-ins is kept in VS Code's storage, and their files hold only the next hour's token. With no VS Code window open for an hour, claude in a terminal can't use these tools until one is opened.";
    words.addEventListener('click', () => vscode.postMessage({ type: 'keepSettings' }));
    const sw = mkSwitch(k.on, text, (on) => vscode.postMessage({ type: 'keepChoice', on }));
    r.append(words, sw);
    if (k.line) {
      const d = el('span', 'd', k.line); d.id = 'keep-line'; if (k.hover) d.title = k.hover;
      sw.setAttribute('aria-describedby', d.id); r.append(d);
    }
    return r;
  }
  // what it says changed: that row alone is drawn again, comes or goes. The keyboard stays on the switch, or, with the row
  // gone, goes to the search
  function keepChanged(keep) {
    explorer.keep = keep;
    const box = $('past'), was = box.querySelector('.keep'), row = keepRow(), had = !!was && was.contains(document.activeElement);
    if (was) { if (row) was.replaceWith(row); else was.remove(); } else if (row && box.querySelector('.rows')) box.append(row);
    if (had) (row ? row.querySelector('.sw') : pastFind).focus();
  }
  // the rules (note 613), as src/ruleLines.js makes them: a heading, with who goes by what is under it, code or the AI,
  // then a line a rule: its name, whose it is and its switch, where it has one; all it says on hover, and a click opens
  // it. It is dim while it is off, or held: what it hangs on is off, and its own switch, on or off as it is, waits for
  // that one. The host is told a line by its id, never a setting or a file
  function ruleRows(rows) {
    rulesDrawn = JSON.stringify(explorer.rules);
    let heading = '';
    for (const x of explorer.rules) {
      if (x.heading) { const h = el('div', 'row rhead'); h.append(el('span', 't', x.heading), el('span', 'w', x.by)); rows.append(h); heading = x.heading; continue; }
      const r = el('div', 'row item rule' + (x.on === false || x.held ? ' off' : '')); r.dataset.id = x.id; r.dataset.t = [heading, x.name, x.whose, x.hover].join(' ').toLowerCase(); r.title = x.hover;
      r.append(el('span', 't', x.name), el('span', 'w', x.whose));
      if (x.on !== undefined) {
        // (read out with its heading, as two lines may have one name, and with all its line says on hover)
        const sw = mkSwitch(x.on, heading + ': ' + x.name, (on) => { if (!x.held) vscode.postMessage({ type: 'ruleSwitch', id: x.id, on }); });
        sw.setAttribute('aria-description', x.hover);
        if (x.held) { sw.disabled = true; sw.title = 'Switch on "' + x.held + '" first'; }
        r.append(sw);
      }
      // some browsers take a click on a disabled switch, or on its knob, on to the row
      r.addEventListener('click', (e) => { if (!e.target.closest('.sw')) vscode.postMessage({ type: 'ruleOpen', id: x.id }); });
      rows.append(r);
    }
    if (!explorer.rules.length) rows.append(el('div', 'none', 'No rules here.'));
  }
  // told again (a switch, a setting, a rule's file, the tab in front): each tab's tooltip is written, and while the
  // rules show, they alone are drawn again, unless they are the ones drawn last. So the list that shows stays where it
  // was scrolled, the search as it is and the keyboard on its line's switch, and no press on a switch is lost to a
  // message that changes nothing. With every list (the view comes back, ↻) that goes for the rules alone: another tab's
  // list is drawn anew, from its top
  function rulesChanged() {
    numberTabs();
    if (etabOn === 'rules' && JSON.stringify(explorer.rules) !== rulesDrawn) rowsAgain(ruleRows);
  }
  function numberTabs() { $('past').querySelectorAll('.etab').forEach((b, i) => { b.title = etabHint(ETABS[i][0]); }); }
  // the rows of the list that shows, drawn anew by draw: the keyboard stays on the switch of the line it was on, found
  // by what says which line that is (a rule's id, a node, or a skill's file; its name, where it has no file)
  function rowsAgain(draw) {
    const list = $('past').querySelector('.rows'), find = (is) => [...list.children].find(is), was = find((r) => r.contains(document.activeElement));
    const which = (r) => r.dataset.id || r.dataset.node || r.dataset.f || (r.querySelector('.t') || r).textContent;
    list.textContent = ''; draw(list); pastShow();
    const row = was && find((r) => which(r) === which(was)), sw = row && row.querySelector('.sw');
    if (sw) sw.focus({ preventScroll: true });
  }
  // the colour of how an MCP server is, as its words are Claude Code's
  const stateClass = (status) => ' st-' + String(status).replace(/[^a-z-]/gi, '');
  // skills, MCP servers, agents, commands: by name and where each comes from (an MCP server also how it is, where a
  // running Claude tab can say); what it is and its file on hover; a click opens the file, at the line its entry starts
  // on where known
  function itemRows(rows, k) {
    const list = explorer[k] || [], nodes = nodesOf(k), below = restOf(k), catalog = k === 'skills' && list.find((x) => x.catalog);
    reposDrawn = drawnOf(k);
    const says = list.some((x) => x.by);   // whether the rows say who has each
    for (const node of nodes) repoNode(rows, k, node, says);
    if (catalog) catalogNode(rows, catalog);
    // those with a group (claude.ai's, a plugin's) last, each group under a node of its name, closed until it is clicked
    const groups = new Map();
    for (const x of below) if (x.group) { if (!groups.has(x.group)) groups.set(x.group, []); groups.get(x.group).push(x); }
    const nodeOf = (g) => k + ':' + g;   // a plugin's node in Skills and its node in Agents open and close apart
    let last = null;
    for (const x of [...below.filter((y) => !y.group), ...[...groups.values()].flat()]) {
      if (x.group && x.group !== last) {
        const g = last = x.group, n = el('div', 'row snode'), tw = el('span', 'tw', twisty(nodeOf(g))); n.dataset.node = nodeOf(g);
        n.title = x.pack ? 'Loaded in a chat whose skill pack is ' + x.pack.replace(', ', ' or ') : NODE_SAYS.get(g) || '';
        n.append(tw, el('span', 't', x.pack || g), el('span', 'w', (x.source === g ? '' : x.source + ' · ') + groups.get(g).length),
          ...whose(x.by && ['claude', 'codex'].filter((who) => groups.get(g).some((y) => y.by.includes(who)))));
        n.addEventListener('click', () => flipNode(nodeOf(g), tw));
        rows.append(n);
      }
      const why = greyOf(x.file);
      const r = el('div', 'row item' + (why || (x.company && !x.company.on) || (x.catalog && !x.catalog.on) ? ' off' : '') + (x.group ? ' in' : '')); if (x.group) r.dataset.in = nodeOf(x.group); r.dataset.t = (x.name + ' ' + (x.description || '')).toLowerCase(); r.dataset.f = x.file || '';
      r.title = [x.name, why, x.description, x.file ? x.file + (x.line ? ':' + x.line : '') : ''].filter(Boolean).join('\\n');
      const tw = el('span', 'tw', '');
      if (x.company) {
        // its switch: on is copied for Claude and Codex, off removed; a chat sees it from its next start
        r.append(tw, el('span', 't', x.name), el('span', 'w', [x.company.core ? 'core' : '', x.company.note].filter(Boolean).join(' · ')),
          mkSwitch(!!x.company.on, x.name, (on) => vscode.postMessage({ type: 'skillChoice', ids: [x.name], on })));
      } else if (x.group) r.append(tw, el('span', 't', x.label), el('span', 'w', ''));
      else {
        // an MCP server: where it is from and how it is. The company's skill catalog has its switch, and a word first
        // where the switch and Claude Code's settings differ
        const c = x.catalog, said = [c && c.note, x.source, x.status].filter(Boolean).join(' · ');
        r.append(tw, el('span', 't', x.name), el('span', 'w' + (x.status ? stateClass(x.status) : ''), said));
        if (c) r.append(mkSwitch(!!c.on, x.name, (on) => vscode.postMessage({ type: 'catalogChoice', id: c.id, on })));
      }
      if (x.file) r.addEventListener('click', () => vscode.postMessage({ type: 'open', target: x.file + (x.line ? '#L' + x.line : ''), listed: true }));
      skillRow(r, x, why);
      rows.append(r);
      skillFiles(rows, r, x, x.group);
    }
    if (!below.length && !nodes.length && !catalog) rows.append(el('div', 'none', 'No ' + thingsOf(k) + ' here.'));
  }
  // a skill of more than its SKILL.md is a node: the twisty of its row r shows its files under it, each to open
  function skillFiles(rows, r, x, isIn) {
    if (!Array.isArray(x.files) || x.files.length < 2) return;
    const tw = r.querySelector('.tw'), dir = x.file.replace(/[\\/][^\\/]*$/, ''), kids = [];
    tw.textContent = openNodes.has(x.file) ? '▾' : '▸';
    for (const f of x.files) {
      const c = el('div', 'file' + (isIn ? ' in' : ''), f); c.title = dir + '/' + f; c.hidden = !openNodes.has(x.file);
      c.addEventListener('click', () => vscode.postMessage({ type: 'open', target: dir + '/' + f, listed: true }));
      kids.push(c); rows.append(c);
    }
    tw.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openNodes.has(x.file)) openNodes.delete(x.file); else openNodes.add(x.file);
      tw.textContent = openNodes.has(x.file) ? '▾' : '▸';
      for (const c of kids) c.hidden = !openNodes.has(x.file) || r.hidden;
    });
  }
  // a tree's node and a row under it, closed until the node is clicked; key says which node, in which list. sw: the
  // node's switch, where it has one; outer: the node that this one is in, by its key; words: what the search finds it
  // by, besides the rows under it; isEmpty: there is nothing under it to open
  function treeNode(rows, key, { name, says, hover, grey, by, sw, outer, words, isEmpty }) {
    const n = el('div', 'row snode repo' + (outer ? ' in' : '') + (isEmpty ? ' still' : '') + (grey ? ' off' : '')), tw = el('span', 'tw', isEmpty ? '' : twisty(key)); n.dataset.node = key; n.title = hover;
    if (outer) n.dataset.in = outer;
    if (words) n.dataset.t = words.toLowerCase();
    n.append(tw, el('span', 't', name), el('span', 'w', says), ...whose(by));
    if (sw) n.append(sw);
    if (!isEmpty) n.addEventListener('click', () => flipNode(key, tw));
    rows.append(n);
  }
  // words: what the search finds it by; a click opens its file, where it has one, at its line where that is known. sw:
  // the row's switch, where it has one; isDeep: its node is in another one
  function treeRow(rows, key, { name, end, hover, grey, by, words, file, line, sw, isDeep }) {
    const r = el('div', 'row item repo ' + (isDeep ? 'deep' : 'in') + (file ? '' : ' still') + (grey ? ' off' : '')); r.dataset.in = key; r.dataset.t = words.toLowerCase(); r.title = hover;
    r.append(el('span', 'tw', ''), el('span', 't', name), el('span', 'w', end), ...whose(by), ...(sw ? [sw] : []));
    // (a click on the knob of a switch that can't be used comes here: Chrome leaves out only the switch's own listener)
    if (file) r.addEventListener('click', (e) => { if (!e.target.closest('.sw')) vscode.postMessage({ type: 'open', target: file + (line ? '#L' + line : ''), listed: true }); });
    rows.append(r);
    return r;
  }
  // an MCP server that a repo names, with its switch, which goes by the name as the file has it and is read out with
  // its repo's. One that can't be used has no words of its own on hover, so its row's show there, which say why. What
  // Claude Code starts by itself where the chat works has no switch, and says at its end how it is there
  function serverRow(rows, key, node, x) {
    let sw = null;
    if (x.on !== null) {
      sw = mkSwitch(x.on, node.name + ': ' + x.name, (on) => vscode.postMessage({ type: 'repoServer', id: x.real, name: x.server, on }));
      sw.setAttribute('aria-description', x.hover);
      if (!x.can) { sw.disabled = true; sw.removeAttribute('title'); }
    }
    const r = treeRow(rows, key, { name: x.name, end: x.end, grey: x.grey, file: x.file, line: x.line, sw,
      hover: [x.name, x.hover, x.file + (x.line ? ':' + x.line : '')].filter(Boolean).join('\\n'), words: [x.name, x.description, node.name].filter(Boolean).join(' ') });
    r.dataset.id = key + ':' + x.real + ':' + x.server;
    if (!sw && x.end) r.querySelector('.w').className += stateClass(x.end);
  }
  // a repo's node in the list k, with its switch, and its rows (note 253). Its words are somebody else's: text alone.
  // Where the rows of the rest say who has them, a repo's have Claude's mark alone; this folder's say their own
  function repoNode(rows, k, node, says) {
    const key = k + ':' + node.id, its = node.rows[inNode(k)];
    // in the MCP list a node says no more than where the repo is: its switch and the grey are for the repo's words
    if (k === 'mcp') {
      treeNode(rows, key, { name: node.name, says: node.says.servers, hover: node.at });
      for (const x of its) serverRow(rows, key, node, x);
      return;
    }
    const byOf = (x) => (node.id === THIS_FOLDER ? x.by : says ? ['claude'] : undefined);
    treeNode(rows, key, { name: node.name, says: node.says[k], hover: node.hover, grey: node.grey,
      by: says ? ['claude', 'codex'].filter((who) => its.some((x) => (byOf(x) || []).includes(who))) : undefined,
      sw: node.what && mkSwitch(node.on, node.name, (on) => vscode.postMessage({ type: 'repoSwitch', id: node.real || node.id, what: node.what, on })) });
    // a skill of this folder keeps what its row in the list has: its other files, and Codex's name and file for it
    const listed = new Map(node.id === THIS_FOLDER ? (explorer.skills || []).map((y) => [y.file, y]) : []);
    for (const x of its) {
      const own = listed.get(x.file), codex = own && own.codex;
      const r = treeRow(rows, key, { name: x.name, end: x.end, grey: x.grey, by: byOf(x), file: x.file,
        hover: [x.name, x.hover, ...(codex ? filesSaid(own) : [x.file])].filter(Boolean).join('\\n'),
        words: [x.name, x.description, node.name, codex && codex.name].filter(Boolean).join(' ') });
      if (own) { r.dataset.f = x.file; skillFiles(rows, r, own, true); }
    }
  }
  // the company's skill catalog x (note 253): a node with one switch for the whole of it, by which Agentic Works
  // registers its MCP server for Claude, or takes it out. A chat has that from its next start, a Codex tab that has it
  // too from its next message. Turned on it opens, to show what came
  function catalogNode(rows, x) {
    const c = x.catalog, list = c.on && c.list;
    treeNode(rows, CATALOG, { name: x.name, says: [c.note, 'via ' + c.server].filter(Boolean).join(' · '), hover: [x.name, c.note, x.description].filter(Boolean).join('\\n'),
      grey: !c.on, by: x.by, words: [x.name, x.description].filter(Boolean).join(' '), isEmpty: !list,
      sw: mkSwitch(!!c.on, x.name, (on) => { if (on) nodeOpen.add(CATALOG); vscode.postMessage({ type: 'catalogChoice', id: c.id, on }); }) });
    if (list) catalogRows(rows, list, c.open || [], x.by);
  }
  // its skills, in their groups: the ones that the company names (first), in its order, and then by name; or a line on
  // why there are none, which the search doesn't find. Claude fetches a skill as a task needs it, so none has a file to
  // open. One that the chat has itself is grey: its row says at its end whose is used, and on hover why, and Claude's
  // mark goes, as Codex still has the server's. Of one that it has only an older version of, the row's hover says so
  function catalogRows(rows, { skills, loading, error }, first, by) {
    if (!skills || !skills.length) {
      const says = skills ? 'No skills listed.' : loading ? 'Loading…' : "Couldn't get the list: " + (error || 'no answer');
      treeRow(rows, CATALOG, { name: says, end: '', hover: says, grey: true, words: '' });
      return;
    }
    const groups = new Map(), byName = (a, b) => a.localeCompare(b);
    for (const s of skills) { const g = s.group || 'other'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
    for (const g of new Set([...first.filter((name) => groups.has(name)), ...[...groups.keys()].sort(byName)])) {
      const key = CATALOG + ':' + g, its = groups.get(g).sort((a, b) => byName(a.name, b.name));
      treeNode(rows, key, { name: g, says: String(its.length), hover: '', by, outer: CATALOG });
      for (const s of its) {
        const other = replacedBy(s.name), end = other && other.end;
        treeRow(rows, key, { name: s.name, end: end || s.version || '', grey: !!end, by: end && by ? by.filter((who) => who !== 'claude') : by, isDeep: true,
          hover: [[s.name, s.version].filter(Boolean).join(' '), other && other.why, s.description].filter(Boolean).join('\\n'), words: [s.name, s.description, g].filter(Boolean).join(' ') });
      }
    }
  }
  // the repos alone, told again: each tab's number is written, and a list that has them is drawn anew, unless they are
  // the ones drawn last
  function reposChanged(repos) {
    explorer.repos = repos;
    numberTabs();
    if (TREE.includes(etabOn) && drawnOf(etabOn) !== reposDrawn) rowsAgain((list) => itemRows(list, etabOn));
  }
  // a node of the lists: which way its twisty points, a click on its row, and what it says on hover where its name
  // doesn't say it
  function twisty(node) { return nodeOpen.has(node) ? '▾' : '▸'; }
  function flipNode(node, tw) { if (!nodeOpen.delete(node)) nodeOpen.add(node); tw.textContent = twisty(node); if (pastShow) pastShow(); }
  const NODE_SAYS = new Map([['Codex', 'Built into Codex'], ['openai-plugins', "From the plugins of the ChatGPT account Codex last signed in with; its files don't say which of them are on"]]);
  // who has a skill, at the end of its row: Claude's mark, Codex's or both, each in its own place. Nothing where the row
  // doesn't say (no Codex on this computer, or a tab other than Skills)
  function whose(by) {
    if (!by) return [];
    const s = el('span', 'by');
    for (const k of ['claude', 'codex']) { const place = el('span'); if (by.includes(k)) place.append(badge(k)); s.append(place); }
    if (by.length) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', by.map((k) => VNAME[k]).join(' and ')); }
    return [s];
  }
  // where both have a skill, each's file, with Codex's name for it where that is another
  const filesSaid = (x) => ['Claude: ' + x.file, 'Codex' + (x.codex.name === x.name ? '' : ', as ' + x.codex.name) + ': ' + x.codex.file];
  // what a skill's row has besides (the other tabs' rows say none of it): who has it, before its switch; its node's words, for
  // the search; and, where both have it, each's file on hover, with Codex's name for it where that is another. why: why
  // it is grey, on hover right after its name
  function skillRow(r, x, why) {
    r.querySelector('.w').after(...whose(x.by));
    r.dataset.t = [r.dataset.t, x.pack || x.group, x.codex && x.codex.name].filter(Boolean).join(' ').toLowerCase();
    if (x.codex) r.title = [x.name, why, x.description, ...filesSaid(x)].filter(Boolean).join('\\n');
  }
  // an agent's own badge, where a line only says Claude or Codex: never the company's mark in Claude's place, which is its
  // profile's (Sean, 2026-12-27)
  function badge(kind) { return markBadge(kind, kind); }
  // a profile icon's mark, by its id (note 230): its glyph, else its image, else the vendor's letter
  function markBadge(icon, kind) {
    const i = icon && Object.prototype.hasOwnProperty.call(MARKS, icon) ? MARKS[icon] : null;
    if (i && i.glyph) { const s = document.createElement('span'); s.className = 'k glyph m-' + icon; return s; }
    if (!i || !i.image) return letter(kind);
    const img = document.createElement('img'); img.className = 'k img'; img.alt = ''; img.dataset.kind = kind; img.src = i.image;
    img.addEventListener('error', () => img.replaceWith(letter(kind)), { once: true });
    return img;
  }

  // ---- panes
  const JUMP = 'Jump to the bottom', JUMP_NEW = 'Jump to the bottom: new output';   // its words, and with the dot
  function makePane(tab) {
    const root = el('div', 'pane'); root.hidden = true;
    const log = el('div', 'log');
    // the way back to the transcript's end (syncJump); a click on it leaves the keyboard in the message box
    const jump = el('button', 'jump'); jump.type = 'button'; jump.tabIndex = -1; jump.hidden = true; jump.title = JUMP; jump.innerHTML = SVG.down;
    const pinned = el('div', 'pinned'); pinned.append(el('div', 'text')); pinned.hidden = true; pinned.title = 'The prompt this answer is for. Click to go to it.';
    const work = el('div', 'work'), what = el('span', 'what'), topic = el('span', 'topic'), took = el('span', 'for'); work.hidden = true; work.setAttribute('role', 'status');
    topic.hidden = true;
    // a click on the topic, on the working line or at the transcript's end, changes it where it is (editTopic)
    // the head of the line: the spinner, or in its place the tab's icon moving, as its editor tab's does (syncWork)
    const ring = el('span', 'sp'), wi = el('img', 'wi'); wi.alt = ''; wi.hidden = true;
    work.append(ring, wi, what, topic, took);
    // between turns the topic is at the transcript's end instead: in the last summary line, or on a line of its own (placeTopic)
    const endTopic = el('span', 'topic'), topicLine = el('div', 'msg topicline');
    for (const t of [topic, endTopic]) {
      t.addEventListener('click', (e) => { e.stopPropagation(); editTopic(p, t); });
      // with its box open, a press on the dot beside it, or the space between, keeps the keyboard in the box: no blur
      t.addEventListener('mousedown', (e) => { if (p.editing && t.contains(p.editing.box) && e.target !== p.editing.box) e.preventDefault(); });
    }
    const subs = el('div', 'subs'); subs.hidden = true;   // the running turn's sub-agents as a table, opened from the count at the foot
    // the tasks in the background, each with a Stop of its own (taskList), opened from where the working line names them:
    // there, words to click, made once, so the line drawn again each second leaves them under the pointer and the keyboard
    const bgs = el('div', 'subs bgs'); bgs.hidden = true;
    const tasks = el('span', 'sa tasks'); tasks.tabIndex = 0; tasks.setAttribute('role', 'button');
    tasks.addEventListener('click', () => { p.bgsOpen = !p.bgsOpen; syncWork(p.sid); });
    tasks.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tasks.click(); } });
    const mx = el('div', 'subs mx'); mx.hidden = true;    // the whole session's usage, thread by thread, opened from the footer
    const ix = el('div', 'subs mx ix'); ix.hidden = true;  // the codebase search index, folder by folder, opened from the footer
    const pu = el('div', 'subs mx pu'); pu.hidden = true;  // the vendor's usage: the plan's windows or the cost, opened from the footer
    const dock = el('div', 'dock'); dock.hidden = true;  // prompts waiting on the user: see dockIt
    root.append(pinned, log, jump, dock, work, subs, bgs, mx, ix, pu); $panes.append(root);
    const sent = [];                                // what the user has sent in this tab, oldest first, for the arrow keys
    const p = { sid: tab.id, sent, hist: null, root, log, jump, dock, pinned, pinnedTo: null, pinRaf: 0, due: false, go: false, at: 0, fresh: [], work, ring, wi, wiBroken: '', what, topic, took, endTopic, topicLine, holdTopic: false, editing: null, offer: null, subs, subsOpen: false, bgs, bgsOpen: false, tasks, taskRows: new Map(), mx, mxOpen: false, mxData: null, mxSort: { key: 'cost', dir: -1 }, ix, ixOpen: false, ixData: null, ixTimer: null, pu, puOpen: false, doing: '', cards: new Map(), settles: new Map(), live: null, liveText: '', tools: {}, queued: {}, edits: new Map(), tail: [], tldr: null, draft: '', shots: [], handed: false, sentAnyway: new Set(), kind: tab.kind, answer: '', stick: true };
    // The transcript keeps to its end until the user scrolls away from it, and returns to keeping to it when they scroll
    // back. It is held there when the pane changes size too: a page is given its transcript before it has its final shape.
    // A scroll is told of a frame later, the page's own too, when more can be below than there was. So one that isn't at its
    // end hasn't always been taken off it by the user. With nothing new since (due), it has if it isn't where the page last
    // had it (p.at). With more, only if it is further up, as a step down can be to where the end was, and by the user's hand
    log.addEventListener('scroll', () => {
      if (log.clientHeight && !p.go) {
        if (atEnd(log)) { p.stick = true; p.at = log.scrollTop; }
        else if (p.due ? log.scrollTop < p.at && Date.now() < handTill : Math.abs(log.scrollTop - p.at) > 2) p.stick = false;   // 2: another zoom rounds it anew
      }
      syncJump(p); repin(p);
    });
    // passive: the browser needn't wait for this page before it scrolls. Turned down again, the wheel takes him back to the end
    log.addEventListener('wheel', (e) => { if (e.deltaY < 0) hand(); else if (e.deltaY > 0) handTill = 0; }, { passive: true });
    // a finger's moves are told to what it was put on, and to that alone once it is gone: an answer being written is drawn anew
    log.addEventListener('touchstart', (e) => e.target.addEventListener('touchmove', hand, { passive: true }), { passive: true });
    log.addEventListener('pointerdown', (e) => { if (e.target === log) handTill = Infinity; });   // on its scrollbar: what is in it is pressed itself
    pinned.addEventListener('click', () => { if (p.pinnedTo) { p.stick = false; p.pinnedTo.scrollIntoView({ block: 'start' }); } });
    jump.addEventListener('mousedown', (e) => e.preventDefault());
    jump.addEventListener('click', () => goToEnd(p));
    wi.addEventListener('error', () => { p.wiBroken = wi.getAttribute('src') || ''; syncWork(p.sid); });   // the spinner, till another file
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { toEnd(p); repin(p); }).observe(log);   // told of in the frame that draws the new size
    panes.set(tab.id, p); return p;
  }
  // While a session works, its pane says so at the foot of the transcript: what it is doing, and for how long.
  const span = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
  function syncWork(sid) {
    const p = panes.get(sid), t = tabs.find((x) => x.id === sid); if (!p) return;
    const busy = !!(t && t.busy), was = p.work.hidden, waits = holdsUp(p);
    const bg = (t && Array.isArray(t.background)) ? t.background : [];
    const compacting = !!(t && t.compacting);   // Claude compacts its context, in a turn or between turns: since when
    p.work.hidden = !busy && !bg.length && !compacting;
    p.work.title = bg.length ? bg.map((x) => x.description + (x.since ? ' · ' + span(Date.now() - x.since) : '')).join('\\n') : '';
    // the tab's topic (src/topic.js), a few words on what the session is about, while a turn runs, asking included. While
    // the user types in its box (editTopic), the box is left as it is, wherever it is, and the words before it on this
    // line wait (still); a turn starting or ending takes it where the topic goes, the keyboard with it (moveBox, keepBox)
    const ed = p.editing, still = !!ed && busy && ed.box.parentNode === p.topic;
    const keep = ed && { at: [ed.box.selectionStart, ed.box.selectionEnd, ed.box.selectionDirection], focused: document.activeElement === ed.box, out: !ed.box.isConnected };
    const topic = busy && t && typeof t.topic === 'string' ? t.topic : '';
    if (ed) { if (busy !== (ed.box.parentNode === p.topic)) moveBox(p, busy); p.topic.hidden = !busy; }
    else { p.topic.textContent = topic; p.topic.title = topicTip(topic); p.topic.hidden = !topic; }
    placeTopic(p, !busy && t && typeof t.topic === 'string' ? t.topic : '');   // between turns, at the transcript's end
    placeOffer(p, t && t.offer);
    if (ed) keepBox(ed, keep);
    // where the line names what runs in the background, the words open their list, each task with a Stop of its own; their
    // tooltip is the line's, each task by name, and says so
    const named = (words) => { if (p.tasks.textContent !== words) p.tasks.textContent = words; return p.tasks; };
    p.tasks.title = bg.length ? p.work.title + '\\nClick for each, with a Stop of its own' : '';
    if (!busy && (bg.length || compacting)) {     // between turns, what runs on in the background (Claude Code's tasks, its compacting): quieter than a turn
      p.doing = ''; p.subs.hidden = true;
      p.work.className = 'work bg';
      // Claude Code compacting a tab left idle is said first, the tasks counted beside it (Sean, 2026-12-11)
      if (compacting) {
        const time = span(Date.now() - t.compacting);
        setParts(p.what, ['Compacting…']);
        setParts(p.took, bg.length ? [time + ' · ', named(bg.length + ' in the background')] : [time]);
      } else {
        setParts(p.what, ['In the background: ', named(bg.length > 1 ? bg.length + ' tasks' : bg[0].description || 'a task')]);
        setParts(p.took, [span(Date.now() - Math.min(...bg.map((x) => x.since || Date.now())))]);
      }
      p.took.title = '';
    } else if (busy) {
      p.work.className = 'work' + (waits ? ' ask' : '');
      // compacting in a turn is said in place of what it does, which goes on once it is done (Sean, 2026-12-11)
      if (!still) p.what.textContent = waits ? 'Waiting for your answer' : compacting ? 'Compacting…' : (p.doing || 'Working') + '…';
      let words = t.busySince ? span(Date.now() - t.busySince) : '';
      if (t.queued) words += (words ? ' · ' : '') + t.queued + ' queued';
      setParts(p.took, bg.length ? [words + (words ? ' · ' : ''), named(bg.length + ' in the background')] : [words]);
      // Codex: the sub-agents the turn has started, which its SDK does not report; each by name in the tooltip, and the
      // count opens a table of them, each with its model and what its turns cost, read from its own thread file
      const sa = t.subagents;
      if (sa && Array.isArray(sa.list) && sa.list.length) {
        const parts = [sa.working ? sa.working + ' working' : '', sa.finished ? sa.finished + ' done' : '', sa.interrupted ? sa.interrupted + ' stopped' : ''].filter(Boolean);
        const count = el('span', 'sa', (sa.list.length > 1 ? 'sub-agents: ' : 'sub-agent: ') + parts.join(', '));
        count.title = 'Click for each one: its model and what its turns have cost';
        count.addEventListener('click', () => { p.subsOpen = !p.subsOpen; syncWork(sid); });
        p.took.append((p.took.textContent ? ' · ' : ''), count);
        p.took.title = sa.list.map(subWords).join('\\n');
        p.subs.hidden = !p.subsOpen;
        if (p.subsOpen) subsTable(p.subs, sa.list);
      } else { p.took.title = ''; p.subs.hidden = true; }
    } else { p.doing = ''; p.subs.hidden = true; }
    // the list of the tasks in the background, as opened from the line: closed once none runs, so the next start closed
    if (!bg.length) p.bgsOpen = false;
    p.bgs.hidden = !p.bgsOpen; p.tasks.setAttribute('aria-expanded', String(p.bgsOpen));
    if (p.bgsOpen) taskList(p, bg);
    // the head of the line: while a turn runs and asks nothing, the tab's icon moving (workIcon: what its editor tab shows
    // while it works, the company's mark being drawn or Claude's splash breathing), in the theme's light or dark; the
    // spinner otherwise, or when the file can't be shown
    const cls = document.body.classList, light = cls.contains('vscode-light') || cls.contains('vscode-high-contrast-light');
    const icon = busy && !waits && t.workIcon ? String((light ? t.workIcon.light : t.workIcon.dark) || '') : '';
    const moving = !!icon && icon !== p.wiBroken;
    if (moving && p.wi.getAttribute('src') !== icon) p.wi.src = icon;
    p.wi.hidden = !moving; p.ring.hidden = moving;
    if (was !== p.work.hidden) pin(p);
  }
  // Between turns, the tab's topic at the end of the transcript (2026-12-05: "show the topic when the last message is turn
  // message, maybe before the done ... if the last message is not the turn summary, show the topic right aligned"): first
  // in the turn's summary line when that is the last thing in it, else on a line of its own under the last thing. In one
  // place: a summary with something after it, or an earlier one, keeps none. Not under a message just shown (holdTopic),
  // which is a turn about to start, the working line taking the topic; the next event puts it back if none does start
  // With the topic's box in it (editTopic), the same: the box goes where the topic would, as it is. Not under a message
  // just shown either, but it stays where it was till the turn takes it to the working line: one move, not two
  const topicTip = (topic) => (topic ? topic + ' — click to change the topic' : '');
  // a topic as the user typed it (topic.js typed): what the host keeps of what is saved in the box, shown at once
  const TYPED = ${TYPED};
  const typedTopic = ${typedTopic.toString()};
  function placeTopic(p, topic) {
    const line = p.topicLine, span = p.endTopic, ed = p.editing && p.editing.box.parentNode === span ? p.editing : null;
    if (ed && p.holdTopic && span.isConnected) return;
    const end = p.tail[0] && p.tail[0].parentNode === p.log ? p.tail[0] : null;   // the messages waiting their turn stay last (see add)
    const last = end ? end.previousElementSibling : p.log.lastElementChild;   // the topic's own line, if last, stays: nothing new has come under it
    const into = !(topic || ed) || !last || (p.holdTopic && !ed) ? null : last.classList.contains('result') ? last : line;
    if (!into) { if (span.isConnected || line.isConnected) { span.remove(); line.remove(); pin(p); } return; }
    const text = into === line ? topic : topic + ' · ';
    const placed = into === line ? span.parentNode === line && line.parentNode === p.log && line.nextElementSibling === end : into.firstChild === span;
    if (ed) {   // the box as it is; in a summary line, the line's dot after it
      const sep = span.querySelector('.sep');
      if (into === line) { if (sep) sep.remove(); } else if (!sep) span.append(el('span', 'sep', ' · '));
      if (placed) return;
    } else {
      if (placed && span.textContent === text) return;
      // in a summary line, the dot after it is the line's, in its grey (.sep): only the words take the topic's yellow
      span.textContent = topic; if (into !== line) span.append(el('span', 'sep', ' · '));
      span.title = topicTip(topic);
    }
    if (into === line) { line.append(span); if (end) p.log.insertBefore(line, end); else p.log.append(line); } else { line.remove(); into.prepend(span); }
    pin(p);   // the transcript keeps to its end, as for anything new in it
  }
  /**
   * The to-do that an answer leaves the user (note 290), { text } or, once it is on the list, { text, due }: under the
   * line of the last turn and a part of it, so that line is still last for the topic (placeTopic). It goes along to the
   * line of a later turn, one that began by itself. Drawn anew only when it is another: a button that is replaced while
   * it is pressed hears no click.
   */
  function placeOffer(p, offer) {
    let line = offer ? p.log.lastElementChild : null;
    while (line && !line.classList.contains('result')) line = line.previousElementSibling;
    const was = p.offer, is = line ? JSON.stringify(offer) : '';
    if (was ? was.is === is && was.box.parentNode === line : !line) return;
    const held = !!was && was.box.contains(document.activeElement);
    if (was && was.is !== is) { was.box.remove(); p.offer = null; }
    if (line) { if (!p.offer) p.offer = { is, box: offerBox(p.sid, offer) }; line.append(p.offer.box); }
    if (held) $input.focus();   // the button it was on has gone, or has moved, which takes it off the keyboard too
    pin(p);
  }
  function offerBox(sid, { text, due }) {
    const box = el('div', 'offer' + (due ? ' added' : '')), bell = el('span', 'ic'), reads = due ? 'Added to your to-dos. Alerts on ' + todoWhen(due) : text; bell.innerHTML = SVG.bell;
    box.append(bell, el('span', 't', reads));
    box.title = due ? text : 'What the answer leaves you to do later';   // without one, the turn's cost would show on hover
    if (due) { readOut(reads); return box; }
    for (const [does, reads, title] of [['add', 'Add to-do', 'Put it on the to-do list at the top of the side bar, with its alert'], ['drop', '×', 'Close']]) {
      const b = el('button', does === 'add' ? 'add' : 'close', reads); b.type = 'button'; b.title = title;
      if (does === 'drop') b.setAttribute('aria-label', title);
      b.addEventListener('click', () => vscode.postMessage({ type: 'offer', sid, do: does, text, zone: todoZone() }));
      box.append(b);
    }
    return box;
  }
  /**
   * The topic changed where it is (Sean, 2026-12-07: "atm, when clicking the current topic, it uses the vscodes' top entry
   * box, to edit, can we do in-place or above the topic?"): a click on it, on the working line or at the transcript's end,
   * turns its words into a box with them in it, chosen. Enter saves, Escape leaves it as it was, and a click elsewhere
   * saves, as a rename in the Explorer does; nothing in it clears the topic, for the next message to name. The host hears
   * only a topic saved and changed (setTopic); the menu's Topic… asks in VS Code's box, as before. While the box is open
   * the page goes on around it ("but won't it flicker as the line itself constantly changes?"): the box is not drawn
   * again, a topic Haiku names meanwhile doesn't replace what is typed, and the words before it on the working line wait
   * till it closes; the time after it goes on (syncWork).
   */
  function editTopic(p, span) {
    if (p.editing) { p.editing.box.focus({ preventScroll: true }); return; }
    const t = tabs.find((x) => x.id === p.sid), was = t && typeof t.topic === 'string' ? t.topic : '';
    const box = el('input'), ed = { box, was };
    box.type = 'text'; box.value = was; box.maxLength = TYPED; box.spellcheck = false; box.setAttribute('aria-label', 'Topic');
    box.title = 'A few words on what this tab is about, shown while it works. Haiku may name a new one when the conversation moves on; empty clears it. Enter saves, Escape cancels.';
    const fit = () => { box.size = Math.max(8, box.value.length + 1); };   // as wide as what is typed
    fit(); box.addEventListener('input', () => { ed.menu = false; fit(); });
    // its keys are its own: not the message box's, nor the page's Escape
    box.addEventListener('keydown', (e) => {
      e.stopPropagation(); ed.menu = false;
      if (e.key === 'Escape') { e.preventDefault(); closeTopic(p, false, true); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); closeTopic(p, true, true); }
    });
    // a click elsewhere, or the page losing the focus, saves it. A blur the page causes as it moves the box (Chrome may
    // send one for a box taken out) does not: the box is out, for syncWork to put back, or it has the focus again. Nor
    // does VS Code's menu over the page, from a right-click in the box (Cut, Copy, Paste), which takes the focus out of
    // the page: the box waits for the focus to come back, for the paste. That gives the keyboard to nothing in the page:
    // the box has it once its window says that this is his (comesBack), and closes if it hasn't within a second. On Paste
    // VS Code may take the focus once more within that second, for a moment: only its end tells
    let waits = 0;
    const decide = () => {
      if (p.editing !== ed || !box.isConnected) return;
      if (document.activeElement === box && document.hasFocus()) { ed.menu = false; return; }
      if (ed.menu && !document.hasFocus()) { window.addEventListener('focus', () => { ed.menu = false; waits += 1; setTimeout(() => { waits -= 1; if (!waits) decide(); }, 1000); }, { once: true }); return; }
      if (waits && !document.hasFocus()) return;
      closeTopic(p, true, false);
    };
    box.addEventListener('blur', () => setTimeout(decide));
    box.addEventListener('contextmenu', () => { ed.menu = true; });
    p.editing = ed;
    for (const n of [...span.childNodes]) if (!(n.classList && n.classList.contains('sep'))) n.remove();
    span.prepend(box); span.classList.add('editing'); span.title = '';
    box.focus({ preventScroll: true }); box.select();
  }
  /** The topic's box from one place to the other: into the working line in a turn, else to the transcript's end. */
  function moveBox(p, busy) {
    const box = p.editing.box, into = busy ? p.topic : p.endTopic, from = busy ? p.endTopic : p.topic;
    into.textContent = ''; into.title = ''; into.classList.add('editing'); into.prepend(box);
    from.textContent = ''; from.classList.remove('editing');
  }
  /**
   * The keyboard stays in the box as the page moves it, where it was in what is typed (keep: as syncWork found it); and
   * comes back to it with the transcript given again (a replay takes the box out with it), unless it went elsewhere.
   */
  function keepBox(ed, keep) {
    const box = ed.box, now = document.activeElement;
    if (!box.isConnected || now === box || !(keep.focused || (keep.out && (!now || now === document.body)))) return;
    box.focus({ preventScroll: true }); box.setSelectionRange(keep.at[0], keep.at[1], keep.at[2] || 'none');
  }
  /**
   * The box closed: saved (what is typed, when it differs from what was in it, before a topic longer than 80 characters
   * is cut) or not; after Enter or Escape (back), the keyboard in the message box.
   */
  function closeTopic(p, save, back) {
    const ed = p.editing; if (!ed) return;
    const t = tabs.find((x) => x.id === p.sid), one = (s) => String(s).replace(/\\s+/g, ' ').trim(), topic = typedTopic(ed.box.value);
    p.editing = null;
    for (const n of [p.topic, p.endTopic]) n.classList.remove('editing');
    ed.box.remove();
    if (save && one(ed.box.value) !== one(ed.was)) { if (t) t.topic = topic; vscode.postMessage({ type: 'setTopic', sid: p.sid, topic }); }
    syncWork(p.sid);
    if (back && p.sid === active && !$input.disabled) $input.focus();
  }
  // A sub-agent in words: its name, its state, its reports, and what its own thread file has said: the model of its latest
  // turn and its effort (every model it used, when it changed), its turns, and its tokens.
  const subState = (st) => ({ working: 'working', finished: 'done', interrupted: 'stopped' }[st] || st);
  function subModel(x) { return x.models && x.models.length > 1 ? x.models.map((m) => m.model + ' ×' + m.turns).join(' → ') : x.model ? x.model + (x.effort ? ' · ' + x.effort : '') : ''; }
  function subTokens(x) { const k = x.tokens || {}; return 'in ' + fmtTok(k.input) + (k.cached ? ' (cached ' + fmtTok(k.cached) + ')' : '') + ' · out ' + fmtTok(k.output); }
  function subWords(x) { return x.name + ': ' + subState(x.state) + (x.reports ? ', ' + x.reports + (x.reports > 1 ? ' reports' : ' report') : '') + (x.model ? ' · ' + subModel(x) + ' · ' + subTokens(x) : ''); }
  /**
   * A line's words, some of them things to click, put in place over what is there: a text changed where it is, a thing
   * to click left where it is. The working line is drawn again each second, and a press on a thing taken out from under
   * the pointer is lost, as is the keyboard on it.
   */
  function setParts(node, parts) {
    parts.forEach((x, i) => {
      const at = node.childNodes[i] || null;
      if (typeof x !== 'string') { if (at !== x) node.insertBefore(x, at); }
      else if (at && at.nodeType === 3) { if (at.nodeValue !== x) at.nodeValue = x; }
      else node.insertBefore(document.createTextNode(x), at);
    });
    while (node.childNodes.length > parts.length) node.lastChild.remove();
  }
  /**
   * The tasks in the background, each with how long it has run and a Stop of its own (Sean, 2026-12-18: "do we have no
   * way to stop background work?"), which asks the host to stop that one: the turn and the other tasks go on. Stopping
   * while the host says so (stopping, till Claude Code lists it no more). Row by row, each kept while its task is
   * listed, so the time ticking each second leaves a Stop being pressed where it is.
   */
  function taskList(p, list) {
    let table = p.bgs.firstChild; if (!table) p.bgs.append(table = el('table'));
    const rows = p.taskRows, ids = new Set(list.map((x) => x.id));
    for (const [id, r] of rows) if (!ids.has(id)) { r.tr.remove(); rows.delete(id); }
    for (const x of list) {
      let r = rows.get(x.id);
      if (!r) {
        const stop = el('button', null, 'Stop'), cell = el('td');
        stop.type = 'button'; stop.title = 'Stop this task; the conversation and any other task go on';
        stop.addEventListener('click', () => { if (stop.disabled) return; stop.disabled = true; stop.textContent = 'Stopping…'; vscode.postMessage({ type: 'stopTask', sid: p.sid, task: x.id }); });
        r = { tr: el('tr'), task: el('td', 'task'), time: el('td', 'n'), stop };
        cell.append(stop); r.tr.append(r.task, r.time, cell); rows.set(x.id, r);
      }
      const words = x.description || 'a task', time = x.since ? span(Date.now() - x.since) : '', label = x.stopping ? 'Stopping…' : 'Stop';
      if (r.task.textContent !== words) r.task.textContent = words;
      if (r.time.textContent !== time) r.time.textContent = time;
      if (r.stop.textContent !== label) r.stop.textContent = label;
      r.stop.disabled = !!x.stopping;
    }
    const order = list.map((x) => rows.get(x.id).tr);
    if (order.some((tr, i) => table.children[i] !== tr)) for (const tr of order) table.append(tr);
  }
  /** The table of a turn's sub-agents, built again each time it is shown. */
  function subsTable(box, list) {
    box.textContent = '';
    const table = el('table'), head = el('tr');
    for (const h of ['agent', 'state', 'model', 'turns', 'tokens', 'reports']) head.append(el('th', null, h));
    table.append(head);
    for (const x of list) {
      const tr = el('tr'), who = el('td'), name = el('span', 'who', x.name);
      if (x.nickname) name.title = x.nickname;
      who.append(name);
      tr.append(who, el('td', null, subState(x.state)), el('td', null, x.model ? subModel(x) : '…'), el('td', 'n', x.model ? String(x.turns || 0) : ''), el('td', 'n', x.model ? subTokens(x) : ''), el('td', 'n', x.reports ? String(x.reports) : ''));
      table.append(tr);
    }
    box.append(table);
  }

  // ---- a Codex session's usage, thread by thread: the main thread and every sub-agent it started, each read from its own
  // file by the host (sessionStore.sessionUsage) and priced at list rates there. Opened from the footer; asked for again
  // at the end of each turn while it is open. Sub-agents sort by any column; the main thread stays first, the totals last.
  const USAGE_COLS = [['name', 'agent'], ['model', 'model'], ['turns', 'turns'], ['input', 'input'], ['cached', 'cached'], ['output', 'output'], ['cost', '≈ cost'], ['share', 'share']];
  function askUsage(sid) { vscode.postMessage({ type: 'subagentUsage', sid }); }
  function toggleUsage(sid, open) {
    const p = panes.get(sid); if (!p) return;
    p.mxOpen = open === undefined ? !p.mxOpen : open;
    if (p.mxOpen) closeOthers(p, 'mx');
    p.mx.hidden = !p.mxOpen;
    if (p.mxOpen) { askUsage(sid); if (!p.mxData) { p.mx.textContent = ''; p.mx.append(el('div', 'mxh', 'Reading this session\\'s files…')); } else drawUsage(p); }
    syncUsageButton(); pin(p);
  }
  function syncUsageButton() { const t = cur(), p = t ? panes.get(t.id) : null; $msubs.setAttribute('aria-pressed', p && p.mxOpen ? 'true' : 'false'); }

  // ---- the codebase search index, folder by folder, opened from the footer's "index": read again every few seconds
  // while open, so a build in progress shows its counts growing, and at the end of each turn
  // The repositories' totals are counted by the search service as the panel opens and at its refresh, not at the polls
  // (note 241). What the indexer is doing is the machine's, told by the host as it changes: the panel's line, the pill.
  const INDEX_POLL_MS = 5000;
  let indexingNow = null;
  function askIndex(sid, totals) { vscode.postMessage(totals ? { type: 'indexStatus', sid, totals: true } : { type: 'indexStatus', sid }); }
  // The usage table and this panel, whichever is open, are read again as a turn ends: what the turn added, what its
  // searches brought up to date. A replay has the end of every turn so far, and the host reads the session's files for
  // each asking: there it is once, behind its lines. p.replay is set from the clear before them to the busy behind them
  function readAgain(sid, p) { if (p.mxOpen) askUsage(sid); if (p.ixOpen) askIndex(sid); }
  function toggleIndex(sid, open) {
    const p = panes.get(sid); if (!p) return;
    p.ixOpen = open === undefined ? !p.ixOpen : open;
    if (p.ixOpen) closeOthers(p, 'ix');
    p.ix.hidden = !p.ixOpen;
    if (p.ixTimer) { clearInterval(p.ixTimer); p.ixTimer = null; }
    if (p.ixOpen) { askIndex(sid, true); drawIndex(p); p.ixTimer = setInterval(() => askIndex(sid), INDEX_POLL_MS); }
    syncIndexButton(); pin(p);
  }
  // the footer's "index": while the indexer works, how many repositories are indexed, with a spinner while it indexes
  function syncIndexButton() {
    const t = cur(), p = t ? panes.get(t.id) : null, s = indexingNow;
    $mindex.setAttribute('aria-pressed', p && p.ixOpen ? 'true' : 'false');
    $mindex.textContent = s ? 'index ' + s.ready + '/' + s.copies : 'index';
    $mindex.classList.toggle('spin', !!s && s.state === 'indexing');
    const of = s ? s.ready + ' of ' + s.copies + ' repositories indexed' : '';
    if (s) $mindex.title = 'Codebase search: ' + (s.state === 'paused' ? 'indexing paused, ' + of : s.state === 'waits' ? 'indexing waits, ' + s.why + '; ' + of : 'indexing, ' + of);
    else $mindex.removeAttribute('title');
  }
  function setIndexing(s) {
    indexingNow = s || null; syncIndexButton();
    for (const p of panes.values()) if (p.ixOpen && p.ixData) drawIndex(p);
  }
  // ---- the vendor's usage, opened from the footer's "usage" or its compact reading: what the meter the page holds says
  // of the active tab's vendor and backend (the plan's windows, or the cost), as it is and as old as it is; refresh and
  // login live here. Presentation state only: the host acts on nothing until a button here asks it to. One of the three
  // panels is open at a time, so the transcript keeps its room.
  const USAGE_URL = { claude: 'https://claude.ai/settings/usage', codex: 'https://chatgpt.com/codex/settings/usage' };
  function closeOthers(p, keep) {
    if (keep !== 'mx' && p.mxOpen) toggleUsage(p.sid, false);
    if (keep !== 'ix' && p.ixOpen) toggleIndex(p.sid, false);
    if (keep !== 'pu' && p.puOpen) togglePlan(p.sid, false);
  }
  function togglePlan(sid, open) {
    const p = panes.get(sid); if (!p) return;
    p.puOpen = open === undefined ? !p.puOpen : open;
    if (p.puOpen) closeOthers(p, 'pu');
    p.pu.hidden = !p.puOpen;
    if (p.puOpen) drawPlan(p);
    syncPlanButton(); pin(p);
  }
  // the footer's reading is the usage panel's toggle: the usage pill that did the same is gone (Sean, 2026-12-05)
  function syncPlanButton() { const t = cur(), p = t ? panes.get(t.id) : null; $mu.setAttribute('aria-pressed', p && p.puOpen ? 'true' : 'false'); }
  const planCap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  function drawPlan(p) {
    const box = p.pu, t = tabs.find((x) => x.id === p.sid), kind = t ? t.kind : null; box.textContent = '';
    // the reading the tab's profile gives (readingOf), or the company's budget
    const r = readingOf(t), m = r.m, prof = t ? t.profile : null;
    const codex = kind === 'codex', vendor = codex ? 'Codex' : 'Claude', gw = !!r.gw, bv = gwBudget(t), login = !!(m && m.action === 'login');
    const head = el('div', 'mxh'), what = el('span', 'what', vendor + ' usage'), act = el('button', 'again', login ? 'log in' : 'refresh'), close = el('button', 'x', '×');
    act.title = login ? 'Log in to ' + vendor + ', so a reading can be made' : codex ? 'Read the last Codex turn\\'s figures again' : 'Read the usage again';
    act.hidden = bv ? false : !m || m.action === null;
    if (bv) act.textContent = 'refresh', act.title = 'Read the gateway budget again';
    act.addEventListener('click', () => vscode.postMessage(bv ? { type: 'budgetRefresh' } : login ? { type: 'meterLogin' } : { type: 'meterRefresh', vendor: kind }));
    close.title = 'Close'; close.addEventListener('click', () => togglePlan(p.sid, false));
    head.append(what, act, close); box.append(head);
    const table = el('table'), row = (k, v) => { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, v)); table.append(tr); };
    // the tab's profile, and the plan as the vendor reports it: Anthropic's usage endpoint names no plan, so none is invented here
    row('Profile', prof ? profileWords(prof) : lostOf(t) ? lostWords(lostOf(t)) : 'none');
    if (bv) {
      const tr = el('tr'), td = el('td');
      if (bv.panel.page) { const b = el('button', 'lnk', bv.panel.budget); b.addEventListener('click', () => vscode.postMessage({ type: 'usagePage' })); td.append(b); } else td.textContent = bv.panel.budget;
      tr.append(el('th', null, 'Budget'), td); table.append(tr);
    } else row('Plan', r.plan || (gw ? 'not reported through the gateway' : !m ? '—' : codex ? (m.plan ? planCap(m.plan) : 'not reported') : m.mode === 'cost' ? (prof && prof.way === 'bedrock' ? 'none: billed to the AWS account' : 'none: billed per token') : 'not reported'));
    if (codex && m && m.credits) row('Credits', m.credits.unlimited ? 'unlimited' : m.credits.has ? m.credits.balance || 'some' : 'none');
    box.append(table);
    const note = (text, cls) => box.append(el('div', 'line' + (cls ? ' ' + cls : ''), text));
    if (bv) {
      const lt = el('table', 'lim'), hr = el('tr'); for (const h of ['budget', 'left', 'refills']) hr.append(el('th', null, h)); lt.append(hr);
      for (const r of bv.panel.rows) { const tr = el('tr', r.level === 'ok' ? '' : r.level); tr.append(el('td', null, r.name), el('td', 'n', r.left), el('td', null, r.refills)); lt.append(tr); }
      box.append(lt);
      if (bv.panel.used) note(bv.panel.used);
      if (bv.panel.note) note(bv.panel.note);
      note('The line under each answer shows its tokens and which models answered.');
      if (bv.panel.reason) note(bv.panel.reason, 'stale');
      if (bv.panel.signIn) { const b = el('button', null, 'Sign in'); b.addEventListener('click', () => vscode.postMessage({ type: 'budgetSignIn' })); box.append(b); }
    } else if (gw) note('Usage through ' + (prof && prof.company ? 'the' : 'this') + ' gateway is not reported here. The line under each answer shows its tokens and which models answered.');
    else if (!m) for (const l of String(r.none || 'No reading yet for ' + vendor + '.').split('\\n')) note(l);
    else if (m.limits && m.limits.length) {
      // the plan's windows; or the spend this period (note 230), with its money and no reset date, which the answer doesn't give
      const lt = el('table', 'lim'), hr = el('tr'); for (const h of [m.limits.some((l) => l.spend) ? 'limit' : 'window', 'remaining', 'resets']) hr.append(el('th', null, h)); lt.append(hr);
      for (const l of m.limits) {   // a level in words beside its colour
        const tr = el('tr', l.level === 'ok' ? '' : l.level);
        const left = l.remaining + '%' + (l.spend ? ' · ' + l.spend.left + ' of ' + l.spend.limit : '') + (l.off ? ' · off' : l.level === 'error' ? ' · nearly out' : l.level === 'warn' ? ' · low' : '');
        tr.append(el('td', null, l.name), el('td', 'n', left), el('td', null, l.spend ? 'not reported' : l.resetsAt ? (l.reset || '') + (l.eta ? ' (' + l.eta + ')' : '') : 'window has started over'));
        lt.append(tr);
      }
      box.append(lt);
      if (m.reached) note('The ' + m.reached + ' limit has been reached.', 'error');
    } else if (m.cost) {
      const c = m.cost, ct = el('table', 'lim'), hr = el('tr'), r = (k, v) => { const tr = el('tr'); tr.append(el('td', null, k), el('td', 'n', v)); ct.append(tr); };
      hr.append(el('th', null, 'period'), el('th', null, 'tokens, estimated cost')); ct.append(hr);
      r('Session (5h)', fmtTok(c.session.tokens) + ' tokens · ≈$' + usd(c.session.cost)); r('Today', fmtTok(c.today.tokens) + ' tokens · ≈$' + usd(c.today.cost));
      for (const x of c.models || []) r(x.model, fmtTok(x.tokens) + ' tokens · ≈$' + usd(x.cost));
      box.append(ct); note('Estimated from the local transcripts at Anthropic\\'s list prices; the provider\\'s bill can differ.');
    } else for (const l of m.stale ? m.lines.slice(0, -1) : m.lines || []) note(l);
    if (m && m.stale) note(m.lines[m.lines.length - 1] || 'Showing the last reading.', 'stale');
    // when the reading was made; the session's own breakdown; where the account is managed: a plan's, not a bill's
    const foot = el('div', 'foot'), time = m && m.fetchedAt ? new Date(m.fetchedAt).toLocaleTimeString() : '';
    foot.append(el('span', null, !m ? '' : time ? (m.asOf ? 'As of the last Codex turn on this machine, ' : 'Updated ') + time : 'No reading yet'));
    if (t && t.thread) { const b = el('button', 'lnk', 'session breakdown'); b.title = 'This session\\'s tokens, thread by thread'; b.addEventListener('click', () => toggleUsage(p.sid, true)); foot.append(b); }
    if (m && (codex || m.mode !== 'cost')) { const a = el('button', 'lnk', 'Manage ' + (codex ? 'ChatGPT' : 'Claude') + ' usage ↗'); a.title = USAGE_URL[kind]; a.addEventListener('click', () => vscode.postMessage({ type: 'openExternal', url: USAGE_URL[kind] })); foot.append(a); }
    box.append(foot);
  }
  const INDEX_COLS = [['name', 'folder'], ['on', 'setting'], ['files', 'files'], ['sections', 'sections'], ['vectors', 'with vectors'], ['search', 'search'], ['state', 'state']];
  const num = (v) => (typeof v === 'number' ? v.toLocaleString() : '—');
  function indexSearch(u, f) { return !f.on || f.off || f.built === undefined ? '—' : u.meaning && f.sections && f.vectors >= 0.9 * f.sections ? 'meaning' : 'keywords'; }
  // 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, ...
  const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // what is happening to a folder, the first that holds: a copy set aside, the indexer at it (its locks), the service's
  // queue paused and why while the folder has work outstanding, and the folder's place in that queue (note 241)
  function indexState(u, f) {
    if (!f.on) return 'off';
    if (f.built === undefined) return '';
    if (f.off) return 'off: .codebaseignore is *';
    if (f.failed) return 'failed: set aside';
    if (f.updating) return 'indexing files';
    if (f.embedding) return 'making vectors';
    // no lock held and short of the server's own rule for search by meaning (90% of the sections; a section with nothing to embed never gets a vector): waiting for the service to take it up
    const short = u.meaning && f.sections && f.vectors < 0.9 * f.sections;
    // the queue paused, and why, only for a folder with work outstanding: one up to date waits on nothing
    if (!f.built || f.queued || short) {
      if (f.paused === 'battery') return 'paused: on battery';
      if (f.paused === 'disk') return 'paused: under 2 GiB free';
    }
    const queue = f.queued ? ordinal(f.queued) + ' in the queue' : '';
    if (!f.built) return 'not built yet' + (queue ? ', ' + queue : '');
    if (queue) return queue;
    if (short) return 'vectors ' + num(f.vectors) + ' of ' + num(f.sections);
    return 'up to date';
  }
  // a switch: the setting as it is, and a click that asks the host to flip it; the answer redraws the panel. Agentic
  // Works' one switch, a knob and no word (note 101, One switch for every tab); name is what a screen reader says it is
  function indexSwitch(on, name, title, msg) {
    const b = el('button', 'sw' + (on ? ' on' : '')); b.append(el('span', 'knob'));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(!!on)); b.setAttribute('aria-label', name); b.title = title;
    b.addEventListener('click', () => { b.disabled = true; vscode.postMessage(msg); });
    return b;
  }
  // how a set of indexes is searched: by meaning once every one with sections is (the server's rule, 90% of a copy's
  // sections with a vector), else in how many; and what share of their sections has a vector
  const searchOf = (meaning, n, m) => (!m ? '—' : !meaning || !n ? 'by keywords' : n === m ? 'by meaning' : 'by meaning in ' + n + ' of ' + m);
  const vectorShare = (meaning, vectors, sections) => (meaning && sections ? Math.round((100 * vectors) / sections) + '%' : '—');
  // what the indexer is doing (note 241), as the status bar says it, under the head: its button pauses or resumes, as a
  // click on the status bar does, and the answer redraws the panel
  function indexLine(p, s) {
    const line = el('div', 'mxh ixline'), of = s.ready + ' of ' + s.copies + ' indexed';
    const text = s.state === 'paused' ? 'Indexing paused: ' + of : s.state === 'waits' ? 'Indexing waits, ' + s.why + ': ' + of
      : 'Indexing: ' + of + (s.job ? ' · now ' + s.job.name + ': ' + s.job.phase + ' ' + num(s.job.done) + ' of ' + num(s.job.total) : '');
    const b = el('button', null, s.state === 'paused' ? 'resume' : 'pause');
    b.title = s.state === 'paused' ? 'Resume indexing' : 'Pause indexing until you resume it. A search still brings its own repository up to date.';
    b.addEventListener('click', () => { b.disabled = true; vscode.postMessage({ type: 'searchPause', sid: p.sid }); });
    line.append(el('span', 'what', text), b);
    return line;
  }
  // the totals (note 241): every repository the search service keeps up to date, as it counted them when the panel opened
  // or at its refresh, and this window's folders that are searched (on, and not left out whole by .codebaseignore),
  // summed from the rows below; indexed, those that wait for nothing
  function indexTotals(p, u, fs, box) {
    const table = el('table', 'ixsum'), hr = el('tr');
    for (const [label, n] of [['', false], ['indexed', true], ['files', true], ['sections', true], ['with vectors', true], ['search', false]]) hr.append(el('th', n ? 'n' : '', label));
    table.append(hr);
    const t = p.ixTotals, r = t && t.totals && t.totals.repositories;
    if (t) {
      const tr = el('tr'), name = el('td', null, 'repositories');
      name.title = 'Every repository codebase search keeps up to date on this machine: those of the workspaces the Repos sidebar lists, and every window\\'s folders';
      tr.append(name);
      if (r) tr.append(el('td', 'n', num(r.indexed) + ' of ' + num(r.copies)), el('td', 'n', num(r.files)), el('td', 'n', num(r.sections)), el('td', 'n', vectorShare(t.totals.meaning, r.vectors, r.sections)), el('td', null, searchOf(t.totals.meaning, r.by_meaning, r.with_sections)));
      else { const why = el('td', 'why', t.why || ''); why.colSpan = 5; tr.append(why); }
      table.append(tr);
    }
    const live = fs.filter((f) => f.on && !f.off), sum = (k) => live.reduce((n, f) => n + (f[k] || 0), 0), sections = sum('sections');
    const withSections = live.filter((f) => f.sections), byMeaning = withSections.filter((f) => f.vectors >= 0.9 * f.sections);
    const wr = el('tr');
    wr.append(el('td', null, 'this window'), el('td', 'n', live.filter((f) => indexState(u, f) === 'up to date').length + ' of ' + live.length), el('td', 'n', num(sum('files'))), el('td', 'n', num(sections)), el('td', 'n', vectorShare(u.meaning, sum('vectors'), sections)), el('td', null, searchOf(u.meaning, byMeaning.length, withSections.length)));
    table.append(wr);
    box.append(table);
    if (r) {
      const said = ['repositories counted at ' + new Date(t.totals.at).toLocaleTimeString()];
      if (r.failed) said.push(r.failed + ' set aside: ' + (r.failed === 1 ? 'it' : 'each') + ' stopped the indexer twice');
      if (r.off) said.push(r.off + ' switched off');
      box.append(el('div', 'ixnote', said.join(' · ')));
    }
  }
  function drawIndex(p) {
    const box = p.ix, u = p.ixData; box.textContent = '';
    const head = el('div', 'mxh'), what = el('span', 'what'), again = el('button', 'again', 'refresh'), close = el('button', 'x', '×');
    again.title = 'Read the indexes again, and count the repositories again'; close.title = 'Close';
    again.addEventListener('click', () => askIndex(p.sid, true)); close.addEventListener('click', () => toggleIndex(p.sid, false));
    head.append(what, again, close); box.append(head);
    if (!u) { what.textContent = 'Reading the indexes…'; return; }
    const fs = u.folders || [];
    if (!fs.length) { what.textContent = u.why || u.error || 'No folder is open in this window.'; return; }
    // the machine's switch: the user's settings; a copy or a workspace with a value of its own keeps it
    head.insertBefore(indexSwitch(u.on, 'Codebase search on this machine', 'Codebase search is ' + (u.on ? 'on' : 'off') + ' on this machine: click to turn it ' + (u.on ? 'off' : 'on') + ', in your user settings. Each tab takes a change up from its next message.', { type: 'searchToggle', sid: p.sid }), again);
    what.textContent = 'Codebase search is ' + (u.on ? 'on' : 'off') + ' on this machine' + (u.why || u.error ? ' · ' + (u.why || u.error) : '') + (u.at ? ' · as of ' + new Date(u.at).toLocaleTimeString() : '');
    what.title = 'Each folder of the workspace, with its own setting and its own index under ~/.cache/codebase-index/. Keywords are indexed within seconds; '
      + 'vectors, which search by meaning needs, take minutes the first time on a CPU and are made in the background, folder by folder. '
      + (u.meaning ? 'Search by meaning is installed.' : u.meaning === false ? 'Search by meaning is not installed: Agents: Install Codebase Search by Meaning adds it, about 300 MB, once.' : '');
    if (indexingNow) box.append(indexLine(p, indexingNow));
    if (!(u.why || u.error)) indexTotals(p, u, fs, box);
    const table = el('table', 'ixf'), hr = el('tr');
    for (const [k, label] of INDEX_COLS) hr.append(el('th', k === 'files' || k === 'sections' || k === 'vectors' ? 'n' : '', label));
    table.append(hr);
    for (const f of fs) {
      const tr = el('tr', f.on ? '' : 'off'), name = el('td', null, f.name); name.title = f.root + (f.ignore && f.ignore.length ? ' · left out by .codebaseignore: ' + f.ignore.join(', ') : '');
      const sw = el('td'); sw.append(indexSwitch(f.on, 'Codebase search for ' + f.name, 'Codebase search is ' + (f.on ? 'on' : 'off') + ' for ' + f.name + ': click to turn it ' + (f.on ? 'off' : 'on') + (f.kind === 'folder' ? ', for this folder (a workspace)' : ', for this copy'), { type: 'searchFolder', sid: p.sid, root: f.root, kind: f.kind, on: !f.on }));
      if (f.from === 'copy') {
        sw.append(el('span', 'dim', ' this copy '));
        const back = el('button', 'back', f.back ? 'Back to ' + f.back : 'Back'); back.title = f.back ? 'Drop this copy\\'s own setting: it follows ' + f.back + ' again' : 'Drop this copy\\'s own setting';
        back.addEventListener('click', () => { back.disabled = true; vscode.postMessage({ type: 'searchBack', sid: p.sid, root: f.root, kind: f.kind }); });
        sw.append(back);
      } else if (f.from === 'workspace' || f.from === 'main') {
        // what the place is, and the home folder as ~ (Sean, 2026-12-11: "from /home/sahn" read as if home were indexed)
        const pl = f.place || '', h = u.home, at = h && (pl === h || pl.startsWith(h + '/')) ? '~' + pl.slice(h.length) : pl;
        sw.append(el('span', 'dim', (f.from === 'main' ? ' from main checkout ' : ' from workspace ') + at));
      }
      tr.append(name, sw, el('td', 'n', num(f.files)), el('td', 'n', num(f.sections)), el('td', 'n', u.meaning ? num(f.vectors) : '—'), el('td', null, indexSearch(u, f)), el('td', null, indexState(u, f)));
      table.append(tr);
    }
    box.append(table);
    if (u.meaning === false && fs.some((f) => f.on)) box.append(el('div', 'hint', 'Search by meaning is not installed: keywords only. Agents: Install Codebase Search by Meaning adds it, about 300 MB, once.'));
  }
  const usageWhen = (ms) => (typeof ms === 'number' ? new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  function usageWho(r) {
    if (r.total) return r.name;
    const said = { started: 'started', active: 'working on a follow-up', tasked: 'given a follow-up task', finished: 'finished', interrupted: 'interrupted' }[r.state] || '';
    return [r.name + (r.nickname ? ' (' + r.nickname + ')' : ''), r.main ? 'the session\\'s own thread' : said, r.first ? 'first heard of ' + usageWhen(r.first) + (r.last && r.last !== r.first ? ', last ' + usageWhen(r.last) : '') : '', r.missing ? 'its file was not found' : '', r.thread ? 'thread ' + r.thread : ''].filter(Boolean).join('\\n');
  }
  function drawUsage(p) {
    const box = p.mx, u = p.mxData; box.textContent = '';
    const head = el('div', 'mxh'), what = el('span', 'what'), again = el('button', 'again', 'refresh'), close = el('button', 'x', '×');
    again.title = 'Read the files again'; close.title = 'Close';
    again.addEventListener('click', () => askUsage(p.sid)); close.addEventListener('click', () => toggleUsage(p.sid, false));
    head.append(what, again, close); box.append(head);
    if (!u || u.error) { what.textContent = u ? u.error : 'Reading this session\\'s files…'; return; }
    const subs = u.subagents || [], all = [Object.assign({ main: true }, u.main, { name: 'main thread' }), ...subs];
    const priced = all.every((r) => typeof r.cost === 'number');
    const tok = (r, k) => (r.tokens && r.tokens[k]) || 0;
    const weight = (r) => (priced ? r.cost : tok(r, 'input') + tok(r, 'output'));
    const sum = (list) => ({ total: true, turns: list.reduce((n, r) => n + (r.turns || 0), 0), tokens: { input: list.reduce((n, r) => n + tok(r, 'input'), 0), cached: list.reduce((n, r) => n + tok(r, 'cached'), 0), output: list.reduce((n, r) => n + tok(r, 'output'), 0) }, cost: priced ? list.reduce((n, r) => n + r.cost, 0) : null });
    const whole = sum(all), mine = sum(subs), total = weight(whole);
    const share = (r) => (total > 0 ? Math.round((100 * weight(r)) / total) + '%' : '');
    what.textContent = (subs.length ? 'Main thread and ' + subs.length + (subs.length > 1 ? ' sub-agents' : ' sub-agent') : 'Main thread; no sub-agents') +
      (priced ? ' · ≈$' + usd(whole.cost) + ' at list prices' + (subs.length ? ', sub-agents ≈$' + usd(mine.cost) + ' (' + share(mine) + ')' : '') : ' · ' + fmtTok(whole.tokens.input) + ' in, ' + fmtTok(whole.tokens.output) + ' out') +
      (u.at ? ' · as of ' + new Date(u.at).toLocaleTimeString() : '');
    what.title = (!u.prices ? 'LiteLLM\\'s price table could not be read, so the figures are tokens only. '
      : !priced ? 'Some threads ran on a model LiteLLM\\'s table has no price for (the cost column says which), so shares are of tokens. '
      : 'Each thread\\'s tokens at its models\\' list prices, from LiteLLM\\'s public price table: uncached input, input written to the cache, cached input, and output, each at its rate. ') +
      (u.kind === 'claude'
        ? (u.backend === 'subscription' ? 'On a Claude subscription nothing is billed per token: turns count against the plan\\'s limits, shown in the footer. The figures say where the work went.'
          : u.backend === 'gateway' ? 'Through the gateway, the result lines carry its own figures; these are Anthropic\\'s list prices.' : 'The API is billed at Anthropic\\'s rates, which these follow; Bedrock at its own.')
        : u.backend === 'chatgpt' ? 'On a ChatGPT plan nothing is billed per token: turns count against the plan\\'s limits, shown in the footer. The figures say where the work went.'
        : u.backend === 'bedrock' ? 'Amazon Bedrock bills at its own rates.' : 'An API key is billed at OpenAI\\'s own rates, which these follow.') +
      ' Input counts every token sent, cached ones among them. Each thread is read whole from its own file' + (u.kind === 'claude' ? ', a sub-agent\\'s kept beside the session\\'s.' : ', a fork\\'s copy of its parent\\'s history left out.');
    const table = el('table'), hr = el('tr'), s = p.mxSort;
    for (const [k, label] of USAGE_COLS) {
      const th = el('th', k === 'name' || k === 'model' ? '' : 'n', label + (s.key === k ? (s.dir < 0 ? ' ▾' : ' ▴') : ''));
      th.title = 'Sort the sub-agents by ' + (k === 'name' ? 'name' : k === 'share' ? 'share' : label.replace('≈ ', '')) + '; again to reverse';
      th.addEventListener('click', () => { p.mxSort = { key: k, dir: s.key === k ? -s.dir : k === 'name' || k === 'model' ? 1 : -1 }; drawUsage(p); });
      hr.append(th);
    }
    table.append(hr);
    const val = (r, k) => (k === 'name' ? r.name : k === 'model' ? r.model || '' : k === 'turns' ? r.turns || 0 : k === 'cost' ? (typeof r.cost === 'number' ? r.cost : -1) : k === 'share' ? weight(r) || 0 : tok(r, k));
    const order = subs.slice().sort((a, b) => { const x = val(a, s.key), y = val(b, s.key); return (typeof x === 'string' ? String(x).localeCompare(String(y)) : x - y) * s.dir; });
    const row = (r, cls) => {
      const tr = el('tr', cls || ''), who = el('td'), name = el('span', r.total ? '' : 'who', r.name);
      name.title = usageWho(r); who.append(name);
      const cost = el('td', 'n', typeof r.cost === 'number' ? '$' + usd(r.cost) : '—');
      if (r.unpriced) cost.title = 'No list price for ' + r.unpriced.join(', ');
      tr.append(who, el('td', null, r.total ? '' : r.model ? subModel(r) : r.missing ? 'file not found' : '—'), el('td', 'n', String(r.turns || 0)),
        el('td', 'n', fmtTok(tok(r, 'input'))), el('td', 'n', fmtTok(tok(r, 'cached'))), el('td', 'n', fmtTok(tok(r, 'output'))), cost, el('td', 'n', share(r)));
      return tr;
    };
    table.append(row(all[0], 'main'));
    for (const r of order) table.append(row(r));
    if (subs.length > 1) table.append(row(Object.assign(mine, { name: 'sub-agents (' + subs.length + ')' }), 'total'));
    table.append(row(Object.assign(whole, { name: 'session' }), 'total'));
    box.append(table);
  }
  setInterval(() => { if (active) syncWork(active); }, 1000);

  // Till when a scroll up is the user's: his hand is on what takes the transcript up, the wheel, a finger, its scrollbar or
  // a key, or was a second ago, as it can glide on. Without it, it is Chrome that has moved it. As what the pointer rests on
  // goes, Chrome looks at once what is there now, which has the page laid out between two frames, and a transcript that is
  // shorter just then is taken back to its new end. So a click in it isn't his hand: what he clicked on may go next
  let handTill = 0;
  function hand() { handTill = Date.now() + 1000; }
  // the scrollbar let go; no release is told of after a right click, as its menu gets that
  for (const name of ['pointerup', 'pointercancel', 'contextmenu']) window.addEventListener(name, () => { if (handTill === Infinity) hand(); });
  // Tab, as it can go to something further up. From anywhere else on the page these keys don't scroll the transcript
  window.addEventListener('keydown', (e) => { if ((/^(ArrowUp|PageUp|Home|Tab)$/.test(e.key) || e.key === ' ' && e.shiftKey) && (e.target === document.body || e.target.closest('.log'))) hand(); });
  // typed in a field in it, such as a fork's name (askForkName): Chrome brings that back into sight then
  window.addEventListener('input', (e) => { if (e.target.closest('.log')) hand(); });
  function atEnd(log) { return log.scrollHeight - log.scrollTop - log.clientHeight < 40; }
  // What comes in is measured, and the transcript taken to its end, in the page's next frame, once for all of it: pin asks
  // for that, toEnd does it. Never as an event comes in: a scroll written between two frames waits for the last one to be
  // done with, which takes a second in a page that another tab has just covered. The pages of all chats share one thread,
  // so an agent writing in that page held up a new chat's page for as long as there were events (Sean, 2026-12-30: "i
  // clicked the ask button, it came back empty with no composer", "actually it came back but took forever").
  function pin(p) { p.due = true; repin(p); }
  // to its end from wherever it is; go: until that is done, no scroll of the user's from before it counts (see 'scroll')
  function goToEnd(p) { p.stick = p.go = true; pin(p); }
  function toEnd(p) {
    p.due = p.go = false;
    // the outputs that their box cuts, once their pane is in sight; all are measured before any is marked
    if (p.log.clientHeight) for (const d of p.fresh.splice(0).filter((x) => x.scrollHeight > x.clientHeight + 1)) d.classList.add('more');
    if (!p.stick && p.log.clientHeight && atEnd(p.log)) p.stick = true;   // its end came into view with no scroll: the pane grew
    if (p.stick) { p.log.scrollTop = p.log.scrollHeight; p.at = p.log.scrollTop; }
    syncJump(p);
  }
  // With other fonts of VS Code's, which writes them on the page's root, all that is there has another height
  new MutationObserver(() => { for (const p of panes.values()) pin(p); }).observe(document.documentElement, { attributeFilter: ['style'] });
  // The way back to the transcript's end (Sean, 2026-12-07: "there's no way to come down to the bottm without scrolling
  // all the way down"): shown while the transcript does not keep to its end, as Claude Code shows its own, with a dot once
  // anything new comes in below, a row or more of an answer (news). Back at the end, by it or by hand, both go.
  function syncJump(p) {
    if (p.jump.hidden !== p.stick) p.jump.hidden = p.stick;
    if (p.stick && p.jump.classList.contains('news')) { p.jump.classList.remove('news'); p.jump.title = JUMP; }
  }
  // The arrow gets its dot at the end, too, where neither is seen, as the user may be scrolling away from it in this very
  // frame. If they aren't, it is off again once the end is drawn (toEnd)
  function news(p) { if (!p.jump.classList.contains('news')) { p.jump.classList.add('news'); p.jump.title = JUMP_NEW; } }
  // Once a frame: the transcript taken to its end, if that is due (pin), then the pinned prompt: the last prompt that
  // starts above the transcript's top, while none of its bubble is still on screen (Sean, 2026-11-25: "hard to see what
  // the response is for"). A long one shows what fits from its start.
  function repin(p) {
    if (p.pinRaf) return;
    p.pinRaf = requestAnimationFrame(() => {
      p.pinRaf = 0; if (p.due) toEnd(p);
      const top = p.log.getBoundingClientRect().top;
      let to = null;
      for (const u of p.log.querySelectorAll('.msg.user')) { if (u.getBoundingClientRect().top < top) to = u; else break; }
      if (to && to.getBoundingClientRect().bottom > top) to = null;
      if (p.pinnedTo === to) return;
      p.pinnedTo = to;
      if (!to) { p.pinned.hidden = true; return; }
      p.pinned.firstChild.textContent = (to.promptText || '').replace(/\\s+$/, '');
      p.pinned.hidden = false;
    });
  }
  // Messages still waiting their turn (p.tail: the queued ones, and on a replay those a turn took from the queue, till
  // the line of the last turn they waited on) keep the transcript's end, as Claude Code's own page keeps them: anything
  // new goes in above them, so they stay in view just over the box however much the turn says
  function add(p, cls, text) { const d = el('div', 'msg ' + cls, text); const end = p.tail[0]; if (end && end.parentNode === p.log) p.log.insertBefore(d, end); else p.log.append(d); news(p); pin(p); return d; }
  function atTail(p, cls) { const d = el('div', 'msg ' + cls, ''); p.log.append(d); p.tail.push(d); news(p); pin(p); return d; }
  function dropTail(p, d) { p.tail = p.tail.filter((t) => t !== d); }
  // a turn's line is drawn: in a replay, what waited on that turn and on none after it (taken up since, drawn last) is
  // through. Its ends is how many lines it waits for, 0 for a message that is queued still
  function turnOver(p) { p.tail = p.tail.filter((d) => !d.ends || --d.ends > 0); }
  // A prompt waiting on the user goes to the pane's dock, above the message box, so the output that follows (a sub-agent
  // still running, say) cannot carry it off; its place in the transcript says it waits. It never takes the keyboard.
  // Answered, or taken back (Claude Code no longer waits for it), it goes back to that place; till then it stays,
  // however many turns end meanwhile: a sub-agent's card waits on after the turn that started it (Sean, 2026-11-28:
  // "the question just flows up away"; 2026-12-22: "i cannot find the question anymore").
  function dockIt(p, d) {
    const held = el('div', 'msg status waiting', 'Waiting for your answer, below');
    d.replaceWith(held); d.held = held; p.dock.append(d); p.dock.hidden = false; pin(p);
  }
  function undock(p, d) {
    if (!d.held) return;
    d.held.replaceWith(d); d.held = null;
    p.dock.hidden = !p.dock.children.length; pin(p);
  }
  // whether a card in the dock holds its agent up: any but a question Codex asked without waiting, which carried on
  function holdsUp(p) { return [...p.dock.children].some((d) => !d.async); }
  /** A line of plain text whose web addresses are links; the webview opens them in the browser. */
  function linkified(text) {
    const f = document.createDocumentFragment(); const re = /https?:\\/\\/[^\\s<>()]+[^\\s<>().,;:!?'"]/g; let at = 0, m; const t = String(text || '');
    while ((m = re.exec(t))) { if (m.index > at) f.append(t.slice(at, m.index)); const a = el('a', '', m[0]); a.href = m[0]; a.title = m[0]; f.append(a); at = m.index + m[0].length; }
    if (at < t.length) f.append(t.slice(at));
    return f;
  }
  function addLinked(p, cls, text) { const d = add(p, cls, ''); d.append(linkified(text)); return d; }
  function endLive(p) { if (p.live) { p.live.remove(); p.live = null; } p.liveText = ''; }

  // ---- tabs
  function renderTabs() {
    $tabs.querySelectorAll('.tab').forEach((n) => n.remove());
    for (const t of tabs) {
      const d = el('div', 'tab' + (t.id === active ? ' active' : '') + (t.busy ? ' busy' : '') + (!t.busy && t.background && t.background.length ? ' bg' : '') + (t.attention ? ' attn' : ''));
      // a tab that has been on both vendors says so: the way it went in the tooltip, the other's colour beside its mark (note 222)
      const went = Array.isArray(t.path) && t.path.length > 1 ? t.path.map((v) => VNAME[v] || v).join(' → ') : t.kind;
      d.title = (t.tip ? t.tip + ' · ' : '') + t.title + ' · ' + went + (t.profile ? ' · ' + t.profile.name : '') + (t.waiting ? ' · ' + t.waiting.text : '') + ' · double-click to rename';
      const k = el('span', 'kw'); k.append(markBadge(t.icon, t.kind));
      if (went !== t.kind) { const other = t.kind === 'claude' ? 'codex' : 'claude'; const dot = el('span', 'vdot ' + other); k.append(dot); }
      const tt = el('span', 't', t.title), b = el('span', 'b'), x = el('span', 'x', '×');
      x.title = 'Close tab';
      x.addEventListener('click', (e) => { e.stopPropagation(); vscode.postMessage({ type: 'close', sid: t.id }); });
      d.addEventListener('click', () => { if (t.id !== active) vscode.postMessage({ type: 'activate', sid: t.id }); });
      d.addEventListener('auxclick', (e) => { if (e.button === 1) vscode.postMessage({ type: 'close', sid: t.id }); });
      tt.addEventListener('dblclick', (e) => { e.stopPropagation(); vscode.postMessage({ type: 'rename', sid: t.id }); });
      d.append(k, tt, b, x); $tabs.insertBefore(d, $add);
    }
    showTab();
  }
  // The tab in front is kept in sight in the row. That measures, so it waits for the page's next frame, as pin does; and an
  // editor tab's page shows no row
  let rowRaf = 0;
  function showTab() {
    if (single || rowRaf) return;
    rowRaf = requestAnimationFrame(() => { rowRaf = 0; const d = $tabs.querySelector('.tab.active'); if (d) d.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  }
  // An editor tab shows one session: VS Code's own tab is its tab, so the page has no tab bar. The page remembers which
  // session it shows, which is how VS Code hands the right one back after a reload. One that another window shows
  // remembers the number of its last message, too: its script may start anew, and no number is ever used twice (keep).
  let single = false;
  function remember(sid) { try { vscode.setState(Object.assign({ sid }, SHARED ? { n: last } : {})); } catch (_) { /* no state store */ } }
  function applyTabs(next, nextActive, one) {
    if (!!one !== single) { single = !!one; document.body.classList.toggle('single', single); }
    if (single && nextActive) remember(nextActive);
    const prev = active;
    if (prev && panes.has(prev)) panes.get(prev).draft = $input.value;
    tabs = next; active = nextActive;
    const ids = new Set(tabs.map((t) => t.id));
    for (const [id, p] of panes) if (!ids.has(id)) { p.root.remove(); panes.delete(id); voice.delete(id); if (p.ixTimer) clearInterval(p.ixTimer); }
    for (const t of tabs) { const p = panes.get(t.id) || makePane(t); p.root.hidden = t.id !== active; syncWork(t.id); if (!t.index && p.ixOpen) toggleIndex(t.id, false); }
    $empty.hidden = tabs.length > 0 || single;
    document.body.classList.toggle('bare', !tabs.length && !single);   // the sidebar with no tab of its own: the list of past sessions, top to bottom
    renderTabs();
    const p = panes.get(active);
    if (prev !== active) { closeMenu(); hideSecret(); $input.value = p ? p.draft : ''; grow(); if (p) goToEnd(p); }
    for (const t of tabs) syncForks(t.id);   // a line's ⑂ stays only while its tab is in that line's session
    renderShots();
    syncComposer();
    applyMeter();
    if (SHARED) hold();
    if (p && early) { const x = early; early = null; takeBox(x); if (x.caret) takeKeyboard(null, true); }
  }

  // ---- composer
  // what a choice resolves to: "default · Opus 5.5" reads as "Opus 5.5", and a bare "default" as nothing
  function resolved(list, value) { const o = (list || []).map((x) => (typeof x === 'string' ? { value: x, label: x } : x)).find((x) => x.value === (value || '')); return o ? o.label.replace(/^default( · )?/, '') : String(value || ''); }
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  // when the mode that was picked, and that the running process can't be put in, starts (the host's modeNext: Bypass)
  const startsNext = (t) => 'starts with your next message' + (t.busy ? ' after the current work' : '') + ((t.background || []).length ? ', and ends the work running in the background' : '');
  // Fast mode (note 212), a Claude tab's alone, and its toggle beside the model pill. On (fastOn) is what the tab chose,
  // and also what its process says is on, or paused, in a tab that did not choose it: shown as it stands, so that a
  // click turns it off. The host forgets what the process said as it asks for a change, so the toggle follows a click
  // at once
  const fastOn = (t) => !!t && t.kind === 'claude' && (!!t.fast || t.fastState === 'on' || t.fastState === 'cooldown');
  // whether the tab's model has fast mode, as the host's list says (a model's fast)
  const fastHere = (t) => { const o = (t.models || []).find((x) => x.value === (t.model || '')); return !!(o && o.fast); };
  // on, and at standard speed for now: paused after a rate limit (cooldown), or chosen and off as its process says,
  // which is Claude Code still checking that it can be used (a refusal turns the tab's choice off, with a line)
  const fastWaits = (t) => fastOn(t) && (t.fastState === 'cooldown' || t.fastState === 'off');
  // its hover text: how it stands, what a click does, and what fast mode costs, however it stands
  const FAST_COST = ${JSON.stringify(FAST_COST)};
  const FAST_HINT = {
    off: 'Fast mode is off. Click to turn on. ' + FAST_COST,
    on: 'Fast mode is on. Click to turn off. ' + FAST_COST,
    paused: 'Fast mode is paused after a rate limit: standard speed until it is back. Click to turn off. ' + FAST_COST,
    checking: 'Fast mode is on, and Claude Code is still checking that it can be used: standard speed until it says. Click to turn off. ' + FAST_COST,
  };

  function syncComposer() {
    const t = cur(), claude = !!t && t.kind === 'claude';
    $composer.className = (t ? t.kind : 'off');
    $input.disabled = !t; $tAdd.disabled = !t; $tModel.disabled = !t; $tMode.disabled = !t; $tMic.disabled = !t;
    $input.placeholder = !t ? 'Open a tab with +' : t.busy || (t.waiting && !t.waiting.offered) ? 'Queue another message…' : claude ? 'Message Claude…' : 'Do anything';
    $input.title = t ? 'Paste an image to attach it' : '';
    $tIde.hidden = !t; $sep.hidden = !t || claude;   // the rule before it is Codex's look
    renderChips();
    $tIde.className = 'tb' + (t && t.ide ? ' on' : ''); $tIde.setAttribute('aria-pressed', String(!!(t && t.ide)));
    $tIde.title = t && t.ide ? 'IDE context is on: the active file and selection are attached to each message. Click to turn off.' : 'IDE context is off. Click to attach the active file and selection to each message.';
    $tModel.classList.toggle('off', !!(t && t.off));   // the session runs another model than the one chosen: the pill names it, marked
    $tSlash.hidden = !claude || !commands.claude.length;
    $tCtx.hidden = !claude; $tCache.hidden = !claude;
    // the fast-mode toggle: there on a model that has fast mode, and wherever fast mode is on, so that it can be
    // turned off; lit while on, half-lit while it waits (fastWaits)
    const fast = fastOn(t), cool = fastWaits(t);
    $tFast.hidden = !(claude && (fast || fastHere(t)));
    $tFast.className = 'tb' + (fast ? ' on' : '') + (cool ? ' cool' : ''); $tFast.setAttribute('aria-pressed', String(fast));
    $tFast.title = !fast ? FAST_HINT.off : !cool ? FAST_HINT.on : t.fastState === 'cooldown' ? FAST_HINT.paused : FAST_HINT.checking;
    if (!t) { syncVoice(); $tModel.querySelector('.m').textContent = ''; $tModel.querySelector('.e').textContent = ''; $tMode.textContent = ''; $send.disabled = true; $send.className = ''; $send.innerHTML = SVG.up; return; }

    const model = t.off ? t.off.label : resolved(t.models, t.model) || (onGatewayTab(t) ? 'default' : claude ? 'Claude' : 'Codex');   // on a gateway whose file names no model, the default has no name to show
    const hasEffort = (t.efforts || []).length > 1, effort = hasEffort ? cap(resolved(t.efforts, t.effort)) : '';
    $tModel.querySelector('.m').textContent = model;
    $tModel.querySelector('.e').textContent = effort;
    $tModel.title = (t.off ? t.off.title + ' ' : t.actualModel ? 'Running ' + t.actualModel + '. ' : '') + (t.backend ? 'Backend: ' + (t.backend === 'api' ? 'API / Bedrock' : t.backend === 'gateway' ? 'LLM gateway' : t.backend === 'apiKey' ? 'an Anthropic API key' : 'subscription') + '. ' : '') + (t.via ? 'Last answered by ' + t.via + '. ' : '')
      + 'Model and effort. Changes apply from the next message.';

    const mode = MODES[t.mode] || [t.mode, ''];
    $tMode.innerHTML = claude ? SVG.bolt : SVG.shield; $tMode.append(el('span', null, mode[0]));
    $tMode.className = 'tb' + (t.mode === 'danger-full-access' || t.mode === 'bypassPermissions' ? ' risk' : '');
    $tMode.title = (claude ? 'Permission mode: ' : 'Sandbox: ') + [mode[1], t.modeNext ? (MODES[t.modeNext] || [t.modeNext])[0] + ' ' + startsNext(t) : ''].filter(Boolean).join('. ') + (claude ? '' : '. Approvals: ' + (t.approvals || 'default'));

    const c = t.context;
    $tCtx.className = 'tb' + (c && c.percent >= 95 ? ' error' : c && c.percent >= 80 ? ' warn' : '');
    $tCtx.querySelector('.fill').setAttribute('stroke-dasharray', ((c ? Math.max(c.percent, c.percent > 0 ? 3 : 0) : 0) / 100 * RING).toFixed(2) + ' ' + RING.toFixed(2));
    $tCtx.title = c ? 'Context ' + c.percent + '% used · ' + fmtTok(c.used) + ' of ' + fmtTok(c.max) + ' tokens' : 'Context usage appears once the session starts';
    tickCache();

    syncVoice();
    $send.disabled = false;
    $send.className = t.busy ? 'stop' : '';
    $send.innerHTML = t.busy ? SVG.stop : SVG.up;
    // only Codex's queue is dropped: a waiting Claude tab's goes back in the box
    $send.title = t.busy ? 'Stop' + (t.queued && t.kind === 'codex' ? ' and drop ' + t.queued + ' queued' : '') : 'Send';
  }

  // the prompt cache stays warm for a fixed time after each answer; a message sent after that re-caches the conversation
  function tickCache() {
    const t = cur(), c = t && t.cache;
    if (!c || $tCache.hidden) return;
    const left = c.since ? c.minutes * 60000 - (Date.now() - c.since) : c.minutes * 60000;
    const cold = !!c.since && left <= 0;
    $tCache.className = 'tb' + (cold ? ' cold' : '');
    $tCache.innerHTML = SVG.clock; $tCache.append(el('span', null, cold ? 'cold' : Math.max(1, Math.ceil(left / 60000)) + 'm'));
    $tCache.title = cold ? 'The prompt cache has expired. The next message re-caches the conversation, which costs more than a cached turn.'
      : c.since ? 'The prompt cache stays warm for ' + Math.max(1, Math.ceil(left / 60000)) + ' more minutes. Messages sent before then are billed at the cached rate.'
      : 'The prompt cache stays warm for ' + c.minutes + ' minutes after each answer.';
  }
  setInterval(tickCache, 20000);

  // ---- dictation. The host records and transcribes; the page shows what is happening and takes the words.
  const voice = new Map();      // sid -> { phase, level, seconds, device, maxSeconds, silent }
  const clock = (sec) => { const n = Math.max(0, Math.floor(sec || 0)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  function syncVoice() {
    const t = cur(), v = (t && voice.get(t.id)) || { phase: 'idle' };
    const rec = v.phase === 'recording', work = v.phase === 'starting' || v.phase === 'transcribing';
    $tMic.className = 'tb' + (rec ? ' rec' : '') + (work ? ' busy' : '') + (rec && v.silent ? ' silent' : '');
    $tMic.setAttribute('aria-pressed', String(rec));
    $tMic.querySelector('.tm').textContent = rec ? clock(v.seconds) : v.phase === 'transcribing' ? '…' : '';
    $tMic.querySelector('.ring').style.transform = 'scale(' + (rec ? (1 + Math.min(1, v.level || 0) * 1.2).toFixed(2) : '1') + ')';
    $tMic.title = rec ? (v.silent ? 'Nothing is being heard from ' + (v.device || 'the microphone') + '. Click to finish, Escape to discard.' : 'Listening on ' + (v.device || 'the microphone') + '. Click to finish, Escape to discard.' + (v.maxSeconds ? ' Stops at ' + clock(v.maxSeconds) + '.' : ''))
      : v.phase === 'transcribing' ? 'Turning speech into text…' : v.phase === 'starting' ? 'Opening the microphone…' : 'Dictate';
    $composer.classList.toggle('listening', rec);
    if (t && rec) $input.placeholder = 'Listening… click the microphone to finish, Escape to discard';
    else if (t && v.phase === 'transcribing') $input.placeholder = 'Turning speech into text…';
  }
  $tMic.addEventListener('click', () => {
    const t = cur(); if (!t) return;
    const v = voice.get(t.id) || { phase: 'idle' };
    if (v.phase === 'recording') vscode.postMessage({ type: 'voiceStop', sid: t.id });
    else if (v.phase === 'idle') vscode.postMessage({ type: 'voiceStart', sid: t.id });
  });
  const dictating = () => { const t = cur(), v = t && voice.get(t.id); return !!v && (v.phase === 'recording' || v.phase === 'starting'); };

  // To be measured the box is at its smallest for a moment, and the transcript has its room. That can take it up from its
  // end, by no doing of the user's (p.at), so it is due there again
  function grow() {
    $input.style.height = 'auto';
    const high = Math.min(180, Math.max(22, $input.scrollHeight)), p = panes.get(active);
    if (p && p.log.scrollTop < p.at) { p.at = p.log.scrollTop; pin(p); }
    $input.style.height = high + 'px';
  }
  // The keyboard to the message box, for what was just put in it; not out of the tab's topic box while the user types in
  // it (editTopic), which would save it half typed: it goes to the message box when that box closes. What came by
  // itself (back) takes it only in a page that has it: he may be typing in another
  function focusInput(back) {
    if (back && !document.hasFocus()) return;
    const p = panes.get(active); if (!(p && p.editing && document.activeElement === p.editing.box)) $input.focus();
  }
  // The keyboard to the message box of a tab that is shown, with nothing put in it; not out of another text box he is
  // typing in, such as a question's answer (all but the message box are inputs). One out of sight doesn't count: another
  // tab's question, or the sessions list's search beneath a tab, which Chrome lets go of only a moment later.
  // Only while the page has VS Code's focus and that is his: a page that was busy gets it late, and he may be writing in a
  // file by then. So each time that it comes the page asks its window whether he is in this tab (the host's stay.js); asked:
  // how many times it has come. On a yes to the last one (his) the box takes the keyboard; until then it waits, however
  // long. An older yes may have waited in a busy page, behind the focus that came since. A click in the page says so by
  // itself, and its window is told. now: at once, on its window's word alone.
  // That focus can come again, some 50 ms later, which takes the keyboard from the box and leaves it on nothing: for a
  // second the page puts it back. So does a click on the page's own words or an empty place in it, which is how he may come
  // to the tab: what he has chosen there stays chosen. row: where the keyboard goes instead while that is there, a row of a
  // list that opens with the tab, looked up each time as the list is drawn again (followList). byClick: only a click of his
  // in the page gives it that any more, as he has left the tab since (leaves).
  let kept = () => $input, keptTill = 0, toTake = null, byClick = false, asked = 0, his = null;
  const askFocus = () => vscode.postMessage({ type: 'frame', focused: asked });
  const free = () => idle() && window.getSelection().isCollapsed;
  function takeKeyboard(row, now, click) {
    byClick = !!click;
    toTake = () => {
      const at = document.activeElement, box = at && at.matches('input') && !at.closest('[hidden]') ? at : $input;
      toTake = null; kept = () => (row && row()) || box; keptTill = Date.now() + 1000;
      kept().focus();
    };
    if (byClick) return;
    if (now || (document.hasFocus() && his === asked)) toTake(); else if (document.hasFocus()) askFocus();
  }
  const regain = () => { if (Date.now() < keptTill && free()) kept().focus(); };
  const isHis = (clicked) => { his = asked; if (toTake && (clicked || !byClick)) toTake(); else regain(); };
  window.addEventListener('focus', () => { slow = !document.hidden && performance.now() - dueAt > LATE_MS; asked += 1; askFocus(); });
  if (document.hasFocus()) { asked = 1; askFocus(); }   // there before its script, which no event tells
  // heard here before a button that keeps its click to itself
  window.addEventListener('click', () => { if (asked && his !== asked) vscode.postMessage({ type: 'frame', clicked: true }); his = asked; }, true);
  document.addEventListener('click', () => { if (!free()) toTake = null; isHis(true); });

  // A tab he comes back to (note 221): on that yes the text box he had last has the keyboard, so that he can type at
  // once; the message box, if that one is gone or out of sight, or if he had a button last, which Enter would press. Not
  // where he has pressed in the chat's text since, or in a card's over the message box (inText, that chat; a text box there
  // is none of it), as Page Up and the arrows scroll it then; a press on a scroll bar leaves the keyboard where it was.
  // Nor when the page was busy as the focus came (slow): he may have gone on to a terminal by then, which VS Code tells
  // no window, and be typing there. A timer shows it: the last one to have run was due (dueAt) long before. A page out of
  // sight has its timers held back, so that says nothing there, nor of the time before it came in sight again. So has one
  // past the window's edge, where VS Code keeps a view of its side bar while another is shown: it isn't hidden, but the
  // browser tells it that it is out of view (inView), and in view again. Either word starts the time anew by a timer at
  // once, which runs after a focus that has waited with it.
  // A tab in sight can have its timers held back too, to one a second, for as long as it is there. So once a timer was
  // late (heldBack), the page's frames are its clock until one is in time, while the page is without the focus. A frame can be
  // drawn ahead of a focus that has waited with it, so it counts as a message that it sends itself comes, for its own time.
  // That he has left the tab for another its window hears, and tells the page, with a number (leftAt). The page says that
  // number once it is without the focus: each focus from before has come by then, and one that comes after it is his.
  const TICK_MS = 100, LATE_MS = 250;
  let lastBox = $input, inText = null, slow = false, dueAt = performance.now(), inView = true, leftAt = 0, heldBack = false, frames = null, drawing = false;
  const comesBack = () => { if (free() && !(inText && inText === active) && !slow) (lastBox.isConnected && !lastBox.closest('[hidden]') ? lastBox : $input).focus({ preventScroll: true }); };
  window.addEventListener('mousedown', (e) => { inText = e.target.closest('.log, .dock') && !e.target.matches('input') ? active : null; setTimeout(() => { if (!idle()) inText = null; }); });
  window.addEventListener('focusin', (e) => { inText = null; if (byClick) toTake = null; lastBox = e.target.matches('input') ? e.target : $input; });
  const tickIn = (ms, then) => { const next = performance.now() + ms; setTimeout(() => { dueAt = Math.max(dueAt, next); if (then) then(); }, ms); };
  const byFrames = () => {
    if (!heldBack || drawing || document.hasFocus()) return;
    drawing = true;
    frames = frames || new MessageChannel();
    requestAnimationFrame(() => {
      const at = performance.now();
      frames.port1.onmessage = () => { drawing = false; dueAt = Math.max(dueAt, at); byFrames(); };
      frames.port2.postMessage(0);
    });
  };
  const tickOn = () => { const next = performance.now() + TICK_MS; tickIn(TICK_MS, () => { heldBack = performance.now() - next > LATE_MS; byFrames(); tickOn(); }); };
  tickOn();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tickIn(0); });
  if (typeof IntersectionObserver === 'function') new IntersectionObserver((told) => {
    for (const { isIntersecting } of told) { if (isIntersecting && !inView) tickIn(0); inView = isIntersecting; }
  }).observe(document.documentElement);
  const lettingGo = () => { if (leftAt) vscode.postMessage({ type: 'frame', away: leftAt }); leftAt = 0; };
  window.addEventListener('blur', lettingGo);
  window.addEventListener('blur', byFrames);
  // What was given to him with the tab as it was shown (takeKeyboard) ends there, but for his own click: he comes back to
  // it as to any other. A box that has the keyboard in a page without the focus would have it as soon as that comes, on no
  // word of the window's
  const leaves = (n) => {
    leftAt = n; byClick = true; keptTill = 0; if (early) early.caret = false;
    if (!document.hasFocus()) { $input.blur(); lettingGo(); }
  };

  function insert(text, back) {
    const a = $input.selectionStart === undefined ? $input.value.length : $input.selectionStart, b = $input.selectionEnd === undefined ? a : $input.selectionEnd;
    const pre = $input.value.slice(0, back ? b : a), gap = pre && !/\\s$/.test(pre) ? ' ' : '';
    $input.value = pre + gap + text + $input.value.slice(b);
    const at = (pre + gap + text).length; try { $input.setSelectionRange(at, at); } catch (_) { /* not focusable yet */ }
    grow(); focusInput(back);
  }

  // Another extension's prompt: at the end of the box, a space after a draft that doesn't end in one, replacing nothing.
  function append(text) {
    const pre = $input.value, gap = pre && !/\\s$/.test(pre) ? ' ' : '';
    $input.value = pre + gap + text;
    const at = $input.value.length; try { $input.setSelectionRange(at, at); } catch (_) { /* not focusable yet */ }
    grow(); focusInput();
  }

  // A line naming something (a Teams message's Ask): alone in an empty box, else on a line of its own after the draft,
  // its trailing space dropped; a box whose last line it is already is left as it is. The host does the same with a
  // tab's waiting text (extension.js, onALine).
  function onALine(box, text) {
    const b = String(box || '').replace(/\\s+$/, ''), t = text.replace(/\\s+$/, '');
    if (!b) return text;
    if (b === t || b.endsWith('\\n' + t)) return box;
    return b + '\\n' + text;
  }
  function line(text, back) {
    $input.value = onALine($input.value, text);
    const at = $input.value.length; try { $input.setSelectionRange(at, at); } catch (_) { /* not focusable yet */ }
    grow(); focusInput(back);
  }

  // Enter always sends: while the agent is working, the message is queued behind the current turn. The button stops.
  // The secret check (note 212) comes first: a message that looks like it holds a password or key waits in the box.
  function send() {
    const t = cur(); if (!t || holds()) return;
    const p = panes.get(active), shots = p ? p.shots : [];
    const text = $input.value; if (!text.trim() && !shots.length && !filesIn(t).length) return;
    closeMenu();
    const mine = secretFor(active);
    if (mine.enabled && p && text && !p.sentAnyway.has(text)) {
      const hits = findSecrets(text, { ignore: mine.ignore });
      const left = hits.filter((h) => !secretCfg.allowed.has(sha256Hex(h.value)));
      if (left.length) { holdSecret(active, text, left); return; }
    }
    dispatch(active, text);
  }
  function dispatch(sid, text) {
    // messages that came back to a page that another window shows, or a box handed over (takeBox), can have more
    // pictures than a message takes: the first of them go, and the others stay for the next
    const p = panes.get(sid), shots = p ? p.shots.slice(0, SHARED || p.handed ? MAX_SHOTS : undefined) : [];
    hideSecret();
    // the chips shown with it, by id: the host takes those, and clears them (note 223). A page that another window
    // shows names each by its path: it can have some that are in no list of the chat's window's (files), and that list
    // may be another one by the time the message is there
    const all = filesIn(tabs.find((x) => x.id === sid)), chips = all.length ? (SHARED ? { paths: all.map((f) => f.path) } : { chips: all.map((f) => f.id) }) : {};
    if (!SHARED) awaitTaken(sid, text, shots);
    vscode.postMessage(Object.assign({ type: 'send', sid, text }, SHARED ? { n: keep(text, shots, all), wantsFront: true } : {}, shots.length ? { images: shots.map((s) => Object.assign({ mime: s.mime, data: s.data }, s.thumb ? { thumb: s.thumb } : {})) } : {}, chips));
    const left = p.shots.length - shots.length;
    $input.value = ''; p.draft = ''; p.shots = p.shots.slice(shots.length); p.handed = left > 0; grow(); renderShots(); renderChips();
    if (left) add(p, 'status', 'A message takes ' + MAX_SHOTS + ' images; ' + left + ' left in the box');
    goToEnd(p);   // what was sent shows there, however far up the transcript was
  }

  // ---- a message nobody takes (Sean, 2026-12-22). The host says 'sent' for each message it takes. A page can outlive
  // its host: when VS Code updates an extension in place it restarts the extension host under the window, and the page
  // stays, posting to nobody. So the box empties at once, as always, but each message waits here for its 'sent'; one
  // still waiting after 5 s comes back to its own tab's box, with every message of that tab still waiting, in order and
  // before what was typed since, and the page says the tab lost its connection. Nothing is sent again by itself. A
  // 'sent' that comes late after all (a host busy for that long) takes its messages out of the box again, their images
  // too, if the box still holds what was put back, and the note goes once every tab's messages put back are taken. The
  // host takes messages in order, so a 'sent' is for the tab's oldest message out: one put back before one waiting.
  // A second put-back in a tab comes after the box was sent again, so what was typed since is what is in the box then.
  // A tab that closes takes its messages with it.
  const TAKEN_WAIT = 5000;
  const waiting = new Map();    // sid -> [{ text, shots, timer }], oldest first
  const putBack = new Map();    // sid -> { text: the box as put back, rest: what was typed since, shots: the images put back, n: messages in it not yet taken }
  const $lost = $('lost');
  function awaitTaken(sid, text, shots) {
    const w = { text, shots: shots.slice() };
    w.timer = setTimeout(() => notTaken(sid), TAKEN_WAIT);
    if (!waiting.has(sid)) waiting.set(sid, []);
    waiting.get(sid).push(w);
  }
  function notTaken(sid) {
    const list = waiting.get(sid), p = panes.get(sid); if (!list || !list.length) return;
    waiting.delete(sid); for (const w of list) clearTimeout(w.timer);
    if (!p) return;
    const shown = sid === active, now = shown ? $input.value : (p.draft || '');
    const texts = list.map((w) => w.text).filter(Boolean), text = texts.concat(now ? [now] : []).join('\\n\\n');
    const was = putBack.get(sid), shots = list.flatMap((w) => w.shots);
    putBack.set(sid, { text, rest: now, shots: [...new Set((was ? was.shots : []).concat(shots))], n: (was ? was.n : 0) + list.length });
    p.shots = shots.concat(p.shots || []);
    if (shown) { $input.value = text; grow(); renderShots(); } else p.draft = text;
    $lost.hidden = false;
  }
  function taken(sid) {
    const back = putBack.get(sid);
    if (back) {
      if (--back.n > 0) return;
      putBack.delete(sid);
      const p = panes.get(sid), shown = sid === active;
      if (p && (shown ? $input.value : p.draft) === back.text) {
        p.shots = (p.shots || []).filter((s) => !back.shots.includes(s));
        if (shown) { $input.value = back.rest; grow(); renderShots(); } else p.draft = back.rest;
      }
      if (!putBack.size) $lost.hidden = true;
      return;
    }
    const list = waiting.get(sid);
    if (list && list.length) { clearTimeout(list.shift().timer); if (!list.length) waiting.delete(sid); }
  }
  /** Tabs that closed: their messages put back go with them, and the note goes once none is left (one still waiting
   *  ends in notTaken, which finds no tab and puts it nowhere). In a page that another window shows the note goes by
   *  that window's word (got). */
  function forgetClosed() {
    for (const sid of [...putBack.keys()]) if (!panes.has(sid)) putBack.delete(sid);
    if (!SHARED && !putBack.size) $lost.hidden = true;
  }

  // ---- the messages of a page in a tab of another window than the chat's (note 225). Each has a number, and the page
  // keeps it until its turn has begun, whatever is drawn anew meanwhile: the chat's window may go before that, or give
  // it back, and its words, its pictures and its files are in the box again. sends has them as they were written, each
  // { n, text, shots, files, got, timer, taken, qid, back }: got is whether the window that shows the page has said
  // that it has it, and timer its clock till then; taken, whether the chat's window has; qid, that of its line in the
  // chat's queue, null before it has had one. back is '' while it is out. In the box, it says who may have it all the
  // same: 'lost', the window that shows the page, which said nothing of it; 'gone', the chat's window, which has gone;
  // 'sure', nobody.
  const PART = '\\n\\n';      // between two messages in the box
  let sends = [], last = ((SHARED && vscode.getState()) || {}).n || 0;   // last: the highest number that the page has sent, or was told of
  let rejoined = null;        // { waits, lines }, from tookOnly till all is told again: lines, those that had one there
  // the files in its box that are in no list of the chat's window's: { name, path, dir }. Those of a message that is
  // back there are that message's own, as its pictures are, so the same file can be among them twice
  let files = [];
  const inBox = () => sends.filter((r) => r.back), inParts = (texts) => texts.filter((x) => x.trim()).join(PART);
  const among = (list) => (f) => list.some((x) => x.path === f.path);
  /** The files in the box of tab t, each once: the page's own, and those in the list of the chat's window, but for the
   *  files of a message on its way, which stay in that list till the message is put together there. */
  function filesIn(t) {
    const out = sends.filter((r) => !r.back && !r.qid).flatMap((r) => r.files), listed = ((t && t.chips) || []).filter((c) => !among(out)(c));
    return [...files.filter((f, i) => !among(listed)(f) && !among(files.slice(0, i))(f)), ...listed];
  }
  /** The connection is gone, and with it that list: the files in the box are the page's own. */
  function ownFiles(t) {
    files = filesIn(t).flatMap((f) => { const has = files.filter((x) => x.path === f.path); return has.length ? has : [{ name: f.name, path: f.path, dir: f.dir }]; });
    t.chips = []; renderChips();
  }
  /** A message goes, with these files: its number. What was back in the box goes in it, as it stands there. */
  function keep(text, shots, list) {
    sends = sends.filter((r) => !r.back); files = []; last++; remember(active);
    sends.push({ n: last, text, shots, files: list.map(({ name, path, dir }) => ({ name, path, dir })), got: false, timer: setTimeout(unheard, TAKEN_WAIT), taken: false, qid: null, back: '' });
    return last;
  }
  function heard(r) { clearTimeout(r.timer); r.timer = 0; }
  function takes(r) { heard(r); r.taken = true; }   // the chat's window has it
  function letGo(r) { heard(r); sends = sends.filter((x) => x !== r); }
  /** The arrow keys' walk through his earlier messages ends: the box has his draft again, for what comes into it. */
  function endWalk(p) { if (p.hist) { $input.value = p.hist.draft; p.hist = null; grow(); } }
  /**
   * The messages that stand in the box, in their order there: { r, from, to }. Each is there as it was written, a part
   * of its own, wherever he has that by now. One that he has changed or taken out is let go of: it is his, with what is
   * beside it, and no word on such a message is to take that away. The longest is looked for first, and none in the
   * words of another: one can read like a part of another.
   */
  function standing() {
    const there = []; let rest = PART + $input.value + PART;
    for (const r of inBox().filter((x) => x.text.trim()).sort((a, b) => b.text.length - a.text.length)) {
      const from = rest.indexOf(PART + r.text + PART), to = from + r.text.length; if (from < 0) { letGo(r); continue; }
      there.push({ r, from, to }); rest = rest.slice(0, from + PART.length) + '\\0'.repeat(r.text.length) + rest.slice(to + PART.length);
    }
    return there.sort((a, b) => a.from - b.from);
  }
  /** Puts words in the box, in place of what is between two places there. The caret, what he has chosen, and the @ of a
   *  list that is open stay where they are in the rest. */
  function swap(from, to, text) {
    const had = $input.value, now = (x) => (x < to ? Math.min(x, from) : x - to + from + text.length), a = now($input.selectionStart), b = now($input.selectionEnd);
    $input.value = had.slice(0, from) + text + had.slice(to); $input.setSelectionRange(a, b); grow();
    if (at) at.start = now(at.start);
  }
  /** Words go into the box as a part of their own: behind the messages that stand there, but before the first of them
   *  that is a later one. Where none stands, before all that he has written. */
  function place(text, isLater = () => false) {
    if (!text.trim()) return;
    const there = standing(), next = there.find((m) => isLater(m.r)), end = there[there.length - 1], from = next ? next.from : 0;
    if (!$input.value.trim()) $input.value = '';
    if (end && !next) swap(end.to, end.to, PART + text); else swap(from, from, $input.value ? text + PART : text);
  }
  /** What comes for the box (put) goes to the end of it, behind the last message there, as if his words alone were in
   *  it. What is for the caret goes where that is, but not into a message, nor in place of one that he has chosen. */
  function behind(put, atCaret) {
    const there = standing(), end = there.length ? there[there.length - 1].to : 0, has = $input.value, a = $input.selectionStart, b = $input.selectionEnd;
    if (!end || (atCaret && !there.some((m) => a < m.to + PART.length && b > m.from - PART.length))) { put(); return; }
    $input.value = has.slice(end + PART.length); put();   // the caret is at the end, as in any box whose words were just set
    $input.value = inParts([has.slice(0, end), $input.value]); grow();
  }
  /** Messages go into the box (into, as back says), and out of it (out), with their pictures and files. */
  function move(into, out, back) {
    if (!into.length && !out.length) return;
    const p = panes.get(active); endWalk(p);
    // the last first, so that the others stay where they were found; and each with the blank lines behind it, or, where
    // nothing comes after it, with those before it
    for (const { r, from, to } of standing().reverse()) if (out.includes(r)) {
      if ($input.value.slice(to).trim()) swap(from, to + PART.length, ''); else swap(Math.max(0, from - PART.length), $input.value.length, '');
    }
    for (const r of out.filter((x) => sends.includes(x))) { r.back = ''; p.shots = p.shots.filter((s) => !r.shots.includes(s)); files = files.filter((f) => !r.files.includes(f)); }
    for (const r of into) {
      place(r.text, (x) => sends.indexOf(x) > sends.indexOf(r)); dropQueued(p, r.qid); heard(r); Object.assign(r, { back, taken: false });
      p.shots.push(...r.shots); files.push(...r.files);
    }
    if (into.length) {   // theirs come first, too
      const first = (list, theirs) => [...theirs.filter((x) => list.includes(x)), ...list.filter((x) => !theirs.includes(x))];
      p.shots = first(p.shots, inBox().flatMap((r) => r.shots)); files = first(files, inBox().flatMap((r) => r.files));
    }
    renderShots(); renderChips();
  }
  /** The window that shows the page has said nothing of a message for that long: as in a tab of the chat's own. */
  function unheard() { move(sends.filter((r) => r.timer), [], 'lost'); $lost.hidden = false; }
  /** It has message n: it was slow, if the message is in the box by now. */
  function got(n) {
    const r = sends.find((x) => x.n === n); $lost.hidden = true;
    if (r) { heard(r); r.got = true; if (r.back === 'lost') move([], [r]); }
  }
  /** The chat's window has taken the messages up to n. Of those in the box it is n alone: one before it was lost on the
   *  way. */
  function tookTo(n) {
    if (n > last) last = n;
    for (const r of sends) if (r.back ? r.n === n : r.n <= n) takes(r);
    move([], inBox().filter((r) => r.taken));
  }
  /**
   * The two windows are connected again, and the chat's had taken the messages up to n before that: those after it
   * never came, and are in the box again. But for one that the window showing the page hadn't got by then: that is
   * still on its way there, and goes over the new connection. So it leaves the box, if it is there, once that window
   * says that it has it. Then the page is told everything again, and knows by that what became of the others (toldAll),
   * but for those that wait to be put together, which have no line yet: waits has their numbers.
   */
  function tookOnly(n, waits = []) {
    rejoined = { waits, lines: new Set() };
    if (n > last) last = n;
    const t = cur(); if (t) ownFiles(t);
    for (const r of sends) if (r.n <= n && r.back !== 'sure') takes(r);
    move(sends.filter((r) => !r.back && !r.taken && r.got), inBox().filter((r) => r.taken), 'sure');
    for (const r of inBox()) r.back = r.got ? 'sure' : 'lost';
  }
  /** Everything was told again. A message with no line there is that window's no more: its turn has begun, or it was
   *  taken back while the page was away, maybe into another box. */
  function toldAll() {
    if (!rejoined) return;
    for (const r of sends) if (r.taken && !rejoined.lines.has(r) && !rejoined.waits.includes(r.n)) letGo(r);
    rejoined = null; renderChips();
  }
  /** The chat's window has gone, and what it had of this page's with it: but for its queue, where the chat waits for an
   *  account. */
  function officeGone() {
    const t = cur(); if (!t) return;
    ownFiles(t);
    for (const r of inBox()) if (r.back === 'lost') r.back = 'gone';
    move(sends.filter((r) => !r.back && !(t.waiting && r.qid)), [], 'gone');
    voice.delete(t.id); syncComposer();
  }
  /**
   * A message's line says who wrote it (by: a page's key, # and the message's number). One of this page's is kept by
   * its line's qid while it is queued; any other's turn has begun. One queued that the page doesn't know was written
   * before its script started again, or goes again by itself, or answers a question (#0): its words are kept.
   */
  function lineOf(m) {
    const at = String(m.by).lastIndexOf('#'), n = Number(String(m.by).slice(at + 1)), waits = !!(m.queued && m.qid);
    if (String(m.by).slice(0, at) !== SHARED.key) return;
    if (n > last) last = n;   // a chat's window that has started again tells no number of before
    let r = sends.find((x) => x.n === n || x.qid === m.qid); if (r && r.back) move([], [r]);
    if (!sends.includes(r)) sends.push(r = { n: n || Infinity, text: m.text, shots: [], files: [], back: '' });   // also where he has changed it in the box: that is his
    takes(r); if (waits) r.qid = m.qid; else letGo(r);
    if (rejoined) rejoined.lines.add(r);
    renderChips();   // a file that it left there is in the box again
  }
  /** What waited in the queue does so no more: its turn has begun, or it was taken back. */
  function outOfQueue(qid) { const r = sends.find((x) => x.qid === qid); if (r) letGo(r); }
  /** Messages are given back, by their numbers: their words come with this. Their pictures only the page has; and their
   *  files are its own till the list of the chat's window has them, as the connection may go before that comes. */
  function givenBack(numbers) {
    const p = panes.get(active), known = () => numbers.map((n) => sends.find((r) => r.n === n)).filter(Boolean);
    move([], known());   // one that is there already: once is enough
    for (const r of known()) { p.shots.push(...r.shots); files.push(...r.files); letGo(r); }
    renderShots(); renderChips();
  }

  // ---- the box handed over, from one page of a chat to another, by the windows that show them (note 225): this one's
  // words, pictures and files, and whether it has the keyboard; and another's words and pictures, which go before what
  // is here. What comes before the page has its tab waits for that
  let early = null;          // { text, shots, caret }: caret, whether the box is to take the keyboard
  const soon = () => (early = early || { text: '', shots: [], caret: false });
  function boxNow() {
    const p = panes.get(active); if (!p) return { ...soon(), files: [] };
    return { text: p.hist ? p.hist.draft : $input.value, shots: p.shots, files: filesIn(cur()).map((f) => f.path), caret: document.hasFocus() && document.activeElement === $input };
  }
  function takeBox({ text, shots }) {
    const p = panes.get(active);
    if (!p) { early = { ...soon(), text: inParts([text, soon().text]), shots: [...shots, ...soon().shots] }; return; }
    endWalk(p); place(text);
    p.shots = [...shots, ...p.shots]; p.handed = true; renderShots();
  }

  // ---- the strip of a page that another window shows (note 225): what that window has to say, and a button of its.
  // It can hold the page: nothing is sent then, and no button works, but typing does, and so do scrolling, and taking a
  // picture or a file out of the box
  let strip = null;           // { text, button: { id, label } or null, held }
  const holds = () => !!strip && strip.held === true;
  function showStrip(s) {
    const $strip = $('strip'), $button = $strip.querySelector('button');
    strip = s; $strip.hidden = !s;
    $strip.querySelector('.say').textContent = s ? s.text : '';
    $button.hidden = !(s && s.button); $button.textContent = s && s.button ? s.button.label : '';
    if (holds()) { closeMenu(); hideSecret(); hidePhaseCard(); for (const p of panes.values()) closeTopic(p, false); }
    hold();
  }
  function hold() {
    document.body.classList.toggle('held', holds());
    for (const n of [$('tools'), $meter, ...[...panes.values()].map((p) => p.dock)]) n.toggleAttribute('inert', holds());
  }
  if (SHARED) {
    $('strip').querySelector('button').addEventListener('click', () => vscode.postMessage({ type: 'frame', did: strip.button.id }));
    document.addEventListener('click', (e) => {
      const b = holds() && e.target.closest('button, .topic');
      if (b && !b.closest('#strip, .jump, #shots, #chips')) e.stopPropagation();
    }, true);
  }

  /** The frame's words: those of the window that shows the page, with it alone. It passes none of them on. */
  function framed(m) {
    if ('giveBox' in m) {
      // the page may be about to go: a message that its window hasn't got yet is in its box for that
      move(sends.filter((r) => r.timer), [], 'lost');
      vscode.postMessage({ type: 'frame', box: { id: m.giveBox, ...boxNow() } });
    }
    if (m.takeBox) takeBox(m.takeBox);
    if (m.caret) { if (cur()) takeKeyboard(null, true); else soon().caret = true; }
    if (m.inFront === asked && document.hasFocus()) { isHis(); comesBack(); }   // the focus the page asked about is his, and still here
    if (m.left) leaves(m.left);
    if (m.got) got(m.got);
    if ('taken' in m) tookOnly(m.taken, m.waits);
    if (m.gone) officeGone();
    if ('strip' in m) showStrip(m.strip);
  }

  // ---- the secret check's strip: how many values it found, and a row for each (its line, its rule, the value as typed,
  // in its line), which selects the value in the box. "Send anyway" lets this text through in this tab; "Not a secret"
  // has the host keep the SHA-256 of each value found (never the value), with its rule, its length and when, so it is let
  // through anywhere until the user takes it back (Agents: Remove Values Marked Not a Secret…) or clears the list. "Off
  // for this repo" has the host turn the check off in the tab's folder's settings, and sends. On or off and the ignore
  // list are each tab's own (its folder's setting, in perTab); the hashes are the page's, for every tab.
  const $secret = $('secret'), $secretSay = $secret.querySelector('.say'), $secretWhy = $secret.querySelector('.why'), $secretFound = $secret.querySelector('.found');
  let secretCfg = { enabled: true, ignore: [], allowed: new Set(), perTab: {} };
  const secretFor = (sid) => (sid && Object.prototype.hasOwnProperty.call(secretCfg.perTab, sid) ? secretCfg.perTab[sid] : secretCfg);
  // the message the strip is about: { sid, text, hits, rows, at: the row chosen, k: which of its places, all: every row shown }
  let held = null;
  const FIRST_ROWS = 5, AROUND = 24, LONG_VALUE = 48;   // rows shown before "N more"; text shown each side of a value; a value longer is cut
  const mark = (h) => { $input.focus(); try { $input.setSelectionRange(h.start, h.end); } catch (_) { /* not focusable */ } reveal(h.start); };
  // A textarea scrolls to its caret when it gains focus, not to a selection it is given (Chrome), and in a long message
  // the value is out of sight. So the box is scrolled here, to the line the value starts on: the height of the text
  // before it, measured in an off-screen copy of the box, as wide as the box's text and in its font.
  function reveal(start) {
    if ($input.scrollHeight <= $input.clientHeight) return;   // all of it is in view
    const cs = getComputedStyle($input), m = document.createElement('textarea');
    for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing', 'lineHeight', 'tabSize', 'textTransform', 'whiteSpace', 'overflowWrap', 'wordBreak', 'paddingTop', 'paddingBottom']) m.style[p] = cs[p];
    const sides = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    Object.assign(m.style, { position: 'absolute', left: '-9999px', top: '0', visibility: 'hidden', height: '0', minHeight: '0', maxHeight: 'none', border: '0', boxSizing: 'content-box', overflow: 'hidden', paddingLeft: '0', paddingRight: '0', width: Math.max(1, $input.clientWidth - sides) + 'px' });
    m.value = $input.value.slice(0, start);
    document.body.appendChild(m);
    const bottom = m.scrollHeight - (parseFloat(cs.paddingBottom) || 0);   // of the line the value starts on
    m.remove();
    const line = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 13) * 1.45;
    $input.scrollTop = Math.max(0, bottom - line / 2 - $input.clientHeight / 2);
  }
  /** The values found, each once, in the order they first appear: { value, rule, name, line, places: its hits }. */
  function secretRows(text, hits) {
    const rows = [], byValue = new Map();
    let line = 1, pos = 0;
    for (const h of hits) {   // in the order they start
      let r = byValue.get(h.value);
      if (!r) {
        for (; pos < h.start; pos++) if (text.charCodeAt(pos) === 10) line++;
        byValue.set(h.value, (r = { value: h.value, rule: h.rule, name: h.name, line, places: [] }));
        rows.push(r);
      }
      r.places.push(h);
    }
    return rows;
  }
  /** A value as its row shows it: on one line, and cut in the middle when it is long. */
  const shortValue = (v) => { const s = v.replace(/\\s+/g, ' '); return s.length > LONG_VALUE ? s.slice(0, 24) + '…' + s.slice(-16) : s; };
  function renderSecretRows() {
    const h = held, text = h.text, oneLine = !text.includes('\\n');
    $secretFound.textContent = '';
    $secretFound.classList.toggle('oneline', oneLine);
    (h.all ? h.rows : h.rows.slice(0, FIRST_ROWS)).forEach((r, i) => {
      const at = r.places[0], from = text.lastIndexOf('\\n', at.start - 1) + 1, nl = text.indexOf('\\n', at.end);
      let before = text.slice(from, at.start), after = text.slice(at.end, nl < 0 ? text.length : nl);
      if (before.length > AROUND) before = '…' + before.slice(-AROUND);
      if (after.length > AROUND) after = after.slice(0, AROUND) + '…';
      const b = el('button', 'hit' + (i === h.at ? ' on' : '')); b.type = 'button'; b.setAttribute('data-act', 'hit'); b.setAttribute('data-i', String(i));
      b.title = r.places.length > 1 ? 'In the message ' + r.places.length + ' times: each click selects the next' : 'Select it in the message';
      const val = el('span', 'val'); val.append(el('span', 'before', before), el('mark', '', shortValue(r.value)), el('span', 'after', after));
      b.append(el('span', 'ln', oneLine ? '' : 'line ' + r.line), el('span', 'rule', r.name), val, el('span', 'n', r.places.length > 1 ? '×' + r.places.length : ''));
      $secretFound.append(b);
    });
    if (!h.all && h.rows.length > FIRST_ROWS) { const m = el('button', 'more', (h.rows.length - FIRST_ROWS) + ' more'); m.type = 'button'; m.setAttribute('data-act', 'more'); $secretFound.append(m); }
  }
  function hideSecret() { held = null; $secret.hidden = true; $secretWhy.hidden = true; $secretWhy.textContent = ''; $secretFound.textContent = ''; }
  function holdSecret(sid, text, hits) {
    const rows = secretRows(text, hits);
    held = { sid, text, hits, rows, at: 0, k: 0, all: false };
    $secretSay.textContent = 'This looks like a password or key: ' + rows.length + (rows.length === 1 ? ' value' : ' values') + ' in this message. It would go to the model and into the session record.';
    $secretWhy.hidden = true; $secretWhy.textContent = '';
    renderSecretRows();
    $secret.hidden = false;
    mark(rows[0].places[0]);
  }
  $secret.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('button'); if (!b || !held) return;
    const h = held, act = b.getAttribute('data-act');
    if (act === 'why') {
      $secretWhy.textContent = '';
      for (const id of new Set(h.hits.map((x) => x.rule))) { const r = RULES.find((x) => x.id === id); if (r) $secretWhy.append(el0('div', r.name + ': ' + r.description)); }
      $secretWhy.hidden = false; return;
    }
    if (act === 'edit') { hideSecret(); mark(h.rows[h.at].places[h.k]); return; }   // the value chosen last stays selected
    if (h.sid !== active || $input.value !== h.text) { hideSecret(); return; }   // the text is not the one the strip is about
    if (act === 'hit') {   // a row: its value, selected in the box; the chosen row again: the value's next place, and round
      const i = Number(b.getAttribute('data-i')), r = h.rows[i]; if (!r) return;
      if (i === h.at) h.k = (h.k + 1) % r.places.length; else { h.at = i; h.k = 0; }
      for (const x of $secretFound.querySelectorAll('.hit')) x.classList.toggle('on', Number(x.getAttribute('data-i')) === h.at);
      mark(r.places[h.k]);
      return;
    }
    if (act === 'more') { h.all = true; renderSecretRows(); return; }
    if (act === 'send') { panes.get(h.sid).sentAnyway.add(h.text); dispatch(h.sid, h.text); return; }
    if (act === 'allow') {   // the hash is worked out here, in plain JavaScript (no crypto.subtle needed): the value never leaves the page this way
      // with its rule and length, which name it in the list of values marked Not a secret (the host's, to remove one from)
      for (const r of h.rows) { const x = sha256Hex(r.value); if (!secretCfg.allowed.has(x)) { secretCfg.allowed.add(x); vscode.postMessage({ type: 'secretAllow', hash: x, rule: r.rule, length: r.value.length }); } }
      dispatch(h.sid, h.text);
      return;
    }
    if (act === 'folderOff') {   // off here at once, so the next message is not held before the host's word comes back
      secretCfg.perTab[h.sid] = { enabled: false, ignore: secretFor(h.sid).ignore };
      vscode.postMessage({ type: 'secretFolderOff', sid: h.sid });
      dispatch(h.sid, h.text);
    }
  });
  $input.addEventListener('input', () => { if (held) hideSecret(); });

  // ---- pasted images. They wait above the message and go with it. A large one is scaled down first, to the size the
  // API keeps; a full-screen capture of a large display is several times that.
  const $shots = $('shots');
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'], MAX_SHOTS = 8, MAX_SIDE = 1568, MAX_CHARS = 5000000, THUMB_SIDE = 320;   // 1568: the most the API keeps; larger is scaled down there anyway, so sending more is only upload
  const parts = (url) => { const at = url.indexOf(','), head = url.slice(5, at); return head.endsWith(';base64') ? { mime: head.slice(0, -7), data: url.slice(at + 1) } : null; };
  function renderShots() {
    const p = panes.get(active), list = p ? p.shots : [];
    $shots.textContent = ''; $shots.hidden = !list.length;
    for (const s of list) {
      const d = el('span', 'shot'); d.title = s.name + (s.width ? ' · ' + s.width + '×' + s.height : '');
      const i = document.createElement('img'); i.alt = s.name; i.src = 'data:' + s.mime + ';base64,' + s.data;
      const x = el('button', 'x', '×'); x.title = 'Remove'; x.type = 'button';
      x.addEventListener('click', (e) => { e.stopPropagation(); p.shots = p.shots.filter((q) => q !== s); renderShots(); $input.focus(); });
      d.append(i, x); $shots.append(d);
    }
  }
  function readImage(file) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onerror = () => resolve(null);
      r.onload = () => { const got = typeof r.result === 'string' ? parts(r.result) : null; resolve(got && got.data ? fit(file, Object.assign(got, { mime: file.type, name: file.name || 'image' })) : null); };
      r.readAsDataURL(file);
    });
  }
  async function fit(file, shot) {
    if (typeof createImageBitmap !== 'function') return shot;
    let bmp; try { bmp = await createImageBitmap(file); } catch (_) { return shot; }
    shot.width = bmp.width; shot.height = bmp.height;
    // a small rendering for the transcript, where the message shows it; the image itself is not kept there
    try { const t = document.createElement('canvas'), tk = Math.min(1, THUMB_SIDE / Math.max(bmp.width, bmp.height)); t.width = Math.max(1, Math.round(bmp.width * tk)); t.height = Math.max(1, Math.round(bmp.height * tk)); const tc = t.getContext('2d'); if (tc) { tc.drawImage(bmp, 0, 0, t.width, t.height); shot.thumb = t.toDataURL('image/jpeg', 0.7); } } catch (_) { /* no thumbnail: the message says how many images */ }
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (k === 1 && shot.data.length <= MAX_CHARS) return shot;
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const ctx = c.getContext('2d'); if (!ctx) return shot;
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    let got = parts(c.toDataURL('image/png'));
    if (!got || got.data.length > MAX_CHARS) got = parts(c.toDataURL('image/jpeg', 0.85));
    return got && got.data ? Object.assign(shot, got, { width: c.width, height: c.height }) : shot;
  }
  async function addShots(sid, files) {
    const p = panes.get(sid); if (!p) return;
    let over = 0, bad = 0;
    for (const f of files) {
      if (p.shots.length >= MAX_SHOTS) { over++; continue; }
      const s = await readImage(f);
      if (!panes.has(sid)) return;                       // the tab was closed while the image was being read
      if (!s || s.data.length > MAX_CHARS) { bad++; continue; }
      if (p.shots.length >= MAX_SHOTS) { over++; continue; }
      p.shots.push(s);
      if (sid === active) renderShots();
    }
    if (bad) add(p, 'status', bad + (bad > 1 ? ' images' : ' image') + ' could not be attached: unreadable, or still over 5 MB after scaling');
    if (over) add(p, 'status', 'A message takes ' + MAX_SHOTS + ' images; ' + over + ' left out');
  }
  // a paste that carries an image attaches it; any other paste is text, as usual
  $input.addEventListener('paste', (e) => {
    const t = cur(), cd = e.clipboardData; if (!t || !cd) return;
    const files = Array.from(cd.items || []).filter((i) => i.kind === 'file' && IMAGE_TYPES.includes(i.type)).map((i) => i.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    addShots(t.id, files);
  });
  // ---- files and folders added to the next message (note 223). The host makes each chip, from its picker, the @ list it
  // answered, a drop's URIs it checked, or another part; the page shows the tab's chips and names them by id, never by
  // path. But a page that another window shows has some of its own beside them (filesIn), and its messages name each by
  // its path (dispatch)
  const $chips = $('chips');
  function renderChips() {
    const t = cur(), list = filesIn(t);
    $chips.textContent = ''; $chips.hidden = !list.length;
    for (const c of list) {
      const d = el('span', 'chip' + (c.dir ? ' dir' : '')); d.title = c.path;
      d.innerHTML = c.dir ? SVG.folder : SVG.file;
      const x = el('button', 'x', '\\u00d7'); x.type = 'button'; x.title = 'Remove';
      x.addEventListener('click', (e) => {
        e.stopPropagation(); if (c.id) vscode.postMessage({ type: 'chipRemove', sid: t.id, id: c.id });
        // in a page that another window shows it goes at once: the chat's window may be gone before its word comes
        if (SHARED) { files = files.filter((f) => f.path !== c.path); t.chips = t.chips.filter((f) => f !== c); renderChips(); }
        $input.focus();
      });
      d.append(el('span', 'nm', c.name), x); $chips.append(d);
    }
  }

  // @ at the start of the box or after a space: the host lists what matches under the tab's folder (or in the folder an
  // absolute path names), each answer numbered so a late one is not drawn; a pick makes the chip and takes the @text away
  let at = null, atSeq = 0;   // the @text being typed: { sid, seq, start }
  function atToken() {
    const v = $input.value, end = $input.selectionStart === undefined || $input.selectionStart === null ? v.length : $input.selectionStart;
    const m = /(^|\\s)@([^\\s@]*)$/.exec(v.slice(0, end));
    return m ? { start: end - m[2].length - 1, q: m[2] } : null;
  }
  function askAt() {
    const t = cur(), tok = t && !dictating() ? atToken() : null;
    if (!tok) { if (at) { at = null; if (menuOwner === 'at') closeMenu(); } return; }
    at = { sid: t.id, seq: ++atSeq, start: tok.start, abs: /^(\\/|~)/.test(tok.q) };
    vscode.postMessage({ type: 'atQuery', sid: t.id, q: tok.q, seq: at.seq });
  }
  function pickAt(x) {
    const a = at; if (!a) return;
    const v = $input.value, end = $input.selectionStart === undefined ? v.length : $input.selectionStart;
    if (v[a.start] === '@' && end >= a.start) { $input.value = v.slice(0, a.start) + v.slice(end); try { $input.setSelectionRange(a.start, a.start); } catch (_) { /* not focusable yet */ } }
    at = null; closeMenu();
    vscode.postMessage({ type: 'atPick', sid: a.sid, key: x.key });
    grow(); $input.focus();
  }
  /** Tab on a folder of an absolute path's list: into it, so its own entries are listed. */
  function intoAt(x) {
    const a = at; if (!a || !a.abs || !x.dir || /\\s/.test(x.name + x.hint)) return false;
    const v = $input.value, end = $input.selectionStart === undefined ? v.length : $input.selectionStart;
    const into = '@' + (x.hint.endsWith('/') ? x.hint : x.hint + '/') + x.name + '/';
    $input.value = v.slice(0, a.start) + into + v.slice(end);
    try { $input.setSelectionRange(a.start + into.length, a.start + into.length); } catch (_) { /* not focusable yet */ }
    askAt(); return true;
  }
  function drawAt(sid, m) {
    if (!at || m.seq !== at.seq || sid !== active || sid !== at.sid) return;   // an answer to an earlier @text, or another tab's
    const items = Array.isArray(m.items) ? m.items : [];
    const box = openMenu('at', $input, (mm) => {
      items.forEach((x, i) => {
        const n = item(x.name + (x.dir ? '/' : ''), { hint: x.hint, pick: () => pickAt(x) });
        n.atItem = x; if (!i) n.classList.add('cur');
        mm.append(n);
      });
      if (!items.length) mm.append(el('div', 'note', 'No file or folder matches.'));
    });
    if (box) box.dataset.typed = '1';
  }
  /** The arrows, Enter and Tab while the @ list is open, from the message box. */
  function atKey(e) {
    if (!menu || menuOwner !== 'at') return false;
    const rows = [...menu.querySelectorAll('.it')], now = rows.findIndex((n) => n.classList.contains('cur'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!rows.length) return true;
      const next = (now + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      rows.forEach((n, i) => n.classList.toggle('cur', i === next)); if (rows[next].scrollIntoView) rows[next].scrollIntoView({ block: 'nearest' });
      return true;
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && rows[now]) {
      if (!(e.key === 'Tab' && intoAt(rows[now].atItem))) pickAt(rows[now].atItem);
      return true;
    }
    return false;
  }

  // a drop on the composer: VS Code's explorer gives file: URIs, vscode-remote: ones in a remote window (hold Shift to drop
  // into a page), which go to the host to check; an image from elsewhere waits above the message as a pasted one; anything else gives no path to the page
  const dropped = (dt) => {
    const types = Array.from((dt && dt.types) || []);
    return types.some((x) => x === 'Files' || /uri-list$/i.test(x) || x === 'ResourceURLs');
  };
  $composer.addEventListener('dragover', (e) => {
    if (!cur() || !dropped(e.dataTransfer)) return;
    e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch (_) { /* read-only here */ }
    $composer.classList.add('dropping');
  });
  $composer.addEventListener('dragleave', () => $composer.classList.remove('dropping'));
  $composer.addEventListener('drop', (e) => {
    $composer.classList.remove('dropping');
    const t = cur(), dt = e.dataTransfer; if (!t || !dropped(dt)) return;
    e.preventDefault();
    let uris = [];
    for (const k of ['text/uri-list', 'application/vnd.code.uri-list']) uris = uris.concat(String(dt.getData(k) || '').split(/\\r?\\n/));
    try { const r = JSON.parse(dt.getData('ResourceURLs') || '[]'); if (Array.isArray(r)) uris = uris.concat(r); } catch (_) { /* not there */ }
    uris = [...new Set(uris.map((u) => String(u).trim()).filter((u) => /^(file|vscode-remote):/i.test(u)))];   // the host takes a remote one of its own remote only
    if (uris.length) { vscode.postMessage({ type: 'drop', sid: t.id, uris }); return; }
    const images = Array.from(dt.files || []).filter((f) => IMAGE_TYPES.includes(f.type));
    if (images.length) { addShots(t.id, images); return; }
    add(panes.get(t.id), 'status', 'Use the paperclip to add files from outside VS Code');
  });

  $send.addEventListener('click', () => { const t = cur(); if (!t) return; if (t.busy) vscode.postMessage({ type: 'stop', sid: active }); else send(); });
  /** The arrow keys walk the tab's earlier messages, as a shell does: up from the first line goes back, down from the last line comes forward, and past the newest the draft returns. */
  function navHistory(dir) {
    const t = cur(), p = t && panes.get(t.id); if (!p || !p.sent.length) return false;
    const pos = $input.selectionStart, v = $input.value;
    if (dir < 0 && v.slice(0, pos).includes('\\n')) return false;
    if (dir > 0 && v.slice(pos).includes('\\n')) return false;
    if (!p.hist) { if (dir > 0) return false; p.hist = { i: p.sent.length, draft: v }; }
    const i = p.hist.i + dir;
    if (i < 0) return true;
    if (i >= p.sent.length) { $input.value = p.hist.draft; p.hist = null; } else { p.hist.i = i; $input.value = p.sent[i]; }
    grow(); $input.setSelectionRange($input.value.length, $input.value.length);
    return true;
  }
  $input.addEventListener('keydown', (e) => {
    if (atKey(e)) { e.preventDefault(); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !menu && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && navHistory(e.key === 'ArrowUp' ? -1 : 1)) { e.preventDefault(); return; }
    if (menu && menuOwner === 'slash' && (e.key === 'Enter' || e.key === 'Tab')) { const first = menu.querySelector('.it:not(.dis)'); if (first) { e.preventDefault(); first.click(); return; } }
    if (e.key === 'Escape' && menu) { e.preventDefault(); closeMenu(); return; }
    if (e.key === 'Escape') { const t = cur(), p = t ? panes.get(t.id) : null; if (p && (p.puOpen || p.ixOpen || p.mxOpen)) { e.preventDefault(); closeOthers(p, null); return; } }
    if (e.key === 'Escape' && dictating()) { e.preventDefault(); vscode.postMessage({ type: 'voiceCancel' }); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  $input.addEventListener('input', () => {
    grow();
    { const t = cur(), p = t && panes.get(t.id); if (p && p.hist) p.hist = null; }   // typing makes the text the draft again
    const t = cur(), m = /^\\/(\\S*)$/.exec($input.value);
    if (t && t.kind === 'claude' && m && commands.claude.length) openSlash(m[1], true);
    else if (menuOwner === 'slash' && menu && menu.dataset.typed) closeMenu();
    askAt();
  });
  $tAdd.addEventListener('click', () => { if (cur()) vscode.postMessage({ type: 'attach', sid: active }); });
  $tIde.addEventListener('click', () => { const t = cur(); if (t) vscode.postMessage({ type: 'setIde', sid: t.id, value: !t.ide }); });
  // the fast-mode toggle (note 212): the other way from how it shows; the host says no to what the tab's model has not
  $tFast.addEventListener('click', () => { const t = cur(); if (t) vscode.postMessage({ type: 'setFast', sid: t.id, value: !fastOn(t) }); });

  // ---- menus: a menu, a submenu beside one of its rows, and a second beside one of the submenu's (the list of profiles:
  // a profile's models, then a model's efforts). Where a menu opens and where a submenu goes beside its row are
  // src/menuPlace.js's, whose source this is
  const MENU = ${JSON.stringify(MENU)};
  const listLeft = ${listLeft.toString()};
  const besideRow = ${besideRow.toString()};
  function closeSubmenu2(focus) {
    if (submenu2) submenu2.remove();
    submenu2 = null;
    if (submenu) submenu.style.visibility = '';   // hidden while the second was drawn in its place (drillIn)
    if (submenu2Parent) { submenu2Parent.setAttribute('aria-expanded', 'false'); if (focus) submenu2Parent.focus(); }
    submenu2Parent = null;
  }
  function closeSubmenu(focus) {
    closeSubmenu2();
    if (submenu) submenu.remove();
    submenu = null; modelsShown = null;
    if (menu) menu.style.visibility = '';
    if (submenuParent) { submenuParent.setAttribute('aria-expanded', 'false'); if (focus) submenuParent.focus(); }
    submenuParent = null;
  }
  function closeMenu(focus) {
    const anchor = menuAnchor;
    closeSubmenu();
    if (menu) menu.remove();
    if (menuAnchor) menuAnchor.setAttribute('aria-expanded', 'false');
    menu = null; menuOwner = null; menuAnchor = null; renaming = null; form = null;   // a name being typed goes with its list, unsaved
    drag = null; moving = 0; moveFailed = null;   // and a drag in it; the host's answers to its moves come to nothing
    // the focus back to the anchor; #nt-anchor can't take it: what had it before, while that is still in the page, else
    // the message box
    if (focus && anchor) (anchor.id !== 'nt-anchor' ? anchor : ntBefore && ntBefore !== document.body && document.contains(ntBefore) ? ntBefore : $input).focus();
  }
  function openMenu(owner, anchor, fill) {
    if (menu && menuOwner === owner && !menu.dataset.typed) { closeMenu(); return null; }
    closeMenu();
    menu = el('div', 'pop'); menu.id = 'menu'; menu.setAttribute('role', 'menu'); menuOwner = owner; menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    const t = cur(); if (t) menu.style.setProperty('--accent', t.kind === 'claude' ? '#D97757' : '#10a37f');
    fill(menu);
    document.body.append(menu);
    menu.addEventListener('scroll', () => closeSubmenu());
    const r = anchor.getBoundingClientRect(), up = r.top > window.innerHeight / 2;
    menu.style.maxHeight = Math.max(120, (up ? r.top : window.innerHeight - r.bottom) - 12) + 'px';
    if (up) menu.style.bottom = (window.innerHeight - r.top + 4) + 'px'; else menu.style.top = (r.bottom + 4) + 'px';
    // a menu some of whose rows open a submenu (›) opens where one has room beside it, in a view wide enough for the two
    menu.style.left = listLeft({ anchor: r.left, width: menu.offsetWidth, view: window.innerWidth, sub: !!menu.querySelector('.has-sub') }) + 'px';
    return menu;
  }
  /**
   * The submenu of a row (anchor): beside the menu, or, for a row of the submenu, the second one beside that, on past it,
   * so that the menu stays in sight. Where, besideRow says: at its own width, or as wide as the room there (tight). Where
   * there is none for it (the sidebar), in its list's place (drillIn); a mouse passing over the row (hover) opens none
   * there, as it would cover the list under the mouse (Sean, 2026-12-10: "the drill down menu overlaps and it becomes
   * really not usable"). With again, the same submenu drawn anew, with what the host has sent since (followList), which
   * fill is told.
   */
  function openSubmenu(anchor, fill, takeFocus, again, hover) {
    const second = !!anchor.closest('#submenu');
    if (second) closeSubmenu2(); else closeSubmenu();
    const box = el('div', 'pop sub'); box.id = second ? 'submenu2' : 'submenu'; box.setAttribute('role', 'menu');
    if (second) { submenu2 = box; submenu2Parent = anchor; } else { submenu = box; submenuParent = anchor; box.addEventListener('scroll', () => closeSubmenu2()); }
    anchor.setAttribute('aria-expanded', 'true');
    if (menu) box.style.setProperty('--accent', menu.style.getPropertyValue('--accent'));
    fill(box, !!again); document.body.append(box);
    const r = anchor.getBoundingClientRect(), leftEdge = (n) => n.getBoundingClientRect().left;
    const away = !second ? undefined : leftEdge(submenu) < leftEdge(menu) ? 'left' : 'right';   // the side of the menu the submenu is on
    const at = besideRow({ left: r.left, right: r.right, width: box.offsetWidth, view: window.innerWidth, away });
    if (at) placeSub(box, at.left, at.width, r.top);
    else if (hover) { if (second) closeSubmenu2(); else closeSubmenu(); return null; }
    else drillIn(box, anchor, second);
    const first = box.querySelector('.it:not(.dis):not(.back)');
    if (takeFocus && first) first.focus();
    return box;
  }
  /**
   * A submenu, at left and as wide as width (null: its own), its top at top, or up from there where it would go past the
   * window's end.
   */
  function placeSub(box, left, width, top) {
    if (width !== null) { box.classList.add('tight'); box.style.width = width + 'px'; }   // its height is read after: narrower, it is higher
    box.style.left = left + 'px';
    box.style.top = Math.max(8, Math.min(top, window.innerHeight - box.offsetHeight - 8)) + 'px';
  }
  /**
   * A submenu with no room beside its list, drawn in the list's place, the list hidden until it closes (closeSubmenu,
   * closeSubmenu2), and its first row the way back, named for the row it opened from. At least as wide as the list, growing
   * away from where that opened; or just as wide, for a list that is itself beside another, which stays in sight.
   */
  function drillIn(box, anchor, second) {
    const list = anchor.closest('.pop'), lr = list.getBoundingClientRect(), close = second ? closeSubmenu2 : closeSubmenu;
    const back = el('div', 'it back'), from = anchor.querySelector('.l');
    back.setAttribute('role', 'menuitem'); back.setAttribute('aria-label', 'Back'); back.title = 'Back'; back.tabIndex = 0;
    back.append(el('span', 'ck', '‹'), el('span', 'l', from ? from.textContent : ''), el('span', 'hint', ''));
    back.addEventListener('click', (e) => { e.stopPropagation(); close(true); });
    back.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) { e.preventDefault(); e.stopPropagation(); moveMenuItem(back, e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    });
    box.classList.add('drill'); box.prepend(back);
    if (second && !list.classList.contains('drill')) placeSub(box, lr.left, lr.width, lr.top);
    else {
      box.style.minWidth = lr.width + 'px';
      box.style.left = Math.max(8, Math.min(lr.left, window.innerWidth - box.offsetWidth - 8)) + 'px';
      if (list.style.bottom) { box.style.bottom = (window.innerHeight - lr.bottom) + 'px'; box.style.maxHeight = Math.max(120, lr.bottom - 8) + 'px'; }
      else { box.style.top = lr.top + 'px'; box.style.maxHeight = Math.max(120, window.innerHeight - lr.top - 8) + 'px'; }
    }
    list.style.visibility = 'hidden';
  }
  function moveMenuItem(n, by) {
    // the rows that take the focus: those that can be picked, and a profile's a turn disables, which can still be renamed;
    // and the "+" list's name box, above its rows, and those of another window (windowItems); with every session in its
    // place (showAll), its search box and theirs
    const box = n.closest('.pop'), every = n.closest('.allbox'), rows = every ? [...every.querySelectorAll('.find, .it')].filter((r) => !r.hidden) : box ? [...box.querySelectorAll(':scope > .it, :scope > .win > .it, :scope > .newname')].filter((r) => r.tabIndex >= 0) : [];
    const at = rows.indexOf(n); if (at < 0 || !rows.length) return;
    rows[(at + by + rows.length) % rows.length].focus();
  }
  function item(label, o) {
    const n = el('div', 'it' + (o.checked ? ' on' : '') + (o.disabled ? ' dis' : '')); n.setAttribute('role', o.radio ? 'menuitemradio' : 'menuitem');
    n.tabIndex = o.disabled ? -1 : 0;
    if (o.title) n.title = o.title;   // all of a label the row's width cuts (the list of profiles)
    if (o.disabled) n.setAttribute('aria-disabled', 'true');
    if (o.radio) n.setAttribute('aria-checked', String(!!o.checked));
    n.append(el('span', 'ck', o.checked ? '✓' : ''));
    if (o.mark !== undefined) { const mk = el('span', 'mk'); if (o.mark) mk.append(o.mark); n.append(mk); }   // the list of profiles: each row's mark
    n.append(el('span', 'l', label), el('span', 'hint', o.hint || ''));
    if (o.submenu) {
      n.classList.add('has-sub'); n.setAttribute('aria-haspopup', 'menu'); n.setAttribute('aria-expanded', 'false');
      const more = el('span', 'chev', '›'); n.append(more);
      const show = (focus, hover) => { if (!o.disabled && !(drag && drag.on)) openSubmenu(n, o.submenu, focus, false, hover); };   // none as a row is dragged
      n.addEventListener('mouseenter', () => show(false, true));
      more.addEventListener('click', (e) => { e.stopPropagation(); show(true); });
      n.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); show(true); } });
    } else n.addEventListener('mouseenter', () => { if (n.closest('#menu')) closeSubmenu(); else if (n.closest('#submenu')) closeSubmenu2(); });
    if (o.desc) n.append(el('span', 'd', o.desc));
    // a click in a row: its pick, but for a disabled row, or one whose name is being typed (renamable); either way the
    // click stays in the list
    n.addEventListener('click', (e) => { e.stopPropagation(); if (o.disabled || n.classList.contains('editing') || n.classList.contains('asking')) return; if (!o.stay) closeMenu(); o.pick(); });
    n.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) { e.preventDefault(); e.stopPropagation(); moveMenuItem(n, e.key === 'ArrowDown' ? 1 : -1); }   // with Alt, a profile's row moves (movable)
      else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && n.closest('#submenu2')) { e.preventDefault(); e.stopPropagation(); closeSubmenu2(true); }
      else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && n.closest('#submenu')) { e.preventDefault(); e.stopPropagation(); closeSubmenu(true); }
      else if ((e.key === 'Enter' || e.key === ' ') && !o.disabled) { e.preventDefault(); e.stopPropagation(); n.click(); }
    });
    return n;
  }
  const norm = (list) => (list || []).map((x) => (typeof x === 'string' ? { value: x, label: x } : x));

  /**
   * What a model's › opens, in the list of profiles, the "+" list and the model pill's: its efforts by name, each picked
   * with go(effort). With own, the list is a tab's own (the pill's): its rows are radios, the one the tab is on ticked
   * (own.effort; null on another model). Null for a model with no effort to pick.
   */
  function effortList(o, go, own) {
    const efforts = norm(o.efforts).filter((e) => e.value);
    if (!efforts.length) return null;
    return (em) => {
      em.append(el('div', 'h', o.label + ' effort'));
      em.append(el('div', 'note', 'Click the model itself for ' + (o.defaultEffort ? 'its default, ' + cap(String(o.defaultEffort)) + '.' : 'the model\\'s default.')));
      for (const e of efforts) em.append(item(cap(String(e.label)), { radio: !!own, checked: !!own && own.effort === e.value, pick: () => go(e.value) }));
    };
  }
  // The model pill's list (note 212): the tab's models, its own ticked, each with › to its own efforts, drawn as the list
  // of profiles draws a profile's models (effortList). A pick is one message, setChoice: a model at its default effort,
  // or at the effort picked. Fast mode is no part of the list: its toggle is beside the pill (Sean, 2026-12-22: "take
  // out from the model choice menu"), and a pick leaves it as it is
  $tModel.addEventListener('click', (e) => {
    e.stopPropagation(); const t = cur(); if (!t) return;
    openMenu('model', $tModel, (m) => {
      const rows = norm(t.models).map((o) => {
        const mine = o.value === (t.model || '');
        const go = (effort) => vscode.postMessage({ type: 'setChoice', sid: t.id, model: o.value, effort });
        const sub = effortList(o, go, { effort: mine ? t.effort : null });
        return { o, sub, row: item(o.label, { radio: true, checked: mine, desc: o.title && o.value ? o.title : '', submenu: sub, pick: () => go('') }) };
      });
      m.append(el('div', 'h', 'Model'));
      if (rows.some((r) => r.sub)) m.append(el('div', 'note', 'Click a model for its default effort, or › for a specific effort.'));
      let group = '';
      for (const { o, row } of rows) {
        if (o.group && o.group !== group) { group = o.group; m.append(el('div', 'g', group)); }   // the gateway's list, by family
        m.append(row);
      }
    });
  });
  $tMode.addEventListener('click', (e) => {
    e.stopPropagation(); const t = cur(); if (!t) return;
    openMenu('mode', $tMode, (m) => {
      const lock = false;
      m.append(el('div', 'h', t.kind === 'claude' ? 'Permission mode' : 'Sandbox'));
      for (const v of (t.modes || [])) { const d = MODES[v] || [v, '']; m.append(item(d[0], { radio: true, checked: v === (t.modeNext || t.mode), disabled: lock, desc: d[1] + (v === t.modeNext ? '. ' + cap(startsNext(t)) : ''), pick: () => vscode.postMessage({ type: 'setMode', sid: t.id, value: v }) })); }
      if (t.kind === 'claude') { m.append(el('div', 'msep')); m.append(item('Permissions…', { desc: 'What this tab may do without asking, and why', pick: () => vscode.postMessage({ type: 'openPermissions', sid: t.id }) })); }   // a way in, not a mode (note 710)
      if (t.kind === 'codex') m.append(el('div', 'note', 'Approvals: ' + (t.approvals || 'default') + '. Set with agents.codex.approvalPolicy.'));
    });
  });
  /**
   * A command that he picks in the list goes into the box in place of what he has typed of it (typed, with its /),
   * wherever that is by now: a message that came back stands before it. With nothing typed, as the list opened by its
   * button, it goes ahead of his own words, and is in place of them where they are the start of a command alone.
   */
  function putCommand(name, typed) {
    const text = '/' + name + ' ', from = typed ? (' ' + $input.value + ' ').replace(/\\s/g, ' ').lastIndexOf(' ' + typed + ' ') : -1, to = from + typed.length;
    if (from < 0) { behind(() => { $input.value = text + $input.value.replace(/^\\/\\S*$/, ''); }); grow(); }
    else { swap(from, $input.value[to] === ' ' ? to + 1 : to, text); $input.setSelectionRange(from + text.length, from + text.length); }
    $input.focus();
  }
  function openSlash(filter, typed) {
    const t = cur(); if (!t) return;
    const was = menu && menuOwner === 'slash' ? menu.querySelector('.filter') : null;
    if (was && typed) { was.value = filter; was.dispatchEvent(new Event('input')); return; }
    const m = openMenu('slash', $tSlash, (mm) => {
      const f = el('input', 'filter'); f.type = 'text'; f.placeholder = 'Filter commands'; f.value = filter || ''; f.hidden = !!typed;
      const list = el('div', 'list');
      const draw = () => {
        list.textContent = '';
        const q = f.value.trim().toLowerCase();
        // a short filter matches names only: one or two letters appear in almost every description
        const hits = commands[t.kind].filter((c) => !q || c.name.toLowerCase().includes(q) || (q.length >= 3 && c.description.toLowerCase().includes(q)))
          .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)));
        for (const c of hits.slice(0, 60)) list.append(item('/' + c.name, { hint: c.hint, desc: c.description, pick: () => putCommand(c.name, typed ? '/' + f.value : '') }));
        if (!hits.length) list.append(el('div', 'note', 'No command matches.'));
      };
      f.addEventListener('input', draw);
      f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const first = list.querySelector('.it'); if (first) first.click(); } else if (e.key === 'Escape') { closeMenu(); $input.focus(); } });
      f.addEventListener('click', (e) => e.stopPropagation());
      mm.append(f, list); draw();
    });
    if (m && typed) m.dataset.typed = '1'; else if (m) m.querySelector('.filter').focus();
  }
  $tSlash.addEventListener('click', (e) => { e.stopPropagation(); openSlash('', false); });

  // the tab strip's "+" opens the list of profiles (newTabMenu) under itself; with no tab, the + in the view's title bar
  // opens it at the top right, the host asking (openNewTab) as for the editor tab's + (Sean, 2026-12-12)
  $add.addEventListener('click', (e) => { e.stopPropagation(); openNewTabMenu($add); });
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (submenu2) closeSubmenu2(true); else if (submenu) closeSubmenu(true); else if (allBox()) leaveAll(); else if (form) backToList('+newgroup'); else if (menu) closeMenu(true); else if (dictating() && e.target !== $input) vscode.postMessage({ type: 'voiceCancel' }); });
  window.addEventListener('resize', () => closeSubmenu());
  // from the keyboard, Enter or Space: the list, its name box focused
  $add.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    openNewTabMenu($add);
  });

  // ---- the line under an answer: ⑂ forks the tab up to it, ⧉ copies the answer (note 221)
  /** Whether a line's ⑂ is offered: only on a Claude tab still in the session the line is from. */
  const forkable = (sid, session) => { const t = tabs.find((x) => x.id === sid); return !!t && t.kind === 'claude' && !!session && t.session === session; };
  /**
   * ⑂'s name for the copy, asked in place (Sean, 2026-12-21: "the fork icon at the end of chat, when clicked can we show
   * the option of deciding the session name in place?"), on an answer's line and on a past session's row alike: a box
   * before the button, holding the name the host would give ("<title> (fork)"), chosen to type over. Enter forks with
   * what is typed, trimmed: '' leaves the name to the host. Escape, or a click elsewhere, forks nothing (my call: a stray
   * click starts no copy, unlike the topic's box, which saves on one). Its keys and clicks are its own: not the page's, nor
   * the row's open.
   */
  function askForkName(button, name, go) {
    const at = button.parentNode; if (!at) return;
    const open = at.querySelector('input.forkname'); if (open) { open.focus(); return; }
    const box = el('input', 'forkname');
    box.type = 'text'; box.value = name; box.maxLength = TYPED; box.spellcheck = false;
    box.setAttribute('aria-label', 'Name of the copy'); box.title = "The new tab's name. Enter forks; Escape cancels.";
    let done = false;
    const close = (send) => { if (done) return; done = true; const v = box.value.trim(); box.remove(); if (send) go(v); };
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); close(true); } else if (e.key === 'Escape') { e.preventDefault(); close(false); }
    });
    box.addEventListener('click', (e) => e.stopPropagation());
    box.addEventListener('blur', () => close(false));
    at.insertBefore(box, button);
    box.focus(); box.select();
  }
  function syncForks(sid) {
    const p = panes.get(sid); if (!p) return;
    for (const b of p.log.querySelectorAll('.acts .fork')) { const off = !forkable(sid, b.forkSession); if (b.hidden !== off) { b.hidden = off; pin(p); } }   // its line is higher with it
  }
  /** The icons for a line: copy when there is an answer, fork when the turn's last message is known. None: null. */
  function lineActs(sid, p, m) {
    const text = p.answer; p.answer = '';
    if (!text && !m.at) return null;
    const acts = el('span', 'acts');
    if (m.at) {
      const b = el('button', 'ln fork'); b.type = 'button'; b.title = 'Fork from here'; b.setAttribute('aria-label', 'Fork from here'); b.innerHTML = SVG.fork;
      b.forkAt = m.at; b.forkSession = m.session || ''; b.hidden = !forkable(sid, b.forkSession);
      b.addEventListener('click', (e) => {
        e.stopPropagation(); if (b.disabled) return;
        const t = tabs.find((x) => x.id === sid);
        askForkName(b, ((t && t.title) || '') + ' (fork)', (title) => { b.disabled = true; vscode.postMessage({ type: 'forkAt', sid, session: b.forkSession, at: b.forkAt, title }); });
      });
      acts.append(b);
    }
    if (text) {
      const b = el('button', 'ln copy'); b.type = 'button'; b.title = 'Copy'; b.setAttribute('aria-label', 'Copy'); b.innerHTML = SVG.copy;
      // "copied" for 1.2 s, to a screen reader too
      b.addEventListener('click', (e) => { e.stopPropagation(); vscode.postMessage({ type: 'copy', text }); b.textContent = 'copied'; b.setAttribute('aria-label', 'copied'); b.classList.add('done'); setTimeout(() => { b.innerHTML = SVG.copy; b.setAttribute('aria-label', 'Copy'); b.classList.remove('done'); }, 1200); });
      acts.append(b);
    }
    return acts;
  }

  // ---- transcript events
  function onEvent(sid, m) {
    const p = panes.get(sid); if (!p) return;
    // what it is doing now, for the line at the foot of the transcript
    const doing = { delta: 'Writing', text: 'Working', thinking: 'Thinking', tool_result: 'Working', user: 'Working' }[m.kind];
    if (doing) p.doing = doing; else if ((m.kind === 'tool_start' || m.kind === 'tool_use') && !m.update) p.doing = m.name === 'web_search' ? 'Searching the web' : 'Running ' + m.name;
    else if (m.kind === 'subagent' && m.state === 'waiting') p.doing = 'Waiting for sub-agents';
    if (m.kind === 'clear') p.doing = '';
    if (m.kind === 'voice') { if (m.phase === 'idle') voice.delete(sid); else voice.set(sid, m); if (sid === active) syncComposer(); return; }
    p.holdTopic = m.kind === 'user' || m.kind === 'dequeued';   // the topic stays off the end under a message just shown, or just taken up from the queue (placeTopic)
    if (SHARED && ['clear', 'fill', 'insert', 'append', 'line'].includes(m.kind)) endWalk(p);
    switch (m.kind) {
      case 'user': {
        // a new turn's message: its answer is still to come. Not a queued one, nor one taken up from the queue since (a
        // replay has it, marked, where it was queued: before the line of the turn it waited on)
        endLive(p); p.tldr = null;   // a TL;DR drawn before a message of his stays (note 630)
        if (!m.queued && !m.dequeued) p.answer = ''; if (m.text) p.sent.push(m.text);
        // one waiting its turn keeps the transcript's end (see add): a queued one the host can tell us about when it
        // starts (by its qid), or, in a replay, one taken up since, till the line of the last turn that ended while it
        // waited. The host says how many did; unsaid, one for each that waits here. None did where the turn that ran
        // took it up, so it stays where it was sent, as does a queued one with no id, which could not be let through
        const ends = !m.dequeued ? 0 : m.ends === undefined ? p.tail.length + 1 : m.ends, waits = (m.queued && m.qid) || ends;
        const d = waits ? atTail(p, 'user' + (m.queued ? ' queued' : '')) : add(p, 'user' + (m.queued ? ' queued' : ''), '');
        d.ends = ends;
        const thumbs = Array.isArray(m.thumbs) ? m.thumbs.filter((t) => typeof t === 'string' && /^data:image\\/(png|jpeg|webp);base64,/.test(t)) : [];
        const unseen = (m.images || 0) - thumbs.length;    // images with no thumbnail are counted instead
        const tags = [m.queued ? 'queued' : '', unseen > 0 ? unseen + (unseen > 1 ? ' images' : ' image') : '', m.tag || ''].filter(Boolean);
        // a queued message can be taken back until its turn starts: × drops it (its words stay in the arrow-up history of
        // the box), ✎ takes it back into the box, after whatever is there, to be changed and sent again. Either asks the
        // host once; both wait for its answer. What ✎ asked for is the pane's, as a replay in between draws this anew
        if (m.queued && m.qid) {
          const x = el('button', 'unq', '\u00d7'); x.type = 'button'; x.title = 'Remove from the queue. Its words stay in the message box\\'s history: press the up arrow there to get them back.';
          const ed = m.text ? el('button', 'unq edit', '\u270e') : null;
          if (ed) { ed.type = 'button'; ed.title = 'Edit: take it out of the queue and put its words back in the message box, after anything already there.'; }
          const ask = (back) => (e) => { e.stopPropagation(); x.disabled = true; if (ed) ed.disabled = true; p.edits.set(m.qid, back); vscode.postMessage({ type: 'unqueue', sid, qid: m.qid }); };
          x.addEventListener('click', ask(''));
          if (ed) ed.addEventListener('click', ask(m.text));
          d.append(x); if (ed) d.append(ed); p.queued[m.qid] = d;
        }
        if (tags.length) {
          const t = el('span', 'tag', tags.join(' · '));
          // the file list sent with it (note 241, step 4): the tag says how many, its tooltip names them
          if (Array.isArray(m.files) && m.files.length) t.title = 'Files found by searching this message by meaning, sent with it:\\n' + m.files.join('\\n');
          d.append(t);
        }
        if (thumbs.length) { const row = el('div', 'pics'); for (const t of thumbs) { const i = document.createElement('img'); i.src = t; i.alt = 'pasted image'; i.title = 'Click to see it larger'; i.addEventListener('click', () => { i.classList.toggle('big'); i.title = i.classList.contains('big') ? 'Click to shrink it' : 'Click to see it larger'; }); row.append(i); } d.append(row); }
        d.promptText = m.text || ''; d.append(linkified(m.text)); fileMarks.mark(sid, d); ticketed(d);
        if (SHARED) lineOf(m);
        break; }
      // a TL;DR made ahead, which Ask drew (note 630): his message "TL;DR", with what was read as its tag (as
      // attached files are named), and the lines as its answer, as plain text. One drawn and not sent yet (p.tldr)
      // gives way to it. It is no message of his: nothing for the box's history, no turn's work, no answer to copy
      case 'tldr': {
        if (p.tldr) for (const n of p.tldr) n.remove();
        const u = add(p, 'user', ''); if (m.label) u.append(el('span', 'tag', String(m.label))); u.append('TL;DR'); u.promptText = 'TL;DR';
        const a = add(p, 'assistant', ''); for (const l of Array.isArray(m.lines) ? m.lines : []) a.append(el('div', null, String(l)));
        p.tldr = [u, a]; break; }
      case 'delta': if (!p.live) p.live = add(p, 'assistant md live', ''); news(p); p.liveText += m.text; p.live.textContent = ''; p.live.append(drawn(p.liveText)); copyable(p.live); ticketed(p.live); break;
      case 'text': { endLive(p); if (!m.sub) p.answer = m.text; const d = add(p, 'assistant md', ''); d.append(drawn(m.text)); copyable(d); fileMarks.mark(sid, d); ticketed(d); break; }
      case 'thinking': endLive(p); add(p, 'thinking', m.text.length > 400 ? m.text.slice(0, 400) + '…' : m.text); break;
      case 'tool_use': { endLive(p); if (m.name === 'AskUserQuestion' && m.input && Array.isArray(m.input.questions)) { answered(add(p, 'ask done', ''), m.input.questions, null); break; }   // the question itself follows, or its answers did
        // a call said again once it is known in full (a Codex web search, on completing) is drawn again in its own place
        const tv = toolView(m.name, m.input), was = m.update && m.id ? p.tools[m.id] : null, d = was || add(p, 'tool', '');
        if (was) d.textContent = '';
        d.append(el('span', 'name', tv.title + (m.status ? ' · ' + m.status : '')), el('div', 'in' + (tv.mono ? ' mono' : ''), tv.body), copyButton(() => (tv.copy !== undefined ? tv.copy : commandOf(m.input)))); if (m.id) p.tools[m.id] = d; d.file = !!tv.file; break; }
      case 'tool_result': {
        const d = add(p, 'toolres' + (m.isError ? ' err' : ''), (m.text || '(no output)') + (m.truncated ? '\\n…' : ''));
        const a = p.tools[m.id]; if (a && a.nextSibling !== d) a.after(d);
        if (a && a.file && !m.isError) fileMarks.whole(sid, a.querySelector('.in'));   // now, not at the call: a file it writes was not there yet
        if ((m.text || '').split('\\n').length > 8) d.classList.add('more'); else p.fresh.push(d);   // cut by its box, or to be measured (toEnd)
        d.addEventListener('click', () => { if (d.classList.contains('more') && !String(window.getSelection && window.getSelection()).length) d.classList.toggle('open'); });
        break;
      }
      case 'permission': {
        endLive(p); const d = add(p, 'perm', ''); const pv = permView(m.tool, m.input); const head = el('div'); head.append(el('b', null, 'Allow '), el('span', null, pv.title), '?');
        const why = typeof m.reason === 'string' && m.reason ? el('div', 'reason', m.reason) : null;   // why a hook or a safety check asked, as text
        const btns = el('div', 'btns');
        const close = (text) => { p.cards.delete(m.id); d.className = 'msg status'; d.textContent = text; undock(p, d); syncWork(sid); };
        for (const [dec, label, cls] of [['allow', 'Allow', 'primary'], ['always', 'Always', ''], ['deny', 'Deny', '']]) {
          if (dec === 'always' && !m.hasSuggestions) continue;
          const b = el('button', cls, label);
          b.addEventListener('click', () => { vscode.postMessage({ type: 'permission', sid, id: m.id, decision: dec }); close(m.tool + ': ' + dec); });
          btns.append(b);
        }
        p.cards.set(m.id, () => close(m.tool + ': taken back'));   // see 'taken_back'
        p.settles.set(m.id, (done) => close(done.text));           // see 'settled'
        // in the dock, the card shows wherever the transcript is: the transcript stays where the reader is (see dockIt)
        d.append(head, ...(why ? [why] : []), ...pv.body, btns); dockIt(p, d); break; }
      case 'question': { endLive(p); const d = add(p, 'ask', ''); asking(d, m, sid, p); d.async = !!m.async; dockIt(p, d); break; }
      case 'answered': { endLive(p); answered(add(p, 'ask done', ''), m.questions, m.answers === null ? null : m.answers || {}, m.where); break; }   // null: asked in an earlier session, answered or not by what followed
      // a card nothing waits for any more (Claude Code took it back, its turn stopped while the card was open; or the
      // tab restarted, letting go of the process that asked it): settled where it stands, nothing sent
      case 'taken_back': { const settle = p.cards.get(m.id); if (settle) settle(); break; }
      // the answer that counted, given here or in another window (note 225): the card closes and says so. One answered
      // here is closed already, and is set right where another answer came first
      case 'settled': { const settle = p.settles.get(m.id); p.settles.delete(m.id); if (settle) settle(m); break; }
      case 'subagent': {
        const say = { started: 'started', tasked: 'given a follow-up task', reported: 'reported', finished: 'finished its task', interrupted: 'interrupted' }[m.state];
        if (say && m.name) {
          const d = add(p, 'status sub', ''); d.append(el('span', 'who', m.name), ' ' + say);
          // its end says what its own thread file did: the model that answered it, and what its turns cost
          if (m.info && m.info.model) { d.append(' · ' + subModel(m.info) + ' · ' + subTokens(m.info)); if (m.info.nickname) d.title = m.info.nickname; }
        }
        break; }
      case 'result': { endLive(p); const u = m.usage || {};
        // through a gateway, which model answered: a turn is several requests, and a routed name may send each anywhere
        const via = Array.isArray(m.via) && m.via.length ? ' · via ' + m.via.map((v) => (v.short || v.model) + (v.n > 1 ? ' ×' + v.n : '')).join(', ') : '';
        // off the gateway, which models answered, when one is not the model the tab means: Claude Code moved the session after a refusal, say
        const by = Array.isArray(m.answered) && m.answered.length ? ' · answered by ' + m.answered.map((a) => a.label || a.model).join(', ') : '';
        // the turn's cost: the gateway's own figure when there is one (summed over the turn's requests), else Claude Code's estimate at list prices
        const gw = typeof m.gatewayCost === 'number', est = !gw && typeof m.gatewayEstimate === 'number', sub = tabs.some((x) => x.id === sid && x.backend === 'subscription');
        const cost = gw ? ' · $' + gwUsd(m.gatewayCost) + ' this turn' : est ? ' · ≈$' + gwUsd(m.gatewayEstimate) + ' this turn' : m.costTurn !== undefined ? ' · ≈$' + usd(m.costTurn) + ' this turn' + (sub ? ' at API rates' : '') : '';
        const d = add(p, 'result', (m.ok ? 'done' : 'failed' + (m.error ? ': ' + m.error : '')) + (m.duration_ms ? ' · ' + (m.duration_ms / 1000).toFixed(1) + 's' : '') + (u.input !== undefined ? ' · in ' + u.input + ' · cached ' + (u.cache_read || 0) + ' · out ' + u.output : '') + cost + via + by);   // a first turn with nothing to subtract from says nothing: the session's total is in the tooltip
        if (gw) d.title = 'The gateway\\'s own figure for this turn, summed over its requests as the gateway reported each; the session so far $' + gwUsd(m.gatewayCostSoFar || m.gatewayCost) + ' by the same reckoning.' + (m.costTurn !== undefined ? ' Claude Code\\'s estimate at Anthropic\\'s list prices, ≈$' + usd(m.costTurn) + ', does not apply to a gateway\\'s names.' : '');
        else if (est) d.title = 'This turn at list prices for what answered: each request\\'s tokens at its model\\'s rates in LiteLLM\\'s public price table, since the gateway puts no price on a streamed response; the session so far ≈$' + gwUsd(m.gatewayEstimateSoFar || m.gatewayEstimate) + ' by the same reckoning.' + (m.costTurn !== undefined ? ' Claude Code\\'s own figure, ≈$' + usd(m.costTurn) + ', prices a gateway\\'s names as Opus.' : '');
        else if (m.cost !== undefined) d.title = (m.costTurn !== undefined ? 'This turn\\'s cost at Anthropic\\'s API list prices, as Claude Code reckons it; the session so far ≈$' + usd(m.cost) + '.' : 'The whole conversation so far ≈$' + usd(m.cost) + ' at Anthropic\\'s API list prices, as Claude Code reckons it; this turn\\'s own cost is shown from the next turn on.') + (sub ? ' On a subscription nothing is billed per token: turns count against the plan\\'s limits, shown in the footer.' : '');
        if (via) d.title = (d.title ? d.title + ' ' : '') + 'Answered through the gateway by ' + m.via.map((v) => v.model + (v.n > 1 ? ' (' + v.n + ' requests)' : '')).join(', ') + ', as the gateway reported.' + (gw || est ? '' : ' A gateway\\'s own billing is not Anthropic\\'s list price.');
        if (typeof m.keySpend === 'number') d.title = (d.title ? d.title + ' ' : '') + 'The gateway counts $' + gwUsd(m.keySpend) + ' spent on this token in all, every use of it included, as of this answer.';
        if (by) d.title = (d.title ? d.title + ' ' : '') + 'Answered by ' + m.answered.map((a) => a.model).join(', ') + ', as each response named its model' + (m.wanted ? ', not ' + m.wanted : '') + '.';
        // Codex: the turn's sub-agents as they ended, a count that opens to the table of them, under the line: ⑂ and ⧉
        // end the line, before it
        const sa = m.subagents, acts = lineActs(sid, p, m);
        let box = null;
        if (sa && Array.isArray(sa.list) && sa.list.length) {
          const count = el('span', 'sa', sa.list.length + (sa.list.length > 1 ? ' sub-agents' : ' sub-agent'));
          box = el('div', 'subs'); box.hidden = true;
          count.title = sa.list.map(subWords).join('\\n');
          count.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) subsTable(box, sa.list); });
          d.append(' · ', count);
        }
        if (acts) d.append(acts);
        if (box) d.append(box);
        if (p.replay) p.replay.ended = true; else readAgain(sid, p);
        turnOver(p);
        break; }
      case 'busy': { const { replay } = p; p.replay = null; if (replay && replay.ended) readAgain(sid, p); if (replay) toldAll(); break; }
      // a turn read back from the record: its line is the icons alone, and none when it has nothing to offer
      case 'turnEnd': { endLive(p); const acts = lineActs(sid, p, m); if (acts) add(p, 'result past', '').append(acts); turnOver(p); break; }
      case 'note': { if (!m.aside) endLive(p);
        const d = addLinked(p, 'status' + (m.level === 'warn' ? ' warn' : ''), m.text);   // warn: Claude Code moved the session to another model, say
        if (p.live) p.live.before(d);                     // aside, what the chat says of itself: an answer being written stays in view, below it
        if (m.vendor) { const t = el('span', 'sw'); t.append(...d.childNodes); d.classList.add('switch'); d.append(badge(m.vendor), t); }   // the tab went on with another vendor here (note 222)
        if (m.nid) d.dataset.nid = m.nid;                 // a note the host can mark done later (a login made)
        if (m.done) d.append(el('div', 'done', m.done));   // replayed after it was
        // what can be done about it stays with the note: a notification is gone in seconds
        if (Array.isArray(m.actions) && m.actions.length) {
          const btns = el('div', 'btns');
          // an action may be a link (an app to connect on chatgpt.com, say), which the host opens in the browser if it is one it allows.
          // One that carries its answer (why) opens it under the note, and closes it, asking nothing; one that reveals
          // (the secret check's Show) asks the host the first time, and hides what it showed the second
          m.actions.forEach((a, i) => {
            const b = el('button', i ? null : 'primary', a.label);
            if (a.reveal) b.classList.add('reveal');
            b.addEventListener('click', () => {
              if (typeof a.why === 'string') { toggleWhy(d, a.why); return; }
              if (a.reveal && hideValues(d)) return;
              vscode.postMessage(a.url ? { type: 'openExternal', url: a.url } : { type: 'noteAction', sid, action: a.id });
            });
            btns.append(b);
          });
          d.append(btns); goToEnd(p);
        }
        break; }
      case 'atList': drawAt(sid, m); break;                 // the @ list's answer (note 223)
      case 'dequeued': settleQueued(p, m.qid); outOfQueue(m.qid); break;      // its turn has started: an ordinary bubble now
      case 'unqueued': {
        const asked = p.edits.has(m.qid), back = p.edits.get(m.qid); p.edits.delete(m.qid);
        if (m.why !== 'unsupported') outOfQueue(m.qid);
        // taken back, or dropped with a stopped turn (the note says so); ✎ asked for its words back in the box. Not
        // where it is told quietly (note 225): they went to the page that asked first, or to the one that wrote them
        if (m.ok) {
          dropQueued(p, m.qid);
          if (back && !m.quiet) onEvent(sid, { kind: 'append', text: back });
          break; }
        // the answer to a second press, on the bubble as a replay drew it anew or in another window: the first took the
        // message back, or has said that it couldn't. That a turn has it would be false, or said twice
        if (!asked && !p.queued[m.qid]) break;
        settleQueued(p, m.qid, m.why === 'unsupported');
        add(p, 'status', m.why === 'unsupported' ? 'This version of Claude Code cannot take a queued message back; it will run.' : 'Not removed: its turn had already started.');
        break; }
      // what the notes of this kind asked for is done: their buttons give way to the word, if there is one; values
      // shown (Show) are hidden, with no Hide left to press, and the host's last word about a button goes with them
      case 'noteDone':
        for (const d of p.log.querySelectorAll('.status[data-nid="' + m.nid + '"]')) {
          hideValues(d); underNote(d, 'said', null);
          const b = d.querySelector('.btns'); if (b) b.remove();
          if (m.text && !d.querySelector('.done')) d.append(el('div', 'done', m.text));
        }
        break;
      // the secret check's Show, answered: the values under the note, for the user only (never kept: see showValues)
      case 'noteShow':
        if (Array.isArray(m.values)) for (const d of p.log.querySelectorAll('.status[data-nid="' + m.nid + '"]')) showValues(d, m.values.filter((v) => v && typeof v.value === 'string').map((v) => ({ name: String(v.name || ''), value: v.value, more: Number.isInteger(v.more) && v.more > 0 ? v.more : 0 })));
        break;
      case 'noteSay':                                    // the host's word about a note's button, under that note (not at the transcript's end)
        for (const d of p.log.querySelectorAll('.status[data-nid="' + m.nid + '"]')) underNote(d, 'said', el('div', 'said', m.text));
        break;
      case 'session': p.work.title = 'session ' + m.id; break;
      case 'error': endLive(p); addLinked(p, 'error', m.text); break;
      case 'clear': p.dock.textContent = ''; p.dock.hidden = true; p.cards.clear(); p.settles.clear(); p.log.textContent = ''; p.answer = ''; p.live = null; p.liveText = ''; p.tools = {}; p.queued = {}; p.tail = []; p.tldr = null; goToEnd(p); p.sent.length = 0; p.hist = null; p.replay = { ended: false }; break;
      case 'fill':
        if (!SHARED && !p.handed) { if (sid === active) { $input.value = m.text; grow(); focusInput(m.back); } else p.draft = m.text; break; }
        // where another page's box was handed over (takeBox), and in a page that another window shows, which may have
        // messages of its own back, it takes the place of nothing: it goes on a line of its own
        // falls through
      case 'line': if (sid === active) behind(() => line(m.text, m.back)); else p.draft = onALine(p.draft, m.text); break;
      case 'insert':
        // a message given back takes the place of nothing that is chosen in the box
        if (SHARED && m.back) { givenBack(m.back); if (!m.text) break; }
        if (sid === active) behind(() => insert(m.text, m.back), true); else p.draft = (p.draft && !/\\s$/.test(p.draft) ? p.draft + ' ' : p.draft) + m.text;
        break;
      case 'append': if (sid === active) behind(() => append(m.text)); else p.draft = (p.draft && !/\\s$/.test(p.draft) ? p.draft + ' ' : p.draft) + m.text; break;
      case 'caret': if (sid === active) takeKeyboard(null, false, m.byClick); break;   // a new tab, or one shown (focusTab): the keyboard, its draft as it is
    }
    syncWork(sid);
    pin(p);
  }

  // ---- what opens under a note, above its buttons: Why?'s answer (.why), Show's values (.vals), the host's word (.said);
  // one of each at a time
  const childOf = (d, cls) => [...d.children].find((c) => c.classList.contains(cls)) || null;
  function underNote(d, cls, node) {
    const had = childOf(d, cls); if (had) had.remove();
    if (!node) return;
    const btns = childOf(d, 'btns');
    if (btns) btns.before(node); else d.append(node);
  }
  function toggleWhy(d, text) {
    if (childOf(d, 'why')) { underNote(d, 'why', null); return; }
    const w = el('div', 'why');
    for (const line of text.split('\\n')) w.append(el('div', null, line));
    underNote(d, 'why', w);
  }
  /**
   * The secret check's Show (note 720): the values under the note, each with its rule, until Hide or 30 seconds. They are
   * in the page only while shown: not in its saved state, and removed with the block. A value longer than the host keeps
   * for Show comes cut, with how many more characters it had (more).
   */
  function showValues(d, values) {
    clearTimeout(d.revealTimer);
    const box = el('div', 'vals');
    for (const v of values) {
      const row = el('div', 'v'); row.append(el('span', 'n', v.name + ': '), document.createTextNode(v.value));
      if (v.more) row.append(el('span', 'more', ' … ' + v.more.toLocaleString('en-US') + (v.more === 1 ? ' more character' : ' more characters')));
      box.append(row);
    }
    underNote(d, 'vals', box);
    const b = d.querySelector('.btns button.reveal'); if (b) b.textContent = 'Hide';
    d.revealTimer = setTimeout(() => hideValues(d), 30000);
  }
  /** The values hidden again: whether there were any shown. */
  function hideValues(d) {
    const had = childOf(d, 'vals'); if (!had) return false;
    clearTimeout(d.revealTimer); d.revealTimer = 0;
    had.remove();
    const b = d.querySelector('.btns button.reveal'); if (b) b.textContent = 'Show';
    return true;
  }

  /** A queued message's bubble goes: the message was taken back, or is in the box of a page that wrote it (move). */
  function dropQueued(p, qid) { const d = p.queued[qid]; if (d) { d.remove(); dropTail(p, d); delete p.queued[qid]; } }

  /** A queued message's bubble once it can no longer be taken back: no × or ✎; and, unless it is still waiting (then it
   *  keeps its place at the end and its mark till the host says its turn has started), no longer marked queued. */
  function settleQueued(p, qid, stillQueued) {
    const d = p.queued[qid]; if (!d) return;
    for (const b of d.querySelectorAll('.unq')) b.remove();
    if (stillQueued) return;
    delete p.queued[qid]; dropTail(p, d);
    d.classList.remove('queued');
    const tag = d.querySelector('.tag');
    if (tag) { const rest = tag.textContent.split(' · ').filter((t) => t !== 'queued'); if (rest.length) tag.textContent = rest.join(' · '); else tag.remove(); }
  }

  // ---- a question from the agent. Each question is answered by a choice or a line of your own; all are sent together.
  // where: the window they were answered in, '' or none where that goes without saying
  function answered(d, questions, answers, where) {
    for (const q of questions || []) {
      if (!q) continue;
      const row = el('div', 'q'); if (q.header) row.append(el('span', 'chip', q.header), ' ');
      row.append(el('span', 't', q.question || ''));
      const a = answers ? answers[q.question] : undefined;
      row.append(el('span', 'a' + (a ? '' : ' none'), a || (answers ? 'not answered' : '')));
      d.append(row);
    }
    if (where) d.append(el('div', 'where', (Object.keys(answers).length ? 'Answered in ' : 'Skipped in ') + where));
  }
  function asking(d, m, sid, p) {
    const qs = (m.questions || []).filter((q) => q && typeof q.question === 'string');
    const picks = qs.map(() => new Set()), others = qs.map(() => ''), marks = [];
    // Codex can ask without waiting (request_user_input_async): it carries on, and the answer goes as the next message
    const send = el('button', 'primary', m.async ? (qs.length > 1 ? 'Send answers' : 'Send answer') : qs.length > 1 ? 'Answer all' : 'Answer'), skip = el('button', null, m.async ? 'Dismiss' : 'Skip');
    if (m.async) d.append(el('div', 'aside', 'Codex asked this and carried on without waiting. Your answer goes to it as your next message, queued behind the turn if it is still working.'));
    const ready = () => qs.every((q, i) => picks[i].size || others[i].trim());
    const refresh = () => { for (const f of marks) f(); send.disabled = !ready(); };
    const answers = () => { const out = {}; qs.forEach((q, i) => { out[q.question] = [...(q.options || []).filter((o) => o && picks[i].has(o.label)).map((o) => o.label), others[i].trim()].filter(Boolean).join(', '); }); return out; };
    const close = () => { p.cards.delete(m.id); undock(p, d); syncWork(sid); };
    // the questions with the answers given; none: it was skipped
    const settle = (questions, given, where) => {
      d.textContent = '';
      if (Object.keys(given).length) { d.className = 'msg ask done'; answered(d, questions, given, where); } else { d.className = 'msg status'; d.textContent = (m.async ? 'question dismissed' : 'question skipped') + (where ? ', in ' + where : ''); }
      close();
    };
    const finish = (decision) => {
      const given = decision === 'answer' ? { answers: answers() } : {};
      vscode.postMessage({ type: 'permission', sid, id: m.id, decision, ...given });
      settle(qs, given.answers || {}, '');
    };
    p.cards.set(m.id, () => { d.className = 'msg status'; d.textContent = 'question taken back'; close(); });   // see 'taken_back'
    p.settles.set(m.id, (done) => settle(done.questions, done.answers, done.where));                            // see 'settled'
    qs.forEach((q, i) => {
      const sec = el('div', 'q'); if (q.header) sec.append(el('span', 'chip', q.header));
      sec.append(el('span', 't', q.question));
      for (const o of (q.options || [])) {
        if (!o || typeof o.label !== 'string') continue;
        const b = el('button', 'opt'); b.type = 'button'; b.append(el('span', 'l', o.label)); if (o.description) b.append(el('span', 'd', o.description));
        b.addEventListener('click', (e) => { e.stopPropagation(); if (q.multiSelect) { if (picks[i].has(o.label)) picks[i].delete(o.label); else picks[i].add(o.label); } else { picks[i] = new Set([o.label]); others[i] = ''; inp.value = ''; } refresh(); });
        marks.push(() => b.classList.toggle('on', picks[i].has(o.label)));
        sec.append(b);
      }
      const inp = el('input', 'other'); inp.type = 'text'; inp.placeholder = !(q.options || []).length ? 'Your answer…' : q.multiSelect ? 'Something else, as well or instead…' : 'Something else…';
      inp.addEventListener('input', () => { others[i] = inp.value; if (!q.multiSelect && inp.value.trim()) picks[i].clear(); refresh(); });
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && ready()) { e.preventDefault(); finish('answer'); } });
      inp.addEventListener('click', (e) => e.stopPropagation());
      sec.append(inp); d.append(sec);
    });
    send.addEventListener('click', (e) => { e.stopPropagation(); if (ready()) finish('answer'); });
    skip.addEventListener('click', (e) => { e.stopPropagation(); finish('deny'); });
    const btns = el('div', 'btns'); btns.append(send, skip); d.append(btns); refresh();
  }

  // ---- the footer. It follows the active tab: its mark and its profile (note 230), and the reading the profile gives:
  // a sign-in's limits, the company's budget, an API key's or Bedrock's cost, the ChatGPT plan's.
  const $meter = $('meter'), $mk = $('m-mark'), $mp = $('m-profile'), $mu = $('m-usage'), $msubs = $('m-subs'), $mindex = $('m-index');
  $mindex.title = 'Codebase search for this workspace: on or off, for the workspace and for each folder, and each folder\\'s index: files, sections, how many have vectors, whether search is by keywords or by meaning, and whether it is being built';
  $mindex.addEventListener('click', (e) => { e.stopPropagation(); const t = cur(); if (t) toggleIndex(t.id); });
  $msubs.title = 'This session\\'s usage, thread by thread: the main thread and each sub-agent it started, each with its model, turns, tokens, and cost at list prices';
  $msubs.addEventListener('click', (e) => { e.stopPropagation(); const t = cur(); if (t) toggleUsage(t.id); });
  // the skill pack and its workflow phase, just before the session stats (notes 252, 251). The pill reads what the chat's
  // process loaded (a Codex tab: what it was handed), in a phase the phase; its card shows the phases (pstack: its last
  // skill; None: nothing), the four packs and None with the chat's own marked, Install on a missing one, what one of them
  // is against the others (the one the pointer or the keyboard is on, else the chat's own), and what a change does.
  // The card is used: it opens on hover, focus or a click, stays while the pointer is on the pill or on it (a short delay
  // bridges the gap), and closes on leaving both, blur, Escape and a click outside. From the pill, arrow keys move between
  // the packs and Enter picks one, or installs a missing one.
  const PHASES = ['Design', 'Plan', 'Build', 'Finish'];   // src/phase.js's PHASES: the page cannot require it, and a test holds the two equal
  // src/skillPacks.js's PACKS and NONE, in order, and whether a pack has phases; a test holds the labels equal
  const PACK_ROWS = [{ id: 'tstack', label: 'tstack', phases: false, pstack: true }, { id: 'pstack', label: 'pstack', phases: false, pstack: true }, { id: 'superpowers', label: 'Superpowers', phases: true }, { id: 'trivialpowers', label: 'Trivialpowers', phases: true }, { id: 'none', label: 'None', phases: false }];
  const PACK_ABOUT = ${JSON.stringify(PACK_ABOUT)};   // what each is, against the others
  const CARD_CLOSE_MS = 250;   // the pointer crossing from the pill to the card, or back
  const $mphase = $('m-phase'), $phaseCard = $('m-phasecard');
  let packTab = null, cardAt = -1, cardClose = 0;   // packTab: the tab shown, whose pill is shown; cardAt: the row the keyboard is on
  let cardOver = '';   // the pack whose row the pointer is on
  const packRow = (id) => PACK_ROWS.find((r) => r.id === id) || null;
  /** The packs the pill and card take as the chat's: what a Claude process loaded once it has said, else the chosen one; a Codex tab's, what it was handed. */
  function packsOf(t) {
    if (t.kind === 'codex') { const h = t.packHanded || t.pack; return h && h !== 'none' ? [h] : []; }
    if (t.packConfirmed) return (t.packLoaded || []).filter((id) => packRow(id));
    return t.pack && t.pack !== 'none' ? [t.pack] : [];
  }
  const markedPack = (t) => t.packWhenIdle || t.pack;   // the chat's own on the card: a pick that waits for the current work, else its pack
  const shortSkill = (s) => String(s || '').slice(String(s || '').lastIndexOf(':') + 1);
  /** What the pill reads, as note 251's table has it: { text, dim }. */
  function pillOf(t) {
    const packs = packsOf(t), ph = packs.some((id) => packRow(id).phases) ? t.phase : null;
    if (ph) { const pr = ph.phase === 'Build' && ph.progress; return { text: ph.phase + (pr ? ' ' + pr.done + '/' + pr.total : ''), dim: false }; }   // Build 5/9: the plan's tasks done, of all
    if (!packs.length) return { text: 'no skill pack', dim: true };
    if (packs.length > 1) return { text: packs.join(' + '), dim: true };
    if ((packRow(packs[0]) || {}).pstack && t.packSkill && t.packSkill.now) return { text: shortSkill(t.packSkill.skill), dim: false };
    return { text: packs[0], dim: true };
  }
  /** A pack's row as the tab has it: what it says, and whether it can be picked or installed. */
  function rowState(t, r) {
    const codex = t.kind === 'codex', notFor = codex && (t.packNoPlugin || []).includes(r.id);
    const inst = (t.packInstall || {})[r.id] || '', missing = !notFor && !!t.packInstalled && t.packInstalled[r.id] === false;
    const mine = markedPack(t), packs = packsOf(t), notes = [];
    if (notFor) notes.push('not for Codex');
    else if (inst === 'installing') notes.push('installing…');
    else if (inst) notes.push(inst);   // 'failed: <its last line>'
    else if (missing) notes.push('not installed');
    if (r.id === mine && t.packWhenIdle) notes.push('after the current work');
    if (codex && r.id === (t.packHanded || t.pack)) notes.push('as handed to Codex');
    if (!codex && r.id === t.pack && !t.packConfirmed && !t.packWhenIdle) notes.push('not confirmed yet');
    const chosen = t.pack === 'none' ? [] : [t.pack];
    if (!codex && t.packConfirmed && packs.includes(r.id) && packs.join() !== chosen.join()) notes.push('loaded');
    return { on: r.id === mine, note: notes.join(' · '), dim: notFor || missing, pick: !notFor && !missing && inst !== 'installing', install: !notFor && (missing || /^failed/.test(inst)) && inst !== 'installing' };
  }
  function pickPack(id) { const t = packTab; if (!t) return; const st = rowState(t, packRow(id)); if (st.pick) vscode.postMessage({ type: 'setPack', sid: t.id, pack: id }); else if (st.install) vscode.postMessage({ type: 'installPack', sid: t.id, pack: id }); }
  function drawPhaseCard() {
    const t = packTab; if (!t) return;
    $phaseCard.textContent = '';
    $phaseCard.append(el('div', 'h', 'Agentic Development Skill Pack'));
    const packs = packsOf(t);
    if (packs.some((id) => packRow(id).phases)) {
      const ph = t.phase, full = (ph && ph.skill) || '';
      for (const name of PHASES) {
        const now = !!ph && ph.phase === name, r = el('div', 'ph' + (now ? ' now' : ''));
        // in Build, with its task count when the host found its ledger (Sean, 2026-11-24)
        const pr = now && name === 'Build' && ph.progress;
        r.append(el('span', 'mk', now ? '▸' : ''), el('span', 'n', pr ? name + ' — ' + pr.done + ' of ' + pr.total + ' tasks done' : name), el('span', 'sk', now ? shortSkill(full) : ''));
        $phaseCard.append(r);
      }
    } else if (packs.some((id) => (packRow(id) || {}).pstack)) $phaseCard.append(el('div', 'last', t.packSkill ? 'Last skill: ' + shortSkill(t.packSkill.skill) : 'No pstack skill called in this chat yet.'));
    if ($phaseCard.children.length > 1) $phaseCard.append(el('div', 'msep'));
    const list = el('div'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Skill pack');
    PACK_ROWS.forEach((r, i) => {
      const st = rowState(t, r), row = el('div', 'pk' + (st.on ? ' on' : '') + (st.dim ? ' dim' : '') + (i === cardAt ? ' at' : ''));
      row.id = 'm-pack-' + r.id; row.dataset.pack = r.id; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(st.on)); row.setAttribute('aria-describedby', 'm-about-' + r.id); if (st.dim) row.setAttribute('aria-disabled', 'true');
      row.append(el('span', 'rb', st.on ? '(•)' : '( )'), el('span', 'n', r.label), el('span', 'nt', st.note));
      if (st.install) { const b = el('button', '', 'Install'); b.type = 'button'; b.tabIndex = -1; b.addEventListener('click', (e) => { e.stopPropagation(); vscode.postMessage({ type: 'installPack', sid: t.id, pack: r.id }); }); row.append(b); }
      row.addEventListener('click', () => { if (st.pick) vscode.postMessage({ type: 'setPack', sid: t.id, pack: r.id }); });
      list.append(row);
    });
    const about = el('div', 'about');
    for (const r of PACK_ROWS) { const a = el('div', '', PACK_ABOUT[r.id]); a.id = 'm-about-' + r.id; about.append(a); }
    $phaseCard.append(list, el('div', 'msep'), about, el('div', 'msep'), el('div', 'foot', 'A change is for this chat, from its next message, and new chats start with it.'));
    showAbout();
    if (cardAt >= 0) $mphase.setAttribute('aria-activedescendant', 'm-pack-' + PACK_ROWS[cardAt].id); else $mphase.removeAttribute('aria-activedescendant');
  }
  /** Shows what one pack is: the one whose row the pointer is on, else the arrow keys are on, else the chat's own. */
  function showAbout() {
    const id = cardOver || (cardAt >= 0 ? PACK_ROWS[cardAt].id : markedPack(packTab));
    for (const r of PACK_ROWS) $('m-about-' + r.id).classList.toggle('on', r.id === id);
  }
  function pointAt(id) { if (id !== cardOver) { cardOver = id; showAbout(); } }
  function showPhaseCard() {
    clearTimeout(cardClose); cardClose = 0;
    if ($mphase.hidden || !packTab || !$phaseCard.hidden) return;
    cardAt = -1; drawPhaseCard(); $phaseCard.hidden = false; $mphase.setAttribute('aria-expanded', 'true');
    const r = $mphase.getBoundingClientRect();
    $phaseCard.style.bottom = (window.innerHeight - r.top + 4) + 'px';
    $phaseCard.style.maxHeight = (r.top - 18) + 'px';   // in a view too short for it, it scrolls: 4 kept above and below, and its padding and border
    $phaseCard.style.left = '8px';   // measured from there, not from where it was last: a view made narrower since would squeeze it
    $phaseCard.style.left = Math.max(8, Math.min(r.left, window.innerWidth - $phaseCard.offsetWidth - 8)) + 'px';
    $phaseCard.scrollTop = $phaseCard.scrollHeight;   // the packs and their words, before the phases
    vscode.postMessage({ type: 'packCard', sid: packTab.id });   // what is installed, read again (note 251, Installing)
  }
  function hidePhaseCard() { clearTimeout(cardClose); cardClose = 0; $phaseCard.hidden = true; cardAt = -1; cardOver = ''; $mphase.setAttribute('aria-expanded', 'false'); $mphase.removeAttribute('aria-activedescendant'); }
  function hidePhaseCardSoon() { clearTimeout(cardClose); cardClose = setTimeout(hidePhaseCard, CARD_CLOSE_MS); }
  function syncPhase(t) {
    const was = packTab && packTab.id;
    packTab = t && (t.kind === 'claude' || t.kind === 'codex') ? t : null;
    $mphase.hidden = !packTab;
    if (!packTab) { $mphase.textContent = ''; hidePhaseCard(); return; }
    const p = pillOf(packTab);
    $mphase.textContent = p.text;
    $mphase.classList.toggle('none', p.dim);
    $mphase.classList.toggle('unconfirmed', packTab.kind === 'claude' && !packTab.packConfirmed);
    if (was !== packTab.id) hidePhaseCard(); else if (!$phaseCard.hidden) drawPhaseCard();
  }
  $mphase.addEventListener('mouseenter', showPhaseCard); $mphase.addEventListener('focus', showPhaseCard); $mphase.addEventListener('click', showPhaseCard);
  $mphase.addEventListener('mouseleave', hidePhaseCardSoon); $mphase.addEventListener('blur', hidePhaseCard);
  $phaseCard.addEventListener('mouseenter', () => { clearTimeout(cardClose); cardClose = 0; });
  $phaseCard.addEventListener('mouseleave', () => { pointAt(''); hidePhaseCardSoon(); });
  // as the pointer moves, not as a row comes under one that rests: an arrow key draws the rows again, and its row counts then
  $phaseCard.addEventListener('mousemove', (e) => { const r = e.target.closest('.pk'); pointAt(r ? r.dataset.pack : ''); });
  $phaseCard.addEventListener('mousedown', (e) => e.preventDefault());   // a press on the card leaves the focus on the pill, so its blur does not close it
  document.addEventListener('mousedown', (e) => { if (!$phaseCard.hidden && !$phaseCard.contains(e.target) && !$mphase.contains(e.target)) hidePhaseCard(); }, true);
  $mphase.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if ($phaseCard.hidden) { showPhaseCard(); if (e.key === 'Enter' || e.key === ' ') return; }
    if (e.key === 'ArrowDown') cardAt = Math.min(PACK_ROWS.length - 1, cardAt + 1);
    else if (e.key === 'ArrowUp') cardAt = Math.max(0, cardAt - 1);
    else { if (cardAt >= 0) pickPack(PACK_ROWS[cardAt].id); return; }
    cardOver = ''; drawPhaseCard();
  });
  // Escape while the card is open only closes the card: caught first, so it neither closes a menu nor cancels dictation
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$phaseCard.hidden) { e.preventDefault(); e.stopPropagation(); hidePhaseCard(); } }, true);
  // ---- tooltips: the page draws them from the title attribute, as VS Code draws its own hovers. VS Code 1.148 on a Mac
  // showed none of the system's (Sean, 2026-11-28), where 1.129 on Linux did. While the pointer is on an element, its
  // title waits in data-tip, so the system's doesn't show as well; it comes back once the pointer has gone. Moving
  // straight on from one tooltip to the next shows the next at once.
  const $tip = $('tip'), TIP_DELAY = 500, TIP_WARM = 300;
  let tipFor = null, tipTimer = 0, tipWarm = 0;
  const tipWatch = new MutationObserver(() => {   // the page changed the title while the pointer is on it
    if (!tipFor || !tipFor.hasAttribute('title')) return;
    const text = tipFor.getAttribute('title'); tipFor.removeAttribute('title'); tipFor.dataset.tip = text;
    if (!text) hideTipBox(); else if (!$tip.hidden) { $tip.textContent = text; placeTip(); }
  });
  function placeTip() {   // below the element, or above it when there is no room below; inside the page
    const r = tipFor.getBoundingClientRect(), w = $tip.offsetWidth, h = $tip.offsetHeight;
    const below = r.bottom + 4, top = below + h > window.innerHeight - 4 && r.top - 4 - h >= 4 ? r.top - 4 - h : below;
    $tip.style.top = Math.max(4, top) + 'px';
    $tip.style.left = Math.max(4, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 4)) + 'px';
  }
  function showTip() {
    tipTimer = 0;
    if (!tipFor || !tipFor.isConnected || !tipFor.dataset.tip) return;
    $tip.textContent = tipFor.dataset.tip; $tip.hidden = false; placeTip();
  }
  function hideTipBox() { clearTimeout(tipTimer); tipTimer = 0; if (!$tip.hidden) tipWarm = Date.now() + TIP_WARM; $tip.hidden = true; }
  function releaseTip() {   // the pointer has gone: hidden, and the title back
    hideTipBox(); tipWatch.disconnect();
    const n = tipFor; tipFor = null;
    if (n && n.dataset.tip !== undefined) { if (!n.hasAttribute('title')) n.setAttribute('title', n.dataset.tip); delete n.dataset.tip; }
  }
  document.addEventListener('mouseover', (e) => {
    const n = e.target && e.target.closest ? e.target.closest('[title], [data-tip]') : null;
    if (n === tipFor) return;
    releaseTip();
    if (!n || !n.getAttribute('title')) return;
    n.dataset.tip = n.getAttribute('title'); n.removeAttribute('title'); tipFor = n;
    tipWatch.observe(n, { attributes: true, attributeFilter: ['title'] });
    if (Date.now() < tipWarm) showTip(); else tipTimer = setTimeout(showTip, TIP_DELAY);
  });
  document.addEventListener('mouseout', (e) => { if (tipFor && !(e.relatedTarget && tipFor.contains(e.relatedTarget))) releaseTip(); });
  // a click, a key or a scroll hides it until the pointer moves on; the title stays aside till then
  for (const t of ['mousedown', 'keydown', 'wheel', 'scroll']) document.addEventListener(t, hideTipBox, true);
  window.addEventListener('blur', releaseTip); window.addEventListener('resize', hideTipBox);
  const meters = { claude: null, codex: null };
  // each Claude sign-in profile's own reading, by its id (MeterHost.usageState), and the cost of the machine's Claude
  // conversations, for a tab on an API key or Bedrock (MeterHost.costState), as the host last said
  let byProfile = {}, cost = null;
  let meter = null, meterKind = null;
  let budget = null;   // the gateway budget as the host last said (a BudgetView), or null when none applies
  // the budget a tab shows: only a Claude tab on the company's gateway profile, not on its sign-in profile (note 821)
  const gwBudget = (t) => (t && t.kind === 'claude' && t.profile && t.profile.company && t.profile.way === 'gateway' ? budget : null);
  const EACH_ANSWER = 'The line under each answer shows this tab\\'s tokens.';
  const reading = (x) => !!(x && typeof x === 'object' && Array.isArray(x.segments) && Array.isArray(x.lines));
  /**
   * What a tab's footer reads, as its profile gives it (note 230), as { m }: a reading drawn as the meter draws one (the
   * machine's with no profile; a sign-in's own limits; the cost of the machine's conversations for an API key or Bedrock;
   * the ChatGPT plan's on the ChatGPT sign-in, or with no profile), and own when it is the profile's rather than the
   * window's. Else none, with why (none) and, for the usage panel, its plan (plan). The company's budget is gwBudget's.
   */
  function readingOf(t) {
    if (!t) return { m: null, none: '' };
    const x = lostOf(t); if (x) return { m: null, none: String(x.text || '') };   // no profile it can run on: none, and why
    const p = t.profile, way = p ? p.way : '';
    if (t.kind === 'codex') {
      if (way === 'openaiKey') return { m: null, none: 'This tab is on an OpenAI API key: billed per token, with no plan limits. ' + EACH_ANSWER, plan: 'none: billed per token' };
      if (way === 'bedrock') return { m: null, none: 'This tab is on Amazon Bedrock: billed to the AWS account, with no plan limits. ' + EACH_ANSWER, plan: 'none: billed to the AWS account' };
      return { m: meters.codex };
    }
    if (!p) return { m: meters.claude };
    if (way === 'gateway') return { m: null, gw: true, none: 'Usage through ' + (p.company ? 'the' : 'this') + ' gateway is not reported here. The line under each answer shows its tokens.' };
    const r = way === 'signIn' ? (Object.prototype.hasOwnProperty.call(byProfile, p.id) ? byProfile[p.id] : null) : way === 'apiKey' || way === 'bedrock' ? cost : null;
    return reading(r) ? { m: r, own: true } : { m: null, none: 'No reading yet for ' + p.name + '.\\n' + EACH_ANSWER };
  }
  function applyMeter() {
    const t = cur();
    meterKind = t ? t.kind : null;
    meter = meterKind ? meters[meterKind] : null;
    { const pp = t ? panes.get(t.id) : null; if (pp && pp.puOpen) drawPlan(pp); }   // the panel follows the tab and its profile, never showing another's reading
    $meter.hidden = !meter;
    syncPhase(meter ? t : null);   // before the reading's early returns
    if (!meter) return;
    syncPlanButton();                                // the plan is in the usage panel, for both vendors
    $msubs.hidden = !t.thread; syncUsageButton();   // a tab whose session is on record: its usage, thread by thread
    $mindex.hidden = !t.index; syncIndexButton();   // codebase search on for the workspace: the index, folder by folder
    drawMark(t); drawPill(t);
    // the reading the tab's profile gives: the company's budget; none, and why; else a reading, drawn as the meter is
    const bv = gwBudget(t), r = readingOf(t), m = r.m;
    $mu.textContent = '';
    if (bv) {
      $mu.className = 'mu ' + bv.level + (bv.italic ? ' stale' : '');
      $mu.append(el('span', 'seg ' + bv.level, bv.text));
      $mu.title = bv.title;
      return;
    }
    if (!m) {
      $mu.className = 'mu none';
      $mu.append(el('span', 'seg none', '—'));
      $mu.title = r.none || '';
      return;
    }
    const login = m.action === 'login';   // only a sign-in brings a reading: the last one is neither drawn nor told of here, only in the usage panel
    $mu.className = 'mu ' + m.level + (m.stale && !login ? ' stale' : '');
    if (m.segments.length) for (const seg of m.segments) { const n = el('span', 'seg ' + seg.level, seg.text); if (seg.title) n.title = seg.title; $mu.append(n); }
    else $mu.append(el('span', 'seg none', login ? 'log in' : '—'));
    const time = m.fetchedAt && !login ? new Date(m.fetchedAt).toLocaleTimeString() : '';
    const when = !time ? '' : m.asOf ? 'As of the last Codex turn on this machine, ' + time + '. ' : 'Updated ' + time + '. ';
    const hint = 'Click for detail' + (login ? ', and to log in' : ' and to refresh') + '.';
    const stale = m.stale ? '\\n' + m.lines[m.lines.length - 1] : '';
    const tokens = r.own && !m.segments.length ? EACH_ANSWER + '\\n' : '';   // a profile's own reading with no figures: its tab's tokens are under each answer
    if (!m.segments.some((x) => x.title)) $mu.title = (login ? m.lines[0] : m.lines.join('\\n')) + '\\n' + tokens + when + hint;
    else { $mu.title = ''; for (const n of $mu.children) n.title += stale + '\\n' + when + hint; }
  }
  // The tab's own mark in the footer (note 230): the vendor's still badge, whatever the icon. It stays still even while
  // the tab works — the working icon animates on the editor tab and on the working line, not here (Sean, 2026-12-09: do
  // not animate the footer's mark). A picture only: no tooltip, and a click opens nothing (Sean, 2026-12-05: "make the
  // icon not clickable").
  function drawMark(t) {
    $mk.textContent = ''; $mk.append(markBadge(t.icon, t.kind));
  }
  // The pill: the tab's profile by its name, ⚠ on a problem, and in the tooltip the whole name, its way and the problem;
  // with none it can run on, which (lostOf: "no profile" for none picked yet, else ⚠), and the host's words why. A tab
  // with none runs on nothing: its messages wait for one (R14, R22, R53). A name is text, cut by the pill's width
  // (Review Focus 5).
  // On an account of a group it follows: the group's name, and the account's cut short, in grey (note 232)
  function drawPill(t) {
    const p = t.profile, x = lostOf(t), g = p ? followedBy(t) : null;
    const warn = p ? !!p.warn : !!x && x.why !== 'none';
    $mp.textContent = '';
    $mp.append(el('span', 'n', g ? String(g.name) : p ? String(p.name) : x ? lostLabel(x) : 'no profile'));
    if (g) $mp.append(el('span', 'on', ' · ' + t.group.short));
    if (warn) $mp.append(' ⚠');
    $mp.className = 'mb' + (warn ? ' warn' : '');
    $mp.title = p ? (g ? 'Follows ' + g.name + ', now on ' : '') + profileWords(p) + '.' + (p.warn && p.why ? ' ' + p.why : '') + ' Click for the profiles.'
      : x ? String(x.text || '') : 'This tab has no profile. Click to pick one.';
  }
  /** What the list is drawn from, for tab t: when a tabs message changes it, the open list is drawn again (followList). */
  const listKey = (t) => JSON.stringify([profiles, t.id, t.kind, t.profile ? t.profile.id : null, !!(t.busy || t.attention), connectionsPage, groups, canGroup, t.group || null]);
  /** The group tab t follows, or null: also for one set to its account. */
  const followedBy = (t) => (t.group && !t.group.alone && groups.find((g) => g.key === t.group.key)) || null;
  /**
   * The list's rows, in blocks (note 232): a profile, { p }; or a group where the topmost of its accounts stands, { g,
   * p, members }, p that account, whose icon is the group's, and its accounts in the list's order.
   */
  function blocks() {
    const out = [], drawn = new Set(), listed = profiles.filter((p) => p && (p.vendor === 'claude' || p.vendor === 'codex'));
    for (const p of listed) {
      const g = groups.find((x) => x.ids.includes(p.id));
      if (!g) out.push({ p });
      else if (!drawn.has(g.key)) { drawn.add(g.key); out.push({ g, p, members: g.ids.map((id) => listed.find((q) => q.id === id)).filter(Boolean) }); }
    }
    return out;
  }
  // what a group's row is known by, before its key: a text that is no profile's id
  const GROUP = '+group:';
  /** What a row of the footer's list is known by as the list is drawn again: for the focus to stay on it. */
  const rowKey = (n) => (n ? n.dataset.id || n.dataset.group || (n.classList.contains('add') ? '+add' : n.classList.contains('newgroup') ? '+newgroup' : '') : '');
  /** The row of the open footer's list that a message of the host's is about: a group's, by its key, or a profile's. */
  const rowOf = (m) => (menu && menuOwner === 'profiles' && [...menu.querySelectorAll(':scope > .it')].find((n) => (typeof m.key === 'string' ? n.dataset.group === GROUP + m.key : n.dataset.id === String(m.id)))) || null;
  const profileTitle = (id, name) => (groups.some((g) => g.ids.includes(id)) ? name + ': this account only, also at its limit.' : name);
  const groupTitle = (g, name) => name + ': ' + 'the first account that has room' + (g.due.length > 1 ? '; of neighbours with Due date on, the one whose week resets first' : '') + '. At a limit the tab goes on with the next.';
  /** What a group's row is drawn with (item); and the row, once made, with its key. */
  const groupLook = (g, p) => ({ mark: markBadge(p.icon, p.vendor), hint: 'in order', title: groupTitle(g, String(g.name)) });
  const groupRow = (g, row) => { row.classList.add('group'); row.dataset.group = GROUP + g.key; if (row.tabIndex < 0) row.tabIndex = 0; return row; };
  /** An account's row in its group: rows, by id, says what of it. */
  function memberRow(row, id, rows) {
    const { text, tone } = (rows && Object.prototype.hasOwnProperty.call(rows, id) && rows[id]) || { text: '', tone: '' }, hint = row.querySelector('.hint');
    hint.textContent = text; if (tone === 'green' || tone === 'yellow') hint.classList.add(tone);
    row.classList.add('member');
    return row;
  }
  /**
   * Under an account's name in its group (Sean, 2026-12-27: "can we have a toggle switch per profile line, due date"),
   * and in New group… (2026-12-28: "why don't i see the due date toggle in creating a profile group?"): when its week
   * resets, as the host last read it, and Due date's switch. Of neighbours that have it on, the one whose week resets
   * first is used first. It picks nothing, so it is there whatever holds the row back. flip is called with the new
   * value; drawn again, the line takes the old one's place, the focus on the switch still.
   */
  function dueLine(row, name, on, resets, flip) {
    const was = row.querySelector(':scope > .due'), focused = !!was && was.contains(document.activeElement);
    const n = el('span', 'due'), what = el('span', 'what', 'Due date'), box = el('span', 'box'), sw = mkSwitch(on, 'Due date, ' + name, flip);
    sw.title += '. Neighbours in the group with Due date on: the one whose week resets first is used first.';
    what.addEventListener('click', (e) => { e.stopPropagation(); sw.click(); });
    // its press drags no row, and its own keys pick none
    n.addEventListener('pointerdown', (e) => e.stopPropagation());
    sw.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    box.append(sw); n.append(el('span', 'when', resets ? 'resets ' + resets : ''), what, box);
    if (was) was.replaceWith(n); else row.append(n);
    if (focused) sw.focus();
  }
  /** One the host could not keep: why, in its row, which still shows it as it was. */
  function dueFailed(m) {
    const row = rowOf(m);
    if (row && !row.classList.contains('editing')) rowLine(row, String(m.error), true);
  }
  /** The models profile id would run, as the host has them for tab t (switchTo.byProfile); none yet, "default" alone (R45). */
  function modelsOf(t, id) {
    const by = t && t.switchTo && t.switchTo.byProfile && typeof t.switchTo.byProfile === 'object' ? t.switchTo.byProfile : {};
    return Object.prototype.hasOwnProperty.call(by, id) && Array.isArray(by[id]) ? by[id] : [{ value: '', label: 'default', efforts: [], defaultEffort: '' }];
  }
  /** Why a profile's name can't be used, or null, as the host says it (profiles.js, nameError; the page test holds them alike). */
  const NAME_MAX = 200;
  function nameProblem(name, id) {
    const n = String(name == null ? '' : name).trim(), k = n.toLowerCase();
    if (n && Array.from(n).length > NAME_MAX) return "A profile's name can be at most " + NAME_MAX + ' characters.';
    if (!n) return 'A profile needs a name.';
    if (profiles.some((q) => q && q.id !== id && String(q.name).trim().toLowerCase() === k)) return '"' + n + '" is taken.';
    return null;
  }
  // a group's label as the host keeps it, and what two are compared by (profileGroups.js)
  const LABEL_MAX = ${LABEL_MAX}, cleanLabel = ${cleanLabel.toString()}, labelKey = ${labelKey.toString()};
  /**
   * Why group g can't be named so, or null, as the host says it (groupHost.js, nameError): by the labels, so that of an
   * account in no group counts too.
   */
  function groupProblem(name, g) {
    const key = labelKey(name);
    if (!key) return 'Give the group a name.';
    return canGroup.some((a) => !g.ids.includes(a.id) && labelKey(a.label) === key) ? 'Another group is named ' + cleanLabel(name) + '.' : null;
  }
  /** A row's line under its name: text, red for an error (err); none for ''. */
  function rowLine(row, text, err) {
    let d = row.querySelector(':scope > .d');
    if (!text) { if (d) d.remove(); return; }
    if (!d) { d = el('span', 'd'); row.append(d); }
    d.textContent = text; d.classList.toggle('err', !!err);
  }
  /**
   * A profile, or a group, renamed in its row of the list (Sean, 2026-12-05: "isn't it better to have the edit button
   * after the names? and will it show the editor in place?"): its ✎, right after the name, or F2 on the row, makes the
   * name a field there, all of it selected, the list open; one row at a time. As it is typed, the line under it says
   * why a name can't be used (problem), else how to save. Enter saves once it can: the name, as it is kept (clean), to
   * the host (save), and in the row at once; the host's tabs bring it everywhere, and a name it could not save comes
   * back, why in the row (renameFailed). Its own name again: nothing to save. Escape puts the name back; a click
   * outside closes the list and keeps it. Either way the focus goes back to the row, the line under it is its own again
   * (desc), and the list catches up with what came meanwhile (followList). A row a turn disables is renamed all the
   * same, as a rename switches nothing: it takes the focus, though it is still not picked. what: which of the two it
   * is; max: the characters the field takes, if it has an end.
   */
  function renamable(row, desc, { what, max, clean, problem, save }) {
    const l = row.querySelector('.l'), nm = el('span', 'nm'), pen = el('button', 'ren', '✎');
    pen.type = 'button'; pen.tabIndex = -1; pen.title = 'Rename this ' + what + ' (F2)'; pen.setAttribute('aria-hidden', 'true');
    l.replaceWith(nm); nm.append(l, pen);
    row.setAttribute('aria-keyshortcuts', 'F2');
    if (row.tabIndex < 0) row.tabIndex = 0;
    const start = () => {
      if (renaming && renaming.row === row) { renaming.field.focus(); return; }
      if (renaming) renaming.end(false, false);
      closeSubmenu();
      const was = l.textContent, f = el('input');
      f.type = 'text'; f.value = was; f.spellcheck = false; f.setAttribute('aria-label', 'New name for ' + was);
      if (max) f.maxLength = max;
      if (menu) { const w = menu.getBoundingClientRect().width; if (w > 0) menu.style.width = w + 'px'; }   // the list keeps its width as the field comes and goes
      row.classList.add('editing'); nm.append(f);
      const check = () => { const why = problem(f.value); f.setAttribute('aria-invalid', String(!!why)); rowLine(row, why || 'Enter saves · Escape cancels', !!why); return why; };
      const end = (focus, follow) => {
        if (!renaming || renaming.row !== row) return;
        renaming = null; f.remove(); row.classList.remove('editing'); rowLine(row, desc, false);
        if (menu) menu.style.width = '';
        if (focus) row.focus();
        if (follow) followList();
      };
      renaming = { row, field: f, end };
      f.addEventListener('input', check);
      f.addEventListener('click', (e) => e.stopPropagation());
      // its keys are its own: not the row's (Enter and space pick it, the arrows move), nor the list's Escape
      f.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); end(true, true); return; }
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (check()) return;
        const name = clean(f.value);
        if (name !== was) { l.textContent = name; save(name); }
        end(true, true);
      });
      check(); f.focus(); f.select();
    };
    pen.addEventListener('click', (e) => { e.stopPropagation(); start(); });
    row.addEventListener('keydown', (e) => { if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); start(); } });
  }
  const profileRenamable = (row, p, desc) => {
    const id = String(p.id);
    renamable(row, desc, { what: 'profile', clean: (n) => n.trim(), problem: (n) => nameProblem(n, id), save: (name) => { row.title = profileTitle(id, name); vscode.postMessage({ type: 'renameProfile', id, name }); } });
  };
  const groupRenamable = (row, g, desc) => renamable(row, desc, {
    what: 'group', max: LABEL_MAX, clean: cleanLabel, problem: (n) => groupProblem(n, g),
    save: (name) => { row.title = groupTitle(g, name); regrouped = { from: GROUP + g.key, to: GROUP + labelKey(name) }; vscode.postMessage({ type: 'renameGroup', key: g.key, name }); },
  });
  /**
   * What row moves among, itself one of them, in the list's order: { rows, before }, the rows that go together, and the
   * profile that stands first in them, which another is put before. For an account of a group they are that group's
   * accounts, else every profile in no group, and every group whole.
   */
  function places(row) {
    const all = menu ? [...menu.querySelectorAll(':scope > .it[data-id], :scope > .it[data-group]')] : [], of = row.dataset.of;
    return all.filter((n) => n.dataset.of === of).map((n) => (n.dataset.group
      ? { rows: [n, ...all.filter((x) => x.dataset.of === n.dataset.group)], before: n.dataset.first } : { rows: [n], before: n.dataset.id }));
  }
  const placeOf = (all, row) => all.findIndex((x) => x.rows[0] === row);
  /**
   * The list's order is the user's (Sean, 2026-12-05: "how can we change orders of the profile from the composer",
   * "company profile movable too"): a profile's row, the company's too, dragged up or down lands where a line shows it
   * will, the list open; Alt+↑/↓ move the focused row one place, as a line moves in the editor. Add stays below them. A
   * row a turn disables moves all the same, as a move switches nothing: it takes the focus, though it is still not
   * picked. An account of a group moves among that group's, and a group's row takes its accounts' along (note 232).
   */
  function movable(row) {
    if (row.tabIndex < 0) row.tabIndex = 0;
    row.setAttribute('aria-keyshortcuts', [row.getAttribute('aria-keyshortcuts'), 'Alt+ArrowUp Alt+ArrowDown'].filter(Boolean).join(' '));
    row.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || row.classList.contains('editing')) return;
      e.preventDefault(); e.stopPropagation();
      const all = places(row), at = placeOf(all, row);
      if (at < 0 || (e.key === 'ArrowUp' ? at === 0 : at === all.length - 1)) return;   // first or last of them already
      moveRow(row, e.key === 'ArrowUp' ? all[at - 1] : all[at + 2] || null);
    });
    row.addEventListener('pointerdown', (e) => {
      // the main button pressed on the row, but in a name being typed: a click, until the pointer moves (pointermove)
      if (e.button !== 0 || drag || row.classList.contains('editing')) return;
      drag = { row, x: e.clientX, y: e.clientY, pointer: e.pointerId, on: false, stopped: false };
    });
  }
  /**
   * Row, and those that go with it, moved before next, one of its places (null: after the last of them): there at once,
   * the focus on it, and the move to the host.
   */
  function moveRow(row, next) {
    const all = places(row), end = all[all.length - 1].rows, to = next ? next.rows[0] : end[end.length - 1].nextElementSibling;
    for (const n of all[placeOf(all, row)].rows) menu.insertBefore(n, to);
    // the group now begins with the account that is first in it: what goes before the group goes before that one
    const group = row.dataset.of && [...menu.querySelectorAll(':scope > .it.group')].find((n) => n.dataset.group === row.dataset.of);
    if (group) group.dataset.first = places(row)[0].before;
    row.focus();
    moving++;
    const before = next ? next.before : null;
    vscode.postMessage(row.dataset.group ? { type: 'moveGroup', key: row.dataset.group.slice(GROUP.length), before } : { type: 'moveProfile', id: row.dataset.id, before });
  }
  /** Where a row dragged to y would go: before one of its places, null for last, undefined for where it is. */
  function dropAt(row, y) {
    const all = places(row), at = placeOf(all, row);
    const middle = ({ rows }) => (rows[0].getBoundingClientRect().top + rows[rows.length - 1].getBoundingClientRect().bottom) / 2;
    const gap = all.filter((x) => middle(x) < y).length;
    return gap === at || gap === at + 1 ? undefined : all[gap] || null;
  }
  /** The line where the row dragged would go: above what it goes before, or under the last; none where it is. */
  function dropLine(row, next) {
    unmark('drop-before', 'drop-after');
    const all = next === null ? places(row) : [], end = all.length ? all[all.length - 1].rows : [];
    if (next) next.rows[0].classList.add('drop-before');
    else if (end.length) end[end.length - 1].classList.add('drop-after');
  }
  const unmark = (...marks) => { if (menu) for (const n of menu.querySelectorAll(':scope > .it')) n.classList.remove(...marks); };
  function endDrag() {
    unmark('dragging', 'drop-before', 'drop-after');
    if (menu) menu.classList.remove('reordering');
  }
  // the pointer, once pressed on a row: past 4px it drags the row (focused by the press, as a row is), a name being typed
  // put back, its models closed and none opened meanwhile, the line showing where it would go; let go, the row goes
  // there. Escape stops it where it was. Either way the click the browser sends after it picks nothing. Only the pointer
  // that pressed counts: another, a second finger say, moves nothing; the list closed or drawn again forgets the press
  // (closeMenu)
  let swallowClick = false;
  document.addEventListener('pointermove', (e) => {
    if (!drag || drag.stopped || e.pointerId !== drag.pointer) return;
    if (!drag.on) {
      if (Math.abs(e.clientX - drag.x) < 4 && Math.abs(e.clientY - drag.y) < 4) return;
      drag.on = true;
      if (renaming) renaming.end(false, false);
      closeSubmenu();
      const all = places(drag.row), mine = all[placeOf(all, drag.row)];
      for (const n of mine ? mine.rows : []) n.classList.add('dragging');
      menu.classList.add('reordering');
      try { if (drag.pointer !== undefined && drag.row.setPointerCapture) drag.row.setPointerCapture(drag.pointer); } catch (_) { /* a pointer gone already */ }
    }
    e.preventDefault();
    dropLine(drag.row, dropAt(drag.row, e.clientY));
  });
  document.addEventListener('pointerup', (e) => {
    const g = drag; if (!g || e.pointerId !== g.pointer) return;
    drag = null;
    if (!g.on) return;   // a click: the row's own
    swallowClick = true; setTimeout(() => { swallowClick = false; }, 0);
    endDrag();
    const next = g.stopped ? undefined : dropAt(g.row, e.clientY);
    if (next === undefined) { followList(); return; }   // where it was: what came meanwhile, drawn
    moveRow(g.row, next);
  });
  document.addEventListener('pointercancel', (e) => {
    const g = drag; if (!g || e.pointerId !== g.pointer) return;
    drag = null;
    if (g.on) { endDrag(); followList(); }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !drag || !drag.on || drag.stopped) return;
    e.preventDefault(); e.stopPropagation();
    drag.stopped = true; endDrag();
  }, true);
  window.addEventListener('click', (e) => { if (!swallowClick) return; swallowClick = false; e.preventDefault(); e.stopPropagation(); }, true);
  /**
   * How a move went (moveRow): once the host has answered every move sent, the list is drawn from its list, the order
   * it saved, or the one before a move it could not save, why in that row.
   */
  function profileMoved(m) {
    if (m.error) moveFailed = m;
    moving = Math.max(0, moving - 1);
    if (moving) return;
    const failed = moveFailed; moveFailed = null;
    if (!menu || menuOwner !== 'profiles') return;
    listDrawn = ''; followList();
    const row = failed && !renaming ? rowOf(failed) : null;
    if (row) rowLine(row, String(failed.error), true);
  }
  /** A rename the host could not save, a profile's or a group's: the name as the list has it, and why under it. */
  function renameFailed(m) {
    const row = rowOf(m);
    if (!row || row.classList.contains('editing')) return;
    const g = groups.find((x) => x.key === m.key), p = profiles.find((q) => q && q.id === m.id), l = row.querySelector('.l');
    if (g) { l.textContent = String(g.name); row.title = groupTitle(g, String(g.name)); }
    else if (p && l) { l.textContent = String(p.name); row.title = profileTitle(p.id, String(p.name)); }
    rowLine(row, String(m.error), true);
  }
  /** A profile's models in its submenu, each with › to its efforts when it has any (effortList); go(model, effort) puts a tab on one. */
  function modelRows(sm, models, go) {
    for (const o of models) sm.append(item(o.label, { hint: o.value, submenu: effortList(o, (effort) => go(o.value, effort)), pick: () => go(o.value, '') }));
  }
  // The list of profiles (note 230), from the pill: every profile, the tab's ticked, each with its mark and
  // its way in grey; Add a profile… and New group… last. A profile of the tab's vendor puts the tab on it (setProfile),
  // from the next message, after a turn that runs. The other vendor's opens the models that profile would run (R41):
  // the profile itself goes on there with the model last used on it (model null, R37), a model with its default effort,
  // › a model's efforts; none while a turn runs. A group (note 232): its row, which makes the tab follow it, and its
  // accounts' under it, each of which sets the tab to that account; the one the tab is set to is ticked.
  function profileMenu(anchor) {
    const t = cur(); if (!t) return null;
    return openMenu('profiles', anchor, (m) => {
      m.classList.add('profiles', 'vendor');
      listDrawn = listKey(t);
      const busy = !!(t.busy || t.attention), mine = t.profile ? t.profile.id : null, wait = busy ? 'Once this turn has ended.' : '';
      // a profile's row: its id, for the focus to stay on it as the list is drawn again (followList), and renamed in it, but
      // the company's, which the company file names; moved in it, the company's too (movable)
      const own = (row, p, desc) => { row.dataset.id = String(p.id); if (!p.company) profileRenamable(row, p, desc); movable(row); m.append(row); };
      // a row of the other vendor's, look its words and its mark: under it the models of profile id, as the host has
      // them, asked for each time it opens (R45): until they come, "default" alone; drawn again as they do
      // (followList), with no second ask. more: what the switch says beside the profile
      const across = (name, look, vendor, id, more) => {
        const go = (model, effort) => vscode.postMessage(Object.assign({ type: 'switchVendor', sid: t.id, kind: vendor, model, effort, profile: id }, more));
        const sub = (sm, again) => {
          const models = modelsOf(cur(), id);
          modelsShown = { id, list: JSON.stringify(models), fill: sub };
          if (!again) vscode.postMessage({ type: 'profileModels', sid: t.id, id });
          sm.append(el('div', 'h', 'Continue on ' + VNAME[vendor]));
          sm.append(el('div', 'note', 'Click the ' + (more && more.group !== undefined ? 'group' : 'profile') + ' for the model last used on it, a model for its default effort, or › for a specific effort. ' + VNAME[vendor] + ' reads the conversation so far with your next message.'));
          modelRows(sm, models, go);
        };
        return item(name, Object.assign(look, { disabled: busy, desc: wait, submenu: sub, pick: () => go(null, null) }));
      };
      const follows = followedBy(t);
      // g: the group profile p is in, if any
      const profileRow = (p, g) => {
        const name = String(p.name), look = { mark: markBadge(p.icon, p.vendor), hint: g ? '' : wayLabel(p.way), title: profileTitle(p.id, name) }, here = p.vendor === t.kind;
        const row = here ? item(name, Object.assign(look, { radio: true, checked: p.id === mine && !follows, pick: () => vscode.postMessage({ type: 'setProfile', sid: t.id, id: p.id }) }))
          : across(name, look, p.vendor, p.id, g ? { alone: true } : null);
        if (g) {
          const id = String(p.id), resets = Object.prototype.hasOwnProperty.call(g.resets, id) ? g.resets[id] : '';
          memberRow(row, p.id, t.group && t.group.key === g.key ? t.group.rows : g.rows); row.dataset.of = GROUP + g.key;
          dueLine(row, name, g.due.includes(id), resets, (on) => vscode.postMessage({ type: 'profileDue', id, on }));
        }
        own(row, p, here ? '' : wait);
      };
      for (const { p, g, members } of blocks()) {
        if (!g) { profileRow(p); continue; }
        const claude = t.kind === 'claude', row = groupRow(g, claude
          ? item(String(g.name), Object.assign(groupLook(g, p), { radio: true, checked: follows === g, pick: () => vscode.postMessage({ type: 'setProfile', sid: t.id, group: g.key }) }))
          : across(String(g.name), groupLook(g, p), 'claude', g.to, { group: g.key }));
        row.dataset.first = String(p.id); groupRenamable(row, g, claude ? '' : wait); movable(row); m.append(row);
        for (const q of members) profileRow(q, g);
      }
      const add = item('＋ Add a profile…', { mark: null, pick: () => vscode.postMessage({ type: 'addProfile', sid: t.id }) });
      add.classList.add('add'); m.append(add);
      // the plug at the end of its row (Sean, 2026-12-05: "can we have the connections(power plug) icon on the same line of
      // Add profile from the composer?"), while Agentic Works' Connections page is there: the page, at this tab's profile
      // row, as the Sessions view's plug opens it for the active tab. ArrowRight on Add reaches it, ArrowLeft goes back
      if (connectionsPage) {
        const plug = el('button', 'plug');
        plug.type = 'button'; plug.tabIndex = -1; plug.title = 'Connections, at this tab\\'s profile'; plug.setAttribute('aria-label', 'Connections'); plug.innerHTML = SVG.plug;
        plug.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); vscode.postMessage({ type: 'openConnections', sid: t.id }); });
        plug.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); plug.click(); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); add.focus(); }
        });
        add.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && e.target === add) { e.preventDefault(); e.stopPropagation(); plug.focus(); } });
        add.append(plug);
      }
      if (canGroup.length < 2) return;
      const make = item('＋ New group…', { mark: null, pick: newGroupForm });
      make.classList.add('newgroup'); m.append(make);
    });
  }
  /** The footer's list in New group…'s place, the focus on the row known by key (rowKey), else the first to pick. */
  function backToList(key) {
    const m = profileMenu($mp), rows = m ? [...m.querySelectorAll(':scope > .it')] : [];
    const row = rows.find((n) => rowKey(n) === key) || rows.find((n) => !n.classList.contains('dis'));
    if (row) row.focus();
  }
  /**
   * New group… (note 232), a menu of its own in the list's place, so that nothing the host sends draws over what is
   * typed and ticked: a name, and the accounts that can have a label, ticked in the order to use them, each box its
   * account's place, and each with its Due date, as the group it is in now has it, off in none. Create sends them
   * (newGroup), with the Due dates of those ticked, and waits for the answer (groupMade). This tab then follows the
   * group, if it is on one of them, and no other tab does. ‹ and Escape go back to the list.
   */
  function newGroupForm() {
    const t = cur(), ticked = [], due = new Set(groups.flatMap((g) => g.due)), rows = new Map(), box = el('input', 'newname'), err = el('div', 'err'), create = el('button', 'create', 'Create');
    const sync = () => {
      for (const [id, { row, name }] of rows) {
        const place = ticked.indexOf(id) + 1;
        row.querySelector('.ck').textContent = place ? String(place) : '';
        row.setAttribute('aria-checked', String(place > 0)); row.setAttribute('aria-label', name + (place ? ', ' + place : ''));
      }
      create.disabled = !!form.making || !cleanLabel(box.value) || ticked.length < 2;
    };
    const say = (text) => { err.textContent = text; err.hidden = !text; };
    const changed = () => { say(''); sync(); };
    const tick = (id) => { const at = ticked.indexOf(id); if (at < 0) ticked.push(id); else ticked.splice(at, 1); changed(); };
    const m = openMenu('newgroup', $mp, (m) => {
      m.classList.add('profiles', 'vendor', 'groupform'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'New group');
      m.addEventListener('click', (e) => e.stopPropagation());   // none in it closes it
      const head = el('div', 'formhead'), back = el('button', '', '‹'), line = el('label', 'formname', 'Name'), foot = el('div', 'formfoot');
      back.type = 'button'; back.title = 'Back'; back.setAttribute('aria-label', 'Back');
      back.addEventListener('click', () => backToList('+newgroup'));
      box.type = 'text'; box.maxLength = LABEL_MAX; box.spellcheck = false; box.addEventListener('input', changed);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); create.click(); } });
      err.setAttribute('role', 'alert');
      create.type = 'button';
      create.addEventListener('click', () => {
        form.making = GROUP + labelKey(box.value); sync();
        vscode.postMessage({ type: 'newGroup', sid: t.id, name: cleanLabel(box.value), ids: ticked.slice(), due: ticked.filter((id) => due.has(id)) });
      });
      head.append(back, el('span', '', 'New group')); line.append(box); foot.append(create);
      m.append(head, line, err, el('div', 'note', 'Accounts: tick them in the order to use them'));
      for (const { id, label, resets } of canGroup) {
        const p = profiles.find((q) => q && q.id === id); if (!p) continue;
        const name = String(p.name), row = item(name, { mark: markBadge(p.icon, p.vendor), hint: String(label), title: name, stay: true, pick: () => tick(id) });
        const drawDue = () => dueLine(row, name, due.has(id), resets, (on) => { if (on) due.add(id); else due.delete(id); drawDue(); changed(); });
        drawDue();
        // the label it has now, which it would leave: the row's own name (sync) is all that is spoken else
        if (label) row.setAttribute('aria-description', 'Label: ' + label);
        row.setAttribute('role', 'checkbox'); rows.set(id, { row, name }); m.append(row);
      }
      m.append(foot);
    });
    form = { making: '', failed: (text) => { form.making = ''; changed(); say(text); if (!m.contains(document.activeElement)) box.focus(); } };
    say(''); sync(); keepWidth();
    // no higher than the window at any time: on a tablet the keyboard that comes up for the name makes it lower
    if (m.style.bottom) m.style.maxHeight = 'calc(100vh - ' + (parseFloat(m.style.bottom) + 8) + 'px)';
    box.focus();
  }
  /** How it went. Made: the tabs came first, so the list, in the form's place, has the group. Else why, in the form. */
  function groupMade(m) {
    if (!form || !form.making) return;   // closed since
    if (m.error) form.failed(String(m.error)); else backToList(form.making);
  }
  /** The models loaded for profile id for the "+" list (the host's newTab); none yet, "default" alone. */
  function newTabModels(id) {
    return Object.prototype.hasOwnProperty.call(newTab, id) && Array.isArray(newTab[id]) && newTab[id].length ? newTab[id] : [{ value: '', label: 'default', efforts: [], defaultEffort: '' }];
  }
  // The "+" list (note 221): every profile, each with its models and their efforts, to open a tab on; a vendor with no
  // profile keeps its row. Never ticked, renamed or moved: nothing here is a tab's; none is added here either (Sean,
  // 2026-12-23: "it's confusing to understand what it does"), but from the list below the message box, or on the
  // Connections page. Above them a box for the tab's name (Sean, 2026-12-22: "can we allow editing the tab name?"),
  // which every pick takes with it; Enter in it picks the first row. Left empty, the tab is named from its first
  // message. A group is there as in the footer's list: its row opens a tab that follows it (note 232). typed: what a
  // list drawn again had in it.
  function newTabMenu(anchor, typed) {
    return openMenu('newtab', anchor, (m) => {
      m.classList.add('profiles', 'vendor');
      newTabDrawn = JSON.stringify([profiles, groups]);
      const box = el('input', 'newname');
      box.type = 'text'; box.value = typed || ''; box.maxLength = TYPED; box.spellcheck = false; box.placeholder = 'Name (optional)';
      box.setAttribute('aria-label', 'Name of the new tab'); box.title = 'The new tab\\'s name. Left empty, it is named from its first message. Enter opens the tab on the first row below.';
      const open = (msg) => { const name = box.value.trim(); vscode.postMessage(name ? Object.assign(msg, { name }) : msg); };
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') return;   // the page's: it closes the list
        e.stopPropagation();
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) { e.preventDefault(); moveMenuItem(box, e.key === 'ArrowDown' ? 1 : -1); }
        else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); m.querySelector('.it').click(); }
      });
      box.addEventListener('click', (e) => e.stopPropagation());
      box.addEventListener('mouseenter', () => closeSubmenu());
      m.append(box, el('div', 'h', 'New tab on'));
      const has = { claude: false, codex: false };
      // a row that opens a tab on, { profile } or { group }; under it the models of profile id, asked for each time it
      // opens, drawn again as they come (followNewTab), with no second ask
      const opens = (name, look, vendor, id, on) => {
        has[vendor] = true;
        const go = (model, effort) => open({ type: 'new', kind: vendor, ...on, ...(model === undefined ? {} : { model, effort }) });
        const sub = (sm, again) => {
          const models = newTabModels(id);
          modelsShown = { id, list: JSON.stringify(models), fill: sub };
          if (!again) vscode.postMessage({ type: 'profileModels', id });
          sm.append(el('div', 'note', vendor === 'claude'
            ? 'Click the ' + (on.group !== undefined ? 'group' : 'profile') + ' for the model and effort last used on it, a model for its default effort, or › for a specific effort.'
            : 'Click the profile for the default model, a model for its default effort, or › for a specific effort.'));
          modelRows(sm, models, go);
        };
        return item(name, Object.assign(look, { submenu: sub, pick: () => go() }));
      };
      const profileRow = (p, g) => {
        const name = String(p.name), row = opens(name, { mark: markBadge(p.icon, p.vendor), hint: g ? '' : wayLabel(p.way), title: profileTitle(p.id, name) }, p.vendor, p.id, { profile: p.id });
        row.dataset.id = String(p.id); m.append(g ? memberRow(row, p.id, g.rows) : row);
      };
      for (const { p, g, members } of blocks()) {
        if (!g) { profileRow(p); continue; }
        m.append(groupRow(g, opens(String(g.name), groupLook(g, p), 'claude', g.to, { group: g.key })));
        for (const q of members) profileRow(q, g);
      }
      for (const kind of ['claude', 'codex']) if (!has[kind]) m.append(item(VNAME[kind] + ' tab', { mark: badge(kind), hint: 'no profile', pick: () => open({ type: 'new', kind }) }));
      if (!recent) return;
      const every = item('All sessions…', { mark: el('span', '', '🔍'), title: 'Search, rename or delete any session of this folder', stay: true, pick: showAll });
      every.dataset.id = '+all'; m.append(el('div', 'msep'), el('div', 'h', 'Go back to'), every);
      recentRows(m, every);
    });
  }
  /** The row of a session of this folder, p, in the "+" list or in that of every session: a click opens it. */
  function pastItem(p, title) {
    const row = item(title, { mark: badge(p.kind), hint: p.elsewhere ? openIn(p) : [openIn(p), p.when].filter(Boolean).join(' · '), pick: () => vscode.postMessage({ type: 'openRecent', key: p.key }) });
    row.classList.toggle('there', !!p.elsewhere);
    return row;
  }
  /** The sessions to go back to in the "+" list m, before its row every: what recent has now, in place of what was drawn. */
  function recentRows(m, every) {
    for (const n of m.querySelectorAll(':scope > .past')) n.remove();
    const put = (n) => { n.classList.add('past'); m.insertBefore(n, every); }, note = (text) => put(el('div', 'note', text));
    if (!recent.rows) { note('Reading…'); return; }
    for (const g of recent.windows) put(windowItems(g));
    for (const p of recent.rows) {
      const title = p.title || '(untitled)', row = pastItem(p, title); row.title = tipOf(p, title);
      row.dataset.id = 'past:' + p.key; put(row);
    }
    if (recent.failed.length) note('The sessions of ' + recent.failed.map((k) => (k === 'claude' ? 'Claude Code' : 'Codex')).join(' and ') + ' could not be read.');
    else if (!recent.rows.length) note('No closed sessions in this folder.');
  }
  /** The host has read them: into the list, if it is still open. Nothing else in it is drawn again, so a name being typed stays. */
  function gotRecent(m) {
    if (!recent) return;
    recent = { rows: m.rows || [], failed: m.failed || [], windows: m.windows || [] };
    if (menuOwner !== 'newtab') return;
    // as wide as it opened, where it was placed: a long name is cut, and doesn't push it past the window's edge
    // (rounded up: a fraction less would cut the profile's name that made it so wide)
    keepWidth();
    recentRows(menu, menu.querySelector('[data-id="+all"]'));
  }
  function keepWidth() { const w = menu.getBoundingClientRect().width; if (w > 0) { menu.style.boxSizing = 'border-box'; menu.style.width = Math.ceil(w) + 'px'; } }
  /**
   * All sessions…, in the "+" list's place (Sean, 2026-12-24, of VS Code's box at the top of the window: "ugly. can we do
   * in place?"), just as wide: ‹ back, a box to search, and every session of the folder, asked of the host each time. The
   * list under it stays as it was, the name typed too, for ‹ or Escape. A row opens its session, or the tab it is open in;
   * its ✎ (F2) makes its name a field, and its bin (Delete) asks in the row.
   */
  const allBox = () => (menu && menuOwner === 'newtab' ? menu.querySelector('.allbox') : null);
  function showAll() {
    if (!menu || menuOwner !== 'newtab' || allBox()) return;
    closeSubmenu(); keepWidth();
    all = { rows: null, failed: [], end: null };
    const box = el('div', 'allbox'), head = el('div', 'allhead'), back = el('button', '', '‹'), find = el('input', 'newname find');
    back.type = 'button'; back.title = 'Back'; back.setAttribute('aria-label', 'Back');
    back.addEventListener('click', leaveAll);
    find.type = 'text'; find.spellcheck = false; find.placeholder = 'Search sessions…'; find.setAttribute('aria-label', 'Search sessions');
    find.addEventListener('input', findAll);
    find.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return;   // the page's: back to the list
      e.stopPropagation();
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) { e.preventDefault(); moveMenuItem(find, e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const first = [...box.querySelectorAll('.it')].find((r) => !r.hidden); if (first) first.click(); }
    });
    box.addEventListener('click', (e) => e.stopPropagation());   // none in it closes the list
    head.append(back, find); box.append(head, el('div', 'list'));
    menu.append(box); menu.classList.add('showall'); menu.scrollTop = 0;
    drawAll(); find.focus();
    vscode.postMessage({ type: 'allSessions' });
  }
  /** Back to the "+" list, its All sessions… row focused; drawn again if the profiles changed meanwhile (followNewTab). */
  function leaveAll() {
    const box = allBox(); if (!box) return;
    box.remove(); menu.classList.remove('showall'); all = null;
    menu.querySelector('[data-id="+all"]').focus();
    followNewTab();
  }
  function gotAll(m) {
    if (!allBox()) return;
    all.rows = m.rows || []; all.failed = m.failed || []; all.windows = m.windows || [];
    drawAll();
  }
  function drawAll() {
    const list = allBox().querySelector('.list'), note = (text) => { const n = el('div', 'note', text); list.append(n); return n; };
    list.textContent = ''; all.end = null;
    if (!all.rows) { note('Reading…'); return; }
    for (const g of all.windows) list.append(windowItems(g));
    for (const p of all.rows) list.append(allRow(p));
    note('No session matches.').classList.add('nomatch');
    if (all.failed.length) note('The sessions of ' + all.failed.map((k) => (k === 'claude' ? 'Claude Code' : 'Codex')).join(' and ') + ' could not be read.');
    else if (!all.rows.length) note('No past sessions in this folder.');
    findAll();
  }
  /** Those with every word typed in their name, their agent's or "open"; and the windows that have one (sayChat). */
  function findAll() {
    const box = allBox(), words = box.querySelector('.find').value.toLowerCase().split(' ').filter(Boolean), none = box.querySelector('.nomatch');
    if (!all.rows) return;
    let shown = 0;
    for (const r of box.querySelectorAll('.it')) { r.hidden = !words.every((w) => r.dataset.t.includes(w)); if (!r.hidden) shown++; }
    for (const w of box.querySelectorAll('.win')) w.hidden = words.length > 0 && !w.querySelector('.it:not([hidden])');
    none.hidden = shown > 0 || !box.querySelector('.it');
  }
  const keyed = (key) => [...allBox().querySelectorAll('.it')].find((r) => r.dataset.id === 'all:' + key);
  function allRow(p) {
    const name = () => p.title || '(untitled)';
    const row = pastItem(p, name()), l = row.querySelector('.l'), nm = el('span', 'nm'), pen = el('button', 'ren', '✎'), bin = el('button', 'ren');
    row.dataset.id = 'all:' + p.key; row.setAttribute('aria-keyshortcuts', 'F2 Delete');
    row.named = () => { l.textContent = name(); row.title = tipOf(p, name(), p.how); row.dataset.t = [name(), p.how, openIn(p)].join(' ').toLowerCase(); };
    row.named();
    bin.innerHTML = SVG.bin; pen.title = 'Rename this session (F2)'; bin.title = 'Delete this session (Delete)';
    for (const b of [pen, bin]) { b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); }
    l.replaceWith(nm); nm.append(l, pen, bin);
    /** One row at a time: what another is asking or has half typed goes, unsaved. */
    const begin = (cls, end) => { if (all.end) all.end(); row.classList.add(cls); all.end = () => { all.end = null; row.classList.remove(cls); rowLine(row, ''); if (end) end(); }; };
    const rename = () => {
      const f = el('input'); f.type = 'text'; f.value = name(); f.maxLength = TYPED; f.spellcheck = false; f.setAttribute('aria-label', 'New name for ' + name());
      begin('editing', () => f.remove());
      nm.append(f); rowLine(row, 'Enter saves · Escape cancels');
      f.addEventListener('click', (e) => e.stopPropagation());
      // its keys are its own: not the row's, nor the list's Escape
      f.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key !== 'Escape' && (e.key !== 'Enter' || e.isComposing)) return;
        e.preventDefault();
        const typed = f.value.trim();
        if (e.key === 'Enter' && !typed) { rowLine(row, 'A name cannot be empty.', true); return; }
        all.end(); row.focus();
        if (e.key === 'Enter' && typed !== name()) { l.textContent = typed; vscode.postMessage({ type: 'renameListed', key: p.key, title: typed }); }
      });
      f.focus(); f.select();
    };
    row.ask = () => {
      if (p.elsewhere) { rowLine(row, closeFirst(p.elsewhere), true); return; }   // that window's to end first: he isn't asked
      const vendor = p.kind === 'claude' ? 'Claude Code' : 'Codex';
      begin('asking'); rowLine(row, 'Delete for good?' + (p.tab ? ' Its tab closes too.' : ''));
      const d = row.querySelector(':scope > .d'), yes = el('button', 'yes', 'Delete'), no = el('button', '', 'Cancel');
      const btns = el('div', 'sure'); btns.append(yes, no); d.append(btns); yes.type = no.type = 'button';
      yes.title = vendor + "'s record of this session is removed from this machine and cannot be brought back.";
      no.addEventListener('click', (e) => { e.stopPropagation(); all.end(); row.focus(); });
      yes.addEventListener('click', (e) => {
        e.stopPropagation(); all.end();
        row.classList.add('asking'); rowLine(row, 'Deleting…'); row.focus();   // no click opens it till the host has answered (gotListed)
        vscode.postMessage({ type: 'deleteListed', key: p.key, tab: !!p.tab });
      });
      d.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); no.click(); }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); (e.target === yes ? no : yes).focus(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); }
      });
      no.focus();
    };
    const idle = () => !row.classList.contains('asking') && !row.classList.contains('editing');
    pen.addEventListener('click', (e) => { e.stopPropagation(); if (idle()) rename(); });
    bin.addEventListener('click', (e) => { e.stopPropagation(); if (idle()) row.ask(); });
    row.addEventListener('keydown', (e) => { if (e.target !== row || (e.key !== 'F2' && e.key !== 'Delete') || !idle()) return; e.preventDefault(); e.stopPropagation(); if (e.key === 'F2') rename(); else row.ask(); });
    return row;
  }
  /**
   * What the host did with a rename or a delete there: { key, title } named so, { key, gone } deleted, { key, ask } a tab
   * was opened on it since, so it is asked about again; error, why it couldn't be. The sessions to go back to follow.
   */
  function gotListed(m) {
    if (recent && recent.rows) {
      if (m.gone) recent.rows = recent.rows.filter((r) => r.key !== m.key);
      else for (const r of recent.rows) if (r.key === m.key && m.title !== undefined) r.title = m.title;
      if (menuOwner === 'newtab') recentRows(menu, menu.querySelector('[data-id="+all"]'));
    }
    if (!allBox() || !all.rows) return;
    const p = all.rows.find((r) => r.key === m.key), row = keyed(m.key); if (!p) return;
    if (m.gone) {
      const had = row.contains(document.activeElement);
      all.rows = all.rows.filter((r) => r !== p); row.remove(); findAll();
      if (!all.rows.length) drawAll();
      if (had) allBox().querySelector('.find').focus();
      return;
    }
    if (m.title !== undefined) { p.title = m.title; row.named(); }
    if (row.classList.contains('asking') && m.title === undefined) { row.classList.remove('asking'); rowLine(row, ''); }
    if (m.ask) { p.tab = p.open = true; row.ask(); }
    else if (m.error && row.querySelector('.sure')) { all.end(); rowLine(row, m.error.charAt(0).toUpperCase() + m.error.slice(1), true); row.focus(); }   // a rename that failed, the bin pressed since
    else if (m.error) rowLine(row, m.error.charAt(0).toUpperCase() + m.error.slice(1), true);
  }
  /** The "+" list, opened by the user: its name box has the focus. back: with the sessions to go back to. */
  function openNewTabMenu(anchor, back) { recent = back ? { rows: null, failed: [] } : null; const m = newTabMenu(anchor); if (m) m.querySelector('.newname').focus(); return m; }
  /**
   * An open "+" list follows the host's tabs message: drawn again when the profiles or their groups changed
   * (one removed in another window is no longer there to pick), the name typed kept, and the focus on the same row or
   * in the name's box; else its open submenu, when the host has sent that profile's models.
   */
  function followNewTab() {
    if (!menu || menuOwner !== 'newtab' || allBox()) return;   // with every session in its place, once back (leaveAll)
    const focused = (sel) => !!(document.activeElement && document.activeElement.closest(sel));
    if (JSON.stringify([profiles, groups]) !== newTabDrawn) {
      const anchor = menuAnchor, inside = focused('#menu, #submenu, #submenu2');
      const rowKey = (n) => (n ? n.dataset.id || n.dataset.group || (n.classList.contains('add') ? '+add' : n.querySelector('.l').textContent) : '');
      const was = rowKey(document.activeElement && document.activeElement.closest('#menu .it') || (focused('#submenu, #submenu2') ? submenuParent : null));
      const box = menu.querySelector('.newname'), typing = document.activeElement === box, caret = [box.selectionStart, box.selectionEnd];
      closeMenu();
      const m = newTabMenu(anchor, box.value), rows = m ? [...m.querySelectorAll('.it')] : [];
      const back = (was && rows.find((n) => rowKey(n) === was)) || (m && m.querySelector('.it'));
      if (typing && m) { const b = m.querySelector('.newname'); b.focus(); b.setSelectionRange(...caret); }
      else if (inside && back) back.focus();
      return;
    }
    if (modelsShown && submenuParent && JSON.stringify(newTabModels(modelsShown.id)) !== modelsShown.list) openSubmenu(submenuParent, modelsShown.fill, focused('#submenu, #submenu2'), true);
  }
  $mp.addEventListener('click', (e) => { e.stopPropagation(); profileMenu($mp); });
  $mp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    const m = profileMenu($mp), first = m && m.querySelector('.it:not(.dis)'); if (first) first.focus();
  });
  /**
   * An open list follows the host's tabs message: drawn again when the profiles, their groups and what those rows say,
   * the tab's own or its turn have changed
   * (one removed in another window is no longer there to pick), the focus kept in it; else its open submenu, when the
   * host has sent more of that profile's models (R45).
   */
  function followList() {
    const t = cur();
    // a name being typed, a row dragged, or moves the host hasn't answered: caught up once they are done (renamable,
    // pointerup, profileMoved)
    if (!t || !menu || menuOwner !== 'profiles' || renaming || (drag && drag.on) || moving) return;
    const focused = (sel) => !!(document.activeElement && document.activeElement.closest(sel));
    if (listKey(t) !== listDrawn) {
      // the focus stays where it was: on the same profile's row (the one renamed, say) or its switch, a group's, also under the key a
      // rename gave it, Add or New group…; else the first to pick
      const anchor = menuAnchor, inside = focused('#menu, #submenu, #submenu2');
      const was = rowKey(document.activeElement && document.activeElement.closest('#menu > .it') || (focused('#submenu, #submenu2') ? submenuParent : null)), switching = focused('#menu .due');
      closeMenu();
      const m = profileMenu(anchor), rows = m ? [...m.querySelectorAll(':scope > .it')] : [];
      const on = (key) => rows.find((n) => rowKey(n) === key && n.tabIndex >= 0);
      const back = (was && (on(was) || (regrouped && regrouped.from === was && on(regrouped.to)))) || (m && m.querySelector('.it:not(.dis)'));
      if (inside && back) ((switching && back.querySelector('.due button')) || back).focus();
      return;
    }
    if (modelsShown && submenuParent && JSON.stringify(modelsOf(t, modelsShown.id)) !== modelsShown.list) openSubmenu(submenuParent, modelsShown.fill, focused('#submenu, #submenu2'), true);
  }
  // the footer's reading opens the usage panel, where refresh and login are buttons; on the company's profile its budget's
  // two sign-in states keep their own click (note 231), and the usage page is the panel's Budget row's link
  function muActivate() {
    const t = cur(), b = gwBudget(t);
    if (!t) return;
    if (!b) togglePlan(t.id);
    else if (b.action === 'signIn') vscode.postMessage({ type: 'budgetSignIn' });
    else if (b.action === 'panel') togglePlan(t.id);
  }
  $mu.addEventListener('click', muActivate);
  $mu.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); muActivate(); } });

  window.addEventListener('message', (e) => {
    const m = e.data; if (!m) return;
    if (m.type === 'tabs') { if (Array.isArray(m.profiles)) profiles = m.profiles; groups = Array.isArray(m.groups) ? m.groups : []; canGroup = Array.isArray(m.canGroup) ? m.canGroup : []; if (m.newTab && typeof m.newTab === 'object' && !Array.isArray(m.newTab)) newTab = m.newTab; applyTabs(m.tabs, m.active, m.single); forgetClosed(); followList(); followNewTab(); }
    // the editor title bar's "+": the page has no tab strip; all: Agents: Sessions…, every session in the list at once
    if (m.type === 'openNewTab') { const was = document.activeElement; if (m.all) closeMenu(); if (openNewTabMenu($('nt-anchor'), m.recent === true)) { ntBefore = was; if (m.all) showAll(); } }
    if (m.type === 'recent') gotRecent(m);
    if (m.type === 'allSessions') gotAll(m);
    if (m.type === 'listed') gotListed(m);
    if (m.type === 'forkDone') { const p = panes.get(m.sid); if (p) for (const b of p.log.querySelectorAll('.acts .fork')) if (b.forkAt === m.at) b.disabled = false; }
    if (m.type === 'past') drawExplorer(m);
    else if (m.type === 'todo') todoCame(m);
    else if (m.type === 'rules') { explorer.rules = m.rules || []; rulesChanged(); }
    else if (m.type === 'repos') reposChanged(m.repos);
    else if (m.type === 'sessions') sessionsChanged(m);
    else if (m.type === 'waits') { explorer.waits = m.waits || {}; sessionsAgain(); }
    else if (m.type === 'windows') windowsChanged(m);
    else if (m.type === 'trim') trimChanged(m.trim);
    else if (m.type === 'keep') keepChanged(m.keep);
    else if (m.type === 'event') onEvent(m.sid, m.ev);
    else if (m.type === 'sent') { if (SHARED) tookTo(m.n); else taken(m.sid); }
    else if (m.type === 'frame') framed(m);
    else if (m.type === 'profileRenamed' || m.type === 'groupRenamed') { if (m.error) renameFailed(m); }   // how a rename in the list went (renamable); saved, its tabs message has the name
    else if (m.type === 'groupMade') groupMade(m);
    else if (m.type === 'profileMoved') profileMoved(m);   // how a move in the list went (moveRow); saved, its tabs message has the order
    else if (m.type === 'profileDue') { if (m.error) dueFailed(m); }   // how a Due date switched in the list went (dueLine); kept, its tabs message has it
    else if (m.type === 'connectionsPage') { connectionsPage = m.has === true; followList(); }   // the plug on Add's row, drawn or not
    else if (m.type === 'budget') { budget = m.budget || null; applyMeter(); }
    else if (m.type === 'meter') {
      meters.claude = m.meter || null; if ('codex' in m) meters.codex = m.codex || null;
      if ('byProfile' in m) byProfile = m.byProfile && typeof m.byProfile === 'object' ? m.byProfile : {};
      if ('cost' in m) cost = m.cost || null;
      applyMeter();
    }
    // a message waits for this tab's profile to be picked, or a tab opens with none (R15, design 230: open on Add): the
    // list, on the pill, unless it is open already, its ＋ Add a profile… focused (R53)
    else if (m.type === 'openProfiles') {
      const t = cur();
      if (t && t.id === m.sid && menuOwner !== 'profiles' && profileMenu($mp)) takeKeyboard(() => menu && menu.querySelector('.it.add'));
    }
    else if (m.type === 'subagentUsage') { const p = panes.get(m.sid); if (p) { p.mxData = m; if (p.mxOpen) drawUsage(p); } }
    else if (m.type === 'indexStatus') {
      const p = panes.get(m.sid);
      if (p) {
        p.ixData = m;
        if ('totals' in m) p.ixTotals = { totals: m.totals, why: m.totalsWhy || null };   // kept through the polls, which do not count them
        if ('indexing' in m) setIndexing(m.indexing); else if (p.ixOpen) drawIndex(p);   // setIndexing redraws the open panels
      }
    }
    else if (m.type === 'indexing') setIndexing(m.indexing);   // what the indexer does, as it changes (note 241)
    else if (m.type === 'commands') { commands[m.kind] = m.list || []; syncComposer(); }
    else if (m.type === 'secretCheck') {
      const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []), perTab = {};
      for (const [sid, t] of Object.entries(m.perTab && typeof m.perTab === 'object' ? m.perTab : {})) if (t && typeof t === 'object') perTab[sid] = { enabled: t.enabled !== false, ignore: strs(t.ignore) };
      secretCfg = { enabled: m.enabled !== false, ignore: strs(m.ignore), allowed: new Set(Array.isArray(m.allowed) ? m.allowed : []), perTab };
    }
    else if (m.type === 'foundFiles') { const p = panes.get(m.sid); if (p) fileMarks.found(p.log, Array.isArray(m.asked) ? m.asked : [], m.files || {}); }
    else if (m.type === 'linkRules') {
      const r = m.rules && typeof m.rules === 'object' ? m.rules : {};
      linkRules = { site: typeof r.site === 'string' ? r.site : null, pages: r.pages === true, projects: Array.isArray(r.projects) ? r.projects : [] };
      for (const p of panes.values()) p.log.querySelectorAll('.msg.assistant.md, .msg.user').forEach(ticketed);
    }
  });
  $send.innerHTML = SVG.up;
  vscode.postMessage(Object.assign({ type: 'ready', zone: todoZone() }, SHARED ? { key: SHARED.key } : {}));   // another page may have its place by the time that is heard
})();
</script></body></html>`;
}

module.exports = { getHtml };
