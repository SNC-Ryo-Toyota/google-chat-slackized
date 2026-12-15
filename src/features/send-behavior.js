(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let currentSettings = null;
  let listenerAttached = false;
  let bypassingSyntheticSend = false;

  function insertNewlineAtCursor(composer) {
    try {
      // Primary: browser-native line break command works cleanly with Google Chat's contenteditable
      if (document.execCommand && document.execCommand('insertLineBreak')) {
        return true;
      }
    } catch {
      // fall through
    }
    try {
      if (document.execCommand && document.execCommand('insertText', false, '\n')) {
        return true;
      }
    } catch {
      // fall through
    }
    // DOM Range fallback
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const br = document.createElement('br');
    range.insertNode(br);
    range.setStartAfter(br);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function triggerSend(composer) {
    const sendBtn = GCS.dom.findSendButton(composer);
    if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') {
      sendBtn.click();
      return;
    }
    // Fallback: dispatch plain Enter keydown to let Google Chat handle send
    bypassingSyntheticSend = true;
    try {
      const evt = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      });
      composer.dispatchEvent(evt);
    } finally {
      bypassingSyntheticSend = false;
    }
  }

  function onKeyDown(e) {
    if (bypassingSyntheticSend) return;
    if (!currentSettings || !currentSettings.enabled) return;
    if (currentSettings.sendBehavior !== 'cmd_enter') return;
    if (e.key !== 'Enter') return;
    if (GCS.dom.isIMEComposing(e)) return;

    const target = e.target;
    if (!GCS.dom.isChatComposer(target)) return;

    // Do not hijack Enter when emoji autocomplete or native mention listbox is active
    if (GCS.emoji && typeof GCS.emoji.isOpen === 'function' && GCS.emoji.isOpen()) {
      return;
    }
    if (GCS.dom.hasOpenAutocompletePopup()) {
      return;
    }

    const composer =
      target.getAttribute && target.getAttribute('contenteditable') === 'true'
        ? target
        : target.closest('[contenteditable="true"]');
    if (!composer) return;

    const isSendCombo = e.metaKey || e.ctrlKey;
    const isPlainEnter = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;

    if (isSendCombo) {
      e.preventDefault();
      e.stopImmediatePropagation();
      triggerSend(composer);
    } else if (isPlainEnter) {
      e.preventDefault();
      e.stopImmediatePropagation();
      insertNewlineAtCursor(composer);
    }
  }

  function init(settings) {
    currentSettings = settings;
    if (!listenerAttached) {
      document.addEventListener('keydown', onKeyDown, true);
      listenerAttached = true;
    }
  }

  function update(settings) {
    currentSettings = settings;
  }

  GCS.sendBehavior = {
    init,
    update,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.sendBehavior;
  }
})();
