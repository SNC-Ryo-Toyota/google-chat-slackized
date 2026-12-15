(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let settings = GCS.settings.mergeSettings({});
  let observer = null;
  let refreshTimer = null;

  function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      if (!settings.enabled) return;
      const tagged = GCS.dom.tagSemanticRoles();
      GCS.theme.syncScheme(settings);
      GCS.markdown.enhanceAll();
      GCS.unreadThread.refresh(tagged);
    }, 220);
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
          scheduleRefresh();
          return;
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  function applyAll(nextSettings) {
    settings = nextSettings;
    GCS.theme.apply(settings);
    GCS.sendBehavior.update(settings);
    GCS.markdown.update(settings);
    GCS.emoji.update(settings);
    GCS.unreadThread.update(settings);
    GCS.shortcuts.update(settings);
    if (settings.enabled && document.body) {
      scheduleRefresh();
    }
  }

  function bootFeatures() {
    GCS.sendBehavior.init(settings);
    GCS.markdown.init(settings);
    GCS.emoji.init(settings);
    GCS.unreadThread.init(settings);
    GCS.shortcuts.init(settings);
    startObserver();
    scheduleRefresh();
  }

  // Listen for popup commands (diagnostics, quick switcher, help)
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'GCS_GET_DIAGNOSTICS') {
        if (window === window.top) {
          sendResponse(GCS.dom.getDiagnostics());
        }
        return false;
      }
      if (msg.type === 'GCS_OPEN_SWITCHER' && window === window.top) {
        GCS.shortcuts.openSwitcher();
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'GCS_OPEN_HELP' && window === window.top) {
        GCS.shortcuts.openHelp();
        sendResponse({ ok: true });
        return false;
      }
    });
  }

  // Immediate theme application at document_start to minimize FOUC
  GCS.settings.loadSettings().then((loaded) => {
    settings = loaded;
    GCS.theme.apply(settings);

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootFeatures, { once: true });
    } else {
      bootFeatures();
    }
  });

  GCS.settings.onSettingsChanged((updated) => {
    applyAll(updated);
  });
})();
