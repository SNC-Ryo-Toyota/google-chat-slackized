(() => {
  const GCS = window.GCS;
  let state = GCS.settings.mergeSettings({});

  const enabledEl = document.getElementById('enabled');
  const controlsEl = document.getElementById('controls');
  const themeGridEl = document.getElementById('theme-grid');
  const threadWidthEl = document.getElementById('thread-width');
  const threadWidthValEl = document.getElementById('thread-width-val');
  const quickReactionsEl = document.getElementById('quick-reactions');
  const saveStatusEl = document.getElementById('save-status');
  const diagPanelEl = document.getElementById('diag-panel');

  let statusTimer = null;
  function flashSaved(msg = '保存しました') {
    saveStatusEl.textContent = msg;
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      saveStatusEl.textContent = '同期済み';
    }, 1200);
  }

  function persist(partial) {
    state = GCS.settings.mergeSettings({ ...state, ...partial });
    render();
    GCS.settings.saveSettings(partial).then(() => flashSaved());
  }

  function buildThemeCards() {
    themeGridEl.textContent = '';
    for (const t of GCS.THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-card';
      btn.dataset.theme = t.id;

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      const side = document.createElement('span');
      side.className = 'swatch-side';
      side.style.background = t.sidebar;
      const main = document.createElement('span');
      main.className = 'swatch-main';
      main.style.background = t.surface;
      swatch.append(side, main);

      const meta = document.createElement('span');
      const name = document.createElement('span');
      name.className = 'theme-name';
      name.textContent = t.name;
      const desc = document.createElement('span');
      desc.className = 'theme-desc';
      desc.textContent = t.description;
      meta.append(name, desc);

      btn.append(swatch, meta);
      btn.addEventListener('click', () => persist({ theme: t.id }));
      themeGridEl.appendChild(btn);
    }
  }

  function render() {
    enabledEl.checked = state.enabled;
    controlsEl.classList.toggle('disabled', !state.enabled);

    themeGridEl.querySelectorAll('.theme-card').forEach((card) => {
      card.setAttribute('data-selected', card.dataset.theme === state.theme ? 'true' : 'false');
    });

    document.querySelectorAll('.seg-btn[data-send]').forEach((btn) => {
      btn.setAttribute(
        'data-selected',
        btn.dataset.send === state.sendBehavior ? 'true' : 'false'
      );
    });

    document.querySelectorAll('input[data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      input.checked = Boolean(state[key]);
    });

    threadWidthEl.value = String(state.threadWidth);
    threadWidthValEl.textContent = `${state.threadWidth}px`;
    if (document.activeElement !== quickReactionsEl) {
      quickReactionsEl.value = (state.quickReactions || []).join(' ');
    }
  }

  function sendToActiveChatTab(message) {
    return new Promise((resolve) => {
      if (!chrome.tabs || !chrome.tabs.query) {
        resolve({ error: 'タブAPIが利用できません' });
        return;
      }
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        if (!tab || !tab.id) {
          resolve({ error: 'アクティブなタブが見つかりません' });
          return;
        }
        chrome.tabs.sendMessage(tab.id, message, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({
              error: 'Google Chat タブ (chat.google.com) を開いた状態で実行してください',
            });
            return;
          }
          resolve(resp || {});
        });
      });
    });
  }

  // Wire events
  enabledEl.addEventListener('change', () => {
    persist({ enabled: enabledEl.checked });
  });

  document.querySelectorAll('.seg-btn[data-send]').forEach((btn) => {
    btn.addEventListener('click', () => {
      persist({ sendBehavior: btn.dataset.send });
    });
  });

  document.querySelectorAll('input[data-setting]').forEach((input) => {
    input.addEventListener('change', () => {
      persist({ [input.dataset.setting]: input.checked });
    });
  });

  threadWidthEl.addEventListener('input', () => {
    const val = Number(threadWidthEl.value);
    threadWidthValEl.textContent = `${val}px`;
    persist({ threadWidth: val });
  });

  let reactionTimer = null;
  quickReactionsEl.addEventListener('input', () => {
    if (reactionTimer) clearTimeout(reactionTimer);
    reactionTimer = setTimeout(() => {
      const list = quickReactionsEl.value
        .split(/[\s,、]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      if (list.length > 0) {
        persist({ quickReactions: list });
      }
    }, 300);
  });

  document.getElementById('btn-switcher').addEventListener('click', async () => {
    const res = await sendToActiveChatTab({ type: 'GCS_OPEN_SWITCHER' });
    if (res.error) {
      diagPanelEl.hidden = false;
      diagPanelEl.textContent = res.error;
    } else {
      window.close();
    }
  });

  document.getElementById('btn-help').addEventListener('click', async () => {
    const res = await sendToActiveChatTab({ type: 'GCS_OPEN_HELP' });
    if (res.error) {
      diagPanelEl.hidden = false;
      diagPanelEl.textContent = res.error;
    } else {
      window.close();
    }
  });

  document.getElementById('btn-diag').addEventListener('click', async () => {
    diagPanelEl.hidden = false;
    diagPanelEl.textContent = 'DOM 検出をチェック中...';
    const res = await sendToActiveChatTab({ type: 'GCS_GET_DIAGNOSTICS' });
    if (res.error) {
      diagPanelEl.textContent = res.error;
      return;
    }
    const ok = (b) => (b ? 'OK' : '未検出');
    diagPanelEl.textContent = [
      `Header: ${ok(res.headerFound)} | Sidebar: ${ok(res.sidebarFound)}`,
      `Main:   ${ok(res.mainFound)} | Thread:  ${ok(res.threadFound)}`,
      `Nav items: ${res.navItemsCount ?? 0} (未読: ${res.unreadCount ?? 0})`,
      `Messages:  ${res.messagesCount ?? 0} | Code: ${res.codeBlocksCount ?? 0}`,
      `Composers: ${res.composersCount ?? 0}`,
    ].join('\n');
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    persist({ ...GCS.DEFAULT_SETTINGS });
    flashSaved('初期化しました');
  });

  buildThemeCards();
  GCS.settings.loadSettings().then((loaded) => {
    state = loaded;
    render();
  });
})();
