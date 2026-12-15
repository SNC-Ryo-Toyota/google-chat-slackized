(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const GCS = (root.GCS = root.GCS || {});

  let currentSettings = null;
  let listenerAttached = false;

  const KEYWORDS = new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
    'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw',
    'new', 'class', 'extends', 'import', 'export', 'from', 'default', 'async',
    'await', 'true', 'false', 'null', 'undefined', 'void', 'typeof', 'instanceof',
    'def', 'elif', 'lambda', 'pass', 'None', 'True', 'False', 'with', 'as', 'in',
    'public', 'private', 'protected', 'static', 'final', 'interface', 'implements',
    'package', 'enum', 'struct', 'type', 'func', 'defer', 'go', 'chan',
    'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP',
    'ORDER', 'BY', 'LIMIT', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
    'AND', 'OR', 'NOT', 'AS', 'NULL', 'CREATE', 'TABLE',
  ]);

  // Tokenizer that produces safe { type, text } segments (never uses innerHTML)
  function tokenizeCode(source) {
    const tokens = [];
    const text = String(source || '');
    const regex =
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

    let lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'plain', text: text.slice(lastIndex, match.index) });
      }
      const val = match[0];
      let type = 'plain';
      if (val.startsWith('//') || val.startsWith('/*') || val.startsWith('#')) {
        type = 'comment';
      } else if (
        val.startsWith('"') ||
        val.startsWith("'") ||
        val.startsWith('`')
      ) {
        type = 'string';
      } else if (/^\d/.test(val)) {
        type = 'number';
      } else if (KEYWORDS.has(val) || KEYWORDS.has(val.toUpperCase())) {
        type = 'keyword';
      }
      tokens.push({ type, text: val });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      tokens.push({ type: 'plain', text: text.slice(lastIndex) });
    }
    return tokens;
  }

  function buildHighlightedFragment(source) {
    const frag = document.createDocumentFragment();
    const tokens = tokenizeCode(source);
    for (const tok of tokens) {
      if (tok.type === 'plain') {
        frag.appendChild(document.createTextNode(tok.text));
      } else {
        const span = document.createElement('span');
        span.className = `gcs-tok-${tok.type}`;
        span.textContent = tok.text;
        frag.appendChild(span);
      }
    }
    return frag;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      ta.remove();
    }
    return Promise.resolve();
  }

  function enhanceCodeBlock(pre) {
    if (!pre || pre.getAttribute('data-gcs-code-enhanced') === 'true') return;
    const rawCode = pre.textContent || '';
    if (!rawCode.trim()) return;

    pre.setAttribute('data-gcs-code-enhanced', 'true');
    pre.setAttribute('data-gcs-raw-code', rawCode);

    // Apply lightweight syntax highlighting only if block is plain text / single code child
    const targetCodeEl =
      pre.children.length === 1 && pre.firstElementChild.tagName === 'CODE'
        ? pre.firstElementChild
        : pre.children.length === 0
          ? pre
          : null;

    if (targetCodeEl && rawCode.length <= 12000) {
      targetCodeEl.textContent = '';
      targetCodeEl.appendChild(buildHighlightedFragment(rawCode));
    }

    // Add Copy button
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gcs-code-copy-btn';
    btn.textContent = 'Copy';
    btn.setAttribute('aria-label', 'コードをコピー');
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      copyText(rawCode).then(() => {
        btn.textContent = 'Copied ✓';
        btn.setAttribute('data-copied', 'true');
        setTimeout(() => {
          btn.textContent = 'Copy';
          btn.removeAttribute('data-copied');
        }, 1500);
      });
    });

    pre.appendChild(btn);
  }

  function enhanceQuotes(scope = document) {
    const messages = GCS.dom.findMessageElements(scope);
    for (const msg of messages) {
      if (msg.getAttribute('data-gcs-quote-checked') === 'true') continue;
      msg.setAttribute('data-gcs-quote-checked', 'true');
      const leaves = msg.querySelectorAll('div, span, p');
      for (const node of leaves) {
        if (node.children.length > 0) continue;
        if (node.closest('pre, code, button, [role="button"]')) continue;
        const txt = (node.textContent || '').trimStart();
        if (/^>\s+\S/.test(txt)) {
          node.setAttribute('data-gcs-quote', 'true');
        }
      }
    }
  }

  function enhanceAll() {
    if (!currentSettings || !currentSettings.enabled || !currentSettings.markdownEnabled) {
      return;
    }
    const blocks = GCS.dom.findCodeBlocks();
    for (const pre of blocks) {
      enhanceCodeBlock(pre);
    }
    enhanceQuotes();
  }

  function wrapSelection(composer, prefix, suffix, multilinePrefix = false) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const selectedText = sel.toString();

    let replacement;
    if (multilinePrefix) {
      const lines = (selectedText || '').split('\n');
      replacement = lines.map((line) => `${prefix}${line}`).join('\n');
    } else {
      replacement = `${prefix}${selectedText}${suffix}`;
    }

    try {
      if (document.execCommand && document.execCommand('insertText', false, replacement)) {
        // Place cursor inside wrapper if nothing was selected
        if (!selectedText && suffix) {
          const curSel = window.getSelection();
          if (curSel && curSel.rangeCount > 0) {
            const r = curSel.getRangeAt(0);
            if (r.startContainer.nodeType === 3 && r.startOffset >= suffix.length) {
              r.setStart(r.startContainer, r.startOffset - suffix.length);
              r.collapse(true);
              curSel.removeAllRanges();
              curSel.addRange(r);
            }
          }
        }
        return;
      }
    } catch {
      // fall through
    }

    const range = sel.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(replacement);
    range.insertNode(textNode);
    range.setStart(textNode, selectedText ? replacement.length : prefix.length);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function onComposerKeyDown(e) {
    if (!currentSettings || !currentSettings.enabled || !currentSettings.markdownEnabled) {
      return;
    }
    if (GCS.dom.isIMEComposing(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    if (!GCS.dom.isChatComposer(e.target)) return;

    const composer =
      e.target.getAttribute && e.target.getAttribute('contenteditable') === 'true'
        ? e.target
        : e.target.closest('[contenteditable="true"]');
    if (!composer) return;

    const key = e.key.toLowerCase();
    // Cmd/Ctrl + E => inline code `...`
    if (key === 'e' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      wrapSelection(composer, '`', '`');
    }
    // Cmd/Ctrl + Shift + C => code block ```\n...\n```
    else if (key === 'c' && e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      wrapSelection(composer, '```\n', '\n```');
    }
    // Cmd/Ctrl + Shift + 9 => quote > ...
    else if ((e.key === '9' || e.key === '(') && e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      wrapSelection(composer, '> ', '', true);
    }
  }

  function init(settings) {
    currentSettings = settings;
    if (!listenerAttached) {
      document.addEventListener('keydown', onComposerKeyDown, true);
      listenerAttached = true;
    }
    enhanceAll();
  }

  function update(settings) {
    currentSettings = settings;
    enhanceAll();
  }

  GCS.markdown = {
    init,
    update,
    enhanceAll,
    tokenizeCode,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GCS.markdown;
  }
})();
