(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  function applyTheme(settings) {
    const html = document.documentElement;
    if (!html) return;

    if (!settings || !settings.enabled) {
      html.removeAttribute('data-gcs-enabled');
      html.removeAttribute('data-gcs-theme');
      html.removeAttribute('data-gcs-compact');
      html.removeAttribute('data-gcs-unread');
      html.removeAttribute('data-gcs-markdown');
      html.removeAttribute('data-gcs-send');
      html.style.removeProperty('--gcs-thread-width');
      return;
    }

    html.setAttribute('data-gcs-enabled', 'true');
    html.setAttribute('data-gcs-theme', settings.theme || 'aubergine');
    html.setAttribute('data-gcs-compact', settings.compactMode ? 'true' : 'false');
    html.setAttribute(
      'data-gcs-unread',
      settings.unreadHighlightEnabled ? 'true' : 'false'
    );
    html.setAttribute(
      'data-gcs-markdown',
      settings.markdownEnabled ? 'true' : 'false'
    );
    html.setAttribute('data-gcs-send', settings.sendBehavior || 'cmd_enter');

    const width = Number(settings.threadWidth) || 440;
    html.style.setProperty('--gcs-thread-width', `${width}px`);
  }

  GCS.theme = {
    apply: applyTheme,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.theme;
  }
})();
