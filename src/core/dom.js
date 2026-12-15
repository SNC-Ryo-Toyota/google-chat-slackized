(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  const SEARCH_LABEL_RE = /(search|検索|filter|絞り込)/i;
  const SEND_LABEL_RE = /(^|\s)(send(\s+message)?|送信|メッセージを送信)(\s|$)/i;
  const EDIT_LABEL_RE = /(^|\s)(edit(\s+message)?|編集|メッセージを編集)(\s|$)/i;
  const UNREAD_LABEL_RE = /(unread|未読|new\s+message|件の新着|件の未読)/i;
  const THREAD_LABEL_RE = /(thread|スレッド|replies|返信)/i;
  const CLOSE_LABEL_RE = /(close|閉じる)/i;
  const SIDEBAR_TOGGLE_RE = /(main\s+menu|navigation|メイン\s*メニュー|ナビゲーション)/i;
  const REACTION_LABEL_RE = /(add\s+reaction|react|リアクションを追加|リアクション)/i;

  function isIMEComposing(event) {
    if (!event) return false;
    return Boolean(
      event.isComposing ||
        event.keyCode === 229 ||
        event.key === 'Process'
    );
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function getAriaText(el) {
    if (!el || !el.getAttribute) return '';
    return [
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.getAttribute('data-tooltip') || '',
    ]
      .join(' ')
      .trim();
  }

  function isChatComposer(el) {
    if (!el || el.nodeType !== 1) return false;
    const editable =
      el.getAttribute('contenteditable') === 'true'
        ? el
        : el.closest && el.closest('[contenteditable="true"]');
    if (!editable) return false;

    const role = editable.getAttribute('role');
    if (role && role !== 'textbox') return false;

    const aria = getAriaText(editable);
    if (SEARCH_LABEL_RE.test(aria)) return false;

    // Exclude search bars or dialogs that are not message composers
    if (editable.closest('[role="search"]')) return false;
    const dialog = editable.closest('[role="dialog"]');
    if (dialog) {
      // Allow message composer inside a thread/popout, exclude rename/search dialogs
      const dialogAria = getAriaText(dialog);
      if (SEARCH_LABEL_RE.test(dialogAria)) return false;
    }

    return true;
  }

  function findChatComposers(scope = document) {
    const candidates = scope.querySelectorAll(
      '[role="textbox"][contenteditable="true"], div[contenteditable="true"][aria-multiline="true"]'
    );
    return Array.from(candidates).filter((el) => isChatComposer(el) && isVisible(el));
  }

  function findSendButton(composer) {
    if (!composer) return null;
    let container = composer.parentElement;
    for (let depth = 0; depth < 8 && container; depth++) {
      const buttons = container.querySelectorAll('button, [role="button"]');
      for (const btn of buttons) {
        if (!isVisible(btn)) continue;
        const label = getAriaText(btn);
        if (SEND_LABEL_RE.test(label)) {
          return btn;
        }
      }
      container = container.parentElement;
    }
    return null;
  }

  function hasOpenAutocompletePopup() {
    const popups = document.querySelectorAll(
      '[role="listbox"], [role="menu"], [aria-expanded="true"][aria-haspopup="listbox"]'
    );
    for (const popup of popups) {
      if (popup.closest('#gcs-emoji-host, #gcs-switcher-host')) continue;
      if (popup.getAttribute('role') === 'listbox' && isVisible(popup)) {
        const options = popup.querySelectorAll('[role="option"]');
        if (options.length > 0) return true;
      }
    }
    return false;
  }

  function findHeader() {
    const banner = document.querySelector('header[role="banner"], [role="banner"]');
    if (banner && isVisible(banner)) return banner;
    const header = document.querySelector('header');
    return header && isVisible(header) ? header : null;
  }

  function findSidebar() {
    const navs = Array.from(document.querySelectorAll('[role="navigation"], nav'));
    let best = null;
    let bestScore = -1;
    for (const nav of navs) {
      if (!isVisible(nav)) continue;
      const rect = nav.getBoundingClientRect();
      // Left-side vertical panel heuristic
      if (rect.height < 200 || rect.width < 120 || rect.width > 520) continue;
      if (rect.left > window.innerWidth * 0.4) continue;
      const itemCount = nav.querySelectorAll(
        '[role="listitem"], [role="treeitem"], [role="link"], a[href]'
      ).length;
      const score = itemCount * 10 + (rect.left < 100 ? 50 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = nav;
      }
    }
    return best;
  }

  function findMainPane() {
    const mains = Array.from(document.querySelectorAll('[role="main"], main'));
    for (const m of mains) {
      if (isVisible(m)) return m;
    }
    return null;
  }

  function findThreadPane() {
    // 1) Explicit complementary region on the right side
    const regions = Array.from(
      document.querySelectorAll('[role="complementary"], aside, [role="region"]')
    );
    for (const region of regions) {
      if (!isVisible(region)) continue;
      const rect = region.getBoundingClientRect();
      if (rect.width < 220 || rect.height < 250) continue;
      if (rect.left < window.innerWidth * 0.35) continue;
      const aria = getAriaText(region);
      const hasComposer = region.querySelector('[role="textbox"][contenteditable="true"]');
      if (THREAD_LABEL_RE.test(aria) || (region.getAttribute('role') === 'complementary' && hasComposer)) {
        return region;
      }
    }
    // 2) Fallback: if 2+ visible composers exist, the rightmost composer's panel is likely the thread pane
    const composers = findChatComposers();
    if (composers.length >= 2) {
      composers.sort(
        (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left
      );
      const rightComposer = composers[composers.length - 1];
      let cur = rightComposer.parentElement;
      while (cur && cur !== document.body) {
        const rect = cur.getBoundingClientRect();
        if (
          rect.height > window.innerHeight * 0.55 &&
          rect.width >= 260 &&
          rect.width <= window.innerWidth * 0.65 &&
          rect.left > window.innerWidth * 0.3
        ) {
          return cur;
        }
        cur = cur.parentElement;
      }
    }
    return null;
  }

  function extractUnreadCount(text) {
    if (!text) return 0;
    const m = text.match(/(\d+)\s*(unread|未読|new\s+message|件の未読|件の新着)/i);
    if (m) return parseInt(m[1], 10) || 1;
    if (UNREAD_LABEL_RE.test(text)) return 1;
    return 0;
  }

  function isItemUnread(el) {
    if (!el || el.nodeType !== 1) return { unread: false, count: 0 };
    const aria = getAriaText(el);
    const fromAria = extractUnreadCount(aria);
    if (fromAria > 0) return { unread: true, count: fromAria };

    // Check child aria-labels for unread indicators
    const unreadDescendant = el.querySelector(
      '[aria-label*="unread" i], [aria-label*="未読"], [data-unread="true"]'
    );
    if (unreadDescendant) {
      const c = extractUnreadCount(getAriaText(unreadDescendant)) || 1;
      return { unread: true, count: c };
    }

    // Check numeric badge element (small standalone number like "3" or "99+")
    const spans = el.querySelectorAll('span, div');
    for (const s of spans) {
      if (s.children.length > 0) continue;
      const txt = (s.textContent || '').trim();
      if (/^\d{1,3}\+?$/.test(txt)) {
        const rect = s.getBoundingClientRect();
        if (rect.width > 0 && rect.width <= 44 && rect.height <= 28) {
          return { unread: true, count: parseInt(txt, 10) || 1 };
        }
      }
    }

    // Font weight heuristic (Google Chat bolds unread channel/DM names)
    const labelNode =
      el.querySelector('[role="presentation"] span, a span, span') || el;
    try {
      const weight = parseInt(window.getComputedStyle(labelNode).fontWeight, 10);
      if (weight >= 600) {
        // Avoid false positives on active/selected items that might also be bolded
        const isSelected =
          el.getAttribute('aria-selected') === 'true' ||
          el.getAttribute('aria-current') === 'page' ||
          el.getAttribute('aria-current') === 'true';
        if (!isSelected) {
          return { unread: true, count: 1 };
        }
      }
    } catch {
      // ignore
    }

    return { unread: false, count: 0 };
  }

  function cleanNavName(el) {
    const aria = el.getAttribute('aria-label') || '';
    if (aria) {
      // Strip trailing unread / status noise from aria-label
      const firstSegment = aria
        .split(/[,、。\n]/)[0]
        .replace(/\s*\d+\s*(unread|未読|件の未読).*$/i, '')
        .trim();
      if (firstSegment.length >= 1 && firstSegment.length <= 80) {
        return firstSegment;
      }
    }
    const text = (el.innerText || el.textContent || '')
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && !/^\d{1,3}\+?$/.test(s))[0];
    return (text || '').slice(0, 80);
  }

  function collectNavigationItems() {
    const sidebar = findSidebar();
    const scope = sidebar || document;
    const rawItems = scope.querySelectorAll(
      '[role="listitem"], [role="treeitem"], [role="option"], a[href*="/room/"], a[href*="/dm/"], a[href*="/space/"]'
    );

    const seen = new Set();
    const results = [];

    for (const raw of rawItems) {
      if (!isVisible(raw)) continue;
      if (raw.closest('#gcs-switcher-host, #gcs-unread-filter-bar')) continue;
      const rect = raw.getBoundingClientRect();
      if (rect.height < 22 || rect.height > 88 || rect.width < 80) continue;

      const clickable =
        raw.matches('a, button, [role="link"], [role="treeitem"], [role="option"]')
          ? raw
          : raw.querySelector('a, [role="link"], [role="button"], [tabindex="0"]') || raw;

      const name = cleanNavName(raw);
      if (!name || name.length < 1) continue;
      // Skip obvious section headers or generic buttons
      if (/^(home|ホーム|mentions|メンション|starred|スター付き|direct messages|ダイレクト メッセージ|spaces|スペース|apps|アプリ)$/i.test(name)) {
        continue;
      }

      const key = `${name}::${Math.round(rect.top)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const href = clickable.getAttribute('href') || '';
      let type = 'chat';
      if (/\/(room|space)\//i.test(href) || /space|スペース/i.test(getAriaText(raw))) {
        type = 'space';
      } else if (/\/dm\//i.test(href) || /direct|ダイレクト/i.test(getAriaText(raw))) {
        type = 'dm';
      }

      const active =
        raw.getAttribute('aria-selected') === 'true' ||
        clickable.getAttribute('aria-selected') === 'true' ||
        clickable.getAttribute('aria-current') === 'page' ||
        clickable.getAttribute('aria-current') === 'true';

      const { unread, count } = isItemUnread(raw);
      results.push({
        element: raw,
        clickable,
        name,
        type,
        unread,
        unreadCount: count,
        active,
      });
    }

    return results;
  }

  function findMessageElements(scope = document) {
    const main = scope === document ? findMainPane() || document : scope;
    const candidates = main.querySelectorAll(
      '[role="listitem"], [data-message-id], [data-topic-id]'
    );
    return Array.from(candidates).filter((el) => {
      if (!isVisible(el)) return false;
      if (el.closest('[role="navigation"]')) return false;
      const rect = el.getBoundingClientRect();
      return rect.width >= 180 && rect.height >= 20;
    });
  }

  function findCodeBlocks(scope = document) {
    const blocks = scope.querySelectorAll('pre, [role="code"]');
    return Array.from(blocks).filter((el) => {
      if (!isVisible(el)) return false;
      if (el.closest('#gcs-switcher-host, #gcs-help-host, #gcs-emoji-host')) return false;
      const text = (el.textContent || '').trim();
      return text.length >= 2;
    });
  }

  function findSidebarToggleButton() {
    const buttons = document.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      if (!isVisible(btn)) continue;
      if (SIDEBAR_TOGGLE_RE.test(getAriaText(btn))) return btn;
    }
    return null;
  }

  function findCloseButton(container) {
    if (!container) return null;
    const buttons = container.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      if (!isVisible(btn)) continue;
      if (CLOSE_LABEL_RE.test(getAriaText(btn))) return btn;
    }
    return null;
  }

  function findEditButtonInMessage(msgEl) {
    if (!msgEl) return null;
    const buttons = msgEl.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      if (EDIT_LABEL_RE.test(getAriaText(btn))) return btn;
    }
    return null;
  }

  function findReactionButtonInMessage(msgEl) {
    if (!msgEl) return null;
    const buttons = msgEl.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      if (REACTION_LABEL_RE.test(getAriaText(btn))) return btn;
    }
    return null;
  }

  function tagSemanticRoles() {
    // Clear stale role tags gently only when reassigned
    const header = findHeader();
    if (header) header.setAttribute('data-gcs-role', 'header');

    const sidebar = findSidebar();
    if (sidebar) sidebar.setAttribute('data-gcs-role', 'sidebar');

    const main = findMainPane();
    if (main) main.setAttribute('data-gcs-role', 'main');

    const thread = findThreadPane();
    document.querySelectorAll('[data-gcs-role="thread"]').forEach((el) => {
      if (el !== thread) el.removeAttribute('data-gcs-role');
    });
    if (thread) thread.setAttribute('data-gcs-role', 'thread');

    const composers = findChatComposers();
    for (const c of composers) {
      c.setAttribute('data-gcs-role', 'composer');
      const box = c.closest('form') || c.parentElement;
      if (box && !box.getAttribute('data-gcs-role')) {
        box.setAttribute('data-gcs-role', 'composer-wrap');
      }
    }

    const navItems = collectNavigationItems();
    for (const item of navItems) {
      item.element.setAttribute('data-gcs-role', 'nav-item');
      if (item.unread) {
        item.element.setAttribute('data-gcs-unread', 'true');
      } else {
        item.element.removeAttribute('data-gcs-unread');
      }
      if (item.active) {
        item.element.setAttribute('data-gcs-active', 'true');
      } else {
        item.element.removeAttribute('data-gcs-active');
      }
    }

    const messages = findMessageElements();
    for (const msg of messages) {
      msg.setAttribute('data-gcs-role', 'message');
    }

    return { header, sidebar, main, thread, composers, navItems, messages };
  }

  // Lightweight fuzzy scorer: higher is better, -1 means no match
  function fuzzyScore(query, target) {
    const q = (query || '').trim().toLowerCase();
    const t = (target || '').toLowerCase();
    if (!q) return 1;
    if (!t) return -1;
    if (t === q) return 1000;
    if (t.startsWith(q)) return 600 - (t.length - q.length);
    const idx = t.indexOf(q);
    if (idx !== -1) return 400 - idx * 2 - (t.length - q.length) * 0.1;

    // Subsequence match
    let qi = 0;
    let score = 0;
    let consecutive = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        qi++;
        consecutive++;
        score += 10 + consecutive * 5;
        if (ti === 0 || /[\s_\-/]/.test(t[ti - 1])) score += 15;
      } else {
        consecutive = 0;
      }
    }
    return qi === q.length ? score : -1;
  }

  function getDiagnostics() {
    const tagged = tagSemanticRoles();
    const codeBlocks = findCodeBlocks();
    return {
      isTopFrame: window === window.top,
      url: location.href,
      headerFound: Boolean(tagged.header),
      sidebarFound: Boolean(tagged.sidebar),
      mainFound: Boolean(tagged.main),
      threadFound: Boolean(tagged.thread),
      composersCount: tagged.composers.length,
      navItemsCount: tagged.navItems.length,
      unreadCount: tagged.navItems.filter((n) => n.unread).length,
      messagesCount: tagged.messages.length,
      codeBlocksCount: codeBlocks.length,
    };
  }

  GCS.dom = {
    isIMEComposing,
    isVisible,
    getAriaText,
    isChatComposer,
    findChatComposers,
    findSendButton,
    hasOpenAutocompletePopup,
    findHeader,
    findSidebar,
    findMainPane,
    findThreadPane,
    extractUnreadCount,
    isItemUnread,
    collectNavigationItems,
    findMessageElements,
    findCodeBlocks,
    findSidebarToggleButton,
    findCloseButton,
    findEditButtonInMessage,
    findReactionButtonInMessage,
    tagSemanticRoles,
    fuzzyScore,
    getDiagnostics,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.dom;
  }
})();
