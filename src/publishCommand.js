'use strict';
// Agentic Works: Publish Company File (note 822): what would go in, shown before writing, each of the person's changes
// one they can leave out; the company's name when there's no company file, and its icon when none is named; then a path
// to write to, remembered for the next Publish. The work is src/publish.js's; this is the window's side of it.
const os = require('node:os');
const path = require('node:path');
const { companyFile, readCompany } = require('./company');
const { installOf, readChoices, choicesNow, settingNow } = require('./companyChoices');
const { ARCHIVE_EXT } = require('./companyArchive');
const { gather, build, needsIcon, writeOut, readActivityBar, ACTIVITY_BAR_KEY } = require('./publish');

const TARGET_KEY = 'agenticWorks.publish.target';
const PART_NAMES = { agents: 'Agents', email: 'Email', jira: 'Jira', pullRequests: 'Pull Requests', repos: 'Repos', teams: 'Teams' };

// a change in plain words
function describe({ key, value }) {
  const part = key.match(/^agenticWorks\.(\w+)\.enabled$/);
  if (part) return `${PART_NAMES[part[1]] || part[1]}: ${value ? 'on' : 'off'}`;
  if (key === 'workbench.statusBar.visible') return `Status bar: ${value ? 'shown' : 'hidden'}`;
  if (key === 'agenticWorks.agents.claudeTabButton') return `New Claude tab button: ${value ? 'shown' : 'hidden'}`;
  if (key === 'agenticWorks.agents.codexTabButton') return `New Codex tab button: ${value ? 'shown' : 'hidden'}`;
  if (key === 'agenticWorks.getStarted.stepsOff') return `Get started steps left out: ${value.length ? value.join(', ') : 'none'}`;
  if (key === 'agents.trimTranscripts.enabled') return `Trim old transcripts: ${value ? 'on' : 'off'}`;
  if (key === 'agents.trimTranscripts.days') return `Trim old transcripts to: ${value} days`;
  if (key === 'agents.trimTranscripts.megabytes') return `Trim old transcripts over: ${value} MB`;
  if (key === 'teams.calendar.rooms') return `Meeting rooms' names start with: ${value}`;
  if (key === 'agenticWorks.keepSignIns') return `Keep sign-ins in VS Code: ${value ? 'on' : 'off'}`;
  if (key === ACTIVITY_BAR_KEY) return `Activity bar: ${value.join(', ')}`;
  return `${key}: ${JSON.stringify(value)}`;
}

// The company's icon: { light, dark? }, paths of .svg files; null for no icon; undefined when a question is put away,
// which stops Publish as at its other questions. An SVG only: the activity bar takes nothing else.
async function askIcon(window) {
  const title = 'Publish Company File: company icon';
  const choose = async (t) => {
    const uris = await window.showOpenDialog({ title: t, openLabel: 'Use This Icon', canSelectMany: false, filters: { SVG: ['svg'] } });
    return uris && uris[0] ? uris[0].fsPath : undefined;
  };
  const own = { label: 'Choose an SVG…', detail: "Shown on the activity bar in place of the bird, and on Claude tabs that use the company's gateway" };
  const none = { label: 'No icon', detail: 'People see the bird' };
  const picked = await window.showQuickPick([own, none], { title, placeHolder: "The company's icon (optional)" });
  if (!picked) return undefined;
  if (picked === none) return null;
  const light = await choose(title);
  if (!light) return undefined;
  const darkTitle = `${title} for dark themes`;
  const same = { label: 'Use the same file', detail: 'A dark icon is hard to see on a dark tab' };
  const other = { label: 'Choose another SVG…', detail: 'Shown on tabs in dark themes, such as a white version' };
  const theme = await window.showQuickPick([same, other], { title: darkTitle, placeHolder: 'The icon in dark themes' });
  if (!theme) return undefined;
  if (theme === same) return { light };
  const dark = await choose(darkTitle);
  return dark ? { light, dark } : undefined;
}

async function publishCompany({ vscode, context, home = os.homedir(), findSecrets }) {
  const file = companyFile({ home });
  const read = readCompany(file, { home });
  if (!read.ok && !read.missing) {
    vscode.window.showErrorMessage(`Publish stopped: the company file can't be used (${read.error}).`);
    return;
  }
  const install = installOf(context, { home });
  // read only with no company file: with one, the person's recorded change to the bar is what goes in
  const found = read.ok ? null : await readActivityBar(install);
  const choices = choicesNow(readChoices(install.choices), read.ok ? read.company : {}, (key) => settingNow(vscode.workspace.getConfiguration(), key));
  const g = gather({ company: read.ok ? read.company : null, companyPath: read.ok ? file : null,
    choices, readActivityBar: () => found && found.bar });

  // the preview, first what always goes in and what doesn't, which can't be changed here: a message to read
  const lines = [];
  if (g.json) {
    const sections = Object.keys(g.json).filter((x) => !['version', 'published'].includes(x));
    lines.push(`From the company file: ${sections.join(', ')}.`);
    if (g.files.length) lines.push(`${g.files.length} file${g.files.length === 1 ? '' : 's'} beside it: ${g.files.map((f) => f.name).join(', ')}.`);
  } else {
    lines.push('There is no company file: a new one is made from your changes.');
  }
  if (g.leftOut && g.leftOut.length) lines.push(`Left out, each person's own: ${g.leftOut.join(', ')}.`);
  if (g.mustBeThere.length) lines.push(`Must be on each laptop already: ${g.mustBeThere.join(', ')}.`);
  if (!g.activityBarRead) lines.push('The activity bar is not carried: it could not be read.');
  lines.push(g.changes.length ? 'Next, choose which of your changes go in.' : 'You have no changes to add.');
  const go = await vscode.window.showInformationMessage('Publish Company File', { modal: true, detail: lines.join('\n\n') }, 'Continue');
  if (go !== 'Continue') return;

  // then the person's changes, each ticked; one unticked is left out
  let keep = [];
  if (g.changes.length) {
    const picked = await vscode.window.showQuickPick(g.changes.map((c) => ({ label: describe(c), picked: true, change: c.key })),
      { canPickMany: true, title: 'Publish Company File: your changes', placeHolder: 'Untick a change to leave it out' });
    if (!picked) return;
    keep = picked.map((i) => i.change);
  }

  let name;
  if (!g.json) {
    name = await vscode.window.showInputBox({ title: 'Publish Company File', prompt: "The company's name, as people see it",
      validateInput: (v) => (v && v.trim() ? null : 'A company file needs a name') });
    if (!name) return;
  }
  let icon = null;
  if (needsIcon(g.json)) {
    icon = await askIcon(vscode.window);
    if (icon === undefined) return;
  }
  const b = build({ gathered: g, keep, name, icon, findSecrets });
  if (!b.ok) {
    vscode.window.showErrorMessage(`Publish stopped: ${b.error}. Nothing was written.`);
    return;
  }

  const last = context.globalState.get(TARGET_KEY);
  const uri = await vscode.window.showSaveDialog({ title: 'Publish Company File',
    defaultUri: vscode.Uri.file(last || path.join(home, `company${ARCHIVE_EXT}`)),
    filters: { 'Agentic Works company file': [ARCHIVE_EXT.slice(1)] } });
  if (!uri) return;
  const target = uri.fsPath;
  try {
    await writeOut(b.buffer, target);
  } catch (err) {
    vscode.window.showErrorMessage(`The company file could not be written to ${target}: ${err.message}. It is as it was.`);
    return;
  }
  await context.globalState.update(TARGET_KEY, target);
  vscode.window.showInformationMessage(`Published version ${b.version} of the company file to ${target}.`);
}

module.exports = { publishCompany, describe, TARGET_KEY };
