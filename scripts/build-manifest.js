#!/usr/bin/env node
'use strict';
// Builds Agentic Works' root package.json from agentic-works.json and every parts/<name>/ (its part.json and package.json).
// `node scripts/build-manifest.js` writes package.json; `--check` exits 1 if package.json differs from a fresh build.
const fs = require('node:fs');
const path = require('node:path');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

// Parts in folder-name order; each is { name, part, pkg }.
function readParts(root) {
  const dir = path.join(root, 'parts');
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const parts = names.map((name) => {
    const partFile = path.join(dir, name, 'part.json');
    if (!fs.existsSync(partFile)) throw new Error(`parts/${name} has no part.json`);
    const pkgFile = path.join(dir, name, 'package.json');
    if (!fs.existsSync(pkgFile)) throw new Error(`parts/${name} has no package.json`);
    return { name, part: readJson(partFile), pkg: readJson(pkgFile) };
  });
  const byId = new Map();
  for (const p of parts) {
    if (byId.has(p.part.id)) throw new Error(`parts/${byId.get(p.part.id).name} and parts/${p.name} have the same id ${p.part.id}`);
    byId.set(p.part.id, p);
  }
  for (const p of parts) {
    for (const need of p.part.needs || []) {
      if (!byId.has(need)) throw new Error(`parts/${p.name} needs ${need}, which names no part`);
    }
  }
  return parts;
}

// Records which part declared each id of a kind; the same id in two parts throws.
function idRegistry() {
  const seen = new Map();
  return (kind, id, owner) => {
    const key = `${kind}\0${id}`;
    const first = seen.get(key);
    if (first !== undefined && first !== owner) throw new Error(`duplicate ${kind} id ${id} in parts ${first} and ${owner}`);
    seen.set(key, owner);
  };
}

// A part's contributed paths are relative to its folder; the root manifest needs them relative to the root.
const PATH_KEYS = new Set(['icon', 'path', 'image', 'markdown', 'svg', 'light', 'dark']);
const isRelativePath = (s) => typeof s === 'string' && s !== '' && !s.startsWith('$(') && !/^[a-z][a-z0-9+.-]*:/i.test(s) && !path.isAbsolute(s);

// Settings and their defaults are values, not paths, so they are left alone.
const NO_PATHS = new Set(['configuration', 'configurationDefaults']);
// Contribution points this script knows how to merge, gate and rewrite. A part contributing another one
// fails the build, so adding it here is a decision (does it need a `when`? does it carry paths?).
const KNOWN_POINTS = new Set([...NO_PATHS, 'commands', 'keybindings', 'menus', 'views', 'viewsContainers', 'viewsWelcome']);
// Contribution points only agentic-works.contributes.json may use: a walkthrough is Agentic Works', across the parts.
const AGENTIC_WORKS_ONLY = new Set(['walkthroughs']);
const { STEPS_OFF_ALLOWED } = require('../src/company');
const OWN_SETTINGS = {
  // the Agents part reads these two, as it does its own; they are declared here, not in its package.json, because every
  // setting there is `agents.`-prefixed (settingsCarryOver)
  'agenticWorks.agents.claudeTabButton': {
    type: 'boolean',
    default: true,
    description: 'Show the New Claude Tab buttons and menu entries (the gateway\'s too). Turn off to hide them; Claude tabs already open stay.',
  },
  'agenticWorks.agents.codexTabButton': {
    type: 'boolean',
    default: true,
    description: 'Show the New Codex Tab buttons and menu entries. Turn off to hide them; Codex tabs already open stay.',
  },
  'agenticWorks.getStarted.stepsOff': {
    type: 'array',
    items: { type: 'string', enum: STEPS_OFF_ALLOWED },
    uniqueItems: true,
    default: [],
    description: 'Get started steps to leave out: they are not shown, do not count toward finishing the walkthrough, and their Connections rows are left out. A company file can set this.',
  },
  // where the company's published file is, and the version it asks for (src/companySource.js, note 822): the company puts
  // them in place as it does its file (an installer, Intune), so they are the machine's
  'agenticWorks.companySource': {
    type: 'string',
    default: '',
    scope: 'machine',
    markdownDescription: 'Where your company\'s published file is: the path of a `.agenticworks` file, or an `https://` address. At each start Agentic Works takes a newer version from it; when it can\'t be reached, the last copy taken stays in use. Your company usually sets this. [Publish Company File](command:agenticWorks.publishCompany)',
  },
  'agenticWorks.companyVersion': {
    type: 'string',
    default: '',
    scope: 'machine',
    markdownDescription: 'The version of the company file your company asks for: `3` for exactly 3, `>=3` for 3 or later. An install below it says so on the Connections page and keeps working. Your company usually sets this.',
  },
  // the long-lived part of the tools' sign-ins kept in VS Code's storage (note 140), off by default; the person's, so no
  // folder's settings can turn it on or off
  'agenticWorks.keepSignIns': {
    type: 'boolean',
    default: false,
    scope: 'application',
    description: "Keep the long-lived part of your sign-ins in VS Code's storage, for the tools your company file says can work that way: their files then hold only the next hour's token. With no VS Code window open for an hour, claude in a terminal can't use these tools until one is opened. With such a tool, the same switch is under the list of sessions.",
  },
  // the side bar dragged closed comes back (src/sideBar.js, docs/notes/101, 2026-12-20), off by default
  'agenticWorks.sideBar.keep': {
    type: 'boolean',
    default: false,
    description: 'Put the side bar back when it is dragged closed. VS Code hides the side bar when its edge is dragged under the minimum width; with this on, Agentic Works opens its view again. Ctrl+B still hides it.',
  },
};
// Fields the script generates; agentic-works.json setting them would be overwritten silently.
const GENERATED = ['main', 'activationEvents', 'contributes', 'dependencies', 'extensionPack'];

function rewritePaths(value, prefix) {
  if (Array.isArray(value)) return value.map((v) => rewritePaths(v, prefix));
  if (!isObject(value)) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = PATH_KEYS.has(k) && isRelativePath(v) ? path.posix.join(prefix, v) : rewritePaths(v, prefix);
  }
  return out;
}

function partContributes(contributes, prefix) {
  const out = {};
  for (const [k, v] of Object.entries(contributes)) {
    if (!KNOWN_POINTS.has(k)) throw new Error(`${prefix} contributes ${k}, which build-manifest.js does not know`);
    out[k] = NO_PATHS.has(k) ? clone(v) : rewritePaths(v, prefix);
  }
  return out;
}

// Not in a folder VS Code doesn't trust, where Agentic Works starts nothing (docs/notes/101, 2026-12-24): a context key
// src/off.js sets there, and only there. VS Code's own isWorkspaceTrusted would not do: it is false for a moment at
// every start, in a trusted folder too, and a side bar whose view goes for that moment stays on the Explorer. (The
// walkthrough has it too: VS Code may open that as it installs Agentic Works, before src/off.js has run.)
const NOT_OFF = '!agenticWorks.off';
// A part's views, menus, Command Palette entries and keybindings show while its setting is on (a settings context
// key, there from the first frame), Agentic Works has not marked it failed (the context key agenticWorks.<id>.failed),
// and VS Code trusts the folder.
const gate = (id) => `config.agenticWorks.${id}.enabled && !agenticWorks.${id}.failed && ${NOT_OFF}`;
const withSwitch = (entry, when) => ({ ...entry, when: entry.when ? `${when} && (${entry.when})` : when });

// Arrays concatenate, objects merge key by key, equal scalars agree; anything else is a conflict.
function merge(into, from, where) {
  for (const [k, v] of Object.entries(from)) {
    const at = `${where}.${k}`;
    if (!(k in into)) into[k] = clone(v);
    else if (Array.isArray(into[k]) && Array.isArray(v)) into[k].push(...clone(v));
    else if (isObject(into[k]) && isObject(v)) merge(into[k], v, at);
    else if (JSON.stringify(into[k]) !== JSON.stringify(v)) throw new Error(`conflicting values for ${at}`);
  }
}

function buildManifest(root) {
  const agenticWorks = readJson(path.join(root, 'agentic-works.json'));
  for (const field of GENERATED) {
    if (field in agenticWorks) throw new Error(`agentic-works.json sets ${field}, which is generated from the parts`);
  }
  const parts = readParts(root);
  const claim = idRegistry();

  const switches = {};
  parts.forEach(({ part }, i) => {
    const key = `agenticWorks.${part.id}.enabled`;
    claim('configuration property', key, 'agenticWorks');
    switches[key] = { type: 'boolean', default: true, order: i, description: `${part.title}: switch this part on or off.` };
  });
  // Agentic Works' own settings beside the switches (the company's short list, note 822)
  Object.entries(OWN_SETTINGS).forEach(([key, schema], i) => {
    claim('configuration property', key, 'agenticWorks');
    switches[key] = { ...schema, order: parts.length + i };
  });
  const sections = [{ title: 'Agentic Works', order: 0, properties: switches }];
  const contributes = {};
  const activationEvents = ['onStartupFinished'];
  const dependencies = {};
  const dependencyOwner = {};
  const extensionPack = [];

  for (const { name, part, pkg } of parts) {
    const key = gate(part.id);
    const own = partContributes(pkg.contributes || {}, `parts/${name}`);

    for (const c of own.commands || []) claim('command', c.command, name);
    for (const [where, views] of Object.entries(own.views || {})) {
      own.views[where] = views.map((v) => {
        claim('view', v.id, name);
        return withSwitch(v, key);
      });
    }
    // A welcome line shows in its view, so it carries the switch as the view does.
    if (own.viewsWelcome) own.viewsWelcome = own.viewsWelcome.map((e) => withSwitch(e, key));
    // viewsContainers keep no `when`: VS Code ignores it there and hides a container whose views are all hidden.
    for (const containers of Object.values(own.viewsContainers || {})) {
      for (const c of containers) claim('view container', c.id, name);
    }
    // A command shows in the Command Palette unless a commandPalette entry hides it, so each command
    // without one gets an entry; then every menu entry is wrapped with the switch.
    const palette = (own.menus || {}).commandPalette || [];
    for (const { command } of own.commands || []) {
      if (!palette.some((e) => e.command === command)) palette.push({ command });
    }
    if (palette.length) own.menus = { ...own.menus, commandPalette: palette };
    for (const [where, entries] of Object.entries(own.menus || {})) {
      own.menus[where] = entries.map((e) => withSwitch(e, key));
    }
    if (own.keybindings) own.keybindings = own.keybindings.map((k) => withSwitch(k, key));
    if (own.configuration !== undefined) {
      const blocks = Array.isArray(own.configuration) ? own.configuration : [own.configuration];
      const properties = {};
      for (const block of blocks) {
        for (const [prop, schema] of Object.entries(block.properties || {})) {
          claim('configuration property', prop, name);
          properties[prop] = schema;
        }
      }
      sections.push({ title: part.title, order: sections.length, properties });
      delete own.configuration;
    }
    merge(contributes, own, `parts/${name} contributes`);

    for (const ev of pkg.activationEvents || []) {
      if (ev.startsWith('onWebviewPanel:')) claim('webview type', ev.slice('onWebviewPanel:'.length), name);
      if (!activationEvents.includes(ev)) activationEvents.push(ev);
    }
    for (const [dep, version] of Object.entries(pkg.dependencies || {})) {
      if (dep in dependencies && dependencies[dep] !== version) {
        throw new Error(`dependency ${dep}: ${dependencies[dep]} in parts/${dependencyOwner[dep]}, ${version} in parts/${name}`);
      }
      dependencies[dep] = version;
      dependencyOwner[dep] = dependencyOwner[dep] || name;
    }
    for (const ext of pkg.extensionPack || []) if (!extensionPack.includes(ext)) extensionPack.push(ext);
  }
  // Agentic Works' own contributions: not subject to any part's switch, since they stay while every part is off.
  const ownFile = path.join(root, 'agentic-works.contributes.json');
  if (fs.existsSync(ownFile)) {
    const own = readJson(ownFile);
    for (const k of Object.keys(own)) {
      // a setting's default merges as a part's does; settings themselves do not: `configuration` is generated below
      if (!(KNOWN_POINTS.has(k) || AGENTIC_WORKS_ONLY.has(k)) || k === 'configuration') throw new Error(`agentic-works.contributes.json contributes ${k}, which build-manifest.js does not merge`);
    }
    for (const c of own.commands || []) claim('command', c.command, 'agenticWorks');
    // as a part's commands: one without a commandPalette entry gets one, or it would show in a folder VS Code doesn't trust
    const palette = (own.menus || {}).commandPalette || [];
    for (const { command } of own.commands || []) {
      if (!palette.some((e) => e.command === command)) palette.push({ command, when: NOT_OFF });
    }
    if (palette.length) own.menus = { ...own.menus, commandPalette: palette };
    merge(contributes, own, 'agentic-works.contributes.json contributes');
  }
  contributes.configuration = sections;

  const manifest = { ...agenticWorks, main: './src/extension.js', activationEvents, contributes };
  const depNames = Object.keys(dependencies).sort();
  if (depNames.length) manifest.dependencies = Object.fromEntries(depNames.map((d) => [d, dependencies[d]]));
  if (extensionPack.length) manifest.extensionPack = extensionPack;
  return manifest;
}

const render = (manifest) => `${JSON.stringify(manifest, null, 2)}\n`;

function main(argv) {
  const root = path.join(__dirname, '..');
  const file = path.join(root, 'package.json');
  const fresh = render(buildManifest(root));
  if (argv.includes('--check')) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== fresh) {
      process.stderr.write('package.json is stale: run `make manifest`\n');
      return 1;
    }
    return 0;
  }
  fs.writeFileSync(file, fresh);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildManifest, OWN_SETTINGS };
