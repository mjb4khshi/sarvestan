import { useEffect } from 'react';
import { purifyPersianText, usePurePersianMode } from '../services/purePersian';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'INPUT', 'TEXTAREA']);
const ATTRS = ['placeholder', 'title', 'aria-label'];

function isSkippedElement(el) {
  if (!el || el.nodeType !== 1) return false;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-no-purify')) return true;
  if (el.isContentEditable || el.getAttribute('contenteditable') !== null) return true;
  return Boolean(el.closest('script, style, code, pre, input, textarea, [contenteditable], [data-no-purify]'));
}

function purifyPreservingSpaces(raw) {
  if (!raw || !raw.trim()) return raw;
  const lead = raw.match(/^\s*/)?.[0] || '';
  const trail = raw.match(/\s*$/)?.[0] || '';
  const core = purifyPersianText(raw);
  return `${lead}${core}${trail}`;
}

export default function PurePersianRuntime() {
  const [enabled] = usePurePersianMode();

  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || !document.body) return;

    const originalTextMap = new WeakMap();
    const originalAttrMap = new WeakMap();
    const purifiedTextCache = new WeakMap();
    const touchedTextNodes = new Set();
    const touchedElements = new Set();
    let isApplying = false;

    const applyToTextNode = (node) => {
      if (!node || node.nodeType !== 3) return;
      const parent = node.parentElement;
      if (!parent || isSkippedElement(parent)) return;

      const cur = node.nodeValue || '';
      if (!cur.trim() || !/[A-Za-z\u0600-\u06FF]/.test(cur)) return;

      const lastApplied = purifiedTextCache.get(node);
      if (lastApplied !== cur) {
        originalTextMap.set(node, cur);
      }

      const source = originalTextMap.get(node) ?? cur;
      const next = purifyPreservingSpaces(source);
      if (next !== cur) {
        node.nodeValue = next;
      }
      purifiedTextCache.set(node, next);
      touchedTextNodes.add(node);
    };

    const applyToElementAttrs = (el) => {
      if (!el || el.nodeType !== 1 || isSkippedElement(el)) return;
      let attrCache = originalAttrMap.get(el);
      for (const attr of ATTRS) {
        if (!el.hasAttribute(attr)) continue;
        const cur = el.getAttribute(attr) || '';
        if (!cur.trim()) continue;
        if (!attrCache) {
          attrCache = {};
          originalAttrMap.set(el, attrCache);
        }
        if (!(attr in attrCache) || attrCache[`__applied_${attr}`] !== cur) {
          attrCache[attr] = cur;
        }
        const next = purifyPersianText(attrCache[attr]);
        attrCache[`__applied_${attr}`] = next;
        if (next !== cur) {
          el.setAttribute(attr, next);
        }
        touchedElements.add(el);
      }
    };

    const walkSubtree = (root) => {
      if (!root) return;
      if (root.nodeType === 3) {
        applyToTextNode(root);
        return;
      }
      if (root.nodeType !== 1 || isSkippedElement(root)) return;

      applyToElementAttrs(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (n.nodeType === 1) {
            return isSkippedElement(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let current = walker.nextNode();
      while (current) {
        if (current.nodeType === 3) applyToTextNode(current);
        else if (current.nodeType === 1) applyToElementAttrs(current);
        current = walker.nextNode();
      }
    };

    isApplying = true;
    try {
      walkSubtree(document.body);
    } finally {
      isApplying = false;
    }

    const observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      isApplying = true;
      try {
        for (const m of mutations) {
          if (m.type === 'characterData') {
            applyToTextNode(m.target);
          } else if (m.type === 'attributes') {
            applyToElementAttrs(m.target);
          } else if (m.type === 'childList') {
            for (const added of m.addedNodes) {
              walkSubtree(added);
            }
          }
        }
      } finally {
        isApplying = false;
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });

    return () => {
      observer.disconnect();
      isApplying = true;
      try {
        for (const node of touchedTextNodes) {
          const orig = originalTextMap.get(node);
          if (orig !== undefined && node.isConnected && node.nodeValue !== orig) {
            node.nodeValue = orig;
          }
        }
        for (const el of touchedElements) {
          const attrCache = originalAttrMap.get(el);
          if (!attrCache || !el.isConnected) continue;
          for (const attr of ATTRS) {
            if (attr in attrCache) {
              el.setAttribute(attr, attrCache[attr]);
            }
          }
        }
      } finally {
        touchedTextNodes.clear();
        touchedElements.clear();
        isApplying = false;
      }
    };
  }, [enabled]);

  return null;
}
