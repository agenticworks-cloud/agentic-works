'use strict';
// The gateway budget in words: the footer's text and level, its hover and the panel, from the reader's state
// (a Reading from budgetCommand.js, when it was read, a failure, a sign-in). Pure: no vscode, no I/O.
// (Design: docs/notes/231-profiles.gateway-budget.md, "The footer", "The hover" and "The panel".)
const { fmtEta } = require('./meter');

const OLD_MS = 900000;

const round9 = (n) => Math.round(n * 1e9) / 1e9;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = (s) => capital(String(s).replace(/\.+$/, '')) + '.';
const plural = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's') + ' ago';

function ageOf(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return plural(m, 'minute');
  if (m < 1440) return plural(Math.floor(m / 60), 'hour');
  return plural(Math.floor(m / 1440), 'day');
}

function budgetView(state, o) {
  const { now, display = 'remaining', warnBelow = 25, errorBelow = 10, usagePage = false, locale, timeZone } = o;
  const { reading: r, readAt, failure, signIn, signInEnd, progress } = state;

  const date = (iso) => new Date(iso).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });
  const clock = (ms) => new Date(ms).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone });
  const nf = (digits) => new Intl.NumberFormat(locale, { style: 'currency', currency: r ? r.currency : 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (n) => nf(2).format(n);

  // a click opens the usage panel, as on any profile; the usage page is the panel's Budget row's link (Sean, 2026-12-05)
  const click = 'Click for detail.';
  const needed = signIn === 'needed', running = signIn === 'running';
  const failedNewer = !!(failure && (!r || readAt == null || failure.at > readAt));
  const gone = !!(r && r.resetsAt && new Date(r.resetsAt).getTime() <= now);
  const italic = !needed && !running && (!!(r && r.pending) || (r != null && readAt != null && now - readAt > OLD_MS) || failedNewer || gone);
  const action = needed ? 'signIn' : running ? 'none' : 'panel';

  // the sign-in's latest reason
  let signInReason = '';
  if (signInEnd) signInReason = signInEnd.kind === 'signIn' ? "The sign-in wasn't completed." : signInEnd.kind === 'timeout' ? 'That took too long.' : sentence(signInEnd.reason);
  else if (failure) signInReason = sentence(failure.reason);
  const signInLines = needed
    ? (signInReason ? [signInReason] : [])
    : running ? [progress ? 'Signing in to the gateway: ' + progress.replace(/\.+$/, '') + '. Closing its window cancels.' : 'Signing in to the gateway. Closing its window cancels.'] : [];
  const runOut = "The gateway sign-in has run out and can't be renewed without you. Click to sign in; a window opens.";

  const view = (text, level, title, panel) => ({ text, level, italic, title, action, panel });
  const emptyPanel = { budget: 'none set', page: usagePage, rows: [], used: '', note: '', reason: '', signIn: needed };

  if (!r) {
    const failLine = failure ? "Couldn't read the gateway budget: " + String(failure.reason).replace(/\.+$/, '') + '.' : '';
    const lines = needed ? [runOut, ...signInLines] : running ? signInLines : [failLine || 'Reading the gateway budget…', click];
    const reason = needed || running ? signInLines : failLine ? [failLine] : [];
    return view(needed ? 'sign in' : running ? 'signing in…' : '—', needed ? 'warn' : 'none', lines.join('\n'), { ...emptyPanel, reason: reason.join(' ') });
  }

  const hasLimit = r.limit != null;
  const left = hasLimit ? Math.max(0, r.limit - r.used) : 0;
  const share = hasLimit ? left / r.limit : 1;
  const pctLeft = Math.floor(round9(share * 100));
  const pctUsed = Math.min(100, Math.ceil(round9((1 - share) * 100)));
  const spent = hasLimit && left <= 0;
  const covering = r.extras.find((x) => x.left != null && x.left > 0) || null;
  const exact = share * 100;
  const own = !hasLimit ? 'ok' : exact < errorBelow ? 'error' : exact < warnBelow ? 'warn' : 'ok';
  const level = covering && own === 'error' ? 'warn' : own;

  const limitMoney = hasLimit ? new Intl.NumberFormat(locale, { style: 'currency', currency: r.currency, minimumFractionDigits: Number.isInteger(r.limit) ? 0 : 2, maximumFractionDigits: Number.isInteger(r.limit) ? 0 : 2 }).format(r.limit) : '';
  const hasDate = !!r.resetsAt;
  const eta = hasDate ? fmtEta(r.resetsAt, now) : '';
  const pct = display === 'used' ? pctUsed : pctLeft;
  const text = !hasLimit ? money(r.used) : (eta ? eta + ' ' : '') + pct + '%';

  // the hover
  const extraName = (x) => x.name + (x.shared ? ' (shared)' : '');
  const extraLeft = (x) => (x.left == null ? 'balance not known yet' : money(x.left) + ' left');
  const extraUntil = (x) => (x.until ? 'until ' + date(x.until) : '');
  const lines = [];
  let headHasDate = false;
  if (!hasLimit) lines.push('The gateway sets you no budget. ' + money(r.used) + ' spent this period.');
  else if (spent && covering) {
    const n = covering.name;
    const name = n.length > 1 && n[1] === n[1].toLowerCase() && n[1] !== n[1].toUpperCase() ? n.charAt(0).toLowerCase() + n.slice(1) : n;
    lines.push('Budget spent; the ' + name + ' (' + money(covering.left) + ' left' + (covering.until ? ', ' + extraUntil(covering) : '') + ') is covering requests.');
  } else if (spent) {
    headHasDate = hasDate && !gone;
    lines.push('Budget spent: the gateway turns requests away until ' + (headHasDate ? date(r.resetsAt) : 'it refills') + '.');
  } else if (display === 'used') lines.push('Gateway budget: ' + pctUsed + '% used, ' + money(r.used) + ' of ' + limitMoney + '.');
  else lines.push('Gateway budget: ' + pctLeft + '% left, ' + money(left) + ' of ' + limitMoney + '.');

  if (hasLimit && !headHasDate) {
    lines.push(!hasDate ? 'The period starts with your first request.'
      : gone ? 'Refilled ' + date(r.resetsAt) + '; the next reading shows the new period.'
        : 'Refills ' + date(r.resetsAt) + (eta ? ' (' + eta + ')' : '') + '.');
  }
  if (hasLimit && !spent && own !== 'ok') lines.push(own === 'error' ? 'Nearly out.' : 'Low.');
  for (const x of r.extras) lines.push(extraName(x) + ': ' + (x.left == null ? 'balance not known yet.' : money(x.left) + ' left' + (x.until ? ', ' + extraUntil(x) : '') + '.'));
  const pendingLine = r.pending ? 'The gateway is still applying a change to your budget, so these figures may be out of date.' : '';
  if (pendingLine) lines.push(pendingLine);
  const readLine = readAt == null ? '' : 'Read ' + ageOf(now - readAt) + '.';
  // the reading's own time, with its date when it isn't from today
  const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone });
  const readWhen = readAt == null ? '' : dayOf(readAt) === dayOf(now) ? clock(readAt) : date(readAt);
  const failLine = failedNewer && readAt != null
    ? "Couldn't read the gateway budget at " + clock(failure.at) + ': ' + String(failure.reason).replace(/\.+$/, '') + '. This reading is from ' + readWhen + '.' : '';
  lines.push(failLine || readLine);
  lines.push(click);

  const panel = {
    budget: hasLimit ? limitMoney + (r.period ? ' per ' + r.period : '') : 'none set',
    page: usagePage,
    rows: [],
    used: readAt == null ? '' : money(r.used) + ' used ' + (r.since ? 'since ' + date(r.since) : 'this period') + '. ' + readLine,
    note: r.note,
    reason: [pendingLine, ...(needed || running ? signInLines : [failLine])].filter(Boolean).join(' '),
    signIn: needed,
  };
  if (hasLimit) {
    panel.rows.push({
      name: 'Budget', left: pctLeft + '% · ' + money(left) + ' of ' + limitMoney,
      refills: !hasDate ? 'starts with your first request' : gone ? 'Refilled ' + date(r.resetsAt) : date(r.resetsAt) + (eta ? ' (' + eta + ')' : ''),
      level,
    });
  }
  for (const x of r.extras) panel.rows.push({ name: extraName(x), left: extraLeft(x), refills: extraUntil(x), level: 'ok' });

  if (needed) return view('sign in', 'warn', [runOut, ...signInLines].join('\n'), panel);
  if (running) return view('signing in…', 'none', signInLines.join('\n'), panel);
  return view(text, level, lines.filter(Boolean).join('\n'), panel);
}

module.exports = { budgetView, OLD_MS };
