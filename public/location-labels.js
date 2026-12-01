// Padronizacao visual dos nomes de locais em todas as telas.
// Nao altera IDs, chaves ERP, valores dos controles, estoque ou calculos.
(function () {
  'use strict';
  if (window.DB_LOCATION_LABELS?.version === '20261201-global-v4') return;

  const replacements = [
    [/\bF\.?\s+SS\s+FRANCISCO\b/gi, 'FAZENDA SACO SÃO FRANCISCO'],
    [/\bF\.?\s+S\s+SF\b/gi, 'FAZENDA SACO SÃO FRANCISCO'],
    [/\bF\.?\s+S\s+FRANCISCO\b/gi, 'FAZENDA SACO SÃO FRANCISCO'],
    [/\bF\.?\s+S\s+TAPERA\b/gi, 'FAZENDA SACO DA TAPERA'],
    [/\bF\.?\s+SJ\b/gi, 'FAZENDA SÃO JOÃO'],
    [/\bF\.?\s+CHUA\b/gi, 'FAZENDA CHUÁ'],
    [/\bF\.?\s+B\s+RETIRO\b/gi, 'FAZENDA BOM RETIRO'],
    [/\bF\.?\s+PONTAL\b/gi, 'FAZENDA PONTAL'],
    [/\bG\.?\s+B\s+RETIRO\b/gi, 'GRANJA BOM RETIRO'],
    [/\bG\.?\s+GERIBA\b/gi, 'GRANJA GERIBÁ'],
    [/\bG\.?\s+S\s+CRUZ\b/gi, 'GRANJA SANTA CRUZ'],
    [/\bFAZ\.?\s+PONTAL\b/gi, 'FAZENDA PONTAL'],
    [/\bFAZ\.?\s+B\s+RETIRO\b/gi, 'FAZENDA BOM RETIRO'],
    [/\bCDI\s+DE\s+PECAS\s+CHUA\b/gi, 'CDI DE PEÇAS CHUÁ']
  ];

  function format(value) {
    if (typeof value !== 'string') return value;
    let next = value;
    for (const [pattern, fullName] of replacements) next = next.replace(pattern, fullName);
    return next;
  }

  // Identificadores e atributos 'value' sao preservados: apenas texto visivel.
  const skipSelector = 'script,style,noscript,textarea,pre,code';
  function updateAttributes(el) {
    if (!el || !el.getAttribute || el.closest(skipSelector)) return;
    for (const attr of ['title', 'aria-label', 'placeholder']) {
      if (!el.hasAttribute(attr)) continue;
      const oldValue = el.getAttribute(attr);
      const newValue = format(oldValue);
      if (oldValue !== newValue) el.setAttribute(attr, newValue);
    }
  }
  function updateText(textNode) {
    if (!textNode || textNode.nodeType !== 3) return;
    const parent = textNode.parentElement;
    if (!parent || parent.closest(skipSelector)) return;
    const previous = textNode.nodeValue;
    const next = format(previous);
    if (previous === next) return;
    // <option> sem value usa o texto como chave: guardar a chave antes da troca.
    if (parent.tagName === 'OPTION' && !parent.hasAttribute('value')) {
      parent.setAttribute('value', parent.textContent);
    }
    textNode.nodeValue = next;
  }
  function updateNode(node) {
    if (!node) return;
    if (node.nodeType === 3) { updateText(node); return; }
    if (node.nodeType !== 1 || node.matches(skipSelector)) return;
    updateAttributes(node);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) updateText(textNode);
    if (node.querySelectorAll) {
      for (const el of node.querySelectorAll('[title],[aria-label],[placeholder]')) updateAttributes(el);
    }
  }

  function init() {
    if (!document.body) return;
    updateNode(document.body);
    if (typeof MutationObserver === 'undefined') return;
    let pending = new Set();
    let queued = false;
    function flush() {
      queued = false;
      const batch = pending;
      pending = new Set();
      for (const node of batch) {
        if (node.nodeType === 3 && node.parentElement) updateText(node);
        else if (node.nodeType === 1 && node.isConnected) updateNode(node);
      }
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'characterData') {
          pending.add(record.target);
        } else if (record.type === 'childList') {
          for (const node of record.addedNodes) pending.add(node);
        } else if (record.type === 'attributes') {
          pending.add(record.target);
        }
      }
      if (!queued && pending.size) {
        queued = true;
        requestAnimationFrame(flush);
      }
    });
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder']
    });
    window.DB_LOCATION_LABELS.observer = observer;
  }
  window.DB_LOCATION_LABELS = {
    version: '20261201-global-v4',
    format,
    refresh: () => { if (document.body) updateNode(document.body); }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();