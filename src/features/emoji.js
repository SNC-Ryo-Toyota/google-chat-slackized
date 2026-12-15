(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let currentSettings = null;
  let emojiUsage = {};
  let initialized = false;

  // --- Autocomplete state ---
  let hostEl = null;
  let shadow = null;
  let listEl = null;
  let activeMatches = [];
  let selectedIndex = 0;
  let activeTrigger = null; // { composer, textNode, startOffset, endOffset, query }

  // --- Hover quick action bar state ---
  let actionHost = null;
  let actionShadow = null;
  let actionBarEl = null;
  let toastEl = null;
  let hoveredMessage = null;
  let hideTimer = null;

  function searchEmojis(query, usageMap = emojiUsage, limit = 8) {
    const q = (query || '').trim().toLowerCase();
    const catalog = GCS.EMOJI_CATALOG || [];
    const fuzzy = GCS.dom.fuzzyScore;
    const scored = [];

    for (const item of catalog) {
      let best = fuzzy(q, item.code);
      for (const alias of item.aliases || []) {
        const s = fuzzy(q, alias);
        if (s > best) best = s - 5; // slight preference for canonical code
      }
      if (best >= 0) {
        const freq = Number(usageMap[item.code] || 0);
        scored.push({
          ...item,
          score: best + Math.min(freq * 25, 250),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
    return scored.slice(0, limit);
  }

  function ensureAutocompleteUI() {
    if (hostEl) return;
    hostEl = document.createElement('div');
    hostEl.id = 'gcs-emoji-host';
    hostEl.style.cssText =
      'position:fixed;z-index:2147483640;display:none;pointer-events:auto;';
    shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .panel {
        width: 270px;
        max-height: 280px;
        overflow-y: auto;
        background: #1e2228;
        color: #f1f3f5;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 10px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.35);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding: 4px;
      }
      .header {
        font-size: 11px;
        color: #9aa0a6;
        padding: 4px 8px 6px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
        display: flex;
        justify-content: space-between;
      }
      .item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 8px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 13px;
      }
      .item:hover, .item.selected {
        background: #1264A3;
        color: #fff;
      }
      .glyph {
        font-size: 18px;
        width: 22px;
        text-align: center;
      }
      .code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12.5px;
      }
    `;

    const panel = document.createElement('div');
    panel.className = 'panel';

    const header = document.createElement('div');
    header.className = 'header';
    const left = document.createElement('span');
    left.textContent = 'Emoji Shortcode';
    const right = document.createElement('span');
    right.textContent = '↑↓ / Enter';
    header.append(left, right);

    listEl = document.createElement('div');
    panel.append(header, listEl);
    shadow.append(style, panel);
    document.documentElement.appendChild(hostEl);
  }

  function closeAutocomplete() {
    activeTrigger = null;
    activeMatches = [];
    selectedIndex = 0;
    if (hostEl) hostEl.style.display = 'none';
  }

  function isOpen() {
    return Boolean(hostEl && hostEl.style.display !== 'none' && activeMatches.length > 0);
  }

  function renderAutocomplete() {
    ensureAutocompleteUI();
    listEl.textContent = '';

    activeMatches.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = idx === selectedIndex ? 'item selected' : 'item';

      const glyph = document.createElement('span');
      glyph.className = 'glyph';
      glyph.textContent = item.emoji;

      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = `:${item.code}:`;

      row.append(glyph, code);
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applyEmojiChoice(item);
      });
      listEl.appendChild(row);
    });

    const selectedRow = listEl.children[selectedIndex];
    if (selectedRow && selectedRow.scrollIntoView) {
      selectedRow.scrollIntoView({ block: 'nearest' });
    }
  }

  function positionAutocomplete(range) {
    ensureAutocompleteUI();
    const rect = range.getBoundingClientRect();
    const x = Math.min(Math.max(8, rect.left), window.innerWidth - 290);
    const popupHeight = Math.min(280, activeMatches.length * 34 + 36);
    const preferTop = rect.top - popupHeight - 8;
    const y = preferTop > 8 ? preferTop : Math.min(rect.bottom + 8, window.innerHeight - popupHeight - 8);
    hostEl.style.left = `${x}px`;
    hostEl.style.top = `${y}px`;
    hostEl.style.display = 'block';
  }

  function applyEmojiChoice(item) {
    if (!activeTrigger || !item) return;
    const { composer, textNode, startOffset, endOffset } = activeTrigger;

    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.setStart(textNode, startOffset);
      range.setEnd(textNode, endOffset);
      sel.removeAllRanges();
      sel.addRange(range);

      if (!document.execCommand || !document.execCommand('insertText', false, `${item.emoji} `)) {
        range.deleteContents();
        const node = document.createTextNode(`${item.emoji} `);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        composer.dispatchEvent(new Event('input', { bubbles: true }));
      }
      emojiUsage[item.code] = (emojiUsage[item.code] || 0) + 1;
      GCS.settings.bumpEmojiUsage(item.code);
    } catch {
      // ignore if DOM mutated mid-edit
    } finally {
      closeAutocomplete();
    }
  }

  function detectTrigger(composer) {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || sel.rangeCount === 0) {
      closeAutocomplete();
      return;
    }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (!node || node.nodeType !== 3) {
      closeAutocomplete();
      return;
    }
    const beforeCursor = node.textContent.slice(0, range.startOffset);
    const match = beforeCursor.match(/(?:^|\s):([a-zA-Z0-9_+\-\u3040-\u30ff\u4e00-\u9faf]{1,32})$/);
    if (!match) {
      closeAutocomplete();
      return;
    }
    const query = match[1];
    const colonOffset = range.startOffset - query.length - 1;
    const matches = searchEmojis(query);
    if (matches.length === 0) {
      closeAutocomplete();
      return;
    }

    activeTrigger = {
      composer,
      textNode: node,
      startOffset: colonOffset,
      endOffset: range.startOffset,
      query,
    };
    activeMatches = matches;
    selectedIndex = 0;
    renderAutocomplete();
    positionAutocomplete(range);
  }

  function onInput(e) {
    if (!currentSettings || !currentSettings.enabled || !currentSettings.emojiShortcodesEnabled) {
      closeAutocomplete();
      return;
    }
    if (GCS.dom.isIMEComposing(e)) return;
    if (!GCS.dom.isChatComposer(e.target)) {
      closeAutocomplete();
      return;
    }
    const composer =
      e.target.getAttribute && e.target.getAttribute('contenteditable') === 'true'
        ? e.target
        : e.target.closest('[contenteditable="true"]');
    if (composer) detectTrigger(composer);
  }

  function onKeyDown(e) {
    if (!isOpen()) return;
    if (GCS.dom.isIMEComposing(e)) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopImmediatePropagation();
      selectedIndex = (selectedIndex + 1) % activeMatches.length;
      renderAutocomplete();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopImmediatePropagation();
      selectedIndex = (selectedIndex - 1 + activeMatches.length) % activeMatches.length;
      renderAutocomplete();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      e.stopImmediatePropagation();
      applyEmojiChoice(activeMatches[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeAutocomplete();
    }
  }

  // --- Hover Quick Actions Bar (Quick Reactions + Quote + Copy) ---
  function ensureQuickActionUI() {
    if (actionHost) return;
    actionHost = document.createElement('div');
    actionHost.id = 'gcs-quick-action-host';
    actionHost.style.cssText =
      'position:fixed;z-index:2147483635;display:none;pointer-events:auto;';
    actionShadow = actionHost.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .bar {
        display: flex;
        align-items: center;
        gap: 2px;
        background: #ffffff;
        border: 1px solid rgba(0,0,0,0.14);
        border-radius: 8px;
        padding: 2px 4px;
        box-shadow: 0 4px 14px rgba(0,0,0,0.16);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .bar.dark {
        background: #222529;
        border-color: rgba(255,255,255,0.16);
      }
      button {
        border: none;
        background: transparent;
        cursor: pointer;
        border-radius: 6px;
        padding: 3px 6px;
        font-size: 14px;
        line-height: 1.2;
        color: #1d1c1d;
        transition: background 0.12s ease;
      }
      .bar.dark button {
        color: #d1d2d3;
      }
      button:hover {
        background: rgba(18, 100, 163, 0.15);
      }
      .bar.dark button:hover {
        background: rgba(255, 255, 255, 0.12);
      }
      .sep {
        width: 1px;
        height: 16px;
        background: rgba(128,128,128,0.28);
        margin: 0 2px;
      }
      .util {
        font-size: 11.5px;
        font-weight: 600;
        padding: 3px 7px;
      }
      .toast {
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: #1d1c1d;
        color: #fff;
        padding: 8px 14px;
        border-radius: 8px;
        font-size: 12.5px;
        box-shadow: 0 6px 20px rgba(0,0,0,0.28);
        opacity: 0;
        transform: translateY(8px);
        transition: opacity 0.18s ease, transform 0.18s ease;
        pointer-events: none;
      }
      .toast.show {
        opacity: 1;
        transform: translateY(0);
      }
    `;

    actionBarEl = document.createElement('div');
    actionBarEl.className = 'bar';
    toastEl = document.createElement('div');
    toastEl.className = 'toast';

    actionHost.addEventListener('mouseenter', () => {
      if (hideTimer) clearTimeout(hideTimer);
    });
    actionHost.addEventListener('mouseleave', () => {
      scheduleHideBar();
    });

    actionShadow.append(style, actionBarEl, toastEl);
    document.documentElement.appendChild(actionHost);
  }

  let toastTimer = null;
  function showToast(msg) {
    ensureQuickActionUI();
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 1800);
  }

  function scheduleHideBar() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (actionHost) actionHost.style.display = 'none';
      hoveredMessage = null;
    }, 180);
  }

  function extractMessageText(msgEl) {
    if (!msgEl) return '';
    const clone = msgEl.cloneNode(true);
    clone.querySelectorAll('button, [role="button"], .gcs-code-copy-btn').forEach((n) => n.remove());
    return (clone.innerText || clone.textContent || '').trim();
  }

  function insertQuoteIntoComposer(msgEl) {
    const raw = extractMessageText(msgEl);
    if (!raw) return;
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 4);
    const quoted = lines.map((l) => `> ${l}`).join('\n') + '\n';

    const composers = GCS.dom.findChatComposers();
    const composer = composers[0];
    if (!composer) {
      navigator.clipboard?.writeText(quoted);
      showToast('引用テキストをコピーしました');
      return;
    }
    composer.focus();
    try {
      if (!document.execCommand || !document.execCommand('insertText', false, quoted)) {
        composer.textContent = `${composer.textContent || ''}${quoted}`;
        composer.dispatchEvent(new Event('input', { bubbles: true }));
      }
      showToast('引用を入力欄に挿入しました');
    } catch {
      navigator.clipboard?.writeText(quoted);
      showToast('引用テキストをコピーしました');
    }
  }

  function triggerQuickReaction(msgEl, emoji) {
    const reactBtn = GCS.dom.findReactionButtonInMessage(msgEl);
    if (reactBtn) {
      reactBtn.click();
      // Attempt to locate newly opened emoji search input and pick emoji
      setTimeout(() => {
        const searchInputs = document.querySelectorAll(
          'input[type="search"], input[type="text"], input[aria-label*="Search" i], input[aria-label*="検索"]'
        );
        const visibleInput = Array.from(searchInputs).find((i) => GCS.dom.isVisible(i));
        if (visibleInput) {
          const item = (GCS.EMOJI_CATALOG || []).find((e) => e.emoji === emoji);
          visibleInput.focus();
          visibleInput.value = item ? item.code : emoji;
          visibleInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }, 120);
      return;
    }
    // Fallback: insert emoji into composer or copy
    navigator.clipboard?.writeText(emoji);
    showToast(`${emoji} をコピーしました`);
  }

  function renderQuickActionBar(msgEl) {
    ensureQuickActionUI();
    const isDark =
      GCS.theme && typeof GCS.theme.isDarkScheme === 'function'
        ? GCS.theme.isDarkScheme(currentSettings)
        : Boolean(
            currentSettings &&
              (currentSettings.theme === 'dark' || currentSettings.theme === 'midnight')
          );
    actionBarEl.className = isDark ? 'bar dark' : 'bar';
    actionBarEl.textContent = '';

    const reactions = (currentSettings && currentSettings.quickReactions) || [
      '👍', '✅', '👀', '🎉',
    ];
    for (const emoji of reactions.slice(0, 6)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = emoji;
      btn.title = `${emoji} でリアクション`;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        triggerQuickReaction(msgEl, emoji);
      });
      actionBarEl.appendChild(btn);
    }

    const sep = document.createElement('span');
    sep.className = 'sep';
    actionBarEl.appendChild(sep);

    const quoteBtn = document.createElement('button');
    quoteBtn.type = 'button';
    quoteBtn.className = 'util';
    quoteBtn.textContent = '引用';
    quoteBtn.title = 'このメッセージを引用返信';
    quoteBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      insertQuoteIntoComposer(msgEl);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'util';
    copyBtn.textContent = 'Copy';
    copyBtn.title = 'メッセージ本文をコピー';
    copyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const txt = extractMessageText(msgEl);
      if (txt) {
        navigator.clipboard?.writeText(txt);
        showToast('メッセージをコピーしました');
      }
    });

    actionBarEl.append(quoteBtn, copyBtn);

    const rect = msgEl.getBoundingClientRect();
    const barWidth = reactions.slice(0, 6).length * 30 + 110;
    const left = Math.max(12, Math.min(rect.right - barWidth - 16, window.innerWidth - barWidth - 16));
    const top = Math.max(8, rect.top - 16);
    actionHost.style.left = `${left}px`;
    actionHost.style.top = `${top}px`;
    actionHost.style.display = 'block';
  }

  function onMouseOver(e) {
    if (!currentSettings || !currentSettings.enabled || !currentSettings.quickActionsEnabled) {
      return;
    }
    const msg = e.target && e.target.closest && e.target.closest('[data-gcs-role="message"]');
    if (!msg) return;
    if (hideTimer) clearTimeout(hideTimer);
    if (hoveredMessage === msg && actionHost && actionHost.style.display === 'block') return;
    hoveredMessage = msg;
    renderQuickActionBar(msg);
  }

  function onMouseOut(e) {
    if (!hoveredMessage) return;
    const related = e.relatedTarget;
    if (related && (hoveredMessage.contains(related) || related === actionHost)) return;
    scheduleHideBar();
  }

  function init(settings) {
    currentSettings = settings;
    GCS.settings.loadEmojiUsage().then((u) => {
      emojiUsage = u || {};
    });

    if (!initialized) {
      document.addEventListener('input', onInput, true);
      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('mouseover', onMouseOver, true);
      document.addEventListener('mouseout', onMouseOut, true);
      document.addEventListener(
        'click',
        (e) => {
          if (hostEl && !hostEl.contains(e.target)) closeAutocomplete();
        },
        true
      );
      initialized = true;
    }
  }

  function update(settings) {
    currentSettings = settings;
    if (!settings || !settings.enabled || !settings.emojiShortcodesEnabled) {
      closeAutocomplete();
    }
    if (!settings || !settings.enabled || !settings.quickActionsEnabled) {
      if (actionHost) actionHost.style.display = 'none';
    }
  }

  GCS.emoji = {
    init,
    update,
    isOpen,
    close: closeAutocomplete,
    searchEmojis,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.emoji;
  }
})();
