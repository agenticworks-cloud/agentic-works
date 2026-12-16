'use strict';
// The side bar's view at a start (Agentic Works' note 101, 2026-12-15): a part's side bar view tells Agentic Works when
// it shows or hides, through its sideBarViews service (src/sideBar.js), so a start that opens the Explorer can open it
// again. Copied byte for byte into each part with a side bar view (test/sideBarTell.test.js). Without the service (a
// part on its own) the provider is returned as it is.

function toldSideBar(context, viewId, provider) {
  const use = context && context.services && typeof context.services.use === 'function' ? context.services.use('sideBarViews') : null;
  if (!use) return provider;
  context.subscriptions.push(use);
  const tell = (visible) => { const s = use.value; if (s && typeof s.shown === 'function') s.shown(viewId, visible); };
  return {
    resolveWebviewView(view, ...rest) {
      tell(!!view.visible);
      if (view.onDidChangeVisibility) view.onDidChangeVisibility(() => tell(!!view.visible));
      if (view.onDidDispose) view.onDidDispose(() => tell(false));
      return provider.resolveWebviewView(view, ...rest);
    },
  };
}

module.exports = { toldSideBar };
