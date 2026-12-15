(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  const VALID_THEMES = new Set(['aubergine', 'dark', 'midnight', 'minimal']);
  const VALID_SEND = new Set(['cmd_enter', 'enter']);

  function mergeSettings(raw) {
    const base = GCS.DEFAULT_SETTINGS || {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = { ...base };

    for (const key of Object.keys(base)) {
      if (src[key] === undefined) continue;
      if (key === 'theme') {
        if (VALID_THEMES.has(src[key])) merged.theme = src[key];
      } else if (key === 'sendBehavior') {
        if (VALID_SEND.has(src[key])) merged.sendBehavior = src[key];
      } else if (key === 'threadWidth') {
        const n = Number(src[key]);
        if (Number.isFinite(n)) {
          merged.threadWidth = Math.min(760, Math.max(300, Math.round(n)));
        }
      } else if (typeof base[key] === 'boolean') {
        merged[key] = Boolean(src[key]);
      } else {
        merged[key] = src[key];
      }
    }
    return merged;
  }

  function hasChromeStorage() {
    return (
      typeof chrome !== 'undefined' &&
      chrome.storage &&
      chrome.storage.sync &&
      typeof chrome.storage.sync.get === 'function'
    );
  }

  function loadSettings() {
    return new Promise((resolve) => {
      if (!hasChromeStorage()) {
        resolve(mergeSettings({}));
        return;
      }
      try {
        chrome.storage.sync.get(null, (items) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(mergeSettings({}));
            return;
          }
          resolve(mergeSettings(items));
        });
      } catch {
        resolve(mergeSettings({}));
      }
    });
  }

  function saveSettings(partial) {
    return new Promise((resolve) => {
      if (!hasChromeStorage()) {
        resolve(mergeSettings(partial));
        return;
      }
      try {
        chrome.storage.sync.set(partial, () => {
          resolve(partial);
        });
      } catch {
        resolve(partial);
      }
    });
  }

  function onSettingsChanged(callback) {
    if (
      typeof chrome === 'undefined' ||
      !chrome.storage ||
      !chrome.storage.onChanged
    ) {
      return () => {};
    }
    const listener = (changes, areaName) => {
      if (areaName !== 'sync') return;
      loadSettings().then((settings) => callback(settings, changes));
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  GCS.settings = {
    mergeSettings,
    loadSettings,
    saveSettings,
    onSettingsChanged,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.settings;
  }
})();
