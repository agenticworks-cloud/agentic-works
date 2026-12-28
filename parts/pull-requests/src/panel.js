'use strict';
// The PRs panel (design 530, "The panel tab"): a webview view that draws the tracker's rows and routes the page's
// clicks to the hand-off, the merger and the browser. The page never sends prompt text; prompts are looked up here by url.
const crypto = require('crypto');
const { originLines } = require('./origin');
const { prChatSpec } = require('./handoff');

class PanelProvider {
  constructor({ vscode, extensionUri, tracker, handoff, merger, origins = null, hide = (t) => t }) {
    this.vscode = vscode;
    this.extensionUri = extensionUri;
    this.tracker = tracker;
    this.handoff = handoff;
    this.merger = merger;
    this.hide = hide;   // the PR's title as the chat's first sentence has it (note 721)
    this.origins = origins;   // this machine's chat per PR, looked up in the background (design 530, "Where a PR was made")
    this.view = null;
    this.connections = false;   // the root has the Connections page, so the note may link to it
    tracker.onChange(() => this.render());
  }

  resolveWebviewView(view) {
    const { vscode } = this;
    this.view = view;
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.css'));
    const js = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.js'));
    const csp = view.webview.cspSource;
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><script nonce="${nonce}" src="${js}"></script></body></html>`;
    view.webview.onDidReceiveMessage((m) => this.onMessage(m));
    view.onDidChangeVisibility(() => this.render());
    if (view.onDidDispose) view.onDidDispose(() => { if (this.view === view) this.view = null; });
    this.render();
  }

  onMessage(m) {
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'ready') { this.render(); return; }
    if (m.type === 'connections') {
      Promise.resolve(this.vscode.commands.executeCommand('agenticWorks.connections', { row: 'github' })).catch(() => { /* the page is not there */ });
      return;
    }
    if (m.type === 'hide' || m.type === 'unhide') {
      if (typeof m.url === 'string') this.tracker[m.type](m.url);
      return;
    }
    if (m.type === 'action' || m.type === 'extra') { this.act(m.url, m.type); return; }
    const row = this.tracker.rows().find((r) => r.pr.url === m.url);
    if (!row) return;
    if (m.type === 'open') {
      this.open(row.pr.url);
    } else if (m.type === 'pull') {
      this.showPull(row.pr);
    } else if (m.type === 'seen') {
      this.tracker.markSeen(row.pr.url);
    }
  }

  /**
   * A click on a row's link, from this page or a repo's tab (note 520, "The PR page"): `action` is the reason link,
   * `extra` the second one. Resolves once what it started is over: true when there was something to do.
   */
  async act(url, which) {
    const row = this.tracker.rows().find((r) => r.pr.url === url);
    if (!row) return false;
    const { state } = row;
    if (which === 'extra') {
      if (!state.extra) return false;
      await this.toChat(row.pr, state.extra.prompt);
      return true;
    }
    const a = which === 'action' ? state.action : null;
    if (!a) return false;
    if (a.kind === 'prompt') await this.toChat(row.pr, a.prompt);
    else if (a.kind === 'merge') await this.merger.merge(row.pr.url);
    else if (a.kind === 'update') {
      if (this.merger.updateFailed(row.pr.url)) await this.toChat(row.pr, a.prompt);
      else await this.merger.update(row.pr.url);
    } else if (a.kind === 'open') this.open(row.pr.url);
    else return false;
    return true;
  }

  open(url) { this.vscode.env.openExternal(this.vscode.Uri.parse(url)); }

  /**
   * A reason link's prompt, for the chat that made the PR: shown or resumed with the prompt in its box, unsent. Not on
   * this machine: the last tab, as before, with a note in front saying where the chat is (design 530, "Reason links").
   */
  async toChat(pr, prompt) {
    if (!(this.handoff.canOpenSessions && (await this.handoff.canOpenSessions()))) return this.handoff.send(prompt);
    const o = pr.origin || (this.origins && this.origins.get(pr.url)) || null;
    const spec = { url: pr.url };
    if (o) for (const k of ['session', 'cwd', 'transcript']) if (o[k]) spec[k] = o[k];
    spec.fill = prompt;
    const r = await this.handoff.openSession(spec);
    if (r === 'tab' || r === 'resumed') return 'chat';
    const note = pr.origin && pr.origin.host
      ? `This PR was made on ${pr.origin.host} (Claude session ${String(pr.origin.session).slice(0, 8)}); its chat isn't on this machine. `
      : 'No Claude chat for this PR was found on this machine. ';
    return this.handoff.send(note + prompt);
  }

  /**
   * A click on a line: the PR's page in its repo's tab (note 520, "The PRs panel at the bottom"). The Repos part is
   * asked at the click, since it may start late or be switched off; anything but 'shown', a failure included, does
   * what the click did before.
   */
  async showPull(pr) {
    let r;
    try {
      r = await this.vscode.commands.executeCommand('gannet.openRepoPanel', { repo: pr.repo, number: pr.number, account: pr.account });
    } catch (_) { r = null; }
    if (r !== 'shown') await this.openChat(pr);
  }

  /**
   * The PR's chat through the Agents part (its own record of the origin goes along), else the PR on GitHub. A chat in
   * another window, being opened there, or in front already is said in a message: the click would otherwise seem to do
   * nothing.
   */
  async openChat(pr) {
    const origin = pr.origin || (this.origins && this.origins.get(pr.url)) || null;
    const r = this.handoff.openItemChat
      ? await this.handoff.openItemChat(prChatSpec({ repo: pr.repo, number: pr.number, title: pr.title, url: pr.url, origin, hide: this.hide }))
      : { result: 'none' };
    if (!r || r.result === 'none') { this.open(pr.url); return; }
    // as the footers in the other parts word it
    const where = typeof r.window === 'string' && r.window ? `the ${r.window} window` : 'another window';
    const note = r.result === 'elsewhere' ? `Its chat is open in ${where}.` : r.result === 'pending' ? `Its chat is being opened in ${where}.`
      : typeof r.inFront === 'string' ? `Its chat is "${r.inFront}", already in front.` : null;
    if (note) Promise.resolve(this.vscode.window.showInformationMessage(note)).catch(() => { /* a message not shown is no failure */ });
  }

  render() {
    const view = this.view;
    if (!view) return;
    const rows = this.tracker.rows();
    if (this.origins) this.origins.want(rows.filter((r) => !r.pr.origin).map((r) => r.pr.url));
    const accounts = new Set(rows.map((r) => r.pr.account));
    const n = this.tracker.badge();
    // 0, not undefined: VS Code's webview view ignores an unset badge and keeps the last number on the tab
    // (WebviewViewPane.updateBadge, 1.129); a 0 badge replaces it and the tab draws no number.
    view.badge = n > 0 ? { value: n, tooltip: n === 1 ? '1 PR needs you' : `${n} PRs need you` } : { value: 0, tooltip: '' };
    view.webview.postMessage({
      type: 'render',
      visible: !!view.visible,
      notes: this.tracker.notes(),
      connections: this.connections,
      multiAccount: accounts.size > 1,
      rows: rows.map((r) => this.renderRow(r)),
    });
  }

  renderRow(r) {
    const busyKind = this.merger.busyKind ? this.merger.busyKind(r.pr.url) : null;
    const handBack = r.state.action && r.state.action.kind === 'update' && this.merger.updateFailed(r.pr.url);
    return {
      url: r.pr.url,
      ref: `${r.pr.repo}#${r.pr.number}`,
      title: r.pr.title,
      account: r.pr.account,
      text: handBack ? 'update branch: ask agent' : r.state.text,
      dot: r.state.dot,
      actionKind: handBack ? 'prompt' : r.state.action ? r.state.action.kind : null,
      extraText: r.state.extra ? r.state.extra.text : null,
      highlight: !!r.highlight,
      busy: !!this.merger.busy(r.pr.url),
      busyText: busyKind === 'update' ? 'updating…' : busyKind ? 'merging…' : null,
      error: r.error || null,
      hidden: !!r.hidden,
      ready: r.state.rule === 9,
      origin: [...(r.state.detail || []), ...originLines(r.pr.origin || null, this.origins ? this.origins.get(r.pr.url) : null)],
    };
  }
}

module.exports = { PanelProvider };
