/**
 * گراف هم‌ارزی بدون میوتیشن سراسری (Per-Evaluation Union-Find)
 * ترکیب بدون نشت از: معادل‌های رسمی ۲۸۴ + معادل‌های فیلترشده کاتالوگ قوانین + معادل‌های دستی کاربر
 */

import { normalizeCourseKey, normCourseTitleKey } from './canonicalSchema.js';

export function createEquivalenceGraph({
  officialEquivalences = [],
  catalogEquivPairs = [],
  manualEquivalences = [],
  codeTitleIndex = new Map(),
} = {}) {
  const parent = new Map();
  const rank = new Map();
  const edgeMetadata = [];

  const titleToCodes = new Map();
  if (codeTitleIndex instanceof Map) {
    for (const [code, title] of codeTitleIndex.entries()) {
      const normKey = normCourseTitleKey(title);
      if (!normKey) continue;
      if (!titleToCodes.has(normKey)) titleToCodes.set(normKey, new Set());
      titleToCodes.get(normKey).add(code);
    }
  }

  const ensureNode = (rawCode) => {
    const code = normalizeCourseKey(rawCode);
    if (!code) return '';
    if (!parent.has(code)) {
      parent.set(code, code);
      rank.set(code, 0);
    }
    return code;
  };

  const find = (rawCode) => {
    let x = ensureNode(rawCode);
    if (!x) return '';
    while (parent.get(x) !== x) {
      const p = parent.get(x);
      parent.set(x, parent.get(p));
      x = p;
    }
    return x;
  };

  const union = (rawA, rawB, meta = null) => {
    const a = ensureNode(rawA);
    const b = ensureNode(rawB);
    if (!a || !b || a === b) return;

    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;

    const rankA = rank.get(ra) || 0;
    const rankB = rank.get(rb) || 0;
    if (rankA < rankB) {
      parent.set(ra, rb);
    } else if (rankA > rankB) {
      parent.set(rb, ra);
    } else {
      parent.set(rb, ra);
      rank.set(ra, rankA + 1);
    }
    if (meta) {
      edgeMetadata.push({ a, b, ...meta });
    }
  };

  const resolveCodeOrTitle = (code, title) => {
    const c = normalizeCourseKey(code);
    if (c) return [c];
    const tKey = normCourseTitleKey(title);
    if (tKey && titleToCodes.has(tKey)) {
      return [...titleToCodes.get(tKey)];
    }
    return [];
  };

  // ۱. معادل‌های رسمی ثبت‌شده در برنامه دانشجو (۲۸۴)
  for (const eq of officialEquivalences || []) {
    if (!eq) continue;
    const srcCodes = resolveCodeOrTitle(eq.courseCode, eq.courseName);
    const dstCodes = resolveCodeOrTitle(eq.equivCode, eq.equivName);
    for (const s of srcCodes) {
      for (const d of dstCodes) {
        union(s, d, { source: 'blueprint_official' });
      }
    }
  }

  // ۲. معادل‌های تجمعی حل‌شده متناسب با L4 دانشجو از کاتالوگ (۱۰۷)
  for (const pair of catalogEquivPairs || []) {
    if (!pair) continue;
    const src = normalizeCourseKey(pair.courseCode);
    const dst = normalizeCourseKey(pair.targetCode);
    if (src && dst) {
      union(src, dst, { source: pair.source || 'catalog_equiv' });
    }
  }

  // ۳. معادل‌های دستی کاربر (پاس‌داده‌شده به‌عنوان ورودی، بدون خواندن مستقیم localStorage)
  if (Array.isArray(manualEquivalences)) {
    for (const entry of manualEquivalences) {
      if (!entry) continue;
      if (Array.isArray(entry) && entry.length >= 2) {
        for (let i = 1; i < entry.length; i++) {
          const leftCodes = resolveCodeOrTitle(entry[0], entry[0]);
          const rightCodes = resolveCodeOrTitle(entry[i], entry[i]);
          for (const l of leftCodes) {
            for (const r of rightCodes) {
              union(l, r, { source: 'manual' });
            }
          }
        }
      } else if (typeof entry === 'object') {
        const srcCodes = resolveCodeOrTitle(entry.courseCode || entry.sourceCode || entry.a, entry.courseName || entry.a);
        const dstCodes = resolveCodeOrTitle(entry.equivCode || entry.targetCode || entry.b, entry.equivName || entry.b);
        for (const s of srcCodes) {
          for (const d of dstCodes) {
            union(s, d, { source: 'manual' });
          }
        }
      }
    }
  } else if (manualEquivalences && typeof manualEquivalences === 'object') {
    for (const [k, list] of Object.entries(manualEquivalences)) {
      const srcCodes = resolveCodeOrTitle(k, k);
      const targets = Array.isArray(list) ? list : [list];
      for (const item of targets) {
        const dstCodes = resolveCodeOrTitle(item, item);
        for (const s of srcCodes) {
          for (const d of dstCodes) {
            union(s, d, { source: 'manual' });
          }
        }
      }
    }
  }

  // محاسبه و کش خوشه‌ها در این نمونهٔ محلی (کاملاً ایستا برای همین ارزیابی)
  const clustersByRoot = new Map();
  for (const node of parent.keys()) {
    const root = find(node);
    if (!clustersByRoot.has(root)) clustersByRoot.set(root, []);
    clustersByRoot.get(root).push(node);
  }

  const getEquivalentCodes = (rawCode) => {
    const code = normalizeCourseKey(rawCode);
    if (!code) return [];
    if (!parent.has(code)) return [code];
    const root = find(code);
    const all = clustersByRoot.get(root) || [code];
    // کد مستقیم خود درس همیشه اول لیست باشد
    return [code, ...all.filter((c) => c !== code)];
  };

  const areEquivalent = (codeA, codeB) => {
    const a = normalizeCourseKey(codeA);
    const b = normalizeCourseKey(codeB);
    if (!a || !b) return false;
    if (a === b) return true;
    if (!parent.has(a) || !parent.has(b)) return false;
    return find(a) === find(b);
  };

  return {
    getEquivalentCodes,
    areEquivalent,
    getEdges: () => [...edgeMetadata],
  };
}
