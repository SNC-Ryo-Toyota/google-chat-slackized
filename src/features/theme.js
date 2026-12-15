(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let mediaQueryBound = false;
  let lastSettings = null;

  function parseRgbColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const match = colorStr
      .trim()
      .match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
    if (!match) return null;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    const a = match[4] !== undefined ? Number(match[4]) : 1;
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a)) {
      return null;
    }
    return { r, g, b, a };
  }

  function isColorDark(colorStr) {
    const rgb = parseRgbColor(colorStr);
    if (!rgb || rgb.a < 0.15) return null;
    const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    return luminance < 128;
  }

  function samplePageDarkness() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return false;
    }
    const candidates = [];
    const sampleMsg = document.querySelector('[data-gcs-role="message"]');
    if (sampleMsg) candidates.push(sampleMsg);
    if (GCS.dom && typeof GCS.dom.findMainPane === 'function') {
      const main = GCS.dom.findMainPane();
      if (main) candidates.push(main);
    }
    if (document.body) candidates.push(document.body);
    if (document.documentElement) candidates.push(document.documentElement);

    for (const startEl of candidates) {
      let cur = startEl;
      for (let depth = 0; depth < 10 && cur && cur.nodeType === 1; depth++) {
        try {
          const bg = window.getComputedStyle(cur).backgroundColor;
          const dark = isColorDark(bg);
          if (dark !== null) return dark;
        } catch {
          // ignore
        }
        cur = cur.parentElement;
      }
    }

    // Fallback: if background was transparent everywhere, bright text color indicates dark mode
    for (const el of candidates) {
      try {
        const fg = window.getComputedStyle(el).color;
        const fgDark = isColorDark(fg);
        if (fgDark !== null) return !fgDark;
      } catch {
        // ignore
      }
    }

    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function detectColorScheme(settings) {
    const theme = settings && settings.theme;
    if (theme === 'dark' || theme === 'midnight') {
      return 'dark';
    }
    return samplePageDarkness() ? 'dark' : 'light';
  }

  function isDarkScheme(settings) {
    if (typeof document !== 'undefined' && document.documentElement) {
      const attr = document.documentElement.getAttribute('data-gcs-scheme');
      if (attr === 'dark') return true;
      if (attr === 'light') return false;
    }
    return detectColorScheme(settings || lastSettings) === 'dark';
  }

  function syncScheme(settings) {
    const html = typeof document !== 'undefined' ? document.documentElement : null;
    if (!html) return 'light';
    const effective = settings || lastSettings;
    if (!effective || !effective.enabled) {
      html.removeAttribute('data-gcs-scheme');
      return 'light';
    }
    const scheme = detectColorScheme(effective);
    if (html.getAttribute('data-gcs-scheme') !== scheme) {
      html.setAttribute('data-gcs-scheme', scheme);
    }
    return scheme;
  }

  function applyTheme(settings) {
    lastSettings = settings;
    const html = document.documentElement;
    if (!html) return;

    if (!settings || !settings.enabled) {
      html.removeAttribute('data-gcs-enabled');
      html.removeAttribute('data-gcs-theme');
      html.removeAttribute('data-gcs-scheme');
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

    syncScheme(settings);

    if (!mediaQueryBound && typeof window !== 'undefined' && window.matchMedia) {
      mediaQueryBound = true;
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq && typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', () => syncScheme());
      }
    }
  }

  GCS.theme = {
    apply: applyTheme,
    syncScheme,
    detectColorScheme,
    isDarkScheme,
    parseRgbColor,
    isColorDark,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.theme;
  }
})();
