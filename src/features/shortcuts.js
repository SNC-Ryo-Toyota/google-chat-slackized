(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  const ALLOWED_ORIGINS = new Set([
    'https://chat.google.com',
    'https://mail.google.com',
  ]);

  let currentSettings = null;
  let initialized = false;

  // Quick Switcher Shadow DOM
  let switcherHost = null;
  let switcherShadow = null;
  let switcherInput = null;
  let switcherList = null;
  let switcherItems = [];
  let switcherFiltered = [];
  let switcherIndex = 0;

  // Help Modal Shadow DOM
  let helpHost = null;
  let helpShadow = null;

  function isSwitcherOpen() {
    return Boolean(switcherHost && switcherHost.style.display === 'flex');
  }

  function isHelpOpen() {
    return Boolean(helpHost && helpHost.style.display === 'flex');
  }

  function postToTop(action) {
    try {
      // Top frame validates event.origin against ALLOWED_ORIGINS
      window.top.postMessage({ type: `${GCS.MSG_PREFIX}${action}` }, '*');
    } catch {
      // ignore if top frame is inaccessible
    }
  }

  function ensureSwitcherUI() {
    if (switcherHost) return;
    switcherHost = document.createElement('div');
    switcherHost.id = 'gcs-switcher-host';
    switcherHost.style.cssText =
      'position:fixed;inset:0;z-index:2147483645;display:none;align-items:flex-start;justify-content:center;padding-top:11vh;background:rgba(0,0,0,0.52);backdrop-filter:blur(2px);';
    switcherShadow = switcherHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .dialog {
        width: min(580px, 92vw);
        background: #1a1d21;
        color: #f1f3f5;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 12px;
        box-shadow: 0 20px 55px rgba(0,0,0,0.5);
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .search-wrap {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 16px;
        border-bottom: 1px solid rgba(255,255,255,0.1);
      }
      .search-icon {
        font-size: 16px;
        opacity: 0.7;
      }
      input {
        flex: 1;
        background: transparent;
        border: none;
        outline: none;
        color: #ffffff;
        font-size: 15px;
      }
      input::placeholder {
        color: #8b949e;
      }
      .kbd {
        font-size: 11px;
        color: #9aa0a6;
        border: 1px solid rgba(255,255,255,0.18);
        border-radius: 4px;
        padding: 2px 6px;
      }
      .list {
        max-height: 360px;
        overflow-y: auto;
        padding: 6px;
      }
      .item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 12px;
        border-radius: 8px;
        cursor: pointer;
        font-size: 14px;
      }
      .item:hover, .item.selected {
        background: #1264A3;
        color: #fff;
      }
      .prefix {
        width: 20px;
        text-align: center;
        font-weight: 700;
        opacity: 0.75;
      }
      .name {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .item.unread .name {
        font-weight: 700;
        color: #fff;
      }
      .badge {
        background: #E01E5A;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        padding: 1px 7px;
        border-radius: 999px;
      }
      .active-tag {
        font-size: 11px;
        opacity: 0.7;
      }
      .empty {
        padding: 24px 16px;
        text-align: center;
        color: #9aa0a6;
        font-size: 13px;
      }
      .footer {
        display: flex;
        justify-content: space-between;
        padding: 8px 14px;
        font-size: 11.5px;
        color: #8b949e;
        border-top: 1px solid rgba(255,255,255,0.08);
        background: rgba(255,255,255,0.02);
      }
    `;

    const dialog = document.createElement('div');
    dialog.className = 'dialog';

    const searchWrap = document.createElement('div');
    searchWrap.className = 'search-wrap';

    const icon = document.createElement('span');
    icon.className = 'search-icon';
    icon.textContent = '⌘';

    switcherInput = document.createElement('input');
    switcherInput.type = 'text';
    switcherInput.placeholder = 'スペース・DM を検索してジャンプ...';

    const escHint = document.createElement('span');
    escHint.className = 'kbd';
    escHint.textContent = 'ESC';

    searchWrap.append(icon, switcherInput, escHint);

    switcherList = document.createElement('div');
    switcherList.className = 'list';

    const footer = document.createElement('div');
    footer.className = 'footer';
    const fLeft = document.createElement('span');
    fLeft.textContent = '↑↓ 選択 · Enter 移動';
    const fRight = document.createElement('span');
    fRight.textContent = '未読を優先表示';
    footer.append(fLeft, fRight);

    dialog.append(searchWrap, switcherList, footer);
    switcherShadow.append(style, dialog);

    switcherHost.addEventListener('mousedown', (e) => {
      if (e.target === switcherHost) closeSwitcher();
    });

    switcherInput.addEventListener('input', () => {
      filterSwitcher(switcherInput.value);
    });

    switcherInput.addEventListener('keydown', (e) => {
      if (GCS.dom.isIMEComposing(e)) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (switcherFiltered.length > 0) {
          switcherIndex = (switcherIndex + 1) % switcherFiltered.length;
          renderSwitcherList();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (switcherFiltered.length > 0) {
          switcherIndex =
            (switcherIndex - 1 + switcherFiltered.length) % switcherFiltered.length;
          renderSwitcherList();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        selectSwitcherItem(switcherFiltered[switcherIndex]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSwitcher();
      }
    });

    document.documentElement.appendChild(switcherHost);
  }

  function filterSwitcher(query) {
    const q = (query || '').trim();
    const scored = [];
    for (const item of switcherItems) {
      const baseScore = q ? GCS.dom.fuzzyScore(q, item.name) : 10;
      if (baseScore < 0) continue;
      const unreadBoost = item.unread ? 120 : 0;
      scored.push({ ...item, score: baseScore + unreadBoost });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    switcherFiltered = scored.slice(0, 30);
    switcherIndex = 0;
    renderSwitcherList();
  }

  function renderSwitcherList() {
    switcherList.textContent = '';
    if (switcherFiltered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent =
        switcherItems.length === 0
          ? 'サイドバーの会話項目が検出できませんでした（サイドバーを展開してお試しください）'
          : '一致するスペースまたは DM が見つかりません';
      switcherList.appendChild(empty);
      return;
    }

    switcherFiltered.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = [
        'item',
        idx === switcherIndex ? 'selected' : '',
        item.unread ? 'unread' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const prefix = document.createElement('span');
      prefix.className = 'prefix';
      prefix.textContent = item.type === 'space' ? '#' : item.type === 'dm' ? '@' : '💬';

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.name;

      row.append(prefix, name);

      if (item.unread) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = item.unreadCount > 1 ? String(item.unreadCount) : 'NEW';
        row.appendChild(badge);
      } else if (item.active) {
        const cur = document.createElement('span');
        cur.className = 'active-tag';
        cur.textContent = '現在';
        row.appendChild(cur);
      }

      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        selectSwitcherItem(item);
      });

      switcherList.appendChild(row);
    });

    const activeRow = switcherList.children[switcherIndex];
    if (activeRow && activeRow.scrollIntoView) {
      activeRow.scrollIntoView({ block: 'nearest' });
    }
  }

  function selectSwitcherItem(item) {
    closeSwitcher();
    if (!item || !item.clickable) return;
    item.clickable.click();
    // Focus chat composer shortly after switching
    setTimeout(() => {
      const composers = GCS.dom.findChatComposers();
      if (composers[0]) composers[0].focus();
    }, 180);
  }

  function openSwitcher() {
    if (window !== window.top) {
      postToTop('OPEN_SWITCHER');
      return;
    }
    closeHelp();
    ensureSwitcherUI();
    switcherItems = GCS.dom.collectNavigationItems();
    switcherInput.value = '';
    filterSwitcher('');
    switcherHost.style.display = 'flex';
    setTimeout(() => switcherInput.focus(), 10);
  }

  function closeSwitcher() {
    if (switcherHost) switcherHost.style.display = 'none';
  }

  // --- Shortcuts Help Modal ---
  function ensureHelpUI() {
    if (helpHost) return;
    helpHost = document.createElement('div');
    helpHost.id = 'gcs-help-host';
    helpHost.style.cssText =
      'position:fixed;inset:0;z-index:2147483645;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.52);backdrop-filter:blur(2px);';
    helpShadow = helpHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .card {
        width: min(560px, 92vw);
        max-height: 82vh;
        overflow-y: auto;
        background: #1a1d21;
        color: #f1f3f5;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 12px;
        box-shadow: 0 20px 55px rgba(0,0,0,0.5);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding: 18px 20px;
      }
      .head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 14px;
      }
      h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }
      .close {
        background: transparent;
        border: 1px solid rgba(255,255,255,0.18);
        color: #d1d2d3;
        border-radius: 6px;
        padding: 3px 9px;
        cursor: pointer;
        font-size: 12px;
      }
      .row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 14px;
        padding: 8px 0;
        border-bottom: 1px solid rgba(255,255,255,0.07);
        font-size: 13px;
      }
      .row:last-child { border-bottom: none; }
      .keys {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11.5px;
        background: rgba(255,255,255,0.09);
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 5px;
        padding: 3px 7px;
        white-space: nowrap;
        color: #79c0ff;
      }
      .desc {
        color: #d1d2d3;
        text-align: right;
      }
    `;

    const card = document.createElement('div');
    card.className = 'card';

    const head = document.createElement('div');
    head.className = 'head';
    const title = document.createElement('h2');
    title.textContent = 'Google Chat Slack-ized ショートカット';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.textContent = 'ESC で閉じる';
    closeBtn.addEventListener('click', closeHelp);
    head.append(title, closeBtn);
    card.appendChild(head);

    for (const s of GCS.SHORTCUTS_HELP || []) {
      const row = document.createElement('div');
      row.className = 'row';
      const keys = document.createElement('span');
      keys.className = 'keys';
      keys.textContent = s.keys;
      const desc = document.createElement('span');
      desc.className = 'desc';
      desc.textContent = s.label;
      row.append(keys, desc);
      card.appendChild(row);
    }

    helpShadow.append(style, card);
    helpHost.addEventListener('mousedown', (e) => {
      if (e.target === helpHost) closeHelp();
    });
    document.documentElement.appendChild(helpHost);
  }

  function openHelp() {
    if (window !== window.top) {
      postToTop('OPEN_HELP');
      return;
    }
    closeSwitcher();
    ensureHelpUI();
    helpHost.style.display = 'flex';
  }

  function closeHelp() {
    if (helpHost) helpHost.style.display = 'none';
  }

  function navigateConversation(direction, unreadOnlyMode) {
    if (window !== window.top) {
      postToTop(
        unreadOnlyMode
          ? direction > 0
            ? 'NAV_UNREAD_NEXT'
            : 'NAV_UNREAD_PREV'
          : direction > 0
            ? 'NAV_NEXT'
            : 'NAV_PREV'
      );
      return;
    }
    const items = GCS.dom.collectNavigationItems();
    if (items.length === 0) return;

    const pool = unreadOnlyMode ? items.filter((i) => i.unread) : items;
    if (pool.length === 0) return;

    const currentIdx = pool.findIndex((i) => i.active);
    let nextIdx;
    if (currentIdx === -1) {
      nextIdx = direction > 0 ? 0 : pool.length - 1;
    } else {
      nextIdx = (currentIdx + direction + pool.length) % pool.length;
    }
    pool[nextIdx].clickable.click();
  }

  function editLastOwnMessage() {
    const messages = GCS.dom.findMessageElements();
    for (let i = messages.length - 1; i >= Math.max(0, messages.length - 15); i--) {
      const msg = messages[i];
      // Trigger hover so Google Chat mounts/shows action toolbar
      msg.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      msg.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      const editBtn = GCS.dom.findEditButtonInMessage(msg);
      if (editBtn) {
        editBtn.click();
        return true;
      }
    }
    return false;
  }

  function toggleSidebar() {
    if (window !== window.top) {
      postToTop('TOGGLE_SIDEBAR');
      return;
    }
    const btn = GCS.dom.findSidebarToggleButton();
    if (btn) btn.click();
  }

  function onKeyDown(e) {
    if (!currentSettings || !currentSettings.enabled || !currentSettings.shortcutsEnabled) {
      return;
    }
    if (GCS.dom.isIMEComposing(e)) return;

    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    // Cmd/Ctrl + K -> Quick Switcher
    if (mod && !e.altKey && !e.shiftKey && key === 'k') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isSwitcherOpen()) closeSwitcher();
      else openSwitcher();
      return;
    }

    // Cmd/Ctrl + / -> Shortcuts Help
    if (mod && !e.altKey && e.key === '/') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isHelpOpen()) closeHelp();
      else openHelp();
      return;
    }

    // Cmd/Ctrl + Shift + \ -> Toggle Sidebar
    if (mod && e.shiftKey && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleSidebar();
      return;
    }

    // Alt + ArrowUp / ArrowDown -> Next / Prev conversation (Shift for unread only)
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      navigateConversation(dir, e.shiftKey);
      return;
    }

    // ArrowUp inside an empty chat composer -> Edit last own message
    if (
      e.key === 'ArrowUp' &&
      !mod &&
      !e.altKey &&
      !e.shiftKey &&
      GCS.dom.isChatComposer(e.target)
    ) {
      if (GCS.emoji && GCS.emoji.isOpen()) return;
      const composer =
        e.target.getAttribute && e.target.getAttribute('contenteditable') === 'true'
          ? e.target
          : e.target.closest('[contenteditable="true"]');
      if (composer && (composer.textContent || '').trim() === '') {
        if (editLastOwnMessage()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
      return;
    }

    // Escape -> close modals, emoji picker, or thread pane
    if (e.key === 'Escape') {
      if (isSwitcherOpen()) {
        e.preventDefault();
        closeSwitcher();
        return;
      }
      if (isHelpOpen()) {
        e.preventDefault();
        closeHelp();
        return;
      }
      if (GCS.emoji && GCS.emoji.isOpen()) {
        e.preventDefault();
        GCS.emoji.close();
        return;
      }
      const thread = GCS.dom.findThreadPane();
      if (thread) {
        const closeBtn = GCS.dom.findCloseButton(thread);
        if (closeBtn) {
          closeBtn.click();
        }
      }
    }
  }

  function onWindowMessage(event) {
    if (!ALLOWED_ORIGINS.has(event.origin)) return;
    const data = event.data;
    if (!data || typeof data.type !== 'string' || !data.type.startsWith(GCS.MSG_PREFIX)) {
      return;
    }
    const action = data.type.slice(GCS.MSG_PREFIX.length);
    if (action === 'OPEN_SWITCHER') openSwitcher();
    else if (action === 'OPEN_HELP') openHelp();
    else if (action === 'TOGGLE_SIDEBAR') toggleSidebar();
    else if (action === 'NAV_NEXT') navigateConversation(1, false);
    else if (action === 'NAV_PREV') navigateConversation(-1, false);
    else if (action === 'NAV_UNREAD_NEXT') navigateConversation(1, true);
    else if (action === 'NAV_UNREAD_PREV') navigateConversation(-1, true);
  }

  function init(settings) {
    currentSettings = settings;
    if (!initialized) {
      document.addEventListener('keydown', onKeyDown, true);
      if (window === window.top) {
        window.addEventListener('message', onWindowMessage);
      }
      initialized = true;
    }
  }

  function update(settings) {
    currentSettings = settings;
    if (!settings || !settings.enabled || !settings.shortcutsEnabled) {
      closeSwitcher();
      closeHelp();
    }
  }

  GCS.shortcuts = {
    init,
    update,
    openSwitcher,
    closeSwitcher,
    openHelp,
    closeHelp,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.shortcuts;
  }
})();
