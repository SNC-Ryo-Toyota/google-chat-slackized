(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let currentSettings = null;
  let unreadOnly = false;
  let originalTitleBase = '';
  let activeResizer = null;

  function ensureUnreadFilterBar(sidebar, navItems) {
    const existing = document.getElementById('gcs-unread-filter-bar');
    if (
      !currentSettings ||
      !currentSettings.enabled ||
      !currentSettings.unreadFilterEnabled ||
      !sidebar
    ) {
      if (existing) existing.remove();
      clearUnreadFilter(navItems);
      return;
    }

    const unreadCount = navItems.filter((n) => n.unread).length;
    let bar = existing;

    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'gcs-unread-filter-bar';
      bar.className = 'gcs-unread-filter-bar';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gcs-unread-chip';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        unreadOnly = !unreadOnly;
        refresh();
      });

      const badge = document.createElement('span');
      badge.className = 'gcs-unread-chip-count';

      const label = document.createElement('span');
      label.className = 'gcs-unread-chip-label';
      label.textContent = '未読のみ';

      btn.append(label, badge);

      const switcherBtn = document.createElement('button');
      switcherBtn.type = 'button';
      switcherBtn.className = 'gcs-quick-jump-chip';
      switcherBtn.textContent = '⌘K 移動';
      switcherBtn.title = 'クイックスイッチャーを開く (Cmd/Ctrl + K)';
      switcherBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (GCS.shortcuts && typeof GCS.shortcuts.openSwitcher === 'function') {
          GCS.shortcuts.openSwitcher();
        }
      });

      bar.append(btn, switcherBtn);
      sidebar.insertBefore(bar, sidebar.firstChild);
    }

    const chip = bar.querySelector('.gcs-unread-chip');
    const countEl = bar.querySelector('.gcs-unread-chip-count');
    if (chip) chip.setAttribute('data-active', unreadOnly ? 'true' : 'false');
    if (countEl) countEl.textContent = String(unreadCount);

    applyUnreadFilter(navItems);
  }

  function applyUnreadFilter(navItems) {
    for (const item of navItems) {
      if (unreadOnly && !item.unread && !item.active) {
        item.element.setAttribute('data-gcs-hidden-by-filter', 'true');
      } else {
        item.element.removeAttribute('data-gcs-hidden-by-filter');
      }
    }
  }

  function clearUnreadFilter(navItems) {
    unreadOnly = false;
    for (const item of navItems || []) {
      item.element.removeAttribute('data-gcs-hidden-by-filter');
    }
    document
      .querySelectorAll('[data-gcs-hidden-by-filter]')
      .forEach((el) => el.removeAttribute('data-gcs-hidden-by-filter'));
  }

  function attachThreadResizer(thread) {
    if (
      !currentSettings ||
      !currentSettings.enabled ||
      !currentSettings.threadResizeEnabled ||
      !thread
    ) {
      if (activeResizer && activeResizer.parentElement) {
        activeResizer.remove();
        activeResizer = null;
      }
      return;
    }

    const width = Number(currentSettings.threadWidth) || 440;
    thread.style.setProperty('--gcs-thread-width', `${width}px`);

    let handle = thread.querySelector(':scope > .gcs-thread-resizer');
    if (handle) return;

    handle = document.createElement('div');
    handle.className = 'gcs-thread-resizer';
    handle.title = 'ドラッグしてスレッド幅を調整';
    handle.setAttribute('aria-label', 'スレッド幅を調整');

    let startX = 0;
    let startWidth = width;
    let dragging = false;

    const onMouseMove = (e) => {
      if (!dragging) return;
      const delta = startX - e.clientX;
      const next = Math.min(760, Math.max(300, Math.round(startWidth + delta)));
      document.documentElement.style.setProperty('--gcs-thread-width', `${next}px`);
      thread.style.setProperty('--gcs-thread-width', `${next}px`);
      currentSettings.threadWidth = next;
    };

    const onMouseUp = () => {
      if (!dragging) return;
      dragging = false;
      document.documentElement.classList.remove('gcs-resizing');
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      GCS.settings.saveSettings({ threadWidth: currentSettings.threadWidth });
    };

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      startX = e.clientX;
      startWidth = thread.getBoundingClientRect().width || width;
      document.documentElement.classList.add('gcs-resizing');
      window.addEventListener('mousemove', onMouseMove, true);
      window.addEventListener('mouseup', onMouseUp, true);
    });

    const computedPos = window.getComputedStyle(thread).position;
    if (computedPos === 'static') {
      thread.style.position = 'relative';
    }
    thread.appendChild(handle);
    activeResizer = handle;
  }

  function updateTabBadge(navItems) {
    if (window !== window.top) return;
    if (!currentSettings || !currentSettings.enabled || !currentSettings.tabUnreadBadgeEnabled) {
      if (originalTitleBase && document.title.startsWith('[')) {
        document.title = originalTitleBase;
      }
      return;
    }

    const totalUnread = navItems.filter((n) => n.unread).length;
    const rawTitle = document.title || 'Google Chat';
    const stripped = rawTitle.replace(/^\[●\d+\]\s*/, '');
    originalTitleBase = stripped;

    // Avoid duplicating if Google Chat itself already shows "(N)" at start
    if (totalUnread > 0 && !/^\(\d+\)/.test(stripped)) {
      const nextTitle = `[●${totalUnread}] ${stripped}`;
      if (document.title !== nextTitle) {
        document.title = nextTitle;
      }
    } else if (totalUnread === 0 && document.title !== stripped) {
      document.title = stripped;
    }
  }

  function refresh(tagged) {
    const info = tagged || GCS.dom.tagSemanticRoles();
    ensureUnreadFilterBar(info.sidebar, info.navItems);
    attachThreadResizer(info.thread);
    updateTabBadge(info.navItems);
  }

  function init(settings) {
    currentSettings = settings;
    refresh();
  }

  function update(settings) {
    currentSettings = settings;
    refresh();
  }

  GCS.unreadThread = {
    init,
    update,
    refresh,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.unreadThread;
  }
})();
