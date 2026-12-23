'use strict';
// Today's ways as profiles: on an existing install, the way a tab connects by becomes a profile once, without
// duplicates; and the way Connect Claude saves, the walkthrough's profile, each time. Pure: no VS Code, no files.
// Every function returns a new list. (Note 230.)
const P = require('./profiles');
const { ANTHROPIC_KEY_FILE, OPENAI_KEY_FILE } = require('./claudeConnections');

const UPGRADE_NAMES = {
  gateway: 'AI gateway', subscription: 'claude (personal)', apiKey: 'Anthropic API key', bedrock: 'Bedrock',
  'codex:chatgpt': 'codex', 'codex:api': 'OpenAI API key', 'codex:bedrock': 'Codex on Bedrock',
};
const SIGN_IN_FOLDER = '~/.claude';
/** Each legacy way as the profile it makes: its vendor and way, and the field that says where it points. */
const SHAPES = {
  subscription: { vendor: 'claude', way: 'signIn' },
  gateway: { vendor: 'claude', way: 'gateway' },
  apiKey: { vendor: 'claude', way: 'apiKey' },
  bedrock: { vendor: 'claude', way: 'bedrock' },
  'codex:chatgpt': { vendor: 'codex', way: 'chatgpt' },
  'codex:api': { vendor: 'codex', way: 'openaiKey' },
  'codex:bedrock': { vendor: 'codex', way: 'bedrock' },
};

/** The way a tab connects by today, from its saved state and the backends the window and Codex are on. */
function legacyWay(tab, { windowBackend, codexBackend } = {}) {
  if (tab.kind === 'codex') return 'codex:' + codexBackend;
  if (tab.gateway) return 'gateway';
  const own = tab.own || windowBackend;
  if (own === 'api') return 'bedrock';
  return own === 'apiKey' ? 'apiKey' : 'subscription';
}

const sameAws = (a, b) => !!a === !!b && (!a || (a.profile === b.profile && a.region === b.region));

/** The fields a new profile of this way takes, and whether a listed profile is the one for this target. */
function target(way, ctx) {
  switch (way) {
    case 'subscription': return { fields: { folder: SIGN_IN_FOLDER }, same: (p) => p.folder === SIGN_IN_FOLDER };
    case 'gateway': return { fields: { gatewayFile: ctx.gatewayFile }, same: (p) => !p.company && p.gatewayFile === ctx.gatewayFile };
    case 'apiKey': return { fields: { keyFile: ANTHROPIC_KEY_FILE }, same: (p) => p.keyFile === ANTHROPIC_KEY_FILE };
    case 'codex:api': return { fields: { keyFile: OPENAI_KEY_FILE }, same: (p) => p.keyFile === OPENAI_KEY_FILE };
    case 'bedrock': return { fields: { aws: ctx.aws }, same: (p) => sameAws(p.aws, ctx.aws) };
    default: return { fields: {}, same: () => true };
  }
}

/** The id of the profile listed for a legacy way: the company's, for the gateway with a company file; else one of the
 * same target. Null for none. */
function listedFor(list, way, ctx) {
  const shape = SHAPES[way];
  if (way === 'gateway' && ctx.company && P.byId(list, P.COMPANY_ID)) return P.COMPANY_ID;
  const { same } = target(way, ctx);
  const found = list.profiles.find((p) => p.vendor === shape.vendor && p.way === shape.way && same(p));
  return found ? found.id : null;
}

/** The list with a new profile for a legacy way, on its target and named as the upgrade names it, and its id. */
function madeFor(list, way, ctx) {
  const id = typeof ctx.newId === 'function' ? ctx.newId() : ctx.newId;
  const made = P.addProfile(list, { ...SHAPES[way], ...target(way, ctx).fields, name: P.uniqueName(list, UPGRADE_NAMES[way]) }, { id });
  return { list: made.list, id: made.profile.id };
}

/** The list and the id of the profile for a legacy way: the company's, a listed one of the same target, or a new one. */
function profileForWay(list, way, ctx = {}) {
  if (!SHAPES[way]) throw new Error(`No such way: ${way}.`);
  const id = listedFor(list, way, ctx);
  return id ? { list, id } : madeFor(list, way, ctx);
}

/**
 * The list with Connect Claude's way set up as the walkthrough's profile (R66, R67): the profile listed for the way
 * (listedFor: the company's, for the gateway with a usable company file; else one on the same login folder, gateway
 * file, key file, or AWS profile and region), so none is made twice; else the walkthrough's own, when it is of that way
 * and not the company's, edited to the new target (`edited`); else a new one, named as the upgrade names it (`made`).
 * That profile alone is marked, and it is Claude's last used; one marked before stays as it is, unmarked. But a
 * gateway key saved while the company names a sign-in profile (`ctx.companySignIn`, note 821) leaves a last used that
 * is listed as it is, so new tabs stay where a sign-in done first in Get started put them.
 * @returns {{ list: object, id: string, edited: boolean, made: boolean }}
 */
function setUpWalkthrough(list, way, ctx = {}) {
  const shape = SHAPES[way];
  if (!shape || shape.vendor !== 'claude') throw new Error(`No such way: ${way}.`);
  const marked = P.walkthroughOf(list), listed = listedFor(list, way, ctx);
  const edited = !listed && !!marked && marked.vendor === 'claude' && marked.way === shape.way && !marked.company;
  const r = listed ? { list, id: listed }
    : edited ? { list: P.changeProfile(list, marked.id, target(way, ctx).fields), id: marked.id }
      : madeFor(list, way, ctx);
  const next = JSON.parse(JSON.stringify(r.list));   // a profile reused is in the caller's list: marked on a copy
  for (const p of next.profiles) { if (p.id === r.id) p.walkthrough = true; else delete p.walkthrough; }
  const last = (next.last || {}).claude;
  const held = way === 'gateway' && !!ctx.companySignIn && !!last && next.profiles.some((p) => p.id === last && p.vendor === 'claude');
  return { list: held ? next : P.noteUsed(next, r.id), id: r.id, edited, made: !listed && !edited };
}

/** The list with Claude's profile for the way Connect Claude was on, else the last tab's place, made and set as last
 * used; and Codex's for the backend an earlier build put every Codex tab on (`codexBackend`: 'api', 'bedrock' or
 * 'chatgpt'), when it set one, so new Codex tabs go on where they went (R25). Connect Claude's profile is marked for
 * the walkthrough. A fresh install changes nothing. */
function upgradeInstall(list, { ranBefore, connection, newTabsOnGateway, windowBackend, codexBackend, ctx }) {
  if (!ranBefore) return list;
  const own = { gateway: '', subscription: 'subscription', apiKey: 'apiKey', bedrock: 'api' };
  const tab = connection
    ? { kind: 'claude', gateway: connection === 'gateway', own: own[connection] }
    : { kind: 'claude', gateway: !!newTabsOnGateway, own: '' };
  const made = profileForWay(list, legacyWay(tab, { windowBackend }), ctx);
  let next = made.list;
  if (connection && !P.byId(next, made.id).walkthrough) {
    next = JSON.parse(JSON.stringify(next));
    next.profiles.find((p) => p.id === made.id).walkthrough = true;
  }
  next = P.noteUsed(next, made.id);
  if (!codexBackend) return next;   // never set: Codex was on its ChatGPT login, which needs no profile made
  const codex = profileForWay(next, legacyWay({ kind: 'codex' }, { codexBackend }), ctx);
  return P.noteUsed(codex.list, codex.id);
}

module.exports = { UPGRADE_NAMES, SHAPES, legacyWay, profileForWay, upgradeInstall, setUpWalkthrough };
